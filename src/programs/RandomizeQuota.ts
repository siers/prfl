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

// The ms logged on the card's reviews within the quota's window, each review
// counting for at most a day's allotment, so one long session can't meet the
// quota for the whole window.
export function quotaLogged(card: CardData | undefined, quota: Quota, now: number): number {
  const daily = quotaDaily(quota)
  return (card?.reviews || [])
    .filter(r => r.time > now - quota.window)
    .reduce((sum, r) => sum + Math.min(r.length, daily), 0)
}

// How much of the quota is met, 0 to 1.
export function quotaMet(card: CardData | undefined, quota: Quota, now: number): number {
  return Math.min(1, quotaLogged(card, quota, now) / quota.amount)
}

// How much of its `quota` field a line has met, 0 to 1, or null without a
// quota that parses.
export function lineQuotaMet(line: RenderLine, card: CardData | undefined, now: number): number | null {
  const quota = parseQuota(quotaField(line) ?? '')
  return quota === null ? null : quotaMet(card, quota, now)
}

// One line on a card's quota: `quota 1h/month: 27m00.00 logged, not met`.
export function quotaSummary(line: RenderLine | null, card: CardData | null, now: number): string {
  const field = quotaField(line)
  if (field === null) return 'no quota'
  const quota = parseQuota(field)
  if (quota === null) return `quota ${field}: doesn't parse`
  const met = quotaMet(card ?? undefined, quota, now) === 1 ? 'met' : 'not met'
  return `quota ${field}: ${ms(quotaLogged(card ?? undefined, quota, now) / 1000)} logged, ${met}`
}
