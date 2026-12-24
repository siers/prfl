import { Timer } from './Timers.ts'
import { RenderLine } from './RandomizeLangTypes.js'
import { fsrsWaiting } from './RandomizeFsrs'
import { lineQuotaMet } from './RandomizeQuota'
import { type Bans, type CardState, banTimes, cardData, cards, cardsClock } from './CardLattice'
import { type Stamp, deviceReplica, tick } from './Clock'

type UserItemData = {
  timer?: Timer,
  done?: boolean,
  dropped?: number,
  folded?: boolean, // a `#fold` card's params hidden by its button
}

// A deck entry: a pointer to its line by key, plus the progress made on it.
// The line itself lives once in `Lines`, so refreshing it shows everywhere the
// key is listed.
export type ItemRef = { key: string } & UserItemData

export type Lines = Record<string, RenderLine>

// An item resolved for reading: its line with the progress on top.
export type UserItem = RenderLine & UserItemData

export const toUserItem: (rl: RenderLine) => UserItem = rl => ({ ...rl, timer: undefined })

export function toItemRef(item: UserItem): ItemRef {
  const { key, timer, done, dropped, folded } = item
  return { key: key!, timer, done, dropped, folded }
}

export function resolveItem(lines: Lines, ref: ItemRef): UserItem {
  const { key, ...progress } = ref
  const line = lines[key] ?? { kind: 'renderline', contents: `error: no line for key ${key}`, key, separator: null, source: null }
  return { ...line, ...progress }
}

// A ✅ is an accepted review; leaving a card unreviewed after ten seconds on
// it is an unaccepted one.
export type Review = {
  time: number, // Date.now()
  length: number, // ms on the item's timer
  accepted: boolean,
  bpm?: number, // the metro's, when it was on
  wpm?: number, // a finished `type` passage's speed
  typingMs?: number, // and its typing time, first keystroke to finish — not the item's timer
  accuracy?: number, // and its accuracy, %: the passage's characters per keystroke, backspaces counted
}

// think flashcards
export type CardData = {
  reviewed?: number, // Date.now()
  bpm?: number,
  banned?: boolean, // starts out done wherever it shows up again
  reviews?: Review[], // oldest first
  fsrs?: number, // Date.now() of the opt-in: scheduled by FSRS from then on
  sticky?: boolean, // shown by `stickies()` in every session until erased
  stickyIn?: string[], // the sessions whose `stickies()` show it until erased there
  notes?: string, // the user's own notes on the card, never empty
}

export const isStickyIn = (card: CardData | null, session: string): boolean =>
  !!card && (!!card.sticky || !!card.stickyIn?.includes(session))

// Memory keeps the cards in their synced form (see CardLattice.ts); the rest
// of the app reads them as `CardData`.
export function syncedCards(memory: any): Record<string, CardState> {
  return memory.get('cards') || {}
}

export function cardMemory(memory: any): Record<string, CardData> {
  return Object.fromEntries(Object.entries(syncedCards(memory)).map(([key, card]) => [key, cardData(card)]))
}

// A stamp for changes made `now`, later than any the memory's cards hold.
export function cardStamp(memory: any, now: number): Stamp {
  return tick(cardsClock(syncedCards(memory), deviceReplica()), now)
}

// Joins `change` — one of CardLattice's, stamped by `cardStamp` — into `key`'s card.
export function cardChange(memory: any, key: string, change: CardState) {
  memory.set('cards', cards.join(syncedCards(memory), { [key]: change }))
}

export function findCard(memory: any, key: string): CardData | null {
  const card = syncedCards(memory)[key]
  return card ? cardData(card) : null
}

export function findBans(memory: any, key: string): Bans {
  const card = syncedCards(memory)[key]
  return card ? banTimes(card) : {}
}

// Banned cards come back already done, and so do FSRS cards not due yet, and
// cards whose quota is met. The quota is read off `lines`, the evaluated lines
// the refs were stored from, index for index: a tagged key's quota rides on
// its pointer, which isn't what gets stored when its card is defined.
export function markStartsDone(memory: any, refs: ItemRef[], now: number = Date.now(), lines: RenderLine[] = []): ItemRef[] {
  const cards = cardMemory(memory)
  const quotaDone = (i: number) => lines[i] !== undefined && lineQuotaMet(lines[i], cards[refs[i].key], now) === 1
  return refs.map((ref, i) => cards[ref.key]?.banned || fsrsWaiting(cards[ref.key], now) || quotaDone(i) ? { ...ref, done: true } : ref)
}
