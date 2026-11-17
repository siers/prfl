// lodash is CJS-only; the default import keeps Node's ESM interop happy (named
// imports fail to resolve under the tsx/Node loader). Aliased to `_l` because
// `_` is used as a throwaway lambda parameter below.
import _l from 'lodash'
import { times, zipLongest, zipT } from './Array'
import { type BagSeq, bagSeq, bagSeqFromString, type Stock, stockFromInventory, sumsToBags } from './CombinatoricsBag'

const { groupBy, identity, shuffle, sortBy, uniqBy } = _l

export function sumsTo(target: number, inv: number[]): number[][] {
  return go(target, stockFromInventory(inv))
}

export function sumsToU(target: number, inv: number[]): number[][] {
  return uniqueSortedBySize(go(target, stockFromInventory(inv)))
}

/** Every distinct variant, grouped by its multiset: [[sortedKey, [orderings]]]. */
export function sumsToG(target: number, inv: number[]): [number[], number[][]][] {
  return groupByMultiset(go(target, stockFromInventory(inv)))
}

function groupByMultiset<A>(ways: A[][]): [A[], A[][]][] {
  const groups = groupBy(ways, way => sortBy(way).join(','))
  return Object.values(groups).map(group => [sortBy(group[0]), group])
}

// All distinct variants, concatenated group by group (each variant exactly once).
// `manip` transforms each variant (identity by default).
export function sumsToFair(
  target: number,
  inv: number[],
  reorder: <A>(variant: A[]) => A[] = identity,
): number[][] {
  return fairly(go(target, stockFromInventory(inv)), reorder)
}

function fairly(ways: number[][], reorder: <A>(variant: A[]) => A[]): number[][] {
  const groupings = reorder(reorder(groupByMultiset(ways).map(([, variants]) => reorder(variants))))
  return zipLongest(...groupings).flat()
}

function go(remaining: number, stock: Stock[]): number[][] {
  if (remaining === 0)
    return [[]]

  const ways: number[][] = []

  for (let i = 0; i < stock.length; i++) {
    const { value, count } = stock[i]
    if (count > 0 && value <= remaining) {
      const next = count === Infinity
        ? stock
        : stock.with(i, { value, count: count - 1 })
      for (const rest of go(remaining - value, next))
        ways.push([value, ...rest])
    }
  }

  return ways
}

function uniqueSortedBySize(ways: number[][]): number[][] {
  const unique = uniqBy(ways, way => sortBy(way).join(','))
  return sortBy(unique, way => way.length)
}

export function uniqueShifts(target: number = 7, inv: number[] = [-1, -2, -3]): number[][] {
  return sumsTo(target, inv)
}

// Fairly interleaved variants with each variant's order shuffled. Numbers are
// a single bag.
export function shifts(target: number = 7, inv: number[] | BagSeq = [-1, -2, -3]): number[][] {
  const ways = sumsToBags(target, Array.isArray(inv) ? bagSeq([inv]) : inv)
  return fairly(ways, l => shuffle(l).slice(0, 50))
}

export function uniqueShiftsF(target: number = 7, inv: number[] = [-1, -2, -3]): string[] {
  return uniqueShifts(target, inv).map((r) => r.join(''))
}

export function shiftFormat(s: number[][]): string[] {
  return s.map(r => r.join(''))
}

// `distrib` names strings by index (`0123`) or by letter (`GDAE`), mixed freely;
// the strings below `from` are left out.
export function shiftStrings(distrib: string, shifts: number, from: string = 'G'): string[] {
  const indices = distrib.split('')
    .map(st => `GDAE`.includes(st) ? `${`GDAE`.indexOf(st)}` : st)
    .filter(st => +st >= `GDAE`.indexOf(from))
  const strings = times(10).flatMap(_ => indices)
  return shuffle(strings).slice(0, shifts).sort().map(st => `GDAE`.split('')[+st])
}

// `inv` as numbers, or as a string read by bagSeqFromString. Shifts land
// only on `from` and the strings above it: none when `distrib` has none there.
export function shiftsDistributed(target: number = 7, inv: number[] | string = [-1, -2, -3], distrib: string, from: string = 'G'): string[] {
  const invSeq = typeof inv === 'string' ? bagSeqFromString(inv) : inv
  return shifts(target, invSeq).flatMap(fs => {
    const strings = shiftStrings(distrib, fs.length, from)
    if (strings.length < fs.length) return []
    const shiftLetters = zipT(fs.map(f => `${f}`), strings)
    return [shiftLetters.map(sl => sl.join('')).join('-')]
  })
}
