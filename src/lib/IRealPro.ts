// iReal Pro charts as data, compiled to the `irealbook://` import URL and a page of links.
//
// The protocol: https://www.irealpro.com/ireal-pro-custom-chord-chart-protocol
//
//   irealbook://Title=Composer=Style=Key=n=Progression[=Title=Composer=…]
//
// Six `=`-separated fields per song; chaining songs in one URL imports a playlist.
// The progression is a grid of cells, 16 per line and at most 12 lines. A chord or a
// space takes a cell, barlines, time signatures and section marks take none, so a
// 4/4 bar is 4 cells and a line is 4 bars. `x` repeats the previous bar.

import { eleventh, ninth, Note, octave, renderN, scaleSemis, thirteenth } from './ToneLib.ts'

export type Chord = string  // root, quality, bass, as iReal spells them: C, F#-7, Bb7/D, C^7
export type Bar = Chord[] | 'x'
export type Section = 'A' | 'B' | 'C' | 'D' | 'V' | 'i'

export interface Line {
  bars: Bar[],
  section?: Section,
  open?: '[' | '{' | '|',
  close?: ']' | '}' | '|' | 'Z',
}

export interface Song {
  title: string,
  composer: string,
  style: string,  // Medium Swing, Ballad, Bossa Nova, …
  key: string,    // Ab, or D- for minor
  time?: string,  // 44, 34, 68
  lines: Line[],
}

// qualities by the semitones of the third, fifth and (if stacked) seventh above the root
const qualities: Record<string, string> = {
  '4,7': '', '3,7': '-', '3,6': 'o', '4,8': '+',
  '4,7,10': '7', '4,7,11': '^7', '3,7,10': '-7', '3,7,11': '-^7', '3,6,10': 'h7', '3,6,9': 'o7', '4,8,10': '7#5',
}

// tensions are named only when altered: a natural 9, 11 or 13 has no name here yet
const tensions: Record<number, Record<number, string>> = {
  [ninth]: { 1: 'b9', 3: '#9' },
  [eleventh]: { 6: '#11' },
  [thirteenth]: { 8: 'b13' },
}

// the chord stacked on the scale's first note from these steps of it (ToneLib's third,
// fifth, seventh, ninth, eleventh, thirteenth), named by how far each sits above the root:
// third + fifth of C aeolian = C-, + seventh + eleventh of Db lydian dominant = Db7#11
export function renderChord(scale: Note[], steps: number[]): Chord {
  const semis = scaleSemis(scale)
  const at = (step: number) => semis[step % octave]
  const chordTones = steps.filter(s => s < octave)
  const quality = qualities[chordTones.map(at).join(',')]
  if (quality === undefined) throw new Error(`no quality for steps ${chordTones} of ${scale.map(renderN)}`)

  const named = steps.filter(s => s >= octave).map(s => {
    const name = tensions[s]?.[at(s)]
    if (name === undefined) throw new Error(`no tension for step ${s} of ${scale.map(renderN)}`)
    return name
  })
  return renderN(scale[0]) + quality + named.join('')
}

export const cellsPerBar = 4
export const cellsPerLine = 16
export const maxLines = 12

// chords spread evenly over the bar's cells; chords in adjacent cells take a comma,
// which separates them without spending a cell
export function renderBar(bar: Bar): string {
  if (bar === 'x') return 'x'.padEnd(cellsPerBar)
  if (bar.length > cellsPerBar) throw new Error(`bar has ${bar.length} chords, room for ${cellsPerBar}`)

  const cells: (Chord | null)[] = Array(cellsPerBar).fill(null)
  bar.forEach((chord, i) => { cells[Math.floor(i * cellsPerBar / bar.length)] = chord })
  return cells.map((c, i) => c === null ? ' ' : c + (cells[i + 1] ? ',' : '')).join('')
}

// the first line opens with a double barline and the last closes with the final one,
// unless the line says otherwise
export function renderLine(line: Line, first: boolean, last: boolean, time?: string): string {
  const cells = line.bars.length * cellsPerBar
  if (cells > cellsPerLine) throw new Error(`line has ${cells} cells, room for ${cellsPerLine}`)

  const open = line.open ?? (first ? '[' : '')
  const close = line.close ?? (last ? 'Z' : '|')
  const marks = (first && time ? `T${time}` : '') + (line.section ? `*${line.section}` : '')
  return marks + open + line.bars.map(renderBar).join('|') + close
}

export function renderProgression(song: Song): string {
  const { lines, time = '44' } = song
  if (lines.length > maxLines) throw new Error(`${song.title} has ${lines.length} lines, room for ${maxLines}`)

  return lines.map((line, i) => renderLine(line, i === 0, i === lines.length - 1, time)).join('')
}

export function songFields(song: Song): string[] {
  const fields = [song.title, song.composer, song.style, song.key, 'n', renderProgression(song)]
  const bad = fields.find(f => f.includes('='))
  if (bad !== undefined) throw new Error(`"${bad}": a field cannot hold "=", it separates fields`)
  return fields
}

// each field encoded on its own, so `#` in F# cannot end the URL as a fragment
export function irealbookUrl(songs: Song[]): string {
  return 'irealbook://' + songs.flatMap(songFields).map(encodeURIComponent).join('=')
}

export interface Link {
  label: string,
  songs: Song[],  // one song imports a chart, several a playlist
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

// a page to open on the device running iReal Pro: tapping a link imports it
export function renderHtml(title: string, links: Link[]): string {
  const items = links.map(l => `<li><a href="${irealbookUrl(l.songs)}">${escapeHtml(l.label)}</a></li>`).join('\n')
  return `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${escapeHtml(title)}</title>
<body style="font:18px system-ui;padding:16px">
<h1>${escapeHtml(title)}</h1>
<ul>
${items}
</ul>
`
}

// ---- Reading charts back ----
//
// iReal Pro shares charts as `irealb://` URLs, not the `irealbook://` ones written above.
// Each song is ten `=`-separated fields, songs are joined by `===` and a playlist's name
// comes last:
//
//   irealb://Title=Composer==Style=Key=?=Chart=CompStyle=Bpm=Repeats
//
// The chart field is scrambled: it starts with `1r34LbKcu7`, and each 50-character chunk
// but the last has its first and last 5 characters swapped end for end, and characters
// 10–23 swapped with 26–39. Some common runs are then abbreviated (`XyQ` for three spaces).

export interface ReadSong {
  title: string,
  composer: string,
  style: string,
  key: string,
  compStyle: string,  // the accompaniment style, Jazz-Gypsy Jazz
  bpm: number | null,  // null for the style's default
  repeats: number | null,
  chart: string,  // the unscrambled chart, in the notation `renderProgression` writes
}

const scrambledPrefix = '1r34LbKcu7'

function unscrambleChunk(chunk: string): string {
  const cs = chunk.split('')
  const swap = (i: number) => { [cs[i], cs[49 - i]] = [cs[49 - i], cs[i]] }
  for (let i = 0; i < 5; i++) swap(i)
  for (let i = 10; i < 24; i++) swap(i)
  return cs.join('')
}

export function unscramble(chart: string): string {
  if (!chart.startsWith(scrambledPrefix)) return chart
  let rest = chart.slice(scrambledPrefix.length)
  let out = ''
  while (rest.length > 51) {
    const chunk = rest.slice(0, 50)
    rest = rest.slice(50)
    out += rest.length < 2 ? chunk : unscrambleChunk(chunk)
  }
  return (out + rest).replace(/XyQ/g, '   ').replace(/LZ/g, ' |').replace(/Kcl/g, '| x')
}

const toNumber = (s: string | undefined) => s && /^\d+$/.test(s) ? Number(s) : null

export function readIrealbUrl(url: string): ReadSong[] {
  const body = decodeURIComponent(url.replace(/^irealb(ook)?:\/\//, ''))
  const parts = body.split('===')
  const songs = parts.length > 1 ? parts.slice(0, -1) : parts
  return songs.map(part => {
    const [title, composer, , style, key, , chart, compStyle, bpm, repeats] = part.split('=')
    return { title, composer, style, key, compStyle: compStyle ?? '', bpm: toNumber(bpm), repeats: toNumber(repeats), chart: unscramble(chart ?? '') }
  })
}

// A bar of a read chart. An `x` bar repeats the bar before it, as written, and keeps
// `repeat` to say so; `(E7)` is an alternate chord, printed small above the bar.
export interface ReadBar {
  chords: Chord[],
  alternates: Chord[],
  repeat?: true,
  section?: string,
  ending?: number,     // N1, N2: the bar that starts that ending
  repeatStart?: true,  // `{` opens the bar
  repeatEnd?: true,    // `}` closes it
  comment?: string,
}

// iReal's own tokens are skipped: T44 time signatures, s/l chord sizes, Q coda, S segno,
// f fermata, Y vertical space, U end, and the W (invisible) and p (slash) chords.
const chartToken = /T\d\d|\*[A-Za-z]|N\d|<[^>]*>|\([^)]*\)|[A-G][b#]?[^\s|[\]{}(),<]*|[[\]{}|Z]|./g

export function readBars(chart: string): ReadBar[] {
  const bars: ReadBar[] = []
  let bar: ReadBar = { chords: [], alternates: [] }
  const close = () => {
    const empty = bar.chords.length === 0 && !bar.repeat && !bar.comment && !bar.ending
    if (!empty) bars.push(bar)
    else if (bar.repeatEnd && bars.length > 0) bars[bars.length - 1].repeatEnd = true
    bar = { chords: [], alternates: [], ...(bar.section && empty ? { section: bar.section } : {}) }
  }
  for (const token of chart.match(chartToken) ?? []) {
    if (token === '{') { close(); bar.repeatStart = true }
    else if (token === '}') { bar.repeatEnd = true; close() }
    else if (/^[[\]|Z]$/.test(token)) close()
    else if (token.startsWith('*')) bar.section = token.slice(1)
    else if (/^N\d$/.test(token)) bar.ending = Number(token[1])
    else if (token.startsWith('<')) bar.comment = token.slice(1, -1).trim()
    else if (token.startsWith('(')) bar.alternates.push(token.slice(1, -1))
    else if (token === 'x') { bar.repeat = true; bar.chords = bars.at(-1)?.chords ?? [] }
    else if (token === 'n') bar.chords = []
    else if (/^[A-G]/.test(token)) bar.chords.push(token)
  }
  close()
  return bars
}

// The bars in the order they are played: a `}` goes back to the last `{` (or the start)
// once, and the second time round the first ending is skipped for the second.
export function playOrder(bars: ReadBar[]): ReadBar[] {
  const out: ReadBar[] = []
  let start = 0
  let second = false
  let i = 0
  while (i < bars.length) {
    const b = bars[i]
    if (b.repeatStart && i !== start) { start = i; second = false }
    if (second && b.ending === 1) {
      i = bars.findIndex((x, j) => j > i && x.ending === 2)
      second = false
      if (i < 0) break
      continue
    }
    out.push(b)
    if (b.repeatEnd && !second) { second = true; i = start; continue }
    if (b.repeatEnd) second = false
    i++
  }
  return out
}

// `| G | G | G-7 | C7 |`, the text a `chords` field takes; `n` for a bar of no chord
export function progressionText(bars: ReadBar[]): string {
  return '| ' + bars.map(b => b.chords.length > 0 ? b.chords.join(' ') : 'n').join(' | ') + ' |'
}
