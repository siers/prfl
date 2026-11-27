import { modulateModalKeySemi, parseModalKey, renderModalKey } from '../lib/ToneLib'
import type { Fields, TagGen } from './Exercise20261013Scales3oc'
import type { GeneratedTag } from './RandomizeLangTypes'
import { arrayRotate, pickRotation, range, shuffle, ss } from './RandomizeLangUtils'

// The RootMotions card: a mode (maj/min), the size of the root motion (rm2m … rm4#) and its
// direction, each held still by ⏩ and changed by a click, and the keys: a
// chain from a random root, moving by that interval in that direction, until
// it is back at its start.
// The direction is dirUp, dirDown or dirRand: up or down, drawn with the card
// and kept by the chain until 🔄 draws again.
// The size splits the twelve roots into equivalence classes, one chain each,
// named by opaque ids eq1 … eqN, fixed per class: eq1 is the one holding C.
// `eq` offers the ids as options, in `eqOrder` — eqFw a semitone up, eqBw a
// semitone down, eqRand shuffled — from a random one: clicking it moves to the
// next class. The keys are computed from the fields, so a click on any tag
// re-derives them: `eq` picks the class, hidden `start` the root within it and
// `drawnDir` what dirRand means; hidden `step` counts ⏩, each moving the chain
// on by one key, round the class. 🔄 draws everything fresh.
// The keys go on a line of their own, after a `br`.
// `RootMotions: #buttons #br [ExRootMotions.tags(fields, rotating)]`

// interval shorthand, prefixed `rm` (root motion) so 4 reads as a 4th, not a
// number; semitones. A list, as an object would order a numeric key first.
export const sizes: [string, number][] = [['rm2m', 1], ['rm2M', 2], ['rm3m', 3], ['rm3M', 4], ['rm4', 5], ['rm4#', 6]]
const semisOf = (size: string): number => sizes.find(([s]) => s === size)![1]

// `start`, then the keys `semis` apart, each spelled with the fewest accidentals,
// up to the one before `start` comes round again: 3m up from C = C Eb F# A
export function chain(start: string, semis: number): string[] {
  const first = parseModalKey(start)
  if (!first) throw new Error(`RootMotions: invalid key ${start}`)
  const length = 12 / gcd(12, Math.abs(semis) % 12 || 12)
  return Array.from({ length }, (_, i) => renderModalKey(modulateModalKeySemi(first, semis * i)[0]))
}

const gcd = (a: number, b: number): number => b === 0 ? a : gcd(b, a % b)

const classCount = (size: string): number => gcd(12, semisOf(size))

// the class ids in `eqOrder`, from a random one: rm3m eqFw = eq1 eq2 eq3, eq2 eq3 eq1 or eq3 eq1 eq2
export function eqOptions(size: string, eqOrder: string): string[] {
  const count = classCount(size)
  const ids = range(1, count).map(i => `eq${i}`)
  const ordered = eqOrder === 'eqRand' ? shuffle(ids) : eqOrder === 'eqBw' ? [ids[0], ...ids.slice(1).reverse()] : ids
  return pickRotation(ordered)
}

// the chain of class `eq` (its roots' semitones above C, modulo the class
// count, plus one), from the root `start` picks in it, moved on by `step`:
// rm3m dirUp, eq2, start 0, step 1 = E G Bb Db
export function keysOf({ mode, size, dir, drawnDir, start, step, eq }: Fields): string[] {
  const count = classCount(size[0])
  const id = (Number(eq[0].slice('eq'.length)) - 1) % count
  const root = id + count * Math.floor(Number(start[0]) / count)
  const c = parseModalKey(mode[0] === 'min' ? 'Cm' : 'C')!
  const direction = dir[0] === 'dirRand' ? drawnDir[0] : dir[0]
  const keys = chain(renderModalKey(modulateModalKeySemi(c, root)[0]), (direction === 'dirDown' ? -1 : 1) * semisOf(size[0]))
  return arrayRotate(keys, Number(step[0]) % keys.length)
}

const gens = {
  mode: () => shuffle(ss(`maj min`)),
  size: () => shuffle(sizes.map(([size]) => size)),
  dir: () => shuffle(ss(`dirUp dirDown dirRand`)),
  drawnDir: () => shuffle(ss(`dirUp dirDown`)),
  start: () => shuffle(range(0, 11)),
  step: () => range(0, 11),
  eqOrder: () => shuffle(ss(`eqFw eqBw eqRand`)),
  eq: ({ size, eqOrder }) => eqOptions(size[0], eqOrder[0]),
  br: () => [''],
  keys: keysOf,
} satisfies Record<string, TagGen>

const specs = [
  ['mode', 'stable:nonrotated:show-1:inline'],
  ['size', 'stable:nonrotated:show-1:inline'],
  ['dir', 'stable:nonrotated:show-1:inline'],
  ['drawnDir', 'stable:nonrotated:hide'],
  ['start', 'stable:nonrotated:hide'],
  ['step', 'stable:hide'],
  ['eqOrder', 'stable:nonrotated:show-1:inline'],
  ['eq', 'stable:nonrotated:show-1:inline'],
  ['br', 'stable:nonrotated'],
  ['keys', 'computed:show-4:inline'],
] as const

// A 🔄 rolls every tag fresh; a rotation (`rotating`) keeps the current values
// of the rolled tags and re-derives the `computed` ones from them.
export function tags(fields: Fields, rotating: boolean): GeneratedTag[] {
  const resolved: Fields = { ...fields }
  return specs.map(([name, flags]) => {
    const keep = rotating && !flags.split(':').includes('computed') && fields[name] !== undefined
    resolved[name] = keep ? fields[name] : gens[name](resolved)
    return { tag: name, tags: flags.split(':'), contents: resolved[name] }
  })
}
