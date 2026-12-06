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

// A replica id and the highest time it has stamped or seen.
export type Clock = { replica: string, last: number }

export function tick(clock: Clock, now: number = Date.now()): Stamp {
  clock.last = Math.max(now, clock.last + 1)
  return { t: clock.last, r: clock.replica }
}

// This phone's replica id, made up on first use and kept outside the synced
// state: a restored backup must not carry another phone's id. Without storage
// it lasts the session.
let sessionReplica: string | undefined

export function deviceReplica(): string {
  try {
    const stored = localStorage.getItem('replica')
    if (stored) return stored
    const made = newReplica()
    localStorage.setItem('replica', made)
    return made
  } catch {
    return sessionReplica ??= newReplica()
  }
}

// Eight hex digits. Not `crypto.randomUUID`: that exists only in secure
// contexts, so a dev build opened over the local network has none.
export function newReplica(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join('')
}
