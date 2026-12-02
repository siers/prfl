# Typing scheduler

Reorder a block of typing texts every time it is evaluated, so slow texts come
up more often and fast ones still come up on a predictable cycle.

## Goal

- A list is practised in uneven chunks: some days nothing, some days a few
  items, some days two full passes.
- The list is never trimmed. Only its order changes, so wherever practice
  stops, the front of the list was the right part to do.
- No text ever drops out of the routine.

## The ordering

Never-typed texts go first, in their given order. The rest are sorted by score,
highest first:

1. **Speed** — the mean WPM of the text's last 3 runs. With fewer than 3, the
   block median fills in the missing runs: one run counts as
   `(speed + 2 × median) / 3`.
2. **Weight** — how much more often it should come up than a median-speed text:
   `clamp((median / speed)^k, 1/3, 3)`.
3. **Staleness** — the number of reviews of this block's texts since this
   text's last review.
4. **Score** — `staleness × weight`.

| Parameter | Value | Controls |
|---|---|---|
| Runs averaged | 3 | how quickly one bad run stops mattering |
| Exponent `k` | 3 | how strongly speed changes frequency |
| Weight cap | 1/3 to 3 | the widest gap between the slowest and fastest text |
| Median | per block | what counts as slow, relative to the other texts |

Over time each text comes up in proportion to its weight.

## Why

- **Reorder, don't trim.** The cut-off is wherever practice stops that day, so
  the order alone decides what gets done. Two full passes cover everything;
  a few items cover the highest scores.
- **Staleness counts practice, not days.** Practice comes in bursts. Counted
  in reviews, idle days change nothing and the order only moves when you
  practise.
- **Weights, not "slowest first".** Slowest-first starves the fast texts.
  A weight makes a fast text's score keep growing while it waits, until it
  overtakes a slow text that was just done.
- **Speeds are averaged and padded.** Run-to-run noise is close to the
  differences between texts, so a single run must not set a text's priority.
  Padding toward the median lets a text's own speed take over gradually.
- **Median per block.** Getting faster overall doesn't shift anything; only
  how hard a text is relative to the others does. A text you get faster at
  loses weight on its own.
- **The cap bounds the spread.** Even the fastest text keeps a fixed share.

## Prerequisite

Enter on an unfinished passage currently counts as an accepted review without a
speed. Under this ordering that resets the text's staleness, so a text you
bailed on would look freshly done. Make an unfinished Enter do nothing first.

## In the code

- One more sort inside `pickTasksStateless`, used in place of `byReviewed` for
  blocks that opt in with a token flag in `scheduleBlocks`, e.g. `texts~wpm`.
  Quota and FSRS cards keep their current priority.
- Everything needed is already in the reviews (`wpm`, `typingMs` on each
  review), so nothing new is stored.

## Built (2026-11-30)

As `#typingSchedule`, a block order like `#byReviews`, not a `scheduleBlocks`
token. Two parameters changed after looking at the production data (31
texts, 170 runs): a text's runs spread by about 8 wpm, the texts' true speeds
by about 3, so a text's own mean outweighs the block median only after about 7
runs.

- **Speed** averages all of a text's runs, not the last 3, padded with 7 runs
  at the median (`TYPING_PRIOR_RUNS`). With fewer runs, or the last 3 only,
  the order would mostly follow noise.
- Realistically the weights then span about 0.85 to 1.25, not the full 1/3
  to 3. The cap stays as a bound.
- No warm-up effect showed: the first text of a session is typed no slower,
  so putting slow texts first doesn't keep them slow.
- The score order is jittered by up to 2 places (`TYPING_JITTER_PLACES`,
  2026-12-02): a strict ranking made each pass look the same.
