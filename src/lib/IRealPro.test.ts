import { describe, expect, test } from 'vitest'
import { eleventh, fifth, flat, keyAccidentals, keyAddAccidental, keyCenters, ModalKey, modeScale, modulateModalKey, ninth, parseModalKey, parseNote, pitchClass, renderModalKey, fourth, seventh, third, thirteenth } from './ToneLib.ts'
import { irealbookUrl, Line, renderChord, renderHtml, Song } from './IRealPro.ts'

// every test composes songs and reads the whole import URL back, decoded so it stays legible
const song = (title: string, lines: Line[]): Song => ({ title, composer: 'perflab', style: 'Medium Swing', key: 'C', lines })
const url = (...songs: Song[]) => decodeURIComponent(irealbookUrl(songs))

// major roots by fifths from C, fewest accidentals, F# over Gb on the tie
const rootsByFifths: ModalKey[] = Array.from({ length: 12 }, (_, i) => (pitchClass(parseNote('c')!) + i * 7) % 12).map(pc =>
  keyCenters().filter(k => pitchClass(k.root) === pc)
    .sort((a, b) => keyAccidentals(a.key) - keyAccidentals(b.key) || b.root.alter - a.root.alter)[0]!)
const tritoneLine = (mk: ModalKey): Line =>
  ({ bars: [[renderModalKey(mk)], 'x', [renderModalKey(modulateModalKey(mk, '+6')!)], 'x'], open: '[', close: ']' })

describe('IRealPro', () => {
  test('one song, one line: a chart', () => {
    expect(url(song('One', [{ bars: [['C'], 'x', ['F#'], 'x'] }])))
      .toBe('irealbook://One=perflab=Medium Swing=C=n=T44[C   |x   |F#   |x   Z')
  })

  test('one song, many lines: a longer chart, the lines run on in the last field', () => {
    expect(url(song('Two Lines', [{ bars: [['C'], 'x'] }, { bars: [['F#'], 'x'] }])))
      .toBe('irealbook://Two Lines=perflab=Medium Swing=C=n=T44[C   |x   |F#   |x   Z')
  })

  test('many songs: a playlist, the six fields repeat per song', () => {
    expect(url(song('One', [{ bars: [['C'], 'x'] }]), song('Two', [{ bars: [['F#'], 'x'] }])))
      .toBe('irealbook://One=perflab=Medium Swing=C=n=T44[C   |x   Z=Two=perflab=Medium Swing=C=n=T44[F#   |x   Z')
  })

  test('inside a bar: chords share its 4 cells, sections and barlines frame the lines', () => {
    expect(url(song('Bars', [
      { bars: [['C'], ['C', 'G7'], ['C', 'A-', 'D-7'], ['C', 'A-', 'D-7', 'G7']], section: 'A', open: '{', close: '}' },
      { bars: ['x', ['C^7']], section: 'B' },
    ]))).toBe('irealbook://Bars=perflab=Medium Swing=C=n=T44*A{C   |C G7 |C,A-,D-7 |C,A-,D-7,G7}*Bx   |C^7   Z')
  })

  test('the same twelve lines, composed as one chart or as a playlist', () => {
    const lines = rootsByFifths.map(tritoneLine)
    const chart = url(song('Tritone Pairs', lines))
    const playlist = url(...lines.map((line, i) => song(`Tritone ${i + 1}`, [line])))

    expect(chart).toBe('irealbook://Tritone Pairs=perflab=Medium Swing=C=n=T44'
      + '[C   |x   |F#   |x   ][G   |x   |Db   |x   ][D   |x   |Ab   |x   ][A   |x   |Eb   |x   ]'
      + '[E   |x   |Bb   |x   ][B   |x   |F   |x   ][F#   |x   |C   |x   ][Db   |x   |G   |x   ]'
      + '[Ab   |x   |D   |x   ][Eb   |x   |A   |x   ][Bb   |x   |E   |x   ][F   |x   |B   |x   ]')

    expect(playlist).toBe('irealbook://'
      + 'Tritone 1=perflab=Medium Swing=C=n=T44[C   |x   |F#   |x   ]='
      + 'Tritone 2=perflab=Medium Swing=C=n=T44[G   |x   |Db   |x   ]='
      + 'Tritone 3=perflab=Medium Swing=C=n=T44[D   |x   |Ab   |x   ]='
      + 'Tritone 4=perflab=Medium Swing=C=n=T44[A   |x   |Eb   |x   ]='
      + 'Tritone 5=perflab=Medium Swing=C=n=T44[E   |x   |Bb   |x   ]='
      + 'Tritone 6=perflab=Medium Swing=C=n=T44[B   |x   |F   |x   ]='
      + 'Tritone 7=perflab=Medium Swing=C=n=T44[F#   |x   |C   |x   ]='
      + 'Tritone 8=perflab=Medium Swing=C=n=T44[Db   |x   |G   |x   ]='
      + 'Tritone 9=perflab=Medium Swing=C=n=T44[Ab   |x   |D   |x   ]='
      + 'Tritone 10=perflab=Medium Swing=C=n=T44[Eb   |x   |A   |x   ]='
      + 'Tritone 11=perflab=Medium Swing=C=n=T44[Bb   |x   |E   |x   ]='
      + 'Tritone 12=perflab=Medium Swing=C=n=T44[F   |x   |B   |x   ]')
  })

  test('the page: one link per entry, encoded, so the # in F# cannot end the link', () => {
    const one = song('One', [{ bars: [['F#']] }])

    expect(renderHtml('Page', [{ label: 'Chart', songs: [one] }, { label: 'Playlist', songs: [one, one] }])).toBe(`<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Page</title>
<body style="font:18px system-ui;padding:16px">
<h1>Page</h1>
<ul>
<li><a href="irealbook://One=perflab=Medium%20Swing=C=n=T44%5BF%23%20%20%20Z">Chart</a></li>
<li><a href="irealbook://One=perflab=Medium%20Swing=C=n=T44%5BF%23%20%20%20Z=One=perflab=Medium%20Swing=C=n=T44%5BF%23%20%20%20Z">Playlist</a></li>
</ul>
`)
  })

  test('chords stacked from a scale, named by how far each step sits above the root', () => {
    const scale = (s: string) => modeScale(parseModalKey(s)!)
    const lydianDominant = keyAddAccidental(scale('DbM3'), seventh, flat)

    expect([
      renderChord(scale('C'), [third, fifth]),
      renderChord(scale('Cm'), [third, fifth]),
      renderChord(scale('BM6'), [third, fifth]),
      renderChord(scale('C'), [third, fifth, seventh]),
      renderChord(scale('DM1'), [third, fifth, seventh]),
      renderChord(scale('GM4'), [third, fifth, seventh]),
      renderChord(scale('BM6'), [third, fifth, seventh]),
      renderChord(lydianDominant, [third, fifth, seventh, eleventh]),
      renderChord(scale('EM2'), [third, fifth, seventh, ninth, thirteenth]),
    ].join(' ')).toBe('C C- Bo C^7 D-7 G7 Bh7 Db7#11 E-7b9b13')

    expect(() => renderChord(scale('C'), [third, fifth, seventh, ninth]))
      .toThrow(new Error('no tension for step 8 of C,D,E,F,G,A,B'))
    expect(() => renderChord(scale('C'), [fourth, fifth]))
      .toThrow(new Error('no quality for steps 3,4 of C,D,E,F,G,A,B'))
  })

  test('what does not compose: a crowded bar, a long line, a long chart, an = in a field', () => {
    expect(() => url(song('Crowded', [{ bars: [['C', 'D', 'E', 'F', 'G']] }])))
      .toThrow(new Error('bar has 5 chords, room for 4'))
    expect(() => url(song('Long', [{ bars: [['C'], ['C'], ['C'], ['C'], ['C']] }])))
      .toThrow(new Error('line has 20 cells, room for 16'))
    expect(() => url(song('Tall', Array(13).fill({ bars: [['C']] }))))
      .toThrow(new Error('Tall has 13 lines, room for 12'))
    expect(() => url(song('a=b', [{ bars: [['C']] }])))
      .toThrow(new Error('"a=b": a field cannot hold "=", it separates fields'))
  })
})
