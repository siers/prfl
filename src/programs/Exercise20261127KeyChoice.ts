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
// `Keys: #buttons #br [keyChoice('kRm')]`

export const choices = s(`kMin kMaj kMinmaj kRm`)

const keyLists: Record<string, () => string[]> = { kMin: allKeysMin, kMaj: allKeys, kMinmaj: allKeysMinMaj }

export function tags(fields: Fields, rotating: boolean, choice: string = 'kMaj'): GeneratedTag[] {
  const k = rotating && fields.k?.length ? fields.k : arrayRotate([...choices], Math.max(0, choices.indexOf(choice)))
  const rm = RootMotions.tags(fields, rotating && k[0] === 'kRm')
  const list = keyLists[k[0]]
  const contents = (g: GeneratedTag) => !list ? g.contents : g.tag === 'keys' ? list() : []
  return [
    { tag: 'k', tags: ['stable', 'nonrotated', 'show-1', 'inline'], contents: k },
    ...rm.map(g => ({ ...g, tags: [...(g.tags || []), 'deps-k'], contents: contents(g) })),
  ]
}
