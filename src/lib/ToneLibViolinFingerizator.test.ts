import { describe, expect, test } from 'vitest'
import _ from 'lodash'
import { shiftsDistributed } from './Combinatorics.ts'
import { findMajor, parseNote, renderN } from './ToneLib.ts'
import { lowestModeShiftGen, modeShiftGen, modeShiftsGen } from './ToneLibViolin.ts'
import { expectPlays } from './ToneLibViolinFingerizator.expect.ts'
import { Fingering, firstFingerPlaced, modeFingeringGen, startPlaced, parseShiftPlan, renderShiftPlan, sketchesFingeringGen, sketchFingeringGen, stringFingeringGen } from './ToneLibViolinFingerizator.ts'

describe('ToneLibViolinFingerizator', () => {
  describe('the trace plays the three-octave scale up', () => {
    const modes = 'C G D A E B F# C# F Bb Eb Ab Db Gb Cb'.split(' ').flatMap(k =>
      _.range(3).flatMap(() => modeShiftsGen(findMajor(parseNote(k)!)!, 'dia', 0, 0)).filter(ms => ms.diatonicShifts >= 0))

    // the random start finger can leave finger 1 no place, and then there is none
    test('from shiftsDistributed sketches', () => {
      modes.forEach(ms => {
        const sketches = shiftsDistributed(ms.diatonicShifts, '-1-2', '011222233333', ms.startString).slice(0, 10)
        const fingerings = sketchesFingeringGen(ms, sketches)
        expect(fingerings.length > 0).toBe(startPlaced(ms))
        fingerings.forEach(f => expectPlays(ms, f))
      })
    })

    test('from an inventory', () => {
      modes.forEach(ms => {
        const fingering = modeFingeringGen(ms, '1-2-34', 'GDAE')
        expect(fingering != null).toBe(startPlaced(ms))
        if (fingering) expectPlays(ms, fingering)
      })
    })
  })

  describe('modeFingeringGen', () => {
    // G ionian from the open G, three octaves ending on 4: five diatonic shifts
    const gIon = () => modeShiftsGen(findMajor(parseNote('g')!)!, 'maj', 0, 4)[0]
    const shiftsOf = (fingering: Fingering) => parseShiftPlan(fingering.plan)

    test('walks up to the end note and finger, the shifts adding up', () => {
      const ms = gIon()
      expect(ms.diatonicShifts).toBe(5)
      const fingering = modeFingeringGen(ms, '1-2-34', 'GDAE')!
      const last = fingering.steps.at(-1)!
      expect([renderN(last.note), last.string, last.finger]).toStrictEqual([renderN(ms.endNote), 'E', 4])
      expect(_.sumBy(shiftsOf(fingering), sh => sh.size)).toBe(5)
    })

    test('the plan is the shifts the steps take, each from a finger it can start from', () => {
      const fingering = modeFingeringGen(gIon(), '-1-2-3', 'GDAE')!
      const taken = fingering.steps.flatMap((st, i) => st.shift ? [{ size: st.shift, finger: fingering.steps[i - 1].finger, string: fingering.steps[i - 1].string }] : [])
      expect(taken).toStrictEqual(shiftsOf(fingering))
      taken.forEach(sh => expect(sh.finger).toBeGreaterThanOrEqual(sh.size))
    })

    test('shifts only on the distributed strings, within the inventory', () => {
      const shifts = shiftsOf(modeFingeringGen(gIon(), '1-2-34', 'E')!)
      shifts.forEach(sh => expect(sh.string).toBe('E'))
      ;[1, 4].forEach(size => expect(shifts.filter(sh => sh.size == size).length).toBeLessThanOrEqual(1))
    })

    test('bags are used up in order', () => {
      expect(shiftsOf(modeFingeringGen(gIon(), '[1][4]', 'GDAE')!).map(sh => sh.size)).toStrictEqual([1, 4])
      expect(shiftsOf(modeFingeringGen(gIon(), '[4][1]', 'GDAE')!).map(sh => sh.size)).toStrictEqual([4, 1])
      expect(modeFingeringGen(gIon(), '[1][3][3]', 'GDAE')).toBeNull()
    })

    test('none when the shifts cannot add up', () => {
      expect(modeFingeringGen(gIon(), '', 'GDAE')).toBeNull()
      expect(modeFingeringGen({ ...gIon(), diatonicShifts: -1 }, '-1', 'GDAE')).toBeNull()
    })

    test('records each shift\'s starting finger by its size', () => {
      const { plan, stats } = modeFingeringGen(gIon(), '-1-2-3', 'GDAE')!
      const bySize = _.groupBy(parseShiftPlan(plan), sh => sh.size)
      expect(Object.fromEntries(stats)).toStrictEqual(_.mapValues(bySize, shs => shs.map(sh => sh.finger)))
    })
  })

  describe('stringFingeringGen', () => {
    const inv = '[2A3A][2E3E][2E3E][2E3E][2E3E][2E3E]'
    const fourOc = (k: string) => lowestModeShiftGen(findMajor(parseNote(k)!)!, 'dia', 28)
    const unlettered = (plan: string) => plan.replace(/[xywz]/g, '')

    test('each shift is taken on its item\'s string, the bags in order', () => {
      const ms = fourOc('c')
      const fingering = stringFingeringGen(ms, inv)!
      expectPlays(ms, fingering)
      expect(unlettered(fingering.plan)).toBe('2A-3A-2E-3E-2E')
    })

    // G# on 1 leaves 1 no place on the D string without a shift on G or D first
    test('none when the strings the items name cannot take the shifts', () => {
      expect(stringFingeringGen(fourOc('a'), inv)).toBeNull()
    })

    test('an item without a string goes on any string', () => {
      const ms = fourOc('a')
      const fingering = stringFingeringGen(ms, `[1]${inv}`)!
      expectPlays(ms, fingering)
      expect(unlettered(fingering.plan)).toBe('1G-2A-3A-2E-3E-2E')
    })

    test('items with and without a string share a bag', () => {
      const ms = fourOc('c')
      const fingering = stringFingeringGen(ms, '[2A2][3A][2E3E][2E3E]')!
      expectPlays(ms, fingering)
      expect(unlettered(fingering.plan)).toBe('2G-2A-3A-2E-3E')
    })
  })

  describe('sketchFingeringGen', () => {
    const gIon = () => modeShiftsGen(findMajor(parseNote('g')!)!, 'maj', 0, 4)[0]
    const unlettered = (plan: string) => plan.replace(/[xywz]/g, '')

    test('takes exactly the sketch\'s shifts, choosing the fingers', () => {
      const ms = gIon()
      const fingering = sketchFingeringGen(ms, '2G-1D-2D')!
      expect(unlettered(fingering.plan)).toBe('2G-1D-2D')
      const last = fingering.steps.at(-1)!
      expect([renderN(last.note), last.finger]).toStrictEqual([renderN(ms.endNote), 4])
    })

    test('none when a shift is below the starting string', () => {
      // D ionian starts on the open D string
      const dIon = modeShiftsGen(findMajor(parseNote('d')!)!, 'maj', 0, 4)[0]
      expect(dIon.startString).toBe('D')
      expect(sketchFingeringGen(dIon, '2G-3A')).toBeNull()
    })

    test('none when crossing where finger 1 has no place', () => {
      // G# locrian from 1 starts on G#, G string, in position 0, where finger 1
      // has a place; on the D string it would be on the open D, so the walk
      // shifts on the G string before crossing
      const gsLoc = modeShiftGen(findMajor(parseNote('a')!)!, 6, 'dia', 1, 4)
      expect([renderN(gsLoc.root), gsLoc.startString, gsLoc.start, gsLoc.diatonicShifts]).toStrictEqual(['G#', 'G', 1, 6])
      expect(sketchesFingeringGen(gsLoc, ['2D-2A-2E', '1G-2D-3E']).map(f => unlettered(f.plan))).toStrictEqual(['1G-2D-3E'])
    })

    test('keeps the playable sketches in order, the stats running through them', () => {
      const fingerings = sketchesFingeringGen(gIon(), ['2G-3A', '5G', '3D-2E'])
      expect(fingerings.map(f => unlettered(f.plan))).toStrictEqual(['2G-3A', '3D-2E'])
      const fingers = fingerings.flatMap(f => parseShiftPlan(f.plan))
      expect(Object.fromEntries(fingerings.at(-1)!.stats)).toStrictEqual(
        _.mapValues(_.groupBy(fingers, sh => sh.size), shs => shs.map(sh => sh.finger)))
    })
  })

  describe('a start leaving finger 1 no place', () => {
    test('has no fingering', () => {
      // C locrian from 3: B on the G string in position 0, finger 1 on the open G
      const cLoc = modeShiftGen(findMajor(parseNote('c')!)!, 6, 'dia', 3, 4)
      expect([renderN(cLoc.root), cLoc.startString, cLoc.start]).toStrictEqual(['B', 'G', 3])
      expect(startPlaced(cLoc)).toBe(false)
      expect(modeFingeringGen(cLoc, '1-2-3-4', 'GDAE')).toBeNull()
    })
  })

  describe('firstFingerPlaced', () => {
    test('in position 0 only where the key raises the open letter', () => {
      const [cMaj, bMaj] = ['c', 'b'].map(k => findMajor(parseNote(k)!)!)
      expect([
        firstFingerPlaced('G', 1, cMaj),
        firstFingerPlaced('G', 0, cMaj),
        firstFingerPlaced('G', 0, bMaj),
        firstFingerPlaced('D', 0, bMaj),
        firstFingerPlaced('E', 0, bMaj),
        firstFingerPlaced('G', -1, bMaj),
      ]).toStrictEqual([true, false, true, true, false, false])
    })
  })

  describe('renderShiftPlan', () => {
    test('writes the starting finger, but not for a 4', () => {
      expect(renderShiftPlan([
        { size: 2, finger: 2, string: 'G' },
        { size: 4, finger: 4, string: 'D' },
        { size: 1, finger: 4, string: 'E' },
      ])).toBe('2xG-4D-1zE')
    })

    test('round-trips through parseShiftPlan', () => {
      expect(renderShiftPlan(parseShiftPlan('3yA-2wD-4D-1xE'))).toBe('3yA-2wD-4D-1xE')
    })
  })

  describe('parseShiftPlan', () => {
    test('the letter counts up from the first finger a shift can start from', () => {
      expect(parseShiftPlan('1xG-1zG-2yD-2wD-3yA-4E')).toStrictEqual([
        { size: 1, finger: 1, string: 'G' },
        { size: 1, finger: 4, string: 'G' },
        { size: 2, finger: 3, string: 'D' },
        { size: 2, finger: 4, string: 'D' },
        { size: 3, finger: 4, string: 'A' },
        { size: 4, finger: 4, string: 'E' },
      ])
    })

    test('without a letter, the first finger it can', () => {
      expect(parseShiftPlan('1G-2D-3A')).toStrictEqual(parseShiftPlan('1xG-2xD-3xA'))
    })
  })
})
