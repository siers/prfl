import { useEffect, useRef } from 'react'
import { burstEmojiNotif } from './Burst.tsx'
import { type RState, activeSessionKey, reduceLoadSession } from './RandomizeState.ts'

// The URL parameter that names the active session: /perflab/?session=Napkin
// opens with the stashed session of that key, as 🗂️ lists it. The parameter
// then follows the active session. A URL without it is left alone.
const SESSION_PARAM = 'session'

// '' when the parameter names no session, null when it isn't there.
function sessionParam(): string | null {
  return new URLSearchParams(window.location.search).get(SESSION_PARAM)
}

function writeSessionParam(key: string): void {
  try {
    const url = new URL(window.location.href)
    url.searchParams.set(SESSION_PARAM, key)
    window.history.replaceState(null, '', url.toString())
  } catch {
    /* history blocked — the session is switched regardless */
  }
}

// The stashed session the parameter names: its exact key, else the one key
// that matches ignoring case, as a hand-typed ?session=typing means Typing.
function sessionKeyFor(state: RState, asked: string): string | undefined {
  const keys = Object.keys(state.sessions ?? {})
  if (keys.includes(asked)) return asked
  const folded = keys.filter(k => k.toLowerCase() === asked.toLowerCase())
  return folded.length === 1 ? folded[0] : undefined
}

export function useSessionParam(state: RState, setState: (f: (s: RState | undefined) => RState) => void) {
  const active = activeSessionKey(state) ?? ''
  // The parameter picks the session only on opening; from then on it follows.
  const opened = useRef(false)

  useEffect(() => {
    const asked = sessionParam()
    if (asked === null) return

    if (!opened.current && asked && asked.toLowerCase() !== active.toLowerCase()) {
      const key = sessionKeyFor(state, asked)
      if (key !== undefined) {
        opened.current = true
        setState(s => reduceLoadSession(s, key, Date.now()))
        return
      }
      console.warn(`?session=${asked}: no such session`)
      burstEmojiNotif('❌')
    }
    opened.current = true
    if (asked !== active) writeSessionParam(active)
  }, [active])
}
