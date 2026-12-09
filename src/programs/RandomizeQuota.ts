import type { CardData } from './RandomizeTypes'
import { ms } from './Timers.ts'
import { RenderLine, quotaField } from './RandomizeLangTypes'

// How much practice a card asks for: `amount` ms logged within the trailing
// `window` ms.
export type Quota = { amount: number, window: number }

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const AMOUNT_UNITS: Record<string, number> = { s: SECOND, m: MINUTE, h: HOUR }
const WINDOW_UNITS: Record<string, number> = { second: SECOND, minute: MINUTE, hour: HOUR, day: DAY, week: 7 * DAY, month: 30 * DAY }
// `m` is a minute, as in the amount; a month is `mo`.
const WINDOW_SHORTHANDS: Record<string, string> = { s: 'second', m: 'minute', h: 'hour', d: 'day', w: 'week', mo: 'month' }

// `1h/month`, `30m/week`, `1.5h/2weeks`, `10s/2minutes`, or with the window
// shortened: `1h/mo`, `30m/2w`, `10s/2m`. A month is 30 days.
export function parseQuota(s: string): Quota | null {
  const m = s.trim().match(/^(\d+(?:\.\d+)?)(s|m|h)\/(\d*)(?:(second|minute|hour|day|week|month)s?|(mo|s|m|h|d|w))$/)
  if (!m) return null
  const amount = parseFloat(m[1]) * AMOUNT_UNITS[m[2]]
  const window = (m[3] === '' ? 1 : parseInt(m[3], 10)) * WINDOW_UNITS[m[4] ?? WINDOW_SHORTHANDS[m[5]]]
  return amount > 0 && window > 0 ? { amount, window } : null
}

// The share of the quota one day allots: 1h/week allots 8m34s a day.
export function quotaDaily(quota: Quota): number {
  return quota.amount * DAY / quota.window
}

// The most one session counts for, in days' allotments: a burst carries over a
// few days, not the whole window.
export const SESSION_CAP_DAYS = 3

// The local calendar day `t` falls on, as a day count.
function localDay(t: number): number {
  const d = new Date(t)
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY)
}

// The ms the card owes its quota today: a running total that each calendar day
// adds the day's allotment to, from the first review's day on, and that each
// review takes its length off, up to SESSION_CAP_DAYS allotments. Below 0 is
// time done ahead, which covers the coming days. It owes at most the quota's
// amount, so a card left alone for long isn't buried in catching up; a card
// without reviews owes that much.
export function quotaOwed(card: CardData | undefined, quota: Quota, now: number): number {
  const reviews = card?.reviews || []
  if (reviews.length === 0) return quota.amount
  const daily = quotaDaily(quota)
  let day = localDay(reviews[0].time)
  let owed = daily
  const advance = (to: number) => {
    if (to > day) owed = Math.min(quota.amount, owed + (to - day) * daily)
    day = Math.max(day, to)
  }
  for (const r of reviews) {
    advance(localDay(r.time))
    owed -= Math.min(r.length, SESSION_CAP_DAYS * daily)
  }
  advance(localDay(now))
  return owed
}

// Whether the card has a review on `now`'s calendar day.
export function doneToday(card: CardData | undefined, now: number): boolean {
  return (card?.reviews || []).some(r => localDay(r.time) === localDay(now))
}

// How much of the quota is met, 0 to 1: 1 when nothing is owed today, or when
// the card was done today, whatever it still owes.
export function quotaMet(card: CardData | undefined, quota: Quota, now: number): number {
  if (doneToday(card, now)) return 1
  return Math.min(1, Math.max(0, 1 - quotaOwed(card, quota, now) / quota.amount))
}

// How much of its `quota` field a line has met, 0 to 1, or null without a
// quota that parses.
export function lineQuotaMet(line: RenderLine, card: CardData | undefined, now: number): number | null {
  const quota = parseQuota(quotaField(line) ?? '')
  return quota === null ? null : quotaMet(card, quota, now)
}

// One line on a card's quota: `quota 1h/week: 8m34.29 owed, not met`, `… owed,
// done today`, or `quota 1h/week: 17m08.57 ahead, met`.
export function quotaSummary(line: RenderLine | null, card: CardData | null, now: number): string {
  const field = quotaField(line)
  if (field === null) return 'no quota'
  const quota = parseQuota(field)
  if (quota === null) return `quota ${field}: doesn't parse`
  const owed = quotaOwed(card ?? undefined, quota, now)
  if (owed <= 0) return `quota ${field}: ${ms(-owed / 1000)} ahead, met`
  return `quota ${field}: ${ms(owed / 1000)} owed, ${doneToday(card ?? undefined, now) ? 'done today' : 'not met'}`
}
