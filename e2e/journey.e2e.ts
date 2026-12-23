/**
 * P7, C4, R8 AND T6: THE FLOWS WHOSE OUTCOME IS A MOMENT OF THE LEAGUE'S CALENDAR, MEASURED ON BOTH SIDES OF IT OVER ONE
 * DATABASE (predlog e2e, phase 3: „ponašanje na granici godine sa obe strane odjednom").
 *
 * <p>The stack is the journey's own (`support/journey.ts`): brought up on 15.03.2027 and restarted at the eve and the
 * first day of the yearly window and at 09:00, 10:30, 15:00 and 16:30 on 1 January 2028. The cases run in that order, each at
 * the stage it names, and a stage is never left for an earlier one.
 *
 * <p><b>The decisions, by their text in PDL</b> (searched for, never by line):
 * <ul>
 *   <li>„Par se raskida kad jedna strana ne produži članarinu.", „Ne postoji par onda, raskida se." (11.08.2026);
 *       „Ispadanje se upisuje, poslom koji se pokrene 1. januara u 16h po CET." and „Clan koji ostane bez para dobija
 *       poruku u sanduce, i to je dovoljno." (19.09.2026); „Ispadanje iz timova i parova prvi put radi 1.1.2028." and
 *       „Član koji nije platio do 1. januara u 16h ispada iz tima i para tog trenutka, i ne vraća se iako plati do 31.
 *       marta." (05.11.2026) - T6;</li>
 *   <li>„Zamrzavanje je jedna portalova radnja u 16:00" (26.09.2026), „ono što je prošlo verifikaciju u prozoru
 *       10:00-16:00 ulazi"; „Potvrđeno: posao zamrzavanja proba odmah pri dizanju servera" (05.11.2026); the frozen
 *       table and the top lists stay constants (15.11.2026) - P7;</li>
 *   <li>„Ciklus od 21. novembra (10.11.2026)": „Sve što se otvaralo 11.11. pomera se na 21.11.: prodaja naredne
 *       sezone, [...] i „stara sezona se ne dira”." - C4;</li>
 *   <li>P9, 18.10.2026: „Sezona je „tekuća” za unos rezultata do svog zamrzavanja, 1.1. sledeće godine u 16:00, ne do
 *       ponoći.", „Za trku iz TEKUĆE sezone liga unosi rezultat samo članu koji ima članstvo za tu sezonu", „Rezultat u
 *       ZAMRZNUTOJ sezoni dobija posebnu rečenicu, i kad ga liga unese i kad ga moderator odobri posle zamrzavanja",
 *       „Nečlan u zamrznutoj sezoni dobija rečenicu o zamrznutoj sezoni"; P9, 19.10.2026, „Član prijavljuje samo
 *       rezultate aktuelne sezone" (until 10:00 on 1 January) - R8.</li>
 * </ul>
 *
 * <p><b>R8 IS NOT „A FROZEN SEASON REFUSES A WRITE"</b>, which is how the row of the proposal reads and what the decisions
 * above overturn: after 16:00 the league ENTERS a run of the frozen season, with the sentence about the frozen season,
 * and the frozen table does not move (coordinator, 08.12.2026, choosing among the options offered). What refuses is the
 * member's own report after 10:00, and the league's entry for somebody who does not hold the season while it is current.
 *
 * <p><b>The browser's clock is not the stage's.</b> A visit's clock is the day of the stage at 13:00 in Belgrade
 * (`aVisitorWith`), so at the stage of 16:30 the screen's own clock stands before 16:00: the cases pass because every
 * screen they read asks the server, whose clock is the stage's, and a screen that decided anything by the browser's clock
 * would not be measured here (PENDING, PR 903, note).
 */
import { expect, test, type Browser } from '@playwright/test'
import { holding, hisInbox } from './support/inbox.ts'
import { Journey, type Traveller } from './support/journey.ts'
import { aMark, aPictureOfNoise, theModerator, theSuperadmin, theWaitingRunOf, anEvent, type AnEvent, type Member } from './support/league.ts'
import { aVisitor, aVisitorWith, open, untilItStopsTalking } from './support/opening.ts'
import { Person } from './support/portal.ts'
import { theDueOf } from './support/seed.ts'
import { theCellUnder, theRowWith } from './support/reading.ts'
import { notMeasured, readState, theDay } from './support/stack.ts'
import { press, quiet, shown, theResultsOfTheEvent, theWayToEnter, withVisits } from './support/visits.ts'
import { thePriceList, theRowInForceOn } from './support/fee.ts'
import { noticeLineWith, noticeWords, words } from './support/words.ts'

const day = theDay()

test.describe.configure({ mode: 'serial', timeout: 300_000 })

let journey: Journey

/** The people of the journey, by the part each plays (see the setting of the first case). */
const people: Record<string, Traveller> = {}

/** The races of the journey: one of March 2027, and two of New Year's Eve 2027. */
let march: AnEvent
let newYearsEve: AnEvent

/** What A's runs of 2027 that stand in its standing add up to, at 15:00 before and after the approval of his run of the eve. */
let hisSumBefore = 0
let hisSumAfter = 0
/** What C's own profile says his runs of 2027 add up to at 15:00, before the freeze: a source that is not the frozen table. */
let hisSumOfCBefore = 0

/** A4: the league of 2027 and the one of 2028, made on 15.03.2027, and the races of the first (`A4 on 15.03.2027`). */
type ALeague = { id: number; slug: string; name: string }
let leagueOf2027: ALeague
let leagueOf2028: ALeague
let ofTheLeague: AnEvent

test.beforeAll(async () => {
  test.setTimeout(600_000)
  journey = await Journey.begin(readState(day).images)
})

test.afterAll(() => {
  journey?.end()
})

const who = (part: string): Traveller => {
  const one = people[part]

  if (one === undefined) {
    throw notMeasured(`the journey made no ${part}`)
  }

  return one
}

function made(what: string, answer: { status: number; text: string }) {
  if (answer.status < 200 || answer.status > 299) {
    throw notMeasured(`${what} answered ${answer.status}: ${answer.text.slice(0, 300)}`)
  }
}

/** A member of the journey: registered, confirmed, and paid for by the superadmin (`received` times what he owes, the rest going on his balance). */
async function aTraveller(part: string, gender: 'M' | 'F', times = 1): Promise<Traveller> {
  const tag = `${part}${aMark()}`
  const { person, email, firstName, name } = await journey.aConfirmed(tag, { gender })
  const admin = theSuperadmin(journey.state)
  const due = await theDueOf(admin, firstName)

  made(
    `booking the payment of ${firstName}`,
    await admin.send('POST', '/api/payments', { competitorId: due.competitorId, received: due.expected * times, useTheBalance: false, method: 'ips' }),
  )

  const number = await hisNumber(person)

  people[part] = { firstName, name, email, memberNumber: number, gender }

  return { firstName, name, email, memberNumber: number, gender }
}

async function hisNumber(person: Person): Promise<string> {
  const me: unknown = (await person.send('GET', '/api/me')).json()
  const member: unknown = typeof me === 'object' && me !== null && 'member' in me ? me.member : undefined
  const number = typeof member === 'object' && member !== null && 'memberNumber' in member && typeof member.memberNumber === 'string' ? member.memberNumber : undefined

  if (number === undefined) {
    throw notMeasured(`a member of the journey holds no number: ${JSON.stringify(me)}`)
  }

  return number
}

/** Books what a member owes for the season on sale today, as the Payments screen's „Aktiviraj" does. */
async function bookTheSeasonOnSale(admin: Person, firstName: string): Promise<void> {
  const due = await theDueOf(admin, firstName)

  made(`booking the season on sale of ${firstName}`, await admin.send('POST', '/api/payments', { competitorId: due.competitorId, received: due.expected, useTheBalance: false, method: 'ips' }))
}

/** A pair: the man asks, the woman accepts, and the route says which season it is for. */
async function aPair(man: Traveller, woman: Traveller): Promise<number> {
  const asking = await (await journey.signedIn(man)).person.send('POST', '/api/pairs', { memberNumber: woman.memberNumber })

  made(`${man.name} asking ${woman.name}`, asking)

  const read: unknown = asking.json()
  const id = typeof read === 'object' && read !== null && 'id' in read ? read.id : undefined
  const accepted = await (await journey.signedIn(woman)).person.send('PUT', `/api/pairs/${String(id)}`, { accepted: true })

  made(`${woman.name} accepting ${man.name}`, accepted)

  const pair: unknown = accepted.json()

  return typeof pair === 'object' && pair !== null && 'season' in pair && typeof pair.season === 'number' ? pair.season : -1
}

type Pair = { season: number; memberNumbers: string[] }

async function thePairs(): Promise<Pair[]> {
  const read: unknown = (await new Person(journey.state.backend).send('GET', '/api/pairs')).json()

  return (Array.isArray(read) ? read : []).filter(
    (one: unknown): one is Pair => typeof one === 'object' && one !== null && 'season' in one && 'memberNumbers' in one && Array.isArray(one.memberNumbers),
  )
}

const aPairOf = (pairs: Pair[], man: Traveller, woman: Traveller) => pairs.filter((one) => one.memberNumbers[0] === man.memberNumber && one.memberNumbers[1] === woman.memberNumber)

/** The members the public list names today, which is the active ones (`/api/competitors`). */
async function theActive(): Promise<string> {
  return (await new Person(journey.state.backend).send('GET', '/api/competitors')).text
}

/** What the server says the member owes today (`GET /api/me/membership`). */
async function whatHeOwes(member: Member): Promise<Record<string, unknown>> {
  const answer = await member.person.send('GET', '/api/me/membership')
  const read: unknown = answer.status === 200 ? answer.json() : null

  if (typeof read !== 'object' || read === null) {
    throw notMeasured(`GET /api/me/membership answered ${answer.status}: ${answer.text.slice(0, 200)}`)
  }

  return { ...read }
}

const euros = (money: unknown): number => (typeof money === 'object' && money !== null && 'eur' in money && typeof money.eur === 'number' ? money.eur : Number.NaN)

/** The runs of a member as his profile is served, of one year, that stand in the standing of their season. */
async function hisStandingSum(member: Member, year: string): Promise<number> {
  const served: unknown = (await member.person.send('GET', `/api/competitors/${member.memberNumber}/results`)).json()
  const runs = (Array.isArray(served) ? served : []).filter(
    (one: unknown) => typeof one === 'object' && one !== null && 'date' in one && String(one.date).startsWith(year) && 'inItsStanding' in one && one.inItsStanding === true,
  )

  return Math.round(runs.reduce((sum: number, one: unknown) => sum + (typeof one === 'object' && one !== null && 'points' in one ? Number(one.points) : 0), 0) * 100) / 100
}

/** The runs of a member as his profile is served, on one race. */
async function hisRunsOn(member: Member, raceId: number): Promise<unknown[]> {
  const served: unknown = (await member.person.send('GET', `/api/competitors/${member.memberNumber}/results`)).json()

  return (Array.isArray(served) ? served : []).filter((one: unknown) => typeof one === 'object' && one !== null && 'raceId' in one && one.raceId === raceId)
}

type Frozen = { standings: { memberNumber: string | null; points: number }[]; pointsAtTheFreeze: { memberNumber: string | null; points: number }[] }

async function theFrozenTablesOf(season: number): Promise<{ status: number; tables: Frozen | null; text: string }> {
  const answer = await new Person(journey.state.backend).send('GET', `/api/frozen-tables/${String(season)}`)
  const read: unknown = answer.status === 200 ? answer.json() : null
  const tables =
    typeof read === 'object' && read !== null && 'standings' in read && Array.isArray(read.standings) && 'pointsAtTheFreeze' in read && Array.isArray(read.pointsAtTheFreeze)
      ? { standings: read.standings, pointsAtTheFreeze: read.pointsAtTheFreeze }
      : null

  return { status: answer.status, tables, text: answer.text }
}

async function theFrozenSeasons(): Promise<number[]> {
  const answer = await new Person(journey.state.backend).send('GET', '/api/frozen-seasons')

  /* A ROUTE THAT FAILS IS NOT „NOTHING IS FROZEN" (PENDING, PR 903, note): its empty list would pass the case at 15:00. */
  if (answer.status < 200 || answer.status > 299) {
    throw notMeasured(`/api/frozen-seasons answered ${answer.status}: ${answer.text.slice(0, 300)}`)
  }

  const read: unknown = answer.json()

  return (Array.isArray(read) ? read : []).map((one: unknown) => (typeof one === 'object' && one !== null && 'season' in one ? Number(one.season) : -1))
}

const hisFrozen = (rows: { memberNumber: string | null; points: number }[], member: Traveller) => rows.filter((one) => one.memberNumber === member.memberNumber).map((one) => Number(one.points))

const written = (points: number) => points.toFixed(2).replace('.', ',')

const THE_FREEZE_SAYS = 'season 2027 is frozen'

/** The line of the notice of a run the league entered in a frozen season that names the season, from the portal's own dictionary. */
const THE_FROZEN_SEASON_SAYS = noticeLineWith('results', 'resultEnteredInAFrozenSeason.body', '{1}', '2027')

/** The seasons a member may report a run of today, as `GET /api/me` says. */
async function theSeasonsHeMayReport(member: Member): Promise<unknown> {
  const me: unknown = (await member.person.send('GET', '/api/me')).json()

  return typeof me === 'object' && me !== null && 'seasonsOpenForAReport' in me ? me.seasonsOpenForAReport : undefined
}

/** The league enters a run through the page of the event, as R5 does, and the page is left as the server answered it. */
async function theLeagueEntersOnTheScreen(browser: Browser, event: AnEvent, race: string, member: Traveller) {
  const moderator = await aVisitor(browser, journey.state, 'moderator')

  await open(moderator, `${journey.state.portal}/sr/kalendar/${event.slug}`)
  await press(theWayToEnter(moderator.page, race))

  const inRow = (field: string) => words('leagueResults.inRow', { field, which: 1 })
  const named = moderator.page.getByRole('combobox', { name: inRow(words('leagueResults.member')), exact: true })

  await shown(named)
  await untilItStopsTalking(moderator)
  await named.fill(member.firstName)
  await press(moderator.page.getByRole('listbox', { name: words('form.members') }).getByRole('option', { name: `${member.name} (${member.memberNumber})`, exact: true }))
  await moderator.page.getByLabel(inRow(words('newResult.hours')), { exact: true }).fill('1')
  await moderator.page.getByLabel(inRow(words('newResult.minutes')), { exact: true }).fill('5')
  await moderator.page.getByLabel(inRow(words('newResult.seconds')), { exact: true }).fill('0')
  await press(moderator.page.getByRole('button', { name: words('leagueResults.save'), exact: true }))
  await untilItStopsTalking(moderator)

  return moderator
}

test('the journey begins on 15.03.2027: members of 2027, three pairs, each for 2028, and runs of 2027 that count', async () => {
  /* A PAYS TWICE WHAT HE OWES, so the rest of it is a balance that covers the early fee of 2028 (C4). */
  await aTraveller('A', 'M', 2)
  await aTraveller('B', 'F')
  await aTraveller('D', 'M')
  await aTraveller('F', 'F')
  await aTraveller('G', 'M')
  await aTraveller('H', 'F')
  await aTraveller('C', 'M')

  /* E IS REGISTERED AND NEVER PAID: he owes the season on sale on the eve of the window and the next one on its first day. */
  const e = await journey.aConfirmed(`E${aMark()}`)

  people.E = { firstName: e.firstName, name: e.name, email: e.email, memberNumber: '', gender: 'M' }

  /* A PAIR MADE IN MARCH 2027 IS A PAIR OF 2028 (`SeasonClock.transfersTakeEffect`), which is the season that begins on
     1 January at 16:00 and asks who renewed. */
  for (const [man, woman] of [
    ['A', 'B'],
    ['D', 'F'],
    ['G', 'H'],
  ] as const) {
    expect(await aPair(who(man), who(woman)), `the pair of ${man} and ${woman} made on 15.03.2027 is not a pair of 2028`).toBe(2028)
  }

  march = await anEvent(journey.state, `E2e Mart ${aMark()}`, '2027-03-10', [{ name: `Mart deset ${aMark()}`, date: '2027-03-10', kind: 'length', distanceKm: 10, ascentM: 0, descentM: 0 }])
  newYearsEve = await anEvent(journey.state, `E2e Silvestar ${aMark()}`, '2027-12-31', [
    { name: `Silvestar pet ${aMark()}`, date: '2027-12-31', kind: 'length', distanceKm: 5, ascentM: 0, descentM: 0 },
    { name: `Silvestar deset ${aMark()}`, date: '2027-12-31', kind: 'length', distanceKm: 10, ascentM: 0, descentM: 0 },
    /* THE RACE OF THE RUN THAT WAITS PAST THE FREEZE: A reports it at 09:00, it still waits at 15:00, and the moderator
       approves it at 16:30 (PENDING, PR 903, medium 1). */
    { name: `Silvestar tri ${aMark()}`, date: '2027-12-31', kind: 'length', distanceKm: 3, ascentM: 0, descentM: 0 },
  ])

  /* A AND C RUN IN MARCH, REPORTED AND APPROVED: the standing of 2027 holds two members with two different sums, and C is
     the second row of both frozen lists, so a table that drew the first row's points for everybody is told apart by C's
     own row (checked at 16:30 against C's profile at 15:00). */
  for (const [part, seconds] of [
    ['A', 2700],
    ['C', 3300],
  ] as const) {
    const member = await journey.signedIn(who(part))
    const race = march.races[0]?.id ?? -1

    made(`the report of ${part}`, await member.person.send('POST', '/api/results', { raceId: race, distanceKm: 10, ascentM: 0, descentM: 0, seconds, link: 'https://btl-e2e.test/rezultati', comment: '' }))
    made(
      `approving the report of ${part}`,
      await theModerator(journey.state).send('POST', `/api/verification/${String(await theWaitingRunOf(journey.state, member, race))}/decision`, { approved: true, reason: '' }),
    )
  }

})

/** A league the superadmin makes by the route, as the setting of A4 (the making itself is measured by `leagues.e2e.ts`). */
async function aLeagueOf(season: number, what: string): Promise<ALeague> {
  const mark = aMark()
  const name = `E2e Liga ${what} ${mark}`
  const slug = `e2e-liga-${what.toLowerCase()}-${mark}`
  const answer = await theSuperadmin(journey.state).send('POST', '/api/leagues', { name, slug, season })

  made(`making the league of ${String(season)}`, answer)

  const read: unknown = answer.json()
  const id = typeof read === 'object' && read !== null && 'id' in read && typeof read.id === 'number' ? read.id : undefined

  if (id === undefined) {
    throw notMeasured(`the league of ${String(season)} was made without an id: ${answer.text}`)
  }

  return { id, slug, name }
}

/** The league as a visitor is served it, every field the route answers. */
async function theServedLeague(league: ALeague): Promise<Record<string, unknown> | undefined> {
  return theLeagueAsServedTo(new Person(journey.state.backend), league)
}

/** The league as the superadmin is served it, which is every league there is, whatever the day. */
async function theLeagueTheSuperadminIsServed(league: ALeague): Promise<Record<string, unknown> | undefined> {
  return theLeagueAsServedTo(theSuperadmin(journey.state), league)
}

async function theLeagueAsServedTo(reader: Person, league: ALeague): Promise<Record<string, unknown> | undefined> {
  const read: unknown = (await reader.send('GET', '/api/leagues')).json()

  return (Array.isArray(read) ? read : []).find((one: unknown): one is Record<string, unknown> => typeof one === 'object' && one !== null && 'id' in one && one.id === league.id)
}

/**
 * THE LEAGUE OF 2028 ON A DAY OF 2027: the superadmin is served it, and a visitor is served it from 21 November and not a
 * day before (PDL: „Liga za narednu godinu se ne prikazuje javnosti pre 15. oktobra tekuće godine.", moved to 21.11 on
 * 10.11.2026, and „do tog datuma ligu za narednu godinu vidi samo Administrator"). The league of 2027 beside it is
 * served to the visitor on every one of those days, so „nothing is served" cannot pass for „the next one is not".
 */
async function theLeagueOf2028IsPublic(publicNow: boolean): Promise<void> {
  expect((await theLeagueTheSuperadminIsServed(leagueOf2028))?.season, `the superadmin is not served the league of 2028 on ${journey.state.day}`).toBe(2028)
  expect((await theServedLeague(leagueOf2027))?.season, `a visitor is not served the league of 2027 on ${journey.state.day}`).toBe(2027)
  expect((await theServedLeague(leagueOf2028)) !== undefined, `whether a visitor is served the league of 2028 on ${journey.state.day}`).toBe(publicNow)
}

/** The frozen table of one league of 2027, whole, as `GET /api/frozen-tables/2027` serves it. */
async function theFrozenLeague(league: ALeague): Promise<unknown> {
  const read: unknown = (await new Person(journey.state.backend).send('GET', '/api/frozen-tables/2027')).json()
  const leagues: unknown = typeof read === 'object' && read !== null && 'leagues' in read ? read.leagues : undefined

  return (Array.isArray(leagues) ? leagues : []).find((one: unknown) => typeof one === 'object' && one !== null && 'slug' in one && one.slug === league.slug)
}

/*
 * A4, THE HALF AFTER THE FREEZE (predlog e2e, „zabrane posle zamrzavanja (P15a)"), set on 15.03.2027: a league of 2027 that
 * counts two races of its own event, both run by L and approved, and a league of 2028 beside it. Its own event, its own
 * member and its own leagues, so nothing the cases above and below read moves (E5 deletes the race of March, D8 deletes C).
 */
test('A4 on 15.03.2027: a league of 2027 counting two races L ran, and a league of 2028', async () => {
  await aTraveller('L', 'M')
  ofTheLeague = await anEvent(journey.state, `E2e Liga mart ${aMark()}`, '2027-03-12', [
    { name: `Liga deset ${aMark()}`, date: '2027-03-12', kind: 'length', distanceKm: 10, ascentM: 0, descentM: 0 },
    { name: `Liga pet ${aMark()}`, date: '2027-03-12', kind: 'length', distanceKm: 5, ascentM: 0, descentM: 0 },
    { name: `Liga tri ${aMark()}`, date: '2027-03-12', kind: 'length', distanceKm: 3, ascentM: 0, descentM: 0 },
  ])
  leagueOf2027 = await aLeagueOf(2027, 'Zamrznuta')
  leagueOf2028 = await aLeagueOf(2028, 'Ziva')

  const [ten, five] = ofTheLeague.races

  if (ten === undefined || five === undefined) {
    throw notMeasured('the event of the league was made without its races')
  }

  for (const race of [ten, five]) {
    made(`putting ${race.name} in the league of 2027`, await theSuperadmin(journey.state).send('POST', `/api/leagues/${String(leagueOf2027.id)}/races`, { raceId: race.id }))
  }

  const l = await journey.signedIn(who('L'))

  for (const [race, km, seconds] of [
    [ten, 10, 2900],
    [five, 5, 1400],
  ] as const) {
    made(`the report of L on ${race.name}`, await l.person.send('POST', '/api/results', { raceId: race.id, distanceKm: km, ascentM: 0, descentM: 0, seconds, link: 'https://btl-e2e.test/rezultati', comment: '' }))
    made(`approving the report of L on ${race.name}`, await theModerator(journey.state).send('POST', `/api/verification/${String(await theWaitingRunOf(journey.state, l, race.id))}/decision`, { approved: true, reason: '' }))
  }

  expect((await theServedLeague(leagueOf2027))?.raceIds, 'the league of 2027 does not count the two races put in it').toEqual([ten.id, five.id].toSorted((a, b) => a - b))
  await theLeagueOf2028IsPublic(false)
})

test('C4 on 20.11.2027, the eve of the window: the season on sale is the running 2027 on the screen and on the server, and a member who holds it has nothing to buy', async ({ browser }) => {
  await journey.moveTo('2027-11-20T12:00:00+01:00')

  const a = await journey.signedIn(who('A'))
  const e = await journey.signedIn(who('E'))
  const hisBefore = await whatHeOwes(a)
  const eOwes = await whatHeOwes(e)
  const inForce = theRowInForceOn(await thePriceList(journey.state), '2027-11-20')

  /* THE SOURCE AND THE SUBJECT ARE ONE: the season on sale is the very season A holds. */
  expect(hisBefore.season, 'the server sells another season than 2027 on the eve of the window').toBe(2027)
  expect(hisBefore.alreadyAMember, 'the server does not know A holds the season on sale').toBe(true)
  expect(eOwes.season, 'the server asks E for another season than 2027 on the eve of the window').toBe(2027)
  expect(eOwes.priceKey, 'E is asked for another row of the price list than the one in force').toBe(inForce.key)
  expect(inForce.ranking, 'the row in force on 20.11 is one with the right to rank').toBe(false)

  /* With the fee his screen shows, so the refusal is about the season he holds and not about an amount nobody named. */
  const letIn = await a.person.send('POST', '/api/me/membership', { seen: hisBefore.fee })

  expect(letIn.status, `A was let into a season from his balance on the eve of the window: ${letIn.text.slice(0, 300)}`).toBe(409)
  expect(letIn.text, 'A was refused for another reason than holding the season on sale').toContain('alreadyAMemberOfThisSeason')
  expect(euros((await whatHeOwes(a)).balance), 'the refusal touched his balance').toBe(euros(hisBefore.balance))

  const his = await aVisitorWith(browser, journey.state, a.session)
  const hers = await aVisitorWith(browser, journey.state, e.session)

  await withVisits([his, hers], async () => {
    await open(his, `${journey.state.portal}/sr/moja-clanarina`)
    await shown(his.page.getByText(words('membership.paidFor', { season: 2027 }), { exact: true }), '„Moja članarina" does not say A has paid the running 2027')
    /* THE RENEWAL OF 2028 IS NAMED AND SAID TO BE SHUT, with the day it opens: what the server answers (2027, held). */
    await shown(his.page.getByText(words('membership.renewalShut'), { exact: true }), 'the screen does not say the renewal of 2028 is shut on the eve of the window')
    await expect(his.page.getByText(words('membership.coveredByTheBalance', { season: 2028 }), { exact: true }), 'the screen says his balance covers 2028 before the window opens').toHaveCount(0)
    await expect(his.page.getByRole('button', { name: words('membership.letMeIn'), exact: true }), 'the screen offers A to let himself in from his balance on the eve of the window').toHaveCount(0)
    quiet(his, 'A read „Moja članarina" on 20.11.2027')

    await open(hers, `${journey.state.portal}/sr/moja-clanarina`)
    await shown(hers.page.getByRole('heading', { name: words('membership.firstPayment', { season: 2027 }), exact: true }), '„Moja članarina" does not ask E for the running 2027')
    quiet(hers, 'E read „Moja članarina" on 20.11.2027')
  })
})

/** At the stage C4 moved to, and without moving: the journey only goes forward, and the eve is one stage. */
test('A4 on 20.11.2027, the eve of the window: the league of 2028 is still the administration\'s alone', async () => {
  if (journey.state.day !== '2027-11-20') {
    throw notMeasured(`the journey stands on ${journey.state.day} and not on the eve of the window`)
  }

  await theLeagueOf2028IsPublic(false)
})

test('C4 on 21.11.2027, the window opens: the season on sale is 2028 on the screen and on the server, A lets himself in from his balance, and 2027 is sold to nobody', async ({ browser }) => {
  await journey.moveTo('2027-11-21T12:00:00+01:00')

  const a = await journey.signedIn(who('A'))
  const e = await journey.signedIn(who('E'))
  const his = await whatHeOwes(a)
  const eOwes = await whatHeOwes(e)
  const inForce = theRowInForceOn(await thePriceList(journey.state), '2027-11-21')

  expect(his.season, 'the server sells another season than 2028 on the first day of the window').toBe(2028)
  expect(his.alreadyAMember, 'the server says A holds 2028 already').toBe(false)
  expect(his.coveredByTheBalance, 'the server says his balance does not cover the fee of 2028').toBe(true)
  expect(eOwes.season, 'the server asks E for another season than 2028: 2027 is still sold on the first day of the window').toBe(2028)
  expect(eOwes.priceKey, 'E is asked for another row of the price list than the one in force').toBe(inForce.key)
  expect(inForce.ranking, 'the row in force on 21.11 is one without the right to rank').toBe(true)

  const visit = await aVisitorWith(browser, journey.state, a.session)
  const hers = await aVisitorWith(browser, journey.state, e.session)

  await withVisits([visit, hers], async () => {
    await open(visit, `${journey.state.portal}/sr/moja-clanarina`)
    await shown(visit.page.getByRole('heading', { name: words('membership.renewal', { season: 2028 }), exact: true }), '„Moja članarina" does not offer A the renewal of 2028')
    await shown(visit.page.getByText(words('membership.coveredByTheBalance', { season: 2028 }), { exact: true }), 'the screen does not say his balance covers 2028')
    await press(visit.page.getByRole('button', { name: words('membership.letMeIn'), exact: true }))
    await shown(visit.page.getByText(words('membership.letIn', { season: 2028 }), { exact: true }), 'the screen does not say A is a member of 2028')
    quiet(visit, 'A let himself into 2028')

    await open(hers, `${journey.state.portal}/sr/moja-clanarina`)
    await shown(hers.page.getByRole('heading', { name: words('membership.firstPayment', { season: 2028 }), exact: true }), '„Moja članarina" does not ask E for 2028')
    quiet(hers, 'E read „Moja članarina" on 21.11.2027')
  })

  const after = await whatHeOwes(a)

  expect(after.season, 'the server sells another season than 2028 after A let himself in').toBe(2028)
  expect(after.alreadyAMember, 'the server does not know A holds 2028 after the screen said so').toBe(true)

  /* THE SETTING OF R8 AND T6: C, F, G and H renew; B and D do not; E pays for the first time, and the day buys him 2028
     and nothing of 2027. */
  const admin = theSuperadmin(journey.state)

  for (const part of ['C', 'F', 'G', 'H', 'E']) {
    await bookTheSeasonOnSale(admin, who(part).firstName)
  }

  const eNow = await journey.signedIn(who('E'))

  people.E = { ...who('E'), memberNumber: await hisNumber(eNow.person) }
})

/** At the stage C4 moved to, and without moving, as on the eve. */
test('A4 on 21.11.2027, the window opens: the league of 2028 stands public as any other', async () => {
  if (journey.state.day !== '2027-11-21') {
    throw notMeasured(`the journey stands on ${journey.state.day} and not on the day the window opens`)
  }

  await theLeagueOf2028IsPublic(true)
})

test('R8 at 09:00 on 1.1.2028: a member still reports a run of 2027', async () => {
  await journey.moveTo('2028-01-01T09:00:00+01:00')

  const a = await journey.signedIn(who('A'))
  const race = newYearsEve.races[0]?.id ?? -1

  expect(await theSeasonsHeMayReport(a), 'the server does not open 2027 for a report before 10:00 on 1 January').toEqual([2027, 2028])

  const reported = await a.person.send('POST', '/api/results', { raceId: race, distanceKm: 5, ascentM: 0, descentM: 0, seconds: 1200, link: 'https://btl-e2e.test/rezultati', comment: '' })

  expect(reported.status, `A could not report a run of New Year's Eve at 09:00: ${reported.text.slice(0, 300)}`).toBe(201)

  /* AND A SECOND ONE, which nobody approves before the freeze (the third race of the eve). */
  const waiting = await a.person.send('POST', '/api/results', { raceId: newYearsEve.races[2]?.id ?? -1, distanceKm: 3, ascentM: 0, descentM: 0, seconds: 700, link: 'https://btl-e2e.test/rezultati', comment: '' })

  expect(waiting.status, `A could not report a second run of New Year's Eve at 09:00: ${waiting.text.slice(0, 300)}`).toBe(201)
})

/*
 * THE END OF THE REPORTS IS 10:00 AND NOT LATER (PENDING, PR 903, note: `SeasonClock.reportingEnds` moved to 14:00 passed
 * every case of 09:00 and 15:00, 15 of 15). Half an hour after it, the member's report of a run of 2027 is refused.
 */
test('R8 at 10:30 on 1.1.2028: the reports of 2027 are already shut', async () => {
  await journey.moveTo('2028-01-01T10:30:00+01:00')

  const a = await journey.signedIn(who('A'))
  const second = newYearsEve.races[1]

  if (second === undefined) {
    throw notMeasured('the event of New Year\'s Eve was made without its second race')
  }

  expect(await theSeasonsHeMayReport(a), 'the server still opens 2027 for a report at 10:30 on 1 January').toEqual([2028])

  const late = await a.person.send('POST', '/api/results', { raceId: second.id, distanceKm: 10, ascentM: 0, descentM: 0, seconds: 2500, link: 'https://btl-e2e.test/rezultati', comment: '' })

  expect(late.status, 'A reported a run of 2027 at 10:30 on 1 January').toBe(400)
  expect(late.text, 'the report at 10:30 was refused for another reason than the season being shut').toContain('theRaceIsOutsideTheSeason')
})

test('at 15:00 on 1.1.2028, before the freeze: nothing is frozen, the reports of 2027 are shut, the league enters a run of 2027 only for a member of it, and the pairs stand', async ({ browser }) => {
  await journey.moveTo('2028-01-01T15:00:00+01:00')

  /* P7, BEFORE: over the very database the next stage reads, there is no snapshot of 2027 and the job has not run. */
  expect(await theFrozenSeasons(), 'a season is frozen before 16:00 on 1 January 2028').toEqual([])
  expect((await theFrozenTablesOf(2027)).status, 'the tables of 2027 are answered before the freeze').toBe(404)
  expect(journey.theServersLog(), 'the server froze 2027 at 15:00').not.toContain(THE_FREEZE_SAYS)

  /* R8, THE MEMBER: the same member, the same evening, a second race, and the server now refuses it. */
  const a = await journey.signedIn(who('A'))
  const second = newYearsEve.races[1]

  if (second === undefined) {
    throw notMeasured('the event of New Year\'s Eve was made without its second race')
  }

  expect(await theSeasonsHeMayReport(a), 'the server still opens 2027 for a report after 10:00 on 1 January').toEqual([2028])

  const late = await a.person.send('POST', '/api/results', { raceId: second.id, distanceKm: 10, ascentM: 0, descentM: 0, seconds: 2500, link: 'https://btl-e2e.test/rezultati', comment: '' })

  expect(late.status, 'A reported a run of 2027 after 10:00 on 1 January').toBe(400)
  expect(late.text, 'the report was refused for another reason than the season being shut').toContain('theRaceIsOutsideTheSeason')

  /* R8, THE LEAGUE ON THE SCREEN: E holds 2028 and not 2027, which is current until 16:00, so his row is refused with
     the sentence the server names. */
  const moderator = await theLeagueEntersOnTheScreen(browser, newYearsEve, second.name, who('E'))

  await withVisits([moderator], async () => {
    await shown(moderator.page.getByText(words('leagueResults.refused.heHoldsNoMembershipOfTheRunningSeason'), { exact: true }), 'the screen does not say the member holds no membership of the season of the race')
  })

  expect(await hisRunsOn(await journey.signedIn(who('E')), second.id), 'the refused row was written').toEqual([])

  /* THE SETTING OF P7: the moderator approves A's run of the eve between 10:00 and 16:00, which the freeze takes in. */
  hisSumBefore = await hisStandingSum(a, '2027')
  made(
    'approving the run A reported at 09:00',
    await theModerator(journey.state).send('POST', `/api/verification/${String(await theWaitingRunOf(journey.state, a, newYearsEve.races[0]?.id ?? -1))}/decision`, { approved: true, reason: '' }),
  )
  hisSumAfter = await hisStandingSum(a, '2027')
  hisSumOfCBefore = await hisStandingSum(await journey.signedIn(who('C')), '2027')
  /* THE OTHER RUN A REPORTED AT 09:00 STILL WAITS, and is no part of his standing, until 16:30. */
  await theWaitingRunOf(journey.state, a, newYearsEve.races[2]?.id ?? -1)
  expect(await hisRunsOn(a, newYearsEve.races[2]?.id ?? -1), 'the run that waits stands on A\'s profile before it is approved').toEqual([])
  expect(hisSumOfCBefore, 'C and A add up to the same, so a table that gave everybody the points of the first row could not be told apart').not.toBe(hisSumAfter)
  expect(hisSumAfter, 'the run approved at 15:00 does not stand in the standing of 2027').toBeGreaterThan(hisSumBefore)

  /* T6, BEFORE: the three pairs of 2028 stand, B and D who did not renew are still active until 16:00 (PDL
     06.11.2026), and nobody has been told anything. */
  const pairs = await thePairs()

  for (const [man, woman] of [
    ['A', 'B'],
    ['D', 'F'],
    ['G', 'H'],
  ] as const) {
    expect(aPairOf(pairs, who(man), who(woman)).map((one) => one.season), `the pair of ${man} and ${woman} is not served at 15:00`).toEqual([2028])
  }

  const active = await theActive()

  for (const part of ['B', 'D']) {
    expect(active, `${part}, who holds only 2027, is not active before 16:00 on 1 January`).toContain(`"${who(part).memberNumber}"`)
  }

  for (const part of ['A', 'F']) {
    expect(holding(await hisInbox((await journey.signedIn(who(part))).person), 'trkački par raskinut'), `${part} was told before 16:00 that the pair is broken`).toEqual([])
  }
})

test('P7 at 16:30 on 1.1.2028: the server that came up froze 2027 by itself, with what was approved at 15:00, and a visitor reads that table', async ({ browser }) => {
  await journey.moveTo('2028-01-01T16:30:00+01:00')

  await expect.poll(() => journey.theServersLog(), { message: 'the server that came up after 16:00 did not freeze 2027', timeout: 30_000 }).toContain(THE_FREEZE_SAYS)
  expect(await theFrozenSeasons(), 'the seasons frozen after 16:00 on 1 January 2028 are not 2027 alone').toEqual([2027])

  const frozen = await theFrozenTablesOf(2027)

  if (frozen.tables === null) {
    throw new Error(`the tables of 2027 are not answered after the freeze: ${frozen.status} ${frozen.text.slice(0, 300)}`)
  }

  /* WRITTEN AFTER 15:00: the points of the freeze hold the run approved at 15:00, so the table was not there before. */
  expect(hisFrozen(frozen.tables.standings, who('A')), 'the frozen standing does not hold A with his points at 16:00').toEqual([hisSumAfter])
  expect(hisFrozen(frozen.tables.pointsAtTheFreeze, who('A')), 'the points at the freeze are not A\'s at 16:00').toEqual([hisSumAfter])
  /* C'S OWN ROW IN BOTH LISTS, NOT THE FIRST ONE: his points are what his profile said at 15:00, a source that is not the
     frozen table, and A, whose row is first, has other points, so the points of the first row drawn for everybody fail here. */
  expect(hisFrozen(frozen.tables.standings, who('C')), 'the frozen standing does not hold C with his own points').toEqual([hisSumOfCBefore])
  expect(hisFrozen(frozen.tables.pointsAtTheFreeze, who('C')), 'the points at the freeze do not hold C with his own points').toEqual([hisSumOfCBefore])
  expect(frozen.tables.standings.findIndex((one) => one.memberNumber === who('C').memberNumber), 'C is the first row of the frozen standing').toBeGreaterThan(0)
  expect(frozen.tables.pointsAtTheFreeze.findIndex((one) => one.memberNumber === who('C').memberNumber), 'C is the first row of the points at the freeze').toBeGreaterThan(0)
  expect(hisFrozen(frozen.tables.standings, who('E')), 'the frozen standing holds E, who never held 2027').toEqual([])

  /* THE SOURCE AND THE SUBJECT ARE NOT ONE: 2028, the season that began, has no snapshot. */
  expect((await theFrozenTablesOf(2028)).status, 'the running 2028 is answered as frozen').toBe(404)

  const visitor = await aVisitor(browser, journey.state)

  await withVisits([visitor], async () => {
    await open(visitor, `${journey.state.portal}/sr/tabela?sezona=2027`)

    const table = visitor.page.getByRole('table').filter({ hasText: who('A').name })

    expect(await theCellUnder(table, theRowWith(table, who('A').name), words('rankings.columns.points')), 'the visitor does not read A\'s points of the freeze').toBe(written(hisSumAfter))
    quiet(visitor, 'a visitor read the table of 2027 after the freeze')
  })
})

test('R8 at 16:30 on 1.1.2028: the league enters a run of the frozen 2027 for a member and for one who never held it, each is told the season is frozen, and the frozen table does not move', async ({ browser }) => {
  const second = newYearsEve.races[1]

  if (second === undefined) {
    throw notMeasured('the event of New Year\'s Eve was made without its second race')
  }

  /* THE SAME ROW THE SCREEN REFUSED AT 15:00. */
  const moderator = await theLeagueEntersOnTheScreen(browser, newYearsEve, second.name, who('E'))

  await withVisits([moderator], async () => {
    await shown(theResultsOfTheEvent(moderator.page), 'the page of the event was not opened again after the save')
    await expect(moderator.page.getByText(words('leagueResults.refused.heHoldsNoMembershipOfTheRunningSeason'), { exact: true }), 'the screen still refuses the row after the freeze').toHaveCount(0)
    await expect(theRowWith(theResultsOfTheEvent(moderator.page), who('E').name), 'the page of the event does not hold the run entered for E').toHaveCount(1)
  })

  const entered = await theModerator(journey.state).send('POST', `/api/races/${String(second.id)}/results`, {
    rows: [{ memberNumber: who('A').memberNumber, distanceKm: null, ascentM: null, descentM: null, seconds: 2400 }],
  })

  expect(entered.status, `the league could not enter a run of the frozen 2027 for A: ${entered.text.slice(0, 300)}`).toBe(201)

  for (const part of ['E', 'A']) {
    const member = await journey.signedIn(who(part))

    expect(await hisRunsOn(member, second.id), `the run entered for ${part} is not on his profile`).toHaveLength(1)
    expect(holding(await hisInbox(member.person), THE_FROZEN_SEASON_SAYS), `${part} is not told the season of his run is frozen`).toHaveLength(1)
  }

  expect(holding(await hisInbox((await journey.signedIn(who('C'))).person), THE_FROZEN_SEASON_SAYS), 'C, whom the league entered nothing for, is told of a frozen season').toEqual([])

  /* THE CONSTANT: A's runs of 2027 now add up to more, and the frozen table says what it said. */
  expect(await hisStandingSum(await journey.signedIn(who('A')), '2027'), 'A\'s profile does not count the run entered after the freeze').toBeGreaterThan(hisSumAfter)

  const frozen = await theFrozenTablesOf(2027)

  expect(frozen.tables === null ? null : hisFrozen(frozen.tables.standings, who('A')), 'the frozen standing of A moved after the freeze').toEqual([hisSumAfter])
  expect(frozen.tables === null ? null : hisFrozen(frozen.tables.standings, who('E')), 'the frozen standing took E in after the freeze').toEqual([])

  const visitor = await aVisitor(browser, journey.state)

  await withVisits([visitor], async () => {
    await open(visitor, `${journey.state.portal}/sr/tabela?sezona=2027`)

    const table = visitor.page.getByRole('table').filter({ hasText: who('A').name })

    expect(await theCellUnder(table, theRowWith(table, who('A').name), words('rankings.columns.points')), 'the visitor reads A\'s live points in the table of a frozen season').toBe(written(hisSumAfter))
    await expect(theRowWith(table, who('E').name), 'the table of the frozen 2027 names E').toHaveCount(0)
  })
})

/** How many letters in the WHOLE mailbox, to anybody, carry the subject the server gives a run approved in a frozen season. */
async function theFrozenApprovalsInTheMailbox(): Promise<number> {
  const subject = noticeWords('results', 'resultApprovedInAFrozenSeason.subject')
  const read: unknown = await (await fetch(`${journey.state.mailbox}/api/v1/search?limit=1000&query=${encodeURIComponent(`subject:"${subject}"`)}`, { signal: AbortSignal.timeout(10_000) })).json()
  const letters = typeof read === 'object' && read !== null && 'messages' in read && Array.isArray(read.messages) ? read.messages : null

  if (letters === null) {
    throw notMeasured('the mail catcher did not answer a search for the letters of a run approved in a frozen season')
  }

  return letters.filter((one: unknown) => typeof one === 'object' && one !== null && 'Subject' in one && one.Subject === subject).length
}

/** How many letters the mail catcher holds in all, for anybody. */
async function theWholeMailbox(): Promise<number> {
  const read: unknown = await (await fetch(`${journey.state.mailbox}/api/v1/messages?limit=1`, { signal: AbortSignal.timeout(10_000) })).json()

  if (typeof read !== 'object' || read === null || !('total' in read) || typeof read.total !== 'number') {
    throw notMeasured('the mail catcher did not say how many letters it holds')
  }

  return read.total
}

/** Waits until the count of letters in the mailbox has not moved for three readings a second apart, so what is read after it is all the server sent. */
async function untilTheMailboxIsStill(): Promise<void> {
  let last = await theWholeMailbox()
  let still = 0

  for (let tries = 0; still < 3; tries += 1) {
    if (tries > 60) {
      throw notMeasured('the mail catcher kept receiving letters for a minute')
    }

    await new Promise((resolve) => setTimeout(resolve, 1000))

    const now = await theWholeMailbox()

    still = now === last ? still + 1 : 0
    last = now
  }
}

/** How many letters to an address carry the subject the server gives a run approved in a frozen season. */
async function theFrozenApprovalsTo(address: string): Promise<number> {
  const subject = noticeWords('results', 'resultApprovedInAFrozenSeason.subject')
  const read: unknown = await (await fetch(`${journey.state.mailbox}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`, { signal: AbortSignal.timeout(10_000) })).json()
  const letters = typeof read === 'object' && read !== null && 'messages' in read && Array.isArray(read.messages) ? read.messages : null

  if (letters === null) {
    throw notMeasured(`the mail catcher did not answer a search for ${address}`)
  }

  return letters.filter((one: unknown) => typeof one === 'object' && one !== null && 'Subject' in one && one.Subject === subject).length
}

/*
 * THE SECOND HALF OF THE TWO DECISIONS THE JOURNEY CITES (PENDING, PR 903, medium 1): „Rezultat u ZAMRZNUTOJ sezoni dobija
 * posebnu rečenicu, i kad ga liga unese i kad ga moderator odobri posle zamrzavanja" (P9, 18.10.2026), of which the case above
 * measures the league's entry, and the frozen table, a constant (the owner, 15.11.2026), which does not take in what is
 * approved after 16:00 („ono što je prošlo verifikaciju u prozoru 10:00-16:00 ulazi, a što nije, ne ulazi", 26.09.2026).
 */
test('R8 and P7 at 16:30 on 1.1.2028: the run A reported at 09:00, which waited past the freeze, is approved, he is sent the letter of a frozen season, and the frozen table does not move', async () => {
  const third = newYearsEve.races[2]

  if (third === undefined) {
    throw notMeasured('the event of New Year\'s Eve was made without its third race')
  }

  const a = await journey.signedIn(who('A'))
  const before = await theWholeFrozen2027()
  const letters = await theFrozenApprovalsTo(who('A').email)
  const inTheMailbox = await theFrozenApprovalsInTheMailbox()

  made(
    'approving at 16:30 the run A reported at 09:00',
    await theModerator(journey.state).send('POST', `/api/verification/${String(await theWaitingRunOf(journey.state, a, third.id))}/decision`, { approved: true, reason: '' }),
  )

  expect(await hisRunsOn(a, third.id), 'the run approved after the freeze is not on A\'s profile').toHaveLength(1)
  await expect.poll(() => theFrozenApprovalsTo(who('A').email), { message: 'A was not sent the letter of a run approved in a frozen season', timeout: 20_000 }).toBe(letters + 1)
  /* NOBODY ELSE (PENDING, PR 909, low 3, and PR 915, low 3): the letter of a frozen season is A's alone. What is
     counted is the WHOLE mailbox, after the mailbox has stopped receiving (the letter is sent before the answer today, which is no barrier
     this case may lean on if the sending becomes asynchronous): one more than before, and A's is that one. */
  await untilTheMailboxIsStill()
  expect(await theFrozenApprovalsInTheMailbox(), 'a letter of a run approved in a frozen season went to somebody besides A, or none went to A alone').toBe(inTheMailbox + 1)
  expect(await theWholeFrozen2027(), 'the frozen tables of 2027 moved when a run of 2027 was approved after the freeze').toEqual(before)
})

test('T6 at 16:30 on 1.1.2028: the pair whose one half did not renew is broken and the other half is told, the pair of two who renewed stands, nobody else is told, and paying late brings no pair back', async () => {
  const pairs = await thePairs()

  expect(aPairOf(pairs, who('G'), who('H')).map((one) => one.season), 'the pair of two who renewed is not served').toEqual([2028])
  expect(aPairOf(pairs, who('A'), who('B')), 'the pair of A and B, who did not renew, is served').toEqual([])
  expect(aPairOf(pairs, who('D'), who('F')), 'the pair of D, who did not renew, and F is served').toEqual([])

  const active = await theActive()

  for (const part of ['B', 'D']) {
    expect(active, `${part}, who holds only 2027, is still active after 16:00 on 1 January`).not.toContain(`"${who(part).memberNumber}"`)
  }

  /* THE TWO SIDES: the one who renewed is told, by the name of the one who did not, of the season that began. */
  const told: Record<string, string> = {
    A: `${who('B').name} nije produžila članarinu za sezonu 2028, pa je tvoj trkački par raskinut.`,
    F: `${who('D').name} nije produžio članarinu za sezonu 2028, pa je tvoj trkački par raskinut.`,
  }

  for (const [part, sentence] of Object.entries(told)) {
    const lines = holding(await hisInbox((await journey.signedIn(who(part))).person), 'trkački par raskinut')

    expect(lines.map((one) => one.body), `${part} is not told, in the words of the decision, that the pair is broken`).toEqual([sentence])
  }

  /* NOBODY ELSE: the pair that stands, and the third member who is in no pair at all. */
  for (const part of ['G', 'H', 'C']) {
    expect(holding(await hisInbox((await journey.signedIn(who(part))).person), 'trkački par raskinut'), `${part} is told of a broken pair`).toEqual([])
  }

  /* „I NE VRAĆA SE IAKO PLATI DO 31. MARTA": B pays for 2028 now and is active, and the pair is not served again, which
     a pair hidden while she was inactive would be. */
  await bookTheSeasonOnSale(theSuperadmin(journey.state), who('B').firstName)
  expect(await theActive(), 'B, who has just paid for 2028, is not active').toContain(`"${who('B').memberNumber}"`)
  expect(aPairOf(await thePairs(), who('A'), who('B')), 'the pair of A and B came back when B paid late').toEqual([])
})

/*
 * A4 AT 16:30 ON 1.1.2028 (PDL P15a, 22.09.2026, „Izmena lige cija je sezona zamrznuta se odbija, i kaze se zasto.";
 * 03.10.2026, „Trka sme da se izbaci i iz zamrznute lige, ali se zamrznuta tabela NE preracunava."). The league's mark is
 * refused too, and that is derived (`LeagueMarkApi`, from the same refusal of a change), not said by the owner.
 */
test('A4 at 16:30 on 1.1.2028: the league of 2027 offers no change on the screen and says why, refuses a race and a mark, lets a race go, and its frozen table does not move, while the league of 2028 still changes', async ({ browser }) => {
  const [ten, five, three] = ofTheLeague.races

  if (ten === undefined || five === undefined || three === undefined) {
    throw notMeasured('the event of the league was made without its races')
  }

  const frozen = await theFrozenLeague(leagueOf2027)

  if (frozen === undefined || !JSON.stringify(frozen).includes(who('L').memberNumber)) {
    throw notMeasured(`the frozen tables of 2027 hold no table of ${leagueOf2027.slug} with L in it: ${JSON.stringify(frozen)}`)
  }

  const before = await theServedLeague(leagueOf2027)
  const admin = theSuperadmin(journey.state)
  const desk = await aVisitor(browser, journey.state, 'superadmin')

  await withVisits([desk], async () => {
    /* ON THE SCREEN THE FROZEN LEAGUE OFFERS NO FIELD AND SAYS WHY BEFORE ANYTHING IS TYPED (the screen „Lige” of
       21.12.2026: „zamrznuta liga u prozoru ne nudi nijedno polje koje bi server odbio”); the route refuses it all the
       same, which is the half asked below. */
    await open(desk, `${journey.state.portal}/sr/administracija/lige`)
    await press(desk.page.getByRole('button', { name: leagueOf2027.name, exact: true }))

    const window = desk.page.getByRole('dialog', { name: words('leagueTable.changeTitle', { league: leagueOf2027.name }), exact: true })

    await shown(window.getByText(words('admin.leagueRefused.theSeasonIsFrozen'), { exact: true }), 'the screen does not say the league\'s season is frozen')
    expect(await window.getByRole('textbox').count(), 'the window of a frozen league offers a field the route would refuse').toBe(0)

    const refused = await admin.send('PUT', `/api/leagues/${String(leagueOf2027.id)}`, { name: `${leagueOf2027.name} preimenovana`, slug: leagueOf2027.slug, season: 2027, rules: '', prizes: '', highlightsEvents: false })

    expect(refused.status, 'a change of the frozen league was not refused').toBe(409)

    /* THE SEASON IS ASKED OF THE LEAGUE AND NOT OF THE FORM: sent with 2028, the change of the league of 2027 is refused all the same. */
    const named2028 = await admin.send('PUT', `/api/leagues/${String(leagueOf2027.id)}`, { name: `${leagueOf2027.name} preimenovana`, slug: leagueOf2027.slug, season: 2028, rules: '', prizes: '', highlightsEvents: false })

    expect(named2028.status, 'the frozen league changed when the change named a live season').toBe(409)
    /* BY ITS REASON AND NOT ONLY ITS NUMBER: the same 409 is the answer to a season moved while the league counts races
       (`theSeasonCannotMoveWhileRacesCount`), so the number alone holds no claim about the freeze (measured 09.12.2026: the
       freeze asked of the form's season answered that one, and the number let it through). */
    expect(named2028.text, 'the change naming a live season was refused for another reason than the freeze').toContain('theSeasonIsFrozen')

    /* A RACE IN, AND A MARK: refused. */
    const adding = await admin.send('POST', `/api/leagues/${String(leagueOf2027.id)}/races`, { raceId: three.id })

    expect(adding.status, `a race went into the frozen league: ${adding.text.slice(0, 200)}`).toBe(409)
    expect(adding.text, 'the refusal of a race does not name the frozen season').toContain('theSeasonIsFrozen')

    const mark = new FormData()

    mark.append('picture', new Blob([new Uint8Array(aPictureOfNoise(400, 400))], { type: 'image/png' }), 'znak.png')
    mark.append('cropX', '0.5')
    mark.append('cropY', '0.5')
    mark.append('cropSize', '1')
    expect((await admin.sendForm('POST', `/api/leagues/${String(leagueOf2027.id)}/logo`, mark)).status, 'the frozen league took a mark').toBe(409)
    expect(await theServedLeague(leagueOf2027), 'the frozen league moved').toEqual(before)

    /* A RACE OUT, ON THE SCREEN: let go, and the frozen table stays as it was frozen. The part „Trke u ligi” of the window
       is open with the rest of it, with „Izbaci” the one control a frozen league keeps. */
    const form = window.getByRole('region', { name: words('admin.leagueRaces'), exact: true })

    const [dropped] = await Promise.all([
      desk.page.waitForResponse((one) => new URL(one.url()).pathname === `/api/leagues/${String(leagueOf2027.id)}/races/${String(five.id)}` && one.request().method() === 'DELETE', { timeout: 60_000 }),
      press(form.getByRole('listitem').filter({ hasText: five.name }).filter({ hasNotText: ten.name }).getByRole('button', { name: new RegExp(`^${words('admin.dropRace')} `) })),
    ])

    expect(dropped.status(), 'a race was not let go of the frozen league').toBeLessThan(300)
    expect((await theServedLeague(leagueOf2027))?.raceIds, 'the frozen league still counts the race it let go').toEqual([ten.id])
    expect(await theFrozenLeague(leagueOf2027), 'the frozen table of the league moved when a race was let go').toEqual(frozen)
  })

  /* AND THE LEAGUE OF 2028, ON THE SAME STAGE, STILL CHANGES. */
  const live = await admin.send('PUT', `/api/leagues/${String(leagueOf2028.id)}`, { name: `${leagueOf2028.name} izmenjena`, slug: leagueOf2028.slug, season: 2028, rules: '', prizes: '', highlightsEvents: false })

  expect(live.status, `the league of 2028 refused a change at 16:30 on 1.1.2028: ${live.text.slice(0, 200)}`).toBeLessThan(300)
  expect((await theServedLeague(leagueOf2028))?.name, 'the league of 2028 did not take the change').toBe(`${leagueOf2028.name} izmenjena`)
})

/**
 * THE FROZEN TABLES OF 2027 AS THEY ARE SERVED, WHOLE: every row of the standing and of the points at the freeze with every
 * field the route answers, so that „the frozen table did not move" is said of all of it and not of the rows a case names.
 */
async function theWholeFrozen2027(): Promise<{ standings: Record<string, unknown>[]; pointsAtTheFreeze: Record<string, unknown>[] }> {
  const answer = await new Person(journey.state.backend).send('GET', '/api/frozen-tables/2027')
  const read: unknown = answer.status === 200 ? answer.json() : null

  if (typeof read !== 'object' || read === null) {
    throw notMeasured(`the tables of 2027 are not answered at 16:30: ${answer.status} ${answer.text.slice(0, 300)}`)
  }

  const rows = (list: unknown): Record<string, unknown>[] =>
    (Array.isArray(list) ? list : []).filter((one: unknown): one is Record<string, unknown> => typeof one === 'object' && one !== null)

  return { standings: rows('standings' in read ? read.standings : undefined), pointsAtTheFreeze: rows('pointsAtTheFreeze' in read ? read.pointsAtTheFreeze : undefined) }
}

/*
 * THE TWO CASES BELOW DELETE WHAT THE CASES ABOVE READ (the race of March, and C), so they stand LAST in this serial
 * project and every case of PR 903 has read C's frozen points before either of them runs (coordinator, 09.12.2026).
 * PDL 24.08.2026, „Brisanje trke odnosi i njene rezultate."; ADL 11.08.2026, „preživeti mora samo zamrznut snimak sezone,
 * i u njemu ime putuje uz sam snimak, kao tekst"; PDL 11.08.2026, „u snimku sezone stoji anonimizovan zapis umesto imena";
 * the frozen tables are constants (the owner, 15.11.2026).
 */
test('E5 at 16:30 on 1.1.2028: the race of March 2027 is deleted, its runs leave the live profiles, and the frozen tables of 2027 do not move', async ({ browser }) => {
  const race = march.races[0]

  if (race === undefined) {
    throw notMeasured('the event of March was made without its race')
  }

  const before = await theWholeFrozen2027()

  expect(before.standings.length, 'the frozen standing of 2027 holds one member or none, so a table that did not move says little').toBeGreaterThan(1)

  const deleted = await theSuperadmin(journey.state).send('DELETE', `/api/races/${String(race.id)}`)

  expect(deleted.status, `what the deletion of the race of March was answered: ${deleted.text.slice(0, 300)}`).toBe(204)

  for (const part of ['A', 'C']) {
    expect(await hisRunsOn(await journey.signedIn(who(part)), race.id), `${part}'s live profile keeps his run of the deleted race`).toEqual([])
  }

  expect(await theWholeFrozen2027(), 'the frozen tables of 2027 moved when a race of 2027 was deleted').toEqual(before)

  const visitor = await aVisitor(browser, journey.state)

  await withVisits([visitor], async () => {
    await open(visitor, `${journey.state.portal}/sr/tabela?sezona=2027`)

    const table = visitor.page.getByRole('table').filter({ hasText: who('A').name })

    expect(await theCellUnder(table, theRowWith(table, who('A').name), words('rankings.columns.points')), 'the visitor reads A\'s points of the freeze moved by the deleted race').toBe(written(hisSumAfter))
    expect(await theCellUnder(table, theRowWith(table, who('C').name), words('rankings.columns.points')), 'the visitor reads C\'s points of the freeze moved by the deleted race').toBe(written(hisSumOfCBefore))
    quiet(visitor, 'a visitor read the table of 2027 after a race of it was deleted')
  })
})

test('D8 at 16:30 on 1.1.2028: C is deleted, and the frozen standing of 2027 keeps his row and his points under the stand-in, without his name or his number, while every other row stays', async ({ browser }) => {
  const c = who('C')
  const before = await theWholeFrozen2027()
  const his = before.standings.filter((one) => one.memberNumber === c.memberNumber)

  if (his.length !== 1) {
    throw notMeasured(`C stands ${his.length} times in the frozen standing of 2027 before he is deleted`)
  }

  const deleted = await theSuperadmin(journey.state).send('DELETE', `/api/competitors/${c.memberNumber}?account=delete`)

  expect(deleted.status, `what the deletion of C was answered: ${deleted.text.slice(0, 300)}`).toBe(204)

  const after = await theWholeFrozen2027()

  /* THE STANDING: his row where it stood, with his points, and neither his name nor his number; every other row as it was. */
  expect(after.standings, 'the frozen standing of 2027 is not what it was with C\'s row under the stand-in').toEqual(
    before.standings.map((one) => (one.memberNumber === c.memberNumber ? { ...one, memberNumber: null, who: null } : one)),
  )
  /* THE POINTS AT THE FREEZE are the threshold of a member's category, and a member who is gone has no category: his row
     goes with him (`FrozenSeasonApi.Held`, V83), and nobody else's moves. */
  expect(after.pointsAtTheFreeze, 'the points at the freeze kept C, or moved somebody else').toEqual(before.pointsAtTheFreeze.filter((one) => one.memberNumber !== c.memberNumber))

  const visitor = await aVisitor(browser, journey.state)

  await withVisits([visitor], async () => {
    await open(visitor, `${journey.state.portal}/sr/tabela?sezona=2027`)

    const table = visitor.page.getByRole('table').filter({ hasText: who('A').name })

    await expect(table, 'the table of the frozen 2027 still names C').not.toContainText(c.firstName)
    expect(await theCellUnder(table, theRowWith(table, words('frozen.deletedMan')), words('rankings.columns.points')), 'the stand-in of C does not carry his points of the freeze').toBe(written(hisSumOfCBefore))
    expect(await theCellUnder(table, theRowWith(table, who('A').name), words('rankings.columns.points')), 'A\'s points of the freeze moved when C was deleted').toBe(written(hisSumAfter))
    quiet(visitor, 'a visitor read the table of 2027 after C was deleted')
  })
})
