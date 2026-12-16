import { type Clock, type Stamp, compareStamps } from './Clock.ts'
import { type Lattice, gset, latest, min, optional, record, struct } from './Lattice.ts'
import type { CardData, Review } from './RandomizeTypes'
import type { RenderLine } from './RandomizeLangTypes'

// The synced form of `CardData`: every field a lattice, so two phones' cards
// join into one whatever order they sync in. `cardData` reads it back.

// Set on, set off: whichever was stamped later is the current state.
export type Toggle = { on?: Stamp, off?: Stamp }

export type Lww<A> = { at: Stamp, value: A }

// `time` comes off the recording replica's clock, so (time, replica) names a
// review. Reviews from before syncing have no replica.
export type SyncedReview = Review & { replica?: string }

export type CardState = {
  reviews?: SyncedReview[], // only ever added to
  reviewed?: Toggle,
  banned?: Toggle,
  bpm?: Lww<number>,
  fsrs?: number, // the earliest opt-in wins
  // Sticky everywhere: stickies from before they were kept per session. Only
  // an erase still changes it.
  sticky?: Toggle,
  // Sticky in each session, by the session's name.
  stickyIn?: Record<string, Toggle>,
  // The card as it was stickied: `stickies()` shows it from here, so a card
  // no evaluation produces, such as a spawned one, comes back too.
  stickyLine?: Lww<RenderLine>,
}

const reviewId = (r: SyncedReview) => `${r.time}:${r.replica ?? ''}`

const stamp = latest(compareStamps)

const toggle = struct<Toggle>({ on: stamp, off: stamp })

export const card: Lattice<CardState> = struct<CardState>({
  reviews: optional(gset(reviewId, (a, b) => a.time - b.time)),
  reviewed: optional(toggle),
  banned: optional(toggle),
  bpm: latest<Lww<number>>((a, b) => compareStamps(a.at, b.at)),
  fsrs: optional(min),
  sticky: optional(toggle),
  stickyIn: optional(record(toggle)),
  stickyLine: latest<Lww<RenderLine>>((a, b) => compareStamps(a.at, b.at)),
})

export const cards: Lattice<Record<string, CardState>> = record(card)

const isOn = (toggle?: Toggle): Stamp | undefined =>
  toggle?.on && (!toggle.off || compareStamps(toggle.on, toggle.off) > 0) ? toggle.on : undefined

export function cardData(s: CardState): CardData {
  const reviewed = isOn(s.reviewed)
  return {
    ...(reviewed && { reviewed: reviewed.t }),
    ...(s.bpm && { bpm: s.bpm.value }),
    ...(isOn(s.banned) && { banned: true }),
    ...(s.reviews && { reviews: s.reviews.map(({ replica: _, ...review }) => review) }),
    ...(s.fsrs !== undefined && { fsrs: s.fsrs }),
    ...(isOn(s.sticky) && { sticky: true }),
    ...(stuckIn(s).length > 0 && { stickyIn: stuckIn(s) }),
  }
}

const stuckIn = (s: CardState): string[] =>
  Object.entries(s.stickyIn ?? {}).filter(([, toggle]) => isOn(toggle)).map(([session]) => session)

// When the card was stickied in `session`, if it is sticky there.
const stickyOn = (c: CardState, session: string): Stamp | undefined => isOn(c.stickyIn?.[session]) ?? isOn(c.sticky)

// The lines of the cards stickied in `session`, the earliest stickied first.
export function stickyLines(cs: Record<string, CardState>, session: string): RenderLine[] {
  return Object.values(cs)
    .flatMap(c => {
      const on = stickyOn(c, session)
      return on && c.stickyLine ? [[on, c.stickyLine.value] satisfies [Stamp, RenderLine]] : []
    })
    .sort(([a], [b]) => compareStamps(a, b))
    .map(([, line]) => line)
}

// When the card was last banned and last unbanned. The toggle keeps no older
// ones.
export function banTimes(s: CardState): Bans {
  return {
    ...(s.banned?.on && { on: s.banned.on.t }),
    ...(s.banned?.off && { off: s.banned.off.t }),
  }
}

export type Bans = { on?: number, off?: number }

// Changes, each a state of its own: join it into the card, here and on every
// phone it syncs to. `at` is a fresh tick of this phone's clock.

const stamped = (at: Stamp, review: Omit<Review, 'time'>): SyncedReview => ({ ...review, time: at.t, replica: at.r })

// A ✅. `review` is left out when the try was too short to record.
export function reviewedAt(at: Stamp, bpm?: number, review?: Omit<Review, 'time'>): CardState {
  return {
    reviewed: { on: at },
    ...(bpm && { bpm: { at, value: bpm } }),
    ...(review && { reviews: [stamped(at, review)] }),
  }
}

export const unacceptedAt = (at: Stamp, review: Omit<Review, 'time'>): CardState => ({ reviews: [stamped(at, review)] })

// Time committed from the card menu: an accepted review that leaves the card's
// last-reviewed date as it was.
export const committedAt = (at: Stamp, review: Omit<Review, 'time'>): CardState => ({ reviews: [stamped(at, review)] })

export const unreviewedAt = (at: Stamp): CardState => ({ reviewed: { off: at } })

export const bannedAt = (at: Stamp, ban: boolean): CardState => ({ banned: ban ? { on: at } : { off: at } })

export const bpmAt = (at: Stamp, bpm: number): CardState => ({ bpm: { at, value: bpm } })

export const fsrsAt = (at: Stamp): CardState => ({ fsrs: at.t })

// Stickying in `session` keeps the line to show; unstickying leaves the last
// one be, and erases a sticky from before sessions kept their own.
export const stickyAt = (at: Stamp, session: string, line: RenderLine | null): CardState =>
  line
    ? { stickyIn: { [session]: { on: at } }, stickyLine: { at, value: line } }
    : { stickyIn: { [session]: { off: at } }, sticky: { off: at } }

// A card from before syncing. Its `reviewed` time stands in for its stamp;
// what has no time of its own is stamped `at`.
export function fromCardData(c: CardData, at: Stamp): CardState {
  return {
    ...(c.reviewed && { reviewed: { on: { t: c.reviewed, r: at.r } } }),
    ...(c.banned && { banned: { on: at } }),
    ...(c.bpm && { bpm: { at, value: c.bpm } }),
    ...(c.reviews && { reviews: c.reviews }),
    ...(c.fsrs !== undefined && { fsrs: c.fsrs }),
  }
}

export function fromCardsData(cs: Record<string, CardData>, at: Stamp): Record<string, CardState> {
  return Object.fromEntries(Object.entries(cs).map(([key, c]) => [key, fromCardData(c, at)]))
}

// A phone's clock, read off the cards it holds: whatever was joined in from
// other phones is among them, so a tick is later than all of it.
export function cardsClock(cs: Record<string, CardState>, replica: string): Clock {
  const toggleT = (toggle?: Toggle) => Math.max(toggle?.on?.t ?? 0, toggle?.off?.t ?? 0)
  const last = Object.values(cs).reduce((t, c) => (c.reviews || []).reduce(
    (t, r) => Math.max(t, r.time),
    Math.max(t, toggleT(c.reviewed), toggleT(c.banned), toggleT(c.sticky), ...Object.values(c.stickyIn ?? {}).map(toggleT), c.bpm?.at.t ?? 0, c.stickyLine?.at.t ?? 0, c.fsrs ?? 0),
  ), 0)
  return { replica, last }
}
