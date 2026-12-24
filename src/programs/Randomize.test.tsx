// Full component-render acceptance test for Randomize.
//
// Randomize is a closure-heavy React component, so the real logic (the
// [deck, index] cursor: seek/bury/star, done-skipping) is only observable by
// rendering it and clicking. We mount it inside a tiny host that mirrors
// App.jsx's prop shape (state held in useState, a React-style setState, an
// advanceRef), drive it through the DOM, and assert the *rendered* current item
// changes — not internals.
//
// Randomize shuffles item order on eval; a leading "-=-" header opts a block
// out of shuffling, so the rendered order equals the typed order. We use that
// to keep the cursor assertions deterministic and readable.
//
// Sanitized side-effects (so assertions are deterministic):
//   * Date.now()  — frozen, so timers never advance the rendered state.
//   * setInterval — the timer loop writes innerHTML out-of-band; fake timers
//     keep it from firing during assertions. We never assert on timer text.
//   * SheetOSMD    — only mounts for items carrying a `sheet` tag;
//     our plain-text items never trigger it, but we stub it anyway as a guard.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { useRef, useState } from 'react'
import _ from 'lodash'

vi.mock('./SheetOSMD.tsx', () => ({ default: () => null }))

// Synth renders nothing, so it leaves no DOM to assert on. Stand it up as a
// probe element instead: its presence is "the synth is mounted", and the real
// Tone.js Transport never starts under test.
// Each render's backing is recorded: how many bars it was given, and what of them to play.
const backings = vi.hoisted(() => [] as { bars: number, range: unknown }[])
vi.mock('./Synth.tsx', () => ({
  Synth: ({ chords, range }: any) => {
    if (chords) backings.push({ bars: chords.bars.length, range })
    return <div data-testid="synth" />
  },
  unlockAudio: () => {},
}))

import Randomize from './Randomize.tsx'
import { reviewDate } from './CardOverlay.tsx'

// A faithful stand-in for App.jsx's host: owns the program state, hands
// Randomize the same { state, setState, advanceRef } it gets in production.
function Host() {
  const [state, setState] = useState<any>(undefined)
  const advanceRef = useRef<any>(null)
  return <Randomize state={state} setState={setState} advanceRef={advanceRef} />
}

// Randomize tags the item under the cursor with `.current-item`
// (itemRender: `isCurrent`). That's our cursor probe.
function currentItemText(container: HTMLElement): string | null {
  const el = container.querySelector('div.current-item')
  return el ? el.textContent : null
}

// The items currently on screen, in rendered order (prev / current / next…).
function renderedItems(container: HTMLElement): string[] {
  return [...container.querySelectorAll('.rendered-item')].map(d => d.textContent || '')
}

// "-=-" header => not shuffled, so rendered order == this order.
const THREE_LINES = '-=-\nalpha\nbravo\ncharlie'

// Type text into the planning editor's first textarea — the real eval path
// (recalc({ contents, eval: true })) — then flip into execution via ▶️.
function setupExecuting(text: string) {
  const utils = render(<Host />)
  const editor = utils.container.querySelector('textarea') as HTMLTextAreaElement
  act(() => { fireEvent.change(editor, { target: { value: text } }) })
  // ▶️ is the first control link; it toggles execute and starts the timer.
  act(() => { fireEvent.click(utils.getByText('▶️')) })
  return utils
}

beforeEach(() => {
  backings.length = 0
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-06-24T00:00:00Z'))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Randomize — render + interaction', () => {
  test('mounts in planning and shows the editor', () => {
    const { container } = render(<Host />)
    // two textareas: source + rendered preview
    expect(container.querySelectorAll('textarea').length).toBe(2)
  })

  test('evaluating text then entering execution puts the cursor on the first item', () => {
    const { container } = setupExecuting(THREE_LINES)
    expect(renderedItems(container)).toStrictEqual(['alpha', 'bravo', 'charlie'])
    expect(currentItemText(container)).toBe('alpha')
  })

  test('➡️ advances the cursor to the next item, ⬅️ goes back', () => {
    const { container, getByText } = setupExecuting(THREE_LINES)
    expect(currentItemText(container)).toBe('alpha')

    act(() => { fireEvent.click(getByText('➡️')) })
    expect(currentItemText(container)).toBe('bravo')

    act(() => { fireEvent.click(getByText('➡️')) })
    expect(currentItemText(container)).toBe('charlie')

    act(() => { fireEvent.click(getByText('⬅️')) })
    expect(currentItemText(container)).toBe('bravo')
  })

  test('✅ completes the current item, hides it, and advances off it', () => {
    const { container, getByText } = setupExecuting(THREE_LINES)
    expect(currentItemText(container)).toBe('alpha')

    // ✅ = recalc({ item: { reviewed: true, done: true } }); with hideDone on,
    // the done item is excluded, so the cursor seeks forward off it and the
    // completed item drops out of the visible list.
    act(() => { fireEvent.click(getByText('✅')) })

    expect(currentItemText(container)).toBe('bravo') // moved to the next one
    expect(renderedItems(container)).not.toContain('alpha') // 'alpha' now hidden
  })
})

describe('Randomize — spawn buttons', () => {
  // An interpolable line with two multi-value params -> spawnable.
  const SPAWNABLE = "-=-\nScale: play [s('C,D')]key [s('up,down')]bow"

  test('a plain item shows no spawn buttons', () => {
    const { queryByText } = setupExecuting(THREE_LINES)
    expect(queryByText('⛓️')).toBeNull()
    expect(queryByText('🧬')).toBeNull()
  })

  test('a spawnable current item shows both spawn buttons', () => {
    const { getByText } = setupExecuting(SPAWNABLE)
    expect(getByText('⛓️')).toBeTruthy() // zip
    expect(getByText('🧬')).toBeTruthy() // cartesian
  })

  // Children are re-ordered by the schedule (random early-bias) on spawn, so the
  // render tests assert membership, not order; deterministic order is covered in
  // the reducer tests via an injected identity scheduler.
  const ZIP_CHILDREN = ['Scale: play [C] [up]', 'Scale: play [D] [down]']
  // Only the item under the cursor prints its interpolated values; siblings
  // render the bare template with the tag segments omitted.
  const ZIP_SIBLING = 'Scale: play  '

  test('⛓️ descends into the zipped deck (position-aligned children)', () => {
    const { container, getByText } = setupExecuting(SPAWNABLE)
    act(() => { fireEvent.click(getByText('⛓️')) })
    // zip of [C,D]×[up,down] -> exactly 2 children, cursor on one of them
    const items = renderedItems(container)
    expect(items).toHaveLength(2)
    expect(ZIP_CHILDREN).toContain(currentItemText(container))
    // the other child is present, with its values hidden
    expect(items.filter(t => t !== currentItemText(container))).toStrictEqual([ZIP_SIBLING])
  })

  test('🧬 descends into the cartesian deck (cursor on a combination)', () => {
    const { container, getByText } = setupExecuting(SPAWNABLE)
    act(() => { fireEvent.click(getByText('🧬')) })
    // The execution view only renders a window around the cursor (not all 4
    // children — that full count is covered in the reducer test). The cursor
    // lands on one of the cartesian combinations.
    const combos = ['Scale: play [C] [up]', 'Scale: play [C] [down]', 'Scale: play [D] [up]', 'Scale: play [D] [down]']
    expect(combos).toContain(currentItemText(container))
  })

  test('🔙 leaves the spawned deck and returns to the parent item', () => {
    const { container, getByText } = setupExecuting(SPAWNABLE)
    act(() => { fireEvent.click(getByText('⛓️')) }) // descend
    expect(ZIP_CHILDREN).toContain(currentItemText(container))

    act(() => { fireEvent.click(getByText('🔙')) }) // back out
    expect(currentItemText(container)).toContain('Scale: play [C D] [up down]') // parent again (with its buttons)
  })

  // The metro panel is open on arrival — the bpm controls are the common case,
  // so they cost no click. 🥁 is a toggle, not an opener.
  test('the metro panel starts open and 🥁 toggles it shut and back', () => {
    const { getByText, queryByText } = setupExecuting(THREE_LINES)
    expect(queryByText(/^@\d/)).toBeTruthy() // open without any click

    act(() => { fireEvent.click(getByText('🥁')) })
    expect(queryByText(/^@\d/)).toBeNull() // closed

    act(() => { fireEvent.click(getByText('🥁')) })
    expect(queryByText(/^@\d/)).toBeTruthy() // open again
  })

  // The synth is gated on audibility alone: a `next` card is beat-driven, but a
  // beat it cannot hear must not spin up the Tone.js Transport and audio nodes.
  test('a next-tag item alone does not mount the synth; powering the metro does', () => {
    const { container, getByText } = setupExecuting("-=-\nalpha ['4f 4r'.split(' ')]next")

    // Timer is running and the item is `next`-driven, but nothing sounds:
    // metro is unpowered and the item carries no tones.
    expect(container.querySelector('[data-testid="synth"]')).toBeNull()

    // The metro panel is open by default; @bpm powers it — now there is audio to make.
    act(() => { fireEvent.click(getByText(/^@\d/)) }) // the @bpm span is the power toggle
    expect(container.querySelector('[data-testid="synth"]')).toBeTruthy()
  })

  // The synth is only mounted while the timer runs: stopping the timer silences
  // the backing, but leaves it on, to play again when the timer starts.
  test('the backing sounds only while the timer runs, and its ▶️ starts the timer', () => {
    const { container, getByTitle, getAllByText, queryByTitle } = setupExecuting("-=-\nalpha ['| C | F |']chords:hide")
    const state = () => [!!queryByTitle('pause backing'), container.querySelector('[data-testid="synth"]') !== null, getAllByText(/^(⏸️|▶️)$/)[0].textContent]
    act(() => { fireEvent.click(getAllByText('⏸️')[0]) }) // stop the timer
    expect(state()).toStrictEqual([false, false, '▶️'])

    act(() => { fireEvent.click(getByTitle('play backing')) })
    expect(state()).toStrictEqual([true, true, '⏸️'])

    act(() => { fireEvent.click(getAllByText('⏸️')[0]) })
    expect(state()).toStrictEqual([true, false, '▶️'])

    act(() => { fireEvent.click(getAllByText('▶️')[0]) })
    expect(state()).toStrictEqual([true, true, '⏸️'])

    act(() => { fireEvent.click(getByTitle('stop backing')) })
    expect(state()).toStrictEqual([false, false, '⏸️']) // the timer runs on, nothing sounds
  })

  test('picking a chord on the chart starts the backing, and the timer with it', () => {
    const { container, getByText, getAllByText, queryByTitle } = setupExecuting("-=-\nalpha ['| C | F |']chords:hide")
    const state = () => [!!queryByTitle('pause backing'), container.querySelector('[data-testid="synth"]') !== null, getAllByText(/^(⏸️|▶️)$/)[0].textContent]
    act(() => { fireEvent.click(getAllByText('⏸️')[0]) }) // stop the timer
    expect(state()).toStrictEqual([false, false, '▶️'])

    act(() => { fireEvent.pointerDown(getByText('F')) })
    act(() => { fireEvent.pointerUp(getByText('F')) })
    expect(state()).toStrictEqual([true, true, '⏸️'])
  })

  // pfx25 has four bars a key, pfxAlt two: the picked chord is past the new chart's end,
  // and the band must never be handed the two together.
  test('a param that shortens the progression drops the picked chord with it', () => {
    const { container } = setupExecuting("-=-\nalpha [keyChoice('kMin')]")
    const click = (tag: string) => act(() => { fireEvent.click(container.querySelector(`.current-item [data-tag="${tag}"]`)!) })
    click('back')
    for (let i = 0; i < 5; i++) click('qual') // id → pfx25
    const cells = [...container.querySelectorAll('[data-bar]')]
    const last = cells[cells.length - 1]
    act(() => { fireEvent.pointerDown(last) })
    act(() => { fireEvent.pointerUp(last) })
    const long = { bars: cells.length, range: { kind: 'from', start: { bar: cells.length - 1, chord: 0 } } }
    expect(backings.at(-1)).toStrictEqual(long)

    backings.length = 0
    click('qual')
    expect(_.uniqWith(backings, _.isEqual)).toStrictEqual([{ bars: cells.length / 2, range: { kind: 'whole' } }])
  })

  test('breadcrumb shows the deck path and a crumb pops back to its level', () => {
    const { container, getByText, queryByText } = setupExecuting(SPAWNABLE)
    expect(queryByText('Scale/zip')).toBeNull() // no breadcrumb at top level

    act(() => { fireEvent.click(getByText('⛓️')) }) // descend
    // path crumbs are rendered: default ▸ Scale/zip
    expect(getByText('default')).toBeTruthy()
    expect(getByText('Scale/zip')).toBeTruthy()

    act(() => { fireEvent.click(getByText('default')) }) // pop to root via crumb
    expect(currentItemText(container)).toContain('Scale: play [C D] [up down]')
    expect(queryByText('Scale/zip')).toBeNull() // breadcrumb gone again
  })
})

describe('Randomize — item swipes', () => {
  // A drag the way a browser delivers it: press, move through the near zone,
  // on to the release point, release, then the click that may follow.
  function drag(el: Element, dx: number) {
    ;(el as any).setPointerCapture ??= () => {}
    const at = (x: number) => ({ clientX: 500 + x, clientY: 100, pointerId: 1, bubbles: true })
    act(() => { fireEvent.pointerDown(el, at(0)) })
    for (const x of [Math.sign(dx) * 40, Math.sign(dx) * 100, dx])
      act(() => { el.dispatchEvent(new MouseEvent('pointermove', at(x))) })
    act(() => { el.dispatchEvent(new MouseEvent('pointerup', at(dx))) })
    act(() => { fireEvent.click(el) })
  }
  const swipeCurrent = (container: HTMLElement, dx: number) => drag(container.querySelector('div.current-item')!, dx)

  test('near W suspends: hides the item and moves on', () => {
    const { container } = setupExecuting(THREE_LINES)
    swipeCurrent(container, -100)
    expect(currentItemText(container)).toBe('bravo')
    expect(renderedItems(container)).not.toContain('alpha')
  })

  test('far W bans: hides the item and moves on', () => {
    const { container } = setupExecuting(THREE_LINES)
    vi.spyOn(window, 'confirm').mockReturnValueOnce(true)
    swipeCurrent(container, -250)
    expect(currentItemText(container)).toBe('bravo')
    expect(renderedItems(container)).not.toContain('alpha')
  })

  test('far W bans a shuffled plain item too', () => {
    const { container } = setupExecuting('a\nb\nc\nd')
    const banned = currentItemText(container)
    vi.spyOn(window, 'confirm').mockReturnValueOnce(true)
    swipeCurrent(container, -250)
    expect(currentItemText(container)).not.toBe(banned)
    expect(renderedItems(container)).not.toContain(banned)
  })

  test('far W asks first; declining leaves the item alone', () => {
    document.querySelectorAll('.burst').forEach(b => b.remove())
    const { container } = setupExecuting(THREE_LINES)
    const ask = vi.spyOn(window, 'confirm').mockReturnValueOnce(false)
    swipeCurrent(container, -250)
    expect(ask).toHaveBeenCalledOnce()
    expect(currentItemText(container)).toBe('alpha')
    expect(renderedItems(container)).toContain('alpha')
    const bursts = [...document.querySelectorAll('.burst')].map(b => b.textContent)
    expect(bursts).not.toContain('🚫')
  })
})

describe('Randomize — item long-press', () => {
  // A press held still past the hold time, then released, then the click
  // the browser sends after it.
  function hold(el: Element) {
    const at = { clientX: 500, clientY: 100, pointerId: 1, bubbles: true }
    act(() => { fireEvent.pointerDown(el, at) })
    act(() => { vi.advanceTimersByTime(600) })
    act(() => { el.dispatchEvent(new MouseEvent('pointerup', at)) })
    act(() => { fireEvent.click(el) })
  }
  const menuText = () => document.querySelector('.card-menu')?.textContent ?? null
  const tableText = () => document.querySelector('.review-table')?.textContent ?? null

  test('opens the card menu without moving the cursor; reviews swaps it for the table beside the items, ✕ closes it', () => {
    const { container, getByText } = setupExecuting(THREE_LINES)
    hold(container.querySelectorAll('.rendered-item')[1])
    expect(menuText()).toBe('reviewsnotesundonecommit timestickyclose')
    expect(currentItemText(container)).toBe('alpha')

    act(() => { fireEvent.click(getByText('reviews')) })
    expect(menuText()).toBe(null)
    expect(tableText()).toBe('✕no quotadatetime')
    expect(renderedItems(container)).toStrictEqual(['alpha', 'bravo', 'charlie'])

    act(() => { fireEvent.click(getByText('✕')) })
    expect(tableText()).toBe(null)
    expect(currentItemText(container)).toBe('alpha')
  })

  test('notes open an editor in place of the items; saved, they show a ✏️ that opens them under the items', () => {
    const { container, getByText } = setupExecuting(THREE_LINES)
    const notesText = () => document.querySelector('.notes-pane-text')?.textContent ?? null
    const paneButton = (title: string) => document.querySelector(`.notes-pane-buttons a[title="${title}"]`)!
    const editor = () => document.querySelector<HTMLTextAreaElement>('.notes-editor textarea')
    hold(container.querySelector('div.current-item')!)
    act(() => { fireEvent.click(getByText('notes')) })
    expect(renderedItems(container)).toStrictEqual([])
    expect(editor()!.value).toBe('')

    act(() => { fireEvent.change(editor()!, { target: { value: 'bow lighter\n' } }) })
    act(() => { fireEvent.click(getByText('save')) })
    expect(editor()).toBe(null)
    expect(renderedItems(container)).toStrictEqual(['alpha✏️', 'bravo', 'charlie'])
    expect(notesText()).toBe('✏️✕bow lighter')

    act(() => { fireEvent.click(paneButton('close')) })
    expect(notesText()).toBe(null)
    act(() => { fireEvent.click(container.querySelector('div.current-item a[title="the card\'s notes"]')!) })
    expect(notesText()).toBe('✏️✕bow lighter')

    act(() => { fireEvent.click(paneButton('edit the notes')) })
    expect(editor()!.value).toBe('bow lighter')
    act(() => { fireEvent.change(editor()!, { target: { value: '' } }) })
    act(() => { fireEvent.click(getByText('save')) })
    expect(renderedItems(container)).toStrictEqual(['alpha', 'bravo', 'charlie'])
    expect(notesText()).toBe(null)
  })

  test('the review table follows the current card', () => {
    const { container, getByText } = setupExecuting(THREE_LINES)
    hold(container.querySelector('div.current-item')!)
    act(() => { fireEvent.click(getByText('reviews')) })
    expect(tableText()).toBe('✕no quotadatetime')

    // A ✅ long enough to be recorded: the table shows alpha's review…
    act(() => { vi.advanceTimersByTime(15000) })
    act(() => { fireEvent.click(getByText('✅')) })
    expect(currentItemText(container)).toBe('bravo')
    // …but the cursor moved on, and bravo has none.
    expect(tableText()).toBe('✕no quotadatetime')
  })

  test('commit time records the time so far and starts the timer over, the card staying current', () => {
    const { container, getByText } = setupExecuting(THREE_LINES)
    const commit = () => {
      hold(container.querySelector('div.current-item')!)
      act(() => { fireEvent.click(getByText('commit time')) })
    }
    act(() => { vi.advanceTimersByTime(15000) })
    commit()
    act(() => { vi.advanceTimersByTime(4000) })
    commit()
    expect(menuText()).toBe(null)
    expect(currentItemText(container)).toBe('alpha')

    hold(container.querySelector('div.current-item')!)
    act(() => { fireEvent.click(getByText('reviews')) })
    // the first try held 15s and the long-press, the second only its own 4s since
    const date = reviewDate(Date.now())
    expect(tableText()).toBe(`✕no quotadatetime${date}15.60s✓${date}4.60s✓total20.20s`)
  })

  test('sticky from the menu puts the eraser on the card; the eraser takes it off', () => {
    const { container, getByText } = setupExecuting(THREE_LINES)
    const eraser = () => container.querySelector('div.current-item img[alt="erase"]')
    expect(eraser()).toBe(null)

    hold(container.querySelector('div.current-item')!)
    act(() => { fireEvent.click(getByText('sticky')) })
    expect(menuText()).toBe(null)
    expect(currentItemText(container)).toBe('alpha')
    expect(eraser()?.getAttribute('src')).toBe('eraser.webp')

    act(() => { fireEvent.click(eraser()!) })
    expect(eraser()).toBe(null)
    expect(currentItemText(container)).toBe('alpha')
  })

  test('#fold: a folded card drops the line breaks with nothing after them', () => {
    const { container, getByTitle } = setupExecuting("-=-\nalpha #fold [s(`x y`)]p #br [s(`1 2`)]q #br end #br [s(`3 4`)]r\nbeta")
    const lines = () => container.querySelector('.current-item')!.querySelectorAll(':scope > div:empty').length
    expect(lines()).toBe(3)

    act(() => { fireEvent.click(getByTitle('hide the params')) })
    expect(lines()).toBe(1)
  })

  test('#fold: its button hides the params and shows them again, kept on the item', () => {
    const { container, getByTitle } = setupExecuting("-=-\nalpha #fold [s(`x y`)]p [s(`1 2`)]q #br end\nbeta")
    const text = () => currentItemText(container)?.replace(/[🔄⏩⛓️🧬]/gu, '')
    expect(text()).toBe('alpha  [x y] [1 2]  end🔼')

    act(() => { fireEvent.click(getByTitle('hide the params')) })
    expect(text()).toBe('alpha     end🔽')

    act(() => { fireEvent.click(getByTitle('show the params')) })
    expect(text()).toBe('alpha  [x y] [1 2]  end🔼')
  })

  test('undone takes back a ✅ and leaves the card where it is', () => {
    const { container, getByText } = setupExecuting(THREE_LINES)
    const items = () => container.querySelectorAll<HTMLElement>('.rendered-item')
    act(() => { fireEvent.click(getByText('👁️')) })
    act(() => { fireEvent.click(items()[1]) })
    act(() => { fireEvent.click(getByText('✅')) })
    expect(currentItemText(container)).toBe('bravo')

    hold(items()[1])
    act(() => { fireEvent.click(getByText('undone')) })
    expect(menuText()).toBe(null)
    expect(renderedItems(container)).toStrictEqual(['alpha', 'bravo', 'charlie'])
    expect(currentItemText(container)).toBe('bravo')

    // Off it, bravo is grey again, not done-green.
    act(() => { fireEvent.click(items()[2]) })
    expect(items()[1].style.color).toBe('rgb(187, 187, 187)')
  })

  test('close shuts the menu', () => {
    const { container, getByText } = setupExecuting(THREE_LINES)
    hold(container.querySelector('div.current-item')!)
    act(() => { fireEvent.click(getByText('close')) })
    expect(menuText()).toBe(null)
    expect(tableText()).toBe(null)
  })

  test('a press released before the hold time is a tap', () => {
    const { container } = setupExecuting(THREE_LINES)
    const bravo = container.querySelectorAll('.rendered-item')[1]
    const at = { clientX: 500, clientY: 100, pointerId: 1, bubbles: true }
    act(() => { fireEvent.pointerDown(bravo, at) })
    act(() => { vi.advanceTimersByTime(200) })
    act(() => { bravo.dispatchEvent(new MouseEvent('pointerup', at)) })
    act(() => { fireEvent.click(bravo) })
    act(() => { vi.advanceTimersByTime(600) })
    expect(menuText()).toBe(null)
    expect(currentItemText(container)).toBe('bravo')
  })
})

describe('Randomize — link tag', () => {
  const LINKS = "-=-\nRead: [s('https://example.com/a,docs.dev,javascript:alert(1)')]ref:link:show-3\nnext"

  test('each value renders as a link; unsafe schemes stay plain text', () => {
    const { container } = setupExecuting(LINKS)
    const anchors = [...container.querySelectorAll('div.current-item a[target="_blank"]')] as HTMLAnchorElement[]

    expect(anchors.map(a => [a.textContent, a.getAttribute('href')])).toStrictEqual([
      ['https://example.com/a', 'https://example.com/a'],
      ['docs.dev', 'https://docs.dev'],
    ])
    expect(currentItemText(container)).toContain('javascript:alert(1)')
  })

  test('clicking a link neither advances nor rotates the item', () => {
    const { container } = setupExecuting(LINKS)
    const before = currentItemText(container)

    act(() => { fireEvent.click(container.querySelector('div.current-item a[target="_blank"]')!) })

    expect(currentItemText(container)).toBe(before)
  })

  test('a covered link shows its label, linking to the current value', () => {
    const { container } = setupExecuting("-=-\nLick [`https://example.com/reel`]instagram:link:covered\nnext")
    const anchors = [...container.querySelectorAll('div.current-item a[target="_blank"]')] as HTMLAnchorElement[]

    expect(anchors.map(a => [a.textContent, a.getAttribute('href')])).toStrictEqual([
      ['instagram', 'https://example.com/reel'],
    ])
    expect(currentItemText(container)).toBe('Lick [instagram]🔄⏩')
  })
})

describe('Randomize — buttons tag', () => {
  test('without it, the buttons come after the item', () => {
    const { container } = setupExecuting("-=-\nRead [`a`]x #br more\nnext")
    expect(currentItemText(container)).toBe('Read [a]  more🔄⏩')
  })

  test('#buttons renders them in its place, and not after the item', () => {
    const { container } = setupExecuting("-=-\nRead [`a`]x #buttons #br more\nnext")
    expect(currentItemText(container)).toBe('Read [a] 🔄⏩  more')
  })

  test('a buttons tag from a multi-tag source works the same', () => {
    const { container } = setupExecuting("-=-\nRead [({ x: 'a', buttons: '', br: '', y: 'b' })]src\nnext")
    expect(currentItemText(container)).toBe('Read [a] 🔄⏩  [b]')
  })
})

describe('Randomize — keyChoice', () => {
  test('a key list renders only the choice, back, qual and the keys; the empty and hidden tags render nothing', () => {
    const { container } = setupExecuting("-=-\nKeys [keyChoice('kMaj')]\nnext")
    // the 15 major keys, each once (show-16 doesn't repeat them), then the buttons
    expect(currentItemText(container)).toMatch(/^Keys  \[kMaj\] \[noBack\] \[id\] {11}\[([A-G][b#]? ){14}[A-G][b#]?\]🔄⏩⛓️🧬🔼$/)
  })

  test('the params are small; folding hides them and the keys', () => {
    const { container, getByTitle } = setupExecuting("-=-\nKeys [keyChoice('kMaj')]\nnext")
    const current = () => container.querySelector<HTMLElement>('.current-item')!
    const small = () => [...current().querySelectorAll('.tag-small')].map(e => e.textContent)
    expect(small()).toStrictEqual(['[kMaj]', '[noBack]', '[id]'])
    expect(current().querySelector('[data-tag="keys"]')!.classList.contains('tag-small')).toBe(false)

    act(() => { fireEvent.click(getByTitle('hide the params')) })
    expect(small()).toStrictEqual([])
    expect(currentItemText(container)).toBe('Keys               🔄⏩⛓️🧬🔽')
  })
})

describe('Randomize — type flag', () => {
  const TYPED = "-=-\nQuote [`the  quick   brown fox `]q:type\nnext"

  test('the passage renders under the cards, not on the card, whitespace collapsed to single spaces', () => {
    const { container } = setupExecuting(TYPED)
    expect(container.querySelector('div.current-item .typer')).toBe(null)
    expect(container.querySelector('.typer .smooth-line')!.textContent).toBe('the quick brown fox')
    expect(currentItemText(container)).toBe('Quote 🔄⏩')
  })

  test('typing a word and its space marks it correct and clears the box', () => {
    const { container } = setupExecuting(TYPED)
    const input = container.querySelector('div.typer input') as HTMLInputElement

    act(() => { fireEvent.change(input, { target: { value: 'the' } }) })
    act(() => { fireEvent.change(input, { target: { value: 'the ' } }) })

    expect(input.value).toBe('')
    expect(container.querySelector('.typer .smooth-line .correct')!.textContent).toBe('the ')
  })

  test('the first keystroke restarts a paused card timer', () => {
    const { container, getByText, queryByText } = setupExecuting(TYPED)
    act(() => { fireEvent.click(getByText('⏸️')) })
    expect(queryByText('⏸️')).toBe(null)

    act(() => { fireEvent.change(container.querySelector('div.typer input')!, { target: { value: 't' } }) })

    expect(getByText('⏸️').textContent).toBe('⏸️')
  })

  test('a finished passage keeps the box, ignores further typing, and Enter accepts', () => {
    const { container } = setupExecuting(TYPED)
    const input = () => container.querySelector('div.typer input') as HTMLInputElement

    for (const value of ['t', 'the', 'the ', 'q', 'quick', 'quick ', 'b', 'brown', 'brown ', 'f', 'fox'])
      act(() => { fireEvent.change(input(), { target: { value } }) })
    act(() => { fireEvent.change(input(), { target: { value: 'x' } }) })

    expect(input().value).toBe('')
    expect(container.querySelector('.typer .smooth-line .correct')!.textContent).toBe('the quick brown ')

    act(() => { fireEvent.keyDown(input(), { key: 'Enter' }) })
    expect(currentItemText(container)).toBe('next')
  })

  test('Enter on an unfinished passage does nothing', () => {
    const { container } = setupExecuting(TYPED)

    act(() => { fireEvent.keyDown(container.querySelector('div.typer input')!, { key: 'Enter' }) })

    expect(currentItemText(container)).toBe('Quote 🔄⏩')
  })

  test('🔄 starts the passage over, even when the text stays the same', () => {
    const { container } = setupExecuting(TYPED)
    const input = () => container.querySelector('div.typer input') as HTMLInputElement
    act(() => { fireEvent.change(input(), { target: { value: 'the' } }) })
    act(() => { fireEvent.change(input(), { target: { value: 'the ' } }) })

    const reroll = [...container.querySelectorAll('div.current-item a')].find(a => a.textContent === '🔄')!
    act(() => { fireEvent.click(reroll) })

    expect(container.querySelector('.typer .smooth-line .correct')!.textContent).toBe('')
  })

  test('clicking into the typer does not rotate the field', () => {
    const { container } = setupExecuting(TYPED)
    const before = currentItemText(container)

    act(() => { fireEvent.click(container.querySelector('div.typer input')!) })

    expect(currentItemText(container)).toBe(before)
  })
})
