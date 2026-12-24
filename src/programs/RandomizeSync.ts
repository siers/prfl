import { useEffect, useMemo, useRef } from 'react'
import { mapParse, mapSerialize } from '../lib/Map.ts'
import { type CardState, cards } from './CardLattice.ts'
import { deviceReplica } from './Clock.ts'
import { serverFetch } from '../lib/SyncServer.ts'
import { useSyncKey } from './Account.ts'
import { type RState, currentStateVersion } from './RandomizeState.ts'
import { syncedCards } from './RandomizeTypes.ts'

// Syncs the cards with the server (server/main.js), and backs the state up
// there, while the device is signed in. A dev server's key reaches the
// account's dev space, so its cards stay apart from the deployed app's.
const BACKUP_EVERY = 12 * 60 * 60 * 1000

const cardsOf = (s?: RState): Record<string, CardState> => s?.memory ? syncedCards(mapParse(s.memory)) : {}

async function post<A>(path: string, body: string): Promise<A> {
  const headers = { 'Content-Type': 'application/json', 'X-Replica': deviceReplica() }
  const res = await serverFetch(path, { method: 'POST', headers, body })
  if (!res.ok) throw new Error(`${path}: ${res.status}`)
  return res.json()
}

// All cards go to the server whenever they change and whenever the app comes
// into view; it answers with the join of every phone's, joined back in here.
// A failed send is just sent again next time: the cards keep every change, and
// joining twice changes nothing. A state not migrated yet isn't sent.
//
// The state is backed up on coming into view, once `BACKUP_EVERY` has passed.
export function useSync(state: RState | undefined, setState: (f: (s: RState) => RState) => void) {
  const enabled = !!useSyncKey() && state?.version === currentStateVersion

  const latest = useRef(state)
  latest.current = state
  // The cards as of the last sync, to tell whether anything changed since.
  const synced = useRef<string | null>(null)
  const inFlight = useRef(false)
  const pending = useRef(false)

  async function sync() {
    if (inFlight.current) { pending.current = true; return }
    inFlight.current = true
    try {
      const mine = cardsOf(latest.current)
      const joined = await post<Record<string, CardState>>('cards', JSON.stringify(mine))
      const merged = cards.join(mine, joined)
      synced.current = JSON.stringify(merged)
      if (synced.current !== JSON.stringify(mine)) setState(s => {
        const memory = s.memory ? mapParse<string, any>(s.memory) : new Map()
        memory.set('cards', cards.join(syncedCards(memory), joined))
        return { ...s, memory: mapSerialize(memory) }
      })
    } catch (e) {
      console.warn('card sync failed', e)
    } finally {
      inFlight.current = false
      if (pending.current) { pending.current = false; sync() }
    }
  }

  async function backupIfDue() {
    try {
      if (Date.now() - Number(localStorage.getItem('lastBackup') || 0) < BACKUP_EVERY) return
      await post('backups', JSON.stringify(latest.current))
      localStorage.setItem('lastBackup', String(Date.now()))
    } catch (e) {
      console.warn('backup failed', e)
    }
  }

  const cardsJson = useMemo(() => JSON.stringify(cardsOf(state)), [state?.memory])

  useEffect(() => {
    if (!enabled || cardsJson === synced.current) return
    const id = setTimeout(sync, 1000)
    return () => clearTimeout(id)
  }, [enabled, cardsJson])

  useEffect(() => {
    if (!enabled) return
    backupIfDue()
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      sync()
      backupIfDue()
    }
    document.addEventListener('visibilitychange', onVisible)
    addEventListener('online', sync)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      removeEventListener('online', sync)
    }
  }, [enabled])
}
