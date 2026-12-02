import _ from 'lodash'
import { renderN, addInterval, enharmonics, majorKey, parseNote, nameInterval, names, Note, rebase, semi } from './ToneLib'
import { strings } from './ToneLibViolin'
import { directRange, transpose } from './Array'
import * as Comb from 'ts-combinatorics'

const c = majorKey(parseNote('c')!)!
const degrees = [1, 2, 3, 4, 5, 6, 7]
const intervals = [1, 2, 3, 4, 5, 6, -1, -2, -3, -4, -5, -6]

type QA = [string, string]

export function flashcardsDegrees(): QA[] {
  return c.flatMap(note => {
    return intervals.flatMap(int => {
      const added = addInterval(note, int)
      const sign = int > 0 ? '+' : '-'
      const intName = nameInterval(int)
      const toDegree: (_: Note) => number = (n: Note) => names.indexOf(n.name) + 1

      const noteQuiz: QA = [
        `${renderN(note)} ${sign} ${intName} = `,
        `${renderN(added)}`
      ]

      const degreeQuiz: QA = [
        `${toDegree(note)} ${sign} ${intName}`,
        `${toDegree(added)}`,
      ]

      const combinedQuiz: QA[] = degrees.flatMap(degree => {
        const addedDeg = (degree + int + 6) % 7 + 1
        const based = addInterval(note, -degree + 1)

        const tonalityQuiz: QA[] = degree == 1 && int != 1 ? [] : [[
          `${renderN(note)}${degree} based =`,
          `${renderN(based)}`,
        ]]

        const combinedQuiz: QA = [
          `${renderN(note)}${degree} ${sign} ${intName} = `,
          `${renderN(added)}${addedDeg}`
        ]

        return tonalityQuiz.concat([combinedQuiz])
      })

      return [noteQuiz, degreeQuiz].concat(combinedQuiz)
    })
  })
}

export function flashcardsToCsv(cards: QA[]): string[] {
  return _.uniq(cards.map(([q, a]) => `${q},${a}`))
}

export function flashcardsNeighbors(): QA[] {
  const intervals = [1, -1, 4, -4]

  return names.flatMap(name => {
    const note = parseNote(name)!
    const neighborsFlat = intervals.flatMap(int => renderN(addInterval(note, int))).join('')

    return [...new Comb.Permutation(neighborsFlat)].map(neighbors =>
      [neighbors.join(''), renderN(note)] satisfies QA
    )
  })
}

export function flashcardsPosition(): QA[] {
  return transpose(strings.map(s => s.positions)).slice(0, 8).flatMap((positionFlat, index) => {
    return [...new Comb.Permutation(positionFlat)].map(position => {
      const notes = position.map(n => renderN(n)).join('')

      return [notes, `${index}`] satisfies QA
    })
  })
}

//

export function pad(str: string, size: number, padF: (_: string) => string): string {
  var s = str
  while (s.length < size) s = padF(s)
  return s
}

type ShiftSig = (dir: number, start: number, shift: number, interval: number, landing: number) => boolean

// to generate a reference sheet displayed in tests only
export function fingerShiftInterval(f: ShiftSig = (_a, _b, _c, _d, _e) => true): string[] {
  const intervalMap: Record<number, string> = {
    0: 'unison',
    1: 'second',
    2: 'third',
    3: 'fourth',
    4: 'fifth',
    5: 'sixth',
    6: 'seventh',
  }

  const qa = [1, -1].flatMap(direction => {
    return [1, 2, 3, 4].flatMap(start => {
      return [1, 2, 3, 4].flatMap(shift => {
        return [1, 2, 3, 4].flatMap(interval => {
          const landingOut = start + (interval - shift) * direction
          const landingReal = landingOut < 1 || landingOut > 4 ? 0 : landingOut
          const landingName = landingReal == 0 ? 'x' : landingReal
          const dir = direction > 0 ? '+' : '-'
          if (!f(direction, start, shift, interval, landingReal)) return []
          else return [`${start} ${dir} ${shift}s ${dir} ${pad(intervalMap[interval], 7, x => x + ' ')} = ${landingName}`]
        })
      })
    })
  })

  const all = qa.map((qa, idx) => `${pad(`${idx}:`, 4, s => s + ' ')} ${qa}`)

  return all
}

export function fingerShiftIntervalShort(): string[] {
  return fingerShiftInterval((_dir: number, _start: number, shift: number, interval: number, landing: number) => {
    if (landing == 0) return false
    if (shift == interval) return false
    return true
  })
}

// Extended intervals: every sharp against every flat, #→b and b→#, up and down. Up is the
// nearest `to` above `from` by letter (a same-letter pair a unison if it rises, else an
// octave), down is the up of the swapped pair, played backwards.
export type ExtendedInterval = {
  from: Note,
  to: Note,
  up: boolean,
  placements: [Note, Note][], // every octave of [from, to] within the range
}

export function extendedIntervals(low: Note, high: Note): ExtendedInterval[] {
  const sharps = names.map(name => ({ name, alter: 1, octave: 4 }))
  const flats = names.map(name => ({ name, alter: -1, octave: 4 }))
  const pairs = [
    ...sharps.flatMap(s => flats.map((f): [Note, Note] => [s, f])),
    ...flats.flatMap(f => sharps.map((s): [Note, Note] => [f, s])),
  ]

  const upwards = (lower: Note, upperIn: Note): [Note, Note] => {
    const upper = rebase(upperIn, lower)
    return [lower, semi(upper) > semi(lower) ? upper : { ...upper, octave: upper.octave + 1 }]
  }

  return pairs.flatMap(([from, to]) => [true, false].map(up => {
    const [lower, upper] = up ? upwards(from, to) : upwards(to, from)
    const placements = directRange(low.octave - 1, high.octave + 1)
      .map(octave => upwards({ ...lower, octave }, upper))
      .filter(([l, u]) => semi(l) >= semi(low) && semi(u) <= semi(high))
      .map(([l, u]): [Note, Note] => up ? [l, u] : [u, l])

    return { from, to, up, placements }
  }))
}

// The interval from `lower` up to `upper`: its number counted by letters (C4–E4 a 3rd,
// C4–C5 an 8th), its quality by comparing the semitones to the (number, semitones)
// lookup of the major and perfect intervals: `P`, `M`, `m`, `A`/`AA`/… above, `d`/`dd`/…
// below — Cb4–E#4 is `AA3`, B#4–Fb5 `ddd5`.
const majorSemis: Record<number, number> = { 1: 0, 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11 }
export type IntervalQuality = { number: number, quality: string, name: string }

export function intervalQuality(lower: Note, upper: Note): IntervalQuality {
  const letters = (n: Note) => names.indexOf(n.name) + 7 * n.octave
  const steps = letters(upper) - letters(lower)
  const number = steps + 1
  const simple = steps % 7 + 1
  const offset = semi(upper) - semi(lower) - 12 * Math.floor(steps / 7) - majorSemis[simple]
  const perfect = [1, 4, 5].includes(simple)
  const quality =
    offset == 0 ? (perfect ? 'P' : 'M') :
    offset == -1 && !perfect ? 'm' :
    offset > 0 ? 'A'.repeat(offset) :
    'd'.repeat(perfect ? -offset : -offset - 1)
  return { number, quality, name: `${quality}${number}` }
}

// Chromatic spelling: a run's notes, each in one of the spellings its pitch has. G has
// only neutral, E neutral and flat (Fb), Eb sharp and flat.
export type Spelling = 'neutral' | 'flat' | 'sharp'
export type Spelled = { spelling: Spelling, note: Note }

export function spellings(target: number): Spelled[] {
  return enharmonics(target).map(note => ({
    spelling: note.alter > 0 ? 'sharp' : note.alter < 0 ? 'flat' : 'neutral',
    note,
  }))
}

// `start` and the notes after it, up or down to the note before its octave (or, with
// `octaves`, before that many octaves); `choose` picks each one's spelling from those it has.
export function chromaticRun(start: number, up: boolean, choose: (target: number, available: Spelling[]) => Spelling, octaves: number = 1): Spelled[] {
  return directRange(0, 12 * octaves - 1).map(step => {
    const target = start + (up ? step : -step)
    const available = spellings(target)
    const spelling = choose(target, available.map(s => s.spelling))
    return available.find(s => s.spelling == spelling)!
  })
}
