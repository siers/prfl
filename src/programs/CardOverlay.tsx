import './CardOverlay.css'
import type { CardData } from './RandomizeTypes'

// 65000 → 1:05
function minSec(ms: number): string {
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// A long-pressed card's options, over everything.
export function CardMenu({ onReviews, onClose }: { onReviews: () => void, onClose: () => void }) {
  return <div className="card-menu" onClick={onClose}>
    <button className="card-menu-reviews" onClick={e => { e.stopPropagation(); onReviews() }}>reviews</button>
    <button className="card-menu-close" onClick={e => { e.stopPropagation(); onClose() }}>close</button>
  </div>
}

// A card's reviews, oldest first: a pane beside the items, scrolling within.
export function ReviewTable({ card, onClose }: { card: CardData | null, onClose: () => void }) {
  const reviews = card?.reviews || []

  return <div className="review-table">
    <a className="review-table-close" title="close" onClick={onClose}>✕</a>
    <table>
      <thead><tr><th>date</th><th>time</th><th>accepted</th><th>wpm</th><th>typing</th></tr></thead>
      <tbody>
        {reviews.map((r, i) => <tr key={i}>
          <td>{new Date(r.time).toLocaleString()}</td>
          <td>{minSec(r.length)}</td>
          <td>{r.accepted ? '✓' : '✗'}</td>
          <td>{r.wpm ?? ''}</td>
          <td>{r.typingMs === undefined ? '' : minSec(r.typingMs)}</td>
        </tr>)}
        {/* No reviews yet: one empty row, so the table keeps its shape. */}
        {reviews.length == 0 && <tr><td /><td /><td /><td /><td /></tr>}
      </tbody>
    </table>
  </div>
}
