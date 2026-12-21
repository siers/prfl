import _ from 'lodash'
import { modulateModalKeySemi, parseModalKey, pitchClass, renderModalKey } from '../lib/ToneLib'
import type { Fields, TagGen } from './Exercise20261013Scales3oc'
import type { GeneratedTag } from './RandomizeLangTypes'
import { arrayRotate, pickRotation, range, s, shuffle, shuffleX } from './RandomizeLangUtils'

// The RootMotions card: a mode (maj, the default, or min), the size of the root motion (rm2m … rm4#) and its
// direction, each held still by ⏩ and changed by a click, an rng, and the keys:
// a chain from a root, moving by that interval in that direction, until it is
// back at its start.
// The rng, covered, is one of seed1 … seed20, held still by ⏩; clicking it moves to the
// next. It stands for the random choices: what dirRand means and the class, both
// per size, and the key the chain starts on, per size, class and direction.
// The direction is dirRand (the default), dirUp, dirDown or dirChaos; dirRand is up or
// down, as the rng and the size say; dirChaos is no direction, the class's keys
// in a random order.
// The size splits the twelve roots into equivalence classes, one chain each,
// named by opaque ids eq1 … eqN, fixed per class: eq1 is the one holding C.
// `eq` offers the ids as options, in `eqOrder` — eqRand shuffled (the default),
// eqFw a semitone up, eqBw a semitone down — from the class the rng and the
// size pick, then eqAll, when the size has more than one class: clicking it
// moves to the next class. eqAll is every class's chain, one after another, in
// the order the options go on from it. Clicking size, eqOrder or the
// rng rebuilds the options. The keys are the class's chain: ⏩ or a click on
// them moves it on by one key, round the class. Clicking the rng rebuilds them
// from the key it picks; clicking mode, size, dir or eq, from the same key when
// the new chain has it, else from the key the rng picks. 🔄 draws everything fresh.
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

export const seeds = range(1, 20).map(i => `seed${i}`)

// a number in 0 … n-1 that the seed and `salt` fix: the seed's place in an
// order of the seeds that `salt` shuffles, modulo n, so each number gets every
// n-th seed, and different salts pick unrelated ones
export function seeded(seed: string, salt: string, n: number): number {
  const hash = (s: string) => {
    let h = 2166136261
    for (const c of `${s}/${salt}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
    return Math.imul(h ^ (h >>> 15), 2246822507) >>> 0
  }
  return _.sortBy(seeds, hash).indexOf(seed) % n
}

// the class id the seed picks for the size
export const seededEq = (seed: string, size: string): string => `eq${seeded(seed, size, classCount(size)) + 1}`

const eqIds = (size: string): string[] => range(1, classCount(size)).map(i => `eq${i}`)

// the class ids in `eqOrder`, then eqAll if there is more than one, from
// `current` if the size has it, else from a random one:
// rm3m eqFw = eq1 eq2 eq3 eqAll, eq2 eq3 eqAll eq1, …
export function eqOptions(size: string, eqOrder: string, current?: string): string[] {
  const ids = eqIds(size)
  const all = ids.length > 1 ? ['eqAll'] : []
  const ordered = [...(eqOrder === 'eqRand' ? shuffle(ids) : eqOrder === 'eqBw' ? [ids[0], ...ids.slice(1).reverse()] : ids), ...all]
  const at = current === undefined ? -1 : ordered.indexOf(current)
  return at === -1 ? pickRotation(ordered) : arrayRotate(ordered, at)
}

// the chain of class `eq` (its roots' semitones above C, modulo the class
// count, plus one), from the key on the same piano key as the current `keys`
// when it has one, else from the key the rng picks for the size, class and direction:
// rm3m dirUp eq2 = Db E G Bb, E G Bb Db or …; with keys E… = E G Bb Db.
// dirChaos shuffles the chain, the current key first when it has it.
// eqAll is the chains of the classes after it in `eq`, one after another, each
// as its class alone would be, from the class holding the current key:
// rm3m dirUp eqAll eq2 eq3 eq1 with keys E… = E G Bb Db D F Ab B C Eb F# A.
export function keysOf(f: Fields): string[] {
  if (f.eq[0] !== 'eqAll') return classKeysOf(f)
  const ids = f.eq.length > 1 ? f.eq.slice(1) : eqIds(f.size[0])
  const chains = ids.map(eq => classKeysOf({ ...f, eq: [eq] }))
  const on = f.keys?.[0] && parseModalKey(f.keys[0])
  const at = on ? chains.findIndex(c => pitchClass(parseModalKey(c[0])!.root) === pitchClass(on.root)) : -1
  return arrayRotate(chains, Math.max(0, at)).flat()
}

function classKeysOf({ mode, size, dir, rng, eq, keys: current }: Fields): string[] {
  const count = classCount(size[0])
  const id = (Number(eq[0].slice('eq'.length)) - 1) % count
  const c = parseModalKey(mode[0] === 'min' ? 'Cm' : 'C')!
  const direction = dir[0] === 'dirRand' ? (seeded(rng[0], `dir ${size[0]}`, 2) ? 'dirDown' : 'dirUp') : dir[0]
  const keys = chain(renderModalKey(modulateModalKeySemi(c, id)[0]), (direction === 'dirDown' ? -1 : 1) * semisOf(size[0]))
  const on = current?.[0] && parseModalKey(current[0])
  const at = on ? keys.findIndex(k => pitchClass(parseModalKey(k)!.root) === pitchClass(on.root)) : -1
  if (direction === 'dirChaos') return at === -1 ? shuffle(keys) : [keys[at], ...shuffle(keys.filter((_k, i) => i !== at))]
  return arrayRotate(keys, at === -1 ? seeded(rng[0], `start ${size[0]} ${eq[0]} ${direction}`, keys.length) : at)
}

const eqFromOf = (size: string[], eqOrder: string[], rng: string[]) => `${rng[0]} ${size[0]} ${eqOrder[0]}`

const gens = {
  mode: () => s(`maj min`),
  // five shuffles in a row, so a click can't tell the next size, yet each is a few clicks off
  size: () => shuffleX(sizes.map(([size]) => size), 5),
  dir: () => s(`dirRand dirUp dirDown dirChaos`),
  rng: () => shuffle(seeds),
  eqOrder: () => s(`eqRand eqFw eqBw`),
  // kept as rotated while the rng, size and eqOrder it was drawn for stand
  eq: ({ size, eqOrder, rng, eq, eqFrom }) =>
    eq?.length && eqFrom?.[0] === eqFromOf(size, eqOrder, rng) ? eq : eqOptions(size[0], eqOrder[0], seededEq(rng[0], size[0])),
  eqFrom: ({ size, eqOrder, rng }) => [eqFromOf(size, eqOrder, rng)],
  br: () => [''],
  // from the current key while the rng it was drawn for stands
  keys: ({ keys, keysFrom, ...f }) => keysOf({ ...f, ...(keysFrom?.[0] === f.rng[0] ? { keys } : {}) }),
  keysFrom: ({ rng }) => [rng[0]],
} satisfies Record<string, TagGen>

const specs = [
  ['mode', 'stable:nonrotated:show-1:inline'],
  ['size', 'stable:nonrotated:show-1:inline'],
  ['dir', 'stable:nonrotated:show-1:inline'],
  ['rng', 'stable:nonrotated:show-1:inline:covered'],
  ['eqOrder', 'stable:nonrotated:show-1:inline'],
  ['eq', 'stable:nonrotated:show-1:inline:deps-size:deps-eqOrder:deps-rng'],
  ['eqFrom', 'stable:nonrotated:hide:deps-size:deps-eqOrder:deps-rng'],
  ['keysFrom', 'stable:nonrotated:hide:deps-rng'],
  ['br', 'stable:nonrotated'],
  ['keys', 'show-16:inline:deps-mode:deps-size:deps-dir:deps-eq:deps-rng'],
] as const

// keysFrom goes before the `br`, as a hidden tag last on the line would leave a
// space, but is drawn after the keys, which read the rng it held before
const drawOrder = _.sortBy(specs, ([name]) => name === 'keysFrom')

// A 🔄 rolls every tag fresh; a rotation (`rotating`) keeps the current values
// of the rolled tags — rolling the empty ones, which `keyChoice` leaves when
// it shows a key list instead — and re-derives the ones with `deps-`, which
// the card takes only when a field they name changed.
export function tags(fields: Fields, rotating: boolean): GeneratedTag[] {
  const resolved: Fields = rotating ? { ...fields } : {}
  for (const [name, flags] of drawOrder) {
    const derived = flags.split(':').some(f => f.startsWith('deps-'))
    const keep = rotating && !derived && (fields[name]?.length ?? 0) > 0
    resolved[name] = keep ? fields[name] : gens[name](resolved)
  }
  return specs.map(([name, flags]) => ({ tag: name, tags: flags.split(':'), contents: resolved[name] }))
}
