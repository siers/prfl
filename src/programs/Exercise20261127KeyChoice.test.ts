import { describe, expect, test } from 'vitest'
import { evalContents, rerollSubstitution, rotateInterpolableLine } from './RandomizeLang'
import type { RenderLine } from './RandomizeLangTypes'
import { keysOf } from './Exercise20261127RootMotions'
import { isRotation, progression } from './Exercise20261127KeyChoice'
import { itemMetroChords } from './RandomizeState'

const fields = (line: RenderLine): Record<string, string[]> =>
  Object.fromEntries((line.source?.substitutions || []).map(s => [s.tag ?? '', s.contents]))

const card = (args = '') => evalContents(`Keys: [keyChoice(${args})]`)[0]

const majors = 'A Ab B Bb C C# Cb D Db E Eb F F# G Gb'
const minors = 'A#m Abm Am Bbm Bm C#m Cm D#m Dm Ebm Em F#m Fm G#m Gm'
const rmTags = ['mode', 'size', 'dir', 'rng', 'eqOrder', 'eq', 'eqFrom']

// which key set a list is, or `rm` for a RootMotions chain
const shape = (f: Record<string, string[]>) => {
  const sorted = [...f.keys].sort().join(' ')
  const rmEmpty = rmTags.every(t => f[t].length === 0)
  if (rmEmpty) return sorted === minors ? 'minors' : sorted === majors ? 'majors' : sorted === [...majors.split(' '), ...minors.split(' ')].sort().join(' ') ? 'both' : sorted
  // a rebuild from one of its keys, rotated by ⏩: under eqAll that key heads its class, not the list
  const rebuilt = f.keys.some((_k, i) => {
    const from = [...f.keys.slice(i), ...f.keys.slice(0, i)]
    return from.every((k, j) => k === keysOf({ ...f, keys: [from[0]] })[j])
  })
  return rebuilt ? 'rm' : `bad rm ${f.keys.join(' ')}`
}

describe('keyChoice', () => {
  test('written `nonrotated`, ⏩ leaves every field alone, the keys too; a click on `keys` still rotates them', () => {
    const plain = card(`'kRm'`)
    const held = evalContents(`Keys: [keyChoice('kRm')]:nonrotated`)[0]

    expect(fields(rotateInterpolableLine(plain)).keys).toStrictEqual([...fields(plain).keys.slice(1), fields(plain).keys[0]])
    expect(fields(rotateInterpolableLine(held))).toStrictEqual(fields(held))
    expect(fields(rotateInterpolableLine(held, 'keys')).keys).toStrictEqual([...fields(held).keys.slice(1), fields(held).keys[0]])
  })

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
    expect(tags).toStrictEqual(['fold:false', 'k:false', 'back:false', 'qual:true', 'chords:true', 'mode:true', 'size:true', 'dir:true', 'rng:true', 'eqOrder:true', 'eq:true', 'eqFrom:true', 'keysFrom:true', 'br:true', 'keys:true'])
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
      for (const tag of ['mode', 'size', 'dir', 'rng', 'eq', 'keys', null, 'eqOrder']) {
        line = rotateInterpolableLine(line, tag)
        expect(shape(fields(line))).toBe('rm')
      }
      line = rotateInterpolableLine(line, 'k')
      const before = fields(line)
      const after = fields(rotateInterpolableLine(line))
      expect(after.keys).toStrictEqual([...before.keys.slice(1), before.keys[0]])
    }
  })

  test('progression: a bar of each key\'s chord, its triad, with its seventh, or its V7', () => {
    const keys = ['C', 'Am', 'F#', 'Gb', 'Ebm', 'D#m', 'Cb']
    expect([progression(keys), progression(keys, 'add7'), progression(keys, 'dom'), progression([])]).toStrictEqual([
      '| C | A- | F# | Gb | Eb- | D#- | Cb |',
      '| C^7 | A-7 | F#^7 | Gb^7 | Eb-7 | D#-7 | Cb^7 |',
      '| G7 | E7 | C#7 | Db7 | Bb7 | A#7 | Gb7 |',
      '',
    ])
  })

  test('progression: pfx2, pfx5 and pfx25 lead into each key\'s seventh chord by its ii, its V7 or both, held two bars after both', () => {
    const keys = ['C', 'Am', 'F#', 'Ebm']
    expect([progression(keys, 'pfx2'), progression(keys, 'pfx5'), progression(keys, 'pfx25')]).toStrictEqual([
      '| D-7 | C^7 | Bh7 | A-7 | G#-7 | F#^7 | Fh7 | Eb-7 |',
      '| G7 | C^7 | E7 | A-7 | C#7 | F#^7 | Bb7 | Eb-7 |',
      '| D-7 | G7 | C^7 | C^7 | Bh7 | E7 | A-7 | A-7 | G#-7 | C#7 | F#^7 | F#^7 | Fh7 | Bb7 | Eb-7 | Eb-7 |',
    ])
  })

  test('progression: pfxAlt leads into each key\'s seventh chord by its altered V7', () => {
    expect(progression(['C', 'Am', 'F#', 'Ebm'], 'pfxAlt'))
      .toBe('| G7alt | C^7 | E7alt | A-7 | C#7alt | F#^7 | Bb7alt | Eb-7 |')
  })

  test('progression: pfxDim leads into each key\'s seventh chord by the diminished seventh on its leading tone, double sharps respelled', () => {
    expect(progression(['C', 'Am', 'F#', 'Cb', 'Ebm', 'G#m', 'D#m', 'A#m'], 'pfxDim'))
      .toBe('| Bo7 | C^7 | G#o7 | A-7 | E#o7 | F#^7 | Bbo7 | Cb^7 | Do7 | Eb-7 | Go7 | G#-7 | Do7 | D#-7 | Ao7 | A#-7 |')
  })

  test('a card stored with the old quals takes the new ones on a k click, keeping its qual', () => {
    let line = rotateInterpolableLine(card(`'kRm'`), 'qual')
    line = { ...line, source: { ...line.source!, substitutions: line.source!.substitutions!.map(s => s.tag === 'qual' ? { ...s, contents: ['add7', 'dom', 'id'] } : s) } }
    line = rotateInterpolableLine(line, 'k')
    expect(fields(line).qual).toStrictEqual(['add7', 'dom', 'pfx2', 'pfx5', 'pfx25', 'pfxAlt', 'pfxDim', 'id'])
  })

  test('qual shows under every choice, id by default, and keeps its choice across k clicks', () => {
    let line = rotateInterpolableLine(card(`'kMin'`), 'back')
    const seen: string[] = []
    for (let j = 0; j < 4; j++) {
      const f = fields(line)
      seen.push(`${f.k[0]}:${f.qual.join(' ')}:${f.chords[0] === progression(f.keys, f.qual[0])}`)
      line = rotateInterpolableLine(line, j === 1 ? 'qual' : 'k')
    }
    expect(seen).toStrictEqual(['kMin:id add7 dom pfx2 pfx5 pfx25 pfxAlt pfxDim:true', 'kMaj:id add7 dom pfx2 pfx5 pfx25 pfxAlt pfxDim:true', 'kMaj:add7 dom pfx2 pfx5 pfx25 pfxAlt pfxDim id:true', 'kMinmaj:add7 dom pfx2 pfx5 pfx25 pfxAlt pfxDim id:true'])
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
      let line = rotateInterpolableLine(card(`'kRm'`), 'back')
      const chords = fields(line).chords
      line = rotateInterpolableLine(rotateInterpolableLine(line), 'keys')
      expect(fields(line).chords).toStrictEqual(chords)
      for (const tag of ['k', 'qual', 'k', 'k', 'size', 'qual', 'rng', 'eqOrder', 'eq', 'mode', 'dir', 'qual', 'k']) {
        line = rotateInterpolableLine(line, tag)
        const f = fields(line)
        expect([f.back[0], f.qual.length, f.chords]).toStrictEqual(['back', 8, [progression(f.keys, f.qual[0])]])
      }
    }
  })

  test('under back, holding keys redraws the chords every time', () => {
    for (const choice of ['kMaj', 'kMinmaj', 'kRm']) {
      let line = rotateInterpolableLine(card(`'${choice}'`), 'back')
      for (let i = 0; i < 5; i++) {
        line = rerollSubstitution(line, 'keys')
        const f = fields(line)
        expect([choice, f.chords]).toStrictEqual([choice, [progression(f.keys, f.qual[0])]])
      }
    }
  })

  test('isRotation: the same bars, started elsewhere', () => {
    expect(['| C | F | G |', '| G | C | F |', '| F | C | G |', '| C | F |'].map(b => isRotation('| C | F | G |', b)))
      .toStrictEqual([true, true, false, false])
  })
})
