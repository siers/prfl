import { arrayMove } from '../lib/Array.ts'
import { Direction, linearSeekFullNext, linearSeekPast } from './LinearSeek.ts'

// A generic, framework-agnostic distillation of Randomize's todo-list model.
// No review/flashcard/timer/metro components — only:
//   * drop down three — "bury": move the current item past the next visible ones
//     (dropThreePlus: past 3 + n of them)
//   * to top          — "star": move the current item to the front
//   * to bottom       — move the current item to the end, cursor to what followed it
//   * seeking         — linearSeek-based cursor that skips excluded items
//
// `A` is fully opaque. What counts as "excluded" (hidden + un-seekable) is the
// caller's business, passed in as a predicate per call — so done-ness, a
// hideDone toggle, separators, etc. all stay in the caller. Randomize passes
// `i => hideDone && (i.done || i.separator)`; the cursor/reorder mechanics here
// don't need to know what any of those mean.

// TODO: these two could be defined in terms of "deckEmpty(..)": showCheckmark / existing.some(i => !itemSkipped(i))

export type ListState<A> = {
  items: A[],
  current: number,
}

export type Exclude<A> = (item: A) => boolean

export const excludeNever = () => false
export const excludeAlways = () => true

export function freshState<A>(items: A[]): ListState<A> {
  return { items, current: 0 }
}

function clampIndex<A>(items: A[], index: number): number {
  if (items.length === 0) return 0
  return Math.max(0, Math.min(items.length - 1, index))
}

// direction = 0 is special, it will seek to the next item, only if the current is excluded
export function seek<A>(stateIn: ListState<A>, direction: Direction, exclude: Exclude<A>): ListState<A> {
  if (stateIn.items.length === 0) return stateIn

  // a stale cursor (e.g. its deck shrank on refresh) resolves from the nearest end
  const state = { ...stateIn, current: clampIndex(stateIn.items, stateIn.current) }

  const mustSeek = exclude(state.items[state.current]) || direction !== 0
  if (!mustSeek) return state

  const visits = linearSeekFullNext(state.items, state.current, direction || 1, exclude)
  const next = visits.length > 0 ? visits[0] : state.current
  return { ...state, current: clampIndex(state.items, next) }
}

// Jump the cursor straight to `index`, then resolve away from it if it's excluded.
export function setCurrent<A>(state: ListState<A>, index: number, exclude: Exclude<A>): ListState<A> {
  const moved = { ...state, current: clampIndex(state.items, index) }
  return exclude(moved.items[moved.current]) ? seek(moved, Direction.Forward, exclude) : moved
}

// `atLeast` is a lower bound on where the item lands: the drop target is the later
// of "three visible items down" and `atLeast`. Callers pass `bottomOfQueue` here to
// push a repeatedly-dropped item below the items still trailing it, so it stops
// competing with tasks that haven't had a turn.
export function dropThree<A>(state: ListState<A>, excludeForBury: Exclude<A>, excludeForVisibility: Exclude<A> = excludeNever, atLeast: number = 0): ListState<A> {
  return dropThreePlus(state, 0, excludeForBury, excludeForVisibility, atLeast)
}

// dropThree, `plus` visible items further down.
export function dropThreePlus<A>(state: ListState<A>, plus: number, excludeForBury: Exclude<A>, excludeForVisibility: Exclude<A> = excludeNever, atLeast: number = 0): ListState<A> {
  if (state.items.length === 0) return state

  const ahead = linearSeekPast(state.items, state.current, Direction.Forward, excludeForBury, 1, 1)
  const down = ahead[clampIndex(ahead, 2 + plus)]
  const target = clampIndex(state.items, Math.max(down, atLeast))
  const items = arrayMove(state.items, state.current, target)
  const new_ = { ...state, items }

  return seek(new_, 0, excludeForVisibility)
}

// Where an item sinks to when it drops out of contention: the last visible index
// still occupied by an item whose `droppedOf` trails `dropped` by more than one —
// i.e. the bottom of the run of items that haven't had their turn yet. Returns 0
// when nothing trails, so an item's first drop stays an ordinary drop-three.
export function bottomOfQueue<A>(state: ListState<A>, dropped: number, droppedOf: (item: A) => number, exclude: Exclude<A> = excludeNever): number {
  return visible(state, exclude)
    .filter(([item, index]) => index !== state.current && droppedOf(item) + 1 < dropped)
    .reduce((bottom, [_, index]) => Math.max(bottom, index), 0)
}

export function toTop<A>(state: ListState<A>): ListState<A> {
  if (state.items.length === 0) return state

  const items = arrayMove(state.items, state.current, 0)
  return { ...state, items, current: 0 }
}

// The cursor stays at the same index — now the item that followed — and
// resolves forward off it if that one is excluded.
export function toBottom<A>(state: ListState<A>, exclude: Exclude<A>): ListState<A> {
  if (state.items.length === 0) return state

  const items = arrayMove(state.items, state.current, state.items.length - 1)
  return seek({ ...state, items }, 0, exclude)
}

export function visible<A>(state: ListState<A>, exclude: Exclude<A>): [A, number][] {
  return state.items.flatMap((item, i) => exclude(item) ? [] : [[item, i] as [A, number]])
}
