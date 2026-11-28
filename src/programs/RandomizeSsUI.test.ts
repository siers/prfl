import { describe, expect, test } from 'vitest'
import { evalContents, evalRenderLine, rotateInterpolableLine } from './RandomizeLang'
import type { RenderLine } from './RandomizeLangTypes'

const fields = (line: RenderLine): Record<string, string[]> =>
  Object.fromEntries((line.source?.substitutions || []).map(s => [s.tag ?? '', s.contents]))
const flags = (line: RenderLine, tag: string) => line.source?.substitutions?.find(s => s.tag === tag)?.tags

const card = (flags = '') => evalContents(`Pos: [ssUI(\`1234567\`)]pos${flags}`)[0]
const sorted = (a: string[]) => [...a].sort().join('')

describe('ssUI', () => {
  test('starts shuffled, named and flagged by its own tag, with the order tag after the values', () => {
    const line = card(':show-1:inline')
    expect(sorted(fields(line).pos)).toBe('1234567')
    expect(fields(line).posOrder).toStrictEqual(['🔀', '🔢'])
    expect(flags(line, 'pos')).toStrictEqual(['show-1', 'inline', 'deps-posOrder'])
    expect(flags(line, 'posOrder')).toStrictEqual(['stable', 'nonrotated', 'show-1'])
  })

  test('untagged, it takes the tagN name any untagged [] gets', () => {
    const line = evalContents('[ssUI(`abc`)]')[0]
    expect((line.source?.substitutions || []).map(s => s.tag)).toStrictEqual(['tag1', 'tag1Order'])
  })

  test('the flags written on it survive a click on the order tag', () => {
    expect(flags(rotateInterpolableLine(card(':show-1'), 'posOrder'), 'pos')).toStrictEqual(['show-1', 'deps-posOrder', 'ordered'])
  })

  test('clicking the order tag puts the values in written order, flagged ordered, and back', () => {
    for (let i = 0; i < 10; i++) {
      const written = rotateInterpolableLine(card(), 'posOrder')
      expect([fields(written).posOrder, fields(written).pos, flags(written, 'pos')]).toStrictEqual([
        ['🔢', '🔀'], ['1', '2', '3', '4', '5', '6', '7'], ['deps-posOrder', 'ordered'],
      ])
      const back = rotateInterpolableLine(written, 'posOrder')
      expect([fields(back).posOrder, sorted(fields(back).pos), flags(back, 'pos')]).toStrictEqual([['🔀', '🔢'], '1234567', ['deps-posOrder']])
    }
  })

  test('⏩ steps the values but not the order; 🔄 keeps the order', () => {
    const written = rotateInterpolableLine(card(), 'posOrder')
    const stepped = rotateInterpolableLine(written)
    expect([fields(stepped).posOrder, fields(stepped).pos]).toStrictEqual([['🔢', '🔀'], ['2', '3', '4', '5', '6', '7', '1']])
    const rerolled = evalRenderLine(stepped)
    expect([fields(rerolled).posOrder, fields(rerolled).pos]).toStrictEqual([['🔢', '🔀'], ['1', '2', '3', '4', '5', '6', '7']])
  })
})
