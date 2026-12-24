import { useEffect, useState, useSyncExternalStore } from 'react'
import { type Profile, onKeyChange, serverFetch, syncKey, takeSignInFromUrl } from '../lib/SyncServer.ts'

// Back from Google's sign-in, the key is taken from the URL as soon as the app
// loads, before anything reads it: why the sign-in failed, if it did.
export const signInError: string | undefined = takeSignInFromUrl()

// The device's key ('' when signed out), re-rendering when it changes.
export function useSyncKey(): string {
  return useSyncExternalStore(onKeyChange, syncKey)
}

// The profile is kept, so the profile button shows it offline too.
const PROFILE = 'syncProfile'

function cachedProfile(): Profile | undefined {
  try {
    return JSON.parse(localStorage.getItem(PROFILE) || 'null') || undefined
  } catch {
    return undefined
  }
}

function cacheProfile(p: Profile | undefined): void {
  try {
    if (p) localStorage.setItem(PROFILE, JSON.stringify(p))
    else localStorage.removeItem(PROFILE)
  } catch {
    /* storage blocked — fetched again next time */
  }
}

// The signed-in account, fetched again whenever the key changes; undefined
// when signed out, or not fetched yet on a first sign-in.
export function useProfile(): Profile | undefined {
  const key = useSyncKey()
  const [profile, setProfile] = useState(cachedProfile)
  useEffect(() => {
    if (!key) { cacheProfile(undefined); setProfile(undefined); return }
    let live = true
    serverFetch('me')
      .then(res => res.ok ? res.json() : undefined)
      .then((p: Profile | undefined) => { if (live && p) { cacheProfile(p); setProfile(p) } })
      .catch(e => console.warn('profile not fetched', e))
    return () => { live = false }
  }, [key])
  return key ? profile : undefined
}
