// A backing track — bass, piano and drums — generated from a chord progression. Every
// part is a library of short hand-played MIDI fragments, picked at random per chord
// and transposed onto it.
//
// The style tables live in src/lib/backing/*.json. A fragment is a string of hex MIDI events — a
// variable-length delta (480 ticks a quarter), a status byte (or running status), data
// bytes — with placeholders where the chord's notes go:
//
//   R<hex>   bass: a note relative to the root, R24 the root itself (R1F = a 5th below)
//   m1..m5   piano: the 1st..5th note of the chosen voicing, low to high
//   q1..q5   piano: the same of a second voicing, for a figure that re-voices midway
//
// Drum fragments are plain General MIDI drum notes.

import { pickWith } from './Random'
import JazzMediumSwing from './backing/JazzMediumSwing.json'
import pianoVoicings from './backing/voicings.json'

export type Style = typeof JazzMediumSwing
export const styles: Record<string, Style> = { 'medium-swing': JazzMediumSwing }

export type Part = 'bass' | 'piano' | 'drums'

// Times in quarter notes from the start of the pass; velocity 0..1.
export interface BackingEvent {
  part: Part,
  midi: number,
  time: number,
  duration: number,
  velocity: number,
}

export interface Chord {
  name: string,     // as written, for display: Bb7, D-7/C
  root: number,     // pitch class, C = 0
  quality: string,  // spelled '' (major), -7, 7b9, ^7, h7, o7, …
  bass?: number,    // pitch class of a slash chord's bass note
  at: number,       // beat within the bar
  beats: number,
}

// Where in a progression: a bar, and a chord's index in it (-1 for a bar of N.C.).
export interface ChordAt { bar: number, chord: number }

export interface Progression {
  bars: Chord[][],  // each bar's chords; an empty bar is N.C.
  beatsPerBar: number,
}

const ppq = 480
const pitchClasses: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

// A chord in the spelling the tables use, from the common others: maj7, ma7, M7 and Δ7
// as ^7 (Δ alone too, a bare maj or M being the triad); m, mi, min and − as -, with
// m(maj7), mM7 or m^7 as -^7; ø as h, ° and dim as o, aug as +. The root and a slash
// bass stay as written.
export function spellChord(text: string): string {
  const m = /^([A-G][b#]?)([^/]*)(\/.*)?$/.exec(text)
  if (!m) return text
  const major = (q: string) => q
    .replace(/^\(?(maj|Maj|MAJ|ma|Ma|M|Δ|\^)(\d+)\)?/, '^$2')
    .replace(/^(Δ|\^)$/, '^7')
    .replace(/^(maj|Maj|MAJ|ma|Ma|M)$/, '')
  let q = m[2]
  const minor = /^(min|mi|m|−|-)(?!a)/.exec(q)
  q = minor ? '-' + major(q.slice(minor[1].length)) : major(q)
  q = q.replace(/^ø/, 'h').replace(/^(°|dim)/, 'o').replace(/^aug/, '+')
  return m[1] + q + (m[3] ?? '')
}

export function parseChord(text: string): Omit<Chord, 'name' | 'at' | 'beats'> | null {
  const m = /^([A-G])([b#]?)([^/]*)(?:\/([A-G])([b#]?))?$/.exec(text)
  if (!m) return null
  const pc = (letter: string, accidental: string) =>
    (pitchClasses[letter] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0) + 12) % 12
  const chord: Omit<Chord, 'name' | 'at' | 'beats'> = { root: pc(m[1], m[2]), quality: m[3] }
  if (m[4]) chord.bass = pc(m[4], m[5])
  return chord
}

// How a bar's chords share its beats: evenly where they can, the first chord taking
// the longer share where they can't (3 chords in 4/4 → 2 + 1 + 1).
function shares(count: number, beatsPerBar: number): number[] {
  if (count === 3 && beatsPerBar === 4) return [2, 1, 1]
  const each = Math.floor(beatsPerBar / count)
  return Array.from({ length: count }, (_, i) => i === 0 ? beatsPerBar - each * (count - 1) : each)
}

// `| D-7 G7 | C^7 | % |` — bars between barlines, chords split by spaces (each spelled
// as the tables spell it, see spellChord), `%` or `x`
// repeats the previous bar, `n` or `N.C.` is a bar of silence. 4/4 only for now.
export function parseProgression(text: string): { progression: Progression, errors: string[] } {
  const beatsPerBar = 4
  const errors: string[] = []
  const bars: Chord[][] = []
  for (const cell of text.split('|').map(s => s.trim()).filter(s => s.length > 0)) {
    if (cell === '%' || cell === 'x') {
      bars.push(bars.length > 0 ? bars[bars.length - 1] : [])
      continue
    }
    const names = cell.split(/\s+/)
    if (names.length === 1 && /^(n|N\.?C\.?)$/.test(names[0])) { bars.push([]); continue }
    if (names.length > beatsPerBar) errors.push(`bar "${cell}" has more chords than beats`)
    const durations = shares(Math.min(names.length, beatsPerBar), beatsPerBar)
    const bar: Chord[] = []
    let at = 0
    names.slice(0, beatsPerBar).forEach((written, i) => {
      const name = spellChord(written)
      const chord = parseChord(name)
      if (!chord) errors.push(`unknown chord "${written}"`)
      else bar.push({ name, ...chord, at, beats: durations[i] })
      at += durations[i]
    })
    bars.push(bar)
  }
  return { progression: { bars, beatsPerBar }, errors }
}

// The progression with every chord lasting `factor` times as long, laid out again in
// bars of the same meter: | D-7 G7 | C^7 | at 2 is | D-7 | G7 | C^7 | C^7 |. A chord
// that crosses a barline is written in both bars; a bar of N.C. becomes `factor` of them.
export function stretchProgression(progression: Progression, factor: number): Progression {
  const { beatsPerBar } = progression
  const bars: Chord[][] = []
  progression.bars.forEach(bar => {
    const first = bars.length
    for (let i = 0; i < factor; i++) bars.push([])
    for (const chord of bar) {
      let from = chord.at * factor
      const to = from + chord.beats * factor
      while (from < to) {
        const index = Math.floor(from / beatsPerBar)
        const at = from - index * beatsPerBar
        const beats = Math.min(to - from, beatsPerBar - at)
        bars[first + index].push({ ...chord, at, beats })
        from += beats
      }
    }
  })
  return { bars, beatsPerBar }
}

// A fragment's notes, its placeholders still unresolved. Notes left sounding at the
// end are dropped; velocity-0 note-ons are length markers, not notes.
interface RawNote { note: string, time: number, duration: number, velocity: number }

export function parseFragment(fragment: string): RawNote[] {
  const tokens = fragment.trim().split(/\s+/)
  const isStatus = (t: string) => /^[89A-F][0-9A-F]$/.test(t)
  const notes: RawNote[] = []
  const sounding = new Map<string, RawNote>()
  let tick = 0
  let status = ''
  let i = 0
  while (i < tokens.length) {
    let delta = 0
    for (;;) {
      const byte = parseInt(tokens[i++], 16)
      delta = (delta << 7) | (byte & 0x7f)
      if (byte < 0x80) break
    }
    tick += delta
    if (isStatus(tokens[i])) status = tokens[i++]
    const kind = status[0]
    if (kind === 'C' || kind === 'D') { i += 1; continue }
    const [a, b] = [tokens[i], tokens[i + 1]]
    i += 2
    if (kind !== '8' && kind !== '9') continue  // controllers: expression fades of the endings
    const velocity = parseInt(b, 16)
    const open = sounding.get(a)
    if (open) { open.duration = tick / ppq - open.time; sounding.delete(a) }
    if (kind === '9' && velocity > 0) {
      const note = { note: a, time: tick / ppq, duration: 0, velocity: velocity / 127 }
      notes.push(note)
      sounding.set(a, note)
    }
  }
  return notes.filter(n => n.duration > 0)
}

// Bass: the chord's quality names a group (7, 9, 13 → dom7), the group and the beats
// name a line (`4dom7`), and the line, written on C, moves to the root — by the
// nearest way, then up by octaves until it clears the instrument's lowest note.
const bassLowest = 28  // E1, acoustic bass

function bassGroup(style: Style, quality: string): string {
  const q = quality === '' ? 'maj' : quality
  const groups: Record<string, string[]> = style.bass.groups
  for (const [group, members] of Object.entries(groups)) if (members.includes(q)) return group
  return q
}

function bassNotes(style: Style, chord: Chord, random: () => number): BackingEvent[] {
  const lines: Record<string, string[]> = style.bass.lines
  const group = chord.bass === undefined ? bassGroup(style, chord.quality) : 'root'
  const candidates = lines[`${chord.beats}${group}`] ?? lines[`${chord.beats}root`]
  if (!candidates) return []
  const raw = parseFragment(pickWith(candidates, random))
  const root = chord.bass ?? chord.root
  let offset = root > 6 ? root - 12 : root
  const pitch = (n: RawNote) => parseInt(n.note.slice(1), 16) + offset
  while (raw.some(n => n.note.startsWith('R') && pitch(n) < bassLowest)) offset += 12
  return raw.filter(n => n.note.startsWith('R')).map(n => ({
    part: 'bass', midi: pitch(n), time: chord.at + n.time, duration: n.duration, velocity: n.velocity,
  }))
}

// Piano: a voicing from the table (spelled on C, in octave 3 = MIDI 36), tried in five
// octaves, kept if it fits the register, scored by how close its top note sits to ¾
// of the way up; the best are picked between at random. No voice leading yet.
const voicingLowest = 50
const voicingHighest = 77
const noteNames = ['CC', 'Db', 'DD', 'Eb', 'EE', 'FF', 'F#', 'GG', 'Ab', 'AA', 'Bb', 'BB']

// Qualities the table lacks, by what they reduce to.
const voicingFallbacks: [RegExp, string][] = [
  [/^-\^/, '-^7'], [/^-.*b5/, 'h7'], [/^-/, '-7'], [/^\^/, '^7'], [/^h/, 'h7'], [/^o/, 'o7'],
  [/sus/, '7sus'], [/^7.*(b9|#9|b13|alt)/, '7alt'], [/^(7|9|11|13)/, '7'], [/^6/, '6'], [/^\+/, '+'],
]

function voicingsFor(quality: string): string[] {
  const table: Record<string, string[]> = pianoVoicings
  const q = quality === '' ? 'maj' : quality
  if (table[q]) return table[q]
  const fallback = voicingFallbacks.find(([re]) => re.test(q))
  return table[fallback?.[1] ?? 'maj']
}

function voicingMidi(voicing: string, root: number, octaveShift: number): number[] {
  return voicing.split('-').map(n =>
    root + (parseInt(n.slice(2)) + octaveShift) * 12 + noteNames.indexOf(n.slice(0, 2)))
}

export function voicingChoices(quality: string, root: number): { best: number[][], near: number[][] } {
  const target = voicingLowest + Math.floor((voicingHighest - voicingLowest) / 4) * 3
  const scored = voicingsFor(quality)
    .flatMap(v => [-2, -1, 0, 1, 2].map(shift => voicingMidi(v, root, shift)))
    .filter(notes => notes[0] >= voicingLowest && notes[notes.length - 1] < voicingHighest)
    .map(notes => {
      const top = notes[notes.length - 1]
      return { notes, score: Math.abs(target - top) + (target > top ? 1 : 0) }
    })
    .sort((a, b) => a.score - b.score)
  if (scored.length === 0) return { best: [], near: [] }
  const min = scored[0].score
  return {
    best: scored.filter(s => s.score === min).map(s => s.notes),
    near: scored.filter(s => s.score < Math.max(5, min + 2)).map(s => s.notes),
  }
}

// A voicing's notes for m1..m5; a shorter voicing repeats its top note.
function fill(placeholder: string, voicing: number[]): number {
  const i = parseInt(placeholder.slice(1)) - 1
  return voicing[Math.min(i, voicing.length - 1)]
}

// The rhythm for a chord: by its beats, and in a two-bar groove by which bar of the
// pair it falls in (A, B) — the B bar reusing the A bar's figure index, so the two
// bars are one phrase.
function pianoNotes(style: Style, chord: Chord, bar: number, state: { phrase?: number }, random: () => number): BackingEvent[] {
  const rhythms: Record<string, string[]> = style.harmony.rhythms
  const half = style.harmony.isTwoBarGroove ? (bar % 2 === 0 ? 'A' : 'B') : ''
  const key = chord.beats === 1 ? '1' : `${chord.beats}${half}`
  const candidates = rhythms[key] ?? rhythms[`${chord.beats}A`] ?? rhythms[`${chord.beats}B`]
  if (!candidates) return []

  let index: number
  if (half === 'B' && style.harmony.keepTwoBarPhraseTogether && chord.beats === 4 &&
    state.phrase !== undefined && state.phrase < candidates.length) index = state.phrase
  else index = Math.floor(random() * candidates.length)
  if (half === 'A' && chord.beats === 4) state.phrase = index

  const { best, near } = voicingChoices(chord.quality, chord.root)
  if (best.length === 0) return []
  const m = pickWith(best, random)
  const q = pickWith(near, random)

  return parseFragment(candidates[index])
    .filter(n => /^[mq][1-5]$/.test(n.note))
    .map(n => ({
      part: 'piano', midi: fill(n.note, n.note[0] === 'm' ? m : q),
      time: chord.at + n.time, duration: n.duration, velocity: n.velocity,
    }))
}

// Drums: a groove per bar — `middle` throughout, `last` (a fill) on the pass's final bar.
function drumNotes(style: Style, beatsPerBar: number, last: boolean, random: () => number): BackingEvent[] {
  const grooves: Record<string, string[]> = style.drums.grooves
  const meter = `${beatsPerBar}4`
  const candidates = grooves[`${meter}${last ? 'last' : 'middle'}`] ?? grooves[`${meter}middle`]
  if (!candidates) return []
  return parseFragment(pickWith(candidates, random)).map(n => ({
    part: 'drums', midi: parseInt(n.note, 16), time: n.time, duration: n.duration, velocity: n.velocity,
  }))
}

// One pass through the progression: every part's notes, times from the pass's start.
export function backingPass(style: Style, progression: Progression, random: () => number): BackingEvent[] {
  const { bars, beatsPerBar } = progression
  const state: { phrase?: number } = {}
  return bars.flatMap((chords, bar) => {
    const start = bar * beatsPerBar
    const notes = [
      ...chords.flatMap(c => bassNotes(style, c, random)),
      ...chords.flatMap(c => pianoNotes(style, c, bar, state, random)),
      ...drumNotes(style, beatsPerBar, bar === bars.length - 1, random),
    ]
    return notes.map(n => ({ ...n, time: start + n.time }))
  })
}

// A stretch of a progression, from one chord through another, both included.
export interface Span { from: ChordAt, to: ChordAt }

// What the backing plays: the whole progression from its top, the whole from a chord
// on, or a stretch of it, over and over — its first pass from `start` when given, a
// chord in the span, as when resuming from a pause.
export type BackingRange =
  | { kind: 'whole' }
  | { kind: 'from', start: ChordAt }
  | { kind: 'loop', span: Span, start?: ChordAt }

export const wholeRange: BackingRange = { kind: 'whole' }

// Whether a place is in the progression: its bar is, and its chord is in that bar (-1,
// the bar as a whole, always is).
export function hasChordAt(progression: Progression, at: ChordAt): boolean {
  const bar = progression.bars[at.bar]
  return bar !== undefined && at.chord < bar.length
}

// Whether every place a range names is in the progression: one picked on another,
// longer progression may not be.
export function rangeFits(progression: Progression, range: BackingRange): boolean {
  const places = range.kind === 'whole' ? [] : range.kind === 'from' ? [range.start]
    : [range.span.from, range.span.to, ...(range.start ? [range.start] : [])]
  return places.every(at => hasChordAt(progression, at))
}

// Where a chord starts and ends, in beats from the progression's start; a bar of N.C.
// (chord -1) spans its whole bar.
export function chordStart(progression: Progression, at: ChordAt): number {
  const chord = progression.bars[at.bar]?.[at.chord]
  return at.bar * progression.beatsPerBar + (chord?.at ?? 0)
}

export function chordEnd(progression: Progression, at: ChordAt): number {
  const chord = progression.bars[at.bar]?.[at.chord]
  return chord ? chordStart(progression, at) + chord.beats : (at.bar + 1) * progression.beatsPerBar
}

export function compareChordAt(a: ChordAt, b: ChordAt): number {
  return a.bar - b.bar || a.chord - b.chord
}

export function wholeSpan(progression: Progression): Span {
  const last = progression.bars.length - 1
  return { from: { bar: 0, chord: progression.bars[0].length > 0 ? 0 : -1 }, to: { bar: last, chord: progression.bars[last].length - 1 } }
}

// One pass through a span, starting at `start` (a chord in it; the span's first chord if
// left out): the notes, the chord cues, and how many beats it lasts. Times run from
// the pass's start. The notes are those of a pass over the span's bars — so the
// drum fill lands on its last bar — cut to the span, a note still sounding at its
// end cut short there.
export function spanPass(style: Style, progression: Progression, span: Span, random: () => number, start?: ChordAt):
  { notes: BackingEvent[], cues: { time: number, at: ChordAt }[], beats: number } {
  const { from, to } = span
  const base = from.bar * progression.beatsPerBar
  const lo = chordStart(progression, start ?? from)
  const hi = chordEnd(progression, to)
  const bars = progression.bars.slice(from.bar, to.bar + 1)
  const notes = backingPass(style, { bars, beatsPerBar: progression.beatsPerBar }, random)
    .map(n => ({ ...n, time: n.time + base }))
    .filter(n => n.time >= lo - 1e-6 && n.time < hi - 1e-6)
    .map(n => ({ ...n, time: n.time - lo, duration: Math.min(n.duration, hi - n.time) }))
  const cues: { time: number, at: ChordAt }[] = []
  progression.bars.forEach((bar, i) => {
    const chords: ChordAt[] = bar.length === 0 ? [{ bar: i, chord: -1 }] : bar.map((_, j) => ({ bar: i, chord: j }))
    for (const at of chords) {
      const time = chordStart(progression, at)
      if (time >= lo && time < hi) cues.push({ time: time - lo, at })
    }
  })
  return { notes, cues, beats: hi - lo }
}

// The chord after `at`, a bar of N.C. as chord -1; null after the last one.
export function chordAfter(progression: Progression, at: ChordAt): ChordAt | null {
  const bar = progression.bars[at.bar]
  if (!bar) return null
  if (at.chord >= 0 && at.chord + 1 < bar.length) return { bar: at.bar, chord: at.chord + 1 }
  const next = at.bar + 1
  if (next >= progression.bars.length) return null
  return { bar: next, chord: progression.bars[next].length > 0 ? 0 : -1 }
}

// Where the backing is in its passes: the first still to play, looping its range, or
// let out of its loop.
export type BackingPhase = 'first' | 'looping' | 'released'

// What the backing's next pass plays, and the phase after it. The first pass plays the
// range, from its `start` when given; a loop then repeats its span until `released`.
// The pass after the release goes on from the chord after the span to the end of the
// progression, and every pass after that plays the whole — so letting a loop out
// keeps the music going forward, never back to the loop's top. A range that doesn't fit
// the progression plays the whole.
export function planPass(progression: Progression, picked: BackingRange, phase: BackingPhase, released: boolean):
  { span: Span, start?: ChordAt, phase: BackingPhase } {
  const range = rangeFits(progression, picked) ? picked : wholeRange
  const whole = wholeSpan(progression)
  const loop = range.kind === 'loop' ? range.span : whole
  if (phase === 'first') return { span: loop, start: range.kind === 'whole' ? undefined : range.start, phase: 'looping' }
  if (phase === 'released' || (released && range.kind !== 'loop')) return { span: whole, phase }
  if (!released) return { span: loop, phase }
  const next = chordAfter(progression, loop.to)
  return { span: next ? { from: next, to: whole.to } : whole, phase: 'released' }
}
