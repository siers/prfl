// Minimal Google Drive REST client, reading as the signed-in Google account.
//
// Signing in goes through the sync server (SyncServer.ts): it keeps the
// account's refresh token and, for this device's key, hands out short-lived
// (1h) access tokens. Drive itself is called directly from here with those.
// Signed out, Drive can't be read at all.
//
// Two calls cover the need:
//   * files.list  — enumerate a folder so the user can pick a file
//   * files.get?alt=media — download a file's raw text into the editor
//
// Files need not be shared publicly: anything the account can read works.

import { serverFetch, syncKey } from './SyncServer.ts'

const FILES_ENDPOINT = 'https://www.googleapis.com/drive/v3/files'
const TOKEN_KEY = 'gdriveToken'
// Treat a token as expired a minute early, so it doesn't lapse mid-request.
const EXPIRY_SLACK_MS = 60_000

export type DriveFile = {
  id: string
  name: string
  mimeType: string
}

// Thrown by a Drive call when this device isn't signed in.
export class NeedsSignIn extends Error {
  constructor(message = 'Sign in to Google to use Drive.') {
    super(message)
  }
}

// The access token cached for the device key it was minted with: a sign-in
// as someone else doesn't read Drive with the last one's.
type StoredToken = { token: string; expiresAt: number; key: string }

function readToken(key: string, now = Date.now()): string {
  try {
    const t: StoredToken = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null')
    return t && t.key === key && t.expiresAt - EXPIRY_SLACK_MS > now ? t.token : ''
  } catch {
    return ''
  }
}

function storeToken(t: StoredToken | undefined): void {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, JSON.stringify(t))
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* storage blocked — a fresh token is fetched each time */
  }
}

// A fresh access token from the server. A 401 there signs the device out
// (see serverFetch).
async function serverToken(key: string): Promise<string> {
  const res = await serverFetch('drive/token')
  if (res.status === 401) throw new NeedsSignIn('Google sign-in expired; sign in again.')
  if (!res.ok) throw new Error(`Drive token failed (${res.status}): ${(await res.text().catch(() => '')).slice(0, 300)}`)
  const t: { access_token: string; expires_at: number } = await res.json()
  storeToken({ token: t.access_token, expiresAt: t.expires_at, key })
  return t.access_token
}

// The cached token, else a fresh one from the server.
async function accessToken(): Promise<string> {
  const key = syncKey()
  if (!key) throw new NeedsSignIn()
  return readToken(key) || serverToken(key)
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
  const res = await fetch(url, { headers: { Authorization: `Bearer ${await accessToken()}` } })
  // Expired early: forget it, so the next call fetches a fresh one.
  if (res.status === 401) storeToken(undefined)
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
