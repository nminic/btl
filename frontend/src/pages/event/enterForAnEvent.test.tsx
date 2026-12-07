import { configure, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BtlEvent, Race } from '../../data/types'
import { formatMonth, formatNumericDate } from '../../i18n/format'
import sr from '../../i18n/sr.json'
import { must } from '../../test/at'
import { expectFrontPage, moderatorWith, renderAt } from '../../test/render'
import { serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { typeATownTheCodebookKnows } from '../../test/town'

/**
 * „UNOS REZULTATA ZA DOGAĐAJ”, THE MODERATOR'S OWN SCREEN (PDL P9, owner, 19.10.2026: „Događaj, trka i
 * rezultat u jednoj formi, i za člana na „Mojim rezultatima” i za moderatora”, „Jedan ekran za sve”).
 *
 * <p><b>The calendar differs along every axis the block reads</b> (the rule of 06.09.2026):
 * <ul>
 * <li>„Gradska liga” of 2027 begun by today, with two races of two kinds and different days, neither on
 * the event's own day, so a new race's day that started from a race and not from the event is a
 * different answer;</li>
 * <li>„Gradska liga” once more in 2026, the same name in a year before the league, which the screen
 * offers as well (owner, 21.10.2026), so that name stands in two years and links neither;</li>
 * <li>„Zimska liga”, an event of 2027 begun by today whose name stands in no other year, which is the
 * one a name typed exactly links;</li>
 * <li>„Gradski trening”, an event of 2027 that is not a race;</li>
 * <li>„Gradska zima”, a race of 2027 that has not begun yet;</li>
 * <li>and the event's town is not the town typed for any new event here.</li>
 * </ul>
 */

/* A CASE ENDS ON AN ASSERTION AND NEVER ON ITS OWN CLOCK (the precedent `saveWhileSaving.test.tsx` sets). */
vi.setConfig({ testTimeout: SLOW })
configure({ asyncUtilTimeout: SLOW / 2 })

const PATH = '/sr/administracija/unos-rezultata'
const TODAY = '2027-08-23'
const CHECKS_RESULTS = moderatorWith(['queue:results'])
const ANOTHER_RIGHT = moderatorWith(['entity:events'])

const AN_EVENT: BtlEvent = {
  id: 9501,
  slug: 'gradska-liga-2027',
  name: 'Gradska liga',
  date: '2027-03-01',
  city: 'Novi Sad',
  country: 'RS',
  kind: 'race',
  featured: false,
  highlighted: false,
  description: '',
  link: '',
  copiedFrom: null,
}

const CALENDAR: BtlEvent[] = [
  AN_EVENT,
  { ...AN_EVENT, id: 9502, slug: 'gradska-liga-2026', date: '2026-03-01' },
  { ...AN_EVENT, id: 9503, slug: 'gradski-trening-2027', name: 'Gradski trening', date: '2027-04-01', kind: 'training' },
  { ...AN_EVENT, id: 9504, slug: 'gradska-zima-2027', name: 'Gradska zima', date: '2027-12-01' },
  { ...AN_EVENT, id: 9505, slug: 'zimska-liga-2027', name: 'Zimska liga', date: '2027-02-01' },
]

const aRace = (over: Partial<Race>): Race => ({
  id: 9601,
  eventId: AN_EVENT.id,
  name: 'Trka',
  renamed: true,
  date: '2027-03-07',
  kind: 'length',
  limitSeconds: 0,
  distanceKm: 10,
  ascentM: 40,
  descentM: 40,
  category: 'short',
  dots: ['short'],
  ...over,
})

const OF_A_LENGTH = aRace({ id: 9601, name: 'Gradska liga, prvo kolo', date: '2027-03-07' })
const TO_A_LIMIT = aRace({
  id: 9602,
  name: 'Gradska liga, sat',
  date: '2027-04-04',
  kind: 'time',
  limitSeconds: 3600,
  distanceKm: 0,
  ascentM: 0,
  descentM: 0,
  category: 'short',
})

/* The one race of „Zimska liga”, the name of one edition, so a new edition of it has an old edition's race
   that must not be offered under it. */
const OF_THE_WINTER = aRace({ id: 9603, eventId: 9505, name: 'Zimska liga, prvo kolo', date: '2027-02-07' })

const answering = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/**
 * The calendar above, answered to a moderator who races for nobody, which is the moderator this screen
 * is mostly for, and every write answered with `write`. The seasons open for a report are read again
 * since 22.10.2026, for one question only: whether a new race on an event of the calendar may be of the
 * other year, which it may on the morning of 1 January (owner, the exception kept beside „Ekran 7b: dan
 * trke mora biti u godini izabranog događaja”). They are `open`, the season of the day the cases stand on
 * unless a case says otherwise.
 */
function serving(
  write: (path: string) => Response = (path) =>
    answering(path.endsWith('/on-a-race-of-an-event') ? { results: [1], event: 'jezerska-trka-2027' } : { results: [1] }, 201),
  events: () => Response = () => answering(CALENDAR),
  open: number[] = [2027],
  /* The rights the SERVER names for the moderator (`MeApi.WhoIAm.rights`): since the server answers, it decides
     the door, so each case says what the server says and not one constant for all. */
  rights: readonly string[] = CHECKS_RESULTS.rights,
): { asked: Asked[]; stop: () => void } {
  return serverThat((path, init) => {
    const method = init?.method ?? 'GET'

    if (method === 'GET' && path === '/api/me') {
      return answering({ role: 'moderator', account: 1, mailLanguage: 'sr', seasonsOpenForAReport: open, rights })
    }

    /* In any language too: the page of an event the save goes to reads the calendar in its reader's language. */
    if (method === 'GET' && path.replace(/\?.*$/, '') === '/api/events') {
      return events()
    }

    if (method === 'GET' && path === '/api/races') {
      return answering([OF_A_LENGTH, TO_A_LIMIT, OF_THE_WINTER])
    }

    return method === 'GET' ? null : write(path)
  })
}

const writes = (asked: Asked[]) =>
  asked
    .filter((one) => (one.init?.method ?? 'GET') !== 'GET')
    .map((one): { path: string; body: unknown } => ({ path: one.path, body: JSON.parse(String(one.init?.body ?? 'null')) }))

const eventBox = () => screen.getByLabelText(/^Događaj/)
const raceBox = () => screen.getByLabelText(/^Naziv trke/)
/* The list under a box of the screen, and not the navigation beside it, which is a list as well. */
const offered = (): string[] =>
  within(screen.getByRole('main'))
    .queryAllByRole('list', { name: '' })
    .flatMap((list) =>
      within(list)
        .queryAllByRole('button')
        .map((one) => one.textContent ?? ''),
    )
const eventSaid = (event: BtlEvent): string =>
  [event.name, formatNumericDate(event.date), event.city].filter((one) => one !== '').join(' – ')

async function open(user: ReturnType<typeof setupUser>): Promise<void> {
  renderAt(PATH, 'moderator', null, CHECKS_RESULTS, TODAY)
  await screen.findByRole('heading', { level: 1, name: sr.leagueResults.forAnEvent })
  void user
}

/** A member chosen in the first row by his number, and the time he ran. */
async function aRowFor(user: ReturnType<typeof setupUser>, seconds: string[] = ['1', '0', '0']): Promise<void> {
  const member = must(screen.getAllByLabelText(/^Član/)[0], 'the first row')

  await user.type(member, '000002')
  await user.click(await screen.findByRole('option', { name: /Relja/ }))

  for (const [label, value] of [
    ['Sati', seconds[0]],
    ['Minuti', seconds[1]],
    ['Sekunde', seconds[2]],
  ] as const) {
    const all = screen.queryAllByLabelText(`${label}, 1. red`)
    const last = all[all.length - 1]

    if (last !== undefined) {
      await user.type(last, value ?? '0')
    }
  }
}

const save = (user: ReturnType<typeof setupUser>) => user.click(screen.getByRole('button', { name: sr.leagueResults.save }))

afterEach(() => {
  vi.restoreAllMocks()
})

/** The head of a column of the table of rows, by the word it starts with. */
const headOf = (word: string): HTMLElement =>
  must(
    screen.getAllByRole('columnheader').find((one) => (one.textContent ?? '').startsWith(word)),
    `the head of the column ${word}`,
  )

describe('the door of the moderator’s own screen', () => {
  it('opens to the right that checks results, and to nobody with another right', async () => {
    const server = serving(undefined, undefined, undefined, ANOTHER_RIGHT.rights)

    try {
      renderAt(PATH, 'moderator', null, ANOTHER_RIGHT, TODAY)
      await expectFrontPage()
    } finally {
      server.stop()
    }
  })

  it('is in the navigation beside the queues for whoever checks results', async () => {
    const server = serving()

    try {
      renderAt('/sr/administracija/verifikacija/rezultati', 'moderator', null, CHECKS_RESULTS, TODAY)

      const nav = within(await screen.findByRole('navigation', { name: 'Odeljak Verifikacija' }))

      expect(nav.getByRole('link', { name: sr.leagueResults.menu })).toHaveAttribute('href', PATH)
    } finally {
      server.stop()
    }
  })
})

describe('the event and the race the screen names first', () => {
  it('offers the races of every year begun by today, newest first, those before the league too, and nothing still to come or of another kind', async () => {
    /* Owner, 21.10.2026: „Moderator i admin smeju da unose rezultate za BILO KOJU prethodnu godinu”. The
       event of 2026 is offered beside the one of 2027, with its day, and neither the training of 2027
       nor the winter event that has not begun is. */
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await user.type(eventBox(), 'Grad')

      await waitFor(() =>
        expect(offered()).toEqual([eventSaid(AN_EVENT), eventSaid(must(CALENDAR[1], 'the event of 2026'))]),
      )
    } finally {
      server.stop()
    }
  })

  it('offers the events of a season long closed, read on a day years after', async () => {
    /* The list is every year the calendar holds up to the day the portal agrees on, and never a season
       the server says is open: on a day of 2031 the events of 2026 and 2027 are all there, newest first,
       the winter one that had not begun in 2027 among them. */
    const user = setupUser()
    const server = serving()

    try {
      renderAt(PATH, 'moderator', null, CHECKS_RESULTS, '2031-03-01')
      await screen.findByRole('heading', { level: 1, name: sr.leagueResults.forAnEvent })
      await user.type(eventBox(), 'Grad')

      await waitFor(() =>
        expect(offered()).toEqual([
          eventSaid(must(CALENDAR[3], 'the winter event')),
          eventSaid(AN_EVENT),
          eventSaid(must(CALENDAR[1], 'the event of 2026')),
        ]),
      )
    } finally {
      server.stop()
    }
  })

  it('links a name that stands in two years to neither, and asks the town of a new event (rule (1) of 19.10.2026)', async () => {
    /* „Gradska liga” is an event of 2027 and of 2026, and both are offered now. A name typed exactly
       that names two events links neither, so it is a new event which asks its town and starts with no
       day; the reader chooses from the list or writes the new event. */
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await user.type(eventBox(), 'Gradska liga')

      expect(screen.getByLabelText(/^Mesto/)).toBeVisible()
      expect(screen.getByLabelText(/^Datum$/)).toHaveValue('')

      await waitFor(() =>
        expect(offered()).toEqual([eventSaid(AN_EVENT), eventSaid(must(CALENDAR[1], 'the event of 2026'))]),
      )
    } finally {
      server.stop()
    }
  })

  it('puts the rows of an event of a year before the league on a new race of that year, by the event’s key', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await user.type(eventBox(), 'Gradska')
      await user.click(await screen.findByRole('button', { name: eventSaid(must(CALENDAR[1], 'the event of 2026')) }))

      expect(screen.getByLabelText(/^Datum trke/)).toHaveValue('01/03/2026')

      await user.type(raceBox(), 'Stara staza')
      await user.type(screen.getByLabelText(/^Dužina/), '8')
      await user.type(screen.getByLabelText(/^Uspon/), '0')
      await user.type(screen.getByLabelText(/^Spust/), '0')
      await aRowFor(user)
      await save(user)

      await waitFor(() => expect(writes(server.asked)).toHaveLength(1))

      expect(writes(server.asked)[0]?.body).toMatchObject({
        event: { id: 9502 },
        race: { name: 'Stara staza', date: '2026-03-01', kind: 'length', distanceKm: 8 },
      })
    } finally {
      server.stop()
    }
  })

  it('sends a new event of a year before the league without a sentence of its own, and the server decides', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await user.type(eventBox(), 'Davna trka')
      await user.type(screen.getByLabelText(/^Datum/), '06062015')
      await user.type(screen.getByLabelText(/^Mesto/), 'Ohrid')
      await user.selectOptions(screen.getByLabelText(/^Država/), 'MK')
      await user.type(screen.getByLabelText(/^Dužina/), '10')
      await user.type(screen.getByLabelText(/^Uspon/), '0')
      await user.type(screen.getByLabelText(/^Spust/), '0')
      await aRowFor(user)
      await save(user)

      await waitFor(() => expect(writes(server.asked)).toHaveLength(1))

      expect(writes(server.asked)[0]?.body).toMatchObject({
        event: { name: 'Davna trka', date: '2015-06-06', city: 'Ohrid', country: 'MK' },
      })
    } finally {
      server.stop()
    }
  })

  it('makes a new event, its race and the rows in one save, the race taking the event’s name, and goes to its page', async () => {
    const user = setupUser()
    /* The calendar holds the event once the save has made it, under the address the answer names, so
       its page is drawn only if the screen went to that address. */
    const MADE: BtlEvent = { ...AN_EVENT, id: 9599, slug: 'jezerska-trka-2027', name: 'Jezerska trka', date: '2027-06-01' }
    let made = false
    const server = serving(
      () => {
        made = true

        return answering({ results: [1], event: MADE.slug }, 201)
      },
      () => answering(made ? [...CALENDAR, MADE] : CALENDAR),
    )

    try {
      await open(user)
      await user.type(eventBox(), 'Jezerska trka')

      expect(raceBox()).toHaveValue('Jezerska trka')

      await user.type(screen.getByLabelText(/^Datum/), '01062027')
      await user.type(screen.getByLabelText(/^Mesto/), 'Ohrid')
      await user.selectOptions(screen.getByLabelText(/^Država/), 'MK')
      await user.type(screen.getByLabelText(/^Dužina/), '10')
      await user.type(screen.getByLabelText(/^Uspon/), '20')
      await user.type(screen.getByLabelText(/^Spust/), '30')
      await aRowFor(user)
      await save(user)

      await waitFor(() => expect(writes(server.asked)).toHaveLength(1))

      expect(writes(server.asked)[0]).toEqual({
        path: '/api/results/on-a-race-of-an-event',
        body: {
          /* And a scored race, which the kind of a new event starts from (PDL, 15.11.2026). */
          event: { name: 'Jezerska trka', date: '2027-06-01', city: 'Ohrid', country: 'MK', kind: 'race' },
          race: {
            name: 'Jezerska trka',
            kind: 'length',
            distanceKm: 10,
            ascentM: 20,
            descentM: 30,
            limitSeconds: null,
          },
          rows: [{ memberNumber: '000002', distanceKm: null, ascentM: null, descentM: null, seconds: 3600 }],
        },
      })
      /* To the page of the event the save made, by the address the answer named. */
      expect(await screen.findByRole('heading', { level: 1, name: 'Jezerska trka' })).toBeVisible()
    } finally {
      server.stop()
    }
  })

  /* THE KIND OF A NEW EVENT (PDL, 15.11.2026, „Na ekranu lige „Unos rezultata za događaj”, kad liga pravi nov
     događaj, bira se Bodovana ili Nebodovana trka, podrazumevano Bodovana”), and the climb of a row, which at an
     unscored race may be left out and travels as nothing (PDL, 14.11.2026, „Uspon i spust na netrkačkoj trci su
     neobavezni (prazno znači 0)”). A free race asks all six boxes of a row, so the climb is a box of it here. */
  it('makes a new event of the kind chosen, and takes a row of an unscored one with its climb left out', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await user.type(eventBox(), 'Jezersko plivanje')

      const kind = screen.getByLabelText(/^Vrsta događaja/)

      expect(within(kind).getAllByRole('option').map((one) => one.textContent)).toEqual([
        'Bodovana trka',
        'Nebodovana trka',
      ])
      expect(kind).toHaveValue('race')

      await user.selectOptions(kind, 'unscored')
      await user.type(screen.getByLabelText(/^Datum/), '01062027')
      await user.type(screen.getByLabelText(/^Mesto/), 'Ohrid')
      await user.selectOptions(screen.getByLabelText(/^Država/), 'MK')
      await user.selectOptions(screen.getByLabelText(/^Vrsta trke/), 'free')

      const member = must(screen.getAllByLabelText(/^Član/)[0], 'the first row')

      await user.type(member, '000002')
      await user.click(await screen.findByRole('option', { name: /Relja/ }))
      await user.type(must(screen.getAllByLabelText(/^Dužina/).at(-1), 'the length of the row'), '3')

      expect(must(screen.getAllByLabelText(/^Uspon/).at(-1), 'the climb of the row')).not.toHaveAttribute(
        'aria-required',
        'true',
      )
      /* THE HEAD OF THE COLUMN SAYS IT TOO, and it is the only place that does (the boxes' own labels no longer
         carry „(neobavezno)", PDL 14.11.2026, review of PR 871): the climb and the fall, and not the length. */
      expect(headOf('Uspon')).toHaveTextContent('(neobavezno)')
      expect(headOf('Spust')).toHaveTextContent('(neobavezno)')
      expect(headOf('Dužina')).not.toHaveTextContent('(neobavezno)')

      await user.type(must(screen.getAllByLabelText('Sati, 1. red').at(-1), 'the hours'), '1')
      await save(user)

      await waitFor(() => expect(writes(server.asked)).toHaveLength(1))

      expect(must(writes(server.asked)[0], 'the save').body).toMatchObject({
        event: { name: 'Jezersko plivanje', kind: 'unscored' },
        rows: [{ memberNumber: '000002', distanceKm: 3, ascentM: null, descentM: null, seconds: 3600 }],
      })
    } finally {
      server.stop()
    }
  })

  it('asks for the climb of a row of a new scored event, and saves nothing without it', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await user.type(eventBox(), 'Jezerski kros')
      await user.type(screen.getByLabelText(/^Datum/), '01062027')
      await user.type(screen.getByLabelText(/^Mesto/), 'Ohrid')
      await user.selectOptions(screen.getByLabelText(/^Država/), 'MK')
      await user.selectOptions(screen.getByLabelText(/^Vrsta trke/), 'free')

      const member = must(screen.getAllByLabelText(/^Član/)[0], 'the first row')

      await user.type(member, '000002')
      await user.click(await screen.findByRole('option', { name: /Relja/ }))
      await user.type(must(screen.getAllByLabelText(/^Dužina/).at(-1), 'the length of the row'), '3')
      await user.type(must(screen.getAllByLabelText('Sati, 1. red').at(-1), 'the hours'), '1')
      await save(user)

      expect(headOf('Uspon')).not.toHaveTextContent('(neobavezno)')
      expect(must(screen.getAllByLabelText(/^Uspon/).at(-1), 'the climb of the row')).toHaveAttribute(
        'aria-required',
        'true',
      )
      expect(writes(server.asked)).toEqual([])
    } finally {
      server.stop()
    }
  })

  it('links an event typed exactly in any case, asks no town, starts a new race’s day from the event’s, and puts the race on it by its key', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await user.type(eventBox(), 'ZIMSKA LIGA')

      expect(screen.queryByLabelText(/^Mesto/)).toBeNull()
      expect(screen.getByLabelText(/^Datum trke/)).toHaveValue('01/02/2027')

      await user.type(raceBox(), 'Noćni krug')
      await user.selectOptions(screen.getByLabelText(/^Vrsta trke/), 'time')
      await user.type(must(screen.getAllByLabelText('Sati')[0], 'the limit'), '2')
      await user.type(must(screen.getAllByLabelText('Minuti')[0], 'the limit'), '0')
      await user.type(must(screen.getAllByLabelText('Sekunde')[0], 'the limit'), '0')

      const member = must(screen.getAllByLabelText(/^Član/)[0], 'the first row')

      await user.type(member, '000002')
      await user.click(await screen.findByRole('option', { name: /Relja/ }))
      await user.type(screen.getByLabelText(/^Dužina/), '15')
      await user.type(screen.getByLabelText(/^Uspon/), '0')
      await user.type(screen.getByLabelText(/^Spust/), '0')
      await save(user)

      await waitFor(() => expect(writes(server.asked)).toHaveLength(1))

      expect(writes(server.asked)[0]?.body).toEqual({
        event: { id: 9505 },
        race: {
          name: 'Noćni krug',
          date: '2027-02-01',
          kind: 'time',
          distanceKm: null,
          ascentM: null,
          descentM: null,
          limitSeconds: 7200,
        },
        rows: [{ memberNumber: '000002', distanceKm: 15, ascentM: 0, descentM: 0, seconds: null }],
      })
    } finally {
      server.stop()
    }
  })

  it('puts the rows on a race of the calendar chosen under its event, over the event page’s own road', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await user.type(eventBox(), 'Gradska')
      await user.click(await screen.findByRole('button', { name: eventSaid(AN_EVENT) }))

      expect(raceBox()).toHaveValue('')

      await user.type(raceBox(), 'Gradska liga')

      /* The event's races, and the one to a limit is not the first by its key. */
      await user.click(await screen.findByRole('button', { name: /^Gradska liga, sat – / }))

      expect(screen.queryByLabelText(/^Vrsta trke/)).toBeNull()

      const member = must(screen.getAllByLabelText(/^Član/)[0], 'the first row')

      await user.type(member, '000002')
      await user.click(await screen.findByRole('option', { name: /Relja/ }))
      await user.type(screen.getByLabelText(/^Dužina/), '12,5')
      await user.type(screen.getByLabelText(/^Uspon/), '10')
      await user.type(screen.getByLabelText(/^Spust/), '5')
      await save(user)

      await waitFor(() => expect(writes(server.asked)).toHaveLength(1))

      expect(writes(server.asked)[0]?.path).toBe(`/api/races/${String(TO_A_LIMIT.id)}/results`)
      expect(writes(server.asked)[0]?.body).toEqual({
        rows: [{ memberNumber: '000002', distanceKm: 12.5, ascentM: 10, descentM: 5, seconds: null }],
      })
    } finally {
      server.stop()
    }
  })
})

describe('what the block says before anything is sent', () => {
  it('says each box that is wrong, in the owner’s words where the route has them, and sends nothing', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await aRowFor(user)
      await save(user)

      const event = eventBox()

      expect(event).toHaveAttribute('aria-invalid', 'true')
      expect(event).toHaveAccessibleDescription(/Ovo polje je obavezno/)
      /* The row is whole, so it is the block alone that was refused, and the cursor is put on its first
         box all the same (`event/EnterResults.tsx`, `owed`). */
      expect(event).toHaveFocus()

      await user.type(event, 'Stara trka')
      await user.type(screen.getByLabelText(/^Datum/), '24082027')
      await save(user)

      expect(screen.getByText(sr.results.refused.theRaceHasNotBeenRun)).toBeVisible()
      expect(screen.getByText(sr.leagueResults.refused.theTownIsMissing)).toBeVisible()
      expect(writes(server.asked)).toEqual([])
    } finally {
      server.stop()
    }
  })

  it('says the route’s refusal of an event gone from the calendar in the owner’s words', async () => {
    const user = setupUser()
    const server = serving(() => answering({ reason: 'theEventIsNotKnown' }, 409))

    try {
      await open(user)
      await user.type(eventBox(), 'Zimska liga')
      await user.type(raceBox(), 'Nova')
      await user.type(screen.getByLabelText(/^Dužina/), '10')
      await user.type(screen.getByLabelText(/^Uspon/), '0')
      await user.type(screen.getByLabelText(/^Spust/), '0')
      await aRowFor(user)
      await save(user)

      expect(await screen.findByText(sr.leagueResults.refused.theEventIsNotKnown)).toBeVisible()
    } finally {
      server.stop()
    }
  })

  it('says beside the race’s box that the races could not be read, and still takes a new race typed into it', async () => {
    const user = setupUser()
    const server = serverThat((path, init) =>
      (init?.method ?? 'GET') === 'GET' && path === '/api/races'
        ? new Response('nema', { status: 500 })
        : (init?.method ?? 'GET') === 'GET' && path === '/api/events'
          ? answering(CALENDAR)
          : path === '/api/me'
            ? answering({
                role: 'moderator',
                account: 1,
                mailLanguage: 'sr',
                seasonsOpenForAReport: [2027],
                rights: CHECKS_RESULTS.rights,
              })
            : null,
    )

    try {
      await open(user)

      expect(await screen.findByText('Podaci se ne mogu učitati.')).toBeVisible()

      await user.type(raceBox(), 'Nova staza')

      expect(raceBox()).toHaveValue('Nova staza')
    } finally {
      server.stop()
    }
  })

  it('says beside the box that the calendar could not be read, and still takes a new event typed into it', async () => {
    const user = setupUser()
    const server = serving(undefined, () => new Response('nema', { status: 500 }))

    try {
      await open(user)

      expect(await screen.findByText('Podaci se ne mogu učitati.')).toBeVisible()

      await user.type(eventBox(), 'Nova trka')

      expect(raceBox()).toHaveValue('Nova trka')
    } finally {
      server.stop()
    }
  })
})

/**
 * THE DAY OF A NEW RACE ON AN EVENT OF THE CALENDAR IS OF THAT EVENT'S YEAR, ON THE SCREEN (owner, 22.10.2026,
 * PDL „Ekran 7b: dan trke mora biti u godini izabranog događaja”: „Polje datuma ne nudi dane van godine
 * događaja; ako zahtev ipak stigne, server odbija rečenicom „Dan trke nije u godini izabranog događaja.””).
 *
 * <p>The event is „Gradska liga” of 2026 on a day of 2027, so the year of the event and the year today is in
 * are two different years. The name stands in two years, so the edition chosen holds the day; a name of one
 * edition is the next block's (owner, 23.10.2026).
 */
describe('the day of a new race on an event of the calendar', () => {
  const OF_2026 = must(CALENDAR[1], 'the event of 2026')

  async function onTheEventOf2026(user: ReturnType<typeof setupUser>): Promise<void> {
    await user.type(eventBox(), 'Gradska')
    await user.click(await screen.findByRole('button', { name: eventSaid(OF_2026) }))
    await user.type(raceBox(), 'Stara staza')
    await user.type(screen.getByLabelText(/^Dužina/), '8')
    await user.type(screen.getByLabelText(/^Uspon/), '0')
    await user.type(screen.getByLabelText(/^Spust/), '0')
    await aRowFor(user)
  }

  it('says a day of another year under the day, in the server’s words, and sends nothing', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await onTheEventOf2026(user)

      const day = screen.getByLabelText(/^Datum trke/)

      await user.clear(day)
      await user.type(day, '01062027')
      await save(user)

      expect(day).toHaveAttribute('aria-invalid', 'true')
      expect(day).toHaveAccessibleDescription(sr.leagueResults.refused.theDayIsNotInTheEventsYear)
      expect(writes(server.asked)).toEqual([])
    } finally {
      server.stop()
    }
  })

  it('opens the calendar in the event’s year and does not leave it either way', async () => {
    const user = setupUser()
    const server = serving()
    const shown = () => screen.getByText(/2026|2025|2027/, { selector: '.datepicker__bar strong' }).textContent

    try {
      await open(user)
      await onTheEventOf2026(user)
      /* The day's own calendar: the screen draws another picker elsewhere. */
      await user.click(
        within(must(screen.getByLabelText(/^Datum trke/).closest('.datepicker'), 'the day’s picker')).getByRole('button', {
          name: sr.form.openCalendar,
        }),
      )

      expect(shown()).toBe(formatMonth('2026-03', 'sr'))

      for (let press = 0; press < 12; press += 1) {
        await user.click(screen.getByRole('button', { name: sr.calendar.nextMonth }))
      }

      expect(shown()).toBe(formatMonth('2026-12', 'sr'))
      expect(screen.getByRole('button', { name: sr.calendar.nextMonth })).toHaveAttribute('aria-disabled', 'true')

      for (let press = 0; press < 13; press += 1) {
        await user.click(screen.getByRole('button', { name: sr.calendar.previousMonth }))
      }

      expect(shown()).toBe(formatMonth('2026-01', 'sr'))
      expect(screen.getByRole('button', { name: sr.calendar.previousMonth })).toHaveAttribute('aria-disabled', 'true')
      expect(screen.getByRole('button', { name: sr.calendar.nextMonth })).not.toHaveAttribute('aria-disabled')

      /* And a day typed in a year after the event's opens it on the last month it may show. */
      await user.keyboard('{Escape}')

      const day = screen.getByLabelText(/^Datum trke/)

      await user.clear(day)
      await user.type(day, '01062027')
      await user.click(
        within(must(day.closest('.datepicker'), 'the day’s picker')).getByRole('button', { name: sr.form.openCalendar }),
      )

      expect(shown()).toBe(formatMonth('2026-12', 'sr'))

      /* And one typed in a year before it, on the first month. */
      await user.keyboard('{Escape}')
      await user.clear(day)
      await user.type(day, '01062025')
      await user.click(
        within(must(day.closest('.datepicker'), 'the day’s picker')).getByRole('button', { name: sr.form.openCalendar }),
      )

      expect(shown()).toBe(formatMonth('2026-01', 'sr'))
    } finally {
      server.stop()
    }
  })

  it('takes a day of the other year on the morning of 1 January, while the server says both are open', async () => {
    /* The event of 2027, on the first day of 2028, with 2027 and 2028 open: New Year's Day on the event of the
       year just ended is the owner's exception, and the calendar shows both years. */
    const user = setupUser()
    const server = serving(undefined, undefined, [2027, 2028])

    try {
      renderAt(PATH, 'moderator', null, CHECKS_RESULTS, '2028-01-01')
      await screen.findByRole('heading', { level: 1, name: sr.leagueResults.forAnEvent })
      await user.type(eventBox(), 'Gradska')
      await user.click(await screen.findByRole('button', { name: eventSaid(AN_EVENT) }))
      await user.type(raceBox(), 'Novogodišnja')
      await user.type(screen.getByLabelText(/^Dužina/), '8')
      await user.type(screen.getByLabelText(/^Uspon/), '0')
      await user.type(screen.getByLabelText(/^Spust/), '0')
      await aRowFor(user)

      const day = screen.getByLabelText(/^Datum trke/)

      await user.clear(day)
      await user.type(day, '01012028')
      await save(user)

      await waitFor(() => expect(writes(server.asked)).toHaveLength(1))

      expect(writes(server.asked)[0]?.body).toMatchObject({ event: { id: AN_EVENT.id }, race: { date: '2028-01-01' } })
    } finally {
      server.stop()
    }
  })

  it('says the server’s refusal in its own words where a request got past the box', async () => {
    const user = setupUser()
    const server = serving(() => answering({ reason: 'theDayIsNotInTheEventsYear' }, 409))

    try {
      await open(user)
      await onTheEventOf2026(user)
      await save(user)

      expect(await screen.findByText(sr.leagueResults.refused.theDayIsNotInTheEventsYear)).toBeVisible()
    } finally {
      server.stop()
    }
  })
})

/**
 * A NAME OF ONE EDITION AND A DAY OF ANOTHER YEAR MAKE A NEW EDITION, ON THE SCREEN (owner, 23.10.2026, PDL
 * „Unos trke sa imenom događaja koji ima samo jedno izdanje, a dan trke je u drugoj godini, pravi novo
 * izdanje tog događaja, isto kao za ime sa više izdanja”). „Zimska liga” is of 2027 alone in the calendar
 * above, with one race, and typing its name exactly links it.
 */
describe('a name of one edition and a day of another year on the moderator’s own screen', () => {
  async function onTheOnlyEdition(user: ReturnType<typeof setupUser>): Promise<void> {
    /* Typed in another case than the calendar keeps it, which links it all the same. */
    await user.type(eventBox(), 'zimska LIGA')
  }

  async function aDayAndTheRest(user: ReturnType<typeof setupUser>, day: string): Promise<void> {
    const box = screen.getByLabelText(/^Datum trke/)

    await user.clear(box)
    await user.type(box, day)
    await user.clear(raceBox())
    await user.type(raceBox(), 'Zimska desetka')
    await user.type(screen.getByLabelText(/^Dužina/), '10')
    await user.type(screen.getByLabelText(/^Uspon/), '0')
    await user.type(screen.getByLabelText(/^Spust/), '0')
    await aRowFor(user)
  }

  it('sends a new event of the name, by the calendar’s spelling, on that day and in the town typed', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await onTheOnlyEdition(user)
      await aDayAndTheRest(user, '01062026')
      await typeATownTheCodebookKnows(user, 'Kranj', 'SI')
      await save(user)

      await waitFor(() => expect(writes(server.asked)).toHaveLength(1))

      expect(writes(server.asked)[0]?.path).toBe('/api/results/on-a-race-of-an-event')
      expect(writes(server.asked)[0]?.body).toMatchObject({
        event: { name: 'Zimska liga', date: '2026-06-01', city: 'Kranj', country: 'SI' },
        race: { name: 'Zimska desetka' },
      })
      expect(writes(server.asked)[0]?.body).not.toHaveProperty('event.id')
      expect(writes(server.asked)[0]?.body).not.toHaveProperty('race.date')
    } finally {
      server.stop()
    }
  })

  it('names the race for the event while its box is empty, sends that name, and takes it back with the day', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await onTheOnlyEdition(user)

      const day = screen.getByLabelText(/^Datum trke/)

      expect(raceBox()).toHaveValue('')

      await user.clear(day)
      await user.type(day, '01062026')

      expect(raceBox()).toHaveValue('Zimska liga')

      await user.clear(day)
      await user.type(day, '01062027')

      expect(raceBox()).toHaveValue('')

      await user.clear(day)
      await user.type(day, '01062026')

      expect(raceBox()).toHaveValue('Zimska liga')

      await user.type(screen.getByLabelText(/^Dužina/), '10')
      await user.type(screen.getByLabelText(/^Uspon/), '0')
      await user.type(screen.getByLabelText(/^Spust/), '0')
      await aRowFor(user)
      await typeATownTheCodebookKnows(user, 'Kranj', 'SI')
      await save(user)
      await waitFor(() => expect(writes(server.asked)).toHaveLength(1))

      expect(writes(server.asked)[0]?.body).toMatchObject({ race: { name: 'Zimska liga' } })
    } finally {
      server.stop()
    }
  })

  it('asks the town as a new event is asked, and does not say the day is wrong', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await onTheOnlyEdition(user)
      await aDayAndTheRest(user, '01062026')
      await save(user)

      expect(screen.getByText(sr.leagueResults.refused.theTownIsMissing)).toBeVisible()
      expect(screen.getByLabelText(/^Datum trke/)).not.toHaveAttribute('aria-invalid', 'true')
      expect(screen.queryByText(sr.leagueResults.refused.theDayIsNotInTheEventsYear)).toBeNull()
      expect(writes(server.asked)).toEqual([])
    } finally {
      server.stop()
    }
  })

  it('draws the town only while the day is in another year than the edition’s', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await onTheOnlyEdition(user)

      expect(screen.queryByLabelText(/^Mesto/)).toBeNull()

      const day = screen.getByLabelText(/^Datum trke/)

      await user.clear(day)
      await user.type(day, '01062026')

      expect(screen.getByLabelText(/^Mesto/)).toBeVisible()

      await user.clear(day)
      await user.type(day, '01062027')

      expect(screen.queryByLabelText(/^Mesto/)).toBeNull()
    } finally {
      server.stop()
    }
  })

  it('offers no race of the old edition under the new one’s, and does under the old one’s own', async () => {
    const user = setupUser()
    const server = serving()
    const theRaces = () => offered().filter((one) => one.startsWith('Zimska liga, prvo kolo'))

    try {
      await open(user)
      await onTheOnlyEdition(user)
      await user.type(raceBox(), 'Zimska')

      expect(theRaces()).toHaveLength(1)

      await user.clear(raceBox())

      const day = screen.getByLabelText(/^Datum trke/)

      await user.clear(day)
      await user.type(day, '01062026')
      /* The box already holds the event's name by now (a new edition's race is named for it), so what is
         typed is typed over an empty box: otherwise the list is empty for the wrong reason. */
      await user.clear(raceBox())
      await user.type(raceBox(), 'Zimska')

      expect(raceBox()).toHaveValue('Zimska')
      expect(theRaces()).toEqual([])
    } finally {
      server.stop()
    }
  })

  it('opens the calendar past the edition’s year, which a name of several editions does not', async () => {
    const user = setupUser()
    const server = serving()
    const shown = () => screen.getByText(/2026|2025|2027/, { selector: '.datepicker__bar strong' }).textContent

    try {
      await open(user)
      await onTheOnlyEdition(user)
      await user.click(
        within(must(screen.getByLabelText(/^Datum trke/).closest('.datepicker'), 'the day’s picker')).getByRole('button', {
          name: sr.form.openCalendar,
        }),
      )

      expect(shown()).toBe(formatMonth('2027-02', 'sr'))

      for (let press = 0; press < 2; press += 1) {
        await user.click(screen.getByRole('button', { name: sr.calendar.previousMonth }))
      }

      expect(shown()).toBe(formatMonth('2026-12', 'sr'))
      expect(screen.getByRole('button', { name: sr.calendar.previousMonth })).not.toHaveAttribute('aria-disabled')
    } finally {
      server.stop()
    }
  })

  it('still puts the race on the edition on the morning of 1 January, while both years are open, and asks no town', async () => {
    const user = setupUser()
    const server = serving(undefined, undefined, [2027, 2028])

    try {
      renderAt(PATH, 'moderator', null, CHECKS_RESULTS, '2028-01-01')
      await screen.findByRole('heading', { level: 1, name: sr.leagueResults.forAnEvent })
      await onTheOnlyEdition(user)
      await aDayAndTheRest(user, '01012028')

      expect(screen.queryByLabelText(/^Mesto/)).toBeNull()

      await save(user)
      await waitFor(() => expect(writes(server.asked)).toHaveLength(1))

      expect(writes(server.asked)[0]?.body).toMatchObject({ event: { id: 9505 }, race: { date: '2028-01-01' } })
    } finally {
      server.stop()
    }
  })
})

/**
 * A NAME OF TWO EDITIONS AND A DAY IN THE YEAR OF ONE OF THEM IS NOT SENT AS A NEW EVENT (owner, 22.10.2026,
 * answering the author's question before the code: „dugme ne pušta dok godina nije izabrana sa spiska,
 * rečenicom „Izaberi godinu sa spiska.” … godina bez izdanja i dalje pravi nov događaj”). „Gradska liga” is of
 * 2027 and of 2026 in the calendar above.
 */
describe('a name of several editions on the moderator’s own screen', () => {
  async function aNewEventNamed(user: ReturnType<typeof setupUser>, day: string): Promise<void> {
    await user.type(eventBox(), 'Gradska liga')
    await user.type(screen.getByLabelText(/^Datum/), day)
    await typeATownTheCodebookKnows(user, 'Kranj', 'SI')
    await user.type(screen.getByLabelText(/^Dužina/), '10')
    await user.type(screen.getByLabelText(/^Uspon/), '0')
    await user.type(screen.getByLabelText(/^Spust/), '0')
    await aRowFor(user)
  }

  it('asks for the year to be chosen from the list where the day is in the year of an edition, and sends nothing', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await aNewEventNamed(user, '01062026')
      await save(user)

      expect(eventBox()).toHaveAttribute('aria-invalid', 'true')
      expect(eventBox()).toHaveAccessibleDescription(new RegExp(sr.leagueResults.chooseTheYear.replace('.', '\\.')))
      expect(eventBox()).toHaveFocus()
      expect(writes(server.asked)).toEqual([])
    } finally {
      server.stop()
    }
  })

  it('sends a new event where the day is in a year with no edition', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await aNewEventNamed(user, '01062025')
      await save(user)

      await waitFor(() => expect(writes(server.asked)).toHaveLength(1))

      expect(writes(server.asked)[0]?.body).toMatchObject({ event: { name: 'Gradska liga', date: '2025-06-01' } })
    } finally {
      server.stop()
    }
  })
})

describe('the town of a new event on the moderator\'s own screen', () => {
  it('empties the country the town wrote as soon as the name stops being a town the codebook knows', async () => {
    /* Owner, 20.10.2026 (PDL, „Čim ukucano ime mesta prestane da odgovara šifarniku, država koju je
       prepoznavanje upisalo se prazni i čeka izbor"; PENDING 29216): the same field as on every other
       form, drawn here for an event typed by name that the calendar does not have. */
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await user.type(eventBox(), 'Jezerska trka')
      await typeATownTheCodebookKnows(user, 'Kranj', 'SI')
      await user.type(screen.getByLabelText(/^Mesto/), ' pod brdom')

      expect(screen.getByLabelText(/^Mesto/)).toHaveValue('Kranj pod brdom')
      expect(screen.getByLabelText(/^Država/)).toHaveValue('')
      expect(screen.getByLabelText(/^Država/)).toBeEnabled()
    } finally {
      server.stop()
    }
  })

  it('still takes the country back after the event of the calendar has taken the field away and given it back', async () => {
    /* Review of PR 610, round 1. The field is drawn only while no event of the calendar is chosen,
       and the town and the country stay in the block while it is not. What the field had written
       was remembered by the field, and the field was gone: back again, it held „Kranj" and
       Slovenia and no memory of having written them, so the hamlet that „Kranj pod brdom" is
       kept a country nobody had chosen. The memory is the block's now. */
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await user.type(eventBox(), 'Jezerska trka')
      await typeATownTheCodebookKnows(user, 'Kranj', 'SI')

      await user.clear(eventBox())
      await user.type(eventBox(), 'Zimska liga')

      expect(screen.queryByLabelText(/^Mesto/)).toBeNull()

      await user.type(eventBox(), ' 2')

      expect(screen.getByLabelText(/^Mesto/)).toHaveValue('Kranj')
      expect(screen.getByLabelText(/^Država/)).toHaveValue('SI')

      await user.type(screen.getByLabelText(/^Mesto/), ' pod brdom')

      expect(screen.getByLabelText(/^Mesto/)).toHaveValue('Kranj pod brdom')
      expect(screen.getByLabelText(/^Država/)).toHaveValue('')
      expect(screen.getByLabelText(/^Država/)).toBeEnabled()
    } finally {
      server.stop()
    }
  })

  it('does not take back a country the moderator chose himself, however the event comes and goes', async () => {
    /* The other side of the same decision: a country chosen by hand for a hamlet was never written
       by the name, so neither the letters after it nor the field leaving and returning take it back. */
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await user.type(eventBox(), 'Jezerska trka')
      await user.type(screen.getByLabelText(/^Mesto/), 'Xqzrtgrad')
      await user.selectOptions(screen.getByLabelText(/^Država/), 'BA')

      await user.clear(eventBox())
      await user.type(eventBox(), 'Zimska liga')
      await user.type(eventBox(), ' 2')
      await user.type(screen.getByLabelText(/^Mesto/), ' pod brdom')

      expect(screen.getByLabelText(/^Mesto/)).toHaveValue('Xqzrtgrad pod brdom')
      expect(screen.getByLabelText(/^Država/)).toHaveValue('BA')
    } finally {
      server.stop()
    }
  })
})

/**
 * THE MEMBERS AS THE ROWS OF A TABLE (owner, 28.11.2026: „Odobravam ekrane", the approved draft `08-unos-rezultata`;
 * 04.12.2026, PDL „Ekran „Unos rezultata za događaj” po nacrtu 08”). Where the rows stand is asked of Chrome
 * (`geometry/enterResults.geometry.ts`); what is asked here is what each row SAYS and does.
 *
 * <p><b>Nothing in a case is the only one of its kind:</b> three rows with three different members before the row
 * a case acts on, which is the middle one; the cursor is asked for on a fourth row added after two that already
 * hold a member; and the race to a limit has a limit of its own in the block, named with the same word as a box of
 * a row („Sati"), so a case that read the block would read a box of the same name.
 */
describe('the members as the rows of a table', () => {
  /** One member chosen in one row, by his number and the line of the list that names him. */
  async function chooseIn(user: ReturnType<typeof setupUser>, row: number, number: string, name: RegExp) {
    await user.type(screen.getByLabelText(`Član, ${String(row + 1)}. red`), number)
    await user.click(await screen.findByRole('option', { name }))
  }

  /** Three rows, „Vladan", „Relja" and „Anđelija" in that order. */
  async function threeMembers(user: ReturnType<typeof setupUser>) {
    await user.click(screen.getByRole('button', { name: /Dodaj člana/ }))
    await user.click(screen.getByRole('button', { name: /Dodaj člana/ }))
    await chooseIn(user, 0, '000001', /Vladan/)
    await chooseIn(user, 1, '000002', /Relja/)
    await chooseIn(user, 2, '000003', /Anđelija/)
  }

  const members = () => screen.getAllByLabelText(/^Član, \d+\. red$/).map((one) => one.getAttribute('value'))

  /** The names of the heads of the table, without the star the asked ones carry. */
  const heads = () =>
    within(screen.getByRole('table'))
      .getAllByRole('columnheader')
      .map((one) => (one.textContent ?? '').replace(/\*$/, ''))

  it('stands under „Rezultati", and names its columns by what the kind of the race asks, apart from the block’s limit', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)

      const results = screen.getByRole('group', { name: 'Rezultati' })

      expect(results).toContainElement(screen.getByRole('table'))
      expect(heads()).toEqual(['Član', 'Sati', 'Minuti', 'Sekunde'])

      await user.selectOptions(screen.getByLabelText(/^Vrsta trke/), 'time')

      expect(heads()).toEqual(['Član', 'Dužina (km)', 'Uspon (m)', 'Spust (m)'])
      /* The limit of the race is the block's, named „Sati" as the box of a row on a race of a length would be,
         and it is not in the table. */
      expect(results).not.toContainElement(screen.getByLabelText('Sati'))
      expect(within(results).getByLabelText('Dužina (km), 1. red')).toBeVisible()

      await user.selectOptions(screen.getByLabelText(/^Vrsta trke/), 'free')

      expect(heads()).toEqual(['Član', 'Dužina (km)', 'Uspon (m)', 'Spust (m)', 'Sati', 'Minuti', 'Sekunde'])
    } finally {
      server.stop()
    }
  })

  it('gives every box the number of its row, and takes the middle row away with the others in their order', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await threeMembers(user)

      const second = must(screen.getByRole('rowheader', { name: '2.' }).closest('tr'), 'the second row')

      expect(within(second).getByLabelText('Član, 2. red')).toHaveValue('Relja Momčilović (000002)')
      expect(within(second).getByLabelText('Sekunde, 2. red')).toBeVisible()

      await user.click(screen.getByRole('button', { name: 'Ukloni 2. red' }))

      expect(members()).toEqual(['Vladan Đurišić (000001)', 'Anđelija Vukotić (000003)'])
      expect(screen.getAllByRole('rowheader').map((one) => one.textContent)).toEqual(['1.', '2.'])
    } finally {
      server.stop()
    }
  })

  it.each([
    ['a press', async (user: ReturnType<typeof setupUser>, add: HTMLElement) => user.click(add)],
    [
      'Enter on the button',
      async (user: ReturnType<typeof setupUser>, add: HTMLElement) => {
        add.focus()
        await user.keyboard('{Enter}')
      },
    ],
  ])('puts the cursor on the member of the row it adds, after %s, and sends nothing', async (_, press) => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await threeMembers(user)

      const add = screen.getByRole('button', { name: /Dodaj člana/ })

      await press(user, add)

      expect(members()).toEqual(['Vladan Đurišić (000001)', 'Relja Momčilović (000002)', 'Anđelija Vukotić (000003)', ''])
      expect(screen.getByLabelText('Član, 4. red')).toHaveFocus()
      expect(writes(server.asked)).toEqual([])
    } finally {
      server.stop()
    }
  })

  it('saves on Enter in a box of a row, the seconds of the middle one, and adds no row', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await user.type(eventBox(), 'Gradska')
      await user.click(await screen.findByRole('button', { name: eventSaid(AN_EVENT) }))
      await user.type(raceBox(), 'Gradska liga')
      await user.click(await screen.findByRole('button', { name: /^Gradska liga, prvo kolo – / }))
      await threeMembers(user)

      for (const row of [1, 2, 3]) {
        await user.type(screen.getByLabelText(`Sati, ${String(row)}. red`), String(row))
      }

      await user.type(screen.getByLabelText('Sekunde, 2. red'), '5{Enter}')

      await waitFor(() => expect(writes(server.asked)).toHaveLength(1))

      expect(writes(server.asked)[0]?.path).toBe(`/api/races/${String(OF_A_LENGTH.id)}/results`)
      expect(writes(server.asked)[0]?.body).toEqual({
        rows: [
          { memberNumber: '000001', distanceKm: null, ascentM: null, descentM: null, seconds: 3600 },
          { memberNumber: '000002', distanceKm: null, ascentM: null, descentM: null, seconds: 7205 },
          { memberNumber: '000003', distanceKm: null, ascentM: null, descentM: null, seconds: 10800 },
        ],
      })
    } finally {
      server.stop()
    }
  })

  it('says what the box of a member takes while it is empty, on every row', async () => {
    const user = setupUser()
    const server = serving()

    try {
      await open(user)
      await user.click(screen.getByRole('button', { name: /Dodaj člana/ }))

      for (const one of screen.getAllByLabelText(/^Član, \d+\. red$/)) {
        expect(one).toHaveAttribute('placeholder', sr.leagueResults.memberPlaceholder)
      }
    } finally {
      server.stop()
    }
  })
})
