import { expect, test } from 'vitest'
import { parseQuota, quotaDaily, quotaLogged, quotaMet, quotaSummary } from './RandomizeQuota'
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

test('quotaLogged sums the reviews within the window', () => {
  const now = 100 * DAY
  const quota = parseQuota('7h/week')!
  const card = { reviews: [
    { time: now - 8 * DAY, length: 50 * MINUTE, accepted: true },
    { time: now - 2 * DAY, length: 20 * MINUTE, accepted: true },
    { time: now - DAY, length: 10 * MINUTE, accepted: false },
  ] }
  expect(quotaLogged(card, quota, now)).toBe(30 * MINUTE)
  expect(quotaMet(card, quota, now)).toBe(30 / 420)
  expect(quotaMet(undefined, quota, now)).toBe(0)
})

test('quotaLogged counts each review for at most a day\'s allotment', () => {
  const now = 100 * DAY
  const quota = parseQuota('7h/week')!
  expect(quotaDaily(quota)).toBe(60 * MINUTE)
  const card = { reviews: [
    { time: now - 2 * DAY, length: 3 * 60 * MINUTE, accepted: true },
    { time: now - DAY, length: 40 * MINUTE, accepted: true },
  ] }
  expect(quotaLogged(card, quota, now)).toBe(100 * MINUTE)
  expect(quotaDaily(parseQuota('10s/2m')!)).toBe(7200 * 1000)
})

test('quotaSummary: logged time against the field, met or not', () => {
  const [line] = evalContents('-=-\nScales [`1h/day`]quota')
  const now = 10 * DAY
  const card = { reviews: [{ time: now - 8 * DAY, length: 50 * MINUTE, accepted: true }, { time: now - DAY / 2, length: 27 * MINUTE, accepted: true }] }
  expect(quotaSummary(line, card, now)).toBe('quota 1h/day: 27m00.00 logged, not met')
  expect(quotaSummary(line, { reviews: [...card.reviews, { time: now, length: 40 * MINUTE, accepted: true }] }, now)).toBe('quota 1h/day: 1h07m00.00 logged, met')
  expect(quotaSummary(line, null, now)).toBe('quota 1h/day: 0.00s logged, not met')
  expect(quotaSummary(evalContents('-=-\nScales [`1h/fortnight`]quota')[0], null, now)).toBe("quota 1h/fortnight: doesn't parse")
  expect(quotaSummary(evalContents('-=-\nScales')[0], card, now)).toBe('no quota')
  expect(quotaSummary(null, card, now)).toBe('no quota')
})
