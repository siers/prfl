import { enharmonics, render, semi } from '../lib/ToneLib'
import { stringNames, strings as violinStrings } from '../lib/ToneLibViolin'
import type { StringName } from '../lib/ToneLibViolin'
import { pickWith, randIntWith } from '../lib/Random'

// A slide's length in semitones: a minor sixth to a major tenth.
export const [shortest, longest] = [8, 16]
// How far above its open string a slide may reach.
export const reach = 24

// A random slide on `string` as semis, `[beginning, end]`: `shortest`..`longest` long,
// within `reach` of the open string, up or down.
export function slideSemis(string: StringName, random: () => number = Math.random): [number, number] {
  const base = semi(violinStrings[stringNames.indexOf(string)].base)
  const length = randIntWith(shortest, longest, random)
  const low = randIntWith(base, base + reach - length, random)
  return pickWith([true, false], random) ? [low, low + length] : [low + length, low]
}

// `slideSemis` as `string:beginning:end`, each note in a random one of its plainest
// spellings: `G:Bb3:F#4`.
export function slide(string: StringName, random: () => number = Math.random): string {
  const spell = (s: number) => {
    const spellings = enharmonics(s)
    const plainest = Math.min(...spellings.map(n => Math.abs(n.alter)))
    return render(pickWith(spellings.filter(n => Math.abs(n.alter) == plainest), random))
  }
  return [string, ...slideSemis(string, random).map(spell)].join(':')
}

// One slide per string in `strings`: `slides(shuffleX(`GDAE`, 4))`.
export function slides(strings: StringName[]): string[] {
  return strings.map(string => slide(string))
}
