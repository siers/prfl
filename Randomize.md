# Randomize

The practice-list program: you write a list in a small language (`.rndl`), it
generates concrete items, and then you walk them with timers, a metronome and a
review memory that remembers what you've already done.

This document covers the parts that aren't legible from the source: the DSL, how
timers nest, how reviewing reorders the queue, how tags behave once they're on
screen, and the `next` programme.

`exercises/full.rndl` is the reference practice list — the richest real example.
`./scripts/rndl exercises/full.rndl` renders one to stdout without the UI.

---

## 1. The `.rndl` language

A file is a list of lines. Blank lines are dropped. Every line is a comment, a
header, or an item.

### Comments

```
# V, Warmup
```

`#` must be at **column 0** — no leading whitespace. A `#` mid-line is ordinary
text, so `Bassline: [keys()] # great` keeps the tail.

### Headers and blocks

Headers split the file into blocks. The marker is `-=-` or `---`, and the
difference is the single most important thing to remember:

| Syntax | Order | Lands in | Callable |
|---|---|---|---|
| `-=-` | written order | root deck | — |
| `---` | **shuffled** | root deck | — |
| `-=- name` | written order | nowhere (or subdeck `name/`) | `block('name')` |
| `--- name` | **shuffled** | nowhere (or subdeck `name/`) | `block('name')` |

**`---` shuffles, `-=-` keeps order.** One character, inverted meaning, no
mnemonic — this is the easiest thing in the language to get wrong.

A *named* block goes nowhere on its own: it's a definition, called from an
expression.

**A header's name is an item line.** Whitespace after the marker is dropped and
the rest is parsed and evaluated exactly like an item — `{}`, `[]` with tags,
`Key: description` — except for the `Nx` multiplier. The line's
[key](#line-keys) names the block; without a `Key:` prefix, the first word is
the key and the whole text is the description:

```
-=- scales: three octaves      # key scales
-=- warmup for today           # key warmup
-=- Key-{keys()}: [k]          # key Key-<first key>
```

Only the first line an explode yields counts; none (`{after(…)}` gating) drops
the block entirely. Headers are evaluated where they stand, so they see globals
assigned above them, and they're evaluated **once**, with the root deck: the
evaluated headers are kept in state, and instantiating a subdeck reuses them
rather than re-rolling the names.

**Subdecks come from blocks.** An item whose key equals a named block's name
gets a 📂: entering it instantiates the subdeck `name/` from that block, ordered
like `scheduleBlocks('name')` (least-recently-reviewed first) — unless its
[order](#block-order) says otherwise. It's lazy — the
block is evaluated on 📂, not on 🔄. To do that the whole text is re-evaluated, so
the block sees every block and global — but randomly assigned globals are
rolled again and can differ from what the root deck shows. Wrap one in
`remember('name', () => …)` to keep it: evaluating the text stores its value in
memory, and a subdeck reads it back instead of rolling it —
`{keyz=remember('keyz', () => pickKeys()…);}`. A live deck
is re-entered as-is; an exhausted or 🧹-cleaned one is instantiated fresh. The
item that opened a block subdeck is marked done once every item of the deck is,
whether you marked them or they started out done (banned, FSRS not due, quota
met). Like suspend, that records no review. It works its way up nested
subdecks too, but only down from the item you entered through, and only the
next time an item is marked done or the deck is entered. Items
inside a subdeck can open their own block subdecks the same way. `name*` puts the
block's lines inline instead, ordered exactly as entering its subdeck would —
including the order. It's a key, so
it fits a key list (`Scales, warmup*`) and takes a multiplier and `name::`.
`prefix:name*` puts them in prefixed, as `scheduleBlocks('prefix:name')` would:
`St:StandardsT*`. `name+` is the item `name`, 📂 and all, kept only while the
block yields a line: `focus1+, Drills+` lists the blocks that still hold
something and drops the ones emptied or commented out. To find out, the block
is evaluated with the root deck, as `name*` would be, so the cost and any
assignments it makes are the same. Unlike `name*`, it takes tags. A block whose
lines all start out done (banned, FSRS not due, quota met) still yields them,
so its item stays.

<a id="block-order"></a>**`#scheduled` / `#shuffled` / `#unscheduled` / `#unscheduleNew` / `#byReviews` / `#typingSchedule` set a block's order.** They're
mutually exclusive, and on a header they override the marker:

| Order | Lines | Subdeck / `name*` |
|---|---|---|
| `#scheduled` | per marker | least-recently-reviewed first |
| `#shuffled` | shuffled, even for `-=-` | as shuffled |
| `#unscheduled` | as written, even for `---` | as written |
| `#unscheduleNew` | per marker | never-reviewed first, in block order; then least-recently-reviewed first |
| `#byReviews` | per marker | strictly by accepted review count, fewest first: never-reviewed in block order, each other tier least-recently-reviewed first |
| `#typingSchedule` | per marker | never-reviewed first, in block order; then by reviews of the block since each line's last, times a weight from its typing speed — slower texts come up more often, up to 3× a median one, faster ones down to ⅓ |

Without one, a subdeck is scheduled and `block('name')` follows the marker —
`block()` never schedule-sorts; `scheduleBlocks()` does. Each is shorthand for
an `order` field, the named value first: `#scheduled` is
`` [s(`scheduled unscheduled`)]order `` (no `shuffled` to rotate to), `#shuffled` is
`` [s(`shuffled unscheduled scheduled`)]order ``, `#unscheduled` is
`` [s(`unscheduled scheduled shuffled`)]order ``, `#unscheduleNew` is
`` [s(`unscheduleNew scheduled unscheduled`)]order ``, `#byReviews` is
`` [s(`byReviews scheduled unscheduled`)]order ``, `#typingSchedule` is
`` [s(`typingSchedule scheduled unscheduled`)]order `` — the block follows the first
value, and only that value shows (`show-1`, unless a `show` flag is given).
Flags carry over (`#unscheduled:hide`). On the item pointing at a block
(`warmup: #shuffled`) they decide that item's subdeck, over the header — rotate
the field to switch. A live subdeck is re-entered as-is, so a switch shows on
the next fresh instantiation.

**`name::` moves a line into a block.** `warmup::Thing: do this`, written
anywhere, is appended to the end of the first block whose header is written
`warmup` — as `Thing: do this`. The name is matched against the header as
written, before evaluation, so a header named by `{}`/`[]` can't be targeted.
Without a written block, the lines make a `-=- name` block of their own, placed
before everything else so any block can call it: `-=- block` holding
`another::thing` gives `{scheduleBlocks('another')}` a block to schedule. A multiplier goes
in front: `2x warmup::Thing`.

**`Item < rest` gives an item its block in one line.** It lists `Item` where
it stands, and moves `rest` into the block `Item`, as `Item::rest` would, so
the item's 📂 opens it. With a key list for `rest`, a piece gets a shared block,
prefixed, and lines of its own:
`HowHighTheMoon < HHTM:jazz-piece*, HHTM-Writing-VoiceLeading`. `Item` takes a
multiplier and tags, as in a key list, and they stay on it:
``Item [`1h/week`]quota < A, B``.

**`::` with no name defines a card.** `::Scales: [key] three octaves` goes to
no block at all: it's evaluated into the card store under its key, with nothing
placed in any deck. A line that is just the key — `Scales:` or a bare `Scales`
— points at it, from the root deck, a block subdeck or the insert action:

```
-=-
warmup
Scales:                      # shows "Scales: [G] three octaves"
-=- warmup
Scales                       # the same card
::Scales: [key] three octaves
```

Several pointers fit on one line: a line of nothing but comma-separated keys
— `Scales, Arps:, Bowing` — is one line per key, in that order. A multiplier
and a `name::` prefix apply to each (`2x warmup::Scales, Arps`). A key without
a `:` can carry tags, which ride on its pointer and leave the key alone:
``Scales3 [`1h/3days`]quota, Arps3`` is `Scales3` with a [quota](#scheduleblocks-sentence-syntax)
and a plain `Arps3`. A tagged key never replaces a stored card, and needs no
card behind it. Anything else on the line (`Scales: slow, legato`) keeps it a
single ordinary line.

A bare key never replaces a stored card; it's only a card of its own while its
key has none. A definition replaces any line with its key, wherever either is
written — the first definition per key wins. Definitions are evaluated after
every block, in written order, so they see globals as the blocks left them.
`{}` works as anywhere (`::Key-{keys()}: …` defines one card per key). Inserting
a definition updates that card everywhere it's pointed at and adds no item.

Blocks are registered in file order, so a block must be defined **before** the
block that calls it. Adjacent non-empty root blocks get a `---` separator line
between them automatically; that's output, not something you write.

### Item lines

Everything else. Two kinds of embedded expression, and the distinction is the
core of the language:

```
Scales: [key] three octaves        # [] interpolates — one line, a re-rollable blank
Bowing-{ss(`dim sixths ysaye`)}:   # {} explodes — one line per value
```

**`{expr}` — explode.** Evaluated once per line, *before* interpolations. The
result is a list, and each element becomes **its own output line**. Multiple
`{}` on a line multiply out. Explodes are **not** re-rollable — nothing records
them, so ⏩/🔄 can't touch them; only a full re-eval re-runs them.

What it accepts:

| Result | Effect |
|---|---|
| `RenderLine[]` | spliced in as-is, surrounding text discarded (`{scheduleBlocks(…)}`) |
| `string[]` | marker replaced per element |
| `string[][]` | each inner array joined with a space, wrapped in `[ ]` |
| `undefined` | **zero lines** — the line disappears |

That last row is load-bearing. It's how date-gating works:

```
{after('2026-04-05', '')}ShiftingSevcik: [key] Sevcik, no gliss
```

**`[expr]` — interpolate.** Evaluated after explodes, once per produced line.
Values render joined by spaces, truncated to 50 chars, wrapped in literal square
brackets. The template and the resolved values are kept on the line, which makes
it re-rollable — and makes the *whole value list* (not just the shown head) the
parameter space that deck-spawning expands.

### Statement form

If a command's text ends with `;` it's compiled as a function body instead of
`return <expr>`. It then returns `undefined` — which emits zero lines. That's
how assignments work:

```
{stops=`thirds fourths sixths octaves`;}    # sets a variable, prints nothing
{n=5;}
```

Assignments create ordinary JS globals that persist for the rest of the
evaluation, which is how `key`, `keys` and friends flow between blocks.

The `[expr]` form both assigns *and* renders: `[keyz=keys().slice(0, 1)]`.

### Line multipliers

`Nx ` at line start — digits, `x`, one mandatory space:

```
0x ShiftingSlides: [key]      # suppressed
2x Bowing: [ss(`GDAE`)]       # two copies, each re-rolled independently
```

Copies are made *before* evaluation, so they differ.

### Line keys

A rendered line starting with a word followed by `:` (or nothing) gets that word
as its **key**:

```
DoTheLaundry: do it     ->  key = DoTheLaundry
Scales3: [key] ...      ->  key = Scales3
```

Every item has a key, and items with the same key are one card: a re-roll
shows on each, and a [definition](#headers-and-blocks) can stand in for all of
them. A line without one gets `Nr` and 6 hex digits of a hash
of the line as written, its `[]` expressions included (their tags not) — after
`{}` explodes, before `[]` rolls — so a re-roll
keeps the key and each exploded line gets its own, as does each copy a `2x`
makes. Identical lines written apart share it. Headers don't take a hash key: their first word names the
block.

The key is the identity used for review memory, scheduler ordering, and subdeck
prefixes. Keys are derived **after** substitution, so a key can contain an
exploded value — `Key-{pickKeys().flat()}` yields `Key-C`, `Key-G`, …

### Escaping

The extraction regexes are non-nesting and stop at the first unescaped closing
bracket. Inside `[…]` you must escape brackets:

```
[\[...ss(`G D A E`), ...ss(`GD DA AE`)\]]
{keyz.flatMap(k => { key = k; return block('warmup-key') \})}
```

### `scheduleBlocks` sentence syntax

```
{scheduleBlocks('scales scale-stops bowing shifting')}
{scheduleBlocks(`WFL:jazz-piece`)}
{scheduleBlocks('scales-0 shifting-0')}
{scheduleBlocks('scales-3%50 shifting%0')}
```

Each whitespace-separated token is `[prefix:]name[-count][%shuffleFactor]`. Omitting the count
takes the whole block; `-N` takes N after sorting least-recently-reviewed first;
`-0` takes none. A `prefix:` prepends `prefix-` to both key and contents, so
reviews record under the rendered key. A line starting with `-` opts out:
instead of being prefixed, its leading `-` is stripped (`-shared: …` → `shared: …`).

The order is that sorted list, jittered: every item moves fewer than
ceil(`shuffleFactor`% of the block) places, the most in the middle and tapering
towards the ends, so the oldest and newest stay put about 80-85% of the time.
The default is 100: in a 20-item block items move about 1.6 places on average,
at most 8. Blocks under about 8 items get a boost that fades with size, so a
4-item block still reorders about half the time. `%0` is strict
oldest-first; `%50` is calmer.

A line's `quota` field asks for practice logged on it — the timer length of
its reviews — per window: `` t1: etude [`1h/month`]quota ``. The value is
`<amount><s|m|h>/[n]<second|minute|hour|day|week|month>` (`30m/week`,
`1.5h/2weeks`, `10s/2minutes`; a month is 30 days). The window shortens to
`s`, `m`, `h`, `d`, `w` and `mo` — `m` is a minute, as in the amount:
`1h/mo`, `30m/2w`, `10s/2m`. The quota is kept as a running total of time
owed: each calendar day adds its share (`1h/week` is 8m34s a day), from the
first review's day on, and each review takes its length off. A session counts
for at most three days' shares, and a card owes at most the quota's amount.
Time done beyond the day's share carries over: three days' worth today covers
today and the next two days. Lines that owe time go before everything else,
the most behind first. Lines that owe nothing, or were done today, start done, like a banned card,
so they're hidden while done items are; they're scheduled last.
The field never renders.

### The expression language

Arbitrary JavaScript, compiled with `new Function`. Errors become an
`error: …` line rather than crashing the file. In scope: ~100 helpers from
`RandomizeLangUtils.ts` (`s`, `ss`, `pick`, `shuffle`, `shuffleX`, `zip*`,
`divide`, `perm`, `pyramid`, `after`, `maybeEvery`, `metroS`, `frets`,
`block`, `blockLines`, `scheduleBlocks`, …), the `ToneLib` and `ToneLibViolin`
namespaces, `memory`, `remember`, and — inside `[…]` only — `fields`.

---

## 2. Timers

Three levels run off one start/stop state.

- **Total** — the whole session. Grey, on the left. Formatted `h/m` above an
  hour, otherwise `m/s`.
- **Per-deck-item** — every item carries its own timer, and each ancestor cursor
  on the stack accumulates too.
- **Local** — the current item. Centre, and re-rendered every ~45 ms straight
  into the DOM, bypassing React.

When you're nested in a subdeck, the "global" figure on display is the *parent
item's* timer, not the session total.

Running-state flows **down** from the total: start or stop anything and every
level syncs. Elapsed length is tracked **per level**, which is what makes
subtraction meaningful.

| Command | Trigger | Effect |
|---|---|---|
| `start` / `stop` | tap the centre timer, ▶️, metro power-on | total + leaf; ancestors follow the total |
| `restart` | swipe **N** on the timer | zeroes the leaf only |
| `subtract-and-restart` | swipe **W** on the timer (⏪) | subtracts the current item's elapsed time from the total **and every ancestor**, then restarts the leaf |
| `local-as-global` | internal | run after every advance/spawn/enter/pop so a new leaf inherits the running state |

`subtract-and-restart` is the "I got distracted" button: the time you just
burned is removed from every level that counted it, not just the item.

Siblings of the cursor are always stopped. Changing item or deck in planning
mode stops the local timer.

---

## 3. Reviewing

Six actions, all swipes on the item card:

| Swipe | Action | Memory | Order |
|---|---|---|---|
| **E** → | review ✅ | `{reviewed: now, bpm}`, accepted review if timer ≥ 10 s | — |
| far **E** →→ | review + FSRS 🧠 | as review; `fsrs: now` the first time | — |
| **W** ← | suspend 📚 | unaccepted review if timer ≥ 10 s | — |
| far **W** ←← | ban 🚫 | `banned: true`; on a banned card, unbans | — |
| **N** ↑ | surface 🌟 | `reviewed: 0`, `dropped: 0`, unbanned | **to top** |
| **S** ↓ | bury ✘ | unaccepted review if timer ≥ 10 s | **drops down** |

Review marks done and records *when* and *at what bpm*. Suspend marks done
**without** recording practice — hidden, but not counted as done. Surface undoes
a review and pulls the item back to the front.

Each card also keeps its history in `reviews`, oldest first: `{time, length,
accepted}`, where `length` is the ms on the item's own timer. A review appends
an accepted one if the timer reached ten seconds — `reviewed` is set either
way. Suspend and bury append an unaccepted one under the same ten-second
threshold — a try that didn't land — and otherwise record nothing.

**FSRS is opt-in per card.** The far right swipe reviews the card and, the first
time and after a confirmation, turns on [FSRS](https://github.com/open-spaced-repetition/ts-fsrs) for it
(`fsrs: <opt-in time>`) — meant for cards that are strong, atomic and stable.
After that it's just a review. FSRS state isn't stored: it's replayed from the
card's `reviews` since the opt-in, accepted as Good and unaccepted as Again,
with learning steps off. An FSRS card not yet due starts out done, like a banned
one; scheduling puts the due ones first, most overdue first. Every other card
is still scheduled by `reviewed`.

Ban asks for confirmation first, then marks done like suspend, but the ban
sticks to the card: wherever the key shows up again — re-eval, reload, spawned
or entered decks, inserts — it starts out done. Surfacing a banned item lifts the ban.

**Sticky** (the long-press menu) keeps a card for later: `{stickies()}` in the
text puts every stickied card there, earliest stickied first, from the next
evaluation on. A sticky is only the card's key: `stickies()` evaluates the line
the text writes under that key, in whichever block or `::Key:` definition, so an
edit to the card shows up. Being evaluated where `stickies()` is, it sees only
the globals assigned before that. A key the text doesn't write — a card since
deleted, or one only evaluation names (`Rot-{…}`, an `Nr` hash) — comes as a
bare key: the session's stored card, if any. A spawned card can't be stickied.
A stickied card gets an eraser button next to its others,
wherever it shows; erasing takes it out of `stickies()`. A card that is both
stickied and in the list shows twice.

`#sticky` on a card stickies it the first time an evaluation makes it, that is
when its key has no memory entry at all: write a new card with `#sticky` and it
comes back in `stickies()` until erased. A card that already has an entry is
left alone, so an erased one stays erased. A `::Key:` definition counts though
nothing points at it.

### How burying actually works

This is the scheduling heart of the app. Burying increments the item's `dropped`
count and moves it down — but not by a fixed amount:

1. It moves past the next **three visible** items, where "visible" excludes
   items whose own `dropped` count trails the current item's by 2 or more.
2. But never above `bottomOfQueue`: the last visible index holding an item whose
   `dropped` trails by more than one.

The effect is that the **first** bury is an ordinary drop-three, but an item you
keep burying sinks below everything that hasn't had its turn yet — it stops
competing with fresh material instead of resurfacing every few items.

Review state lives in a serialized map of `key -> {reviewed, bpm, reviews, fsrs}`, which is
what `scheduleBlocks` and the spawn scheduler sort on. Unseen items fall back to
a stable hash of their contents, so ordering is deterministic rather than
arbitrary.

Item colour reflects this: done and reviewed **over 12 hours ago** is red, done
is green, an accumulated timer past 180 s is orange, otherwise grey.

---

## 4. Tags in the UI

A tag is written immediately after a `]`:

```
[expr]tag
[expr]tag:flag:flag
[expr]:flag            # leading colon -> auto-named tag1, tag2, …
#tag                   # shorthand for []tag: a tag with no value
#tag:flag
```

`#tag` only counts at the start of a word — `Key#2` and `a#b` stay text — and
a `#` at column 0 is still a comment.

**The first `:`-segment is the field's NAME, not a flag.** `[x]freeze` creates a
field *called* "freeze" and freezes nothing; you want `[x]key:freeze`. There is
no validation, so a mistake here is silent.

Tag names matter beyond identity: `metro` pins the bpm (and is
overwritten when you change the tempo — 🔄 restores the authored value), `tones`/`sheet` feed the
synth and engraver, `accent` shapes the click's volume beat by beat (see
below), a name containing `image` contributes an image, `br`
(`[…]br` or `#br`) prints nothing but ends the visual line, `buttons`
(`#buttons`, or a `buttons` entry from a multi-tag source) puts the item's
buttons (🔄 ⏩ …) in its place instead of after the item, `fold` (`#fold`)
adds a 🔼 to the buttons that hides every other param on the card but the
`unfolded` ones, 🔽 showing
them again — kept on the item for the session, shown by default — `sticky` (`#sticky`)
stickies a new card (see Reviewing), and `next`
drives the programme in §5.

### Accents

``[`S w s w`]accent:hide`` multiplies the click's volume beat by beat, cycling
through the pattern: `S` strong (1), `s` semi-strong (0.6), `w` weak (0.3),
`-` silent (0), or a plain number. Letters may run together (`Swsw`, `Sww` for
3/4, `Swwsww` for 6/8). It stacks on the metronome volume, so the break fade
still fades it. A new item's pattern starts the bar over on the next click.

### One source, several tags

A `[]` whose command returns a plain object, or an array of
substitution-like objects, generates one tag per entry, rendered in place and
space-separated:

```
[({ key: 'C', mode: { contents: s('dorian lydian'), tags: s('show-1') } })]src
[s('C G').map((v, i) => ({ tag: 'k' + i, contents: v }))]src
```

A source registered in `fieldSources` (`RandomizeLangUtils.ts`) is called with
its own arguments only; the evaluator passes it the line's `fields` and
`rotating`: `[rootMotions()]`, `[keyChoice('kRm')]`. `keyChoice` is a clickable
choice of keys — kMin, kMaj, kMinmaj, or the RootMotions card (kRm) — starting
on the one given, kMaj by default. Its params are `small`. Written
`[keyChoice()]:nonrotated`, a ⏩ leaves all of its fields alone, the keys too, so
the card's other fields can step under one key; clicking `keys` still rotates them.
``[ssUI(`1234567`)]pos:show-1`` is `ss` with a clickable order: `pos` holds
the values, under the flags written on it, and `posOrder` (🔀 shuffled / 🔢 as
written) switches them; 🔄 keeps the order. Untagged, it goes by the `tagN` any `[]`
gets. Written order also flags `pos` `ordered`, so a deck spawned from the
card keeps it; the order tag is `stable`, no spawn parameter. A spawned deck
that's still live is re-entered as-is, so a switch shows in the next one.

An entry is `name: values` or `name: { contents, tags }`; values take any shape
a single `[]` may return. The source names and flags each tag: nothing is
inherited from its own `tag:flags` unless the source reads them — it's given
them, as `ssUI` uses them — and the flags place it in a resolution tier
(`freeze`, `computed`). Each generated tag is a field like any other:
`fields.<name>`, ⏩, tag clicks, spawning.

A generated tag flagged `computed` is re-derived on ⏩ and tag clicks: the
source re-runs with `rotating` set to `true` and `fields` holding the current
values, and only its `computed` tags take the output — so a source derives them
from `fields` when `rotating`, and rolls everything fresh otherwise.
`ExScales3oc.tags(fields, rotating)` is the worked example.

Holding a field re-rolls that field alone: a plain `[]` runs its command
again, against the other fields, and the line's dependents re-derive as on ⏩
(`deps-` flags decide which). A generated tag re-runs its source as a rotation,
with the held tag left out of `fields`, so the source keeps the tags it is
handed and rolls the missing one; only that tag takes the output. A `freeze`
field ignores the hold. A hold anywhere else on the card opens the menu.

On 🔄 the source re-runs and still sees its previous tags in `fields`. A
name it returns again takes the new values; a name it no longer returns is
**kept**, not dropped; a new name is appended. A `freeze` source reuses its
tags without re-running. An empty object renders as an empty tag named after
the source.

### Resolution order — forward references

Interpolations don't resolve left to right. They resolve in **three tiers**:

```
freeze  ->  default (textual order)  ->  computed
```

Within a tier order is stable. Each interpolation sees every field resolved
before it via `fields.<name>`, so `computed` — resolving last — can read
everything on the line:

```
Scales3: [key]key:freeze:inline
         [shuffle(modeShifts(fields.key.at(0), …))]mode:cut-semi:show-4
         [shiftsMD(fields.mode.at(0), …)]:computed:show-1
```

`key` freezes first; `mode` reads `fields.key`; the last field reads
`fields.mode` and must be `computed` to be allowed to. (`frozen` is a
back-compat alias for the same map.)

### The flags

| Flag | Effect |
|---|---|
| `freeze` | resolves first and is **not re-executed** on re-roll — the prior value is reused; holding the field does not re-roll it either |
| `computed` | resolves last, sees every other field; on ⏩ it is **re-derived**, not rotated; clicking its own tag rotates it, and it keeps those values until a field it depends on changes |
| `nonrotated` | held still by ⏩ but re-rolled by 🔄; clicking its own tag still rotates it |
| `deps-<tag>` | on a `computed` field: ⏩, tag clicks and edits re-derive it only when field `<tag>` changed or was itself re-derived; `deps-random` re-derives it every time, and with it every field that depends on it. With no `deps-` flags it re-derives every time. On a tag from a multi-tag source that is *not* `computed`, it makes the tag regenerate from the source — values and flags — when `<tag>` changed — `ExRootMotions` rebuilds its clickable `eq` when you click size — and otherwise rotate as usual |
| `hide` | renders nothing, but still exists — feeds sheet/tones/image and stays re-rollable |
| `covered` / `covered-xyz` | prints `[name]` (or `[xyz]`) instead of the value — which still feeds sheet/tones/image and stays re-rollable |
| `inline` | `<span>` instead of `<div>` — stays on the same visual line |
| `mono` | monospace |
| `small` | a smaller font (the `tag-small` class), for params beside the values they're about |
| `unfolded` | still shown on a folded `#fold` card |
| `link` | each value renders as a link opening in a new tab: ``[`https://example.com/x`]ref:link``. `http(s)://` is kept, a bare `example.com` gets `https://`, any other scheme stays plain text. Clicking the link neither advances nor rotates. With `covered`, only the label shows, as a link to the current value: ``[`https://…`]instagram:link:covered`` renders `[instagram]` |
| `type` | a typing passage (ported from TypeRacer), shown under the cards like sheet/image: the value slides past a caret on one line as you type it into the box below. The field itself is hidden on the card, as with `hide`. The first keystroke starts the card's timer, Enter accepts the card like ✅ — once the passage is finished, that also saves its `wpm` and `typingMs` (first keystroke to finish) on the card, beside the timer's own time — Shift+Enter, at any point, leaves the card unaccepted like 📚, saving a finished passage's speed on that unaccepted review the same way — Escape leaves the box so the arrow/space keys step the deck again |
| `br` | a tag *name*, not a flag — `[…]br` or `#br` prints nothing but ends the visual line |
| `buttons` | a tag *name*, not a flag — `#buttons` renders the item's buttons (🔄 ⏩ …) in its place, and not after the item |
| `fold` | a tag *name*, not a flag — `#fold` adds a 🔼 / 🔽 button that hides and shows the card's params; only the display: sheets, charts and sounds still read them |
| `cut-semi` | each value cut at the first `;` for display |
| `show-N` | show the first N upcoming values — a peek at the rotation queue |
| `maxlen-N` | override the 50-char truncation |
| `tones` | on a `sheet` field: also sound it through the metro (a field *named* `tones` sounds anyway) |
| `stable` | on spawn, not a parameter: every child deck carries the field's full value list as-is, instead of one value per combination |
| `ordered` | on spawn, keep parameter order instead of schedule-sorting |

Unrecognised flags are ignored silently.

### Re-rolling

| Control | Meaning |
|---|---|
| 🔄 | **fresh** — re-execute every non-frozen command |
| ⏩ | **next** — rotate each field's value list by one, *without* re-running |
| click a tag | rotate only that field |

The distinction matters: ⏩ walks deterministically through the values a field
already produced (which is what `show-N` lets you see coming), while 🔄 draws new
ones. `freeze` fields sit out both; `computed` fields are recalculated against
the post-rotation values so the line stays internally consistent.

---

## 5. The `next` programme

A field tagged `next` steps the item forward off the metronome. It never moves
the cursor — it presses the item's own re-roll buttons.

```
[`11f`]next
[s('1n ' + '16f '.repeat(4) + '4r')]next:hide
```

Each entry is a count and an action:

| Action | Meaning |
|---|---|
| `f` | press ⏩ — rotate every field to its next value |
| `r` | press 🔄 — re-roll fresh |
| `n` | idle, let the clicks pass |
| `s` | **halt** — the terminus |

Every metronome click spends one click of the head entry. When it's exhausted
its action fires and the entry rotates to the back, refilled. The fire happens
on the click that reaches the count, not the one after.

Spent clicks show in the rendered value, so the card is its own progress bar:

```
4f 4r  ->  3:1f 4r  ->  2:2f 4r  ->  1:3f 4r  ->  0:4f 4r  ->  4r 4f
```

Remaining before the colon, spent after; an untouched step drops the prefix and
reads as written. A one-click step (`1f`, `1s`) shows no count at all — it fires
on the click that reaches it, so there's nothing to count down — and renders as
the bare letter: `1f 4r` -> `4r f`. A parked `1s` stays `s` as well.

A programme rotates **forever** unless it ends in `s`. `[4f 4r 8s]next` steps
twice then parks on the `s` permanently, swallowing further clicks without
firing — `0:4s` is what a halted programme looks like. The metronome keeps
clicking and the rest of the card is untouched; only parameter-stepping stops.
Rotating the `next` field by hand (⏩ on the tag itself) moves the spent `s` to
the back and the programme resumes.

`∞` for a count makes a step that never ends: `∞f` fires ⏩ on every click and
stays at the head, keeping no count, so nothing after it comes up until the
field is rotated by hand. `` [s(`s ∞f`)]next:nonrotated `` is a switch: parked
on the halt, a click on the tag brings up `∞f`, and the next click parks it
again. Write the steps as separate values, as `s(…)` does: a rotation moves
whole values, so `` [`s ∞f`] `` doesn't switch until the first click has split it.

A ⏩, the card's or one a step fires, rotates the `next` field like any other,
so it steps the programme too. A programme that should only move when its own
tag is clicked, such as that switch, is written `nonrotated`.

The programme requires the metronome powered, since clicks are what drive it.
