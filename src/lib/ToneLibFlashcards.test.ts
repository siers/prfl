import { expect, test } from 'vitest'
// import { flashcardsDegrees } from './ToneLibFlashcards'
// import { flashcardsPosition } from './ToneLibFlashcards'
// import { flashcardsNeighbors, flashcardsToCsv } from './ToneLibFlashcards'
import { fingerShiftInterval, fingerShiftIntervalShort, extendedIntervals, intervalQuality, chromaticRun, spellings, Spelling } from './ToneLibFlashcards'
import { parseNote, render, renderN, semi } from './ToneLib'

test('vacuous', () => { expect(1).toBe(1) })

// uncomment, when export to anki needed
// test('flashcards degrees', () => {
//   console.log(flashcardsToCsv(flashcardsDegrees()).join('\n'))
// })

// uncomment, when export to anki needed
// test('flashcards position', () => {
//   console.log(flashcardsToCsv(flashcardsPosition()).join('\n'))
// })

// uncomment, when export to anki needed
// test('flashcards neighbors', () => {
//   console.log(flashcardsToCsv(flashcardsNeighbors()).join('\n'))
// })

test('fingerShiftInterval', () => {
  const qas = fingerShiftInterval()
  const missing = qas.filter(qa => qa.match(/= x$/)).length

  expect(missing / qas.length).toEqual(0.3125)
  expect(missing).toEqual(40)

  expect(qas).toStrictEqual([
    "0:   1 + 1s + second  = 1",
    "1:   1 + 1s + third   = 2",
    "2:   1 + 1s + fourth  = 3",
    "3:   1 + 1s + fifth   = 4",
    "4:   1 + 2s + second  = x",
    "5:   1 + 2s + third   = 1",
    "6:   1 + 2s + fourth  = 2",
    "7:   1 + 2s + fifth   = 3",
    "8:   1 + 3s + second  = x",
    "9:   1 + 3s + third   = x",
    "10:  1 + 3s + fourth  = 1",
    "11:  1 + 3s + fifth   = 2",
    "12:  1 + 4s + second  = x",
    "13:  1 + 4s + third   = x",
    "14:  1 + 4s + fourth  = x",
    "15:  1 + 4s + fifth   = 1",
    "16:  2 + 1s + second  = 2",
    "17:  2 + 1s + third   = 3",
    "18:  2 + 1s + fourth  = 4",
    "19:  2 + 1s + fifth   = x",
    "20:  2 + 2s + second  = 1",
    "21:  2 + 2s + third   = 2",
    "22:  2 + 2s + fourth  = 3",
    "23:  2 + 2s + fifth   = 4",
    "24:  2 + 3s + second  = x",
    "25:  2 + 3s + third   = 1",
    "26:  2 + 3s + fourth  = 2",
    "27:  2 + 3s + fifth   = 3",
    "28:  2 + 4s + second  = x",
    "29:  2 + 4s + third   = x",
    "30:  2 + 4s + fourth  = 1",
    "31:  2 + 4s + fifth   = 2",
    "32:  3 + 1s + second  = 3",
    "33:  3 + 1s + third   = 4",
    "34:  3 + 1s + fourth  = x",
    "35:  3 + 1s + fifth   = x",
    "36:  3 + 2s + second  = 2",
    "37:  3 + 2s + third   = 3",
    "38:  3 + 2s + fourth  = 4",
    "39:  3 + 2s + fifth   = x",
    "40:  3 + 3s + second  = 1",
    "41:  3 + 3s + third   = 2",
    "42:  3 + 3s + fourth  = 3",
    "43:  3 + 3s + fifth   = 4",
    "44:  3 + 4s + second  = x",
    "45:  3 + 4s + third   = 1",
    "46:  3 + 4s + fourth  = 2",
    "47:  3 + 4s + fifth   = 3",
    "48:  4 + 1s + second  = 4",
    "49:  4 + 1s + third   = x",
    "50:  4 + 1s + fourth  = x",
    "51:  4 + 1s + fifth   = x",
    "52:  4 + 2s + second  = 3",
    "53:  4 + 2s + third   = 4",
    "54:  4 + 2s + fourth  = x",
    "55:  4 + 2s + fifth   = x",
    "56:  4 + 3s + second  = 2",
    "57:  4 + 3s + third   = 3",
    "58:  4 + 3s + fourth  = 4",
    "59:  4 + 3s + fifth   = x",
    "60:  4 + 4s + second  = 1",
    "61:  4 + 4s + third   = 2",
    "62:  4 + 4s + fourth  = 3",
    "63:  4 + 4s + fifth   = 4",
    "64:  1 - 1s - second  = 1",
    "65:  1 - 1s - third   = x",
    "66:  1 - 1s - fourth  = x",
    "67:  1 - 1s - fifth   = x",
    "68:  1 - 2s - second  = 2",
    "69:  1 - 2s - third   = 1",
    "70:  1 - 2s - fourth  = x",
    "71:  1 - 2s - fifth   = x",
    "72:  1 - 3s - second  = 3",
    "73:  1 - 3s - third   = 2",
    "74:  1 - 3s - fourth  = 1",
    "75:  1 - 3s - fifth   = x",
    "76:  1 - 4s - second  = 4",
    "77:  1 - 4s - third   = 3",
    "78:  1 - 4s - fourth  = 2",
    "79:  1 - 4s - fifth   = 1",
    "80:  2 - 1s - second  = 2",
    "81:  2 - 1s - third   = 1",
    "82:  2 - 1s - fourth  = x",
    "83:  2 - 1s - fifth   = x",
    "84:  2 - 2s - second  = 3",
    "85:  2 - 2s - third   = 2",
    "86:  2 - 2s - fourth  = 1",
    "87:  2 - 2s - fifth   = x",
    "88:  2 - 3s - second  = 4",
    "89:  2 - 3s - third   = 3",
    "90:  2 - 3s - fourth  = 2",
    "91:  2 - 3s - fifth   = 1",
    "92:  2 - 4s - second  = x",
    "93:  2 - 4s - third   = 4",
    "94:  2 - 4s - fourth  = 3",
    "95:  2 - 4s - fifth   = 2",
    "96:  3 - 1s - second  = 3",
    "97:  3 - 1s - third   = 2",
    "98:  3 - 1s - fourth  = 1",
    "99:  3 - 1s - fifth   = x",
    "100: 3 - 2s - second  = 4",
    "101: 3 - 2s - third   = 3",
    "102: 3 - 2s - fourth  = 2",
    "103: 3 - 2s - fifth   = 1",
    "104: 3 - 3s - second  = x",
    "105: 3 - 3s - third   = 4",
    "106: 3 - 3s - fourth  = 3",
    "107: 3 - 3s - fifth   = 2",
    "108: 3 - 4s - second  = x",
    "109: 3 - 4s - third   = x",
    "110: 3 - 4s - fourth  = 4",
    "111: 3 - 4s - fifth   = 3",
    "112: 4 - 1s - second  = 4",
    "113: 4 - 1s - third   = 3",
    "114: 4 - 1s - fourth  = 2",
    "115: 4 - 1s - fifth   = 1",
    "116: 4 - 2s - second  = x",
    "117: 4 - 2s - third   = 4",
    "118: 4 - 2s - fourth  = 3",
    "119: 4 - 2s - fifth   = 2",
    "120: 4 - 3s - second  = x",
    "121: 4 - 3s - third   = x",
    "122: 4 - 3s - fourth  = 4",
    "123: 4 - 3s - fifth   = 3",
    "124: 4 - 4s - second  = x",
    "125: 4 - 4s - third   = x",
    "126: 4 - 4s - fourth  = x",
    "127: 4 - 4s - fifth   = 4",
  ])
})

test('fingerShiftIntervalShort', () => {
  expect(fingerShiftIntervalShort()).toStrictEqual([
    "0:   1 + 1s + third   = 2",
    "1:   1 + 1s + fourth  = 3",
    "2:   1 + 1s + fifth   = 4",
    "3:   1 + 2s + fourth  = 2",
    "4:   1 + 2s + fifth   = 3",
    "5:   1 + 3s + fifth   = 2",
    "6:   2 + 1s + third   = 3",
    "7:   2 + 1s + fourth  = 4",
    "8:   2 + 2s + second  = 1",
    "9:   2 + 2s + fourth  = 3",
    "10:  2 + 2s + fifth   = 4",
    "11:  2 + 3s + third   = 1",
    "12:  2 + 3s + fifth   = 3",
    "13:  2 + 4s + fourth  = 1",
    "14:  3 + 1s + third   = 4",
    "15:  3 + 2s + second  = 2",
    "16:  3 + 2s + fourth  = 4",
    "17:  3 + 3s + second  = 1",
    "18:  3 + 3s + third   = 2",
    "19:  3 + 3s + fifth   = 4",
    "20:  3 + 4s + third   = 1",
    "21:  3 + 4s + fourth  = 2",
    "22:  4 + 2s + second  = 3",
    "23:  4 + 3s + second  = 2",
    "24:  4 + 3s + third   = 3",
    "25:  4 + 4s + second  = 1",
    "26:  4 + 4s + third   = 2",
    "27:  4 + 4s + fourth  = 3",
    "28:  1 - 2s - second  = 2",
    "29:  1 - 3s - second  = 3",
    "30:  1 - 3s - third   = 2",
    "31:  1 - 4s - second  = 4",
    "32:  1 - 4s - third   = 3",
    "33:  1 - 4s - fourth  = 2",
    "34:  2 - 1s - third   = 1",
    "35:  2 - 2s - second  = 3",
    "36:  2 - 2s - fourth  = 1",
    "37:  2 - 3s - second  = 4",
    "38:  2 - 3s - third   = 3",
    "39:  2 - 3s - fifth   = 1",
    "40:  2 - 4s - third   = 4",
    "41:  2 - 4s - fourth  = 3",
    "42:  3 - 1s - third   = 2",
    "43:  3 - 1s - fourth  = 1",
    "44:  3 - 2s - second  = 4",
    "45:  3 - 2s - fourth  = 2",
    "46:  3 - 2s - fifth   = 1",
    "47:  3 - 3s - third   = 4",
    "48:  3 - 3s - fifth   = 2",
    "49:  3 - 4s - fourth  = 4",
    "50:  4 - 1s - third   = 3",
    "51:  4 - 1s - fourth  = 2",
    "52:  4 - 1s - fifth   = 1",
    "53:  4 - 2s - fourth  = 3",
    "54:  4 - 2s - fifth   = 2",
    "55:  4 - 3s - fifth   = 3",
  ])
})

test('extendedIntervals', () => {
  const [low, high] = [parseNote('g3')!, parseNote('a6')!]
  const intervals = extendedIntervals(low, high)
  const r = (i: (typeof intervals)[number]) => `${renderN(i.from)}${i.up ? '↑' : '↓'}${renderN(i.to)}`

  expect(intervals.length).toEqual(7 * 7 * 2 * 2)
  expect(new Set(intervals.map(r)).size).toEqual(intervals.length)
  expect(intervals.filter(i => i.placements.length == 0)).toStrictEqual([])
  intervals.flatMap(i => i.placements).flat().forEach(n => {
    expect(semi(n)).toBeGreaterThanOrEqual(semi(low))
    expect(semi(n)).toBeLessThanOrEqual(semi(high))
  })
  intervals.forEach(i => i.placements.forEach(([a, b]) => {
    expect(renderN(a) + renderN(b)).toEqual(renderN(i.from) + renderN(i.to))
    expect(i.up ? semi(b) > semi(a) : semi(b) < semi(a)).toBe(true)
  }))

  const sample = (from: string, to: string, up: boolean) => {
    const i = intervals.find(i => renderN(i.from) == from && renderN(i.to) == to && i.up == up)!
    return `${r(i)} ${i.placements.map(p => p.map(n => render(n)).join('-')).join(' ')}`
  }
  expect([
    sample('C#', 'Eb', true),
    sample('C#', 'Eb', false),
    sample('Eb', 'C#', true),
    sample('Eb', 'C#', false),
    sample('Cb', 'C#', true),
    sample('C#', 'Cb', true),
    sample('Cb', 'B#', true),
    sample('Gb', 'F#', true),
    sample('B#', 'Fb', true),
    sample('Fb', 'A#', false),
  ]).toStrictEqual([
    "C#↑Eb C#4-Eb4 C#5-Eb5 C#6-Eb6",
    "C#↓Eb C#5-Eb4 C#6-Eb5",
    "Eb↑C# Eb4-C#5 Eb5-C#6",
    "Eb↓C# Eb4-C#4 Eb5-C#5 Eb6-C#6",
    "Cb↑C# Cb4-C#4 Cb5-C#5 Cb6-C#6",
    "C#↑Cb C#4-Cb5 C#5-Cb6",
    "Cb↑B# Cb4-B#4 Cb5-B#5",
    "Gb↑F# Gb4-F#5 Gb5-F#6",
    "B#↑Fb B#3-Fb4 B#4-Fb5 B#5-Fb6",
    "Fb↓A# Fb4-A#3 Fb5-A#4 Fb6-A#5",
  ])
})

test('intervalQuality: number by letters, quality by the (number, semitones) lookup', () => {
  const q = (a: string, b: string) => intervalQuality(parseNote(a)!, parseNote(b)!).name
  expect([
    q('c4', 'c4'), q('cb4', 'c#4'), q('c#4', 'cb5'), q('c4', 'c5'),
    q('c4', 'd4'), q('c#4', 'db4'), q('e4', 'f4'), q('cb4', 'd#4'),
    q('c4', 'e4'), q('c#4', 'eb4'), q('cb4', 'e#4'), q('e4', 'g4'),
    q('c4', 'f4'), q('c4', 'f#4'), q('f4', 'b4'), q('b#4', 'fb5'),
    q('c4', 'g4'), q('b4', 'f5'), q('cb4', 'g#4'), q('c#4', 'gb4'),
    q('c4', 'a4'), q('eb4', 'c#5'), q('c4', 'bb4'), q('c#4', 'bb4'),
    q('c4', 'e5'), q('b3', 'c5'),
  ].join(' ')).toBe(
    'P1 AA1 dd8 P8 M2 d2 m2 AA2 M3 d3 AA3 m3 P4 A4 A4 ddd5 P5 d5 AA5 dd5 M6 A6 m7 d7 M10 m9',
  )
})

test('spellings', () => {
  const r = (n: string) => spellings(semi(parseNote(n)!)).map(s => `${s.spelling}:${render(s.note)}`).join(' ')

  expect([r('d4'), r('e4'), r('eb4'), r('c5'), r('b4')]).toStrictEqual([
    'neutral:D4', 'neutral:E4 flat:Fb4', 'sharp:D#4 flat:Eb4', 'neutral:C5 sharp:B#4', 'flat:Cb5 neutral:B4',
  ])
})

test('chromaticRun', () => {
  const run = (start: string, up: boolean, prefer: Spelling[]) =>
    chromaticRun(semi(parseNote(start)!), up, (_, available) => prefer.find(p => available.includes(p))!)
      .map(s => render(s.note)).join(' ')

  expect(run('ab5', true, ['sharp', 'neutral'])).toEqual('G#5 A5 A#5 B5 B#5 C#6 D6 D#6 E6 E#6 F#6 G6')
  expect(run('c5', false, ['flat', 'neutral'])).toEqual('C5 Cb5 Bb4 A4 Ab4 G4 Gb4 F4 Fb4 Eb4 D4 Db4')
})
