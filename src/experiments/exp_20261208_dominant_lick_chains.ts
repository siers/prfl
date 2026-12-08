// Chains of licks over a cycle of dominants (C7 F7 Bb7 Eb7 Ab7 Db7), each lick landing on
// 1, 3 or 5 of the next chord (canonical-wide adds 2 and 7b), the chain ending on the
// degree it started from. Every move is
// (from, direction, landing degree, interval, semitones); a chain is scored by
// net: where its last landing note sits against its first.
// Starting on C loses nothing: the cycle is the same from any root.
// The pitch classes of the first and last landing notes fix net up to octaves, so the
// smallest |net| belongs to the (degree, length) and not to the path: the summary is a
// table of it, with how many chains reach it, followed by those chains.
//   npx tsx src/experiments/exp_20261208_dominant_lick_chains.ts        |net| table, then its chains
//   npx tsx src/experiments/exp_20261208_dominant_lick_chains.ts all    every chain
//   npx tsx src/experiments/exp_20261208_dominant_lick_chains.ts score  5-move chains scored for variety
//   npx tsx src/experiments/exp_20261208_dominant_lick_chains.ts canonical  one chain per rotation class
//   npx tsx src/experiments/exp_20261208_dominant_lick_chains.ts canonical-wide  the same, landing on 1 2 3 5 7b
import _ from 'lodash'
import * as T from '../lib/ToneLib'

// tsx runs this under node, which the app's tsconfig has no types for
declare const process: { argv: string[] }

// C7 = C mixolydian, each next chord a fifth down (root +5 semis)
const start = T.parseModalKey('CM4')!
const chords: T.ModalKey[] = [start]
for (let i = 1; i <= 5; i++) chords.push(T.modulateModalKeySemi(chords[i - 1], 5).find(k => k.root.name === T.stepN(chords[i - 1].root, 3).name)!)
const chordName = (mk: T.ModalKey) => T.renderN(mk.root) + '7'

const which = process.argv[2] ?? 'summary'

const DEG = { 1: 0, 2: 1, 3: 2, 5: 4, '7b': 6 } as const // index into the mode scale
type Deg = keyof typeof DEG
// the degrees a lick may land on; canonical-wide adds 2 (the 9th) and 7b
const degs: Deg[] = which === 'canonical-wide' ? [1, 2, 3, 5, '7b'] : [1, 3, 5]
const note = (mk: T.ModalKey, d: Deg) => T.modeScale(mk)[DEG[d]]

const quality = (steps: number, semis: number): string => {
  // steps 0..7 generic, semis 0..12
  const perfect = [0, 3, 4, 7].includes(steps)
  const base = [0, 2, 4, 5, 7, 9, 11, 12][steps]
  const d = semis - base
  const q = perfect ? { '-1': 'd', 0: 'P', 1: 'A' }[d] : { '-2': 'd', '-1': 'm', 0: 'M', 1: 'A' }[d]
  return `${q}${steps + 1}`
}

type Move = { from: Deg, dir: 'up' | 'down' | '=', to: Deg, interval: string, semis: number }
const moves = (a: T.ModalKey, da: Deg, b: T.ModalKey, db: Deg): Move[] => {
  const x = note(a, da), y = note(b, db)
  const up = ((T.pitchClass(y) - T.pitchClass(x)) % 12 + 12) % 12
  const stepsUp = ((T.names.indexOf(y.name) - T.names.indexOf(x.name)) % 7 + 7) % 7
  if (up === 0) return [{ from: da, dir: '=', to: db, interval: quality(0, 0), semis: 0 }]
  return [
    { from: da, dir: 'up', to: db, interval: quality(stepsUp, up), semis: up },
    { from: da, dir: 'down', to: db, interval: quality((7 - stepsUp) % 7, 12 - up), semis: 12 - up },
  ]
}

// single-move table (same for every chord pair by isomorphism)
if (!['score', 'canonical', 'canonical-wide'].includes(which)) {
  console.log(`## single moves ${chordName(chords[0])} -> ${chordName(chords[1])}`)
  for (const a of degs) for (const b of degs) for (const m of moves(chords[0], a, chords[1], b))
    console.log(`${a} ${T.renderN(note(chords[0], a))} ${m.dir.padEnd(4)} -> ${b} ${T.renderN(note(chords[1], b)).padEnd(2)} ${m.interval} ${m.semis}`)
}

type Chain = { moves: Move[], net: number }
const chains = (n: number): Chain[] => {
  let acc: { moves: Move[], deg: Deg }[] = degs.map(d => ({ moves: [], deg: d }))
  for (let i = 0; i < n; i++) acc = acc.flatMap(c => degs.flatMap(d =>
    moves(chords[i], c.deg, chords[i + 1], d).map(m => ({ moves: [...c.moves, m], deg: d }))))
  // net: where the last landing note sits against the first, in semitones
  return acc.map(({ moves }) => ({ moves, net: moves.reduce((pos, m) => pos + (m.dir === 'down' ? -m.semis : m.semis), 0) }))
}
// padded to the widest field (down, m3, 11), so the moves line up in columns
const fmt = (c: Chain) => c.moves.map(m => `(${m.from},${m.dir.padEnd(4)},${m.to},${m.interval},${String(m.semis).padStart(2)})`).join(' ') + `  net=${c.net}`
const byNet = (a: Chain, b: Chain) => Math.abs(a.net) - Math.abs(b.net) || b.net - a.net

const lengths = [2, 3, 4, 5]
// only chains that land back on the degree they started from
const sameDegree = lengths.map(n => ({
  n,
  tag: chords.slice(0, n + 1).map(chordName).join(' '),
  all: chains(n).filter(c => c.moves[0].from === c.moves.at(-1)!.to).sort(byNet),
}))
// per degree, the chains at its smallest |net|
const closest = (all: Chain[], d: Deg) => {
  const own = all.filter(c => c.moves[0].from === d)
  const min = Math.abs(own[0].net)
  return { own, min, best: own.filter(c => Math.abs(c.net) === min) }
}

// points for variety, one per: change of direction (a common tone has none, so it is
// skipped and the moves either side of it compared), degree in the chain, and move whose
// landing degree differs from its from degree, and distinct degree in each run of three
// degrees in a row, divided by three (1 3 5 1 3 gets (3+3+3)/3, 1 1 3 3 5 gets (2+2+2)/3)
const score = (c: Chain) => {
  const dirs = c.moves.map(m => m.dir).filter(d => d !== '=')
  const turns = dirs.filter((d, i) => i > 0 && d !== dirs[i - 1]).length
  const degrees = new Set(c.moves.flatMap(m => [m.from, m.to])).size
  const changes = c.moves.filter(m => m.from !== m.to).length
  const seq = [c.moves[0].from, ...c.moves.map(m => m.to)]
  const triples3 = _.sum(seq.slice(2).map((_d, i) => new Set(seq.slice(i, i + 3)).size))
  // added up in thirds, so equal scores stay equal as numbers
  const total = (3 * (turns + degrees + changes) + triples3) / 3
  return { turns, degrees, changes, triples: triples3 / 3, total }
}

// a move is fixed by its direction and landing degree (its from is the previous landing
// degree), and a chain that ends on its start degree is a loop: its stripped form is those
// tokens, its start being the last one's degree. Rotating the chain rotates the tokens, so
// a rotation class is represented by its lexicographically smallest rotation.
const tokens = (c: Chain) => c.moves.map(m => ({ up: 'u', down: 'd', '=': '=' })[m.dir] + m.to)
const canonical = (c: Chain) => {
  const t = tokens(c)
  return _.min(t.map((_t, i) => [...t.slice(i), ...t.slice(0, i)].join(' ')))!
}

if (which === 'canonical' || which === 'canonical-wide') {
  console.log(`# Rotation classes of the chains at the smallest |net|, landing on ${degs.join(' ')}`)
  console.log('\nA chain is written as one token per move: u (up), d (down) or = (common tone), then the')
  console.log('landing degree. It starts on the last token\'s degree. Each class is shown by its')
  console.log('lexicographically smallest rotation. Classes are ordered by the score of their best')
  console.log('rotation (see the score report), highest first, then by representative.')
  for (const { n, tag, all } of sameDegree) {
    const best = degs.flatMap(d => closest(all, d).best)
    const classes = Object.entries(_.groupBy(best, canonical)).map(([rep, cs]) => {
      const top = _.maxBy(cs.map(score), s => s.total)!
      return { rep, size: cs.length, net: cs[0].net, top }
    })
    const ordered = _.orderBy(classes, [c => c.top.total, c => c.rep], ['desc', 'asc'])
    console.log(`\n## ${n} moves: ${tag}, ${best.length} chains in ${classes.length} classes\n`)
    for (const { rep, size, net, top } of ordered)
      console.log(`${top.total.toFixed(2).padStart(5)} = ${top.turns}+${top.degrees}+${top.changes}+${top.triples.toFixed(2)}  ${rep}  (${size})  net=${net}`)
  }
} else if (which === 'score') {
  const { n, tag, all } = sameDegree.find(l => l.n === 5)!
  const scored = degs.flatMap(d => closest(all, d).best).map(c => ({ c, s: score(c) }))
    .sort((a, b) => b.s.total - a.s.total || degs.indexOf(a.c.moves[0].from) - degs.indexOf(b.c.moves[0].from))
  console.log(`# ${n} moves: ${tag}, chains at the smallest |net|, scored`)
  console.log('\nscore = turns (changes of direction) + degrees (how many of 1 3 5) + changes (moves to another degree)\n      + triples (distinct degrees in each run of three in a row, divided by 3)')
  console.log('\n## How many chains per score\n')
  for (const [t, cs] of Object.entries(_.groupBy(scored, x => x.s.total.toFixed(2))).sort((a, b) => Number(b[0]) - Number(a[0])))
    console.log(`  ${t}: ${cs.length}`)
  console.log('\n## Chains, highest score first\n')
  scored.forEach(({ c, s }) => console.log(`${s.total.toFixed(2).padStart(5)} = ${s.turns}+${s.degrees}+${s.changes}+${s.triples.toFixed(2)}  ${fmt(c)}`))
} else if (which === 'all') {
  for (const { n, tag, all } of sameDegree) { console.log(`\n## ${n} moves: ${tag}`); all.forEach(c => console.log(fmt(c))) }
} else {
  for (const { n, tag, all } of sameDegree) {
    console.log(`\n## ${n} moves: ${tag}  (${all.length} chains)`)
    for (const d of degs) {
      const { own, min, best } = closest(all, d)
      console.log(`  ${d}->${d}: ±${min} (${best.length} of ${own.length})`)
    }
  }
  console.log('\n# Chains at the smallest |net|')
  for (const { n, tag, all } of sameDegree) for (const d of degs) {
    const { min, best } = closest(all, d)
    console.log(`\n## ${n} moves: ${tag}, ${d}->${d}, ±${min} (${best.length})`)
    best.forEach(c => console.log(fmt(c)))
  }
}
