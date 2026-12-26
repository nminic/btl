/**
 * P4: A HIDDEN PROFILE AND A LAPSED FEE ON THE PUBLIC SCREENS, as a visitor, an account that never paid, a member whose
 * fee lapsed and a member whose fee stands each read them (predlog e2e, phase 2, „timovi, poruke i privatnost"). The server
 * decides who is hidden; the screen builds the link. Each of the two halves can be wrong while the other is right, and
 * only a real reader of each kind sees which.
 *
 * <p><b>The decisions these cases hold</b>, by the words they are found with in PDL:
 * <ul>
 *   <li>06.09.2026, the owner: „sva njegova pojavljivanja na portalu u tabelama i rang listama postaju tekst umesto link za
 *       sve posetioce koji nisu ulogovani", „Podaci na spisku ostaju kako jesu; odlazi samo veza.", and the reader of it
 *       since 03.10.2026: „Skrivanje deluje prema svakome ko nije aktivan član ni administracija, nikad prema aktivnom
 *       članu.";</li>
 *   <li>03.10.2026: „Adresa profila koji ne postoji vodi na naslovnu, isto kao skriven profil.";</li>
 *   <li>27.09.2026, the team: „skriven član nema vezu ka timu na spisku takmičara, i skriven član jeste na strani svog tima
 *       sa svojim bodovima" (the measure in both directions the entry asks for);</li>
 *   <li>the racing pair: the line „Trkački par: [ime]" asks `useProfileLink` (security review, 08.09.2026, where it built
 *       the address itself and led to a hidden profile, live on QA);</li>
 *   <li>25.09.2026: „Član sa isteklom članarinom otvara SVOJ profil." and „Rezultati isteklog člana: iz ranijih sezona se
 *       serviraju, iz tekuće ne, i to ostaje kako jeste."; and 13.09.2026, a member whose fee has lapsed is not on the
 *       list of competitors at all;</li>
 *   <li>03.10.2026, „Ime ide uz stari rezultat člana kome je istekla članarina.", and 10.10.2026, the name goes with every
 *       served result of a member with a number: where his run is served, the row of the event is headed by his name, as
 *       words, and never by his number.</li>
 * </ul>
 *
 * <p><b>What this does not reach, written as a boundary:</b>
 * <ul>
 *   <li>a fee that ran out by itself. On no day of the suite can a member hold only a season that is over (the sale of
 *       22.11.2027 is of 2028, and on 15.03.2027 there is no season before), so the lapsed member is made the way the seed
 *       makes its own, by cancelling his only season; the server reads both through `AMemberIsActive`, a membership of the
 *       seasons the day counts. With it goes the half „iz ranijih sezona se serviraju": a cancelled member has no earlier
 *       season to be served from;</li>
 *   <li>the portrait and the words of a hidden member, which the backend and the vitest suite hold
 *       (`PDL` 26.09.2026, „Skriven profil ne daje portret neprijavljenom.");</li>
 *   <li>a frozen season, which no day of the suite has.</li>
 * </ul>
 */
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  A_LAPSED_RUN_IS_WITHHELD_ON,
  A_RESULT_STANDS_ON,
  THE_PAIR_LINE_STANDS_ON,
  aCountedResult,
  aMark,
  aPaidMember,
  anEvent,
  dayFrom,
  theSuperadmin,
  type Member,
} from './support/league.ts'
import { whatItSaid } from './support/answers.ts'
import { aVisitor, aVisitorWith, open, type Visit } from './support/opening.ts'
import { thePublicListAsText, thePublicRecordOf } from './support/profile.ts'
import { literally } from './support/reading.ts'
import { A_TEAM_MAY_BE_MADE_ON } from './support/seed.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { aTeamOf } from './support/teams.ts'
import { press, quiet, shown, theResultsOfTheEvent, withVisits } from './support/visits.ts'
import { words } from './support/words.ts'

const day = theDay()
const teamMayBeMade = A_TEAM_MAY_BE_MADE_ON[day]
const thePairLineStands = THE_PAIR_LINE_STANDS_ON[day]
const aLapsedRunIsWithheld = A_LAPSED_RUN_IS_WITHHELD_ON[day]
const aResultStands = A_RESULT_STANDS_ON[day]

if (teamMayBeMade === undefined || thePairLineStands === undefined || aLapsedRunIsWithheld === undefined || aResultStands === undefined) {
  throw notMeasured(`${day} is a day of the suite and a table of the days does not name it`)
}

/** The season the portal shows as the running one: 2027 until 2027 is over (`data/season.ts`, `seasonShown`). */
const shownSeason = Math.max(2027, Number(day.slice(0, 4)))

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

function expectMade(what: string, answer: { status: number; text: string }) {
  if (answer.status < 200 || answer.status > 299) {
    throw notMeasured(`${what} answered ${answer.status}: ${answer.text.slice(0, 300)}`)
  }
}

/**
 * How a member's name stands inside a part of a page: inside a link to his profile, as plain words, or not there at all.
 * Asked by his first name, which carries the mark nobody else is given: a screen may draw the two names in elements of
 * their own (a card of the list of competitors is one link round the name and the rest of the card), so the whole name
 * is not always one run of text, and the link is asked as an element that HOLDS it rather than one named by it.
 */
async function hisNameIn(where: Locator, member: Member): Promise<'link' | 'text' | 'absent'> {
  const first = member.name.split(' ')[0] ?? member.name
  const links = where.locator('a').filter({ hasText: first })

  if ((await links.count()) > 0) {
    for (const href of await links.evaluateAll((all) => all.map((one) => one.getAttribute('href') ?? ''))) {
      expect(href, `the link round ${member.name} leads somewhere other than his profile`).toMatch(new RegExp(`/takmicar/${member.memberNumber}(-|$|\\?)`))
    }

    return 'link'
  }

  return (await where.getByText(first).count()) > 0 ? 'text' : 'absent'
}

/** Where a reader ends after asking for an address, without the language: `/sr` is the front page. */
async function whereHeEnds(visit: Visit, address: string): Promise<string> {
  await open(visit, `${state.portal}${address}`)

  return new URL(visit.page.url()).pathname
}

/** The list of competitors narrowed to one member by the search the screen reads from its address. */
const theListOf = (member: Member) => `/sr/takmicari?trazi=${encodeURIComponent(member.name.split(' ')[0] ?? member.name)}`

/** The line of the racing pair in the head of a profile. */
const thePairLine = (page: Page) => page.locator('.profile__pair')

/** Every run `GET /api/results` serves of a member, through nginx, to anybody. */
async function hisServedRuns(member: Member): Promise<unknown[]> {
  const read: unknown = await (await fetch(`${state.portal}/api/results`, { signal: AbortSignal.timeout(30_000) })).json()

  return (Array.isArray(read) ? read : []).filter((one: unknown) => typeof one === 'object' && one !== null && 'memberNumber' in one && one.memberNumber === member.memberNumber)
}

test('P4: a hidden member is words and never a link to whoever is neither an active member nor the administration, on every public screen of the day, and a lapsed member is nowhere but his own profile', async ({ browser }) => {
  test.setTimeout(420_000)

  const mark = aMark()
  const hidden = await aPaidMember(state, 'Skriven')
  const shown_ = await aPaidMember(state, 'Vidljiv')
  const reader = await aPaidMember(state, 'Citalac')
  const lapsed = await aPaidMember(state, 'Istekao')
  const partner = await aPaidMember(state, 'Partnerka', { gender: 'F' })

  /* A RACE OF A FEW DAYS BEFORE THE DAY, and a run on it for the hidden one, the visible one and the one about to lapse. */
  const event = await anEvent(state, `E2e Privatnost ${mark}`, dayFrom(day, -6), [{ name: `Privatnost deset ${mark}`, date: dayFrom(day, -6), kind: 'length', distanceKm: 10, ascentM: 0, descentM: 0 }])
  const race = event.races[0]

  if (race === undefined) {
    throw notMeasured(`the event ${event.name} was made without its race`)
  }

  await aCountedResult(state, hidden, race.id, 10, 3000)
  await aCountedResult(state, shown_, race.id, 10, 3100)
  await aCountedResult(state, lapsed, race.id, 10, 3200)

  /* THE PAIR, THROUGH THE ROUTES: he asks her and she accepts. Its season is the server's. */
  const asking = await hidden.person.send('POST', '/api/pairs', { memberNumber: partner.memberNumber })

  expectMade('asking the partner into a pair', asking)

  const askingId: unknown = (() => {
    const read: unknown = asking.json()

    return typeof read === 'object' && read !== null && 'id' in read ? read.id : undefined
  })()
  const accepted = await partner.person.send('PUT', `/api/pairs/${String(askingId)}`, { accepted: true })

  expectMade('the partner accepting the pair', accepted)

  const made: unknown = accepted.json()
  const pairSeason = typeof made === 'object' && made !== null && 'season' in made ? made.season : undefined

  expect(pairSeason === shownSeason, `the pair was made for ${String(pairSeason)}, and THE_PAIR_LINE_STANDS_ON says otherwise of ${day}`).toBe(thePairLineStands)

  /* THE TEAM, where a team can be: the administration adds the hidden member to a team the visible one leads. */
  const team = teamMayBeMade ? await aTeamOf(state, `Privatnost ${mark.charAt(0).toUpperCase()}${mark.slice(1)}`, shown_) : undefined

  if (team !== undefined) {
    expectMade('adding the hidden member to the team', await theSuperadmin(state).send('POST', `/api/teams/${String(team.id)}/members`, { memberNumber: hidden.memberNumber }))
  }

  /* THE LAPSED ONE: his only season cancelled, which leaves him his number. */
  const me: unknown = (await lapsed.person.send('GET', '/api/me')).json()
  const member: unknown = typeof me === 'object' && me !== null && 'member' in me ? me.member : undefined
  const season = typeof member === 'object' && member !== null && 'membershipSeason' in member ? member.membershipSeason : undefined

  expectMade('cancelling the season of the member who lapses', await theSuperadmin(state).send('DELETE', `/api/members/${lapsed.memberNumber}/membership`, { basis: 'payment', season, reason: 'recordingError' }))

  const his = await aVisitorWith(browser, state, hidden.session)
  const visitor = await aVisitor(browser, state)
  const neverPaid = await aVisitor(browser, state, 'neverPaid')
  const lapsedReader = await aVisitor(browser, state, 'lapsed')
  const member_ = await aVisitorWith(browser, state, reader.session)
  const lapsedHimself = await aVisitorWith(browser, state, lapsed.session)

  await withVisits([his, visitor, neverPaid, lapsedReader, member_, lapsedHimself], async () => {
    /* HE HIDES HIS PROFILE, THROUGH THE SCREEN OF HIS SETTINGS. */
    await open(his, `${state.portal}/sr/podesavanja`)

    const [hid] = await Promise.all([
      his.page.waitForResponse((one) => new URL(one.url()).pathname === '/api/me' && one.request().method() === 'PUT', { timeout: 60_000 }),
      press(his.page.getByLabel(words('settings.hideProfile'), { exact: true })),
    ])

    expect(hid.status(), `what hiding the profile answered: ${await whatItSaid(hid)}`).toBeLessThan(300)
    expect(hid.request().postDataJSON(), 'the box sent something other than hiding the profile').toEqual({ profileHidden: true })
    quiet(his, 'a member hiding his profile')

    /* THE SERVER'S HALF: he is on the public list, marked hidden, and the lapsed one is not on it at all. */
    expect((await thePublicRecordOf(state, hidden.memberNumber))?.profileHidden, 'the public list does not mark the hidden member').toBe(true)
    expect((await thePublicRecordOf(state, shown_.memberNumber))?.profileHidden, 'the public list marks a member who hides nothing').toBe(false)
    expect(await thePublicListAsText(state), 'the public list names a member whose fee has lapsed').not.toContain(lapsed.memberNumber)

    const notActive: [string, Visit][] = [
      ['a visitor', visitor],
      ['an account that never paid', neverPaid],
      ['a member whose fee lapsed', lapsedReader],
    ]

    /* THE PROFILE: the front page, as for a number nobody holds, to every reader who may not; his own to an active member. */
    for (const [who, visit] of notActive) {
      expect(await whereHeEnds(visit, `/sr/takmicar/${hidden.memberNumber}`), `${who} reached the hidden profile`).toBe('/sr')
      expect(await whereHeEnds(visit, '/sr/takmicar/999999'), `${who} is answered otherwise for a number nobody holds`).toBe('/sr')
    }

    expect(await whereHeEnds(member_, `/sr/takmicar/${hidden.memberNumber}`), 'an active member did not reach the hidden profile').toMatch(new RegExp(`^/sr/takmicar/${hidden.memberNumber}`))
    await shown(member_.page.getByRole('heading', { level: 1, name: hidden.name }), 'the hidden profile is not drawn to an active member')

    /* THE LIST OF COMPETITORS: his name stays, the link goes. */
    for (const [who, visit] of notActive) {
      await open(visit, `${state.portal}${theListOf(hidden)}`)
      expect(await hisNameIn(visit.page.getByRole('main'), hidden), `the list of competitors, to ${who}`).toBe('text')
      await open(visit, `${state.portal}${theListOf(shown_)}`)
      expect(await hisNameIn(visit.page.getByRole('main'), shown_), `the list of competitors, to ${who}, of a member who hides nothing`).toBe('link')
    }

    await open(member_, `${state.portal}${theListOf(hidden)}`)
    expect(await hisNameIn(member_.page.getByRole('main'), hidden), 'the list of competitors, to an active member').toBe('link')
    await open(member_, `${state.portal}${theListOf(lapsed)}`)
    expect(await hisNameIn(member_.page.getByRole('main'), lapsed), 'the list of competitors names a member whose fee lapsed').toBe('absent')

    /* THE RESULTS OF THE EVENT. */
    const eventPage = `${state.portal}/sr/kalendar/${event.slug}`

    for (const [who, visit] of notActive) {
      await open(visit, eventPage)
      expect(await hisNameIn(theResultsOfTheEvent(visit.page), hidden), `the results of the event, to ${who}`).toBe('text')
      expect(await hisNameIn(theResultsOfTheEvent(visit.page), shown_), `the results of the event, to ${who}, of a member who hides nothing`).toBe('link')
    }

    await open(member_, eventPage)
    expect(await hisNameIn(theResultsOfTheEvent(member_.page), hidden), 'the results of the event, to an active member').toBe('link')

    /* THE LAPSED ONE'S RUN: withheld where it is of the running season, served as words where it is before the first. */
    const servedRuns = await hisServedRuns(lapsed)

    expect(servedRuns.length === 0, `GET /api/results serves ${String(servedRuns.length)} run(s) of the lapsed member, and A_LAPSED_RUN_IS_WITHHELD_ON says otherwise of ${day}`).toBe(aLapsedRunIsWithheld)
    /* THE ROW OF HIS RUN, where it is served, is headed by his NAME, as words, and never by his number nor by a link to the
       profile nobody may reach: PDL 03.10.2026, „Ime ide uz stari rezultat člana kome je istekla članarina", and 10.10.2026,
       the name goes with every served result of a member with a number. The page reads it off the result (`runner`) and
       asks `/api/competitors` only whether to link it (`EventDetail.tsx`). */
    const theRows = theResultsOfTheEvent(member_.page).getByRole('row')

    await expect(theRows.filter({ hasText: lapsed.name }), 'the results of the event, of the member whose fee lapsed, by his name').toHaveCount(aLapsedRunIsWithheld ? 0 : 1)
    /* Read off the cell that heads the row and not off the row: the row runs its figures together with no space between them, so a
       number could stand in it made of the next cells. */
    for (const row of await theRows.all()) {
      const heading = row.getByRole('rowheader')

      if ((await heading.count()) > 0) {
        expect((await heading.textContent()) ?? '', 'a row of the results of the event is headed by the number of the member whose fee lapsed').not.toContain(lapsed.memberNumber)
      }
    }

    if (!aLapsedRunIsWithheld) {
      await expect(theRows.filter({ hasText: lapsed.name }).getByRole('rowheader'), 'the row of the member whose fee lapsed is headed by something other than his name').toContainText(lapsed.name)
    }
    await expect(theResultsOfTheEvent(member_.page).locator(`a[href*="/takmicar/${lapsed.memberNumber}"]`), 'the results of the event link the member whose fee lapsed').toHaveCount(0)

    /* THE TABLE OF THE SEASON, where his run stands in one. */
    if (aResultStands) {
      await open(visitor, `${state.portal}/sr/tabela`)
      expect(await hisNameIn(visitor.page.getByRole('main').getByRole('table'), hidden), 'the table of the season, to a visitor').toBe('text')
      await open(member_, `${state.portal}/sr/tabela`)
      expect(await hisNameIn(member_.page.getByRole('main').getByRole('table'), hidden), 'the table of the season, to an active member').toBe('link')
    }

    /* THE PAGE OF HIS TEAM, where a team can be: he is in it by name, a link only to an active member; and his record does
       not lead a visitor to the team. */
    if (team !== undefined) {
      const teamPage = `${state.portal}/sr/tim/${team.slug}?sezona=${String(Number(day.slice(0, 4)) + 1)}`
      const members = (page: Page) => page.getByRole('table', { name: words('teams.members'), exact: true })

      await open(visitor, teamPage)
      expect(await hisNameIn(members(visitor.page), hidden), 'the page of his team, to a visitor').toBe('text')
      await open(member_, teamPage)
      expect(await hisNameIn(members(member_.page), hidden), 'the page of his team, to an active member').toBe('link')
      expect((await thePublicRecordOf(state, hidden.memberNumber))?.teamId ?? null, 'the public record of the hidden member leads a visitor to his team').toBeNull()

      const toAMember: unknown = (await reader.person.send('GET', '/api/competitors')).json()
      const hisToAMember: unknown = (Array.isArray(toAMember) ? toAMember : []).find((one: unknown) => typeof one === 'object' && one !== null && 'memberNumber' in one && one.memberNumber === hidden.memberNumber)

      expect(typeof hisToAMember === 'object' && hisToAMember !== null && 'teamId' in hisToAMember ? hisToAMember.teamId : null, 'the record of the hidden member does not lead an active member to his team').toBe(team.id)
    }

    /* THE LINE OF THE RACING PAIR, on her profile, which is not hidden. */
    const herProfile = `${state.portal}/sr/takmicar/${partner.memberNumber}`

    for (const [who, visit] of [['a visitor', visitor] as const, ['an active member', member_] as const]) {
      await open(visit, herProfile)

      if (thePairLineStands) {
        await expect(thePairLine(visit.page), `the line of the pair is not on her profile, to ${who}`).toContainText(hidden.name)
        expect(await hisNameIn(thePairLine(visit.page), hidden), `the line of the pair, to ${who}`).toBe(visit === member_ ? 'link' : 'text')
      } else {
        await expect(thePairLine(visit.page), `the line of a pair of ${String(pairSeason)} stands on a profile that shows ${String(shownSeason)}`).toHaveCount(0)
      }
    }

    /* AND THE LAPSED ONE OPENS HIS OWN PROFILE. */
    expect(await whereHeEnds(lapsedHimself, `/sr/takmicar/${lapsed.memberNumber}`), 'a member whose fee lapsed does not reach his own profile').toMatch(new RegExp(`^/sr/takmicar/${lapsed.memberNumber}`))
    await shown(lapsedHimself.page.getByRole('heading', { level: 1, name: new RegExp(literally(lapsed.name)) }), 'the profile of the member whose fee lapsed is not drawn to him')
    expect(await whereHeEnds(visitor, `/sr/takmicar/${lapsed.memberNumber}`), 'a visitor reached the profile of a member whose fee lapsed').toBe('/sr')

    for (const visit of [visitor, neverPaid, lapsedReader, member_, lapsedHimself]) {
      quiet(visit, 'reading the public screens')
    }
  })
})
