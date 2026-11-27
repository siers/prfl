import { describe, expect, test } from 'vitest'
import { evalContents, rotateInterpolableLine } from './RandomizeLang'
import type { RenderLine } from './RandomizeLangTypes'
import { parseModalKey, pitchClass } from '../lib/ToneLib'
import { chain, eqOptions, keysOf, sizes, tags } from './Exercise20261127RootMotions'

const fields = (line: RenderLine): Record<string, string[]> =>
  Object.fromEntries((line.source?.substitutions || []).map(s => [s.tag ?? '', s.contents]))

const card = () => evalContents(`RootMotions: [rootMotions()]`)[0]

const rotations = (ids: string) => {
  const list = ids.split(' ')
  return list.map((_, i) => [...list.slice(i), ...list.slice(0, i)].join(' '))
}

describe('RootMotions', () => {
  test('chains per size, up and down, from C and Am', () => {
    const table = sizes.flatMap(([size, semis]) => [
      `${size} up C: ${chain('C', semis).join(' ')}`,
      `${size} down C: ${chain('C', -semis).join(' ')}`,
      `${size} up Am: ${chain('Am', semis).join(' ')}`,
    ]).join('\n')

    expect(table).toBe([
      'rm2m up C: C Db D Eb E F F# G Ab A Bb B',
      'rm2m down C: C B Bb A Ab G F# F E Eb D Db',
      'rm2m up Am: Am Bbm Bm Cm C#m Dm D#m Em Fm F#m Gm G#m',
      'rm2M up C: C D E F# Ab Bb',
      'rm2M down C: C Bb Ab F# E D',
      'rm2M up Am: Am Bm C#m D#m Fm Gm',
      'rm3m up C: C Eb F# A',
      'rm3m down C: C A F# Eb',
      'rm3m up Am: Am Cm D#m F#m',
      'rm3M up C: C E Ab',
      'rm3M down C: C Ab E',
      'rm3M up Am: Am C#m Fm',
      'rm4 up C: C F Bb Eb Ab Db F# B E A D G',
      'rm4 down C: C G D A E B F# Db Ab Eb Bb F',
      'rm4 up Am: Am Dm Gm Cm Fm Bbm D#m G#m C#m F#m Bm Em',
      'rm4# up C: C F#',
      'rm4# down C: C F#',
      'rm4# up Am: Am D#m',
    ].join('\n'))
  })

  test('eqOptions: the class ids in eqOrder, from a random one', () => {
    for (let i = 0; i < 20; i++) {
      expect(rotations('eq1 eq2 eq3')).toContain(eqOptions('rm3m', 'eqFw').join(' '))
      expect(rotations('eq1 eq3 eq2')).toContain(eqOptions('rm3m', 'eqBw').join(' '))
      expect(rotations('eq1 eq6 eq5 eq4 eq3 eq2')).toContain(eqOptions('rm4#', 'eqBw').join(' '))
      expect([...eqOptions('rm3M', 'eqRand')].sort().join(' ')).toBe('eq1 eq2 eq3 eq4')
      expect(eqOptions('rm4', 'eqFw').join(' ')).toBe('eq1')
    }
  })

  test('keysOf: the class from eq, its root from start, or from the current key', () => {
    const keys = (mode: string, size: string, dir: string, eq: string, start: string, current = '', drawnDir = 'dirUp') =>
      `${mode} ${size} ${dir} ${eq} start ${start}${current ? ` at ${current}` : ''}: ` +
      keysOf({ mode: [mode], size: [size], dir: [dir], drawnDir: [drawnDir], eq: [eq], start: [start], ...(current ? { keys: [current] } : {}) }).join(' ')

    expect([
      keys('maj', 'rm3m', 'dirUp', 'eq1', '0'),
      keys('maj', 'rm3m', 'dirUp', 'eq1', '0', 'Eb'),
      keys('maj', 'rm3m', 'dirUp', 'eq1', '0', 'D#m'),
      keys('maj', 'rm3m', 'dirUp', 'eq1', '0', 'E'),
      keys('maj', 'rm3m', 'dirUp', 'eq2', '0', 'E'),
      keys('maj', 'rm3m', 'dirUp', 'eq3', '7'),
      keys('min', 'rm3m', 'dirUp', 'eq1', '0', 'Eb'),
      keys('maj', 'rm4', 'dirDown', 'eq1', '2'),
      keys('min', 'rm3M', 'dirDown', 'eq2', '9'),
      keys('maj', 'rm3m', 'dirRand', 'eq1', '0', '', 'dirUp'),
      keys('maj', 'rm3m', 'dirRand', 'eq1', '0', '', 'dirDown'),
      keys('maj', 'rm4', 'dirUp', 'eq3', '0'),
    ].join('\n')).toBe([
      'maj rm3m dirUp eq1 start 0: C Eb F# A',
      'maj rm3m dirUp eq1 start 0 at Eb: Eb F# A C',
      'maj rm3m dirUp eq1 start 0 at D#m: Eb F# A C',
      'maj rm3m dirUp eq1 start 0 at E: C Eb F# A',
      'maj rm3m dirUp eq2 start 0 at E: E G Bb Db',
      'maj rm3m dirUp eq3 start 7: Ab B D F',
      'min rm3m dirUp eq1 start 0 at Eb: D#m F#m Am Cm',
      'maj rm4 dirDown eq1 start 2: D A E B F# Db Ab Eb Bb F C G',
      'min rm3M dirDown eq2 start 9: Am Fm C#m',
      'maj rm3m dirRand eq1 start 0: C Eb F# A',
      'maj rm3m dirRand eq1 start 0: C A F# Eb',
      'maj rm4 dirUp eq3 start 0: C F Bb Eb Ab Db F# B E A D G',
    ].join('\n'))
  })

  test('a fresh card starts on maj, dirRand and eqRand; clicks cycle on from there', () => {
    const t = Object.fromEntries(tags({}, false).map(g => [g.tag, g.contents]))
    expect([t.mode, t.dir, t.eqOrder]).toStrictEqual([['maj', 'min'], ['dirRand', 'dirUp', 'dirDown'], ['eqRand', 'eqFw', 'eqBw']])
  })

  test('rootMotions reads the line\'s fields and rotating, or takes them explicitly', () => {
    for (const src of ['[rootMotions()]', '[rootMotions(fields, rotating)]', '[ExRootMotions.tags(fields, rotating)]']) {
      const line = evalContents(`RootMotions: ${src}`)[0]
      const before = fields(line)
      const after = fields(rotateInterpolableLine(line))
      expect(Object.keys(before)).toStrictEqual(['mode', 'size', 'dir', 'drawnDir', 'start', 'eqOrder', 'eq', 'br', 'keys'])
      expect(after.keys).toStrictEqual([...before.keys.slice(1), before.keys[0]])
    }
  })

  test('the tags and their flags', () => {
    expect(tags({}, false).map(g => `${g.tag}:${g.tags!.join(':')}`)).toStrictEqual([
      'mode:stable:nonrotated:show-1:inline',
      'size:stable:nonrotated:show-1:inline',
      'dir:stable:nonrotated:show-1:inline',
      'drawnDir:stable:nonrotated:hide',
      'start:stable:nonrotated:hide',
      'eqOrder:stable:nonrotated:show-1:inline',
      'eq:stable:nonrotated:show-1:inline:deps-size:deps-eqOrder',
      'br:stable:nonrotated',
      'keys:show-16:inline:deps-mode:deps-size:deps-dir:deps-eq',
    ])
  })

  test('⏩ moves the chain on by one key, round the class, and holds the rest', () => {
    let line = card()
    const first = fields(line)
    for (let i = 0; i < 12; i++) {
      const before = fields(line)
      line = rotateInterpolableLine(line)
      const after = fields(line)
      for (const tag of ['mode', 'size', 'dir', 'drawnDir', 'start', 'eqOrder', 'eq'])
        expect(after[tag]).toStrictEqual(first[tag])
      expect(after.keys).toStrictEqual([...before.keys.slice(1), before.keys[0]])
    }
  })

  test('eqOptions keeps the current class first when the size has it', () => {
    expect(eqOptions('rm3m', 'eqFw', 'eq3').join(' ')).toBe('eq3 eq1 eq2')
    expect(eqOptions('rm3m', 'eqBw', 'eq3').join(' ')).toBe('eq3 eq2 eq1')
    expect(eqOptions('rm4', 'eqFw', 'eq3').join(' ')).toBe('eq1')
    expect(rotations('eq1 eq2 eq3')).toContain(eqOptions('rm3m', 'eqFw', 'eq5').join(' '))
  })

  test('clicking size or eqOrder rebuilds eq for them, keeping the class it can', () => {
    for (let i = 0; i < 30; i++) {
      let line = card()
      for (const tag of ['size', 'eqOrder', 'size', 'size', 'eq', 'eqOrder', 'size']) {
        const before = fields(line)
        line = rotateInterpolableLine(line, tag)
        const f = fields(line)
        const count = { rm2m: 1, rm2M: 2, rm3m: 3, rm3M: 4, rm4: 1, 'rm4#': 6 }[f.size[0]]!
        expect([...f.eq].sort()).toStrictEqual(Array.from({ length: count }, (_, j) => `eq${j + 1}`).sort())
        if (tag !== 'eq' && Number(before.eq[0].slice(2)) <= count) expect(f.eq[0]).toBe(before.eq[0])
        expect(f.keys).toStrictEqual(keysOf(f))
      }
    }
  })

  test('clicking the keys moves them on by one, like ⏩', () => {
    const line = card()
    const before = fields(line)
    const after = fields(rotateInterpolableLine(line, 'keys'))
    expect(after.keys).toStrictEqual([...before.keys.slice(1), before.keys[0]])
    expect(after.eq).toStrictEqual(before.eq)
  })

  test('clicking eq moves to the next class; mode, size, dir rebuild the keys from the same key', () => {
    for (let i = 0; i < 30; i++) {
      let line = rotateInterpolableLine(card())
      for (const tag of ['eq', 'mode', 'keys', 'dir', 'dir', 'size', 'eq', 'eqOrder', 'mode']) {
        const before = fields(line)
        line = rotateInterpolableLine(line, tag)
        const f = fields(line)
        const pc = (k: string) => pitchClass(parseModalKey(k)!.root)
        if (tag === 'eq') expect(f.eq).toStrictEqual([...before.eq.slice(1), before.eq[0]])
        if (tag === 'keys') expect(f.keys).toStrictEqual([...before.keys.slice(1), before.keys[0]])
        else expect(f.keys).toStrictEqual(keysOf({ ...f, keys: before.keys }))
        if (tag === 'mode' || tag === 'dir') expect(pc(f.keys[0])).toBe(pc(before.keys[0]))
      }
    }
  })

})
