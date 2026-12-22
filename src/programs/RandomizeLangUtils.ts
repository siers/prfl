import { BlockOrder, Line, RenderLine, errorLine, renderLine1 } from './RandomizeLangTypes'
import { CardData, cardMemory, syncedCards } from './RandomizeTypes'
import { stickyKeys } from './CardLattice'
import { fsrsDue } from './RandomizeFsrs'
import { lineQuotaMet } from './RandomizeQuota'
import type { ImageEntry } from '../lib/PrflAssets'

import { balanceWeighted, ChoiceStats, pick as pickArray, randInt, shuffleArray, shuffleMinDistance } from '../lib/Random'
import { zipT, zipLongest as zipLongestLib, timesUntil as timesUntilLib, directRange, arrayShift, arrayMove, indices as arrayIndices } from '../lib/Array'
import { keyCenters, keyChunkWeights, majorKeyCentersWeighted, Note, rebase, renderN, renderModalKey, semi } from '../lib/ToneLib'
import * as ToneLib from '../lib/ToneLib'
import { frets as fretsLib, modeShifts as modeShiftsLib, deserializeModeShift } from '../lib/ToneLibViolin'
import * as ToneLibViolin from '../lib/ToneLibViolin'
import { Fingering, sketchesFingeringGen } from '../lib/ToneLibViolinFingerizator'
import { chromaticRun, extendedIntervals as extendedIntervalsLib, ExtendedInterval, intervalQuality, Spelled, Spelling } from '../lib/ToneLibFlashcards'
import { roundToNaive } from '../lib/Math'
import { jitter, jitterPlaces } from '../lib/Jitter'
import { shiftFormat, shifts as shiftsLib, shiftsDistributed } from '../lib/Combinatorics'
import { inventoryFromString } from '../lib/CombinatoricsBag'
import * as Comb from 'ts-combinatorics'

import _ from 'lodash'
import murmur from 'murmurhash3js'
import { Picker } from 'bentools-picker'
import RandExp from 'randexp'
import genex from 'genex'

export function s(s: string): string[] {
  let out: string[]

  if (s.indexOf(',') !== -1) out = s.split(/ *, */)
  else if (s.indexOf(' ') !== -1) out = s.split(' ')
  else out = s.split('')

  return out.filter(x => x != '' && x != '-')
}

export function ss(sentence: string): string[] {
  return shuffle(s(sentence))
}

// `ss` with a clickable order: ``[ssUI(`1234567`)]pos:show-1`` puts the values
// in `pos`, under the flags written on it, shuffled (🔀) or as written (🔢), and
// `posOrder` switches between them — clicking it rebuilds the values, and 🔄
// keeps it. Written order also flags the values `ordered`, so a deck spawned
// from the card keeps their order. Untagged, it goes by `tagN` like any `[]`.
export const ssOrders = ['🔀', '🔢']
export function ssUI({ fields, tag, tags }: FieldSourceContext, sentence: string): GeneratedTag[] {
  const name = tag ?? 'ss'
  const orderTag = `${name}Order`
  const order = fields[orderTag]?.length ? fields[orderTag] : ssOrders
  const written = order[0] === '🔢'
  return [
    { tag: name, tags: [...tags, `deps-${orderTag}`, ...(written ? ['ordered'] : [])], contents: written ? s(sentence) : ss(sentence) },
    { tag: orderTag, tags: ['stable', 'nonrotated', 'show-1'], contents: order },
  ]
}

export function j<A>(as: A[]): string {
  return as.join(' ')
}

// inner join
export function ij<A>(i: string, as: A[][]): string[] {
  return as.map(a => a.join(i))
}

export function cross(sentence: string): string[] {
  const arrays = sentence.split(/ *x */).map(s)
  if (arrays.length > 1) {
    const [first, ...rest] = arrays
    return rest.reduce((as, others) => as.flatMap(a => others.map(o => `${a}${o}`)), first)
  } else {
    return []
  }
}

export function times<A>(n: number, a: A | ((idx?: number) => A)): A[] {
  if (typeof a === 'function') return Array(n).fill(0).map((_, i) => (a as (idx?: number) => A)(i))
  else return Array(n).fill(a)
}

export function timesUntil<A>(length: number, a: A[]): A[] {
  return timesUntilLib(length, a)
}

export function timesUntilShuf<A>(length: number, a: A[]): A[] {
  if (a.length == 1) return timesUntil(length, a)
  if (a.length == 2) a = shuffle([...a, ...a])
  const out = a.length < length ? shuffleX(a, Math.ceil(length / a.length)) : a
  return out.slice(0, length)
}

export function product<A>(...arrays: A[][]): A[][] {
  if (arrays.length === 0) return [[]]
  const [first, ...rest] = arrays
  const restProduct = product(...rest)
  return first.flatMap(a => restProduct.map(rs => [a, ...rs]))
}

export function indices(until: number): string[] {
  return times(until, 0).map((_, i) => '' + (i + 1))
}

export function parts(parts: number, offset?: number): string[] {
  return Array(parts).fill(null).map((_, i) => `${(i + (offset || 0)) % parts + 1}`)
  // return Array(parts).fill(null).map((_, i) => `${(i + (offset || 0)) % parts + 1}/${parts}`)
  // return Array(parts).fill(null).map((_, i) => `${100 * (i + (offset || 0) / 100 * parts) / parts}%`)
}

export function partsShuf(ps: number, offset?: number): string[] {
  return shuffle(parts(ps, offset))
}

// sublists aren't guaranteed to be of the same size
// no elements should be lost
export function divide<A>(as: A[], parts: number): A[][] {
  return Array(parts).fill(null).map((_, idx) => {
    const idxScaled = idx / parts
    const idxScaledP = (idx + 1) / parts

    const start = Math.round(idxScaled * as.length)
    const end = Math.round(idxScaledP * as.length)

    return as.slice(start, end)
  })
}

export function partChunks(part: number, chunk: number, offset?: number): string[][] {
  return divide(parts(part, offset), chunk)
}

// Bug: offset screws it up
export function partChunksShuf(part: number, chunk: number, offset?: number): string[][] {
  return divide(shuffle(parts(part, offset)), chunk)
}

export function zipSep(ass: string[][], sep: string = ''): string[] {
  const minLength = ass.map(as => as.length).reduce((prev, next) => Math.min(prev, next), 100000)
  const width = Array(ass.length).fill(null).map((_, idx) => idx)
  return Array(minLength).fill(null).map((_, idx) => width.map(w => ass[w][idx]).join(sep))
}

export function zip(...ass: string[][]): string[] {
  return zipSep(ass, '')
}

export function zipSpace(...ass: string[][]): string[] {
  return zipSep(ass, ' ')
}

export function zipSlash(...ass: string[][]): string[] {
  return zipSep(ass, '/')
}

export function zipInterleave<A>(...args: A[][]): A[] {
  const lengths = args.map(l => l.length)
  const div = _.max(lengths) as number
  const zipped = zipT(...args.map(l => divide(l, div)))
  return zipped.flat().flat()
}

export function zipLongestGen<A>(timesUntil: (a: number, as: A[]) => A[], ...args: A[][]): A[][] {
  const lengths = args.map(a => a.length)
  const longest = _.max(lengths) || 0

  return zipT(...args.map(a => timesUntil(longest, a)))
}

export function zipLongest<A>(...args: A[][]): A[][] {
  return zipLongestLib(...args)
}

export function zipLongestShuf<A>(...args: A[][]): A[][] {
  return zipLongestGen(timesUntilShuf, ...args)
}

//

export function shuffleM<A>(a: A[]): A[] {
  return shuffleMinDistance(a, 1)
}

export function shuffle<A>(a: A[]): A[] {
  return shuffleArray(a)
}

export function shuffleConstraintFirst<A>(shouldntBe: A[], b: A[]): A[] {
  const [shouldnts, rests] = _.partition(b, x => shouldntBe.indexOf(x) !== -1)
  if (rests.length == 0) {
    return []
  } else {
    const restRests = rests.slice(0, -1)
    const last = rests.at(-1)!
    return [last, ...shuffle(restRests.concat(shouldnts))]
  }
}

export function shuffleX<A>(a: A[] | string, number: number): A[] {
  const list: A[] = shuffle(typeof a === 'string' ? (s(a) as A[]) : a)
  return times(number, list).reduce((list, addition) => list.concat(shuffleConstraintFirst(list.slice(-1), addition)), [])
}

export function comb<A>(a: A[], n: number): A[][] {
  return [... new Comb.Combination(a, n)]
}

export function perm<A>(a: A[], size?: number): A[][] {
  return [...new Comb.Permutation(a, size)]
}

export function pick<A>(array: A[] | string): A | string {
  if (typeof array === 'string') return pickArray(ss(array))
  else return pickArray(array)
}

// Rotate by a random amount, so the cycle keeps its order but starts anywhere.
export function pickRotation<A>(array: A[] | string): A[] | string[] {
  if (typeof array === 'string') return rotateRandomly(s(array))
  else return rotateRandomly(array)
}

// Every string the regex matches.
export function revRegex(pattern: string): string[] {
  return genex(pattern).generate()
}

// One string the regex matches.
export function revRegexPick(pattern: string): string {
  return new RandExp(pattern).gen()
}

function rotateRandomly<A>(list: A[]): A[] {
  if (list.length == 0) return []
  return arrayRotate([...list], randInt(0, list.length - 1))
}

export function powerBuckets<A>(a: A[]): A[][][] {
  return Object.values(_.groupBy([...(new Comb.PowerSet(a))], 'length'))
}

export function power<A>(a: A[]): A[][] {
  return powerBuckets(a).flat()
}

// The default: only the first third of the list is ever picked.
export const DEFAULT_SHUFFLE_FACTOR = 100 / 3

// `#typingSchedule` (pickTasksByTyping). In the production typing data of
// 2026-11-30 a text's runs spread by 8 wpm, the texts' true speeds by 3: a
// text's own mean outweighs the block median only after about 7 runs.
export const TYPING_PRIOR_RUNS = 7
export const TYPING_EXPONENT = 3
// How many places a text may move from its score order, so the order isn't
// the same strict ranking every time.
export const TYPING_JITTER_PLACES = 2

function median_(xs: number[]): number {
  const s = _.sortBy(xs)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

// One reviewed typing text in `#typingSchedule`'s order:
//   runs       the wpm of its accepted typed reviews
//   mean       their mean, null without any
//   speed      the mean padded with TYPING_PRIOR_RUNS runs at the median: the
//              median of the texts' own means; null without runs
//   weight     (median / speed)^TYPING_EXPONENT, clamped to 1/3..3; 1 without runs
//   staleness  the accepted reviews of these texts since this one's last
//   score      staleness × weight
export type TypingScore = {
  key: string, reviewed: number, runs: number[], mean: number | null, speed: number | null,
  weight: number, staleness: number, score: number,
}

// The reviewed `keys` scored as `#typingSchedule` orders them: by score,
// highest first, the least-recently-reviewed first on a tie, before the
// jitter. Keys without a review are left out.
export function typingScores(keys: string[], cards: Record<string, CardData>): { median: number, rows: TypingScore[] } {
  const reviewed = keys.filter(key => cards[key]?.reviewed)
  const runs = new Map(reviewed.map(key => [key, (cards[key].reviews || []).flatMap(r => r.accepted && r.wpm ? [r.wpm] : [])]))
  const means = [...runs.values()].filter(ws => ws.length > 0).map(ws => _.mean(ws))
  const median = means.length ? median_(means) : 0
  const accepted = reviewed.flatMap(key => (cards[key].reviews || []).filter(r => r.accepted).map(r => r.time))

  const rows = reviewed.map(key => {
    const ws = runs.get(key)!
    const speed = ws.length && median ? (_.sum(ws) + TYPING_PRIOR_RUNS * median) / (ws.length + TYPING_PRIOR_RUNS) : null
    const weight = speed ? _.clamp((median / speed) ** TYPING_EXPONENT, 1 / 3, 3) : 1
    const staleness = accepted.filter(t => t > cards[key].reviewed!).length
    return { key, reviewed: cards[key].reviewed!, runs: ws, mean: ws.length ? _.mean(ws) : null, speed, weight, staleness, score: staleness * weight }
  })

  return { median, rows: _.orderBy(rows, ['score', 'reviewed'], ['desc', 'asc']) }
}

// Picks from the first `shuffleFactor`% of `as`, weight falling off linearly
// from the head. A factor too small to reach past the head (e.g. 0)
// degenerates to always picking the head.
export function pickEarlyBias<A>(as: A[], shuffleFactor: number = DEFAULT_SHUFFLE_FACTOR): A {
  const shuffled = as.length * shuffleFactor / 100
  const weight = (index: number) => Math.max(shuffled - index, 0)
  if (weight(0) == 0) return as[0]
  const weights: [A, number][] = as.map((a, index) => [a, weight(index)])
  const a: A | undefined = new Picker(as, { weights }).pick()
  return a as A
}

export function picksEarlyBias<A>(as: A[], shuffleFactor: number = DEFAULT_SHUFFLE_FACTOR): A[] {
  if (as.length == 0) return []

  const [next, ...rest] = arrayMove(as, pickEarlyBias(arrayIndices(as), shuffleFactor), 0)

  return [next, ...picksEarlyBias(rest, shuffleFactor)]
}

export { jitter, DEFAULT_JITTER_GAIN, DEFAULT_JITTER_PERCENT } from '../lib/Jitter'

// scheduling

// [0..modulo-1]
export function dayRandom(modulo?: number): number {
  return murmur.x86.hash32(new Date().toISOString().slice(0, 10)) % (modulo || 100000)
}

export function daysModulo(days: number, modulo: number): number {
  return Math.floor(Math.floor(Date.now() / 86400000) / days) % modulo
}

export function maybeEvery(nthDayXOffset: number | string, itemsIn: string | string[]): string[] {
  let nthDay: number
  let offset: number = 0
  const match = typeof nthDayXOffset === 'string' ? nthDayXOffset.match(/^(\d+),(\d+)$/) : null

  if (typeof nthDayXOffset === 'string') {
    if (match === null) return [`error: maybeEvery(${nthDayXOffset} ${itemsIn}): parse error`]

    nthDay = parseInt(match![1] || '', 10)
    offset = parseInt(match![2] || '', 10)
  } else {
    nthDay = nthDayXOffset
  }

  const items: string[] = typeof itemsIn === 'string' ? [itemsIn] : itemsIn

  if (nthDay <= 1) return items

  return (dayRandom(nthDay) + offset) % nthDay == 0 ? items : []
}

export function after(date: string, items: string | string[]): string[] {
  const list = typeof items === 'string' ? [items] : items
  return new Date() >= new Date(date) ? list : []
}

// percentages

export function progress(start: string, end: string) {
  const now = new Date().getTime()
  const startDate = new Date(start).getTime()
  const endDate = new Date(end).getTime()

  const perc = (now - startDate) / (endDate - startDate)

  return roundToNaive(Math.max(0, Math.min(1, perc)), 3)
}

export function progressClamp(start: string, end: string, from: number, to: number) {
  const diff = to - from
  return from + progress(start, end) * diff
}

// progressive gluing

export function substringsIdxs(seqLen: number, maxLenIn?: number, minLenIn?: number): [number, number][] {
  const maxLen = maxLenIn || seqLen
  const minLen = Math.max(minLenIn || 1)

  return directRange(minLen, maxLen).flatMap(length => {
    return directRange(0, seqLen - 1).map((_, start) => {
      return [start, (start + length) % seqLen] satisfies [number, number]
    })
  })
}

export function loopSubstringsG<A>(str: string | A[], maxLen?: number, minLen?: number): string[][] {
  const a: string[] = typeof str === 'string' ? s(str) : str.map(s => `${s}`)

  return substringsIdxs(a.length, maxLen, minLen).map(([first, last_]) => {
    const last = last_ <= first ? last_ + str.length : last_
    return [...a, ...a].slice(first, last)
  })
}

export function loopSubstringsZ<A>(str: string | A[], z: string, maxLen?: number, minLen?: number): string[] {
  return loopSubstringsG(str, maxLen, minLen).map(s => s.join(z))
}

export function loopSubstrings<A>(str: string | A[], maxLen?: number, minLen?: number): string[] {
  return loopSubstringsZ(str, '', maxLen, minLen)
}

export function indexPyramid(seqLen: number, maxLenIn?: number): number[][][] {
  const maxLen = maxLenIn || seqLen
  return directRange(1, maxLen).map((_, length) => {
    return directRange(0, seqLen - 1).map((_, start) => {
      return directRange(start, start + length).map(x => x % maxLen)
    })
  })
}

export function phrasePyramid(phrasesIn: string | string[]): string[][] {
  const phrases = typeof phrasesIn === 'string' ? s(phrasesIn) : phrasesIn

  return indexPyramid(phrases.length).map(ofLength => ofLength.map(sequence => {
    const range = sequence.map(i => phrases[i])
    const seqLength = range.length - 1

    const abbrev = range.length == 1 ? [range] : [range.at(0), range.at(-1)]
    if (seqLength >= 8) abbrev.splice(1, 0, '...')
    else if (seqLength >= 4) abbrev.splice(1, 0, '..')
    else if (seqLength >= 2) abbrev.splice(1, 0, '.')
    return `[${abbrev.join(' ')}]`.replaceAll(/ (\.{1,3}) /g, '$1')
  }))
}

// testable, just shuffled has to be passed
// bug: roughness too low or high crashes
export function pyramid(phrasesIn: string | string[], roughness?: number): string[][] {
  roughness ||= 1000
  const divisions = divide(phrasePyramid(phrasesIn), roughness)
  return divisions.map((division, index) => {
    const first = index == 0
    const last = index == divisions.length - 1
    const representative = shuffle(division.length == 0 ? [] : division.at(last ? -1 : 0) as string[])

    const tooLong = !(first || last) && representative.length > roughness
    return tooLong ? representative.slice(0, roughness) : representative
  })
}

// for scheduleBlocks
export function phraseKey(phrase: string): string {
  return `${phrase.replaceAll(/[^a-z0-9]+/gi, '-').replace(/(^-|-$)/g, '')}: play`
}

// block utilities

export function aba<A>(as: A[], bs: A[]): A[] {
  const [a1, a2] = divide(as, 2)
  return [...a1, ...bs, ...a2]
}

// rendered as modal keys: D, Bm, EM1
export function pickKeys(settings?: PickKeysInt): string[][] {
  settings = settings || {}

  const keys = keyCenters(settings?.mode || 0)

  if (typeof settings?.split == 'number') {
    settings.div = Math.round(12 / settings.split)
    settings.order = settings.split
  }

  const ordered = _.sortBy(keys, k => {
    const base = keys[0].root
    const based = semi(rebase(k.root, base))
    return ((based - semi(base)) * (settings.order || 1) % 12) + semi(base)
  })

  const shuf = settings.shuffle === true
  const chunks = divide(ordered, settings.div || 1).map(c => shuf ? shuffle(c) : c)
  const shufChunks = shuf ? shuffle(chunks) : chunks

  return shufChunks.map(c => c.map(renderModalKey))
}

export function pickKeysShuf(settings?: PickKeysInt): string[][] {
  return pickKeys({ ...settings, shuffle: true, split: parseInt(pick('34')) })
}

export function allKeys(settings?: PickKeysInt): string[] {
  return pickKeysShuf(settings).flat()
}

// allKeys, in minor: Am, Ebm, …; `shuffle: false` keeps pickKeys order: Abm, G#m, Am, …
export function allKeysMin(settings?: PickKeysInt): string[] {
  return settings?.shuffle === false
    ? pickKeys({ ...settings, mode: 5 }).flat()
    : allKeys({ ...settings, mode: 5 })
}

// every major and minor key, shuffled together; `shuffle: false` keeps pickKeys order,
// majors then minors: Cb, B, C, …, Abm, G#m, Am, …
export function allKeysMinMaj(settings?: PickKeysInt): string[] {
  return settings?.shuffle === false
    ? [0, 5].flatMap(mode => pickKeys({ ...settings, mode }).flat())
    : shuffle([...allKeys(settings), ...allKeysMin(settings)])
}

// the shuffled keys of a key set, by name: the keys item's `mode` switcher
export const KEY_SETS = { maj: allKeys, min: allKeysMin, minmaj: allKeysMinMaj }

const isKeySet = (set: string): set is keyof typeof KEY_SETS => Object.hasOwn(KEY_SETS, set)

export function keysOf(set: string): string[] {
  if (!isKeySet(set)) throw new Error(`keysOf: unknown key set ${set}`)
  return KEY_SETS[set]()
}

export function letterKeys(): string[] {
  return majorKeyCentersWeighted().map(([, ...chunks]) => {
    const weights = chunks.flatMap(([notes, weight]) => keyChunkWeights(notes, weight))
    return new Picker(weights.map(x => x[0]), { weights: weights }).pick() as Note
  }).map(n =>
    renderN(n)
  )
}

export function keys(): string[] {
  return shuffle(letterKeys())
}

// violin

export function scalePositions(): string[] {
  return zip(ss('1234567'), shuffle(ij('', perm(s('GDAE'), 2))), shuffleX('∏V', 4)).flat()
}

// The seven diatonic mode names, index 0 = ionian, matching modeShifts' mode
// field (0..6).
export const MODE_NAMES = 'ion dor phry lyd mix aeo loc'.split(' ')

export function modeName(mode: number): string {
  return MODE_NAMES[mode] ?? `mode${mode}`
}

type PickKeysInt = {
  count?: number,
  mode?: number,
  order?: number,
  div?: number,
  split?: number, // should control order/div
  shuffle?: boolean,
}

// Re-exported straight from the libs, and the small wrappers that give a
// library function its DSL name. The whole module is spread into the DSL
// context, so every export here is a name programs can call.
export { zipT, intersperse, interspersing, interleavingEvery, chunk, take, pairwiseDiffs, avgPairwiseDiff } from '../lib/Array'
export * as ExExample from './Exercise20260919Example'
export * as ExBowedTies from './ExerciseBowedTies'
export * as ExScales from './Exercise20260929Scales'
export * as ExScales3oc from './Exercise20261013Scales3oc'
export * as ExFingered3oc from './Exercise20261025Fingered3oc'
export * as ExFingered4oc from './Exercise20261113Fingered4oc'
export * as ExPositionChromatics from './Exercise20261101PositionChromatics'
export * as ExChromaticSlide from './Exercise20261102ChromaticSlide'
export * as ExRootMotions from './Exercise20261127RootMotions'
export * as ExKeyChoice from './Exercise20261127KeyChoice'
import * as ExRootMotions from './Exercise20261127RootMotions'
import * as ExKeyChoice from './Exercise20261127KeyChoice'
import type { Fields } from './Exercise20261013Scales3oc'
import type { GeneratedTag } from './RandomizeLangTypes'

// Multi-tag sources: functions of the line's `fields` and `rotating`, then the
// card's own arguments. A card calls them with its arguments only —
// `[rootMotions()]`, `[keyChoice('kRm')]` — and the evaluator passes the line's
// own `fields` and `rotating`, and the tag and flags written on the `[]` itself
// (see `executeCommand`).
export type FieldSourceContext = { fields: Fields, rotating: boolean, tag: string | null, tags: string[] }
export const fieldSources = {
  rootMotions: ({ fields, rotating }: FieldSourceContext) => ExRootMotions.tags(fields, rotating),
  keyChoice: ({ fields, rotating, tags }: FieldSourceContext, choice?: string) => ExKeyChoice.tags(fields, rotating, choice, tags.includes('nonrotated')),
  ssUI,
} satisfies Record<string, (ctx: FieldSourceContext, ...args: any[]) => GeneratedTag[]>
export { chromaticSlide, octaveFrames } from '../lib/ToneLibViolin'
export { modulateModalKeyString } from '../lib/ToneLib'
export { shiftStrings, uniqueShiftsF as uniqueShifts } from '../lib/Combinatorics'
export { inventoryFromString, shiftsDistributed }
export { ToneLib, ToneLibViolin }

export const arrayRotate = arrayShift
export const uniq = _.uniq
export const desMS = deserializeModeShift

// Reversed half the time; never mutates the input.
export function maybeReverse<A>(as: A[]): A[] {
  return randInt(0, 1) == 0 ? [...as] : [...as].reverse()
}

// Sign-flipped half the time: 1 → 1 or -1, 0 stays 0.
export function maybePolarize(n: number): number {
  return maybePolarizeL([n])[0]
}

// Like maybePolarize, but one coin flip for the whole list, so every item
// flips in the same direction. Strings are parsed as base-10 integers.
export function maybePolarizeL(ns: number[] | string[]): number[] {
  const flip = randInt(0, 1) == 1
  return ns.map(x => typeof x === 'string' ? parseInt(x, 10) : x).map(n => flip && n != 0 ? -n : n)
}

export function range(f: number, t: number): string[] {
  return directRange(f, t).map(n => `${n}`)
}

export function shifts(target?: number, inv?: number[]): string[] {
  return shiftFormat(shiftsLib(target, inv))
}

export function powerInnerBuckets<A>(a: A[]): A[][][] {
  return powerBuckets(a).slice(1, -1)
}

export function powerInner<A>(a: A[]): A[][] {
  return power(a).slice(1, -1)
}

// Every on/off pattern over the `names` (a count is that many slots) but all off
// and all on, as balls: ● on, ○ off. Each bucket (the patterns with as many on)
// is shuffled and the buckets interleaved, so each count of on comes round evenly.
// 3 -> e.g. ●○○ ●●○ ○○● ●○● ○●○ ○●●
export function powerBoolsInnerBallsFair(names: string[] | number): string[] {
  const slots = typeof names === 'number' ? range(1, names) : names
  const balls = (on: string[]) => slots.map(n => on.includes(n) ? '●' : '○').join('')
  return zipInterleave(...powerInnerBuckets(slots).map(bucket => shuffle(bucket.map(balls))))
}

export function frets(upTo?: number): string[] {
  return fretsLib(upTo).flat()
}

// a string key is a ModalKey (D, Bm, EM1): the shifts run over all modes of its major key
export function modeShifts(keyIn: Note | string, scales?: string, endNoteOffset?: number, modulation?: ToneLib.Modulation): string[] {
  const key = typeof keyIn === 'string' ? ToneLib.parseModalKey(keyIn)?.key : keyIn
  if (!key) throw new Error(`modeShifts: invalid key ${keyIn}`)
  return modeShiftsLib(key, scales, 0, 0, endNoteOffset, modulation)
}

// `modeShifts`, but the scales dealt over `degrees` of the ModalKey's own scale, alike for
// major and minor: `d1` is ion for D, aeo for Bm; `d2` dor for D, loc for Bm. The mode
// shows as the degree, `d2.2m:14;s5:a`, which `desMS` reads back given the key's mode.
export function degreeShifts(keyIn: string, scales: string[], degrees: string[], endNoteOffset?: number): string[] {
  const mk = ToneLib.parseModalKey(keyIn)
  if (!mk) throw new Error(`degreeShifts: invalid key ${keyIn}`)
  return zipLongestShuf(degrees, scales).map(([degree, scale]) => {
    const match = degree.match(/^d([1-7])$/)
    if (!match) throw new Error(`degreeShifts: invalid degree ${degree}`)
    const { key, mode } = ToneLib.rotateModalKey(mk, Number(match[1]))
    return ToneLibViolin.serializeModeShift({ ...ToneLibViolin.modeShiftGen(key, mode, scale, 0, 0, endNoteOffset), mode: degree })
  })
}

// a string key is a ModalKey (D, Bm, EM1): two octaves of its major key on one string, per scale
export function stringShifts(keyIn: Note | string, scales: string, string: ToneLibViolin.StringName): string[] {
  const key = typeof keyIn === 'string' ? ToneLib.parseModalKey(keyIn)?.key : ToneLib.findMajor(keyIn)
  if (!key) throw new Error(`stringShifts: invalid key ${keyIn}`)
  return ToneLibViolin.stringShiftsGen(key, scales, string).map(ToneLibViolin.serializeModeShift)
}

// Like `shiftsMD`, but fingered: the ModeShiftGen behind `serMS` (from
// `modeShifts` on the ModalKey `keyIn`) is rebuilt, its `shiftsDistributed`
// sketches are kept to its starting string and up, and the playable ones are
// fingered, each with its trace. `endNoteOffset` as in `modeShifts`.
export function shiftsFingeredGen(keyIn: string, serMS: string, inv: string, distrib: string, endNoteOffset?: number): { ms: ToneLibViolin.ModeShiftGen, fingerings: Fingering[] } {
  const mk = ToneLib.parseModalKey(keyIn)
  if (!mk) throw new Error(`shiftsFingered: invalid key ${keyIn}`)
  const { key } = mk
  const { modeNr, scale, start, end } = deserializeModeShift(serMS, mk.mode)
  // non-zero finger targets are picked as given, and an open start has only 0
  const ms = ToneLibViolin.modeShiftGen(key, modeNr, scale, start, end, endNoteOffset)
  const sketches = shiftsDistributed(ms.diatonicShifts, inv, distrib, ms.startString)
  return { ms, fingerings: sketchesFingeringGen(ms, sketches) }
}

// The plans of `shiftsFingeredGen`, with the fingers their shifts start from: `2yG-1xD-4A`, see `parseShiftPlan`.
export function shiftsFingered(keyIn: string, serMS: string, inv: string, distrib: string, endNoteOffset?: number): string[] {
  return shiftsFingeredGen(keyIn, serMS, inv, distrib, endNoteOffset).fingerings.map(f => f.plan)
}

// Like `shiftsFingeredGen`, for two octaves of the ModalKey `keyIn` on one
// string (`stringShifts`): the sketches all on that string.
export function stringShiftsFingeredGen(keyIn: string, string: ToneLibViolin.StringName, inv: string): { ms: ToneLibViolin.ModeShiftGen, fingerings: Fingering[] } {
  const key = ToneLib.parseModalKey(keyIn)?.key
  if (!key) throw new Error(`stringShiftsFingered: invalid key ${keyIn}`)
  const ms = ToneLibViolin.stringShiftGen(key, 'dia', string)
  const sketches = shiftsDistributed(ms.diatonicShifts, inv, string.repeat(12), string)
  return { ms, fingerings: sketchesFingeringGen(ms, sketches) }
}

// The plans of `stringShiftsFingeredGen`: `1xD-4D-2yD`.
export function stringShiftsFingered(keyIn: string, string: ToneLibViolin.StringName, inv: string): string[] {
  return stringShiftsFingeredGen(keyIn, string, inv).fingerings.map(f => f.plan)
}

// Every extended interval (`extendedIntervals`) once, each in a random octave within the
// violin's G3–A6, as sheets of `bars` bars: `fis'2 bes'2 | …`. A sheet takes the same
// number of each kind — up #→b, up b→#, down #→b, down b→# — so with 8 bars, two of each;
// the leftovers make a last, shorter sheet.
export function extendedIntervals(bars: number = 8, low: string = 'g3', high: string = 'a6'): string[] {
  const intervals = extendedIntervalsLib(ToneLib.parseNote(low)!, ToneLib.parseNote(high)!)
  const kinds = Object.values(_.groupBy(intervals, i => `${i.up} ${i.from.alter}`)).map(kind => _.chunk(shuffle(kind), bars / 4))

  return _.zip(...kinds).map(perKind => shuffle(perKind.flatMap(group => group ?? [])).map(i => {
    const [a, b] = pickArray(i.placements)
    return `${ToneLib.renderSheet(a, 2)} ${ToneLib.renderSheet(b, 2)}`
  }).join(' | '))
}

// `extendedIntervals` limited to the intervals `int` picks by number, counted by
// letters on the sounding notes (`intervalQuality`): `intAll`, or `int1`–`int8` (a
// same-letter pair is a unison or an octave, by which way it sounds). `flip` then
// octave-flips the picked ones — `flipNo`, `flipAlways`, `flipRandom` (each by a coin):
// the same two notes the other way, C#↑Eb (d3) as C#↓Eb (a descending A6). Sheets as in
// `extendedIntervals`, the kinds taken after the flip.
export function extendedIntervalsPicked(int: string = 'intAll', flip: string = 'flipNo', bars: number = 8, low: string = 'g3', high: string = 'a6'): string[] {
  const intervals = extendedIntervalsLib(ToneLib.parseNote(low)!, ToneLib.parseNote(high)!)
  const number = int == 'intAll' ? undefined : Number(int.replace(/^int/, ''))
  const sounding = (i: ExtendedInterval) => {
    const [a, b] = i.placements[0]
    return i.up ? intervalQuality(a, b) : intervalQuality(b, a)
  }
  const flipped = (i: ExtendedInterval) =>
    intervals.find(j => j.up != i.up && ToneLib.renderN(j.from) == ToneLib.renderN(i.from) && ToneLib.renderN(j.to) == ToneLib.renderN(i.to))!
  const flips = (): boolean => flip == 'flipAlways' || (flip == 'flipRandom' && Math.random() < 0.5)

  const picked = intervals
    .filter(i => number === undefined || sounding(i).number == number)
    .map(i => flips() ? flipped(i) : i)
  const kinds = Object.values(_.groupBy(picked, i => `${i.up} ${i.from.alter}`)).map(kind => _.chunk(shuffle(kind), bars / 4))

  return _.zip(...kinds).map(perKind => shuffle(perKind.flatMap(group => group ?? [])).map(i => {
    const [a, b] = pickArray(i.placements)
    return `${ToneLib.renderSheet(a, 2)} ${ToneLib.renderSheet(b, 2)}`
  }).join(' | '))
}

// Chromatic runs from G3–A6 by default: a start and the notes after it, up or down to
// the note before its octave (`octaves` octaves). Each note's spelling is a `balanceWeighted` pick among
// those its pitch has, balanced within the run — a G's forced n counts too, so the signs
// even out. Directions come from `shuffleX(\`uudd\`)`, so up and down even out too.
function chromaticRuns(n: number, baseline: number, low: string, high: string, octaves: number = 1): { up: boolean, run: Spelled[] }[] {
  const [lowS, highS] = [semi(ToneLib.parseNote(low)!), semi(ToneLib.parseNote(high)!)]
  const span = 12 * octaves - 1

  return shuffleX('uudd', Math.ceil(n / 4)).slice(0, n).map(direction => {
    const up = direction == 'u'
    let stats: ChoiceStats<string, Spelling> = new Map()
    const choose = (_target: number, available: Spelling[]) => {
      const [choice, next] = balanceWeighted(stats, 'spelling', available, baseline)
      stats = next
      return choice
    }
    return { up, run: chromaticRun(up ? randInt(lowS, highS - span) : randInt(lowS + span, highS), up, choose, octaves) }
  })
}

const chromaticAnswer = (up: boolean, run: Spelled[]) => `${up ? '+' : '-'} ${run.map(s => ToneLib.render(s.note)).join(' ')}`

// Chromatic spelling cards (`chromaticRuns`), question then answer, for a `show-1` field
// whose click flips to the next: `+ Ab5 n b b …`, then `+ Ab5 A5 Bb5 Cb6 …`, each note
// spelled as asked.
export function chromaticCards(n: number = 12, baseline: number = 0.125, low: string = 'g3', high: string = 'a6'): string[] {
  const signs: Record<Spelling, string> = { neutral: 'n', flat: 'b', sharp: '#' }

  return chromaticRuns(n, baseline, low, high).flatMap(({ up, run: [start, ...run] }) => [
    `${up ? '+' : '-'} ${ToneLib.render(start.note)} ${run.map(s => signs[s.spelling]).join(' ')}`,
    chromaticAnswer(up, [start, ...run]),
  ])
}

// Chromatic runs (`chromaticRuns`) as sheets to read off the staff, two octaves by
// default: `c'4 cis'4 d'4 ees'4 | …`, 6 bars of 4.
export function chromaticSheets(n: number = 12, baseline: number = 0.125, low: string = 'g3', high: string = 'a6', octaves: number = 2): string[] {
  return chromaticRuns(n, baseline, low, high, octaves).map(({ run }) =>
    _.chunk(run.map(s => ToneLib.renderSheet(s.note)), 4).map(bar => bar.join(' ')).join(' | '))
}

// Tempos rising from..to (inclusive) by `+step`, each repeated `xReps` times;
// step and reps default to 1: `40-120 +2 x4` → 40,40,40,40, 42,42,42,42, …
export function metroIncr(spec: string): string[] {
  const m = spec.trim().match(/^(\d+)\s*-\s*(\d+)(?:\s*\+(\d+))?(?:\s*x(\d+))?$/)
  if (!m) throw new Error(`metroIncr: invalid spec ${spec}, expected e.g. \`40-120 +2 x4\``)
  const [from, to, step, reps] = [m[1], m[2], m[3] ?? '1', m[4] ?? '1'].map(Number)
  if (step <= 0) throw new Error(`metroIncr: step must be positive in ${spec}`)

  const tempos: string[] = []
  for (let t = from; t <= to; t += step) tempos.push(...times(reps, `${t}`))
  return tempos
}

export function metroS(base: number, diff: number): string[] {
  return zipInterleave(...zipInterleave(...divide(divide(metro(base, diff), 6).map(shuffle), 3)))
}

export function metroHalves(base: number, diff: number): string[] {
  return metroS(base, diff).flatMap(x => shuffle([x, `${Number(x) / 2}`, x, `${Number(x) / 2}`]), 2)
}

// The `next` programme that walks a `metroHalves` list: one step per tempo, so
// the card advances exactly when that tempo has had its turn. Within each group
// of four the faster half gets `fast` clicks and the slower half `slow` — twice
// the clicks at twice the speed, so every tempo lasts the same wall time and a
// group is one even stretch however `metroHalves` shuffled it.
//
// The leading `1n` is the offset: a step fires *after* its clicks, so without a
// click to absorb the start the first ⏩ would land one tempo early and every
// step after it would describe the tempo before it.
export function nextHalves(metro: string[], slow = 4, fast = 8): string[] {
  return _.chunk(metro, 4).flatMap(group => {
    const slowest = Math.min(...group.map(Number))
    return group.map(x => `${Number(x) === slowest ? slow : fast}f`)
  })
}

export function forceSign(a: number): string {
  return a == 0 ? `${a}` : a > 0 ? `+${a}` : `${a}`
}

export function forceSignZero(a: number): string {
  return a == 0 ? `=${a}` : a > 0 ? `+${a}` : `${a}`
}

// Glob the images gathered into the state (threaded in via additionalContext,
// read from `context`). A pattern with `*`/`?` is treated as a glob over the
// whole filename; a plain pattern is a substring match. Returns the matching
// filenames (the image block resolves filenames back to URLs).
export function glob(pattern: string, images: ImageEntry[]): string[] {
  const names = images.map(([filename]) => filename)

  if (/[*?]/.test(pattern)) {
    const re = new RegExp('^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$')
    return names.filter(name => re.test(name))
  }

  const basenames = names
    .filter(name => name.includes(pattern))
    .map(name => {
      const m1 = name.match(/[^\/]+$/)
      if (!m1) return name

      const m2 = m1[0].match(/^([A-Z0-9]+(-[A-Z0-9]+)*)/i)
      if (!m2) return name

      return m2[1]
    })

  return directRange(1, 7).flatMap((length: number) => {
    const abbrevs = basenames.map(a => a.split('-').slice(0, length).join('-'))
    return _.uniq(abbrevs).length == basenames.length ? [abbrevs] : []
  })[0] || basenames
}

export function shiftsMD(serMS: string, invStr: string, distrib: string): string[] {
  const ms = deserializeModeShift(serMS)
  const [invDia, invChrom] = invStr.split(':')
  const inv = ms.shifts < 16 ? invDia : invChrom

  return shiftsDistributed(ms.shifts, inv, distrib)
}

export function metro(base: number, diff: number): string[] {
  return directRange(base - diff, base + diff).map(s => `${s}`)

}

export function randomizeLangUtils(context: Map<string, any>, memory: Map<string, any>) {
  // Note: uses memory. FSRS cards go by their due date instead: the due ones
  // first, most overdue first, the waiting ones last. The other cards go
  // between them, least-recently-reviewed first, jittered — or as `unscheduled`
  // orders them.
  function pickTasksStateless<A extends RenderLine>(items: A[], shuffleFactor?: number, unscheduled?: (as: A[]) => A[]): A[] {
    if (items.length == 0) return []

    const cards = cardMemory(memory)
    const now = Date.now()

    // Items short of their `quota` go first, the furthest behind first; the
    // ones that met it go last, least-recently-reviewed first.
    const met = new Map(items.map(item => [item, lineQuotaMet(item, cards[item.key || ''], now)]))
    const [behind, notBehind] = _.partition(items, item => (met.get(item) ?? 1) < 1)
    const [done, rest] = _.partition(notBehind, item => met.get(item) != null)

    const dues = new Map(rest.map(item => [item, fsrsDue(cards[item.key || ''])]))
    const [fsrsItems, others] = _.partition(rest, item => dues.get(item) != null)
    const [due, waiting] = _.partition(_.sortBy(fsrsItems, item => dues.get(item)), item => dues.get(item)! <= now)

    const byReviewed = (as: A[]) => _.sortBy(as, item => {
      const otherwiseOrder = murmur.x86.hash32(item.contents)
      // c.l(`${item.key}.reviewed = ${(cards[item.key || '']?.reviewed || -otherwiseOrder)}`)
      return (cards[item.key || '']?.reviewed || -otherwiseOrder)
    })

    return [..._.sortBy(behind, item => met.get(item)), ...due, ...(unscheduled ? unscheduled(others) : jitter(byReviewed(others), shuffleFactor)), ...waiting, ...byReviewed(done)]
  }

  // pickTasksStateless, but the never-reviewed items go first, as given.
  function pickTasksKeepNew<A extends RenderLine>(items: A[]): A[] {
    const cards = cardMemory(memory)
    const [fresh, reviewed] = _.partition(items, item => !cards[item.key || '']?.reviewed)
    return [...fresh, ...pickTasksStateless(reviewed)]
  }

  // Tiered by accepted review count, fewest first — a ✅ too short to be
  // recorded still counts as one. The never-reviewed tier keeps the given
  // order, each other tier is pickTasksStateless.
  function pickTasksByReviews<A extends RenderLine>(items: A[]): A[] {
    const cards = cardMemory(memory)
    const count = (item: A) => {
      const card = cards[item.key || '']
      const accepted = (card?.reviews || []).filter(r => r.accepted).length
      return Math.max(accepted, card?.reviewed ? 1 : 0)
    }
    const tiers = _.groupBy(items, count)
    return _.sortBy(Object.keys(tiers).map(Number))
      .flatMap(n => n === 0 ? tiers[n] : pickTasksStateless(tiers[n]))
  }

  // Typing texts, the slow ones more often (docs/2026-11-09-typing-scheduler.md).
  // The never-reviewed go first, in the given order; the rest are
  // pickTasksStateless, its quota and FSRS cards placed as there, the others in
  // typingScores' order, then jittered by up to TYPING_JITTER_PLACES places.
  function pickTasksByTyping<A extends RenderLine>(items: A[]): A[] {
    const cards = cardMemory(memory)
    const [fresh, reviewed] = _.partition(items, item => !cards[item.key || '']?.reviewed)
    const rank = new Map(typingScores(reviewed.map(item => item.key || ''), cards).rows.map((row, index) => [row.key, index]))

    return [...fresh, ...pickTasksStateless(reviewed, undefined, as => jitterPlaces(_.sortBy(as, item => rank.get(item.key || '')), TYPING_JITTER_PLACES))]
  }

  // `f()`, kept in memory under `name`. An evaluation rolls it and stores it;
  // a subdeck's (context `recall`) reuses the stored one instead, so it sees
  // what the root deck showed.
  function remember<A>(name: string, f: () => A): A {
    const remembered: Record<string, any> = memory.get('remembered') || {}
    if (context.get('recall') && Object.hasOwn(remembered, name)) return remembered[name]
    const value = f()
    memory.set('remembered', { ...remembered, [name]: value })
    return value
  }

  // state

  function block(name: string, ...args: any): string[] {
    return blockLines(name, ...args).map(rl => rl.contents)
  }

  function blockLines(name: string, ...args: any): RenderLine[] {
    const lookup = context.get(`${name}`)
    if (!lookup) return [errorLine(`block('${name}') == ${lookup}`)]
    const lookupChecked = lookup as (...args: any) => RenderLine[]
    return lookupChecked(...args)
  }

  // The block's lines ordered as its subdeck is: schedule-sorted, unless the
  // block's order says otherwise. What `name*` expands to; `prefix@name*`
  // prefixes the lines first, as `scheduleBlocks('prefix@name')` does.
  function blockDeck(name: string, prefix: string | null = null): RenderLine[] {
    const lines = prefix === null ? blockLines(name) : blockLines(name).map(rl => prefixRenderLine(prefix, rl))
    const order: BlockOrder | null = context.get(`order-${name}`)?.() ?? null
    if (order === 'shuffled' || order === 'unscheduled') return lines
    if (order === 'unscheduleNew') return pickTasksKeepNew(lines)
    if (order === 'byReviews') return pickTasksByReviews(lines)
    if (order === 'typingSchedule') return pickTasksByTyping(lines)
    return pickTasksStateless(lines)
  }

  function zipBlocksDiv(names: string, div: number, ...args: any): any[string] {
    const zipped = zipT(...s(names).map(name => divide(block(name, ...args), div)))
    return zipped.flat().flat()
  }

  // function pickBlock(name: string, n?: number | 'full'): string[] {
  //   if (n == 0) return []
  //   if (!block(name)) return [`pickBlock: cannot find ${name}`]
  //   if (n === 'full') return block(name) // this is just wrong
  //   return pickTasks(name, block(name), n)
  // }

  function pickLinesStateless(lines: RenderLine[], n: number | 'full', shuffleFactor?: number): RenderLine[] {
    return pickTasksStateless(lines, shuffleFactor).slice(0, n == 'full' ? 10000 : n)
  }

  function zipScheduleBlocks(sentence: string): RenderLine[] {
    return zipInterleave(...s(sentence).map(x => scheduleBlocks(x)))
  }

  // A token is `[prefix@]name[-count][%shuffleFactor]`. The optional `prefix@`
  // applies to that token only, so `scheduleBlocks('pre@tasks-2 other-1')`
  // prefixes the tasks items and leaves `other`'s alone. `%shuffleFactor` is
  // the jitter, as a percentage of the least-recently-reviewed list's length,
  // an item may be moved by (see jitter): `%0` is strict oldest-first.
  function parseScheduleBlocksSentence(sentence: string): string | [string, number | 'full', string | null, number | undefined][] {
    let err

    const parsed = [...sentence.matchAll(/[^ ]+/g)].map(x => x[0]).map(s => {
      const match = s.match(/^(?:([a-z0-9-]+)@)?([a-z0-9-]+?)(?:-(\d+|\*))?(?:%(\d+(?:\.\d+)?))?$/i)

      if (!match) err = "block name not found"
      if (!match![2]) err = "cannot parse block name"

      const count: number | 'full' = match![3] === undefined ? 'full' : parseInt(match![3] || '1', 10)

      const shuffleFactor = match![4] === undefined ? undefined : parseFloat(match![4])

      return [match![2], count, match![1] ?? null, shuffleFactor] satisfies [string, number | 'full', string | null, number | undefined]
    })

    if (err) return `scheduleBlockks: ${err}`

    return parsed
  }

  // Prepend `prefix-` to a line's key and, in step, to its contents — so the
  // rendered text keeps matching LineKeyPattern and the key stays derivable
  // from what is shown. A keyless line only gets its contents prefixed.
  // `source.contents` is the pre-substitution template the re-roll path renders
  // from, so it is prefixed too: leaving it bare would make a re-rolled line
  // lose the prefix. Its markers are untouched, keeping the substitutions valid.
  // Anti-prefix: a line starting with `-` opts out — the `-` is stripped
  // instead, so `-shared: …` renders (and records reviews) as `shared` under
  // any prefix.
  function prefixRenderLine(prefix: string, rl: RenderLine): RenderLine {
    const apply = rl.contents.startsWith('-')
      ? (x: string) => x.replace(/^-/, '')
      : (x: string) => `${prefix}-${x}`
    return {
      ...rl,
      contents: apply(rl.contents),
      key: rl.key === null ? null : apply(rl.key),
      source: rl.source === null
        ? null
        : { ...rl.source, contents: apply(rl.source.contents) },
    }
  }

  function scheduleBlocks(sentence: string): RenderLine[] {
    const parsed = parseScheduleBlocksSentence(sentence)
    if (typeof parsed == 'string') return [errorLine(parsed)]
    return parsed.flatMap(([name, amount, prefix, shuffleFactor]) => {
      const lines = blockLines(name)
      // Prefix before scheduling: reviews are recorded under the rendered
      // (prefixed) key, so the cards handed to the scheduler must carry it too.
      const cards = prefix === null ? lines : lines.map(rl => prefixRenderLine(prefix, rl))
      return pickLinesStateless(cards, amount, shuffleFactor)
    })
  }

  // The cards stickied in this session, each evaluated from where the text
  // writes it. A key the text doesn't write (a spawned card's, a card since
  // deleted) comes as a bare key: the session's stored card, if it has one.
  function stickies(): RenderLine[] {
    const cardLine = context.get('cardLine') as ((key: string) => Line | undefined) | undefined
    const evalItem = context.get('evalItem') as (item: Line) => RenderLine[]
    return stickyKeys(syncedCards(memory), context.get('session') ?? '').flatMap(key => {
      const written = cardLine?.(key)
      const evaluated = written ? evalItem(written).filter(l => l.key === key) : []
      return evaluated.length ? evaluated : [{ ...renderLine1(key), key }]
    })
  }

  return {
    context,
    block,
    blockLines,
    blockDeck,
    scheduleBlocks,
    zipBlocksDiv,
    zipScheduleBlocks,
    pickTasksStateless,
    remember,
    stickies,
    glob: (pattern: string) => glob(pattern, context.get('images') || []),
    // Scales the WPM the typing field shows: a number, or a function read each
    // time it is shown. Does nothing where no UI supplies the setter (the CLI).
    shownWpm: (factor: number | (() => number)): void => context.get('setShownWpm')?.(factor),
  }
}
