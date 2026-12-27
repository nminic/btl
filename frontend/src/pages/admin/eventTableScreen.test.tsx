import { act, configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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

const ADDRESS = '/sr/administracija/dogadjaji'

/* EVERY WAIT OF THIS FILE HAS HALF THE CLOCK OF A CASE (the shape of `saveWhileSaving.test.tsx`, `btl/CLAUDE.md`
   section 25), so a wait that does not come true fails on its own assertion and never on the clock of the case: a series
   of mutations reads a failure on the clock as „not measured”. Held by the case „the clock of a wait”. */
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

/* EVERY SERVER A CASE PUT IN PLACE IS TAKEN AWAY AFTER IT, the last first, whether the case passed or not: a case that
   fails before its own `stop` must not hand its answers to the next case. */
const servers: (() => void)[] = []

function serving(answers: Parameters<typeof serverThat>[0]) {
  const server = serverThat(answers)

  servers.push(server.stop)

  return server
}

afterEach(() => {
  for (const stop of servers.splice(0).reverse()) {
    stop()
  }
})

/* PHASE 1 IS READ WITH NOTHING WAITING: since phase 2 the screen opens on „Zahteva akciju” when something waits (the
   plan: „Ekran se otvara na „Zahteva akciju” kad nešto čeka, inače na „Događaji”, „Prošli””), and the sample holds four
   comments waiting on events of the screen. What waits is read in `eventTableWork.test.tsx`. */
beforeEach(() => {
  serving((path) =>
    path === '/api/verification'
      ? new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })
      : null,
  )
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

  it('counts the comments of an edition and of the editions it was copied from, and of no other event', async () => {
    /* „Šidski novogodišnji maraton” of 2024 (id 1060) and its copy of 2027 (id 1120, `copiedFrom` 1060) carry one
       comment each, and the comments of other events stand beside them: the 2024 edition has nothing before it and
       counts its own one, the 2027 edition counts its own and the edition it came from, which is what a member sees on
       its page (owner, 20.12.2026). The same name without the chain would be 2 for both, and only the own event 1. */
    await opened(`${ADDRESS}?godina=2024`)

    expect(rowOf('Šidski novogodišnji maraton')).toHaveTextContent('Komentari 1')

  }, SLOW)

  it('counts the comments of the edition a copy came from with its own', async () => {
    await opened(`${ADDRESS}?period=predstojeci&godina=2027`)

    expect(rowOf('Šidski novogodišnji maraton')).toHaveTextContent('Komentari 2')
  }, SLOW)

  it('counts the results through the races of an event and not through the address a result carries', async () => {
    /* Every result is served naming an address no event has, so a count of the address is nought and a count of the
       races is the count (the shape of `adminEntities.test.tsx`, „counts the results through the races”). */
    const server = serving((path) =>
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

  it('is opened by the box of the events, and by no box of another section', async () => {
    const his = renderAt(ADDRESS, 'moderator', null, moderatorWith(['entity:events']), TODAY)

    await screen.findByRole('treegrid', { name: 'Događaji (administracija)' })
    expect(his.router.state.location.pathname).toBe(ADDRESS)
    his.unmount()

    const another = renderAt(ADDRESS, 'moderator', null, moderatorWith(['entity:teams']), TODAY)

    await waitFor(() => {
      expect(another.router.state.location.pathname).toBe('/sr')
    })
  }, SLOW)
})

describe('a result entered in the row', () => {
  /** Opens the row under the race of today's event, and gives back what the server was asked. */
  async function entering(answer: (path: string, init: RequestInit | undefined) => Response | null = () => did()) {
    const server = serving((path, init) => ((init?.method ?? 'GET') === 'GET' ? null : answer(path, init)))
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

  it('chooses with Enter in the open list, refuses a time of nought, and saves 0:14:05 once, from three boxes Tab walks through', async () => {
    const { server, user, member } = await entering()

    await user.type(member, '000003')
    /* Enter on the highlighted member only chooses him: nothing is sent and the time is not reached yet. */
    await user.keyboard('{ArrowDown}{Enter}')
    expect(writes(server.asked)).toEqual([])
    expect(inputElement(member).value).toContain('000003')

    await user.keyboard('{Enter}')

    const hours = screen.getByRole('textbox', { name: 'Sati' })
    const minutes = screen.getByRole('textbox', { name: 'Minuti' })
    const seconds = screen.getByRole('textbox', { name: 'Sekunde' })

    /* One frame around the three, and nothing else in it (owner, 27.12.2026: „dobija isti izgled"). */
    expect([...must(hours.closest('.timeparts'), 'the frame').querySelectorAll('input, button')]).toEqual([hours, minutes, seconds])
    expect(hours).toHaveFocus()
    /* Tab walks hours, minutes, seconds, in that order, and the last box saves with Enter. */
    await user.keyboard('0{Tab}0')
    expect(minutes).toHaveFocus()
    await user.keyboard('{Tab}0')
    expect(seconds).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(await screen.findByText('Upiši sve tražene vrednosti.')).toBeInTheDocument()
    expect(writes(server.asked)).toEqual([])
    /* A time of nought: the cursor goes to the first box of the clock (review of PR 994, S2 and N4). */
    expect(hours).toHaveFocus()
    /* What was typed stays, to be put right. */
    expect(hours).toHaveValue('0')

    await user.clear(minutes)
    await user.type(minutes, '14')
    await user.clear(seconds)
    await user.type(seconds, '05')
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

  /* Where the whole row is marked, the cursor goes to the box that lacks its value and not to the first marked one
     (review of PR 994, second round). */
  it('puts the cursor on the box of the time that reads as no number', async () => {
    const { server, user, member } = await entering()

    await user.type(member, '000003')
    await user.keyboard('{ArrowDown}{Enter}{Enter}1{Tab}0{Tab}abc')
    await user.click(screen.getByRole('textbox', { name: 'Sati' }))
    await user.keyboard('{Enter}')

    expect(await screen.findByText('Upiši sve tražene vrednosti.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Sati' })).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('textbox', { name: 'Sekunde' })).toHaveFocus()
    expect(writes(server.asked)).toEqual([])
    server.stop()
  }, SLOW)

  it('refuses 75 minutes, naming the box and marking it alone, and sends nothing', async () => {
    const { server, user, member } = await entering()

    await user.type(member, '000003')
    await user.keyboard('{ArrowDown}{Enter}{Enter}1{Tab}75{Tab}0{Enter}')

    const said = 'Minuti: Najveća dozvoljena vrednost je 59.'

    expect(await screen.findByText(said)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Minuti' })).toHaveAccessibleDescription(said)
    expect(screen.getByRole('textbox', { name: 'Minuti' })).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('textbox', { name: 'Sati' })).toHaveAttribute('aria-invalid', 'false')
    expect(screen.getByRole('textbox', { name: 'Sati' })).not.toHaveAccessibleDescription()
    /* Enter was pressed in the seconds: the cursor goes to the box the sentence is about, and the member, who is not
       what is wrong, is not described by it (review of PR 994, S2 and N1). */
    expect(screen.getByRole('textbox', { name: 'Minuti' })).toHaveFocus()
    expect(member).not.toHaveAccessibleDescription()
    expect(writes(server.asked)).toEqual([])

    /* The same after a press on the button. */
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    expect(screen.getByRole('textbox', { name: 'Minuti' })).toHaveFocus()

    /* A NAME TYPED OVER THE MEMBER, AND ENTER: the sentence is the member's and leaves every box of the time, the one
       that was wrong before among them (review of PR 994, N2). */
    await user.type(member, 'x')
    await user.keyboard('{Enter}')
    const asked = 'Izaberi člana sa spiska.'

    expect(await screen.findByText(asked)).toBeInTheDocument()
    expect(member).toHaveAccessibleDescription(asked)
    expect(member).toHaveAttribute('aria-invalid', 'true')

    for (const name of ['Sati', 'Minuti', 'Sekunde']) {
      expect(screen.getByRole('textbox', { name })).not.toHaveAccessibleDescription()
      expect(screen.getByRole('textbox', { name })).toHaveAttribute('aria-invalid', 'false')
    }

    /* And from the button, which is not where the member is chosen: the cursor goes to him. */
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    expect(member).toHaveFocus()
    expect(screen.getByRole('textbox', { name: 'Minuti' })).not.toHaveAccessibleDescription()
    expect(writes(server.asked)).toEqual([])
    server.stop()
  }, SLOW)

  /* A refusal of the server is about the whole row, whatever box the screen's own sentence was about before it (review
     of PR 994, N3). */
  it('marks the whole row for a refusal of the server that follows a fault of one box', async () => {
    const { server, user, member } = await entering(() => refused('hisSubmissionWaits', 409))

    await user.type(member, '000003')
    await user.keyboard('{ArrowDown}{Enter}{Enter}0{Tab}75{Tab}05{Enter}')
    expect(await screen.findByText('Minuti: Najveća dozvoljena vrednost je 59.')).toBeInTheDocument()

    await user.clear(screen.getByRole('textbox', { name: 'Minuti' }))
    await user.type(screen.getByRole('textbox', { name: 'Minuti' }), '14{Enter}')
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/prijav/i)
    })

    for (const name of ['Sati', 'Minuti', 'Sekunde']) {
      expect(screen.getByRole('textbox', { name })).toHaveAccessibleDescription(/prijav/i)
      expect(screen.getByRole('textbox', { name })).toHaveAttribute('aria-invalid', 'true')
    }

    expect(member).toHaveAccessibleDescription(/prijav/i)
    server.stop()
  }, SLOW)

  it('forgets the member once his name is typed over, so Enter asks for a member again', async () => {
    const { server, user, member } = await entering()

    await user.type(member, '000003')
    await user.keyboard('{ArrowDown}{Enter}')
    await user.type(member, 'x')
    await user.click(screen.getByRole('textbox', { name: 'Sati' }))
    await user.keyboard('0{Tab}14{Tab}05{Enter}')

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
    await user.keyboard('0{Tab}14{Tab}05{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent(/prijav/i)
    expect(screen.getByRole('textbox', { name: 'Sati' })).toHaveValue('0')
    expect(screen.getByRole('textbox', { name: 'Minuti' })).toHaveValue('14')
    expect(screen.getByRole('textbox', { name: 'Sekunde' })).toHaveValue('05')
    expect(inputElement(member).value).toContain('000003')
    server.stop()
  }, SLOW)
})

describe('a result changed and deleted in its row', () => {
  it('changes the time in place over the route of the event page, and Escape gives the row back', async () => {
    const server = serving((_, init) => ((init?.method ?? 'GET') === 'GET' ? null : did()))
    const user = setupUser()
    const his = must(RESULTS.find((one) => one.raceId === ITS_RACE.id), 'the result of the race')

    await opened()
    await user.click(within(rowOf(OF_TODAY.name)).getByRole('button', { name: `Raširi: ${OF_TODAY.name}` }))
    await user.click(await screen.findByRole('button', { name: /izmeni rezultat:/ }))

    expect(screen.getByRole('textbox', { name: 'Sati' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: 'Sati' })).toBeNull()

    await user.click(screen.getByRole('button', { name: /izmeni rezultat:/ }))
    await user.clear(screen.getByRole('textbox', { name: 'Sati' }))
    await user.type(screen.getByRole('textbox', { name: 'Sati' }), '1')
    await user.clear(screen.getByRole('textbox', { name: 'Minuti' }))
    await user.type(screen.getByRole('textbox', { name: 'Minuti' }), '2')
    await user.clear(screen.getByRole('textbox', { name: 'Sekunde' }))
    await user.type(screen.getByRole('textbox', { name: 'Sekunde' }), '3{Enter}')

    await waitFor(() => {
      expect(writes(server.asked)).toHaveLength(1)
    })
    expect(writes(server.asked)[0]?.path).toBe(`/api/races/${String(ITS_RACE.id)}/results/${String(his.id)}`)
    expect(writes(server.asked)[0]?.init?.method).toBe('PUT')
    expect(bodyOf(writes(server.asked)[0])).toEqual({ distanceKm: null, ascentM: null, descentM: null, seconds: 3723 })
    server.stop()
  }, SLOW)

  it('deletes a result, a race and an event each after a question, over the routes of today', async () => {
    const server = serving((_, init) => ((init?.method ?? 'GET') === 'GET' ? null : did()))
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
  it('opens a copy with the cursor in its date, and gives the focus back to the button that opened it when it is closed', async () => {
    /* The cursor in the date of a copy is the owner's (03.08.2026), and the window takes the focus to its title for every
       other form, so it is the field that asked for the cursor which keeps it (`components/Prompt.tsx`). Where the focus
       goes back to is the button that was pressed, read as the window was first drawn and not after the field took it. */
    const user = setupUser()

    await opened(`${ADDRESS}?godina=2026`)

    const copy = must(
      within(rowOf(OF_TODAY.name)).getAllByRole('button', { name: `Kopiraj događaj ${OF_TODAY.name}` })[0],
      'the copy of the event of today',
    )

    await user.click(copy)

    const sheet = await screen.findByRole('dialog', { name: `Kopija događaja: ${OF_TODAY.name}` })

    await waitFor(() => {
      expect(within(sheet).getByRole('textbox', { name: 'Datum' })).toHaveFocus()
    })

    await user.click(within(sheet).getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(
      within(rowOf(OF_TODAY.name)).getAllByRole('button', { name: `Kopiraj događaj ${OF_TODAY.name}` })[0],
    ).toHaveFocus()
  }, SLOW)

  it('opens the form of THIS event over the table, and closing it gives the list back its choice', async () => {
    const user = setupUser()
    const { router } = await opened(`${ADDRESS}?godina=2026`)

    await user.click(rowOf(OF_TODAY.name).querySelector('.event-table__open') ?? document.body)

    const sheet = await screen.findByRole('dialog', { name: `Podaci događaja: ${OF_TODAY.name}` })

    expect(router.state.location.search).toBe(`?izmena=${String(OF_TODAY.id)}`)
    expect(await within(sheet).findByRole('form', { name: 'Izmena događaja' })).toBeInTheDocument()
    /* And no way back to a list of its own, and no heading of the old screen: the window's title and its „Zatvori” are
       both (the coordinator's instruction of 21.12.2026, from the pictures taken before the old screens went). */
    expect(within(sheet).queryByRole('button', { name: 'Nazad na spisak' })).toBeNull()
    expect(within(sheet).queryByRole('heading', { name: 'Izmena događaja' })).toBeNull()
    expect(within(sheet).getAllByLabelText(/^Naziv događaja/)[0]).toHaveValue(OF_TODAY.name)
    /* The table stands behind it. */
    expect(screen.getByRole('treegrid', { name: 'Događaji (administracija)' })).toBeInTheDocument()

    await user.click(within(sheet).getByRole('button', { name: 'Zatvori' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    await waitFor(() => {
      expect(router.state.location.search).toBe('?godina=2026')
    })
  }, SLOW)

  it('gives the list its choice back when the window is left by an address that names none', async () => {
    /* The way out that is not „Zatvori”: the back of the browser, or a link of the page that names the bare screen. The
       choice the list stood on when the window opened comes back with it (`EventTable.tsx`, `beforeTheWindow`). */
    const user = setupUser()
    const { router } = await opened(`${ADDRESS}?godina=2026`)

    await user.click(rowOf(OF_TODAY.name).querySelector('.event-table__open') ?? document.body)
    await screen.findByRole('dialog', { name: `Podaci događaja: ${OF_TODAY.name}` })

    await act(async () => {
      await router.navigate(ADDRESS)
    })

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
    const server = serving((path) => (path === '/api/results' ? new Response('', { status: 500 }) : null))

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

/* A SMALL WORLD OF ITS OWN, for the kinds of race and the shapes of a result the sample does not carry: a race to a time
   limit, a free race, a race of a length, a run of nobody with a number, a run whose name only the list of members
   knows, and an event with no country. Every other address is the sample's. */
const OWN = { event: 9001, timed: 9101, free: 9102, length: 9103 }

const OWN_EVENT = { ...OF_TODAY, id: OWN.event, slug: 'palic-2026', name: 'Ultramaraton Palić', city: 'Palić', country: '', date: TODAY }

const ownRace = (id: number, name: string, kind: string, more: Record<string, unknown> = {}) => ({
  id,
  eventId: OWN.event,
  name,
  renamed: true,
  date: TODAY,
  kind,
  limitSeconds: 0,
  distanceKm: 0,
  ascentM: 0,
  descentM: 0,
  category: 'short',
  dots: [],
  ...more,
})

const ownResult = (id: number, raceId: number, memberNumber: string | null, more: Record<string, unknown> = {}) => ({
  ...must(servedResults[0], 'a served result'),
  id,
  raceId,
  memberNumber,
  eventSlug: 'palic-2026',
  runner: null,
  ...more,
})

const OWN_RACES = [
  ownRace(OWN.timed, 'Palić 24h', 'time', { limitSeconds: 86400 }),
  ownRace(OWN.free, 'Palić slobodna', 'free'),
  ownRace(OWN.length, 'Palić 10K', 'length', { distanceKm: 10, ascentM: 5, descentM: 5 }),
]

const OWN_ANSWERS: Record<string, unknown> = {
  '/api/events': [OWN_EVENT],
  '/api/races': OWN_RACES,
  '/api/results': [
    ownResult(9201, OWN.timed, '000002', { distanceKm: 168.42, points: 90 }),
    ownResult(9202, OWN.length, null, { points: 20, seconds: 3000 }),
    ownResult(9203, OWN.length, '000003', { points: 30, seconds: 2900 }),
  ],
  '/api/unscored-results': [],
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** The small world, every write answered by `write`, or 204. */
function ownWorld(write: (path: string, init: RequestInit | undefined) => Response | null = () => did()) {
  return serving((path, init) => {
    if ((init?.method ?? 'GET') !== 'GET') {
      return write(path, init)
    }

    return path in OWN_ANSWERS ? json(OWN_ANSWERS[path]) : null
  })
}

async function ownOpened() {
  const user = setupUser()

  await opened()
  await user.click(screen.getByRole('button', { name: 'Raširi: Ultramaraton Palić' }))

  return user
}

describe('the kinds of race and the shapes of a result', () => {
  it('says a timed race by its limit, a free race by its word, and the place with no country', async () => {
    const server = ownWorld()

    await ownOpened()

    expect(rowOf('Ultramaraton Palić')).toHaveTextContent('Palić')
    expect(rowOf('Ultramaraton Palić')).not.toHaveTextContent(',')
    expect(rowOf('Ultramaraton Palić')).toHaveTextContent('3 trke · 3 rezultata')
    expect(screen.getByText('vremenska · 24 h')).toBeInTheDocument()
    expect(screen.getByText('slobodna')).toBeInTheDocument()
    expect(screen.getByText('10 km · ↑5 ↓5')).toBeInTheDocument()
    /* A run on a timed race is the distance run; a run of nobody with a number is the portal's word for him; a run
       whose result names nobody is named off the list of members. */
    expect(screen.getByRole('button', { name: /^168,420 km, izmeni rezultat:/ })).toBeInTheDocument()
    expect(screen.getByText('Član lige')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Anđelija Vukotić' })).toBeInTheDocument()
    server.stop()
  }, SLOW)

  it('asks a timed race for the distance and the climb, and a free race for the time as well', async () => {
    const server = ownWorld()
    const user = await ownOpened()

    await user.click(screen.getByRole('button', { name: '+ Rezultat: Palić 24h' }))
    await user.type(screen.getByRole('combobox', { name: 'Član, Palić 24h' }), '000004')
    await user.keyboard('{ArrowDown}{Enter}{Enter}')
    await user.keyboard('{Enter}')
    expect(await screen.findByText('Upiši sve tražene vrednosti.')).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: 'Pređeno (km)' }), '142,05')
    /* A climb with a fraction would be cut to another by the server: it is refused, named. */
    await user.type(screen.getByRole('textbox', { name: 'Uspon (m)' }), '1.9')
    await user.type(screen.getByRole('textbox', { name: 'Spust (m)' }), '12')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    expect(await screen.findByText('Uspon (m): Unesi ceo broj.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Uspon (m)' })).toHaveFocus()
    expect(writes(server.asked)).toEqual([])
    await user.clear(screen.getByRole('textbox', { name: 'Spust (m)' }))
    await user.clear(screen.getByRole('textbox', { name: 'Uspon (m)' }))
    await user.type(screen.getByRole('textbox', { name: 'Uspon (m)' }), '10')
    await user.type(screen.getByRole('textbox', { name: 'Spust (m)' }), '12')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    await waitFor(() => {
      expect(writes(server.asked)).toHaveLength(1)
    })
    expect(bodyOf(writes(server.asked)[0])).toEqual({
      rows: [{ memberNumber: '000004', distanceKm: 142.05, ascentM: 10, descentM: 12, seconds: null }],
    })
    expect(await screen.findByText(/Palić 24h, 142,05 km\.$/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Odustani' }))
    expect(screen.queryByRole('combobox', { name: 'Član, Palić 24h' })).toBeNull()

    await user.click(screen.getByRole('button', { name: '+ Rezultat: Palić slobodna' }))
    expect(screen.getAllByRole('textbox').map((one) => one.getAttribute('aria-label') ?? one.closest('label')?.textContent)).toEqual(
      expect.arrayContaining(['Pređeno (km)', 'Uspon (m)', 'Spust (m)', 'Sati', 'Minuti', 'Sekunde']),
    )
    server.stop()
  }, SLOW)

  /* The climb and the descent may be left out on a race of an event that is not scored, and only there (review of PR 997,
     N1): the row of the table says so to the box, takes the empty box, and still refuses words that read as no number. */
  it.each([
    { what: 'a scored event', kind: 'race', required: 'true', sent: 0 },
    { what: 'an unscored event', kind: 'unscored', required: 'false', sent: 1 },
  ])('asks for the climb as $what does, on the row under its race', async ({ kind, required, sent }) => {
    const server = serving((path, init) => {
      if ((init?.method ?? 'GET') !== 'GET') {
        return did()
      }

      return path === '/api/events'
        ? json([{ ...OWN_EVENT, kind }])
        : path in OWN_ANSWERS
          ? json(OWN_ANSWERS[path])
          : null
    })
    const user = await ownOpened()

    await user.click(screen.getByRole('button', { name: '+ Rezultat: Palić 24h' }))
    await user.type(screen.getByRole('combobox', { name: 'Član, Palić 24h' }), '000004')
    await user.keyboard('{ArrowDown}{Enter}{Enter}')

    const climb = screen.getByRole('textbox', { name: 'Uspon (m)' })
    const descent = screen.getByRole('textbox', { name: 'Spust (m)' })

    expect(screen.getByRole('textbox', { name: 'Pređeno (km)' })).toHaveAttribute('aria-required', 'true')
    expect(climb).toHaveAttribute('aria-required', required)
    expect(descent).toHaveAttribute('aria-required', required)

    await user.type(screen.getByRole('textbox', { name: 'Pređeno (km)' }), '142,05')
    await user.type(climb, '250m')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    expect(await screen.findByText('Upiši sve tražene vrednosti.')).toBeInTheDocument()
    expect(climb).toHaveFocus()
    expect(writes(server.asked)).toEqual([])

    await user.clear(climb)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    if (sent === 0) {
      expect(screen.getByText('Upiši sve tražene vrednosti.')).toBeInTheDocument()
      expect(climb).toHaveFocus()
      expect(writes(server.asked)).toEqual([])
    } else {
      await waitFor(() => {
        expect(writes(server.asked)).toHaveLength(sent)
      })
      expect(bodyOf(writes(server.asked)[0])).toEqual({
        rows: [{ memberNumber: '000004', distanceKm: 142.05, ascentM: null, descentM: null, seconds: null }],
      })
    }

    server.stop()
  }, SLOW)

  /* The same of the row that changes a result already there (review of PR 999, N2). The results of an event that is not
     scored are served apart from the scored ones. */
  it.each([
    { what: 'a scored event', kind: 'race', sent: 0 },
    { what: 'an unscored event', kind: 'unscored', sent: 1 },
  ])('asks for the climb as $what does, on the row of a result being changed', async ({ kind, sent }) => {
    const mine = [ownResult(9201, OWN.timed, '000002', { distanceKm: 168.42, ascentM: 10, descentM: 12 })]
    const server = serving((path, init) => {
      if ((init?.method ?? 'GET') !== 'GET') {
        return did()
      }

      if (path === '/api/events') {
        return json([{ ...OWN_EVENT, kind }])
      }

      if (path === '/api/results' || path === '/api/unscored-results') {
        return json((path === '/api/unscored-results') === (kind === 'unscored') ? mine : [])
      }

      return path in OWN_ANSWERS ? json(OWN_ANSWERS[path]) : null
    })
    const user = await ownOpened()

    await user.click(screen.getByRole('button', { name: /^168,420 km, izmeni rezultat:/ }))

    const climb = screen.getByRole('textbox', { name: 'Uspon (m)' })

    await user.clear(climb)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    if (sent === 0) {
      expect(await screen.findByText('Upiši sve tražene vrednosti.')).toBeInTheDocument()
      expect(writes(server.asked)).toEqual([])
    } else {
      await waitFor(() => {
        expect(writes(server.asked)).toHaveLength(sent)
      })
      expect(bodyOf(writes(server.asked)[0])).toEqual({ distanceKm: 168.42, ascentM: null, descentM: 12, seconds: null })
    }

    server.stop()
  }, SLOW)

  it('offers a result by the day of the RACE, not of its event, where the two differ (PDL P9)', async () => {
    const server = serving((path, init) =>
      (init?.method ?? 'GET') === 'GET' && path === '/api/races'
        ? json(OWN_RACES.map((one) => (one.id === OWN.length ? { ...one, date: '2026-07-12' } : one)))
        : path in OWN_ANSWERS
          ? json(OWN_ANSWERS[path])
          : null,
    )

    await ownOpened()

    expect(screen.getByRole('button', { name: '+ Rezultat: Palić 24h' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Rezultat: Palić 10K' })).toBeNull()
    server.stop()
  }, SLOW)

  it('asks for a member when Enter is pressed in an empty box', async () => {
    const server = ownWorld()
    const user = await ownOpened()

    await user.click(screen.getByRole('button', { name: '+ Rezultat: Palić 10K' }))
    await user.keyboard('{Enter}')

    expect(await screen.findByText('Izaberi člana sa spiska.')).toBeInTheDocument()
    expect(writes(server.asked)).toEqual([])
    server.stop()
  }, SLOW)

  it('says the reason of the one row the server refused, and a refusal with no reason', async () => {
    let answers = 0
    const server = ownWorld(() => {
      answers += 1

      return answers === 1
        ? json({ reason: 'aRowIsWrong', rows: [{ row: 0, reason: 'heHasAResultOnThisRace' }] }, 400)
        : new Response(null, { status: 500 })
    })
    const user = await ownOpened()

    await user.click(screen.getByRole('button', { name: '+ Rezultat: Palić 10K' }))
    await user.type(screen.getByRole('combobox', { name: 'Član, Palić 10K' }), '000004')
    await user.keyboard('{ArrowDown}{Enter}{Enter}0{Tab}40{Tab}00{Enter}')

    expect(await screen.findByText(/Član već ima rezultat na ovoj trci/)).toBeInTheDocument()

    await user.keyboard('{Enter}')
    await waitFor(() => {
      expect(answers).toBe(2)
    })
    expect(screen.queryByText(/Član već ima rezultat na ovoj trci/)).toBeNull()
    expect(screen.getByRole('textbox', { name: 'Sati' })).toHaveValue('0')
    expect(screen.getByRole('textbox', { name: 'Minuti' })).toHaveValue('40')
    expect(screen.getByRole('textbox', { name: 'Sekunde' })).toHaveValue('00')
    server.stop()
  }, SLOW)

  it('changes a result once on two presses, refuses a time of nought, and says the refusal of the server', async () => {
    let answers = 0
    const server = ownWorld(() => {
      answers += 1

      return refused('theRunIsImpossible')
    })
    const user = await ownOpened()

    await user.click(screen.getByRole('button', { name: /^48:20, izmeni rezultat: Anđelija/ }))
    await user.click(screen.getByRole('button', { name: 'Odustani' }))
    await user.click(screen.getByRole('button', { name: /^48:20, izmeni rezultat: Anđelija/ }))

    const minutes = screen.getByRole('textbox', { name: 'Minuti' })
    const seconds = screen.getByRole('textbox', { name: 'Sekunde' })

    /* The boxes open on what the result is: 0 hours, 48 minutes, 20 seconds. */
    expect(screen.getByRole('textbox', { name: 'Sati' })).toHaveValue('0')
    expect(minutes).toHaveValue('48')
    expect(seconds).toHaveValue('20')
    await user.clear(minutes)
    await user.clear(seconds)
    await user.keyboard('{Enter}')
    expect(await screen.findByText('Upiši sve tražene vrednosti.')).toBeInTheDocument()
    expect(answers).toBe(0)

    await user.type(minutes, '48')
    await user.type(seconds, '20')
    await user.keyboard('{Enter}{Enter}')
    await waitFor(() => {
      expect(answers).toBe(1)
    })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await waitFor(() => {
      expect(answers).toBe(2)
    })
    server.stop()
  }, SLOW)

  it('refuses half a second on the row of a result being changed, and sends nothing', async () => {
    let answers = 0
    const server = ownWorld(() => {
      answers += 1

      return did()
    })
    const user = await ownOpened()

    await user.click(screen.getByRole('button', { name: /^48:20, izmeni rezultat: Anđelija/ }))

    const seconds = screen.getByRole('textbox', { name: 'Sekunde' })

    await user.clear(seconds)
    await user.type(seconds, '20,5')
    /* Pressed from the minutes, so the cursor has somewhere to go (review of PR 994, S2). */
    await user.click(screen.getByRole('textbox', { name: 'Minuti' }))
    await user.keyboard('{Enter}')

    const said = 'Sekunde: Unesi ceo broj.'

    expect(await screen.findByText(said)).toBeInTheDocument()
    expect(seconds).toHaveAccessibleDescription(said)
    expect(seconds).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('textbox', { name: 'Minuti' })).toHaveAttribute('aria-invalid', 'false')
    expect(seconds).toHaveFocus()
    expect(answers).toBe(0)

    /* A box that reads as no number lacks its value: the whole row is marked and the cursor goes to that box. */
    await user.clear(seconds)
    await user.type(seconds, 'x')
    await user.click(screen.getByRole('textbox', { name: 'Minuti' }))
    await user.keyboard('{Enter}')
    expect(await screen.findByText('Upiši sve tražene vrednosti.')).toBeInTheDocument()
    expect(seconds).toHaveFocus()
    server.stop()
  }, SLOW)

  it('marks the whole row of a changed result for a refusal of the server that follows a fault of one box', async () => {
    const server = ownWorld(() => refused('theRunIsImpossible'))
    const user = await ownOpened()

    await user.click(screen.getByRole('button', { name: /^48:20, izmeni rezultat: Anđelija/ }))

    const seconds = screen.getByRole('textbox', { name: 'Sekunde' })

    await user.clear(seconds)
    await user.type(seconds, '75{Enter}')
    expect(await screen.findByText('Sekunde: Najveća dozvoljena vrednost je 59.')).toBeInTheDocument()

    await user.clear(seconds)
    await user.type(seconds, '21{Enter}')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByText('Sekunde: Najveća dozvoljena vrednost je 59.')).toBeNull()
    })

    for (const name of ['Sati', 'Minuti', 'Sekunde']) {
      expect(screen.getByRole('textbox', { name })).toHaveAttribute('aria-invalid', 'true')
      expect(screen.getByRole('textbox', { name })).toHaveAccessibleDescription()
    }

    server.stop()
  }, SLOW)

  it('folds and unfolds with the arrows, and the name of a race and „Nova trka” open the window of the event', async () => {
    const server = ownWorld()
    const user = await ownOpened()
    const fold = screen.getByRole('button', { name: 'Skupi: Ultramaraton Palić' })

    fold.focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('button', { name: 'Skupi: Ultramaraton Palić' })).toHaveAttribute('aria-expanded', 'true')
    await user.keyboard('{ArrowLeft}')
    expect(screen.getByRole('button', { name: 'Raširi: Ultramaraton Palić' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('slobodna')).toBeNull()
    await user.keyboard('{ArrowLeft}{ArrowRight}')
    expect(screen.getByText('slobodna')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Skupi: Palić 10K' }))
    expect(screen.queryByRole('link', { name: 'Anđelija Vukotić' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Podaci događaja, trka Palić 10K' }))
    expect(await screen.findByRole('dialog', { name: 'Podaci događaja: Ultramaraton Palić' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Zatvori' }))
    await user.click(screen.getByRole('button', { name: 'Nova trka na događaju Ultramaraton Palić' }))
    expect(await screen.findByRole('dialog', { name: 'Podaci događaja: Ultramaraton Palić' })).toBeInTheDocument()
    server.stop()
  }, SLOW)
})

describe('the window and the questions, and what they do when put away', () => {
  it('copies from the window, gives the list its choice back, and deletes from the window', async () => {
    const user = setupUser()
    const { router } = await opened(`${ADDRESS}?godina=2026`)

    await user.click(rowOf(OF_TODAY.name).querySelector('.event-table__open') ?? document.body)
    await screen.findByRole('dialog', { name: `Podaci događaja: ${OF_TODAY.name}` })
    await user.click(screen.getByRole('button', { name: 'Kopiraj događaj' }))
    expect(await screen.findByRole('dialog', { name: `Kopija događaja: ${OF_TODAY.name}` })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => {
      expect(router.state.location.search).toBe('?godina=2026')
    })

    await user.click(rowOf(OF_TODAY.name).querySelector('.event-table__open') ?? document.body)
    await screen.findByRole('dialog', { name: `Podaci događaja: ${OF_TODAY.name}` })
    await user.click(screen.getByRole('button', { name: 'Obriši događaj' }))
    expect(await screen.findByRole('dialog', { name: 'Obriši događaj?' })).toBeInTheDocument()
    expect(router.state.location.search).toBe('?godina=2026')
  }, SLOW)

  it('closes a window the address opened onto the plain list', async () => {
    const user = setupUser()
    const { router } = renderAt(`${ADDRESS}?nov=2027-05-08`, 'superadmin', null, undefined, TODAY)

    await screen.findByRole('dialog', { name: 'Novi događaj' })
    await user.click(screen.getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => {
      expect(router.state.location.search).toBe('')
    })
    expect(screen.queryByRole('dialog')).toBeNull()
  }, SLOW)

  it('puts each question away with „Odustani” and sends nothing, and says a refusal of the server', async () => {
    const server = ownWorld(() => refused('theAddressIsTaken', 409))
    const user = await ownOpened()

    for (const [opener, asks] of [
      [/^Obriši rezultat /, 'Obriši rezultat?'],
      ['Obriši trku Palić 10K', 'Obriši trku?'],
      ['Obriši događaj Ultramaraton Palić', 'Obriši događaj?'],
    ] as const) {
      await user.click(screen.getAllByRole('button', { name: opener })[0] ?? document.body)
      await user.click(within(await screen.findByRole('dialog', { name: asks })).getByRole('button', { name: 'Odustani' }))
      expect(screen.queryByRole('dialog')).toBeNull()
    }

    expect(writes(server.asked)).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Obriši trku Palić 10K' }))

    const sheet = await screen.findByRole('dialog', { name: 'Obriši trku?' })

    expect(sheet).toHaveTextContent('Sa trkom odlaze i 2 rezultata.')
    await user.click(within(sheet).getByRole('button', { name: 'Obriši trku' }))
    expect(await within(sheet).findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Obriši trku?' })).toBeInTheDocument()
    await user.click(within(sheet).getByRole('button', { name: 'Odustani' }))
    await user.click(screen.getByRole('button', { name: 'Obriši trku Palić slobodna' }))
    expect(await screen.findByRole('dialog', { name: 'Obriši trku?' })).toHaveTextContent('Trka nema rezultata.')
    server.stop()
  }, SLOW)
})

describe('a search that finds nothing, and a period with nothing in it', () => {
  it('names the year it looked in, and the other period of that year, or every year of this one', async () => {
    const user = setupUser()
    /* The event of today is in Prošli of its year; asked in Predstojeći of the same year, it is found in Prošli of it. */
    renderAt(`${ADDRESS}?period=predstojeci&godina=2026`, 'superadmin', null, undefined, TODAY)
    await user.type(await screen.findByRole('searchbox', { name: 'Događaj, mesto ili član' }), OF_TODAY.name)

    expect(await screen.findByText(`U Predstojećim za 2026. nema pogotka za "${OF_TODAY.name}".`)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^U Prošlim za 2026\. ima / })).toBeInTheDocument()

    /* Asked in Prošli of another year, it is found in Prošli of every year. */
    await user.selectOptions(screen.getByRole('combobox', { name: 'Period' }), 'past')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Godina' }), '2014')
    expect(await screen.findByRole('button', { name: /^U Prošlim, u svim godinama, ima / })).toBeInTheDocument()

    /* And „Sve godine” puts it back in the list. */
    await user.selectOptions(screen.getByRole('combobox', { name: 'Godina' }), '')
    /* Every edition of its name, of every year. */
    expect((await screen.findAllByRole('button', { name: `Podaci događaja: ${OF_TODAY.name}` })).length).toBeGreaterThan(1)
  }, SLOW)

  it('names Predstojeći of the year where a search of Prošli of a year still ahead finds nothing', async () => {
    const user = setupUser()
    /* Every event of 2027 is still ahead on the day the cases are read on. */
    const ahead = must(EVENTS.find((one) => one.kind === 'race' && one.date.startsWith('2027')), 'an event of 2027')

    renderAt(`${ADDRESS}?godina=2027`, 'superadmin', null, undefined, TODAY)
    await user.type(await screen.findByRole('searchbox', { name: 'Događaj, mesto ili član' }), ahead.name)
    await user.click(await screen.findByRole('button', { name: /^U Predstojećim za 2027\. ima / }))

    expect((await screen.findAllByRole('button', { name: `Podaci događaja: ${ahead.name}` })).length).toBeGreaterThan(0)
    expect(screen.getByRole('combobox', { name: 'Period' })).toHaveValue('upcoming')
  }, SLOW)

  it('offers no other place where nothing is found anywhere, and says an empty period plainly', async () => {
    const user = setupUser()

    await opened()
    await user.type(screen.getByRole('searchbox', { name: 'Događaj, mesto ili član' }), 'qqqqqq')
    expect(await screen.findByText('U Prošlim nema pogotka za "qqqqqq".')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ima \d/ })).toBeNull()
    await user.clear(screen.getByRole('searchbox', { name: 'Događaj, mesto ili član' }))

    await user.selectOptions(screen.getByRole('combobox', { name: 'Period' }), 'upcoming')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Godina' }), '2014')
    expect(await screen.findByText('Nema predstojećih događaja.')).toBeInTheDocument()
  }, SLOW)

  it('says a past with nothing in it plainly', async () => {
    renderAt(`${ADDRESS}?godina=2027`, 'superadmin', null, undefined, '2014-01-01')

    expect(await screen.findByText('Nema prošlih događaja.')).toBeInTheDocument()
  }, SLOW)
})

describe('the reads that failed, further', () => {
  it('says the events were not loaded and asks again', async () => {
    let failing = true
    const server = serving((path) => (path === '/api/events' && failing ? new Response('', { status: 500 }) : null))
    const user = setupUser()

    renderAt(ADDRESS, 'superadmin', null, undefined, TODAY)
    expect(await screen.findByRole('alert')).toHaveTextContent('Događaji nisu učitani.')
    failing = false
    await user.click(screen.getByRole('button', { name: 'Pokušaj ponovo' }))
    expect(await screen.findByRole('treegrid', { name: 'Događaji (administracija)' })).toBeInTheDocument()
    server.stop()
  }, SLOW)

  it('asks the results and the comments again, and while they fail says no count and no comment', async () => {
    let failing = true
    const server = serving((path) =>
      (path === '/api/results' || path === '/api/comments') && failing ? new Response('', { status: 500 }) : null,
    )
    const user = setupUser()

    await opened()

    const row = rowOf(OF_TODAY.name)

    expect(row).not.toHaveTextContent('bez komentara')
    await user.click(within(row).getByRole('button', { name: `Raširi: ${OF_TODAY.name}` }))
    expect(screen.getAllByText('nije učitano').length).toBeGreaterThan(1)

    await user.click(screen.getByRole('button', { name: `Obriši trku ${ITS_RACE.name}` }))
    expect(await screen.findByRole('dialog', { name: 'Obriši trku?' })).toHaveTextContent('još nije poznat')
    await user.click(screen.getByRole('button', { name: 'Odustani' }))
    await user.click(screen.getByRole('button', { name: `Obriši događaj ${OF_TODAY.name}` }))
    expect(await screen.findByRole('dialog', { name: 'Obriši događaj?' })).toHaveTextContent('nije poznat')
    await user.click(screen.getByRole('button', { name: 'Odustani' }))

    failing = false
    await user.click(screen.getByRole('button', { name: 'Pokušaj ponovo' }))
    await waitFor(() => {
      expect(screen.queryByText('nije učitano')).toBeNull()
    })
    server.stop()
  }, SLOW)
})

/* THE ROW THAT WAS CLICKED IS NOT THE FIRST ONE (review of PR 941, V1). Every case above reads the first row of a page,
   the only race of its event and the only result of its race, so „the one clicked” and „the first one” were the same value
   and a screen that took the first for the clicked passed all of them. Here the event is the SECOND of its page, the race
   the SECOND of its event and the result the THIRD of its race, and each action must reach THAT id, the first one's
   being another id in every case. */
const AIM = { first: 9002, firstRace: 9301, event: 9003, long: 9311, short: 9312, best: 9421, middle: 9422, third: 9423 }

const AIM_ANSWERS: Record<string, unknown> = {
  '/api/events': [
    { ...OF_TODAY, id: AIM.first, slug: 'prvi-2026', name: 'Prvi događaj', city: 'Niš', country: '', date: TODAY },
    { ...OF_TODAY, id: AIM.event, slug: 'drugi-2026', name: 'Drugi događaj', city: 'Kraljevo', country: '', date: '2026-06-20' },
  ],
  '/api/races': [
    { ...ownRace(AIM.firstRace, 'Prvi 5K', 'length', { distanceKm: 5 }), eventId: AIM.first },
    { ...ownRace(AIM.long, 'Drugi 21K', 'length', { distanceKm: 21 }), eventId: AIM.event },
    { ...ownRace(AIM.short, 'Drugi 10K', 'length', { distanceKm: 10 }), eventId: AIM.event },
  ],
  '/api/results': [
    { ...ownResult(9401, AIM.firstRace, '000002', { points: 99, seconds: 1500 }), eventSlug: 'prvi-2026' },
    { ...ownResult(9411, AIM.long, '000002', { points: 80, seconds: 5400 }), eventSlug: 'drugi-2026' },
    { ...ownResult(AIM.best, AIM.short, '000002', { points: 50, seconds: 2500 }), eventSlug: 'drugi-2026' },
    { ...ownResult(AIM.middle, AIM.short, '000003', { points: 40, seconds: 2700 }), eventSlug: 'drugi-2026' },
    { ...ownResult(AIM.third, AIM.short, '000004', { points: 30, seconds: 2900 }), eventSlug: 'drugi-2026' },
  ],
  '/api/unscored-results': [],
}

function aimed() {
  return serving((path, init) => {
    if ((init?.method ?? 'GET') !== 'GET') {
      return did()
    }

    return path in AIM_ANSWERS ? json(AIM_ANSWERS[path]) : null
  })
}

async function aimedOpened() {
  const user = setupUser()
  const drawn = await opened()

  await user.click(screen.getByRole('button', { name: 'Raširi: Drugi događaj' }))

  return { user, ...drawn }
}

const sent = (server: { asked: Asked[] }) => writes(server.asked).map((one) => `${String(one.init?.method)} ${one.path}`)

describe('what is done to the row that was clicked, when it is not the first of its kind', () => {
  it('changes the third result of the second race of the second event, over the route of THAT result', async () => {
    const server = aimed()
    const { user } = await aimedOpened()
    const edits = await screen.findAllByRole('button', { name: /izmeni rezultat:/ })

    /* One at the long race, which is drawn first, and three at the short one: the third of the short race is the fourth button. */
    expect(edits).toHaveLength(4)
    await user.click(must(edits[3], 'the last result'))
    await user.clear(screen.getByRole('textbox', { name: 'Minuti' }))
    await user.type(screen.getByRole('textbox', { name: 'Minuti' }), '41{Enter}')
    await waitFor(() => {
      expect(sent(server)).toHaveLength(1)
    })
    expect(sent(server)).toEqual([`PUT /api/races/${String(AIM.short)}/results/${String(AIM.third)}`])
    expect(bodyOf(writes(server.asked)[0])).toMatchObject({ seconds: 2480 })
    server.stop()
  }, SLOW)

  it('deletes the third result, the second race and the second event, each over the route of THAT one', async () => {
    const server = aimed()
    const { user } = await aimedOpened()
    const deletes = await screen.findAllByRole('button', { name: /^Obriši rezultat / })

    await user.click(must(deletes[3], 'the last result'))
    await user.click(within(await screen.findByRole('dialog', { name: 'Obriši rezultat?' })).getByRole('button', { name: 'Obriši rezultat' }))
    await waitFor(() => {
      expect(sent(server)).toEqual([`DELETE /api/races/${String(AIM.short)}/results/${String(AIM.third)}`])
    })

    await user.click(screen.getByRole('button', { name: 'Obriši trku Drugi 10K' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Obriši trku?' })).getByRole('button', { name: 'Obriši trku' }))
    await waitFor(() => {
      expect(sent(server).at(-1)).toBe(`DELETE /api/races/${String(AIM.short)}`)
    })

    await user.click(screen.getByRole('button', { name: 'Obriši događaj Drugi događaj' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Obriši događaj?' })).getByRole('button', { name: 'Obriši događaj' }))
    await waitFor(() => {
      expect(sent(server).at(-1)).toBe(`DELETE /api/events/${String(AIM.event)}`)
    })
    expect(sent(server)).toHaveLength(3)
    server.stop()
  }, SLOW)

  it('opens the copy and the change of the second event and not of the first, and the window names it', async () => {
    const server = aimed()
    const { user, router } = await aimedOpened()

    await user.click(screen.getByRole('button', { name: 'Kopiraj događaj Drugi događaj' }))
    expect(await screen.findByRole('dialog', { name: 'Kopija događaja: Drugi događaj' })).toBeInTheDocument()
    expect(router.state.location.search).toBe(`?kopija=${String(AIM.event)}`)
    await user.click(screen.getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    await user.click(screen.getByRole('button', { name: 'Podaci događaja: Drugi događaj' }))
    expect(await screen.findByRole('dialog', { name: 'Podaci događaja: Drugi događaj' })).toBeInTheDocument()
    expect(router.state.location.search).toBe(`?izmena=${String(AIM.event)}`)
    server.stop()
  }, SLOW)
})
