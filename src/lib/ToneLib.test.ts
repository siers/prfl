import { describe, expect, test } from 'vitest'
import _ from 'lodash'
import { parseNote, render, renderSheet, rebase, rebaseSemiByLetter, rebaseSemiByPitch, Note, major, keysMajor, majorKey, semi, enharmonics, pointwiseInterval, rename, findMajor, equalNote, addInterval, majorKeyCentersPerLetter, majorKeyCentersWeighted, majorKeyCentersWeights, chromaticScale, chromaticScaleZipMin, normalize, renderN, allNotes, pitchClass, keyHasSemi, keyCenter, Key, addAccidental, noteToHertz, herzToSemi, semiToHertz, enharmonicFewestAccidentals, hertzCanonical, keyCenters, modulateModalKeySemi, renderModalKey, parseModalKey, modulateModalKeyString, modeScale, scaleSemis, minorMode, lydianMode, equivalenceIndex, filterEquivalent, intervalOf, intervalBetween, invertInterval, unorderedInterval, equalIntervalUnordered, renderInterval, renderIntervalUnordered, parseInterval, intervalsUnordered, regularIntervals, melodicMinor, melodicMinors, alteredScale, concreteInterval, concreteIntervalClass, renderConcreteInterval, concreteIntervalsUnordered, irregularConcreteIntervals, dominantAlteredIrregulars } from './ToneLib.ts'
import { directRange, zipT } from './Array.ts'
import { parseSheet, resolveColor } from './SheetNotation.ts'

describe('ToneLib', () => {
  test('parse static', () => {
    expect(parseNote('c')).toStrictEqual({ "alter": 0, "name": 'c', "octave": 4 })
    expect(parseNote('d')).toStrictEqual({ "alter": 0, "name": 'd', "octave": 4 })
    expect(parseNote('G5')).toStrictEqual({ "alter": 0, "name": 'g', "octave": 5 })
  })

  test('semi', () => {
    expect(semi(parseNote('cb')!)).equal(39)
    expect(semi(parseNote('b#3')!)).equal(40)
    expect(semi(parseNote('c')!)).equal(40)
    expect(semi(parseNote('c#')!)).equal(41)
    expect(semi(parseNote('db')!)).equal(41)
    expect(semi(parseNote('d')!)).equal(42)
    expect(semi(parseNote('e')!)).equal(44)
    expect(semi(parseNote('f')!)).equal(45)
    expect(semi(parseNote('g')!)).equal(47)
    expect(semi(parseNote('a')!)).equal(49)
    expect(semi(parseNote('b')!)).equal(51)
  })

  test('enharmonics', () => {
    const range = directRange(semi(parseNote('c4')!), semi(parseNote('c5')!))
    expect(range.map(s => enharmonics(s).map(n => render(n)).join(' '))).toStrictEqual(
      [
        "C4 B#3",
        "C#4 Db4",
        "D4",
        "D#4 Eb4",
        "E4 Fb4",
        "F4 E#4",
        "F#4 Gb4",
        "G4",
        "G#4 Ab4",
        "A4",
        "A#4 Bb4",
        "Cb5 B4",
        "C5 B#4",
      ]
    )
  })

  test('enharmonicFewestAccidentals', () => {
    expect(render(enharmonicFewestAccidentals(semi(parseNote('fb4')!)))).toEqual('E4')
  })

  test('hertzCanonical', () => {
    expect(render(hertzCanonical(440))).toEqual('A4')
  })

  test('rebase', () => {
    const c4 = parseNote('C4')!
    const c6 = parseNote('C6')!
    expect(rebase(c6, c4)).toStrictEqual(c4)

    keysMajor().flat().forEach(note => {
      expect(rebase(note, c4).octave).equal(4)
    })
  })

  // rebaseSemiByLetter and rebaseSemiByPitch share a contract (keep name+alter, shift only octave)
  // but choose the octave differently: ByLetter by letter-order spelling, ByPitch by actual pitch.
  // They agree for well-spelled notes and diverge for enharmonics like B#.
  test('rebaseSemiByLetter vs rebaseSemiByPitch diverge on B#', () => {
    const bSharp = parseNote('b#3')!    // sounds at semitone 40, same pitch as C4
    expect(semi(bSharp)).toBe(40)

    // target semitone 40 = C4's pitch
    const bySpelling = rebaseSemiByLetter(bSharp, 40)
    const byPitch = rebaseSemiByPitch(bSharp, 40)

    // ByLetter places B# in C4's *spelling* octave -> B#4, which actually sounds an octave too high
    expect(render(bySpelling)).toBe('B#4')
    expect(semi(bySpelling)).toBe(52)

    // ByPitch places B# so it truly sounds at 40 -> B#3
    expect(render(byPitch)).toBe('B#3')
    expect(semi(byPitch)).toBe(40)

    const mistakes: any[] = []

    directRange(40, 60).forEach(base =>
      directRange(40, 60).forEach(rebase =>
        enharmonics(base).forEach(b =>
          enharmonics(rebase).forEach(rb => {
            const x = b
            const y = rebaseSemiByPitch(rb, b)

            if (semi(x) > semi(y))
              mistakes.push([renderN(b), renderN(rb), renderN(rebaseSemiByPitch(rb, b)), semi(x), semi(y)])
          })
        )
      )
    )

    expect(mistakes).toStrictEqual([])
  })

  test('addInterval', () => {
    const c = major()
    const ints = [1, 2, 3, 4, 5, 6, -1, -2, -3, -4, -5, -6]

    expect(render(addInterval(c[0], 5))).toBe('A4')
    expect(render(addInterval(c[0], -5))).toBe('E3')

    c.forEach(note => {
      expect(equalNote(note, addInterval(note, 0))).toBe(true)
      ints.forEach(int => {
        expect(equalNote(note, addInterval(note, int))).toBe(false)
      })
    })
  })

  test('major', () => {
    expect(render(major()[0])).equal('C4')
  })

  test('majorKey', () => {
    const d = parseNote('d')!
    const key = majorKey(d)!
    const tonic: Note = key![0]
    expect(render(tonic)).toStrictEqual('D4')
  })

  test('parse render on generated data', () => {
    keysMajor().flat().forEach(note => {
      expect(note).toStrictEqual(parseNote(render(note)))
    })
  })

  test('renderSheet survives a roundtrip through sheet notation', () => {
    // every spelling the library can generate, across the octaves it uses
    const notes = keysMajor().flat().flatMap(n =>
      [1, 2, 3, 4, 5, 6, 7].map(octave => ({ ...n, octave })))

    notes.forEach(note => {
      const { measures, errors } = parseSheet(renderSheet(note))
      expect(errors, renderSheet(note)).toStrictEqual([])
      expect(measures.flat().map(s => s.note), renderSheet(note)).toStrictEqual([note])
    })
  })

  test('renderSheet keeps enharmonics apart', () => {
    // the point of spelling-first: these share a pitch but must not share a token
    const spellings = ['e', 'fb', 'e#', 'f', 'b#', 'c', 'cb', 'bb'].map(s => parseNote(s)!)
    const tokens = spellings.map(n => renderSheet(n))

    expect(new Set(tokens).size).toBe(spellings.length)
    expect(tokens).toStrictEqual(['e4', 'fes4', 'eis4', 'f4', 'bis4', 'c4', 'ces4', 'bes4'])
  })

  test('renderSheet spells the octave as marks, not as the duration digit', () => {
    // render()'s trailing digit is an octave, but sheet notation reads it as a
    // duration — c2 there is a half note in octave 4, a silently different pitch
    expect(renderSheet(parseNote('c2')!)).toBe('c,,4')
    expect(renderSheet(parseNote('c6')!)).toBe("c''4")
    expect(parseSheet(render(parseNote('c2')!)).measures.flat()[0]!.note)
      .not.toStrictEqual(parseNote('c2'))
  })

  test('renderSheet takes a duration, defaulting to a quarter note', () => {
    const c = parseNote('c4')!
    expect(renderSheet(c)).toBe('c4')
    expect(parseSheet(renderSheet(c)).measures.flat()[0]!.duration).toBe(4)
    expect(parseSheet(renderSheet(c, 8)).measures.flat()[0]!.duration).toBe(2)
  })

  test('renderSheet color', () => {
    expect(renderSheet(parseNote('c6')!, 4, 'G')).toBe("c''4[G]")
  })

  test('a coloured note round-trips with its colour intact', () => {
    // renderSheet writes the colour through verbatim, so only a spelling the parser
    // accepts survives: `[G]` is the G string, `[cG]` is not a colour at all
    const c6 = parseNote('c6')!

    const good = parseSheet(renderSheet(c6, 4, 'G'))
    expect(good.errors).toStrictEqual([])
    expect(good.measures.flat()[0]!.note).toStrictEqual(c6)
    expect(good.measures.flat()[0]!.color).toBe(resolveColor('G')[0])

    expect(parseSheet(renderSheet(c6, 4, 'cG')).errors).toStrictEqual(['unusable colour: cG'])
  })

  test('renderSheet text', () => {
    expect(renderSheet(parseNote('c6')!, 4, undefined, '3')).toBe("c''4{3}")
    expect(renderSheet(parseNote('c6')!, 8, 'G', '3')).toBe("c''8[G]{3}")
  })

  test('a texted note round-trips with its fingering intact', () => {
    const c6 = parseNote('c6')!

    const { measures, errors } = parseSheet(renderSheet(c6, 4, 'G', '3'))
    expect(errors).toStrictEqual([])
    expect(measures.flat()[0]!.note).toStrictEqual(c6)
    expect(measures.flat()[0]!.color).toBe(resolveColor('G')[0])
    expect(measures.flat()[0]!.text).toBe('3')
  })

  test('renderSheet omits a mark it was not given', () => {
    // an empty string is no mark, not an empty one — `c4()` is an error downstream
    const c = parseNote('c4')!
    expect(renderSheet(c, 4, '', '')).toBe('c4')
    expect(parseSheet(renderSheet(c, 4, '', '')).errors).toStrictEqual([])
  })

  test('pointwiseInterval', () => {
    const c4 = parseNote('c4')!
    const e4 = parseNote('e4')!
    const c5 = parseNote('c5')!

    expect(pointwiseInterval(c4, c4).map(n => render(n))).toStrictEqual([])
    expect(pointwiseInterval(c4, e4).map(n => render(n))).toStrictEqual(['C4', 'D4', 'E4'])
    expect(pointwiseInterval(c4, c5).map(n => render(n))).toStrictEqual(['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'])
    expect(pointwiseInterval(c4, e4, c4).map(n => render(n))).toStrictEqual(['C4', 'D4', 'E4', 'D4', 'C4'])
  })

  test('rename', () => {
    const gb = findMajor(parseNote('gb')!)!
    expect(render(rename(parseNote('b')!, gb))).toEqual('Bb4')
  })

  test('minor key acceptance test & check differing roots', () => {
    const rootsForMode = (n: number) => keysMajor().map(k => normalize(k[n])).map(renderN)

    const all = allNotes().map(renderN)
    const majorRoots = new Set(rootsForMode(0))
    const minorRoots = new Set(rootsForMode(5))

    const majorOnlyRoots = [...majorRoots.difference(minorRoots)]
    const minorOnlyRoots = [...minorRoots.difference(majorRoots)]

    const notesWithoutRoots = [...new Set(all).difference(majorRoots.union(minorRoots))]

    expect(notesWithoutRoots).toStrictEqual(["E#", "B#", "Fb"])

    expect(majorOnlyRoots).toStrictEqual(["Db", "Gb", "Cb"])
    expect(minorOnlyRoots).toStrictEqual(["G#", "D#", "A#"])

    expect(rootsForMode(5)).toStrictEqual(
      [
        "A",
        "E",
        "D",
        "B",
        "G",
        "F#",
        "C",
        "C#",
        "F",
        "G#",
        "Bb",
        "D#",
        "Eb",
        "A#",
        "Ab",
      ]
    )
  })

  test('majorKeyCentersPerLetter', () => {
    expect(majorKeyCentersPerLetter().map(g => g.map(renderN))).toStrictEqual([
      ['Cb', 'C', 'C#'],
      ['Db', 'D'],
      ['Eb', 'E'],
      ['F', 'F#'],
      ['Gb', 'G'],
      ['Ab', 'A'],
      ['Bb', 'B'],
    ])
  })

  test('majorKeyCentersWeighted', () => {
    const shaped = majorKeyCentersWeighted().map(([natural, ...chunks]) =>
      [renderN(natural), ...chunks.map(([notes, weight]) => [notes.map(renderN), weight] as const)],
    )
    expect(shaped).toStrictEqual([
      ['C', [['C'], 0.5], [['Cb', 'C#'], 0.5]],
      ['D', [['D'], 0.5], [['Db'], 0.5]],
      ['E', [['E'], 0.5], [['Eb'], 0.5]],
      ['F', [['F'], 0.5], [['F#'], 0.5]],
      ['G', [['G'], 0.5], [['Gb'], 0.5]],
      ['A', [['A'], 0.5], [['Ab'], 0.5]],
      ['B', [['B'], 0.5], [['Bb'], 0.5]],
    ])

    // weights within each letter sum to 1
    majorKeyCentersWeighted().forEach(([, ...chunks]) => {
      expect(chunks.reduce((sum, [, w]) => sum + w, 0)).toBeCloseTo(1)
    })
  })

  test('majorKeyCentersWeights', () => {
    const shaped = majorKeyCentersWeights().map(([n, w]) => [renderN(n), w])
    expect(shaped).toStrictEqual([
      ['C', 0.5], ['Cb', 0.25], ['C#', 0.25],
      ['D', 0.5], ['Db', 0.5],
      ['E', 0.5], ['Eb', 0.5],
      ['F', 0.5], ['F#', 0.5],
      ['G', 0.5], ['Gb', 0.5],
      ['A', 0.5], ['Ab', 0.5],
      ['B', 0.5], ['Bb', 0.5],
    ])

    // every weighted note is a real tonic, weights per letter sum to 1
    const byLetter = Object.values(
      majorKeyCentersWeights().reduce<Record<string, number>>((acc, [n, w]) => {
        acc[n.name] = (acc[n.name] ?? 0) + w
        return acc
      }, {}),
    )
    expect(byLetter).toHaveLength(7)
    byLetter.forEach(sum => expect(sum).toBeCloseTo(1))
  })

  test('chromaticScale acceptance', () => {
    const chromaticExpected: Record<string, { up: string, down: string }> = {
      C: {
        up: 'C C# D D# E F F# G G# A A# B C',
        down: 'C B Bb A Ab G Gb F E Eb D Db C'
      },
      G: {
        up: 'G G# A A# B C C# D D# E E# F# G',
        down: 'G F# F E Eb D Db C B Bb A Ab G'
      },
      F: {
        up: 'F F# G G# A Bb B C C# D D# E F',
        down: 'F E Eb D Db C Cb Bb A Ab G Gb F'
      },
      D: {
        up: 'D D# E E# F# G G# A A# B B# C# D',
        down: 'D C# C B Bb A Ab G F# F E Eb D'
      },
      Bb: {
        up: 'Bb B C C# D Eb E F F# G G# A Bb',
        down: 'Bb A Ab G Gb F Fb Eb D Db C Cb Bb'
      },
      A: {
        up: 'A A# B B# C# D D# E E# F# F## G# A',
        down: 'A G# G F# F E Eb D C# C B Bb A'
      },
      Eb: {
        up: 'Eb E F F# G Ab A Bb B C C# D Eb',
        down: 'Eb D Db C Cb Bb Bbb Ab G Gb F Fb Eb'
      },
      E: {
        up: 'E E# F# F## G# A A# B B# C# C## D# E',
        down: 'E D# D C# C B Bb A G# G F# F E'
      },
      Ab: {
        up: 'Ab A Bb B C Db D Eb E F F# G Ab',
        down: 'Ab G Gb F Fb Eb Ebb Db C Cb Bb Bbb Ab'
      },
      B: {
        up: 'B B# C# C## D# E E# F# F## G# G## A# B',
        down: 'B A# A G# G F# F E D# D C# C B'
      },
      Db: {
        up: 'Db D Eb E F Gb G Ab A Bb B C Db',
        down: 'Db C Cb Bb Bbb Ab Abb Gb F Fb Eb Ebb Db'
      },
      'F#': {
        up: 'F# F## G# G## A# B B# C# C## D# D## E# F#',
        down: 'F# E# E D# D C# C B A# A G# G F#'
      },
      Gb: {
        up: 'Gb G Ab A Bb Cb C Db D Eb E F Gb',
        down: 'Gb F Fb Eb Ebb Db Dbb Cb Bb Bbb Ab Abb Gb'
      },
      'C#': {
        up: 'C# C## D# D## E# F# F## G# G## A# A## B# C#',
        down: 'C# B# B A# A G# G F# E# E D# D C#'
      },
      Cb: {
        up: 'Cb C Db D Eb Fb F Gb G Ab A Bb Cb',
        down: 'Cb Bb Bbb Ab Abb Gb Gbb Fb Eb Ebb Db Dbb Cb'
      },
    }

    Object.entries(chromaticExpected).forEach(([tonic, want]) => {
      const { up, down } = chromaticScale(findMajor(parseNote(tonic)!)!)
      const spell = (ns: Note[]) => ns.map(n => renderN(n)).join(' ')
      expect(spell(up)).toBe(want.up)
      expect(spell(down)).toBe(want.down)

      up.forEach((n, i) => i && expect(semi(n) - semi(up[i - 1])).toBe(1))
      down.forEach((n, i) => i && expect(semi(down[i - 1]) - semi(n)).toBe(1))
    })

    expect(Object.keys(chromaticExpected)).toHaveLength(keysMajor().length)
  })

  test('chromaticScaleZipMin acceptance', () => {
    const cells = (row: string) => row.trim().split(/\s+/).join(' ')
    const zipMinExpected: Record<string, string> = {
      'C ': 'C   C#  D   D#  E   F   F#  G   Ab  A   Bb  B   C',
      'G ': 'G   G#  A   A#  B   C   C#  D   Eb  E   F   F#  G',
      'F ': 'F   F#  G   G#  A   Bb  B   C   Db  D   Eb  E   F',
      'D ': 'D   D#  E   F   F#  G   G#  A   Bb  B   C   C#  D',
      'Bb': 'Bb  B   C   C#  D   Eb  E   F   Gb  G   Ab  A   Bb',
      'A ': 'A   A#  B   C   C#  D   D#  E   F   F#  G   G#  A',
      'Eb': 'Eb  E   F   F#  G   Ab  A   Bb  B   C   Db  D   Eb',
      'E ': 'E   F   F#  G   G#  A   A#  B   C   C#  D   D#  E',
      'Ab': 'Ab  A   Bb  B   C   Db  D   Eb  E   F   Gb  G   Ab',
      'B ': 'B   C   C#  D   D#  E   F   F#  G   G#  A   A#  B',
      'Db': 'Db  D   Eb  E   F   Gb  G   Ab  A   Bb  B   C   Db',
      'F#': 'F#  G   G#  A   A#  B   C   C#  D   D#  E   E#  F#',
      'Gb': 'Gb  G   Ab  A   Bb  Cb  C   Db  D   Eb  E   F   Gb',
      'C#': 'C#  D   D#  E   E#  F#  G   G#  A   A#  B   B#  C#',
      'Cb': 'Cb  C   Db  D   Eb  Fb  F   Gb  G   Ab  A   Bb  Cb',
    }

    // the same scales rotated so the first note is always the one sharing C's semitone
    const zipMinRotatedExpected: Record<string, string> = {
      'C ': 'C   C#  D   D#  E   F   F#  G   Ab  A   Bb  B   C',
      'G ': 'C   C#  D   Eb  E   F   F#  G   G#  A   A#  B   C',
      'F ': 'C   Db  D   Eb  E   F   F#  G   G#  A   Bb  B   C',
      'D ': 'C   C#  D   D#  E   F   F#  G   G#  A   Bb  B   C',
      'Bb': 'C   C#  D   Eb  E   F   Gb  G   Ab  A   Bb  B   C',
      'A ': 'C   C#  D   D#  E   F   F#  G   G#  A   A#  B   C',
      'Eb': 'C   Db  D   Eb  E   F   F#  G   Ab  A   Bb  B   C',
      'E ': 'C   C#  D   D#  E   F   F#  G   G#  A   A#  B   C',
      'Ab': 'C   Db  D   Eb  E   F   Gb  G   Ab  A   Bb  B   C',
      'B ': 'C   C#  D   D#  E   F   F#  G   G#  A   A#  B   C',
      'Db': 'C   Db  D   Eb  E   F   Gb  G   Ab  A   Bb  B   C',
      'F#': 'C   C#  D   D#  E   E#  F#  G   G#  A   A#  B   C',
      'Gb': 'C   Db  D   Eb  E   F   Gb  G   Ab  A   Bb  Cb  C',
      'C#': 'B#  C#  D   D#  E   E#  F#  G   G#  A   A#  B   B#',
      'Cb': 'C   Db  D   Eb  Fb  F   Gb  G   Ab  A   Bb  Cb  C',
    }

    const cPc = pitchClass(parseNote('C')!)
    const rotateToC = (scale: Note[]) => {
      const uniq = scale.slice(0, -1) // drop the duplicated closing octave note
      const i = uniq.findIndex(n => pitchClass(n) === cPc)
      const rot = [...uniq.slice(i), ...uniq.slice(0, i)]
      return [...rot, rot[0]] // re-close the octave
    }

    Object.entries(zipMinExpected).forEach(([tonic, want]) => {
      const scale = chromaticScaleZipMin(findMajor(parseNote(tonic.trim())!)!)
      expect(scale.map(n => renderN(n)).join(' ')).toBe(cells(want))

      const rotated = rotateToC(scale)
      expect(rotated.map(n => renderN(n)).join(' ')).toBe(cells(zipMinRotatedExpected[tonic]))
      expect(pitchClass(rotated[0])).toBe(cPc)

      scale.forEach((n, i) => {
        expect(Math.abs(n.alter)).toBeLessThanOrEqual(1)
        if (i) expect(semi(n) - semi(scale[i - 1])).toBe(1)
      })
    })

    expect(Object.keys(zipMinExpected)).toHaveLength(keysMajor().length)
    expect(Object.keys(zipMinRotatedExpected)).toHaveLength(keysMajor().length)
  })

  // "black keys": the complement of the chromatic scale against the major scale for that key —
  // flat preference: sharp only when strictly fewer accidentals, else flat
  test('black keys acceptance', () => {
    const blackKeysExpected: Record<string, string> = {
      'C ': 'Db Eb Gb Ab Bb',
      'G ': 'Ab Bb Db Eb F',
      'F ': 'Gb Ab B Db Eb',
      'D ': 'Eb F Ab Bb C',
      'Bb': 'B Db E Gb Ab',
      'A ': 'Bb C Eb F G',
      'Eb': 'E Gb A B Db',
      'E ': 'F G Bb C D',
      'Ab': 'A B D E Gb',
      'B ': 'C D F G A',
      'Db': 'D E G A B',
      'F#': 'G A C D E',
      'Gb': 'G A C D E',
      'C#': 'D E G A B',
      'Cb': 'C D F G A',
    }

    Object.entries(blackKeysExpected).forEach(([tonic, want]) => {
      const key = findMajor(parseNote(tonic.trim())!)!

      const { up, down } = chromaticScale(key)
      const black = zipT(up, [...down].reverse())
        .map(([sharp, flat]) => Math.abs(sharp.alter) < Math.abs(flat.alter) ? sharp : flat)
        .filter(n => !key.some(m => semi(normalize(m)) == semi(normalize(n))))

      expect(black.map(n => renderN(n)).join(' ')).toBe(want)
      expect(black).toHaveLength(5)
      black.forEach(n => expect(key.some(m => semi(normalize(m)) == semi(normalize(n)))).toBe(false))
    })

    expect(Object.keys(blackKeysExpected)).toHaveLength(keysMajor().length)
  })

  // every physical key (pitch class), with the key names keyCenters spells on it
  // also known as: semi -> key embeddings
  test('key names per physical key acceptance', () => {
    const physicalKeys = 'C Db/C# D Eb/D# E F Gb/F# G Ab/G# A Bb/A# B'.split(' ')
    const table = (...modes: number[]) => physicalKeys.map(physical => {
      const pc = pitchClass(parseNote(physical.split('/')[0])!)
      const names = modes.flatMap(mode => keyCenters(mode)).filter(k => pitchClass(k.root) === pc).map(renderModalKey)
      return `${physical}: ${names.join(' ')}`
    }).join('\n')

    expect(table(0)).toBe([
      'C: C',
      'Db/C#: Db C#',
      'D: D',
      'Eb/D#: Eb',
      'E: E',
      'F: F',
      'Gb/F#: F# Gb',
      'G: G',
      'Ab/G#: Ab',
      'A: A',
      'Bb/A#: Bb',
      'B: Cb B',
    ].join('\n'))

    expect(table(minorMode)).toBe([
      'C: Cm',
      'Db/C#: C#m',
      'D: Dm',
      'Eb/D#: D#m Ebm',
      'E: Em',
      'F: Fm',
      'Gb/F#: F#m',
      'G: Gm',
      'Ab/G#: Abm G#m',
      'A: Am',
      'Bb/A#: Bbm A#m',
      'B: Bm',
    ].join('\n'))

    // major and minor key sets combined: 30 keys on 12 physical keys
    expect(table(0, minorMode)).toBe([
      'C: C Cm',
      'Db/C#: Db C# C#m',
      'D: D Dm',
      'Eb/D#: Eb D#m Ebm',
      'E: E Em',
      'F: F Fm',
      'Gb/F#: F# Gb F#m',
      'G: G Gm',
      'Ab/G#: Ab Abm G#m',
      'A: A Am',
      'Bb/A#: Bb Bbm A#m',
      'B: Cb B Bm',
    ].join('\n'))
  })

  test('keyHasSemi — search by pitch-class offset', () => {
    const b = parseNote('b')!
    const f = parseNote('f')!

    expect(keysMajor().filter(k => [b, f].every(n => keyHasSemi(k, n))).map(keyCenter).map(renderN)).toStrictEqual('C F# Gb'.split(' '))
  })

  // "altered scale": every degree of the major scale except the 4th and 5th lowered by one accidental.
  // Acceptance table: how many of those notes are unspellable within allNotes() (by name/alter),
  // i.e. how far the flattening drives us past the double-flat edge of the generated note spectrum.
  test('altered scale notes outside allNotes acceptance', () => {
    const alteredExpected: [tonic: string, scale: string, outside: string, percent: number][] = [
      ['C', 'Cb Db Eb F G Ab Bb', '', 0],
      ['G', 'Gb Ab Bb C D Eb F', '', 0],
      ['F', 'Fb Gb Ab Bb C Db Eb', '', 0],
      ['D', 'Db Eb F G A Bb C', '', 0],
      ['Bb', 'Bbb Cb Db Eb F Gb Ab', 'Bbb', 1 / 7],
      ['A', 'Ab Bb C D E F G', '', 0],
      ['Eb', 'Ebb Fb Gb Ab Bb Cb Db', 'Ebb', 1 / 7],
      ['E', 'Eb F G A B C D', '', 0],
      ['Ab', 'Abb Bbb Cb Db Eb Fb Gb', 'Abb Bbb', 2 / 7],
      ['B', 'Bb C D E F# G A', '', 0],
      ['Db', 'Dbb Ebb Fb Gb Ab Bbb Cb', 'Dbb Ebb Bbb', 3 / 7],
      ['F#', 'F G A B C# D E', '', 0],
      ['Gb', 'Gbb Abb Bbb Cb Db Ebb Fb', 'Gbb Abb Bbb Ebb', 4 / 7],
      ['C#', 'C D E F# G# A B', '', 0],
      ['Cb', 'Cbb Dbb Ebb Fb Gb Abb Bbb', 'Cbb Dbb Ebb Abb Bbb', 5 / 7],
    ]

    const spectrum = new Set(allNotes().map(n => renderN(normalize(n))))
    // degrees 4 and 5 (0-indexed 3 and 4) keep their accidental, everything else drops by one
    const [fourth, fifth] = [3, 4]
    const alter = (key: Key) => key.map((n, i) => i === fourth || i === fifth ? n : addAccidental(n, -1))

    alteredExpected.forEach(([tonic, scale, outside, percent]) => {
      const altered = alter(findMajor(parseNote(tonic)!)!)
      const missing = altered.filter(n => !spectrum.has(renderN(n)))

      expect(altered.map(renderN).join(' ')).toBe(scale)
      expect(missing.map(renderN).join(' ')).toBe(outside)
      expect(missing.length / altered.length).toBeCloseTo(percent)
    })

    expect(alteredExpected).toHaveLength(keysMajor().length)

    // over all keys: 16 of 105 notes (15.24%) cannot be spelled inside allNotes(), every one a double flat
    const all = keysMajor().flatMap(alter)
    const allMissing = all.filter(n => !spectrum.has(renderN(n)))

    expect(all).toHaveLength(105)
    expect(allMissing).toHaveLength(16)
    expect(allMissing.every(n => n.alter === -2)).toBe(true)
    expect(100 * allMissing.length / all.length).toBeCloseTo(15.24, 2)
  })


  // hertz is the lossy leg: a note goes to a frequency and back, and the spelling has to survive.
  // compared as sets of rendered notes, because enharmonics returns an unordered spelling family.
  test('hertz round trip preserves the enharmonic family of every note', () => {
    const spellings = (s: number) => new Set(enharmonics(s).map(n => render(n)))

    expect(noteToHertz(parseNote('a4')!)).toBeCloseTo(440)
    expect(herzToSemi(440)).toBe(semi(parseNote('a4')!))

    allNotes().forEach(t => {
      const viaHertz = herzToSemi(noteToHertz(t))

      expect(viaHertz).toBe(semi(t))
      expect(spellings(viaHertz)).toStrictEqual(spellings(semi(t)))
    })
  })

  // the rounding in herzToSemi is what makes the round trip total: any frequency inside
  // a semitone's half-open neighbourhood collapses onto that key's spellings
  test('hertz within a quartertone of a note rounds onto that note', () => {
    const quarterUp = 2 ** (1 / 24)

    allNotes().forEach(t => {
      const hertz = noteToHertz(t)

      expect(herzToSemi(hertz * quarterUp * 0.999)).toBe(semi(t))
      expect(herzToSemi(hertz / quarterUp / 0.999)).toBe(semi(t))
      expect(semiToHertz(semi(t))).toBeCloseTo(hertz)
    })
  })

  test('modulateModalKeySemi — by semitone offset, fewest accidentals first', () => {
    const rel = (root: string, mode: number, semis: number) => {
      const mk = keyCenters(mode).find(k => renderN(k.root) === root)!
      return modulateModalKeySemi(mk, semis).map(k => renderN(k.root))
    }

    expect(rel('D', 0, 1)).toStrictEqual(['Eb'])
    expect(rel('D', 0, -1)).toStrictEqual(['Db', 'C#'])
    expect(rel('D', 0, 0)).toStrictEqual(['D'])
    expect(rel('D', 0, 12)).toStrictEqual(['D'])
    expect(rel('A', 5, -1)).toStrictEqual(['G#', 'Ab'])
    expect(modulateModalKeySemi(keyCenters(1)[0], 3).every(k => k.mode === 1)).toBe(true)
  })

  test('intervalOf — from the first note up to the second, octaves ignored, spelled', () => {
    const show = (pairs: string) => pairs.split(', ').map(p => {
      const [a, b] = p.split(' ').map(n => parseNote(n)!)
      return renderInterval(intervalOf(a, b))
    }).join(' ')

    expect(show('c e, e c, c f#, f# c, c cb, c# c, e fb, b f, c c, c5 e3')).toBe('M3 m6 A4 d5 d1 d1 d2 d5 P1 M3')
  })

  test('orderless — the interval and its inversion are one', () => {
    const between = (a: string, b: string) => renderInterval(intervalBetween(parseNote(a)!, parseNote(b)!))
    const iv = (s: string) => parseInterval(s)!

    expect([between('c', 'e'), between('e', 'c'), between('f#', 'c'), between('c#', 'c'), between('e', 'fb')].join(' ')).toBe('M3 M3 A4 A1 d2')
    expect(['M3', 'A4', 'd5', 'A1', 'd1', 'P1', 'dd7'].map(s => renderInterval(invertInterval(iv(s)))).join(' ')).toBe('m6 d5 A4 d1 A1 P1 AA2')
    expect(['m6', 'P5', 'd5', 'A7', 'd1'].map(s => renderInterval(unorderedInterval(iv(s)))).join(' ')).toBe('M3 P4 A4 d2 A1')
    expect(['M3 m6', 'M3 M6', 'A4 d5', 'A4 A4', 'd4 A5', 'd4 d5'].map(p => {
      const [a, b] = p.split(' ').map(iv)
      return equalIntervalUnordered(a, b)
    }).join(' ')).toBe('true false true true true false')
    expect(['M3', 'd5', 'P1', 'A1'].map(s => renderIntervalUnordered(iv(s))).join(' ')).toBe('M3/m6 A4/d5 P1/P8 A1/d8')
  })

  test('parseInterval — rejects qualities a step cannot have', () => {
    expect(['P1', 'A1', 'd1', 'm2', 'M3', 'd3', 'A4', 'd5', 'P5', 'dd7', 'A6', 'M4', 'P3', 'm9', 'x2'].map(s => {
      const i = parseInterval(s)
      return i ? renderInterval(i) : '-'
    }).join(' ')).toBe('P1 A1 d1 m2 M3 d3 A4 d5 P5 dd7 A6 - - - -')
  })

  test('intervalsUnordered / regularIntervals — majors (and so natural minors)', () => {
    const e = majorKey(parseNote('e')!)!

    expect(melodicMinor(e).map(renderN).join(' ')).toBe('E F# G A B C# D#')
    expect(intervalsUnordered(e).map(renderIntervalUnordered).join(' ')).toBe('m2/M7 M2/m7 m3/M6 M3/m6 P4/P5 A4/d5')
    expect(intervalsUnordered(melodicMinor(e)).map(renderIntervalUnordered).join(' ')).toBe('m2/M7 M2/m7 m3/M6 M3/m6 d4/A5 P4/P5 A4/d5')
    expect(regularIntervals().map(renderIntervalUnordered).join(' ')).toBe('m2/M7 M2/m7 m3/M6 M3/m6 P4/P5 A4/d5')
  })

  test('melodicMinors — the 15 minor keys, from the tonic', () => {
    expect(melodicMinors().map(k => k.map(renderN).join(' '))).toStrictEqual([
      'Ab Bb Cb Db Eb F G',
      'A B C D E F# G#',
      'Bb C Db Eb F G A',
      'A# B# C# D# E# F## G##',
      'B C# D E F# G# A#',
      'C D Eb F G A B',
      'C# D# E F# G# A# B#',
      'D E F G A B C#',
      'D# E# F# G# A# B# C##',
      'Eb F Gb Ab Bb C D',
      'E F# G A B C# D#',
      'F G Ab Bb C D E',
      'F# G# A B C# D# E#',
      'G A Bb C D E F#',
      'G# A# B C# D# E# F##',
    ])
    expect(['e', 'gb', 'f', 'bb', 'c', 'b#'].map(n => alteredScale(parseNote(n)!).map(renderN).join(' '))).toStrictEqual(['E F G Ab Bb C D', 'F# G A Bb C D E', 'E# F# G# A B C# D#', 'A# B C# D E F# G#', 'C Db Eb Fb Gb Ab Bb', 'B# C# D# E F# G# A#'])
  })

  test('concrete intervals — spelled pairs, unordered: C-D isn\'t D-E', () => {
    const ci = (a: string, b: string) => concreteInterval(parseNote(a)!, parseNote(b)!)

    expect([ci('c', 'e'), ci('e', 'c'), ci('c', 'f#'), ci('f#', 'c'), ci('c#', 'c')].map(renderConcreteInterval).join(', ')).toBe('C-E, C-E, C-F#, C-F#, C-C#')
    expect([ci('c', 'd'), ci('d', 'e')].map(c => renderInterval(concreteIntervalClass(c))).join(' ')).toBe('M2 M2')
    expect(concreteIntervalsUnordered(['c', 'd', 'e', 'c'].map(n => parseNote(n)!)).map(renderConcreteInterval).join(', ')).toBe('C-D, D-E, C-E')
  })

  test('irregularConcreteIntervals — E major with B altered, against every major', () => {
    const e = majorKey(parseNote('e')!)!
    const bAlt = alteredScale(parseNote('b')!)

    expect(bAlt.map(renderN).join(' ')).toBe('B C D Eb F G A')
    expect(irregularConcreteIntervals(e).length).toBe(0)
    expect(irregularConcreteIntervals(bAlt).map(renderConcreteInterval)).toStrictEqual(['B-Eb'])
    expect(irregularConcreteIntervals([...e, ...bAlt]).map(c => `${renderConcreteInterval(c)} ${renderIntervalUnordered(concreteIntervalClass(c))}`)).toStrictEqual([
      'C-C# A1/d8', 'D-D# A1/d8', 'Eb-E A1/d8', 'F-F# A1/d8', 'G-G# A1/d8',
      'D#-Eb d2/A7',
      'C-D# A2/d7', 'Eb-F# A2/d7', 'F-G# A2/d7',
      'C#-Eb d3/A6', 'D#-F d3/A6',
      'Eb-G# A3/d6',
      'C#-F d4/A5', 'D#-G d4/A5', 'G#-C d4/A5', 'B-Eb d4/A5',
    ])
  })

  test('dominantAlteredIrregulars — each irregular interval with the majors it comes from, flattest first', () => {
    expect(dominantAlteredIrregulars().map(x => `${renderConcreteInterval(x.interval)}: ${x.keys.map(renderN).join(' ')}`)).toStrictEqual([
      'Cb-C: Cb C',
      'C-C#: Ab Eb Bb D A E B C#',
      'Db-D: Cb Gb Db F C D',
      'D-D#: Bb E B F# C#',
      'Eb-E: Cb Gb Db Ab Eb F C G D E',
      'E-E#: F# C#',
      'Fb-F: F',
      'F-F#: Db Ab Eb Bb G D A E F#',
      'Gb-G: Cb Gb F G',
      'G-G#: Eb Bb A E B F#',
      'Ab-A: Cb Gb Db Ab F C G A',
      'A-A#: B F# C#',
      'Bb-B: Gb Db Ab Eb Bb C G D A B',
      'B-B#: C#',
      'Cb-C#: Gb',
      'Db-D#: Ab',
      'Eb-E#: Bb',
      'Fb-F#: Cb',
      'Gb-G#: Db',
      'Ab-A#: Eb',
      'C#-Db: Gb Ab D',
      'D#-Eb: Ab Bb E',
      'E-Fb: Cb F',
      'E#-F: Bb F#',
      'F#-Gb: Cb Db G',
      'G#-Ab: Db Eb A',
      'A#-Bb: Eb B',
      'B-Cb: Gb C',
      'B#-C: C#',
      'Cb-D: Cb Gb C',
      'C-D#: Ab Bb E B C#',
      'Db-E: Cb Gb Db Ab F C D',
      'D-E#: Bb F# C#',
      'Eb-F#: Cb Db Ab Eb Bb G D E',
      'Fb-G: Cb F',
      'F-G#: Db Eb Bb A E F#',
      'Gb-A: Cb Gb Db F G',
      'G-A#: Eb B F#',
      'Ab-B: Gb Db Ab Eb C G A',
      'A-B#: C#',
      'Bb-C#: Gb Ab Eb Bb D A B',
      'C#-Eb: Gb Ab Eb Bb D E',
      'D-Fb: Cb F',
      'D#-F: Ab Bb E F#',
      'E-Gb: Cb Gb Db F G',
      'E#-G: Bb F#',
      'F#-Ab: Cb Db Ab Eb G A',
      'G#-Bb: Db Eb Bb A B',
      'A-Cb: Cb Gb C',
      'A#-C: Eb B C#',
      'B-Db: Gb Db Ab C D',
      'B#-D: C#',
      'Cb-E: Cb Gb C',
      'C-E#: Bb C#',
      'Db-F#: Cb Db Ab D',
      'Eb-G#: Db Eb Bb E',
      'Fb-A: Cb F',
      'F-A#: Eb F#',
      'Gb-B: Gb Db G',
      'Ab-C#: Gb Ab Eb A',
      'Bb-D#: Ab Bb B',
      'C-Fb: Cb F',
      'C#-F: Gb Ab Eb Bb D A E F#',
      'D-Gb: Cb Gb Db F G',
      'D#-G: Ab Bb E B F#',
      'E-Ab: Cb Gb Db Ab Eb F C G A',
      'E#-A: Bb F# C#',
      'F#-Bb: Cb Db Ab Eb Bb G D A B',
      'G-Cb: Cb Gb C',
      'G#-C: Db Eb Bb A E B C#',
      'A-Db: Cb Gb Db Ab F C D',
      'A#-D: Eb B F# C#',
      'B-Eb: Gb Db Ab Eb Bb C G D E',
      'B#-E: C#',
      'Cb-F#: Cb',
      'Db-G#: Db',
      'Eb-A#: Eb',
      'Gb-C#: Gb',
      'Ab-D#: Ab',
      'Bb-E#: Bb',
    ])
  })

  test('modeScale / scaleSemis — the key read from the mode root, and its semitones above it', () => {
    const scale = (s: string) => modeScale(parseModalKey(s)!)

    expect(scale('Cm').map(renderN).join(' ')).toBe('C D Eb F G Ab Bb')
    expect(scaleSemis(scale('Cm')).join(' ')).toBe('0 2 3 5 7 8 10')
    expect(scale('DbM3').map(renderN).join(' ')).toBe('Db Eb F G Ab Bb C')
    expect(scaleSemis(scale('DbM3')).join(' ')).toBe('0 2 4 6 7 9 11')
    // the key itself is left as it was
    expect(parseModalKey('Cm')!.key.map(renderN).join(' ')).toBe('Eb F G Ab Bb C D')
    expect([minorMode, lydianMode].join(' ')).toBe('5 3')
  })

  test('renderModalKey / parseModalKey round trip', () => {
    expect(renderModalKey(parseModalKey('D')!)).toBe('D')
    expect(renderModalKey(parseModalKey('Bm')!)).toBe('Bm')
    expect(renderModalKey(parseModalKey('EM1')!)).toBe('EM1')
    expect(parseModalKey('Bm')!.relativeMajor).toStrictEqual(parseModalKey('D')!.root)
    expect(parseModalKey('M0')).toBeUndefined()
    expect(parseModalKey('D#')).toBeUndefined()

    directRange(0, 6).forEach(mode => keyCenters(mode).forEach(mk => {
      expect(parseModalKey(renderModalKey(mk))).toStrictEqual(mk)
    }))
  })

  test('parseModalKey with a degree rotates the key\'s own scale, major and minor alike', () => {
    const rendered = (s: string) => renderModalKey(parseModalKey(s)!)

    expect(['Dd1', 'Dd2', 'Dd5', 'Dd7'].map(rendered).join(' ')).toBe('D EM1 AM4 C#M6')
    expect(['Bmd1', 'Bmd2', 'Bmd3', 'Bmd7'].map(rendered).join(' ')).toBe('Bm C#M6 D AM4')
    expect(['EM1d1', 'EM1d7'].map(rendered).join(' ')).toBe('EM1 D')
    expect(parseModalKey('Bmd2')).toStrictEqual(parseModalKey('C#M6'))
    expect(parseModalKey('Dd0')).toBeUndefined()
    expect(parseModalKey('Dd8')).toBeUndefined()
  })

  test('modulateModalKeyString', () => {
    expect(modulateModalKeyString('D', '+1')).toBe('Eb')
    expect(modulateModalKeyString('D', '-1')).toBe('Db')
    expect(modulateModalKeyString('D', 'sub')).toBe('Bbm')
    expect(modulateModalKeyString('D', '+6')).toBe('Ab')
    expect(modulateModalKeyString('Bm', '+1')).toBe('Cm')
    expect(modulateModalKeyString('Am', 'sub')).toBe('Fm')
    expect(modulateModalKeyString('EM1', '-1')).toBe('EbM1')
    expect(modulateModalKeyString('X', '+1')).toBeUndefined()
  })
  test('equivalence classes', () => {
    const keys = keyCenters().map(renderModalKey)
    expect(keys.join(' ')).toBe('Cb C Db C# D Eb E F F# Gb G Ab A Bb B')
    expect(keys.map(k => equivalenceIndex(parseNote(k)!, 3)).join(' ')).toBe('2 0 1 1 2 0 1 2 0 0 1 2 0 1 2')
    expect(filterEquivalent(keys, 'hd-L').join(' ')).toBe('C Eb F# Gb A')
    expect(filterEquivalent(keys, 'hd-M').join(' ')).toBe('Db C# E G Bb')
    expect(filterEquivalent(keys, 'hd-H').join(' ')).toBe('Cb D F Ab B')
    expect(filterEquivalent(keys, 'hd-all').join(' ')).toBe(keys.join(' '))
    expect(filterEquivalent(['Bm', 'EM1', 'Ebm'], 'hd-L').join(' ')).toBe('Ebm')
  })
})
