import { describe, expect, test } from 'vitest'
import _ from 'lodash'
import { evalContents, evalRenderLine, rotateInterpolableLine } from './RandomizeLang'
import type { RenderLine } from './RandomizeLangTypes'
import { desMS } from './RandomizeLangUtils'

const card = (keys: string[], scales: string) =>
  evalContents(`S-4ocFingered: [\\[${keys.map(k => JSON.stringify(k)).join(', ')}\\]]key:show-1:inline:nonrotated [ExFingered4oc.tags(fields, rotating, { scales: '${scales}', inventories: '\\[1234\\]\\[\\], -421, -321, 1233-4, -1, -1-2' })]`)[0]

const fields = (line: RenderLine): Record<string, string[]> =>
  Object.fromEntries((line.source?.substitutions || []).map(s => [s.tag ?? '', s.contents]))

// Re-rolls the card until it has the focus.
const focusing = (line: RenderLine, focus: string): RenderLine => {
  for (let trial = 0; trial < 200; trial++) {
    if (fields(line).focus[0] === focus) return line
    line = evalRenderLine(line)
  }
  throw new Error(`no ${focus} focus in 200 re-rolls`)
}

const fingeredPlan = /^((1[xywz]|2[xyw]|3[xy]|4)[GDAE](-(1[xywz]|2[xyw]|3[xy]|4)[GDAE])*)?$/

// one mode, of the shown scale, fingered with plans adding up to its shifts
const consistent = (line: RenderLine) => {
  const f = fields(line)
  expect(line.contents).not.toMatch(/error|undefined|NaN/)
  expect(f.mode).toHaveLength(1)
  const ms = desMS(f.mode[0])
  expect(ms.scale).toBe(f.scale[0])
  expect(f.shifts.length).toBeGreaterThan(0)
  f.shifts.forEach(plan => {
    expect(plan).toMatch(fingeredPlan)
    expect(_.sum(plan.split('-').map(x => Number(x[0])))).toBe(ms.shifts)
  })
}

describe('Fingered4oc', () => {
  test('the mode on G, G# or Ab: from open G with 12 shifts, else from 1 with 13', () => {
    const modes = ['G', 'Am', 'A', 'Db', 'Cm', 'Gb'].map(key => fields(card([key], 'dia,')).mode[0])
    expect(modes.join(' ')).toBe('ion.dia:04;s12:a mix.dia:04;s12:a loc.dia:14;s13:a mix.dia:14;s13:a phr.dia:04;s12:a dor.dia:14;s13:a')
  })

  test('every key, major and minor, gets a consistent card', () => {
    for (const key of ['Cb', 'C', 'Db', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B',
      'Abm', 'G#m', 'Am', 'A#m', 'Bbm', 'Bm', 'Cm', 'C#m', 'Dm', 'D#m', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm'])
      consistent(card([key], 'dia hm mm'))
  })

  test('⏩ steps the scale and holds the key', () => {
    let line = card(['E', 'Bb'], 'dia hm mm')
    const scales = fields(line).scale
    for (let trial = 1; trial <= 3; trial++) {
      line = rotateInterpolableLine(line)
      expect(fields(line).key).toStrictEqual(['E', 'Bb'])
      expect(fields(line).scale[0]).toBe(scales[trial % 3])
      consistent(line)
    }
  })

  test('clicking the key re-derives the mode for the next key', () => {
    const line = rotateInterpolableLine(card(['G', 'Db'], 'dia,'), 'key')
    expect(fields(line).mode).toStrictEqual(['mix.dia:14;s13:a'])
    consistent(line)
  })

  test('prints the mode by name and first/last fingers, and no additional', () => {
    const line = focusing(card(['Db'], 'dia,'), 'speed')
    expect(Object.keys(fields(line)).join(' ')).toBe('key div focus metro per tempo modeBr scale mode modeShown shiftsBr inv ms shifts')
    expect(line.source?.substitutions?.find(s => s.tag === 'mode')?.tags).toStrictEqual(['computed', 'hide', 'deps-key', 'deps-scale'])
    expect(fields(line).modeShown).toStrictEqual(['mix:14'])
  })

  test('rotating the metro keeps the shifts', () => {
    for (let trial = 0; trial < 10; trial++) {
      const line = focusing(card(['Ab'], 'dia hm mm'), 'speed')
      const rotated = rotateInterpolableLine(line, 'metro')
      expect(fields(rotated).metro[0]).toBe(fields(line).metro[1])
      expect(fields(rotated).shifts).toStrictEqual(fields(line).shifts)
    }
  })

  test('shows four fingerings, and clicking the shifts steps to the next', () => {
    const line = card(['Ab'], 'dia,')
    expect(line.source?.substitutions?.find(s => s.tag === 'shifts')?.tags).toContain('show-4')
    const clicked = rotateInterpolableLine(line, 'shifts')
    const shifts = fields(line).shifts
    expect(fields(clicked).shifts).toStrictEqual([...shifts.slice(1), shifts[0]])
    expect(fields(clicked).mode).toStrictEqual(fields(line).mode)
    consistent(clicked)
  })

  test('a re-roll stays consistent', () => {
    for (let trial = 0; trial < 10; trial++) consistent(evalRenderLine(card(['Ab'], 'dia hm mm')))
  })
})
