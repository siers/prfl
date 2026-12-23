import _ from 'lodash'
import { renderChord } from '../lib/IRealPro'
import { addAccidental, enharmonicFewestAccidentals, fifth, keyAddAccidental, majorMode, modeScale, parseModalKey, renderN, rotateModalKey, semi, seventh, sharp, third } from '../lib/ToneLib'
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
// it is empty and there is no chart. `qual` says which chord, under every choice,
// kept across `k` clicks: id (the default), the tonic triad (C, A-); add7, with the
// seventh the key has (C^7, A-7); dom, the key's V7 (G7, E7); pfx2, pfx5 and pfx25,
// the add7 chord led into by the key's ii, its V7, or both, a bar each, the add7
// held for two bars after both: | D-7 | C^7 |, | E7 | A-7 |, | Bh7 | E7 | A-7 | A-7 |;
// pfxAlt, as pfx5 with the V7 altered: | G7alt | C^7 |; pfxDim, led into by the
// diminished seventh on its leading tone: | Bo7 | C^7 |, | G#o7 | A-7 |. `chords` follows `keys`,
// except that a rotation of them — ⏩, or a click on `keys` — leaves it alone, so the
// backing plays on; a click that redraws the keys, or holding `keys`, rebuilds it.
// A `fold` tag gives the card its 🔼, to hide all of this. The params are `small`,
// beside the keys. Written `nonrotated` (`[keyChoice()]:nonrotated`), the card's
// ⏩ leaves every one of its fields alone, the keys too, so a ⏩ meant for the
// card's other fields keeps the key; a click on `keys` still rotates them.
// `Keys: #buttons #br [keyChoice('kRm')]`

export const choices = s(`kMin kMaj kMinmaj kRm`)

const keyLists: Record<string, () => string[]> = { kMin: allKeysMin, kMaj: allKeys, kMinmaj: allKeysMinMaj }

// every field a click or a hold can change
const chordsDeps = ['k', 'back', 'qual', 'keys', 'mode', 'size', 'dir', 'rng', 'eqOrder', 'eq'].map(d => `deps-${d}`)

// the RootMotions params are small, beside the keys
const rmFlags = (tag: string): string[] => tag === 'keys' || tag === 'br' ? [] : ['small']

const barsOf = (chords: string): string[] => chords.split('|').map(b => b.trim()).filter(b => b.length > 0)

// whether `b` is `a` started from another bar: | C | F | G | → | F | G | C |
export function isRotation(a: string, b: string): boolean {
  const x = barsOf(a), y = barsOf(b)
  return x.length === y.length && x.some((_bar, i) => _.isEqual([...x.slice(i), ...x.slice(0, i)], y))
}

export const quals = s(`id add7 dom pfx2 pfx5 pfx25 pfxAlt pfxDim`)

// the key's chord, from its scale: C id = C, Am add7 = A-7; dom is the V7, on
// the scale's fifth degree, spelled as the key spells it, a minor key's with
// its third raised (harmonic minor): C dom = G7, Am dom = E7, F# dom = C#7;
// ii is the seventh chord on the second degree: C ii = D-7, Am ii = Bh7; alt is
// dom altered: C alt = G7alt; dim is the diminished seventh on the seventh degree, a
// minor key's raised: C dim = Bo7, Am dim = G#o7. Chord names take one accidental, so a
// double sharp is respelled: G#m dim = Go7, not F##o7
export function keyChord(key: string, qual: string): string {
  const mk = parseModalKey(key)
  if (!mk) throw new Error(`keyChoice: invalid key ${key}`)
  const scale = modeScale(mk)
  if (qual === 'id') return renderChord(scale, [third, fifth])
  if (qual === 'add7') return renderChord(scale, [third, fifth, seventh])
  if (qual === 'alt') return `${keyChord(key, 'dom')}alt`
  if (qual === 'dim') {
    const leading = mk.mode === majorMode ? scale[seventh] : addAccidental(scale[seventh], sharp)
    return `${renderN(Math.abs(leading.alter) > 1 ? enharmonicFewestAccidentals(semi(leading)) : leading)}o7`
  }
  if (qual === 'ii') return renderChord(modeScale(rotateModalKey(mk, 2)), [third, fifth, seventh])
  const five = modeScale(rotateModalKey(mk, 5))
  return renderChord(mk.mode === majorMode ? five : keyAddAccidental(five, third, sharp), [third, fifth, seventh])
}

// the bars a key gets under each qual, as keyChord's quals
const qualBars: Record<string, string[]> = {
  pfx2: ['ii', 'add7'], pfx5: ['dom', 'add7'], pfx25: ['ii', 'dom', 'add7', 'add7'], pfxAlt: ['alt', 'add7'],
  pfxDim: ['dim', 'add7'],
}

// the key's bars: C Am id → | C | A- |, add7 → | C^7 | A-7 |, pfx25 → | D-7 | G7 | C^7 | C^7 | Bh7 | E7 | A-7 | A-7 |
export const progression = (keys: string[], qual: string = 'id'): string =>
  keys.length === 0 ? '' : `| ${keys.flatMap(k => (qualBars[qual] ?? [qual]).map(q => keyChord(k, q))).join(' | ')} |`

export function tags(fields: Fields, rotating: boolean, choice: string = 'kMaj', nonrotated: boolean = false): GeneratedTag[] {
  const k = rotating && fields.k?.length ? fields.k : arrayRotate([...choices], Math.max(0, choices.indexOf(choice)))
  const back = rotating && fields.back?.length ? fields.back : s(`noBack back`)
  const rm = RootMotions.tags(fields, rotating && k[0] === 'kRm')
  // a card stored with other quals takes today's, from the one it shows
  const qual = rotating && fields.qual?.length && _.isEqual(_.sortBy(fields.qual), _.sortBy(quals))
    ? fields.qual : arrayRotate([...quals], Math.max(0, quals.indexOf(fields.qual?.[0] ?? '')))
  const list = keyLists[k[0]]
  // the list as it stands while `k` does, so a `back` click charts the keys shown
  const listKeys = !list ? [] : rotating && _.isEqual(_.sortBy(fields.keys || []), _.sortBy(list())) ? fields.keys : list()
  const contents = (g: GeneratedTag) => !list ? g.contents : g.tag === 'keys' ? listKeys : []
  const keys = !list ? rm.find(g => g.tag === 'keys')!.contents : listKeys
  const chords = back[0] === 'back' ? progression(keys, qual[0]) : ''
  // the chords as they stand, while the keys are only rotated
  const kept = rotating && fields.chords?.[0] && chords && isRotation(fields.chords[0], chords) ? fields.chords[0] : chords
  const held = (g: GeneratedTag): GeneratedTag => nonrotated && !(g.tags || []).includes('nonrotated') ? { ...g, tags: [...(g.tags || []), 'nonrotated'] } : g
  return [
    { tag: 'fold', tags: ['stable', 'nonrotated', 'inline'], contents: [''] },
    { tag: 'k', tags: ['stable', 'nonrotated', 'show-1', 'inline', 'small'], contents: k },
    { tag: 'back', tags: ['stable', 'nonrotated', 'show-1', 'inline', 'small'], contents: back },
    { tag: 'qual', tags: ['stable', 'nonrotated', 'show-1', 'inline', 'small', 'deps-k'], contents: qual },
    { tag: 'chords', tags: ['stable', 'nonrotated', 'hide', ...chordsDeps], contents: [kept] },
    ...rm.map(g => held({ ...g, tags: [...(g.tags || []), ...rmFlags(g.tag), 'deps-k'], contents: contents(g) })),
  ]
}
