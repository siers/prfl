import { afterEach, describe, expect, test } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ChordChart, prettyChord } from './ChordChart'
import { ChordAt, parseProgression, Span } from '../lib/Backing'

test('prettyChord spells for the chart', () => {
  expect(['C^7', 'D-7b5', 'Bh7', 'F#o7', 'Eb7#9/G', 'A-^7'].map(prettyChord).join(' '))
    .toBe('CΔ7 D−7♭5 Bø7 F♯°7 E♭7♯9/G A−Δ7')
})

test('the sounding chord is highlighted', () => {
  const { progression } = parseProgression('| D-7 G7 | C^7 |')
  const html = renderToStaticMarkup(<ChordChart progression={progression} at={{ bar: 0, chord: 1 }} playing={true} onToggle={() => {}} />)
  const highlighted = [...html.matchAll(/bg-\[#646cff\][^>]*>([^<]*)</g)].map(m => m[1])
  expect(highlighted.join(',')).toBe('G7')
})

// jsdom has no layout, so the chord under the pointer is the element the test names.
describe('picking on the chart', () => {
  afterEach(cleanup)
  const { progression } = parseProgression('| D-7 G7 | C^7 | F^7 |')
  const setup = () => {
    const picks: string[] = []
    const show = (c: ChordAt) => `${c.bar}.${c.chord}`
    const onPick = (start: ChordAt, span: Span | null) =>
      picks.push(`${show(start)} ${span ? `${show(span.from)}-${show(span.to)}` : 'whole'}`)
    const { getByText } = render(<ChordChart progression={progression} at={null} playing={false} onToggle={() => {}} onPick={onPick} />)
    const over = (name: string) => {
      const el = getByText(name)
      document.elementFromPoint = () => el
      return el
    }
    return { picks, over }
  }

  test('a press and release on one chord plays from it', () => {
    const { picks, over } = setup()
    fireEvent.pointerDown(over('G7'))
    fireEvent.pointerUp(over('G7'))
    expect(picks.join(', ')).toBe('0.1 whole')
  })

  test('a drag loops the chords between, whichever way it goes', () => {
    const { picks, over } = setup()
    fireEvent.pointerDown(over('FΔ7'))
    fireEvent.pointerMove(over('CΔ7'))
    fireEvent.pointerMove(over('G7'))
    const shaded = [...document.querySelectorAll('.bg-\\[\\#646cff\\]\\/20')].map(e => e.textContent)
    fireEvent.pointerUp(over('G7'))
    expect(`${shaded.join(' ')} | ${picks.join(', ')}`).toBe('G7 CΔ7 FΔ7 | 0.1 0.1-2.0')
  })
})
