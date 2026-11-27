import { modulateModalKeySemi, parseModalKey, pitchClass, renderModalKey } from '../lib/ToneLib'
import type { Fields, TagGen } from './Exercise20261013Scales3oc'
import type { GeneratedTag } from './RandomizeLangTypes'
import { arrayRotate, pickRotation, range, s, shuffle, ss } from './RandomizeLangUtils'

// The RootMotions card: a mode (maj, the default, or min), the size of the root motion (rm2m … rm4#) and its
// direction, each held still by ⏩ and changed by a click, and the keys: a
// chain from a random root, moving by that interval in that direction, until
// it is back at its start.
// The direction is dirRand (the default), dirUp or dirDown; dirRand is up or
// down, drawn with the card and kept by the chain until 🔄 draws again.
// The size splits the twelve roots into equivalence classes, one chain each,
// named by opaque ids eq1 … eqN, fixed per class: eq1 is the one holding C.
// `eq` offers the ids as options, in `eqOrder` — eqRand shuffled (the default),
// eqFw a semitone up, eqBw a semitone down — from a random one: clicking it moves to the
// next class. Clicking size or eqOrder rebuilds the options, keeping the
// current class when the new size has it. The keys are the class's chain:
// ⏩ or a click on them moves it on by one key, round the class. Clicking mode,
// size, dir or eq rebuilds them — `eq` picks the class, hidden `start` the
// root within it and `drawnDir` what dirRand means — from the same key when
// the new chain has it. 🔄 draws everything fresh.
// The keys go on a line of their own, after a `br`.
// `RootMotions: #buttons #br [rootMotions()]` (or `ExRootMotions.tags(fields, rotating)`)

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

// the class ids in `eqOrder`, from `current` if the size has it, else from a
// random one: rm3m eqFw = eq1 eq2 eq3, eq2 eq3 eq1 or eq3 eq1 eq2
export function eqOptions(size: string, eqOrder: string, current?: string): string[] {
  const count = classCount(size)
  const ids = range(1, count).map(i => `eq${i}`)
  const ordered = eqOrder === 'eqRand' ? shuffle(ids) : eqOrder === 'eqBw' ? [ids[0], ...ids.slice(1).reverse()] : ids
  const at = current === undefined ? -1 : ordered.indexOf(current)
  return at === -1 ? pickRotation(ordered) : arrayRotate(ordered, at)
}

// the chain of class `eq` (its roots' semitones above C, modulo the class
// count, plus one), from the root `start` picks in it, or from the key on the
// same piano key as the current `keys` when it has one:
// rm3m dirUp, eq2, start 0 = Db E G Bb; with keys E… = E G Bb Db
export function keysOf({ mode, size, dir, drawnDir, start, eq, keys: current }: Fields): string[] {
  const count = classCount(size[0])
  const id = (Number(eq[0].slice('eq'.length)) - 1) % count
  const root = id + count * Math.floor(Number(start[0]) / count)
  const c = parseModalKey(mode[0] === 'min' ? 'Cm' : 'C')!
  const direction = dir[0] === 'dirRand' ? drawnDir[0] : dir[0]
  const keys = chain(renderModalKey(modulateModalKeySemi(c, root)[0]), (direction === 'dirDown' ? -1 : 1) * semisOf(size[0]))
  const on = current?.[0] && parseModalKey(current[0])
  const at = on ? keys.findIndex(k => pitchClass(parseModalKey(k)!.root) === pitchClass(on.root)) : -1
  return at === -1 ? keys : arrayRotate(keys, at)
}

const gens = {
  mode: () => s(`maj min`),
  size: () => shuffle(sizes.map(([size]) => size)),
  dir: () => s(`dirRand dirUp dirDown`),
  drawnDir: () => ss(`dirUp dirDown`),
  start: () => shuffle(range(0, 11)),
  eqOrder: () => s(`eqRand eqFw eqBw`),
  eq: ({ size, eqOrder, eq }) => eqOptions(size[0], eqOrder[0], eq?.[0]),
  br: () => [''],
  keys: keysOf,
} satisfies Record<string, TagGen>

const specs = [
  ['mode', 'stable:nonrotated:show-1:inline'],
  ['size', 'stable:nonrotated:show-1:inline'],
  ['dir', 'stable:nonrotated:show-1:inline'],
  ['drawnDir', 'stable:nonrotated:hide'],
  ['start', 'stable:nonrotated:hide'],
  ['eqOrder', 'stable:nonrotated:show-1:inline'],
  ['eq', 'stable:nonrotated:show-1:inline:deps-size:deps-eqOrder'],
  ['br', 'stable:nonrotated'],
  ['keys', 'show-16:inline:deps-mode:deps-size:deps-dir:deps-eq'],
] as const

// A 🔄 rolls every tag fresh; a rotation (`rotating`) keeps the current values
// of the rolled tags — rolling the empty ones, which `keyChoice` leaves when
// it shows a key list instead — and re-derives the ones with `deps-`, which
// the card takes only when a field they name changed.
export function tags(fields: Fields, rotating: boolean): GeneratedTag[] {
  const resolved: Fields = rotating ? { ...fields } : {}
  return specs.map(([name, flags]) => {
    const derived = flags.split(':').some(f => f.startsWith('deps-'))
    const keep = rotating && !derived && (fields[name]?.length ?? 0) > 0
    resolved[name] = keep ? fields[name] : gens[name](resolved)
    return { tag: name, tags: flags.split(':'), contents: resolved[name] }
  })
}
