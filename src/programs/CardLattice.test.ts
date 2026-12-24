import { describe, expect, test } from 'vitest'
import { tick } from './Clock'
import { CardState, bannedAt, stickyAt, stickyKeys, bpmAt, card, cardData, cards, cardsClock, fromCardData, fsrsAt, notesAt, reviewedAt, unacceptedAt, unreviewedAt } from './CardLattice'
import { Lattice } from './Lattice'

const T = Date.UTC(2026, 0, 1)
const a = (t: number) => ({ t, r: 'a' })
const b = (t: number) => ({ t, r: 'b' })
const try_ = { length: 60 * 1000, accepted: true }

const samples: CardState[] = [
  card.bottom,
  reviewedAt(a(T), 120, try_),
  reviewedAt(b(T), 90),
  unreviewedAt(b(T + 1)),
  unacceptedAt(a(T + 2), { ...try_, accepted: false }),
  bannedAt(a(T + 3), true),
  bannedAt(b(T + 3), false),
  bpmAt(b(T + 4), 100),
  fsrsAt(a(T + 5)),
  fsrsAt(b(T)),
  notesAt(a(T + 7), 'bow lighter'),
  notesAt(b(T + 8), ''),
  fromCardData({ reviewed: T - 1, bpm: 80, reviews: [{ time: T - 1, ...try_ }] }, a(T + 6)),
]

function laws<A>(l: Lattice<A>, xs: A[]) {
  for (const x of xs) {
    expect(l.join(x, x)).toStrictEqual(x)
    expect(l.join(l.bottom, x)).toStrictEqual(x)
    for (const y of xs) {
      expect(l.join(x, y)).toStrictEqual(l.join(y, x))
      for (const z of xs)
        expect(l.join(l.join(x, y), z)).toStrictEqual(l.join(x, l.join(y, z)))
    }
  }
}

describe('card lattice', () => {
  test('join is idempotent, commutative and associative, with bottom as identity', () => {
    laws(card, samples)
  })

  test('a ✅ joined with a later unreview reads unreviewed, keeping the review', () => {
    expect(cardData(card.join(reviewedAt(a(T), 120, try_), unreviewedAt(b(T + 1)))))
      .toStrictEqual({ bpm: 120, reviews: [{ ...try_, time: T }] })
  })

  test('the earliest fsrs opt-in wins', () => {
    expect(cardData(card.join(fsrsAt(a(T + 5)), fsrsAt(b(T))))).toStrictEqual({ fsrs: T })
  })

  test('the later notes win; empty notes read as none', () => {
    expect(cardData(card.join(notesAt(b(T + 1), 'slower'), notesAt(a(T), 'bow lighter')))).toStrictEqual({ notes: 'slower' })
    expect(cardData(card.join(notesAt(a(T), 'bow lighter'), notesAt(b(T + 1), '')))).toStrictEqual({})
  })

  test('an unban made after syncing a ban wins, though its phone\'s clock is behind', () => {
    const ban = { x: bannedAt(tick(cardsClock({}, 'a'), T + 60 * 1000), true) }

    const phoneB = cards.join({}, ban)
    const unban = { x: bannedAt(tick(cardsClock(phoneB, 'b'), T), false) }

    expect(cardData(cards.join(ban, unban).x)).toStrictEqual({})
  })
})

describe('sticky', () => {
  const st = (t: number) => ({ t, r: 'a' })

  test('stickied cards come back in the order they were stickied; an erased one does not', () => {
    const cs = cards.join(
      { x: stickyAt(st(T + 2), 'A', true), y: stickyAt(st(T + 1), 'A', true) },
      { z: cards.join({ z: stickyAt(st(T + 3), 'A', true) }, { z: stickyAt(st(T + 4), 'A', false) }).z },
    )
    expect(stickyKeys(cs, 'A')).toStrictEqual(['y', 'x'])
    expect([cs.x, cs.z].map(c => cardData(c).stickyIn)).toStrictEqual([['A'], undefined])
  })

  test('a card stickied in one session shows only there; erasing it in one leaves the other', () => {
    const cs = cards.join(
      { x: stickyAt(st(T + 1), 'A', true), y: stickyAt(st(T + 2), 'B', true) },
      { x: cards.join({ x: stickyAt(st(T + 3), 'B', true) }, { x: stickyAt(st(T + 4), 'A', false) }).x },
    )
    expect([stickyKeys(cs, 'A'), stickyKeys(cs, 'B'), stickyKeys(cs, 'C')]).toStrictEqual([[], ['y', 'x'], []])
    expect(cardData(cs.x).stickyIn).toStrictEqual(['B'])
  })

  test('a sticky from before sessions shows in every session, until erased in any', () => {
    const before: CardState = { sticky: { on: st(T + 1) } }
    expect([stickyKeys({ x: before }, 'A'), stickyKeys({ x: before }, 'B')]).toStrictEqual([['x'], ['x']])

    const erased = cards.join({ x: before }, { x: stickyAt(st(T + 2), 'A', false) })
    expect([stickyKeys(erased, 'A'), stickyKeys(erased, 'B')]).toStrictEqual([[], []])
  })
})
