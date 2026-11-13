import _ from "lodash";
import { pipe } from "../lib/Function";
import { enharmonics, findMajor, Note, parseNote, renderSheet, semi } from "../lib/ToneLib";
import { positionsForKey } from "../lib/ToneLibViolin";
import { pick, shuffleArray } from "../lib/Random";
import { transpose } from "../lib/Array";

export function gen(fieldsIn: any = undefined) {
  const fields = fieldsIn || {}

  const key = ((fields.key || []).at(0) || 'c') as string
  const blocks = ((fields.blocks || []).at(0) || '') as string
  const flip = ((fields.flip || []).at(0) || '') as string
  const scramble = ((fields.scramble || []).at(0) || '') as string
  const pos = ((fields.pos || []).map((x: string) => parseInt(x) - 1).at(0) || 0) as number
  const spellingField = ((fields.spelling || []).at(0) || '') as string

  const keyNotes = findMajor(parseNote(key)!)!
  const spelling = spellingField == 'opp' ? opposite(keyNotes) : spellingField
  const psAll = positionsForKey(keyNotes)

  const psRaw = psAll[pos]

  const ps = pipe(
    psRaw,
    // randWhole: the whole sequence either bw or left fw
    flip == 'bw' || (flip == 'randWhole' && pick([true, false])) ? a => a.reverse().map(a => a.reverse()) : _.identity,
    // randBar: each block independently either reversed or left fw
    flip == 'randBar' ? a => a.map(b => pick([true, false]) ? b.reverse() : b) : _.identity,
    blocks == 'mixBlocks' ? shuffleArray : _.identity,
    scramble.match(/ver/) ? a => a.map(shuffleArray) : _.identity,
    // rand: each block independently either ver-scrambled or left norm
    scramble.match(/rand/) ? a => a.map(b => pick([true, false]) ? shuffleArray(b) : b) : _.identity,
    scramble.match(/hor/) ? a => transpose(transpose(a).map(shuffleArray)) : _.identity,
  )

  return ps.map(p => p.map(n => renderSheet(respell(n, spelling), 16)).join(' ')).join(' | ')
}

// `#`: every note spelled with alter >= 0, `b`: with alter <= 0, keeping its pitch — any
// key fits, though its letters come out wrong (Gb major with `#` is F# G# A# B C# D# F).
// `rand#b` takes `#` or `b` at random per note; `opp` (see `opposite`) is resolved by the
// caller. Anything else (`♮`) leaves the key's own
// spelling, to compare against.
export function respell(n: Note, spellingIn: string): Note {
  const spelling = spellingIn == 'rand#b' ? pick(['#', 'b']) : spellingIn
  const allowed = (alter: number) => spelling == '#' ? alter >= 0 : spelling == 'b' ? alter <= 0 : true
  if (allowed(n.alter)) return n
  return enharmonics(semi(n)).find(e => allowed(e.alter))!
}

// The side a key isn't written on: `b` for a sharp key, `#` for a flat one, so D major
// comes out D E Gb G A B Db. C major has no side and stays `♮`.
export function opposite(key: Note[]): string {
  if (key.some(n => n.alter > 0)) return 'b'
  if (key.some(n => n.alter < 0)) return '#'
  return '♮'
}
