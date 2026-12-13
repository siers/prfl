// Violin positions per major key, two ways.
//
// A position is a letter frame: position p puts finger 1 on the p-th letter above each
// open string, whatever accidental the key gives that letter. So "2nd position" is Bb on
// the G string in Bb major and B in A major: it names no single fingerboard location.
//
// slots (default): every frame of every key, grouped by the semitone of finger 1 on the
//   G string. In every frame, finger 1 on each other string is either level with the
//   G string or a semitone lower, and only the top strings are lower, so a frame has one
//   of four shapes: 0 (level), -1 (E lower), -2 (A, E lower), -3 (D, A, E lower).
//   A `!` would mark a frame that breaks this; none does.
// above <p>: per key, the lowest letter position whose finger 1 sits, on every string,
//   at or above finger 1 of C major's position p (default 1); prints fingers 1 to 4 per
//   string as semitones above the open string.
//   npx tsx src/experiments/exp_20261213_violin_position_slots.ts
//   npx tsx src/experiments/exp_20261213_violin_position_slots.ts above 2
import { stringNames, strings3 } from '../lib/ToneLibViolin'
import { firstFingerPlaced } from '../lib/ToneLibViolinFingerizator'
import { findMajor, Key, parseNote, rename, render, semi } from '../lib/ToneLib'

// tsx runs this under node, which the app's tsconfig has no types for
declare const process: { argv: string[] }

const which = process.argv[2] ?? 'slots'

const key = (tonic: string): Key => findMajor(parseNote(tonic)!)!
// semitones above the open string of the letter at index p (0 = the open string's letter), in key k
const off = (s: number, p: number, k: Key) => semi(rename(strings3[s].positions[p], k)) - semi(strings3[s].base)
const strs = [0, 1, 2, 3]

if (which === 'slots') {
  const tonics = ['Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#']
  const slots = new Map<number, string[]>()
  for (const t of tonics) {
    const k = key(t)
    for (let p = 0; p <= 8; p++) {
      const o = strs.map(s => off(s, p, k))
      if (o[0] < 1 || o[0] > 13) continue
      const drop = o.filter(x => x < o[0]).length
      const ok = o.every((x, i) => i == 0 || x == o[0] || x == o[0] - 1)
      slots.set(o[0], [...slots.get(o[0]) ?? [], `${t}:p${p}${drop ? '-' + drop : ''}${ok ? '' : '!'}`])
    }
  }
  console.log('slot | key:position-shape, flat side to sharp side')
  for (const [h, ks] of [...slots].sort(([a], [b]) => a - b)) console.log(`${String(h).padStart(4)} | ${ks.join(' ')}`)
}

if (which === 'above') {
  const refP = Number(process.argv[3] ?? 1)
  const tonics = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#']
  const ref = strs.map(s => off(s, refP, key('C')))
  console.log(`C major position ${refP}, finger 1 per string (GDAE): ${ref.join(' ')}`)
  console.log('key | position | per string: finger 1 - finger 4 semis (fingers 1..4)')
  for (const t of tonics) {
    const k = key(t)
    const p = [0, 1, 2, 3, 4, 5, 6, 7, 8].find(p =>
      stringNames.every((n, s) => firstFingerPlaced(n, p, k) && off(s, p, k) >= ref[s]))!
    const cells = strs.map(s => {
      const notes = [0, 1, 2, 3].map(f => render(rename(strings3[s].positions[p + f], k))).join(' ')
      return `${stringNames[s]} ${off(s, p, k)}-${off(s, p + 3, k)} (${notes})`
    })
    console.log(`${t.padEnd(3)} | p${p} | ${cells.join(' | ')}`)
  }
}
