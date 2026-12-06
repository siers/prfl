import { expect, test } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ChordChart, prettyChord } from './ChordChart'
import { parseProgression } from '../lib/Backing'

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
