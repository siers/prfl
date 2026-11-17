// Minimal Google Drive REST client, reading as the signed-in Google account,
// or with an API key on a device that hasn't signed in.
//
// Signing in goes through the sync server (server/main.js): it keeps the
// account's refresh token and hands this device a key, and with the key hands
// out short-lived (1h) access tokens. Drive itself is called directly from here
// with those. Sign in once per device; no popup.
//
// Without a sign-in, or when the server can't give a token, an API key reads
// what is shared as "anyone with the link": VITE_GDRIVE_API_KEY at build time,
// or a localStorage override ('gdriveApiKey') set at runtime.
//
// Two calls cover the need:
//   * files.list  — enumerate a folder so the user can pick a file
//   * files.get?alt=media — download a file's raw text into the editor
//
// Signed in, files need not be shared publicly: anything the account can read works.

import { CLIENT, SERVER } from './SyncServer.ts'

const FILES_ENDPOINT = 'https://www.googleapis.com/drive/v3/files'
const TOKEN_KEY = 'gdriveToken'
const DEVICE_KEY = 'gdriveKey'
// Treat a token as expired a minute early, so it doesn't lapse mid-request.
const EXPIRY_SLACK_MS = 60_000

export type DriveFile = {
  id: string
  name: string
  mimeType: string
}

// Thrown by a Drive call when this device has neither a sign-in nor an API key.
export class NeedsSignIn extends Error {
  constructor(message = 'Sign in to Google to use Drive.') {
    super(message)
  }
}

function load(key: string): string {
  try {
    return localStorage.getItem(key) || ''
  } catch {
    return ''
  }
}

function store(key: string, value: string | undefined): void {
  try {
    if (value) localStorage.setItem(key, value)
    else localStorage.removeItem(key)
  } catch {
    /* storage blocked — the user just signs in again next time */
  }
}

type StoredToken = { token: string; expiresAt: number }

function readToken(now = Date.now()): string {
  try {
    const t: StoredToken = JSON.parse(load(TOKEN_KEY) || 'null')
    return t && t.expiresAt - EXPIRY_SLACK_MS > now ? t.token : ''
  } catch {
    return ''
  }
}

function apiKey(): string {
  return load('gdriveApiKey') || import.meta.env.VITE_GDRIVE_API_KEY || ''
}

// True when this device has signed in to Google.
export function isSignedIn(): boolean {
  return !!load(DEVICE_KEY)
}

// Leave for Google's sign-in, coming back to this very URL (`?load=` and all).
export function signIn(): void {
  const here = new URL(window.location.href)
  here.hash = ''
  window.location.href = `${SERVER}/${CLIENT}/drive/login?${new URLSearchParams({ return: here.toString() })}`
}

// Back from signing in, the URL's fragment carries the device key
// (`#driveKey=`), or why it failed (`#driveError=`). Keeps the key, clears the
// fragment, and returns the error, if any.
export function takeSignInFromUrl(): string | undefined {
  const fields = new URLSearchParams(window.location.hash.slice(1))
  const key = fields.get('driveKey')
  const error = fields.get('driveError')
  if (!key && !error) return undefined
  if (key) {
    store(DEVICE_KEY, key)
    store(TOKEN_KEY, undefined)
  }
  try {
    const url = new URL(window.location.href)
    url.hash = ''
    window.history.replaceState(null, '', url.toString())
  } catch {
    /* history blocked — the key is kept regardless */
  }
  return error ? `Google sign-in failed: ${error}` : undefined
}

// A fresh access token from the server, or why there is none. A 401 means the
// sign-in is gone (key unknown, or Google's refresh token lapsed), so the key is
// dropped and the device counts as not signed in.
async function serverToken(key: string): Promise<string | Error> {
  try {
    const res = await fetch(`${SERVER}/${CLIENT}/drive/token`, { headers: { Authorization: `Bearer ${key}` } })
    if (res.status === 401) {
      store(DEVICE_KEY, undefined)
      return new NeedsSignIn('Google sign-in expired; sign in again.')
    }
    if (!res.ok) return new Error(`Drive token failed (${res.status}): ${(await res.text().catch(() => '')).slice(0, 300)}`)
    const t: { access_token: string; expires_at: number } = await res.json()
    store(TOKEN_KEY, JSON.stringify({ token: t.access_token, expiresAt: t.expires_at } satisfies StoredToken))
    return t.access_token
  } catch (e) {
    return e instanceof Error ? e : new Error(String(e))
  }
}

type Credentials = { token: string } | { apiKey: string }

// The stored token, else a fresh one from the server, else the API key.
async function credentials(): Promise<Credentials> {
  const cached = readToken()
  if (cached) return { token: cached }
  const key = load(DEVICE_KEY)
  const fresh = key ? await serverToken(key) : new NeedsSignIn()
  if (typeof fresh === 'string') return { token: fresh }
  const fallback = apiKey()
  if (fallback) return { apiKey: fallback }
  throw fresh
}

// Accept either a bare folder ID or a pasted Drive URL
// (https://drive.google.com/drive/folders/<ID>?usp=...) and return the ID.
export function normalizeFolderId(input: string): string {
  const trimmed = input.trim()
  const fromUrl = trimmed.match(/\/folders\/([^/?#]+)/)
  if (fromUrl) return fromUrl[1]
  // Some URLs use ?id=<ID> instead of a /folders/ path segment.
  const fromQuery = trimmed.match(/[?&]id=([^&]+)/)
  if (fromQuery) return fromQuery[1]
  return trimmed
}

async function driveFetch(url: string): Promise<Response> {
  const creds = await credentials()
  const res = 'token' in creds
    ? await fetch(url, { headers: { Authorization: `Bearer ${creds.token}` } })
    : await fetch(`${url}${url.includes('?') ? '&' : '?'}${new URLSearchParams({ key: creds.apiKey })}`)
  // Expired early: forget it, so the next call fetches a fresh one.
  if (res.status === 401) store(TOKEN_KEY, undefined)
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Drive request failed (${res.status}): ${body.slice(0, 300)}`)
  }
  return res
}

// List the (non-folder) files in a folder, newest first. Folders are
// filtered out so the picker only shows loadable content.
export async function listFolder(folderIdOrUrl: string): Promise<DriveFile[]> {
  const folderId = normalizeFolderId(folderIdOrUrl)
  const params = new URLSearchParams({
    q: `'${folderId}' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'`,
    fields: 'files(id,name,mimeType)',
    orderBy: 'modifiedTime desc',
    pageSize: '100',
  })
  const res = await driveFetch(`${FILES_ENDPOINT}?${params}`)
  const data = (await res.json()) as { files?: DriveFile[] }
  return data.files || []
}

// Native Google Editors files (Docs/Sheets/Slides) have no binary content, so
// alt=media 403s on them — they must go through the export endpoint instead.
const GOOGLE_DOC = 'application/vnd.google-apps.document'

// Images no longer come from Drive — they live in a public GitHub repo served
// over Pages (keyless, CDN-backed). See lib/PrflAssets.ts for that listing.

// Download a file as text. Plain-text files (our .rngl / .rndl sources) download
// their raw bytes; a Google Doc is exported flattened to text/plain (newlines,
// no formatting). Pass the mimeType from the listing to pick the right path.
export async function fetchFileText(fileId: string, mimeType?: string): Promise<string> {
  const url = mimeType === GOOGLE_DOC
    ? `${FILES_ENDPOINT}/${fileId}/export?mimeType=text/plain`
    : `${FILES_ENDPOINT}/${fileId}?alt=media`
  const res = await driveFetch(url)
  const text = await res.text()
  // Google Docs export text/plain with CRLF (\r\n) line endings; normalize to
  // plain \n so downstream line-based parsing matches the raw .rngl/.rndl files.
  return mimeType === GOOGLE_DOC ? text.replace(/\r\n/g, '\n') : text
}

// Pick the file a `?load=<name>` URL parameter refers to. The query is matched
// case-insensitively as a substring of the file name, so `?load=Napkin` finds
// `Napkin.rndl` / `napkin notes` without having to spell out the extension.
// Ties are broken towards the shortest name — the least surprising match when
// one name is a prefix of another (`Napkin` over `Napkin (old)`).
export function findFileByName(files: DriveFile[], query: string): DriveFile | undefined {
  const needle = query.trim().toLowerCase()
  if (!needle) return undefined
  const matches = files.filter(f => f.name.toLowerCase().includes(needle))
  return matches.sort((a, b) => a.name.length - b.name.length)[0]
}
