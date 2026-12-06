import { JSX, PointerEvent, useState } from "react"
import { Chord, ChordAt, compareChordAt, Progression, Span, spanBetween } from "../lib/Backing"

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

// The chord under a point: cells carry their place as data-bar and data-chord.
function chordAtPoint(x: number, y: number): ChordAt | null {
  const cell = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-bar]')
  return cell ? { bar: Number(cell.dataset.bar), chord: Number(cell.dataset.chord) } : null
}

// A progression as a lead-sheet grid, four bars a row, each chord as wide as its
// beats, under a start/stop button for its backing track. `at` is the chord sounding
// now, highlighted; null while nothing plays. `span` is the stretch the backing loops,
// shaded; null for the whole.
//
// Pressing a chord and letting go on it plays from there, through the whole
// progression; dragging to another chord first loops the chords between, both
// included: `onPick` hears the chord to start on, and the span to loop or null.
export function ChordChart({ progression, at, playing, onToggle, span = null, onPick = () => {} }:
  {
    progression: Progression, at: ChordAt | null, playing: boolean, onToggle: () => void,
    span?: Span | null, onPick?: (start: ChordAt, span: Span | null) => void
  }): JSX.Element {
  const rows: Chord[][][] = []
  progression.bars.forEach((bar, i) => {
    if (i % barsPerRow === 0) rows.push([])
    rows[rows.length - 1].push(bar)
  })

  // The drag under way: the chord pressed, and the one the pointer is over now.
  const [drag, setDrag] = useState<{ anchor: ChordAt, over: ChordAt } | null>(null)
  const shaded = drag ? spanBetween(drag.anchor, drag.over) : span
  const inShaded = (c: ChordAt) =>
    shaded !== null && compareChordAt(shaded.from, c) <= 0 && compareChordAt(c, shaded.to) <= 0

  const down = (e: PointerEvent, c: ChordAt) => {
    // A touch captures the pointer to the cell it began on; release it so the move
    // finds the chord under the finger.
    (e.target as Element).releasePointerCapture?.(e.pointerId)
    setDrag({ anchor: c, over: c })
  }
  const move = (e: PointerEvent) => {
    if (!drag) return
    const c = chordAtPoint(e.clientX, e.clientY)
    if (c && compareChordAt(c, drag.over) !== 0) setDrag({ ...drag, over: c })
  }
  const up = () => {
    if (!drag) return
    setDrag(null)
    const picked = spanBetween(drag.anchor, drag.over)
    if (compareChordAt(picked.from, picked.to) === 0) onPick(drag.anchor, null)
    else onPick(picked.from, picked)
  }

  const cell = (content: string, beats: number, c: ChordAt, key: number) => {
    const current = at !== null && compareChordAt(at, c) === 0
    return <div key={key} style={{ flexGrow: beats, flexBasis: 0, touchAction: 'none' }}
      data-bar={c.bar} data-chord={c.chord}
      onPointerDown={e => down(e, c)}
      className={`px-1 rounded whitespace-nowrap cursor-pointer select-none ${current ? 'bg-[#646cff] text-white' : inShaded(c) ? 'bg-[#646cff]/20' : ''}`}>
      {content}
    </div>
  }

  return <div className="w-full flex flex-col justify-center grow min-h-0 overflow-y-auto px-3 text-2xl"
    onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} onPointerLeave={up}>
    <div className="w-full max-w-xl mx-auto">
    <div className="text-center mb-2">
      <a className="select-none cursor-pointer" onClick={onToggle} title={playing ? 'stop backing' : 'start backing'}>{playing ? '⏹️' : '▶️'}</a>
    </div>
    {rows.map((row, r) =>
      <div key={r} className="flex flex-row my-1">
        {row.map((bar, b) => {
          const index = r * barsPerRow + b
          const last = b === row.length - 1
          return <div key={b} className={`flex flex-row flex-1 basis-0 border-l-2 ${last ? 'border-r-2' : ''} border-current/50 px-1 py-2 min-w-0`}>
            {bar.length === 0
              ? cell('N.C.', progression.beatsPerBar, { bar: index, chord: -1 }, 0)
              : bar.map((c, j) => cell(prettyChord(c.name), c.beats, { bar: index, chord: j }, j))}
          </div>
        })}
        {row.length < barsPerRow && <div style={{ flexGrow: barsPerRow - row.length, flexBasis: 0 }} />}
      </div>
    )}
    </div>
  </div>
}
