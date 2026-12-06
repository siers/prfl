import _ from 'lodash'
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
// tag holds the keys as a progression, a bar of each tonic chord (C^7, A-7) from
// the current key round, which brings up the chord chart and its backing track;
// under noBack it is empty and there is no chart. ⏩ leaves `chords` alone, so
// the backing plays on: it is rebuilt only when a click redraws the keys.
// `Keys: #buttons #br [keyChoice('kRm')]`

export const choices = s(`kMin kMaj kMinmaj kRm`)

const keyLists: Record<string, () => string[]> = { kMin: allKeysMin, kMaj: allKeys, kMinmaj: allKeysMinMaj }

// every field a click can change, bar `keys` itself, whose ⏩ would stop the backing
const chordsDeps = ['k', 'back', 'mode', 'size', 'dir', 'seed', 'eqOrder', 'eq'].map(d => `deps-${d}`)

// a bar of each key's tonic seventh chord: C Am → | C^7 | A-7 |
export const progression = (keys: string[]): string =>
  keys.length === 0 ? '' : `| ${keys.map(k => k.endsWith('m') ? `${k.slice(0, -1)}-7` : `${k}^7`).join(' | ')} |`

export function tags(fields: Fields, rotating: boolean, choice: string = 'kMaj'): GeneratedTag[] {
  const k = rotating && fields.k?.length ? fields.k : arrayRotate([...choices], Math.max(0, choices.indexOf(choice)))
  const back = rotating && fields.back?.length ? fields.back : s(`noBack back`)
  const rm = RootMotions.tags(fields, rotating && k[0] === 'kRm')
  const list = keyLists[k[0]]
  // the list as it stands while `k` does, so a `back` click charts the keys shown
  const listKeys = !list ? [] : rotating && _.isEqual(_.sortBy(fields.keys || []), _.sortBy(list())) ? fields.keys : list()
  const contents = (g: GeneratedTag) => !list ? g.contents : g.tag === 'keys' ? listKeys : []
  const keys = !list ? rm.find(g => g.tag === 'keys')!.contents : listKeys
  return [
    { tag: 'k', tags: ['stable', 'nonrotated', 'show-1', 'inline'], contents: k },
    { tag: 'back', tags: ['stable', 'nonrotated', 'show-1', 'inline'], contents: back },
    { tag: 'chords', tags: ['stable', 'nonrotated', 'hide', ...chordsDeps], contents: [back[0] === 'back' ? progression(keys) : ''] },
    ...rm.map(g => ({ ...g, tags: [...(g.tags || []), 'deps-k'], contents: contents(g) })),
  ]
}
