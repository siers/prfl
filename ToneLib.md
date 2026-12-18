# ToneLib API

[`src/lib/ToneLib.ts`](src/lib/ToneLib.ts) is a music-theory core: note parsing/rendering, intervals, and
major-key generation via the circle of fifths. It underpins `ToneLibViolin.ts`
(fingerboard positions) and `ToneLibFlashcards.ts` (quiz generation).

## Types

```ts
type Name = 'c' | 'd' | 'e' | 'f' | 'g' | 'a' | 'b'

interface Note {
  name: Name
  alter: number   // accidental: -2 (bb) .. 2 (##), 0 = natural
  octave: number
}

type Key = Note[]   // seven notes, one per letter name, in scale order
```

`names: Name[]` — `['c', 'd', 'e', 'f', 'g', 'a', 'b']`, the canonical letter order.

## Notes

- **`parseNote(note: string): Note | null`** — parses strings like `"c"`, `"f#"`,
  `"bb3"` (letter + up to two accidentals `#`/`b` + optional octave, default octave 4).
  Returns `null` if it doesn't match.
- **`equalNote(a: Note, b: Note): boolean`** — true if same letter name and same alter
  (octave is ignored).
- **`rename(a: Note, k: Key): Note`** — respells a note's accidental to match its
  letter's spelling in key `k`.
- **`semi(n: Note): number`** — absolute semitone number (chromatic pitch), used for
  comparing/sorting/measuring distance between notes.
- **`render(n: Note, octave: boolean = true): string`** — human string form, e.g.
  `"F#4"`; pass `false` to omit the octave (`"F#"`).
- **`addAccidental(note: Note, accidental: number): Note`** — adds `accidental` to
  `alter` (e.g. `+1` sharpens, `-1` flattens).
- **`enharmonics(semiTarget: number): Note[]`** — all spelled notes (across all major
  keys) sharing the same pitch class as `semiTarget`, placed in the correct octave.
- **`rebase(note: Note, base: Note): Note`** — keeps `note`'s letter/alter but sets its
  octave relative to `base`'s octave, choosing the octave so `note` sits just at/above
  `base` (used to normalize notes into a consistent octave frame).
- **`normalize(n: Note): Note`** — `rebase(n, c4)`, i.e. rebase relative to middle C.
- **`rebaseSemi(note: Note, semiBase: number): Note`** — rebase `note` against whichever
  enharmonic spelling corresponds to `semiBase`.
- **`stepTo(n: Note, to: Note): Note`** *(internal, not exported — see `stepUp`/`stepDown`)*
  steps `n` one letter name toward `to`, carrying `to`'s accidental if it arrives.
- **`addInterval(note: Note, interval: number): Note`** — steps `note` by `interval`
  letter-name steps (positive = up, negative = down; e.g. `+2` = third above). Interval
  is in scale steps, not semitones. No-ops if `interval` is `0` or `>200` in magnitude.

## Note collections

- **`allNotes(): Note[]`** — every note (all letters × all accidentals) across all
  major keys, unfiltered/undeduplicated by pitch.
- **`normalizedNotesRendered(k: Note[]): Set<string>`** *(immutable `Set`)* — renders
  each note in `k` normalized to octave-less strings, e.g. `{"C", "D#", ...}`.
- **`allNotesRendered(): Set<string>`** — `normalizedNotesRendered` over every note in
  every major key; the universe of all possible note spellings.

## Intervals

- **`nameInterval(int: number): string`** — names an interval by scale-step distance
  mod 7: `unison`, `second`, `third`, `fourth`, `fifth`, `sixth`, `seventh`. Sign is
  ignored (mod is applied to `Math.abs(int)`).
- **`pointwiseInterval(a: Note, b: Note, ...cs: Note[]): Note[]`** — the stepwise
  (letter-by-letter) path from `a` to `b` (and on through any further notes in `cs`),
  inclusive of endpoints. E.g. useful for spelling out a scalar run between two notes.

### Spelled intervals

```ts
interface Interval { steps: number, semis: number }  // octave-free: steps 0..6, so A4 (3, 6) ≠ d5 (4, 6)
```

- **`intervalOf(a, b)`** — from `a` up to `b`, octaves ignored: `C E` = M3, `E C` = m6, `C Cb` = d1.
- **`invertInterval(i)`** — M3 ↔ m6, A4 ↔ d5, A1 ↔ d1.
- **`renderInterval(i)`** / **`parseInterval(s)`** — `P M m A… d…` + `1`–`7`; `parseInterval`
  rejects `M4`, `P3`.
- **`intervalQuality(i)`** — the quality letter(s) alone.

Orderless: an interval and its inversion are one unordered interval, named by the member
of at most a fourth (A1 over d1 for unisons).

- **`unorderedInterval(i)`**, **`intervalBetween(a, b)`** — the unordered interval
  (`F# C` = A4, `C# C` = A1).
- **`equalInterval(i, j)`**, **`equalIntervalUnordered(i, j)`** — `M3 ~ m6`, `A4 ~ d5`.
- **`renderIntervalUnordered(i)`** — `M3/m6`, `A4/d5`, `P1/P8`, `A1/d8`: a unison inverts
  to an octave.
- **`intervalsUnordered(notes)`** — the distinct unordered intervals between every two
  notes, sorted by steps then semitones.
- **`regularIntervals()`** — the unordered intervals of every major scale (and so every natural
  minor): `m2 M2 m3 M3 P4 A4`. The spelling keeps d4 (G#-C, in no major scale) apart from M3.

### Concrete intervals

```ts
interface ConcreteInterval { from: Note, to: Note }  // two spelled notes, octave-free, unordered
```

C-D isn't D-E, though both are M2: the `Interval` is a concrete interval's class.

- **`concreteInterval(a, b)`** — the pair, with `from` the note the unordered interval
  starts on: `E-C` and `C-E` are both `C-E`.
- **`concreteIntervalClass(ci)`**, **`renderConcreteInterval(ci)`** — `M3`; `C-E`.
- **`concreteIntervalsUnordered(notes)`** — the distinct pairs of differently spelled
  notes, sorted by class, then by starting letter and accidental.
- **`regularConcreteIntervals()`** — every pair inside a major scale, and so a natural minor (105).
- **`irregularConcreteIntervals(notes)`** — the pairs of `notes` that no such scale has.
  E major with B altered (`B C D Eb F G A`) gives 16, from `C-C#` to `B-Eb` (d4).

## Keys

- **`major(): Key`** — the key of C major: `[C, D, E, F, G, A, B]`.
- **`melodicMinor(k: Key): Key`** — the major key with its third lowered (ascending melodic
  minor): E → `E F# G A B C# D#`.
- **`melodicMinors(): Key[]`** — the ascending melodic minors of the 15 minor keys (Ab … D#,
  A#), each from its tonic.
- **`dominantAlteredIrregulars()`** — every concrete interval that a major key and the
  altered scale on its dominant have and no major scale has (80), each with the major keys
  it comes from, flattest first: `C-C#` — `Ab Eb Bb D A E B C#`.
- **`alteredScale(root: Note): Key`** — a melodic minor a semitone above `root`'s pitch,
  read from its 7th degree; of the melodic minors on major and minor key tonics, the one with
  the fewest signs, then the one starting on `root` as spelled: F → `E# F# G# A B C# D#`
  (F# minor, 5 signs, over Gb's 7); C → `C Db Eb Fb Gb Ab Bb` (Db and C# tie at 6).
- **`keysMajor(): Key[]`** — all 15 major keys reachable within 7 steps around the
  circle of fifths (7 sharp keys, 7 flat keys, plus C), each rebased to a consistent
  octave.
- **`findMajor(tonic: Note): Key | undefined`** — the key in `keysMajor()` whose tonic
  matches `tonic` (by letter+accidental, ignoring octave).
- **`majorKey(note: Note): Key | undefined`** — like `findMajor`, but matches by
  rendered tonic name (octave-less), so `note`'s octave doesn't need to line up first.
- **`keyCenters(mode: number = 0): Note[]`** — the tonics of all major keys, sorted by
  pitch; `mode` selects which scale degree to report instead of the tonic (e.g.
  `mode=1` gives each key's second degree).
- **`keySemis(mode: number = 0): number[]`** — `keyCenters(mode)` mapped through
  `semi(normalize(...))`; the semitone (0–11-ish) for each key center.
- **`keysBySemi(n: number): Note[]`** — all key-center notes (tonics) that are
  enharmonically equivalent to pitch class `n`.
- **`findCommonKey(a: number, b: number): [Key, [Note, Note]] | undefined`** — finds a
  major key containing notes matching both semitone classes `a` and `b`; returns the
  key plus the two matching notes. Logs and returns `undefined` if none exists.
- **`nameLeadingDim7(): string[]`** — for each key's dominant-flat-9 chord, renders the
  3rd/5th/7th/9th degrees space-joined (leading-tone diminished-seventh spellings).
- **`majorKeyCentersPerLetter(): Note[][]`** — all 15 key tonics, normalized, grouped by
  letter name (`C D E F G A B` order), each group sorted by accidental.
- **`majorKeyCentersWeighted(): [Note, ...[Note[], number][]][]`** — per letter, the
  natural tonic plus its accidental variants chunked by `|alter|` and paired with a
  weight (`1 / number of chunks`) — used to weight enharmonic groups evenly regardless
  of how many spellings exist.
- **`keyChunkWeights(notes: Note[], weight: number): [Note, number][]`** — splits
  `weight` evenly across `notes`.
- **`majorKeyCentersWeights(): [Note, number][]`** — flattens
  `majorKeyCentersWeighted()` into a flat list of `(note, weight)` pairs summing to 7
  (one per letter) — a weighted sampling table over all key tonics, useful for
  randomized quiz generation that shouldn't over-represent keys with many enharmonic
  spellings.

## Equivalence classes

- **`equivalences`** — scale families that repeat every `period` semitones, with one
  letter per class: `hd` (half-diminished), period 3, classes `LMH`.
- **`equivalenceIndex(n: Note, period: number): number`** — semitones from C up to
  `n`, modulo `period`. This is the class index (0, 1, 2 for `hd`).
- **`filterEquivalent(keys: string[], equivalence: string): string[]`** — keeps the
  modal keys whose root falls in the named class: `hd-L` keeps C E♭ F♯ A (and their
  enharmonics), `hd-M` D♭ E G B♭, `hd-H` D F A♭ B. `hd-all` keeps every key.

## Quiz helpers

- **`notesMissing(k: Key, l: Key): Set<string>`** — note names (octave-less) present in
  neither key `k` nor key `l`, out of the full universe (`allNotesRendered()`).

## Consumers

- **`ToneLibViolin.ts`** — builds violin fingerboard positions per string (`G3 D4 A4
  E5`) using `enharmonics`, `semi`, `rename`, `majorKey`.
- **`ToneLibFlashcards.ts`** — generates flashcard Q/A pairs (intervals, scale degrees,
  neighbor tones, fingerboard positions) using `addInterval`, `nameInterval`,
  `majorKey`, `render`.
