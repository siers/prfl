# Session CRDT

How much of the persisted Randomize state could sync as a join-semilattice,
the way the cards already do (`CardLattice.ts` over `Lattice.ts`). This is an
assessment, not a plan: nothing here is built yet.

Almost all of a session can be, in three groups: what the existing
combinators cover, what needs one new combinator (an epoch), and deck order,
which needs item identity first. Some state should stay on its own phone.

## A. Fits the existing combinators

| Field | Lattice |
|---|---|
| `Session.name`, `created` | `optional(min)`: set once, the earliest wins |
| `Session.opened` | `max` |
| `Session.text`, `driveFile` | `latest` on a stamped value, like a card's `bpm` |
| `lines` | `record(latest)`: 🔄, ⏩, `next` steps and append each rewrite a whole line, so a stamp per key is enough |
| `defined` | `gset`, within one eval |
| `ItemRef.done` | `Toggle`, from `CardLattice.ts` |
| `ItemRef.dropped` | stamped `latest`: bury adds 1 and unreview resets to 0, so it isn't a grow-only counter |
| `blockHeaders`, `memory.remembered` | stamped `latest`, tied to the eval that produced them |

## B. One new combinator: the epoch

`record` and `gset` only grow, but several actions clear things: a full eval
starting the session over, a timer restart, `reduceCleanSubdeck`,
`reduceDeleteSession`, and ♻️ dropping items that left the text.

An epoch is a pair (stamp, inner state). The join keeps the side with the
newer stamp; equal stamps join their inner states. That is still a lattice.
Two phones evaluating at once lose one phone's work in its epoch, which is
what "start over" means anyway.

Deleting a whole session or subdeck is the same combinator with an empty inner
state, or a `Toggle` on `deleted` compared against the last write.

**Timers** (`ItemRef.timer`, `totalTimer`, `totalCarried`):
`epoch(record<replica, latest<Timer>>)`. Each phone writes only its own slot,
the length is the sum of the slots, and a restart starts a new epoch. Clock
skew between phones doesn't matter, because each measures only its own time.
`subtract-and-restart` lands in the new epoch.

## C. Deck order

Bury, to-top, to-bottom, insert-after-current, spawn scheduling and ♻️ all
reorder a deck. With the existing pieces:

- deck = `record(itemId → { pos: latest<fractional index>, removed?: Toggle, ...progress })`
- order = sort by `(pos, itemId)`; a move writes a new `pos`

What blocks it: items have no identity. A deck can hold one key twice, and
`carryProgress` matches the nth copy to the nth. Items need ids such as
`key#n`, or one minted on insert, which changes `ItemRef` and needs a v11
migration in the manner of `fromCardsData`. Concurrent moves of one item are
settled by the newer write, which is fine for a practice queue.

## D. Stays on its own phone

- `current`, `cursorStack`: two phones on different cards is normal
- which session is active (the `session` / `sessions` split), `picker`
- `metro`, `execute`, `hideDone`, `countTotal`, `images`

All could be stamped values, but syncing them would have phones take over each
other's screen.

## Problems to settle first

1. **`done` is partly derived.** `markStartsDone` writes `done: true` from the
   cards — banned, FSRS not due, quota met — and cards synced in later won't
   update it. Under a CRDT it should be computed on read: card state OR the
   item's `Toggle`.
2. **Stash keys collide.** `freeKey` checks only the local phone, so two phones
   stashing at 10:30 both get `session-…-1030` and their sessions would be
   merged. The replica id belongs in the key.
3. **Volume.** `lines` hold whole `RenderLine`s, and a metro click with `next`
   rewrites one on every step. The sync posts whole states; sessions should
   send changes only. The `…At` builders in `CardLattice.ts` already are such
   changes, and the pattern extends.

## Order

Group A, then the epoch combinator with the timers, then item ids and deck
order. Item ids are the only step that changes the data model rather than how
it is stored.
