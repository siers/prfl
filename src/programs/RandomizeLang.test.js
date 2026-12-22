import { describe, expect, test, vi } from 'vitest'
import { initSequences, evalContentsS, evalContents, evalContentsMem, evalBlockDeck, blockNames, rotateInterpolableLine, setSubstitutionHead, rerollSubstitution, evalRenderLine, renderLineContentWithTags, extractTagFunctions } from './RandomizeLang.js'
import { isNonrotated, isFrozen, isComputed, isHidden, coverLabel, showCount } from './RandomizeLangTypes.js'
import { fromCardsData } from './CardLattice.ts'

// Cards as the app read them before syncing, in the form memory keeps them now.
const legacyCards = cards => fromCardsData(cards, { t: 0, r: 'test' })

test('initSequences', () => {
  expect(initSequences('abbaccadddd'.split(''), s => !!s.match('a'))).toStrictEqual(
    "abb|acc|adddd".split('|').map(c => c.split(''))
  )

  expect(initSequences('bbaccadddd'.split(''), s => !!s.match('a'))).toStrictEqual(
    "bb|acc|adddd".split('|').map(c => c.split(''))
  )

  expect(initSequences('baccadddd'.split(''), s => !!s.match('a'))).toStrictEqual(
    "b|acc|adddd".split('|').map(c => c.split(''))
  )
})

describe('evalContents', () => {
  test('basic', () => {
    expect(evalContentsS('')).toStrictEqual([])
    expect(evalContentsS('a')).toStrictEqual(['a'])
  })

  test('comments', () => {
    const text = `
      -=-
      a
      #b
      # b
      c
    `.replaceAll(/^ */mg, '')

    expect(evalContentsS(text)).toStrictEqual([
      'a',
      'c',
    ])
  })

  test('blocks without initial header', () => {
    const text = `
      a
      -=-
      b
      c
    `.replaceAll(/^ */mg, '')

    expect(evalContentsS(text)).toStrictEqual([
      'a',
      '---',
      'b',
      'c',
    ])
  })

  test('blocks', () => {
    const text = `
      -=-
      a
      b
      -=-
      c
      d
    `.replaceAll(/^ */mg, '')

    expect(evalContentsS(text)).toStrictEqual([
      'a',
      'b',
      '---',
      'c',
      'd',
    ])
  })

  test('block context interpolate', () => {
    const text = `
      -=- a
      a
      b
      -=-
      [block('a')]
    `.replaceAll(/^ */mg, '')

    expect(evalContentsS(text)).toStrictEqual(['[a b]'])
  })

  test('block context explode', () => {
    const text = `
      -=- a
      a
      b
      -=-
      {block('a')}
      -
      {block('a')}
    `.replaceAll(/^ */mg, '')

    expect(evalContentsS(text)).toStrictEqual(['a', 'b', '-', 'a', 'b'])
  })

  test('copies', () => {
    const text = `
      -=-
      a
      2x b
    `.replaceAll(/^ */mg, '')

    expect(evalContentsS(text)).toStrictEqual([
      'a',
      'b',
      'b',
    ])
  })

  test('eval interpolate', () => {
    expect(evalContentsS('item [1]')).toStrictEqual(['item [1]'])
    expect(evalContentsS('item ["a"]')).toStrictEqual(['item [a]'])
    expect(evalContentsS('item [s("a b")]')).toStrictEqual(['item [a b]'])
  })

  test('eval interpolate 2d', () => {
    expect(evalContentsS('item [divide(s("abcd"), 2)]')).toStrictEqual(['item [ab cd]'])
  })

  test('eval explode', () => {
    expect(evalContentsS('-=-\nitem {s("abc")}')).toStrictEqual(['item a', 'item b', 'item c'])
    expect(evalContentsS('-=-\nitem {divide(s("ab"), 2)}')).toStrictEqual(['item [a]', 'item [b]'])
    expect(evalContentsS('-=-\nitem {divide(s("abcd"), 2)}')).toStrictEqual(['item [a b]', 'item [c d]'])
  })

  test('escaped brackets', () => {
    expect(evalContentsS('item ["a\\]b"]')).toStrictEqual(['item [a]b]'])
    expect(evalContentsS('-=-\nitem {s("a\\}b c")}')).toStrictEqual(['item a}b', 'item c'])
  })
})

// Math.random() == 0.5 is a zero jitter nudge, so schedule order is strict
// least-recently-reviewed first.
function withoutJitter(f) {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.5)
  try {
    return f()
  } finally {
    random.mockRestore()
  }
}

describe('scheduleBlocks', () => {
  test('no suffix picks 1', () => {
    const text = `
      -=- tasks
      t1: task one
      t2: task two
      t3: task three
      -=-
      {scheduleBlocks('tasks')}
    `.replaceAll(/^ */mg, '')

    expect(evalContentsS(text)).toHaveLength(3)
  })

  test('dash suffix picks n', () => {
    const text = `
      -=- tasks
      t1: task one
      t2: task two
      t3: task three
      -=-
      {scheduleBlocks('tasks-2')}
    `.replaceAll(/^ */mg, '')

    expect(evalContentsS(text)).toHaveLength(2)
  })

  test('dash suffix 0 picks 0', () => {
    const text = `
      -=- tasks
      t1: task one
      t2: task two
      -=-
      {scheduleBlocks('tasks-0')}
    `.replaceAll(/^ */mg, '')

    expect(evalContentsS(text)).toStrictEqual([])
  })

  test('percent suffix sets the shuffle factor, count still applies', () => {
    const text = `
      -=- tasks
      t1: task one
      t2: task two
      t3: task three
      -=-
      {scheduleBlocks('tasks-2%50')}
    `.replaceAll(/^ */mg, '')

    expect(evalContentsS(text)).toHaveLength(2)
  })

  test('%0 shuffle factor is strict oldest-first, so the order never varies', () => {
    const text = `
      -=- tasks
      ${[...Array(12).keys()].map(i => `t${i}: task ${i}`).join('\n')}
      -=-
      {scheduleBlocks('tasks%0')}
    `.replaceAll(/^ */mg, '')

    const first = evalContentsS(text)
    expect(first).toHaveLength(12)
    for (let i = 0; i < 20; i++) expect(evalContentsS(text)).toStrictEqual(first)
  })

  test('a quota puts the tickets short of it first, the furthest behind first, and the met ones last', () => {
    const now = Date.now()
    const day = 24 * 60 * 60 * 1000
    const review = (time, minutes) => ({ time, length: minutes * 60 * 1000, accepted: true })
    const memory = new Map([['cards', legacyCards({
      t1: { reviewed: now - 3 * day },
      // 1h/month allots 2m a day: owes three days' worth since.
      t2: { reviewed: now - 3 * day, reviews: [review(now - 3 * day, 2)] },
      // A session counts for at most three days' allotments, 6m here: owes one day's.
      t3: { reviewed: now - 3 * day, reviews: [review(now - 3 * day, 60)] },
      // Logged plenty, long ago: owes the whole quota.
      t4: { reviewed: now - 40 * day, reviews: [review(now - 40 * day, 120)] },
      // Yesterday's 4m covers today.
      t5: { reviewed: now - day, reviews: [review(now - day, 4)] },
    })]])
    const text = `
      -=- tasks
      t1: task one
      t2: task two [\`1h/month\`]quota
      t3: task three [\`1h/month\`]quota
      t4: task four [\`1h/month\`]quota
      t5: task five [\`1h/month\`]quota
      -=-
      {scheduleBlocks('tasks%0')}
    `.replaceAll(/^ */mg, '')

    const lines = evalContentsMem(text, memory)[0]
    expect(lines.map(l => l.key)).toStrictEqual(['t4', 't2', 't3', 't1', 't5'])
  })

  test('digits without dash are part of name', () => {
    const text = `
      -=- tasks2
      t1: task one
      -=-
      {scheduleBlocks('tasks2')}
    `.replaceAll(/^ */mg, '')

    expect(evalContentsS(text)).toHaveLength(1)
  })

  test('a leading - opts a line out of prefixing and is stripped', () => {
    const text = `
      -=- tasks
      -shared: shared one [s('12')]
      t1: task one
      -=-
      {scheduleBlocks('pre@tasks%0')}
    `.replaceAll(/^ */mg, '')

    const lines = evalContents(text)
    expect(lines.map(l => [l.key, l.contents, l.source?.contents]).sort()).toStrictEqual([
      ["pre-t1", "pre-t1: task one", undefined],
      ["shared", "shared: shared one [1 2]", "shared: shared one !!1!!"],
    ])
  })

  test('a prefixed block prepends the prefix to key and contents, leaving other blocks alone', () => {
    const text = `
      -=- tasks
      t1: task one [s('12')]tagA:show-5
      -=- other
      o1: other one [s('34')]tagB
      -=-
      {scheduleBlocks('pre@tasks-1 other-1')}
    `.replaceAll(/^ */mg, '')

    expect(evalContents(text)).toStrictEqual([
      {
        "contents": "pre-t1: task one [1 2]",
        "key": "pre-t1",
        "kind": "renderline",
        "separator": null,
        "source": {
          "kind": "interpolable-line",
          "contents": "pre-t1: task one !!1!!",
          "interpols": [
            {
              "kind": "interpolate",
              "command": "s('12')",
              "marker": "!!1!!",
              "tag": "tagA",
              "tags": ["show-5"],
            },
          ],
          "substitutions": [
            {
              "kind": "substitution",
              "contents": ["1", "2"],
              "marker": "!!1!!",
              "tag": "tagA",
              "tags": ["show-5"],
            },
          ],
        },
      },
      {
        "contents": "o1: other one [3 4]",
        "key": "o1",
        "kind": "renderline",
        "separator": null,
        "source": {
          "kind": "interpolable-line",
          "contents": "o1: other one !!1!!",
          "interpols": [
            {
              "kind": "interpolate",
              "command": "s('34')",
              "marker": "!!1!!",
              "tag": "tagB",
              "tags": null,
            },
          ],
          "substitutions": [
            {
              "kind": "substitution",
              "contents": ["3", "4"],
              "marker": "!!1!!",
              "tag": "tagB",
              "tags": null,
            },
          ],
        },
      },
    ])
  })
})

describe('integration', () => {
  test('aba split', () => {
    const text = `
      -=- a
      1
      2
      -=- b
      3
      4
      -=-
      {[a1,a2]=divide(block('a'), 2); return [...a1, ...block('b'), ...a2];}
    `.replaceAll(/^ */mg, '')

    expect(evalContentsS(text)).toStrictEqual(['1', '3', '4', '2'])
  })
})

describe('block subdecks', () => {
  const headersOf = (text) => evalContentsMem(text)[2]
  const deckOf = (text, name, memory) => evalBlockDeck(text, name, headersOf(text), memory)
  const deckS = (text, name, memory) => deckOf(text, name, memory).map(rl => rl.contents)

  test('blockNames lists the named blocks, not the main ones', () => {
    const text = `
      a
      -=- one
      b
      --- two
      c
      -=-
      d
    `.replaceAll(/^ */mg, '')

    expect(blockNames(headersOf(text))).toStrictEqual(new Set(['one', 'two']))
  })

  test('a header parses like an item: Key: description, else the first word is the key', () => {
    const text = `
      -=-   one: the first
      b
      ---two
      c
      -=- three is a description
      d
    `.replaceAll(/^ */mg, '')

    const headers = headersOf(text)
    expect(headers.map(h => [h.key, h.contents])).toStrictEqual([
      ['one', 'one: the first'],
      ['two', 'two'],
      ['three', 'three is a description'],
    ])
    expect(evalContentsS(text)).toStrictEqual([])
    expect(deckS(text, 'three')).toStrictEqual(['d'])
  })

  test('a header interpolates and explodes; only the first exploded value names the block', () => {
    const text = `
      {k='K';}
      -=- Key-{s('A B')}: [k]
      x
      -=- [k]t: tagged
      y
    `.replaceAll(/^ */mg, '')

    const headers = headersOf(text)
    expect(headers.map(h => h && h.key)).toStrictEqual([null, 'Key-A', '[K]'])
    expect(headers[1].contents).toStrictEqual('Key-A: [K]')
    expect(headers[2].source.substitutions[0].tag).toStrictEqual('t')
    expect(deckS(text, 'Key-A')).toStrictEqual(['x'])
    expect(deckS(text, 'Key-B')).toStrictEqual([])
  })

  test('a header whose explode yields nothing drops the block', () => {
    const text = `
      -=- {undefined}gone
      x
      -=-
      {block('gone')}
    `.replaceAll(/^ */mg, '')

    expect(headersOf(text)[0]).toBeNull()
    expect(evalContentsS(text)[0]).toMatch(/^error: block\('gone'\)/)
  })

  test('#tag is shorthand for []tag, at a word start only', () => {
    const [item] = evalContents('warmup: #warm:hide Key#2 a#b')

    expect(item.contents).toStrictEqual('warmup: [] Key#2 a#b')
    expect(item.key).toStrictEqual('warmup')
    expect(item.source.substitutions).toStrictEqual([
      { kind: 'substitution', contents: [''], marker: '!!1!!', tag: 'warm', tags: ['hide'] },
    ])
  })

  test('#scheduled, #shuffled and #unscheduled are shorthand for an order field, the named value first', () => {
    const orders = (src) => evalContents(src)[0].source.substitutions.map(s => [s.tag, s.contents, s.tags])

    expect(orders('w: #scheduled:hide')).toStrictEqual([['order', ['scheduled', 'unscheduled'], ['hide', 'show-1']]])
    expect(orders('w: #shuffled')).toStrictEqual([['order', ['shuffled', 'unscheduled', 'scheduled'], ['show-1']]])
    expect(orders('w: #unscheduled:show-2')).toStrictEqual([['order', ['unscheduled', 'scheduled', 'shuffled'], ['show-2']]])
    expect(orders('w: #unscheduleNew')).toStrictEqual([['order', ['unscheduleNew', 'scheduled', 'unscheduled'], ['show-1']]])
    expect(orders('w: #byReviews')).toStrictEqual([['order', ['byReviews', 'scheduled', 'unscheduled'], ['show-1']]])
    expect(orders('w: #typingSchedule')).toStrictEqual([['order', ['typingSchedule', 'scheduled', 'unscheduled'], ['show-1']]])
  })

  test("a header's order overrides the marker", () => {
    const items = 'ABCDEFGHIJKLMNOP'.split('')
    const body = items.join('\n')
    const memory = new Map([['cards', legacyCards({ A: { reviewed: 3 }, B: { reviewed: 1 }, C: { reviewed: 2 } })]])

    expect(deckS(`--- w: #unscheduled\n${body}`, 'w')).toStrictEqual(items)
    expect(deckS(`-=- w: #shuffled\n${body}`, 'w')).not.toStrictEqual(items)
    expect(withoutJitter(() => deckS('--- w: #scheduled\nA\nB\nC', 'w', memory))[0]).toStrictEqual('B')
    expect(evalContentsS(`--- w: #unscheduled\n${body}\n-=-\n{block('w')}`)).toStrictEqual(items)
  })

  test('#unscheduleNew keeps never-reviewed lines first, in block order, then schedules the rest', () => {
    const memory = new Map([['cards', legacyCards({ B: { reviewed: 2 }, D: { reviewed: 1 } })]])

    expect(withoutJitter(() => deckS('-=- w: #unscheduleNew\nA\nB\nC\nD\nE', 'w', memory))).toStrictEqual(['A', 'C', 'E', 'D', 'B'])
  })

  test('#byReviews tiers lines by review count, fewest first: the never-reviewed in block order, each tier least-recently-reviewed first', () => {
    const review = time => ({ time, length: 60000, accepted: true })
    const memory = new Map([['cards', legacyCards({
      B: { reviewed: 5, reviews: [review(1), review(5)] },
      C: { reviewed: 3, reviews: [review(3), { time: 4, length: 60000, accepted: false }] },
      D: { reviewed: 2, reviews: [review(2)] },
      F: { reviewed: 9 },
      G: { reviewed: 1, reviews: [review(0), review(1)] },
    })]])

    expect(withoutJitter(() => deckS('-=- w: #byReviews\nA\nB\nC\nD\nE\nF\nG', 'w', memory))).toStrictEqual(['A', 'E', 'D', 'C', 'F', 'G', 'B'])
  })

  test('#typingSchedule: never-reviewed first, in block order; then reviews since the last, weighted by slowness', () => {
    const typed = (wpm, ...times) => times.map(time => ({ time, length: 30000, accepted: true, wpm }))
    // The texts' means are 40, 100, 100, 100 and 300: the median is 100.
    const memory = new Map([['cards', legacyCards({
      // 9 reviews since, weight 1 (no typed runs): 9
      F: { reviewed: 5, reviews: [{ time: 5, length: 30000, accepted: true }] },
      // 3 since; speed (5 × 40 + 7 × 100) / 12 = 75, weight (100/75)^3 = 2.37: 7.1
      B: { reviewed: 22, reviews: typed(40, 1, 2, 3, 4, 22) },
      // 4 since, weight 1: 4
      C: { reviewed: 20, reviews: typed(100, 20) },
      // 1 since, weight 1: 1
      G: { reviewed: 27, reviews: typed(100, 27) },
      // 2 since; speed (5 × 300 + 7 × 100) / 12 = 183, weight 0.16, capped at 1/3: 0.67
      E: { reviewed: 25, reviews: typed(300, 6, 7, 8, 9, 25) },
      // none since: 0
      D: { reviewed: 30, reviews: typed(100, 30) },
    })]])

    expect(withoutJitter(() => deckS('-=- w: #typingSchedule\nA\nB\nC\nD\nE\nF\nG\nH', 'w', memory))).toStrictEqual(['A', 'H', 'F', 'B', 'C', 'G', 'E', 'D'])
  })

  test('#typingSchedule without typed runs goes least-recently-reviewed first', () => {
    const memory = new Map([['cards', legacyCards({ A: { reviewed: 3 }, B: { reviewed: 1 }, C: { reviewed: 2 } })]])

    expect(withoutJitter(() => deckS('-=- w: #typingSchedule\nA\nB\nC', 'w', memory))).toStrictEqual(['B', 'C', 'A'])
  })

  test('#typingSchedule keeps an FSRS card waiting until it is due, however slow and stale', () => {
    const now = Date.now()
    const typed = (wpm, time) => ({ reviewed: time, reviews: [{ time, length: 30000, accepted: true, wpm }] })
    const memory = new Map([['cards', legacyCards({
      A: { ...typed(50, now - 3 * 60000), fsrs: now - 3 * 60000 },
      B: typed(100, now - 2 * 60000),
      C: typed(100, now - 60000),
    })]])

    expect(withoutJitter(() => deckS('-=- w: #typingSchedule\nA\nB\nC', 'w', memory))).toStrictEqual(['B', 'C', 'A'])
  })

  test('name:: moves a line to the end of the block written as name, in file order', () => {
    const text = `
      a::d
      -=- a: #unscheduled
      a
      b
      -=-
      a
      a::c
    `.replaceAll(/^ */mg, '')

    expect(evalContentsS(text)).toStrictEqual(['a'])
    expect(deckS(text, 'a')).toStrictEqual(['a', 'b', 'd', 'c'])
  })

  test('name:: without a block written as name makes that block, callable from any block', () => {
    const text = "-=- block\nanother::thing: do it\n-=-\n{scheduleBlocks('another')}"

    expect(evalContentsS(text)).toStrictEqual(['thing: do it'])
    expect(blockNames(headersOf(text))).toStrictEqual(new Set(['another', 'block']))
  })

  test(':: with no name defines a line: kept out of every block, evaluated after them', () => {
    const text = "-=-\n{k='G';}\nScales:\n::Scales: [k] three octaves\n::Key-{s('C,D')}: [k]"
    const [out, , , definitions] = evalContentsMem(text)

    expect(out.map(l => l.contents)).toStrictEqual(['Scales:'])
    expect(definitions.map(l => [l.key, l.contents])).toStrictEqual([
      ['Scales', 'Scales: [G] three octaves'], ['Key-C', 'Key-C: [G]'], ['Key-D', 'Key-D: [G]'],
    ])
  })

  test('a line of comma-separated keys is one line per key', () => {
    expect(evalContentsS("-=-\nA, B:,C\n2x D, E")).toStrictEqual(['A', 'B:', 'C', 'D', 'D', 'E', 'E'])
    expect(evalContentsS("-=-\nA: one, two")).toStrictEqual(['A: one, two'])
    expect(deckS("-=- w: #unscheduled\nX\n-=-\nw::A, B", 'w')).toStrictEqual(['X', 'A', 'B'])
  })

  test('a key without a colon can carry tags in a key list, keeping its key', () => {
    const lines = evalContents("-=-\nScales3 [`1h/3days`]quota, Arps3\nSolo [`30m/week`]quota")
    expect(lines.map(l => l.key)).toStrictEqual(['Scales3', 'Arps3', 'Solo'])
    expect(lines[0].source.substitutions.map(s => [s.tag, s.contents])).toStrictEqual([['quota', ['1h/3days']]])
    expect(lines[2].source.substitutions.map(s => [s.tag, s.contents])).toStrictEqual([['quota', ['30m/week']]])
    // Commas inside a tag don't split; anything after a `:` keeps the line whole.
    expect(evalContents("-=-\nA [s('x, y')]t, B").map(l => l.key)).toStrictEqual(['A', 'B'])
    expect(evalContents("-=-\nA: [s('x')]t, B").map(l => l.key)).toStrictEqual(['A'])
  })

  test('a tagged key schedules by its quota', () => {
    const memory = new Map([['cards', legacyCards({ A: { reviewed: 1 }, B: { reviewed: 2 } })]])
    expect(withoutJitter(() => deckS("-=- warmup\nA, B [`1h/month`]quota", 'warmup', memory))[0]).toStrictEqual('B [1h/month]')
  })

  test('a #unscheduled header instantiates in written order, not schedule-sorted', () => {
    const memory = new Map([['cards', legacyCards({ A: { reviewed: 3 }, B: { reviewed: 1 }, C: { reviewed: 2 } })]])

    expect(deckS("-=- warmup: #unscheduled\nA\nB\nC", 'warmup', memory)).toStrictEqual(['A', 'B', 'C'])
    expect(withoutJitter(() => deckS("-=- warmup\nA\nB\nC", 'warmup', memory))[0]).toStrictEqual('B')
  })

  test('the deck reuses the given headers instead of re-evaluating them', () => {
    const text = `
      {n=(globalThis.headerCount=(globalThis.headerCount||0)+1);}
      -=- B[n]
      x
    `.replaceAll(/^ */mg, '')

    const headers = headersOf(text)
    expect(headers[1].key).toMatch(/^B\[\d+\]$/)
    expect(evalBlockDeck(text, headers[1].key, headers).map(rl => rl.contents)).toStrictEqual(['x'])
  })

  test('a named block adds nothing to the root deck and instantiates as a deck', () => {
    const text = `
      sub
      -=- sub
      b
      c
    `.replaceAll(/^ */mg, '')

    expect(evalContentsS(text)).toStrictEqual(['sub'])
    expect(deckS(text, 'sub').slice().sort()).toStrictEqual(['b', 'c'])
  })

  test('the block stays callable', () => {
    const text = `
      -=- sub
      b
      -=-
      {block('sub')}
    `.replaceAll(/^ */mg, '')

    expect(evalContentsS(text)).toStrictEqual(['b'])
    expect(deckS(text, 'sub')).toStrictEqual(['b'])
  })

  test('the deck is ordered like scheduleBlocks: least-recently-reviewed first', () => {
    const text = "-=- sub\nA\nB\nC"
    const memory = new Map([['cards', legacyCards({ A: { reviewed: 3 }, B: { reviewed: 1 }, C: { reviewed: 2 } })]])

    expect(withoutJitter(() => deckS(text, 'sub', memory))[0]).toStrictEqual('B')
  })

  test('the block sees blocks defined after it and globals assigned in main blocks', () => {
    const text = `
      -=- sub
      {block('later')}
      [g]
      -=- later
      L
      -=-
      {g='G';}
    `.replaceAll(/^ */mg, '')

    expect(deckS(text, 'sub').slice().sort()).toStrictEqual(['L', '[G]'])
  })

  test('items are ordinary items: interpolations, keys and tags survive', () => {
    const [item] = deckOf("-=- sub\nKEY: [s('x y')]t\n", 'sub')

    expect(item.contents).toStrictEqual('KEY: [x y]')
    expect(item.key).toStrictEqual('KEY')
    expect(item.source.substitutions).toStrictEqual([
      { kind: 'substitution', contents: ['x', 'y'], marker: '!!1!!', tag: 't', tags: null },
    ])
  })

  test('`name*` expands to the block, ordered like its subdeck', () => {
    const memory = new Map([['cards', legacyCards({ A: { reviewed: 3 }, B: { reviewed: 1 }, C: { reviewed: 2 } })]])

    expect(withoutJitter(() => evalContentsMem("-=- sub\nA\nB\nC\n-=-\nsub*", memory))[0][0].contents).toStrictEqual('B')
    expect(evalContentsMem("-=- sub: #unscheduled\nA\nB\nC\n-=-\nsub*", memory)[0].map(l => l.contents))
      .toStrictEqual(['A', 'B', 'C'])
  })

  test('`name*` mixes with keys in a list, takes a multiplier and a relocation', () => {
    expect(evalContentsS("-=- sub: #unscheduled\nA\nB\n-=-\nX, sub*, Y")).toStrictEqual(['X', 'A', 'B', 'Y'])
    expect(evalContentsS("-=- sub: #unscheduled\nA\n-=-\n2x sub*")).toStrictEqual(['A', 'A'])
    expect(evalContentsS("-=- sub: #unscheduled\nA\n-=- w\n-=-\nw::sub*\n{block('w')}")).toStrictEqual(['A'])
  })

  test('`prefix@name*` expands to the block prefixed, like scheduleBlocks', () => {
    expect(evalContentsS("-=- sub: #unscheduled\nA\n-shared\n-=-\nX, P@sub*")).toStrictEqual(['X', 'P-A', 'shared'])
  })

  test('`name+` is the item `name` while its block yields lines, and nothing once it yields none', () => {
    const text = "-=- full\nA\n-=- commented\n# A\n-=- gated\n{Array.of()}\n-=- bare\n-=-\nX, full+, commented+, gated+, bare+, Y"

    expect(evalContents(text).map(l => [l.key, l.contents])).toStrictEqual([['X', 'X'], ['full', 'full'], ['Y', 'Y']])
    expect(deckS(text, 'full')).toStrictEqual(['A'])
  })

  test('`name+` stands alone, takes tags, a multiplier, a relocation and a prefix', () => {
    expect(evalContentsS("-=- full\nA\n-=-\nfull+")).toStrictEqual(['full'])
    expect(evalContentsS("-=- full\nA\n-=-\n2x full+")).toStrictEqual(['full', 'full'])
    expect(evalContentsS("-=- full\nA\n-=- w\n-=-\nw::full+\n{block('w')}")).toStrictEqual(['full'])
    expect(evalContents("-=- full\nA\n-=-\nP@full+").map(l => [l.key, l.contents])).toStrictEqual([['P@full', 'P@full']])

    const [item] = evalContents("-=- full\nA\n-=-\nfull+ [`1h/week`]quota")
    expect([item.key, item.source.substitutions.map(s => [s.tag, s.contents])]).toStrictEqual(['full', [['quota', ['1h/week']]]])
    expect(evalContentsS("-=- empty\n-=-\nempty+ [`1h/week`]quota")).toStrictEqual([])
  })

  test('`prefix@name` without `*` is one item keyed `prefix@name`, its deck the block prefixed', () => {
    const text = "-=- sub: #unscheduled\nA\n-shared\n-=-\nX, P@sub\nItem < Q@sub, Item-head"

    expect(evalContents(text).map(l => [l.key, l.contents])).toStrictEqual([['X', 'X'], ['P@sub', 'P@sub'], ['Item', 'Item']])
    expect(deckS(text, 'Item').sort()).toStrictEqual(['Item-head', 'Q@sub'])
    expect(evalBlockDeck(text, 'P@sub', evalContentsMem(text)[2]).map(l => [l.key, l.contents])).toStrictEqual([['P-A', 'P-A'], ['shared', 'shared']])
  })

  test('`Item < rest` shows Item and makes rest its block', () => {
    const text = "-=- sub: #unscheduled\nA\nB\n-=-\nX\nItem < P@sub*, Item-head\nY"

    expect(evalContentsS(text)).toStrictEqual(['X', 'Item', 'Y'])
    expect(deckS(text, 'Item').sort()).toStrictEqual(['Item-head', 'P-A', 'P-B'])
    expect(evalContentsS("-=- Item: #unscheduled\nA\n-=-\n2x Item < B: b [s('1')]")).toStrictEqual(['Item', 'Item'])
    expect(deckS("-=- Item: #unscheduled\nA\n-=-\n2x Item < B: b [s('1')]", 'Item')).toStrictEqual(['A', 'B: b [1]'])
  })

  test('`Item < rest` keeps the tags on the Item', () => {
    const text = "-=-\nItem [`1h/week`]quota < A, B"
    const [item] = evalContents(text)

    expect([item.key, item.source.substitutions.map(s => [s.tag, s.contents])]).toStrictEqual(['Item', [['quota', ['1h/week']]]])
    expect(deckS(text, 'Item').sort()).toStrictEqual(['A', 'B'])
  })

  test('an unknown name, or a context entry that is not a block, yields nothing', () => {
    expect(deckS("-=- sub\nb", 'nope')).toStrictEqual([])
    expect(deckS("-=- sub\nb", 'memory')).toStrictEqual([])
  })

  test('a subdeck reads `remember`ed globals back from memory instead of rolling them', () => {
    const text = "{k=remember('k', () => [String(Math.random())]);}\n-=- sub\n{k}\n-=-\n{k}"
    const [[root], memory, headers] = evalContentsMem(text)

    expect(memory.get('remembered')).toStrictEqual({ k: [root.contents] })
    expect(evalBlockDeck(text, 'sub', headers, memory).map(rl => rl.contents)).toStrictEqual([root.contents])
    expect(evalBlockDeck(text, 'sub', headers)[0].contents).not.toBe(root.contents)
  })

  test('evaluating the text rolls `remember`ed globals again', () => {
    // `-=-` keeps the order: a shuffled block may evaluate `{k}` before `k=`.
    const text = "-=-\n{k=remember('k', () => [String(Math.random())]);}\n{k}"
    const [[first], memory] = evalContentsMem(text)

    expect(evalContentsMem(text, memory)[0][0].contents).not.toBe(first.contents)
  })
})

describe('memory', () => {
  test('basic', () => {
    const text = `
      {memory.set('a', (memory.get('a') || 0) + 1);}
    `.replaceAll(/^ */mg, '')

    const [out, mem1] = evalContentsMem(text)
    const [_, mem2] = evalContentsMem(text, mem1)

    expect(out).toStrictEqual([])
    expect(mem1).toStrictEqual(new Map([["a", 1]]))
    expect(mem2).toStrictEqual(new Map([["a", 2]]))
  })
})

describe('evaling items inside a block', () => {
  test('evalItem', () => {
    const text = `
      -=- a
      a
      b
      c
      -=-
      {blockLines('a')}
    `.replaceAll(/^ */mg, '')

    expect(evalContentsS(text)).toStrictEqual(['a', 'b', 'c'])
  })

  test('blockLines preserve source', () => {
    const text = `
      -=- a
      a: [s('12')] [s('34')]tagX
      -=-
      {blockLines('a')}
    `.replaceAll(/^ */mg, '')

    expect(evalContents(text)).toStrictEqual([
      {
        "contents": "a: [1 2] [3 4]",
        "key": "a",
        "kind": "renderline",
        "separator": null,
        "source": {
          "contents": "a: !!1!! !!2!!",
          "interpols": [
            {
              "command": "s('12')",
              "kind": "interpolate",
              "marker": "!!1!!",
              "tag": "tag1",
              "tags": null,
            },
            {
              "command": "s('34')",
              "kind": "interpolate",
              "marker": "!!2!!",
              "tag": "tagX",
              "tags": null,
            },
          ],
          "kind": "interpolable-line",
          "substitutions": [
            {
              "contents": [
                "1",
                "2",
              ],
              "kind": "substitution",
              "marker": "!!1!!",
              "tag": "tag1",
              "tags": null,
            },
            {
              "contents": [
                "3",
                "4",
              ],
              "kind": "substitution",
              "marker": "!!2!!",
              "tag": "tagX",
              "tags": null,
            },
          ],
        },
      },
    ])
  })
})

describe('rotateInterpolableLine', () => {
  test('evalItem', () => {
    const text = `
      Thing: do it [s('12')]tagS [s('12')]tagK
    `.replaceAll(/^ */mg, '')

    const item = evalContents(text)[0]

    expect(item).toStrictEqual({
      "contents": "Thing: do it [1 2] [1 2]",
      "key": "Thing",
      "kind": "renderline",
      "separator": null,
      "source": {
        "contents": "Thing: do it !!1!! !!2!!",
        "interpols": [
          {
            "command": "s('12')",
            "kind": "interpolate",
            "marker": "!!1!!",
            "tag": "tagS",
            "tags": null,
          },
          {
            "command": "s('12')",
            "kind": "interpolate",
            "marker": "!!2!!",
            "tag": "tagK",
            "tags": null,
          },
        ],
        "kind": "interpolable-line",
        "substitutions": [
          {
            "contents": [
              "1",
              "2",
            ],
            "kind": "substitution",
            "marker": "!!1!!",
            "tag": "tagS",
            "tags": null,
          },
          {
            "contents": [
              "1",
              "2",
            ],
            "kind": "substitution",
            "marker": "!!2!!",
            "tag": "tagK",
            "tags": null,
          },
        ],
      },
    })

    expect(rotateInterpolableLine(item)).toStrictEqual({
      "contents": "Thing: do it [2 1] [2 1]",
      "key": "Thing",
      "kind": "renderline",
      "separator": null,
      "source": {
        "contents": "Thing: do it !!1!! !!2!!",
        "interpols": [
          {
            "command": "s('12')",
            "kind": "interpolate",
            "marker": "!!1!!",
            "tag": "tagS",
            "tags": null,
          },
          {
            "command": "s('12')",
            "kind": "interpolate",
            "marker": "!!2!!",
            "tag": "tagK",
            "tags": null,
          },
        ],
        "kind": "interpolable-line",
        "substitutions": [
          {
            "contents": [
              "2",
              "1",
            ],
            "kind": "substitution",
            "marker": "!!1!!",
            "tag": "tagS",
            "tags": null,
          },
          {
            "contents": [
              "2",
              "1",
            ],
            "kind": "substitution",
            "marker": "!!2!!",
            "tag": "tagK",
            "tags": null,
          },
        ],
      },
    })

    expect(rotateInterpolableLine(item, 'tagK')).toStrictEqual({
      "contents": "Thing: do it [1 2] [2 1]",
      "key": "Thing",
      "kind": "renderline",
      "separator": null,
      "source": {
        "contents": "Thing: do it !!1!! !!2!!",
        "interpols": [
          {
            "command": "s('12')",
            "kind": "interpolate",
            "marker": "!!1!!",
            "tag": "tagS",
            "tags": null,
          },
          {
            "command": "s('12')",
            "kind": "interpolate",
            "marker": "!!2!!",
            "tag": "tagK",
            "tags": null,
          },
        ],
        "kind": "interpolable-line",
        "substitutions": [
          {
            "contents": [
              "1",
              "2",
            ],
            "kind": "substitution",
            "marker": "!!1!!",
            "tag": "tagS",
            "tags": null,
          },
          {
            "contents": [
              "2",
              "1",
            ],
            "kind": "substitution",
            "marker": "!!2!!",
            "tag": "tagK",
            "tags": null,
          },
        ],
      },
    })
  })
})

describe('keys', () => {
  test('check IR for key parsing', () => {
    const text = `DoTheLaundry: do it`

    expect(evalContents(text)).toStrictEqual([
      {
        "contents": "DoTheLaundry: do it",
        "key": "DoTheLaundry",
        "kind": "renderline",
        "separator": null,
        "source": null,
      }
    ])
  })

  test('parse keys without a colon', () => {
    const text = `DoTheLaundry`

    expect(evalContents(text)).toStrictEqual([
      {
        "contents": "DoTheLaundry",
        "key": "DoTheLaundry",
        "kind": "renderline",
        "separator": null,
        "source": null,
      }
    ])
  })

  test('a line without a key gets Nr and 6 hex digits of its hash', () => {
    const [item] = evalContents('do the laundry')

    expect(item.key).toMatch(/^Nr[0-9a-f]{6}$/)
    expect(evalContents('do the laundry')[0].key).toStrictEqual(item.key)
    expect(evalContents('do the dishes')[0].key).not.toStrictEqual(item.key)
  })

  test('the hash key survives a re-roll, but exploded lines get their own', () => {
    const [item] = evalContents("play [s('abcdef')] now")

    expect(rotateInterpolableLine(item).key).toStrictEqual(item.key)
    expect(evalRenderLine(item).key).toStrictEqual(item.key)

    const exploded = evalContents("play {s('ab')} now").map(l => l.key)
    expect(new Set(exploded).size).toStrictEqual(2)
  })

  test('each copy of a line without a key is its own item', () => {
    // The first copy keeps the key a single line gets.
    expect(evalContents("-=-\nplay [s('abcdef')] now").map(l => l.key)).toStrictEqual(['Nra6a1cc'])
    expect(evalContents("-=-\n3x play [s('abcdef')] now").map(l => l.key).sort())
      .toStrictEqual(['Nr25c9b8', 'Nra6a1cc', 'Nrcc32ca'])
    expect(new Set(evalContents("play {s('aab')} now").map(l => l.key)).size).toStrictEqual(3)
  })

  test('lines that differ only inside their [] get their own keys', () => {
    expect(evalContents("-=-\n[s('ab')]:show-1\n[s('cd')]:show-1\nplay [s('ab')] now\nplay [s('cd')] now").map(l => l.key).sort())
      .toStrictEqual(['Nr7550ce', 'Nr9fac00', 'Nrd94a2f', 'Nrf1b991'])
  })
})

describe('extractTagFunctions', () => {
  test('extracts a function and its args', () => {
    expect(extractTagFunctions(['function-arg1-arg2']))
      .toStrictEqual(new Map([['function', ['arg1', 'arg2']]]))
  })

  test('no tags => empty map', () => {
    expect(extractTagFunctions(null)).toStrictEqual(new Map())
    expect(extractTagFunctions([])).toStrictEqual(new Map())
  })

  test('a bare tag has no args', () => {
    expect(extractTagFunctions(['show'])).toStrictEqual(new Map([['show', []]]))
  })

  test('each tag becomes its own entry, last one wins per function', () => {
    expect(extractTagFunctions(['show-5', 'crop-2-4']))
      .toStrictEqual(new Map([['show', ['5']], ['crop', ['2', '4']]]))
    expect(extractTagFunctions(['show-1', 'show-9']))
      .toStrictEqual(new Map([['show', ['9']]]))
  })

  test('reads the tags a real interpolation parses out', () => {
    const item = evalContents("Thing: do it [s('12')]tag:show-5:crop-2-4")[0]

    expect(extractTagFunctions(item.source.substitutions[0].tags))
      .toStrictEqual(new Map([['show', ['5']], ['crop', ['2', '4']]]))
  })
})

describe('renderLineContentWithTags', () => {
  test('renderLineContentWithTags 0', () => {
    const text = `
      x
    `.replaceAll(/^ */mg, '')

    const item = evalContents(text)[0]

    expect(renderLineContentWithTags(item)).toStrictEqual([[['string', 'x']], new Map()])
  })

  test('renderLineContentWithTags', () => {
    const text = `
      Thing: do it [s('123456')]tag:show-5
    `.replaceAll(/^ */mg, '')

    const item = evalContents(text)[0]

    expect(renderLineContentWithTags(item)).toStrictEqual(
      [
        [
          [
            "string",
            "Thing: do it ",
          ],
          [
            "tag",
            "tag",
          ],
        ],
        new Map([[
          "tag", {
            "contents": [
              "1",
              "2",
              "3",
              "4",
              "5",
            ],
            "kind": "substitution",
            "marker": "!!1!!",
            "tag": "tag",
            "tags": ["show-5"],
          }],
        ]),
      ]
    )
  })

  test('the tenth field is not read as the first one', () => {
    const fields = Array.from({ length: 10 }, (_, i) => `[\`${i + 1}\`]f${i + 1}`).join(' ')
    const item = evalContents(`x ${fields} y`)[0]

    expect(renderLineContentWithTags(item)[0].filter(ct => ct[0] == 'tag').map(ct => ct[1]))
      .toStrictEqual(Array.from({ length: 10 }, (_, i) => `f${i + 1}`))
    expect(renderLineContentWithTags(item)[0].at(-1)).toStrictEqual(['string', ' y'])
  })
})

describe('freeze', () => {
  test('a `freeze` tag marks the interpolate and its substitution as frozen', () => {
    const item = evalContents("Thing: do it [s('12')]tag:freeze")[0]

    expect(isFrozen(item.source.interpols[0])).toBe(true)
    expect(isFrozen(item.source.substitutions[0])).toBe(true)
  })

  test('without `freeze`, the interpolate and substitution are not frozen', () => {
    const item = evalContents("Thing: do it [s('12')]tag")[0]

    expect(isFrozen(item.source.interpols[0])).toBe(false)
    expect(isFrozen(item.source.substitutions[0])).toBe(false)
  })

  test('rotateInterpolableLine still rotates a frozen substitution (freeze only blocks re-eval)', () => {
    const frozen = evalContents("Thing: do it [s('12')]tag:freeze")[0]
    // sanity: initial value is the first rotation
    expect(frozen.contents).toBe("Thing: do it [1 2]")
    // rotating a frozen substitution works like any other
    expect(rotateInterpolableLine(frozen).contents).toBe("Thing: do it [2 1]")
  })

  // freeze == reuse: a frozen tag keeps its value across re-eval. Proven with
  // memory as the changing DSL input: the command reads memory.get('k'), then
  // re-eval runs against a different memory. A frozen tag ignores the change; a
  // non-frozen one picks it up.
  test('evalRenderLine reuses a frozen substitution instead of re-evaluating it', () => {
    const [[item]] = evalContentsMem("Line: [memory.get('k')]tag:freeze", new Map([['k', 'A']]))
    expect(item.contents).toBe("Line: [A]")

    const reevaluated = evalRenderLine(item, new Map([['k', 'B']]))
    expect(reevaluated.contents).toBe("Line: [A]") // frozen: memory change ignored
  })

  test('evalRenderLine re-evaluates a non-frozen substitution', () => {
    const [[item]] = evalContentsMem("Line: [memory.get('k')]tag", new Map([['k', 'A']]))
    expect(item.contents).toBe("Line: [A]")

    const reevaluated = evalRenderLine(item, new Map([['k', 'B']]))
    expect(reevaluated.contents).toBe("Line: [B]") // not frozen: picks up the change
  })

  test('a non-frozen interpolation can read a frozen sibling via `frozen`', () => {
    // root is frozen; echo reads root's chosen value out of `frozen.root`
    const item = evalContents("Line: [s('C')]root:freeze [j(frozen.root)]echo")[0]

    expect(item.contents).toBe("Line: [C] [C]")
  })

  test('on re-eval, a non-frozen interpolation reads the frozen value that was kept', () => {
    // root frozen to memory 'A'; echo mirrors it. Re-eval against memory 'B'
    // keeps root at 'A', so echo re-derives 'A' from the kept frozen value.
    const [[item]] = evalContentsMem("Line: [memory.get('k')]root:freeze [j(frozen.root)]echo", new Map([['k', 'A']]))
    expect(item.contents).toBe("Line: [A] [A]")

    const reevaluated = evalRenderLine(item, new Map([['k', 'B']]))
    expect(reevaluated.contents).toBe("Line: [A] [A]")
  })
})

describe('fields (cross-substitution access)', () => {
  test('an interpolation reads any sibling via `fields`, not only frozen ones', () => {
    // `a` is a plain (non-frozen) field; `b` reads it out of `fields.a`.
    const item = evalContents("Line: [s('C')]a [j(fields.a)]b")[0]

    expect(item.contents).toBe("Line: [C] [C]")
  })

  test('`frozen` remains an alias for `fields`', () => {
    const item = evalContents("Line: [s('C')]a [j(frozen.a)]b")[0]

    expect(item.contents).toBe("Line: [C] [C]")
  })

  test('a `computed` field resolves last, so it can read a field written after it', () => {
    // `sum` appears before `b` textually, but `computed` defers it to the last
    // pass, by which point both `a` and `b` are in `fields`. `fields.X` is the
    // field's full value list, so it concatenates them.
    const item = evalContents("Line: [fields.a + fields.b]sum:computed [s('A')]a [s('B')]b")[0]

    expect(item.contents).toBe("Line: [AB] [A] [B]")
  })
})

describe('computed rotation', () => {
  test('rotating a source re-derives the computed field from its new value', () => {
    // `a` cycles A B -> B A; `mirror` re-derives from `fields.a` each rotation.
    const item = evalContents("Line: [s('A B')]a [j(fields.a)]mirror:computed")[0]
    expect(item.contents).toBe("Line: [A B] [A B]")

    const rotated = rotateInterpolableLine(item)
    expect(rotated.contents).toBe("Line: [B A] [B A]")
  })

  test('a computed field does not rotate its own list — it always reflects its source', () => {
    // Rotating only the computed field's tag leaves it re-derived from the
    // (unchanged) source rather than cycling a stored list of its own.
    const item = evalContents("Line: [s('A B')]a [j(fields.a)]mirror:computed")[0]
    expect(item.contents).toBe("Line: [A B] [A B]")

    const rotated = rotateInterpolableLine(item, 'mirror')
    expect(rotated.contents).toBe("Line: [A B] [A B]")
  })

  test('a computed field reading an earlier computed field sees its new value', () => {
    const item = evalContents("Line: [s('A B')]a [j(fields.a)]mirror:computed [j(fields.mirror)]echo:computed")[0]
    expect(item.contents).toBe("Line: [A B] [A B] [A B]")

    const rotated = rotateInterpolableLine(item)
    expect(rotated.contents).toBe("Line: [B A] [B A] [B A]")
  })
})

describe('computed deps', () => {
  const both = "fields.a.join('') + fields.b.join('')"

  test('a `deps-` field is re-derived only when a field it names changed', () => {
    const item = evalContents(`Line: [s('A B')]a [s('1 2')]b [${both}]ab:computed:deps-a`)[0]
    expect(item.contents).toBe("Line: [A B] [1 2] [AB12]")

    expect(rotateInterpolableLine(item, 'b').contents).toBe("Line: [A B] [2 1] [AB12]")
    expect(rotateInterpolableLine(item, 'a').contents).toBe("Line: [B A] [1 2] [BA12]")
    expect(rotateInterpolableLine(item).contents).toBe("Line: [B A] [2 1] [BA21]")
  })

  test('a field held still by `nonrotated` is unchanged, so its dependents are left alone', () => {
    const item = evalContents(`Line: [s('A B')]a:nonrotated [s('1 2')]b [${both}]ab:computed:deps-a`)[0]

    expect(rotateInterpolableLine(item).contents).toBe("Line: [A B] [2 1] [AB12]")
  })

  test('`deps-random` always re-derives, and so do the fields depending on it', () => {
    const src = `Line: [s('A B')]a [s('1 2')]b [${both}]ab:computed:deps-random [fields.ab.join('') + '!']bang:computed:deps-ab`
    const item = evalContents(src)[0]
    expect(item.contents).toBe("Line: [A B] [1 2] [AB12] [AB12!]")

    expect(rotateInterpolableLine(item, 'b').contents).toBe("Line: [A B] [2 1] [AB21] [AB21!]")
  })

  test('a non-computed tag of a source with `deps-` is regenerated when a dep changed, else rotated', () => {
    const src = "Line: [({ a: { contents: s('A B'), tags: s('nonrotated,') }, n: { contents: s('1 2').map(n => (rotating ? fields.a.at(0) : 'A') + n), tags: s('deps-a,') } })]src"
    const item = evalContents(src)[0]
    expect(item.contents).toBe("Line: [A B] [A1 A2]")

    expect(rotateInterpolableLine(item, 'a').contents).toBe("Line: [B A] [B1 B2]")
    expect(rotateInterpolableLine(item, 'n').contents).toBe("Line: [A B] [A2 A1]")
    expect(rotateInterpolableLine(item).contents).toBe("Line: [A B] [A2 A1]")
  })

  test('without `deps-` flags a computed field re-derives on every rotation', () => {
    const item = evalContents(`Line: [s('A B')]a [s('1 2')]b [${both}]ab:computed`)[0]

    expect(rotateInterpolableLine(item, 'b').contents).toBe("Line: [A B] [2 1] [AB21]")
  })

  test('setting a field\'s head re-derives its dependents only', () => {
    const src = `Line: [s('A B')]a [s('1 2')]b [${both}]ab:computed:deps-a [${both}]ba:computed:deps-b`
    const item = evalContents(src)[0]

    expect(setSubstitutionHead(item, 'a', 'C').contents).toBe("Line: [C B] [1 2] [CB12] [AB12]")
  })
})

describe('rerollSubstitution', () => {
  // Each run of `roll` gives the next number, so a re-roll is visible.
  const roll = "String(globalThis.rolls = (globalThis.rolls ?? 0) + 1)"
  const both = "fields.a.join('') + fields.b.join('')"

  test('rolls only the held field and re-derives its dependents', () => {
    globalThis.rolls = 0
    const item = evalContents(`Line: [${roll}]a [${roll}]b [${both}]ab:computed:deps-a [${both}]ba:computed:deps-b`)[0]

    expect(item.contents).toBe("Line: [1] [2] [12] [12]")
    expect(rerollSubstitution(item, 'a').contents).toBe("Line: [3] [2] [32] [12]")
  })

  test('keeps a `freeze` field', () => {
    globalThis.rolls = 0
    const item = evalContents(`Line: [${roll}]a:freeze [${roll}]b`)[0]

    expect(rerollSubstitution(item, 'a').contents).toBe("Line: [1] [2]")
  })

  test('re-runs a multi-tag source, taking only the held tag', () => {
    globalThis.rolls = 0
    const src = `({ x: fields.x ?? ${roll}, y: fields.y ?? ${roll} })`
    const item = evalContents(`Line: [${src}]src`)[0]

    expect(item.contents).toBe("Line: [1] [2]")
    expect(rerollSubstitution(item, 'y').contents).toBe("Line: [1] [3]")
  })
})

describe('multi-tag source', () => {
  test('an object return spits out one tag per entry, in place', () => {
    const item = evalContents("Line: [({ key: 'C', mode: s('dorian lydian') })]src end")[0]

    expect(item.contents).toBe("Line: [C] [dorian lydian] end")
    expect(item.source.substitutions.map(s => [s.tag, s.marker, s.origin]))
      .toStrictEqual([['key', '!!1-0!!', '!!1!!'], ['mode', '!!1-1!!', '!!1!!']])
    expect(renderLineContentWithTags(item)[0].filter(ct => ct[0] == 'tag').map(ct => ct[1]))
      .toStrictEqual(['key', 'mode'])
  })

  test('the source provides each tag\'s flags; they are not inherited', () => {
    const item = evalContents("Line: [({ key: { contents: 'C', tags: s('freeze inline') }, mode: 'dorian' })]src:hide")[0]

    expect(item.source.substitutions.map(s => s.tags)).toStrictEqual([['freeze', 'inline'], null])
  })

  test('an array of substitution-like objects works too', () => {
    const item = evalContents("Line: [s('C G').map((v, i) => ({ tag: 'k' + i, contents: v }))]src")[0]

    expect(item.contents).toBe("Line: [C] [G]")
    expect(item.source.substitutions.map(s => s.tag)).toStrictEqual(['k0', 'k1'])
  })

  test('generated tags are fields for later interpolations and rotate on their own', () => {
    const item = evalContents("Line: [({ a: s('A B'), b: s('1 2') })]src [j(fields.a)]echo:computed")[0]
    expect(item.contents).toBe("Line: [A B] [1 2] [A B]")

    expect(rotateInterpolableLine(item).contents).toBe("Line: [B A] [2 1] [B A]")
    expect(rotateInterpolableLine(item, 'b').contents).toBe("Line: [A B] [2 1] [A B]")
  })

  test('on re-eval the source sees its old tags in `fields`, and keeps the ones it no longer returns', () => {
    const src = "Line: [memory.get('k') == 'A' ? { a: 'A1', b: 'B1' } : { b: fields.a + 'B2', c: 'C2' }]src"
    const [[item]] = evalContentsMem(src, new Map([['k', 'A']]))
    expect(item.contents).toBe("Line: [A1] [B1]")

    const reevaluated = evalRenderLine(item, new Map([['k', 'B']]))
    expect(reevaluated.contents).toBe("Line: [A1] [A1B2] [C2]")
    expect(reevaluated.source.substitutions.map(s => s.marker)).toStrictEqual(['!!1-0!!', '!!1-1!!', '!!1-2!!'])
  })

  test('on re-eval a tag returned as undefined is deleted, and a returning tag shows where the source puts it', () => {
    const src = "Line: [memory.get('k') == 'A' ? { a: 'A1', b: undefined, c: 'C1' } : { a: undefined, b: 'B2', c: 'C2' }]src"
    const [[item]] = evalContentsMem(src, new Map([['k', 'A']]))
    expect(item.contents).toBe("Line: [A1] [C1]")

    const reevaluated = evalRenderLine(item, new Map([['k', 'B']]))
    expect(reevaluated.contents).toBe("Line: [B2] [C2]")
    expect(reevaluated.source.substitutions.map(s => [s.tag, s.marker])).toStrictEqual([['b', '!!1-2!!'], ['c', '!!1-1!!']])
  })

  test('rotation re-runs the source, with `rotating`, for its computed tags only', () => {
    const src = "Line: [({ a: rotating ? 'X' : s('A B'), echo: { contents: fields.a ? fields.a.join('') : 'none', tags: 'computed'.split(' ') } })]src"
    const item = evalContents(src)[0]
    expect(item.contents).toBe("Line: [A B] [none]")

    const rotated = rotateInterpolableLine(item)
    expect(rotated.contents).toBe("Line: [B A] [BA]")
  })

  test('a frozen source reuses its generated tags', () => {
    const [[item]] = evalContentsMem("Line: [({ a: memory.get('k') })]src:freeze", new Map([['k', 'A']]))

    expect(evalRenderLine(item, new Map([['k', 'B']])).contents).toBe("Line: [A]")
  })

  test('an empty object renders as an empty tag named by the source', () => {
    const item = evalContents("Line: [({})]src")[0]

    expect(item.contents).toBe("Line: []")
    expect(item.source.substitutions.map(s => s.tag)).toStrictEqual(['src'])
  })
})

describe('nonrotated tag', () => {
  test('a nonrotated field holds still while its neighbours rotate', () => {
    const item = evalContents("Line: [s('A B')]a [s('1 2')]b:nonrotated")[0]
    expect(item.contents).toBe("Line: [A B] [1 2]")

    expect(rotateInterpolableLine(item).contents).toBe("Line: [B A] [1 2]")
  })

  test('rotating it by its own tag does rotate it', () => {
    const item = evalContents("Line: [s('A B')]a [s('1 2')]b:nonrotated")[0]
    expect(rotateInterpolableLine(item, 'b').contents).toBe("Line: [A B] [2 1]")
  })

  test('it keeps every value — it is held, not truncated', () => {
    const item = evalContents("Line: [s('1 2 3')]b:nonrotated")[0]
    const subst = rotateInterpolableLine(item).source.substitutions.find(s => s.tag == 'b')
    expect(subst.contents).toStrictEqual(['1', '2', '3'])
  })

  test('a computed field reading it sees the same value after rotation', () => {
    const item = evalContents("Line: [s('A B')]a:nonrotated [j(fields.a)]mirror:computed")[0]
    expect(item.contents).toBe("Line: [A B] [A B]")
    expect(rotateInterpolableLine(item).contents).toBe("Line: [A B] [A B]")
  })

  test('unlike freeze, it is re-rolled by a recalc', () => {
    // freeze and nonrotated are opposite trade-offs: freeze survives re-eval but
    // rotates, nonrotated rotates not at all but is re-derived like any other.
    const item = evalContents("Line: [s('A B')]a:nonrotated")[0]
    const recalced = evalRenderLine(item, new Map())

    expect(isNonrotated(item.source.interpols[0])).toBe(true)
    expect(recalced.contents).toBe("Line: [A B]")
  })
})

test('hide tag', () => {
  const line = evalContents("MyScale: play it [`c4 d4 e8 f8`]sheet:hide").flat()[0]
  const subst = line.source.substitutions.find(s => s.tag == 'sheet')

  // The substitution survives with its value, so the sheet display can read it;
  // only the text rendering opts out.
  expect(subst.contents).toStrictEqual(['c4 d4 e8 f8'])
  expect(isHidden(subst)).toBe(true)
  expect(isHidden({ tag: null, tags: null })).toBe(false)
})

test('a quota field is hidden', () => {
  const line = evalContents("Line: [`1h/month`]quota").flat()[0]
  expect(isHidden(line.source.substitutions.find(s => s.tag == 'quota'))).toBe(true)
})

test('covered tag', () => {
  const [named, labelled] = evalContents("Line: [`c4 d4`]sheet:covered [`e4`]:covered-xyz").flat()[0].source.substitutions

  // The value survives for the sheet display; only the printed text is swapped.
  expect(named.contents).toStrictEqual(['c4 d4'])
  expect(coverLabel(named)).toBe('sheet')
  expect(coverLabel(labelled)).toBe('xyz')
  expect(coverLabel({ tag: 'x', tags: null })).toBe(null)
})


describe('rotateInterpolableLine and the `next` programme', () => {
  const carded = () => evalContents("Etude: [s('12')]tagS ['4f 4r'.split(' ')]next")[0]

  const sub = (item, tag) => item.source.substitutions.find(s => s.tag === tag).contents

  // ⏩ means "every field steps once", and the programme is a field like any
  // other: it marches with its siblings rather than drifting out of step.
  test('a blanket rotation moves the programme along with the other fields', () => {
    const rotated = rotateInterpolableLine(carded())

    expect(sub(rotated, 'tagS')).toStrictEqual(['2', '1'])
    expect(sub(rotated, 'next')).toStrictEqual(['4r', '4f'])
  })

  test('repeated rotations walk the programme round', () => {
    let item = carded()
    for (let i = 0; i < 4; i++) item = rotateInterpolableLine(item)

    // two steps, so an even number of rotations lands back where it started
    expect(sub(item, 'next')).toStrictEqual(['4f', '4r'])
  })

  test('naming the tag explicitly still rotates it', () => {
    expect(sub(rotateInterpolableLine(carded(), 'next'), 'next')).toStrictEqual(['4r', '4f'])
  })

  test('rotating a sibling by name leaves the programme alone', () => {
    const rotated = rotateInterpolableLine(carded(), 'tagS')

    expect(sub(rotated, 'tagS')).toStrictEqual(['2', '1'])
    expect(sub(rotated, 'next')).toStrictEqual(['4f', '4r'])
  })
})
