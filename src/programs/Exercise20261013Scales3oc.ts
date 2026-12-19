import _ from 'lodash'
import { modulateModalKeyString, modulations, parseModalKey } from '../lib/ToneLib'
import { deserializeModeShift, modeShiftEnds, modeShiftGen, serializeModeShift } from '../lib/ToneLibViolin'
import type { Modulation } from '../lib/ToneLib'
import type { InterpolateSubstT, SourceTag } from './RandomizeLangTypes'
import { desMS, forceSignZero, degreeShifts, metroS, modeShifts, powerBoolsInnerBallsFair, range, s, shiftsMD, shuffle } from './RandomizeLangUtils'

// The S-3oc card: three-octave scales in a key, with a subdivision, a focus on
// it, and the shifts for the first mode, from the first and last fingers it is
// played with: `start` and `end` offer the ones the mode's ends can take. The focus picks what the subdivision
// comes with: `offsets`, a starting offset into it; `speed`, a metronome and the
// tempo of the subdivided notes; `subsets`, the subdivision's notes to play (●)
// and leave out (○). The tags of the other two are deleted from the card.
//
// A multi-tag source next to the frozen key it reads. The card hands in the
// scales to deal over the key's modes, and optionally modulations: then the
// modes are dealt in the key moved by one of them. Both are split like `s()`
// splits: on commas if there are any, else spaces, else into characters — so a
// single scale needs its trailing comma, `dia,`. With `degrees` (`d1`, `d1 d3 d5`),
// the scales are dealt over those degrees of the key's own scale instead: `d1` is
// ion for D, aeo for Bm. They split on commas and spaces only, so `d1` needs no comma.
// The shift inventories (`inventories`) split like the scales; the plan keeps them in
// one variable for all the cards that share them.
// `S-3oc: [keyz]key:freeze:inline [ExScales3oc.tags(fields, rotating, { scales: 'dia hm mm', inventories: invs })]`
// `S-3oc-near: [keyz]key:freeze:inline [ExScales3oc.tags(fields, rotating, { scales: 'dia,', inventories: invs, modulations: '-1, +1, +6, sub' })]`

export type Fields = Record<string, InterpolateSubstT>

// The values a tag offers, given the tags resolved before it; undefined deletes the tag.
export type TagGen = (fields: Fields) => InterpolateSubstT | undefined

export type Card = { scales: string, inventories: string, modulations?: string, degrees?: string }

const isModulation = (m: string): m is Modulation => Object.hasOwn(modulations, m)

// The mode a card shows, `aeo`, `lyd.chrom` or `d2.2m`: a serialized mode shift
// without its fingers and counts, and without the scale when it is `dia`.
const modeName = (serMS: string) => serMS.split(':')[0].replace(/\.dia$/, '')
const modeSerialized = (name: string) => name.includes('.') || name === 'pos' ? name : `${name}.dia`

// The ModalKey `keyStr`'s mode `name`, and where it starts and ends on the violin.
const modeOf = (keyStr: string, name: string) => {
  const mk = parseModalKey(keyStr)
  if (!mk) throw new Error(`S-3oc: invalid key ${keyStr}`)
  const { modeNr, mode, scale } = deserializeModeShift(`${modeSerialized(name)}:00;s0:a`, mk.mode)
  return { key: mk.key, modeNr, mode, scale, ...modeShiftEnds(mk.key, modeNr) }
}

const focused = (focus: InterpolateSubstT | undefined, on: string, values: () => InterpolateSubstT) =>
  focus?.[0] === on ? values() : undefined

export const gensOf = ({ scales, inventories, modulations = '', degrees }: Card) => {
  // the plan's JS doesn't type-check the card
  if (typeof inventories !== 'string') throw new Error('S-3oc: the card has no inventories')
  return gensFor({ scales, inventories, modulations, degrees })
}

const gensFor = ({ scales, inventories, modulations = '', degrees }: Card) => ({
  modulation: () => shuffle(s(modulations).filter(isModulation)),
  // `key` moved by the modulation; `-` when it can't be.
  target: ({ key, modulation }) => {
    const mod = modulation[0]
    return [(isModulation(mod) && modulateModalKeyString(key[0], mod)) || '-']
  },
  div: () => s(`1 2 3 4 5 6 8 9 12`),
  focus: () => shuffle(s(`offsets speed subsets`)),
  offset: ({ div, focus }) => focused(focus, 'offsets', () =>
    shuffle(range(1, parseInt(div[0]))).map(o => forceSignZero(Number(o) - 1))),
  metro: ({ focus }) => focused(focus, 'speed', () => metroS(42, 4)),
  per: ({ focus }) => focused(focus, 'speed', () => [`/`]),
  tempo: ({ div, focus, metro }) => focused(focus, 'speed', () => [`${Number(div[0].match(/\d+/)![0]) * Number(metro[0])}`]),
  // Empty for a division of 1, which has no subset but none and all.
  subsets: ({ div, focus }) => focused(focus, 'subsets', () => {
    const balls = shuffle(powerBoolsInnerBallsFair(parseInt(div[0])))
    return balls.length ? balls : ['-']
  }),
  // The `scales`, dealt over the seven modes of the moved key, else the key, or over its `degrees`.
  mode: ({ key, target }) => shuffle(degrees
    ? degreeShifts((target ?? key)[0], s(scales), degrees.split(/[\s,]+/).filter(d => d))
    : modeShifts((target ?? key)[0], s(scales).join(' '))).map(modeName),
  start: ({ key, target, mode }) => shuffle(modeOf((target ?? key)[0], mode[0]).startFingers.map(String)),
  end: ({ key, target, mode }) => shuffle(modeOf((target ?? key)[0], mode[0]).endFingers.map(String)),
  modeBr: () => [''],
  shiftsBr: () => [''],
  inv: () => s(inventories),
  // The serialized mode shift of the mode, played from `start` to `end`.
  ms: ({ key, target, mode, start, end }) => {
    const m = modeOf((target ?? key)[0], mode[0])
    return [serializeModeShift({ ...modeShiftGen(m.key, m.modeNr, m.scale, Number(start[0]), Number(end[0])), mode: m.mode })]
  },
  shifts: ({ ms, inv }) => shiftsMD(ms[0], `${inv[0]}:1-2-34`, '011222233333'),
  additional: ({ ms }) => {
    const additional = desMS(ms[0]).additional
    return additional ? [additional] : undefined
  },
}) satisfies Record<string, TagGen>

export type Gens = ReturnType<typeof gensFor>

type Spec = `${keyof Gens}${'' | `:${string}`}`

// `name:flag:flag`, in card order. A tag reads only the ones before it.
const modulationSpecs: Spec[] = [
  'modulation:inline:show-1:nonrotated',
  'target:computed:inline',
]
export const specs: Spec[] = [
  'div:show-1:inline:nonrotated',
  'focus:show-1:inline:nonrotated',
  // Rolled, so a click steps through them; rolled afresh when div or focus change.
  'offset:show-1:inline:deps-div:deps-focus',
  'metro:show-1:inline',
  'per:inline',
  'tempo:computed:inline',
  'subsets:show-1:inline:deps-div:deps-focus',
  // The mode and its fingers on a line, then the inventory and the shifts.
  'modeBr:br',
  'mode:inline:maxlen-80:show-4',
  // Rolled afresh for a new mode; a click steps through them.
  'start:show-1:inline:deps-key:deps-target:deps-mode',
  'end:show-1:inline:deps-key:deps-target:deps-mode',
  'shiftsBr:br',
  'inv:inline:show-1:nonrotated',
  'ms:computed:hide',
  // Rolled from what it reads, so it re-derives only when one of those changed:
  // rotating the metro keeps the shifts.
  'shifts:computed:show-1:inline:deps-key:deps-target:deps-mode:deps-start:deps-end:deps-inv',
  // Only for a scale with something additional: `pos`.
  'additional:computed:deps-mode',
]

// The card's tags, each made by its generator from the tags before it. A 🔄
// rolls every tag fresh; a rotation (`rotating`) keeps the current values of
// the rolled tags and re-derives only the `computed` ones from them. A tag
// whose generator gives undefined is deleted: its contents are undefined.
export function tags(fields: Fields, rotating: boolean, card: Card): SourceTag[] {
  return tagsWith(gensOf(card), fields, rotating, card)
}

// `tags`, made by other generators, and optionally other specs: a card varying S-3oc.
export function tagsWith(
  gens: Record<string, TagGen>,
  fields: Fields,
  rotating: boolean,
  card: Card,
  cardSpecs: string[] = [...(card.modulations ? modulationSpecs : []), ...specs],
): SourceTag[] {
  const isName = (n: string): n is keyof typeof gens => Object.hasOwn(gens, n)
  const resolved: Fields = { ...fields }
  return cardSpecs.flatMap(spec => {
    const [name, ...flags] = spec.split(':')
    if (!isName(name)) return []
    // A kept tag is deleted too when its generator deletes it now. One with
    // `deps-` flags is kept only while it is offered the same values: else a
    // field it names changed, and the rotation takes the new ones.
    const rolled = gens[name](resolved)
    const offered = fields[name] !== undefined && rolled !== undefined &&
      (!flags.some(f => f.startsWith('deps-')) || _.isEqual([...rolled].sort(), [...fields[name]].sort()))
    const keep = rotating && !flags.includes('computed') && offered
    const contents = keep ? fields[name] : rolled
    if (contents === undefined) delete resolved[name]
    else resolved[name] = contents
    return [{ tag: name, tags: flags, contents }]
  })
}
