import { afterEach, expect, test } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { ReviewTable } from './CardOverlay.tsx'

afterEach(cleanup)

test('the review table lists every review, oldest first, typing speed where there was one', () => {
  const card = {
    reviewed: 2000000,
    reviews: [
      { time: 1000000, length: 65000, accepted: true },
      { time: 1500000, length: 200000, accepted: false },
      { time: 2000000, length: 30000, accepted: true, wpm: 71, typingMs: 23500 },
    ],
  }
  const { container } = render(<ReviewTable card={card} onClose={() => {}} />)

  const rows = [...container.querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.textContent))
  const date = (t: number) => new Date(t).toLocaleString()
  expect(rows).toStrictEqual([
    ['date', 'time', 'accepted', 'wpm', 'typing'],
    [date(1000000), '1:05', '✓', '', ''],
    [date(1500000), '3:20', '✗', '', ''],
    [date(2000000), '0:30', '✓', '71', '0:24'],
  ])
})

test('a card without reviews gets one empty row', () => {
  const { container } = render(<ReviewTable card={null} onClose={() => {}} />)
  const rows = [...container.querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.textContent))
  expect(rows).toStrictEqual([
    ['date', 'time', 'accepted', 'wpm', 'typing'],
    ['', '', '', '', ''],
  ])
})
