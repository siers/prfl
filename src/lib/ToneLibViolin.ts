import { directRange, transpose, zipLongest, zipWithIndex } from './Array'
import { maybeReverse, pick, randInt, shuffleArray } from './Random'
import { addAccidental, enharmonicFewestAccidentals, enharmonics, equalLetterOctave, findMajor, Key, majorKey, Modulation, modulateModalKey, modulations, Note, noteToNatural, parseNote, rebaseSemiByPitch, rename, render, renderN, semi, stepN } from './ToneLib'
import _ from 'lodash'

// TODO: content: scales: remove half-positions in ToneLibViolin (maybe, we'll see)

/* Report, positions on D:
 *
 * semi, name,          name_ab, tone
 *    0, open,          open,    D
 *    1, half position, 1a,      D#/Eb
 *    2, 1st,           1b,      E
 *    3, low 2nd,       2a,      F
 *    4, 2nd,           2b,      F#
 *    5, 3rd,           3a,      G
 *    6, high 3rd,      3b,      G#
 *    7, 4th,           4,      A
 *    8, low 5th,       5a,      A#/Bb
 *    9, 5th,           5b,      B
 *   10, low 6th,       6a,      C
 *   11, 6th,           6b,      C#
 *   12, 7th,           7,      D
 *
 *   13, 8th,                    D#/Eb
 *   14, ,                       E
 *   15, 9th,                    F
 *   16, 10th,                   F#
 *   17, ,                       G
 *   18, 11th,                   G#
 *   19, 12th,                   A
 *   20, ,                       A#/Bb
 *   21, 13th,                   B
 *   22, ,                       C
 *   23, 14th,                   C#
 *   24, 15th,                   D
 *
 *   Note that there is only one fourth position in this case.
 */

export type StringName = 'G' | 'D' | 'A' | 'E'
export const stringNames: StringName[] = ['G', 'D', 'A', 'E']

type String = {
  name: StringName,
  base: Note,
  index: number,
  positions: Note[], // C major, open string + all positions up until second octave
}

export function stringsSpanning(span: number = 24): String[] {
  const bases: [StringName, Note][] = [
    ['G', parseNote('G3')!],
    ['D', parseNote('D4')!],
    ['A', parseNote('A4')!],
    ['E', parseNote('E5')!],
  ]

  return bases.map(([name, base]) => {
    const frets = directRange(semi(base), semi(base) + span)
    const notes = frets.flatMap(fret => enharmonics(fret).filter(n => n.alter == 0))

    return {
      name,
      base,
      index: stringNames.indexOf(name),
      positions: notes,
    }
  })
}

export const strings: String[] = stringsSpanning()

export const strings3: String[] = stringsSpanning(36)

export type FingerPosition = {
  string: StringName,
  position: number,
  finger: number,
  note: Note,
}

export function stringIndex(string: StringName): number {
  return 'GDAE'.indexOf(string)
}

export function dropPositionsTranpose(positions: Note[][][]): Note[][] {
  const firstUndroppedIndex = zipWithIndex(transpose(positions)).find(([_, position]) =>
    position.every(p => p.length != 0)
  )![0]

  return positions.map(ps => ps.slice(firstUndroppedIndex).map(p => p[0]))
}

// do this only on strings produced by strings/stringsForTonality
export function stringsAboveOpen(k: Key): String[] {
  const strings = stringsForTonality(k)
  const aligned = dropPositionsTranpose(strings.map(s => s.positions.map(n => [n].filter(n => semi(n) > semi(s.base)))))

  return aligned.map((p, idx) => {
    return { ...strings[idx], positions: p } satisfies String
  })
}

// because notes move and a position is defined by fifths,
// in Gb the empty string position is no longer there
// in F# the empty string position is lifted to half-position
export function stringsForTonality(k: Key): String[] {
  const stringPositions = dropPositionsTranpose(strings.map(s => {
    return s.positions.map(n => [rename(n, k)].filter(n => semi(n) >= semi(s.base)))
  }))

  return stringPositions.map((ps, idx) => {
    return { name: strings[idx].name, base: strings[idx].base, positions: ps, index: idx } satisfies String
  })
}

export function positionsForKey(k: Key): Note[][][] {
  const strings = stringsAboveOpen(k)
  const positions = strings.map(s => s.positions)

  return directRange(0, Math.min(positions.at(0)!.length, 7)).map(p => positions.map(ps => ps.slice(p, p + 4)))
}

// @out guarantees four notes in output
export function findTriadOnString(tonic: Note, s: StringName): Note[] {
  const key = majorKey(tonic)!
  const triad: Note[] = [key[0]!, key[2]!, key[4]!]
  const string = strings[stringIndex(s)]

  return string.positions.flatMap(fret => {
    const found = triad.filter(kn => fret.name == kn.name)

    return found.slice(0, 1).flatMap(keyNote => {
      const fretInKey = { ...fret, alter: keyNote.alter }
      return semi(string.base) + 1 <= semi(fretInKey) ? [fretInKey] : []
    })
  }).slice(0, 4)
}

export function chromaticSlide(tonic: Note | string, s: 'G' | 'D' | 'A' | 'E'): string {
  const note = typeof tonic === 'string' ? parseNote(tonic)! : tonic
  const triad = findTriadOnString(note, s)

  const [first, next] = maybeReverse(triad.slice(randInt(0, 2)).slice(0, 2))

  const ordered = semi(first) < semi(next)
  const arrow = ordered ? '↑' : '↓'

  const string = strings[stringIndex(s)]
  const lowest = ordered ? first : next
  const distance = semi(lowest) - semi(string.base)
  const fingers =
    distance >= 6
      ? '1234'
      : distance >= 4
        ? '123'
        : distance >= 2
          ? '12'
          : '1'

  return `${s}(${pick(fingers.split(''))}):${render(first)}${arrow}${render(next)}`
}

export function positionsQuiz(): string[] {
  return strings.flatMap(string => {
    const base = renderN(string.base)
    return string.positions.slice(1).map((fret, index) =>
      `${base}${index + 1} = ${renderN(fret)}`
    )
  })
}

export function columnOfLetter(positions: Note[], n: Note): number {
  return positions.findIndex(p => p.name == n.name && p.octave == n.octave)
}

export function positionOf(column: number, finger: number): number {
  return finger == 0 ? column + 1 : column - (finger - 1)
}

export function fingerAboveOpen(note: Note, base: Note): number {
  const distance = semi(note) - semi(base)
  return distance == 0 ? 0 : distance <= 2 ? 1 : 2
}

export function fingerPosition(string: StringName, note: Note, finger?: number): FingerPosition | null {
  const s = strings3[stringIndex(string)]
  const column = columnOfLetter(s.positions, note)
  if (column < 0) return null

  const f = finger ?? fingerAboveOpen(note, s.base)

  return { string, position: positionOf(column, f), finger: f, note }
}

export function shifts(start: FingerPosition, end: FingerPosition): number {
  return end.position - start.position
}

type StringEmbeddedNote = {
  string: String,
  position: number,
  chromPosition: number,
  note: Note,
  availFingers: number[],
}

export function renderSen(sen: StringEmbeddedNote): string {
  return `${sen.string.name}${sen.position}`
}

// bug: G# isn't empty string, but wouldn't be returned,
// so instead of slice(n) it should be (if index <= startingFrom || semi(string) < semi(note) return [])
export function embedNote(note: Note, restrict: StringName[] = stringNames, startingFrom = 0): StringEmbeddedNote[] {
  return restrict.flatMap(stringName => {
    const string = strings3[stringIndex(stringName)]
    return string.positions.flatMap((position, idx) => {
      const chrom = semi(note) - semi(string.base)
      const availFingers =
        chrom == 0 ? [0] :
          chrom < 3 ? [1] : // NOTE: this tree can be improved
            chrom < 4 ? [1, 2] :
              chrom < 6 ? [1, 2, 3] :
                [1, 2, 3, 4]

      const sen = {
        string,
        position: idx,
        note,
        chromPosition: chrom,
        availFingers,
      }

      return equalLetterOctave(note, position) && sen.chromPosition >= startingFrom ? [sen] : []
    })
  })
}

// doesn't hold the same invariant as in embedNote where the order of output is the order of restrict
export function embedNotePlusMinus(note: Note, restrict: StringName[] = stringNames, startingFrom = 0): StringEmbeddedNote[] {
  const natural = noteToNatural(note)
  const notes = [natural, addAccidental(note, -1), addAccidental(note, 1)]
  return notes.flatMap(n => embedNote(n, restrict, startingFrom))
}

// serializable variant, with less info: no root, and only the shift count shown for the scale.
export type ModeShift = {
  modeNr: number,
  mode: string,
  scale: string,
  start: number,
  end: number,
  shifts: number,
  additional: string,
}

// fully computed variant: carries the root and both shift types.
export type ModeShiftGen = ModeShift & {
  root: Note,
  key: Key,
  startString: StringName,
  endNote: Note,
  diatonicShifts: number,
  chromShifts: number,
}

const modes = 'ion dor phr lyd mix aeo loc'.split(' ')

// TODO: handle -1/+1/+6, because it will have minor fingering differences
// TODO: rename shiftsMD to shiftsMS
// TODO: in shiftsMS, push the distribution to EA the higher you start
// Features:
// * arbitrary starting/ending fingers
// * shifts for diatonic/chromatic
// * position generator
export function modeShiftsGen(
  keyIn: Note | Key,
  scales?: string,
  startFingerTarget: number = 0,
  endFingerTarget: number = 0,
  endNoteOffset: number = 21, // diatonic steps above the start; 21 is three octaves
  modulation?: Modulation, // the end note is taken in the modulated key
): ModeShiftGen[] {
  const key = Array.isArray(keyIn) ? keyIn : findMajor(keyIn)!
  const ksc = zipLongest<Note | string>(key, shuffleArray((scales || 'maj').split(' ')))

  return ksc.map(([, scale], idx) =>
    modeShiftGen(key, idx % modes.length, scale as string, startFingerTarget, endFingerTarget, endNoteOffset, modulation))
}

const pickAvail = (avail: number[], target: number) => _.sortBy(avail, f => Math.abs(target - f))[0]
const pickAvailOrRandom = (avail: number[], target: number) =>
  target == 0 ? pick(avail) : pickAvail(avail, target)

// Where one mode of `modeShiftsGen` starts and ends on the violin, and the
// fingers each end can be played with.
export function modeShiftEnds(key: Key, modeIdx: number, endNoteOffset: number = 21, modulation?: Modulation) {
  const knote = key[modeIdx]
  const note = rebaseSemiByPitch(knote, parseNote('G3')!)
  const [endRoot, endKey] = (() => {
    if (!modulation) return [note, key]
    const target = modulateModalKey({ key, mode: modeIdx, root: knote, relativeMajor: key[0] }, modulation)
    if (!target) throw new Error(`modeShiftsGen: no key ${modulation} from ${renderN(knote)}`)
    return [rebaseSemiByPitch(target.root, semi(note) + modulations[modulation].semis), target.key]
  })()
  const endNote = rename(stepN(endRoot, endNoteOffset), endKey)

  const beginPos: StringEmbeddedNote = _.sortBy(embedNote(note, ['G', 'D']), sen => sen.position)[0]
  // On the E string, unless it's below it: then the highest string that has it.
  const endPos: StringEmbeddedNote | undefined = _.sortBy(embedNote(endNote), sen => -sen.string.index)[0]
  if (!endPos) throw new Error(`modeShiftsGen: no string reaches ${renderN(endNote)}`)

  const startFingers = beginPos.availFingers
  const endFingers = [4, 3, 2, 1].slice(0, 1 + Math.max(0, 15 - endPos.position))
  return { note, endNote, beginPos, endPos, startFingers, endFingers }
}

// One mode of `modeShiftsGen`: the key's `modeIdx`th, in `scale`.
export function modeShiftGen(
  key: Key,
  modeIdx: number,
  scale: string,
  startFingerTarget: number = 0,
  endFingerTarget: number = 0,
  endNoteOffset: number = 21,
  modulation?: Modulation,
): ModeShiftGen {
  const { note, endNote, beginPos, endPos, startFingers, endFingers } = modeShiftEnds(key, modeIdx, endNoteOffset, modulation)
  const startFinger = pickAvailOrRandom(startFingers, startFingerTarget)
  const endFinger = pickAvailOrRandom(endFingers, endFingerTarget)

  const endCompensation = endFinger - startFinger
  const diatonicShifts = endPos.position - beginPos.position - endCompensation

  const chromStringCompensation = (endPos.string.index - beginPos.string.index) * 3
  const chromShifts = endPos.chromPosition - beginPos.chromPosition + chromStringCompensation + endCompensation

  const shifts =
    scale == 'chrom' || scale == 'chr' ? chromShifts :
      scale == 'pos' ? 0 :
        diatonicShifts

  const additional = scale == 'pos' ? shuffleArray('1234567'.split('')).join('') : ''

  return {
    modeNr: modeIdx,
    mode: modes[modeIdx],
    scale,
    root: note,
    key,
    startString: beginPos.string.name,
    endNote,
    start: startFinger,
    end: endFinger,
    diatonicShifts,
    chromShifts,
    shifts,
    additional,
  }
}

export function modeShifts(
  keyIn: Note | Key,
  scales: string = 'maj',
  startFinger: number = 0,
  endFinger: number = 0,
  endNoteOffset: number = 21,
  modulation?: Modulation,
): string[] {
  return modeShiftsGen(keyIn, scales, startFinger, endFinger, endNoteOffset, modulation).map(serializeModeShift)
}

// The mode of `key` rooted lowest on the violin: on the first key note from G3 up,
// which is G, G# or Ab (the keys without G or G# spell Ab).
export function lowestModeShiftGen(key: Key, scale: string, endNoteOffset: number = 21): ModeShiftGen {
  const lowest = _.minBy(_.range(modes.length), i => semi(rebaseSemiByPitch(key[i], parseNote('G3')!)))!
  return modeShiftGen(key, lowest, scale, 0, 0, endNoteOffset)
}

// Two octaves of the key on one string, ending on 4: from the open string (0)
// when the key spells it, else 1 on the first key note above it. The shifts are
// counted like `modeShiftsGen` does, and the string takes the mode's slot, so
// `shiftsMD` reads it like any other ModeShift and the fingerizator walks it.
export function stringShiftGen(key: Key, scale: string, stringName: StringName): ModeShiftGen {
  // this string's own first key note: stringsForTonality would drop its open
  // string whenever another string's first note falls below that string
  const string = strings[stringIndex(stringName)]
  const root = string.positions.map(n => rename(n, key)).find(n => semi(n) >= semi(string.base))!
  const startFinger = semi(root) == semi(string.base) ? 0 : 1
  const endFinger = 4

  const diatonicShifts = positionOf(14, endFinger) - positionOf(0, startFinger)
  const chromShifts = 24 + endFinger - startFinger

  return {
    modeNr: -1,
    mode: stringName,
    scale,
    root,
    key,
    startString: stringName,
    endNote: rename(stepN(root, 14), key),
    start: startFinger,
    end: endFinger,
    diatonicShifts,
    chromShifts,
    shifts:
      scale == 'chrom' || scale == 'chr' ? chromShifts :
        scale == 'pos' ? 0 :
          diatonicShifts,
    additional: scale == 'pos' ? shuffleArray('1234567'.split('')).join('') : '',
  }
}

// `stringShiftGen`, one per scale in the inventory.
export function stringShiftsGen(key: Key, scales: string, stringName: StringName): ModeShift[] {
  return scales.split(' ').map(scale => {
    const { modeNr, mode, start, end, shifts, additional } = stringShiftGen(key, scale, stringName)
    return { modeNr, mode, scale, start, end, shifts, additional }
  })
}

// modeNr is recovered from the mode; root and the raw shift counts are not encoded.
export function serializeModeShift(ms: ModeShift): string {
  return `${ms.scale == 'pos' ? '' : `${ms.mode}.`}${ms.scale}:${ms.start}${ms.end};s${ms.shifts}:a${ms.additional}`
}

// A degree (`d2`) is the key's own scale from that note, so its modeNr needs the
// key's mode, `baseMode`: d2 is dor in D (0), loc in Bm (5).
export function deserializeModeShift(s: string, baseMode: number = 0): ModeShift {
  const match = s.match(/^((?<mode>[^.:]+)\.)?(?<scale>[^:]+):(?<start>\d)(?<end>\d);s(?<shifts>-?\d+):a(?<additional>[^:]*)$/)
  if (!match) throw new Error(`invalid ModeShift: ${s}`)
  let { mode, scale, start, end, shifts, additional } = match.groups!
  mode = mode || 'ion'
  return {
    modeNr: /^d[1-7]$/.test(mode) ? (baseMode + Number(mode.slice(1)) - 1) % modes.length : modes.indexOf(mode),
    mode,
    scale,
    start: Number(start),
    end: Number(end),
    shifts: Number(shifts),
    additional,
  }
}

export function frets(upTo?: number): string[][] {
  return strings.map((string, stringIdx) => {
    const base = semi(string.base)

    return directRange(base + 1, base + (upTo || 24)).map(semi => {
      const names = _.sortBy(enharmonics(semi), semi => Math.abs(semi.alter)).slice(0, 2).map(n => render(n, true))
      return `${names.join('/')}-${'IV III II I'.split(' ')[stringIdx]}`
    })
  })
}

// octave hand frames, 2x4 notes over two strings: 1st finger on the lower string, 4th an
// octave above on the upper. Indexed by the 1st-finger note, +1..+upTo semis above G, D and A.
// A note reachable from two strings (upTo > 7) gets its string appended: fD#4/G, fD#4/D.
export function octaveFrames(upTo: number = 7): string[] {
  const frames = strings.slice(0, 3).flatMap(string =>
    directRange(1, upTo).map(offset => ({
      string: string.name,
      name: 'f' + render(enharmonicFewestAccidentals(semi(string.base) + offset)),
    })))
  const counts = _.countBy(frames, frame => frame.name)

  return frames.map(({ string, name }) => counts[name] > 1 ? `${name}/${string}` : name)
}
