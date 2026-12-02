import _ from 'lodash'
import { describe, expect, test } from 'vitest'
import { evalContents, rotateInterpolableLine } from './RandomizeLang'
import type { RenderLine } from './RandomizeLangTypes'
import { parseModalKey, pitchClass } from '../lib/ToneLib'
import { chain, eqOptions, keysOf, seeded, seededEq, seeds, sizes, tags } from './Exercise20261127RootMotions'

const fields = (line: RenderLine): Record<string, string[]> =>
  Object.fromEntries((line.source?.substitutions || []).map(s => [s.tag ?? '', s.contents]))

const card = () => evalContents(`RootMotions: [rootMotions()]`)[0]

const rotations = (ids: string) => {
  const list = ids.split(' ')
  return list.map((_, i) => [...list.slice(i), ...list.slice(0, i)].join(' '))
}

// the keys are the chain of the fields, from the key the seed picks after a
// seed click, else from the key before
const expectRebuilt = (tag: string, f: Record<string, string[]>, before: Record<string, string[]>) =>
  expect(f.keys).toStrictEqual(keysOf({ ...f, ...(tag === 'seed' ? {} : { keys: before.keys }) }))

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

  test('keysOf: the class from eq and dirRand from the seed, from the current key', () => {
    const seedFor = (pred: (seed: string) => boolean) => seeds.find(pred)!
    const up = seedFor(s => seeded(s, 'dir rm3m', 2) === 0)
    const down = seedFor(s => seeded(s, 'dir rm3m', 2) === 1)
    const rm3m0 = seeds[0]
    const keys = (mode: string, size: string, dir: string, eq: string, seed: string, current = '') =>
      `${mode} ${size} ${dir} ${eq}${current ? ` at ${current}` : ''}: ` +
      keysOf({ mode: [mode], size: [size], dir: [dir], eq: [eq], seed: [seed], ...(current ? { keys: [current] } : {}) }).join(' ')

    expect([
      keys('maj', 'rm3m', 'dirUp', 'eq1', rm3m0, 'C'),
      keys('maj', 'rm3m', 'dirUp', 'eq1', rm3m0, 'Eb'),
      keys('maj', 'rm3m', 'dirUp', 'eq1', rm3m0, 'D#m'),
      keys('maj', 'rm3m', 'dirUp', 'eq2', rm3m0, 'E'),
      keys('maj', 'rm3m', 'dirUp', 'eq3', rm3m0, 'B'),
      keys('min', 'rm3m', 'dirUp', 'eq1', rm3m0, 'Eb'),
      keys('maj', 'rm4', 'dirDown', 'eq1', rm3m0, 'D'),
      keys('min', 'rm3M', 'dirDown', 'eq2', rm3m0, 'Am'),
      keys('maj', 'rm3m', 'dirRand', 'eq1', up, 'C'),
      keys('maj', 'rm3m', 'dirRand', 'eq1', down, 'C'),
      keys('maj', 'rm4', 'dirUp', 'eq3', rm3m0, 'C'),
    ].join('\n')).toBe([
      'maj rm3m dirUp eq1 at C: C Eb F# A',
      'maj rm3m dirUp eq1 at Eb: Eb F# A C',
      'maj rm3m dirUp eq1 at D#m: Eb F# A C',
      'maj rm3m dirUp eq2 at E: E G Bb Db',
      'maj rm3m dirUp eq3 at B: B D F Ab',
      'min rm3m dirUp eq1 at Eb: D#m F#m Am Cm',
      'maj rm4 dirDown eq1 at D: D A E B F# Db Ab Eb Bb F C G',
      'min rm3M dirDown eq2 at Am: Am Fm C#m',
      'maj rm3m dirRand eq1 at C: C Eb F# A',
      'maj rm3m dirRand eq1 at C: C A F# Eb',
      'maj rm4 dirUp eq3 at C: C F Bb Eb Ab Db F# B E A D G',
    ].join('\n'))
  })

  test('keysOf: without a current key in the chain, from the key the seed picks for the size, class and direction', () => {
    const keys = (seed: string, eq = 'eq1', dir = 'dirUp', current?: string) =>
      keysOf({ mode: ['maj'], size: ['rm3m'], dir: [dir], eq: [eq], seed: [seed], ...(current ? { keys: [current] } : {}) }).join(' ')
    for (const seed of seeds) {
      expect(keys(seed, 'eq1', 'dirUp', 'E')).toBe(keys(seed))
      expect(rotations('C Eb F# A')).toContain(keys(seed))
    }
    // each start for a fourth of the seeds
    expect(Object.values(_.countBy(seeds, s => keys(s)))).toStrictEqual([5, 5, 5, 5])
    // a class or a direction of its own draws the start anew
    expect(seeds.some(s => keys(s).split(' ').indexOf(keys(s, 'eq2').split(' ')[0]) !== -1)).toBe(false)
    expect(seeds.some(s => rotations('C Eb F# A').indexOf(keys(s)) !== rotations('C A F# Eb').indexOf(keys(s, 'eq1', 'dirDown')))).toBe(true)
  })

  test('the seed picks the class and dirRand per size, each for half or a class\'s share of the seeds', () => {
    for (const [size] of sizes) {
      const count = { rm2m: 1, rm2M: 2, rm3m: 3, rm3M: 4, rm4: 1, 'rm4#': 6 }[size]!
      const picked = _.countBy(seeds, s => seededEq(s, size))
      expect(Object.keys(picked).sort()).toStrictEqual(Array.from({ length: count }, (_, j) => `eq${j + 1}`).sort())
      expect(Object.values(picked).every(n => Math.abs(n - 20 / count) < 1)).toBe(true)
      expect(_.countBy(seeds, s => seeded(s, `dir ${size}`, 2))).toStrictEqual({ 0: 10, 1: 10 })
    }
    // a new size draws the direction anew
    expect(seeds.some(s => seeded(s, 'dir rm3m', 2) !== seeded(s, 'dir rm4', 2))).toBe(true)
  })

  test('a fresh card starts on maj, dirRand and eqRand; clicks cycle on from there', () => {
    const t = Object.fromEntries(tags({}, false).map(g => [g.tag, g.contents]))
    expect([t.mode, t.dir, t.eqOrder]).toStrictEqual([['maj', 'min'], ['dirRand', 'dirUp', 'dirDown'], ['eqRand', 'eqFw', 'eqBw']])
  })

  test('rootMotions() reads the line\'s fields and rotating; ExRootMotions.tags takes them explicitly', () => {
    for (const src of ['[rootMotions()]', '[ExRootMotions.tags(fields, rotating)]']) {
      const line = evalContents(`RootMotions: ${src}`)[0]
      const before = fields(line)
      const after = fields(rotateInterpolableLine(line))
      expect(Object.keys(before)).toStrictEqual(['mode', 'size', 'dir', 'seed', 'eqOrder', 'eq', 'eqFrom', 'keysFrom', 'br', 'keys'])
      expect(after.keys).toStrictEqual([...before.keys.slice(1), before.keys[0]])
    }
  })

  test('the tags and their flags', () => {
    expect(tags({}, false).map(g => `${g.tag}:${g.tags!.join(':')}`)).toStrictEqual([
      'mode:stable:nonrotated:show-1:inline',
      'size:stable:nonrotated:show-1:inline',
      'dir:stable:nonrotated:show-1:inline',
      'seed:stable:nonrotated:show-1:inline',
      'eqOrder:stable:nonrotated:show-1:inline',
      'eq:stable:nonrotated:show-1:inline:deps-size:deps-eqOrder:deps-seed',
      'eqFrom:stable:nonrotated:hide:deps-size:deps-eqOrder:deps-seed',
      'keysFrom:stable:nonrotated:hide:deps-seed',
      'br:stable:nonrotated',
      'keys:show-16:inline:deps-mode:deps-size:deps-dir:deps-eq:deps-seed',
    ])
  })

  test('⏩ moves the chain on by one key, round the class, and holds the rest', () => {
    let line = card()
    const first = fields(line)
    for (let i = 0; i < 12; i++) {
      const before = fields(line)
      line = rotateInterpolableLine(line)
      const after = fields(line)
      for (const tag of ['mode', 'size', 'dir', 'seed', 'eqOrder', 'eq'])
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

  test('clicking size, eqOrder or the seed rebuilds eq from the class the seed and size pick', () => {
    for (let i = 0; i < 30; i++) {
      let line = card()
      for (const tag of ['size', 'eqOrder', 'seed', 'size', 'eq', 'seed', 'eqOrder', 'size']) {
        const before = fields(line)
        line = rotateInterpolableLine(line, tag)
        const f = fields(line)
        const count = { rm2m: 1, rm2M: 2, rm3m: 3, rm3M: 4, rm4: 1, 'rm4#': 6 }[f.size[0]]!
        expect([...f.eq].sort()).toStrictEqual(Array.from({ length: count }, (_, j) => `eq${j + 1}`).sort())
        if (tag === 'seed') expect(f.seed).toStrictEqual([...before.seed.slice(1), before.seed[0]])
        if (tag !== 'eq') expect(f.eq[0]).toBe(seededEq(f.seed[0], f.size[0]))
        expectRebuilt(tag, f, before)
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
      for (const tag of ['eq', 'mode', 'keys', 'dir', 'seed', 'dir', 'size', 'eq', 'eqOrder', 'mode']) {
        const before = fields(line)
        line = rotateInterpolableLine(line, tag)
        const f = fields(line)
        const pc = (k: string) => pitchClass(parseModalKey(k)!.root)
        if (tag === 'eq') expect(f.eq).toStrictEqual([...before.eq.slice(1), before.eq[0]])
        if (tag === 'keys') expect(f.keys).toStrictEqual([...before.keys.slice(1), before.keys[0]])
        else expectRebuilt(tag, f, before)
        if (tag === 'mode' || tag === 'dir') expect(pc(f.keys[0])).toBe(pc(before.keys[0]))
      }
    }
  })

})
