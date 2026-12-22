/**
 * A1, THE DOOR OF A SCREEN AND THE ANSWER OF THE SERVER AGREE: FOR EVERY ADMINISTRATIVE ADDRESS AND EVERY ROLE
 * OF THE SEED.
 *
 * <p>The screen decides by `needs.ts`, the server by the rights of the person. When they part, the reader sees a
 * screen that is empty, or one that breaks (door open, server refuses) or reaches for something the screen never
 * lets him open (door shut, server serves it). Neither is a number of a JUnit case or of a vitest one, since each
 * of those measures one side.
 *
 * <p><b>Nothing is copied from `needs.ts` or from the routes, and what is observed is observed twice.</b>
 * <ol>
 *   <li>The ADDRESSES are every `administracija` address of the router (`support/addresses.ts`). The two with a
 *       parameter are made concrete by what the real screens say: the queues, where the router still has any, are the
 *       links the hub of the verification draws, and the data of somebody with no number are those of the member who
 *       has not paid (the one the roster shows as owing the season on sale).</li>
 *   <li>The SCREEN'S OWN REQUESTS are what the superadmin's page asks the server for when it opens the address
 *       and the front page did not already ask: no list of routes is written here. The ones that matter are
 *       those a visitor is refused (401): the others are public, and a public answer says nothing of the door.
 *       A request a visitor is answered 404 or 403 is a route that hides itself from him, against ADL A8, and is
 *       reported and not dropped (`sortTheRequests`).</li>
 *   <li>THE DOOR is whether the page, opened as the role, stays on the address (open) or is sent away (shut).</li>
 *   <li>THE SERVER is asked for each of those requests as the role, through nginx. ADL A8: with the door open the
 *       answer is 200; with it shut, 401 to somebody not signed in and 404 to somebody who is (never 403).</li>
 * </ol>
 *
 * <p><b>Three things are held from the code and not from observation</b>, and each says where from:
 * the visitor and a member are shut out of every address (`needs.ts`, `mayOpen`, whose first line is
 * `!isStaff(role)`), and the superadmin is let into every one. Which doors a moderator with one right has is
 * not held: only that his door and the server agree.
 *
 * <p>A screen that asks for nothing of its own that is gated is told as an observation per address: for it
 * only the door is measured. A moderator with every right is not made (`seed.ts`).
 */
import { expect, test, type Browser } from '@playwright/test'
import { readTheRouter } from './support/addresses.ts'
import { ALLOWED, addressOf, attribute, sortTheRequests, wherePart, type Entry, type Visit } from './support/attribution.ts'
import { whatWasHeard } from './support/listening.ts'
import { theDueOn, theRoster } from './support/roster.ts'
import { aVisitor, open } from './support/opening.ts'
import { Person } from './support/portal.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'

const day = theDay()

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

const ADMINISTRATION = readTheRouter().all.filter((one) => one === 'administracija' || one.startsWith('administracija/'))
const THE_FIXED = ADMINISTRATION.filter((one) => !one.includes(':'))
const THE_PARAMETERISED = ADMINISTRATION.filter((one) => one.includes(':'))

/** What the superadmin's page asks for at every address, made once for the day. */
let observed: Entry[] | undefined

const slash = (pathname: string) => pathname.replace(/\/$/, '')

/** Whether a page ended on the address or inside it: a hub of the administration may send on to its first queue. */
const endedOn = (pathname: string, address: string) =>
  slash(pathname) === `/sr/${address}` ||
  slash(pathname).startsWith(`/sr/${address}/`) ||
  /* A HUB OF A SECTION SENDS ON TO THE FIRST THING IN IT, and that may be a neighbour address (`entiteti` to
     `clanovi`). A door that is shut sends the reader to the front page or to the page he pays on, never to
     another page of administration, so ending anywhere in it is a door that was open. */
  (slash(pathname).startsWith('/sr/administracija/') && !address.includes('/', 'administracija/'.length))

async function theCompetitorIdOfWhoHasNotPaid(): Promise<number> {
  const file = state.roles.superadmin

  if (file === undefined) {
    throw notMeasured('the seed made no superadmin')
  }

  /* THE MEMBER WHO HAS NOT PAID is the one the roster shows as owing the season on sale (phase 5d: the list of payments is gone). */
  const found = theDueOn(await theRoster(Person.fromTheSessionIn(state.backend, file)), 'E2eNeverPaid')

  if (found === undefined) {
    throw notMeasured('GET /api/roster does not show the member who has not paid as owing the season on sale')
  }

  return found.competitorId
}

async function theSuperadminReadsEveryAddress(browser: Browser): Promise<Entry[]> {
  if (observed !== undefined) {
    return observed
  }

  const visit = await aVisitor(browser, state, 'superadmin')
  const asked = new Set<string>()

  visit.page.on('request', (one) => {
    const at = new URL(one.url())

    if (one.method() === 'GET' && at.pathname.startsWith('/api/')) {
      asked.add(`${at.pathname}${at.search}`)
    }
  })

  try {
    await open(visit, `${state.portal}/sr`)

    const baseline = new Set(asked)
    const anonymous = new Person(state.portal)
    const visits: Visit[] = []
    const hiding: string[] = []

    /* THE HUB OF THE VERIFICATION NAMES ITS QUEUES, and they are the addresses `:queue` stands for. Since phase 5d no queue is left
       in it (owner, 22.12.2026, Q1: the section leaves the strip when nothing is in it, and the old address leads on to the screen
       Takmičari), so the router has no `:queue` address and there is nothing to make concrete; where the router still has one, the
       hub is read as before and a hub that names none is `NOT MEASURED`. */
    const queues: string[] = []

    if (THE_PARAMETERISED.some((one) => one.endsWith(':queue'))) {
      await open(visit, `${state.portal}/sr/administracija/verifikacija`)

      queues.push(
        ...new Set(
          (await visit.page.locator('a[href*="/administracija/verifikacija/"]').evaluateAll((links) => links.map((one) => one.getAttribute('href') ?? '')))
            .map((href) => new URL(href, 'http://x').pathname)
            .filter((pathname) => /^\/sr\/administracija\/verifikacija\/[^/]+$/.test(pathname))
            .map((pathname) => pathname.slice('/sr/'.length)),
        ),
      )

      if (queues.length === 0) {
        throw notMeasured('the hub of the verification drew no link to a queue')
      }
    }

    const withTheRealMember = await theCompetitorIdOfWhoHasNotPaid()
    const concrete = [
      ...THE_FIXED,
      ...queues,
      ...THE_PARAMETERISED.filter((one) => !one.endsWith(':queue')).map((one) => one.replace(':competitorId', String(withTheRealMember))),
    ]

    for (const address of new Set(concrete)) {
      asked.clear()
      await open(visit, `${state.portal}/sr/${address}`)

      const endedAt = new URL(visit.page.url()).pathname

      expect(endedOn(endedAt, address), `the superadmin was sent away from /sr/${address}, to ${visit.page.url()}`).toBe(true)

      const sorted = await sortTheRequests(asked, baseline, async (request) => (await anonymous.send('GET', request)).status)
      const own = sorted.own

      hiding.push(...sorted.hiding.map(({ request, status }) => `/sr/${address} asks for ${request}, and a visitor is answered ${status} instead of 401`))

      /* THE REQUESTS BELONG TO THE ADDRESS THE PAGE ENDED ON (`support/attribution.ts`): the hub sends on, and what
         the screen it sent on to asks for is that screen's. */
      visits.push({ address, endedAt: addressOf(endedAt), own })
    }

    expect(whatWasHeard(visit.ears.heard()), 'what the pages of administration said to the superadmin').toEqual([])
    /* A ROUTE THAT HIDES ITSELF FROM A VISITOR with 404 or 403 is against ADL A8 (a visitor is owed 401), and was dropped
       from the measurement without a word while only the 401s were kept (`support/attribution.ts`, `sortTheRequests`). */
    expect(hiding, 'what the pages of administration ask for that a visitor is refused with another number than 401').toEqual([])

    observed = attribute(visits)

    return observed
  } finally {
    await visit.context.close()
  }
}

test('A1: every administrative address is open to the superadmin, and the requests it makes are told', async ({ browser }, info) => {
  test.setTimeout(900_000)

  const made = await theSuperadminReadsEveryAddress(browser)

  expect(made.length, 'the addresses of administration the router serves, made concrete').toBeGreaterThanOrEqual(THE_FIXED.length)
  expect(made.filter((one) => one.own.length > 0).length, 'not one screen of administration asked for anything a visitor is refused').toBeGreaterThan(0)

  for (const one of made) {
    console.log(`e2e ${day}: /sr/${one.address} asks for ${one.own.join(', ') || 'nothing a visitor is refused'}`)

    if (one.own.length === 0) {
      info.annotations.push({ type: 'only the door is measured', description: `/sr/${one.address} asks for nothing a visitor is refused` })
    }
  }
})

/* THE TWO OLD ADDRESSES OF THE TEAMS LEAD THE SUPERADMIN ON TO THE SCREEN „TIMOVI” (phase 3, 21.12.2026): the queue „Novi timovi”, which is no queue any
   more, and the address the table stood at in phases 1 and 2. Told on its own because the table of addresses above reads the router, and
   the queue is no entry of it (it is the `:queue` of the verification), so no other case here opens it. */
test('A1: the old addresses of the teams lead the superadmin on to administracija/timovi', async ({ browser }) => {
  const visit = await aVisitor(browser, state, 'superadmin')

  try {
    for (const old of ['administracija/verifikacija/timovi', 'administracija/timovi-pregled']) {
      await open(visit, `${state.portal}/sr/${old}`)

      expect(new URL(visit.page.url()).pathname, `/sr/${old} did not lead on to the screen Timovi`).toBe('/sr/administracija/timovi')
    }
  } finally {
    await visit.context.close()
  }
})

/* THE FOUR OLD ADDRESSES OF THE EVENTS LEAD THE SUPERADMIN ON TO THE SCREEN „DOGAĐAJI” (phase 4, 21.12.2026): the queues „Rezultati” and
   „Komentari”, which are no rows of the strip any more, to „Zahteva akciju” with their own kinds, the old „Unos rezultata za događaj” to the
   view „Događaji”, and the address the screen stood at in phases 1 to 3 with what it carried. Told on its own for the reason the case of the
   teams above gives. */
test('A1: the old addresses of the events lead the superadmin on to administracija/dogadjaji', async ({ browser }) => {
  const visit = await aVisitor(browser, state, 'superadmin')

  try {
    for (const [old, search] of [
      ['administracija/verifikacija/rezultati', '?prikaz=akcija&vrsta=prijave%2Cispravke%2Cnove-trke'],
      ['administracija/verifikacija/komentari', '?prikaz=akcija&vrsta=komentari'],
      ['administracija/unos-rezultata', '?prikaz=dogadjaji'],
      ['administracija/dogadjaji-pregled?prikaz=dogadjaji&period=predstojeci', '?prikaz=dogadjaji&period=predstojeci'],
    ]) {
      await open(visit, `${state.portal}/sr/${old}`)

      const reached = new URL(visit.page.url())

      expect(`${reached.pathname}${reached.search}`, `/sr/${old} did not lead on to the screen Događaji`).toBe(`/sr/administracija/dogadjaji${search}`)
    }
  } finally {
    await visit.context.close()
  }
})

/* THE FOUR OLD ADDRESSES OF THE SCREENS „ČLANOVI”, „UPLATE” AND „TRKAČKI PROFIL” LEAD THE SUPERADMIN ON TO THE SCREEN „TAKMIČARI” (phase 5d,
   owner, 22.12.2026, Q1 and Q2): the members to „Svi takmičari”, the payments to „Zahteva akciju” of the kind Uplate, the racing profiles to
   „Zahteva akciju” of the kinds Biografije and Fotografije, and the hub of the verification to the screen with no choice. Told on its own for
   the reason the cases above give: the router no longer has these addresses as screens, so the table of addresses opens none of them. */
test('A1: the old addresses of the members, the payments and the racing profiles lead the superadmin on to administracija/takmicari', async ({ browser }) => {
  const visit = await aVisitor(browser, state, 'superadmin')

  try {
    for (const [old, search] of [
      ['administracija/clanovi', '?prikaz=svi'],
      ['administracija/verifikacija/uplate', '?prikaz=akcija&vrsta=payment'],
      ['administracija/verifikacija/trkacki-profil', '?prikaz=akcija&vrsta=bio%2Cphoto'],
      ['administracija/verifikacija', ''],
    ]) {
      await open(visit, `${state.portal}/sr/${old}`)

      const reached = new URL(visit.page.url())

      expect(`${reached.pathname}${reached.search}`, `/sr/${old} did not lead on to the screen Takmičari`).toBe(`/sr/administracija/takmicari${search}`)
    }
  } finally {
    await visit.context.close()
  }
})

for (const role of ['visitor', 'standing', 'moderator', 'superadmin']) {
  test(`A1: for ${role} the door of every administrative address and the answer of the server agree`, async ({ browser }) => {
    test.setTimeout(900_000)

    const made = await theSuperadminReadsEveryAddress(browser)

    /* THE FLOOR, in every case and not in one: a list of requests that came out empty is a case that measures
       nothing and reads green. */
    expect(made.filter((one) => one.own.length > 0).length, 'not one screen of administration asked for anything a visitor is refused').toBeGreaterThan(0)

    const signedIn = role !== 'visitor'
    const file = role === 'visitor' ? undefined : state.roles[role]

    if (signedIn && file === undefined) {
      throw notMeasured(`the seed made no ${role} on ${state.day}`)
    }

    const him = file === undefined ? new Person(state.portal) : Person.fromTheSessionIn(state.portal, file)
    const visit = file === undefined ? await aVisitor(browser, state) : await aVisitor(browser, state, role)

    try {
      const parted = await wherePart(
        role,
        signedIn,
        made,
        async (address) => {
          await open(visit, `${state.portal}/sr/${address}`)

          return endedOn(new URL(visit.page.url()).pathname, address)
        },
        async (request) => (await him.send('GET', request)).status,
        ALLOWED,
      )

      expect(parted, `where the door of the screen and the answer of the server part, for ${role}`).toEqual([])
      expect(visit.ears.heard().server, 'something answered 500 or more').toEqual([])
    } finally {
      await visit.context.close()
    }
  })
}
