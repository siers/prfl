// The sync server (server/main.js), and this device's sign-in there.
//
// The user is a Google account. Signing in leaves for Google through the
// server and comes back with a key, kept in localStorage; every request carries
// it. Without one, the device is signed out: its cards stay on it. A key minted
// on localhost reaches the account's dev space on the server, apart from the
// real cards.
export const SERVER = 'https://68-183-218-97.sslip.io'

const KEY = 'syncKey'
// Before the user was the account, the key lived here, minted for the client
// 'raitis' — which the server moved under its account. A dev server's old key
// would reach the real cards, so only the deployed app takes it over.
const LEGACY_KEY = 'gdriveKey'

function load(name: string): string {
  try {
    return localStorage.getItem(name) || ''
  } catch {
    return ''
  }
}

function store(name: string, value: string | undefined): void {
  try {
    if (value) localStorage.setItem(name, value)
    else localStorage.removeItem(name)
  } catch {
    /* storage blocked — the user just signs in again next time */
  }
}

const listeners = new Set<() => void>()

function setKey(key: string | undefined): void {
  store(KEY, key)
  listeners.forEach(f => f())
}

// The device's key, '' when signed out.
export function syncKey(): string {
  const key = load(KEY)
  if (key) return key
  const legacy = load(LEGACY_KEY)
  if (!legacy) return ''
  store(LEGACY_KEY, undefined)
  if (!import.meta.env.PROD) return ''
  store(KEY, legacy)
  return legacy
}

// Called whenever the key changes; returns the unsubscribe (as
// useSyncExternalStore takes it).
export function onKeyChange(f: () => void): () => void {
  listeners.add(f)
  return () => listeners.delete(f)
}

export type Profile = { name?: string; picture?: string; dev: boolean }

// A request to the server with the key. A 401 means the server doesn't know
// the key (signed out elsewhere) or Google's refresh token lapsed: the key is
// dropped, and the device is signed out.
export async function serverFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const key = syncKey()
  const res = await fetch(`${SERVER}/${path}`, { ...init, headers: { ...init.headers, ...(key && { Authorization: `Bearer ${key}` }) } })
  if (res.status === 401 && key && syncKey() === key) setKey(undefined)
  return res
}

// Leave for Google's sign-in, coming back to this very URL (`?load=` and all).
export function signIn(): void {
  const here = new URL(window.location.href)
  here.hash = ''
  window.location.href = `${SERVER}/drive/login?${new URLSearchParams({ return: here.toString() })}`
}

export async function signOut(): Promise<void> {
  await serverFetch('signout', { method: 'POST' }).catch(e => console.warn('sign-out not sent', e))
  setKey(undefined)
}

// Back from signing in, the URL's fragment carries the key (`#key=`), or why
// it failed (`#signInError=`). Keeps the key, clears the fragment, and returns
// the error, if any.
export function takeSignInFromUrl(): string | undefined {
  const fields = new URLSearchParams(window.location.hash.slice(1))
  const key = fields.get('key')
  const error = fields.get('signInError')
  if (!key && !error) return undefined
  if (key) setKey(key)
  try {
    const url = new URL(window.location.href)
    url.hash = ''
    window.history.replaceState(null, '', url.toString())
  } catch {
    /* history blocked — the key is kept regardless */
  }
  return error ? `Google sign-in failed: ${error}` : undefined
}
