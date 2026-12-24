// @vitest-environment node
import { afterEach, beforeEach, expect, test } from 'vitest'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { agentName, migrateClients, syncServer } from './main.js'

let dataDir, server, base, clock, googleCalls

const GOOGLE_CLIENT = {
  client_id: 'cid', client_secret: 'secret', redirect_uri: 'https://sync.example/drive/callback',
  app_origins: ['https://app.example', 'http://localhost:5173'],
}

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'perflab-sync-'))
  await writeFile(join(dataDir, 'google-client.json'), JSON.stringify(GOOGLE_CLIENT))
  clock = 1000
  googleCalls = []
  server = syncServer(dataDir, { keep: 2, now: () => clock, google: fakeGoogle })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${server.address().port}`
})

afterEach(async () => {
  await new Promise(resolve => server.close(resolve))
  await rm(dataDir, { recursive: true })
})

// Google's token endpoint, as far as the server uses it. A code names the
// account it signs in; the account 'revoked' has its refresh token refused.
const idToken = claims => `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x`
async function fakeGoogle(params) {
  googleCalls.push(params)
  if (params.grant_type === 'authorization_code') {
    const sub = params.code
    return { ok: true, body: { refresh_token: `refresh-${sub}`, id_token: idToken({ sub, name: `Name ${sub}`, picture: `https://pic.example/${sub}` }) } }
  }
  if (params.refresh_token === 'refresh-revoked') return { ok: false, body: { error: 'invalid_grant' } }
  return { ok: true, body: { access_token: `access-${params.refresh_token}`, expires_in: 3600 } }
}

const APP = 'https://app.example/perflab/?load=Napkin'
const DEV_APP = 'http://localhost:5173/?load=Napkin'

const call = async (method, path, { key, body, headers = {} } = {}) => {
  const res = await fetch(base + path, {
    method, body, redirect: 'manual',
    headers: { 'Content-Type': 'application/json', ...(key && { Authorization: `Bearer ${key}` }), ...headers },
  })
  return [res.status, res.headers.get('location') || await res.json()]
}
const get = (path, key, headers) => call('GET', path, { key, headers })
const post = (path, key, body, headers) => call('POST', path, { key, body, headers })

const loginState = location => new URL(location).searchParams.get('state')

// Login, then Google's redirect back to the callback with `code` (the account):
// the URL the app is sent back to.
async function signIn(code, app = APP) {
  const [, toGoogle] = await get(`/drive/login?return=${encodeURIComponent(app)}`)
  return get(`/drive/callback?${new URLSearchParams({ code, state: loginState(toGoogle) })}`)
}
const keyOf = location => new URLSearchParams(new URL(location).hash.slice(1)).get('key')
const keyFor = async (code, app) => keyOf((await signIn(code, app))[1])

test('without a key the server knows, every route but signing in answers 401', async () => {
  const no = [401, { error: 'sign in to Google' }]
  expect([
    await get('/cards'), await post('/cards', undefined, '{}'), await post('/backups', undefined, '{}'),
    await get('/backups'), await get('/backups/1'), await get('/devices'), await get('/me'),
    await post('/signout'), await get('/drive/token'), await get('/cards', 'unknown'),
  ]).toStrictEqual(Array(10).fill(no))
})

test('posted cards are joined with what is stored, and the join comes back', async () => {
  const key = await keyFor('acct')
  expect(await get('/cards', key)).toStrictEqual([200, {}])
  expect(await post('/cards', key, JSON.stringify({ a: { fsrs: 5 }, b: { fsrs: 1 } })))
    .toStrictEqual([200, { a: { fsrs: 5 }, b: { fsrs: 1 } }])
  expect(await post('/cards', key, JSON.stringify({ a: { fsrs: 3 }, c: {} })))
    .toStrictEqual([200, { a: { fsrs: 3 }, b: { fsrs: 1 }, c: {} }])
  expect(await get('/cards', key)).toStrictEqual([200, { a: { fsrs: 3 }, b: { fsrs: 1 }, c: {} }])
})

test('the devices of one account share its cards, other accounts do not see them', async () => {
  const phone = await keyFor('acct')
  const laptop = await keyFor('acct')
  const other = await keyFor('other')
  await post('/cards', phone, JSON.stringify({ a: { fsrs: 5 } }))
  expect([await get('/cards', laptop), await get('/cards', other)]).toStrictEqual([[200, { a: { fsrs: 5 } }], [200, {}]])
})

test('a key minted for a localhost app has the account\'s dev space', async () => {
  const prod = await keyFor('acct')
  const dev = await keyFor('acct', DEV_APP)
  await post('/cards', prod, JSON.stringify({ a: { fsrs: 5 } }))
  await post('/cards', dev, JSON.stringify({ b: { fsrs: 1 } }))
  expect([await get('/cards', prod), await get('/cards', dev), await get('/me', dev)]).toStrictEqual([
    [200, { a: { fsrs: 5 } }],
    [200, { b: { fsrs: 1 } }],
    [200, { name: 'Name acct', picture: 'https://pic.example/acct', dev: true }],
  ])
  expect((await readdir(join(dataDir, 'users', 'acct'))).sort()).toStrictEqual(['cards.json', 'dev', 'google.json'])
})

test('cards that are not an object of objects are refused', async () => {
  const key = await keyFor('acct')
  expect(await post('/cards', key, '[1]')).toStrictEqual([400, { error: 'expected { [key]: card }' }])
  expect(await post('/cards', key, '{"a": 1}')).toStrictEqual([400, { error: 'expected { [key]: card }' }])
  expect(await post('/cards', key, '{')).toStrictEqual([400, { error: 'invalid JSON' }])
})

test('backups keep the newest, listed newest first, each readable as posted', async () => {
  const key = await keyFor('acct')
  expect(await post('/backups', key, '{"n":1}')).toStrictEqual([200, { time: 1000 }])
  expect(await post('/backups', key, '{"n":2}')).toStrictEqual([200, { time: 1001 }])
  clock = 5000
  expect(await post('/backups', key, '{"n":3}')).toStrictEqual([200, { time: 5000 }])

  expect(await get('/backups', key)).toStrictEqual([200, [{ time: 5000, bytes: 7 }, { time: 1001, bytes: 7 }]])
  expect(await get('/backups/1001', key)).toStrictEqual([200, { n: 2 }])
  expect(await get('/backups/1000', key)).toStrictEqual([404, { error: 'no such backup' }])
})

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'

test('a device sending its replica is entered in the devices, named after its user agent', async () => {
  const key = await keyFor('acct')
  const other = await keyFor('other')
  await post('/cards', key, '{}', { 'X-Replica': 'aaaa', 'User-Agent': IPHONE })
  clock = 2000
  await post('/cards', key, '{}', { 'X-Replica': 'aaaa', 'User-Agent': IPHONE })
  await post('/cards', key, '{}', { 'X-Replica': 'bbbb', 'User-Agent': MAC_CHROME })
  await post('/cards', key, '{}')

  expect(await get('/devices', key)).toStrictEqual([200, {
    aaaa: { name: 'iPhone Safari', userAgent: IPHONE, firstSeen: 1000, lastSeen: 2000 },
    bbbb: { name: 'Mac Chrome', userAgent: MAC_CHROME, firstSeen: 2000, lastSeen: 2000 },
  }])
  expect(await get('/devices', other)).toStrictEqual([200, {}])
})

test('a backup is kept under the device that sent it', async () => {
  const key = await keyFor('acct')
  await post('/backups', key, '{"n":1}', { 'X-Replica': 'aaaa', 'User-Agent': IPHONE })
  await post('/backups', key, '{"n":2}')

  expect(await get('/backups', key)).toStrictEqual([200, [
    { time: 1001, bytes: 7 },
    { time: 1000, bytes: 7, replica: 'aaaa', device: 'iPhone Safari' },
  ]])
  expect(await get('/backups/1000', key)).toStrictEqual([200, { n: 1 }])
})

test('a replica that could leave its directory is ignored', async () => {
  const key = await keyFor('acct')
  await post('/backups', key, '{"n":1}', { 'X-Replica': '../x' })
  expect(await get('/backups', key)).toStrictEqual([200, [{ time: 1000, bytes: 7 }]])
  expect(await get('/devices', key)).toStrictEqual([200, {}])
})

test('agent names', () => {
  expect([
    IPHONE,
    MAC_CHROME,
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/142.0 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:145.0) Gecko/20100101 Firefox/145.0',
    'curl/8.7.1',
  ].map(agentName)).toStrictEqual(['iPhone Safari', 'Mac Chrome', 'iPhone Chrome', 'Android Chrome', 'Mac Firefox', 'unknown'])
})

test('without google-client.json, signing in is not set up', async () => {
  await rm(join(dataDir, 'google-client.json'))
  expect(await get(`/drive/login?return=${encodeURIComponent(APP)}`)).toStrictEqual([404, { error: 'Drive is not set up' }])
})

test('login sends to Google for the account and offline Drive access', async () => {
  const [status, location] = await get(`/drive/login?return=${encodeURIComponent(APP)}`)
  const url = new URL(location)
  expect([status, url.origin + url.pathname, Object.fromEntries(url.searchParams)]).toStrictEqual([302, 'https://accounts.google.com/o/oauth2/v2/auth', {
    client_id: 'cid', redirect_uri: 'https://sync.example/drive/callback', response_type: 'code',
    scope: 'openid profile https://www.googleapis.com/auth/drive.readonly', access_type: 'offline', prompt: 'consent', state: loginState(location),
  }])
})

test('login only returns to an app origin', async () => {
  expect(await get(`/drive/login?return=${encodeURIComponent('https://evil.example/')}`))
    .toStrictEqual([400, { error: 'return is not an app origin' }])
  expect(await get('/drive/login')).toStrictEqual([400, { error: 'return is not an app origin' }])
})

test('signing in returns to the app with a key, which gets fresh access tokens', async () => {
  const [status, back] = await signIn('acct')
  const key = keyOf(back)
  expect([status, back]).toStrictEqual([302, `https://app.example/perflab/?load=Napkin#key=${key}`])
  expect(googleCalls[0]).toStrictEqual({
    grant_type: 'authorization_code', code: 'acct', client_id: 'cid', client_secret: 'secret', redirect_uri: 'https://sync.example/drive/callback',
  })

  clock = 2000
  expect(await get('/drive/token', key)).toStrictEqual([200, { access_token: 'access-refresh-acct', expires_at: 2000 + 3600 * 1000 }])
  expect(googleCalls[1]).toStrictEqual({ grant_type: 'refresh_token', refresh_token: 'refresh-acct', client_id: 'cid', client_secret: 'secret' })
})

test('the account keeps its refresh token, name and picture; keys are stored hashed', async () => {
  const key = await keyFor('acct')
  const dev = await keyFor('acct', DEV_APP)
  const account = JSON.parse(await readFile(join(dataDir, 'users', 'acct', 'google.json'), 'utf8'))
  const keys = JSON.parse(await readFile(join(dataDir, 'keys.json'), 'utf8'))
  expect(account).toStrictEqual({ sub: 'acct', refreshToken: 'refresh-acct', name: 'Name acct', picture: 'https://pic.example/acct' })
  expect(Object.values(keys)).toStrictEqual([{ sub: 'acct' }, { sub: 'acct', dev: true }])
  expect(Object.keys(keys).some(k => k === key || k === dev)).toBe(false)
})

test('the account is the user', async () => {
  const key = await keyFor('acct')
  expect(await get('/me', key)).toStrictEqual([200, { name: 'Name acct', picture: 'https://pic.example/acct', dev: false }])
})

test('signing out forgets that key only', async () => {
  const phone = await keyFor('acct')
  const laptop = await keyFor('acct')
  expect(await post('/signout', phone)).toStrictEqual([200, {}])
  expect([await get('/cards', phone), await get('/cards', laptop)]).toStrictEqual([[401, { error: 'sign in to Google' }], [200, {}]])
})

test('an account id that could leave its directory is refused', async () => {
  expect(await signIn('../x')).toStrictEqual([502, { error: 'Google: no account id' }])
})

test('a sign-in is used once, and expires', async () => {
  const [, toGoogle] = await get(`/drive/login?return=${encodeURIComponent(APP)}`)
  expect((await get(`/drive/callback?code=acct&state=${loginState(toGoogle)}`))[0]).toBe(302)
  expect(await get(`/drive/callback?code=acct&state=${loginState(toGoogle)}`)).toStrictEqual([400, { error: 'sign-in expired, start again' }])

  const [, again] = await get(`/drive/login?return=${encodeURIComponent(APP)}`)
  clock += 10 * 60 * 1000 + 1
  expect(await get(`/drive/callback?code=acct&state=${loginState(again)}`)).toStrictEqual([400, { error: 'sign-in expired, start again' }])
})

test('declining at Google returns to the app with the error', async () => {
  const [, toGoogle] = await get(`/drive/login?return=${encodeURIComponent(APP)}`)
  expect(await get(`/drive/callback?error=access_denied&state=${loginState(toGoogle)}`))
    .toStrictEqual([302, 'https://app.example/perflab/?load=Napkin#signInError=access_denied'])
})

test('a revoked refresh token asks to sign in again', async () => {
  const key = await keyFor('revoked')
  expect(await get('/drive/token', key)).toStrictEqual([401, { error: 'sign in to Google again' }])
})

test('a client from before is moved under its account, its keys still working', async () => {
  const write = async (path, value) => {
    await mkdir(join(dataDir, path, '..'), { recursive: true })
    await writeFile(join(dataDir, path), JSON.stringify(value))
  }
  const { createHash } = await import('node:crypto')
  const hash = s => createHash('sha256').update(s).digest('hex')
  await write('raitis/google.json', { sub: 'acct', refreshToken: 'refresh-acct', keys: [hash('old-key')] })
  await write('raitis/cards.json', { a: { fsrs: 5 } })
  await write('anon/cards.json', {})
  await write('taken/google.json', { sub: 'other', keys: [] })
  await write('users/other/google.json', { sub: 'other' })
  const log = []

  await migrateClients(dataDir, line => log.push(line))

  expect(log).toStrictEqual([
    'anon: never signed in, left as is',
    'raitis: moved to users/acct, with 1 keys',
    'taken: users/other exists, left as is',
  ])
  expect((await readdir(dataDir)).sort()).toStrictEqual(['anon', 'google-client.json', 'keys.json', 'taken', 'users'])
  expect(JSON.parse(await readFile(join(dataDir, 'users', 'acct', 'google.json'), 'utf8'))).toStrictEqual({ sub: 'acct', refreshToken: 'refresh-acct' })
  expect([await get('/cards', 'old-key'), await get('/me', 'old-key')]).toStrictEqual([
    [200, { a: { fsrs: 5 } }],
    [200, { dev: false }],
  ])
})
