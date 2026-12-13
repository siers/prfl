import { describe, expect, test } from 'vitest'
import { sumsTo } from './Combinatorics.ts'
import { bagSeqFromString, labelledBagSeqFromString, sumsToBags } from './CombinatoricsBag.ts'

describe('bags', () => {
  test('bagSeqFromString: brackets list the bags in order', () => {
    expect(bagSeqFromString('[12][33]')).toStrictEqual({
      bags: [[{ value: 1, count: 1 }, { value: 2, count: 1 }], [{ value: 3, count: 2 }]],
      cycle: false,
    })
  })

  test('bagSeqFromString: a trailing empty bag cycles, other empty bags are skipped', () => {
    expect(bagSeqFromString('[1][][2][]')).toStrictEqual({
      bags: [[{ value: 1, count: 1 }], [{ value: 2, count: 1 }]],
      cycle: true,
    })
  })

  test('bagSeqFromString: parentheses work like brackets', () => {
    expect(bagSeqFromString('(12)[3]()')).toStrictEqual({
      bags: [[{ value: 1, count: 1 }, { value: 2, count: 1 }], [{ value: 3, count: 1 }]],
      cycle: true,
    })
  })

  test('bagSeqFromString: without brackets, a single bag', () => {
    expect(bagSeqFromString('122')).toStrictEqual({
      bags: [[{ value: 1, count: 1 }, { value: 2, count: 2 }]],
      cycle: false,
    })
  })

  test('labelledBagSeqFromString: an item may carry a label, a - makes it inexhaustible', () => {
    expect(labelledBagSeqFromString('[2A2A-3E2][-1G][]', ['G', 'D', 'A', 'E'])).toStrictEqual({
      bags: [
        [{ value: { value: 2, label: 'A' }, count: 2 }, { value: { value: 2 }, count: 1 }, { value: { value: 3, label: 'E' }, count: Infinity }],
        [{ value: { value: 1, label: 'G' }, count: Infinity }],
      ],
      cycle: true,
    })
  })

  test('labelledBagSeqFromString: a label not among the labels is refused', () => {
    expect(() => labelledBagSeqFromString('2B', ['G', 'D', 'A', 'E'])).toThrow('labelledBagSeqFromString: B is none of GDAE in 2B')
  })

  test('sumsToBags: without brackets, the same as sumsTo', () => {
    expect(sumsToBags(5, '1223')).toStrictEqual(sumsTo(5, [1, 2, 2, 3]))
  })

  test('sumsToBags: within the first bag', () => {
    expect(sumsToBags(3, '[12][33]')).toStrictEqual([[1, 2], [2, 1]])
  })

  test('sumsToBags: a bag is used up before the next opens', () => {
    expect(sumsToBags(4, '[12][33]')).toStrictEqual([])
    expect(sumsToBags(6, '[12][33]')).toStrictEqual([[1, 2, 3], [2, 1, 3]])
    expect(sumsToBags(9, '[12][33]')).toStrictEqual([[1, 2, 3, 3], [2, 1, 3, 3]])
  })

  test('sumsToBags: without a trailing empty bag, drawing ends with the last bag', () => {
    expect(sumsToBags(10, '[12][33]')).toStrictEqual([])
  })

  test('sumsToBags: a trailing empty bag starts over from the first', () => {
    expect(sumsToBags(7, '[12][]')).toStrictEqual([
      [1, 2, 1, 2, 1],
      [1, 2, 2, 1, 1],
      [2, 1, 1, 2, 1],
      [2, 1, 2, 1, 1],
    ])
  })

  test('sumsToBags: no bags, no draws', () => {
    expect(sumsToBags(3, '[]')).toStrictEqual([])
  })
})

describe('bag counts', () => {
  const count = (t: number, inv: string) => sumsToBags(t, inv).length

  test('grid: targets 0..18 across repeated bags', () => {
    const specs = ['[12]', '[12][12]', '[12][12][12]', '[12][]', '[123]', '[123][123]', '[123][123][123]', '[123][]']
    const grid = specs
      .map(s => s.padEnd(16) + Array.from({ length: 19 }, (_, t) => `${count(t, s)}`.padStart(4)).join(''))
      .join('\n')
    expect(grid).toBe([
      '[12]               1   1   1   2   0   0   0   0   0   0   0   0   0   0   0   0   0   0   0',
      '[12][12]           1   1   1   2   2   2   4   0   0   0   0   0   0   0   0   0   0   0   0',
      '[12][12][12]       1   1   1   2   2   2   4   4   4   8   0   0   0   0   0   0   0   0   0',
      '[12][]             1   1   1   2   2   2   4   4   4   8   8   8  16  16  16  32  32  32  64',
      '[123]              1   1   1   3   2   2   6   0   0   0   0   0   0   0   0   0   0   0   0',
      '[123][123]         1   1   1   3   2   2   6   6   6  18  12  12  36   0   0   0   0   0   0',
      '[123][123][123]    1   1   1   3   2   2   6   6   6  18  12  12  36  36  36 108  72  72 216',
      '[123][]            1   1   1   3   2   2   6   6   6  18  12  12  36  36  36 108  72  72 216',
    ].join('\n'))
  })

  // k copies of a bag summing to S: the first q = ⌊t/S⌋ bags are used up whole
  // (each in count(S) orders), the rest r = t - qS comes from the next one.
  // A trailing `[]` lifts the cap of k bags.
  test('repeated bags multiply the single-bag counts', () => {
    for (const bag of ['12', '123', '112', '13', '1234']) {
      const sum = [...bag].reduce((a, b) => a + +b, 0)
      const single = (t: number) => count(t, `[${bag}]`)
      const predicted = (t: number, k: number) => {
        if (t > k * sum)
          return 0
        const q = t === k * sum ? k - 1 : Math.floor(t / sum)
        return single(sum) ** q * single(t - q * sum)
      }
      for (let t = 0; t <= 3 * sum + 1; t++) {
        for (let k = 1; k <= 3; k++)
          expect(count(t, `[${bag}]`.repeat(k)), `[${bag}]×${k} t=${t}`).toBe(predicted(t, k))
        expect(count(t, `[${bag}][]`), `[${bag}][] t=${t}`).toBe(predicted(t, Infinity))
      }
    }
  })
})
