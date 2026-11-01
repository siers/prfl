import _ from 'lodash'
import { directRange, transpose } from '../lib/Array'
import { enharmonics, renderSheet, semi } from '../lib/ToneLib'
import { stringNames, strings as violinStrings } from '../lib/ToneLibViolin'
import type { StringName } from '../lib/ToneLibViolin'
import { pickWith, randIntWith, shuffleArrayWith } from '../lib/Random'

// A position's base, in semitones above the open string (see the report in ToneLibViolin).
const positionSemis: Record<string, number> = { '1a': 1, '1b': 2, '2a': 3, '2b': 4, '3a': 5, '3b': 6, '4': 7, '5a': 8, '5b': 9, '6a': 10, '6b': 11, '7': 12 }

// A position's chromatic notes, base to base+7, on `strings` (`GD`, `DA`, `AE` or `ALL`)
// as semis in reading order. Each string's 8 split into a low and a high half; every
// other string — which ones by `flip` — starts with its high half; each half is shuffled;
// the halves go G D A E G D A E (E A D G `backwards`), and the notes are dealt from them
// in turn, one from each.
export function semis(strings: string, position: string, flip: number, backwards: boolean = false, random: () => number = Math.random): number[] {
  const ordered = (strings == 'ALL' ? 'GDAE' : strings).split('') as StringName[]
  const names = backwards ? ordered.toReversed() : ordered
  const halves = names.map((name, i) => {
    const base = semi(violinStrings[stringNames.indexOf(name)].base) + positionSemis[position]
    const notes = directRange(base, base + 7)
    return _.chunk((flip + i) % 2 ? notes.toReversed() : notes, 4).map(half => shuffleArrayWith(half, random))
  })
  return transpose(transpose(halves).flat()).flat()
}

// `semis` for the card's `string`, `position`, `flip` (`0`/`1`, at random if missing) and
// `dir` (`forwards`, `backwards` or `dirRand`, either at random) fields, as a sheet of 4-note bars, each note in a random
// one of its spellings.
export function gen(fields: any = {}, random: () => number = Math.random): string {
  const strings = ((fields.string || []).at(0) || 'ALL') as string
  const position = ((fields.position || []).at(0) || '1a') as string
  const dir = ((fields.dir || []).at(0) || 'forwards') as string
  const flipField = (fields.flip || []).at(0) as string | undefined
  const flip = flipField === undefined ? randIntWith(0, 1, random) : parseInt(flipField)
  const backwards = dir == 'backwards' || (dir == 'dirRand' && pickWith([true, false], random))
  const notes = semis(strings, position, flip, backwards, random).map(s => renderSheet(pickWith(enharmonics(s), random)))
  return _.chunk(notes, 4).map(bar => bar.join(' ')).join(' | ')
}
