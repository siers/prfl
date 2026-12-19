import { JSX, PointerEvent, useState } from "react"
import { BackingRange, Chord, ChordAt, compareChordAt, Progression, Span, wholeRange } from "../lib/Backing"

const barsPerRow = 4

// The chart's font size, the text-[1.275rem] it is set in: the least `fill` grows from.
const normalSize = '1.275rem'

// Under `fill`, the chords' font size: as large as both the width and the height of the
// chart's own box allow, but never under the normal size. Across, each chord needs its estimated width (chordEm) in the
// share of its bar its beats give it, the four bars splitting the row evenly; down, each
// row needs a line and its margins. The px are the fixed paddings and borders.
export function fillFontSize(progression: Progression): string {
  const rows = Math.max(Math.ceil(progression.bars.length / barsPerRow), 1)
  const across = new Set(progression.bars.flatMap(bar =>
    bar.length === 0
      ? [widthBound(1, chordEm('N.C.'))]
      : bar.map(c => widthBound(c.beats / progression.beatsPerBar, chordEm(c.name)))))
  const down = `(100cqh - ${rows * rowPx}px) / ${rows * lineEm}`
  return `max(${normalSize}, min(${[...across, down].join(', ')}))`
}

const rowPx = 8    // a row's margins and its bars' padding
const lineEm = 1.5
const barPx = 10   // a bar's left border and padding
const cellPx = 8   // a chord cell's padding

// The font size a chord of `em` width allows, in `share` of its bar.
function widthBound(share: number, em: number): string {
  return `(${share}*(100cqw - 2px)/${barsPerRow} - ${share * barPx + cellPx}px) / ${em}`
}

// A chord's width in ems, roughly: the root's letter and accidental at full size, the
// stacked suffix as wide as its longer half at 0.6em, the bass and its slash.
export function chordEm(name: string): number {
  if (name === 'N.C.') return 1.7
  const { root, quality, degrees, bass } = chordParts(name)
  const em = 0.75 * root.length + 0.6 * 0.6 * Math.max([...quality].length, [...degrees].length) + (bass ? 0.4 + 0.75 * bass.length : 0)
  return Math.round(em * 20) / 20
}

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

// A chord's name in the parts the chart sets apart, spelled for it: the root; its
// quality marks (− ø ° Δ +), set low; its degrees and alterations (7♭9, 69, sus), set
// high; and the bass after the slash. Either of the middle two may be empty.
export function chordParts(name: string): { root: string, quality: string, degrees: string, bass: string } {
  const [, root, quality, degrees, bass = ''] = /^([A-G][b#]?)([-^ho+]*)([^/]*)(?:\/(.*))?$/.exec(name) ?? [, name, '', '', '']
  return { root: prettyChord(root), quality: prettyChord(quality), degrees: prettyChord(degrees), bass: prettyChord(bass) }
}

// The degrees stacked over the quality in one small column, so a long suffix takes the
// width of its longer half; each half keeps its height when empty.
function ChordSymbol({ name }: { name: string }): JSX.Element {
  const { root, quality, degrees, bass } = chordParts(name)
  return <>
    {root}
    {(quality || degrees) && <span className="inline-flex flex-col align-middle text-[0.6em] leading-none">
      <span className="h-[1em]">{degrees}</span>
      <span className="h-[1em]">{quality}</span>
    </span>}
    {bass && `/${bass}`}
  </>
}

// The chord under a point, and how far across it the point is, 0 at its left edge and
// 1 at its right: cells carry their place as data-bar and data-chord.
function chordAtPoint(x: number, y: number): { at: ChordAt, across: number } | null {
  const cell = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-bar]')
  return cell ? { at: { bar: Number(cell.dataset.bar), chord: Number(cell.dataset.chord) }, across: across(cell, x) } : null
}

function across(cell: Element, x: number): number {
  const rect = cell.getBoundingClientRect()
  return rect.width > 0 ? (x - rect.left) / rect.width : 0.5
}

// Every chord of a progression in order, a bar of N.C. as chord -1.
function chordList(progression: Progression): ChordAt[] {
  return progression.bars.flatMap((bar, i) =>
    bar.length === 0 ? [{ bar: i, chord: -1 }] : bar.map((_, j) => ({ bar: i, chord: j })))
}

// What a drag picks: the loop from the chord pressed to the chord under the pointer, or
// null, to play from the pressed chord. Over another chord, the loop takes it in at
// once. Over the pressed chord, a press could mean either, so it loops alone once the
// pointer has covered 90% of it — past 0.9 across it going right, before 0.1 going
// left — or once the drag has `left` it for another chord and come back.
export function dragSpan(progression: Progression, anchor: ChordAt, pressed: number, over: ChordAt, at: number, left: boolean): Span | null {
  const chords = chordList(progression)
  const index = (c: ChordAt) => chords.findIndex(d => compareChordAt(c, d) === 0)
  const a = index(anchor)
  const o = index(over)
  if (a < 0 || o < 0) return null
  if (o > a) return { from: anchor, to: chords[o] }
  if (o < a) return { from: chords[o], to: anchor }
  const covered = left || (at >= 0.9 && pressed < 0.9) || (at <= 0.1 && pressed > 0.1)
  return covered ? { from: anchor, to: anchor } : null
}

// A progression as a lead-sheet grid, four bars a row, each chord as wide as its
// beats, under a play/pause and a stop for its backing track, a ⛶ for the slim view
// (`onFocus`) and a 1x / 2x that says, and toggles, whether every chord plays twice
// as long (`doubled`, `onDouble`; the caller passes the stretched progression), and
// 👁️ / 🙈, every chord shown or only the one sounding (`hidden`, `onHide`): a hidden
// chord keeps its place, and can still be pressed and dragged over. `fill`, for the
// slim view, grows the chords to the room the chart is given (see fillFontSize).
// `at` is the chord sounding now, highlighted — or where a pause left it; null when
// stopped. `range` is what the backing plays, a loop shaded purple.
//
// Pressing a chord and letting go plays from it, through the whole progression — the
// chord shaded green while pressed. Dragging loops the chords from it to the one under the
// pointer (see dragSpan), shaded purple as it goes: `onPick` hears which.
//
// Last in the button row, always there so the others stay put: with a loop picked
// (`loop`), a 🔒 that lets it out (`onRelease`), the backing playing on past it;
// otherwise — no loop, or one let out — a greyed 🔓 that does nothing. Picking a
// loop locks again.
export function ChordChart({ progression, at, playing, onToggle, range = wholeRange, onPick = () => {}, onStop, loop = null, onRelease, onFocus, doubled = false, onDouble, hidden = false, onHide, fill = false }:
  {
    progression: Progression, at: ChordAt | null, playing: boolean, onToggle: () => void,
    range?: BackingRange, onPick?: (range: BackingRange) => void, onStop?: () => void,
    loop?: 'locked' | 'released' | null, onRelease?: () => void,
    onFocus?: () => void, doubled?: boolean, onDouble?: () => void, hidden?: boolean, onHide?: () => void, fill?: boolean
  }): JSX.Element {
  const rows: Chord[][][] = []
  progression.bars.forEach((bar, i) => {
    if (i % barsPerRow === 0) rows.push([])
    rows[rows.length - 1].push(bar)
  })

  // The drag under way: the chord pressed, how far across it, whether it has left it
  // for another chord, and what it picks so far.
  const [drag, setDrag] = useState<{ anchor: ChordAt, pressed: number, left: boolean, picked: Span | null } | null>(null)
  const shaded = drag ? drag.picked : range.kind === 'loop' ? range.span : null
  const inShaded = (c: ChordAt) =>
    shaded !== null && compareChordAt(shaded.from, c) <= 0 && compareChordAt(c, shaded.to) <= 0
  const isStart = (c: ChordAt) => drag !== null && drag.picked === null && compareChordAt(drag.anchor, c) === 0

  const down = (e: PointerEvent, c: ChordAt) => {
    // A touch captures the pointer to the cell it began on; release it so the move
    // finds the chord under the finger.
    (e.target as Element).releasePointerCapture?.(e.pointerId)
    setDrag({ anchor: c, pressed: across(e.currentTarget, e.clientX), left: false, picked: null })
  }
  const move = (e: PointerEvent) => {
    if (!drag) return
    const point = chordAtPoint(e.clientX, e.clientY)
    if (!point) return
    const left = drag.left || compareChordAt(point.at, drag.anchor) !== 0
    setDrag({ ...drag, left, picked: dragSpan(progression, drag.anchor, drag.pressed, point.at, point.across, left) })
  }
  const up = () => {
    if (!drag) return
    setDrag(null)
    onPick(drag.picked ? { kind: 'loop', span: drag.picked } : { kind: 'from', start: drag.anchor })
  }

  // `label` names the chord whole, as it reads: the stacked suffix is marked up degrees first.
  const cell = (label: string, content: JSX.Element | string, beats: number, c: ChordAt, key: number) => {
    const current = at !== null && compareChordAt(at, c) === 0
    return <div key={key} style={{ flexGrow: beats, flexBasis: 0, touchAction: 'none' }}
      data-bar={c.bar} data-chord={c.chord} aria-label={label}
      onPointerDown={e => down(e, c)}
      className={`px-1 rounded whitespace-nowrap cursor-pointer select-none ${current ? 'bg-[#646cff] text-white' : isStart(c) ? 'bg-[#22c55e]/30' : inShaded(c) ? 'bg-[#646cff]/20' : ''} ${hidden && !current ? 'text-transparent' : ''}`}>
      {content}
    </div>
  }

  const grid =
    <div className={fill ? 'w-full h-full flex flex-col justify-center-safe overflow-y-auto' : 'w-full max-w-xl mx-auto min-h-0 overflow-y-auto'}
      style={fill ? { fontSize: fillFontSize(progression) } : undefined}>
      {rows.map((row, r) =>
        // A grid, not a flex row: equal columns whatever a bar's border or padding, and a
        // short last row keeps its bars under the ones above. A bar line is the left
        // border of the bar after it, so a short row closes on an empty cell's left
        // border, where the rows above draw that line; only a full row closes on a right one.
        <div key={r} className="grid my-0.5" style={{ gridTemplateColumns: `repeat(${barsPerRow}, minmax(0, 1fr))` }}>
          {row.map((bar, b) => {
            const index = r * barsPerRow + b
            const last = b === barsPerRow - 1
            return <div key={b} className={`flex flex-row border-l-2 ${last ? 'border-r-2' : ''} border-current/50 px-1 py-0.5 min-w-0`}>
              {bar.length === 0
                ? cell('N.C.', 'N.C.', progression.beatsPerBar, { bar: index, chord: -1 }, 0)
                : bar.map((c, j) => cell(prettyChord(c.name), <ChordSymbol name={c.name} />, c.beats, { bar: index, chord: j }, j))}
            </div>
          })}
          {row.length < barsPerRow && <div className="border-l-2 border-current/50" />}
        </div>
      )}
    </div>

  // The buttons stay put; only the chords scroll when there are too many to fit.
  return <div className="w-full flex flex-col justify-center grow min-h-0 px-3 text-[1.275rem]"
    onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} onPointerLeave={up}>
    <div className="text-center mb-1 shrink-0">
      <a className="select-none cursor-pointer" onClick={onToggle} title={playing ? 'pause backing' : 'play backing'}>{playing ? '⏸️' : '▶️'}</a>
      {onStop && <a className="pl-3 select-none cursor-pointer" onClick={onStop} title="stop backing">⏹️</a>}
      {onFocus && <a className="pl-3 select-none cursor-pointer" onClick={onFocus} title="slim view">⛶</a>}
      {onDouble && <a className="pl-3 select-none cursor-pointer" onClick={onDouble} title="every chord twice as long">{doubled ? '2x' : '1x'}</a>}
      {onHide && <a className="pl-3 select-none cursor-pointer" onClick={onHide} title={hidden ? 'show every chord' : 'show only the chord sounding'}>{hidden ? '🙈' : '👁️'}</a>}
      {onRelease && (loop === 'locked'
        ? <a className="pl-3 select-none cursor-pointer" onClick={onRelease} title="let the loop out: play on past it">🔒</a>
        : <span className="pl-3 select-none opacity-40 grayscale" title={loop === 'released' ? 'the loop is let out: pick again to loop' : 'no loop picked'}>🔓</span>)}
    </div>
    {fill ? <div className="w-full grow min-h-0 [container-type:size]">{grid}</div> : grid}
  </div>
}
