import { configure, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../../data/client'
import type { BtlEvent, Race } from '../../data/types'
import { anEvent } from '../../test/anEventPage'
import { aRace } from '../../test/aRace'
import { must } from '../../test/at'
import { renderAt } from '../../test/render'
import { serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser, type Pressing } from '../../test/user'

/* Every wait is half of the case's own clock (btl/CLAUDE.md, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })
vi.setConfig({ testTimeout: SLOW })

/**
 * THE START AND THE LIMIT WHERE THE LEAGUE WRITES THEM, AND WHAT LEAVES THE SCREEN (owner, 26.12.2026): „Dok su starta
 * ista, upišeš jednom i važi za sve trke tog dana. Trening i skup imaju jedno vreme.", and „Podatak ostaje u
 * administraciji i prenosi se kad kopiraš događaj za sledeću godinu."
 *
 * The weekend is over on the day the screen is read, so that what is kept is told from what the page of an event shows.
 */
const SATURDAY = '2026-04-18'
const SUNDAY = '2026-04-19'
const THE_LIST = '/sr/administracija/dogadjaji'
const WEEKEND = anEvent({ id: 710, slug: 'vikend-trka-2026', name: 'Vikend trka', date: SATURDAY })
const TRAINING = anEvent({ id: 720, slug: 'trening-2026', name: 'Zajednički trening', date: SATURDAY, kind: 'training', startTime: '18:30' })
const of = (id: number, name: string, over: Partial<Race>) => aRace({ id, eventId: 710, name, renamed: true, date: SATURDAY, ...over })
/* As the server lists them; the table opens in the owner's order, longest first. */
const RACES = [
  of(1, 'Maraton', { distanceKm: 42.2, category: 'marathon', startTime: '09:00', cutoffSeconds: 21600, endsAt: `${SATURDAY}T15:00` }),
  of(2, 'Polumaraton', { startTime: '09:00' }),
  of(3, 'Desetka', { distanceKm: 10, category: 'short', startTime: '11:15' }),
  of(4, 'Petica', { distanceKm: 5, category: 'short', startTime: '09:00' }),
  of(5, 'Nedeljna', { distanceKm: 3, category: 'short', startTime: '09:00', date: SUNDAY }),
]

const start = (n: number) => screen.getByRole<HTMLInputElement>('textbox', { name: `Start, ${String(n)}. trka` })
const limit = (n: number) => screen.getByRole<HTMLInputElement>('textbox', { name: `Limit (h), ${String(n)}. trka` })
const starts = () => screen.getAllByRole<HTMLInputElement>('textbox', { name: /^Start, / }).map((one) => one.value)

describe('the start and the limit of the races of an event', () => {
  let server: ReturnType<typeof serverThat>
  let sent: { what: string; body: Record<string, unknown> }[]

  beforeEach(() => {
    clearResourceCache()
    sent = []
    server = serverThat((path, init) => {
      const how = init?.method ?? 'GET'

      if (how === 'GET') {
        const files: Record<string, unknown> = { '/api/events': [WEEKEND, TRAINING] satisfies BtlEvent[], '/api/races': RACES }

        return Object.hasOwn(files, path) ? Response.json(files[path]) : null
      }

      if (!/^\/api\/(events|races)/.test(path)) {
        return null
      }

      sent.push({ what: `${how} ${path}`, body: JSON.parse(String(init?.body)) })

      /* What is made is given a number, and what is changed keeps its own. */
      return how === 'POST'
        ? Response.json({ id: 900 + sent.length, slug: 'nov-dogadjaj' }, { status: 201 })
        : Response.json({ id: Number(path.split('/').at(-1)), slug: 'vikend-trka-2026' })
    })
  })

  afterEach(() => {
    server.stop()
    clearResourceCache()
  })

  async function open(which: string): Promise<Pressing> {
    const user = setupUser()

    renderAt(`${THE_LIST}?${which}`, 'superadmin', '000001')
    await screen.findByRole('button', { name: 'Sačuvaj' })

    return user
  }

  const type = async (user: Pressing, box: HTMLElement, what: string) => {
    await user.clear(box)
    await user.type(box, what)
  }

  const save = async (user: Pressing) => {
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
  }

  it('open as they were written, each beside its own race', async () => {
    await open('izmena=710')

    expect(starts()).toEqual(['9.00', '9.00', '11.15', '9.00', '9.00'])
    expect([limit(1).value, limit(2).value]).toEqual(['6', ''])
  })

  it('are written once for the races of a day that start together, and not for one that starts apart or on another day', async () => {
    const user = await open('izmena=710')

    await type(user, start(1), '8.30')

    expect(starts()).toEqual(['8.30', '8.30', '11.15', '8.30', '9.00'])

    await save(user)
    await screen.findByRole('status', { name: 'Sačuvano' })

    expect(sent.slice(1).map((one) => [one.what, one.body.startTime, one.body.cutoffSeconds])).toEqual([
      ['PUT /api/races/1', '08:30', 21600],
      ['PUT /api/races/2', '08:30', 0],
      ['PUT /api/races/4', '08:30', 0],
    ])
  })

  it('are changed on one race alone where it is not the first of its day', async () => {
    const user = await open('izmena=710')

    await type(user, start(2), '10')

    expect(starts()).toEqual(['9.00', '10', '11.15', '9.00', '9.00'])
  })

  /* A box emptied on the way to another hour holds for a moment what a race with no hour holds. */
  it('do not reach a race with no hour on the way from one hour to another', async () => {
    const user = await open('izmena=710')

    await user.clear(start(3))
    await type(user, start(1), '7')

    expect(starts()).toEqual(['7', '7', '', '7', '9.00'])
  })

  it('open on a new row at the hour of the first race of its day', async () => {
    const user = await open('izmena=710')

    await type(user, start(1), '7.45')
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))

    expect(starts().at(-1)).toBe('7.45')
  })

  const day = (n: number) => screen.getByRole<HTMLInputElement>('textbox', { name: `Datum, ${String(n)}. trka` })

  it('follow the day of a new row until an hour is typed into it', async () => {
    const user = await open('izmena=710')

    await type(user, start(5), '10.30')
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))
    expect(start(6).value).toBe('9.00')

    await type(user, day(6), '19/04/2026')
    expect(start(6).value).toBe('10.30')

    await type(user, day(6), '20/04/2026')
    expect(start(6).value).toBe('')

    await type(user, start(6), '12')
    await type(user, day(6), '19/04/2026')
    expect(start(6).value).toBe('12')
  })

  /* The hour that comes to a new row with its day was not typed into it, so it still goes where the row goes. */
  it('follow the day of a new row whose hour was typed for the whole day', async () => {
    const user = await open('izmena=710')

    await type(user, start(5), '10.30')
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))
    await type(user, start(1), '8')
    expect(start(6).value).toBe('8')

    await type(user, day(6), '19/04/2026')
    expect(start(6).value).toBe('10.30')
  })

  it('are not lost on a new row moved to a day before the race whose hour it follows there', async () => {
    const user = await open('izmena=710')

    await user.click(screen.getByRole('button', { name: 'Nova trka' }))
    await type(user, day(6), '20/04/2026')
    await type(user, start(6), '10')
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))
    await type(user, day(7), '21/04/2026')
    expect(start(7).value).toBe('')

    await type(user, day(6), '21/04/2026')
    expect([start(6).value, start(7).value]).toEqual(['10', '10'])
  })

  it('stay away from a new row emptied with the first race of its day, when another race is moved onto it', async () => {
    const user = await open('izmena=710')

    await user.click(screen.getByRole('button', { name: 'Nova trka' }))
    await type(user, day(6), '19/04/2026')
    await user.clear(start(5))
    expect(start(6).value).toBe('')

    await type(user, day(3), '19/04/2026')
    expect([start(5).value, start(6).value]).toEqual(['', ''])
  })

  it('are taken away by emptying the box, and a limit is written with a comma', async () => {
    const user = await open('izmena=710')

    await user.clear(start(3))
    await type(user, limit(3), '1,5')
    await save(user)
    await screen.findByRole('status', { name: 'Sačuvano' })

    expect(sent.slice(1).map((one) => [one.what, one.body.startTime, one.body.cutoffSeconds])).toEqual([
      ['PUT /api/races/3', '', 5400],
    ])
  })

  it('are refused in words beside the box where they are no hour and no limit, and nothing is sent', async () => {
    const user = await open('izmena=710')

    await type(user, start(3), '25.00')
    await type(user, limit(2), '300')
    await save(user)

    expect(start(3)).toHaveAccessibleDescription('Upiši sat, na primer 9.00.')
    expect(start(3)).toBeInvalid()
    expect(limit(2)).toHaveAccessibleDescription('Dozvoljene su vrednosti od 0,1 do 200.')
    expect(sent).toEqual([])
  })

  it('go with a copy of the event into the next year, on every race of it', async () => {
    const user = await open('kopija=710')

    expect(starts()).toEqual(['9.00', '9.00', '11.15', '9.00', '9.00'])

    await save(user)
    await screen.findByRole('status', { name: 'Sačuvano' })

    expect(sent.map((one) => [one.what, one.body.startTime, one.body.cutoffSeconds])).toEqual([
      ['POST /api/events', '', undefined],
      ['POST /api/races', '09:00', 21600],
      ['POST /api/races', '09:00', 0],
      ['POST /api/races', '11:15', 0],
      ['POST /api/races', '09:00', 0],
      ['POST /api/races', '09:00', 0],
    ])
  })

  describe('and the hour of a training', () => {
    const its = () => screen.getByRole<HTMLInputElement>('textbox', { name: /^Start/ })

    it('is written on the event, once', async () => {
      const user = await open('izmena=720')

      expect(its().value).toBe('18.30')

      await type(user, its(), '9')
      await save(user)
      await screen.findByRole('status', { name: 'Sačuvano' })

      expect(sent.map((one) => [one.what, one.body.startTime])).toEqual([['PUT /api/events/720', '09:00']])
    })

    it('goes with its copy, and is refused where it is no hour', async () => {
      const user = await open('kopija=720')

      expect(its().value).toBe('18.30')

      await type(user, its(), 'uveče')
      await save(user)
      expect(its()).toHaveAccessibleDescription('Upiši sat, na primer 9.00.')
      expect(sent).toEqual([])

      await type(user, its(), '18.30')
      await save(user)
      await screen.findByRole('status', { name: 'Sačuvano' })
      expect(sent.map((one) => [one.what, one.body.startTime])).toEqual([['POST /api/events', '18:30']])
    })

    it('leaves with an empty text where the training was made a race', async () => {
      const user = await open('izmena=720')

      await user.selectOptions(screen.getByLabelText(/^Vrsta događaja/), 'race')
      await user.click(screen.getByRole('button', { name: 'Nova trka' }))
      await user.type(must(screen.getAllByLabelText(/^Dužina/).at(-1), 'the length'), '10')
      await save(user)
      await screen.findByRole('status', { name: 'Sačuvano' })

      expect(sent[0]?.body.startTime).toBe('')
    })
  })
})
