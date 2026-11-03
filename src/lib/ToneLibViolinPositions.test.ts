import { describe, expect, test } from 'vitest'
import { positions } from './ToneLibViolinPositions.ts'
import { strings } from './ToneLibViolin.ts'
import { parseNote, render, semi, stepN } from './ToneLib.ts'

// The number a position name or prose carries: "2a" and "low 2nd" are 2.
const number = (s: string): number | null => {
  if (s == 'open') return 0
  if (s == 'half position') return 1
  const match = s.match(/\d+/)
  return match ? parseInt(match[0]) : null
}

describe('positions', () => {
  test('covers every string', () => {
    expect(Object.keys(positions)).toStrictEqual(strings.map(s => s.name))
  })

  test('a string\'s rows are its semitones, open string to the second octave', () => {
    const semis = Object.fromEntries(strings.map(s => [s.name, positions[s.name].map(p => p.semi)]))
    expect(semis).toStrictEqual(Object.fromEntries(strings.map(s => [s.name, [...Array(25).keys()]])))
  })

  test('every string carries the same position names', () => {
    const names = (ps: typeof positions.D) => ps.map(p => [p.prose, p.name])
    const wrong = strings.filter(s => JSON.stringify(names(positions[s.name])) != JSON.stringify(names(positions.D)))
    expect(wrong.map(s => s.name)).toStrictEqual([])
  })

  test('every spelling of a tone sounds that many semitones above the open string', () => {
    const wrong = strings.flatMap(s => positions[s.name].flatMap(p => p.tone
      .filter(t => parseNote(t) === null || semi(parseNote(t)!) != semi(s.base) + p.semi)
      .map(t => `${s.name} ${p.semi}: ${t}`)))
    expect(wrong).toStrictEqual([])
  })

  test('a name and its prose carry the same position number', () => {
    const wrong = positions.D
      .filter(p => p.name !== null && p.prose !== null && number(p.name) != number(p.prose))
      .map(p => `${p.semi}: ${p.name} / ${p.prose}`)
    expect(wrong).toStrictEqual([])
  })

  // The Nth position takes its letter N steps above the open string: 2a and 2b
  // on D are both an F, natural or sharp.
  test('a named position is spelled on the letter its number steps up to', () => {
    const wrong = strings.flatMap(s => positions[s.name]
      .filter(p => p.name !== null)
      .filter(p => {
        const letter = render(stepN(s.base, number(p.name!)!), false)
        return !p.tone.some(t => parseNote(t)!.name.toUpperCase() == letter)
      })
      .map(p => `${s.name} ${p.semi}: ${p.name} ${p.tone.join('/')}`))
    expect(wrong).toStrictEqual([])
  })
})
