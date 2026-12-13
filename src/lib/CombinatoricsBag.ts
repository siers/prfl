export type Stock<T = number> = { value: T, count: number }

export function stockFromInventory(inv: number[]): Stock[] {
  return stockFromItems(inv.map(n => ({ value: Math.abs(n), infinite: n < 0 })), String)
}

// Items alike by `key` counted together; an infinite one is a stock of its own.
function stockFromItems<T>(items: { value: T, infinite: boolean }[], key: (value: T) => string): Stock<T>[] {
  const finite = new Map<string, Stock<T>>()
  const infinite = new Map<string, Stock<T>>()

  for (const { value, infinite: inf } of items)
    if (inf)
      infinite.set(key(value), { value, count: Infinity })
    else
      finite.set(key(value), { value, count: (finite.get(key(value))?.count ?? 0) + 1 })

  // Load the exhaustible ones up front, inexhaustible ones after.
  return [...finite.values(), ...infinite.values()]
}

// Single-digit shifts, each optionally negative: '4-3' → [4, -3].
export function inventoryFromString(inv: string): number[] {
  return [...(inv.match(/-?\d/g) || [])].map(item => parseInt(item))
}

// Tetris-style bags: each bag is used up before the next one opens. With
// `cycle`, the first bag opens again after the last; otherwise drawing ends.
export type BagSeq<T = number> = { bags: Stock<T>[][], cycle: boolean }

// A position in a BagSeq: the open bag and what is left in it.
export type BagState<T = number> = { seq: BagSeq<T>, index: number, stock: Stock<T>[] }

export function bagSeq(invs: number[][], cycle: boolean = false): BagSeq {
  return { bags: invs.filter(inv => inv.length > 0).map(stockFromInventory), cycle }
}

// `[12][33]` or `(12)(33)`: bags in order, each read by inventoryFromString.
// A trailing empty bag starts over from the first bag; other empty bags are
// skipped. Without brackets, `inv` is a single bag.
export function bagSeqFromString(inv: string): BagSeq {
  return bagSeqFromStringWith(inv, bag => stockFromInventory(inventoryFromString(bag)))
}

// The bags of `bagSeqFromString`, each read by `readBag`.
function bagSeqFromStringWith<T>(inv: string, readBag: (bag: string) => Stock<T>[]): BagSeq<T> {
  if (!/[[(]/.test(inv))
    return { bags: [readBag(inv)].filter(bag => bag.length > 0), cycle: false }
  const bags = [...inv.matchAll(/\[([^\]]*)\]|\(([^)]*)\)/g)].map(m => readBag(m[1] ?? m[2]))
  return { bags: bags.filter(bag => bag.length > 0), cycle: bags.at(-1)?.length === 0 }
}

// A single-digit value, with the label it is bound to when it has one.
export type Labelled<L extends string> = { value: number, label?: L }

// `inventoryFromString` items, each optionally followed by one of `labels`:
// '2A-3E1' with labels 'GDAE' is a 2 labelled A, inexhaustible 3s labelled E
// and an unlabelled 1. In bags as in `bagSeqFromString`.
export function labelledBagSeqFromString<L extends string>(inv: string, labels: readonly L[]): BagSeq<Labelled<L>> {
  const isLabel = (s: string): s is L => labels.some(l => l === s)
  const readBag = (bag: string) => stockFromItems([...bag.matchAll(/(-?)(\d)([A-Za-z]?)/g)].map(([, minus, digit, label]) => {
    if (label && !isLabel(label)) throw new Error(`labelledBagSeqFromString: ${label} is none of ${labels.join('')} in ${inv}`)
    return { value: { value: Number(digit), ...(label && isLabel(label) ? { label } : {}) }, infinite: !!minus }
  }), ({ value, label }) => `${value}${label ?? ''}`)
  return bagSeqFromStringWith(inv, readBag)
}

export function bagStart<T>(seq: BagSeq<T>): BagState<T> {
  return { seq, index: 0, stock: seq.bags[0] ?? [] }
}

// Every value `state` can hand out next, each with the state after it.
export function bagDraws<T>(state: BagState<T>): [T, BagState<T>][] {
  return state.stock.flatMap(({ value, count }, i): [T, BagState<T>][] =>
    count > 0 ? [[value, bagAfterDraw(state, i)]] : [])
}

function bagAfterDraw<T>({ seq, index, stock }: BagState<T>, i: number): BagState<T> {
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
