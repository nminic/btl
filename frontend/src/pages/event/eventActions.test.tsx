import { SLOW } from '../../test/slow'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { at, first, inputElement, must } from '../../test/at'
import { moderatorWith, renderAt } from '../../test/render'
import { setupUser } from '../../test/user'
import { touchEveryRace } from '../../test/touchEveryRace'
import { loadResource } from '../../data/client'
import type { BtlEvent, Race, Result } from '../../data/types'
import { copiedRace } from './copiedRace'
import { fieldDate, shiftDate } from '../../forms/dateField'
import { nextSeason } from '../admin/nextSeason'
import { sayNo, sayYes, theSheet } from '../../test/deleteSheet'
import { answeredWith, did, serverThat, type Asked } from '../../test/serverAnswers'

/* What can be done with an event, from the event's own page (owner,
 * 03.08.2026): copied and deleted by whoever administers events, and reported a
 * result on by whoever is signed in.
 */

/**
 * How long a case in this file is given, which is twice what a case drawing one screen gets.
 *
 * **It also keeps the failure readable, and that part is measured rather than reasoned.**
 * `asyncUtilTimeout` stays at `SLOW` (`test/setup.ts`), below the case's own clock. Asking one
 * case here for a button that does not exist prints, on this clock,
 * `Unable to find role="button" and name "…"`; on `SLOW` the same miss prints
 * `Test timed out in 20000ms` and names nothing, because the query and the case die at the same
 * instant. That is the fault `publicScreens.test.tsx` answers with `SLOW / 4` from the other side.
 *
 * `SLOW` stays the one home of the number (ADL A31); this is derived from it rather than a
 * second threshold written out by hand. Named for what separates these cases from the one
 * screen case `SLOW` was written for, and not `WALKED`, which `member/oneQuestion.test.tsx`
 * already uses for a list of screens.
 */
const SEVERAL_SCREENS = SLOW * 2

/** An event with races on it, by the address the calendar links to. */
const EVENT = '/sr/kalendar/maraton-maratona-2015'
/** The same event, named for what it is where that matters, and one that runs over
 *  two mornings. The second is what the day column is drawn for. */
const ONE_DAY = EVENT
const TWO_DAYS = '/sr/kalendar/balkansko-prvenstvo-veterana-2021'
/** Twelve races of one name on one morning, four of which agree on the length as it
 *  is written, so this page is where a label that gives up too early is seen
 *  (data/raceLabel.ts). */
const TWELVE_RACES = '/sr/kalendar/btl-dezorijentiring-2018'

/** The table of races, which is the one named after them. */
function races(): HTMLElement {
  return screen.getByRole('table', { name: 'Trke' })
}

/**
 * THE NAME OF THE CROSS THAT DELETES THE EVENT, which is „Obriši: {name of the event}" since 25.10.2026 (it was „Brisanje").
 * Read off the served events and not written out, and by the name of the event and not by „Obriši:" alone: for whoever may
 * check results, every row of the results carries a cross of the same words, and the event's is the one named after the event.
 */
async function theDeletion(where: string = EVENT): Promise<string> {
  const events = await loadResource<BtlEvent[]>('events')
  const named = must(events.find((one) => one.slug === where.slice(where.lastIndexOf('/') + 1)), 'the event being read')

  return `Obriši: ${named.name}`
}

/** The bodies of the races a press made, in the order it made them. */
function racesMade(asked: Asked[]): Record<string, unknown>[] {
  return asked
    .filter((one) => one.path === '/api/races' && one.init?.method === 'POST')
    .map((one): unknown => JSON.parse(String(one.init?.body)))
    .flatMap((body) => (typeof body === 'object' && body !== null ? [Object.fromEntries(Object.entries(body))] : []))
}

async function openEvent(
  role: Parameters<typeof renderAt>[1],
  member: string | null = null,
  moderator?: Parameters<typeof renderAt>[3],
  where: string = EVENT,
) {
  const rendered = renderAt(where, role, member, moderator)
  await screen.findByRole('heading', { level: 1 })

  return rendered
}

/** The sheet that decides what an empty control box costs, read rather than
 *  quoted: the rule below turns on the name of a class, and a guard that writes
 *  that name by hand goes quiet the day the class is renamed. */
const rankingsCss = readFileSync(join(process.cwd(), 'src/pages/Rankings.css'), 'utf-8')

describe('who is offered what on an event', () => {
  it('offers a visitor nothing at all, and no column to put it in', async () => {
    await openEvent('visitor')

    for (const name of ['Kopiranje', await theDeletion()]) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }

    expect(screen.queryByRole('link', { name: 'Dodaj komentar' })).toBeNull()
    expect(screen.queryByRole('link', { name: /^Unesi rezultat/ })).toBeNull()
    /* And the table is four columns rather than five with an empty one: „tabela
       ostaje kraca za tu kolonu" (owner, 23.08.2026). */
    expect(
      within(races()).getAllByRole('columnheader').map((one) => one.textContent),
    ).toEqual(['Trka', 'Dužina', 'Uspon', 'Spust'])
  })

  it('names each race in the first column, not only the category it falls in', async () => {
    /* Owner, 23.08.2026: „u opisu događaja gde su izlistane trke nedostaje naziv trke
       u prvoj koloni." A race carries a name since isporuka 121, and this table was
       the one place that still read a race by the category it falls in.

       Measured on the one race in the data that carries a name of its own,
       „Mrazijada, polumaraton" under the event „Mrazijada": every other race is named
       after its event, so a table drawing the wrong one of the two looks right. */
    await openEvent('visitor', null, undefined, '/sr/kalendar/mrazijada-2020')

    const table = within(await screen.findByRole('table', { name: 'Trke' }))
    const first = must(table.getAllByRole('row')[1], 'the first race')

    expect(
      must(within(first).getAllByRole('cell')[0], 'the first cell').textContent,
      'the first column is not the name of the race',
    ).toBe('Mrazijada, polumaraton')
  })

  it('offers the superadmin the copy and the deletion', async () => {
    await openEvent('superadmin')

    expect(screen.getByRole('button', { name: 'Kopiranje' })).toBeVisible()
    expect(screen.getByRole('button', { name: await theDeletion() })).toBeVisible()
  })

  it('offers a moderator without the events neither of them', async () => {
    /* Rights are granular and this is the whole point of them: somebody trusted
       to judge results is not thereby trusted to delete a race weekend
       (rights.ts, PDL P21). */
    await openEvent('moderator', null, moderatorWith(['queue:results']))

    expect(screen.queryByRole('button', { name: 'Kopiranje' })).toBeNull()
    expect(screen.queryByRole('button', { name: await theDeletion() })).toBeNull()
  })

  it('offers a signed-in member the way in, once per race, in the table', async () => {
    /* It stood over the table until 23.08.2026 and asked which race afterwards.
       The owner had it moved into the rows, where the race is already decided,
       and the button over the table went with the question.

       Every row and not merely one: a column drawn with a button in the first
       row alone reads as a table where only the first race can be reported. */
    await openEvent('competitor', '000007')
    /* His way in is drawn once the server has named a season open for his report (PDL P9, 24.11.2026). */
    await within(races()).findAllByRole('link', { name: /^Unesi rezultat/ })

    const rows = within(races()).getAllByRole('row').slice(1)

    expect(rows.length).toBeGreaterThan(1)

    for (const row of rows) {
      expect(within(row).getByRole('link', { name: /^Unesi rezultat/ })).toBeVisible()
    }

    expect(screen.queryByRole('link', { name: 'Prijavi rezultat' })).toBeNull()
    expect(screen.queryByRole('button', { name: await theDeletion() })).toBeNull()
  })

  it('draws no control box at all where there is nothing to press', async () => {
    /* Being signed in stopped being enough on 23.08.2026, when the report moved
       into the rows of the table. What the row beside the name can still hold is
       the administrator's pair and the rating, and the rating asks for a result of
       one's own on this event.

       An empty box is not nothing: `.rankings--tooled:has(> .rankings__head-tool)`
       turns the head into a grid of `1fr auto` with a gap, so the heading loses
       16px to a control nobody can see. Measured on 23.08.2026 with the condition
       written as „signed in": the box was drawn with no children and the `h1` came
       out 1052px wide against 1068. */
    /* A member who did not run this one. `000007` did, so the rating is offered to
       them and there is a box to hold it; the reading that says anything is the one
       where a signed-in member has nothing at all. */
    await openEvent('competitor', '000001', undefined, ONE_DAY)

    const head = must(
      screen.getByRole('heading', { level: 1 }).closest('.rankings--tooled'),
      'the head of the event',
    )

    expect(
      head.querySelector('.rankings__head-tool'),
      'a control box is drawn for a member with nothing to press',
    ).toBeNull()

    /* And the same thing asked of the rule that really charges for it, because
       the line above cannot fail on its own: it passes when the box is absent and
       it passes just as quietly when the class is renamed and the box is drawn
       under the new name. Measured on 28.08.2026 by renaming it in
       `EventActions.tsx`: the line above stayed green while the empty box was in
       the head.

       The name is read out of the stylesheet rather than written here, so the two
       cannot drift apart. `Rankings.css` charges the sixteen pixels through
       `.rankings--tooled:has(> .X)`, so whatever `X` is there today is what has to
       be absent here, and a rename that reaches both places is measured while a
       rename that reaches only one takes the charge away with it.

       An earlier version of this asked instead for „no empty child", which was
       wrong in both directions and a review measured both: an empty child that is
       not the control box failed it while the stylesheet charged nothing, and a
       box under another name with one empty child inside it passed while the head
       carried one. */
    const charged = must(
      /\.rankings--tooled:has\(>\s*\.([\w-]+)\)/.exec(rankingsCss)?.[1],
      'the class the head is charged for',
    )

    expect(
      head.querySelector(`.${charged}`),
      'the box the stylesheet charges sixteen pixels for is drawn',
    ).toBeNull()
  })

  it('offers nothing on a race that has not been run yet', async () => {
    /* PDL P9 refuses a result dated in the future, and a race carries its own day,
       so on the Saturday of a weekend the Saturday races can be reported and the
       Sunday one cannot. A button that leads to a form which then refuses the date
       is a dead end the reader was invited into.

       Measured on 23.08.2026: with the day dropped from that decision, the whole
       suite stayed green while every race of every future event carried a button.
       This is the reading that says otherwise, and it needs a weekend to say it:
       one morning of an event cannot tell whether the decision reads the day at
       all. */
    renderAt(TWO_DAYS, 'competitor', '000007', undefined, '2021-09-17')

    await screen.findByRole('heading', { level: 1 })
    await within(races()).findAllByRole('link', { name: /^Unesi rezultat/ })

    const rows = within(races()).getAllByRole('row').slice(1)
    const offered = rows.map((row) => within(row).queryByRole('link', { name: /^Unesi rezultat/ }))

    /* Two races on the Friday and two on the Saturday after it. */
    expect(offered.filter(Boolean)).toHaveLength(2)
    expect(offered.filter((one) => one === null)).toHaveLength(2)
    /* And the column is still drawn, because some race on this event can be
       reported: what is empty is the cell, not the table. */
    expect(within(races()).getAllByRole('columnheader').map((one) => one.textContent))
      .toContain('Opcije')
  })

  it('offers an administrator who is also a member all three', async () => {
    /* An administrator runs too, so the two sets do not exclude one another. */
    await openEvent('superadmin', '000007')

    expect(screen.getByRole('button', { name: 'Kopiranje' })).toBeVisible()
    expect(screen.getByRole('button', { name: await theDeletion() })).toBeVisible()
    /* A link, because it leads to another screen, and in the table because that
       is where the race is (EventDetail.tsx). */
    expect(within(races()).getAllByRole('link', { name: /^Unesi rezultat/ }).length)
      .toBeGreaterThan(0)
  })
})

describe('reporting a result from the event', () => {
  it('names every way into the form for a different race', async () => {
    /* Twelve links reading „Unesi rezultat" and leading twelve places is one entry
       said twelve times in a screen reader's list of links, so each is named by its
       race (`pages/EventDetail.tsx`, WCAG 2.2 SC 2.4.4). That the naming really
       parts them is measured on the function that does it (`raceLabel`, in
       reportResult.test.tsx), and here on the page itself, because the page also
       chooses **what set** the race is named among and a right rule over the wrong
       set draws the same two links.

       This event because it is the hardest one in the file: twelve races, one name,
       one morning, and four lengths that agree once written the ordinary way. */
    renderAt(TWELVE_RACES, 'competitor', '000007')

    await screen.findByRole('heading', { level: 1 })

    const named = (await within(races()).findAllByRole('link', { name: /^Unesi rezultat/ }))
      .map((link) => must(link.getAttribute('aria-label'), 'what the row calls the race'))

    expect(named.length, 'the file no longer holds the event this is about').toBe(12)
    expect(new Set(named).size, `two links read the same: ${named.join(' / ')}`).toBe(12)
  })

  it('carries the race into the form, so it asks neither which event nor which race', async () => {
    const user = setupUser()
    const { router } = await openEvent('competitor', '000007')

    const row = must(within(races()).getAllByRole('row')[1], 'the first race')

    await user.click(await within(row).findByRole('link', { name: /^Unesi rezultat/ }))

    expect(router.state.location.pathname).toBe(`${EVENT}/prijava`)
    expect(router.state.location.search).toMatch(/^[?]trka=/)
    /* The form opens on it: the time is asked for, the race is not. */
    expect(await screen.findByLabelText(/Sati/)).toBeVisible()
    expect(screen.queryByLabelText(/^Trka/)).toBeNull()
  }, SEVERAL_SCREENS)
})

describe('a race carried into a copy of its event', () => {
  /* The record itself and not the screen, because the copy is the third place a
     race is written and only here can it be asked with a race the data has not
     got: every race in `public/mock/races.json` is a race of a length, so a copy
     measured through the table can only ever say what it says about a length.

     What this catches is a field left out. Nothing downstream can tell a race that
     never carried a kind from one that has none, so the copy would quietly become
     a race of a length the first time somebody saved it. */
  const timed: Race = {
    id: 1,
    eventId: 2,
    name: 'Šri Činmoj ultramaraton',
    renamed: true,
    date: '2026-09-19',
    kind: 'time',
    limitSeconds: 86_400,
    distanceKm: 0,
    ascentM: 0,
    descentM: 0,
    category: 'short',
    dots: ['ultra'],
  }

  it('is the same kind of race it was, and keeps the limit it was run to', () => {
    const copy = copiedRace(timed, 'e2', 365)

    expect(copy.kind).toBe('time')
    expect(copy.limitSeconds).toBe('86400')
  })

  it('names every field a race record has, so none is dropped on the way', () => {
    /* Both halves. „It has a kind" alone would pass on a record that had lost the
       length instead, and the whole point of the copy is that a race comes across
       entire. Compared against the race itself rather than a list written out here,
       which would be a second place to keep up to date. */
    const copy = copiedRace(timed, 'e2', 0)

    /* Every field a race has except the id, because a copy is a new race and gets a
       number of its own. The category is among them: it is worked out from the
       length rather than carried, which is what the other writer of a race record
       does (`admin/raceRows.ts`), and until 30.08.2026 the two disagreed and this
       case wrote the disagreement down as though it were a decision.

       And except the dots, which no writer of a race record writes: they are the
       server's answer about the results a race has (`CalendarApi.DOTS`, 16.10.2026),
       and a copy is a race nobody has run yet. */
    expect(Object.keys(copy).sort()).toEqual(
      Object.keys(timed)
        .filter((one) => one !== 'id' && one !== 'dots')
        .sort(),
    )
  })
})

describe('deleting an event', () => {
  /**
   * THE SHEET OF EVERY OTHER DELETION, IN PLACE OF `window.confirm` (owner, 25.10.2026, PDL „Odgovori od 25.10.2026 (noć):
   * prozor brisanja": „Strana događaja briše ceo događaj kroz isti prozor („Obriši događaj?" sa imenom i rečenicom o trkama
   * i rezultatima koji odlaze), umesto sistemske potvrde pregledača"). The browser's own question is never asked: the case
   * that presses the button holds that `window.confirm` is not called.
   */
  const noConfirm = () => vi.spyOn(window, 'confirm').mockReturnValue(true)

  it('asks in a sheet, naming the event and saying how many races and results go with it, and never through the browser', async () => {
    /* Nothing brings any of it back, and deleting an event of five races from a page
       showing one of them is easy to do by mistake. */
    const user = setupUser()
    const confirm = noConfirm()
    const server = serverThat(() => null)

    try {
      /* An event whose races and results are different numbers (2 and 5), so the count in the sentence has one source only. */
      const where = '/sr/kalendar/trka-za-decji-osmeh-2014'

      await openEvent('superadmin', null, undefined, where)

      const events = await loadResource<BtlEvent[]>('events')
      const mine = must(events.find((one) => one.slug === where.slice(where.lastIndexOf('/') + 1)), 'the event')

      await user.click(await screen.findByRole('button', { name: await theDeletion(where) }))

      const sheet = await theSheet('Obriši događaj?')

      /* THE EVENT, BY NAME, and the sentence about what goes with it, in the words the administration's list of events
         has (`admin.eventDeleteTakes`). Both are the sheet's DESCRIPTION too, so a reader hears them. */
      expect(within(sheet).getByText(mine.name)).toBeInTheDocument()
      /* THE NUMBERS ARE THIS EVENT'S: its races, and its results counted through them (`result_race_fk`), and not the
         number of every result there is. The races and the results are different numbers on this event, so a sentence that
         put one count in both places, or the two the wrong way round, says something else (owner, 25.10.2026, „imenuje i
         trke i rezultate"). */
      const itsRaces = new Set((await loadResource<Race[]>('races')).filter((one) => one.eventId === mine.id).map((one) => one.id))
      const going = (await loadResource<Result[]>('results')).filter((one) => itsRaces.has(one.raceId)).length

      expect(going, 'the case has results to count').toBeGreaterThan(0)
      expect(going, 'one number cannot tell the sources apart').not.toBe(itsRaces.size)
      expect(itsRaces.size, 'the case has races to count').toBeGreaterThan(1)
      expect(
        within(sheet).getByText(new RegExp(`^Ovim brišeš i ${String(itsRaces.size)} trk[aue] i ${String(going)} rezultata?\\.$`)),
      ).toBeInTheDocument()
      expect(sheet).toHaveAccessibleDescription(new RegExp(`${mine.name}.*Ovim brišeš i`))

      expect(confirm, 'the browser is not asked').not.toHaveBeenCalled()
      expect(server.asked.filter((one) => one.init?.method === 'DELETE')).toEqual([])

      /* Answered no, so the event is still on screen. */
      await sayNo(user, 'Obriši događaj?')

      expect(screen.getByRole('button', { name: await theDeletion(where) })).toBeVisible()
      expect(server.asked.filter((one) => one.init?.method === 'DELETE')).toEqual([])
    } finally {
      server.stop()
      confirm.mockRestore()
    }
  }, SEVERAL_SCREENS)

  it('asks the route once, for the event alone, and leaves for the month it was in, saying that it is gone', async () => {
    /**
     * ONE REQUEST AND NOT ONE PER RACE, WHICH IS THE WHOLE OF WHAT THE CASCADE BUYS.
     *
     * `DELETE /api/events/{id}` is one statement; `race_event_fk`,
     * `attending_event_fk` and `event_comment_event_fk` cascade from the event and
     * `result_race_fk` from the race. Until 28.09.2026 this button walked the races
     * and the results itself and filed each one as a SESSION deletion, which
     * `useLive` reads (`data/useResource.ts`): the event left the public calendar
     * for the rest of the visit while the row stood in the database and every other
     * visitor still saw it.
     *
     * So what is measured is the ADDRESS that was asked and the number of them. The
     * old case asked the portal whether the event was still drawn, and that question
     * can no longer be put here: the answer now lives on the server, and the served
     * file this suite reads is not it.
     */
    const user = setupUser()
    const confirm = noConfirm()
    /* Watching and answering the deletion alone, so the floor under it still replies. */
    const server = serverThat((_path, init) => (init?.method === 'DELETE' ? did() : null))

    try {
      const { router } = await openEvent('superadmin')
      const events = await loadResource<BtlEvent[]>('events')
      const mine = must(
        events.find((one) => one.slug === EVENT.slice(EVENT.lastIndexOf('/') + 1)),
        'the event being deleted',
      )
      const drawn = within(await screen.findByRole('table', { name: /Trke|trke/ }))
        .getAllByRole('row')
        .slice(1).length

      /* More than one race, so „one request" is a claim with something to be wrong
         about: on a single race event it would be the same number either way. */
      expect(drawn).toBeGreaterThan(1)

      await user.click(screen.getByRole('button', { name: await theDeletion() }))
      await sayYes(user, 'Obriši događaj?')

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/sr/kalendar')
      })

      expect(
        server.asked.filter((one) => one.init?.method === 'DELETE').map((one) => one.path),
        'the races and the results are the database s to take, not this screen s',
      ).toEqual([`/api/events/${String(mine.id)}`])
      expect(confirm, 'the browser is not asked').not.toHaveBeenCalled()

      /* The month the event was in, read off the record rather than written out: a
         month spelt here by hand would be a second home for the event's own day. */
      expect(router.state.location.search).toBe(`?mesec=${mine.date.slice(0, 7)}`)

      /* AND THE CALENDAR SAYS IT (PDL, 25.10.2026, „posle brisanja ide poruka kao na ostalim mestima"): drawn, once, and
         not in the clipped region, in the words the list of events in the administration says it in. */
      const said = await screen.findByText('Događaj je obrisan, sa svojim trkama i rezultatima.')

      expect(said).toHaveAttribute('role', 'status')
      expect(said.closest('.visually-hidden')).toBeNull()
    } finally {
      server.stop()
      confirm.mockRestore()
    }
  }, SEVERAL_SCREENS)

  it('says nothing on the calendar of a reader who comes to it any other way', async () => {
    renderAt('/sr/kalendar', 'superadmin')

    await screen.findByRole('heading', { level: 1 })

    expect(screen.queryByText('Događaj je obrisan, sa svojim trkama i rezultatima.')).toBeNull()
  }, SEVERAL_SCREENS)

  it('reads the calendar off the server again rather than the array it already had', async () => {
    /* The cache outlives this component and the deletion does not, so without
       `clearResourceCache` the calendar this press carries the reader to would draw
       the event out of the array fetched before it was deleted. Measured as a read
       that happens AFTER the write, which is the only order that says anything: the
       same address is read before it as a matter of course. */
    const user = setupUser()
    const confirm = noConfirm()
    const server = serverThat((_path, init) => (init?.method === 'DELETE' ? did() : null))

    try {
      await openEvent('superadmin')
      await user.click(screen.getByRole('button', { name: await theDeletion() }))
      await sayYes(user, 'Obriši događaj?')

      await waitFor(() => {
        expect(server.asked.findIndex((one) => one.init?.method === 'DELETE')).toBeGreaterThan(-1)
      })

      const wrote = server.asked.findIndex((one) => one.init?.method === 'DELETE')

      /* Asked as „did this become true", because the read happens when the calendar
         mounts and that is a render after the press rather than inside it. */
      await waitFor(() => {
        expect(
          server.asked
            .slice(wrote + 1)
            .filter((one) => (one.init?.method ?? 'GET') === 'GET')
            .map((one) => one.path),
          'the calendar was drawn from what this visit had already fetched',
        ).toContain('/api/events')
      })
    } finally {
      server.stop()
      confirm.mockRestore()
    }
  }, SEVERAL_SCREENS)

  it('says why when the route refuses, closes the sheet, takes nobody anywhere, and says nothing of a deletion', async () => {
    /* A deletion that did not happen must not read as one that did. The reader stays
       on the event, which is still there, and is told in his own language. */
    const user = setupUser()
    const confirm = noConfirm()
    const server = serverThat((_path, init) =>
      init?.method === 'DELETE' ? answeredWith(404) : null,
    )

    try {
      const { router } = await openEvent('superadmin')
      const cross = screen.getByRole('button', { name: await theDeletion() })

      await user.click(cross)
      await sayYes(user, 'Obriši događaj?')

      expect(await screen.findByRole('alert')).toBeVisible()
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
      })

      expect(router.state.location.pathname).toBe('/sr/kalendar/maraton-maratona-2015')
      expect(screen.getByRole('button', { name: await theDeletion() })).toBeVisible()
      /* THE FOCUS IS BACK ON THE CROSS THAT ASKED, where the sentence stands beside it. */
      expect(cross).toHaveFocus()
      expect(screen.queryByText('Događaj je obrisan, sa svojim trkama i rezultatima.')).toBeNull()

      /* A SECOND ATTEMPT TAKES THE OLD SENTENCE BACK while it is out: a refusal standing over a request that is on its way
         would be read as the answer to it. The second answer is held. */
      server.stop()
      const held = serverThat((_path, init) => (init?.method === 'DELETE' ? new Promise<Response>(() => undefined) : null))

      await user.click(cross)
      await sayYes(user, 'Obriši događaj?')
      await waitFor(() => {
        expect(held.asked.filter((one) => one.init?.method === 'DELETE')).toHaveLength(1)
      })
      expect(screen.queryByRole('alert')).toBeNull()
      held.stop()
    } finally {
      server.stop()
      confirm.mockRestore()
    }
  }, SEVERAL_SCREENS)
})


/* THE CASES OF THE COPY AND OF THE CHANGE THAT WALK INTO THE OLD LIST are read as a moderator who has the events: since
   20.12.2026 the superadmin is sent to the window „Podaci događaja” of the screen „Događaji” (the plan, „Faza 1”: „veze
   iz kalendara otvaraju prozor”), which `pages/admin/eventTableScreen.test.tsx` holds, and the old screen, which stays,
   is what every other reader who has the events is sent to. */
describe('copying an event', () => {
  it('opens the copy on its own form, at the date', async () => {
    /* The date is the one thing that is certainly wrong on a copy, which is what
       makes this worth a button: next season's calendar is this season's with
       the dates moved. */
    const user = setupUser()
    const { router } = await openEvent('superadmin', null, undefined)

    const name = must(screen.getByRole('heading', { level: 1 }).textContent, 'ime događaja')

    await user.click(screen.getByRole('button', { name: 'Kopiranje' }))

    expect(router.state.location.pathname).toBe('/sr/administracija/dogadjaji')
    /* The address names the event being copied FROM, which is the whole of what
       travels: until 28.09.2026 the press made the copy in the session first and sent
       its own identity along (`?zapis=`), so a record existed before anybody had said
       Sačuvaj and none of it survived a reload. */
    expect(router.state.location.search).toMatch(/kopija=/)

    const date = await screen.findByRole('textbox', { name: 'Datum' })

    expect(date).toHaveFocus()
    /* Everything else came across, so the only thing to do is the date. */
    expect(screen.getByLabelText(/Naziv događaja/)).toHaveValue(name)
  }, SEVERAL_SCREENS)

  it('offers a season on and a week on, both counted from the event copied', async () => {
    /* Owner, 23.08.2026: two buttons of the same height as the calendar's, in the
       row with the date, „+1y" chosen to begin with and „+1w" exactly seven days
       after the event being copied. His reason: „veoma zgodno za treninge i
       nedeljne trkice".

       And both always counted from that event, never from what the box holds now
       (owner, same day). That is the half that is easy to lose, and it is what makes
       a button mean one thing: after a day typed by hand, a press goes back to the
       count from the original, and two presses give what one press gives. */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')

    await openEvent('superadmin')

    /* Found by its address and not by its name: the same race is run every season,
       so eight events carry this name and only one of them is the morning open. */
    const copied = must(
      events.find((one) => one.slug === EVENT.slice(EVENT.lastIndexOf('/') + 1)),
      'the event being copied',
    )

    await user.click(screen.getByRole('button', { name: 'Kopiranje' }))

    const date = await screen.findByRole('textbox', { name: 'Datum' })
    const season = screen.getByRole('button', { name: '+1y' })
    const week = screen.getByRole('button', { name: '+1w' })

    /* A season on to begin with, which is the day the copy already carries. */
    expect(season).toHaveAttribute('aria-pressed', 'true')
    expect(week).toHaveAttribute('aria-pressed', 'false')

    await user.click(week)

    expect(date, 'a week on is not seven days after the event copied').toHaveValue(
      fieldDate(shiftDate(copied.date, 7)),
    )
    expect(week).toHaveAttribute('aria-pressed', 'true')
    expect(season).toHaveAttribute('aria-pressed', 'false')

    /* Pressed twice is pressed once. */
    await user.click(week)

    expect(date).toHaveValue(fieldDate(shiftDate(copied.date, 7)))

    /* And a day typed by hand does not become the thing the buttons count from. */
    await user.clear(date)
    await user.type(date, '01012099')
    expect(season).toHaveAttribute('aria-pressed', 'false')
    expect(week).toHaveAttribute('aria-pressed', 'false')

    await user.click(season)

    expect(date, 'the season on was counted from the day typed by hand').toHaveValue(
      fieldDate(nextSeason(copied.date)),
    )
  }, SEVERAL_SCREENS)

  it('keeps the structure: every race copied, and every copy on the copied event', async () => {
    /* What copying is for (owner, 03.08.2026): the races come across and hang
       off the copy, so next season's weekend is last season's weekend with the
       date moved rather than five races typed again.

       Counted under the copy itself, which is where a race is now seen at all
       (owner, 06.08.2026): a copied race that answers to no event is a race no
       screen on the portal draws, so the count under the copy is the whole
       proof. */
    const user = setupUser()

    await openEvent('superadmin', null, undefined)

    const races = within(await screen.findByRole('table', { name: 'Trke' }))
      .getAllByRole('row')
      .slice(1).length

    expect(races).toBeGreaterThan(1)

    const server = serverThat(() => null)

    try {
      await user.click(screen.getByRole('button', { name: 'Kopiranje' }))

      const date = await screen.findByRole('textbox', { name: 'Datum' })
      await user.clear(date)
      await user.type(date, '14032027')
      await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
      await screen.findByRole('status', { name: 'Sačuvano' })

      /* Counted in what the press made, under the event it made: until phase 4 the copy was opened again from the old
         list, which kept what this visit had written, and the window of the screen „Događaji” reads the server, which
         keeps nothing here. Every race of the source is made once, and every one under one event that is not the source. */
      const made = racesMade(server.asked)
      const under = new Set(made.map((one) => String(one.eventId)))
      const source = must(
        (await loadResource<BtlEvent[]>('events')).find((one) => one.slug === 'maraton-maratona-2015'),
        'the event copied',
      )

      expect(made).toHaveLength(races)
      expect(under.size).toBe(1)
      expect(under.has(String(source.id))).toBe(false)
    } finally {
      server.stop()
    }
  }, SEVERAL_SCREENS)

  it('never carries being featured across to the copy', async () => {
    /* Being singled out is a choice about this running of the race and not
       something the race carries (owner, 11.08.2026): next season's calendar is
       made by copying, and a copy that arrived already featured would put five
       events on the front page of a season nobody has planned yet. Copied off a
       featured event, which is the only way to tell the rule from the default. */
    const user = setupUser()

    renderAt('/sr/kalendar/beogradski-maraton-2027', 'superadmin')
    await screen.findByRole('heading', { level: 1 })
    await user.click(screen.getByRole('button', { name: 'Kopiranje' }))
    await screen.findByRole('textbox', { name: 'Datum' })

    expect(screen.getByLabelText(/^Istaknuto/)).toHaveValue('no')
  }, SEVERAL_SCREENS)

  it('writes nothing until the copy is saved, and the identity is the database s', async () => {
    /**
     * TWO HALVES OF ONE CHANGE, AND THE OLD CASE HERE COULD MEASURE NEITHER.
     *
     * It asked that pressing Kopiraj twice gave two different addresses, because the
     * press MADE a record and a suffix counted the races rather than the copies, so
     * two copies went in under one id. Nothing of that shape is left: the press makes
     * nothing at all and the address names the event being copied from, so pressing
     * twice gives the same address on purpose.
     *
     * What replaces it is the pair of facts that now carry the weight. Nothing is
     * written by the press - no request leaves at all - and the identity a saved copy
     * takes is the one the ROUTE handed back, which is what every later address for it
     * is built from.
     */
    const user = setupUser()
    const server = serverThat(() => null)

    try {
      const { router } = await openEvent('superadmin')

      await user.click(screen.getByRole('button', { name: 'Kopiranje' }))
      await screen.findByRole('textbox', { name: 'Datum' })

      expect(
        server.asked.filter((one) => (one.init?.method ?? 'GET') !== 'GET'),
        'the press wrote something, so a copy exists that nobody saved',
      ).toEqual([])
      expect(router.state.location.search).toMatch(/kopija=/)

      /* Moved off the day the copy opens on, which is next season's. This race is run
         every year, so the address that day builds is one another event already answers
         at and the form refuses it before anything is sent (`eventClash`). */
      const date = await screen.findByRole('textbox', { name: 'Datum' })

      await user.clear(date)
      await user.type(date, '14032027')
      await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
      await screen.findByRole('status', { name: 'Sačuvano' })

      const made = server.asked.filter(
        (one) => one.path === '/api/events' && one.init?.method === 'POST',
      )

      expect(made, 'one press of Sačuvaj is one event').toHaveLength(1)
      /* AND IT SAYS WHICH EVENT IT IS A COPY OF, which no field of the form shows (owner, PDL
         11.08.2026, „Kopiranje povezuje izdanja"): the event whose page the button is on, by its
         own identity and as a number. */
      const source = must(
        (await loadResource<BtlEvent[]>('events')).find((one) => one.slug === 'maraton-maratona-2015'),
        'the event copied',
      )

      expect(JSON.parse(String(made[0]?.init?.body)).copiedFrom).toBe(source.id)
      /* And the races went under the identity that came back, never under one counted
         on this side: `/api/races/-1` is the address the old overlay would have built,
         since `admin/raceIds.ts` counts DOWN from nought. */
      const under = server.asked
        .filter((one) => one.path === '/api/races' && one.init?.method === 'POST')
        .map((one) => Number(JSON.parse(String(one.init?.body ?? '{}')).eventId))

      expect(under.length, 'no races were sent, so this measures nothing').toBeGreaterThan(0)
      expect(under.every((one) => Number.isInteger(one) && one > 0)).toBe(true)
      expect(new Set(under).size, 'the mornings of one copy hang off one event').toBe(1)
    } finally {
      server.stop()
    }
  }, SEVERAL_SCREENS)

  it('opens the copy as a copy: named so, without the three it keeps, on next season', async () => {
    /* Three of the owner's own sentences from 23.08.2026, and none of them was
       measured by anything until a round said so: the whole of the screen could be
       taken out and the package stayed green.

       „Kopiranje dogadjaja treba da se zove u vrhu Kopiranje a ne Izmena, I ne
       treba da se pominju Mesto, Drzava, Vrsta dogadjaja nego se kopiraju po
       default-u. Istaknuto moze da ostane." And: „Datum treba automatski da postane
       proporcionalan datumu kopiranog dogadjaja u narednoj godini." */
    const user = setupUser()

    renderAt(EVENT, 'superadmin')

    await user.click(await screen.findByRole('button', { name: 'Kopiranje' }))

    /* The screen says what it is doing, rather than „Izmena", which was the truth
       about the record and not about the work. */
    expect(await screen.findByRole('form', { name: 'Kopiranje događaja' })).toBeVisible()

    /* The three it keeps are not put in question. */
    expect(screen.queryByLabelText(/^Mesto/), 'the copy is asked for its town').toBeNull()
    expect(screen.queryByLabelText(/^Država/), 'the copy is asked for its country').toBeNull()
    /* By the whole label and not by „Vrsta" alone: since 30.08.2026 every race in
       the table below carries a „Vrsta" of its own, and asking for the prefix finds
       those instead of finding nothing. */
    expect(screen.queryByLabelText(/^Vrsta događaja/), 'the copy is asked what kind it is').toBeNull()
    /* And the one that does change from season to season stays. */
    expect(screen.getByLabelText(/^Istaknuto/)).toBeVisible()

    /* The same place in next year's calendar, worked out from the day it was
       copied from. „Maraton maratona" of 2015 ran on the second Saturday of March;
       the second Saturday of March 2016 is the twelfth. */
    expect(screen.getByRole('textbox', { name: 'Datum' })).toHaveValue('12/03/2016')

    /* And every race under it moved by the same number of days, so two mornings
       stay two mornings. */
    for (const day of screen.getAllByLabelText(/^Datum, /)) {
      expect(inputElement(day).value, 'a race stayed in the season it was copied from')
        .toMatch(/\/2016$/)
    }
  }, SEVERAL_SCREENS)

  it('takes the races with it, and gives the copy an address of its own', async () => {
    /* Entering an event and its five races again by hand is the work this exists
       to remove, so a copy without the races is a button that saves nothing.

       The address is the other half. It was blank on anything entered by hand,
       so a record sat in the administration's list and answered nowhere; an
       event works it out from its own name and day now, and works it out again
       whenever either is changed (entityForms.ts, EntityEditor.tsx).

       What this cannot check yet is the copy on the calendar. Nothing the
       administration creates reaches a public screen at all, because those read
       the file and not what this visit has added to it; that is older and wider
       than this button and is written down as its own job. */
    const user = setupUser()
    await openEvent('superadmin', null, undefined)

    const races = within(await screen.findByRole('table', { name: 'Trke' }))
      .getAllByRole('row')
      .slice(1).length

    expect(races).toBeGreaterThan(1)

    const server = serverThat(() => null)

    try {
      await user.click(screen.getByRole('button', { name: 'Kopiranje' }))

      const date = await screen.findByRole('textbox', { name: 'Datum' })
      await user.clear(date)
      await user.type(date, '14032027')
      await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

      /* The address follows the year it was moved into, rather than the year it
         was copied from: an address is the name and the year since 10.08.2026, so
         an event put off a week inside its season keeps it. */
      const saved = await screen.findByRole('status', { name: 'Sačuvano' })

      expect(saved).toHaveTextContent('maraton-maratona-2027')

      /* And the races came across, counted in what the press made: until phase 4 they were counted in the row of the copy
         on the old list, which kept what this visit had written, and the window of the screen „Događaji” reads the server. */
      expect(racesMade(server.asked)).toHaveLength(races)
    } finally {
      server.stop()
    }
  }, SEVERAL_SCREENS)

  it('carries the name of a race into the copy, and that it was given by hand', async () => {
    /* A race renamed „Mrazijada, polumaraton" is still that next season, and one
       that only ever carried its event's name goes on following it (owner,
       23.08.2026). `renamed` is not decoration: a copy that comes across as „no"
       starts following its event again, so the first rename of the event undoes a
       choice the administrator made, without a trace.

       Measured on the one race in the data that carries a name of its own; a round
       measured that both of these lines could be taken out and all 2139 tests would
       pass. */
    const user = setupUser()
    await openEvent('superadmin', null, undefined, '/sr/kalendar/mrazijada-2020')

    const server = serverThat(() => null)

    try {
      await user.click(await screen.findByRole('button', { name: 'Kopiranje' }))

      const date = await screen.findByRole('textbox', { name: 'Datum' })
      await user.clear(date)
      await user.type(date, '05012031')
      await screen.findByRole('heading', { name: /^Trke na događaju/ })

      /* The rows of the copy say what came across, before the save as the old list said it after: the window of the
         screen „Događaji” reads the server, which keeps nothing here, so the copy is read in its own form. */
      const names = screen.getAllByLabelText(/^Trka,/).map((one) => inputElement(one).value)

      expect(names, 'the copy was handed the name of its event').toContain('Mrazijada, polumaraton')

      /* And it does not start following the event: renaming the event leaves it alone, which is only true if `renamed`
         came across as well. */
      const named = must(screen.getAllByLabelText(/^Naziv događaja/)[0], 'the name of the copy')

      await user.clear(named)
      await user.type(named, 'Drugo ime')

      expect(
        screen.getAllByLabelText(/^Trka,/).map((one) => inputElement(one).value),
        'the copy forgot that the race had been renamed by hand',
      ).toContain('Mrazijada, polumaraton')

      /* And the race is made with both, so the copy keeps them on the server. */
      await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
      await screen.findByRole('status', { name: 'Sačuvano' })

      expect(racesMade(server.asked).map((one) => [one.name, one.renamed])).toContainEqual(['Mrazijada, polumaraton', true])
    } finally {
      server.stop()
    }
  }, SEVERAL_SCREENS)

  it('lets a copied race that was never renamed go on following its event', async () => {
    /* The other half of the rule, and the half the guard above cannot reach: the
       event it measures on has exactly one race and that race is renamed, so
       `renamed: true` written flat into the copy passes it. A round measured that:
       with the flag hard-coded, all 2148 tests stayed green while every copied race
       stopped following its event.

       „Maraton maratona 2015" has four races and not one of them is renamed, so
       renaming the copy must move all four. */
    const user = setupUser()
    await openEvent('superadmin', null, undefined)

    await user.click(await screen.findByRole('button', { name: 'Kopiranje' }))

    const date = await screen.findByRole('textbox', { name: 'Datum' })
    await user.clear(date)
    await user.type(date, '14032032')
    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    /* Read in the form of the copy: until phase 4 the copy was saved and opened again from the old list, which kept what
       this visit had written; the window of the screen „Događaji” reads the server, which keeps nothing here. */
    const named = must(screen.getAllByLabelText(/^Naziv događaja/)[0], 'the name of the copy')

    await user.clear(named)
    await user.type(named, 'Novo ime')

    const names = screen.getAllByLabelText(/^Trka,/).map((one) => inputElement(one).value)

    expect(names.length).toBeGreaterThan(1)
    expect(
      names.every((one) => one === 'Novo ime'),
      `the copy stopped following its event: ${names.join(' | ')}`,
    ).toBe(true)
  }, SEVERAL_SCREENS)

  it('makes new races for a copy and never writes over the ones it came from', async () => {
    /**
     * THE FAULT THIS REPLACES IS GONE, AND THE ONE THAT TOOK ITS PLACE IS MEASURED HERE.
     *
     * The old case walked five screens: copy, copy, empty the first copy, copy again,
     * and then asked whether the third copy had taken the second one's races. It could,
     * because the identity of a copied race was COUNTED on this side
     * (`admin/raceIds.ts` counts down from nought) and a count goes back down while the
     * numbers do not. Nothing counts an identity any more - the database hands them out
     * - so that walk now measures the mock file rather than the portal, and it cannot be
     * written against a static one: this screen's overlay dies when the reader leaves it
     * and `clearResourceCache` sends the next mount to the server, which is the whole
     * point of the change.
     *
     * <p><b>What took its place is the one hazard the new path really has, and it is one
     * token wide.</b> The rows of a copy are the source event's rows, and they arrive
     * carrying the source races' identities. Left on them, every one would be sent as
     * `PUT /api/races/{id}` - so saving a copy would rename and move LAST season's races
     * and make none of its own, and the event it was copied from would come apart.
     * `copiedRows` blanks the identity, and this is what falls over when it stops.
     */
    const user = setupUser()
    const server = serverThat(() => null)

    try {
      await openEvent('superadmin')

      const races = await loadResource<Race[]>('races')
      const events = await loadResource<BtlEvent[]>('events')
      const source = must(
        events.find((one) => one.slug === EVENT.slice(EVENT.lastIndexOf('/') + 1)),
        'the event being copied',
      )
      const its = races.filter((one) => one.eventId === source.id).map((one) => String(one.id))

      /* More than one, so „none of them was touched" is a claim with something to be
         wrong about. */
      expect(its.length, 'the event copied has no races, so this measures nothing').toBeGreaterThan(
        1,
      )

      await user.click(screen.getByRole('button', { name: 'Kopiranje' }))

      const date = await screen.findByRole('textbox', { name: 'Datum' })

      /* Counted off the form the copy opened, which is what the press will really send.
         Read out of the file instead, the two disagreed by one: the length of the list
         is not the question, the rows are. */
      const rows = screen.getAllByLabelText(/^Dužina/).length

      expect(rows, 'the copy opened with no rows, so this measures nothing').toBeGreaterThan(1)

      await user.clear(date)
      await user.type(date, '14032027')
      await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
      await screen.findByRole('status', { name: 'Sačuvano' })

      /* The writes and not every mention of the address: `/api/races` is also the
         resource this screen READS, and a GET of it says nothing about what was saved. */
      const toRaces = server.asked.filter(
        (one) => one.path.startsWith('/api/races') && (one.init?.method ?? 'GET') !== 'GET',
      )

      /* Every one of them made, and not one of them addressed. */
      expect(toRaces.map((one) => `${one.init?.method ?? 'GET'} ${one.path}`)).toEqual(
        Array.from({ length: rows }, () => 'POST /api/races'),
      )
      expect(
        toRaces.filter((one) => its.some((was) => one.path === `/api/races/${was}`)),
        'a copy wrote over a race of the event it was copied from',
      ).toEqual([])
    } finally {
      server.stop()
    }
  }, SEVERAL_SCREENS)
})

/**
 * THE EVENT PRESSED ON, AND WHY IT IS THIS ONE (owner, 29.09.2026, „I DALJE NEMAM DUGME ZA
 * IZMENU NA NIVOU DOGADJAJA").
 *
 * <p>`maraton-maratona-2015` is the event every case below is about, and it is chosen for
 * what it cannot be confused with. Its identity is not its place: it stands at position 85
 * of the file and carries the number 86. It is not on the list the administration opens on,
 * because it ran in 2015 and that list is what is still ahead, so an address that opens the
 * first row, or that looks for it among the rows drawn, opens another event or none. Its
 * NAME is carried by eight editions and its DAY by the event after it in the file, so
 * neither alone says which event a form is open on, and the two together do. Every case that
 * asks which event is open asks both.
 *
 * <p><b>Compared whole and never searched.</b> An address is compared as the whole string and
 * the writes of a save as the whole set, in both directions: a search over either says „it
 * contains" of an address that names the wrong event.
 */
describe('changing an event', () => {
  /** The day the screens are read as where the list the administration opens on matters: the
   *  event ran before it, and everything on the list is on or after it. */
  const TODAY = '2026-08-04'
  /** An event that has not been run on that day, and is not the first row of the list either:
   *  it is only ever asked what its row offers, never which form it opens. */
  const AHEAD = '/sr/kalendar/podgoricka-desetka-2027'
  /** The name a control says, which for these is also what a reader is told it is called. */
  const textOf = (one: Element) => one.textContent ?? ''

  /** The event at an address, found by the address and never by its place in the file. */
  async function eventAt(address: string): Promise<BtlEvent> {
    const events = await loadResource<BtlEvent[]>('events')

    return must(
      events.find((one) => one.slug === address.slice(address.lastIndexOf('/') + 1)),
      `the event at ${address}`,
    )
  }

  /**
   * Waits until the row beside the name has been drawn or has been decided not to be, which
   * is the moment both files it waits for are here (`EventDetail.tsx`).
   *
   * A case that asks for the ABSENCE of a control has to ask after this and not after the
   * heading: the name arrives before the races and the results do, so a question put at the
   * heading is answered „nothing" by a row that simply has not come yet. The two tables are
   * what says so: the races are drawn once the races are here, and the results, of an event
   * that has some, once the results are here and the competitors beside them.
   */
  async function untilTheRowIsSettled(): Promise<HTMLElement> {
    await screen.findByRole('table', { name: 'Trke' })
    await screen.findByRole('table', { name: 'Rezultati članova' })

    return must(screen.getByRole('heading', { level: 1 }).parentElement, 'the head of the event')
  }

  it('is measured on an event that no other source of an event can pass for', async () => {
    const events = await loadResource<BtlEvent[]>('events')
    const mine = await eventAt(EVENT)

    expect(
      mine.date < TODAY,
      'the event is still ahead, so the list has it and a lookup there would find it',
    ).toBe(true)
    expect(
      events.filter((one) => one.name === mine.name && one.id !== mine.id).length,
      'no other edition carries the name, so the name alone would say which event is open',
    ).toBeGreaterThan(0)
    expect(
      events.filter((one) => one.date === mine.date && one.id !== mine.id).length,
      'no other event runs on the day, so the day alone would say which event is open',
    ).toBeGreaterThan(0)
    expect(events.indexOf(mine), 'its place in the file is its number').not.toBe(mine.id)
    expect(
      (await eventAt(AHEAD)).date > TODAY,
      'the event asked about below has been run, so the two sides of the day are not both drawn',
    ).toBe(true)
  })

  it('opens the form of THIS event with its own races, and leaves a clean address', async () => {
    const user = setupUser()
    const mine = await eventAt(EVENT)
    const its = (await loadResource<Race[]>('races')).filter((one) => one.eventId === mine.id)

    /* More than one, so „its own races" is a claim with something to be wrong about. */
    expect(its.length, 'the event has one race or none, so this measures nothing').toBeGreaterThan(
      1,
    )

    const { router } = renderAt(EVENT, 'superadmin', null, undefined, TODAY)

    await user.click(await screen.findByRole('button', { name: 'Izmena' }))

    expect(router.state.location.pathname).toBe('/sr/administracija/dogadjaji')
    /* Exactly the identity of this event and nothing else, compared whole. */
    expect(router.state.location.search).toBe(`?izmena=${String(mine.id)}`)

    /* The form the administration already has, open on a record that is already there: a
       change and not a copy, and the whole form and not the narrowed one a copy is asked. */
    expect(await screen.findByRole('form', { name: 'Izmena događaja' })).toBeVisible()
    expect(screen.queryByRole('form', { name: 'Kopiranje događaja' })).toBeNull()
    expect(screen.getByLabelText(/^Vrsta događaja/)).toBeVisible()

    /* THIS event, which takes the name and the day together (see the note over this block). */
    expect(first(screen.getAllByLabelText(/^Naziv događaja/))).toHaveValue(mine.name)
    expect(screen.getByRole('textbox', { name: 'Datum' })).toHaveValue(fieldDate(mine.date))

    /* And its own races beneath it, counted off the file. */
    const under = within(await screen.findByRole('region', { name: /^Trke na događaju/ }))

    expect(under.getAllByRole('group', { name: /^\d+\. trka$/ })).toHaveLength(its.length)

    /* Leaving the form leaves nothing behind in the address. Left in it, the address would
       name the event again the moment the form closed, and it would never close. */
    await user.click(screen.getByRole('button', { name: 'Zatvori' }))

    expect(await screen.findByRole('treegrid', { name: 'Događaji (administracija)' })).toBeVisible()
    expect(router.state.location.search).toBe('')
    expect(screen.queryByLabelText('Datum')).toBeNull()
  }, SEVERAL_SCREENS)

  it('offers all three, in this order, to whoever has the events', async () => {
    /* The order is the implementation's choice and not the owner's: his decision says the
       button stands beside the other two, and the three are pinned here so that moving one
       is a decision somebody takes and not a thing that happens. Whatever else the row holds
       comes after them, and what it holds is compared whole. */
    for (const [who, role, member, moderator, links] of [
      ['a superadmin', 'superadmin', null, undefined, []],
      ['a superadmin who ran it', 'superadmin', '000007', undefined, ['Dodaj komentar']],
      [
        'a moderator who has the events',
        'moderator',
        '000007',
        moderatorWith(['entity:events']),
        ['Dodaj komentar'],
      ],
    ] as const) {
      await openEvent(role, member, moderator)

      const head = await untilTheRowIsSettled()
      const buttons = ['Izmena', 'Kopiranje', 'Obriši']

      expect(
        within(head).queryAllByRole('button').map(textOf),
        `the buttons ${who} is offered`,
      ).toEqual(buttons)
      expect(
        within(head).queryAllByRole('link').map(textOf),
        `the links ${who} is offered`,
      ).toEqual([...links])

      const row = must(
        within(head).getByRole('button', { name: 'Izmena' }).parentElement,
        'the row of controls',
      )

      expect([...row.children].map(textOf), `the row ${who} is offered, in order`).toEqual([
        ...buttons,
        ...links,
      ])
      cleanup()
    }
  }, SEVERAL_SCREENS)

  it('offers it to nobody else, whatever else they are', async () => {
    /* Four kinds of somebody who is not offered it, each holding something that could be
       mistaken for the right: a right over ANOTHER entity, a right over a queue, a member
       who ran this very event, and nobody at all. Three of them are members of this event, so
       the row is drawn for them and its absence is about the right and not about the row. */
    for (const [who, role, member, moderator, links] of [
      [
        'a moderator who has another entity',
        'moderator',
        '000007',
        moderatorWith(['entity:leagues']),
        ['Dodaj komentar'],
      ],
      [
        'a moderator who has a queue',
        'moderator',
        '000007',
        moderatorWith(['queue:results']),
        ['Dodaj komentar'],
      ],
      ['a competitor who ran it', 'competitor', '000007', undefined, ['Dodaj komentar']],
      ['a visitor', 'visitor', null, undefined, []],
    ] as const) {
      await openEvent(role, member, moderator)

      const head = await untilTheRowIsSettled()

      expect(
        within(head).queryAllByRole('button').map(textOf),
        `the buttons ${who} is offered`,
      ).toEqual([])
      expect(
        within(head).queryAllByRole('link').map(textOf),
        `the links ${who} is offered`,
      ).toEqual([...links])
      cleanup()
    }
  }, SEVERAL_SCREENS)

  it('draws the three buttons and the link of the rating in one box, which is what gives them one size', async () => {
    /* Owner, 16.10.2026: „Dodaj komentar dugme gore levo je bezrazložno veliko. Treba da se
       alignuje sa ostalim dugmićima i naslovom". Three of the four are `<button>` and the
       fourth is a link, and the browser sizes the two differently unless the row says
       otherwise (`.event__actions` in `Profile.css`, measured in Chrome: 37px and 46,8px).
       The sheet is written for the box and a jsdom screen draws no sheet, so what is asked
       here is that all four stand in the box the sheet is written for, and
       `eventTableStyle.test.ts` asks what the sheet says about it. A link drawn outside it, or
       a button left out of it, is the fault back. */
    await openEvent('superadmin', '000007')

    const link = await screen.findByRole('link', { name: 'Dodaj komentar' })
    const box = must(link.closest<HTMLElement>('.event__actions'), 'the box that sets the size of the four')

    expect(within(box).queryAllByRole('button').map(textOf)).toEqual([
      'Izmena',
      'Kopiranje',
      'Obriši',
    ])
    expect(box, 'the box is not the shared row of controls').toHaveClass('rankings__head-tool')
  }, SEVERAL_SCREENS)

  it('offers it on an event still ahead too, where the rating is not offered', async () => {
    /* The way in depends on the right and on nothing else: an event still ahead is changed like
       one that ran (the calendar is changed forwards far more often than back), so the row holds
       it on either side of today. What does depend on the day is the rating, and that is what
       makes the count of controls differ between the sides: three here for a member who would
       be offered four on the event that ran. Asked of a member and not of an administrator
       alone, so the rating is the thing whose absence proves the day was read. */
    renderAt(AHEAD, 'superadmin', '000007', undefined, TODAY)

    await screen.findByRole('button', { name: 'Izmena' })

    /* The row is drawn whole or not at all, so it has settled the moment its first control is. */
    const head = must(screen.getByRole('heading', { level: 1 }).parentElement, 'the head')

    expect(within(head).queryAllByRole('button').map(textOf)).toEqual([
      'Izmena',
      'Kopiranje',
      'Obriši',
    ])
    expect(within(head).queryAllByRole('link').map(textOf)).toEqual([])
  }, SEVERAL_SCREENS)

  /* A BOUNDARY SINCE PHASE 4 OF „DOGAĐAJI”, written down and not decided: the address of the form is the screen „Događaji”,
     whose door is the superadmin's alone until the rights are carried over by page (the plan of 20.12.2026, „Jedno pravo po
     strani”), so a moderator who holds the events is still offered the buttons (`may('entity:events')`) and is turned away
     by the door. There are no moderators (owner, 20.12.2026), so this is measured for the superadmin. */
  it('lets through whoever is offered it: the door asks what the button asked', async () => {
    const user = setupUser()
    const mine = await eventAt(EVENT)
    const { router } = await openEvent('superadmin', null, undefined)

    await user.click(await screen.findByRole('button', { name: 'Izmena' }))

    expect(router.state.location.pathname).toBe('/sr/administracija/dogadjaji')
    /* Through the door and onto THIS event, which takes the name and the day together. */
    expect(await screen.findByRole('textbox', { name: 'Datum' })).toHaveValue(fieldDate(mine.date))
    expect(first(screen.getAllByLabelText(/^Naziv događaja/))).toHaveValue(mine.name)
  }, SEVERAL_SCREENS)

  it('sends whoever lacks the events to the front page, and the form goes with them', async () => {
    /* The door is the route table's and not this screen's (`routeObjects.tsx`), so the new
       address needs no door of its own and this only asks that the old one covers it. Three
       kinds of somebody, because the door asks two things: whether they are staff at all, and
       whether they hold this entity. */
    const mine = await eventAt(EVENT)

    for (const [role, member, moderator] of [
      ['moderator', null, moderatorWith(['entity:leagues'])],
      ['competitor', '000007', undefined],
      ['visitor', null, undefined],
    ] as const) {
      const { router } = renderAt(
        `/sr/administracija/dogadjaji?izmena=${String(mine.id)}`,
        role,
        member,
        moderator,
      )

      await waitFor(() => {
        expect(router.state.location.pathname, `where the ${role} ended`).toBe('/sr')
      })
      expect(router.state.location.search, `what the ${role} left in the address`).toBe('')
      expect(screen.queryByLabelText('Datum'), `a form drawn for the ${role}`).toBeNull()
      cleanup()
    }
  }, SEVERAL_SCREENS)

  it('draws the list, not a form, where the address names no event', async () => {
    /* Four values, each a different way of being wrong: an event that is not there, nothing
       at all, and two that a lookup by number would accept. `086` and `86abc` are the number
       of an event that IS there, which is what makes them worth asking about: the address of
       an event is its identity written the way it is written, and only that. */
    const server = serverThat(() => null)

    try {
      for (const named of ['999999', '', '086', '86abc']) {
        renderAt(`/sr/administracija/dogadjaji?izmena=${named}`, 'superadmin')

        expect(await screen.findByRole('treegrid', { name: 'Događaji (administracija)' })).toBeVisible()
        expect(screen.queryByRole('dialog'), `a window opened for izmena=${named}`).toBeNull()
        expect(screen.queryByLabelText('Datum'), `a form opened for izmena=${named}`).toBeNull()
        cleanup()
      }

      expect(
        server.asked
          .filter((one) => (one.init?.method ?? 'GET') !== 'GET')
          .map((one) => `${one.init?.method ?? 'GET'} ${one.path}`),
      ).toEqual([])
    } finally {
      server.stop()
    }
  }, SEVERAL_SCREENS)

  it('saves as a change of that event: one write for it, one for each of its races that was changed', async () => {
    /* The form is open on a record that is already there, so saving writes over it and
       makes no other. Opened as a NEW event holding the same values it looks identical, and
       differs only in this: it would make a second event, at the address of the first.

       Every race is changed first (owner, 20.10.2026, ADL „Čuvanje događaja šalje samo trke koje su
       promenjene"): a race nobody touched is not sent, and that is held in
       `admin/onlyTheRacesThatChanged.test.tsx`. This case is about the writes of the races that ARE
       sent: each one is a `PUT` at its own address, none is a `POST`, and none is for another event. */
    const user = setupUser()
    const mine = await eventAt(EVENT)
    const its = (await loadResource<Race[]>('races')).filter((one) => one.eventId === mine.id)
    const server = serverThat(() => null)

    try {
      renderAt(
        `/sr/administracija/dogadjaji?izmena=${String(mine.id)}`,
        'superadmin',
        null,
        undefined,
        TODAY,
      )

      await screen.findByRole('heading', { name: /^Trke na događaju/ })
      expect(await touchEveryRace(user)).toBe(its.length)
      await user.click(await screen.findByRole('button', { name: 'Sačuvaj' }))
      await screen.findByRole('status', { name: 'Sačuvano' })

      const wrote = server.asked.filter((one) => (one.init?.method ?? 'GET') !== 'GET')

      expect(
        wrote.map((one) => `${one.init?.method ?? 'GET'} ${one.path}`).sort(),
        'the writes of the save, as a whole set',
      ).toEqual(
        [
          `PUT /api/events/${String(mine.id)}`,
          ...its.map((one) => `PUT /api/races/${String(one.id)}`),
        ].sort(),
      )

      /* And it wrote the day of THIS event, as the route reads it. */
      const ofTheEvent = must(
        wrote.find((one) => one.path === `/api/events/${String(mine.id)}`),
        'the write of the event',
      )

      expect(JSON.parse(String(ofTheEvent.init?.body ?? '{}')).date).toBe(mine.date)
    } finally {
      server.stop()
    }
  }, SEVERAL_SCREENS)

  it('goes to the address of the language it is read in', async () => {
    const user = setupUser()
    const mine = await eventAt(EVENT)
    const { router } = renderAt(EVENT.replace('/sr/', '/en/'), 'superadmin')

    await user.click(await screen.findByRole('button', { name: 'Change' }))

    /* The superadmin's way: the window of the screen „Događaji” (the plan of 20.12.2026, „Faza 1”). */
    expect(router.state.location.pathname).toBe('/en/administracija/dogadjaji')
    expect(router.state.location.search).toBe(`?izmena=${String(mine.id)}`)
  }, SEVERAL_SCREENS)

  it('opens the copy where the address asks for a copy and a change at once', async () => {
    /* An address that meant something before `?izmena=` existed goes on meaning it.

       Measured on the record and not on the title alone, and that is the whole of this case:
       the heading is drawn from whether a copy is asked for, and the form under it from
       which of the two won, so the two can disagree, and a form that says „Kopiranje" over
       the OTHER event goes through a question put to the heading alone. That was measured:
       the first version of this case asked only that, and a mutation giving the change the
       win survived it. The copy of this event carries this event's name and the day a
       season on; the event named for the change has another name and runs on the very day
       this one did. So the name says which event and the day says which form, and neither
       says both. */
    const events = await loadResource<BtlEvent[]>('events')
    const mine = await eventAt(EVENT)
    const other = at(events, events.indexOf(mine) + 1)
    const copiedDay = fieldDate(nextSeason(mine.date))

    expect(other.name, 'one name for both, so the name says nothing about which won').not.toBe(
      mine.name,
    )
    expect(
      other.date,
      'the two run on different days, so the day alone would say which event is open',
    ).toBe(mine.date)
    expect(copiedDay, 'a copy keeps the day, so the day says nothing about the form').not.toBe(
      fieldDate(mine.date),
    )

    renderAt(
      `/sr/administracija/dogadjaji?kopija=${String(mine.id)}&izmena=${String(other.id)}`,
      'superadmin',
    )

    expect(await screen.findByRole('form', { name: 'Kopiranje događaja' })).toBeVisible()
    expect(screen.queryByRole('form', { name: 'Izmena događaja' })).toBeNull()
    expect(first(screen.getAllByLabelText(/^Naziv događaja/))).toHaveValue(mine.name)
    expect(screen.getByRole('textbox', { name: 'Datum' })).toHaveValue(copiedDay)
  }, SEVERAL_SCREENS)
})
