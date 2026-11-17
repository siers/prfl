// @vitest-environment node
import { afterEach, beforeEach, expect, test } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { agentName, syncServer } from './main.js'

let dataDir, server, base, clock, googleCalls

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'perflab-sync-'))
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

const get = async path => {
  const res = await fetch(base + path)
  return [res.status, await res.json()]
}
const post = async (path, body, headers = {}) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body })
  return [res.status, await res.json()]
}

test('posted cards are joined with what is stored, and the join comes back', async () => {
  expect(await get('/me/cards')).toStrictEqual([200, {}])
  expect(await post('/me/cards', JSON.stringify({ a: { fsrs: 5 }, b: { fsrs: 1 } })))
    .toStrictEqual([200, { a: { fsrs: 5 }, b: { fsrs: 1 } }])
  expect(await post('/me/cards', JSON.stringify({ a: { fsrs: 3 }, c: {} })))
    .toStrictEqual([200, { a: { fsrs: 3 }, b: { fsrs: 1 }, c: {} }])
  expect(await get('/me/cards')).toStrictEqual([200, { a: { fsrs: 3 }, b: { fsrs: 1 }, c: {} }])
})

test('clients do not see each other\'s cards', async () => {
  await post('/me/cards', JSON.stringify({ a: { fsrs: 5 } }))
  expect(await get('/you/cards')).toStrictEqual([200, {}])
})

test('cards that are not an object of objects are refused', async () => {
  expect(await post('/me/cards', '[1]')).toStrictEqual([400, { error: 'expected { [key]: card }' }])
  expect(await post('/me/cards', '{"a": 1}')).toStrictEqual([400, { error: 'expected { [key]: card }' }])
  expect(await post('/me/cards', '{')).toStrictEqual([400, { error: 'invalid JSON' }])
})

test('backups keep the newest, listed newest first, each readable as posted', async () => {
  expect(await post('/me/backups', '{"n":1}')).toStrictEqual([200, { time: 1000 }])
  expect(await post('/me/backups', '{"n":2}')).toStrictEqual([200, { time: 1001 }])
  clock = 5000
  expect(await post('/me/backups', '{"n":3}')).toStrictEqual([200, { time: 5000 }])

  expect(await get('/me/backups')).toStrictEqual([200, [{ time: 5000, bytes: 7 }, { time: 1001, bytes: 7 }]])
  expect(await get('/me/backups/1001')).toStrictEqual([200, { n: 2 }])
  expect(await get('/me/backups/1000')).toStrictEqual([404, { error: 'no such backup' }])
})

test('a client id that could leave its directory matches no route', async () => {
  expect(await get('/../cards')).toStrictEqual([404, { error: 'not found' }])
  expect(await get('/a.b/cards')).toStrictEqual([404, { error: 'not found' }])
})

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'

test('a device sending its replica is entered in the devices, named after its user agent', async () => {
  await post('/me/cards', '{}', { 'X-Replica': 'aaaa', 'User-Agent': IPHONE })
  clock = 2000
  await post('/me/cards', '{}', { 'X-Replica': 'aaaa', 'User-Agent': IPHONE })
  await post('/me/cards', '{}', { 'X-Replica': 'bbbb', 'User-Agent': MAC_CHROME })
  await post('/me/cards', '{}')

  expect(await get('/me/devices')).toStrictEqual([200, {
    aaaa: { name: 'iPhone Safari', userAgent: IPHONE, firstSeen: 1000, lastSeen: 2000 },
    bbbb: { name: 'Mac Chrome', userAgent: MAC_CHROME, firstSeen: 2000, lastSeen: 2000 },
  }])
  expect(await get('/you/devices')).toStrictEqual([200, {}])
})

test('a backup is kept under the device that sent it', async () => {
  await post('/me/backups', '{"n":1}', { 'X-Replica': 'aaaa', 'User-Agent': IPHONE })
  await post('/me/backups', '{"n":2}')

  expect(await get('/me/backups')).toStrictEqual([200, [
    { time: 1001, bytes: 7 },
    { time: 1000, bytes: 7, replica: 'aaaa', device: 'iPhone Safari' },
  ]])
  expect(await get('/me/backups/1000')).toStrictEqual([200, { n: 1 }])
})

test('a replica that could leave its directory is ignored', async () => {
  await post('/me/backups', '{"n":1}', { 'X-Replica': '../x' })
  expect(await get('/me/backups')).toStrictEqual([200, [{ time: 1000, bytes: 7 }]])
  expect(await get('/me/devices')).toStrictEqual([200, {}])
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

// Google's token endpoint, as far as the Drive routes use it. A code names the
// account it signs in; the account 'revoked' has its refresh token refused.
const idToken = sub => `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.x`
async function fakeGoogle(params) {
  googleCalls.push(params)
  if (params.grant_type === 'authorization_code') {
    return { ok: true, body: { refresh_token: `refresh-${params.code}`, id_token: idToken(params.code) } }
  }
  if (params.refresh_token === 'refresh-revoked') return { ok: false, body: { error: 'invalid_grant' } }
  return { ok: true, body: { access_token: `access-${params.refresh_token}`, expires_in: 3600 } }
}

const APP = 'https://app.example/perflab/?load=Napkin'
const GOOGLE_CLIENT = {
  client_id: 'cid', client_secret: 'secret', redirect_uri: 'https://sync.example/drive/callback',
  app_origins: ['https://app.example'],
}
const setUpDrive = () => writeFile(join(dataDir, 'google-client.json'), JSON.stringify(GOOGLE_CLIENT))

const redirectOf = async (path, headers = {}) => {
  const res = await fetch(base + path, { redirect: 'manual', headers })
  return [res.status, res.headers.get('location') || await res.json()]
}

// Login, then Google's redirect back to the callback with `code` (the account):
// the URL the app is sent back to.
async function signIn(code, client = 'me') {
  const [, toGoogle] = await redirectOf(`/${client}/drive/login?return=${encodeURIComponent(APP)}`)
  const state = new URL(toGoogle).searchParams.get('state')
  return redirectOf(`/drive/callback?${new URLSearchParams({ code, state })}`)
}
const keyOf = location => new URLSearchParams(new URL(location).hash.slice(1)).get('driveKey')
const token = (key, client = 'me') => redirectOf(`/${client}/drive/token`, { Authorization: `Bearer ${key}` })

test('without google-client.json, Drive is not set up', async () => {
  expect(await redirectOf(`/me/drive/login?return=${encodeURIComponent(APP)}`)).toStrictEqual([404, { error: 'Drive is not set up' }])
  expect(await token('k')).toStrictEqual([401, { error: 'sign in to Google' }])
})

test('login sends to Google for offline Drive access', async () => {
  await setUpDrive()
  const [status, location] = await redirectOf(`/me/drive/login?return=${encodeURIComponent(APP)}`)
  const url = new URL(location)
  const state = url.searchParams.get('state')
  expect([status, url.origin + url.pathname, Object.fromEntries(url.searchParams)]).toStrictEqual([302, 'https://accounts.google.com/o/oauth2/v2/auth', {
    client_id: 'cid', redirect_uri: 'https://sync.example/drive/callback', response_type: 'code',
    scope: 'openid https://www.googleapis.com/auth/drive.readonly', access_type: 'offline', prompt: 'consent', state,
  }])
})

test('login only returns to an app origin', async () => {
  await setUpDrive()
  expect(await redirectOf(`/me/drive/login?return=${encodeURIComponent('https://evil.example/')}`))
    .toStrictEqual([400, { error: 'return is not an app origin' }])
  expect(await redirectOf('/me/drive/login')).toStrictEqual([400, { error: 'return is not an app origin' }])
})

test('signing in returns to the app with a key, which gets fresh access tokens', async () => {
  await setUpDrive()
  const [status, back] = await signIn('acct')
  const key = keyOf(back)
  expect([status, back]).toStrictEqual([302, `https://app.example/perflab/?load=Napkin#driveKey=${key}`])
  expect(googleCalls[0]).toStrictEqual({
    grant_type: 'authorization_code', code: 'acct', client_id: 'cid', client_secret: 'secret', redirect_uri: 'https://sync.example/drive/callback',
  })

  clock = 2000
  expect(await token(key)).toStrictEqual([200, { access_token: 'access-refresh-acct', expires_at: 2000 + 3600 * 1000 }])
  expect(googleCalls[1]).toStrictEqual({ grant_type: 'refresh_token', refresh_token: 'refresh-acct', client_id: 'cid', client_secret: 'secret' })
})

test('the key is stored hashed, beside the refresh token', async () => {
  await setUpDrive()
  const key = keyOf((await signIn('acct'))[1])
  const stored = JSON.parse(await readFile(join(dataDir, 'me', 'google.json'), 'utf8'))
  expect(stored).toStrictEqual({ sub: 'acct', refreshToken: 'refresh-acct', keys: [stored.keys[0]] })
  expect(stored.keys[0]).not.toBe(key)
})

test('a token takes a key of that client', async () => {
  await setUpDrive()
  const key = keyOf((await signIn('acct'))[1])
  expect(await token('wrong')).toStrictEqual([401, { error: 'sign in to Google' }])
  expect(await token(key, 'you')).toStrictEqual([401, { error: 'sign in to Google' }])
  expect(await redirectOf('/me/drive/token')).toStrictEqual([401, { error: 'sign in to Google' }])
})

test('each device signing in gets its own key, all of them working', async () => {
  await setUpDrive()
  const phone = keyOf((await signIn('acct'))[1])
  const laptop = keyOf((await signIn('acct'))[1])
  expect(phone).not.toBe(laptop)
  expect([(await token(phone))[0], (await token(laptop))[0]]).toStrictEqual([200, 200])
})

test('a client stays with the Google account it first signed in with', async () => {
  await setUpDrive()
  await signIn('acct')
  expect(await signIn('other')).toStrictEqual([403, { error: 'this client is signed in to another Google account' }])
})

test('a sign-in is used once, and expires', async () => {
  await setUpDrive()
  const [, toGoogle] = await redirectOf(`/me/drive/login?return=${encodeURIComponent(APP)}`)
  const state = new URL(toGoogle).searchParams.get('state')
  expect((await redirectOf(`/drive/callback?code=acct&state=${state}`))[0]).toBe(302)
  expect(await redirectOf(`/drive/callback?code=acct&state=${state}`)).toStrictEqual([400, { error: 'sign-in expired, start again' }])

  const [, again] = await redirectOf(`/me/drive/login?return=${encodeURIComponent(APP)}`)
  clock += 10 * 60 * 1000 + 1
  expect(await redirectOf(`/drive/callback?code=acct&state=${new URL(again).searchParams.get('state')}`))
    .toStrictEqual([400, { error: 'sign-in expired, start again' }])
})

test('declining at Google returns to the app with the error', async () => {
  await setUpDrive()
  const [, toGoogle] = await redirectOf(`/me/drive/login?return=${encodeURIComponent(APP)}`)
  const state = new URL(toGoogle).searchParams.get('state')
  expect(await redirectOf(`/drive/callback?error=access_denied&state=${state}`))
    .toStrictEqual([302, 'https://app.example/perflab/?load=Napkin#driveError=access_denied'])
})

test('a revoked refresh token asks to sign in again', async () => {
  await setUpDrive()
  const key = keyOf((await signIn('revoked'))[1])
  expect(await token(key)).toStrictEqual([401, { error: 'sign in to Google again' }])
})
