// @vitest-environment node
import { afterEach, beforeEach, expect, test } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { agentName, syncServer } from './main.js'

let dataDir, server, base, clock

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'perflab-sync-'))
  clock = 1000
  server = syncServer(dataDir, { keep: 2, now: () => clock })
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
