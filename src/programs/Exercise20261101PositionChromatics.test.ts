import { expect, test } from 'vitest'
import _ from 'lodash'
import * as ToneLib from '../lib/ToneLib'
import { parseSheet } from '../lib/SheetNotation'
import { seededRandom } from '../lib/Random'
import { gen, semis } from './Exercise20261101PositionChromatics'

const g3 = ToneLib.semi(ToneLib.parseNote('g3')!)

// The dealt notes back into their halves: the k-th note of every round came from half k.
const halves = (notes: number[], count: number) => _.unzip(_.chunk(notes, count)).map(h => h.map(s => s - g3))

test('semis deals one note from each half in turn, every other string high half first', () => {
  const random = seededRandom(1)
  const sorted = (strings: string, flip: number, backwards = false) =>
    halves(semis(strings, '1a', flip, backwards, random), strings.length * 2).map(h => _.sortBy(h))

  // in semis above open G: the G string is 1–8 in 1a, the D string 8–15
  expect(sorted('GD', 0)).toStrictEqual([[1, 2, 3, 4], [12, 13, 14, 15], [5, 6, 7, 8], [8, 9, 10, 11]])
  expect(sorted('GD', 1)).toStrictEqual([[5, 6, 7, 8], [8, 9, 10, 11], [1, 2, 3, 4], [12, 13, 14, 15]])
  expect(sorted('GD', 0, true)).toStrictEqual([[8, 9, 10, 11], [5, 6, 7, 8], [12, 13, 14, 15], [1, 2, 3, 4]])

  const all = semis('ALL', '3a', 0, false, random).map(s => s - g3)
  expect(_.sortBy(all)).toStrictEqual(_.sortBy([0, 7, 14, 21].flatMap(open => _.range(open + 5, open + 13))))
})

test('semis shuffles within the halves', () => {
  const orders = new Set(_.range(20).map(seed => halves(semis('GD', '1a', 0, false, seededRandom(seed)), 4)[0].join(' ')))
  expect(orders.size).toBeGreaterThan(1)
})

test('gen: a sheet of 4-note bars, spelled any way, fixed by its random', () => {
  const fields = { string: ['ALL'], position: ['1b'], dir: ['dirRand'] }
  const bars = parseSheet(gen(fields, seededRandom(7)))
  expect(bars.errors).toStrictEqual([])
  expect(bars.measures.map(m => m.length)).toStrictEqual([4, 4, 4, 4, 4, 4, 4, 4])
  expect(gen(fields, seededRandom(7))).toBe(gen(fields, seededRandom(7)))
})

test('gen takes its flip from the field', () => {
  const sheet = (flip: string) => gen({ string: ['GD'], position: ['1a'], dir: ['forwards'], flip: [flip] }, seededRandom(3))
  const first = (flip: string) => ToneLib.semi(parseSheet(sheet(flip)).measures[0][0].note!) - g3
  // the first note comes from G's low half (1–4) with flip 0, its high half (5–8) with 1
  expect(first('0')).toBeLessThanOrEqual(4)
  expect(first('1')).toBeGreaterThanOrEqual(5)
})
