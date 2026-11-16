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
//
// A request's `X-Replica` header names the device sending it (see Clock.ts):
// it's entered in the devices, named after its user agent, and a backup it
// sends is kept under it.
//
// No auth: whoever knows a client id can read and write it.

const MAX_BODY = 20 * 1024 * 1024

export function syncServer(dataDir, { keep = 50, now = Date.now } = {}) {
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
  ]

  return createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Replica')
    const reply = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(typeof body === 'string' ? body : JSON.stringify(body))
    }

    if (req.method === 'OPTIONS') return res.writeHead(204).end()

    const path = new URL(req.url, 'http://x').pathname
    const route = routes.find(([method, re]) => method === req.method && re.test(path))
    if (!route) return reply(404, { error: 'not found' })
    const [client, ...params] = path.match(route[1]).slice(1)
    const header = req.headers['x-replica']
    const replica = typeof header === 'string' && /^[\w-]{1,64}$/.test(header) ? header : undefined

    try {
      const body = req.method === 'POST' ? await readBody(req) : ''
      reply(...await serial(client, async () => {
        if (replica) await seen(client, replica, req.headers['user-agent'])
        return route[2]({ client, body, params, replica })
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

const isObject = x => typeof x === 'object' && x !== null && !Array.isArray(x)
const isCards = x => isObject(x) && Object.values(x).every(isObject)

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dataDir = process.env.DATA_DIR || 'server/data'
  const port = Number(process.env.PORT || 3001)
  syncServer(dataDir).listen(port, '127.0.0.1', () => console.log(`listening on http://127.0.0.1:${port}, data in ${dataDir}`))
}
