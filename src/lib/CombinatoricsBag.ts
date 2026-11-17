export type Stock = { value: number, count: number }

export function stockFromInventory(inv: number[]): Stock[] {
  const finite = new Map<number, number>()
  const infinite = new Set<number>()

  for (const n of inv)
    if (n < 0)
      infinite.add(-n)
    else
      finite.set(n, (finite.get(n) ?? 0) + 1)

  // Load the exhaustible ones up front, inexhaustible ones after.
  const exhaustible: Stock[] = [...finite].map(([value, count]) => ({ value, count }))
  const inexhaustible: Stock[] = [...infinite].map(value => ({ value, count: Infinity }))
  return [...exhaustible, ...inexhaustible]
}

// Single-digit shifts, each optionally negative: '4-3' → [4, -3].
export function inventoryFromString(inv: string): number[] {
  return [...(inv.match(/-?\d/g) || [])].map(item => parseInt(item))
}

// Tetris-style bags: each bag is used up before the next one opens. With
// `cycle`, the first bag opens again after the last; otherwise drawing ends.
export type BagSeq = { bags: Stock[][], cycle: boolean }

// A position in a BagSeq: the open bag and what is left in it.
export type BagState = { seq: BagSeq, index: number, stock: Stock[] }

export function bagSeq(invs: number[][], cycle: boolean = false): BagSeq {
  return { bags: invs.filter(inv => inv.length > 0).map(stockFromInventory), cycle }
}

// `[12][33]` or `(12)(33)`: bags in order, each read by inventoryFromString.
// A trailing empty bag starts over from the first bag; other empty bags are
// skipped. Without brackets, `inv` is a single bag.
export function bagSeqFromString(inv: string): BagSeq {
  if (!/[[(]/.test(inv))
    return bagSeq([inventoryFromString(inv)])
  const invs = [...inv.matchAll(/\[([^\]]*)\]|\(([^)]*)\)/g)].map(m => inventoryFromString(m[1] ?? m[2]))
  return bagSeq(invs, invs.at(-1)?.length === 0)
}

export function bagStart(seq: BagSeq): BagState {
  return { seq, index: 0, stock: seq.bags[0] ?? [] }
}

// Every value `state` can hand out next, each with the state after it.
export function bagDraws(state: BagState): [number, BagState][] {
  return state.stock.flatMap(({ value, count }, i): [number, BagState][] =>
    count > 0 ? [[value, bagAfterDraw(state, i)]] : [])
}

function bagAfterDraw({ seq, index, stock }: BagState, i: number): BagState {
  const { value, count } = stock[i]
  const left = count === Infinity ? stock : stock.with(i, { value, count: count - 1 })
  if (left.some(s => s.count > 0))
    return { seq, index, stock: left }
  const next = index + 1 < seq.bags.length ? index + 1 : seq.cycle ? 0 : seq.bags.length
  return { seq, index: next, stock: seq.bags[next] ?? [] }
}

// Every sequence of draws from `state` that adds up to `remaining`.
function exploreBags(remaining: number, state: BagState): number[][] {
  if (remaining === 0)
    return [[]]
  return bagDraws(state).flatMap(([value, next]) =>
    value <= remaining ? exploreBags(remaining - value, next).map(rest => [value, ...rest]) : [])
}

// Like sumsTo, drawing from bags: `inv` as a BagSeq or as a string read by bagSeqFromString.
export function sumsToBags(target: number, inv: BagSeq | string): number[][] {
  return exploreBags(target, bagStart(typeof inv === 'string' ? bagSeqFromString(inv) : inv))
}
