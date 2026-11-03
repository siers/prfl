import type { StringName } from './ToneLibViolin.ts'

// A reference table of position names on every string: for each semitone above
// the open string, the human-readable prose ("low 2nd"), the technical name
// ("2a") and the tone it sounds. It doubles the structure of `strings` in
// ToneLibViolin.ts — the same four strings over the same two octaves — but holds
// names rather than notes. The names are the same on every string. Each
// string's tones follow the D string's spellings, shifted to that string, with
// E#/B#/Fb/Cb written as their naturals. ToneLibViolinPositions.test.ts checks
// the table against ToneLib.

export type Position = {
  semi: number, // semitones above the open string
  prose: string | null, // e.g. "low 2nd"; null where no position starts
  name: string | null, // the a/b name, e.g. "2a"; only up to the 7th
  tone: string[], // the tone's spellings, with octave
}

export const positions: Record<StringName, Position[]> = {
  G: [
    { semi: 0,  prose: 'open',          name: 'open', tone: ['G3'] },
    { semi: 1,  prose: 'half position', name: '1a',   tone: ['G#3', 'Ab3'] },
    { semi: 2,  prose: '1st',           name: '1b',   tone: ['A3'] },
    { semi: 3,  prose: 'low 2nd',       name: '2a',   tone: ['Bb3'] },
    { semi: 4,  prose: '2nd',           name: '2b',   tone: ['B3'] },
    { semi: 5,  prose: '3rd',           name: '3a',   tone: ['C4'] },
    { semi: 6,  prose: 'high 3rd',      name: '3b',   tone: ['C#4'] },
    { semi: 7,  prose: '4th',           name: '4',    tone: ['D4'] },
    { semi: 8,  prose: 'low 5th',       name: '5a',   tone: ['D#4', 'Eb4'] },
    { semi: 9,  prose: '5th',           name: '5b',   tone: ['E4'] },
    { semi: 10, prose: 'low 6th',       name: '6a',   tone: ['F4'] },
    { semi: 11, prose: '6th',           name: '6b',   tone: ['F#4'] },
    { semi: 12, prose: '7th',           name: '7',    tone: ['G4'] },

    { semi: 13, prose: '8th',           name: null,   tone: ['G#4', 'Ab4'] },
    { semi: 14, prose: null,            name: null,   tone: ['A4'] },
    { semi: 15, prose: '9th',           name: null,   tone: ['Bb4'] },
    { semi: 16, prose: '10th',          name: null,   tone: ['B4'] },
    { semi: 17, prose: null,            name: null,   tone: ['C5'] },
    { semi: 18, prose: '11th',          name: null,   tone: ['C#5'] },
    { semi: 19, prose: '12th',          name: null,   tone: ['D5'] },
    { semi: 20, prose: null,            name: null,   tone: ['D#5', 'Eb5'] },
    { semi: 21, prose: '13th',          name: null,   tone: ['E5'] },
    { semi: 22, prose: null,            name: null,   tone: ['F5'] },
    { semi: 23, prose: '14th',          name: null,   tone: ['F#5'] },
    { semi: 24, prose: '15th',          name: null,   tone: ['G5'] },
  ],
  D: [
    { semi: 0,  prose: 'open',          name: 'open', tone: ['D4'] },
    { semi: 1,  prose: 'half position', name: '1a',   tone: ['D#4', 'Eb4'] },
    { semi: 2,  prose: '1st',           name: '1b',   tone: ['E4'] },
    { semi: 3,  prose: 'low 2nd',       name: '2a',   tone: ['F4'] },
    { semi: 4,  prose: '2nd',           name: '2b',   tone: ['F#4'] },
    { semi: 5,  prose: '3rd',           name: '3a',   tone: ['G4'] },
    { semi: 6,  prose: 'high 3rd',      name: '3b',   tone: ['G#4'] },
    { semi: 7,  prose: '4th',           name: '4',    tone: ['A4'] },
    { semi: 8,  prose: 'low 5th',       name: '5a',   tone: ['A#4', 'Bb4'] },
    { semi: 9,  prose: '5th',           name: '5b',   tone: ['B4'] },
    { semi: 10, prose: 'low 6th',       name: '6a',   tone: ['C5'] },
    { semi: 11, prose: '6th',           name: '6b',   tone: ['C#5'] },
    { semi: 12, prose: '7th',           name: '7',    tone: ['D5'] },

    { semi: 13, prose: '8th',           name: null,   tone: ['D#5', 'Eb5'] },
    { semi: 14, prose: null,            name: null,   tone: ['E5'] },
    { semi: 15, prose: '9th',           name: null,   tone: ['F5'] },
    { semi: 16, prose: '10th',          name: null,   tone: ['F#5'] },
    { semi: 17, prose: null,            name: null,   tone: ['G5'] },
    { semi: 18, prose: '11th',          name: null,   tone: ['G#5'] },
    { semi: 19, prose: '12th',          name: null,   tone: ['A5'] },
    { semi: 20, prose: null,            name: null,   tone: ['A#5', 'Bb5'] },
    { semi: 21, prose: '13th',          name: null,   tone: ['B5'] },
    { semi: 22, prose: null,            name: null,   tone: ['C6'] },
    { semi: 23, prose: '14th',          name: null,   tone: ['C#6'] },
    { semi: 24, prose: '15th',          name: null,   tone: ['D6'] },
  ],
  A: [
    { semi: 0,  prose: 'open',          name: 'open', tone: ['A4'] },
    { semi: 1,  prose: 'half position', name: '1a',   tone: ['A#4', 'Bb4'] },
    { semi: 2,  prose: '1st',           name: '1b',   tone: ['B4'] },
    { semi: 3,  prose: 'low 2nd',       name: '2a',   tone: ['C5'] },
    { semi: 4,  prose: '2nd',           name: '2b',   tone: ['C#5'] },
    { semi: 5,  prose: '3rd',           name: '3a',   tone: ['D5'] },
    { semi: 6,  prose: 'high 3rd',      name: '3b',   tone: ['D#5'] },
    { semi: 7,  prose: '4th',           name: '4',    tone: ['E5'] },
    { semi: 8,  prose: 'low 5th',       name: '5a',   tone: ['F5'] },
    { semi: 9,  prose: '5th',           name: '5b',   tone: ['F#5'] },
    { semi: 10, prose: 'low 6th',       name: '6a',   tone: ['G5'] },
    { semi: 11, prose: '6th',           name: '6b',   tone: ['G#5'] },
    { semi: 12, prose: '7th',           name: '7',    tone: ['A5'] },

    { semi: 13, prose: '8th',           name: null,   tone: ['A#5', 'Bb5'] },
    { semi: 14, prose: null,            name: null,   tone: ['B5'] },
    { semi: 15, prose: '9th',           name: null,   tone: ['C6'] },
    { semi: 16, prose: '10th',          name: null,   tone: ['C#6'] },
    { semi: 17, prose: null,            name: null,   tone: ['D6'] },
    { semi: 18, prose: '11th',          name: null,   tone: ['D#6'] },
    { semi: 19, prose: '12th',          name: null,   tone: ['E6'] },
    { semi: 20, prose: null,            name: null,   tone: ['F6'] },
    { semi: 21, prose: '13th',          name: null,   tone: ['F#6'] },
    { semi: 22, prose: null,            name: null,   tone: ['G6'] },
    { semi: 23, prose: '14th',          name: null,   tone: ['G#6'] },
    { semi: 24, prose: '15th',          name: null,   tone: ['A6'] },
  ],
  E: [
    { semi: 0,  prose: 'open',          name: 'open', tone: ['E5'] },
    { semi: 1,  prose: 'half position', name: '1a',   tone: ['F5'] },
    { semi: 2,  prose: '1st',           name: '1b',   tone: ['F#5'] },
    { semi: 3,  prose: 'low 2nd',       name: '2a',   tone: ['G5'] },
    { semi: 4,  prose: '2nd',           name: '2b',   tone: ['G#5'] },
    { semi: 5,  prose: '3rd',           name: '3a',   tone: ['A5'] },
    { semi: 6,  prose: 'high 3rd',      name: '3b',   tone: ['A#5'] },
    { semi: 7,  prose: '4th',           name: '4',    tone: ['B5'] },
    { semi: 8,  prose: 'low 5th',       name: '5a',   tone: ['C6'] },
    { semi: 9,  prose: '5th',           name: '5b',   tone: ['C#6'] },
    { semi: 10, prose: 'low 6th',       name: '6a',   tone: ['D6'] },
    { semi: 11, prose: '6th',           name: '6b',   tone: ['D#6'] },
    { semi: 12, prose: '7th',           name: '7',    tone: ['E6'] },

    { semi: 13, prose: '8th',           name: null,   tone: ['F6'] },
    { semi: 14, prose: null,            name: null,   tone: ['F#6'] },
    { semi: 15, prose: '9th',           name: null,   tone: ['G6'] },
    { semi: 16, prose: '10th',          name: null,   tone: ['G#6'] },
    { semi: 17, prose: null,            name: null,   tone: ['A6'] },
    { semi: 18, prose: '11th',          name: null,   tone: ['A#6'] },
    { semi: 19, prose: '12th',          name: null,   tone: ['B6'] },
    { semi: 20, prose: null,            name: null,   tone: ['C7'] },
    { semi: 21, prose: '13th',          name: null,   tone: ['C#7'] },
    { semi: 22, prose: null,            name: null,   tone: ['D7'] },
    { semi: 23, prose: '14th',          name: null,   tone: ['D#7'] },
    { semi: 24, prose: '15th',          name: null,   tone: ['E7'] },
  ],
}
