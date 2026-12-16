import { describe, expect, test } from 'vitest'
import { tick } from './Clock'
import { CardState, bannedAt, stickyAt, stickyLines, bpmAt, card, cardData, cards, cardsClock, fromCardData, fsrsAt, reviewedAt, unacceptedAt, unreviewedAt } from './CardLattice'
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

  test('an unban made after syncing a ban wins, though its phone\'s clock is behind', () => {
    const ban = { x: bannedAt(tick(cardsClock({}, 'a'), T + 60 * 1000), true) }

    const phoneB = cards.join({}, ban)
    const unban = { x: bannedAt(tick(cardsClock(phoneB, 'b'), T), false) }

    expect(cardData(cards.join(ban, unban).x)).toStrictEqual({})
  })
})

describe('sticky', () => {
  const line = (key: string) => ({ kind: 'renderline' as const, contents: key, key, separator: null, source: null })
  const st = (t: number) => ({ t, r: 'a' })

  test('stickied cards come back in the order they were stickied; an erased one does not', () => {
    const cs = cards.join(
      { x: stickyAt(st(T + 2), 'A', line('x')), y: stickyAt(st(T + 1), 'A', line('y')) },
      { z: cards.join({ z: stickyAt(st(T + 3), 'A', line('z')) }, { z: stickyAt(st(T + 4), 'A', null) }).z },
    )
    expect(stickyLines(cs, 'A')).toStrictEqual([line('y'), line('x')])
    expect([cs.x, cs.z].map(c => cardData(c).stickyIn)).toStrictEqual([['A'], undefined])
  })

  test('a card stickied in one session shows only there; erasing it in one leaves the other', () => {
    const cs = cards.join(
      { x: stickyAt(st(T + 1), 'A', line('x')), y: stickyAt(st(T + 2), 'B', line('y')) },
      { x: cards.join({ x: stickyAt(st(T + 3), 'B', line('x')) }, { x: stickyAt(st(T + 4), 'A', null) }).x },
    )
    expect([stickyLines(cs, 'A'), stickyLines(cs, 'B'), stickyLines(cs, 'C')]).toStrictEqual([[], [line('y'), line('x')], []])
    expect(cardData(cs.x).stickyIn).toStrictEqual(['B'])
  })

  test('a sticky from before sessions shows in every session, until erased in any', () => {
    const before: CardState = { sticky: { on: st(T + 1) }, stickyLine: { at: st(T + 1), value: line('x') } }
    expect([stickyLines({ x: before }, 'A'), stickyLines({ x: before }, 'B')]).toStrictEqual([[line('x')], [line('x')]])

    const erased = cards.join({ x: before }, { x: stickyAt(st(T + 2), 'A', null) })
    expect([stickyLines(erased, 'A'), stickyLines(erased, 'B')]).toStrictEqual([[], []])
  })
})
