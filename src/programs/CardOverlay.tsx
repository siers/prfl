import './CardOverlay.css'
import type { CardData } from './RandomizeTypes'
import { ms } from './Timers.ts'

// Local time, 2026.11.11. 14h05
export function reviewDate(time: number): string {
  const d = new Date(time)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}. ${pad(d.getHours())}h${pad(d.getMinutes())}`
}

// A long-pressed card's options, over everything.
export function CardMenu({ onReviews, onUndone, onClose }: { onReviews: () => void, onUndone: () => void, onClose: () => void }) {
  return <div className="card-menu" onClick={onClose}>
    <button className="card-menu-reviews" onClick={e => { e.stopPropagation(); onReviews() }}>reviews</button>
    <button className="card-menu-undone" onClick={e => { e.stopPropagation(); onUndone() }}>undone</button>
    <button className="card-menu-close" onClick={e => { e.stopPropagation(); onClose() }}>close</button>
  </div>
}

// A card's reviews, oldest first: a pane beside the items, scrolling within.
// Times read like the card's own timer; an accepted review gets a ✓, an
// unaccepted one a ✗. The bpm column is only there when some review had the
// metro on, the wpm and typing columns when some review was typed.
export function ReviewTable({ card, onClose }: { card: CardData | null, onClose: () => void }) {
  const reviews = card?.reviews || []
  const metroed = reviews.some(r => r.bpm !== undefined)
  const typed = reviews.some(r => r.wpm !== undefined || r.typingMs !== undefined)
  const header = ['date', 'time', '', ...(metroed ? ['bpm'] : []), ...(typed ? ['wpm', 'typing'] : [])]

  return <div className="review-table">
    <a className="review-table-close" title="close" onClick={onClose}>✕</a>
    <table>
      <thead><tr>{header.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
      <tbody>
        {reviews.map((r, i) => <tr key={i}>
          <td>{reviewDate(r.time)}</td>
          <td>{ms(r.length / 1000)}</td>
          <td>{r.accepted ? '✓' : '✗'}</td>
          {metroed && <td>{r.bpm ?? ''}</td>}
          {typed && <td>{r.wpm ?? ''}</td>}
          {typed && <td>{r.typingMs === undefined ? '' : ms(r.typingMs / 1000)}</td>}
        </tr>)}
        {/* No reviews yet: one empty row, so the table keeps its shape. */}
        {reviews.length == 0 && <tr>{header.map((_, i) => <td key={i} />)}</tr>}
      </tbody>
    </table>
  </div>
}
