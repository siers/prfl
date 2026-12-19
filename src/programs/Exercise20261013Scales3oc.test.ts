import { describe, expect, test } from 'vitest'
import { evalContents, evalRenderLine, rerollSubstitution, rotateInterpolableLine } from './RandomizeLang'
import type { RenderLine } from './RandomizeLangTypes'
import { desMS } from './RandomizeLangUtils'

const keyz = (keys: string[]) => `[\\[${keys.map(k => JSON.stringify(k)).join(',')}\\]]`
const card = (...keys: string[]) =>
  evalContents(`S-3oc: ${keyz(keys)}key:freeze:inline [ExScales3oc.tags(fields, rotating, { scales: 'dia hm mm', inventories: '\\[1234\\]\\[\\], -421, -321, 1233-4, -1, -1-2' })]`)[0]
const nearCard = (key: string) =>
  evalContents(`S-3oc-near: ${keyz([key])}key:freeze:inline [ExScales3oc.tags(fields, rotating, { scales: 'dia,', inventories: '\\[1234\\]\\[\\], -421, -321, 1233-4, -1, -1-2', modulations: '-1, +1, +6, sub' })]`)[0]

const fields = (line: RenderLine): Record<string, string[]> =>
  Object.fromEntries((line.source?.substitutions || []).map(s => [s.tag ?? '', s.contents]))

// The shift count of a plain plan, `-2-3-1`: its digits summed.
const shiftsMDCount = (plans: string[]) => plans[0].split('').filter(c => /\d/.test(c)).reduce((a, c) => a + Number(c), 0)

const focusTags: Record<string, string[]> = { offsets: ['offset'], speed: ['metro', 'per', 'tempo'], subsets: ['subsets'] }

// The focus's tags are there and the other focuses' are not.
const consistent = (line: RenderLine) => {
  const f = fields(line)
  const div = Number(f.div[0])
  expect([...f.focus].sort()).toStrictEqual(['offsets', 'speed', 'subsets'])
  expect(Object.keys(f).filter(t => Object.values(focusTags).flat().includes(t))).toStrictEqual(focusTags[f.focus[0]])
  if (f.focus[0] === 'speed') expect(f.tempo).toStrictEqual([`${div * Number(f.metro[0])}`])
  if (f.focus[0] === 'offsets') expect(f.offset.length).toBe(div)
  if (f.focus[0] === 'subsets') expect(f.subsets.length).toBe(div === 1 ? 1 : 2 ** div - 2)
  expect(line.contents).not.toMatch(/error|undefined|NaN/)
}

// Re-rolls the card until it has the focus.
const focusing = (line: RenderLine, focus: string): RenderLine => {
  for (let trial = 0; trial < 200; trial++) {
    if (fields(line).focus[0] === focus) return line
    line = evalRenderLine(line)
  }
  throw new Error(`no ${focus} focus in 200 re-rolls`)
}

describe('Scales3oc', () => {
  test('one card keyed S-3oc, in the given key', () => {
    const line = card('G')
    expect(line.key).toBe('S-3oc')
    expect(fields(line).key).toStrictEqual(['G'])
    expect(fields(line).mode.length).toBe(7)
    consistent(line)
  })

  test('the source spits out the tags the written card had', () => {
    expect(focusing(card('D'), 'speed').source?.substitutions?.map(s => [s.tag, s.tags])).toStrictEqual([
      ['key', ['freeze', 'inline']],
      ['div', ['show-1', 'inline', 'nonrotated']],
      ['focus', ['show-1', 'inline', 'nonrotated']],
      ['metro', ['show-1', 'inline']],
      ['per', ['inline']],
      ['tempo', ['computed', 'inline']],
      ['modeBr', ['br']],
      ['mode', ['inline', 'maxlen-80', 'show-4']],
      ['start', ['show-1', 'inline', 'deps-key', 'deps-target', 'deps-mode']],
      ['end', ['show-1', 'inline', 'deps-key', 'deps-target', 'deps-mode']],
      ['shiftsBr', ['br']],
      ['inv', ['inline', 'show-1', 'nonrotated']],
      ['ms', ['computed', 'hide']],
      ['shifts', ['computed', 'show-1', 'inline', 'deps-key', 'deps-target', 'deps-mode', 'deps-start', 'deps-end', 'deps-inv']],
    ])
  })

  test('each focus brings its own tags after the focus', () => {
    const tagsOf = (focus: string) => focusing(card('D'), focus).source?.substitutions?.map(s => s.tag).join(' ')
    expect(tagsOf('offsets')).toBe('key div focus offset modeBr mode start end shiftsBr inv ms shifts')
    expect(tagsOf('speed')).toBe('key div focus metro per tempo modeBr mode start end shiftsBr inv ms shifts')
    expect(tagsOf('subsets')).toBe('key div focus subsets modeBr mode start end shiftsBr inv ms shifts')
  })

  test('the subsets of a division are its patterns of played and left-out notes, but none and all', () => {
    const line = rotateInterpolableLine(focusing(card('D'), 'subsets'), 'div')
    expect(fields(line).div[0]).toBe('2')
    expect([...fields(line).subsets].sort()).toStrictEqual(['○●', '●○'])
    expect(line.source?.substitutions?.find(s => s.tag === 'subsets')?.tags).toStrictEqual(['show-1', 'inline', 'deps-div', 'deps-focus'])
  })

  test('a division of 1 has no subsets to show', () => {
    expect(fields(focusing(card('D'), 'subsets')).subsets).toStrictEqual(['-'])
  })

  test('rotating the line keeps the focus and its tags', () => {
    for (const focus of ['offsets', 'speed', 'subsets']) {
      const rotated = rotateInterpolableLine(focusing(card('A'), focus))
      expect(fields(rotated).focus[0]).toBe(focus)
      consistent(rotated)
    }
  })

  test('clicking the focus switches to the next focus\'s tags', () => {
    for (const focus of ['offsets', 'speed', 'subsets']) {
      const line = focusing(card('A'), focus)
      const clicked = rotateInterpolableLine(line, 'focus')
      expect(fields(clicked).focus[0]).toBe(fields(line).focus[1])
      expect(fields(clicked).mode).toStrictEqual(fields(line).mode)
      consistent(clicked)
    }
  })

  test('clicking the offsets or the subsets steps through them, and clicking div rolls them afresh', () => {
    for (const [focus, tag] of [['offsets', 'offset'], ['subsets', 'subsets']]) {
      const line = rotateInterpolableLine(focusing(card('A'), focus), 'div')
      const clicked = rotateInterpolableLine(line, tag)
      expect(fields(clicked)[tag]).toStrictEqual([...fields(line)[tag].slice(1), fields(line)[tag][0]])
      const divClicked = rotateInterpolableLine(clicked, 'div')
      expect(fields(divClicked).div[0]).toBe('3')
      consistent(divClicked)
    }
  })

  test('re-rolling the focus alone switches its tags too', () => {
    for (let trial = 0; trial < 20; trial++) consistent(rerollSubstitution(card('A'), 'focus'))
  })

  test('the inventories are the card\'s', () => {
    const line = evalContents(`S-3oc: ${keyz(['D'])}key:freeze:inline [ExScales3oc.tags(fields, rotating, { scales: 'dia,', inventories: '-1, -1-2' })]`)[0]
    expect(fields(line).inv).toStrictEqual(['-1', '-1-2'])
  })

  test('a card without inventories is an error', () => {
    const line = evalContents(`S-3oc: ${keyz(['D'])}key:freeze:inline [ExScales3oc.tags(fields, rotating, { scales: 'dia,' })]`)[0]
    expect(line.contents).toBe('error: error: failed to compile: [object Object]')
  })

  test('several keys make a rotating key field', () => {
    expect(fields(card('C', 'Bb')).key).toStrictEqual(['C', 'Bb'])
  })

  test('a re-roll runs the source again, keeping the key', () => {
    for (let trial = 0; trial < 20; trial++) {
      const line = evalRenderLine(card('Eb'))
      expect(fields(line).key).toStrictEqual(['Eb'])
      consistent(line)
    }
  })

  test('rotating div re-derives offset and tempo, keeping the rest', () => {
    const line = card('E')
    consistent(line)
    const rotated = rotateInterpolableLine(line, 'div')
    expect(fields(rotated).div[0]).toBe(fields(line).div[1])
    expect(fields(rotated).mode).toStrictEqual(fields(line).mode)
    expect(fields(rotated).metro).toStrictEqual(fields(line).metro)
    consistent(rotated)
  })

  test('rotating the metro keeps the shifts', () => {
    for (let trial = 0; trial < 20; trial++) {
      const line = focusing(card('E'), 'speed')
      const rotated = rotateInterpolableLine(line, 'metro')
      expect(fields(rotated).metro[0]).toBe(fields(line).metro[1])
      expect(fields(rotated).shifts).toStrictEqual(fields(line).shifts)
      consistent(rotated)
    }
  })

  test('rotating the inventory re-derives the shifts', () => {
    const line = card('E')
    const rotated = rotateInterpolableLine(line, 'inv')
    expect(fields(rotated).shifts).not.toStrictEqual(fields(line).shifts)
  })

  test('rotating the line re-derives from the next mode', () => {
    const line = card('A')
    const rotated = rotateInterpolableLine(line)
    expect(fields(rotated).mode[0]).toBe(fields(line).mode[1])
    expect(fields(rotated).div).toStrictEqual(fields(line).div)
    expect(fields(rotated).additional).toBeUndefined()
    consistent(rotated)
  })

  test('start and end offer the fingers the mode\'s ends take, and the shifts follow them', () => {
    for (let trial = 0; trial < 20; trial++) {
      const line = card('A')
      const clicked = rotateInterpolableLine(rotateInterpolableLine(line, 'start'), 'end')
      const ms = desMS(fields(clicked).ms[0])
      expect([ms.start, ms.end].map(String)).toStrictEqual([fields(clicked).start[0], fields(clicked).end[0]])
      expect(fields(clicked).mode).toStrictEqual(fields(line).mode)
      expect(shiftsMDCount(fields(clicked).shifts)).toBe(ms.shifts)
      consistent(clicked)
    }
  })

  test('additional shows only for a scale that has one', () => {
    const line = evalContents(`S-3oc: ${keyz(['D'])}key:freeze:inline [ExScales3oc.tags(fields, rotating, { scales: 'pos,', inventories: '-1, -1-2' })]`)[0]
    expect(fields(line).additional[0]).toMatch(/^[1-7]{7}$/)
    expect(fields(card('D')).additional).toBeUndefined()
  })

  describe('with modulations', () => {
    test('rolls a modulation and deals the modes in the moved key', () => {
      const line = nearCard('D')
      const f = fields(line)
      expect(line.key).toBe('S-3oc-near')
      expect([...f.modulation].sort()).toStrictEqual(['+1', '+6', '-1', 'sub'])
      expect(f.target).toStrictEqual([{ '+1': 'Eb', '-1': 'Db', '+6': 'Ab', sub: 'Bbm' }[f.modulation[0]]])
      expect(f.mode.length).toBe(7)
      consistent(line)
    })

    test('`dia,` is the one scale dia, not its characters; a dia mode shows without it', () => {
      expect(fields(nearCard('D')).mode.every(m => /^(ion|dor|phr|lyd|mix|aeo|loc)$/.test(m))).toBe(true)
    })

    test('the modulation tags come first, after the frozen key', () => {
      expect(focusing(nearCard('D'), 'speed').source?.substitutions?.map(s => s.tag)).toStrictEqual(
        ['key', 'modulation', 'target', 'div', 'focus', 'metro', 'per', 'tempo', 'modeBr', 'mode', 'start', 'end', 'shiftsBr', 'inv', 'ms', 'shifts'])
    })

    test('clicking the modulation re-derives the target', () => {
      const line = nearCard('D')
      const rotated = rotateInterpolableLine(line, 'modulation')
      expect(fields(rotated).modulation[0]).toBe(fields(line).modulation[1])
      expect(fields(rotated).target).not.toStrictEqual(fields(line).target)
    })

    test('a re-roll keeps the key', () => {
      const line = evalRenderLine(nearCard('F'))
      expect(fields(line).key).toStrictEqual(['F'])
      consistent(line)
    })
  })
})
