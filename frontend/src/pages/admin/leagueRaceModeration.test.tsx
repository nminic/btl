import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, screen, waitFor, within } from '@testing-library/react'
import axe from 'axe-core'
import { arrivedResource, clearResourceCache } from '../../data/client'
import { renderAt } from '../../test/render'
import { did, isResource, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { setupUser } from '../../test/user'
import { at, first, must } from '../../test/at'
import { ruleFor } from '../../test/stylesheet'
import { SLOW } from '../../test/slow'

/**
 * THE `+` THAT PUTS A RACE INTO A COMPETITION, AND THE CONTROL THAT TAKES ONE OUT
 * (PDL P15a and P28b point 7, owner 22. and 24.09.2026).
 *
 * **NOTHING IN THE FIXTURE IS THE ONLY ONE OF ITS KIND, AND THE AXES ARE COUNTED.**
 *
 * - **Three competitions**, and the one acted on is neither the first written nor the lowest
 *   key nor the only one of its season - so „this competition", „the first competition" and
 *   „the only one of 2027" are three different answers, and an address built off the wrong
 *   one is a different address.
 * - **A day of TWO races of which it counts ONE** (Beogradski maraton 2027, races 125 and
 *   126). That is the whole of B40 on a screen: „selekcijom događaja, selektujem automatski i
 *   sve njegove trke, a mogu i samo da selektujem neku od trka" (owner, 12.09.2026), and it
 *   is the one arrangement in which „the races it counts" and „the races of its days" give
 *   different lists.
 * - **A day it counts NOTHING of**, so the chooser is measurably offering days rather than
 *   repeating what is already counted.
 * - **A competition of ANOTHER season** beside it, so „the days of its own year" is a claim
 *   that can fail.
 * - **Nothing is read out of what was sent in.** Every assertion about a write reads the
 *   request the panel really made, off the recording server.
 */
describe('which races count towards a competition', () => {
  /** Beogradski maraton 2027, which runs over two mornings (mock, event 1133). */
  const OVER_TWO_MORNINGS = 1133

  const ITS_FIRST_RACE = 125

  /** Podgorička desetka 2027, one race, counted, under a day of its own (mock, event 1121). */
  const ANOTHER_COUNTED_RACE = 957

  /** Zimski noćni polumaraton 2027, one race, counted by nobody (mock, event 1122). */
  const A_DAY_NOBODY_COUNTS = 1122

  const THE_RACE_OF_THAT_DAY = 1590

  /* WHAT PARTS ONE RACE FROM ANOTHER ON THIS SCREEN, and it is never the name.
     `raceLabel` writes the race's own name and adds what tells it from the races beside it
     (`data/raceLabel.ts`); every race of a day starts out carrying its event's name, so the
     name is the same for both mornings of Beogradski maraton and is drawn a third time in
     the chooser below. The distance is what differs, and these three strings are the only
     things in this file that the assertions lean on.

     **A fourth stood here and is gone, and it is worth a line why.** It was the distance of
     the race chosen in the second box, used to say that a refused press entered nothing -
     and it could never have said that: the race a person chooses is drawn as an OPTION of
     that box, so its label is on the screen whether it was entered or not. What says the
     press entered nothing is that there is still one control to take a race out per race
     that counts, and that is what the case asks now. */
  const THE_SHORT_ONE = '2,5 km'

  const THE_MARATHON = '42,2 km'

  const THE_OTHER_COUNTED = '10,0 km'

  /** The competition every case acts on. Written second and keyed above the first. */
  const ACTED = 9

  const ITS_NAME = 'Druga liga 2027'

  /** The one that counts nothing yet, which is the state a competition made today is in. */
  const COUNTS_NOTHING = 7

  const NOTHING_YET = 'Prva liga 2027'

  /** And the one whose served answer names a day none of whose races it counts. */
  const DISAGREES = 15

  const DISAGREEING_NAME = 'Nesloga liga 2027'

  const LEAGUES = [
    { id: 7, slug: 'prva-2027', name: 'Prva liga 2027', season: 2027, rules: '', prizes: '',
      eventIds: [], raceIds: [] },
    /* THE RACES ARE ANSWERED IN AN ORDER THAT IS NOT THE ORDER THEY ARE DRAWN IN, and that
       is measured rather than tidy. The one every case acts on (race 125) is written SECOND
       here and is drawn SECOND as well - Podgorička desetka runs on 30 January and
       Beogradski maraton on 3 April - so „the race asked for", „the first the server
       answered with" and „the first on the screen" are three different numbers. Written the
       other way round, an address built out of `counted[0]` passed every case in this file
       (measured 24.09.2026, mutation Z2). */
    { id: ACTED, slug: 'druga-2027', name: ITS_NAME, season: 2027, rules: '', prizes: '',
      eventIds: [OVER_TWO_MORNINGS, 1121], raceIds: [ANOTHER_COUNTED_RACE, ITS_FIRST_RACE] },
    { id: 11, slug: 'stara-2019', name: 'Stara liga 2019', season: 2019, rules: '', prizes: '',
      eventIds: [], raceIds: [] },
    /* A season the calendar reaches no further than: the portal ships 1167 events and none
       of them is run in 2035. That is a real state and the first one every competition is
       in - made in October for next year, before a single day of it is entered - and it is
       the one arrangement in which the chooser has nothing to offer. */
    { id: 13, slug: 'buduca-2035', name: 'Buduća liga 2035', season: 2035, rules: '', prizes: '',
      eventIds: [], raceIds: [] },
    /* AND ONE WHOSE TWO FIELDS DISAGREE, which is the one arrangement in which „the count
       counts the DAYS the answer named" and „the count counts the days of the RACES it
       counts" give different numbers without anything being written at all. The generated
       file the portal still ships is exactly this shape - its three competitions name
       nineteen days between them and not one race - so this is real data rather than an
       invention.

       **TWO DAYS NAMED AND ONE COUNTED, rather than one named and none counted**, and that
       is a measured correction rather than a tidier fixture. Written the second way it read
       „Bez događaja", which is what THREE other competitions on this screen read, so the
       case that says the answer's own list is ignored was satisfied by any of them: swapping
       the row it asks about for `Prva liga 2027` left the whole file green (measured
       28.09.2026, mutation M17). One counted day gives it „1", which no other row on this
       screen says until something is written. */
    { id: DISAGREES, slug: 'nesloga-2027', name: 'Nesloga liga 2027', season: 2027, rules: '',
      prizes: '', eventIds: [OVER_TWO_MORNINGS, A_DAY_NOBODY_COUNTS], raceIds: [ITS_FIRST_RACE] },
  ]

  /**
   * The four competitions above in front of the disc reader, with whatever a case wants said
   * about a write. Everything else - the calendar and its races - goes on to the disc, which
   * is what keeps this measured against real data rather than against a fixture.
   */
  function serving(toAWrite: () => Response = did) {
    clearResourceCache()

    return serverThat((path) => {
      if (path === '/api/leagues') {
        return new Response(JSON.stringify(LEAGUES), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }

      /* EVERY OTHER RESOURCE GOES ON TO THE DISC, and that is what keeps these cases
         measured against the real calendar: the days and the races this panel offers are
         the portal's own 1167 events and 1612 races, not three rows written here. Asked
         through `isResource` rather than by name, so a fifteenth resource falls the same
         way on the day it is added. */
      return isResource(path) ? null : toAWrite()
    })
  }

  /**
   * Opens the form of a named competition, from the list, which is where its box now stands
   * (PDL, owner 21.11.2026: „u izmeni same lige, ispod polja Nagrade").
   */
  async function openTheFormOf(user: ReturnType<typeof setupUser>, name: string) {
    const table = within(await screen.findByRole('table', { name: 'Lige' }))
    const row = must(
      table.getAllByRole('row').find((one) => one.textContent?.includes(name)),
      `the row of ${name}`,
    )

    await user.click(within(row).getByRole('button', { name: `Otvori: ${name}` }))
  }

  /** And back to the list, where the count of days is read. */
  async function backToTheList(user: ReturnType<typeof setupUser>) {
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))
  }

  /** Opens the form of the competition every case acts on, and its box. */
  async function openTheBox() {
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    await openTheFormOf(user, ITS_NAME)
    await user.click(await screen.findByRole('button', { name: `Trke u ligi ${ITS_NAME}` }))

    return user
  }

  /**
   * The same four competitions, with one of the two big files refusing to come.
   *
   * The cell that counts days reads the races and the events, and neither of them is the
   * file the names and the seasons come out of. So a screen that waited on them would be a
   * screen a failed calendar replaces with an error, and a count of nought would be
   * this cell telling the same lie the whole branch is about, one file further back.
   */
  function servingWithout(broken: 'races' | 'events') {
    clearResourceCache()

    return serverThat((path) => {
      if (path === '/api/leagues') {
        return new Response(JSON.stringify(LEAGUES), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }

      if (path === `/api/${broken}`) {
        return new Response('greska', { status: 500 })
      }

      return isResource(path) ? null : did()
    })
  }

  /** What was written, and to where: the recording server's own account of it. */
  function writes(asked: Asked[]): { path: string; body: unknown; how: string }[] {
    return asked
      .filter((one) => one.init !== undefined && one.init.method !== undefined)
      .map((one) => ({
        path: one.path,
        how: String(one.init?.method),
        body: typeof one.init?.body === 'string' ? JSON.parse(one.init.body) : null,
      }))
      .filter((one) => one.how !== 'GET')
  }

  it('lists the races it counts and not the other race of the same day', async () => {
    const server = serving()

    await openTheBox()

    const box = must(
      document.getElementById(`league-moderation-${ACTED}`),
      'the box of the competition',
    )
    const said = box.textContent ?? ''

    /* The day is on the list because one of its races is counted, and the OTHER race of that
       same morning is not - which is the one difference between reading the races and
       reading the days.

       **Told apart by the DISTANCE and not by the day, and that is measured rather than
       chosen for looks.** Both races carry their event's own name and `raceLabel` adds
       whatever parts them, which here is 2,5 km against 42,2 km. The event's NAME is no
       discriminator at all: it is drawn again in the chooser below, so an assertion on the
       name alone passes whatever the list holds. */
    expect(said).toContain(THE_SHORT_ONE)
    expect(said).not.toContain(THE_MARATHON)
    expect(said).toContain(THE_OTHER_COUNTED)

    server.stop()
  }, SLOW)

  it("offers the races of a day in the owner's order, the longest first and the day not asked", async () => {
    /* PDL P6, 18.10.2026 (`data/raceOrder.ts`). The two mornings of Beogradski maraton are made
       two timed races here, 6 h on the first morning and 24 h on the second, and only for this
       case: so the order the chooser used until that day (the server's, by the morning), a list
       by the length (both carry nought) and the owner's are not one answer. The other cases read
       the calendar as it is. */
    clearResourceCache()

    const real: { id: number }[] = JSON.parse(
      readFileSync(join(process.cwd(), 'src/test/mock/races.json'), 'utf-8'),
    )
    const timed = real.map((race) =>
      race.id === ITS_FIRST_RACE
        ? { ...race, kind: 'time', limitSeconds: 6 * 3600, distanceKm: 0 }
        : race.id === 126
          ? { ...race, kind: 'time', limitSeconds: 24 * 3600, distanceKm: 0 }
          : race,
    )
    const server = serverThat((path) => {
      if (path === '/api/leagues' || path === '/api/races') {
        return new Response(JSON.stringify(path === '/api/races' ? timed : LEAGUES), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }

      return isResource(path) ? null : did()
    })
    const user = await openTheBox()

    await user.selectOptions(
      screen.getByLabelText('Događaj', { selector: `#league-moderation-${ACTED}-event` }),
      String(OVER_TWO_MORNINGS),
    )

    const offered = within(
      screen.getByLabelText('Trka', { selector: `#league-moderation-${ACTED}-race` }),
    )
      .getAllByRole('option')
      .map((one) => one.getAttribute('value'))

    /* The whole day first, which is the owner's own shortcut and not a race; then the 24 h of the
       second morning over the 6 h of the first. */
    expect(offered).toEqual(['', '126', String(ITS_FIRST_RACE)])

    server.stop()
  }, SLOW)

  it('the box is folded on arrival, named after its own competition, and points at its own panel',
    async () => {
      const server = serving()
      const user = setupUser()

      renderAt('/sr/administracija/lige', 'superadmin')

      await openTheFormOf(user, ITS_NAME)

      /* ONE BOX, AND IT IS THE ONE OF THE COMPETITION THAT WAS OPENED: not one per competition
         of the list, which is what stood here until 21.11.2026. */
      const toggles = await screen.findAllByRole('button', { name: /^Trke u ligi / })

      expect(toggles).toHaveLength(1)

      const toggle = must(toggles[0], 'the only control that opens a box')

      expect(toggle).toHaveAccessibleName(`Trke u ligi ${ITS_NAME}`)
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      expect(must(toggle.parentElement, 'what the button sits in').tagName).toBe('H2')
      /* Its own panel and not a neighbour's: the identity of THIS competition, which is neither
         the first of the list nor the only one of its season. */
      expect(toggle.getAttribute('aria-controls')).toBe(`league-moderation-${ACTED}`)

      server.stop()
    }, SLOW)

  /**
   * WHERE THE BOX STANDS, ASKED AS TWO THINGS (PDL, owner 21.11.2026: „U administraciji liga spisak
   * „Trke u ligi" više ne stoji ispod tabele liga, nego u izmeni same lige, ispod polja Nagrade").
   *
   * **Two sentences and two checks.** „Not under the table" is a question about the list; „in the form,
   * under the prizes" is a question about the form, and the order is read off the document and not off the
   * markup, with the containment asked as well (`compareDocumentPosition` sets `FOLLOWING` for a
   * descendant too).
   */
  describe('and it stands in the form of the competition, under the prizes, and nowhere else', () => {
    it('is not on the list of competitions at all', async () => {
      const server = serving()

      renderAt('/sr/administracija/lige', 'superadmin')

      const table = await screen.findByRole('table', { name: 'Lige' })

      /* Rows of data only: a header row and one row per competition, so a second row under each of
         them, which is where the box used to stand, is a row too many. */
      expect(within(table).getAllByRole('row')).toHaveLength(LEAGUES.length + 1)
      expect(screen.queryByRole('button', { name: /^Trke u ligi / })).not.toBeInTheDocument()

      server.stop()
    }, SLOW)

    it('follows the field of prizes and comes before the button that saves', async () => {
      const server = serving()
      const user = setupUser()

      renderAt('/sr/administracija/lige', 'superadmin')

      await openTheFormOf(user, ITS_NAME)

      const toggle = await screen.findByRole('button', { name: `Trke u ligi ${ITS_NAME}` })
      const form = must(toggle.closest('form'), 'the form of the competition')
      const prizes = within(form).getByLabelText(/^Nagrade/)
      const save = within(form).getByRole('button', { name: 'Sačuvaj' })

      expect(prizes.contains(toggle)).toBe(false)
      expect(prizes.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(
        toggle.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING,
        'the box stands after the button that saves',
      ).toBeTruthy()
      expect(toggle.contains(save)).toBe(false)

      server.stop()
    }, SLOW)

    it('is that of the competition that was opened, and of no other', async () => {
      const server = serving()
      const user = setupUser()

      renderAt('/sr/administracija/lige', 'superadmin')

      /* THE SECOND OF THE LIST AND NOT THE FIRST, so „this competition" and „the first one served"
         are different answers; and it is opened after another, so a box left over from the previous
         form is a second box. */
      await openTheFormOf(user, NOTHING_YET)
      await backToTheList(user)
      await openTheFormOf(user, ITS_NAME)

      expect(
        (await screen.findAllByRole('button', { name: /^Trke u ligi / })).map((one) =>
          one.getAttribute('aria-controls'),
        ),
      ).toEqual([`league-moderation-${ACTED}`])

      server.stop()
    }, SLOW)

    it('is not drawn for a competition that is being made, which has no identity to be written to',
      async () => {
        const server = serving()
        const user = setupUser()

        renderAt('/sr/administracija/lige', 'superadmin')

        await user.click(await screen.findByRole('button', { name: /^Nova liga/ }))
        await screen.findByRole('button', { name: 'Nazad na spisak' })

        expect(screen.queryByRole('button', { name: /^Trke u ligi / })).not.toBeInTheDocument()
        expect(document.querySelector('[id^="league-moderation-"]')).toBeNull()

        server.stop()
      }, SLOW)

    it('does not save the competition when a race is added, and does not save it for a race taken out',
      async () => {
        const server = serving()
        const user = await openTheBox()

        await user.selectOptions(
          screen.getByLabelText('Događaj', { selector: `#league-moderation-${ACTED}-event` }),
          String(OVER_TWO_MORNINGS),
        )
        await user.click(screen.getByRole('button', { name: 'Dodaj u ligu' }))
        await user.click(first(await screen.findAllByRole('button', { name: /^Izbaci trku/ })))

        /* THE BOX IS INSIDE THE FORM OF THE COMPETITION, and a press in it that also sent that form would
           be a write to `/api/leagues/{id}` that nobody asked for. The two writes are the two the panel
           makes and no third; the form is still open, saved by nothing. */
        await waitFor(() => {
          expect(writes(server.asked).map((one) => `${one.how} ${one.path}`)).toEqual([
            `POST /api/leagues/${ACTED}/races`,
            expect.stringMatching(new RegExp(`^DELETE /api/leagues/${ACTED}/races/`)),
          ])
        })
        expect(screen.queryByText('Sačuvano')).not.toBeInTheDocument()

        server.stop()
      }, SLOW)
  })

  it('sends the whole day when no single race is chosen, and counts every race of it',
    async () => {
      const server = serving()
      const user = await openTheBox()

      await user.selectOptions(
        screen.getByLabelText('Događaj', { selector: `#league-moderation-${ACTED}-event` }),
        String(OVER_TWO_MORNINGS),
      )
      await user.click(screen.getByRole('button', { name: 'Dodaj u ligu' }))

      expect(writes(server.asked)).toEqual([
        {
          path: `/api/leagues/${ACTED}/races`,
          how: 'POST',
          body: { eventId: OVER_TWO_MORNINGS },
        },
      ])

      /* The morning that was not counted before is counted now, which is what „every race of
         that day" means and what a write of ONE race would not do.

         **Counted by its CONTROLS and not by looking for the distance in the text**, and
         that is a measured correction rather than a preference: the races of the day a
         person has chosen are drawn as OPTIONS of the second box, so „42,2 km" is on this
         screen the moment the day is chosen and before anything is written. Read that way,
         a press that entered the EVENT'S key instead of its races passed (measured
         24.09.2026, mutation Z3). A control to take a race out is drawn once per race that
         really counts, so three of them is the whole claim. */
      const box = must(document.getElementById(`league-moderation-${ACTED}`), 'the box')
      const out = within(box).getAllByRole('button', { name: /^Izbaci trku/ })

      expect(out).toHaveLength(3)
      expect(out.map((one) => one.getAttribute('aria-label') ?? '').join(' ')).toContain(
        THE_MARATHON,
      )

      server.stop()
    }, SLOW)

  it('sends one race when one is chosen, and counts that one alone', async () => {
    const server = serving()
    const user = await openTheBox()

    await user.selectOptions(
      screen.getByLabelText('Događaj', { selector: `#league-moderation-${ACTED}-event` }),
      String(A_DAY_NOBODY_COUNTS),
    )
    await user.selectOptions(
      screen.getByLabelText('Trka', { selector: `#league-moderation-${ACTED}-race` }),
      String(THE_RACE_OF_THAT_DAY),
    )
    await user.click(screen.getByRole('button', { name: 'Dodaj u ligu' }))

    expect(writes(server.asked)).toEqual([
      {
        path: `/api/leagues/${ACTED}/races`,
        how: 'POST',
        body: { raceId: THE_RACE_OF_THAT_DAY },
      },
    ])

    server.stop()
  }, SLOW)

  /**
   * TWO PRESSES THE ROUTE ANSWERS BETWEEN ONE DRAW AND THE NEXT (PENDING „promena stize kao funkcija od
   * zatecenog" nema cuvara).
   *
   * <p>`LeagueRaceModeration.tsx` and `AdminLeagues.tsx` both say in prose that a change reaches the
   * screen as a function of what was counted, because two answers can land before the screen draws
   * again, and a second one worked out from the list THIS draw was given writes the first one's race
   * back. No case sent two presses between two draws, so reading the list of the draw in either
   * place passed (19 of 19, and 673 of 673 across the pages). The writes are held here until both
   * are out, then answered together in one go, which is the only order in which the two ways differ.
   *
   * <p>Asked in both directions, because they are two lines: the one that adds and the one that takes
   * out.
   */
  function servingAndHolding() {
    clearResourceCache()

    const held: (() => void)[] = []
    const server = serverThat((path, init) => {
      if (path === '/api/leagues') {
        return new Response(JSON.stringify(LEAGUES), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }

      if (isResource(path) || (init?.method ?? 'GET') === 'GET') {
        return null
      }

      return new Promise<Response>((resolve) => {
        held.push(() => {
          resolve(did())
        })
      })
    })

    return { server, answerAll: () => act(() => held.forEach((answer) => answer())), held }
  }

  it('keeps both races taken out when the route answers the two presses together', async () => {
    const { server, answerAll, held } = servingAndHolding()
    const user = await openTheBox()

    const box = must(document.getElementById(`league-moderation-${ACTED}`), 'the box')
    const out = within(box).getAllByRole('button', { name: /^Izbaci trku/ })

    expect(out, 'the competition counts two races, so there are two to take out').toHaveLength(2)

    for (const one of out) {
      await user.click(one)
    }

    await waitFor(() => {
      expect(held).toHaveLength(2)
    })
    await answerAll()

    await waitFor(() => {
      expect(within(box).queryAllByRole('button', { name: /^Izbaci trku/ })).toHaveLength(0)
    }, { timeout: 3000 })
    expect(within(box).getByText('Ovoj ligi još nije dodeljena nijedna trka.')).toBeVisible()

    server.stop()
  }, SLOW)

  it('keeps both races entered when the route answers the two presses together', async () => {
    const { server, answerAll, held } = servingAndHolding()
    const user = await openTheBox()
    const box = must(document.getElementById(`league-moderation-${ACTED}`), 'the box')
    const day = screen.getByLabelText('Događaj', { selector: `#league-moderation-${ACTED}-event` })

    await user.selectOptions(day, String(A_DAY_NOBODY_COUNTS))
    await user.click(screen.getByRole('button', { name: 'Dodaj u ligu' }))
    await user.selectOptions(day, String(OVER_TWO_MORNINGS))
    await user.click(screen.getByRole('button', { name: 'Dodaj u ligu' }))

    await waitFor(() => {
      expect(held).toHaveLength(2)
    })
    await answerAll()

    /* Two it counted already, one more of a day nobody counted, and the other morning of the day it
       counts one of: four, and a list worked out from the draw the first press was made in has
       three. */
    await waitFor(() => {
      expect(within(box).getAllByRole('button', { name: /^Izbaci trku/ })).toHaveLength(4)
    }, { timeout: 3000 })

    server.stop()
  }, SLOW)

  it('takes a race out of THIS competition and names it in the address', async () => {
    const server = serving()
    const user = await openTheBox()

    const box = must(document.getElementById(`league-moderation-${ACTED}`), 'the box')

    await user.click(
      within(box).getByRole('button', { name: /^Izbaci trku Beogradski maraton/ }),
    )

    expect(writes(server.asked)).toEqual([
      {
        path: `/api/leagues/${ACTED}/races/${ITS_FIRST_RACE}`,
        how: 'DELETE',
        body: {},
      },
    ])
    expect(box.textContent ?? '').not.toContain(THE_SHORT_ONE)
    /* And the other race it counts is still counted, which is what says the press reached
       one row rather than the list. */
    expect(box.textContent ?? '').toContain(THE_OTHER_COUNTED)

    server.stop()
  }, SLOW)

  it('draws the refusal the route named, in the words of that refusal', async () => {
    const server = serving(() => refused('theSeasonIsFrozen', 409))
    const user = await openTheBox()

    await user.selectOptions(
      screen.getByLabelText('Događaj', { selector: `#league-moderation-${ACTED}-event` }),
      String(A_DAY_NOBODY_COUNTS),
    )
    await user.click(screen.getByRole('button', { name: 'Dodaj u ligu' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sezona ove lige je zamrznuta. Trke se mogu samo izbaciti.',
    )
    /* And nothing was counted, so the list and the server do not disagree about a race that
       never went in.

       **Counted by its ROWS and not by looking for the race's words**, which is measured
       rather than a preference: the race chosen in the second box is drawn as an OPTION of
       that box, so its label is on this screen whether it was entered or not. What says it
       did not go in is that there is still one control to take a race out per race that
       counts, and there are still two of them. */
    const box = must(document.getElementById(`league-moderation-${ACTED}`), 'the box')

    expect(within(box).getAllByRole('button', { name: /^Izbaci trku/ })).toHaveLength(2)

    /* AND THE SECOND HALF OF THAT SENTENCE IS MEASURED AND NOT MERELY CLAIMED.
       „Izbacivanje i dalje radi" is the owner's own decision (PDL P15c: „Pod 2, mogu da je
       izbacim ručno"), and the route really does allow it after the freeze
       (`LeagueWriteApiTest.aRaceLeavesALeagueWhoseSeasonHasFrozen`). What is asked here is
       that the SCREEN goes on offering it: a panel that greyed the controls out after a
       refusal about adding would make the sentence a lie at the moment it is read.

       The sentence said „spisak trka se više ne menja" until 24.09.2026, which told a
       moderator the opposite of what he may do. */
    await user.click(first(within(box).getAllByRole('button', { name: /^Izbaci trku/ })))

    expect(writes(server.asked).map((one) => one.how)).toContain('DELETE')

    server.stop()
  }, SLOW)

  it('falls back to one sentence for a refusal it has no words for', async () => {
    /* A reason the dictionary does not carry, which is what a route added tomorrow answers
       with. The fallback is the whole reason `sentenceFor` asks the dictionary rather than
       carrying a list of the route's refusals. */
    const server = serving(() => refused('theSkyIsGreen', 409))
    const user = await openTheBox()

    await user.selectOptions(
      screen.getByLabelText('Događaj', { selector: `#league-moderation-${ACTED}-event` }),
      String(A_DAY_NOBODY_COUNTS),
    )
    await user.click(screen.getByRole('button', { name: 'Dodaj u ligu' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Portal nije prihvatio izmenu. Osveži stranu pa pokušaj ponovo.',
    )

    server.stop()
  }, SLOW)

  it('says so for an answer that names no reason at all', async () => {
    const server = serving(() => new Response(null, { status: 500 }))
    const user = await openTheBox()

    await user.selectOptions(
      screen.getByLabelText('Događaj', { selector: `#league-moderation-${ACTED}-event` }),
      String(A_DAY_NOBODY_COUNTS),
    )
    await user.click(screen.getByRole('button', { name: 'Dodaj u ligu' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Portal nije prihvatio izmenu.')

    server.stop()
  }, SLOW)

  it('offers the days of its own season and of no other', async () => {
    const server = serving()

    await openTheBox()

    const chooser = screen.getByLabelText('Događaj', {
      selector: `#league-moderation-${ACTED}-event`,
    })
    const offered = [...within(chooser).getAllByRole('option')].map((one) => one.textContent)

    expect(offered).toContain('Beogradski maraton')
    /* Mrazijada is 2019 and belongs to the competition two rows down. Offered here, a day of
       another year would be refused by the database and the administrator would be told his
       own screen had lied to him. */
    expect(offered.some((one) => one?.includes('Mrazijada'))).toBe(false)

    server.stop()
  }, SLOW)

  /* AN UNSCORED RACE COUNTS IN NO LEAGUE (PDL, 14.11.2026, „ekran administracije lige ne nudi nebodovane
     događaje i ima rečenicu za odbijanje `anUnscoredRaceIsNotInALeague`"). „Palićki triatlon" is the one
     unscored event of the sample, of 2027 like the competition, with a race on its day, so only its kind
     keeps it off the list; a scored race of the same season is on it. */
  it('offers no unscored race, which counts in no competition, beside the scored ones of its season', async () => {
    const server = serving()

    await openTheBox()

    const chooser = screen.getByLabelText('Događaj', {
      selector: `#league-moderation-${ACTED}-event`,
    })
    const offered = [...within(chooser).getAllByRole('option')].map((one) => one.textContent)

    expect(offered).toContain('Beogradski maraton')
    expect(offered.some((one) => one?.includes('Palićki triatlon'))).toBe(false)

    server.stop()
  }, SLOW)

  it('says in words that an unscored race counts in no competition where the route refuses one', async () => {
    const server = serving(() => refused('anUnscoredRaceIsNotInALeague', 400))
    const user = await openTheBox()

    await user.selectOptions(
      screen.getByLabelText('Događaj', { selector: `#league-moderation-${ACTED}-event` }),
      String(A_DAY_NOBODY_COUNTS),
    )
    await user.click(screen.getByRole('button', { name: 'Dodaj u ligu' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Nebodovana trka se ne računa ni u jednoj ligi, pa se ne može dodati.',
    )

    server.stop()
  }, SLOW)

  it('says so where the competition counts nothing yet and where its season has no days',
    async () => {
      const server = serving()
      const user = setupUser()

      renderAt('/sr/administracija/lige', 'superadmin')

      await openTheFormOf(user, 'Prva liga 2027')
      await user.click(await screen.findByRole('button', { name: 'Trke u ligi Prva liga 2027' }))

      const empty = must(document.getElementById('league-moderation-7'), 'the empty competition')

      expect(empty.textContent ?? '').toContain('Ovoj ligi još nije dodeljena nijedna trka.')
      /* And it still gets a chooser, because 2027 is a season the calendar has: an empty
         competition is a state to be filled rather than one to be apologised for. */
      expect(within(empty).getByRole('button', { name: 'Dodaj u ligu' })).toBeDisabled()

      /* AND THE OTHER SILENCE, WHICH IS A DIFFERENT ONE AND SAYS SO. A competition made for
         a season the calendar has not reached has nothing to be offered, and the two states
         are told apart here because they send an administrator to two different places: one
         is a list to be filled in, the other is a calendar to be entered first. */
      await backToTheList(user)
      await openTheFormOf(user, 'Buduća liga 2035')
      await user.click(await screen.findByRole('button', { name: 'Trke u ligi Buduća liga 2035' }))

      const ahead = must(document.getElementById('league-moderation-13'), 'the season ahead')

      expect(ahead.textContent ?? '').toContain(
        'U kalendaru nema nijednog događaja iz sezone 2035.',
      )
      expect(within(ahead).queryByRole('button', { name: 'Dodaj u ligu' })).toBeNull()

      server.stop()
    }, SLOW)

  /**
   * WHEN THE BROWSER HAS FORGOTTEN THE WORD OF THE TRIAL PERIOD (owner, 22.10.2026, ADL „portal to kaže
   * i nudi novu karticu"; 23.10.2026, PDL: the message „važi za svaki ekran koji upisuje [...] među njima
   * [...] odobravanje trka lige").
   *
   * **The words are written out and not read from the dictionary**, for the reason
   * `account/theSiteIsLocked.test.tsx` gives. Until 25.10.2026 this panel said „Osveži stranu pa pokušaj
   * ponovo" for it, which is the refresh the owner turned down, so that sentence is asked to be absent.
   *
   * **The axes, counted.** The lock and the portal's own 401 are one number and two answers. Adding a
   * race and taking one out are two writes of one panel. Two boxes are open, so a sentence drawn in every
   * panel is one too many. And a press that goes through after it takes the sentence away.
   */
  describe('when the site is locked against the press', () => {
    const SENTENCE =
      'Pregledač je zaboravio pristupnu šifru za probni period. Otvori portal u novoj kartici i ukucaj je tamo, pa se vrati ovde i pošalji ponovo; ono što si upisao je i dalje tu.'

    const OPEN = 'Otvori u novoj kartici'

    const REFRESH = 'Osveži stranu'

    /* HALF OF A CASE'S CLOCK FOR EVERY WAIT of these cases (`pages/admin/saveWhileSaving.test.tsx`), so a
       sentence never drawn, or drawn twice, fails on its assertion and not as a case that ran out of time
       (btl/CLAUDE.md, section 25). Measured: without it, three mutations of this panel were read as
       nothing at all, every case ending on the clock. */
    const HALF = SLOW / 2

    /** A 401 as the proxy gives it: no body, the challenge on it. */
    const theProxy = () =>
      new Response(null, { status: 401, headers: { 'www-authenticate': 'Basic realm="restricted"' } })

    /**
     * The same competitions, and each WRITE answered in turn by what the case hands in, the last one
     * again after that. Counted on the verb, because `serving` answers every request that is not a
     * resource with the same function, the read that hands out the token included, and a turn spent on
     * that read is a press answered with the wrong one.
     */
    function inTurn(...answers: (() => Response)[]) {
      clearResourceCache()
      let next = 0

      return serverThat((path, init) => {
        if (path === '/api/leagues') {
          return new Response(JSON.stringify(LEAGUES), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        }

        if (isResource(path)) {
          return null
        }

        if (init?.method === undefined || init.method === 'GET') {
          return did()
        }

        const answer = answers[Math.min(next, answers.length - 1)] ?? did

        next += 1

        return answer()
      })
    }

    async function chooseADay(user: ReturnType<typeof setupUser>) {
      await user.selectOptions(
        screen.getByLabelText('Događaj', { selector: `#league-moderation-${ACTED}-event` }),
        String(A_DAY_NOBODY_COUNTS),
      )
      await user.selectOptions(
        screen.getByLabelText('Trka', { selector: `#league-moderation-${ACTED}-race` }),
        String(THE_RACE_OF_THAT_DAY),
      )
    }

    it('says so in the box that was pressed, with the way to a new tab, and keeps what was chosen', async () => {
      const server = serving(theProxy)
      const user = await openTheBox()
      const box = must(document.getElementById(`league-moderation-${ACTED}`), 'the box')

      await chooseADay(user)
      await user.click(within(box).getByRole('button', { name: 'Dodaj u ligu' }))

      expect(await within(box).findByRole('alert', {}, { timeout: HALF })).toHaveTextContent(SENTENCE)
      expect(within(box).getByRole('link', { name: OPEN })).toHaveAttribute('href', '/sr')
      expect(box.textContent ?? '').not.toContain(REFRESH)
      /* ONCE ON THE SCREEN, so a sentence drawn in the form as well as in the box is one too many. */
      expect(screen.getAllByText(SENTENCE)).toHaveLength(1)
      /* „ono što si upisao je i dalje tu": the two choosers hold what was chosen. */
      expect(screen.getByLabelText('Događaj', { selector: `#league-moderation-${ACTED}-event` })).toHaveValue(
        String(A_DAY_NOBODY_COUNTS),
      )
      expect(screen.getByLabelText('Trka', { selector: `#league-moderation-${ACTED}-race` })).toHaveValue(
        String(THE_RACE_OF_THAT_DAY),
      )
      /* And nothing was counted. */
      expect(within(box).getAllByRole('button', { name: /^Izbaci trku/ })).toHaveLength(2)

      server.stop()
    }, SLOW)

    it('says so for a race taken out, which stays counted', async () => {
      const server = serving(theProxy)
      const user = await openTheBox()
      const box = must(document.getElementById(`league-moderation-${ACTED}`), 'the box')

      await user.click(within(box).getByRole('button', { name: /^Izbaci trku Beogradski maraton/ }))

      expect(await within(box).findByRole('alert', {}, { timeout: HALF })).toHaveTextContent(SENTENCE)
      expect(box.textContent ?? '').not.toContain(REFRESH)
      expect(within(box).getAllByRole('button', { name: /^Izbaci trku/ })).toHaveLength(2)

      server.stop()
    }, SLOW)

    it('says the session ended, with the way to sign in in a new tab, and not the lock or the refresh, when the portal itself answered 401 (owner, 06.12.2026)', async () => {
      const server = serving(() => new Response(null, { status: 401 }))
      const user = await openTheBox()

      await chooseADay(user)
      await user.click(screen.getByRole('button', { name: 'Dodaj u ligu' }))

      const box = must(document.getElementById(`league-moderation-${ACTED}`), 'the box')

      expect(await within(box).findByRole('alert', {}, { timeout: HALF })).toHaveTextContent(
        'U međuvremenu si odjavljen, pa ništa nije sačuvano. Prijavi se ponovo, pa pokušaj još jednom.',
      )
      expect(box.textContent ?? '').not.toContain(REFRESH)
      expect(screen.queryByText(SENTENCE)).not.toBeInTheDocument()
      expect(within(box).queryByRole('link', { name: OPEN })).not.toBeInTheDocument()

      const signIn = within(box).getByRole('link', { name: 'Otvori prijavu u novoj kartici' })

      expect(signIn).toHaveAttribute('href', '/sr/prijava')
      expect(signIn).toHaveAttribute('target', '_blank')
      /* „Upisano ostaje": the session ending is not a press that was taken, so the two choosers hold what was
         chosen, as they do under the lock above, and nothing was counted (review of PR 886, round 2). */
      expect(screen.getByLabelText('Događaj', { selector: `#league-moderation-${ACTED}-event` })).toHaveValue(
        String(A_DAY_NOBODY_COUNTS),
      )
      expect(screen.getByLabelText('Trka', { selector: `#league-moderation-${ACTED}-race` })).toHaveValue(
        String(THE_RACE_OF_THAT_DAY),
      )
      expect(within(box).getAllByRole('button', { name: /^Izbaci trku/ })).toHaveLength(2)

      server.stop()
    }, SLOW)

    it('takes the session sentence away when the next press goes through, with the way to sign in', async () => {
      const server = inTurn(() => new Response(null, { status: 401 }), did)
      const user = await openTheBox()

      await chooseADay(user)
      await user.click(screen.getByRole('button', { name: 'Dodaj u ligu' }))

      const box = must(document.getElementById(`league-moderation-${ACTED}`), 'the box')

      expect(await within(box).findByRole('alert', {}, { timeout: HALF })).toHaveTextContent('U međuvremenu si odjavljen')

      await user.click(within(box).getByRole('button', { name: 'Dodaj u ligu' }))

      await waitFor(() => {
        expect(within(box).getAllByRole('button', { name: /^Izbaci trku/ })).toHaveLength(3)
      }, { timeout: HALF })
      expect(screen.queryByText(/U međuvremenu si odjavljen/)).not.toBeInTheDocument()
      expect(within(box).queryByRole('link', { name: 'Otvori prijavu u novoj kartici' })).not.toBeInTheDocument()

      server.stop()
    }, SLOW)

    it('takes the session sentence away when the next press is refused by the lock, and the other way round', async () => {
      const server = inTurn(() => new Response(null, { status: 401 }), theProxy, () => new Response(null, { status: 401 }))
      const user = await openTheBox()

      await chooseADay(user)
      await user.click(screen.getByRole('button', { name: 'Dodaj u ligu' }))

      const box = must(document.getElementById(`league-moderation-${ACTED}`), 'the box')

      expect(await within(box).findByRole('alert', {}, { timeout: HALF })).toHaveTextContent('U međuvremenu si odjavljen')

      await user.click(within(box).getByRole('button', { name: 'Dodaj u ligu' }))

      /* The lock now, and the session's way to sign in is gone with its sentence. */
      expect(await within(box).findByText(SENTENCE, {}, { timeout: HALF })).toBeInTheDocument()
      expect(screen.queryByText(/U međuvremenu si odjavljen/)).not.toBeInTheDocument()
      expect(within(box).queryByRole('link', { name: 'Otvori prijavu u novoj kartici' })).not.toBeInTheDocument()

      await user.click(within(box).getByRole('button', { name: 'Dodaj u ligu' }))

      /* And the session again: the lock's sentence and its link are gone. */
      expect(await within(box).findByText(/U međuvremenu si odjavljen/, {}, { timeout: HALF })).toBeInTheDocument()
      expect(screen.queryByText(SENTENCE)).not.toBeInTheDocument()
      expect(within(box).queryByRole('link', { name: OPEN })).not.toBeInTheDocument()

      server.stop()
    }, SLOW)

    it('takes the sentence away when the next press goes through', async () => {
      const server = inTurn(theProxy, did)
      const user = await openTheBox()

      await chooseADay(user)
      await user.click(screen.getByRole('button', { name: 'Dodaj u ligu' }))

      const box = must(document.getElementById(`league-moderation-${ACTED}`), 'the box')

      expect(await within(box).findByRole('alert', {}, { timeout: HALF })).toHaveTextContent(SENTENCE)

      await user.click(within(box).getByRole('button', { name: 'Dodaj u ligu' }))

      await waitFor(() => {
        expect(within(box).getAllByRole('button', { name: /^Izbaci trku/ })).toHaveLength(3)
      }, { timeout: HALF })
      /* Two presses reached the server, so the second is what the sentence went away for. */
      expect(writes(server.asked).map((one) => one.how)).toEqual(['POST', 'POST'])
      expect(screen.queryByText(SENTENCE)).not.toBeInTheDocument()
      expect(within(box).queryByRole('link', { name: OPEN })).not.toBeInTheDocument()

      server.stop()
    }, SLOW)
  })

  /**
   * THE ROW OF THE LIST, WHICH IS WHERE THIS PANEL'S WRITES WERE NOT ARRIVING.
   *
   * **The owner met it on QA and read it as work lost** (28.09.2026: „Popunim ovo ovako i
   * onda se nista ne sacuva, nije se kreirala Liga sa ovim dogadjajem"). Nothing had been
   * lost: `league` held one row, `league_race` held four, and `GET /api/leagues` answered
   * with `raceIds` and `eventIds` both filled in. The count beside the name was drawing
   * `League.eventIds` off the answer this screen had been served BEFORE the panel wrote
   * anything, and for a competition made during the visit that field is the empty list a new
   * record is given and can never stop being. So the box listed four races under a count
   * saying „Bez dogadjaja".
   *
   * **Nothing in this file could see it, and that is the measurement rather than an
   * apology.** Every case here read the BOX, so the whole package stayed green while the row
   * above the box said the opposite. What the cases below add is the JOIN: one press, and
   * both the thing that lists and the thing that counts are read after it.
   */
  describe('and the count in the row says what the box in its form counts', () => {
    /** The row a competition is named in, which is the first one carrying its name. */
    async function rowOf(name: string): Promise<HTMLElement> {
      const table = within(await screen.findByRole('table', { name: 'Lige' }))

      return must(
        table.getAllByRole('row').find((one) => one.textContent?.includes(name)),
        `the row of ${name}`,
      )
    }

    /**
     * Waits for the cell that counts days to say a thing, in the row of a named competition.
     *
     * The fourth cell and not a search over the row: the season is in the third and „2027"
     * would answer a search for a number as readily as the count does.
     */
    async function theCountSays(name: string, words: string): Promise<void> {
      const cell = at(within(await rowOf(name)).getAllByRole('cell'), 3)

      await within(cell).findByText(words)
    }

    it('counts the days of the races it counts, and not the days the answer happened to name',
      async () => {
        const server = serving()

        renderAt('/sr/administracija/lige', 'superadmin')

        /* The one whose two fields disagree, with nothing written at all. `eventIds` names
           TWO days, `raceIds` names one race of one of them, and under V20 a competition's
           days ARE the days of its races - so a count reading the first says „2" and a count
           reading the second says „1".

           **„1" is a number no other row on this screen says at rest**, which is what makes
           this a claim about THIS competition rather than about the column: three of the five
           read „Bez događaja" and the fourth reads „2". */
        await theCountSays(DISAGREEING_NAME, '1')
        /* And the one beside it that counts two days still says so, so the smaller number is
           being worked out rather than drawn over everything. */
        await theCountSays(ITS_NAME, '2')

        server.stop()
      }, SLOW)

    it('moves the moment the route accepts a race, in the row that was written to and in no other',
      async () => {
        const server = serving()
        const user = setupUser()

        renderAt('/sr/administracija/lige', 'superadmin')

        await theCountSays(NOTHING_YET, 'Bez događaja')

        await openTheFormOf(user, NOTHING_YET)
        await user.click(await screen.findByRole('button', { name: `Trke u ligi ${NOTHING_YET}` }))

        await user.selectOptions(
          screen.getByLabelText('Događaj', {
            selector: `#league-moderation-${COUNTS_NOTHING}-event`,
          }),
          String(OVER_TWO_MORNINGS),
        )
        await user.click(screen.getByRole('button', { name: 'Dodaj u ligu' }))

        const box = must(
          document.getElementById(`league-moderation-${COUNTS_NOTHING}`),
          'the box of the competition that counted nothing',
        )

        /* THE TWO HALVES READ AFTER ONE PRESS, which is the whole of this case: the box lists
           both races of the morning that went in, and the count over it says the one day they
           are. Either one alone is what the package already had. */
        expect(within(box).getAllByRole('button', { name: /^Izbaci trku/ })).toHaveLength(2)
        /* The count is in the list, and the list is behind the form, so the reader goes back to it. */
        await backToTheList(user)
        await theCountSays(NOTHING_YET, '1')
        /* And the competition next to it has not moved, so the press reached one row rather
           than the column. */
        await theCountSays(ITS_NAME, '2')

        server.stop()
      }, SLOW)

    it('falls back to the words when the last race is taken out again', async () => {
      const server = serving()
      const user = await openTheBox()

      const box = must(document.getElementById(`league-moderation-${ACTED}`), 'the box')

      for (const out of [...within(box).getAllByRole('button', { name: /^Izbaci trku/ })]) {
        await user.click(out)
      }

      /* Both races gone is both DAYS gone, because a day is on the list only through a race
         of it. A count taken off the served `eventIds` would still be saying „2". */
      await backToTheList(user)
      await theCountSays(ITS_NAME, 'Bez događaja')

      server.stop()
    }, SLOW)

    it('empties the answer it was served, so the next screen to read a competition asks again',
      async () => {
        const server = serving()
        const user = await openTheBox()

        /* `POST /api/leagues/{id}/races` changes what `GET /api/leagues` answers with, and
           this was the third write on this screen and the only one that cleared nothing: the
           public list at `/lige` and this screen entered again both read that cached array.
           Read through `arrivedResource` rather than through a second screen, because what is
           being asked is about the cache itself. */
        expect(arrivedResource('leagues'), 'the competitions never landed').not.toBeUndefined()

        await user.selectOptions(
          screen.getByLabelText('Događaj', { selector: `#league-moderation-${ACTED}-event` }),
          String(A_DAY_NOBODY_COUNTS),
        )
        await user.click(screen.getByRole('button', { name: 'Dodaj u ligu' }))

        expect(arrivedResource('leagues')).toBeUndefined()

        server.stop()
      }, SLOW)

    it.each([['races'], ['events']] as const)(
      'says the count is unknown rather than nought when the %s never arrive',
      async (broken) => {
        const server = servingWithout(broken)

        renderAt('/sr/administracija/lige', 'superadmin')

        /* A count of NOUGHT over a file that failed is the same lie this whole branch is
           about, one file further back: „Bez događaja" would be the screen saying a
           competition counts nothing when what it really knows is nothing. The word is the
           one the public list already uses for it (`pages/Leagues.tsx`, 13.09.2026). */
        await theCountSays(ITS_NAME, 'nepoznato')
        /* And the screen itself is not replaced by an error: what failed is one number in one
           column, and the names, the addresses and the seasons come out of a different file
           altogether. */
        expect(screen.queryByRole('alert')).not.toBeInTheDocument()
        expect(await screen.findByRole('table', { name: 'Lige' })).toBeVisible()

        server.stop()
      },
      SLOW,
    )

    it('keeps the races entered during a visit when the form is closed and opened again',
      async () => {
        const server = serving()
        const user = setupUser()

        renderAt('/sr/administracija/lige', 'superadmin')

        await openTheFormOf(user, NOTHING_YET)
        await user.click(await screen.findByRole('button', { name: `Trke u ligi ${NOTHING_YET}` }))
        await user.selectOptions(
          screen.getByLabelText('Događaj', {
            selector: `#league-moderation-${COUNTS_NOTHING}-event`,
          }),
          String(OVER_TWO_MORNINGS),
        )
        await user.click(screen.getByRole('button', { name: 'Dodaj u ligu' }))

        /* CLOSING THE FORM TAKES THE BOX WITH IT, which now stands inside it, so what it was holding
           goes unless the screen above it holds the list. The races were on the server and the screen
           drew them gone, which is the same sentence the owner read as „nothing was saved". */
        await backToTheList(user)
        await theCountSays(NOTHING_YET, '1')

        await openTheFormOf(user, NOTHING_YET)
        await user.click(await screen.findByRole('button', { name: `Trke u ligi ${NOTHING_YET}` }))

        const box = must(
          document.getElementById(`league-moderation-${COUNTS_NOTHING}`),
          'the box of the competition that counted nothing',
        )

        expect(within(box).getAllByRole('button', { name: /^Izbaci trku/ })).toHaveLength(2)

        server.stop()
      }, SLOW)
  })

  /**
   * WHAT THE PANEL LOOKS LIKE, WHICH IS TWO CLASSES AND NOTHING ELSE, AND BOTH ENDS OF EACH
   * ARE ASKED FOR HERE.
   *
   * **Written as one case per class and not as two files, because the fault this guards
   * against is the JOIN** (28.09.2026): a sheet that carries a rule for a class nothing wears,
   * or markup wearing a class no sheet has a rule for, each reads as though it works. So the
   * class name is asserted at both ends, and the mutation that proves it is a change to the
   * name at one end alone.
   *
   * **Who wins the cascade is not asked here and cannot be.** jsdom applies no stylesheet, so
   * this says that the rule is written and that the element carries the class; how it looks
   * at 360, 768 and 1280 pixels is measured in a browser (`admin/entityStyle.test.ts` gives
   * the full reasoning for that division).
   */
  /**
   * THE TITLE OF THE BOX IS AN `h2`, AND IS DRAWN AT THE SIZE IT HAD AS AN `h3` (owner,
   * 16.10.2026, PDL „Jedini nalaz axe-a": „naslov kutije „Trke u ligi" postaje drugog nivoa
   * (h2), sa istom veličinom kao danas, pa izgled i tekst ostaju isti").
   *
   * Two halves, and the join between them is the class: `accessibility.test.tsx` walks the
   * screen with the box folded, so it cannot see what is inside, and jsdom lays nothing out,
   * so what is held of the size is what the sheet says about the class the heading wears.
   * The size itself was measured in Chrome (18,72px before and after, at 360 and 1280).
   */
  describe('and its title is an h2, drawn the size the h3 was', () => {
    it('stands under the h1 of the screen with no level skipped, with the box open', async () => {
      const server = serving()

      await openTheBox()

      const title = must(
        screen.getByRole('button', { name: `Trke u ligi ${ITS_NAME}` }).parentElement,
        'the title the button stands in',
      )

      /* The names of the events inside it are one level under it: an `h4` there would skip a level
         in the open box, which `accessibility.test.tsx` never sees because it leaves the box folded. */
      const box = must(document.getElementById(`league-moderation-${ACTED}`), 'the box')

      expect(
        within(box).getAllByRole('heading', { level: 3 }).length,
        'the events the competition counts are not headed h3',
      ).toBeGreaterThan(0)
      expect(within(box).queryAllByRole('heading', { level: 4 })).toEqual([])
      expect(title.tagName).toBe('H2')
      expect(screen.getAllByRole('heading', { level: 2 })).toContain(title)
      expect(title.parentElement?.tagName).toBe('SECTION')

      /* Asked of axe as well, on the open box: this is the rule that found it. */
      const results = await axe.run(document.body, {
        runOnly: { type: 'rule', values: ['heading-order'] },
      })

      expect(results.violations.map((found) => found.nodes.map((node) => node.html))).toEqual([])

      server.stop()
    }, SLOW)

    it('wears a class that sets the size and the distance the browser gave an h3', async () => {
      const server = serving()

      await openTheBox()

      const title = must(
        screen.getByRole('button', { name: `Trke u ligi ${ITS_NAME}` }).parentElement,
        'the title the button stands in',
      )

      /* THE CLASS IS READ OFF THE ELEMENT, so the rule below is the rule this heading wears and not
         one that happens to have the name. Without it an h2 is 1.5em with .83em of distance. */
      expect([...title.classList]).toEqual(['leagues__counting-title'])

      const rule = ruleFor(
        readFileSync(join(process.cwd(), 'src/pages/Leagues.css'), 'utf-8'),
        `.${must(title.classList.item(0), 'the class of the title')}`,
        'Leagues.css',
      )

      expect(rule.getPropertyValue('font-size')).toBe('1.17em')
      expect(rule.getPropertyValue('margin-block')).toBe('1em')

      server.stop()
    }, SLOW)
  })

  describe('and it wears what the portal already dresses a chooser and a row in', () => {
    /** Every selector the screen's own sheet declares a rule for, unconditionally or not. */
    function selectorsOfLeaguesCss(): string[] {
      const tag = document.createElement('style')

      tag.textContent = readFileSync(join(process.cwd(), 'src/pages/Leagues.css'), 'utf-8')
      document.head.append(tag)

      const sheet = must(tag.sheet, 'jsdom did not parse Leagues.css')
      const found = [...sheet.cssRules].flatMap((rule) =>
        rule instanceof CSSStyleRule ? [rule.selectorText] : [],
      )

      tag.remove()

      return found
    }

    it('puts both choosers in the field administration already puts a chooser in', async () => {
      const server = serving()

      await openTheBox()

      const box = must(document.getElementById(`league-moderation-${ACTED}`), 'the box')

      /* THE CLASS IS THE JOIN, so it is read off the element rather than assumed from the
         markup. Bare, these two were the browser's own control - white on the portal's dark
         ground - which is what the owner asked about („zasto su dropdowns ovako nakaradni?").
         `.rankings__field` is what `admin/PendingQueue.tsx` puts a country chooser in, and the
         sheet that carries it is already asked for by `Leagues.css`. */
      for (const label of ['Događaj', 'Trka']) {
        const chooser = within(box).getByLabelText(label)

        /* THE ELEMENT IT STANDS IN AND NOT AN ANCESTOR OF IT. `closest` was written here
           first and is satisfied by the class landing anywhere above, the form included -
           and the form is not a field: the layout that puts the label over the box and the
           box in the portal's own ground is written for the element the two sit in. */
        expect(
          [...must(chooser.parentElement, `what the ${label} chooser stands in`).classList],
          `the ${label} chooser is not in a field`,
        ).toContain('rankings__field')
      }

      /* And the other end of the join: the screen's own sheet lays that field out, because a
         field inside a row of a table has to be told what width to take. */
      expect(selectorsOfLeaguesCss()).toContain('.leagues__adding .rankings__field')

      server.stop()
    }, SLOW)

    it('gives every race that counts a row of its own, so the controls stand in a column',
      async () => {
        const server = serving()

        await openTheBox()

        const box = must(document.getElementById(`league-moderation-${ACTED}`), 'the box')
        const out = within(box).getAllByRole('button', { name: /^Izbaci trku/ })

        expect(out).toHaveLength(2)

        /* Each control's own item carries the class, and not the list it is in: the public
           competition page draws its races in the same list (`league/LeagueEvents.tsx`) and
           has no control to line up, so a rule on the list would reach a screen this branch
           is not about. */
        for (const one of out) {
          /* Its own item and not an ancestor of it, for the reason the chooser above gives:
             the class lays out ONE row, and found on the list instead it would be laying out
             all of them at once and reaching a public screen besides. */
          expect(
            [...must(one.parentElement, 'what the control stands in').classList],
            'a control to take a race out is not in a row of its own',
          ).toContain('leagues__counted-race')
        }

        expect(selectorsOfLeaguesCss()).toContain('.leagues__counted-race')

        server.stop()
      }, SLOW)

    /**
     * WHAT THE RULES SAY, AND NOT ONLY THAT THEY ARE THERE (PENDING „nova pravila lista drzi samo
     * provera da SELEKTOR postoji").
     *
     * <p>The two cases above hold that the element wears the class and that the sheet names the
     * selector. A selector with an emptied block satisfies both, and four emptied blocks left this
     * file green (19 of 19): among them the one declaration that puts the control of every race in one
     * column, and the `min-width: 0` whose own comment says it is what keeps the page from sliding
     * sideways at 360. The portal has a reader for exactly this, a rule out of a stylesheet
     * without a browser (`test/stylesheet.ts`), and the heading case above already uses it.
     *
     * <p>What it cannot say is who wins the cascade, and that is not asked here: each selector is
     * one unconditional rule of its own sheet, which `ruleFor` insists on, and what it holds is what
     * that rule declares.
     */
    /**
     * THE NAME OF AN EVENT IN THE BOX IS AN `h3` SINCE PR 540, AND ITS SIZE IS HELD BY ONE CLASS (PENDING
     * „Nazivi događaja u admin kutiji lige su od PR-a 540 h3").
     *
     * <p>A bare `h3` is 1.17em with a margin of its own, so the names would grow and the lines under
     * them (the day, the races) would move down by the margin. Nothing measured it: styling the tag
     * instead of the class, dropping `font-size` or dropping `margin` all passed (305 of 305). The
     * heading is asked for by what it IS (level three, named by the event), the class is read off the
     * element, and the rule of that class is read out of the sheet.
     */
    it('sizes the name of every event in the box with the class the heading wears', async () => {
      const server = serving()

      await openTheBox()

      const box = must(document.getElementById(`league-moderation-${ACTED}`), 'the box')
      const names = within(box).getAllByRole('heading', { level: 3 })

      expect(names.length, 'the box counts two events, so it names two').toBe(2)

      for (const name of names) {
        expect([...name.classList], name.textContent ?? '').toEqual(['leagues__event-name'])
      }

      const rule = ruleFor(
        readFileSync(join(process.cwd(), 'src/pages/Leagues.css'), 'utf-8'),
        '.leagues__event-name',
        'Leagues.css',
      )

      expect(rule.getPropertyValue('font-size')).toBe('1rem')
      expect(rule.getPropertyValue('margin')).toBe('0px')

      server.stop()
    }, SLOW)

    it.each([
      ['.leagues__adding', { display: 'flex', 'flex-wrap': 'wrap', 'align-items': 'center' }],
      ['.leagues__adding .rankings__field', { flex: '1 1 12rem', 'min-width': '0px' }],
      ['.leagues__adding .rankings__field select', { 'min-width': '0px' }],
      ['.leagues__adding .button', { 'align-self': 'flex-end' }],
      ['.leagues__counted-race', { display: 'flex', 'flex-wrap': 'wrap', 'align-items': 'center' }],
      ['.leagues__counted-race .button', { 'margin-inline-start': 'auto' }],
    ])('declares what %s is there to do', (selector, declared) => {
      const rule = ruleFor(
        readFileSync(join(process.cwd(), 'src/pages/Leagues.css'), 'utf-8'),
        selector,
        'Leagues.css',
      )

      for (const [property, value] of Object.entries(declared)) {
        expect(rule.getPropertyValue(property), `${selector} { ${property} }`).toBe(value)
      }
    })
  })
})
