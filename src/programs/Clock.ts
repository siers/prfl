// A hybrid logical clock: wall time, but never behind anything already seen.
// Whatever a phone does after syncing a change is stamped later than that
// change, whatever the phones' clocks say. Changes made apart, offline, are
// ordered by wall time.
//
// `r`, the replica that stamped it, breaks ties: a replica's stamps strictly
// increase, so a stamp names one write.
export type Stamp = { t: number, r: string }

export function compareStamps(a: Stamp, b: Stamp): number {
  return a.t - b.t || (a.r < b.r ? -1 : a.r > b.r ? 1 : 0)
}

// Kept on the phone, not synced: its replica id and the highest time it has
// stamped or seen.
export type Clock = { replica: string, last: number }

export function tick(clock: Clock, now: number = Date.now()): Stamp {
  clock.last = Math.max(now, clock.last + 1)
  return { t: clock.last, r: clock.replica }
}

// Call with the highest time in every state joined in from elsewhere.
export function observe(clock: Clock, t: number) {
  clock.last = Math.max(clock.last, t)
}
