import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { StrictMode, useState } from 'react'

vi.mock('./Burst.tsx', () => ({ burstEmojiNotif: () => {} }))

import { useSessionParam } from './SessionParam.ts'
import { type RState, currentStateVersion, reduceLoadSession, reduceOpenPicker } from './RandomizeState.ts'

const NOW = new Date(2026, 11, 22, 10, 30).getTime()
const deps = { hideDone: true, bpm: 60, now: NOW }

const start: RState = {
  version: currentStateVersion,
  session: { name: 'full', text: 'a' },
  sessions: { typing: { name: 'typing', text: 'b' }, 'session-20261222-1030': { created: NOW, text: 'c' } },
}

let state: RState
let setState: (f: (s: RState | undefined) => RState) => void

function Host({ initial }: { initial: RState }) {
  const [s, set] = useState<RState | undefined>(initial)
  state = s!
  setState = set
  useSessionParam(state, set)
  return null
}

function open(search: string, initial: RState = start) {
  window.history.replaceState(null, '', `/${search}`)
  render(<StrictMode><Host initial={initial} /></StrictMode>)
}

const seen = () => [state.session?.text, window.location.search]

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}) })
afterEach(() => { cleanup(); vi.restoreAllMocks(); window.history.replaceState(null, '', '/') })

test('the parameter opens its session, stashing the active one', () => {
  open('?session=typing')
  expect(seen()).toStrictEqual(['b', '?session=typing'])
  expect(Object.keys(state.sessions!).sort()).toStrictEqual(['full', 'session-20261222-1030'])
})

test('the parameter follows a switch, other parameters kept', () => {
  open('?x=1&session=full')
  expect(seen()).toStrictEqual(['a', '?x=1&session=full'])
  act(() => setState(s => reduceLoadSession(s, 'session-20261222-1030', NOW)))
  expect(seen()).toStrictEqual(['c', '?x=1&session=session-20261222-1030'])
})

test('the picker empties the parameter, picking a session fills it again', () => {
  open('?session=full')
  act(() => setState(s => reduceOpenPicker(s, deps)))
  expect(window.location.search).toBe('?session=')
  act(() => setState(s => reduceLoadSession(s, 'typing', NOW)))
  expect(seen()).toStrictEqual(['b', '?session=typing'])
})

test('the parameter matches a session ignoring case, then names it as stored', () => {
  open('?session=Typing')
  expect(seen()).toStrictEqual(['b', '?session=typing'])
})

test('naming the active session in another case keeps it', () => {
  open('?session=FULL')
  expect(seen()).toStrictEqual(['a', '?session=full'])
})

test('an unknown session leaves the active one, and the parameter names that', () => {
  open('?session=nope')
  expect(seen()).toStrictEqual(['a', '?session=full'])
})

test('an unnamed session never stashed has no key, so the parameter is empty', () => {
  open('?session=nope', { ...start, session: { text: 'new' } })
  expect(seen()).toStrictEqual(['new', '?session='])
})

test('without the parameter the URL is left alone', () => {
  open('')
  act(() => setState(s => reduceLoadSession(s, 'typing', NOW)))
  expect(seen()).toStrictEqual(['b', ''])
})
