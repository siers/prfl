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
//   GET  /:client/backups        the snapshots, newest first: [{ time, bytes }]
//   GET  /:client/backups/:time  one snapshot, as posted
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

  async function readCards(client) {
    try {
      return JSON.parse(await readFile(join(dir(client), 'cards.json'), 'utf8'))
    } catch (e) {
      if (e.code === 'ENOENT') return {}
      throw e
    }
  }

  // Written aside and renamed over, so a crash never leaves half a file.
  async function writeAtomic(path, text) {
    await writeFile(`${path}.tmp`, text)
    await rename(`${path}.tmp`, path)
  }

  async function backupTimes(client) {
    try {
      return (await readdir(backupsDir(client)))
        .filter(f => /^\d+\.json$/.test(f))
        .map(f => Number(f.slice(0, -5)))
        .sort((a, b) => b - a)
    } catch (e) {
      if (e.code === 'ENOENT') return []
      throw e
    }
  }

  const routes = [
    ['GET', /^\/([\w-]{1,64})\/cards$/, async client => [200, await readCards(client)]],

    ['POST', /^\/([\w-]{1,64})\/cards$/, async (client, body) => {
      const theirs = JSON.parse(body)
      if (!isCards(theirs)) return [400, { error: 'expected { [key]: card }' }]
      const joined = cards.join(await readCards(client), theirs)
      await mkdir(dir(client), { recursive: true })
      await writeAtomic(join(dir(client), 'cards.json'), JSON.stringify(joined))
      return [200, joined]
    }],

    ['POST', /^\/([\w-]{1,64})\/backups$/, async (client, body) => {
      JSON.parse(body)
      const times = await backupTimes(client)
      const time = Math.max(now(), (times[0] ?? 0) + 1)
      await mkdir(backupsDir(client), { recursive: true })
      await writeAtomic(join(backupsDir(client), `${time}.json`), body)
      await Promise.all(times.slice(keep - 1).map(t => rm(join(backupsDir(client), `${t}.json`))))
      return [200, { time }]
    }],

    ['GET', /^\/([\w-]{1,64})\/backups$/, async client => {
      const times = await backupTimes(client)
      const sizes = await Promise.all(times.map(t => readFile(join(backupsDir(client), `${t}.json`)).then(b => b.length)))
      return [200, times.map((time, i) => ({ time, bytes: sizes[i] }))]
    }],

    ['GET', /^\/([\w-]{1,64})\/backups\/(\d+)$/, async (client, _, time) => {
      try {
        return [200, await readFile(join(backupsDir(client), `${time}.json`), 'utf8')]
      } catch (e) {
        if (e.code === 'ENOENT') return [404, { error: 'no such backup' }]
        throw e
      }
    }],
  ]

  return createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    const reply = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(typeof body === 'string' ? body : JSON.stringify(body))
    }

    if (req.method === 'OPTIONS') return res.writeHead(204).end()

    const path = new URL(req.url, 'http://x').pathname
    const route = routes.find(([method, re]) => method === req.method && re.test(path))
    if (!route) return reply(404, { error: 'not found' })
    const [client, ...params] = path.match(route[1]).slice(1)

    try {
      const body = req.method === 'POST' ? await readBody(req) : ''
      reply(...await serial(client, () => route[2](client, body, ...params)))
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

const isObject = x => typeof x === 'object' && x !== null && !Array.isArray(x)
const isCards = x => isObject(x) && Object.values(x).every(isObject)

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dataDir = process.env.DATA_DIR || 'server/data'
  const port = Number(process.env.PORT || 3001)
  syncServer(dataDir).listen(port, '127.0.0.1', () => console.log(`listening on http://127.0.0.1:${port}, data in ${dataDir}`))
}
