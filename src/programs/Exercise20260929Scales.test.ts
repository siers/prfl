import { expect, test } from 'vitest'
import { gen, opposite, respell } from './Exercise20260929Scales'
import { findMajor, parseNote, render } from '../lib/ToneLib'

test('Exercise20260929Scales', () => {
  expect(true).toBe(true)
  gen()
  // console.log(gen())
})

test('respell', () => {
  const key = (k: string, spelling: string) => findMajor(parseNote(k)!)!.map(n => render(respell(n, spelling), false)).join(' ')

  expect(key('gb', '#')).toBe('F# G# A# B C# D# F')
  expect(key('f#', 'b')).toBe('Gb Ab Bb B Db Eb F')
  expect(key('f#', '#')).toBe('F# G# A# B C# D# E#')
  expect(key('eb', '♮')).toBe('Eb F G Ab Bb C D')
  expect(render(respell(parseNote('cb5')!, '#'))).toBe('B4')
  expect(render(respell(parseNote('b#4')!, 'b'))).toBe('C5')
})

test('gen with a spelling keeps to its side', () => {
  const sharps = gen({ key: ['gb'], spelling: ['#'], pos: ['3'] })
  const flats = gen({ key: ['f#'], spelling: ['b'], pos: ['3'] })
  expect(sharps).not.toMatch(/es/)
  expect(flats).not.toMatch(/is/)
})

test('respell rand#b mixes sides per note', () => {
  const spellings = new Set(Array.from({ length: 50 }, () => render(respell(parseNote('eb4')!, 'rand#b'))))
  expect(spellings).toStrictEqual(new Set(['Eb4', 'D#4']))
})

test('opp writes a key on the other side', () => {
  const key = (k: string) => {
    const notes = findMajor(parseNote(k)!)!
    return notes.map(n => render(respell(n, opposite(notes)), false)).join(' ')
  }

  expect(key('d')).toBe('D E Gb G A B Db')
  expect(key('eb')).toBe('D# F G G# A# C D')
  expect(key('c')).toBe('C D E F G A B')
  expect(gen({ key: ['a'], spelling: ['opp'], pos: ['3'] })).not.toMatch(/is/)
})

test('flip randWhole is the whole fw or the whole bw', () => {
  const fields = (flip: string) => ({ key: ['d'], pos: ['1'], flip: [flip] })
  const outs = new Set(Array.from({ length: 50 }, () => gen(fields('randWhole'))))
  expect([...outs].sort()).toEqual([gen(fields('bw')), gen(fields('fw'))].sort())
})
