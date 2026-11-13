import { describe, expect, test } from 'vitest'
import { Clock, tick } from './Clock'
import { CardState, bannedAt, bpmAt, card, cardData, fromCardData, fsrsAt, receive, reviewedAt, unacceptedAt, unreviewedAt } from './CardLattice'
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
      .toStrictEqual({ bpm: 120, reviews: [{ ...try_, time: T, replica: 'a' }] })
  })

  test('the earliest fsrs opt-in wins', () => {
    expect(cardData(card.join(fsrsAt(a(T + 5)), fsrsAt(b(T))))).toStrictEqual({ fsrs: T })
  })

  test('an unban made after syncing a ban wins, though its phone\'s clock is behind', () => {
    const phoneA: Clock = { replica: 'a', last: 0 }
    const phoneB: Clock = { replica: 'b', last: 0 }
    const ban = { x: bannedAt(tick(phoneA, T + 60 * 1000), true) }

    receive(phoneB, {}, ban)
    const unban = { x: bannedAt(tick(phoneB, T), false) }

    expect(cardData(receive(phoneA, ban, unban).x)).toStrictEqual({})
  })
})
