import { describe, expect, test } from 'vitest'
import _ from 'lodash'
import { evalContents, evalRenderLine, rotateInterpolableLine } from './RandomizeLang'
import type { RenderLine } from './RandomizeLangTypes'
import { desMS, shiftsFingeredGen } from './RandomizeLangUtils'

const card = (key: string, params: string) =>
  evalContents(`S-3ocFingered: [\\[${JSON.stringify(key)}\\]]key:freeze:inline [ExFingered3oc.tags(fields, rotating, { inventories: '\\[1234\\]\\[\\], -421, -321, 1233-4, -1, -1-2', ...${params} })]`)[0]

const fields = (line: RenderLine): Record<string, string[]> =>
  Object.fromEntries((line.source?.substitutions || []).map(s => [s.tag ?? '', s.contents]))

const modeName = (serMS: string) => serMS.split(':')[0].replace(/\.dia$/, '')
const scaleOf = (mode: string) => mode.includes('.') ? mode.split('.')[1] : 'dia'

const fingeredPlan = /^((1[xywz]|2[xyw]|3[xy]|4)[GDAE](-(1[xywz]|2[xyw]|3[xy]|4)[GDAE])*)?$/
const plainPlan = /^(\d[GDAE](-\d[GDAE])*)?$/

// all but chromatic get fingered plans adding up to the shown mode's shifts,
// chromatic S-3oc's plain ones
const consistent = (line: RenderLine) => {
  const f = fields(line)
  if (f.focus[0] === 'speed') expect(f.tempo).toStrictEqual([`${Number(f.div[0]) * Number(f.metro[0])}`])
  expect(line.contents).not.toMatch(/error|undefined|NaN/)
  const ms = desMS(f.ms[0])
  expect(modeName(f.ms[0])).toBe(f.mode[0])
  expect([ms.start, ms.end].map(String)).toStrictEqual([f.start[0], f.end[0]])
  f.shifts.forEach(plan => {
    expect(plan).toMatch(['chr', 'chrom'].includes(ms.scale) ? plainPlan : fingeredPlan)
    expect(_.sum(plan.split('-').filter(x => x).map(x => Number(x[0])))).toBe(ms.shifts)
  })
}

describe('Fingered3oc', () => {
  test('one card in the given key, major or minor', () => {
    for (const key of ['G', 'F#m', 'Eb', 'Bbm']) {
      const line = card(key, `{ scales: 'dia hm mm' }`)
      expect(line.key).toBe('S-3ocFingered')
      expect(fields(line).key).toStrictEqual([key])
      expect(fields(line).mode.length).toBe(7)
      consistent(line)
    }
  })

  test('takes the scales', () => {
    for (let trial = 0; trial < 10; trial++) {
      const line = evalRenderLine(card('D', `{ scales: 'hm mm chr' }`))
      fields(line).mode.forEach(mode => expect(['hm', 'mm', 'chr']).toContain(scaleOf(mode)))
      consistent(line)
    }
  })

  test('takes the degrees of the key\'s own scale, major and minor alike', () => {
    // shown as the degree, fingered in the mode it stands for
    const modes = (key: string, degrees = 'd1') => {
      const line = evalRenderLine(card(key, `{ scales: '2m 2M 3m 3M 4', degrees: '${degrees}' }`))
      consistent(line)
      const shown = fields(line).mode
      const fingeredIn = shiftsFingeredGen(key, fields(line).ms[0], '[1234][]', '011222233333').ms.mode
      return `${[...shown].sort().join(' ')} = ${fingeredIn}`
    }

    expect(modes('D')).toBe('d1.2M d1.2m d1.3M d1.3m d1.4 = ion')
    expect(modes('Bm')).toBe('d1.2M d1.2m d1.3M d1.3m d1.4 = aeo')
    expect(modes('Bmd2')).toBe('d1.2M d1.2m d1.3M d1.3m d1.4 = loc')
    expect(modes('Dd4')).toBe('d1.2M d1.2m d1.3M d1.3m d1.4 = lyd')
    expect(modes('D', 'd2')).toBe('d2.2M d2.2m d2.3M d2.3m d2.4 = dor')
    expect(modes('Bm', 'd2')).toBe('d2.2M d2.2m d2.3M d2.3m d2.4 = loc')
    expect(modes('Bm', 'd2,')).toBe('d2.2M d2.2m d2.3M d2.3m d2.4 = loc')
  })

  test('takes the modulations, fingering in the moved key', () => {
    for (let trial = 0; trial < 10; trial++) {
      const line = evalRenderLine(card('C', `{ scales: 'dia,', modulations: '-1, +1, +6, sub' }`))
      const f = fields(line)
      expect(['-1', '+1', '+6', 'sub']).toContain(f.modulation[0])
      expect(f.target[0]).not.toBe('-')
      consistent(line)
    }
  })

  test('fingers the scales that skip notes', () => {
    const plans = _.range(10).flatMap(() => {
      const line = evalRenderLine(card('A', `{ scales: 'pent sus2 sus4' }`))
      consistent(line)
      return fields(line).shifts
    })
    // a shift of 4 goes without a letter, so not every plan shows one
    expect(plans.some(plan => /[xywz]/.test(plan))).toBe(true)
  })

  // `fifths` is a label for how to play it: fingered like any other scale
  test('takes fifths, fingered as usual', () => {
    for (let trial = 0; trial < 10; trial++) {
      const line = evalRenderLine(card('Bb', `{ scales: 'dia fifths' }`))
      fields(line).mode.forEach(mode => expect(['dia', 'fifths']).toContain(scaleOf(mode)))
      expect(fields(line).shifts.length).toBeGreaterThan(0)
      consistent(line)
    }
  })

  test('a re-roll keeps the key and stays consistent', () => {
    for (let trial = 0; trial < 20; trial++) consistent(evalRenderLine(card('D', `{ scales: 'dia,' }`)))
  })

  test('rotating the mode re-fingers the shifts for it', () => {
    let line = card('A', `{ scales: 'dia,' }`)
    for (let trial = 0; trial < 7; trial++) {
      line = rotateInterpolableLine(line, 'mode')
      consistent(line)
    }
  })
})
