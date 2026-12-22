import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { arrivedResource, clearResourceCache, loadResource, type ResourceName } from '../../data/client'
import { namesThatReadTheFlag, READS_THE_FLAG_AND_IS_NOT_DROPPED } from '../../test/readsTheFlag'
import { dropWhatActiveMoves, WHAT_READS_OR_SHOWS_ACTIVE } from './whatActiveMoves'

/**
 * WHAT A WRITE OF A MEMBERSHIP OR A PAYMENT THROWS AWAY, the screen „Takmičari” through `afterARosterAction`.
 *
 * <p>Carried over from the cases of the screen Članovi, which goes (phase 5d). The names are the backend's: every
 * route that reads the flag says so in its own source.
 */

/** The two lists of the screens that go (phase 5d), which the writes were made on: they may stand, and need not. */
const OF_THE_SCREENS_THAT_GO: string[] = ['payments', 'members']

const reading: string[] = namesThatReadTheFlag().filter((name) => name !== READS_THE_FLAG_AND_IS_NOT_DROPPED)

beforeEach(() => {
  clearResourceCache()
  vi.stubGlobal('fetch', () => Promise.resolve(Response.json([])))
})

afterEach(() => {
  vi.unstubAllGlobals()
  clearResourceCache()
})

describe('the list of what the flag `active` moves', () => {
  it('holds every name the backend reads the flag for, and nothing that does not depend on it', () => {
    const dropped: readonly string[] = WHAT_READS_OR_SHOWS_ACTIVE

    expect(reading.length).toBeGreaterThan(0)
    expect(reading.filter((name) => !dropped.includes(name))).toEqual([])
    expect(dropped.filter((name) => !reading.includes(name) && !OF_THE_SCREENS_THAT_GO.includes(name))).toEqual([])
  })

  it('is thrown away whole, every answer of it, and nothing else with it', async () => {
    const names: ResourceName[] = [...WHAT_READS_OR_SHOWS_ACTIVE]

    for (const name of [...names, 'leagues' as const]) {
      await loadResource(name)
    }

    expect(names.filter((name) => arrivedResource(name) === undefined)).toEqual([])

    dropWhatActiveMoves()

    expect(names.filter((name) => arrivedResource(name) !== undefined)).toEqual([])
    expect(arrivedResource('leagues')).toEqual([])
  })
})
