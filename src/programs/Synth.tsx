import { JSX, useEffect, useRef } from "react"
import * as Tone from "tone"
import * as ToneLib from "../lib/ToneLib"
import { DIVISIONS, SheetNote } from "../lib/SheetNotation"
import { BackingEvent, BackingPhase, BackingRange, ChordAt, planPass, Progression, spanPass, styles, wholeRange } from "../lib/Backing"

const metroWav = 'metro.wav'

new Audio(metroWav)

// A larger audio buffer than the default 'interactive' one: a phone can't always render
// the backing in time with the small one, and every buffer it misses is a hard click.
// Set before any node exists; skipped where there is no Web Audio (tests).
if (typeof AudioContext !== 'undefined') Tone.setContext(new Tone.Context({ latencyHint: 'playback' }))

export function unlockAudio() {
  Tone.start().catch(e => console.error(e))
}

// A microbreak silences the whole Synth — click, pitches, backing — for BREAK_SILENT ms, then fades it back in
// over BREAK_FADE ms. Progress runs from 0 (silent) to 1 (back to full); no
// break is 1.
export const BREAK_SILENT = 10000
export const BREAK_FADE = 5000

export function breakProgress(start: number | null, now: number): number {
  if (start === null) return 1
  return Math.min(1, Math.max(0, (now - start - BREAK_SILENT) / BREAK_FADE))
}

export function breakVolume(start: number | null, now: number): number {
  return -100 * (1 - breakProgress(start, now))
}

// A scheduled pitch: when to sound it and for how long, both in quarter notes,
// so the Transport's bpm is the only thing that turns them into seconds. The
// pitch is a note name, or a raw frequency for `<442hz>` tokens — Tone takes both.
type ToneEvent = {
  pitch: string | number,
  time: number,
  duration: number,
}

// Notation durations are in divisions; the Transport thinks in quarter notes.
// Rests advance the clock without producing an event, and the total length is
// what the Part loops on — so a trailing rest still takes up its beats.
export function toneEvents(notes: SheetNote[]): [ToneEvent[], number] {
  let at = 0
  const events: ToneEvent[] = []
  // The event a tie is still growing. A tie means one sustained note written as
  // several, so the continuation must lengthen that event rather than re-attack the
  // pitch — re-attacking is exactly what a tie exists to prevent.
  let held: ToneEvent | null = null

  for (const n of notes) {
    const duration = n.duration / DIVISIONS
    // `hz` wins: it's the exact pitch, where a note name is only a grid position.
    const pitch = n.hz ?? (n.note ? ToneLib.render(n.note) : null)

    if (pitch !== null) {
      if (held && held.pitch === pitch) held.duration += duration
      else {
        const event: ToneEvent = { pitch, time: at, duration }
        events.push(event)
        held = event
      }
      // Only a tie carries into the next note; anything else ends the hold. A tie to a
      // different pitch is not a tie (that is a slur), so the pitch check above stands.
      held = n.tied ? held : null
    } else held = null

    at += duration
  }

  return [events, at]
}

// The audio for an item: a metronome click and/or a sequence of pitches, both
// on one Transport so they stay in step. Either can sound without the other —
// `click` powers the metronome, `tones` the pitches.
//
// `accents` multiply the click's volume beat by beat, cycling — a bar's worth of
// strong and weak beats. Empty means every click at full volume.
//
// `breakStart` is when a microbreak began. Everything sounds through one master
// volume, and a new `breakStart` lays the whole silence and fade onto it as audio-clock
// automation, so it plays out without further updates reaching the Synth.
//
// `onClick` fires on every beat the Transport runs, so the beat can drive things
// besides sound (the `next` tag counts its steps off it). It runs outside the
// audio callback, via the draw queue, since it touches React state. The synth is
// only mounted for audible items, so a caller wanting beats must sound something.
//
// `chords` adds a backing track — bass, piano, drums — playing the progression in
// `style` on the same clock, freshly generated on every pass (see Backing.ts).
// `range` picks what it plays: the whole, the whole with the first pass starting at a
// chord, or a stretch looped. `loopReleased` lets a loop out without restarting the
// band: it plays on past the loop's end, through the whole (see planPass).
// Every start counts a bar in first. `onChord` hears which chord is sounding — bar and index in the bar, the index -1 for
// a bar of N.C. — as it starts, in step with the audio.
export function Synth(
  { bpm, breakStart = null, tones = [], accents = [], click = true, onClick, chords = null, range = wholeRange, loopReleased = false, style = 'medium-swing', onChord }:
    {
      bpm: number; breakStart?: number | null; tones?: SheetNote[]; accents?: number[]; click?: boolean; onClick?: () => void;
      chords?: Progression | null; range?: BackingRange; loopReleased?: boolean; style?: string; onChord?: (at: ChordAt) => void
    }
): JSX.Element {
  // Read when a pass is queued, so a release doesn't rebuild the band.
  const releasedRef = useRef(loopReleased)
  releasedRef.current = loopReleased
  const bandRef = useRef<Band | null>(null)
  const masterRef = useRef<Tone.Volume | null>(null)
  const onChordRef = useRef(onChord)
  onChordRef.current = onChord
  const synthRef = useRef<Tone.PolySynth | null>(null)
  // Read inside the scheduled callback, so muting the click doesn't reschedule it.
  const clickRef = useRef(click)
  clickRef.current = click
  // Same for the beat callback: a new closure each render must not reschedule.
  const onClickRef = useRef(onClick)
  onClickRef.current = onClick
  // Read per beat too. A new pattern restarts the bar, so the next click is its
  // first beat — the same beat a new tone sequence starts on.
  const accentsRef = useRef(accents)
  const beatRef = useRef(0)
  if (accentsRef.current !== accents) {
    accentsRef.current = accents
    beatRef.current = 0
  }

  useEffect(() => {
    // Every sound goes through the master, which the break turns down.
    const master = new Tone.Volume(0).toDestination()
    masterRef.current = master
    const accent = new Tone.Gain(1).connect(master)
    const player = new Tone.Player(metroWav).connect(accent)

    const synth = new Tone.PolySynth(Tone.Synth).connect(master)
    synth.volume.value = -6
    synthRef.current = synth

    Tone.getTransport().scheduleRepeat((time) => {
      const pattern = accentsRef.current
      const level = pattern.length > 0 ? pattern[beatRef.current++ % pattern.length] : 1
      accent.gain.setValueAtTime(level, time)
      if (clickRef.current) player.start(time)
      // The click is silenceable, the beat is not: `onClick` counts beats even
      // when the click itself is muted.
      const fire = onClickRef.current
      if (fire) Tone.getDraw().schedule(() => fire(), time)
    }, '4n')

    try {
      Tone.getTransport().bpm.value = bpm
      Tone.getTransport().start()
    } catch (e) { console.error(e) }

    return () => {
      synthRef.current = null
      try { Tone.getTransport().stop() } catch (e) { console.error(e) }
      try { Tone.getTransport().cancel() } catch (e) { console.error(e) }
      try { player.dispose() } catch (e) { console.error(e) }
      try { accent.dispose() } catch (e) { console.error(e) }
      try { synth.dispose() } catch (e) { console.error(e) }
      try { bandRef.current?.dispose() } catch (e) { console.error(e) }
      bandRef.current = null
      masterRef.current = null
      try { master.dispose() } catch (e) { console.error(e) }
    }
  }, [])

  // The break as automation on the master: hold at the current point of the curve,
  // stay silent until BREAK_SILENT is up, then ramp to full by the end of BREAK_FADE.
  // A new break replaces whatever is left of the old one.
  useEffect(() => {
    const master = masterRef.current
    if (!master) return
    const now = Tone.now()
    const elapsed = breakStart === null ? Infinity : Date.now() - breakStart
    const param = master.volume
    param.cancelScheduledValues(now)
    param.setValueAtTime(breakVolume(breakStart, Date.now()), now)
    if (elapsed >= BREAK_SILENT + BREAK_FADE) return
    const silentEnd = now + (BREAK_SILENT - elapsed) / 1000
    if (silentEnd > now) param.setValueAtTime(-100, silentEnd)
    param.linearRampToValueAtTime(0, silentEnd + BREAK_FADE / 1000)
  }, [breakStart])

  useEffect(() => {
    Tone.getTransport().bpm.value = bpm
  }, [bpm])

  // A second track on the same clock: the click keeps its own scheduleRepeat,
  // this Part loops the tone sequence over the notation's own total length.
  // It is independent of `click` — pitches sound with the metronome silent.
  useEffect(() => {
    const synth = synthRef.current
    if (!synth) return

    const [events, total] = toneEvents(tones)
    if (events.length == 0 || total <= 0) return

    // Tone's `{'4n': n}` form means "n quarter notes", the unit toneEvents
    // works in — `${n}n` would mean an nth note instead.
    const part = new Tone.Part<ToneEvent>((time, e) => {
      synth.triggerAttackRelease(e.pitch, { '4n': e.duration }, time)
    }, [])

    for (const e of events) part.add({ '4n': e.time }, e)

    part.loop = true
    part.loopEnd = { '4n': total }

    // Start at the next beat rather than at 0. The component now stays mounted
    // across items (any item with tones keeps it alive), so the Transport
    // free-runs and position 0 is long past — a Part anchored there would drop
    // whichever notes fall before the current position. Quantising up to a whole
    // beat also keeps the sequence in step with the click. Ticks are used rather
    // than `nextSubdivision`, which returns context time, not Transport time.
    const transport = Tone.getTransport()
    const nextBeat = Math.ceil(transport.ticks / transport.PPQ) * transport.PPQ
    part.start(`${nextBeat}i`)

    return () => { try { part.dispose() } catch (e) { console.error(e) } }
  }, [tones])

  // The band: one Part, fed a pass ahead. Each pass is generated when the one before
  // it starts, so no two passes are alike, and disposing the Part cancels whatever is
  // still queued — a changed item doesn't leave the old progression playing out.
  useEffect(() => {
    const comp = styles[style]
    if (!chords || chords.bars.length === 0 || !comp) return
    // Built on first use and kept for the component's life: samples load once.
    const master = masterRef.current
    if (!master) return
    const instruments = bandRef.current ?? (bandRef.current = band(master))

    // Notes and chord cues share the Part, so a cue lands exactly where its chord does.
    let cancelled = false
    const part = new Tone.Part<BackingEvent | ChordAt>((time, e) => {
      if ('part' in e) return instruments.play(e, time)
      const report = onChordRef.current
      // A cue still queued when the chords change is about the old ones.
      if (report) Tone.getDraw().schedule(() => { if (!cancelled) report(e) }, time)
    }, [])
    // Passes differ in length — the first may start mid-span, the one after a release
    // runs to the end — so they are laid end to end by their lengths.
    let offset = 0
    let phase: BackingPhase = 'first'
    const queuePass = () => {
      const plan = planPass(chords, range, phase, releasedRef.current)
      phase = plan.phase
      const pass = spanPass(comp, chords, plan.span, Math.random, plan.start)
      for (const c of pass.cues) part.add({ '4n': offset + c.time }, c.at)
      for (const e of pass.notes) part.add({ '4n': offset + e.time }, e)
      offset += pass.beats
    }
    queuePass()

    // Same reasoning as the tones Part: start on the next whole beat — and count a
    // bar in first. The count-in is the metronome's click through a resonant lowpass,
    // so it tells itself apart from the metronome when both sound.
    // Nothing is scheduled until every buffer has loaded — the click, and on the first
    // start the samples — so the count-in and the first notes aren't lost to loading.
    const transport = Tone.getTransport()
    const filter = new Tone.Filter({ frequency: 1200, type: 'lowpass', Q: 6 }).connect(master)
    const counter = new Tone.Player(metroWav).connect(filter)
    const scheduled: number[] = []
    Tone.loaded().then(() => {
      if (cancelled) return
      const nextBeat = Math.ceil(transport.ticks / transport.PPQ) * transport.PPQ
      for (let i = 0; i < chords.beatsPerBar; i++)
        scheduled.push(transport.schedule(time => counter.start(time), `${nextBeat + i * transport.PPQ}i`))
      const bandStart = nextBeat + chords.beatsPerBar * transport.PPQ
      part.start(`${bandStart}i`)
      // Each pass is queued a beat before the one ahead of it ends, so a release
      // reaches the next pass, the loop's own last pass playing out.
      const queueBefore = (end: number) => {
        const lead = Math.min(1, end / 2)
        scheduled.push(transport.scheduleOnce(() => {
          if (cancelled) return
          queuePass()
          queueBefore(offset)
        }, `${bandStart + Math.round((end - lead) * transport.PPQ)}i`))
      }
      queueBefore(offset)
    }).catch(e => console.error(e))

    return () => {
      cancelled = true
      for (const id of scheduled) try { transport.clear(id) } catch (e) { console.error(e) }
      try { part.dispose() } catch (e) { console.error(e) }
      try { counter.dispose() } catch (e) { console.error(e) }
      try { filter.dispose() } catch (e) { console.error(e) }
    }
  }, [chords, range, style])

  return <></>
}

// The backing track's instruments, and `play` to sound one event on them. Piano and
// bass are sampled (public/samples, see CREDITS there); the drums are synthesized, a
// brush kit's worth — kick, brush snare, ride, hi-hat — keyed by General MIDI note
// numbers, as the style's grooves use them.
type Band = { play: (e: BackingEvent, time: number) => void, dispose: () => void }

function band(out: Tone.ToneAudioNode): Band {
  const piano = new Tone.Sampler({
    urls: Object.fromEntries([2, 3, 4, 5].flatMap(o =>
      [['C', 'C'], ['D#', 'Ds'], ['F#', 'Fs'], ['A', 'A']].map(([n, f]) => [`${n}${o}`, `${f}${o}.mp3`]))),
    baseUrl: 'samples/piano/',
    release: 0.6,
    volume: -10,
  }).connect(out)
  const bass = new Tone.Sampler({
    urls: Object.fromEntries(['E1', 'G1', 'Bb1', 'Db2', 'E2', 'G2', 'Bb2', 'Db3', 'E3', 'G3'].map(n => [n, `${n}.mp3`])),
    baseUrl: 'samples/bass/',
    release: 0.2,
    volume: -2,
  }).connect(out)
  const kick = new Tone.MembraneSynth({ pitchDecay: 0.03, octaves: 4, envelope: { attack: 0.001, decay: 0.25, sustain: 0 }, volume: -16 }).connect(out)
  const tom = new Tone.MembraneSynth({ pitchDecay: 0.02, octaves: 2, envelope: { attack: 0.001, decay: 0.3, sustain: 0 }, volume: -20 }).connect(out)
  const snare = new Tone.NoiseSynth({ noise: { type: 'pink' }, envelope: { attack: 0.01, decay: 0.15, sustain: 0 }, volume: -30 }).connect(out)
  const ride = new Tone.MetalSynth({ envelope: { attack: 0.001, decay: 1.2, release: 0.3 }, harmonicity: 5.1, modulationIndex: 16, resonance: 6000, octaves: 1.2, volume: -34 }).connect(out)
  const hat = new Tone.MetalSynth({ envelope: { attack: 0.001, decay: 0.06, release: 0.02 }, harmonicity: 5.1, modulationIndex: 32, resonance: 8000, octaves: 1.5, volume: -36 }).connect(out)

  // Monophonic voices refuse a start at or before their last one: such a hit is dropped.
  const lastHit = new Map<object, number>()
  const hit = (voice: object, time: number, fire: () => void) => {
    if ((lastHit.get(voice) ?? -1) >= time) return
    lastHit.set(voice, time)
    fire()
  }

  const play = (e: BackingEvent, time: number) => {
    const note = Tone.Frequency(e.midi, 'midi').toNote()
    if (e.part === 'piano' || e.part === 'bass') {
      const sampler = e.part === 'piano' ? piano : bass
      if (sampler.loaded) sampler.triggerAttackRelease(note, Tone.Time({ '4n': e.duration }).toSeconds(), time, e.velocity)
      return
    }
    switch (e.midi) {
      case 35: case 36: return hit(kick, time, () => kick.triggerAttackRelease('C1', 0.2, time, e.velocity))
      case 41: case 43: case 45: case 47: case 48: case 50: return hit(tom, time, () => tom.triggerAttackRelease(note, 0.2, time, e.velocity))
      case 37: case 38: case 40: return hit(snare, time, () => snare.triggerAttackRelease(0.12, time, e.velocity))
      case 42: case 44: case 46: return hit(hat, time, () => hat.triggerAttackRelease(400, 0.05, time, e.velocity))
      default: return hit(ride, time, () => ride.triggerAttackRelease(320, 0.3, time, e.velocity))
    }
  }

  const dispose = () => { for (const node of [piano, bass, kick, tom, snare, ride, hat]) node.dispose() }

  return { play, dispose }
}
