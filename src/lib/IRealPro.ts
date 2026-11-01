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
