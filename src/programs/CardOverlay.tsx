import './CardOverlay.css'
import { useState } from 'react'
import type { CardData, Review } from './RandomizeTypes'
import type { Bans } from './CardLattice'
import { ms } from './Timers.ts'

// Local time, 2026.11.11. 14h05
export function reviewDate(time: number): string {
  const d = new Date(time)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}. ${pad(d.getHours())}h${pad(d.getMinutes())}`
}

// A long-pressed card's options, over everything. A spawned card has no sticky:
// a sticky is a key, which `stickies()` finds in the text.
export function CardMenu({ onReviews, onNotes, onUndone, onCommitTime, onSticky, onClose }: { onReviews: () => void, onNotes: () => void, onUndone: () => void, onCommitTime: () => void, onSticky?: () => void, onClose: () => void }) {
  return <div className="card-menu" onClick={onClose}>
    <button className="card-menu-reviews" onClick={e => { e.stopPropagation(); onReviews() }}>reviews</button>
    <button className="card-menu-notes" onClick={e => { e.stopPropagation(); onNotes() }}>notes</button>
    <button className="card-menu-undone" onClick={e => { e.stopPropagation(); onUndone() }}>undone</button>
    <button className="card-menu-commit-time" title="record the time as a review, keeping the last reviewed date" onClick={e => { e.stopPropagation(); onCommitTime() }}>commit time</button>
    {onSticky && <button className="card-menu-sticky" title="show this card in stickies() from the next evaluation on" onClick={e => { e.stopPropagation(); onSticky() }}>sticky</button>}
    <button className="card-menu-close" onClick={e => { e.stopPropagation(); onClose() }}>close</button>
  </div>
}

// A card's notes, being written: in place of the items and their panels.
// Saving an empty text clears them.
export function NotesEditor({ notes, onSave, onClose }: { notes: string, onSave: (text: string) => void, onClose: () => void }) {
  const [text, setText] = useState(notes)
  return <div className="notes-editor">
    <textarea autoFocus value={text} onChange={e => setText(e.target.value)} />
    <div className="notes-editor-buttons">
      <button className="notes-editor-save" onClick={() => onSave(text.trim())}>save</button>
      <button className="notes-editor-cancel" onClick={onClose}>cancel</button>
    </div>
  </div>
}

// A card's notes, read: a pane under the items, like the review table. Its
// buttons float in the text's corner, taking no line of their own.
export function NotesPane({ notes, onEdit, onClose }: { notes: string, onEdit: () => void, onClose: () => void }) {
  return <div className="notes-pane">
    <div className="notes-pane-text">
      <span className="notes-pane-buttons">
        <a title="edit the notes" onClick={onEdit}>✏️</a>
        <a title="close" onClick={onClose}>✕</a>
      </span>
      {notes}
    </div>
  </div>
}

// A card's reviews, oldest first: a pane under the items, scrolling with them.
// Times read like the card's own timer; an accepted review gets a ✓, an
// unaccepted one a ✗. The bpm column is only there when some review had the
// metro on, the wpm, typing and accuracy columns when some review was typed. The state
// column marks the review the FSRS opt-in came with, and the last ban and
// unban, which come with no review, on rows of their own; it too is only
// there when it has something. A last row totals the reviews' time. The quota
// line sits above the table, which scrolls on its own past a third of the
// screen, its header row staying in view.
export function ReviewTable({ card, bans = {}, quota, onClose }: { card: CardData | null, bans?: Bans, quota: string, onClose: () => void }) {
  const rows = reviewRows(card, bans)
  const metroed = rows.some(r => r.review?.bpm !== undefined)
  const typed = rows.some(r => r.review?.wpm !== undefined || r.review?.typingMs !== undefined)
  const stated = rows.some(r => r.state.length > 0)
  const header = ['date', 'time', '', ...(metroed ? ['bpm'] : []), ...(typed ? ['wpm', 'typing', 'acc'] : []), ...(stated ? ['state'] : [])]

  return <div className="review-table">
    <a className="review-table-close" title="close" onClick={onClose}>✕</a>
    <div className="review-table-quota">{quota}</div>
    <div className="review-table-scroll"><table>
      <thead><tr>{header.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
      <tbody>
        {rows.map(({ time, review: r, state }, i) => <tr key={i}>
          <td>{reviewDate(time)}</td>
          <td>{r ? ms(r.length / 1000) : ''}</td>
          <td>{r ? (r.accepted ? '✓' : '✗') : ''}</td>
          {metroed && <td>{r?.bpm ?? ''}</td>}
          {typed && <td>{r?.wpm ?? ''}</td>}
          {typed && <td>{r?.typingMs === undefined ? '' : ms(r.typingMs / 1000)}</td>}
          {typed && <td>{r?.accuracy === undefined ? '' : `${r.accuracy}%`}</td>}
          {stated && <td>{state.join(', ')}</td>}
        </tr>)}
        {!!card?.reviews?.length && <tr className="review-table-total">
          <td>total</td>
          <td>{ms(card.reviews.reduce((sum, r) => sum + r.length, 0) / 1000)}</td>
          {header.slice(2).map((_, i) => <td key={i} />)}
        </tr>}
        {/* No reviews yet: one empty row, so the table keeps its shape. */}
        {rows.length == 0 && <tr>{header.map((_, i) => <td key={i} />)}</tr>}
      </tbody>
    </table></div>
  </div>
}

type ReviewRow = { time: number, review?: Review, state: string[] }

// The reviews, with the FSRS opt-in and the bans put on the review made at the
// same time, else on a row of their own. An unban shows only after a ban: 🌟
// unbans every card it surfaces, banned or not.
function reviewRows(card: CardData | null, bans: Bans): ReviewRow[] {
  const rows: ReviewRow[] = (card?.reviews || []).map(review => ({ time: review.time, review, state: [] }))
  const events: [number | undefined, string][] = [
    [card?.fsrs, 'fsrs'],
    [bans.on, 'ban'],
    [bans.on === undefined ? undefined : bans.off, 'unban'],
  ]
  for (const [time, label] of events) {
    if (time === undefined) continue
    const row = rows.find(r => r.time === time)
    if (row) row.state.push(label)
    else rows.push({ time, state: [label] })
  }
  return rows.sort((a, b) => a.time - b.time)
}
