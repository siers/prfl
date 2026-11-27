import { describe, expect, test } from 'vitest'
import { evalContents, rotateInterpolableLine } from './RandomizeLang'
import type { RenderLine } from './RandomizeLangTypes'
import { chain, eqOptions, keysOf, sizes, tags } from './Exercise20261127RootMotions'

const fields = (line: RenderLine): Record<string, string[]> =>
  Object.fromEntries((line.source?.substitutions || []).map(s => [s.tag ?? '', s.contents]))

const card = () => evalContents(`RootMotions: [ExRootMotions.tags(fields, rotating)]`)[0]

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

  test('keysOf: the class from eq, its root from start, moved on by step', () => {
    const keys = (mode: string, size: string, dir: string, eq: string, start: string, step: string, drawnDir = 'dirUp') =>
      `${mode} ${size} ${dir} ${eq} start ${start} step ${step}: ` +
      keysOf({ mode: [mode], size: [size], dir: [dir], drawnDir: [drawnDir], eq: [eq], start: [start], step: [step] }).join(' ')

    expect([
      keys('maj', 'rm3m', 'dirUp', 'eq1', '0', '0'),
      keys('maj', 'rm3m', 'dirUp', 'eq1', '0', '1'),
      keys('maj', 'rm3m', 'dirUp', 'eq1', '0', '5'),
      keys('maj', 'rm3m', 'dirUp', 'eq2', '0', '1'),
      keys('maj', 'rm3m', 'dirUp', 'eq3', '7', '0'),
      keys('min', 'rm3m', 'dirUp', 'eq1', '0', '1'),
      keys('maj', 'rm4', 'dirDown', 'eq1', '2', '0'),
      keys('min', 'rm3M', 'dirDown', 'eq2', '9', '0'),
      keys('maj', 'rm3m', 'dirRand', 'eq1', '0', '0', 'dirUp'),
      keys('maj', 'rm3m', 'dirRand', 'eq1', '0', '0', 'dirDown'),
      keys('maj', 'rm4', 'dirUp', 'eq3', '0', '0'),
    ].join('\n')).toBe([
      'maj rm3m dirUp eq1 start 0 step 0: C Eb F# A',
      'maj rm3m dirUp eq1 start 0 step 1: Eb F# A C',
      'maj rm3m dirUp eq1 start 0 step 5: Eb F# A C',
      'maj rm3m dirUp eq2 start 0 step 1: E G Bb Db',
      'maj rm3m dirUp eq3 start 7 step 0: Ab B D F',
      'min rm3m dirUp eq1 start 0 step 1: D#m F#m Am Cm',
      'maj rm4 dirDown eq1 start 2 step 0: D A E B F# Db Ab Eb Bb F C G',
      'min rm3M dirDown eq2 start 9 step 0: Am Fm C#m',
      'maj rm3m dirRand eq1 start 0 step 0: C Eb F# A',
      'maj rm3m dirRand eq1 start 0 step 0: C A F# Eb',
      'maj rm4 dirUp eq3 start 0 step 0: C F Bb Eb Ab Db F# B E A D G',
    ].join('\n'))
  })

  test('a fresh card starts on dirRand and eqRand; clicks cycle on from there', () => {
    const t = Object.fromEntries(tags({}, false).map(g => [g.tag, g.contents]))
    expect([t.dir, t.eqOrder]).toStrictEqual([['dirRand', 'dirUp', 'dirDown'], ['eqRand', 'eqFw', 'eqBw']])
  })

  test('the tags and their flags', () => {
    expect(tags({}, false).map(g => `${g.tag}:${g.tags!.join(':')}`)).toStrictEqual([
      'mode:stable:nonrotated:show-1:inline',
      'size:stable:nonrotated:show-1:inline',
      'dir:stable:nonrotated:show-1:inline',
      'drawnDir:stable:nonrotated:hide',
      'start:stable:nonrotated:hide',
      'step:stable:hide',
      'eqOrder:stable:nonrotated:show-1:inline',
      'eq:stable:nonrotated:show-1:inline:deps-size:deps-eqOrder',
      'br:stable:nonrotated',
      'keys:computed:show-4:inline',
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

  test('clicking eq moves to the next class; any click re-derives the keys', () => {
    let line = card()
    for (const tag of ['eq', 'eq', 'mode', 'size', 'dir', 'dir', 'dir', 'eqOrder']) {
      const before = fields(line)
      line = rotateInterpolableLine(line, tag)
      const f = fields(line)
      if (tag === 'eq') expect(f.eq).toStrictEqual([...before.eq.slice(1), before.eq[0]])
      expect(f.keys).toStrictEqual(keysOf(f))
    }
  })
})
