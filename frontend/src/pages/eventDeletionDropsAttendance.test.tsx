import { configure, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { clearResourceCache, loadResource } from '../data/client'
import type { BtlEvent, Race } from '../data/types'
import { must } from '../test/at'
import { formatNumericDate } from '../i18n/format'
import { renderAt } from '../test/render'
import { showTheEvent } from '../test/theScreenOfEvents'
import { sayYes, theSheet } from '../test/deleteSheet'
import { sayYesToTheSave } from '../test/saveSheet'
import { did, serverThat } from '../test/serverAnswers'
import { SLOW } from '../test/slow'
import { THE_DAY_THE_SUITE_IS_READ_AS } from '../test/theDay'
import { setupUser } from '../test/user'
import { WHAT_AN_EVENT_TAKES_WITH_IT } from './whatAnEventTakesWithIt'

/* Every wait is given half of what a case is given, so a mutation fails on its assertion and not on the
   clock of the case (`btl/CLAUDE.md`, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })

/**
 * DELETING AN EVENT OR A RACE DROPS WHAT MEMBERS SAID THEY ARE GOING TO (PENDING, PR 893, „Brisanje trke ili
 * događaja ne baca keš `attendance`").
 *
 * <p>`attending_race_fk` cascades (V119), so the database forgets every announcement of a race the moment the
 * race goes; the portal kept the answer it had fetched. <b>Three places delete and each is its own case</b>,
 * because the list they share (`whatAnEventTakesWithIt.ts`) is one fact and the three CALLS of it are three:
 * a mutation that takes `attendance` out of the list falls all three, one that puts a place back on its own
 * names falls only that place.
 *
 * <p>The axis is the cache itself, both states: read before the press (the answer is held, and a press that
 * drops nothing leaves it), and read again after it (the server is asked once more). Measured as a GET of
 * `/api/attendance` that happens AFTER the write, which is the only order that says anything.
 */

const THE_LIST = '/sr/administracija/dogadjaji'

let server: ReturnType<typeof serverThat> | null = null

beforeEach(() => {
  clearResourceCache()
})

afterEach(() => {
  server?.stop()
  server = null
  clearResourceCache()
})

function attendanceReads(): number {
  return must(server, 'a server that is listening').asked.filter(
    (one) => one.path === '/api/attendance' && (one.init?.method ?? 'GET') === 'GET',
  ).length
}

/** Reads it the way a screen does, after the press, and says whether the SERVER was asked for it. */
async function askedAgainAfter(held: number): Promise<boolean> {
  await loadResource('attendance')

  return attendanceReads() > held
}

describe('the names a deletion drops', () => {
  it('hold the announcements beside the event, its races and its results', () => {
    expect([...WHAT_AN_EVENT_TAKES_WITH_IT].sort()).toEqual(['attendance', 'events', 'races', 'results'])
  })
})

describe('what members said they are going to, after a deletion', () => {
  it('is read off the server again when the list of events deletes an event', async () => {
    server = serverThat((_path, init) => (init?.method === 'DELETE' ? did() : null))

    const user = setupUser()

    renderAt(THE_LIST, 'superadmin', null, undefined, THE_DAY_THE_SUITE_IS_READ_AS)

    const events = await loadResource<BtlEvent[]>('events')
    const one = must(
      events.filter((each) => each.date >= THE_DAY_THE_SUITE_IS_READ_AS).sort((a, b) => a.date.localeCompare(b.date))[0],
      'the first event of the list',
    )

    await loadResource('attendance')

    const held = attendanceReads()
    /* From the column „Akcije” of the screen „Događaji”, which since its phase 4 is the list of events of administration. */
    const row = must((await showTheEvent(user, one.name, formatNumericDate(one.date))).closest('tr'), 'the row of the event')

    await user.click(within(row).getByRole('button', { name: `Obriši događaj ${one.name}` }))
    await user.click(within(await theSheet('Obriši događaj?')).getByRole('button', { name: 'Obriši događaj' }))
    await screen.findByText(/obrisan/)

    expect(await askedAgainAfter(held), 'the announcements read before the deletion were handed out again').toBe(true)
  }, SLOW)

  it('is read off the server again when a save takes a race off the table', async () => {
    const races = await loadResource<Race[]>('races')
    const events = await loadResource<BtlEvent[]>('events')
    const event = must(
      events.find((one) => one.kind === 'race' && races.filter((race) => race.eventId === one.id).length >= 2),
      'an event with two races or more',
    )

    server = serverThat((path, init) => {
      if (path.startsWith('/api/events/') && init?.method === 'PUT') {
        return new Response(JSON.stringify({ id: event.id, slug: event.slug }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }

      return init?.method === 'DELETE' ? did() : null
    })

    const user = setupUser()

    renderAt(`${THE_LIST}?izmena=${String(event.id)}`, 'superadmin', '000001')
    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    await loadResource('attendance')

    const held = attendanceReads()
    /* The one race this press takes away, and the event is saved beside it. */
    const last = screen.getAllByLabelText(/^Vrsta, /).length

    await user.click(screen.getByRole('button', { name: `Obriši ${String(last)}. trku` }))
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await sayYesToTheSave(user)
    await screen.findByRole('status', { name: 'Sačuvano' })

    expect(
      must(server, 'a server that is listening').asked.some((one) => one.path.startsWith('/api/races/') && one.init?.method === 'DELETE'),
      'no race was deleted, so this measures nothing',
    ).toBe(true)
    expect(await askedAgainAfter(held), 'the announcements read before the save were handed out again').toBe(true)
  }, SLOW)

  it('is read off the server again when the page of an event deletes it', async () => {
    server = serverThat((_path, init) => (init?.method === 'DELETE' ? did() : null))

    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const slug = 'maraton-maratona-2015'
    const named = must(events.find((one) => one.slug === slug), 'the event being read')

    renderAt(`/sr/kalendar/${slug}`, 'superadmin')
    await screen.findByRole('heading', { level: 1 })
    await loadResource('attendance')

    const held = attendanceReads()

    await user.click(screen.getByRole('button', { name: `Obriši: ${named.name}` }))
    await sayYes(user, 'Obriši događaj?')
    await screen.findByRole('heading', { level: 1 })
    await screen.findByText('Događaj je obrisan, sa svojim trkama i rezultatima.')

    expect(await askedAgainAfter(held), 'the announcements read before the deletion were handed out again').toBe(true)
  }, SLOW)
})
