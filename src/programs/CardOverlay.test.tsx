import { afterEach, expect, test } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { ReviewTable, reviewDate } from './CardOverlay.tsx'

afterEach(cleanup)

test('the review table lists every review, oldest first, bpm and typing speed where there were some', () => {
  const card = {
    reviewed: 2000000,
    reviews: [
      { time: 1000000, length: 65000, accepted: true },
      { time: 1500000, length: 200000, accepted: false },
      { time: 1800000, length: 45000, accepted: true, bpm: 120 },
      { time: 2000000, length: 30000, accepted: true, wpm: 71, typingMs: 23500 },
    ],
  }
  const { container } = render(<ReviewTable card={card} onClose={() => {}} />)

  const rows = [...container.querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.textContent))
  const date = reviewDate
  expect(rows).toStrictEqual([
    ['date', 'time', '', 'bpm', 'wpm', 'typing'],
    [date(1000000), '1m05.00', '✓', '', '', ''],
    [date(1500000), '3m20.00', '✗', '', '', ''],
    [date(1800000), '45.00s', '✓', '120', '', ''],
    [date(2000000), '30.00s', '✓', '', '71', '23.50s'],
  ])
})

test('without metro or typed reviews the bpm, wpm and typing columns are left out', () => {
  const card = {
    reviewed: 1000000,
    reviews: [
      { time: 1000000, length: 65000, accepted: true },
      { time: 1500000, length: 200000, accepted: false },
    ],
  }
  const { container } = render(<ReviewTable card={card} onClose={() => {}} />)

  const rows = [...container.querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.textContent))
  const date = reviewDate
  expect(rows).toStrictEqual([
    ['date', 'time', ''],
    [date(1000000), '1m05.00', '✓'],
    [date(1500000), '3m20.00', '✗'],
  ])
})

test('a card without reviews gets one empty row', () => {
  const { container } = render(<ReviewTable card={null} onClose={() => {}} />)
  const rows = [...container.querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.textContent))
  expect(rows).toStrictEqual([
    ['date', 'time', ''],
    ['', '', ''],
  ])
})

test('review dates read yyyy.mm.dd. HHhMM in local time', () => {
  expect(reviewDate(new Date(2026, 0, 5, 9, 7).getTime())).toBe('2026.01.05. 09h07')
})
