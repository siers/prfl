import { expect, test } from 'vitest'
import _ from 'lodash'
import * as ToneLib from '../lib/ToneLib'
import { seededRandom } from '../lib/Random'
import { stringNames, strings } from '../lib/ToneLibViolin'
import { slide, slides, slideSemis } from './Exercise20261102ChromaticSlide'

test('slideSemis: a minor sixth to a major tenth, within two octaves of the open string, both ways', () => {
  const random = seededRandom(1)
  stringNames.forEach(string => {
    const base = ToneLib.semi(strings[stringNames.indexOf(string)].base)
    const runs = _.times(500, () => slideSemis(string, random))
    runs.forEach(([from, to]) => {
      expect(Math.abs(to - from)).toBeGreaterThanOrEqual(8)
      expect(Math.abs(to - from)).toBeLessThanOrEqual(16)
      expect(Math.min(from, to)).toBeGreaterThanOrEqual(base)
      expect(Math.max(from, to)).toBeLessThanOrEqual(base + 24)
    })
    expect(_.uniq(runs.map(([from, to]) => from < to))).toHaveLength(2)
  })
})

test('slide renders string:beginning:end in plain spellings', () => {
  expect(slide('G', seededRandom(1))).toBe(slide('G', seededRandom(1)))
  _.times(200, i => {
    const [string, from, to] = slide('D', seededRandom(i)).split(':')
    expect(string).toBe('D')
    ;[from, to].forEach(note => expect(note).toMatch(/^[A-G][#b]?\d$/))
  })
})

test('slides: one per given string, in order', () => {
  expect(slides(['G', 'E', 'E', 'D']).map(s => s.split(':')[0])).toStrictEqual(['G', 'E', 'E', 'D'])
})
