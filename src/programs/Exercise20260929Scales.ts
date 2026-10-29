import { identity } from "lodash";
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
  const spelling = ((fields.spelling || []).at(0) || '') as string

  const psAll = positionsForKey(findMajor(parseNote(key)!)!)

  const psRaw = psAll[pos]

  const ps = pipe(
    psRaw,
    flip == 'bw' ? a => a.reverse().map(a => a.reverse()) : identity,
    // rand: each block independently either reversed or left fw
    flip == 'rand' ? a => a.map(b => pick([true, false]) ? b.reverse() : b) : identity,
    blocks == 'mixBlocks' ? shuffleArray : identity,
    scramble.match(/ver/) ? a => a.map(shuffleArray) : identity,
    // rand: each block independently either ver-scrambled or left norm
    scramble.match(/rand/) ? a => a.map(b => pick([true, false]) ? shuffleArray(b) : b) : identity,
    scramble.match(/hor/) ? a => transpose(transpose(a).map(shuffleArray)) : identity,
  )

  return ps.map(p => p.map(n => renderSheet(respell(n, spelling), 16)).join(' ')).join(' | ')
}

// `#`: every note spelled with alter >= 0, `b`: with alter <= 0, keeping its pitch — any
// key fits, though its letters come out wrong (Gb major with `#` is F# G# A# B C# D# F).
// `rand#b` takes `#` or `b` at random per note. Anything else (`♮`) leaves the key's own
// spelling, to compare against.
export function respell(n: Note, spellingIn: string): Note {
  const spelling = spellingIn == 'rand#b' ? pick(['#', 'b']) : spellingIn
  const allowed = (alter: number) => spelling == '#' ? alter >= 0 : spelling == 'b' ? alter <= 0 : true
  if (allowed(n.alter)) return n
  return enharmonics(semi(n)).find(e => allowed(e.alter))!
}
