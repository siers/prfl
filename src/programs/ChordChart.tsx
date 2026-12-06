import { JSX } from "react"
import { Chord, ChordAt, Progression } from "../lib/Backing"

const barsPerRow = 4

// Chart spelling: ^ Δ, h ø, o °, - −, and real accidentals. Chord names are written
// with an uppercase root, so a lowercase b is always a flat.
export function prettyChord(name: string): string {
  return name
    .replace(/\^/g, 'Δ')
    .replace(/h/g, 'ø')
    .replace(/o/g, '°')
    .replace(/-/g, '−')
    .replace(/b/g, '♭')
    .replace(/#/g, '♯')
}

// A progression as a lead-sheet grid, four bars a row, each chord as wide as its
// beats, under a start/stop button for its backing track. `at` is the chord sounding
// now, highlighted; null while nothing plays.
export function ChordChart({ progression, at, playing, onToggle }:
  { progression: Progression, at: ChordAt | null, playing: boolean, onToggle: () => void }): JSX.Element {
  const rows: Chord[][][] = []
  progression.bars.forEach((bar, i) => {
    if (i % barsPerRow === 0) rows.push([])
    rows[rows.length - 1].push(bar)
  })

  const cell = (content: string, beats: number, current: boolean, key: number) =>
    <div key={key} style={{ flexGrow: beats, flexBasis: 0 }}
      className={`px-1 rounded whitespace-nowrap ${current ? 'bg-[#646cff] text-white' : ''}`}>
      {content}
    </div>

  return <div className="w-full flex flex-col justify-center grow min-h-0 overflow-y-auto px-3 text-2xl">
    <div className="w-full max-w-xl mx-auto">
    <div className="text-center mb-2">
      <a className="select-none cursor-pointer" onClick={onToggle} title={playing ? 'stop backing' : 'start backing'}>{playing ? '⏹️' : '▶️'}</a>
    </div>
    {rows.map((row, r) =>
      <div key={r} className="flex flex-row my-1">
        {row.map((bar, b) => {
          const index = r * barsPerRow + b
          const isAt = (chord: number) => at !== null && at.bar === index && at.chord === chord
          const last = b === row.length - 1
          return <div key={b} className={`flex flex-row flex-1 basis-0 border-l-2 ${last ? 'border-r-2' : ''} border-current/50 px-1 py-2 min-w-0`}>
            {bar.length === 0
              ? cell('N.C.', progression.beatsPerBar, isAt(-1), 0)
              : bar.map((c, j) => cell(prettyChord(c.name), c.beats, isAt(j), j))}
          </div>
        })}
        {row.length < barsPerRow && <div style={{ flexGrow: barsPerRow - row.length, flexBasis: 0 }} />}
      </div>
    )}
    </div>
  </div>
}
