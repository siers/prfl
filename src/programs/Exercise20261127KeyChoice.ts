import _ from 'lodash'
import { renderChord } from '../lib/IRealPro'
import { fifth, keyAddAccidental, majorMode, modeScale, parseModalKey, rotateModalKey, seventh, sharp, third } from '../lib/ToneLib'
import type { Fields } from './Exercise20261013Scales3oc'
import * as RootMotions from './Exercise20261127RootMotions'
import type { GeneratedTag } from './RandomizeLangTypes'
import { allKeys, allKeysMin, allKeysMinMaj, arrayRotate, s } from './RandomizeLangUtils'

// A choice of keys, clicked through on the card: kMin (allKeysMin), kMaj
// (allKeys), kMinmaj (allKeysMinMaj) or kRm (the RootMotions card), starting
// on `choice`, kMaj by default. The tags are the same for every choice — a click can't add or
// drop one — so a key list leaves the RootMotions tags empty, which renders
// nothing, and puts its keys in `keys`. Clicking `k` rebuilds them all: every
// tag but `k` has `deps-k`.
// `back` is noBack or back, clicked between. Under back the hidden `chords`
// tag holds the keys as a progression, a bar of each key's chord from the current
// key round, which brings up the chord chart and its backing track; under noBack
// it is empty and there is no chart. `qual`, under kRm only, says which chord
// (a key list leaves it empty and takes id): id (the default),
// the tonic triad (C, A-); add7, with the seventh the key has (C^7, A-7); dom, the
// key's V7 (G7, E7). ⏩ leaves `chords` alone, so
// the backing plays on: it is rebuilt only when a click redraws the keys.
// `Keys: #buttons #br [keyChoice('kRm')]`

export const choices = s(`kMin kMaj kMinmaj kRm`)

const keyLists: Record<string, () => string[]> = { kMin: allKeysMin, kMaj: allKeys, kMinmaj: allKeysMinMaj }

// every field a click can change, bar `keys` itself, whose ⏩ would stop the backing
const chordsDeps = ['k', 'back', 'qual', 'mode', 'size', 'dir', 'seed', 'eqOrder', 'eq'].map(d => `deps-${d}`)

export const quals = s(`id add7 dom`)

// the key's chord, from its scale: C id = C, Am add7 = A-7; dom is the V7, on
// the scale's fifth degree, spelled as the key spells it, a minor key's with
// its third raised (harmonic minor): C dom = G7, Am dom = E7, F# dom = C#7
export function keyChord(key: string, qual: string): string {
  const mk = parseModalKey(key)
  if (!mk) throw new Error(`keyChoice: invalid key ${key}`)
  const scale = modeScale(mk)
  if (qual === 'id') return renderChord(scale, [third, fifth])
  if (qual === 'add7') return renderChord(scale, [third, fifth, seventh])
  const five = modeScale(rotateModalKey(mk, 5))
  return renderChord(mk.mode === majorMode ? five : keyAddAccidental(five, third, sharp), [third, fifth, seventh])
}

// a bar of each key's chord: C Am id → | C | A- |, add7 → | C^7 | A-7 |
export const progression = (keys: string[], qual: string = 'id'): string =>
  keys.length === 0 ? '' : `| ${keys.map(k => keyChord(k, qual)).join(' | ')} |`

export function tags(fields: Fields, rotating: boolean, choice: string = 'kMaj'): GeneratedTag[] {
  const k = rotating && fields.k?.length ? fields.k : arrayRotate([...choices], Math.max(0, choices.indexOf(choice)))
  const back = rotating && fields.back?.length ? fields.back : s(`noBack back`)
  const rm = RootMotions.tags(fields, rotating && k[0] === 'kRm')
  // only kRm offers it, so a key list leaves it empty and backs with triads
  const qual = k[0] !== 'kRm' ? [] : rotating && fields.qual?.length ? fields.qual : quals
  const list = keyLists[k[0]]
  // the list as it stands while `k` does, so a `back` click charts the keys shown
  const listKeys = !list ? [] : rotating && _.isEqual(_.sortBy(fields.keys || []), _.sortBy(list())) ? fields.keys : list()
  const contents = (g: GeneratedTag) => !list ? g.contents : g.tag === 'keys' ? listKeys : []
  const keys = !list ? rm.find(g => g.tag === 'keys')!.contents : listKeys
  return [
    { tag: 'k', tags: ['stable', 'nonrotated', 'show-1', 'inline'], contents: k },
    { tag: 'back', tags: ['stable', 'nonrotated', 'show-1', 'inline'], contents: back },
    { tag: 'qual', tags: ['stable', 'nonrotated', 'show-1', 'inline', 'deps-k'], contents: qual },
    { tag: 'chords', tags: ['stable', 'nonrotated', 'hide', ...chordsDeps], contents: [back[0] === 'back' ? progression(keys, qual[0] ?? 'id') : ''] },
    ...rm.map(g => ({ ...g, tags: [...(g.tags || []), 'deps-k'], contents: contents(g) })),
  ]
}
