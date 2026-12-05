import { describe, expect, test } from 'vitest'
import { backingPass, parseFragment, parseProgression, styles, voicingChoices } from './Backing'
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
