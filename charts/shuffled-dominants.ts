// Dominant sevenths on all twelve roots, a bar each, shuffled: four rounds of the twelve
// fill a chart's twelve lines. A round never opens on the chord the last one closed on.
// Seeded per chart, so a rerun writes the same charts.
//
//   npx tsx charts/shuffled-dominants.ts   (writes cache/shuffled-dominants.html)

import { writeFileSync } from 'node:fs'
import { Chord, Line, renderHtml, Song } from '../src/lib/IRealPro.ts'
import { seededRandom, shuffleArrayWith } from '../src/lib/Random.tsx'

const charts = 100
const rounds = 4
const barsPerLine = 4

const dominants: Chord[] = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'].map(r => r + '7')

const round = (previous: Chord | undefined, random: () => number): Chord[] => {
  const shuffled = shuffleArrayWith([...dominants], random)
  return shuffled[0] === previous ? round(previous, random) : shuffled
}

const song = (n: number): Song => {
  const random = seededRandom(n)
  const chords = Array.from({ length: rounds }).reduce<Chord[]>((acc) => [...acc, ...round(acc.at(-1), random)], [])
  const lines: Line[] = Array.from({ length: chords.length / barsPerLine },
    (_, i) => ({ bars: chords.slice(i * barsPerLine, (i + 1) * barsPerLine).map(c => [c]) }))
  return { title: `Shuffled Dominants ${n}`, composer: 'perflab', style: 'Medium Swing', key: 'C', lines }
}

const songs = Array.from({ length: charts }, (_, i) => song(i + 1))
writeFileSync(new URL('cache/shuffled-dominants.html', import.meta.url),
  renderHtml('Shuffled Dominants', songs.map(s => ({ label: s.title, songs: [s] }))))
