import { expect, test } from 'vitest'
import { parseQuota, quotaDaily, quotaOwed, quotaMet, quotaSummary } from './RandomizeQuota'
import { evalContents } from './RandomizeLang'

const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE

test('parseQuota', () => {
  expect(parseQuota('1h/month')).toStrictEqual({ amount: 60 * MINUTE, window: 30 * DAY })
  expect(parseQuota('30m/week')).toStrictEqual({ amount: 30 * MINUTE, window: 7 * DAY })
  expect(parseQuota('1.5h/2weeks')).toStrictEqual({ amount: 90 * MINUTE, window: 14 * DAY })
  expect(parseQuota('10m/day')).toStrictEqual({ amount: 10 * MINUTE, window: DAY })
  expect(parseQuota('10s/2minutes')).toStrictEqual({ amount: 10 * 1000, window: 2 * MINUTE })
  expect(parseQuota('45s/hour')).toStrictEqual({ amount: 45 * 1000, window: 60 * MINUTE })
  expect(parseQuota('5s/30seconds')).toStrictEqual({ amount: 5 * 1000, window: 30 * 1000 })
  expect(parseQuota('1h/mo')).toStrictEqual(parseQuota('1h/month'))
  expect(parseQuota('30m/2w')).toStrictEqual(parseQuota('30m/2weeks'))
  expect(parseQuota('1h/3d')).toStrictEqual(parseQuota('1h/3days'))
  expect(parseQuota('20m/h')).toStrictEqual(parseQuota('20m/hour'))
  expect(parseQuota('10s/2m')).toStrictEqual(parseQuota('10s/2minutes'))
  expect(parseQuota('5s/30s')).toStrictEqual(parseQuota('5s/30seconds'))
  expect(parseQuota('1h/2ws')).toBeNull()
  expect(parseQuota('0h/month')).toBeNull()
  expect(parseQuota('1h')).toBeNull()
  expect(parseQuota('1x/month')).toBeNull()
})

// Noon on day `n` of a month, local time: the quota counts calendar days.
const noon = (n: number) => new Date(2026, 0, n, 12).getTime()
const review = (n: number, minutes: number) => ({ time: noon(n), length: minutes * MINUTE, accepted: true })
// 7h/week allots an hour a day.
const hourADay = parseQuota('7h/week')!
// What the card owes on days 1 to `days`, in minutes, negative when ahead.
const owedByDay = (reviews: ReturnType<typeof review>[], days: number) =>
  Array.from({ length: days }, (_, i) => quotaOwed({ reviews: reviews.filter(r => r.time <= noon(i + 1)) }, hourADay, noon(i + 1) + MINUTE) / MINUTE)

test('quotaDaily', () => {
  expect(quotaDaily(hourADay)).toBe(60 * MINUTE)
  expect(quotaDaily(parseQuota('10s/2m')!)).toBe(7200 * 1000)
})

test('quotaOwed: each day adds its allotment and each review takes its length off', () => {
  expect(owedByDay([review(1, 60), review(2, 60), review(3, 30)], 5)).toStrictEqual([0, 0, 30, 90, 150])
})

test('quotaOwed: a session beyond the day\'s allotment covers the next days', () => {
  expect(owedByDay([review(1, 180)], 5)).toStrictEqual([-120, -60, 0, 60, 120])
  // Three days' worth, nothing, three days' worth: six days covered.
  expect(owedByDay([review(1, 180), review(3, 180)], 7)).toStrictEqual([-120, -60, -180, -120, -60, 0, 60])
})

test('quotaOwed: a session counts for at most three days\' allotments', () => {
  expect(owedByDay([review(1, 300)], 4)).toStrictEqual([-120, -60, 0, 60])
  // Two sessions on a day count separately.
  expect(owedByDay([review(1, 180), review(1, 180)], 1)).toStrictEqual([-300])
})

test('quotaOwed: owes at most the quota\'s amount, as much as a card without reviews', () => {
  expect(quotaOwed({ reviews: [review(1, 60)] }, hourADay, noon(30))).toBe(420 * MINUTE)
  expect(quotaOwed({ reviews: [review(1, 60), review(30, 60)] }, hourADay, noon(30))).toBe(360 * MINUTE)
  expect(quotaOwed(undefined, hourADay, noon(1))).toBe(420 * MINUTE)
  expect(quotaOwed({ reviews: [] }, hourADay, noon(1))).toBe(420 * MINUTE)
})

test('quotaMet: 1 when nothing is owed, else the share of the amount not owed', () => {
  expect(quotaMet({ reviews: [review(1, 180)] }, hourADay, noon(2))).toBe(1)
  expect(quotaMet({ reviews: [review(1, 60)] }, hourADay, noon(1))).toBe(1)
  expect(quotaMet({ reviews: [review(1, 60)] }, hourADay, noon(3))).toBe(1 - 120 / 420)
  expect(quotaMet(undefined, hourADay, noon(1))).toBe(0)
})

test('quotaMet: 1 when the card was done today, whatever it still owes', () => {
  const card = { reviews: [review(1, 60), review(5, 10)] }
  expect(quotaOwed(card, hourADay, noon(5))).toBe(230 * MINUTE)
  expect(quotaMet(card, hourADay, noon(5))).toBe(1)
  expect(quotaMet(card, hourADay, noon(6))).toBe(1 - 290 / 420)
})

test('quotaSummary: the time owed against the field, or the time ahead', () => {
  const [line] = evalContents('-=-\nScales [`1h/day`]quota')
  const card = { reviews: [review(1, 50), review(2, 27)] }
  expect(quotaSummary(line, card, noon(2))).toBe('quota 1h/day: 33m00.00 owed, done today')
  expect(quotaSummary(line, { reviews: [...card.reviews, review(2, 40)] }, noon(2))).toBe('quota 1h/day: 7m00.00 ahead, met')
  expect(quotaSummary(line, { reviews: [review(2, 60)] }, noon(2))).toBe('quota 1h/day: 0.00s ahead, met')
  expect(quotaSummary(line, card, noon(3))).toBe('quota 1h/day: 1h00m00.00 owed, not met')
  expect(quotaSummary(line, null, noon(2))).toBe('quota 1h/day: 1h00m00.00 owed, not met')
  expect(quotaSummary(evalContents('-=-\nScales [`1h/fortnight`]quota')[0], null, noon(2))).toBe("quota 1h/fortnight: doesn't parse")
  expect(quotaSummary(evalContents('-=-\nScales')[0], card, noon(2))).toBe('no quota')
  expect(quotaSummary(null, card, noon(2))).toBe('no quota')
})
