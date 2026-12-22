import { describe, expect, test } from 'vitest'
import { BackingPhase, BackingRange, backingPass, chordAfter, planPass, Progression, parseFragment, parseProgression, spanPass, spellChord, stretchProgression, styles, voicingChoices, wholeSpan } from './Backing'
import { seededRandom } from './Random'

const style = styles['medium-swing']
const render = (events: { time: number, midi: number }[]) =>
  events.map(e => `${e.time.toFixed(2)}:${e.midi}`).join(' ')

describe('parseProgression', () => {
  test('splits bars, shares beats, repeats with %', () => {
    const { progression, errors } = parseProgression('| D-7 G7 | C^7/E | % | n | F A7 D-7 |')
    expect(errors).toEqual([])
    expect(JSON.stringify(progression.bars)).toBe(JSON.stringify([
      [{ name: 'D-7', root: 2, quality: '-7', at: 0, beats: 2 }, { name: 'G7', root: 7, quality: '7', at: 2, beats: 2 }],
      [{ name: 'C^7/E', root: 0, quality: '^7', bass: 4, at: 0, beats: 4 }],
      [{ name: 'C^7/E', root: 0, quality: '^7', bass: 4, at: 0, beats: 4 }],
      [],
      [{ name: 'F', root: 5, quality: '', at: 0, beats: 2 }, { name: 'A7', root: 9, quality: '7', at: 2, beats: 1 }, { name: 'D-7', root: 2, quality: '-7', at: 3, beats: 1 }],
    ]))
  })

  test('reports unknown chords', () => {
    expect(parseProgression('| H7 |').errors).toEqual(['unknown chord "H7"'])
  })

  test('other spellings are kept as the tables spell them', () => {
    const { progression, errors } = parseProgression('| Cmaj7 Fm7 | BbΔ | Bø7 E7b9 | Am(maj7)/G |')
    expect(errors).toEqual([])
    expect(progression.bars.flat().map(c => `${c.name}:${c.root}:${c.quality}${c.bass === undefined ? '' : `:${c.bass}`}`).join(' '))
      .toBe('C^7:0:^7 F-7:5:-7 Bb^7:10:^7 Bh7:11:h7 E7b9:4:7b9 A-^7/G:9:-^7:7')
  })
})

test('spellChord: the major 7th, minor, half-diminished, diminished and augmented spellings', () => {
  const written = [
    'Cmaj7', 'CMaj7', 'Cma7', 'CM7', 'CΔ7', 'CΔ', 'C^', 'Cmaj9', 'CM13', 'Cmaj7#11', 'Cmaj', 'CM',
    'Cm', 'Cm7', 'Cmi7', 'Cmin7', 'C−7', 'Cm7b5', 'CmM7', 'Cm(maj7)', 'Cm^7', 'C-maj7', 'Cm6',
    'Cø', 'Cø7', 'C°', 'C°7', 'Cdim', 'Cdim7', 'Caug', 'Caug7',
    'C', 'C7', 'C^7', 'C-7', 'Ch7', 'Co7', 'C+', 'C7sus', 'F#maj7/A#', 'Ebm7/Db', 'H7',
  ]
  expect(written.map(w => `${w}=${spellChord(w)}`).join(' ')).toBe([
    'Cmaj7=C^7 CMaj7=C^7 Cma7=C^7 CM7=C^7 CΔ7=C^7 CΔ=C^7 C^=C^7 Cmaj9=C^9 CM13=C^13 Cmaj7#11=C^7#11 Cmaj=C CM=C',
    'Cm=C- Cm7=C-7 Cmi7=C-7 Cmin7=C-7 C−7=C-7 Cm7b5=C-7b5 CmM7=C-^7 Cm(maj7)=C-^7 Cm^7=C-^7 C-maj7=C-^7 Cm6=C-6',
    'Cø=Ch Cø7=Ch7 C°=Co C°7=Co7 Cdim=Co Cdim7=Co7 Caug=C+ Caug7=C+7',
    'C=C C7=C7 C^7=C^7 C-7=C-7 Ch7=Ch7 Co7=Co7 C+=C+ C7sus=C7sus F#maj7/A#=F#^7/A# Ebm7/Db=Eb-7/Db H7=H7',
  ].join(' '))
})

describe('stretchProgression', () => {
  const show = (p: Progression) => p.bars.map(bar => bar.length === 0 ? 'n' : bar.map(c => `${c.name}@${c.at}+${c.beats}`).join(' ')).join(' | ')

  test('doubles every chord, a split bar into a bar each', () => {
    const { progression } = parseProgression('| D-7 G7 | C^7 | n | F A7 D-7 |')
    expect(show(stretchProgression(progression, 2)))
      .toBe('D-7@0+4 | G7@0+4 | C^7@0+4 | C^7@0+4 | n | n | F@0+4 | A7@0+2 D-7@2+2')
  })

  test('a chord crossing a barline is written in both bars', () => {
    const { progression } = parseProgression('| C F |')
    progression.bars[0] = [{ ...progression.bars[0][0], beats: 3 }, { ...progression.bars[0][1], at: 3, beats: 1 }]
    expect(show(stretchProgression(progression, 2))).toBe('C@0+4 | C@0+2 F@2+2')
  })
})

test('parseFragment pairs note-ons with note-offs, skipping length markers', () => {
  expect(JSON.stringify(parseFragment('00 91 R24 64 83 60 81 R24 00 00 90 30 00 82 40 80 30 40')))
    .toBe(JSON.stringify([{ note: 'R24', time: 0, duration: 1, velocity: 100 / 127 }]))
})

test('voicings sit in the piano register, top note near ¾ of it', () => {
  expect(JSON.stringify(voicingChoices('-7', 2).best)).toBe('[[50,60,65,69],[53,60,62,65,69]]')
})

test('a seeded pass', () => {
  const { progression } = parseProgression('| D-7 G7 | C^7 | % |')
  const events = backingPass(style, progression, seededRandom(1))
  expect(render(events.filter(e => e.part === 'bass')))
    .toBe('0.00:38 1.00:45 2.00:31 3.00:31 4.00:36 5.00:43 6.00:40 7.00:41 7.71:43 8.00:36 9.00:38 10.00:40 11.00:43')
  expect(render(events.filter(e => e.part === 'piano').slice(0, 10)))
    .toBe('1.02:60 1.02:53 1.03:62 1.03:69 1.03:65 2.03:53 2.03:67 2.03:59 2.04:55 2.04:62')
})

describe('spanPass', () => {
  const { progression } = parseProgression('| D-7 G7 | C^7 | n | F^7 |')
  const cues = (pass: ReturnType<typeof spanPass>) =>
    pass.cues.map(c => `${c.time}:${c.at.bar}.${c.at.chord}`).join(' ')
  const window = (pass: ReturnType<typeof spanPass>) =>
    pass.notes.every(n => n.time >= 0 && n.time + n.duration <= pass.beats + 1e-6)

  test('the whole progression', () => {
    const pass = spanPass(style, progression, wholeSpan(progression), seededRandom(1))
    expect([cues(pass), pass.beats, window(pass)].join(' | ')).toBe('0:0.0 2:0.1 4:1.0 8:2.-1 12:3.0 | 16 | true')
  })

  test('from a chord mid-bar', () => {
    const pass = spanPass(style, progression, wholeSpan(progression), seededRandom(1), { bar: 0, chord: 1 })
    expect([cues(pass), pass.beats, window(pass)].join(' | ')).toBe('0:0.1 2:1.0 6:2.-1 10:3.0 | 14 | true')
  })

  test('a stretch, notes cut to it', () => {
    const pass = spanPass(style, progression, { from: { bar: 0, chord: 1 }, to: { bar: 1, chord: 0 } }, seededRandom(1))
    expect([cues(pass), pass.beats, window(pass), render(pass.notes.filter(e => e.part === 'bass'))].join(' | '))
      .toBe('0:0.1 2:1.0 | 6 | true | 0.00:31 1.00:31 2.00:36 3.00:43 4.00:40 5.00:41 5.71:43')
  })
})

describe('planPass', () => {
  test('a range past the end of the progression plays the whole', () => {
    const { progression } = parseProgression('| C F | G |')
    const inside = { bar: 0, chord: 1 }
    const outside = [{ bar: 2, chord: 0 }, { bar: 1, chord: 1 }]
    const ranges = outside.flatMap((at): BackingRange[] => [
      { kind: 'from', start: at },
      { kind: 'loop', span: { from: inside, to: at } },
      { kind: 'loop', span: { from: inside, to: inside }, start: at },
    ])
    expect(ranges.map(range => planPass(progression, range, 'first', false)))
      .toStrictEqual(ranges.map(() => ({ span: wholeSpan(progression), start: undefined, phase: 'looping' })))
  })

  const { progression } = parseProgression('| D-7 G7 | C^7 | n | F^7 |')
  const at = (a?: { bar: number, chord: number }) => a ? `${a.bar}.${a.chord}` : '-'
  // The spans of the next passes, the release coming before the pass at `releaseAt`.
  const passes = (range: BackingRange, count: number, releaseAt: number) => {
    let phase: BackingPhase = 'first'
    return Array.from({ length: count }, (_, i) => {
      const plan = planPass(progression, range, phase, i >= releaseAt)
      phase = plan.phase
      return `${at(plan.span.from)}-${at(plan.span.to)}${plan.start ? `@${at(plan.start)}` : ''}`
    }).join(' ')
  }
  const loop: BackingRange = { kind: 'loop', span: { from: { bar: 0, chord: 1 }, to: { bar: 1, chord: 0 } } }

  test('a loop repeats its span, its first pass from its start', () => {
    expect(passes({ ...loop, start: { bar: 1, chord: 0 } }, 3, 99)).toBe('0.1-1.0@1.0 0.1-1.0 0.1-1.0')
  })

  test('released, it goes on from the chord after the loop to the end, then plays the whole', () => {
    expect(passes(loop, 5, 2)).toBe('0.1-1.0 0.1-1.0 2.-1-3.0 0.0-3.0 0.0-3.0')
  })

  test('released before the first pass, the first pass still plays the loop', () => {
    expect(passes(loop, 3, 0)).toBe('0.1-1.0 2.-1-3.0 0.0-3.0')
  })

  test('a loop ending on the last chord goes on with the whole', () => {
    expect(passes({ kind: 'loop', span: { from: { bar: 3, chord: 0 }, to: { bar: 3, chord: 0 } } }, 3, 1)).toBe('3.0-3.0 0.0-3.0 0.0-3.0')
  })

  test('the whole and a start chord are not loops: a release changes nothing', () => {
    expect(`${passes({ kind: 'whole' }, 2, 0)} | ${passes({ kind: 'from', start: { bar: 1, chord: 0 } }, 2, 0)}`)
      .toBe('0.0-3.0 0.0-3.0 | 0.0-3.0@1.0 0.0-3.0')
  })

  test('chordAfter steps through bars and N.C., null after the last', () => {
    const after = (a: { bar: number, chord: number }) => { const n = chordAfter(progression, a); return n ? at(n) : 'null' }
    expect([after({ bar: 0, chord: 0 }), after({ bar: 0, chord: 1 }), after({ bar: 1, chord: 0 }), after({ bar: 2, chord: -1 }), after({ bar: 3, chord: 0 })].join(' '))
      .toBe('0.1 1.0 2.-1 3.0 null')
  })
})
