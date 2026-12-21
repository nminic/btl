import { arrivedResource, clearResourceCache, loadResource } from '../../data/client'
import { LOCALES } from '../../i18n/config'
import { aPressOf, theSponsorsHaveChanged, theSwitchesOf, upsertFrom } from './sponsorWrites'

/**
 * WHAT THE ADMINISTRATION SENDS WHEN IT WRITES A SPONSOR. A module and not a screen, as
 * `leagueWrites.test.ts` is: the question is about the body, so the function that builds it is asked.
 */
describe('the body a sponsor is written with', () => {
  it('sends an empty string for a field the form did not carry, and the box „Glavni sponzor” as unticked', () => {
    /* A key left out of the JSON binds as null, and the route answers `theFormIsNotComplete` to a blank
       name: a sentence the reader can act on, which a field dropped from the body would not be. */
    expect(upsertFrom({ name: 'Volt' })).toEqual({
      name: 'Volt',
      url: '',
      descriptionSr: '',
      descriptionEn: '',
      main: false,
    })
  })

  it('sends the box as a flag, only a tick is true, and never the two switches', () => {
    /* „prekidač u redu deluje odmah” and „novi sponzor nastaje sa oba prekidača isključena” (owner, 21.12.2026):
       values for them, were a form ever to carry them, are not what the body sends. */
    const sent = upsertFrom({ main: true, inRotation: true, inStrip: true })

    expect(sent.main).toBe(true)
    expect(Object.keys(sent)).not.toContain('inRotation')
    expect(Object.keys(sent)).not.toContain('inStrip')
    expect(upsertFrom({ main: 'true' }).main).toBe(false)
  })
})

describe('one press of a switch', () => {
  it('names the switch pressed and the state it is to stand in, and nothing of the other', () => {
    expect(aPressOf('box', true)).toEqual({ inRotation: true })
    expect(aPressOf('box', false)).toEqual({ inRotation: false })
    expect(aPressOf('strip', true)).toEqual({ inStrip: true })
    expect(aPressOf('strip', false)).toEqual({ inStrip: false })
  })

  it('is sent to the door of the switches of that sponsor', () => {
    expect(theSwitchesOf(7)).toBe('/api/sponsors/7/shown')
  })
})

/**
 * WHICH ANSWERS A WRITE OF A SPONSOR PUTS AWAY, asked of the cache by language and not by how many times something was
 * dropped (independent review of PR 826, 24.11.2026, SREDNJI 2). A counter of drops says that two things were dropped
 * and not which two: `clearResourceCache('sponsors', 'sr')` called once for each locale drops the Serbian front page
 * twice and counts the same, and the English one, read in the same visit, stays with the sponsors from before.
 */
describe('what the sponsors having changed puts away', () => {
  beforeEach(() => {
    clearResourceCache()
  })

  it.each(LOCALES)('puts away the front page as it was read in %s', async (locale) => {
    await loadResource('sponsors', locale)
    expect(arrivedResource('sponsors', locale), 'the case did not read the front page').toBeDefined()

    theSponsorsHaveChanged()

    expect(arrivedResource('sponsors', locale)).toBeUndefined()
  })

  it('puts away the list of the administration too', async () => {
    await loadResource('sponsors/all')
    expect(arrivedResource('sponsors/all'), 'the case did not read the list').toBeDefined()

    theSponsorsHaveChanged()

    expect(arrivedResource('sponsors/all')).toBeUndefined()
  })
})
