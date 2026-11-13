// @vitest-environment node
import { afterEach, beforeEach, expect, test } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { syncServer } from './main.js'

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
const post = async (path, body) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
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
