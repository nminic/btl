import { beforeEach, describe, expect, it } from 'vitest'
import { arrivedResource, clearResourceCache, loadResource } from '../../data/client'
import { answeredWith, did, serverThat } from '../../test/serverAnswers'
import {
  theLeagueChanged,
  theLeagueDeleted,
  theLeagueEntered,
  theLeagueEnteredOnAnEvent,
} from './leagueResultWrites'

/**
 * WHAT THE LEAGUE'S OWN WRITES OF A RESULT LEAVE STALE, and `attendance` is one of the names.
 *
 * <p>`AttendanceApi.Attendance.resultEntered` reads `result`, so a planned race leaves a member's
 * profile the moment the league enters a result of his on it (PDL P6, 07.12.2026, „Planirana trka
 * nestaje sa liste planiranih"), and comes back when that result is deleted. A cache that kept the
 * answer from before the write would draw the profile as it was, until the next full load. All four
 * writes of this module go through one function, and each is measured on its own so that one of them
 * calling a different set of names cannot hide behind the others.
 */

const FIGURES = { distanceKm: 21.1, ascentM: 0, descentM: 0, seconds: 5400 }

const HELD = ['results', 'races', 'events', 'attendance'] as const

async function holding(): Promise<void> {
  clearResourceCache()

  const { stop } = serverThat(() => new Response('[]', { status: 200 }))

  try {
    await Promise.all(HELD.map(async (one) => loadResource(one)))
  } finally {
    stop()
  }
}

function stillHeld(): string[] {
  return HELD.filter((one) => arrivedResource(one) !== undefined)
}

beforeEach(async () => {
  await holding()
})

describe('what each write of the league leaves stale', () => {
  it('is measuring something: all four are held before any of this', () => {
    expect(stillHeld()).toEqual([...HELD])
  })

  it.each([
    ['several members are entered on a race', async () => theLeagueEntered(7, [{ memberNumber: '000010', ...FIGURES }])],
    [
      'several members are entered on an event',
      async () =>
        theLeagueEnteredOnAnEvent({
          event: { id: 3 },
          race: {
            name: 'Half marathon',
            kind: 'length',
            distanceKm: 21.1,
            ascentM: null,
            descentM: null,
            limitSeconds: null,
          },
          rows: [{ memberNumber: '000010', ...FIGURES }],
        }),
    ],
    ['one result is changed', async () => theLeagueChanged(7, 41, FIGURES)],
    ['one result is deleted', async () => theLeagueDeleted(7, 41)],
  ])('drops all four names where %s', async (_what, act) => {
    const { stop } = serverThat(() => did())

    try {
      expect((await act()).got).toBe('done')
    } finally {
      stop()
    }

    expect(stillHeld()).toEqual([])
  })

  it.each([
    ['several members are entered on a race', async () => theLeagueEntered(7, [{ memberNumber: '000010', ...FIGURES }])],
    ['one result is changed', async () => theLeagueChanged(7, 41, FIGURES)],
    ['one result is deleted', async () => theLeagueDeleted(7, 41)],
  ])('drops nothing where the server turns away that %s', async (_what, act) => {
    const { stop } = serverThat(() => answeredWith(500))

    try {
      expect((await act()).got).not.toBe('done')
    } finally {
      stop()
    }

    expect(stillHeld()).toEqual([...HELD])
  })
})
