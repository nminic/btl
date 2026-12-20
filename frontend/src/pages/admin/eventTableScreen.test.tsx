import { configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../../data/client'
import type { BtlEvent, Race, Result } from '../../data/types'
import { inputElement, must } from '../../test/at'
import { formatNumber } from '../../i18n/format'
import { moderatorWith, renderAt } from '../../test/render'
import { did, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import servedEvents from '../../test/mock/events.json'
import servedRaces from '../../test/mock/races.json'
import servedResults from '../../test/mock/results.json'

/**
 * THE SCREEN „DOGAĐAJI”, PHASE 1 (the plan of 20.12.2026, „Faza 1: ekran i unos”), read the way the superadmin reads it,
 * over the served sample. Every count is worked out here from the sample's own files and compared whole, so a count made
 * from somewhere else (another event's races, every race) is a count this file sees.
 */

const ADDRESS = '/sr/administracija/dogadjaji-pregled'

/* EVERY WAIT OF THIS FILE HAS HALF THE CLOCK OF A CASE (the shape of `saveWhileSaving.test.tsx`, `btl/CLAUDE.md`
   section 25), so a wait that does not come true fails on its own assertion and never on the clock of the case: a series
   of mutations reads a failure on the clock as „not measured”. Held by the last case of this file. */
configure({ asyncUtilTimeout: SLOW / 2 })

/** The day the cases are read on: the day of the newest event of the sample, so an event of „today” exists. */
const TODAY = '2026-07-11'

const EVENTS: BtlEvent[] = servedEvents.map((one) => ({ ...one, kind: one.kind === 'unscored' ? 'unscored' : one.kind === 'race' ? 'race' : one.kind === 'training' ? 'training' : 'gathering' }))
const RACES: Pick<Race, 'id' | 'eventId' | 'name'>[] = servedRaces
const RESULTS: Pick<Result, 'id' | 'raceId' | 'memberNumber' | 'seconds'>[] = servedResults

/** The event of today, which is the first row of „Prošli”. */
const OF_TODAY = must(EVENTS.find((one) => one.date === TODAY), 'an event of the day the cases are read on')
const ITS_RACE = must(RACES.find((one) => one.eventId === OF_TODAY.id), 'the race of that event')

/** An event of several races with results at more than one of them. */
const SEVERAL = must(
  EVENTS.find((event) => {
    const mine = RACES.filter((race) => race.eventId === event.id)

    return mine.length >= 2 && mine.filter((race) => RESULTS.some((one) => one.raceId === race.id)).length >= 2
  }),
  'an event of several races',
)

function racesOf(event: BtlEvent) {
  return RACES.filter((race) => race.eventId === event.id)
}

function resultsOf(event: BtlEvent) {
  const mine = new Set(racesOf(event).map((race) => race.id))

  return RESULTS.filter((one) => mine.has(one.raceId))
}

function rowOf(name: string): HTMLElement {
  return must(screen.getByRole('button', { name: `Podaci događaja: ${name}` }).closest('tr'), `the row of ${name}`)
}

function writes(asked: Asked[]): Asked[] {
  return asked.filter((one) => (one.init?.method ?? 'GET') !== 'GET')
}

function bodyOf(one: Asked | undefined): unknown {
  return JSON.parse(String(one?.init?.body ?? 'null'))
}

async function opened(path = ADDRESS) {
  const drawn = renderAt(path, 'superadmin', null, undefined, TODAY)

  await screen.findByRole('treegrid', { name: 'Događaji (administracija)' })

  return drawn
}

beforeEach(() => {
  clearResourceCache()
})

describe('the list', () => {
  it('opens on Prošli, the newest first and today among them, fifty to a page, with no training and no gathering', async () => {
    await opened()

    const past = EVENTS.filter((one) => (one.kind === 'race' || one.kind === 'unscored') && one.date <= TODAY)
    const names = screen.getAllByRole('button', { name: /^Podaci događaja: / }).map((one) => one.textContent)

    expect(screen.getByRole('combobox', { name: 'Period' })).toHaveValue('past')
    expect(names).toHaveLength(50)
    expect(names[0]).toBe(OF_TODAY.name)
    /* The day of each row, read off the column, never rises down the page. */
    const days = screen.getAllByRole('row').slice(1).map((row) => row.querySelector('td')?.textContent ?? '')

    expect(days.map((day) => day.split('.').reverse().join(''))).toEqual(
      [...days.map((day) => day.split('.').reverse().join(''))].sort().reverse(),
    )
    expect(screen.getByText(`Prikazano 1 do 50 od ${formatNumber(past.length, 'sr')}`)).toBeInTheDocument()
    for (const other of EVENTS.filter((one) => one.kind === 'training' || one.kind === 'gathering')) {
      expect(screen.queryByRole('button', { name: `Podaci događaja: ${other.name}` }), other.name).toBeNull()
    }
  }, SLOW)

  it('shows Predstojeći from the nearest, and never the past beside it', async () => {
    const user = setupUser()

    await opened()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Period' }), 'upcoming')

    const ahead = EVENTS.filter((one) => (one.kind === 'race' || one.kind === 'unscored') && one.date > TODAY).sort(
      (left, right) => left.date.localeCompare(right.date) || left.name.localeCompare(right.name) || left.id - right.id,
    )

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /^Podaci događaja: / })[0]).toHaveTextContent(must(ahead[0], 'the nearest').name)
    })
    expect(screen.queryByRole('button', { name: `Podaci događaja: ${OF_TODAY.name}` })).toBeNull()
  }, SLOW)

  it('narrows to a year, and the address keeps the choice', async () => {
    const user = setupUser()
    const { router } = await opened()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Godina' }), '2014')

    await waitFor(() => {
      expect(router.state.location.search).toBe('?godina=2014')
    })

    const of2014 = EVENTS.filter((one) => one.kind !== 'training' && one.kind !== 'gathering' && one.date.startsWith('2014'))

    expect(screen.getAllByRole('button', { name: /^Podaci događaja: / })).toHaveLength(Math.min(50, of2014.length))
    for (const row of screen.getAllByRole('row').slice(1)) {
      expect(row.textContent).toContain('2014.')
    }
  }, SLOW)

  it('counts the races of an event and only the results at them', async () => {
    const user = setupUser()

    await opened(`${ADDRESS}?godina=${SEVERAL.date.slice(0, 4)}`)
    await user.type(screen.getByRole('searchbox', { name: 'Događaj, mesto ili član' }), SEVERAL.name)

    const row = await waitFor(() => rowOf(SEVERAL.name))
    const races = racesOf(SEVERAL).length
    const results = resultsOf(SEVERAL).length

    await waitFor(() => {
      expect(row).toHaveTextContent(new RegExp(`${String(races)} trk[ae] · ${String(results)} rezultat`))
    })

    await user.click(within(row).getByRole('button', { name: `Raširi: ${SEVERAL.name}` }))

    /* Each race says the results at it: the counts of the rows, against the counts of the files, compared whole (two
       races of one event may carry one name, so they are compared as a set of counts and not by name). */
    const drawn = [...document.querySelectorAll('.event-table__row--race .event-table__count')].map((one) => one.textContent)
    const counted = racesOf(SEVERAL).map((race) => {
      const its = RESULTS.filter((one) => one.raceId === race.id).length

      return `${String(its)} ${its === 1 ? 'rezultat' : 'rezultata'}`
    })

    expect(drawn.toSorted()).toEqual(counted.toSorted())

    /* Every result of the event is a row of the third level, each one line under its race. */
    expect(screen.getAllByRole('button', { name: /izmeni rezultat:/ })).toHaveLength(results)
  }, SLOW)

  it('finds a member by his number on the events he ran, unfolded to his races', async () => {
    const user = setupUser()
    const mine = RESULTS.filter((one) => one.memberNumber === '000001')
    const hisEvents = new Set(mine.map((one) => must(RACES.find((race) => race.id === one.raceId), 'his race').eventId))

    await opened()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Godina' }), '2017')
    await user.type(screen.getByRole('searchbox', { name: 'Događaj, mesto ili član' }), '000001')

    const in2017 = EVENTS.filter((one) => hisEvents.has(one.id) && one.date.startsWith('2017') && one.date <= TODAY)

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /^Podaci događaja: / })).toHaveLength(in2017.length)
    })
    /* Unfolded without a press, and his rows among them. */
    expect(screen.getAllByRole('link', { name: 'Vladan Đurišić' }).length).toBeGreaterThanOrEqual(in2017.length)
  }, SLOW)

  it('says where a search finds something when it finds nothing here, and goes there', async () => {
    const user = setupUser()
    /* An event ahead whose name no event behind holds, so the search finds it on one side only. */
    /* An event behind whose name no event ahead holds, so the search finds it on one side only. */
    const behind = must(
      EVENTS.find(
        (one) =>
          one.kind === 'race' &&
          one.date <= TODAY &&
          !EVENTS.some((other) => other.date > TODAY && other.name.toLowerCase().includes(one.name.toLowerCase())),
      ),
      'an event behind with a name of its own',
    )

    await opened(`${ADDRESS}?period=predstojeci`)
    await user.type(screen.getByRole('searchbox', { name: 'Događaj, mesto ili član' }), behind.name)

    expect(await screen.findByText(`U Predstojećim nema pogotka za "${behind.name}".`, { exact: false })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^U Prošlim ima / }))
    expect(await screen.findByRole('button', { name: `Podaci događaja: ${behind.name}` })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Period' })).toHaveValue('past')
  }, SLOW)

  it('counts the published comments of an event and of no other, and says when there are none', async () => {
    /* Two events of one name in two seasons, one with a comment and one without, and an event of six comments beside
       an event of one: a count of the name, or of every comment, is a count this case sees. */
    await opened(`${ADDRESS}?godina=2010`)

    expect(rowOf('Fruškogorski maraton')).toHaveTextContent('Komentari 6')
    /* (Two editions of „Šidski novogodišnji maraton” carry one comment each, held below.) */
    expect(rowOf('Ironman 70.3 - St Polten')).toHaveTextContent('Komentari 1')

    const without = must(
      screen.getAllByRole('button', { name: /^Podaci događaja: / }).find((one) => !['Fruškogorski maraton', 'Ironman 70.3 - St Polten'].includes(one.textContent ?? '')),
      'an event of 2010 with no comment',
    )

    expect(must(without.closest('tr'), 'its row')).toHaveTextContent('bez komentara')
  }, SLOW)

  it('counts the comments of an edition and not of every edition of its name', async () => {
    /* „Šidski novogodišnji maraton” of 2024 and of 2027 carry one comment each: a count of the name says 2. */
    await opened(`${ADDRESS}?godina=2024`)

    expect(rowOf('Šidski novogodišnji maraton')).toHaveTextContent('Komentari 1')
  }, SLOW)

  it('counts the results through the races of an event and not through the address a result carries', async () => {
    /* Every result is served naming an address no event has, so a count of the address is nought and a count of the
       races is the count (the shape of `adminEntities.test.tsx`, „counts the results through the races”). */
    const server = serverThat((path) =>
      path === '/api/results'
        ? new Response(JSON.stringify(servedResults.map((one) => ({ ...one, eventSlug: 'nowhere' }))), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        : null,
    )

    await opened()

    await waitFor(() => {
      expect(rowOf(OF_TODAY.name)).toHaveTextContent(`1 trka · ${String(resultsOf(OF_TODAY).length)} rezultat`)
    })
    expect(resultsOf(OF_TODAY).length).toBeGreaterThan(0)
    server.stop()
  }, SLOW)

  it('is the superadmin\'s alone while its phases are built', async () => {
    const { router } = renderAt(ADDRESS, 'moderator', null, moderatorWith(['entity:events', 'queue:results']), TODAY)

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr')
    })
  }, SLOW)
})

describe('a result entered in the row', () => {
  /** Opens the row under the race of today's event, and gives back what the server was asked. */
  async function entering(answer: (path: string, init: RequestInit | undefined) => Response | null = () => did()) {
    const server = serverThat((path, init) => ((init?.method ?? 'GET') === 'GET' ? null : answer(path, init)))
    const user = setupUser()

    await opened()
    await user.click(within(rowOf(OF_TODAY.name)).getByRole('button', { name: `Raširi: ${OF_TODAY.name}` }))
    await user.click(await screen.findByRole('button', { name: `+ Rezultat: ${ITS_RACE.name}` }))

    const member = await screen.findByRole('combobox', { name: `Član, ${ITS_RACE.name}` })

    await waitFor(() => {
      expect(member).toHaveFocus()
    })

    return { server, user, member }
  }

  it('chooses with Enter in the open list, refuses 14:05 with the example, and saves 0:14:05 once', async () => {
    const { server, user, member } = await entering()

    await user.type(member, '000003')
    /* Enter on the highlighted member only chooses him: nothing is sent and the time is not reached yet. */
    await user.keyboard('{ArrowDown}{Enter}')
    expect(writes(server.asked)).toEqual([])
    expect(inputElement(member).value).toContain('000003')

    await user.keyboard('{Enter}')

    const clock = screen.getByRole('textbox', { name: 'Vreme (h:mm:ss)' })

    expect(clock).toHaveFocus()
    await user.type(clock, '14:05{Enter}')
    expect(await screen.findByText(/Vreme se upisuje sa sva tri dela, h:mm:ss, na primer 0:14:05/)).toBeInTheDocument()
    expect(writes(server.asked)).toEqual([])
    /* What was typed stays, to be put right. */
    expect(clock).toHaveValue('14:05')

    await user.clear(clock)
    await user.type(clock, '0:14:05')
    await user.keyboard('{Enter}{Enter}')

    await waitFor(() => {
      expect(writes(server.asked)).toHaveLength(1)
    })
    expect(writes(server.asked)[0]?.path).toBe(`/api/races/${String(ITS_RACE.id)}/results`)
    expect(bodyOf(writes(server.asked)[0])).toEqual({
      rows: [{ memberNumber: '000003', distanceKm: null, ascentM: null, descentM: null, seconds: 845 }],
    })
    expect(await screen.findByText(/^Rezultat je sačuvan: .*000003, .*, 0:14:05\.$/)).toBeInTheDocument()
    /* And a new empty row for the next member, the cursor in it. */
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: `Član, ${ITS_RACE.name}` })).toHaveValue('')
    })
    expect(screen.getByRole('combobox', { name: `Član, ${ITS_RACE.name}` })).toHaveFocus()
    server.stop()
  }, SLOW)

  it('forgets the member once his name is typed over, so Enter asks for a member again', async () => {
    const { server, user, member } = await entering()

    await user.type(member, '000003')
    await user.keyboard('{ArrowDown}{Enter}')
    await user.type(member, 'x')
    await user.click(screen.getByRole('textbox', { name: 'Vreme (h:mm:ss)' }))
    await user.keyboard('0:14:05{Enter}')

    expect(await screen.findByText('Izaberi člana sa spiska.')).toBeInTheDocument()
    expect(writes(server.asked)).toEqual([])
    server.stop()
  }, SLOW)

  it('closes the list with the first Escape and leaves the row with the second', async () => {
    const { server, user, member } = await entering()

    await user.type(member, '0000')
    expect(member).toHaveAttribute('aria-expanded', 'true')
    await user.keyboard('{Escape}')
    expect(member).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('combobox', { name: `Član, ${ITS_RACE.name}` })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('combobox', { name: `Član, ${ITS_RACE.name}` })).toBeNull()
    server.stop()
  }, SLOW)

  it('says a refusal under the row and keeps what was typed', async () => {
    const { server, user, member } = await entering(() => refused('hisSubmissionWaits', 409))

    await user.type(member, '000003')
    await user.keyboard('{ArrowDown}{Enter}{Enter}')
    await user.keyboard('0:14:05{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent(/prijav/i)
    expect(screen.getByRole('textbox', { name: 'Vreme (h:mm:ss)' })).toHaveValue('0:14:05')
    expect(inputElement(member).value).toContain('000003')
    server.stop()
  }, SLOW)
})

describe('a result changed and deleted in its row', () => {
  it('changes the time in place over the route of the event page, and Escape gives the row back', async () => {
    const server = serverThat((_, init) => ((init?.method ?? 'GET') === 'GET' ? null : did()))
    const user = setupUser()
    const his = must(RESULTS.find((one) => one.raceId === ITS_RACE.id), 'the result of the race')

    await opened()
    await user.click(within(rowOf(OF_TODAY.name)).getByRole('button', { name: `Raširi: ${OF_TODAY.name}` }))
    await user.click(await screen.findByRole('button', { name: /izmeni rezultat:/ }))

    const clock = screen.getByRole('textbox', { name: 'Vreme (h:mm:ss)' })

    expect(clock).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: 'Vreme (h:mm:ss)' })).toBeNull()

    await user.click(screen.getByRole('button', { name: /izmeni rezultat:/ }))
    await user.clear(screen.getByRole('textbox', { name: 'Vreme (h:mm:ss)' }))
    await user.type(screen.getByRole('textbox', { name: 'Vreme (h:mm:ss)' }), '1:02:03{Enter}')

    await waitFor(() => {
      expect(writes(server.asked)).toHaveLength(1)
    })
    expect(writes(server.asked)[0]?.path).toBe(`/api/races/${String(ITS_RACE.id)}/results/${String(his.id)}`)
    expect(writes(server.asked)[0]?.init?.method).toBe('PUT')
    expect(bodyOf(writes(server.asked)[0])).toEqual({ distanceKm: null, ascentM: null, descentM: null, seconds: 3723 })
    server.stop()
  }, SLOW)

  it('deletes a result, a race and an event each after a question, over the routes of today', async () => {
    const server = serverThat((_, init) => ((init?.method ?? 'GET') === 'GET' ? null : did()))
    const user = setupUser()
    const his = must(RESULTS.find((one) => one.raceId === ITS_RACE.id), 'the result of the race')

    await opened()
    await user.click(within(rowOf(OF_TODAY.name)).getByRole('button', { name: `Raširi: ${OF_TODAY.name}` }))

    await user.click(await screen.findByRole('button', { name: /^Obriši rezultat / }))
    let sheet = await screen.findByRole('dialog', { name: 'Obriši rezultat?' })

    await user.click(within(sheet).getByRole('button', { name: 'Obriši rezultat' }))
    await waitFor(() => {
      expect(writes(server.asked).map((one) => `${String(one.init?.method)} ${one.path}`)).toEqual([
        `DELETE /api/races/${String(ITS_RACE.id)}/results/${String(his.id)}`,
      ])
    })

    await user.click(screen.getByRole('button', { name: `Obriši trku ${ITS_RACE.name}` }))
    sheet = await screen.findByRole('dialog', { name: 'Obriši trku?' })
    await user.click(within(sheet).getByRole('button', { name: 'Obriši trku' }))
    await waitFor(() => {
      expect(writes(server.asked).at(-1)?.path).toBe(`/api/races/${String(ITS_RACE.id)}`)
    })

    await user.click(screen.getByRole('button', { name: `Obriši događaj ${OF_TODAY.name}` }))
    sheet = await screen.findByRole('dialog', { name: 'Obriši događaj?' })
    expect(sheet).toHaveTextContent('Ovo ne može da se vrati.')
    await user.click(within(sheet).getByRole('button', { name: 'Obriši događaj' }))
    await waitFor(() => {
      expect(writes(server.asked).at(-1)?.path).toBe(`/api/events/${String(OF_TODAY.id)}`)
    })
    expect(writes(server.asked).map((one) => one.init?.method)).toEqual(['DELETE', 'DELETE', 'DELETE'])
    server.stop()
  }, SLOW)
})

describe('the window „Podaci događaja”', () => {
  it('opens the form of THIS event over the table, and closing it gives the list back its choice', async () => {
    const user = setupUser()
    const { router } = await opened(`${ADDRESS}?godina=2026`)

    await user.click(rowOf(OF_TODAY.name).querySelector('.event-table__open') ?? document.body)

    const sheet = await screen.findByRole('dialog', { name: `Podaci događaja: ${OF_TODAY.name}` })

    expect(router.state.location.search).toBe(`?izmena=${String(OF_TODAY.id)}`)
    expect(await within(sheet).findByRole('heading', { name: 'Izmena događaja' })).toBeInTheDocument()
    expect(within(sheet).getAllByLabelText(/^Naziv događaja/)[0]).toHaveValue(OF_TODAY.name)
    /* The table stands behind it. */
    expect(screen.getByRole('treegrid', { name: 'Događaji (administracija)' })).toBeInTheDocument()

    await user.click(within(sheet).getByRole('button', { name: 'Nazad na spisak' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    await waitFor(() => {
      expect(router.state.location.search).toBe('?godina=2026')
    })
  }, SLOW)

  it('opens a copy from the column Akcije and an empty form from „Novi događaj”', async () => {
    const user = setupUser()
    const { router } = await opened()

    await user.click(screen.getByRole('button', { name: `Kopiraj događaj ${OF_TODAY.name}` }))
    expect(await screen.findByRole('dialog', { name: `Kopija događaja: ${OF_TODAY.name}` })).toBeInTheDocument()
    expect(router.state.location.search).toBe(`?kopija=${String(OF_TODAY.id)}`)
    await user.click(screen.getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    await user.click(screen.getByRole('button', { name: 'Novi događaj' }))
    expect(await screen.findByRole('dialog', { name: 'Novi događaj' })).toBeInTheDocument()
    expect(router.state.location.search).toBe('?nov=')
  }, SLOW)

  it('is where the calendar sends the superadmin, on the day pressed', async () => {
    renderAt(`${ADDRESS}?nov=2027-05-08`, 'superadmin', null, undefined, TODAY)

    const sheet = await screen.findByRole('dialog', { name: 'Novi događaj' })

    expect(await within(sheet).findByRole('textbox', { name: 'Datum' })).toHaveValue('08/05/2027')
  }, SLOW)
})

describe('a read that failed', () => {
  it('says that the results were not loaded, and the count says so instead of nought', async () => {
    const server = serverThat((path) => (path === '/api/results' ? new Response('', { status: 500 }) : null))

    await opened()

    expect(await screen.findByRole('alert')).toHaveTextContent('Deo podataka nije učitan')
    expect(rowOf(OF_TODAY.name)).toHaveTextContent('nije učitano')
    expect(rowOf(OF_TODAY.name)).not.toHaveTextContent('0 rezultat')
    server.stop()
  }, SLOW)
})

describe('the clock of a wait', () => {
  it('is half the clock of a case, so a wait that does not come true is told by its assertion', () => {
    expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
  })
})
