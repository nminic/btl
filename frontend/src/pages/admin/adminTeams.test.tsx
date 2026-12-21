import { configure, screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache } from '../../data/client'
import { moderatorWith, renderAt } from '../../test/render'
import { answeredWith, did, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { setupUser } from '../../test/user'
import { must } from '../../test/at'
import { sayYes } from '../../test/deleteSheet'
import { SLOW } from '../../test/slow'

/* Every wait is given half of what a case is given, for the reason `admin/deleting.test.tsx` gives and
   `admin/saveWhileSaving.test.tsx` is the precedent of: a wait that is stuck then fails on its own
   assertion with its own sentence, and not on the clock of the case, which says nothing about what was
   wrong (a mutation that removes the effect measured here was only ever „not measured" before). */
configure({ asyncUtilTimeout: SLOW / 2 })

/**
 * THE SCREEN OF TEAMS DELETES THROUGH THE SERVER (PDL P28c point 2, owner 24.09.2026: „Svi
 * ekrani administracije prestaju da pisu u sesijski sloj i pocinju da zovu rute"), AND IT IS
 * THE SAME ACT THE TEAM'S OWN ADMINISTRATOR PERFORMS (PDL P13b, owner 25.09.2026: „Superadmin
 * i moderator sa pravom nad timovima imaju isto dugme i iste posledice kao administrator tog
 * tima").
 *
 * <p><b>MAKING AND CHANGING A TEAM ARE NOT MEASURED HERE AGAINST A ROUTE, BECAUSE THERE IS
 * NONE.</b> The note on `admin/AdminTeams.tsx` states that boundary and how it was measured;
 * what this file adds is the one case that holds the SPLIT itself
 * (`sends nothing at all for a team entered during this visit`), so that the day a route for
 * making one arrives, the case that has to change says so by name.
 *
 * <p><b>NOTHING IN THE FIXTURE IS THE ONLY ONE OF ITS KIND, AND THE AXES ARE COUNTED.</b> The
 * team every case acts on is:
 *
 * <ul>
 * <li><b>neither the first served nor the last</b>, so „this team", „the first" and „the last"
 * are three different rows and an address built off the wrong one is a different address;</li>
 * <li><b>not the lowest key and not the highest</b>, for the same reason one number up;</li>
 * <li><b>a team WITH members, two of them</b>, so „its members" is not „the only member", and
 * with an EMPTY team beside it - which is the axis PDL P13a lives on and the one the old
 * `alsoRemove` used to act over;</li>
 * <li><b>administered by its SECOND member and not its first</b>, so „the organiser" and „the
 * first member of the team" are two different people;</li>
 * <li><b>beside a team whose members are somebody else's</b>, so
 * `teamId === team.id` is a claim that can fail rather than one that cannot.</li>
 * </ul>
 *
 * <p><b>AND THE SERVED ORDER IS THE REVERSE OF THE NAME ORDER, deliberately.</b> The route
 * answers `order by t.name, t.id` (`TeamApi`), so a screen that sorted for itself would agree
 * with a fixture served in name order whatever it did. Served backwards, the two answers are
 * different documents and `draws them in the order the server answered` can tell them apart.
 *
 * <p><b>Nothing is read out of what was sent in.</b> Every assertion about a write reads the
 * request the screen really made, off the recording server.
 */
describe('a team taken away from the administration', () => {
  /** The team every case acts on. Served second of four and keyed third of four. */
  const ACTED = 14

  const ITS_NAME = 'Savski tim'

  /** The one with nobody in it, which PDL P13a is about and which must still be deletable. */
  const EMPTY = 21

  const EMPTY_NAME = 'Moravski klub'

  /** Served first, so „the first row" is never the row being acted on. */
  const FIRST_SERVED = 12

  const FIRST_SERVED_NAME = 'Vardarski krug'

  /** Served last and keyed lowest, so neither of those is the acted team either. */
  const LAST_SERVED_NAME = 'Dunavski trkači'

  /**
   * What the FIRST SERVED team is called on the server after somebody else renames it.
   *
   * Nothing in this browser writes this name, which is the whole of its use: it can only
   * ever be drawn by asking the server a second time.
   */
  const RENAMED_MEANWHILE = 'Vardarski krug i prijatelji'

  /**
   * THE FOUR TEAMS, IN AN ORDER THAT IS NOT THEIR NAME ORDER.
   *
   * By name they run Dunavski, Moravski, Savski, Vardarski; served, they run exactly
   * backwards. Only the fields this screen reads are written out, which is honest about what
   * is being measured: a served team carries more (`TeamApi.Team`), and none of the rest
   * reaches this table.
   */
  const TEAMS = [
    { id: FIRST_SERVED, slug: 'vardarski-krug', name: FIRST_SERVED_NAME, city: 'Skoplje',
      country: 'MK', bio: '', logo: null, crop: null, smallLogo: null, organizerMemberNumber: '000003' },
    { id: ACTED, slug: 'savski-tim', name: ITS_NAME, city: 'Šabac', country: 'RS',
      bio: '', logo: null, crop: null, smallLogo: null, organizerMemberNumber: '000007' },
    { id: EMPTY, slug: 'moravski-klub', name: EMPTY_NAME, city: 'Čačak', country: 'RS',
      bio: '', logo: null, crop: null, smallLogo: null, organizerMemberNumber: '' },
    { id: 9, slug: 'dunavski-trkaci', name: LAST_SERVED_NAME, city: 'Novi Sad', country: 'RS',
      bio: '', logo: null, crop: null, smallLogo: null, organizerMemberNumber: '000001' },
  ]

  /**
   * AND THE MEMBERS, ARRANGED ALONG THE SAME AXES.
   *
   * 000002 is in the acted team and 000007 administers it, so the roster is two people and
   * the seat is not the first of them. 000003 is in another team, so a filter on the wrong
   * key draws the wrong roster rather than an empty one. 000005 is in no team at all.
   */
  const MEMBERS = [
    { memberNumber: '000002', firstName: 'Relja', lastName: 'Momčilović', teamId: ACTED },
    { memberNumber: '000007', firstName: 'Strahinja', lastName: 'Vukićević', teamId: ACTED },
    { memberNumber: '000003', firstName: 'Anđelija', lastName: 'Vukotić', teamId: FIRST_SERVED },
    { memberNumber: '000005', firstName: 'Časlav', lastName: 'Radenković', teamId: null },
  ]

  function listOf(what: unknown): Response {
    return new Response(JSON.stringify(what), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  /**
   * The four teams and the four members in front of the disc reader, with whatever a case
   * wants said about a write.
   *
   * <p><b>The VERB and not only the address</b>, which is the measurement `adminLeagues.test.tsx`
   * paid for: `GET /api/teams` and `POST /api/teams` are the same string, so a branch on the
   * path alone answers a write with the list - status 200, which `askTheServer` reads as „it
   * was done". Every case about a refusal would then pass through the success branch.
   *
   * <p><b>And every READ goes on to the disc unless it is one of these two</b>, because
   * `askTheServer` reads `/api/countries` to be handed the token and that read must not be
   * answered with whatever a case wrote for its WRITE.
   */
  function serving(
    toAWrite: (asked: string, init: RequestInit | undefined) => Response | Promise<Response> = did,
  ) {
    clearResourceCache()

    /* WHAT THE SERVER HOLDS, AND A DELETION IT AGREED TO TAKES THE TEAM OUT OF IT, since
       23.11.2026: the screen reads the list again after every write instead of taking the row away
       in the session, so a server that went on serving a deleted team would be measuring a server
       nobody has. */
    const held = [...TEAMS]

    return serverThat((path, init) => {
      const how = init?.method ?? 'GET'

      if (how === 'GET' && path === '/api/teams') {
        return listOf(held)
      }

      if (how === 'GET' && path === '/api/competitors') {
        return listOf(MEMBERS)
      }

      if (how === 'GET') {
        return null
      }

      return Promise.resolve(toAWrite(path, init)).then((answer) => {
        if (how === 'DELETE' && answer.ok) {
          const gone = held.findIndex((one) => path === `/api/teams/${String(one.id)}`)

          if (gone >= 0) {
            held.splice(gone, 1)
          }
        }

        return answer
      })
    })
  }

  /** What was written, and to where: the recording server's own account of it. */
  function writes(asked: Asked[]): { path: string; how: string }[] {
    return asked
      .filter((one) => one.init?.method !== undefined && one.init.method !== 'GET')
      .map((one) => ({ path: one.path, how: String(one.init?.method) }))
  }

  /** How many times a resource was asked for, which is the whole of the cache question. */
  function reads(asked: Asked[], path: string): number {
    return asked.filter((one) => one.path === path && (one.init?.method ?? 'GET') === 'GET').length
  }

  /** Presses Delete on a named team, both times, which is what the row asks for. */
  async function deleteNamed(user: ReturnType<typeof setupUser>, name: string) {
    const rows = within(await screen.findByRole('table', { name: 'Timovi' }))
    const row = must(
      rows.getAllByRole('row').find((one) => one.textContent?.includes(name)),
      `the row of ${name}`,
    )

    await user.click(within(row).getByRole('button', { name: `Obriši: ${name}` }))
    await sayYes(user, 'Obriši tim?')

    return row
  }

  /** A day inside the transfer window, and one outside it (PDL P13b, 1.10-31.12). */
  const IN_WINDOW = '2026-10-15'

  const OUTSIDE = '2026-06-15'

  it('sends the deletion to DELETE on ITS OWN address, and never to the first team served',
    async () => {
      const server = serving()
      const user = setupUser()
      renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

      await deleteNamed(user, ITS_NAME)

      await waitFor(() => {
        expect(writes(server.asked)).toEqual([
          { path: `/api/teams/${String(ACTED)}`, how: 'DELETE' },
        ])
      })

      server.stop()
    }, SLOW)

  it('takes that row away and says so once, for whoever is not watching the list', async () => {
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    await deleteNamed(user, ITS_NAME)

    const listed = () => within(screen.getByRole('table', { name: 'Timovi' }))

    await waitFor(() => {
      expect(listed().queryByText(ITS_NAME)).toBeNull()
    })

    /* AND THE OTHER THREE ARE STILL THERE, so „the row went" is not „the table emptied". */
    expect(listed().getByText(FIRST_SERVED_NAME)).toBeVisible()
    expect(listed().getByText(EMPTY_NAME)).toBeVisible()
    expect(listed().getByText(LAST_SERVED_NAME)).toBeVisible()
    expect(screen.getByText('Tim je obrisan.')).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it('deletes the team that has NOBODY in it too, which is the one PDL P13a is about',
    async () => {
      const server = serving()
      const user = setupUser()
      renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

      await deleteNamed(user, EMPTY_NAME)

      await waitFor(() => {
        expect(writes(server.asked)).toEqual([
          { path: `/api/teams/${String(EMPTY)}`, how: 'DELETE' },
        ])
      })

      server.stop()
    }, SLOW)

  /**
   * THE WINDOW, MEASURED IN BOTH DIRECTIONS, AND NEITHER CASE LETS THE SCREEN HAVE AN OPINION
   * ABOUT IT.
   *
   * PDL P13b, owner 25.09.2026, choosing between three offered outcomes: „Van prozora
   * 1.10-31.12 ruta vraca 409, i to i administratoru tima i administraciji." The route asks
   * `SeasonClock.transferWindowOpen`; a second condition on this screen would be that window
   * with a second home.
   *
   * <p><b>Both halves are a SWAP OF THE SOURCE and not a removal of behaviour.</b> The day the
   * screen is read as and the answer the route gives are set to DISAGREE, once each way. A
   * screen carrying its own copy of 15 October fails one of the two: reading its clock to
   * suppress the sentence fails the first, and reading it to refuse before asking fails the
   * second.
   */
  it('says why a deletion did not happen in the words of the ROUTE, on a day it would have '
    + 'called the window open', async () => {
      const server = serving(() => refused('theWindowIsShut', 409))
      const user = setupUser()
      renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

      const row = await deleteNamed(user, ITS_NAME)

      /* THE ROUTE'S REASON, IN THE ADMINISTRATION'S OWN SENTENCE. Beside the row it was
         pressed in, as an alert. */
      const said = await within(row).findByRole('alert')

      expect(said).toHaveTextContent(
        'Tim se briše samo u prelaznom roku, od 21. novembra do 31. decembra.',
      )

      /* AND IT IS NOT THE SENTENCE THE MEMBERSHIP PAGE DRAWS FOR THE SAME REASON, which is
         the whole point of `theWindowIsShut` living in two dictionaries under two keys
         (`admin/teamWrites.ts`). That one begins „Prelazni rok je zatvoren." (it ended „ostaješ tamo gde jesi" until
         10.11.2026), which is about the
         reader's own team and says nothing a moderator can act on. */
      expect(said).not.toHaveTextContent('Prelazni rok je zatvoren.')

      /* AND THE ROW IS STILL THERE, because nothing happened. */
      expect(within(screen.getByRole('table', { name: 'Timovi' })).getByText(ITS_NAME))
        .toBeVisible()

      server.stop()
    }, SLOW)

  it('takes the row away on a day it would have called the window SHUT, because the route '
    + 'decides and this screen does not', async () => {
      const server = serving()
      const user = setupUser()
      renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, OUTSIDE)

      await deleteNamed(user, ITS_NAME)

      /* THE REQUEST WENT AT ALL, which is the half a screen with its own clock would fail
         first: it would have refused before asking anybody. */
      await waitFor(() => {
        expect(writes(server.asked)).toEqual([
          { path: `/api/teams/${String(ACTED)}`, how: 'DELETE' },
        ])
      })

      await waitFor(() => {
        expect(within(screen.getByRole('table', { name: 'Timovi' })).queryByText(ITS_NAME))
          .toBeNull()
      })

      server.stop()
    }, SLOW)

  /**
   * WHAT THE ADMINISTRATION IS TOLD WHEN THE ROUTE ANSWERS 404, WHICH CARRIES NO REASON AT
   * ALL.
   *
   * ADL A8, owner 13.09.2026: „prijavljen kome pravo nedostaje dobija 404, isti odgovor kao
   * da adresa ne postoji", and `TeamWriteApi.remove` says in as many words that its 404 is
   * empty and covers four callers at once. So there is nothing to look up in any dictionary,
   * and the screen must say what it honestly can with the number in it rather than choose the
   * nearest refusal it happens to know.
   */
  it('says the number and nothing it cannot know, where the route answered an empty 404',
    async () => {
      const server = serving(() => answeredWith(404))
      const user = setupUser()
      renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

      const row = await deleteNamed(user, ITS_NAME)
      const said = await within(row).findByRole('alert')

      expect(said).toHaveTextContent(
        'Ništa nije sačuvano (greška 404). Pokušaj ponovo za koji minut.',
      )

      /* AND IT DOES NOT REACH FOR THE WINDOW'S SENTENCE, which is the one refusal this
         screen's dictionary holds and the one a 404 has not got. */
      expect(said).not.toHaveTextContent('Prelazni rok')
      expect(within(screen.getByRole('table', { name: 'Timovi' })).getByText(ITS_NAME))
        .toBeVisible()

      server.stop()
    }, SLOW)

  /**
   * AND THE SESSION IS NOT WRITTEN OVER A REFUSED DELETION, WHICH IS WHERE `alsoRemove` USED
   * TO LIVE.
   *
   * <p>Until 26.09.2026 this row handed `RowActions` an `alsoRemove` that blanked `teamId` on
   * every member of the team. `RowActions.deleteRow` runs that BEFORE it asks anybody and
   * regardless of the answer, so a refused deletion emptied the roster of a team that is still
   * standing. The mutation that proves this case: put `alsoRemove` back and watch the head
   * count of a refused team fall to nought while the row is still there.
   */
  it('leaves the head count alone when the route refused, because nothing went with a team '
    + 'that did not go', async () => {
      const server = serving(() => refused('theWindowIsShut', 409))
      const user = setupUser()
      renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

      const row = await deleteNamed(user, ITS_NAME)

      await within(row).findByRole('alert')

      /* TWO, WHICH IS WHAT IT WAS. Read off the row that is still standing, and the number is
         the one the fixture put there rather than „not nought". */
      const cells = within(screen.getByRole('table', { name: 'Timovi' }))
        .getAllByRole('row')
        .filter((one) => one.textContent?.includes(ITS_NAME))

      expect(within(must(cells[0], 'the row of the refused team')).getByText('2')).toBeVisible()

      server.stop()
    }, SLOW)

  /**
   * THE ORDER IS THE SERVER'S, AND THIS CASE CAN TELL THE DIFFERENCE.
   *
   * The fixture is served in the reverse of its own name order, so a screen that sorted would
   * draw a different document. `TeamApi` answers `order by t.name, t.id`, which makes sorting
   * here a second answer to a question the route already answered.
   */
  it('draws the teams in the order the server answered and does not sort them itself',
    async () => {
      const server = serving()
      renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

      const rows = within(await screen.findByRole('table', { name: 'Timovi' }))
        .getAllByRole('row')
        .slice(1)
        .map((one) => must(one.textContent, 'a row of the table'))

      expect(rows).toHaveLength(4)
      expect(rows[0]).toContain(FIRST_SERVED_NAME)
      expect(rows[1]).toContain(ITS_NAME)
      expect(rows[2]).toContain(EMPTY_NAME)
      expect(rows[3]).toContain(LAST_SERVED_NAME)

      server.stop()
    }, SLOW)

  /**
   * „NOVI TIM" MAKES THE TEAM ON THE SERVER, AND THE LIST SHOWS IT WITH ITS ORGANIZER COUNTED.
   *
   * <p>PDL P13, „[ZATEČENO 23.11.2026 ...]", owner: „NAPRAVIM TIM KAO ADMIN I NESTANE IZ LISTE. A I
   * KAD SE POJAVI NA KRATKO, PIŠE 0 ČLANOVA IAKO TREBA DA ODMAH RAČUNA SVOG ORGANIZATORA". ~~A team
   * entered during this visit was the session's and its delete was sent nowhere~~, which is the case
   * that stood here until that day.
   *
   * <p><b>The source is swapped, not trusted</b>: the server below knows nothing of the team until
   * the `POST` reaches it, and from then on serves it and serves the organizer in it. A screen that
   * drew the team out of what it hoped would show a row with nobody in it, or no row on the second
   * read; one that read the list again shows exactly what the server holds.
   */
  it('makes a new team at the administration\'s own address and draws it as the server holds it',
    async () => {
      clearResourceCache()

      const made = { id: 77, slug: 'probni-tim', name: 'Probni tim', city: 'Užice', country: 'RS',
        bio: 'Opis', link: '', logo: null, crop: null, smallLogo: null, organizerMemberNumber: '000005' }
      const teams: object[] = [...TEAMS]
      const members = MEMBERS.map((one) => ({ ...one }))
      const server = serverThat((path, init) => {
        const how = init?.method ?? 'GET'

        if (how === 'GET' && path === '/api/teams') {
          return listOf(teams)
        }

        if (how === 'GET' && path === '/api/competitors') {
          return listOf(members)
        }

        if (how === 'POST' && path === '/api/teams/direct') {
          teams.push(made)
          must(members.find((one) => one.memberNumber === '000005'), 'the organizer').teamId = 77

          return new Response(JSON.stringify({ id: 77, slug: 'probni-tim', name: 'Probni tim' }), {
            status: 201,
            headers: { 'content-type': 'application/json' },
          })
        }

        return null
      })
      const user = setupUser()
      renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

      await screen.findByRole('table', { name: 'Timovi' })
      await user.click(screen.getByRole('button', { name: 'Novi tim' }))
      await user.type(screen.getByLabelText(/^Naziv tima/), 'Probni tim')
      await user.type(screen.getByLabelText(/^Mesto/), 'Užice')
      await user.selectOptions(screen.getByLabelText(/^Država/), 'RS')
      await user.selectOptions(screen.getByLabelText(/^Organizator tima/), '000005')
      await user.type(screen.getByLabelText(/^Opis tima/), 'Opis')
      await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
      await screen.findByRole('status', { name: 'Sačuvano' })

      const sent = must(
        server.asked.find((one) => one.init?.method === 'POST'),
        'the write of the new team',
      )

      expect(sent.path).toBe('/api/teams/direct')
      expect(JSON.parse(String(sent.init?.body))).toEqual({
        name: 'Probni tim', city: 'Užice', country: 'RS', organizerMemberNumber: '000005',
        bio: 'Opis', link: '',
      })

      await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

      const row = await waitFor(() =>
        must(
          within(screen.getByRole('table', { name: 'Timovi' })).getAllByRole('row')
            .find((one) => one.textContent?.includes('Probni tim')),
          'the row of the new team',
        ))

      /* ONE MEMBER, THE ORGANIZER, and his name in the organizer's column. */
      expect(within(row).getAllByRole('cell').map((one) => one.textContent)).toEqual(
        expect.arrayContaining(['1', 'Časlav Radenković']),
      )

      server.stop()
    }, SLOW)

  /**
   * WHAT THE NEXT MOUNT READS, WHICH IS THE SERVER AND NOT THIS VISIT'S FIRST ANSWER.
   *
   * <p>A review of PR 368 measured this on the competitions: a screen that is still mounted
   * never asks its resource again, so the cache fetched at the first mount answered the next
   * one with the row still in it. `AdminTeams.deleteOne` empties that entry, and for TWO
   * resources rather than one.
   */
  describe('after the screen is left and returned to', () => {
    /**
     * A SERVER THAT REMEMBERS, so that the SECOND read answers with different content.
     *
     * <p><b>This is the swap of the source, and without it the case measures nothing.</b> A
     * fixture that answers the same array both times cannot tell „asked again" from „read the
     * cache": the screen draws the same table either way. What proves the cache was dropped is
     * that the second answer is a DIFFERENT document and the screen shows the second one.
     */
    function servingWithMemory() {
      clearResourceCache()

      let teams = [...TEAMS]
      let members = [...MEMBERS]

      return serverThat((path, init) => {
        const how = init?.method ?? 'GET'

        if (how === 'GET' && path === '/api/teams') {
          return listOf(teams)
        }

        if (how === 'GET' && path === '/api/competitors') {
          return listOf(members)
        }

        const which = /^\/api\/teams\/(-?\d+)$/.exec(path)

        if (which !== null && how === 'DELETE') {
          const gone = Number(which[1])

          /* WHAT THE ROUTE REALLY DOES TO BOTH TABLES: the team goes, and the memberships of
             everybody in it cascade (V11). The second half is what makes the second resource
             worth asking for again, and a fake server that only forgot the team would let a
             screen pass while leaving every member pointing at it. */
          teams = teams.filter((one) => one.id !== gone)
          members = members.map((one) => (one.teamId === gone ? { ...one, teamId: null } : one))

          /* AND ONE THING THIS SCREEN DID NOT DO, which is what makes the cache measurable at
             all. Another administrator renames a DIFFERENT team while this deletion is in
             flight; nothing in this browser knows about it, so the only way the new name can
             ever be drawn is if the resource is asked for again.

             **Without this the cache of teams had no guard, and it was a mutation that said
             so rather than a reading.** The deleted row is ALSO filtered out by the session's
             own overlay, which outlives the screen being unmounted - so „the row is still
             gone" is true whether the cache was dropped or not, and the case that asserted it
             went on passing with `clearResourceCache('teams')` taken out. Two sources for one
             value, which is the fault the journal names: the assertion has to read something
             only the second answer can carry. */
          teams = teams.map((one) =>
            one.id === FIRST_SERVED ? { ...one, name: RENAMED_MEANWHILE } : one,
          )

          return did()
        }

        return how === 'GET' ? null : did()
      })
    }

    /**
     * AWAY TO ANOTHER SCREEN AND BACK, WITH THE OTHER SCREEN REALLY DRAWN IN BETWEEN.
     *
     * Two `router.navigate` calls one after the other do not unmount anything, which a review
     * measured on 25.09.2026 with a probe: the screen never left and never mounted a second
     * time, and cases passed with the production fix taken back out. So this waits for
     * something only the OTHER screen has - the competitions have a table called „Lige" and
     * this screen has none - before coming back.
     */
    async function awayAndBack(router: ReturnType<typeof renderAt>['router']) {
      await router.navigate('/sr/administracija/lige')
      await screen.findByRole('table', { name: 'Lige (administracija)' })
      await router.navigate('/sr/administracija/timovi')
    }

    /**
     * THE TEAMS ARE READ OFF THE SERVER AGAIN, AND THIS IS THE CASE THAT CAN TELL.
     *
     * <p><b>Why „the deleted row is still gone" cannot be that case, which is a measurement
     * rather than a worry.</b> A confirmed deletion is written into the session's overlay as
     * well (`AdminTeams.deleteOne` calls `remove`), and that overlay outlives this screen
     * being unmounted - it lives above the router. So the row is filtered out of the next
     * mount whether the resource was re-fetched or not, and a mutation taking
     * `clearResourceCache('teams')` out of the screen left the whole package green.
     *
     * <p>What only the second answer can carry is a change THIS BROWSER NEVER MADE: another
     * administrator renaming a different team while the deletion was in flight. Read off the
     * cache, the old name is drawn; read off the server, the new one is.
     */
    it('reads the teams off the server again, and not the answer this visit already had',
      async () => {
        const server = servingWithMemory()
        const user = setupUser()
        const { router } = renderAt(
          '/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW,
        )

        /* THE OLD NAME IS WHAT THIS VISIT WAS SERVED, said before anything happens so that the
           assertion at the end is a CHANGE rather than a coincidence. */
        expect(
          within(await screen.findByRole('table', { name: 'Timovi' })).getByText(
            FIRST_SERVED_NAME,
          ),
        ).toBeVisible()

        await deleteNamed(user, ITS_NAME)
        await waitFor(() => {
          expect(within(screen.getByRole('table', { name: 'Timovi' })).queryByText(ITS_NAME))
            .toBeNull()
        })

        await awayAndBack(router)

        const listed = within(await screen.findByRole('table', { name: 'Timovi' }))

        await waitFor(() => {
          expect(listed.queryByText(RENAMED_MEANWHILE)).not.toBeNull()
        })
        expect(listed.queryByText(FIRST_SERVED_NAME)).toBeNull()

        server.stop()
      }, SLOW)

    it('does not bring a deleted team back', async () => {
      const server = servingWithMemory()
      const user = setupUser()
      const { router } = renderAt(
        '/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW,
      )

      await deleteNamed(user, ITS_NAME)
      await waitFor(() => {
        expect(within(screen.getByRole('table', { name: 'Timovi' })).queryByText(ITS_NAME))
          .toBeNull()
      })

      await awayAndBack(router)

      const listed = within(await screen.findByRole('table', { name: 'Timovi' }))

      expect(listed.queryByText(ITS_NAME)).toBeNull()
      /* One the deletion did not touch, so „the row went" is not „the table emptied". The
         EMPTY one rather than the first served, because the first is the one the case above
         has renamed on the server to measure the cache, and a name that moves is no use as
         the thing that stayed. */
      expect(listed.getByText(EMPTY_NAME)).toBeVisible()

      server.stop()
    }, SLOW)

    /**
     * AND IT ASKS FOR THE MEMBERS AGAIN TOO, WHICH IS THE HALF THAT IS EASY TO MISS.
     *
     * <p>A deleted team empties the memberships of everybody in it on the server (V11
     * cascades), and a member's team reaches this portal as `Competitor.teamId` off
     * `/api/competitors`. Clearing only `teams` leaves that answer in the cache, so the head
     * count beside every remaining row - and every other screen that draws somebody's club -
     * goes on counting people into a team that is gone.
     *
     * <p><b>Measured as the head count the reader really sees, and not only as a second
     * request.</b> A count read off a stale resource is the thing that is wrong; the request
     * is how it gets put right.
     */
    it('asks for the members again as well, so nobody is left counted into a team that is gone',
      async () => {
        const server = servingWithMemory()
        const user = setupUser()
        const { router } = renderAt(
          '/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW,
        )

        await screen.findByRole('table', { name: 'Timovi' })

        const before = reads(server.asked, '/api/competitors')

        /* THE FIRST SERVED TEAM THIS TIME, so that a team with members remains after it and
           the count being checked is somebody else's rather than the deleted team's own. */
        await deleteNamed(user, FIRST_SERVED_NAME)
        await waitFor(() => {
          expect(within(screen.getByRole('table', { name: 'Timovi' }))
            .queryByText(FIRST_SERVED_NAME)).toBeNull()
        })

        /* READ AGAIN BY THE DELETION ITSELF, while the screen stays: since 23.11.2026 the list
           asks for the teams and the members the moment the server has taken the team away, so
           the count beside every remaining row is the fresh one before the screen is ever left. */
        await waitFor(() => {
          expect(reads(server.asked, '/api/competitors')).toBeGreaterThan(before)
        })

        await awayAndBack(router)
        await screen.findByRole('table', { name: 'Timovi' })

        /* AND 000003, WHO WAS IN THE DELETED TEAM, IS COUNTED INTO NOTHING NOW. The acted team
           still has its two, which is what says the fresh answer was read rather than an empty
           one drawn. */
        const rows = within(screen.getByRole('table', { name: 'Timovi' })).getAllByRole('row')
        const acted = must(
          rows.find((one) => one.textContent?.includes(ITS_NAME)),
          'the row of the team that still has members',
        )

        expect(within(acted).getByText('2')).toBeVisible()

        server.stop()
      }, SLOW)
  })

  /**
   * WHAT THE ROUTE REFUSED IS SAID IN ITS OWN WORDS, ON THE FORM AND ON THE CELL.
   *
   * <p>`POST /api/teams/direct` and `PUT /api/teams/{id}` answer a refusal with a reason
   * (`TeamAdministrationWriteApi`) and the screen draws the sentence the dictionary has for it
   * (`WHEN_THE_ADMINISTRATION_WRITES_A_TEAM`): on the form the save is not confirmed and what was typed
   * stays, and on the town's cell the sentence stands beside the row. A screen that drew nothing would
   * leave the administration looking at a team that was never made.
   */
  it('says why the route refused the team the form made, and confirms nothing', async () => {
    const server = serving(() => refused('heIsAlreadyInATeam', 409))
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    await user.click(await screen.findByRole('button', { name: 'Novi tim' }))
    await user.type(screen.getByLabelText(/^Naziv tima/), 'Probni tim')
    await user.type(screen.getByLabelText(/^Mesto/), 'Užice')
    await user.selectOptions(screen.getByLabelText(/^Država/), 'RS')
    await user.selectOptions(screen.getByLabelText(/^Organizator tima/), '000005')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByText('Osnivač je već u nekom timu.')).toBeVisible()
    expect(screen.queryByRole('status', { name: 'Sačuvano' })).toBeNull()
    expect(screen.getByLabelText(/^Naziv tima/)).toHaveValue('Probni tim')

    server.stop()
  }, SLOW)

  it('confirms the change of a team the route answered with nothing but its number', async () => {
    /* `PUT /api/teams/{id}` answers its own team (`TeamAdministrationWriteApi`), but a change that is
       answered with no body at all is still a change that was done: the confirmation names the team by
       the identity the form was opened with and not by one read off the answer. */
    const server = serving(() => did())
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    const rows = within(await screen.findByRole('table', { name: 'Timovi' }))
    const row = must(
      rows.getAllByRole('row').find((one) => one.textContent?.includes(ITS_NAME)),
      'the row of the acted team',
    )

    await user.click(within(row).getByRole('button', { name: new RegExp(`^Otvori: ${ITS_NAME}`) }))
    await user.click(await screen.findByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByRole('status', { name: 'Sačuvano' })).toBeVisible()
    expect(server.asked.some((one) => one.init?.method === 'PUT' && one.path === `/api/teams/${String(ACTED)}`))
      .toBe(true)

    server.stop()
  }, SLOW)

  it('says why the route refused the town written in a cell, beside the row', async () => {
    const server = serving((path) => (path === `/api/teams/${String(ACTED)}`
      ? refused('theCountryIsNotKnown')
      : did()))
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    const rows = within(await screen.findByRole('table', { name: 'Timovi' }))
    const row = must(
      rows.getAllByRole('row').find((one) => one.textContent?.includes(ITS_NAME)),
      'the row of the acted team',
    )

    await user.click(within(row).getByRole('button', { name: /^Mesto:/ }))
    await user.clear(within(row).getByRole('textbox'))
    await user.type(within(row).getByRole('textbox'), 'Valjevo{Enter}')

    expect(await screen.findByText('Izabrana država nije prepoznata.')).toBeVisible()

    server.stop()
  }, SLOW)

  /**
   * WHO MAY OPEN THIS SCREEN AT ALL, WHICH IS THREE PEOPLE AND NOT TWO.
   *
   * <p>Without the third - the one who SUCCEEDS - „refused" is the only outcome the fixture
   * can produce, and a screen shut to everybody would pass every case about a refusal.
   */
  it('is open to a moderator holding the right over teams, and he can delete', async () => {
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'moderator', null, moderatorWith(['entity:teams']),
      IN_WINDOW)

    expect(await screen.findByRole('table', { name: 'Timovi' })).toBeVisible()

    await deleteNamed(user, ITS_NAME)

    await waitFor(() => {
      expect(writes(server.asked)).toEqual([
        { path: `/api/teams/${String(ACTED)}`, how: 'DELETE' },
      ])
    })

    server.stop()
  }, SLOW)

  it('is shut to a moderator whose box for teams is not ticked', async () => {
    const server = serving()

    renderAt('/sr/administracija/timovi', 'moderator', null, moderatorWith(['entity:leagues']),
      IN_WINDOW)

    expect(await screen.findByRole('heading', { level: 1 })).not.toHaveTextContent('Timovi')

    server.stop()
  }, SLOW)
})
