import { describe, expect, test } from 'vitest'
import { octaveFrames, embedNote, embedNotePlusMinus, renderSen, fingerPosition, findTriadOnString, frets, positionsQuiz, shifts, StringName, strings, stringsAboveOpen, stringsForTonality, positionsForKey, modeShifts, modeShiftsGen, stringShiftsGen, ModeShift, serializeModeShift, deserializeModeShift } from './ToneLibViolin.ts'
import { findMajor, Key, Modulation, parseNote, render } from './ToneLib.ts'
import { shuffleArray } from './Random.tsx'
import { transpose, zipT } from './Array.ts'
import _ from 'lodash'

describe('ToneLibViolin', () => {
  test('basic', () => {
    strings.forEach(string => string.positions.forEach(p => expect(p.alter).toEqual(0)))
  })

  test('find triad', () => {
    expect(findTriadOnString(parseNote('G')!, 'G').map(n => render(n)).join(' ')).toEqual('B3 D4 G4 B4')
    expect(findTriadOnString(parseNote('E')!, 'G').map(n => render(n)).join(' ')).toEqual('G#3 B3 E4 G#4')
    expect(findTriadOnString(parseNote('Eb')!, 'G').map(n => render(n)).join(' ')).toEqual('Bb3 Eb4 G4 Bb4')
    expect(findTriadOnString(parseNote('Bb')!, 'G').map(n => render(n)).join(' ')).toEqual('Bb3 D4 F4 Bb4')

    expect(findTriadOnString(parseNote('A')!, 'E').map(n => render(n)).join(' ')).toEqual('A5 C#6 E6 A6')
  })

  test('positions quiz', () => {
    const quizes = shuffleArray(positionsQuiz());

    ['G4 = D', 'D5 = B', 'A4 = E', 'D4 = A', 'G5 = E'].forEach(mustExist =>
      expect(quizes.indexOf(mustExist) !== -1).toBe(true)
    )
  })

  test('stringsForTonality', () => {
    const positionFor = (key: Key, n: number) =>
      transpose(stringsForTonality(key).map(s => s.positions))[n]

    const positionRenderFor = (note: string, n: number) =>
      positionFor(findMajor(parseNote(note)!)!, n).map(n => render(n)).join(' ')

    expect(positionRenderFor('D', 0)).toStrictEqual('G3 D4 A4 E5')
    expect(positionRenderFor('B', 0)).toStrictEqual('G#3 D#4 A#4 E5')
    expect(positionRenderFor('Gb', 0)).toStrictEqual('Ab3 Eb4 Bb4 F5')
    expect(positionRenderFor('F#', 0)).toStrictEqual('G#3 D#4 A#4 E#5')

    expect(positionRenderFor('E', 0)).toStrictEqual('G#3 D#4 A4 E5')
    expect(positionRenderFor('E', 1)).toStrictEqual('A3 E4 B4 F#5')
  })

  test('stringAboveOpen', () => {
    const strings = stringsAboveOpen(findMajor(parseNote('D')!)!)
    const sao = transpose(strings.map(s => s.positions))[0].map(n => render(n)).join(' ')

    expect(sao).toBe('A3 E4 B4 F#5')
  })

  test('positionsForKey', () => {
    const out = positionsForKey(findMajor(parseNote('D')!)!)

    expect(out.map(p => p.map(s => s.map(n => render(n)).join(' ')).join(' | '))).toStrictEqual([
      'A3 B3 C#4 D4 | E4 F#4 G4 A4 | B4 C#5 D5 E5 | F#5 G5 A5 B5',
      'B3 C#4 D4 E4 | F#4 G4 A4 B4 | C#5 D5 E5 F#5 | G5 A5 B5 C#6',
      'C#4 D4 E4 F#4 | G4 A4 B4 C#5 | D5 E5 F#5 G5 | A5 B5 C#6 D6',
      'D4 E4 F#4 G4 | A4 B4 C#5 D5 | E5 F#5 G5 A5 | B5 C#6 D6 E6',
      'E4 F#4 G4 A4 | B4 C#5 D5 E5 | F#5 G5 A5 B5 | C#6 D6 E6 F#6',
      "F#4 G4 A4 B4 | C#5 D5 E5 F#5 | G5 A5 B5 C#6 | D6 E6 F#6 G6",
      "G4 A4 B4 C#5 | D5 E5 F#5 G5 | A5 B5 C#6 D6 | E6 F#6 G6 A6",
      "A4 B4 C#5 D5 | E5 F#5 G5 A5 | B5 C#6 D6 E6 | F#6 G6 A6 B6",
    ])
  })

  // Illustrations of how the fingerboard behaves; nothing depends on them.
  describe('theorems', () => {
    test('letters per position: in the 4x4 grid of strings by fingers, the first two letters of the G string appear 3 times, the rest 2', () => {
      // finger f in position p sits on letter column p + f - 1 (see positionOf)
      const lettersIn = (p: number) => {
        const counts = _.countBy(strings.flatMap(s => [1, 2, 3, 4].map(f => s.positions[p + f - 1])), n => n.name)
        return `${p}: ${Object.entries(counts).map(([letter, count]) => `${letter}${count}`).join(' ')}`
      }

      expect(_.range(1, 12).map(lettersIn)).toStrictEqual([
        '1: a3 b3 c2 d2 e2 f2 g2',
        '2: b3 c3 d2 e2 f2 g2 a2',
        '3: c3 d3 e2 f2 g2 a2 b2',
        '4: d3 e3 f2 g2 a2 b2 c2',
        '5: e3 f3 g2 a2 b2 c2 d2',
        '6: f3 g3 a2 b2 c2 d2 e2',
        '7: g3 a3 b2 c2 d2 e2 f2',
        '8: a3 b3 c2 d2 e2 f2 g2',
        '9: b3 c3 d2 e2 f2 g2 a2',
        '10: c3 d3 e2 f2 g2 a2 b2',
        '11: d3 e3 f2 g2 a2 b2 c2',
      ])
    })
  })

  describe('fingerPosition', () => {
    const table: [StringName, string, number | undefined, number, number][] = [
      ['G', 'G3', undefined, 1, 0],
      ['G', 'A3', undefined, 1, 1],
      ['G', 'B3', undefined, 1, 2],
      ['G', 'C4', undefined, 2, 2],
      ['G', 'F#4', undefined, 5, 2],
      ['G', 'G#3', undefined, 0, 1],
      ['E', 'G6', 4, 6, 4],
      ['E', 'F#7', 4, 12, 4],
      ['E', 'E5', 4, -3, 4],
    ]

    table.forEach(([string, note, finger, position, expectedFinger]) => {
      test(`${string} string ${note}${finger ? ` finger ${finger}` : ''}`, () => {
        const fp = fingerPosition(string, parseNote(note)!, finger)!

        expect(fp.string).toBe(string)
        expect(render(fp.note)).toBe(note)
        expect(fp.finger).toBe(expectedFinger)
        expect(fp.position).toBe(position)
      })
    })

    test('returns null off the gamut', () => {
      expect(fingerPosition('G', parseNote('c1')!)).toBeNull()
      expect(fingerPosition('E', parseNote('c9')!)).toBeNull()
    })

    type ShiftRow = [StringName, string, number, number, StringName, string, number, number, number]

    const shiftTable: ShiftRow[] = [
      ['G', 'A3', 1, 1, 'E', 'A5', 2, 2, 1],
      ['G', 'G3', 0, 1, 'E', 'G6', 4, 6, 5],
      ['G', 'B3', 2, 1, 'E', 'B6', 4, 8, 7],
      ['G', 'A3', 1, 1, 'G', 'A3', 1, 1, 0],
      ['E', 'A5', 2, 2, 'G', 'A3', 1, 1, -1],
    ]

    shiftTable.forEach(([sStr, sNote, sFing, sPos, eStr, eNote, eFing, ePos, count]) => {
      test(`${sNote}:${sStr}:${sFing} to ${eNote}:${eStr}:${eFing} is ${count}`, () => {
        const start = fingerPosition(sStr, parseNote(sNote)!, sFing)!
        const end = fingerPosition(eStr, parseNote(eNote)!, eFing)!

        expect(start.position).toBe(sPos)
        expect(end.position).toBe(ePos)
        expect(shifts(start, end)).toBe(count)
      })
    })

    test('A1 is unplayable on the G string', () => {
      expect(fingerPosition('G', parseNote('a1')!, 1)).toBeNull()
    })
  })

  describe('embedNote', () => {
    const embedRender = (note: string, restrict?: StringName[]) =>
      embedNote(parseNote(note)!, restrict).map(sen => `${sen.string.name}${sen.position}`).join(' ')

    test('embeds a note onto every string', () => {
      expect(embedRender('C4')).toBe('G3')
      expect(embedRender('E4')).toBe('G5 D1')
      expect(embedRender('G4')).toBe('G7 D3')
      expect(embedRender('Bb4')).toBe('G9 D5 A1')
    })

    // test('restricts to the given strings', () => {
    //   expect(embedRender('A', ['G'])).toBe('G1')
    //   expect(embedRender('A', ['A'])).toBe('A4')
    //   expect(embedRender('A', ['G', 'E'])).toBe('G1 E1')
    //   expect(embedNote(parseNote('A')!, [])).toStrictEqual([])
    // })

    test('position is chosen by letter, so enharmonics collapse', () => {
      expect(embedRender('Bb')).toBe(embedRender('B'))
      expect(embedRender('B#')).toBe(embedRender('B'))
      expect(embedRender('F#')).toBe(embedRender('F'))
      expect(embedRender('Fb')).toBe(embedRender('F'))
    })

    test('available fingers', () => {
      const sen = embedNote(parseNote('c4')!, ['G'])
      expect(sen.map(s => s.availFingers)).toStrictEqual([[1, 2, 3]])
    })
  })

  describe('embedNotePlusMinus', () => {
    const plusMinusRender = (note: string, restrict?: StringName[], startingFrom?: number) =>
      embedNotePlusMinus(parseNote(note)!, restrict, startingFrom)
        .map(sen => `${render(sen.note)}@${renderSen(sen)}`)
        .join(' ')

    test('embeds the natural, then the flat, then the sharp', () => {
      expect(plusMinusRender('E4')).toBe('E4@G5 E4@D1 Eb4@G5 Eb4@D1 E#4@G5 E#4@D1')
      expect(plusMinusRender('G4', ['G', 'D'])).toBe('G4@G7 G4@D3 Gb4@G7 Gb4@D3 G#4@G7 G#4@D3')
    })

    test('startingFrom drops embeddings below the chromatic position', () => {
      // E4 on the open-ish end of the D string sits at chromPosition 2, its flat at 1
      expect(plusMinusRender('E4', undefined, 2)).toBe('E4@G5 E4@D1 Eb4@G5 E#4@G5 E#4@D1')
      expect(plusMinusRender('E4', undefined, 3)).toBe('E4@G5 Eb4@G5 E#4@G5 E#4@D1')
    })
  })

  describe('ModeShift serialization', () => {
    const ms: ModeShift = {
      modeNr: 2, // phr is modes[2]
      mode: 'phr',
      scale: 'maj',
      start: 2,
      end: 4,
      shifts: 5,
      additional: 'ab'
    }
    const serialized = 'phr.maj:24;s5:aab'

    test('serializes', () => {
      expect(serializeModeShift(ms)).toBe(serialized)
    })

    test('deserializes', () => {
      expect(deserializeModeShift(serialized)).toStrictEqual(ms)
    })

    test('deserializes a degree by the key\'s mode', () => {
      const modeNrs = (s: string) => [0, 5].map(base => deserializeModeShift(s, base).modeNr).join(' ')
      expect(['d1.maj:24;s5:a', 'd2.maj:24;s5:a', 'd7.maj:24;s5:a', 'phr.maj:24;s5:a'].map(modeNrs).join(', '))
        .toBe('0 5, 1 6, 6 4, 2 2')
      expect(serializeModeShift(deserializeModeShift('d2.maj:24;s5:a', 5))).toBe('d2.maj:24;s5:a')
    })

    test('round-trips', () => {
      expect(deserializeModeShift(serializeModeShift(ms))).toStrictEqual(ms)
      expect(serializeModeShift(deserializeModeShift(serialized))).toBe(serialized)
    })

    test('round-trips every modesAndShifts return', () => {
      modeShifts(findMajor(parseNote('d')!)!, 'maj pos').forEach(str =>
        expect(serializeModeShift(deserializeModeShift(str))).toBe(str)
      )
    })

    test('three octaves by default: the same diatonic shifts as 21 steps', () => {
      const d = findMajor(parseNote('d')!)!
      const shiftsOf = (offset?: number) => modeShiftsGen(d, 'maj', 1, 4, offset).map(ms => [ms.mode, ms.diatonicShifts, ms.chromShifts])
      expect(shiftsOf()).toStrictEqual(shiftsOf(21))
    })

    test('a shorter end note takes fewer shifts', () => {
      const d = findMajor(parseNote('d')!)!
      const shiftsOf = (offset: number) => modeShiftsGen(d, 'maj', 1, 4, offset).map(ms => ms.chromShifts)
      const [two, three] = [shiftsOf(14), shiftsOf(21)]
      two.forEach((s, i) => expect(s).toBeLessThan(three[i]))
    })

    test('an end note off the octave lands on the key degree', () => {
      // D major, starting on D: 16 steps up is the third, F#, two octaves and a third higher.
      const d = findMajor(parseNote('d')!)!
      const ion = modeShiftsGen(d, 'maj', 1, 4, 16)[0]
      const ionOctaves = modeShiftsGen(d, 'maj', 1, 4, 14)[0]
      expect(ion.chromShifts - ionOctaves.chromShifts).toBe(4)
    })

    test('a modulation moves the end note by its semitones, into the modulated key', () => {
      const d = findMajor(parseNote('d')!)!
      const shiftsOf = (modulation?: Modulation) => modeShiftsGen(d, 'maj', 1, 4, 21, modulation).map(ms => ms.chromShifts)
      const plain = shiftsOf()
      zipT(plain, shiftsOf('+1')).forEach(([p, m]) => expect(m - p).toBe(1))
      zipT(plain, shiftsOf('-1')).forEach(([p, m]) => expect(m - p).toBe(-1))
      zipT(plain, shiftsOf('sub')).forEach(([p, m]) => expect(m - p).toBe(-4))
    })

    test('sub ends in the minor a major third below', () => {
      // D ionian, three octaves and a third: F# in D major, Db in Bb minor — 5 semitones down, not 4
      const d = findMajor(parseNote('d')!)!
      const shiftsOf = (modulation?: Modulation) => modeShiftsGen(d, 'maj', 1, 4, 23, modulation)[0].chromShifts
      expect(shiftsOf('sub') - shiftsOf()).toBe(-5)
    })

    test('chrom scale shows chromShifts', () => {
      modeShiftsGen(findMajor(parseNote('d')!)!, 'chrom').forEach(ms =>
        expect(ms.shifts).toBe(ms.chromShifts)
      )
    })
  })

  describe('stringShiftsGen', () => {
    const onString = (key: string, string: StringName, scales = 'dia') =>
      stringShiftsGen(findMajor(parseNote(key)!)!, scales, string).map(serializeModeShift).join(' ')

    test('starts on the open string when the key spells it', () => {
      expect(onString('D', 'D')).toBe('D.dia:04;s10:a')
      expect(onString('D', 'G')).toBe('G.dia:04;s10:a')
      expect(onString('B', 'E')).toBe('E.dia:04;s10:a')
    })

    test('starts on the open string even when another string has no open string in the key', () => {
      // Bb has Eb, below the E string, but spells G, D and A
      expect(onString('Bb', 'G')).toBe('G.dia:04;s10:a')
      expect(onString('Bb', 'D')).toBe('D.dia:04;s10:a')
      expect(onString('Bb', 'A')).toBe('A.dia:04;s10:a')
      expect(onString('Ab', 'G')).toBe('G.dia:04;s10:a')
    })

    test('starts on 1 when the key has no open string', () => {
      expect(onString('B', 'D')).toBe('D.dia:14;s11:a')
      expect(onString('Gb', 'E')).toBe('E.dia:14;s11:a')
      // E# is spelled in F#, but it is not the open E
      expect(onString('F#', 'E')).toBe('E.dia:14;s11:a')
    })

    test('one per scale in the inventory, counted like modeShiftsGen', () => {
      expect(onString('D', 'D', 'dia hm chrom')).toBe('D.dia:04;s10:a D.hm:04;s10:a D.chrom:04;s28:a')
      expect(onString('B', 'D', 'dia chrom')).toBe('D.dia:14;s11:a D.chrom:14;s27:a')
      expect(onString('D', 'D', 'pos')).toMatch(/^pos:04;s0:a[1-7]{7}$/)
    })

    test('round-trips', () => {
      onString('Eb', 'A', 'dia hm mm chrom pos').split(' ').forEach(str =>
        expect(serializeModeShift(deserializeModeShift(str))).toBe(str)
      )
    })
  })

  test('octaveFrames', () => {
    expect(octaveFrames().join(' ')).toBe(
      'fG#3 fA3 fA#3 fB3 fC4 fC#4 fD4 ' +
      'fD#4 fE4 fF4 fF#4 fG4 fG#4 fA4 ' +
      'fA#4 fB4 fC5 fC#5 fD5 fD#5 fE5')
    expect(octaveFrames(9).join(' ')).toBe(
      'fG#3 fA3 fA#3 fB3 fC4 fC#4 fD4 fD#4/G fE4/G ' +
      'fD#4/D fE4/D fF4 fF#4 fG4 fG#4 fA4 fA#4/D fB4/D ' +
      'fA#4/A fB4/A fC5 fC#5 fD5 fD#5 fE5 fF5 fF#5')
  })

  test('frets', () => {
    expect(frets()).toStrictEqual(
      [
        [
          "G#3/Ab3-IV",
          "A3-IV",
          "A#3/Bb3-IV",
          "B3/Cb4-IV",
          "C4/B#3-IV",
          "C#4/Db4-IV",
          "D4-IV",
          "D#4/Eb4-IV",
          "E4/Fb4-IV",
          "F4/E#4-IV",
          "F#4/Gb4-IV",
          "G4-IV",
          "G#4/Ab4-IV",
          "A4-IV",
          "A#4/Bb4-IV",
          "B4/Cb5-IV",
          "C5/B#4-IV",
          "C#5/Db5-IV",
          "D5-IV",
          "D#5/Eb5-IV",
          "E5/Fb5-IV",
          "F5/E#5-IV",
          "F#5/Gb5-IV",
          "G5-IV",
        ],
        [
          "D#4/Eb4-III",
          "E4/Fb4-III",
          "F4/E#4-III",
          "F#4/Gb4-III",
          "G4-III",
          "G#4/Ab4-III",
          "A4-III",
          "A#4/Bb4-III",
          "B4/Cb5-III",
          "C5/B#4-III",
          "C#5/Db5-III",
          "D5-III",
          "D#5/Eb5-III",
          "E5/Fb5-III",
          "F5/E#5-III",
          "F#5/Gb5-III",
          "G5-III",
          "G#5/Ab5-III",
          "A5-III",
          "A#5/Bb5-III",
          "B5/Cb6-III",
          "C6/B#5-III",
          "C#6/Db6-III",
          "D6-III",
        ],
        [
          "A#4/Bb4-II",
          "B4/Cb5-II",
          "C5/B#4-II",
          "C#5/Db5-II",
          "D5-II",
          "D#5/Eb5-II",
          "E5/Fb5-II",
          "F5/E#5-II",
          "F#5/Gb5-II",
          "G5-II",
          "G#5/Ab5-II",
          "A5-II",
          "A#5/Bb5-II",
          "B5/Cb6-II",
          "C6/B#5-II",
          "C#6/Db6-II",
          "D6-II",
          "D#6/Eb6-II",
          "E6/Fb6-II",
          "F6/E#6-II",
          "F#6/Gb6-II",
          "G6-II",
          "G#6/Ab6-II",
          "A6-II",
        ],
        [
          "F5/E#5-I",
          "F#5/Gb5-I",
          "G5-I",
          "G#5/Ab5-I",
          "A5-I",
          "A#5/Bb5-I",
          "B5/Cb6-I",
          "C6/B#5-I",
          "C#6/Db6-I",
          "D6-I",
          "D#6/Eb6-I",
          "E6/Fb6-I",
          "F6/E#6-I",
          "F#6/Gb6-I",
          "G6-I",
          "G#6/Ab6-I",
          "A6-I",
          "A#6/Bb6-I",
          "B6/Cb7-I",
          "C7/B#6-I",
          "C#7/Db7-I",
          "D7-I",
          "D#7/Eb7-I",
          "E7/Fb7-I",
        ],
      ]
    )
  })
})
