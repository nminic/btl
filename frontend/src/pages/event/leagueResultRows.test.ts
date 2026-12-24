import { describe, expect, it } from 'vitest'
import {
  bodyOf,
  figuresAskedOn,
  newLeagueRow,
  rowOf,
  runnersToOffer,
  theOnlyRow,
  faultOf,
  whatIsWrongWith,
  type LeagueRow,
} from './leagueResultRows'

/** A row with a member chosen and the boxes given, every other box empty. */
function filled(boxes: Partial<LeagueRow>): LeagueRow {
  return { ...newLeagueRow(), memberNumber: '000002', typed: 'Relja Momčilović (000002)', ...boxes }
}

describe('the boxes a row asks for', () => {
  it('are the owner’s sentence for each kind of race', () => {
    expect(figuresAskedOn('length')).toEqual(['hours', 'minutes', 'seconds'])
    expect(figuresAskedOn('time')).toEqual(['distanceKm', 'ascentM', 'descentM'])
    expect(figuresAskedOn('free')).toEqual(['distanceKm', 'ascentM', 'descentM', 'hours', 'minutes', 'seconds'])
  })
})

describe('what is wrong with a row before it is sent', () => {
  it('is the member first: a name typed and not chosen is nobody', () => {
    expect(whatIsWrongWith({ ...filled({ hours: '3' }), memberNumber: '' }, 'length')).toBe('chooseMember')
  })

  it('takes the clock as one figure: an empty box is nought, and nought in all three is no run', () => {
    expect(whatIsWrongWith(filled({ hours: '3' }), 'length')).toBeUndefined()
    expect(whatIsWrongWith(filled({ seconds: '59' }), 'length')).toBeUndefined()
    expect(whatIsWrongWith(filled({}), 'length')).toBe('figuresMissing')
    expect(whatIsWrongWith(filled({ hours: '0', minutes: '0', seconds: '0' }), 'length')).toBe('figuresMissing')
    expect(whatIsWrongWith(filled({ hours: '3', minutes: 'pola' }), 'length')).toBe('figuresMissing')
  })

  it('takes each box of the course as a figure of its own, and asks for all three', () => {
    expect(whatIsWrongWith(filled({ distanceKm: '61,25', ascentM: '0', descentM: '12' }), 'time')).toBeUndefined()
    expect(whatIsWrongWith(filled({ distanceKm: '61,25', ascentM: '0' }), 'time')).toBe('figuresMissing')
    expect(whatIsWrongWith(filled({ ascentM: '0', descentM: '12' }), 'time')).toBe('figuresMissing')
  })

  it('asks a free race for the course and for a time', () => {
    expect(whatIsWrongWith(filled({ distanceKm: '12', ascentM: '300', descentM: '250', hours: '1' }), 'free')).toBeUndefined()
    expect(whatIsWrongWith(filled({ distanceKm: '12', ascentM: '300', descentM: '250' }), 'free')).toBe('figuresMissing')
    expect(whatIsWrongWith(filled({ hours: '1' }), 'free')).toBe('figuresMissing')
  })
})

describe('a box of the clock the member’s own form would refuse (review of PR 941, S3)', () => {
  const INTEGER = { key: 'form.errors.integer', figure: 'minutes' }
  const atMost = (max: number, figure: string) => ({ key: 'form.errors.max', params: { max }, figure })

  /* Each names its box, which the screens say in front of the sentence (review of PR 988, N2). */
  it.each<[Partial<LeagueRow>, { key: string; params?: Record<string, number>; figure: string }]>([
    [{ hours: '1', minutes: '75' }, atMost(59, 'minutes')],
    [{ hours: '1', seconds: '60' }, atMost(59, 'seconds')],
    [{ hours: '201' }, atMost(200, 'hours')],
    [{ hours: '1', minutes: '-5' }, { key: 'form.errors.min', params: { min: 0 }, figure: 'minutes' }],
    [{ minutes: '30,5' }, INTEGER],
    [{ minutes: '1e1' }, INTEGER],
  ])('says what is wrong with %o, at a length race and at a free one', (typed, said) => {
    expect(faultOf(filled(typed), 'length')).toEqual(said)
    expect(faultOf(filled({ distanceKm: '12', ascentM: '0', descentM: '0', ...typed }), 'free')).toEqual(said)
  })

  it('takes the ends of the limits, and reads no clock where the race asks for none', () => {
    expect(faultOf(filled({ hours: '200', minutes: '59', seconds: '59' }), 'length')).toBeUndefined()
    expect(faultOf(filled({ distanceKm: '12', ascentM: '0', descentM: '0', minutes: '75' }), 'time')).toBeUndefined()
  })

  it('asks for the member before it says anything of the clock, and for the values where nothing can be read', () => {
    expect(faultOf({ ...filled({ minutes: '75' }), memberNumber: '' }, 'length')).toEqual({ key: 'leagueResults.chooseMember' })
    expect(faultOf(filled({ hours: '3', minutes: 'pola' }), 'length')).toEqual({ key: 'leagueResults.figuresMissing', missing: 'minutes' })
    expect(faultOf(filled({}), 'length')).toEqual({ key: 'leagueResults.figuresMissing', missing: 'hours' })
  })

  /* Where the sentence is about the whole row, the cursor goes to the first box that does not hold what is asked of it
     (review of PR 994, N4). */
  it('names the first box that lacks its value', () => {
    const course = { distanceKm: '10', ascentM: '5', descentM: '5' }
    const clock = { hours: '1' }
    const lacking = (typed: Partial<LeagueRow>, scored = true) => faultOf(filled(typed), 'free', scored)?.missing

    expect(lacking({ ...course, ...clock, ascentM: 'x' })).toBe('ascentM')
    expect(lacking({ ...course, ...clock, descentM: '' })).toBe('descentM')
    expect(lacking({ ...course, ...clock, distanceKm: '' })).toBe('distanceKm')
    /* A climb and a fall that may be left out are not what is lacking. */
    expect(lacking({ distanceKm: '10', ascentM: '', descentM: '' }, false)).toBe('hours')
    /* The box of the clock that reads as nothing, and the first of the clock where all read and the whole is nought. */
    expect(lacking({ ...course, hours: '1', seconds: 'abc' })).toBe('seconds')
    expect(lacking({ ...course, minutes: '0' })).toBe('hours')
    /* Both wrong: the course is drawn before the clock, so it is the first (review of PR 994). */
    expect(lacking({ ...course, descentM: '', seconds: 'abc' })).toBe('descentM')
    expect(lacking({ ...course, distanceKm: '', hours: '' })).toBe('distanceKm')
    /* Where the climb and the fall may be left out, one that reads as no number is still what is lacking. */
    expect(lacking({ distanceKm: '10', ascentM: '250m', hours: '1' }, false)).toBe('ascentM')
    expect(lacking({ distanceKm: '10', descentM: 'x', hours: '1' }, false)).toBe('descentM')
  })

  it('refuses an unreadable climb or fall which may be left out, on a race of either kind that asks for them', () => {
    for (const kind of ['free', 'time'] as const) {
      for (const figure of ['ascentM', 'descentM'] as const) {
        const typed = filled({ distanceKm: '10', hours: '1', [figure]: 'x' })

        expect(faultOf(typed, kind, false), `${kind} ${figure}`).toEqual({
          key: 'leagueResults.figuresMissing',
          missing: figure,
        })
        expect(faultOf({ ...typed, [figure]: ' ' }, kind, false), `${kind} ${figure} empty`).toBeUndefined()
      }
    }

    /* A race of a length draws neither box, so what stands in them is nobody's business. */
    expect(faultOf(filled({ ascentM: 'x', descentM: '1.9', hours: '1' }), 'length', false)).toBeUndefined()
  })

  /* „1.9” metres went to the server, which keeps a whole number and cut it to one (measured 24.12.2026). */
  it('holds a number of the course to what the member’s own form takes', () => {
    const course = { distanceKm: '10', ascentM: '5', descentM: '5' }
    const fault = (typed: Partial<LeagueRow>, scored = true) => faultOf(filled({ ...course, ...typed }), 'time', scored)

    for (const figure of ['ascentM', 'descentM'] as const) {
      for (const scored of [true, false]) {
        expect(fault({ [figure]: '1.9' }, scored), figure).toEqual({ key: 'form.errors.integer', figure })
        expect(fault({ [figure]: '1,200' }, scored), figure).toEqual({ key: 'form.errors.integer', figure })
      }

      expect(fault({ [figure]: '-1' })).toEqual({ key: 'form.errors.min', params: { min: 0 }, figure })
      expect(fault({ [figure]: '30001' })).toEqual({ key: 'form.errors.max', params: { max: 30000 }, figure })
      expect(fault({ [figure]: '30000' })).toBeUndefined()
      expect(fault({ [figure]: '0' })).toBeUndefined()
    }

    expect(fault({ distanceKm: '0.05' })).toEqual({ key: 'form.errors.min', params: { min: 0.1 }, figure: 'distanceKm' })
    expect(fault({ distanceKm: '1000,5' })).toEqual({
      key: 'form.errors.max',
      params: { max: 1000 },
      figure: 'distanceKm',
    })
    expect(fault({ distanceKm: '21,0975' })).toBeUndefined()
  })
})

describe('what a row sends', () => {
  it('sends the figures its race asks for and nothing for the rest, whatever stands in the boxes', () => {
    const typed = filled({ distanceKm: '50', ascentM: '9', descentM: '9', hours: '1', minutes: '2', seconds: '3' })

    expect(bodyOf(typed, 'length')).toEqual({
      memberNumber: '000002',
      distanceKm: null,
      ascentM: null,
      descentM: null,
      seconds: 3723,
    })
    expect(bodyOf(typed, 'time')).toEqual({
      memberNumber: '000002',
      distanceKm: 50,
      ascentM: 9,
      descentM: 9,
      seconds: null,
    })
    expect(bodyOf(typed, 'free')).toEqual({ memberNumber: '000002', distanceKm: 50, ascentM: 9, descentM: 9, seconds: 3723 })
  })

  it('hands the pencil its one row, and an empty one where there is none', () => {
    const one = filled({ hours: '2' })

    expect(theOnlyRow([one, filled({ hours: '9' })])).toBe(one)
    expect(theOnlyRow([])).toEqual(newLeagueRow())
  })

  it('puts a counted result back into the boxes the pencil opens with', () => {
    expect(rowOf({ distanceKm: 21.1, ascentM: 40, descentM: 35, seconds: 5405 }, '000002', 'Relja')).toEqual({
      memberNumber: '000002',
      typed: 'Relja',
      distanceKm: '21.1',
      ascentM: '40',
      descentM: '35',
      hours: '1',
      minutes: '30',
      seconds: '5',
    })
  })
})

describe('the list of members', () => {
  it('reads every member by his two names and his number, which is what it is searched by', () => {
    expect(runnersToOffer([{ memberNumber: '000032', firstName: 'Vojislav', lastName: 'Antonijević' }])).toEqual([
      {
        id: '000032',
        value: 'Vojislav Antonijević (000032)',
        said: 'Vojislav Antonijević (000032)',
        fills: {},
      },
    ])
  })
})
