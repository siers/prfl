import { expect, test, vi } from 'vitest'
import {
  glob,
  chromaticCards,
  chromaticSheets,
  extendedIntervals,
  extendedIntervalsPicked,
  s,
  cross,
  times,
  timesUntil,
  product,
  parts,
  divide,
  loopSubstrings,
  indexPyramid,
  phrasePyramid,
  j,
  ij,
  zip,
  zipInterleave,
  zipLongest,
  shuffle,
  pickRotation,
  arrayRotate,
  comb,
  perm,
  power,
  powerBuckets,
  powerInner,
  powerInnerBuckets,
  powerBoolsInnerBallsFair,
  interleavingEvery,
  after,
  metroHalves,
  nextHalves,
  metroS,
  avgPairwiseDiff,
  metro,
  inventoryFromString,
  metroIncr,
  modeShifts,
  shiftsFingered,
  shiftsFingeredGen,
  stringShiftsFingered,
  stringShiftsFingeredGen,
  desMS,
  maybePolarize,
  maybePolarizeL,
  revRegex,
  revRegexPick,
} from './RandomizeLangUtils'
import _ from 'lodash'
import { parseSheet } from '../lib/SheetNotation'
import { expectPlays } from '../lib/ToneLibViolinFingerizator.expect'
import { startPlaced } from '../lib/ToneLibViolinFingerizator'
import * as ToneLib from '../lib/ToneLib'
import { intervalQuality } from '../lib/ToneLibFlashcards'
import * as ToneLibViolin from '../lib/ToneLibViolin'
import type { StringName } from '../lib/ToneLibViolin'


test('s', () => {
  expect(s('')).toStrictEqual([])
  expect(s('GDAE')).toStrictEqual(['G', 'D', 'A', 'E'])
  expect(s('one two three')).toStrictEqual(['one', 'two', 'three'])
  expect(s('one two, three four')).toStrictEqual(['one two', 'three four'])

  expect(s('a,b,')).toStrictEqual(['a', 'b'])
})

test('cross', () => {
  expect(cross('12 x ab')).toStrictEqual(s('1a 1b 2a 2b'))
})

test('times', () => {
  expect(times(3, 'f')).toStrictEqual(['f', 'f', 'f'])
  expect(times(3, x => (x || 0) + 1)).toStrictEqual([1, 2, 3])
})

test('product', () => {
  expect(product()).toStrictEqual([[]])
  expect(product(['a', 'b'])).toStrictEqual([['a'], ['b']])
  expect(product(['a', 'b'], ['1', '2'])).toStrictEqual([['a', '1'], ['a', '2'], ['b', '1'], ['b', '2']])
  expect(product(['x'], ['y'], ['z'])).toStrictEqual([['x', 'y', 'z']])
})

test('parts', () => {
  // expect(parts(4)).toStrictEqual(['0%', '25%', '50%', '75%'])
  // expect(parts(4, 10)).toStrictEqual(['10%', '35%', '60%', '85%'])
  // expect(parts(4)).toStrictEqual('1/4 2/4 3/4 4/4'.split(' '))
  // expect(parts(4, 1)).toStrictEqual('2/4 3/4 4/4 1/4'.split(' '))
  expect(parts(4)).toStrictEqual('1 2 3 4'.split(' '))
  expect(parts(4, 1)).toStrictEqual('2 3 4 1'.split(' '))
})

test('divide', () => {
  expect(divide([], 1)).toStrictEqual([[]])
  expect(divide([], 2)).toStrictEqual([[], []])

  expect(divide([1], 0)).toStrictEqual([])
  expect(divide([1], 1)).toStrictEqual([[1]])
  expect(divide([1], 2)).toStrictEqual([[1], []])
  expect(divide([1], 3)).toStrictEqual([[], [1], []])
  expect(divide([1], 4)).toStrictEqual([[], [1], [], []])
  expect(divide([1], 5)).toStrictEqual([[], [], [1], [], []])

  expect(divide([1, 2], 0)).toStrictEqual([])
  expect(divide([1, 2], 1)).toStrictEqual([[1, 2]])
  expect(divide([1, 2], 2)).toStrictEqual([[1], [2]])
  expect(divide([1, 2], 3)).toStrictEqual([[1], [], [2]])
  expect(divide([1, 2], 4)).toStrictEqual([[1], [], [2], []])
  expect(divide([1, 2], 5)).toStrictEqual([[], [1], [], [2], []])

  expect(divide([1, 2, 3], 0)).toStrictEqual([])
  expect(divide([1, 2, 3], 1)).toStrictEqual([[1, 2, 3]])
  expect(divide([1, 2, 3], 2)).toStrictEqual([[1, 2], [3]])
  expect(divide([1, 2, 3], 3)).toStrictEqual([[1], [2], [3]])
  expect(divide([1, 2, 3], 4)).toStrictEqual([[1], [2], [], [3]])
  expect(divide([1, 2, 3], 5)).toStrictEqual([[1], [], [2], [], [3]])

  expect(divide([1, 2, 3, 4], 0)).toStrictEqual([])
  expect(divide([1, 2, 3, 4], 1)).toStrictEqual([[1, 2, 3, 4]])
  expect(divide([1, 2, 3, 4], 2)).toStrictEqual([[1, 2], [3, 4]])
  expect(divide([1, 2, 3, 4], 3)).toStrictEqual([[1], [2, 3], [4]])
  expect(divide([1, 2, 3, 4], 4)).toStrictEqual([[1], [2], [3], [4]])
  expect(divide([1, 2, 3, 4], 5)).toStrictEqual([[1], [2], [], [3], [4]])
  expect(divide([1, 2, 3, 4], 6)).toStrictEqual([[1], [], [2], [3], [], [4]])
})

// test('partChunks', () => {
//   expect(partChunks(5, 2)).toStrictEqual([['0%', '20%'], ['40%', '60%', '80%']])
//   expect(mj(partChunks(5, 2))).toStrictEqual(['0% 20%', '40% 60% 80%'])
// })

test('loopStrings', () => {
  expect(loopSubstrings('abc')).toStrictEqual('a b c ab bc ca abc bca cab'.split(' '))
})

test('indexPyramid', () => {
  const predistrib = indexPyramid(5).flat().flat()
  const freq = _.countBy(predistrib, x => x)

  expect(freq).toStrictEqual({
    "0": 15,
    "1": 15,
    "2": 15,
    "3": 15,
    "4": 15,
  })
})

test('phrasePyramid', () => {
  {
    const inp = '1 2 3'
    const out = '[1], [2], [3] | [1 2], [2 3], [3 1] | [1.3], [2.1], [3.2]'
    expect(phrasePyramid(inp)).toStrictEqual(out.split(/ *\| */).map(x => x.split(/, */)))
  }

  {
    const inp = '1 2 3 4'
    const out = '[1], [2], [3], [4] | [1 2], [2 3], [3 4], [4 1] | [1.3], [2.4], [3.1], [4.2] | [1.4], [2.1], [3.2], [4.3]'
    expect(phrasePyramid(inp)).toStrictEqual(out.split(/ *\| */).map(x => x.split(/, */)))
  }
})

// test('phrasePyramid counts', () => {
//   const inp = '1 2 3'
//   expect(_.countBy(phrasePyramid(inp), x => x)).toStrictEqual([])
// })

test('shuffle', () => {
  const long = 'kdnwjertnblrekjnfqlekjfnqlkewjfnqwelkjfnqwelkjnfq'

  expect(shuffle(s('a'))).toStrictEqual(s('a'))
  expect(Array(...shuffle(s(long))).toSorted()).toStrictEqual(Array(...s(long)).toSorted())
  expect(shuffle(s(long))).not.toStrictEqual(s(long))
})

test('comb', () => {
  expect(comb(s('GDAE'), 2)).toStrictEqual([
    ["G", "D"],
    ["G", "A"],
    ["G", "E"],
    ["D", "A"],
    ["D", "E"],
    ["A", "E"],
  ])
})

test('combMirr = perm(, 2)', () => {
  expect(perm(s('1234'), 2)).toStrictEqual([
    ["1", "2"],
    ["1", "3"],
    ["1", "4"],
    ["2", "1"],
    ["2", "3"],
    ["2", "4"],
    ["3", "1"],
    ["3", "2"],
    ["3", "4"],
    ["4", "1"],
    ["4", "2"],
    ["4", "3"],
  ])
})

test('perm', () => {
  expect(perm(s('123'))).toStrictEqual([
    ["1", "2", "3"],
    ["1", "3", "2"],
    ["2", "1", "3"],
    ["2", "3", "1"],
    ["3", "1", "2"],
    ["3", "2", "1"],
  ])
})

test('powerBuckets', () => {
  expect(powerBuckets(s('123')).map(x => x.map(x => x.map(x => parseInt(x))))).toStrictEqual([
    [
      [],
    ],
    [
      [1],
      [2],
      [3],
    ],
    [
      [1, 2],
      [1, 3],
      [2, 3],
    ],
    [
      [1, 2, 3],
    ],
  ])
})

test('power', () => {
  expect(power(s('123')).map(x => x.map(x => parseInt(x)))).toStrictEqual([
    [],
    [1],
    [2],
    [3],
    [1, 2],
    [1, 3],
    [2, 3],
    [1, 2, 3]
  ])
})

test('powerInnerBuckets', () => {
  expect(powerInnerBuckets(s('123')).map(x => x.map(x => x.map(x => parseInt(x))))).toStrictEqual([
    [
      [1],
      [2],
      [3],
    ],
    [
      [1, 2],
      [1, 3],
      [2, 3],
    ],
  ])
})

test('powerInner', () => {
  expect(powerInner(s('123')).map(x => x.map(x => parseInt(x)))).toStrictEqual([
    [1],
    [2],
    [3],
    [1, 2],
    [1, 3],
    [2, 3],
  ])
})

test('powerBoolsInnerBallsFair', () => {
  const balls = powerBoolsInnerBallsFair(3)
  expect([...balls].sort()).toStrictEqual(['○○●', '○●○', '○●●', '●○○', '●○●', '●●○'])
  // one on, two on, interleaved
  expect(balls.map(b => b.split('●').length - 1)).toStrictEqual([1, 2, 1, 2, 1, 2])
  expect(powerBoolsInnerBallsFair(s('ab'))).toHaveLength(2)
  expect(powerBoolsInnerBallsFair(1)).toStrictEqual([])
})

test('zip', () => {
  expect(zip(s('123'), s('ab'))).toStrictEqual(['1a', '2b'])
  expect(zip(s('ab'), s('123'))).toStrictEqual(['a1', 'b2'])
})

test('zipInterleave', () => {
  expect(zipInterleave(s('1 2 3'), s('a b c'))).toStrictEqual(s('1 a 2 b 3 c'))
  expect(zipInterleave(s('1 2 3 4 5 6'), s('a b c'))).toStrictEqual(s('1 a 2 3 b 4 5 c 6'))
  expect(zipInterleave(s('a b c'), s('1 2 3 4 5 6'))).toStrictEqual(s('a 1 2 b 3 4 c 5 6'))
})

test('j', () => {
  expect(j([1, 2])).toStrictEqual('1 2')
})

test('ij', () => {
  expect(ij(' ', [[1, 2], [3, 4]])).toStrictEqual(['1 2', '3 4'])
})

// describe('pickMemK', () => {
//   type Memory = Map<string, any>
//   type Sig =
//     (m: Memory, key: string | undefined, array: any[] | string, n: number | undefined, stats: any)
//       => [string[], Memory]

//   const pmk: Sig = (m, a, b, c, d) => [randomizeLangUtils(new Map(), m).pickMemK(a, b, c, d), m]

//   test('basic', () => {
//     const m: Memory = new Map()
//     expect(pmk(m, '', '1', 1, undefined)).toEqual([["1"], m])
//   })

//   test('make a key if it is missing', () => {
//     const m: Memory = new Map([["1||2", { "2": 1 }]])
//     expect(pmk(m, '', '12', 1, undefined)).toEqual([["1"], m])
//   })

//   test('favors oldest', () => {
//     const counts: Record<string, number> = {}
//     for (let i = 0; i < 200; i++) {
//       const m: Memory = new Map([["k", { "b": 1 }]])
//       const [picked] = pmk(m, 'k', 'ab', 1, undefined)
//       counts[picked[0]] = (counts[picked[0]] || 0) + 1
//     }
//     // "a" (unknown/oldest) should be picked much more often than "b"
//     expect(counts['a']).toBeGreaterThan(counts['b'] || 0)
//   })

//   test('stale keys in stats are ignored', () => {
//     const stale = { "x1": -1, "x2": -1, "x3": -1, "x4": -1, "x5": -1, "x6": -1, "x7": -1, "a": 1 }
//     const m: Memory = new Map([["k", stale]])
//     const [picked] = pmk(m, 'k', 'ab', 1, undefined)
//     // "b" is unknown (oldest), "a" has order 1 (newest), stale x1-x7 not in items
//     // only "b" should be pickable (past-middle = 0 weight, and there's only 2 items)
//     expect(picked[0]).toEqual("b")
//     expect(m.get('k')).toStrictEqual({ x1: -1, x2: -1, x3: -1, x4: -1, x5: -1, x6: -1, x7: -1, a: 1, b: 2 })
//   })

//   test('update stats', () => {
//     const m: Memory = new Map([["stuff", { "b": 1 }]])
//     pmk(m, 'stuff', 'ab', 1, undefined)
//     const stats = m.get('stuff')
//     // whichever was picked should have the highest order
//     const picked = Object.entries(stats).sort((a, b) => (b[1] as number) - (a[1] as number))[0][0]
//     expect(stats[picked]).toEqual(2)
//   })

//   test('stale keys preserved and items coming back retain history', () => {
//     const m: Memory = new Map()
//     // pick from a b c
//     pmk(m, 'k', 'abc', 3, undefined)
//     const statsAfterFirst = { ...m.get('k') }
//     // now only a c are active - b is gone
//     pmk(m, 'k', 'ac', 2, undefined)
//     // b's stats should still be in memory (not wiped)
//     expect(m.get('k')['b']).toEqual(statsAfterFirst['b'])
//     // bring b back - it retains its old order, not treated as brand new
//     const bOrderBefore = m.get('k')['b']
//     pmk(m, 'k', 'abc', 0, undefined)
//     expect(m.get('k')['b']).toEqual(bOrderBefore)
//   })
// })

test('interleavingEvery', () => {
  expect(interleavingEvery(s('1 2 3'), s('a'), 2)).toStrictEqual(s('1 2 a 3'))
  expect(interleavingEvery(s('1 2 3 4'), s('a'), 2)).toStrictEqual(s('1 2 a 3 4 a'))
})

test('after', () => {
  expect(after('2020-01-01', ['a', 'b'])).toStrictEqual(['a', 'b'])
  expect(after('2099-01-01', ['a', 'b'])).toStrictEqual([])
  expect(after('2020-01-01', 'solo')).toStrictEqual(['solo'])
})

test('timesUntil', () => {
  expect(timesUntil(0, ['a'])).toStrictEqual([])
  expect(timesUntil(0, ['a', 'b'])).toStrictEqual([])
  expect(timesUntil(1, ['a'])).toStrictEqual(['a'])
  expect(timesUntil(5, ['a', 'b'])).toStrictEqual(['a', 'b', 'a', 'b', 'a'])
})

test('zipLongest', () => {
  const a = s('123')
  const b = s('ab')
  const out = [
    ['1', 'a'],
    ['2', 'b'],
    ['3', 'a'],
  ]

  expect(zipLongest(a, b)).toStrictEqual(out)
  expect(zipLongest(b, a)).toStrictEqual(out.map(a => a.reverse()))
})

test('glob', () => {
  expect(glob('1', [
    ['filename1.jpg', 'urlA'],
    ['1filename.jpg', 'urlB'],
    ['filename2.jpg', 'urlC'],
  ])).toStrictEqual([
    'filename1',
    '1filename',
  ])

  expect(glob('entertainer', [
    ['nnnnnnnnnnn/entertainer-aaa-foobarbaz.jpg', 'urlA'],
    ['entertainer/entertainer-abcd-foobarboo.jpg', 'urlA'],
    ['1filename', 'urlB'],
    ['filename2', 'urlC'],
  ])).toStrictEqual([
    'entertainer-aaa',
    'entertainer-abcd',
  ])
})

test('metroHalves', () => {
  const out = metroHalves(150, 30)

  expect(out.length).toBe(61 * 4)

  const groups = _.chunk(out, 4)
  groups.forEach(group => {
    const [fast, slow] = _.uniq(group).map(Number).sort((a, b) => b - a)
    expect(slow).toBe(fast / 2)
  })

  expect(out).toContain('82.5')
})

test('pickRotation', () => {
  const input = ['a', 'b', 'c', 'd']

  const rotations = times(50, 0).map(() => pickRotation(input))

  rotations.forEach(out => {
    // a rotation keeps every item, and keeps them cyclically in order
    expect([...out].sort()).toStrictEqual([...input].sort())
    const start = input.indexOf(out[0])
    expect(out).toStrictEqual(arrayRotate([...input], start))
  })

  // the input is left alone
  expect(input).toStrictEqual(['a', 'b', 'c', 'd'])

  // over enough draws, every starting point shows up
  expect(_.uniq(rotations.map(out => out[0])).sort()).toStrictEqual(['a', 'b', 'c', 'd'])
})

test('pickRotation: strings and edge cases', () => {
  expect(pickRotation('a b c').sort()).toStrictEqual(['a', 'b', 'c'])
  expect(pickRotation([])).toStrictEqual([])
  expect(pickRotation(['only'])).toStrictEqual(['only'])
})

test('metroS', () => {
  const out = metroS(60, 20)
  expect(out.length).toBe(41)
  expect([...out].sort()).toStrictEqual([...metro(60, 20)].sort())
  expect(avgPairwiseDiff(out.map(Number))).toBeGreaterThan(15)

  // expect(metroS(60, 20)).toStrictEqual()
  // [
  //   "43", "58", "70", "51", "63", "79", "40", "57", "72", "50", "64",
  //   "75", "42", "55", "71", "48", "65", "80", "44", "60", "68", "53",
  //   "76", "45", "56", "73", "47", "66", "74", "46", "59", "69", "52",
  //   "61", "78", "41", "54", "67", "49", "62", "77",
  // ]
})

test('nextHalves', () => {
  const metro = metroHalves(150, 30)
  const steps = nextHalves(metro)

  // the `1n` primer, then one step per tempo
  expect(steps.length).toBe(metro.length)


  // the slower half of each group gets 4 clicks, the faster 8 — so each tempo
  // occupies the same wall time and each group is an even stretch
  _.chunk(_.zip(metro, steps), 4).forEach(group => {
    group.forEach(([tempo, step]) => {
      const slowest = Math.min(...group.map(([t]) => Number(t)))
      expect(step).toBe(Number(tempo) === slowest ? '4f' : '8f')
    })

    const durations = group.map(([tempo, step]) => parseInt(step!, 10) / Number(tempo))
    expect(_.uniq(durations).length).toBe(1)
  })
})

test('nextHalves: counts are configurable', () => {
  expect(nextHalves(['100', '50', '100', '50'], 2, 4))
    .toStrictEqual(['4f', '2f', '4f', '2f'])
})

test('maybePolarize', () => {
  const random = vi.spyOn(Math, 'random')
  random.mockReturnValue(0)
  expect([maybePolarize(1), maybePolarize(0), maybePolarize(-1)]).toStrictEqual([1, 0, -1])
  random.mockReturnValue(0.99)
  expect([maybePolarize(1), maybePolarize(0), maybePolarize(-1)]).toStrictEqual([-1, 0, 1])
  random.mockRestore()
})

test('maybePolarizeL flips every item the same way', () => {
  const random = vi.spyOn(Math, 'random')
  random.mockReturnValue(0)
  expect(maybePolarizeL([1, 0, -2, 3])).toStrictEqual([1, 0, -2, 3])
  random.mockReturnValue(0.99)
  expect(maybePolarizeL([1, 0, -2, 3])).toStrictEqual([-1, 0, 2, -3])
  expect(random).toHaveBeenCalledTimes(2) // one flip per list, not per item
  random.mockRestore()
})

test('maybePolarizeL parses strings', () => {
  const random = vi.spyOn(Math, 'random')
  random.mockReturnValue(0)
  expect(maybePolarizeL(['1', '0', '-2'])).toStrictEqual([1, 0, -2])
  random.mockReturnValue(0.99)
  expect(maybePolarizeL(['1', '0', '-2'])).toStrictEqual([-1, 0, 2])
  random.mockRestore()
})

test('inventoryFromString', () => {
  expect(inventoryFromString('4-3')).toStrictEqual([4, -3])
  expect(inventoryFromString('1233-4')).toStrictEqual([1, 2, 3, 3, -4])
  expect(inventoryFromString('')).toStrictEqual([])
})

test('metroIncr', () => {
  const out = metroIncr(`40-120 +2 x4`)
  expect(out.slice(0, 8)).toStrictEqual(['40', '40', '40', '40', '42', '42', '42', '42'])
  expect(out.slice(-4)).toStrictEqual(['120', '120', '120', '120'])
  expect(out.length).toBe(41 * 4)
  expect(metroIncr(`40-43`)).toStrictEqual(['40', '41', '42', '43'])
  expect(metroIncr(`40-45 +2`)).toStrictEqual(['40', '42', '44'])
  expect(() => metroIncr(`40 120`)).toThrow()
})

test('metroIncr: edge cases', () => {
  expect(metroIncr(`60-60 x3`)).toStrictEqual(['60', '60', '60'])
  expect(metroIncr(`120-40 +2`)).toStrictEqual([])
  expect(metroIncr(`40-50 x0`)).toStrictEqual([])
})

test('shiftsFingered: fingered plans for a mode, major or minor key', () => {
  for (const key of ['D', 'Bm', 'Gb', 'Ebm'])
    for (const mode of modeShifts(key, 'dia')) {
      const { ms, fingerings } = shiftsFingeredGen(key, mode, '-1-2', '011222233333')
      const plans = fingerings.map(f => f.plan)
      if (desMS(mode).shifts < 0) continue
      // none when the random start finger leaves finger 1 no place
      expect(plans.length > 0).toBe(startPlaced(ms))
      plans.forEach(plan => {
        expect(plan).toMatch(/^((1[xywz]|2[xyw]|3[xy]|4)[GDAE](-(1[xywz]|2[xyw]|3[xy]|4)[GDAE])*)?$/)
        expect(_.sum(plan.split('-').filter(x => x).map(x => Number(x[0])))).toBe(desMS(mode).shifts)
      })
    }
  expect(() => shiftsFingered('H', 'ion.dia:14;s5:a', '-1', 'GDAE')).toThrow()
})

test('shiftsFingeredGen: every trace plays the 3-oc scale up, major or minor key', () => {
  for (const key of ['C', 'D', 'Bm', 'F#', 'Gb', 'Ebm', 'G#m'])
    for (let trial = 0; trial < 3; trial++)
      for (const mode of modeShifts(key, 'dia')) {
        const { ms, fingerings } = shiftsFingeredGen(key, mode, '-1-2', '011222233333')
        expect([ms.mode, ms.start, ms.end]).toStrictEqual([desMS(mode).mode, desMS(mode).start, desMS(mode).end])
        if (ms.diatonicShifts >= 0) expect(fingerings.length > 0).toBe(startPlaced(ms))
        fingerings.slice(0, 10).forEach(f => expectPlays(ms, f))
      }
})

test('stringShiftsFingeredGen: every trace plays two octaves up on the one string', () => {
  for (const key of ['D', 'B', 'Gb', 'F#', 'Bm', 'Ebm'])
    for (const string of ToneLibViolin.stringNames) {
      const { ms, fingerings } = stringShiftsFingeredGen(key, string, '-1-2')
      expect(fingerings.length).toBeGreaterThan(0)
      fingerings.slice(0, 10).forEach(f => {
        expectPlays(ms, f)
        expect(f.steps.length).toBe(15)
        f.steps.forEach(st => expect(st.string).toBe(string))
      })
    }
})

test('stringShiftsFingered: finger-labeled plans on the string, adding up to its shifts', () => {
  const plans = stringShiftsFingered('B', 'D', '-421')
  expect(plans.length).toBeGreaterThan(0)
  plans.forEach(plan => {
    expect(plan).toMatch(/^((1[xywz]|2[xyw]|3[xy]|4)D(-(1[xywz]|2[xyw]|3[xy]|4)D)*)?$/)
    expect(_.sum(plan.split('-').map(x => Number(x[0])))).toBe(11)
  })
})

test('stringShiftsFingeredGen: two octaves from the first key note on or above the open string', () => {
  const strings: [StringName, string][] = [['G', 'G3'], ['D', 'D4'], ['A', 'A4'], ['E', 'E5']]
  for (const key of 'Cb Gb Db Ab Eb Bb F C G D A E B F# C# Abm Ebm Bbm Fm Cm Gm Dm Am Em Bm F#m C#m G#m D#m A#m'.split(' '))
    for (const [string, openName] of strings) {
      const open = ToneLib.parseNote(openName)!
      const keyNotes = ToneLib.parseModalKey(key)!.key
      const steps = stringShiftsFingeredGen(key, string, '-1-2').fingerings[0].steps
      const [first, last] = [steps[0].note, steps.at(-1)!.note]
      const label = `${key} on ${string}: ${ToneLib.render(first)}-${ToneLib.render(last)}`

      // the open string's letter, or the next one up when the key's is below the string
      expect([open.name, ToneLib.stepN(open, 1).name], label).toContain(first.name)
      // no key note between the open string and the first note
      const below = _.range(ToneLib.semi(open), ToneLib.semi(first)).filter(sm => keyNotes.some(n => ToneLib.pitchClass(n) == sm % 12))
      expect(below, label).toStrictEqual([])
      // G-G, Ab-Ab, …: the same note two octaves up
      expect([last.name, last.alter, last.octave], label).toStrictEqual([first.name, first.alter, first.octave + 2])
      expect(ToneLib.semi(last) - ToneLib.semi(first), label).toBe(24)
    }
})

test('chromaticCards stays within G3–A6', () => {
  const [low, high] = [ToneLib.semi(ToneLib.parseNote('g3')!), ToneLib.semi(ToneLib.parseNote('a6')!)]
  const answers = chromaticCards(400).filter((_, i) => i % 2 == 1)
  const notes = answers.flatMap(a => a.split(' ').slice(1)).map(n => ToneLib.semi(ToneLib.parseNote(n)!))

  expect(notes.length).toBe(400 * 12)
  expect(Math.min(...notes)).toBeGreaterThanOrEqual(low)
  expect(Math.max(...notes)).toBeLessThanOrEqual(high)
})

test('chromaticSheets: two octaves, six bars of four quarters, within G3–A6', () => {
  const sheets = chromaticSheets(100)
  expect(sheets.length).toBe(100)
  const [low, high] = [ToneLib.semi(ToneLib.parseNote('g3')!), ToneLib.semi(ToneLib.parseNote('a6')!)]
  sheets.forEach(sheet => {
    expect(sheet.split(' | ').map(bar => bar.split(' ').length)).toStrictEqual([4, 4, 4, 4, 4, 4])
    const semis = parseSheet(sheet).measures.flat().map(n => ToneLib.semi(n.note!))
    expect(Math.abs(semis.at(-1)! - semis[0])).toBe(23)
    semis.forEach(s => { expect(s).toBeGreaterThanOrEqual(low); expect(s).toBeLessThanOrEqual(high) })
  })
})

test('extendedIntervals: every interval once, as 8-bar sheets with two of each kind', () => {
  const sheets = extendedIntervals().map(sheet => parseSheet(sheet))
  sheets.forEach(sheet => expect(sheet.errors).toStrictEqual([]))
  const bars = sheets.map(sheet => sheet.measures.map(([a, b]) => [a.note!, b.note!]))
  expect(bars.map(b => b.length)).toStrictEqual([...Array(24).fill(8), 4])

  const name = ([a, b]: ToneLib.Note[]) => `${ToneLib.renderN(a)}${ToneLib.semi(b) > ToneLib.semi(a) ? '↑' : '↓'}${ToneLib.renderN(b)}`
  expect(new Set(bars.flat().map(name)).size).toBe(7 * 7 * 2 * 2)

  const kind = ([a, b]: ToneLib.Note[]) => `${a.alter > 0 ? '#' : 'b'}${ToneLib.semi(b) > ToneLib.semi(a) ? 'up' : 'down'}`
  bars.slice(0, 24).forEach(sheet => expect(_.countBy(sheet, kind)).toStrictEqual({ '#up': 2, '#down': 2, 'bup': 2, 'bdown': 2 }))
})

test('extendedIntervalsPicked: intAll/flipNo plays the same intervals as extendedIntervals', () => {
  const name = ([a, b]: ToneLib.Note[]) => `${ToneLib.renderN(a)}${ToneLib.semi(b) > ToneLib.semi(a) ? '↑' : '↓'}${ToneLib.renderN(b)}`
  const played = (sheets: string[]) => sheets.flatMap(sheet => parseSheet(sheet).measures.map(([a, b]) => name([a.note!, b.note!]))).sort()
  expect(played(extendedIntervalsPicked('intAll', 'flipNo'))).toStrictEqual(played(extendedIntervals()))
  expect(extendedIntervalsPicked('intAll', 'flipNo').map(sheet => sheet.split(' | ').length)).toStrictEqual([...Array(24).fill(8), 4])
})

test('extendedIntervalsPicked: int picks by the sounding number, flip turns each the other way', () => {
  const bars = (sheets: string[]) => sheets.flatMap(sheet => parseSheet(sheet).measures.map(([a, b]) => [a.note!, b.note!]))
  const sounding = ([a, b]: ToneLib.Note[]) => ToneLib.semi(b) > ToneLib.semi(a) || (ToneLib.semi(b) == ToneLib.semi(a) && b.octave >= a.octave) ? intervalQuality(a, b) : intervalQuality(b, a)
  const summary = (int: string, flip: string) => {
    const played = bars(extendedIntervalsPicked(int, flip))
    const up = (n: ToneLib.Note[]) => ToneLib.semi(n[1]) > ToneLib.semi(n[0]) || (ToneLib.semi(n[1]) == ToneLib.semi(n[0]) && n[1].octave >= n[0].octave)
    const counts = _.countBy(played, n => `${up(n) ? '↑' : '↓'}${sounding(n).number}`)
    return Object.entries(counts).sort().map(([k, v]) => `${k}:${v}`).join(' ')
  }
  expect([
    summary('int1', 'flipNo'), summary('int8', 'flipNo'),
    summary('int3', 'flipNo'), summary('int3', 'flipAlways'),
    summary('int6', 'flipNo'), summary('int1', 'flipAlways'),
  ]).toStrictEqual([
    '↑1:7 ↓1:7', '↑8:7 ↓8:7',
    '↑3:14 ↓3:14', '↑6:14 ↓6:14',
    '↑6:14 ↓6:14', '↑8:7 ↓8:7',
  ])

  const pairs = (sheets: string[]) => bars(sheets).map(([a, b]) => ToneLib.renderN(a) + ToneLib.renderN(b)).sort()
  expect(pairs(extendedIntervalsPicked('int3', 'flipAlways'))).toStrictEqual(pairs(extendedIntervalsPicked('int3', 'flipNo')))
  expect(new Set(bars(extendedIntervalsPicked('int3', 'flipRandom')).map(n => sounding(n).number))).toStrictEqual(new Set([3, 6]))
})

test('revRegex', () => {
  expect(revRegex('a b[cd] x(-one|-two)')).toStrictEqual(['a bc x-one', 'a bc x-two', 'a bd x-one', 'a bd x-two'])
})

test('revRegexPick', () => {
  const picked = new Set(_.times(200, () => revRegexPick('[ab](x|y)')))
  expect([...picked].sort()).toStrictEqual(['ax', 'ay', 'bx', 'by'])
})

test('revRegexPick chooses evenly at each branch', () => {
  const counts = _.countBy(_.times(4000, () => revRegexPick('(a|b(c|d))')))
  expect(Object.keys(counts).sort()).toStrictEqual(['a', 'bc', 'bd'])
  // Expected 2000 / 1000 / 1000; the margins are over 6 standard deviations.
  expect(Math.abs(counts.a - 2000)).toBeLessThan(200)
  expect(Math.abs(counts.bc - 1000)).toBeLessThan(170)
  expect(Math.abs(counts.bd - 1000)).toBeLessThan(170)
})
