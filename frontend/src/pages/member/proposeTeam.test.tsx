import { asTheSuperadmin, openTheCardOf, showTheCard, theHeadingOfTheCard, theRowOfTheTeam } from '../../test/theCardOfTeams'
import { configure, screen, waitFor, within } from '@testing-library/react'
import sr from '../../i18n/sr.json'
import { must } from '../../test/at'
import { arrivedResource } from '../../data/client'
import { fakeQueue } from '../../test/fakeQueue'
import { renderAt } from '../../test/render'
import { answeredWith, refused, serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { Saved } from '../../test/saved'
import { typeATownTheCodebookKnows } from '../../test/town'
import { setupUser } from '../../test/user'
import type { Asked } from '../../test/serverAnswers'
import { vi } from 'vitest'
import { THE_WINDOW } from '../../test/theWindowOfModeration'

/* Every case here walks the screen „Timovi” after the one that made or changed the team, which is a whole screen drawn and then a window over it (phase 3 of the screen; `test/theCardOfTeams.ts`), so each is given what a case that draws a screen is given. */
vi.setConfig({ testTimeout: SLOW })

/* Every wait is given half of what a case is given, for the reason `admin/deleting.test.tsx` gives and
   `admin/saveWhileSaving.test.tsx` is the precedent of: a wait that is stuck then fails on its own
   assertion with its own sentence, and not on the clock of the case, which says nothing about what was
   wrong (a mutation that removes the effect measured here was only ever „not measured" before). */
configure({ asyncUtilTimeout: SLOW / 2 })

/**
 * THE QUEUE IS READ AS THE SESSION LEAVES IT, NEVER AFTER A FRESH PAGE.
 *
 * <p>Until 19.10.2026 this file simulated a reload (`clearResourceCache()`) between a
 * proposal and the moderator's queue, because `ProposeTeam.tsx` never dropped
 * `verification` and a superadmin who also proposes a team (`MODERATE_AND_RACE` on the Java
 * side) would otherwise have read the queue from before the proposal. That was the bug the
 * owner met on QA with a comment, and it was here with a team too. The drop is
 * `ProposeTeam.tsx`'s now, and the two cases under „a proposal a member sends" that open
 * the queue first are what holds it.
 */

/* EVERY CASE HERE HAS A SERVER IN FRONT OF IT, BECAUSE SINCE 22.09.2026 THIS SCREEN
 * SPEAKS TO ONE.
 *
 * Before that a press wrote straight into the session and the queue read the same
 * session back, so a case that proposed and then opened the moderator's queue was
 * really reading its own local state twice. `TeamWriteApi` is real now, and
 * `test/setup.ts` answers a bare 201 by default - enough for a case that only asks
 * whether the confirmation appeared. `fakeQueue()` is the fuller stand-in, remembering
 * what was posted and answering `GET /api/verification` with it added to the file, for
 * every case that walks on into the queue in the same visit. Installed once here
 * because it is a strict superset of the file it stands in front of: a case that posts
 * nothing sees exactly what the file already held. */
let queue: { asked: Asked[]; stop: () => void } | null = null

beforeEach(() => {
  queue = fakeQueue()
})

afterEach(() => {
  queue?.stop()
  queue = null
})

/** The decisions the screen sent to the route, in the order it sent them. */
const decisionsSent = (): Asked[] =>
  must(queue, 'the fake server').asked.filter((one) => one.init?.method === 'POST' && /^\/api\/verification\/[^/]+\/decision$/.test(one.path))

/* A team put forward by a member, and the queue that has been waiting for one.
 *
 * The queue of new teams was written with the rest of the eight and nothing
 * could ever put anything in it: teams arrived one way only, entered by an
 * administrator (owner, 03.08.2026).
 */

/** A day inside the transfer window, 15 October to 31 December, which is when a team
 *  may be founded at all (PDL, increment 133, 05.09.2026). Every signed-in reading in
 *  this file is on it, so what each case measures is its own subject rather than the
 *  day it happened to run on. */
const DAY = '2026-10-15'

/** A day inside the transfer window of the first season: the page of a team opens on 2027 and a team founded now begins in 2028. */
const A_WINDOW_DAY_OF_THE_FIRST_SEASON = '2027-11-21'

describe('the way to propose a team', () => {
  it('is offered to a member who is in no team, on the standing of the teams', async () => {
    /* Member 000002 runs alone: `teamId` is null on their record. Somebody with
       a team has nothing to do with this button, and what they can do is on their
       own team's page (owner, 04.09.2026). */
    renderAt('/sr/timovi', 'competitor', '000002', undefined, DAY)

    expect(await screen.findByRole('link', { name: /^Prijavi\s+tim$/ })).toBeVisible()
  })

  /* UNDER THE TABLE OF ALL THE TEAMS, AND ITS SENTENCE IN THE SAME PLACE (owner, 17.11.2026: „Dugme Prijavi
     tim ne treba da se nadje gde se trenutno nalazi, nego ispod tabele sa svim timovima”, and the sentence of
     a shut window there too, chosen with my recommendation). After the table in the document and not in
     it, and after the cards: nothing of it stands above them. On a day in the window and on one out of it. */
  it.each([
    ['in the window', DAY, /^Prijavi tim$/],
    ['out of it', '2027-06-01', /^Tim se osniva od 21\. novembra do 31\. marta/],
  ] as const)('stands under the table of the teams, %s', async (_when, day, words) => {
    renderAt('/sr/timovi', 'competitor', '000002', undefined, day)

    const table = await screen.findByRole('table', { name: 'Timovi' })
    const cards = screen.getByRole('group', { name: 'BTL tabele' })
    const offered = screen.getByText(words)

    expect(table.contains(offered)).toBe(false)
    expect(table.compareDocumentPosition(offered) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(cards.compareDocumentPosition(offered) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  /* THE GAP ABOVE THE SENTENCE IS THE BUTTON'S, and it is asked of Chrome, not of the sheet: `geometry/tableCards.geometry.ts`
     reads the gap under the table of the button and of the sentence and holds both to `--space-16` as the browser
     resolves it (review of PR 804, medium 1). It stood here as a reading of `Rankings.css` for „one rule that sets a
     margin on the class", which a second rule of another weight, a descendant or another sheet slipped past, and
     which said nothing about where the sentence stood; the mutations it held (a second margin on the class, the
     class of the empty lists put back) fall on the geometry. */

  /* And only on the teams: the men and the women offer neither, to the same member on the same day. */
  it.each(['/sr/tabela', '/sr/tabela?pol=z'])('is offered nowhere on %s', async (address) => {
    renderAt(address, 'competitor', '000002', undefined, DAY)

    await screen.findByRole('table')
    expect(screen.queryByText('Prijavi tim')).toBeNull()
    expect(screen.queryByText(/^Tim se osniva od 21\. novembra do 31\. marta/)).toBeNull()
  })

  it('is not offered to a member who already has one', async () => {
    /* The half of the same decision that takes something away: 000007 is in Dunav,
       and until 04.09.2026 every signed-in member saw this. Named by the member and
       not by the count of teams, because a member joins and leaves a team through
       the season and the button has to follow that, not the table. */
    renderAt('/sr/timovi', 'competitor', '000007', undefined, DAY)

    await screen.findByRole('table', { name: 'Timovi' })
    expect(screen.queryByRole('link', { name: /^Prijavi\s+tim$/ })).toBeNull()
  })

  it('is not offered to somebody who is not signed in', async () => {
    renderAt('/sr/timovi')

    await screen.findByRole('table', { name: 'Timovi' })
    expect(screen.queryByRole('link', { name: /^Prijavi\s+tim$/ })).toBeNull()
  })

  it('sends a member who already has a team to the front page', async () => {
    /* A hidden button is not a rule. This address is in a member's history and in
       their bookmarks, and reached from either the form used to send a proposal
       that, approved, made them the organiser of a second team — against PDL P13,
       „član sme da bude samo u jednom timu istovremeno" (review, 04.09.2026).

       **Away rather than explained.** Owner, 05.09.2026: „Ako neko proba deeplink za
       pravljenje tima iako ima tim, treba da se preusmeri na homepage." A screen
       explaining the refusal stood here for one day. Asked of the address the router
       ends on and not only of what is drawn: the front page has a heading like every
       other page, so a heading alone would pass over a screen that never redirected. */
    const { router } = renderAt('/sr/novi-tim', 'competitor', '000007', undefined, DAY)

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr')
    })
    expect(screen.queryByLabelText(/Naziv tima/)).toBeNull()
  })

  it('refuses a member whose team starts next season, and the standing agrees they are not in one yet', async () => {
    /* The boundary, in both directions and in one case. 000031 joined Dunav for
       2027 (`teamSince`), so on a day in 2026 the portal counts them out of the
       team: `inTeamIn` is what the member count and the roster read, and neither
       names them. The door still refuses them, because founding a team now would
       leave them in two of them on 1 January, which is what P13 forbids.

       So the two readings of „is in a team" are both right and answer different
       questions: the standing asks about a season, the door asks whether there is a
       team on the record at all. Measured here rather than argued, because a review
       measured that the portal can be made to say both (04.09.2026). */
    const { router } = renderAt('/sr/novi-tim', 'competitor', '000031', undefined, DAY)

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr')
    })
    expect(screen.queryByLabelText(/Naziv tima/)).toBeNull()

    await router.navigate('/sr/timovi')
    await screen.findByRole('table', { name: 'Timovi' })

    expect(screen.queryByRole('link', { name: /^Prijavi\s+tim$/ })).toBeNull()
  })

  it('refuses them on a day two seasons before their team begins, too', async () => {
    /* The same member read a year earlier, and this is what pins the decision rather
       than merely stating it. Read as a season, the door has to choose **which**
       season, and „the season after this one" answers the case above exactly as the
       record does: 2027 is not after 2026. It parts company here — on a day in 2025
       the next season is 2026, that member is not in a team by that reading, and the
       form would open. Measured: `inTeamIn(me, thisYear + 1)` passes every other case
       in this file and fails only this one (review, 05.09.2026). */
    const { router } = renderAt('/sr/novi-tim', 'competitor', '000031', undefined, '2025-10-15')

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr')
    })
    expect(screen.queryByLabelText(/Naziv tima/)).toBeNull()
  })

  /* FROM 1 JANUARY TO 31 MARCH A MEMBER WITH NO TEAM MAY FOUND ONE (owner, 22.12.2026, PDL P13, the
     additions to „Od 1. januara do 31. marta član koji nema tim sme da uđe u tim”), so on 10 February
     2027 the address is the form, and on 1 April it sends him to the front page. */
  it.each([
    ['2027-02-10', true],
    ['2027-04-01', false],
  ])('on %s the address is the form for a member with no team: %s', async (day, open) => {
    const { router } = renderAt('/sr/novi-tim', 'competitor', '000002', undefined, day)

    if (open) {
      expect(await screen.findByLabelText(/Naziv tima/)).toBeVisible()
    } else {
      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/sr')
      })
      expect(screen.queryByLabelText(/Naziv tima/)).toBeNull()
    }
  })

  it('is not offered outside the transfer window, and the address is not a page then either', async () => {
    /* A team is founded from 15 October to 31 December (owner, 05.09.2026), the same
       window every other change of team is asked in. Read on a day in September: the
       standing says when the window opens instead of offering the button, and the
       address itself sends the member to the front page, exactly as it does to a
       member who already has a team. Two halves of one rule, so neither can be the
       only thing holding it. */
    const { router } = renderAt('/sr/timovi', 'competitor', '000002', undefined, '2026-09-05')

    await screen.findByRole('table', { name: 'Timovi' })

    expect(screen.queryByRole('link', { name: /^Prijavi\s+tim$/ })).toBeNull()
    /* Since 22.12.2026 a member with no team founds one from 21 November to 31 March (owner, PDL P13). */
    expect(screen.getByText(/od 21\. novembra do 31\. marta/)).toBeVisible()

    await router.navigate('/sr/novi-tim')

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr')
    })
    expect(screen.queryByLabelText(/Naziv tima/)).toBeNull()
  })

  it('says nothing about the window to a member who has a team', async () => {
    /* The sentence is where the button would be, so it is for the same reader: a
       member who could found a team once the window opens. Told to a member of Dunav
       it promises them something they can never do. Nothing held that until
       05.09.2026: regrouping the condition so both read the same test left the whole
       suite green (review). */
    renderAt('/sr/timovi', 'competitor', '000007', undefined, '2026-09-05')

    await screen.findByRole('table', { name: 'Timovi' })

    expect(screen.queryByText(/od 21\. novembra do 31\. marta/)).toBeNull()
    expect(screen.queryByRole('link', { name: /^Prijavi\s+tim$/ })).toBeNull()
  })

  it('offers the season that has not begun, where every team stands on nought', async () => {
    /* Owner, 05.09.2026: the standing of the teams is asked for the next year as well,
       „gde se već prijavljuju", and there every team has nought because nobody has run
       in it yet. Without it a member could found a team and then find it nowhere.
       Nothing held it: taking the next season back out of the list left the whole
       suite green (review, 05.09.2026). */
    const user = setupUser()

    /* Read in the window of 2027 and not on `DAY`: before the league has a season the one
       that has not begun and the one the standing opens on are both 2027 (owner,
       16.10.2026, `seasonShown`), so on `DAY` the two halves of this case could not be
       told apart. */
    renderAt('/sr/timovi', 'competitor', '000002', undefined, '2027-11-21')

    await screen.findByRole('table', { name: 'Timovi' })

    const seasons = screen.getByLabelText(/Sezona/)

    expect(within(seasons).getAllByRole('option').map((one) => one.textContent)).toContain('2028')
    /* And it opens on the season now running, never on the one that has not begun. */
    expect(seasons).toHaveValue('2027')

    await user.selectOptions(seasons, '2028')

    const table = within(await screen.findByRole('table', { name: 'Timovi' }))
    /* Read by role and by the place in the row rather than by a class name: the
       points are the last cell of a team's row, and `.table__points` is a name eight
       screens share (btl/CLAUDE.md, UI standards: role and label queries, not CSS
       selectors). */
    const points = table
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell').at(-1)?.textContent)

    expect(points.length).toBeGreaterThan(0)
    expect([...new Set(points)]).toEqual(['0,00'])
  })

  it('in the window of 2026 offers 2027 and nothing else, because it is both seasons', async () => {
    /* Before the league has a season, the one the standing opens on and the one a team founded
       now belongs to are one and the same, 2027 (owner, 16.10.2026, `seasonShown`, and
       `transfersTakeEffect`). Read as „the shown one plus one" this offered 2028 in 2026, a
       season nothing founded today belongs to. The history served here has nothing from 2027
       on, so the list is exactly the one season. */
    renderAt('/sr/timovi', 'competitor', '000002', undefined, DAY)

    const seasons = await screen.findByLabelText(/Sezona/, {}, { timeout: SLOW / 2 })

    expect(within(seasons).getAllByRole('option').map((one) => one.textContent)).toEqual(['2027'])
    expect(seasons).toHaveValue('2027')
  }, SLOW)

  it('says the owner\'s sentence under the same heading instead of the form, and does not send him away, when the server says he owes the season', async () => {
    /* PDL, 30.10.2026: „predlog novog tima traže članstvo za sezonu za koju se plaća", and the
       screen says it with one sentence (derived: the same sentence the team's page and the
       invitation say, and not a redirect, which says nothing). The number is the SERVER's. */
    const server = serverThat((path) =>
      path === '/api/me/applications'
        ? new Response(
            JSON.stringify({
              teamApplications: [],
              teamInvitations: [],
              teamProposals: [],
              pairInvites: [],
              alreadyInATeam: false,
              seasonToPayFor: 2029,
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        : null,
    )

    try {
      renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

      expect(await screen.findByRole('heading', { level: 1, name: sr.teams.proposeTitle })).toBeVisible()
      expect(screen.getByText(sr.teams.joinWhenPaid.replace('{season}', '2029'))).toBeVisible()
      expect(screen.queryByLabelText(/Naziv tima/)).toBeNull()
      expect(screen.queryByRole('button', { name: 'Pošalji predlog' })).toBeNull()
    } finally {
      server.stop()
    }
  })

  it('asks whoever reaches the address without signing in to sign in', async () => {
    renderAt('/sr/novi-tim')

    expect(await screen.findByRole('heading', { name: /prijav/i })).toBeVisible()
    expect(screen.queryByLabelText(/Naziv tima/)).toBeNull()
  })
})

describe('a proposal a member sends', () => {
  const fill = async (user: ReturnType<typeof setupUser>, name: string) => {
    await user.type(await screen.findByLabelText(/Naziv tima/), name)
    await typeATownTheCodebookKnows(user, 'Čačak', 'RS')
    await user.type(screen.getByLabelText(/^Opis tima/), 'Trčimo zajedno već tri godine.')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))
  }

  it('says it is waiting on a moderator rather than that the team exists', async () => {
    const user = setupUser()
    renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

    await fill(user, 'Trkači Morave')

    expect(await screen.findByRole('heading', { name: 'Predlog je poslat' })).toBeVisible()
    expect(screen.getByText(/"Trkači Morave" se pojavljuje na portalu kad predlog bude prihvaćen/)).toBeVisible()
  })

  it("drops the moderator's queue once the server has taken the proposal, so the next reading asks again", async () => {
    /* The queue is held BEFORE the press, the way the shell holds it for a superadmin's
       header counter on every admin screen, and gone after a 201. Without the first half
       the case would pass with or without the drop. Owner, 19.10.2026: the same thing
       happened to a comment he posted. */
    const user = setupUser()
    const { router } = renderAt(
      `/sr/${THE_WINDOW}`,
      'moderator',
      '000002',
      undefined,
      DAY,
    )

    await screen.findByRole('list', { name: /Čeka/ })

    const held = arrivedResource('verification')

    expect(held, 'the queue was never held').toBeDefined()

    await router.navigate('/sr/novi-tim')
    await fill(user, 'Trkači Morave')
    await screen.findByRole('heading', { name: 'Predlog je poslat' })

    /* The answer held before the press is GONE, which is all this case has ever asked. It is no
       longer „nothing is held": the header counter of a superadmin is mounted all the while and
       reads the queue again the moment it is dropped (PENDING 29561), so what is held a moment
       later is the answer that has the proposal in it. Dropped and not re-read would be the same
       object for ever, and this waits for it to change. */
    await waitFor(
      () => {
        expect(arrivedResource('verification')).not.toBe(held)
      },
      { timeout: 3000 },
    )

    await asTheSuperadmin(user, router)

    expect(await theHeadingOfTheCard(user, 'Trkači Morave')).toBeVisible()
  })

  it("keeps the moderator's queue when the server refuses the proposal, because nothing was queued", async () => {
    const server = serverThat((path, init) =>
      path === '/api/teams' && init?.method === 'POST' ? refused('theCountryIsNotKnown') : null,
    )

    try {
      const user = setupUser()
      const { router } = renderAt(
        `/sr/${THE_WINDOW}`,
        'moderator',
        '000002',
        undefined,
        DAY,
      )

      await screen.findByRole('list', { name: /Čeka/ })
      await router.navigate('/sr/novi-tim')
      await fill(user, 'Trkači Morave')
      await screen.findByText('Izabrana država nije prepoznata.')

      expect(arrivedResource('verification')).toBeDefined()
    } finally {
      server.stop()
    }
  })

  it('offers no way to attach a logo, and the request names none', async () => {
    /* Owner, 12.08.2026: cropping inside the site is for profile pictures and team
       pictures. This screen offered it until 22.09.2026, through a `CropChooser` a
       member could choose a picture into and cut - and until that day, choosing and
       cutting travelled all the way to the moderator's card, because the press wrote
       straight into the session and the queue read the very same session back.

       WHAT CHANGED ON 22.09.2026: `TeamWriteApi` is the route now, and its own javadoc
       says at length that no signature under the backend carries a picture from this
       address. A field that still let a member choose and cut one kept confirming a
       send that then silently dropped it, which is worse than not offering it at all -
       the owner's own words, „Skloni polje dok put ne postoji". So this case no longer
       measures a boundary between choosing and sending (there is nothing left to
       choose): it measures that the field is gone from the screen, and that what this
       screen sends still names nothing of it - the same shape `EditTeam.tsx` has drawn
       round its own form from the start. */
    const user = setupUser()
    renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

    /* Waited for rather than asked outright: `Resource` above draws nothing of the
       form until the competitors and the teams have loaded, and a query fired before
       that settles finds no label at all - not because there is no logo field, but
       because there is no form yet. `findByLabelText` on a field this form still has
       is what proves the screen has actually settled before the absence below is
       asked about. */
    await screen.findByLabelText(/Naziv tima/)

    expect(screen.queryByLabelText(/Znak tima/)).toBeNull()

    await fill(user, 'Trkači Morave')
    await screen.findByRole('heading', { name: 'Predlog je poslat' })

    /* By the verb as well as the path: `ProposeTeam.tsx` also reads `GET /api/teams`
       for the name check at the door, and that request landed in this same list
       first. */
    const sent = must(
      must(queue, 'the fake server').asked.find(
        (one) => one.path === '/api/teams' && one.init?.method === 'POST',
      ),
      'the proposal this case sent',
    )

    expect(Object.keys(JSON.parse(String(sent.init?.body))).sort()).toEqual([
      'bio',
      'city',
      'country',
      'link',
      'name',
    ])
  })

  it('refuses to send without the three things it asks for', async () => {
    /* THE THREE ARE THE NAME, THE TOWN AND THE COUNTRY, AND ONLY TWO OF THEM ARE TOLD
       OFF. The country is the other half of the town since 03.10.2026 (`forms/PlaceField.tsx`,
       one field and two controls), so an empty form says „Ovo polje je obavezno." under the
       name and under the town and says nothing about a country: the answer to a town nobody
       has typed is to type it, and a sentence about the other control sent whoever read it
       to the wrong box (WCAG 2.2 SC 3.3.1; `Registration.test.tsx`, „says the town is
       missing, and not that a country was not chosen"). This used to count three, one for
       each box, and the number is the whole of what changed. */
    const user = setupUser()
    renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

    await user.click(await screen.findByRole('button', { name: 'Pošalji predlog' }))

    expect(screen.queryByRole('heading', { name: 'Predlog je poslat' })).toBeNull()
    expect(screen.getAllByText('Ovo polje je obavezno.')).toHaveLength(2)
    expect(screen.queryByText('Izaberi državu uz mesto.')).toBeNull()
    /* And the one pointed at is the town, which is what the cursor and a screen reader
       are sent to. */
    expect(screen.getByLabelText(/^Mesto/)).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText(/^Država/)).toHaveAttribute('aria-invalid', 'false')
  })

  it('says why when the server refuses a proposal, and changes nothing on the screen', async () => {
    /* A case about the answer rather than about any rule that produces it - the door
       already refuses an unknown country nowhere this fixture can reach, so the server
       is told to say it anyway. This is testing what the screen does with a refusal,
       not which refusals `TeamWriteApi` really makes here. */
    const server = serverThat((path, init) =>
      path === '/api/teams' && init?.method === 'POST' ? refused('theCountryIsNotKnown') : null,
    )

    try {
      const user = setupUser()
      renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

      await fill(user, 'Trkači Morave')

      expect(await screen.findByText('Izabrana država nije prepoznata.')).toBeVisible()
      /* Nothing moved: the form still holds what was typed. */
      expect(screen.queryByRole('heading', { name: 'Predlog je poslat' })).toBeNull()
      expect(screen.getByLabelText(/Naziv tima/)).toHaveValue('Trkači Morave')
    } finally {
      server.stop()
    }
  })

  it('says the owner\'s sentence of the fee, with the season the server named, when it is refused for a fee cancelled meanwhile', async () => {
    /* PDL, 30.10.2026: „U tim za sezonu [sezona] ulaziš kad platiš članarinu za tu sezonu." The
       form was drawn because the server then said nothing was owed, and the press was refused with
       the name of the fee: the read that would have named the season is the one this outran, so the
       season is the one a change takes effect in, which on the 15th of October 2026 is 2027. */
    const server = serverThat((path, init) =>
      path === '/api/teams' && init?.method === 'POST' ? refused('theSeasonIsNotPaid', 409) : null,
    )

    try {
      const user = setupUser()
      renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

      await fill(user, 'Trkači Morave')

      expect(
        await screen.findByText(sr.teams.joinWhenPaid.replace('{season}', '2027')),
      ).toBeVisible()
      expect(screen.queryByRole('heading', { name: 'Predlog je poslat' })).toBeNull()
    } finally {
      server.stop()
    }
  })

  it('names the season being run in the refusal of the fee on 10 February', async () => {
    /* From 1 January to 31 March a member with no team founds a team of the season being run (owner,
       22.12.2026, PDL P13), so the season the refusal names on 10 February 2027 is 2027, not 2028. */
    const server = serverThat((path, init) =>
      path === '/api/teams' && init?.method === 'POST' ? refused('theSeasonIsNotPaid', 409) : null,
    )

    try {
      const user = setupUser()
      renderAt('/sr/novi-tim', 'competitor', '000002', undefined, '2027-02-10')

      await fill(user, 'Trkači Morave')

      expect(
        await screen.findByText(sr.teams.joinWhenPaid.replace('{season}', '2027')),
      ).toBeVisible()
    } finally {
      server.stop()
    }
  })

  it('refuses a second press while the first is still out', async () => {
    /* The guard `Registration.tsx` and `RateEvent.tsx` both keep, measured here rather
       than assumed: a request is held open with a promise nothing has resolved yet
       (`test/serverAnswers.ts`, „the only way to measure what a screen does while it is
       waiting"), and a second press while it is out must not send a second request. */
    let letGo: (() => void) | null = null
    const server = serverThat((path, init) => {
      if (path !== '/api/teams' || init?.method !== 'POST') {
        return null
      }

      return new Promise<Response>((resolve) => {
        letGo = () =>
          resolve(
            new Response(JSON.stringify({ id: 1, name: 'Trkači Morave' }), {
              status: 201,
              headers: { 'content-type': 'application/json' },
            }),
          )
      })
    })

    try {
      const user = setupUser()
      renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

      await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači Morave')
      await typeATownTheCodebookKnows(user, 'Čačak', 'RS')

      const send = screen.getByRole('button', { name: 'Pošalji predlog' })

      await user.click(send)
      await user.click(send)

      must<() => void>(letGo, 'the way to answer the request this case is holding open')()

      expect(await screen.findByRole('heading', { name: 'Predlog je poslat' })).toBeVisible()
      expect(
        server.asked.filter((one) => one.path === '/api/teams' && one.init?.method === 'POST'),
      ).toHaveLength(1)
    } finally {
      server.stop()
    }
  })
})

describe('the town a member proposes a team in', () => {
  /* ONE FIELD AND TWO CONTROLS, SINCE 03.10.2026. Owner, after testing: „Na strani Predlog
     tima, potrebno je da se Država automatski popunjava kucanjem u mestu, kao što radi na
     drugim mestima." The proposal asked for the town in a box and for the country in a list
     of its own, so a member who had typed Kranj was then asked which country Kranj is in.
     It is `forms/PlaceField.tsx` now, the control the registration, the result and the event
     already use (PDL, 11.08.2026: „Jedna kontrola i jedno pravilo za ceo portal, ne dva
     slična").
   *
     WHAT IS HELD HERE IS WHERE THE COUNTRY CAME FROM, because there are two sources of it and
     a case that cannot tell them apart measures neither: the codebook, which writes it
     beside a town it recognises, and the member's hand, which answers for a town it does not.
     EVERY CASE BELOW SENDS A COUNTRY THAT IS NOT SERBIA, on purpose. Twenty of the twenty one
     cases that only fill the form in end on RS (`test/town.ts`), so a request that said RS
     whatever the town was would have passed all of those.
   *
     The town goes by NAME and COUNTRY and never by the codebook's mark (`placeId`), which is
     what `Registration.tsx` decided for the same control and what PDL, 02.10.2026, says in
     as many words: „Slanje oznake mesta sa ekrana time nije potrebno i ne radi se". The cases
     that press a row are the ones that could send it, since a row is the only place the mark
     is in reach, so the keys of the request are read there. */
  const send = async (user: ReturnType<typeof setupUser>) => {
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))
  }

  /** The proposal this case sent, as the fake server was handed it. By the verb as well as
   *  the path, since `GET /api/teams` is asked for the name check and lands in the same list. */
  const proposalSent = (): { city: string; country: string; name: string } => {
    const sent = must(
      must(queue, 'the fake server').asked.find(
        (one) => one.path === '/api/teams' && one.init?.method === 'POST',
      ),
      'the proposal this case sent',
    )

    return JSON.parse(String(sent.init?.body))
  }

  /** The keys of that proposal, which is what a mark smuggled in beside the name would be. */
  const keysSent = (): string[] => Object.keys(proposalSent()).sort()

  /**
   * The list of towns, once the codebook has answered, and given three seconds and not the
   * twenty `test/setup.ts` gives a `findBy`. A list that never comes is a case that would
   * then be reported as one that timed out at five, which is what a starved runner reports
   * too; bounded under the case's own clock it says „Unable to find role=listbox" instead.
   */
  const theListOfTowns = (name: string) => screen.findByRole('listbox', { name }, { timeout: 3000 })

  it('takes the country from a town the codebook knows, holds it there, and sends both', async () => {
    const user = setupUser()
    renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Kranjski tekači')
    await typeATownTheCodebookKnows(user, 'Kranj', 'SI')

    /* Held and not merely filled in: a country the codebook brought with the town is not a
       question any more, and a control that let it be contradicted would file a team from
       Kranj in Croatia (PDL, 11.08.2026, „ukoliko se mesto prepozna, država se ne može
       promeniti"). */
    expect(screen.getByLabelText(/^Država/)).toBeDisabled()

    await send(user)
    await screen.findByRole('heading', { name: 'Predlog je poslat' })

    expect(proposalSent()).toMatchObject({ city: 'Kranj', country: 'SI' })
  })

  it('takes the country of the row that was pressed for a name two countries share', async () => {
    /* London is British and Canadian, and the British one is first in the codebook. The row
       that was pressed is what says which, so the country is the Canadian row's and not the
       first London there is (PDL, 11.08.2026: „Izabran London sa spiska jeste prepoznat, jer
       je red koji je pritisnut rekao koji je"). */
    const user = setupUser()
    renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Londonski trkači')
    await user.type(screen.getByLabelText(/^Mesto/), 'Londo')
    await user.click(
      within(await theListOfTowns('Ponuđena mesta')).getByRole('option', {
        name: /^London \(Kanada\)/,
      }),
    )

    expect(screen.getByLabelText(/^Mesto/)).toHaveValue('London')
    expect(screen.getByLabelText(/^Država/)).toHaveValue('CA')

    await send(user)
    await screen.findByRole('heading', { name: 'Predlog je poslat' })

    expect(proposalSent()).toMatchObject({ city: 'London', country: 'CA' })
    expect(keysSent()).toEqual(['bio', 'city', 'country', 'link', 'name'])
  })

  it('leaves the country to be chosen for a name two countries share, typed out in full', async () => {
    /* Typed, „London" says nothing: the codebook can mean either of two towns by it, and
       choosing for the member is how a team ends up in the wrong country with nothing on
       the screen saying so. The list is waited for because it is the proof that the
       codebook has arrived: a country still empty before that proves nothing. */
    const user = setupUser()
    renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Londonski trkači')
    await user.type(screen.getByLabelText(/^Mesto/), 'London')
    await theListOfTowns('Ponuđena mesta')

    const country = screen.getByLabelText(/^Država/)

    expect(country).toBeEnabled()
    expect(country).toHaveValue('')

    await send(user)

    expect(screen.getByText('Izaberi državu uz mesto.')).toBeVisible()

    await user.selectOptions(country, 'CA')
    await send(user)
    await screen.findByRole('heading', { name: 'Predlog je poslat' })

    expect(proposalSent()).toMatchObject({ city: 'London', country: 'CA' })
  })

  it('writes the name of the row that was pressed and not the letters that were typed, brackets and all', async () => {
    /* Two Romes in the United States carry the nearest bigger town in brackets since
       02.10.2026 (PDL, „Odluke iz ciscenja nalaza"), and what a member who presses one has
       typed is „Rome". The town that is sent is the row's, which is the name that tells it
       from its namesake, and the country is the row's too: the bare name stands in Italy
       as well, so it cannot say which it is. */
    const user = setupUser()
    renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači Marijete')
    await user.type(screen.getByLabelText(/^Mesto/), 'Rome')
    await user.click(
      within(await theListOfTowns('Ponuđena mesta')).getByRole('option', {
        name: /^Rome \(Marietta\)/,
      }),
    )

    expect(screen.getByLabelText(/^Mesto/)).toHaveValue('Rome (Marietta)')
    expect(screen.getByLabelText(/^Država/)).toHaveValue('US')

    await send(user)
    await screen.findByRole('heading', { name: 'Predlog je poslat' })

    expect(proposalSent()).toMatchObject({ city: 'Rome (Marietta)', country: 'US' })
    expect(keysSent()).toEqual(['bio', 'city', 'country', 'link', 'name'])
  })

  it.each([
    {
      page: 'the Serbian one',
      path: '/sr/novi-tim',
      team: /Naziv tima/,
      town: /^Mesto/,
      country: /^Država/,
      list: 'Ponuđena mesta',
      send: 'Pošalji predlog',
      done: 'Predlog je poslat',
      typed: 'Bukur',
      row: /^Bukurešt/,
      written: 'Bukurešt',
    },
    {
      page: 'the English one',
      path: '/en/novi-tim',
      team: /Team name/,
      town: /^Town/,
      country: /^Country/,
      list: 'Suggested towns',
      send: 'Send the proposal',
      done: 'The proposal has been sent',
      typed: 'Buchar',
      row: /^Bucharest/,
      written: 'Bucharest',
    },
  ])('writes the town the way $page writes it', async (words) => {
    /* The name of the row is the page's own: Bukurešt on the Serbian portal and Bucharest on
       the English one, and Novi Sad on both because Novi Sad is not called anything else
       (owner, 11.08.2026, `data/places.ts`). Both pages, because a name taken from the wrong
       column is right on one of them and wrong on the other. The country is Romania's on both,
       and it is the row's: on the English page the letters typed on the way spell towns of
       other countries (Buc, then Bucha), so a country left over from them would say so. */
    const user = setupUser()
    renderAt(words.path, 'competitor', '000002', undefined, DAY)

    await user.type(await screen.findByLabelText(words.team), 'Trkači Dunava')
    await user.type(screen.getByLabelText(words.town), words.typed)
    await user.click(
      within(await theListOfTowns(words.list)).getByRole('option', { name: words.row }),
    )

    expect(screen.getByLabelText(words.town)).toHaveValue(words.written)
    expect(screen.getByLabelText(words.country)).toHaveValue('RO')

    await user.click(screen.getByRole('button', { name: words.send }))
    await screen.findByRole('heading', { name: words.done })

    expect(proposalSent()).toMatchObject({ city: words.written, country: 'RO' })
  })

  it('takes a town the codebook has never heard of, with the country chosen beside it by hand', async () => {
    /* A hamlet of two hundred people, which is exactly what the field is allowed to take. The
       country is the member's answer here and the only one there is, and it is Bosnia's so
       that a request which said Serbia whatever was chosen would not pass. */
    const user = setupUser()
    renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači sa brda')
    await user.type(screen.getByLabelText(/^Mesto/), 'Zaseok pod brdom')

    const country = screen.getByLabelText(/^Država/)

    expect(country).toBeEnabled()

    await user.selectOptions(country, 'BA')
    await send(user)
    await screen.findByRole('heading', { name: 'Predlog je poslat' })

    expect(proposalSent()).toMatchObject({ city: 'Zaseok pod brdom', country: 'BA' })
  })

  it('refuses a town typed by hand with no country chosen, and points at the country', async () => {
    /* The rule that used to stand on a country field of its own and now stands on the town
       (`forms/validate.ts`): a town the codebook does not know leaves the country as the
       form opened it, which is empty, and a team founded in no country at all is what the
       server refuses with `theFormIsNotComplete`. Said at the door, and said on the control
       that has to be answered. */
    const user = setupUser()
    renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači sa brda')
    await user.type(screen.getByLabelText(/^Mesto/), 'Zaseok pod brdom')
    await send(user)

    const country = screen.getByLabelText(/^Država/)

    expect(screen.getByText('Izaberi državu uz mesto.')).toBeVisible()
    expect(country).toHaveAttribute('aria-invalid', 'true')
    /* And the town is no longer the one being blamed for it. */
    expect(screen.getByLabelText(/^Mesto/)).toHaveAttribute('aria-invalid', 'false')
    expect(screen.queryByRole('heading', { name: 'Predlog je poslat' })).toBeNull()

    await user.selectOptions(country, 'BA')
    await send(user)

    expect(await screen.findByRole('heading', { name: 'Predlog je poslat' })).toBeVisible()
    expect(proposalSent()).toMatchObject({ city: 'Zaseok pod brdom', country: 'BA' })
  })

  it('lets a town the codebook knows overrule a country that was chosen by hand before it', async () => {
    /* The order the two are answered in is the member's and not the form's. A country chosen
       while there was no town is a guess about a town not typed yet, and the codebook's word
       about the town that then is typed is the one that stands (PDL, 11.08.2026). Chosen
       the other way round the country would be Bosnia's and the team's town Kranj's. */
    const user = setupUser()
    renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Kranjski tekači')

    const country = screen.getByLabelText(/^Država/)

    await user.selectOptions(country, 'BA')

    expect(country).toHaveValue('BA')

    await typeATownTheCodebookKnows(user, 'Kranj', 'SI')

    expect(country).toBeDisabled()

    await send(user)
    await screen.findByRole('heading', { name: 'Predlog je poslat' })

    expect(proposalSent()).toMatchObject({ city: 'Kranj', country: 'SI' })
  })

  it('empties the country the town wrote when the town is typed over by one the codebook does not know', async () => {
    /* Owner, 20.10.2026 (PDL, „Čim ukucano ime mesta prestane da odgovara šifarniku, država koju je
       prepoznavanje upisalo se prazni i čeka izbor"; PENDING 29216): the country that came with
       Kranj is Kranj's, and a name that is no longer Kranj does not keep it. It stayed from
       11.08.2026 until then, and what stood there was sent: a team in a hamlet filed under a
       country nobody had chosen, with the form saying nothing because a country was there.

       Open to be chosen and not switched off, and refused at the door until it is, which is what the
       country standing there used to hide. */
    const user = setupUser()
    renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači sa brda')
    await typeATownTheCodebookKnows(user, 'Kranj', 'SI')

    const town = screen.getByLabelText(/^Mesto/)

    await user.clear(town)
    await user.type(town, 'Zaseok pod brdom')

    const country = screen.getByLabelText(/^Država/)

    expect(country).toHaveValue('')
    expect(country).toBeEnabled()

    await send(user)

    expect(screen.getByText('Izaberi državu uz mesto.')).toBeVisible()
    expect(country).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('heading', { name: 'Predlog je poslat' })).toBeNull()

    await user.selectOptions(country, 'BA')
    await send(user)
    await screen.findByRole('heading', { name: 'Predlog je poslat' })

    expect(proposalSent()).toMatchObject({ city: 'Zaseok pod brdom', country: 'BA' })
  })

  it('goes on when the codebook cannot be fetched, the town a plain box and the country chosen by hand', async () => {
    /* PDL, 03.10.2026, answered by the owner out of the options he was shown, on whether
       the towns count as a list that has to say it cannot be loaded: „Mesta: NE ... kad
       sifarnik ne stigne, polje ostaje obicno polje za tekst koje i dalje prima ukucano
       mesto, pa clan nije zaglavljen". So nothing is said and nothing is offered, and the
       country is the hand's: Croatia's here, so that it cannot be mistaken for anything the
       town said. */
    const server = serverThat((path) => (path === '/api/places' ? answeredWith(500) : null))

    try {
      const user = setupUser()
      renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

      await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači Morave')
      await user.type(screen.getByLabelText(/^Mesto/), 'Čačak')
      /* The request goes out on the second letter, so seeing it asked for is seeing the
         refusal on its way, and nothing the answer could bring is left to arrive later. */
      await waitFor(
        () => {
          expect(server.asked.some((one) => one.path === '/api/places')).toBe(true)
        },
        { timeout: 3000 },
      )

      const country = screen.getByLabelText(/^Država/)

      /* Named, because the language menu in the header is a listbox as well. */
      expect(screen.queryByRole('listbox', { name: 'Ponuđena mesta' })).toBeNull()
      expect(country).toBeEnabled()
      expect(country).toHaveValue('')

      await user.selectOptions(country, 'HR')
      await send(user)
      await screen.findByRole('heading', { name: 'Predlog je poslat' })

      expect(proposalSent()).toMatchObject({ city: 'Čačak', country: 'HR' })
    } finally {
      server.stop()
    }
  })
})

describe('a member who founds a team', () => {
  it('is in it from the next season the moment the proposal is approved, as the server holds it', async () => {
    /* The high finding of the review of PR 186: an approval wrote the organiser onto
       the team and nothing onto the member, so the founder was in no team at all and
       could found a second one the same minute. Owner, 05.09.2026: „Odmah ulazi u
       tim... on ce biti prvi i jedini clan u tom trenutku", and the team scores from
       1 January, so the season written is the next one.

       SINCE 23.11.2026 THE SERVER WRITES THE SEAT (`FoundingATeam`, measured in Java by
       `VerificationWriteApiTest`) and the screen writes nothing into the session: the case
       that read „what the session was told" held the copy that stood beside the server's
       team as a second one. What is held here is what the screen does instead: it asks for
       the decision, and the two lists it reads again agree on one team with its founder in
       it, from the season the server named. */
    const user = setupUser()
    const { router } = renderAt('/sr/novi-tim', 'moderator', '000002', undefined, DAY, <Saved />)

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači Morave')
    await typeATownTheCodebookKnows(user, 'Čačak', 'RS')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))
    await screen.findByRole('heading', { name: 'Predlog je poslat' })

    await asTheSuperadmin(user, router)

    const heading = await theHeadingOfTheCard(user, 'Trkači Morave')
    const card = within(must(heading.closest('li'), 'the card the heading stands in'))

    await user.click(card.getByRole('button', { name: 'Odobri' }))

    await waitFor(() => {
      expect(
        must(queue, 'the fake server').asked.filter(
          (one) => one.init?.method === 'POST' && one.path.endsWith('/decision'),
        ),
      ).toHaveLength(1)
    })

    /* Nothing written into the session: not the team and not the member's seat. */
    expect(within(screen.getByRole('list', { name: 'session records' })).queryAllByRole('listitem')).toHaveLength(0)

    /* And the founder is in the one team the server made, counted once, from the next season. */
    await router.navigate('/sr/tim/trkaci-morave')

    expect(await screen.findByRole('heading', { level: 1, name: 'Trkači Morave' })).toBeVisible()
    expect(await screen.findByText(/1 član/)).toBeVisible()
    expect(within(await screen.findByRole('table', { name: 'Članovi' })).getAllByRole('row')).toHaveLength(2)
  }, SLOW)
})

describe('a member who has founded one team', () => {
  const found = async (user: ReturnType<typeof setupUser>, name: string) => {
    await user.type(await screen.findByLabelText(/Naziv tima/), name)
    await typeATownTheCodebookKnows(user, 'Čačak', 'RS')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))
    await screen.findByRole('heading', { name: 'Predlog je poslat' })
  }

  const approve = async (user: ReturnType<typeof setupUser>, name: string) => {
    const card = within(await openTheCardOf(user, new RegExp(name)))

    await user.click(card.getByRole('button', { name: 'Odobri' }))
  }

  it('cannot found a second one, by the button or by the address', async () => {
    /* Walked the whole way, because the two halves passed apart: the approval writes
       the team onto the member's record in the session, and the door read the file on
       the disc, which knows nothing of it. Read that way the founder walked back in
       and founded a second team the same minute — two teams, one organiser, measured
       in review on 05.09.2026. */
    const user = setupUser()
    const { router } = renderAt('/sr/novi-tim', 'moderator', '000002', undefined, DAY)

    await found(user, 'Trkači Morave')
    await asTheSuperadmin(user, router)
    await approve(user, 'Trkači Morave')

    /* The founder reads the portal as himself, which the screen „Timovi” does not let him do. */
    await user.selectOptions(await screen.findByLabelText('Uloga'), 'competitor')
    await router.navigate('/sr/timovi')
    await screen.findByRole('table', { name: 'Timovi' })

    expect(screen.queryByRole('link', { name: /^Prijavi\s+tim$/ })).toBeNull()

    await router.navigate('/sr/novi-tim')

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr')
    })
  }, SLOW)

  it('cannot have a second one approved out of the queue either', async () => {
    /* The other road to the same place, and it survives the fix above: at the moment
       a second proposal is sent the member may really have no team, because the first
       is only waiting, so the door lets them through. What must refuse is the
       decision, and until 05.09.2026 nothing between two waiting proposals and two
       approved teams asked whose they were (review).

       Two proposals from one member wait in the file, so this is one press and not a
       second walk through the form: the sweep is where the answer has to be carried,
       since the session does not change while a loop runs. */
    const user = setupUser()

    renderAt('/sr/administracija/timovi', 'superadmin', '000002', undefined, DAY)

    /* „Odobri sve” is gone from the teams (owner, 19.12.2026, PDL: „„Odobri sve” se uklanja sa timova”; svaka stavka se odobrava u svom
       prozoru), so the two proposals are decided one in its window and then the other in its own: the first one settled puts its member into a
       team, and the second is refused by the same rule the door keeps. */
    await user.click(within(await openTheCardOf(user, /Timočka trkačka družina/)).getByRole('button', { name: 'Odobri' }))
    await waitFor(() => {
      expect(decisionsSent()).toHaveLength(1)
    })

    const second = within(await showTheCard(user, /Moravski maratonci/))

    expect(await second.findByText(/već u timu/)).toBeVisible()
    expect(second.getByRole('button', { name: 'Odobri' })).toHaveAttribute('aria-disabled', 'true')
    await user.click(second.getByRole('button', { name: 'Odobri' }))

    /* One of the two, not both. */
    expect(decisionsSent()).toHaveLength(1)
    expect(within(await theRowOfTheTeam(user, /Moravski maratonci/)).getByRole('button', { name: /^Odobri predlog/ })).toBeVisible()
    expect(within(await theRowOfTheTeam(user, /Timočka trkačka družina/)).queryByRole('button', { name: /^Odobri predlog/ })).toBeNull()
  }, SLOW)

  it('is told why the second one cannot be taken', async () => {
    /* Said rather than merely done, which is the shape this queue already keeps for
       every other reason a proposal cannot be approved (`teamProposal.ts`). */
    const user = setupUser()

    renderAt('/sr/administracija/timovi', 'superadmin', '000002', undefined, DAY)

    await user.click(within(await openTheCardOf(user, /Timočka trkačka družina/)).getByRole('button', { name: 'Odobri' }))
    await waitFor(() => {
      expect(decisionsSent()).toHaveLength(1)
    })

    const card = within(await showTheCard(user, /Moravski maratonci/))

    expect(await card.findByText(/već u timu/)).toBeVisible()
  }, SLOW)
})

describe('the queue of teams without the members', () => {
  /* The decision needs to know whether whoever sent a proposal already has a team,
     and that is read off the member list. Two states and not one, because `dataOr`
     answers the same for a file on its way and one that failed: told to wait for
     something that will never come, a moderator is refused the decision for good and
     reads a sentence that is not true. The queue of dates does the same over its own
     two files, and `AdminEvents` over the results. */
  const withMembers = async (
    /* Handed the real reader, because the stub is `globalThis.fetch` by the time this
       runs and a case that asks for it again asks itself. */
    answer: (input: RequestInfo | URL, served: typeof globalThis.fetch) => Promise<Response>,
  ) => {
    const served = globalThis.fetch

    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes('competitors') ? answer(input, served) : served(input, init),
    )

    return () => {
      vi.stubGlobal('fetch', served)
    }
  }

  it('refuses the second one even when the member record is gone', async () => {
    /* The other home of „this member already has a team": the team itself carries the
       number that made it (`organizerMemberNumber`). Read off the member's record
       alone, the two came apart the moment the record was not there to write to — a
       member deleted from the list, or simply absent from it — and „Odobri" pressed
       twice made two teams for one number, while the sweep survived only because it
       carries its own list along the walk (review, 05.09.2026).

       Served without that member rather than deleted through the administration: the
       state under test is „the record is not there", and the shorter road to it says
       so more plainly. */
    const back = await withMembers(async (input, served) => {
      const answer = await served(input)
      const members: { memberNumber: string }[] = await answer.json()

      return new Response(JSON.stringify(members.filter((one) => one.memberNumber !== '000004')), {
        headers: { 'content-type': 'application/json' },
      })
    })

    try {
      const user = setupUser()

      renderAt('/sr/administracija/timovi', 'superadmin', '000002', undefined, DAY)

      for (const name of ['Timočka trkačka družina', 'Moravski maratonci']) {
        const card = within(await showTheCard(user, new RegExp(name)))
        const decide = card.getByRole('button', { name: 'Odobri' })

        if (decide.getAttribute('aria-disabled') !== 'true') {
          await user.click(decide)
        }
      }

      expect(within(await theRowOfTheTeam(user, /Timočka trkačka družina/)).queryByRole('button', { name: /^Odobri predlog/ })).toBeNull()
      expect(within(await theRowOfTheTeam(user, /Moravski maratonci/)).getByRole('button', { name: /^Odobri predlog/ })).toBeVisible()
    } finally {
      back()
    }
  }, SLOW)

  /* THE THREE STATES OF THE LIST OF MEMBERS ARE SAID BY THE SCREEN „TIMOVI” ITSELF since phase 3: the table is drawn from the teams and the
     members together (`combineResources`), so a window of a proposal opens only on a list that has arrived, and a list that is still coming or
     has failed leaves the screen on the sentence of its own state and no control that could decide. */
  it('says it is waiting for them while they are still coming', async () => {
    const back = await withMembers(async () => new Promise<Response>(() => undefined))

    try {
      renderAt('/sr/administracija/timovi', 'superadmin', '000002', undefined, DAY)

      expect((await screen.findAllByText(sr.data.loading)).length).toBeGreaterThan(0)
      expect(screen.queryByRole('table', { name: 'Timovi (administracija)' })).toBeNull()
      expect(screen.queryByRole('button', { name: /^Odobri/ })).toBeNull()
    } finally {
      back()
    }
  }, SLOW)

  it('says the decision cannot be taken at all when they will not come', async () => {
    const back = await withMembers(async () => new Response('', { status: 500 }))

    try {
      renderAt('/sr/administracija/timovi', 'superadmin', '000002', undefined, DAY)

      expect(await screen.findByText(sr.data.error)).toBeVisible()
      expect(screen.queryByRole('button', { name: /^Odobri/ })).toBeNull()
    } finally {
      back()
    }
  }, SLOW)

  it('says in the words of the dictionary that no list is to be had, once, and takes no decision', async () => {
    /* THE SENTENCE OF `data.error`, asked by its words and not by a fragment of them: `/ne može učitati/` is a pattern any sentence about a list
       may satisfy. Said ONCE for the screen, and nothing is written meanwhile. */
    const server = serverThat(() => null)
    const back = await withMembers(async () => new Response('', { status: 500 }))

    try {
      renderAt('/sr/administracija/timovi', 'superadmin', '000002', undefined, DAY)

      expect(await screen.findByText(sr.data.error)).toBeVisible()
      expect(screen.getAllByText(sr.data.error)).toHaveLength(1)
      expect(screen.queryByText(sr.data.loading)).toBeNull()
      expect(screen.queryByRole('button', { name: /^Odobri/ })).toBeNull()
      expect(
        server.asked.filter((one) => one.init?.method !== undefined && one.init.method !== 'GET'),
      ).toEqual([])
    } finally {
      back()
      server.stop()
    }
  }, SLOW)

  it('does not say the list failed while it is still coming', async () => {
    /* THE OTHER HALF OF THE PAIR, so a screen that said the failed sentence for both states does not pass on the strength of the case above. */
    const back = await withMembers(async () => new Promise<Response>(() => undefined))

    try {
      renderAt('/sr/administracija/timovi', 'superadmin', '000002', undefined, DAY)

      expect((await screen.findAllByText(sr.data.loading)).length).toBeGreaterThan(0)
      expect(screen.queryByText(sr.data.error)).toBeNull()
    } finally {
      back()
    }
  }, SLOW)
})

describe('a team the moment it is approved', () => {
  it('draws its own page with its founder in it, and says so in the count', async () => {
    /* PDL, 05.09.2026: the founder „je od tog trenutka prvi i jedini član i vidi se u
       sastavu tima". Read from two places at once, the page said both things: „Izmeni"
       for the founder, because that half read the session, and „0 članova" under it,
       because the roster read the file (review, 05.09.2026). */
    /* On a day inside the transfer window, like every other signed-in reading here.
       Read on the real day, the walk approves a team on a day the portal does not take
       one at all. Until 06.09.2026 the season written into the founder's record then came
       out as the **current** one, so the new team's page drew them in this season's
       standing with four races behind them; `transfersTakeEffect` answers with the season
       that has not begun on every day now, but the walk is still pinned, because what it
       measures is the founding and not the arithmetic. Both states pass these three assertions, so the
       day has to be pinned or the walk quietly changes what it measures on 15 October
       (review, 05.09.2026). */
    /* The server names the season the founder is in from, off the day the proposal was sent
       (`SeasonClock.seasonAProposedTeamIsOf`): sent in the window of 2027 it is 2028. The fake is told it, because it has no clock. */
    queue?.stop()
    queue = fakeQueue([], 2028)

    const user = setupUser()
    const { router } = renderAt('/sr/administracija/timovi', 'superadmin', '000004', undefined, A_WINDOW_DAY_OF_THE_FIRST_SEASON)

    const card = within(await openTheCardOf(user, /Timočka trkačka družina/))

    await user.click(card.getByRole('button', { name: 'Odobri' }))
    await waitFor(() => {
      expect(decisionsSent()).toHaveLength(1)
    })

    /* The founder reads his team's page as himself, which the screen „Timovi” does not let him do. */
    await user.selectOptions(await screen.findByLabelText('Uloga'), 'competitor')
    await router.navigate('/sr/tim/timocka-trkacka-druzina')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Timočka trkačka družina' }),
    ).toBeVisible()
    expect(await screen.findByText(/1 član/)).toBeVisible()
    expect(screen.queryByText(/0 članova/)).toBeNull()
    /* And in **this** season the team has nobody, because a team founded in the
       window scores from 1 January: the count above is who is in the team, the table
       below is who was in it that season, and the two are different questions.

       **Read on a day of 2027 since 17.10.2026**, because the page of a team opens on the season
       shown and in 2026 that is 2027 itself, the season the founder joins (owner: „otvara tekuću
       sezonu (najmanje 2027)"). On a day of the first season the next one is the founder's. */
    expect(screen.getByText(/te sezone nije imao članova/)).toBeVisible()
    /* And the founder is the one who may change it, which is the other half of the
       same answer and the reason the two must be read off one list. */
    expect(screen.getByRole('link', { name: 'Izmeni' })).toBeVisible()
  }, SLOW)

  it('puts the founder on the roster of the first season, when the team is founded before it', async () => {
    /* The other half of the case above, and the one the owner's decision of 17.10.2026 creates: read
       on a day of 2026 the page of a team opens on 2027, which is the season a team founded in this
       window begins in, so the founder is on its roster, on nought. */
    const user = setupUser()
    const { router } = renderAt('/sr/administracija/timovi', 'superadmin', '000004', undefined, DAY)

    const card = within(await openTheCardOf(user, /Timočka trkačka družina/))

    await user.click(card.getByRole('button', { name: 'Odobri' }))
    await waitFor(() => {
      expect(decisionsSent()).toHaveLength(1)
    })

    await user.selectOptions(await screen.findByLabelText('Uloga'), 'competitor')
    await router.navigate('/sr/tim/timocka-trkacka-druzina')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Timočka trkačka družina' }),
    ).toBeVisible()
    expect(await screen.findByText(/1 član/)).toBeVisible()
    expect(screen.queryByText(/te sezone nije imao članova/)).toBeNull()
    expect(within(await screen.findByRole('table', { name: 'Članovi' })).getAllByRole('row')).toHaveLength(2)
    expect(screen.getByLabelText('Sezona')).toHaveValue('2027')
  }, SLOW)
})

describe('who the queue of new teams says decides', () => {
  it('names both, because both may (PDL P13, P21)', () => {
    /* This is the text the queue's own page carries into its description, and it
       said "Svaki nov tim odobrava superadministrator" for as long as P13 did.
       Changing P13 and leaving it was how the decision and the screen went on
       disagreeing one file further along, and nothing was measuring it. */
    const said = sr.verification.fromTeams

    expect(said).toMatch(/[Ss]uperadmin/)
    expect(said).toMatch(/moderator/)
  })
})

describe('what the screen promises a member', () => {
  it('promises no answer, because none arrives', async () => {
    /* It used to say the answer comes to your messages. Nothing writes it there:
       the inbox is written to on one queue only, the pictures, so a decision on
       a proposal reaches nobody (PENDING R9).

       Checked by counting the inbox rather than by matching the old sentence,
       which any other wording of the same promise would have slipped past. */
    const user = setupUser()
    const { router } = renderAt('/sr/poruke', 'competitor', '000002', undefined, DAY)

    const before = within(await screen.findByRole('list')).getAllByRole('listitem').length

    await router.navigate('/sr/novi-tim')
    await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači Morave')
    await typeATownTheCodebookKnows(user, 'Čačak', 'RS')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))
    await screen.findByRole('heading', { name: 'Predlog je poslat' })

    await router.navigate('/sr/poruke')

    expect(within(await screen.findByRole('list')).getAllByRole('listitem')).toHaveLength(before)
  })

  it('promises no sight of it either, because there is no screen that shows one', async () => {
    /* A proposal lives in the session and is read in the administration alone,
       so "only you can see it" would have been the same kind of promise. */
    const user = setupUser()
    const { router } = renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači Morave')
    await typeATownTheCodebookKnows(user, 'Čačak', 'RS')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))
    await screen.findByRole('heading', { name: 'Predlog je poslat' })

    await router.navigate('/sr/timovi')
    await screen.findByRole('table', { name: 'Timovi' })

    expect(screen.queryByText('Trkači Morave')).toBeNull()
  })
})

describe('a name a team in the league already answers to', () => {
  it('is refused at the door rather than a fortnight later', async () => {
    /* PDL: the name must not be taken by a team already approved. A member told
       at the door can change it; a member told a fortnight later by a refusal
       has to start again. */
    const user = setupUser()
    renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

    /* In another case and without the diacritics, which is what the league
       already holds as "Dunavski trkači": the check is on the address the name
       makes, so neither of those two is a different team. */
    await user.type(await screen.findByLabelText(/Naziv tima/), 'dunavski TRKACI')
    await typeATownTheCodebookKnows(user, 'Čačak', 'RS')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))

    /* Including the sentence that says why this counts as the same name. Told
       only that a team of that name exists, a member goes looking for it on the
       list of teams and does not find the name they typed. */
    expect(screen.getByText(/Tim sa ovim nazivom već postoji/)).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Predlog je poslat' })).toBeNull()
  })

  it('is refused when it is the same name written in the other script', async () => {
    /* The league is Balkan and written in both, so this is the team the league
       already has and not a second one. Before the address knew any Cyrillic
       this went through, and the team it made answered at `/tim/`. */
    const user = setupUser()
    renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Дунавски тркачи')
    await typeATownTheCodebookKnows(user, 'Novi Sad', 'RS')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))

    expect(screen.getByText(/Izaberi drugi naziv/)).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Predlog je poslat' })).toBeNull()
  })
})

describe('a name that makes no address at all', () => {
  it('is refused, because a team without an address is a team with no page', async () => {
    /* Not the same fault as a taken name, and it cannot be told as one: the
       first such team would answer at `/tim/`, and the next proposal would be
       refused as a name already taken though the two share nothing. */
    const user = setupUser()
    renderAt('/sr/novi-tim', 'competitor', '000002', undefined, DAY)

    await user.type(await screen.findByLabelText(/Naziv tima/), '???')
    await typeATownTheCodebookKnows(user, 'Niš', 'RS')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))

    expect(screen.getByText(/Naziv tima mora da ima bar jedno slovo ili cifru/)).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Predlog je poslat' })).toBeNull()
  })
})

describe('a proposal from somebody the member list does not hold', () => {
  it('goes through, with no name beside it rather than the word undefined', async () => {
    /* The member list is read to put a name on the proposal, and it can come
       back without one: a number handed out during this visit is not in the file
       the list is read from, and after the database arrives the two can be a
       moment apart for a hundred other reasons. What must not happen is that the
       proposal is refused, or that it goes to the moderator signed "undefined". */
    const user = setupUser()
    /* Signed in as the superadmin, so the queue can be opened at the end of it,
       but under a number the member list does not hold. */
    const { router } = renderAt('/sr/novi-tim', 'moderator', '999999', undefined, DAY)

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači Morave')
    await typeATownTheCodebookKnows(user, 'Čačak', 'RS')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))

    expect(await screen.findByRole('heading', { name: 'Predlog je poslat' })).toBeVisible()
    await asTheSuperadmin(user, router)
    const waiting = await screen.findByRole('table', { name: 'Timovi (administracija)' })

    expect(within(waiting).getByText('Trkači Morave')).toBeVisible()
    expect(within(waiting).queryByText(/undefined/)).toBeNull()
  })
})

describe('the queue of new teams', () => {
  it('holds what a member proposed, beside what was already in it', async () => {
    /* The whole point of the exercise: a moderator opening the queue cannot tell
       which of two waiting teams came from a file and which from a member,
       because once there is a database there is no such difference. */
    const user = setupUser()
    const { router } = renderAt('/sr/novi-tim', 'moderator', '000002', undefined, DAY)

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači Morave')
    await typeATownTheCodebookKnows(user, 'Čačak', 'RS')
    await user.type(screen.getByLabelText(/^Opis tima/), 'Trčimo zajedno već tri godine.')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))
    await screen.findByRole('heading', { name: 'Predlog je poslat' })
    await asTheSuperadmin(user, router)

    const waiting = await screen.findByRole('table', { name: 'Timovi (administracija)' })

    /* Beside the ones from the file, not instead of them: the header row and more than one proposal. */
    expect(within(waiting).getAllByRole('row').length).toBeGreaterThan(2)
    expect(within(waiting).getByText('Trkači Morave')).toBeVisible()

    const card = within(await openTheCardOf(user, /Trkači Morave/))

    /* Carrying what they said, which is what a moderator decides on: `body` is the
       description the member wrote (`VerificationApi`, since 23.11.2026; the note is gone),
       drawn in a box of its own that a moderator may correct like the rest, and the town is not
       built into it - it is on the card as its own two fields, which `TeamFields` draws as
       inputs a moderator may still correct (owner, 03.08.2026). */
    /* Drawn on „Ispravi" since the approved draft 07c (owner, 28.11.2026, O4: „predlog tima je zatvoren red"). */
    await user.click(card.getByRole('button', { name: 'Ispravi' }))

    expect(card.getByLabelText('Opis tima')).toHaveValue('Trčimo zajedno već tri godine.')
    expect(card.getByLabelText('Mesto')).toHaveValue('Čačak')
    expect(card.getByLabelText(/^Država/)).toHaveValue('RS')
  })

  it('names a country from outside the region, not its code', async () => {
    /* The dictionary held five countries, the ones the league is run in, and the
       card asked it for whatever code the member picked. The select is filled
       from countries.json, which holds two hundred and fifty two, so a team from
       Slovenia reached the moderator as the words `country.SI` (countryName).

       Slovenia rather than Serbia on purpose: every other flow here ends on RS,
       which the five happened to hold, so all of them passed either way. The
       country is the one the codebook writes beside Kranj and nobody chooses it
       any more (PDL, 03.10.2026), so the case waits for it and does not pick it. */
    const user = setupUser()
    const { router } = renderAt('/sr/novi-tim', 'moderator', '000002', undefined, DAY)

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Kranjski tekači')
    await typeATownTheCodebookKnows(user, 'Kranj', 'SI')
    await user.type(screen.getByLabelText(/^Opis tima/), 'Trčimo Julijske Alpe.')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))
    await screen.findByRole('heading', { name: 'Predlog je poslat' })
    await asTheSuperadmin(user, router)

    const waiting = await screen.findByRole('table', { name: 'Timovi (administracija)' })
    const card = within(await openTheCardOf(user, /Kranjski tekači/))

    /* The country is on the card as its own field now (`TeamFields`), read by the
       code the form sent and drawn as the name the select already shows it under -
       never composed into a sentence here, which is what answered `country.SI`
       when the select was asked for a code it had no name for. */
    await user.click(card.getByRole('button', { name: 'Ispravi' }))

    expect(card.getByLabelText(/^Država/)).toHaveValue('SI')
    expect(card.queryByText(/country\./)).toBeNull()
    expect(within(waiting).queryByText(/country\./)).toBeNull()
  })

  it('counts the proposal wherever the queue is counted, not only in the queue', async () => {
    /* Counted once, in one place, so the number beside the queue in the
       navigation and the queue itself cannot disagree (pending.ts). A moderator
       told nothing is waiting, on a screen about to show them something, stops
       believing the number. */
    const user = setupUser()
    const { router } = renderAt('/sr/administracija/timovi', 'superadmin', '000002', undefined, DAY)

    /* The tally of the screen „Timovi” in the records of the administration (`adminStrip.test.tsx` names it so): one place, read by the
       strip and by the screen's own view „Zahteva akciju”. */
    const named = async () => {
      const link = await screen.findByRole('link', { name: /^Timovi, \d+ na čekanju$/ })

      return Number(/^Timovi, (\d+)/.exec(link.getAttribute('aria-label') ?? link.textContent ?? '')?.[1])
    }

    await screen.findByRole('table', { name: 'Timovi (administracija)' })
    const before = await named()

    await user.selectOptions(await screen.findByLabelText('Uloga'), 'competitor')
    await router.navigate('/sr/novi-tim')
    await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači Morave')
    await typeATownTheCodebookKnows(user, 'Čačak', 'RS')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))
    await screen.findByRole('heading', { name: 'Predlog je poslat' })
    await asTheSuperadmin(user, router)
    await screen.findByRole('table', { name: 'Timovi (administracija)' })

    expect(await named()).toBe(before + 1)
  })
})

describe('a proposal a moderator accepts', () => {
  /* What approving does beyond writing down the decision (owner, 03.08.2026,
     PDL P13): the team is made, the member who proposed it is its organiser,
     and that member is told in the inbox. */
  const propose = async (user: ReturnType<typeof setupUser>, name: string) => {
    await user.type(await screen.findByLabelText(/Naziv tima/), name)
    await typeATownTheCodebookKnows(user, 'Čačak', 'RS')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))
    await screen.findByRole('heading', { name: 'Predlog je poslat' })
  }

  it('leaves the notice to the member who asked for it to the route, and writes none of its own', async () => {
    /* Not a message on a screen nobody is looking at: the decision may come days later, and
       since 23.11.2026 the route writes it (`VerificationWriteApi`, the sentence in
       `TeamDecisionsCarryWhatTheCardShowsTest`). What stays on this screen is that the
       approval is asked of the route and that a second sentence is not written beside the
       route's, which is what the member used to read twice. */
    const user = setupUser()
    const { router } = renderAt('/sr/novi-tim', 'moderator', '000002', undefined, DAY)

    await propose(user, 'Trkači Morave')

    await asTheSuperadmin(user, router)
    const mine = await openTheCardOf(user, /Trkači Morave/)

    await user.click(within(mine).getByRole('button', { name: 'Odobri' }))

    await waitFor(() => {
      expect(
        must(queue, 'the fake server').asked.filter(
          (one) => one.init?.method === 'POST' && /^\/api\/verification\/\d+\/decision$/.test(one.path),
        ),
      ).toHaveLength(1)
    })

    await router.navigate('/sr/poruke')
    const inbox = within(await screen.findByRole('list'))

    expect(inbox.queryByText(/Tim "Trkači Morave" je prihvaćen/)).toBeNull()
  })

  it('makes the team, with the member who proposed it as its organiser', async () => {
    const user = setupUser()
    const { router } = renderAt('/sr/novi-tim', 'moderator', '000002', undefined, DAY)

    await propose(user, 'Trkači Morave')

    await asTheSuperadmin(user, router)
    const mine = await openTheCardOf(user, /Trkači Morave/)

    await user.click(within(mine).getByRole('button', { name: 'Odobri' }))

    /* A record like any other from that moment: in the administration's list of
       teams, with the town it was proposed with. */
    await asTheSuperadmin(user, router)
    const listed = within(await screen.findByRole('table', { name: 'Timovi (administracija)' }))
    const row = must(
      listed.getAllByRole('row').find((one) => /Trkači Morave/.test(one.textContent ?? '')),
      'red novog tima',
    )

    expect(within(row).getByText('Čačak')).toBeVisible()
  })

  it('leaves nothing behind when the proposal is turned down', async () => {
    /* The other half. A refusal makes no team and writes to nobody: the reason
       is written down, and this queue hands nothing back to a member. */
    const user = setupUser()
    const { router } = renderAt('/sr/novi-tim', 'moderator', '000002', undefined, DAY)

    await propose(user, 'Trkači Morave')

    await asTheSuperadmin(user, router)
    const mine = await openTheCardOf(user, /Trkači Morave/)

    await user.click(within(mine).getByRole('button', { name: 'Odbij' }))
    await user.type(screen.getByLabelText(/Razlog/), 'Već postoji tim tog imena u Čačku.')
    await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))

    await asTheSuperadmin(user, router)
    const listed = within(await screen.findByRole('table', { name: 'Timovi (administracija)' }))

    expect(listed.queryByText('Trkači Morave')).toBeNull()
  })
})

describe('what a moderator may do before accepting a proposal', () => {
  /* The owner asked for it in the same breath as the approval: whoever decides
     may or may not change the team's data, and if they accept, the member is
     told (PDL P13, 03.08.2026). The name, the town and the country arrive as the
     member typed them and the team carries them from then on. */
  const open = async (member: string | null = null) => {
    const rendered = renderAt('/sr/administracija/timovi', 'superadmin', member, undefined, DAY)
    await screen.findByRole('table', { name: 'Timovi (administracija)' })

    return rendered
  }

  /* The card of a proposal, in the window of its item over the screen „Timovi” (phase 3 of the screen): shown by the text it carries, and the window
     it stands in is put away when another card is asked for. */
  const card = (name: RegExp) => showTheCard(setupUser(), name)

  it('offers the three things the team will be made of', async () => {
    const user = setupUser()
    await open()

    const mine = within((await card(/Timočka/)))

    /* On „Ispravi", and not before it (owner, 28.11.2026, O4: „predlog tima je zatvoren red"). */
    expect(mine.queryByLabelText('Naziv tima')).toBeNull()

    await user.click(mine.getByRole('button', { name: 'Ispravi' }))

    expect(mine.getByLabelText('Naziv tima')).toHaveValue('Timočka trkačka družina')
    expect(mine.getByLabelText('Mesto')).toHaveValue('Zaječar')
    expect(mine.getByLabelText(/^Država/)).toHaveValue('RS')
  })

  it('makes the team out of what was corrected, not out of what arrived', async () => {
    const user = setupUser()
    const { router } = await open()

    await user.click(within((await card(/Timočka/))).getByRole('button', { name: 'Ispravi' }))
    const name = within((await card(/Timočka/))).getByLabelText('Naziv tima')
    await user.clear(name)
    await user.type(name, 'Timočka družina')

    await user.click(within((await card(/Timočka družina/))).getByRole('button', { name: 'Odobri sa ispravkom' }))

    await asTheSuperadmin(user, router)
    const row = await theRowOfTheTeam(user, /Timočka družina/)
    const listed = within(screen.getByRole('table', { name: 'Timovi (administracija)' }))

    expect(within(row).getByText('Timočka družina')).toBeVisible()
    expect(listed.queryByText('Timočka trkačka družina')).toBeNull()
  })

  it('refuses a name a team in the league already answers to', async () => {
    /* PDL P13. The address is read off the name, so two teams under one name are
       two teams under one address. The moderator has the field to put it right,
       or the way back to whoever sent it. */
    const user = setupUser()
    const { router } = await open()

    await user.click(within((await card(/dunavski trkači/))).getByRole('button', { name: 'Odobri' }))

    /* Still waiting: nothing was settled and nothing was made. */
    expect((await card(/dunavski trkači/))).toBeVisible()
    expect(decisionsSent()).toEqual([])

    await asTheSuperadmin(user, router)

    expect(within(await theRowOfTheTeam(user, /dunavski trkači/)).getByRole('button', { name: /^Odobri predlog/ })).toBeVisible()
  })

  it('takes it once the name is put right', async () => {
    const user = setupUser()
    const { router } = await open()

    await user.click(within((await card(/dunavski trkači/))).getByRole('button', { name: 'Ispravi' }))
    const name = within((await card(/dunavski trkači/))).getByLabelText('Naziv tima')
    await user.clear(name)
    await user.type(name, 'Dunavski trkači Novi Sad')

    await user.click(within((await card(/Dunavski trkači Novi Sad/))).getByRole('button', { name: 'Odobri sa ispravkom' }))

    await asTheSuperadmin(user, router)

    expect(within(await theRowOfTheTeam(user, /Dunavski trkači Novi Sad/)).getByText('Dunavski trkači Novi Sad')).toBeVisible()
  })

  it('refuses one that is missing something a team cannot be made without', async () => {
    const user = setupUser()
    const { router } = await open()

    await user.click(within((await card(/Timočka/))).getByRole('button', { name: 'Ispravi' }))
    const city = within((await card(/Timočka/))).getByLabelText('Mesto')
    await user.clear(city)

    await user.click(within((await card(/Timočka/))).getByRole('button', { name: 'Odobri sa ispravkom' }))

    expect((await card(/Timočka/))).toBeVisible()
    expect(decisionsSent()).toEqual([])

    await asTheSuperadmin(user, router)

    expect(within(await theRowOfTheTeam(user, /Timočka trkačka družina/)).getByRole('button', { name: /^Odobri predlog/ })).toBeVisible()
  })

  it('takes a country the moderator chooses instead of the one that arrived', async () => {
    /* The third of the three fields. A member can pick the wrong one out of two
       hundred and fifty, and the team carries it from then on. */
    const user = setupUser()
    const { router } = await open()

    await user.click(within((await card(/Timočka/))).getByRole('button', { name: 'Ispravi' }))
    await user.selectOptions(within((await card(/Timočka/))).getByLabelText(/^Država/), 'BA')
    await user.click(within((await card(/Timočka/))).getByRole('button', { name: 'Odobri sa ispravkom' }))

    /* Read on the team's own form, because the list of teams has no column for
       a country: the record is what has to carry it. */
    await asTheSuperadmin(user, router)
    await user.click(within(await theRowOfTheTeam(user, /Timočka/)).getByRole('button', { name: 'Timočka trkačka družina' }))

    expect(await within(await screen.findByRole('dialog', { name: /^Podaci tima: Timočka/ })).findByLabelText(/^Država/)).toHaveValue('BA')
  })

  it('makes the member who proposed it the organiser of the team', async () => {
    /* "Admin prava za svoj tim" out of the owner's decision, which P21 already
       calls being a team's organiser: not a new role but something a competitor
       carries. */
    const user = setupUser()
    const { router } = await open()

    await user.click(within((await card(/Timočka/))).getByRole('button', { name: 'Odobri' }))

    await asTheSuperadmin(user, router)
    const row = await theRowOfTheTeam(user, /Timočka/)

    /* The member who sent that proposal in, by the name the portal knows them
       by, and not "Nema organizatora". The seeded proposal comes from a member with
       no team of their own since 05.09.2026: a proposal from somebody who already has
       one cannot be approved at all, which is the rule this walk would otherwise be
       measuring around. */
    expect(within(row).getByText('Časlav Radenković')).toBeVisible()
  })

  it('writes to the member who proposed it and to nobody else', async () => {
    /* An empty recipient means the whole league as far as the inbox is
       concerned (session/context.ts). Read from a different member's account
       than the one that proposed it, because approving as the proposer cannot
       tell a letter from an announcement. */
    const user = setupUser()
    /* Not 000007, who sent both proposals in the file. */
    const { router } = renderAt('/sr/administracija/timovi', 'superadmin', '000001', undefined, DAY)

    await user.click(within((await card(/Timočka/))).getByRole('button', { name: 'Odobri' }))
    await waitFor(() => {
      expect(decisionsSent()).toHaveLength(1)
    })

    await user.selectOptions(await screen.findByLabelText('Uloga'), 'competitor')
    await router.navigate('/sr/poruke')
        const inbox = within(await screen.findByRole('list'))

    expect(inbox.queryByText(/Timočka trkačka družina.*prihvaćen|prihvaćen.*Timočka/)).toBeNull()
  })

  it('gives two teams approved in one visit two identities, the one corrected and the one the sweep took', async () => {
    /* The fault a call per item walks into. What identity is free is read out of
       the session, and the session does not change while a loop runs, so forty
       approvals in one click were forty teams under one identity: the list draws
       them under one key, an edit to either reaches both, and deleting one
       deletes both. */
    const user = setupUser()
    const { router } = await open()

    /* Renamed so both go through, since the second carries a name the league already has. Approved with its correction by the correction's own
       button, and the other proposal is then approved in its own window (the sweep that took it is gone from the teams: owner, 19.12.2026, PDL:
       „„Odobri sve” se uklanja sa timova”; svaka stavka se odobrava u svom prozoru). */
    await user.click(within((await card(/dunavski trkači/))).getByRole('button', { name: 'Ispravi' }))

    const name = within((await card(/dunavski trkači/))).getByLabelText('Naziv tima')
    await user.clear(name)
    await user.type(name, 'Dunavski trkači Novi Sad')
    await user.click(within((await card(/Dunavski trkači Novi Sad/))).getByRole('button', { name: 'Odobri sa ispravkom' }))
    await waitFor(() => {
      expect(decisionsSent()).toHaveLength(1)
    })

    await user.click(within((await card(/Timočka/))).getByRole('button', { name: 'Odobri' }))
    await waitFor(() => {
      expect(decisionsSent()).toHaveLength(2)
    })

    await asTheSuperadmin(user, router)
    await theRowOfTheTeam(user, /Timočka/)

    const listed = () => within(screen.getByRole('table', { name: 'Timovi (administracija)' }))

    /* Told apart by changing one and reading the other. The overlay of edits is keyed by identity, so under one identity a change to either
       reaches both: that is the fault, and it is the only thing that sees it. */
    await user.click(within(await theRowOfTheTeam(user, /Timočka/)).getByRole('button', { name: 'Timočka trkačka družina' }))

    const window = await screen.findByRole('dialog', { name: /^Podaci tima: Timočka/ })
    const city = within(window).getByLabelText(/^Mesto/)
    await user.clear(city)
    await user.type(city, 'Knjaževac')
    await user.click(within(window).getByRole('button', { name: 'Sačuvaj' }))
    await user.click(await within(window).findByRole('button', { name: 'Nazad na spisak' }))
    await theRowOfTheTeam(user, /Timočka/)

    const rows = listed()
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent ?? '')

    expect(rows.filter((row) => /Knjaževac/.test(row))).toHaveLength(1)
    expect(rows.filter((row) => /Dunavski trkači Novi Sad/.test(row))).toHaveLength(1)
    /* And the one that was not touched did not take the change with it. Said of that row by name, so the count above cannot be what makes it pass. */
    expect(rows.find((row) => /Dunavski trkači Novi Sad/.test(row))).not.toMatch(/Knjaževac/)
  })

  it('lets no two proposals of one name through one after the other', async () => {
    /* The second card has to see the team the first approval has just made. The sweep that took the second in one go is gone from the teams
       (owner, 19.12.2026, PDL: „„Odobri sve” se uklanja sa timova”), so the second proposal is read in its own window after the first is settled. */
    const user = setupUser()
    const { router } = await open()

    await user.click(within((await card(/dunavski trkači/))).getByRole('button', { name: 'Ispravi' }))

    const name = within((await card(/dunavski trkači/))).getByLabelText('Naziv tima')
    await user.clear(name)
    await user.type(name, 'Timočka trkačka družina')
    await user.click(within((await card(/Novi Sad/))).getByRole('button', { name: 'Odobri sa ispravkom' }))
    await waitFor(() => {
      expect(decisionsSent()).toHaveLength(1)
    })

    /* The proposal of the same name is left standing with the reason on it, and its button says it cannot act. */
    const second = within(await showTheCard(user, /Timočka trkačka družina/))

    expect(await second.findByText(/već postoji u ligi/)).toBeVisible()
    expect(second.getByRole('button', { name: 'Odobri' })).toHaveAttribute('aria-disabled', 'true')

    await asTheSuperadmin(user, router)
    await theRowOfTheTeam(user, /Timočka trkačka družina/)

    /* Two rows carry the name, and one of them is the team: the other still waits. */
    const rows = within(screen.getByRole('table', { name: 'Timovi (administracija)' }))
      .getAllByRole('row')
      .filter((row) => /Timočka trkačka družina/.test(row.textContent ?? ''))

    expect(rows).toHaveLength(2)
    expect(rows.filter((row) => within(row).queryByRole('button', { name: /^Odobri predlog/ }) === null)).toHaveLength(1)
  }, SLOW)

  it('refuses a name that is spelt differently and answers at the same address', async () => {
    /* The address is read off the name and `slugify` is not one to one:
       "Dunavski trkači" and "Dunavski Trkaci" are two names and one address, so
       comparing names would let the second through to collide with the first. */
    const user = setupUser()
    const { router } = await open()

    await user.click(within((await card(/dunavski trkači/))).getByRole('button', { name: 'Ispravi' }))
    const name = within((await card(/dunavski trkači/))).getByLabelText('Naziv tima')
    await user.clear(name)
    await user.type(name, 'Dunavski Trkaci')

    expect(within((await card(/Dunavski Trkaci/))).getByText(/istu adresu/)).toBeVisible()

    await user.click(within((await card(/Dunavski Trkaci/))).getByRole('button', { name: 'Odobri sa ispravkom' }))

    await asTheSuperadmin(user, router)
    const listed = within(await screen.findByRole('table', { name: 'Timovi (administracija)' }))

    expect(listed.queryByText('Dunavski Trkaci')).toBeNull()
  })

  it('says why it will not take one, rather than doing nothing when pressed', async () => {
    /* A control that quietly does nothing teaches a moderator that the screen is
       broken, which is the reasoning already written beside the way back on this
       same card (WCAG 2.2 SC 3.3.1). */
    const user = setupUser()
    await open()

    expect(within((await card(/dunavski trkači/))).getByText(/već postoji u ligi/)).toBeVisible()

    await user.click(within((await card(/Timočka/))).getByRole('button', { name: 'Ispravi' }))
    const city = within((await card(/Timočka/))).getByLabelText('Mesto')
    await user.clear(city)

    expect(within((await card(/Timočka/))).getByText(/moraju biti popunjeni/)).toBeVisible()
  })

  it('says it out loud, and the button that cannot act points at the reason', async () => {
    /* Drawn is not said. The reason appears and disappears while a moderator
       types, which somebody reading the screen through a reader gets nothing of
       unless the line announces itself, and pressing a button that quietly does
       nothing tells them even less. So the line is a live region, and the button
       says it cannot act and names what explains it (WCAG 2.2 SC 3.3.1, 4.1.3).

       Not `disabled`: a control that leaves the row takes the keyboard with it,
       and this one is meant to be reachable so that its reason can be read. */
    const user = setupUser()
    await open()

    const blocked = within((await card(/dunavski trkači/)))
    const reason = blocked.getByRole('status')
    const approve = blocked.getByRole('button', { name: 'Odobri' })

    expect(reason).toHaveTextContent(/već postoji u ligi/)
    expect(approve).toHaveAttribute('aria-disabled', 'true')
    expect(approve.getAttribute('aria-describedby')).toBe(reason.id)

    /* And on a proposal with nothing wrong with it: the same line is standing
       there empty, because a live region that arrives with its words is one
       nobody is told about, and the button neither refuses nor points at it. */
    const fine = within((await card(/Timočka/)))

    expect(fine.getByRole('status')).toBeEmptyDOMElement()
    expect(fine.getByRole('button', { name: 'Odobri' })).toHaveAttribute('aria-disabled', 'false')
    expect(fine.getByRole('button', { name: 'Odobri' })).not.toHaveAttribute('aria-describedby')

    /* Said as it changes, over a line that was already standing: emptying the
       name fills it. Found by the town, since the name it was found by is what
       has just been cleared. */
    await user.click(fine.getByRole('button', { name: 'Ispravi' }))
    await user.clear(fine.getByLabelText('Naziv tima'))

    expect(within((await card(/Zaječar/))).getByRole('status')).toHaveTextContent(/moraju biti popunjeni/)
  })

  it('makes the team under the name it was corrected to, not the one that arrived', async () => {
    /* The queue used to draw a table of what it had settled and this was read
       there; that table is gone (owner, 06.08.2026). The team itself is the
       better place in any case: what the moderator corrected is what the league
       now has, and the table was only a report of it. */
    const user = setupUser()
    const { router } = await open()

    await user.click(within((await card(/Timočka/))).getByRole('button', { name: 'Ispravi' }))
    const name = within((await card(/Timočka/))).getByLabelText('Naziv tima')
    await user.clear(name)
    await user.type(name, 'Timočka družina')
    await user.click(within((await card(/Timočka družina/))).getByRole('button', { name: 'Odobri sa ispravkom' }))

    await asTheSuperadmin(user, router)

    const teams = within(await screen.findByRole('table', { name: 'Timovi (administracija)' }))

    expect(teams.getByText('Timočka družina')).toBeVisible()
    expect(teams.queryByText('Timočka trkačka družina')).toBeNull()
  })

  it('gives two teams approved one after the other two identities', async () => {
    /* The count of what has been made is read at each approval, so the second
       has to see the first. It used to be filed under an identity of its own
       shape, which moved the counter for everything entered by hand and let two
       records end up under one key. */
    const user = setupUser()
    const { router } = await open()

    await user.click(within((await card(/Timočka/))).getByRole('button', { name: 'Odobri' }))

    await user.click(within((await card(/dunavski trkači/))).getByRole('button', { name: 'Ispravi' }))
    const name = within((await card(/dunavski trkači/))).getByLabelText('Naziv tima')
    await user.clear(name)
    await user.type(name, 'Dunavski trkači Novi Sad')
    await user.click(within((await card(/Dunavski trkači Novi Sad/))).getByRole('button', { name: 'Odobri sa ispravkom' }))

    await asTheSuperadmin(user, router)

    /* Told apart the only way that sees it: by changing one and reading the other. Two rows under one identity are both drawn, so counting
       them proves nothing; but the overlay of edits is keyed by identity, so under one identity a change to either reaches both. */
    await user.click(within(await theRowOfTheTeam(user, /Timočka/)).getByRole('button', { name: 'Timočka trkačka družina' }))

    const window = await screen.findByRole('dialog', { name: /^Podaci tima: Timočka/ })
    const city = within(window).getByLabelText(/^Mesto/)
    await user.clear(city)
    await user.type(city, 'Knjaževac')
    await user.click(within(window).getByRole('button', { name: 'Sačuvaj' }))
    await user.click(await within(window).findByRole('button', { name: 'Nazad na spisak' }))
    await theRowOfTheTeam(user, /Timočka/)

    const rows = within(screen.getByRole('table', { name: 'Timovi (administracija)' }))
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent ?? '')

    expect(rows.filter((row) => /Knjaževac/.test(row))).toHaveLength(1)
    expect(rows.find((row) => /Dunavski trkači Novi Sad/.test(row))).not.toMatch(/Knjaževac/)
  })

  it('is a name the form a member proposes on knows about from that moment', async () => {
    /* Three gates ask the same question and one of them was reading the file
       rather than the visit: a team approved a minute ago was invisible to the
       form, which took the proposal and handed the queue something it was then
       bound to refuse. */
    const user = setupUser()
    const { router } = await open('000002')

    await user.click(within((await card(/Timočka/))).getByRole('button', { name: 'Odobri' }))
    await waitFor(() => {
      expect(decisionsSent()).toHaveLength(1)
    })

    await user.selectOptions(await screen.findByLabelText('Uloga'), 'competitor')
    await router.navigate('/sr/novi-tim')
    await screen.findByRole('button', { name: 'Pošalji predlog' })
    await user.type(screen.getByLabelText(/Naziv tima/), 'Timočka trkačka družina')
    await typeATownTheCodebookKnows(user, 'Zaječar', 'RS')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))

    expect(screen.getByText(/Tim sa ovim nazivom već postoji/)).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Predlog je poslat' })).toBeNull()
  })

  /* The case „counts only what the sweep really settled” is gone: it pressed „Odobri sve” on the queue of teams and read the line of what the
     sweep settled, and that button and line are gone from the teams (owner, 19.12.2026, PDL: „„Odobri sve” se uklanja sa timova”; svaka stavka se
     odobrava u svom prozoru). What it held about the proposal that carries a name the league already has, that it is left standing, is held by
     „refuses a name a team in the league already answers to” above, in the window. */
})
