// A join-semilattice: `join` is associative, commutative and idempotent, and
// `bottom` joins as the identity. Replicas that join each other's states — in
// any order, any number of times — end up equal.
export type Lattice<A> = { bottom: A, join: (x: A, y: A) => A }

export const max: Lattice<number> = { bottom: 0, join: (x, y) => Math.max(x, y) }

export const min: Lattice<number> = { bottom: Infinity, join: (x, y) => Math.min(x, y) }

// Lifts `l` by a new bottom, `undefined`: a field left out until it's set.
export function optional<A>(l: Lattice<A>): Lattice<A | undefined> {
  return { bottom: undefined, join: (x, y) => x === undefined ? y : y === undefined ? x : l.join(x, y) }
}

// The greater by `compare` wins. Two values that compare equal must be equal,
// or the join stops commuting — a stamp names one write, so that holds for
// anything ordered by its stamp.
export function latest<A>(compare: (a: A, b: A) => number): Lattice<A | undefined> {
  return { bottom: undefined, join: (x, y) => x === undefined ? y : y === undefined ? x : compare(x, y) >= 0 ? x : y }
}

// Fieldwise. A missing field is its bottom, and a field that joins to
// `undefined` is left out, so the JSON stays as small as the data.
export function struct<T extends object>(fields: { [K in keyof T]-?: Lattice<T[K] | undefined> }): Lattice<{ [K in keyof T]?: T[K] }> {
  return {
    bottom: {},
    join: (x, y) => {
      const out: { [K in keyof T]?: T[K] } = {}
      for (const k in fields) {
        const v = fields[k].join(x[k], y[k])
        if (v !== undefined) out[k] = v
      }
      return out
    },
  }
}

// Keys are never removed: a key on either side is kept, its values joined.
export function record<V>(l: Lattice<V>): Lattice<Record<string, V>> {
  return {
    bottom: {},
    join: (x, y) => {
      const out = { ...x }
      for (const k in y) out[k] = Object.hasOwn(x, k) ? l.join(x[k], y[k]) : y[k]
      return out
    },
  }
}

// A grow-only set, kept as an array sorted by `order`, then by `id`. `id`
// names an element, which never changes once added: of two with one id, either
// may be kept.
export function gset<A>(id: (a: A) => string, order: (a: A, b: A) => number): Lattice<A[]> {
  return {
    bottom: [],
    join: (x, y) => {
      const seen = new Set(x.map(id))
      const added = y.filter(a => !seen.has(id(a)))
      if (added.length === 0) return x
      return [...x, ...added].sort((a, b) => order(a, b) || (id(a) < id(b) ? -1 : id(a) > id(b) ? 1 : 0))
    },
  }
}
