import { screen, waitFor, within } from '@testing-library/react'
import { arrivedResource, type ResourceName } from '../data/client'
import { must } from '../test/at'
import { inLeague, playTheHistoryAsLeagueSeasons } from '../test/leagueSeasons'
import { renderAt } from '../test/render'
import { theTableOfEvents } from '../test/theScreenOfEvents'
import { setupUser } from '../test/user'
import sr from '../i18n/sr.json'
import { serverThat } from '../test/serverAnswers'
import { SLOW } from '../test/slow'

/* A screen must wait only on the data it actually shows.
 *
 * Three screens have shipped combining a resource that no row on them ever
 * read. Because an error wins over loading in combineResources, on purpose, one
 * failed file turned a whole working page into an error message. Every one of
 * the three was found by eye, twice by review, which is not a method.
 *
 * These cases are the method: break a resource the screen never displays, and
 * the screen must still render. They fail the moment somebody widens one of
 * these screens back onto data it does not use. */

/** The two resources a screen may lose without the screen itself going. */
const BOTH: [ResourceName][] = [['races'], ['events']]

/** The one line of facts on the card of the first competition, whole. Since 21.11.2026 it reads
 *  „2027 · 8 događaja · 3 učesnika": the season, the events and the people, with no label before a
 *  number, so the three are told apart by their place in the line and not by a word. */
const facts = () =>
  must(document.querySelector('.leagues__facts'), 'the line of facts').textContent ?? ''

/** One of the three places of the line of facts: 1 is the events and 2 the people. A place that is
 *  still on its way is empty, one that never comes says „nepoznato", and one that arrived has a
 *  number and the word that fits it. */
const placeInFacts = (place: 1 | 2) => facts().split(' · ')[place]?.trim() ?? 'no such place'

/** Serves every resource off disk as usual, except the one named, which fails. */
function breakResource(name: ResourceName) {
  const real = globalThis.fetch

  globalThis.fetch = (async (input: RequestInfo | URL) =>
    String(input).endsWith(`/api/${name}`)
      ? new Response('greska', { status: 500 })
      : real(input))

  return () => {
    globalThis.fetch = real
  }
}

/** Serves every resource as usual, except the one named, which never arrives. */
function stallResource(name: ResourceName) {
  const real = globalThis.fetch

  globalThis.fetch = (async (input: RequestInfo | URL) =>
    String(input).endsWith(`/api/${name}`)
      ? new Promise<Response>(() => {})
      : real(input))

  return {
    restore: () => {
      globalThis.fetch = real
    },
  }
}

/**
 * WAITS UNTIL A FILE HAS REALLY LANDED, asked of the loader the screen renders from.
 *
 * **Three drafts, and the first two were the same mistake.** A case over a held file has
 * only ABSENCES to assert - no digit, no word - so every way of getting the timing wrong
 * fails green. The first draft read the screen one line after the heading, before any
 * file could have come back, and therefore said `the first render is empty` while
 * claiming `the screen is still waiting`. The second drained the fetch promises it had
 * served, which is a step too early: the screen waits on fetch, then on the parsed body,
 * then on a state change, and one macrotask in between put the case back where it
 * started, silently.
 *
 * `arrivedResource` is what the screen itself reads at render time, set after the body is
 * parsed. So this waits for the file the case does NOT hold, which is a POSITIVE anchor:
 * if it never lands the case fails loudly here rather than passing on an absence.
 *
 * **And it HANDS BACK what landed, so that waiting is load bearing.** A review measured the
 * version that returned nothing: emptied out, every case using it stayed green, because an
 * absence is satisfied by the first render either way. Each caller now asserts over what
 * came back, so a helper that stops waiting stops returning and the case says so.
 */
async function landed(first: ResourceName, ...rest: ResourceName[]): Promise<unknown[]> {
  await waitFor(() => {
    for (const name of [first, ...rest]) {
      expect(arrivedResource(name), `${name} never landed, so nothing below was measured`)
        .toBeDefined()
    }
  })

  return arrivedResource<unknown[]>(first) ?? []
}

/* The other half of the same idea, from the other end: a screen that loads a
 * part separately must not be covered while it waits for it.
 *
 * The sheet over the page is right for a screen that is waiting as a whole
 * (owner, 31.07.2026). Three screens open a second Resource inside their own,
 * and there the sheet undid the very thing the split was for: the name of the
 * record arrives first and is useful, and a sheet hid it until the heaviest half
 * landed. Two stacked sheets on one screen also took the page
 * to about 95% opaque and said "Učitavanje" twice. */
describe('a part of a screen waits without covering the page', () => {
  let restore = () => {}

  afterEach(() => {
    restore()
  })

  it('keeps the event readable while its races are still on their way', async () => {
    const stalled = stallResource('races')
    restore = stalled.restore
    renderAt('/sr/kalendar/jadovnicki-ultramaraton-2026')

    expect(await screen.findByRole('heading', { level: 1, name: /Jadovnički/ })).toBeVisible()
    // A sheet is a `.loader` that is not the inline one. There must be none.
    expect(document.querySelector('.loader:not(.loader--inline)')).toBeNull()
  })

  it('names each part it is waiting for rather than saying the same thing twice', async () => {
    const stalled = stallResource('results')
    restore = stalled.restore
    renderAt('/sr/kalendar/jadovnicki-ultramaraton-2026')

    await screen.findByRole('heading', { level: 1, name: /Jadovnički/ })
    const said = screen.getAllByRole('status').map((one) => one.textContent)

    /* Two parts of this screen wait on results, and the shell announces the
       page title, so three regions speak. Every one of them has to say
       something different, which is what the name is for. */
    expect(new Set(said).size).toBe(said.length)
    expect(said).toContain('Učitavanje: Rezultati članova')
  })

  it('draws the list of competitions while the heaviest file is still on its way', async () => {
    /* **Measured by a review on 07.09.2026, and it was a high finding.** The list read only
       `leagues.json` (1,9 KB) until that day; the number of entrants the owner asked for is worked
       out of the results (1,4 MB), the races (553 KB) and the events (373 KB), and waiting on all
       four put the whole screen under a full-page loader. What was behind that loader is what the
       owner had just moved onto this screen: the names of the competitions, their seasons, their
       terms and their prizes.

       So the number waits and the screen does not. Empty while the answer is coming, because a
       nought where the file has not arrived is the table telling a lie. */
    const stalled = stallResource('results')
    restore = stalled.restore
    renderAt('/sr/lige?sezona=2027')

    expect(await screen.findByRole('heading', { level: 2, name: /RunTrace liga/ })).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Propozicije' })).toBeVisible()
    /* And no plate over the page: an inline wait is a wait beside the words, not instead of
       them. */
    expect(document.querySelector('.loader:not(.loader--inline)')).toBeNull()
    /* Read off the line of facts as a whole, because the words and the number are two nodes: the
       word is a key of the dictionary and the number is a component that fills in behind it. */
    /* **Waited for what DID arrive, since 13.09.2026.** Read one line after the heading, this
       said only that the first render is empty, and a component that stopped waiting on the
       held file stayed green. Measured by a review on this very case. */
    expect(
      await landed('events', 'races', 'competitors'),
      'nothing landed, so the assertions below are about the first render',
    ).not.toHaveLength(0)

    expect(facts().split(' · '), 'the line of facts lost a place').toHaveLength(3)
    expect(placeInFacts(2), 'the number arrived while the file was held').toBe('')
    /* **And the third state, which this case went without until 13.09.2026.** Without it the
       two early branches can be swapped: a member whose results file died would read
       „Učesnika:" forever, told to wait for something that will never come, while
       everybody else read „nepoznato" over a file that was simply on its way. The copy of
       this case below was given the assertion and the original was not, so the class was
       swept in one of its two homes. */
    expect(placeInFacts(2), 'a file still on its way was reported as one that will not come').not
      .toBe('nepoznato')
  }, SLOW)

  it.each(BOTH)(
    'leaves the number of days empty while %s is still on the way',
    async (name) => {
      /* **The guard that came with the precedent, and did not come with the copy.** The number of
         days was written on 13.09.2026 in the shape of `Entrants` two cases above: three states,
         not two. The code was copied and this was not, and a review measured what that leaves
         open: the waiting state and the failed state could be swapped, or the waiting one deleted
         outright, and the whole suite stayed green.

         Both of those are lies a member reads. Deleted, every card says „Događaja: 0" for the
         whole load, so the portal claims no day counts towards any competition. Swapped, a member
         whose file failed sees nothing at all, while everybody else reads „nepoznato" over a file
         that is simply on its way.

         **Over BOTH files, since the next round.** The number is worked out of the races and the
         events, and asking about one of them left the other unmeasured: dropping the events out of
         the wait, or out of the failure, kept all 2767 cases green. */
      const stalled = stallResource(name)
      restore = stalled.restore
      renderAt('/sr/lige?sezona=2027')

      expect(await screen.findByRole('heading', { level: 2, name: /RunTrace liga/ })).toBeVisible()

      /* **And what DID arrive is waited for.** Read one line after the heading, this would say
         only that the first render is empty, and a component that stopped waiting on the held file
         would stay green. Measured by a review on this case, on 13.09.2026. */
      expect(
        await landed(name === 'races' ? 'events' : 'races'),
        'nothing landed, so the assertions below are about the first render',
      ).not.toHaveLength(0)

      expect(document.querySelector('.loader:not(.loader--inline)')).toBeNull()
      expect(facts().split(' · '), 'the line of facts lost a place').toHaveLength(3)
      expect(placeInFacts(1), 'the number arrived while the file was held').toBe('')
      expect(
        placeInFacts(1),
        'a file still on its way was reported as one that will not come',
      ).not.toBe('nepoznato')
    },
    SLOW,
  )

  /** The box of events reads both files and is open on arrival (owner, 03.11.2026), so a file
   *  that never arrives is said inside every box, and only there: the screen around it is not
   *  replaced by an error. Waited for, since the box says so when the request gives up. */
  async function theFailureStaysInTheBoxes(): Promise<void> {
    const boxes = await screen.findAllByRole('heading', { level: 3, name: 'Događaji i trke' })
    const said = await screen.findAllByRole('alert')

    expect(said).toHaveLength(boxes.length)
    for (const one of said) {
      expect(one.closest('.leagues__counting'), 'an error outside the box of events').not.toBeNull()
    }
  }

  it.each(BOTH)(
    'says the number of days is unknown rather than nought when %s never arrives',
    async (name) => {
      /* The other half, over both files for the same reason. A count of none where the file failed
         is the same lie in the other direction. */
      restore = breakResource(name)
      renderAt('/sr/lige?sezona=2027')

      expect(await screen.findByRole('heading', { level: 2, name: /RunTrace liga/ })).toBeVisible()

      /* **The other file has to have landed first**, or the word below has two homes and this
         case picks the wrong one. Measured on 13.09.2026: with the two branches swapped, a
         file that NEVER arrives leaves the number saying nothing, and this case still passed
         in 32 ms because the „nepoznato" it found came from the first render. */
      expect(
        await landed(name === 'races' ? 'events' : 'races'),
        'nothing landed, so the assertions below are about the first render',
      ).not.toHaveLength(0)

      await waitFor(() => {
        expect(placeInFacts(1)).toBe('nepoznato')
      })
      await theFailureStaysInTheBoxes()
    },
    SLOW,
  )

  it.each(BOTH)(
    'leaves the day count of an administered league empty while %s is still on the way',
    async (name) => {
      /* **The copy this guards, and the precedent right above it.** `pages/admin/AdminLeagues.tsx`
         carries its own `CountedDays`, rewritten on 28.09.2026 to read the panel's own races
         rather than the stale `eventIds` a competition was served with (PDL, 28.09.2026:
         „Popunim ovo ovako i onda se nista ne sacuva, nije se kreirala Liga sa ovim
         dogadjajem"). The rewrite copied the three-state shape proven two cases above -
         nothing while the calendar is on its way, „nepoznato" if it never comes, the count
         once it has - and did not copy a case measuring the first of the three. Without one,
         `return null` swapped for anything that draws (a tag saying „Bez događaja", the same
         lie in a smaller size the public list was corrected of on 13.09.2026) passed the
         whole admin suite green. */
      const stalled = stallResource(name)
      restore = stalled.restore
      renderAt('/sr/administracija/lige', 'superadmin')

      const table = await screen.findByRole('table', { name: 'Lige (administracija)' })

      /* **And what DID arrive is waited for**, the same positive anchor as above: read the
         instant the screen mounts, every row would still say nothing and the case would pass
         for having measured only the first render. */
      expect(
        await landed(name === 'races' ? 'events' : 'races'),
        'nothing landed, so the assertions below are about the first render',
      ).not.toHaveLength(0)

      /* The day column, found by the word its own header carries rather than by position, so
         a column added or reordered here fails loudly instead of silently measuring the
         wrong cell. */
      const heads = within(table).getAllByRole('columnheader')
      const dayColumn = heads.findIndex((head) => head.textContent === 'Događaja')

      expect(dayColumn, 'no column of the table is named "Događaja"').toBeGreaterThanOrEqual(0)

      /* **Rows of data, and it is measured rather than assumed.** Until 21.11.2026 each league in this
         table sat above a second `<tr>` carrying its folded panel of races in one cell spanning every
         column, and filtering on the cell count this table's own header defines is what told a row of
         data from a row of panel. The panel stands in the form of the competition now (PDL 21.11.2026),
         so no such row is drawn; the filter stays, because it is the same question and it costs
         nothing, and the case that the list draws none is `admin/leagueRaceModeration.test.tsx`'s. */
      const rows = within(table)
        .getAllByRole('row')
        .slice(1)
        .filter((row) => within(row).getAllByRole('cell').length === heads.length)

      expect(rows, 'no league row to measure the day column on').not.toHaveLength(0)

      for (const row of rows) {
        /* The FIRST LINE of the cell, which is where the count stands since 21.12.2026 (the screen „Lige” of two
           lines, `AdminLeagues.tsx`); the second carries „Dodaj trku”, and a card repeats the head of its column. */
        const cell = within(row).getAllByRole('cell')[dayColumn]?.querySelector('.two-lines__first')

        expect(
          cell?.textContent,
          'the day count, or the word for none of it, arrived while the file was held',
        ).toBe('')
      }
    },
    SLOW,
  )

  it('says so rather than counting nought when that file never arrives', async () => {
    /* The other half of the same finding. A count of none where the file failed is a lie in the
       other direction, and the word for it has to be a word. */
    restore = breakResource('results')
    renderAt('/sr/lige?sezona=2027')

    expect(await screen.findByRole('heading', { level: 2, name: /RunTrace liga/ })).toBeVisible()
    /* Waited for: the word arrives when the request gives up, which is a moment after the screen
       is drawn out of the small file it does wait on. */
    await waitFor(() => {
      expect(placeInFacts(2)).toBe('nepoznato')
    })
    /* And the screen is not replaced by an error: what failed is one number of one line. */
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  }, SLOW)

  it('names the competitions and reads their terms when the races cannot be loaded', async () => {
    /* **The third file this screen touches, since 13.09.2026.** The box of events and races reads
       the races (553 KB) and the events (373 KB); the names, the seasons, the terms and the
       prizes come out of the one small file. Waited for, a races file that failed would replace
       the whole screen with an error and take with it everything the owner moved here on
       07.09.2026.

       What the failed file costs is the inside of the box of events, which is open on arrival
       since 03.11.2026 (owner: „kutija treba da bude default otvorena"), so that box says so,
       inside itself, and nothing else on the screen does. */
    restore = breakResource('races')
    renderAt('/sr/lige?sezona=2027')

    expect(await screen.findByRole('heading', { level: 2, name: /RunTrace liga/ })).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Propozicije' })).toBeVisible()
    expect(screen.getByRole('heading', { level: 3, name: 'Događaji i trke' })).toBeVisible()
    expect(document.querySelector('.loader:not(.loader--inline)')).toBeNull()
    await theFailureStaysInTheBoxes()

    /* And the number of days says so rather than counting nought, the same way „Učesnika" does
       two cases above. Since 13.09.2026 that number is worked out of the races as well, so a
       races file that failed would otherwise have every competition on the screen claiming it
       counts no days at all. */
    await waitFor(() => {
      expect(placeInFacts(1)).toBe('nepoznato')
    })
  }, SLOW)

  it('keeps the front page readable while the president is still on his way', async () => {
    const stalled = stallResource('pages')
    restore = stalled.restore
    renderAt('/sr')

    expect(await screen.findByRole('heading', { level: 1 })).toBeVisible()
    expect(document.querySelector('.loader:not(.loader--inline)')).toBeNull()
  })
})

describe('a screen waits only on the data it shows', () => {
  /* The history in league seasons, because no season before 2027 is on the table or the
     top boards (`test/leagueSeasons.ts`). */
  playTheHistoryAsLeagueSeasons()

  let restore = () => {}

  afterEach(() => {
    restore()
  })

  it('draws the standing when the events cannot be loaded', async () => {
    restore = breakResource('events')
    renderAt(`/sr/tabela?sezona=${String(inLeague(2020))}`)

    expect(await screen.findByRole('table')).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('draws the competitor cards when the teams cannot be loaded', async () => {
    restore = breakResource('teams')
    renderAt('/sr/takmicari')

    expect(await screen.findByRole('list')).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('draws the competitor cards when the results cannot be loaded', async () => {
    /* The cards carried a count of races and the points until 03.10.2026, worked out of the
       results, so a results file that failed turned the whole page into an error message. They say
       who a member is and where from now, and that is all the page reads. */
    restore = breakResource('results')
    renderAt('/sr/takmicari')

    expect(await screen.findByRole('list')).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('draws the competitor cards while the results have not arrived', async () => {
    const stalled = stallResource('results')
    restore = stalled.restore
    renderAt('/sr/takmicari')

    expect(await screen.findByRole('list')).toBeVisible()
    expect(document.querySelector('.loader:not(.loader--inline)')).toBeNull()
  })

  it('does not ask for the results at all', async () => {
    /* The two cases above cannot tell a screen that has stopped reading the results from one that
       still reads them and throws the answer away: both draw the cards when the file fails or
       does not come. This asks the question itself. The members are asked for in the same case,
       so that an absence is the absence of a request from a screen that did make one. */
    const server = serverThat(() => null)
    restore = server.stop
    renderAt('/sr/takmicari')

    expect(await screen.findByRole('list')).toBeVisible()
    expect(server.asked.some((one) => one.path === '/api/competitors')).toBe(true)
    expect(server.asked.filter((one) => one.path.startsWith('/api/results'))).toEqual([])
  })

  it('names a competition when the races cannot be loaded', async () => {
    /* The page of a competition is its name, the control and the standing since 07.09.2026, and
       the standing is the part that needs the races. Waited for, a races file that failed would
       replace the whole page with an error, so a reader could not so much as read which
       competition they had opened, nor choose the other half of the field.

       What used to stand here was the column counting each event's races, and the word „nepoznato"
       it printed when the file failed. That table went with the owner's sentence of 07.09.2026
       („pa ni događaji koji ulaze u ligu"), and the two cases about that word went with it: there
       is no cell left that could say it, and the key is gone from the dictionary rather than left
       for somebody to find and put back. */
    restore = breakResource('races')
    renderAt('/sr/liga/runtrace-2027')

    expect(await screen.findByRole('heading', { level: 1, name: /RunTrace liga/ })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Žene' })).toBeVisible()
  })

  it('draws the events of administration when the results cannot be loaded', async () => {
    /* The fourth screen to ship this way, and the first inside administration.
       No row here shows a result: they are read only so that deleting an event
       takes its results with it. Waited for, a results file that failed replaced
       the screen, and with it every way of editing an event or a race, since the
       races moved inside the event on 06.08.2026. */
    restore = breakResource('results')
    renderAt('/sr/administracija/dogadjaji', 'superadmin')

    /* The screen „Događaji” since phase 4, which says the part that was not read and keeps the table (the plan of
       20.12.2026: „Greška pri učitavanju: Rečenica šta nije uspelo i dugme „Ponovi”; pretraga, izbor i mesto u spisku
       ostaju”). */
    const table = within(await theTableOfEvents(setupUser()))

    expect(screen.getByText(sr.eventTable.partNotRead)).toBeVisible()
    expect(table.getAllByRole('button', { name: /^Podaci događaja: / }).length).toBeGreaterThan(0)

    /**
     * AND THE DELETION IS OFFERED, WHICH IT WAS NOT UNTIL 28.09.2026.
     *
     * <p>This row used to hold the button back while the results were missing, and to say
     * which kind of missing it was, because the screen took the results down itself, one
     * at a time. It does not any more: `DELETE /api/events/{id}` is one statement and
     * `result_race_fk` cascades from the race. There is nothing left to wait for, and
     * waiting on the largest file the portal has in order to do nothing with it was the
     * whole of what the gate cost.
     *
     * <p>Owner, 28.09.2026, choosing between three outcomes he was priced: the button
     * works at once, and the number of results is said before the deletion is sent. The
     * number cannot be had here, so the question says so rather than guessing one - and a
     * file that FAILED and a file still on its way get one sentence between them, because
     * to somebody about to press they are the same fact.
     */
    expect(table.getAllByRole('button', { name: /^Obriši događaj / }).length).toBeGreaterThan(0)
  })

  it('offers to delete an event while its results are still on their way', async () => {
    /**
     * THE OTHER HALF OF READING THEM FOR WHAT THEY ARE WORTH, and it turned over on
     * 28.09.2026.
     *
     * <p>The row used to say what it was waiting for and draw no button, because the
     * deletion needed the results in hand: it took them down itself, so one sent before
     * the file arrived left them pointing at an event that was gone. The route takes the
     * event in one statement and the schema cascades the races and their results, so the
     * button has nothing left to wait for.
     *
     * <p>What is owed instead is the truth about what will go, and that number cannot be
     * had while the file is on its way. So the question says it is not known - never a
     * guess, and never nought, which would be a lie in the one direction that costs
     * something.
     */
    const stalled = stallResource('results')
    restore = stalled.restore
    renderAt('/sr/administracija/dogadjaji', 'superadmin')

    const table = within(await theTableOfEvents(setupUser()))

    expect(table.getAllByRole('button', { name: /^Obriši događaj / }).length).toBeGreaterThan(0)
    /* And the other control is there, so the row is a row rather than empty. */
    expect(table.getAllByRole('button', { name: /^Podaci događaja: / }).length).toBeGreaterThan(0)
  })

  /*
   * THREE CASES STOOD HERE, ABOUT THE SCHEDULE QUEUE'S OWN HOLD ON `races` AND `events`,
   * from the day that hold existed until PDL P10a, 22.09.2026 took the queue away the
   * same day: „Redova je pet, ne šest." The other half of the same rule - that a screen
   * must still fail on data it does show - is what the case below still holds, over a
   * screen that has not gone with the queue.
   */

  /* The other half of the same rule: a screen must still fail on data it does
   * show, so the cases above cannot be satisfied by swallowing every error. */
  it('still says so when the data a screen does show cannot be loaded', async () => {
    restore = breakResource('leagues')
    renderAt('/sr/liga/runtrace-2027')

    expect(await screen.findByRole('alert')).toHaveTextContent('Podaci se ne mogu učitati.')
  })
})
