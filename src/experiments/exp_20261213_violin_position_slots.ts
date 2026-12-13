// Violin positions per major key, ordered as ranges.
//
// A position is a letter frame: position p puts finger 1 on the p-th letter above each
// open string, whatever accidental the key gives that letter (p0 is the open string's
// letter, p1 is 1st position).
//
// ranges (default): every frame as (low, high), the lowest finger 1 and the highest
//   finger 4 over the strings, in semitones above the open string, sorted by (low, high).
// nearest-c: the ranges, each next to the C major position whose (low, high) is closest
//   (|low difference| + |high difference|; ties show both).
// by-c: the other way round, every key:position under each (C position, distance); a tied
//   group is listed under both positions.
// by-c-pos: by-c without the distance, one row per C position; the tied groups, shared
//   with the neighbouring C position, come after a |.
//   npx tsx src/experiments/exp_20261213_violin_position_slots.ts
//   npx tsx src/experiments/exp_20261213_violin_position_slots.ts nearest-c
//   npx tsx src/experiments/exp_20261213_violin_position_slots.ts by-c
//   npx tsx src/experiments/exp_20261213_violin_position_slots.ts by-c-pos
import { stringNames, strings3 } from '../lib/ToneLibViolin'
import { firstFingerPlaced } from '../lib/ToneLibViolinFingerizator'
import { findMajor, Key, parseNote, rename, semi } from '../lib/ToneLib'

// tsx runs this under node, which the app's tsconfig has no types for
declare const process: { argv: string[] }

const which = process.argv[2] ?? 'ranges'

const key = (tonic: string): Key => findMajor(parseNote(tonic)!)!
// semitones above the open string of the letter at index p (0 = the open string's letter), in key k
const off = (s: number, p: number, k: Key) => semi(rename(strings3[s].positions[p], k)) - semi(strings3[s].base)
const strs = [0, 1, 2, 3]

type Frame = { t: string, p: number, low: number, high: number }

// every frame whose finger 1 has a place on all strings, as (low, high)
const frames = (tonics: string[]): Frame[] => tonics.flatMap(t => {
  const k = key(t)
  return [0, 1, 2, 3, 4, 5, 6, 7, 8]
    .filter(p => stringNames.every(n => firstFingerPlaced(n, p, k)))
    .map(p => ({
      t, p,
      low: Math.min(...strs.map(s => off(s, p, k))),
      high: Math.max(...strs.map(s => off(s, p + 3, k))),
    }))
})

// frames sorted by (low, high), grouped by their range
const rangeGroups = (): Map<string, { low: number, high: number, frames: Frame[] }> => {
  const tonics = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#']
  const sorted = frames(tonics).sort((a, b) => a.low - b.low || a.high - b.high)
  const groups = new Map<string, { low: number, high: number, frames: Frame[] }>()
  for (const f of sorted) {
    const r = `${f.low}-${f.high}`
    groups.set(r, { low: f.low, high: f.high, frames: [...groups.get(r)?.frames ?? [], f] })
  }
  return groups
}

const renderFrames = (fs: Frame[]) => fs.map(f => `${f.t}:p${f.p}`).join(' ')

if (which === 'ranges') {
  console.log('low-high | key:position, flat side to sharp side')
  for (const [r, g] of rangeGroups()) console.log(`${r.padStart(8)} | ${renderFrames(g.frames)}`)
}

// each range group with its nearest C major positions (ties give several) and the distance
const nearestC = () => {
  const cs = frames(['C'])
  return {
    cs,
    rows: [...rangeGroups()].map(([r, g]) => {
      const dist = (c: Frame) => Math.abs(c.low - g.low) + Math.abs(c.high - g.high)
      const best = Math.min(...cs.map(dist))
      return { r, g, near: cs.filter(c => dist(c) == best).map(c => c.p), dist: best }
    }),
  }
}

if (which === 'nearest-c') {
  const { cs, rows } = nearestC()
  console.log(`C major: ${cs.map(c => `p${c.p} ${c.low}-${c.high}`).join(', ')}`)
  console.log('low-high | nearest C major position (distance) | key:position')
  for (const { r, g, near, dist } of rows)
    console.log(`${r.padStart(8)} | ${`${near.map(p => `p${p}`).join(' / ')} (${dist})`.padEnd(13)} | ${renderFrames(g.frames)}`)
}

if (which === 'by-c') {
  const byC = new Map<string, Frame[]>()
  for (const { g, near, dist } of nearestC().rows)
    for (const p of near) byC.set(`p${p} (${dist})`, [...byC.get(`p${p} (${dist})`) ?? [], ...g.frames])
  const sorted = [...byC].sort(([a], [b]) => a.localeCompare(b))
  console.log('C position (distance) | key:position, in range order')
  for (const [c, fs] of sorted) console.log(`${c.padEnd(6)} | ${renderFrames(fs)}`)
}

if (which === 'by-c-pos') {
  // per C position: the groups nearest to it alone, then the tied groups it shares with a neighbour
  const byC = new Map<number, { own: Frame[], shared: Frame[] }>()
  for (const { g, near } of nearestC().rows)
    for (const p of near) {
      const row = byC.get(p) ?? { own: [], shared: [] }
      ;(near.length > 1 ? row.shared : row.own).push(...g.frames)
      byC.set(p, row)
    }
  console.log('C position | key:position, in range order | shared with the neighbouring C position')
  for (const [p, { own, shared }] of [...byC].sort(([a], [b]) => a - b))
    console.log(`p${p} | ${renderFrames(own)}${shared.length ? ` | ${renderFrames(shared)}` : ''}`)
}
