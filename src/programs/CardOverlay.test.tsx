import { afterEach, expect, test } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { ReviewTable, reviewDate } from './CardOverlay.tsx'

afterEach(cleanup)

test('the review table lists every review, oldest first, bpm and typing speed where there were some, accuracy where it was kept', () => {
  const card = {
    reviewed: 2000000,
    reviews: [
      { time: 1000000, length: 65000, accepted: true },
      { time: 1500000, length: 200000, accepted: false },
      { time: 1800000, length: 45000, accepted: true, bpm: 120 },
      { time: 1900000, length: 30000, accepted: true, wpm: 71, typingMs: 23500 },
      { time: 2000000, length: 25000, accepted: true, wpm: 80, typingMs: 21000, accuracy: 96 },
    ],
  }
  const { container } = render(<ReviewTable card={card} quota="no quota" onClose={() => {}} />)

  const rows = [...container.querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.textContent))
  const date = reviewDate
  expect(rows).toStrictEqual([
    ['date', 'time', '', 'bpm', 'wpm', 'typing', 'acc'],
    [date(1000000), '1m05.00', '✓', '', '', '', ''],
    [date(1500000), '3m20.00', '✗', '', '', '', ''],
    [date(1800000), '45.00s', '✓', '120', '', '', ''],
    [date(1900000), '30.00s', '✓', '', '71', '23.50s', ''],
    [date(2000000), '25.00s', '✓', '', '80', '21.00s', '96%'],
    ['total', '6m05.00', '', '', '', '', ''],
  ])
})

test('without metro or typed reviews the bpm, wpm, typing and accuracy columns are left out', () => {
  const card = {
    reviewed: 1000000,
    reviews: [
      { time: 1000000, length: 65000, accepted: true },
      { time: 1500000, length: 200000, accepted: false },
    ],
  }
  const { container } = render(<ReviewTable card={card} quota="no quota" onClose={() => {}} />)

  const rows = [...container.querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.textContent))
  const date = reviewDate
  expect(rows).toStrictEqual([
    ['date', 'time', ''],
    [date(1000000), '1m05.00', '✓'],
    [date(1500000), '3m20.00', '✗'],
    ['total', '4m25.00', ''],
  ])
})

test('an empty review list gets no total row', () => {
  const { container } = render(<ReviewTable card={{ reviews: [] }} quota="no quota" onClose={() => {}} />)
  const rows = [...container.querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.textContent))
  expect(rows).toStrictEqual([
    ['date', 'time', ''],
    ['', '', ''],
  ])
  expect(container.querySelector('tbody')?.textContent).toBe('')
})

test('a card without reviews gets one empty row', () => {
  const { container } = render(<ReviewTable card={null} quota="no quota" onClose={() => {}} />)
  const rows = [...container.querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.textContent))
  expect(rows).toStrictEqual([
    ['date', 'time', ''],
    ['', '', ''],
  ])
})

test('the state column marks the FSRS review and puts the last ban and unban on rows of their own', () => {
  const card = {
    reviews: [
      { time: 1000000, length: 65000, accepted: true },
      { time: 1500000, length: 45000, accepted: true },
    ],
    fsrs: 1500000,
  }
  const { container } = render(<ReviewTable card={card} bans={{ on: 1200000, off: 1800000 }} quota="no quota" onClose={() => {}} />)

  const rows = [...container.querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.textContent))
  const date = reviewDate
  expect(rows).toStrictEqual([
    ['date', 'time', '', 'state'],
    [date(1000000), '1m05.00', '✓', ''],
    [date(1200000), '', '', 'ban'],
    [date(1500000), '45.00s', '✓', 'fsrs'],
    [date(1800000), '', '', 'unban'],
    ['total', '1m50.00', '', ''],
  ])
})

test('an FSRS opt-in without a recorded review gets a row; an unban without a ban gets none', () => {
  const { container } = render(<ReviewTable card={{ fsrs: 1000000 }} bans={{ off: 1500000 }} quota="no quota" onClose={() => {}} />)
  const rows = [...container.querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.textContent))
  expect(rows).toStrictEqual([
    ['date', 'time', '', 'state'],
    [reviewDate(1000000), '', '', 'fsrs'],
  ])
})

test('the quota line sits above the table', () => {
  const { container } = render(<ReviewTable card={null} quota="quota 1h/week: 27m00.00 logged, not met" onClose={() => {}} />)
  expect(container.querySelector('.review-table-quota + .review-table-scroll > table')?.parentElement?.previousElementSibling?.textContent).toBe('quota 1h/week: 27m00.00 logged, not met')
})

test('review dates read yyyy.mm.dd. HHhMM in local time', () => {
  expect(reviewDate(new Date(2026, 0, 5, 9, 7).getTime())).toBe('2026.01.05. 09h07')
})
