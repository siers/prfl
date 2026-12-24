import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cards } from '../src/programs/CardLattice.ts'

// Sync for perflab. A user is a Google account: signing in to Google hands the
// device a key, and every other request carries it (`Authorization: Bearer
// <key>`). What a key reads and writes is its user's space:
//
//   GET  /cards                 the joined cards
//   POST /cards                 joins the posted cards in, answers with the result
//   POST /backups               keeps a UI-state snapshot, the newest `keep`
//   GET  /backups               the snapshots, newest first: [{ time, bytes, replica?, device? }]
//   GET  /backups/:time         one snapshot, as posted
//   GET  /devices               who has been here: { [replica]: { name, userAgent, firstSeen, lastSeen } }
//   GET  /me                    the account: { name?, picture?, dev }
//   POST /signout               forgets the key it was sent with
//   GET  /drive/token           a fresh Drive access token: { access_token, expires_at }
//   GET  /drive/login?return=<app url>   signs in to Google, see below
//   GET  /drive/callback                 where Google sends the sign-in back
//
// Every route but the last two answers 401 without a key the server knows.
//
// A request's `X-Replica` header names the device sending it (see Clock.ts):
// it's entered in the devices, named after its user agent, and a backup it
// sends is kept under it.
//
// Signing in returns to the app with the key in the URL's fragment (`#key=`).
// The server keeps the Google account's refresh token, so the app reads Drive
// as that account, directly, with the short-lived tokens handed out here.
//
// A key minted for an app on localhost is a dev key: its space is the user's
// dev space, so a dev server syncs without touching the real cards, while it
// reads Drive as the same account.
//
// On disk, under the data directory:
//   keys.json                  { [sha256(key)]: { sub, dev? } }
//   users/<sub>/google.json    { sub, refreshToken, name?, picture? }
//   users/<sub>/               the space: cards.json, devices.json, backups/
//   users/<sub>/dev/           the dev space, the same files
// `sub` is Google's id of the account.
//
// Drive is set up by `<dataDir>/google-client.json`, a Google OAuth client of
// type "Web application":
//   { "client_id", "client_secret", "redirect_uri": "https://<host>/drive/callback",
//     "app_origins": ["https://<where the app is served>"] }
// Without it, signing in answers 404.

const MAX_BODY = 20 * 1024 * 1024
const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token'
// `openid` gets the account's id (`sub`), the user; `profile` its name and picture.
const DRIVE_SCOPE = 'openid profile https://www.googleapis.com/auth/drive.readonly'
const LOGIN_TTL = 10 * 60 * 1000
const SUB = /^[\w-]{1,255}$/

// Google's token endpoint: { ok, body } for the posted form.
async function googleToken(params) {
  const res = await fetch(GOOGLE_TOKEN, { method: 'POST', body: new URLSearchParams(params) })
  return { ok: res.ok, body: await res.json() }
}

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (e) {
    if (e.code === 'ENOENT') return {}
    throw e
  }
}

// Written aside and renamed over, so a crash never leaves half a file.
async function writeAtomic(path, text) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(`${path}.tmp`, text)
  await rename(`${path}.tmp`, path)
}

export function syncServer(dataDir, { keep = 50, now = Date.now, google = googleToken } = {}) {
  // One request at a time per space (and per file shared across spaces), so a
  // join never reads a stale file.
  const queues = new Map()
  const serial = (name, f) => {
    const next = (queues.get(name) || Promise.resolve()).then(f, f)
    queues.set(name, next.catch(() => {}))
    return next
  }

  const keysPath = join(dataDir, 'keys.json')
  const userDir = sub => join(dataDir, 'users', sub)
  const accountPath = sub => join(userDir(sub), 'google.json')
  const spaceOf = ({ sub, dev }) => dev ? join(userDir(sub), 'dev') : userDir(sub)

  // The user a key belongs to: { sub, dev? }, or undefined.
  async function userOf(key) {
    return key ? (await readJson(keysPath))[sha256(key)] : undefined
  }

  async function seen(space, replica, userAgent = '') {
    const path = join(space, 'devices.json')
    const devices = await readJson(path)
    const t = now()
    devices[replica] = { name: agentName(userAgent), userAgent, firstSeen: devices[replica]?.firstSeen ?? t, lastSeen: t }
    await writeAtomic(path, JSON.stringify(devices, null, 1))
  }

  // Named `<time>.json`, or `<time>-<replica>.json` when the device said who it is.
  async function backupFiles(space) {
    try {
      return (await readdir(join(space, 'backups')))
        .map(file => file.match(/^(\d+)(?:-([\w-]{1,64}))?\.json$/))
        .filter(m => m)
        .map(([file, time, replica]) => ({ file, time: Number(time), replica }))
        .sort((a, b) => b.time - a.time)
    } catch (e) {
      if (e.code === 'ENOENT') return []
      throw e
    }
  }

  async function googleClient() {
    try {
      return JSON.parse(await readFile(join(dataDir, 'google-client.json'), 'utf8'))
    } catch (e) {
      if (e.code === 'ENOENT') return undefined
      throw e
    }
  }

  // Sign-ins on their way through Google: state nonce → { returnTo, dev, expires }.
  const logins = new Map()

  // Only to an app origin: the key is handed to whatever URL this returns to.
  async function driveLogin(query) {
    const g = await googleClient()
    if (!g) return [404, { error: 'Drive is not set up' }]
    const returnTo = query.get('return') || ''
    if (!g.app_origins.includes(originOf(returnTo))) return [400, { error: 'return is not an app origin' }]
    for (const [n, l] of logins) if (l.expires < now()) logins.delete(n)
    const nonce = randomBytes(16).toString('hex')
    logins.set(nonce, { returnTo, dev: isLocal(returnTo), expires: now() + LOGIN_TTL })
    return redirect(`${GOOGLE_AUTH}?${new URLSearchParams({
      client_id: g.client_id, redirect_uri: g.redirect_uri, response_type: 'code',
      scope: DRIVE_SCOPE, access_type: 'offline', prompt: 'consent', state: nonce,
    })}`)
  }

  async function driveCallback(query) {
    const nonce = query.get('state') || ''
    const login = logins.get(nonce)
    logins.delete(nonce)
    if (!login || login.expires < now()) return [400, { error: 'sign-in expired, start again' }]
    const g = await googleClient()
    if (!g) return [404, { error: 'Drive is not set up' }]
    const denied = query.get('error')
    if (denied) return redirect(withFragment(login.returnTo, { signInError: denied }))

    const { ok, body } = await google({
      grant_type: 'authorization_code', code: query.get('code') || '',
      client_id: g.client_id, client_secret: g.client_secret, redirect_uri: g.redirect_uri,
    })
    if (!ok) return [502, { error: `Google: ${body.error}` }]
    const { sub, name, picture } = idTokenClaims(body.id_token)
    if (!SUB.test(sub || '')) return [502, { error: 'Google: no account id' }]

    await serial(`account ${sub}`, async () => {
      const stored = await readJson(accountPath(sub))
      await writeAtomic(accountPath(sub), JSON.stringify({
        sub,
        // Google sends a refresh token on consent; keep the old one if it didn't.
        refreshToken: body.refresh_token || stored.refreshToken,
        name: name ?? stored.name,
        picture: picture ?? stored.picture,
      }, null, 1))
    })
    const key = randomBytes(24).toString('base64url')
    await serial('keys', async () => {
      const keys = await readJson(keysPath)
      keys[sha256(key)] = login.dev ? { sub, dev: true } : { sub }
      await writeAtomic(keysPath, JSON.stringify(keys, null, 1))
    })
    return redirect(withFragment(login.returnTo, { key }))
  }

  // Routes taking a key: each is called with the key's user and their space.
  const routes = [
    ['GET', /^\/cards$/, async ({ space }) => [200, await readJson(join(space, 'cards.json'))]],

    ['POST', /^\/cards$/, async ({ space, body }) => {
      const theirs = JSON.parse(body)
      if (!isCards(theirs)) return [400, { error: 'expected { [key]: card }' }]
      const joined = cards.join(await readJson(join(space, 'cards.json')), theirs)
      await writeAtomic(join(space, 'cards.json'), JSON.stringify(joined))
      return [200, joined]
    }],

    ['POST', /^\/backups$/, async ({ space, body, replica }) => {
      JSON.parse(body)
      const files = await backupFiles(space)
      const time = Math.max(now(), (files[0]?.time ?? 0) + 1)
      await writeAtomic(join(space, 'backups', replica ? `${time}-${replica}.json` : `${time}.json`), body)
      await Promise.all(files.slice(keep - 1).map(({ file }) => rm(join(space, 'backups', file))))
      return [200, { time }]
    }],

    ['GET', /^\/backups$/, async ({ space }) => {
      const files = await backupFiles(space)
      const devices = await readJson(join(space, 'devices.json'))
      const sizes = await Promise.all(files.map(({ file }) => readFile(join(space, 'backups', file)).then(b => b.length)))
      return [200, files.map(({ time, replica }, i) => ({
        time, bytes: sizes[i],
        ...(replica && { replica, device: devices[replica]?.name }),
      }))]
    }],

    ['GET', /^\/backups\/(\d+)$/, async ({ space, params: [time] }) => {
      const found = (await backupFiles(space)).find(f => f.time === Number(time))
      if (!found) return [404, { error: 'no such backup' }]
      return [200, await readFile(join(space, 'backups', found.file), 'utf8')]
    }],

    ['GET', /^\/devices$/, async ({ space }) => [200, await readJson(join(space, 'devices.json'))]],

    ['GET', /^\/me$/, async ({ user }) => {
      const { name, picture } = await readJson(accountPath(user.sub))
      return [200, { name, picture, dev: !!user.dev }]
    }],

    ['POST', /^\/signout$/, async ({ key }) => serial('keys', async () => {
      const keys = await readJson(keysPath)
      delete keys[sha256(key)]
      await writeAtomic(keysPath, JSON.stringify(keys, null, 1))
      return [200, {}]
    })],

    ['GET', /^\/drive\/token$/, async ({ user }) => {
      const g = await googleClient()
      if (!g) return [404, { error: 'Drive is not set up' }]
      const { refreshToken } = await readJson(accountPath(user.sub))
      const { ok, body } = await google({
        grant_type: 'refresh_token', refresh_token: refreshToken,
        client_id: g.client_id, client_secret: g.client_secret,
      })
      // invalid_grant: the refresh token was revoked or lapsed; signing in again replaces it.
      if (!ok) return body.error === 'invalid_grant' ? [401, { error: 'sign in to Google again' }] : [502, { error: `Google: ${body.error}` }]
      return [200, { access_token: body.access_token, expires_at: now() + body.expires_in * 1000 }]
    }],
  ]

  return createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Replica, Authorization')
    const reply = (status, body, headers = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json', ...headers })
      res.end(typeof body === 'string' ? body : JSON.stringify(body))
    }

    if (req.method === 'OPTIONS') return res.writeHead(204).end()

    const url = new URL(req.url, 'http://x')
    const path = url.pathname
    const signingIn = req.method === 'GET' && { '/drive/login': driveLogin, '/drive/callback': driveCallback }[path]
    const route = routes.find(([method, re]) => method === req.method && re.test(path))
    if (!signingIn && !route) return reply(404, { error: 'not found' })
    const header = req.headers['x-replica']
    const replica = typeof header === 'string' && /^[\w-]{1,64}$/.test(header) ? header : undefined
    const key = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1]

    try {
      if (signingIn) return reply(...await signingIn(url.searchParams))
      const user = await userOf(key)
      if (!user) return reply(401, { error: 'sign in to Google' })
      const space = spaceOf(user)
      const params = path.match(route[1]).slice(1)
      const body = req.method === 'POST' ? await readBody(req) : ''
      reply(...await serial(space, async () => {
        if (replica) await seen(space, replica, req.headers['user-agent'])
        return route[2]({ user, space, key, body, params, replica, query: url.searchParams })
      }))
    } catch (e) {
      if (e instanceof SyntaxError) return reply(400, { error: 'invalid JSON' })
      if (e.status === 413) return reply(413, { error: 'too large' })
      console.error(e)
      reply(500, { error: 'internal' })
    }
  })
}

// Moves each client directory of the time before the user was a Google account
// (`<dataDir>/<client>/`, its google.json naming the account) under that
// account, its device keys into keys.json. A client never signed in, or whose
// account already has a directory, is left where it is.
export async function migrateClients(dataDir, log = console.log) {
  const entries = await readdir(dataDir, { withFileTypes: true }).catch(e => { if (e.code === 'ENOENT') return []; throw e })
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory() || entry.name === 'users') continue
    const from = join(dataDir, entry.name)
    const { keys = [], ...account } = await readJson(join(from, 'google.json'))
    if (!SUB.test(account.sub || '')) { log(`${entry.name}: never signed in, left as is`); continue }
    const to = join(dataDir, 'users', account.sub)
    if (await readdir(to).then(() => true, () => false)) { log(`${entry.name}: users/${account.sub} exists, left as is`); continue }
    await mkdir(join(dataDir, 'users'), { recursive: true })
    await rename(from, to)
    await writeAtomic(join(to, 'google.json'), JSON.stringify(account, null, 1))
    const all = await readJson(join(dataDir, 'keys.json'))
    for (const k of keys) all[k] = { sub: account.sub }
    await writeAtomic(join(dataDir, 'keys.json'), JSON.stringify(all, null, 1))
    log(`${entry.name}: moved to users/${account.sub}, with ${keys.length} keys`)
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', c => {
      size += c.length
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('too large'), { status: 413 }))
        req.destroy()
      }
      chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

// "iPhone Safari", "Mac Chrome": enough to tell one's devices apart.
export function agentName(userAgent) {
  const device = [[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Macintosh|Mac OS X/, 'Mac'], [/Windows/, 'Windows'], [/Linux/, 'Linux']]
    .find(([re]) => re.test(userAgent))?.[1]
  const browser = [[/EdgA?\/|EdgiOS/, 'Edge'], [/OPR\//, 'Opera'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']]
    .find(([re]) => re.test(userAgent))?.[1]
  return [device, browser].filter(Boolean).join(' ') || 'unknown'
}

const redirect = location => [302, '', { Location: location }]

// `url` with its fragment replaced by `fields`, form-encoded.
function withFragment(url, fields) {
  const u = new URL(url)
  u.hash = new URLSearchParams(fields).toString()
  return u.toString()
}

function originOf(url) {
  try {
    return new URL(url).origin
  } catch {
    return ''
  }
}

const sha256 = s => createHash('sha256').update(s).digest('hex')

// The claims in an ID token: the account's id (`sub`), name and picture.
// Unverified: it came straight from Google's token endpoint over TLS, not
// through the browser.
function idTokenClaims(idToken) {
  try {
    return JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString())
  } catch {
    return {}
  }
}

// An app served from this machine: a dev server.
function isLocal(url) {
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)
  } catch {
    return false
  }
}

const isObject = x => typeof x === 'object' && x !== null && !Array.isArray(x)
const isCards = x => isObject(x) && Object.values(x).every(isObject)

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dataDir = process.env.DATA_DIR || 'server/data'
  const port = Number(process.env.PORT || 3001)
  await migrateClients(dataDir)
  syncServer(dataDir).listen(port, '127.0.0.1', () => console.log(`listening on http://127.0.0.1:${port}, data in ${dataDir}`))
}
