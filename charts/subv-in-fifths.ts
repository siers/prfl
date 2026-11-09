// SubV to a tonic, the targets descending in fifths: 2 bars of the tritone substitute of
// the target's dominant, in lydian dominant quality, then 2 bars of the tonic — one chart
// resolving to major tonics, one to minor.
//
//   npx tsx charts/subv-in-fifths.ts   (writes cache/subv-major-in-fifths.html and cache/subv-minor-in-fifths.html)

import { writeFileSync } from 'node:fs'
import { flat, fifth, keyAddAccidental, eleventh, lydianMode, majorMode, minorMode, mixolydianMode, ModalKey, modeScale, modulateModalKeySemi, parseModalKey, renderModalKey, seventh, third } from '../src/lib/ToneLib.ts'
import { Line, renderChord, renderHtml, Song } from '../src/lib/IRealPro.ts'

const fifthDown = 5
const fifthUp = 7
const tritone = 6

// each spelled the way modulateModalKeySemi prefers: fewest accidentals
const nearest = (mk: ModalKey, mode: number, semis: number) => modulateModalKeySemi({ ...mk, mode }, semis)[0]!

// the next target a fifth down from the last, from C around to G
const targets = (from: ModalKey) => Array.from({ length: 12 }).reduce<ModalKey[]>(
  (acc, _, i) => i === 0 ? [from] : [...acc, nearest(acc[i - 1], acc[i - 1].mode, fifthDown)], [])

// the dominant sits a fifth above the target, its substitute a tritone from the dominant
const subV = (target: ModalKey) => nearest(nearest(target, mixolydianMode, fifthUp), lydianMode, tritone)

// lydian with its seventh lowered: the raised fourth of lydian over a dominant seventh
const lydianDominant = (mk: ModalKey) => keyAddAccidental(modeScale(mk), seventh, flat)

const line = (target: ModalKey): Line => ({
  bars: [[renderChord(lydianDominant(subV(target)), [third, fifth, seventh, eleventh])], 'x',
    [renderChord(modeScale(target), [third, fifth])], 'x'],
})

const song = (title: string, mode: number): Song => {
  const keys = targets(nearest(parseModalKey('C')!, mode, 0))
  console.log(keys.map(renderModalKey).join(' '))
  return { title, composer: 'perflab', style: 'Medium Swing', key: renderChord(modeScale(keys[0]), [third, fifth]), lines: keys.map(line) }
}

const write = (file: string, s: Song) =>
  writeFileSync(new URL(`cache/${file}`, import.meta.url), renderHtml(s.title, [{ label: s.title, songs: [s] }]))

write('subv-major-in-fifths.html', song('SubV to Major in Fifths', majorMode))
write('subv-minor-in-fifths.html', song('SubV to Minor in Fifths', minorMode))
