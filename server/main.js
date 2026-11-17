import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cards } from '../src/programs/CardLattice.ts'

// Sync for perflab. Everything lives under a client id, in its own directory:
//
//   GET  /:client/cards          the joined cards
//   POST /:client/cards          joins the posted cards in, answers with the result
//   POST /:client/backups        keeps a UI-state snapshot, the newest `keep`
//   GET  /:client/backups        the snapshots, newest first: [{ time, bytes, replica?, device? }]
//   GET  /:client/backups/:time  one snapshot, as posted
//   GET  /:client/devices        who has been here: { [replica]: { name, userAgent, firstSeen, lastSeen } }
//   GET  /:client/drive/login?return=<app url>   signs in to Google, see below
//   GET  /drive/callback                         where Google sends the sign-in back
//   GET  /:client/drive/token    a fresh Drive access token: { access_token, expires_at }
//
// A request's `X-Replica` header names the device sending it (see Clock.ts):
// it's entered in the devices, named after its user agent, and a backup it
// sends is kept under it.
//
// No auth: whoever knows a client id can read and write it. Drive is the
// exception, since the client id ships in the app: signing in to Google
// hands the device a key (in the return URL's fragment, `#driveKey=`), and
// only a request carrying a key (`Authorization: Bearer <key>`) gets a token.
// The client keeps the Google account's refresh token, so the app reads Drive
// as that account, directly, with the short-lived tokens handed out here.
//
// Drive is set up by `<dataDir>/google-client.json`, a Google OAuth client of
// type "Web application":
//   { "client_id", "client_secret", "redirect_uri": "https://<host>/drive/callback",
//     "app_origins": ["https://<where the app is served>"] }
// Without it, the Drive routes answer 404.

const MAX_BODY = 20 * 1024 * 1024
const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token'
// `openid` gets the account's id (`sub`), to keep a client on one account.
const DRIVE_SCOPE = 'openid https://www.googleapis.com/auth/drive.readonly'
const LOGIN_TTL = 10 * 60 * 1000

// Google's token endpoint: { ok, body } for the posted form.
async function googleToken(params) {
  const res = await fetch(GOOGLE_TOKEN, { method: 'POST', body: new URLSearchParams(params) })
  return { ok: res.ok, body: await res.json() }
}

export function syncServer(dataDir, { keep = 50, now = Date.now, google = googleToken } = {}) {
  // One request at a time per client, so a join never reads a stale file.
  const queues = new Map()
  const serial = (client, f) => {
    const next = (queues.get(client) || Promise.resolve()).then(f, f)
    queues.set(client, next.catch(() => {}))
    return next
  }

  const dir = client => join(dataDir, client)
  const backupsDir = client => join(dir(client), 'backups')

  async function readJson(client, file) {
    try {
      return JSON.parse(await readFile(join(dir(client), file), 'utf8'))
    } catch (e) {
      if (e.code === 'ENOENT') return {}
      throw e
    }
  }

  async function seen(client, replica, userAgent = '') {
    const devices = await readJson(client, 'devices.json')
    const t = now()
    devices[replica] = { name: agentName(userAgent), userAgent, firstSeen: devices[replica]?.firstSeen ?? t, lastSeen: t }
    await mkdir(dir(client), { recursive: true })
    await writeAtomic(join(dir(client), 'devices.json'), JSON.stringify(devices, null, 1))
  }

  // Written aside and renamed over, so a crash never leaves half a file.
  async function writeAtomic(path, text) {
    await writeFile(`${path}.tmp`, text)
    await rename(`${path}.tmp`, path)
  }

  // Named `<time>.json`, or `<time>-<replica>.json` when the device said who it is.
  async function backupFiles(client) {
    try {
      return (await readdir(backupsDir(client)))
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

  // Sign-ins on their way through Google: state nonce → { client, returnTo, expires }.
  const logins = new Map()

  async function driveCallback(query) {
    const nonce = query.get('state') || ''
    const login = logins.get(nonce)
    logins.delete(nonce)
    if (!login || login.expires < now()) return [400, { error: 'sign-in expired, start again' }]
    const g = await googleClient()
    if (!g) return [404, { error: 'Drive is not set up' }]
    const denied = query.get('error')
    if (denied) return redirect(withFragment(login.returnTo, { driveError: denied }))

    const { ok, body } = await google({
      grant_type: 'authorization_code', code: query.get('code') || '',
      client_id: g.client_id, client_secret: g.client_secret, redirect_uri: g.redirect_uri,
    })
    if (!ok) return [502, { error: `Google: ${body.error}` }]
    const sub = idTokenSub(body.id_token)

    return serial(login.client, async () => {
      const stored = await readJson(login.client, 'google.json')
      if (stored.sub && stored.sub !== sub) return [403, { error: 'this client is signed in to another Google account' }]
      const key = randomBytes(24).toString('base64url')
      const record = {
        sub,
        // Google sends a refresh token on consent; keep the old one if it didn't.
        refreshToken: body.refresh_token || stored.refreshToken,
        keys: [...(stored.keys || []), sha256(key)],
      }
      await mkdir(dir(login.client), { recursive: true })
      await writeAtomic(join(dir(login.client), 'google.json'), JSON.stringify(record, null, 1))
      return redirect(withFragment(login.returnTo, { driveKey: key }))
    })
  }

  const routes = [
    ['GET', /^\/([\w-]{1,64})\/cards$/, async ({ client }) => [200, await readJson(client, 'cards.json')]],

    ['POST', /^\/([\w-]{1,64})\/cards$/, async ({ client, body }) => {
      const theirs = JSON.parse(body)
      if (!isCards(theirs)) return [400, { error: 'expected { [key]: card }' }]
      const joined = cards.join(await readJson(client, 'cards.json'), theirs)
      await mkdir(dir(client), { recursive: true })
      await writeAtomic(join(dir(client), 'cards.json'), JSON.stringify(joined))
      return [200, joined]
    }],

    ['POST', /^\/([\w-]{1,64})\/backups$/, async ({ client, body, replica }) => {
      JSON.parse(body)
      const files = await backupFiles(client)
      const time = Math.max(now(), (files[0]?.time ?? 0) + 1)
      await mkdir(backupsDir(client), { recursive: true })
      await writeAtomic(join(backupsDir(client), replica ? `${time}-${replica}.json` : `${time}.json`), body)
      await Promise.all(files.slice(keep - 1).map(({ file }) => rm(join(backupsDir(client), file))))
      return [200, { time }]
    }],

    ['GET', /^\/([\w-]{1,64})\/backups$/, async ({ client }) => {
      const files = await backupFiles(client)
      const devices = await readJson(client, 'devices.json')
      const sizes = await Promise.all(files.map(({ file }) => readFile(join(backupsDir(client), file)).then(b => b.length)))
      return [200, files.map(({ time, replica }, i) => ({
        time, bytes: sizes[i],
        ...(replica && { replica, device: devices[replica]?.name }),
      }))]
    }],

    ['GET', /^\/([\w-]{1,64})\/backups\/(\d+)$/, async ({ client, params: [time] }) => {
      const found = (await backupFiles(client)).find(f => f.time === Number(time))
      if (!found) return [404, { error: 'no such backup' }]
      return [200, await readFile(join(backupsDir(client), found.file), 'utf8')]
    }],

    ['GET', /^\/([\w-]{1,64})\/devices$/, async ({ client }) => [200, await readJson(client, 'devices.json')]],

    // Only to an app origin: the key is handed to whatever URL this returns to.
    ['GET', /^\/([\w-]{1,64})\/drive\/login$/, async ({ client, query }) => {
      const g = await googleClient()
      if (!g) return [404, { error: 'Drive is not set up' }]
      const returnTo = query.get('return') || ''
      if (!g.app_origins.includes(originOf(returnTo))) return [400, { error: 'return is not an app origin' }]
      for (const [n, l] of logins) if (l.expires < now()) logins.delete(n)
      const nonce = randomBytes(16).toString('hex')
      logins.set(nonce, { client, returnTo, expires: now() + LOGIN_TTL })
      return redirect(`${GOOGLE_AUTH}?${new URLSearchParams({
        client_id: g.client_id, redirect_uri: g.redirect_uri, response_type: 'code',
        scope: DRIVE_SCOPE, access_type: 'offline', prompt: 'consent', state: nonce,
      })}`)
    }],

    ['GET', /^\/([\w-]{1,64})\/drive\/token$/, async ({ client, auth }) => {
      const stored = await readJson(client, 'google.json')
      if (!auth || !stored.keys?.includes(sha256(auth))) return [401, { error: 'sign in to Google' }]
      const g = await googleClient()
      if (!g) return [404, { error: 'Drive is not set up' }]
      const { ok, body } = await google({
        grant_type: 'refresh_token', refresh_token: stored.refreshToken,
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
    if (req.method === 'GET' && path === '/drive/callback') {
      try {
        return reply(...await driveCallback(url.searchParams))
      } catch (e) {
        console.error(e)
        return reply(500, { error: 'internal' })
      }
    }
    const route = routes.find(([method, re]) => method === req.method && re.test(path))
    if (!route) return reply(404, { error: 'not found' })
    const [client, ...params] = path.match(route[1]).slice(1)
    const header = req.headers['x-replica']
    const replica = typeof header === 'string' && /^[\w-]{1,64}$/.test(header) ? header : undefined
    const auth = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1]

    try {
      const body = req.method === 'POST' ? await readBody(req) : ''
      reply(...await serial(client, async () => {
        if (replica) await seen(client, replica, req.headers['user-agent'])
        return route[2]({ client, body, params, replica, query: url.searchParams, auth })
      }))
    } catch (e) {
      if (e instanceof SyntaxError) return reply(400, { error: 'invalid JSON' })
      if (e.status === 413) return reply(413, { error: 'too large' })
      console.error(e)
      reply(500, { error: 'internal' })
    }
  })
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

// The account id in an ID token. Unverified: it came straight from Google's
// token endpoint over TLS, not through the browser.
function idTokenSub(idToken) {
  try {
    return JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString()).sub
  } catch {
    return undefined
  }
}

const isObject = x => typeof x === 'object' && x !== null && !Array.isArray(x)
const isCards = x => isObject(x) && Object.values(x).every(isObject)

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dataDir = process.env.DATA_DIR || 'server/data'
  const port = Number(process.env.PORT || 3001)
  syncServer(dataDir).listen(port, '127.0.0.1', () => console.log(`listening on http://127.0.0.1:${port}, data in ${dataDir}`))
}
