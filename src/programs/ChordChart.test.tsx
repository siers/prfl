import { afterEach, describe, expect, test } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { chordEm, chordParts, ChordChart, prettyChord } from './ChordChart'
import { BackingRange, ChordAt, parseProgression } from '../lib/Backing'

test('prettyChord spells for the chart', () => {
  expect(['C^7', 'D-7b5', 'Bh7', 'F#o7', 'Eb7#9/G', 'A-^7'].map(prettyChord).join(' '))
    .toBe('CΔ7 D−7♭5 Bø7 F♯°7 E♭7♯9/G A−Δ7')
})

test('chordParts: the quality marks set low, the degrees high, the bass apart', () => {
  const parts = (name: string) => { const { root, quality, degrees, bass } = chordParts(name); return `${root}[${quality}|${degrees}]${bass}` }
  expect(['C', 'C^7', 'C-69', 'Dh7', 'D-7b5', 'Db7#11', 'F#o7', 'Eb7#9/G', 'A-^7', 'G7sus', 'C+', 'C/E'].map(parts).join(' '))
    .toBe('C[|] C[Δ|7] C[−|69] D[ø|7] D[−|7♭5] D♭[|7♯11] F♯[°|7] E♭[|7♯9]G A[−Δ|7] G[|7sus] C[+|] C[|]E')
})

// Each chord cell's label, the chord as it reads, and its classes.
const cellTexts = (html: string) =>
  [...html.matchAll(/data-chord="[^"]*" aria-label="([^"]*)" class="([^"]*)">/g)].map(m => ({ text: m[1], classes: m[2] }))

test('the sounding chord is highlighted', () => {
  const { progression } = parseProgression('| D-7 G7 | C^7 |')
  const html = renderToStaticMarkup(<ChordChart progression={progression} at={{ bar: 0, chord: 1 }} playing={true} onToggle={() => {}} />)
  const highlighted = cellTexts(html).filter(c => c.classes.includes('bg-[#646cff] ')).map(c => c.text)
  expect(highlighted.join(',')).toBe('G7')
})

test('the button row: play, stop, slim view, 1x / 2x, and the eye', () => {
  const { progression } = parseProgression('| C^7 |')
  const row = (doubled: boolean) => [...renderToStaticMarkup(
    <ChordChart progression={progression} at={null} playing={false} onToggle={() => {}} onStop={() => {}} onFocus={() => {}} doubled={doubled} onDouble={() => {}} hidden={doubled} onHide={() => {}} />
  ).matchAll(/<a [^>]*>([^<]*)<\/a>/g)].map(m => m[1]).join(' ')
  expect(`${row(false)} / ${row(true)}`).toBe('▶️ ⏹️ ⛶ 1x 👁️ / ▶️ ⏹️ ⛶ 2x 🙈')
})

test('the lock comes last, always there: a 🔒 that lets a picked loop out, else a greyed 🔓 that does nothing', () => {
  const { progression } = parseProgression('| C^7 | F^7 |')
  let released = 0
  const chart = (loop: 'locked' | 'released' | null) =>
    <ChordChart progression={progression} at={null} playing={true} onToggle={() => {}} onStop={() => {}} onHide={() => {}} loop={loop} onRelease={() => released++} />
  const buttons = (loop: 'locked' | 'released' | null) =>
    [...renderToStaticMarkup(chart(loop)).matchAll(/<(a|span) [^>]*title="[^"]*"[^>]*>([^<]*)<\/(a|span)>/g)].map(m => `${m[1]}:${m[2]}`).join(' ')
  expect(`${buttons(null)} / ${buttons('locked')} / ${buttons('released')}`)
    .toBe('a:⏸️ a:⏹️ a:👁️ span:🔓 / a:⏸️ a:⏹️ a:👁️ a:🔒 / a:⏸️ a:⏹️ a:👁️ span:🔓')

  const locked = render(chart('locked'))
  fireEvent.click(locked.getByTitle('let the loop out: play on past it'))
  cleanup()
  const greyed = render(chart('released'))
  fireEvent.click(greyed.getByTitle('the loop is let out: pick again to loop'))
  expect(released).toBe(1)
})

test('under 🙈 only the sounding chord shows; the others keep their place', () => {
  const { progression } = parseProgression('| D-7 G7 | C^7 |')
  const html = renderToStaticMarkup(<ChordChart progression={progression} at={{ bar: 0, chord: 1 }} playing={true} onToggle={() => {}} hidden={true} />)
  const cells = cellTexts(html).map(c => `${c.text}:${c.classes.includes('text-transparent') ? 'hidden' : 'shown'}`)
  expect(cells.join(' ')).toBe('D−7:hidden G7:shown CΔ7:hidden')
})

test('chordEm: the root full width, the stacked suffix by its longer half', () => {
  expect(['C', 'G7', 'D♭7♯11', 'C-69', 'Eb7#9/G', 'N.C.'].map(n => `${n} ${chordEm(n.replace('♭', 'b').replace('♯', '#'))}`).join(', '))
    .toBe('C 0.75, G7 1.1, D♭7♯11 2.95, C-69 1.45, Eb7#9/G 3.75, N.C. 1.7')
})

test('fill: the chords as large as the widest chord in its share and the rows allow', () => {
  const { progression } = parseProgression('| C^7 | D-7 G7 | C^7 | F^7 | n |')
  const grid = (fill: boolean) => /<div class="([^"]*)" style="font-size:([^"]*)">/.exec(renderToStaticMarkup(
    <ChordChart progression={progression} at={null} playing={false} onToggle={() => {}} fill={fill} />))?.slice(1).join(' @ ') ?? 'unsized'
  expect(`${grid(true)} / ${grid(false)}`).toBe('w-full h-full flex flex-col justify-center-safe overflow-y-auto @ max(1.275rem, min('
    + '(1*(100cqw - 2px)/4 - 18px) / 1.1, (0.5*(100cqw - 2px)/4 - 13px) / 1.1, (1*(100cqw - 2px)/4 - 18px) / 1.7, (100cqh - 16px) / 3)) / unsized')
})

// jsdom has no layout: every cell is stubbed 100px wide from x 0, so a pointer's x is
// how far across the chord it is, in percent, and the chord under it is the one named.
describe('picking on the chart', () => {
  afterEach(cleanup)
  const { progression } = parseProgression('| D-7 G7 | C^7 | F^7 |')
  const setup = () => {
    const picks: string[] = []
    const show = (c: ChordAt) => `${c.bar}.${c.chord}`
    const onPick = (range: BackingRange) => picks.push(
      range.kind === 'loop' ? `loop ${show(range.span.from)}-${show(range.span.to)}` :
      range.kind === 'from' ? `from ${show(range.start)}` : 'whole')
    const { getByLabelText } = render(<ChordChart progression={progression} at={null} playing={false} onToggle={() => {}} onPick={onPick} />)
    const point = (name: string, percent: number): [HTMLElement, { clientX: number }] => {
      const el = getByLabelText(name)
      el.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: 0, width: 100, height: 10 })
      document.elementFromPoint = () => el
      return [el, { clientX: percent }]
    }
    const shades = (cls: string) => [...document.querySelectorAll(cls)].map(e => e.getAttribute('aria-label')).join(' ')
    // What is shaded now: green, the chord to play from; purple, the loop.
    const shaded = () => `green ${shades('.bg-\\[\\#22c55e\\]\\/30')}; purple ${shades('.bg-\\[\\#646cff\\]\\/20')}`
    const steps: string[] = []
    const down = (name: string, percent: number) => { fireEvent.pointerDown(...point(name, percent)); steps.push(shaded()) }
    const move = (name: string, percent: number) => { fireEvent.pointerMove(...point(name, percent)); steps.push(shaded()) }
    const up = (name: string, percent: number) => { fireEvent.pointerUp(...point(name, percent)); steps.push(`→ ${picks.join(', ')}`) }
    return { steps, down, move, up }
  }

  test('a press and release on one chord plays from it, shaded green', () => {
    const { steps, down, up } = setup()
    down('G7', 50)
    up('G7', 50)
    expect(steps.join(' | ')).toBe('green G7; purple  | → from 0.1')
  })

  test('a drag right takes a chord into the loop as soon as it is over it', () => {
    const { steps, down, move, up } = setup()
    down('D−7', 50)
    move('G7', 5)
    move('CΔ7', 5)
    up('CΔ7', 5)
    expect(steps.join(' | ')).toBe(
      'green D−7; purple  | ' +
      'green ; purple D−7 G7 | ' +
      'green ; purple D−7 G7 CΔ7 | ' +
      '→ loop 0.0-1.0')
  })

  test('a drag left takes a chord in as soon as it is over it', () => {
    const { steps, down, move, up } = setup()
    down('FΔ7', 50)
    move('CΔ7', 95)
    up('CΔ7', 95)
    expect(steps.join(' | ')).toBe(
      'green FΔ7; purple  | ' +
      'green ; purple CΔ7 FΔ7 | ' +
      '→ loop 1.0-2.0')
  })

  test('a drag that left the pressed chord and came back loops it alone', () => {
    const { steps, down, move, up } = setup()
    down('G7', 50)
    move('CΔ7', 50)
    move('G7', 50)
    up('G7', 50)
    expect(steps.join(' | ')).toBe(
      'green G7; purple  | ' +
      'green ; purple G7 CΔ7 | ' +
      'green ; purple G7 | ' +
      '→ loop 0.1-0.1')
  })

  test('a drag across the pressed chord alone loops it; back off its edge, it plays from it', () => {
    const { steps, down, move, up } = setup()
    down('CΔ7', 30)
    move('CΔ7', 95)
    move('CΔ7', 60)
    up('CΔ7', 60)
    down('CΔ7', 30)
    move('CΔ7', 95)
    up('CΔ7', 95)
    expect(steps.join(' | ')).toBe(
      'green CΔ7; purple  | ' +
      'green ; purple CΔ7 | ' +
      'green CΔ7; purple  | ' +
      '→ from 1.0 | ' +
      'green CΔ7; purple  | ' +
      'green ; purple CΔ7 | ' +
      '→ from 1.0, loop 1.0-1.0')
  })
})
