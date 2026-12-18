// https://en.wikipedia.org/wiki/Piano_key_frequencies

import { Set } from 'immutable'
import _ from 'lodash'
import { arrayShift, directRange, times } from './Array'

type Name = 'c' | 'd' | 'e' | 'f' | 'g' | 'a' | 'b'

export const names: Name[] = ['c', 'd', 'e', 'f', 'g', 'a', 'b']
// const namesMap: Record<Name, number> = { c: 0, d: 1, e: 2, f: 3, g: 4, a: 5, b: 6 }
const namesSemiMap = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }

const intervalMap: Record<number, string> = {
  0: 'unison',
  1: 'second',
  2: 'third',
  3: 'fourth',
  4: 'fifth',
  5: 'sixth',
  6: 'seventh',
}

const alters: Record<number, string> = { 0: '', 1: '#', '-1': 'b', 2: '##', '-2': 'bb' }
export const altersMap: Record<string, number> = { '': 0, '#': 1, 'b': -1, '##': 2, 'bb': -2 }

export interface Note {
  name: Name,
  alter: number,
  octave: number,
}

export type Key = Note[] // semantic distinction only, unfortunately

// A key read in one of its modes: `root` is the note the mode starts on,
// `relativeMajor` the key's major tonic.
export type ModalKey = {
  key: Key,
  mode: number,
  root: Note,
  relativeMajor: Note,
}
type Notes = Note[]

export const sharp = 1
export const flat = -1

// steps in key
// const unison = 0
export const second = 1
export const third = 2
export const fourth = 3
export const fifth = 4
// const sixth = 5
export const seventh = 6
export const octave = 7
export const ninth = 8
export const eleventh = 10
export const thirteenth = 12

const c4: Note = parseNote('c')!

// === § Notes

export function parseNote(note: Note | string): Note | null {
  if (typeof note !== 'string') return note

  const match = note.toLowerCase().match(/^(?<note>[abcdefg])(?<accds>[b#]{0,2})?(?<octave>[0-9])?$/)

  if (!match) return null
  if (!match.groups) return null

  const octave = parseInt(match.groups.octave || '4', 10)
  const name = match.groups.note as Name
  const alter = altersMap[match.groups.accds || ''] as number

  return { name, alter, octave }
}

export function equalNote(a: Note, b: Note): boolean {
  return a.name == b.name && a.alter == b.alter
}

export function equalLetterOctave(a: Note, b: Note): boolean {
  return a.name == b.name && a.octave == b.octave
}

function signedHash(value: number, positivePrime: number, negativePrime: number): number {
  const prime = value >= 0 ? positivePrime : negativePrime
  return prime ** Math.abs(value)
}

function hashNote(n: Note): number {
  return 2 ** names.indexOf(n.name) * signedHash(n.alter, 3, 5) * 7 ** n.octave
}

// respell a note by its letter into a specific key
// if you give an ill-defined key, it will blow up
export function rename(a: Note, k: Key) {
  return { ...a, alter: k.find(n => n.name == a.name)!.alter }
}

export function semi(n: Note): number {
  return 4 + (n.octave - 1) * 12 + namesSemiMap[n.name] + n.alter
}

// semi reduced into [0,11] — the octave-free pitch class, so enharmonic spellings collapse
export function pitchClass(n: Note): number {
  return ((semi(n) % 12) + 12) % 12
}

// semi is piano key numbering (a4 = 49), so equal temperament anchors on a4 = 440hz:
// https://en.wikipedia.org/wiki/Piano_key_frequencies
const a4Semi = 49
const a4Hertz = 440

export function semiToHertz(semiIn: number): number {
  return a4Hertz * 2 ** ((semiIn - a4Semi) / 12)
}

export function noteToHertz(n: Note): number {
  return semiToHertz(semi(n))
}

// inverse of semiToHertz — rounded, so it lands on a key rather than between two
export function herzToSemi(hertz: number): number {
  return Math.round(a4Semi + 12 * Math.log2(hertz / a4Hertz))
}

export function render(n: Note, octave: Boolean = true): string {
  const alt = alters[n.alter] ?? '?'
  return n.name.toUpperCase() + alt + (octave ? n.octave : '')
}

// note / no octave
export function renderN(n: Note): string {
  return render(n, false)
}

const altersSheet: Record<number, string> = { 0: '', 1: 'is', '-1': 'es', 2: 'isis', '-2': 'eses' }
const sheetOctave = 4

// `color` and `text` are written through as given — SheetNotation owns what each may
// be, and resolving them here would make this depend on the module that parses its own
// output. The two marks are emitted `[colour](text)`, though the parser reads either order.
export function renderSheet(n: Note, denom: number = 4, color?: string, text?: string): string {
  const alter = altersSheet[n.alter] ?? '?'
  const octaves = n.octave >= sheetOctave
    ? "'".repeat(n.octave - sheetOctave)
    : ','.repeat(sheetOctave - n.octave)
  const kolor = color ? `[${color}]` : ''
  const teksts = text ? `{${text}}` : ''

  return n.name + alter + octaves + denom + kolor + teksts
}

export function addAccidental(note: Note, accidental: number): Note {
  return { ...note, alter: note.alter + accidental }
}

export function noteToNatural(note: Note): Note {
  return { ...note, alter: 0 }
}

export function enharmonics(semiTarget: number): Note[] {
  const spectrum = uniqueNotes(allNotes().map(normalize))
  const found = spectrum.filter(n => semi(n) % 12 == semiTarget % 12)

  // every spelling sounds semiTarget: B# of C5 is B#4
  return found.map(n => ({ ...n, octave: n.octave + (semiTarget - semi(n)) / 12 }))
}

// unsafe function
// the first spelling with the fewest accidentals; ties keep enharmonics' order, so D#4 over Eb4
export function enharmonicFewestAccidentals(semiTarget: number): Note {
  const enharms = enharmonics(semiTarget)
  if (enharms.length == 0) {
    console.error(`enharmonicFewestAccidentals: ${semiTarget} is an invalid semitone`)
    return c4
  }

  return _.sortBy(enharms, e => Math.abs(e.alter))[0]
}

export function hertzCanonical(hertz: number): Note {
  return enharmonicFewestAccidentals(herzToSemi(hertz))
}

// old, wrong comment: property key(note, base) = key(note), only octave is changed
export function rebase(note: Note, base: Note): Note {
  const distanceA = names.indexOf(note.name) // * base.octave * 8
  const distanceB = names.indexOf(base.name) // * base.octave * 8
  const before = distanceA < distanceB
  return { name: note.name, alter: note.alter, octave: base.octave + (before ? 1 : 0) }
}

export function normalize(n: Note): Note {
  return rebase(n, c4)
}

// rebase into (meaning above) the octave of semiBase, deciding by letter order (spelling) — note that rebase
// does not embed into [0,11]: accidentals ride along, so the result may sound an octave off pitch
export function rebaseSemiByLetter(note: Note, semiBase: number): Note {
  return rebase(note, enharmonics(semiBase)[0])
}

// rebase the note by pitch into (meanign above) octave of semiBase, deciding by pitch — keeps name+alter
export function rebaseSemiByPitch(note: Note, base: number | Note): Note {
  const semiBase = typeof base === 'number' ? base : semi(base)
  return { ...note, octave: note.octave + Math.ceil((semiBase - semi(note)) / 12) }
}

function stepUp(n: Note): Note {
  const idx = names.indexOf(n.name)
  if (idx < names.length - 1) {
    return { ...n, name: names[idx + 1] }
  } else {
    return { ...n, name: names[0], octave: n.octave + 1 }
  }
}

function stepDown(n: Note): Note {
  const idx = names.indexOf(n.name)
  if (idx > 0) {
    return { ...n, name: names[idx - 1] }
  } else {
    return { ...n, name: names[names.length - 1], octave: n.octave - 1 }
  }
}

// semi here should be semantically wrong, because semi is an embedding of a note, a note itself
export function stepTo(n: Note, to: Note): Note {
  const next = semi(to) >= semi(n) ? stepUp(n) : stepDown(n)
  if (next.name === to.name) return { ...next, alter: to.alter }
  return next
}

// Move by letters, keeping the alter: respell it into a key with `rename`.
export function stepN(note: Note, steps: number): Note {
  return times(Math.abs(steps)).reduce((n) => steps > 0 ? stepUp(n) : stepDown(n), note)
}

export function addInterval(note: Note, interval: number): Note {
  if (interval == 0) return note
  if (Math.abs(interval) > 200) return note
  return stepN(note, interval)
}

// === § Note collections

// I hate javascript
function uniqueNotes(n: Notes): Notes {
  const uniq: Record<number, Note> = {}
  n.forEach(n => uniq[hashNote(n)] = n)
  return Object.values(uniq)
}

// the notes of every major key, cached and frozen like keysMajor
let allNotesCached: Notes | undefined

export function allNotes(): Notes {
  allNotesCached ??= deepFreeze(keysMajor().flat())
  return allNotesCached
}

export function normalizedNotesRendered(k: Notes): Set<string> {
  return Set(k.map(n => renderN(normalize(n))))
}

export function allNotesRendered(): Set<string> {
  return normalizedNotesRendered(keysMajor().flat())
}

// === § Intervals

export function nameInterval(int: number): string {
  return intervalMap[Math.abs(int) % 7]
}

export function pointwiseInterval(a: Note, b: Note, ...cs: Note[]): Note[] {
  if (a.name === b.name && a.octave === b.octave) return []
  const next = stepTo(a, b)
  if (next.name === b.name && next.octave === b.octave && cs.length == 0) return [a, b]
  if (next.name === b.name && next.octave === b.octave && cs.length != 0) {
    const [c, ...css] = cs
    return [a, ...pointwiseInterval(b, c, ...css)]
  }
  return [a, ...pointwiseInterval(next, b, ...cs)]
}

// A spelled interval, octave-free: `steps` letters up (0 unison .. 6 seventh) and
// `semis` semitones, so the spelling tells A4 (3, 6) from d5 (4, 6). C→Cb is (0, -1).
export interface Interval {
  steps: number,
  semis: number,
}

// semitones of the major/perfect interval at each step count
const intervalReference = [0, 2, 4, 5, 7, 9, 11]
const perfectSteps = [0, 3, 4]

// from `a` up to `b`, octaves ignored: b sits at or above a by letter
export function intervalOf(a: Note, b: Note): Interval {
  const ia = names.indexOf(a.name)
  const ib = names.indexOf(b.name)
  const wrap = ib < ia ? 12 : 0
  return {
    steps: (ib - ia + 7) % 7,
    semis: namesSemiMap[b.name] + b.alter - namesSemiMap[a.name] - a.alter + wrap,
  }
}

// the interval from b up to a when `i` is from a up to b: M3 ↔ m6, A4 ↔ d5, A1 ↔ d1
export function invertInterval(i: Interval): Interval {
  if (i.steps == 0) return { steps: 0, semis: -i.semis }
  return { steps: 7 - i.steps, semis: 12 - i.semis }
}

// § Orderless: an interval and its inversion are one unordered interval, named by
// the member of at most a fourth (and for unisons, the one that doesn't go down)

export function unorderedInterval(i: Interval): Interval {
  const inv = invertInterval(i)
  if (i.steps < inv.steps) return i
  if (inv.steps < i.steps) return inv
  return i.semis >= inv.semis ? i : inv
}

// the interval between two notes, whichever comes first
export function intervalBetween(a: Note, b: Note): Interval {
  return unorderedInterval(intervalOf(a, b))
}

export function equalInterval(i: Interval, j: Interval): boolean {
  return i.steps == j.steps && i.semis == j.semis
}

export function equalIntervalUnordered(i: Interval, j: Interval): boolean {
  return equalInterval(unorderedInterval(i), unorderedInterval(j))
}

// P M m, A AA…, d dd…: how far the interval is from its major/perfect size
export function intervalQuality(i: Interval): string {
  const d = i.semis - intervalReference[i.steps]
  if (perfectSteps.includes(i.steps)) {
    if (d == 0) return 'P'
    return d > 0 ? 'A'.repeat(d) : 'd'.repeat(-d)
  }
  if (d == 0) return 'M'
  if (d == -1) return 'm'
  return d > 0 ? 'A'.repeat(d) : 'd'.repeat(-d - 1)
}

// M3, A4, P1, dd7
export function renderInterval(i: Interval): string {
  return `${intervalQuality(i)}${i.steps + 1}`
}

// the unordered interval with its inversion: M3/m6, A4/d5, P1/P8, A1/d8 — a unison
// inverts to an octave
export function renderIntervalUnordered(i: Interval): string {
  const u = unorderedInterval(i)
  const inv = invertInterval(u)
  const invName = inv.steps == 0 ? `${intervalQuality(inv)}8` : renderInterval(inv)
  return `${renderInterval(u)}/${invName}`
}

export function parseInterval(s: string): Interval | undefined {
  const match = s.match(/^(P|M|m|A+|d+)([1-7])$/)
  if (!match) return undefined
  const [, quality, num] = match
  const steps = parseInt(num, 10) - 1
  const perfect = perfectSteps.includes(steps)
  if (perfect ? quality == 'M' || quality == 'm' : quality == 'P') return undefined
  const offset = quality == 'P' || quality == 'M' ? 0
    : quality == 'm' ? -1
      : quality[0] == 'A' ? quality.length
        : -quality.length - (perfect ? 0 : 1)
  return { steps, semis: intervalReference[steps] + offset }
}

function uniqueIntervals(is: Interval[]): Interval[] {
  return _.sortBy(_.uniqBy(is, renderInterval), i => i.steps, i => i.semis)
}

// the distinct unordered intervals between every two notes of `notes`, sorted by
// steps then semis
export function intervalsUnordered(notes: Note[]): Interval[] {
  return uniqueIntervals(notes.flatMap((a, i) => notes.slice(i + 1).map(b => intervalBetween(a, b))))
}

// every unordered interval inside a major scale (and so a natural minor), over all
// keys; the spelling keeps them apart, so A4 is here and d4 is not
let regularIntervalsCached: Interval[] | undefined

export function regularIntervals(): Interval[] {
  regularIntervalsCached ??= deepFreeze(uniqueIntervals(keysMajor().flatMap(intervalsUnordered)))
  return regularIntervalsCached
}

// § Concrete intervals: two spelled notes, octaves ignored, unordered. CD isn't DE,
// though both are M2: the Interval is the concrete interval's class. `from` is the
// note the unordered interval starts on, so E-C and C-E are both C-E (M3).
export interface ConcreteInterval {
  from: Note,
  to: Note,
}

export function concreteInterval(a: Note, b: Note): ConcreteInterval {
  return equalInterval(intervalOf(a, b), intervalBetween(a, b)) ? { from: a, to: b } : { from: b, to: a }
}

export function concreteIntervalClass(ci: ConcreteInterval): Interval {
  return intervalOf(ci.from, ci.to)
}

// C-E, Ab-D#
export function renderConcreteInterval(ci: ConcreteInterval): string {
  return `${renderN(ci.from)}-${renderN(ci.to)}`
}

function uniqueConcreteIntervals(cis: ConcreteInterval[]): ConcreteInterval[] {
  return _.sortBy(_.uniqBy(cis, renderConcreteInterval),
    ci => concreteIntervalClass(ci).steps, ci => concreteIntervalClass(ci).semis,
    ci => names.indexOf(ci.from.name), ci => ci.from.alter)
}

// the distinct concrete intervals between every two differently spelled notes of
// `notes`, sorted by class, then by the letter and accidental they start on
export function concreteIntervalsUnordered(notes: Note[]): ConcreteInterval[] {
  return uniqueConcreteIntervals(notes.flatMap((a, i) => notes.slice(i + 1)
    .filter(b => !equalNote(a, b))
    .map(b => concreteInterval(a, b))))
}

// every concrete interval inside a major scale (and so a natural minor), over all keys
let regularConcreteIntervalsCached: ConcreteInterval[] | undefined

export function regularConcreteIntervals(): ConcreteInterval[] {
  regularConcreteIntervalsCached ??= deepFreeze(uniqueConcreteIntervals(keysMajor().flatMap(concreteIntervalsUnordered)))
  return regularConcreteIntervalsCached
}

// the concrete intervals of `notes` that no major scale has
export function irregularConcreteIntervals(notes: Note[]): ConcreteInterval[] {
  const regular = new globalThis.Set(regularConcreteIntervals().map(renderConcreteInterval))
  return concreteIntervalsUnordered(notes).filter(ci => !regular.has(renderConcreteInterval(ci)))
}

// === § Keys

export function keyAddAccidental(key_: Key, n: number, sign: number): Key {
  const key = structuredClone(key_)
  if (key[n]) key[n] = addAccidental(key[n], sign)
  return key
}

function keyRebase(key: Key, base: Note): Key {
  return key.map(n => rebase(n, base))
}

// the major key with its third lowered: E → E F# G A B C# D#
export function melodicMinor(k: Key): Key {
  return keyAddAccidental(k, third, flat)
}

// the ascending melodic minor of each of the 15 minor keys (A … D#, A#, Ab), from the
// tonic: the natural minor with its sixth and seventh raised
export function melodicMinors(): Key[] {
  return keyCenters(minorMode).map(mk =>
    keyAddAccidental(keyAddAccidental(modeScale(mk), 5, sharp), 6, sharp))
}

// the altered scale on `root`'s pitch: a melodic minor a semitone up, read from its 7th
// degree. Of every melodic minor on a major or minor key's tonic at that pitch, the one
// with the fewest signs, then the one starting on `root` as spelled — F → E# F# G# A B C#
// D# (F# minor, 5 signs, over Gb's 7), C → C Db Eb Fb Gb Ab Bb (Db and C# have 6 each)
export function alteredScale(root: Note): Key {
  const candidates = [...keysMajor().map(melodicMinor), ...melodicMinors()]
    .map(k => arrayShift([...k], 6))
    .filter(k => pitchClass(k[0]) === pitchClass(root))
  return _.minBy(candidates, k => keyAccidentals(k) * 2 + (equalNote(k[0], root) ? 0 : 1))!
}

// every concrete interval that a major key and the altered scale on its dominant have and
// no major scale has, with the major keys it comes from, flattest first:
// C-C# — F C G D A E B F# C#
export function dominantAlteredIrregulars(): { interval: ConcreteInterval, keys: Note[] }[] {
  const keys = _.sortBy(keysMajor(), k => _.sumBy(k, n => n.alter))
  const found = keys.flatMap(k => irregularConcreteIntervals([...k, ...alteredScale(k[4])]).map(interval => ({ interval, key: k[0] })))
  const intervals = uniqueConcreteIntervals(found.map(f => f.interval))
  return intervals.map(interval => ({
    interval,
    keys: found.filter(f => renderConcreteInterval(f.interval) == renderConcreteInterval(interval)).map(f => f.key),
  }))
}

export function major(): Key {
  return 'cdefgab'.split('').map(n => parseNote(n)!)
}

function modulateFifth(key: Key, direction: number) {
  const modulated: Key = (() => {
    switch (direction) {
      case 1: return arrayShift(keyAddAccidental(key, fourth, sharp), fifth)
      case -1: return arrayShift(keyAddAccidental(key, seventh, flat), fourth)
      case 0: return key
      default:
        return modulateFifth(modulateFifth(key, direction - Math.sign(direction)), Math.sign(direction))
    }
  })()

  return keyRebase(modulated, rebase(modulated[0], c4))
}

// computed on first use, then kept frozen: modulateFifth is slow, and the keys
// never change
let keysMajorCached: Key[] | undefined

export function keysMajor(): Key[] {
  keysMajorCached ??= deepFreeze([0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7].map(d => {
    return modulateFifth(major(), d)
  }))
  return keysMajorCached
}

function deepFreeze<T>(x: T): T {
  if (x !== null && typeof x === 'object' && !Object.isFrozen(x)) {
    Object.values(x).forEach(deepFreeze)
    Object.freeze(x)
  }
  return x
}

export function findMajor(tonic: Note): Key | undefined {
  return keysMajor().find(k => equalNote(rebase(k[0], c4), rebase(tonic, c4)))
}

export function majorKey(note: Note): Key | undefined {
  return keysMajor().find(k => renderN(k[0]) == renderN(note))
}

export function keyCenters(mode: number = 0): ModalKey[] {
  const keys = _.sortBy(keysMajor(), ks => semi(ks[0]))
  return keys.map(key => {
    const keyMode = mode % key.length
    return { key, mode: keyMode, root: key[keyMode], relativeMajor: key[0] }
  })
}

export function keyAccidentals(k: Key): number {
  return _.sumBy(k, n => Math.abs(n.alter))
}

// the same mode, its root moved by `semis` semitones; every spelling the key set has,
// ordered by number of accidentals: D+1 = [Eb], D-1 = [Db, C#]
export function modulateModalKeySemi(mk: ModalKey, semis: number): ModalKey[] {
  const target = ((pitchClass(mk.root) + semis) % 12 + 12) % 12
  const found = keyCenters(mk.mode).filter(k => pitchClass(k.root) === target)
  return _.sortBy(found, k => keyAccidentals(k.key))
}

export const majorMode = 0
export const lydianMode = 3
export const mixolydianMode = 4
export const minorMode = 5

// the key read from the mode's root: D dorian = D E F G A B C
export function modeScale(mk: ModalKey): Note[] {
  return arrayShift([...mk.key], mk.mode)
}

// how many semitones each note sits above the scale's first, in [0,11]: C aeolian = 0 2 3 5 7 8 10
export function scaleSemis(scale: Note[]): number[] {
  return scale.map(n => ((pitchClass(n) - pitchClass(scale[0])) % 12 + 12) % 12)
}

// root, then the mode: none for major, `m` for minor, `M${mode}` otherwise — D, Bm, EM1
export function renderModalKey(mk: ModalKey): string {
  const suffix = mk.mode === majorMode ? '' : mk.mode === minorMode ? 'm' : `M${mk.mode}`
  return renderN(mk.root) + suffix
}

// D, Bm, EM1, and any of them with a degree: `d${1-7}` rotates the key's own scale to
// start on that degree, alike for major and minor — Dd2 = EM1, Bmd2 = C#M6
export function parseModalKey(s: string): ModalKey | undefined {
  const match = s.match(/^(?<root>[a-gA-G][b#]{0,2})(?<mode>m|M[0-6])?(d(?<degree>[1-7]))?$/)
  if (!match?.groups) return undefined

  const root = parseNote(match.groups.root)
  if (!root) return undefined

  const modeStr = match.groups.mode
  const mode = !modeStr ? majorMode : modeStr === 'm' ? minorMode : parseInt(modeStr.slice(1), 10)
  const mk = keyCenters(mode).find(k => equalNote(k.root, root))
  return mk && match.groups.degree ? rotateModalKey(mk, Number(match.groups.degree)) : mk
}

// the key's own scale from its `degree`th note (1-based): D 2 = EM1, Bm 2 = C#M6
export function rotateModalKey(mk: ModalKey, degree: number): ModalKey {
  const mode = (mk.mode + degree - 1) % mk.key.length
  return { ...mk, mode, root: mk.key[mode] }
}

// where a modal key moves: rooted this many semitones away, in the same mode unless the
// modulation names one — sub lands on the minor (aeolian) a major third below, +6 a tritone away
export type Modulation = '+1' | '-1' | '+6' | 'sub'
export const modulations: Record<Modulation, { semis: number, mode?: number }> = {
  '+1': { semis: 1 },
  '-1': { semis: -1 },
  '+6': { semis: 6 },
  sub: { semis: -4, mode: minorMode },
}

// the fewest-accidentals spelling, as modulateModalKeySemi orders them
export function modulateModalKey(mk: ModalKey, modulation: Modulation): ModalKey | undefined {
  const { semis, mode = mk.mode } = modulations[modulation]
  // modulateModalKeySemi reads only the root and the mode, so the mode can be swapped in here
  return modulateModalKeySemi({ ...mk, mode }, semis)[0]
}

// D + sub = Bbm, Bm + +1 = Cm
export function modulateModalKeyString(s: string, modulation: Modulation): string | undefined {
  const mk = parseModalKey(s)
  const target = mk && modulateModalKey(mk, modulation)
  return target && renderModalKey(target)
}

// NOTE: this really could be just [0, 11]
export function keySemis(mode: number = 0): number[] {
  return keyCenters(mode).map(k => semi(normalize(k.root)))
}

export function keysBySemi(n: number): Note[] {
  const centers = keyCenters().map(k => k.root)
  return enharmonics(n).flatMap(e => centers.filter(c => equalNote(c, e)))
}

export function keyCenter(k: Key): Note {
  return k[0]!
}

export function keyHasSemi(key: Key, n: Note): boolean {
  return key.some(kn => pitchClass(kn) === pitchClass(n))
}

function keysDominant() {
  return keysMajor().map(k => keyAddAccidental(k, seventh, -1))
}

function keysDominantFlatNine() {
  return keysDominant().map(k => keyAddAccidental(k, second, -1))
}

export function findCommonKey(a: number, b: number): [Key, [Note, Note]] | undefined {
  var af, bf
  var key = keysMajor().find(k => {
    af = k.find((note: Note) => semi(note) % 12 == a % 12)
    bf = k.find((note: Note) => semi(note) % 12 == b % 12)

    return af && bf
  })

  if (key) {
    return [key, [af!, bf!]]
  } else {
    console.log(`finding common key failed for ${a}/${b}`)
  }
}

export function nameLeadingDim7(): string[] {
  return keysDominantFlatNine().map(k => [third, fifth, seventh, ninth % octave].map(n => render(k[n])).join(' '))
}

// group the major key tonics by letter name, ordered C D E F G A B,
// each inner array holding that letter's tonics ordered by accidental (b, natural, #)
export function majorKeyCentersPerLetter(): Note[][] {
  const centers = keyCenters().map(k => normalize(k.root))
  return names.map(name =>
    _.sortBy(centers.filter(c => c.name === name), c => c.alter),
  )
}

// count the number of accidentals per tonic (first note in key), order and chunk per number of accidenals
export function majorKeyCentersWeighted(): [Note, ...[Note[], number][]][] {
  return majorKeyCentersPerLetter().map(letter => {
    const chunks = Object.values(_.groupBy(letter, c => Math.abs(c.alter)))
    const weight = 1 / chunks.length
    const natural = letter.find(c => c.alter === 0)!
    return [natural, ...chunks.map(chunk => [chunk, weight] as [Note[], number])]
  })
}

export function keyChunkWeights(notes: Note[], weight: number): [Note, number][] {
  return notes.map(note => [note, weight / notes.length] as [Note, number])
}

export function majorKeyCentersWeights(): [Note, number][] {
  return majorKeyCentersWeighted().flatMap(([, ...chunks]) =>
    chunks.flatMap(([notes, weight]) => keyChunkWeights(notes, weight)))
}

// derive an ascending + descending chromatic scale over the tonic's octave (0..+12 semitones).
// notes from key prefered, when missing, derive with an accidental (±1).
export function chromaticScale(key: Key): { up: Notes, down: Notes } {
  const tonic = key[0]
  const tonicSemi = semi(tonic)

  // seedOffset is the semitone we start from (0 ascending, 12 descending);
  // subsequent offsets march one semitone at a time toward the other end
  const derive = (accidental: number, seedOffset: number, offsets: number[]): Notes =>
    offsets.reduce<Notes>((scale, offset) => {
      const targetSemi = tonicSemi + offset
      const match = key.find(n => semi(normalize(n)) % 12 == targetSemi % 12)
      const previous = scale[scale.length - 1]
      const note = match
        ? rebaseSemiByPitch(match, targetSemi)
        : rebaseSemiByPitch(addAccidental(previous, accidental), targetSemi)
      return [...scale, note]
    }, [rebaseSemiByPitch(tonic, tonicSemi + seedOffset)])

  return {
    up: derive(sharp, 0, directRange(1, 12)),
    down: derive(flat, 12, [...directRange(0, 11)].reverse()),
  }
}

// take chromaticScale, zip up/down, pick accidentals by min
export function chromaticScaleZipMin(key: Key): Notes {
  const { up, down } = chromaticScale(key)
  const ascending = [...down].reverse()

  return up.map((sharpNote, i) => {
    const flatNote = ascending[i]
    const tie = Math.abs(sharpNote.alter) == Math.abs(flatNote.alter)
    if (tie) return i < up.length / 2 ? sharpNote : flatNote
    return Math.abs(sharpNote.alter) < Math.abs(flatNote.alter) ? sharpNote : flatNote
  })
}

// === § Equivalence classes

// on 12 semitones, a scale that repeats every `period` semitones has only `period` distinct
// transpositions: its classes, named from C up — hd-L holds C Eb F# A, hd-M Db E G Bb, hd-H D F Ab B
export const equivalences: Record<string, { period: number, classes: string }> = {
  hd: { period: 3, classes: 'LMH' },
}

// semitones up from C, modulo the period
export function equivalenceIndex(n: Note, period: number): number {
  return (pitchClass(n) - pitchClass(c4) + 12) % period
}

// the modal keys whose root lies in the class: hd-M keeps Db E G Bb, hd-all keeps every key
export function filterEquivalent(keys: string[], equivalence: string): string[] {
  const [family, name] = equivalence.split('-')
  if (name === 'all') return keys

  const { period, classes } = equivalences[family]
  return keys.filter(k => classes.at(equivalenceIndex(parseModalKey(k)!.root, period)) === name)
}

// === § Quiz

export function notesMissing(k: Key, l: Key): Set<string> {
  return allNotesRendered().subtract(normalizedNotesRendered(k).union(normalizedNotesRendered(l)))
}

// TODO: interval arithmetic missing
// for example octave shifts in ToneLibViolin
// for example chromatic intervals in ToneLib.test
