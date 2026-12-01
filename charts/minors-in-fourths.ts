// The twelve minor triads a fourth apart, as the RootMotions card's rm4 dirUp chain from Cm
// spells them: 2 bars each, each once.
//
//   npx tsx charts/minors-in-fourths.ts   (writes cache/minors-in-fourths.html)

import { writeFileSync } from 'node:fs'
import { fifth, minorMode, modeScale, modulateModalKeySemi, parseModalKey, renderModalKey, third } from '../src/lib/ToneLib.ts'
import { Line, renderChord, renderHtml, Song } from '../src/lib/IRealPro.ts'

const fourthUp = 5
const barsPerLine = 4

// fewest accidentals each, as modulateModalKeySemi prefers: Cm Fm Bbm D#m G#m …
const start = { ...parseModalKey('C')!, mode: minorMode }
const keys = Array.from({ length: 12 }, (_, i) => modulateModalKeySemi(start, fourthUp * i)[0]!)
console.log(keys.map(renderModalKey).join(' '))

const bars = keys.flatMap(k => [[renderChord(modeScale(k), [third, fifth])], 'x' as const])
const lines: Line[] = Array.from({ length: Math.ceil(bars.length / barsPerLine) },
  (_, i) => ({ bars: bars.slice(i * barsPerLine, (i + 1) * barsPerLine) }))

const song: Song = { title: 'Minors in Fourths', composer: 'perflab', style: 'Medium Swing', key: 'C-', lines }
writeFileSync(new URL('cache/minors-in-fourths.html', import.meta.url), renderHtml(song.title, [{ label: song.title, songs: [song] }]))
