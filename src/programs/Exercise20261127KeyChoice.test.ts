import { describe, expect, test } from 'vitest'
import { evalContents, rotateInterpolableLine } from './RandomizeLang'
import type { RenderLine } from './RandomizeLangTypes'
import { keysOf } from './Exercise20261127RootMotions'
import { progression } from './Exercise20261127KeyChoice'
import { itemMetroChords } from './RandomizeState'

const fields = (line: RenderLine): Record<string, string[]> =>
  Object.fromEntries((line.source?.substitutions || []).map(s => [s.tag ?? '', s.contents]))

const card = (args = '') => evalContents(`Keys: [keyChoice(${args})]`)[0]

const majors = 'A Ab B Bb C C# Cb D Db E Eb F F# G Gb'
const minors = 'A#m Abm Am Bbm Bm C#m Cm D#m Dm Ebm Em F#m Fm G#m Gm'
const rmTags = ['mode', 'size', 'dir', 'seed', 'eqOrder', 'eq', 'eqFrom']

// which key set a list is, or `rm` for a RootMotions chain
const shape = (f: Record<string, string[]>) => {
  const sorted = [...f.keys].sort().join(' ')
  const rmEmpty = rmTags.every(t => f[t].length === 0)
  if (rmEmpty) return sorted === minors ? 'minors' : sorted === majors ? 'majors' : sorted === [...majors.split(' '), ...minors.split(' ')].sort().join(' ') ? 'both' : sorted
  return f.keys.every((k, i) => k === keysOf({ ...f, keys: [f.keys[0]] })[i]) ? 'rm' : `bad rm ${f.keys.join(' ')}`
}

describe('keyChoice', () => {
  test('starts on kMaj by default, or on the given choice', () => {
    expect([fields(card()).k, fields(card(`'kRm'`)).k, fields(card(`'kMinmaj'`)).k]).toStrictEqual([
      ['kMaj', 'kMinmaj', 'kRm', 'kMin'],
      ['kRm', 'kMin', 'kMaj', 'kMinmaj'],
      ['kMinmaj', 'kRm', 'kMin', 'kMaj'],
    ])
  })

  test('a key list leaves the RootMotions tags empty; kRm fills them', () => {
    expect(shape(fields(card()))).toBe('majors')
    expect(shape(fields(card(`'kMin'`)))).toBe('minors')
    expect(shape(fields(card(`'kMinmaj'`)))).toBe('both')
    expect(shape(fields(card(`'kRm'`)))).toBe('rm')
  })

  test('every tag but k is rebuilt by a click on k', () => {
    const tags = (card().source?.substitutions || []).map(s => `${s.tag}:${(s.tags || []).includes('deps-k')}`)
    expect(tags).toStrictEqual(['k:false', 'back:false', 'chords:true', 'mode:true', 'size:true', 'dir:true', 'seed:true', 'eqOrder:true', 'eq:true', 'eqFrom:true', 'keysFrom:true', 'br:true', 'keys:true'])
  })

  test('clicking k walks the choices, round and back, each consistent', () => {
    for (let i = 0; i < 20; i++) {
      let line = card(`'kMin'`)
      const seen: string[] = []
      for (let j = 0; j < 5; j++) {
        seen.push(`${fields(line).k[0]}:${shape(fields(line))}`)
        line = rotateInterpolableLine(line, 'k')
      }
      expect(seen).toStrictEqual(['kMin:minors', 'kMaj:majors', 'kMinmaj:both', 'kRm:rm', 'kMin:minors'])
    }
  })

  test('under kRm the RootMotions clicks work as on their own card; ⏩ steps the keys under any choice', () => {
    for (let i = 0; i < 20; i++) {
      let line = card(`'kRm'`)
      for (const tag of ['mode', 'size', 'dir', 'seed', 'eq', 'keys', null, 'eqOrder']) {
        line = rotateInterpolableLine(line, tag)
        expect(shape(fields(line))).toBe('rm')
      }
      line = rotateInterpolableLine(line, 'k')
      const before = fields(line)
      const after = fields(rotateInterpolableLine(line))
      expect(after.keys).toStrictEqual([...before.keys.slice(1), before.keys[0]])
    }
  })

  test('progression: a bar of each tonic seventh chord', () => {
    expect([progression(['C', 'Am', 'F#', 'Ebm']), progression([])]).toStrictEqual(['| C^7 | A-7 | F#^7 | Eb-7 |', ''])
  })

  test('noBack by default leaves chords empty, so no chart; back charts the keys as they stand', () => {
    for (const choice of [`'kMaj'`, `'kMinmaj'`, `'kRm'`]) {
      let line = card(choice)
      expect([fields(line).back, fields(line).chords, itemMetroChords(line)]).toStrictEqual([['noBack', 'back'], [''], null])
      line = rotateInterpolableLine(rotateInterpolableLine(line), 'keys')
      const keys = fields(line).keys
      line = rotateInterpolableLine(line, 'back')
      expect([fields(line).back[0], fields(line).keys, fields(line).chords]).toStrictEqual(['back', keys, [progression(keys)]])
      expect(itemMetroChords(line)?.bars.length).toBe(keys.length)
      line = rotateInterpolableLine(line, 'back')
      expect([fields(line).back[0], fields(line).chords]).toStrictEqual(['noBack', ['']])
    }
  })

  test('under back, ⏩ leaves the chords; a click that redraws the keys redraws them too', () => {
    for (let i = 0; i < 20; i++) {
      let line = rotateInterpolableLine(card(`'kMin'`), 'back')
      const chords = fields(line).chords
      line = rotateInterpolableLine(rotateInterpolableLine(line), 'keys')
      expect(fields(line).chords).toStrictEqual(chords)
      for (const tag of ['k', 'k', 'k', 'size', 'seed', 'eqOrder', 'eq', 'mode', 'dir', 'k']) {
        line = rotateInterpolableLine(line, tag)
        expect([fields(line).back[0], fields(line).chords]).toStrictEqual(['back', [progression(fields(line).keys)]])
      }
    }
  })
})
