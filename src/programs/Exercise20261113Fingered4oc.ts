import { parseModalKey } from '../lib/ToneLib'
import { lowestModeShiftGen, serializeModeShift } from '../lib/ToneLibViolin'
import { Card, Fields, specs as scales3ocSpecs, TagGen, tagsWith } from './Exercise20261013Scales3oc'
import { gensOf as fingered3ocGensOf } from './Exercise20261025Fingered3oc'
import type { SourceTag } from './RandomizeLangTypes'
import { desMS, s, shuffle } from './RandomizeLangUtils'

// The S-4ocFingered card: S-3ocFingered over four octaves, always from the bottom
// of the violin — the key's mode on G, G# or Ab, whichever the key spells first
// from G3 — up to the same note on the E string, fingered by the fingerizator.
// One mode per key, so the scales get a tag of their own, rotated by ⏩, and the
// mode is computed from the key and the scale: clicking the key re-derives it.
// `S-4ocFingered: [allKeysMinMaj()]key:show-1:inline:nonrotated [ExFingered4oc.tags(fields, rotating, { scales: 'dia hm mm', inventories: invs })]`

const fourOctaves = 28

const gensOf = (card: Card) => ({
  ...fingered3ocGensOf(card, fourOctaves),
  scale: () => shuffle(s(card.scales)),
  mode: ({ key, scale }) => {
    const mk = parseModalKey(key[0])
    if (!mk) throw new Error(`S-4ocFingered: invalid key ${key[0]}`)
    return [serializeModeShift(lowestModeShiftGen(mk.key, scale[0], fourOctaves))]
  },
  ms: ({ mode }) => mode,
  modeShown: ({ mode }) => {
    const { mode: name, start, end } = desMS(mode[0])
    return [`${name}:${start}${end}`]
  },
}) satisfies Record<string, TagGen>

// The mode prints as its name and first/last fingers (`mix:14`): the scale has
// its own tag, and the shift count only feeds the shifts. No `additional`: only `pos` has one.
// The fingers are the lowest mode's own, so no `start` and `end` to pick them.
// Four fingerings show; clicking the shifts steps through the rest.
const specs = scales3ocSpecs.flatMap(spec =>
  spec.startsWith('mode:') ? ['scale:show-1:inline', 'mode:computed:hide:deps-key:deps-scale', 'modeShown:computed:inline'] :
    ['additional:', 'start:', 'end:'].some(name => spec.startsWith(name)) ? [] :
      spec.startsWith('shifts:') ? [spec.replace(':show-1:', ':show-4:')] : [spec])

export function tags(fields: Fields, rotating: boolean, card: Card): SourceTag[] {
  return tagsWith(gensOf(card), fields, rotating, card, specs)
}
