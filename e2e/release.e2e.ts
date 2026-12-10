/**
 * P6: A TAB OPENED OVER ONE RELEASE OF THE PORTAL, THE NEXT RELEASE BROUGHT UP UNDER IT, AND THE TAB GOING ON TO A SCREEN IT
 * HAS NOT LOADED (predlog e2e, phase 3, „Otvorena kartica preživi novo izdanje": „Kvar postoji samo kad se jedno izdanje
 * zameni drugim ispod otvorene kartice.").
 *
 * <p>The stack is the release stack of this run (`support/release.ts`): the day's stack under a project of its own, whose
 * frontend is made again from the second release over the same origin, with the backend and the database left as they
 * are. Every case brings the first release back up before it opens its tab.
 *
 * <p><b>What the portal promises, and where it says so</b>: `frontend/src/app/staleChunks.ts`, „the first screen that tab
 * opens afterwards asks for a file that is not there ... The answer is the page read again, which brings the new list",
 * „Once, and never in a circle", and its price, „a reader who has reloaded the page by hand and then meets a deploy in the
 * same page is shown the screen's failure instead of a fresh page". That is the coordinator's decision of 22.11.2026,
 * reported to the owner, and not a sentence of the owner's.
 *
 * <p><b>ONE PRESS ARRIVES</b> (PDL, owner, 09.12.2026, „Stara kartica posle novog izdanja: posle ponovnog učitavanja portal
 * sam otvara ekran koji je čitalac tražio."): the page is read again at the address the press was going to, with its query
 * and with the state the navigation carried, and not at the one the tab stood at (`app/staleChunks.ts`). Until the PR that
 * did that, the page was read again where the tab stood, since the router does not move to a screen before the screen is
 * loaded (`app/screens.tsx`), and a second press was needed; so every case below asks for the address the reader asked for
 * and for its screen after ONE press and one reading of the page. Two ways in stand here besides the plain link: a link
 * with a query, and a link that carries the state the sign in page reads to send the reader back. `navigate()` from the
 * code is the same navigation of the router and is measured in `frontend/src/app/staleChunks.router.test.tsx`, not here,
 * for the length of the job.
 *
 * <p><b>Each piece the old tab asks for must be missing</b>, or nothing was measured: a tab that finds the piece it asks for
 * is a tab over a deploy that did not change it, and that is NOT MEASURED, never a pass.
 */
import { expect, test, type Browser, type Page } from '@playwright/test'
import { listen } from './support/listening.ts'
import { open, untilItStopsTalking, type Visit } from './support/opening.ts'
import { ReleaseStack, THE_SECOND_RELEASE, theEntryServedAt } from './support/release.ts'
import { theAccountMenu, untilTheDoorIsOpen } from './support/signingIn.ts'
import { notMeasured, readState, theDay } from './support/stack.ts'
import { press, quiet, shown, withVisits } from './support/visits.ts'
import { words } from './support/words.ts'

const day = theDay()

test.describe.configure({ mode: 'serial', timeout: 300_000 })

let stack: ReleaseStack

test.beforeAll(async () => {
  test.setTimeout(900_000)
  stack = await ReleaseStack.begin(day, readState(day).images)
})

test.afterAll(() => {
  stack?.end()
})

test.beforeEach(async () => {
  if (stack.release !== 'one') {
    await stack.deploy('one')
  }
})

/**
 * A TAB WITH NO CLOCK OF THE CASE'S OWN, and that is the one way this differs from every other visit of the suite
 * (`aVisitorWith`): Playwright's clock is fake-timers, which answers `performance.getEntriesByType` with an empty list, and
 * that is the very question `staleChunks.ts` asks before it reads the page again. Under the clock the portal could not tell
 * how the page was loaded and, as it is written to, would never read it again: measured on 09.12.2026, the first draft of
 * this case met exactly that. The day of the page is the browser's, which no screen these cases open depends on.
 */
async function aTab(browser: Browser, session: string | undefined): Promise<Visit> {
  const context = await browser.newContext(session === undefined ? {} : { storageState: session })
  const ears = await listen(context)
  const page = await context.newPage()

  return { context, page, ears }
}

/** What a tab does from the moment it is watched: how many times the page is loaded, and which pieces were not there. */
type Watched = { loads: () => number; missing: string[] }

function watch(page: Page): Watched {
  let loads = 0
  const missing: string[] = []

  page.on('load', () => {
    loads += 1
  })
  page.on('response', (answer) => {
    const path = new URL(answer.url()).pathname

    if (path.startsWith('/assets/') && answer.status() === 404) {
      missing.push(path)
    }
  })

  return { loads: () => loads, missing }
}

/**
 * EVERY TIME THE SCREEN'S FAILURE IS DRAWN, from the moment this is called until the case reads it, the page read again
 * included (PENDING, PR 905, medium 1: the cases asked for the failure only AFTER the reload, and a tab that flashed
 * „Nešto je puklo" between the press and the reload passed every one of them). An observer in each document of the page
 * reports each heading of the failure the moment it is drawn, through a binding of the page that outlives the document,
 * so a drawing the reload sweeps away a moment later is still counted. The case that does show the failure („never in a
 * circle") holds that the observer sees it, so an empty list is a measurement and not an observer that sees nothing.
 */
async function theFailuresDrawn(page: Page): Promise<() => string[]> {
  const drawn: string[] = []
  const title = words('error.title')

  await page.exposeFunction('e2eTheFailureWasDrawn', (where: string) => {
    drawn.push(where)
  })

  const watching = (heading: string) => {
    const seen = new WeakSet<Element>()
    const look = () => {
      for (const one of document.querySelectorAll('h1')) {
        if (!seen.has(one) && one.textContent?.trim() === heading) {
          seen.add(one)
          void Reflect.get(window, 'e2eTheFailureWasDrawn')?.(window.location.pathname)
        }
      }
    }

    new MutationObserver(look).observe(document, { childList: true, subtree: true, characterData: true })
    look()
  }

  await page.addInitScript(watching, title)
  await page.evaluate(watching, title)

  return () => [...drawn]
}

/** The release the page says it is, which only the second one writes, and the module it started from. */
async function whatThePageIs(page: Page): Promise<{ release: string | null; entry: string }> {
  return page.evaluate(() => ({
    release: document.documentElement.dataset.e2eRelease ?? null,
    entry: new URL(document.querySelector<HTMLScriptElement>('script[type="module"]')?.src ?? '', document.baseURI).pathname,
  }))
}

/** How the browser says this page was loaded: by following a link, or by reading it again. */
const howItWasLoaded = (page: Page) => page.evaluate(() => performance.getEntriesByType('navigation')[0]?.toJSON().type ?? null)

/** The link of the navigation to the calendar, a screen loaded the first time it is opened. */
const theCalendar = (page: Page) => page.getByRole('navigation').getByRole('link', { name: words('nav.calendar'), exact: true }).first()

/** The address a page stands at: the path and the query, which the reader asked for together. */
function theAddress(page: Page): string {
  const read = new URL(page.url())

  return `${read.pathname}${read.search}`
}

/** How many entries the history of the tab holds. */
const theHistory = (page: Page) => page.evaluate(() => window.history.length)

/** Waits until the page has been read again once, and has stopped talking. */
async function readAgain(visit: Visit, watched: Watched): Promise<void> {
  await expect.poll(watched.loads, { message: 'the old tab was not read again after the piece was missing', timeout: 30_000 }).toBeGreaterThanOrEqual(1)
  await visit.page.locator('h1').first().waitFor({ state: 'attached', timeout: 30_000 })
  await untilItStopsTalking(visit)
}

/** The second release up under the tab, and the page it now serves naming another module than the one the tab holds. */
async function theNextReleaseUnder(page: Page): Promise<void> {
  const held = (await whatThePageIs(page)).entry

  await stack.deploy('two')

  if ((await theEntryServedAt(stack.state.portal)).endsWith(held)) {
    throw notMeasured(`the second release serves the same module to start from as the first (${held})`)
  }
}

test('P6, a visitor: the old tab asks for a piece that is gone, is read again once into the new release at the screen pressed, and a step back returns', async ({ browser }) => {
  const tab = await aTab(browser, undefined)

  await withVisits([tab], async () => {
    await open(tab, `${stack.state.portal}/sr`)
    expect((await whatThePageIs(tab.page)).release, 'the tab was opened over the second release').toBeNull()

    const watched = watch(tab.page)
    const failures = await theFailuresDrawn(tab.page)

    await theNextReleaseUnder(tab.page)
    await press(theCalendar(tab.page))
    await readAgain(tab, watched)

    /* NO SCREEN FAILS ON THE WAY EITHER, from the press to the page read again (PENDING, PR 905, medium 1). */
    expect(failures(), 'the screen\'s failure was drawn between the press and the page read again').toEqual([])

    /* A PIECE THE DEPLOY TOOK AWAY IS ANSWERED AS MISSING, and never with the page: nginx names the pieces to be kept for a
       year (`location /assets/`, `immutable`), so a page answered under a piece's name would be kept under it. Whether the
       deploy took the piece away at all is asked before the press (`theNextReleaseUnder`), so here it is a claim. */
    expect(watched.missing.length, 'the piece the old tab asked for was not answered as missing').toBeGreaterThan(0)
    expect(watched.loads(), 'the old tab was read again more than once').toBe(1)
    expect(await howItWasLoaded(tab.page), 'the page was not read again').toBe('reload')
    expect((await whatThePageIs(tab.page)).release, 'the page read again is not the second release').toBe(THE_SECOND_RELEASE)
    await shown(tab.page.getByRole('heading', { level: 1 }), 'the page read again draws no screen')
    await expect(tab.page.getByRole('heading', { level: 1, name: words('error.title') }), 'the page read again is the screen\'s failure').toHaveCount(0)
    /* ONE PRESS ARRIVES (PDL, 09.12.2026, „Stara kartica posle novog izdanja"). */
    expect(theAddress(tab.page), 'the page was not read again at the address the reader pressed').toBe('/sr/kalendar')
    await shown(tab.page.getByRole('heading', { level: 1, name: words('calendar.title') }), 'the one press did not reach the calendar')

    /* AND THE ENTRY THE READER LEFT IS STILL THERE: the reload read a new entry, as the router would have written it, and
       did not write over the one before. */
    await tab.page.goBack()
    await expect.poll(() => theAddress(tab.page), { message: 'a step back from the calendar did not return to the front page', timeout: 30_000 }).toBe('/sr')
  })
})

test('P6, a link with a query: the old tab is read again once at the address of the link with its query, and the screen is drawn', async ({ browser }) => {
  const tab = await aTab(browser, undefined)
  const season = day.slice(0, 4)

  await withVisits([tab], async () => {
    await open(tab, `${stack.state.portal}/sr/tabela?sezona=${season}`)

    const watched = watch(tab.page)
    const theTeams = tab.page.getByRole('group', { name: words('rankings.title') }).getByRole('link', { name: words('teams.title'), exact: true })

    await shown(theTeams, 'the tables do not show the card of the teams')
    expect(await theTeams.getAttribute('href'), 'the card of the teams does not carry the season it was opened with').toBe(`/sr/timovi?sezona=${season}`)
    expect(await theTeams.getAttribute('aria-current'), 'the tables already mark the card of the teams as the one being read').toBeNull()

    await theNextReleaseUnder(tab.page)
    await press(theTeams)
    await readAgain(tab, watched)

    expect(watched.missing.length, 'the piece the old tab asked for the teams was not answered as missing').toBeGreaterThan(0)
    expect(watched.loads(), 'the old tab was read again more than once').toBe(1)
    expect((await whatThePageIs(tab.page)).release, 'the page read again is not the second release').toBe(THE_SECOND_RELEASE)
    expect(theAddress(tab.page), 'the page was not read again at the address of the link, with its query').toBe(`/sr/timovi?sezona=${season}`)
    /* The tables and the teams share their heading, so the screen is told by the card it marks as the one being read. */
    await expect(theTeams, 'the one press did not reach the teams').toHaveAttribute('aria-current', 'page', { timeout: 30_000 })
  })
})

test('P6, a visitor on a screen that asks for a sign in: the old tab is read again once at the sign in, which then sends him back to that screen', async ({ browser }) => {
  const tab = await aTab(browser, undefined)
  const member = stack.state.people.member

  if (member === undefined) {
    throw notMeasured('the release stack made no member to sign in with')
  }

  /* THE WAY BACK CARRIES A QUERY, so it cannot be told apart from nowhere to go back to by the screen alone. The member of this
     stack has never paid, and every screen of a member sends such a member on to „Moja članarina" (`SentToTheFee.tsx`), the
     profile a sign in with nowhere to go back to opens among them. So a sign in that lost the way back lands on
     `/sr/moja-clanarina` too, and only the query the way back carries (`SignedOut.tsx` puts it in) tells the two apart:
     measured, without it the mutation that drops the navigation's state passed this case. */
  const cameFrom = '/sr/moja-clanarina?odakle=stara-kartica'

  await withVisits([tab], async () => {
    await open(tab, `${stack.state.portal}${cameFrom}`)
    await shown(tab.page.getByRole('heading', { level: 1, name: words('signIn.needed') }), 'the screen of the membership does not ask a visitor to sign in')

    const watched = watch(tab.page)

    await theNextReleaseUnder(tab.page)
    /* The way to the sign in page from the screen that asked for it, and not the one in the header: only this one carries the
       address to come back to (`pages/member/SignedOut.tsx`). */
    await press(tab.page.getByRole('main').getByRole('link', { name: words('nav.login'), exact: true }))
    await readAgain(tab, watched)

    expect(watched.missing.length, 'the piece the old tab asked for the sign in was not answered as missing').toBeGreaterThan(0)
    expect(watched.loads(), 'the old tab was read again more than once').toBe(1)
    expect((await whatThePageIs(tab.page)).release, 'the page read again is not the second release').toBe(THE_SECOND_RELEASE)
    expect(theAddress(tab.page), 'the page was not read again at the sign in').toBe('/sr/prijava')
    await shown(tab.page.getByRole('heading', { level: 1, name: words('signIn.title') }), 'the one press did not reach the sign in')

    /* THE SIGN IN SENDS HIM BACK WHERE HE CAME FROM (PDL, owner, 07.11.2026, „Prijava vraća čitaoca na adresu sa koje je
       došao"), which it reads off the state of the navigation that the reload had to carry; without it, it sends him to
       „Moj profil". */
    await untilTheDoorIsOpen()
    await tab.page.getByLabel(words('signIn.email')).fill(member.email)
    await tab.page.getByLabel(words('signIn.password'), { exact: true }).fill(stack.state.password)

    const [answered] = await Promise.all([
      tab.page.waitForResponse((one) => new URL(one.url()).pathname === '/api/sign-in' && one.request().method() === 'POST'),
      press(tab.page.getByRole('button', { name: words('signIn.submit') })),
    ])

    if (answered.status() === 429) {
      throw notMeasured('nginx refused the sign-in with 429: the cases signed in faster than its limit allows')
    }

    await shown(theAccountMenu(tab.page), 'the visitor is not signed in')
    await shown(tab.page.getByRole('heading', { level: 1, name: words('membership.title') }), 'the member is not on the screen of his membership')
    await expect.poll(() => theAddress(tab.page), { message: 'the sign in did not send the reader back to the address he came from', timeout: 30_000 }).toBe(cameFrom)
    expect(watched.loads(), 'signing in read the page again').toBe(1)
  })
})

test('P6, a member: the old tab of a member signed in is read again once into the new release still signed in, at the screen that asks for it', async ({ browser }) => {
  const tab = await aTab(browser, stack.state.roles.member)

  await withVisits([tab], async () => {
    await open(tab, `${stack.state.portal}/sr`)
    await shown(theAccountMenu(tab.page), 'the member is not signed in on the first release')

    const watched = watch(tab.page)
    const failures = await theFailuresDrawn(tab.page)

    await theNextReleaseUnder(tab.page)
    await press(theAccountMenu(tab.page))
    await press(tab.page.getByRole('link', { name: words('nav.membership'), exact: true }))
    await readAgain(tab, watched)

    expect(failures(), 'the screen\'s failure was drawn to the member between the press and the page read again').toEqual([])

    expect(watched.missing.length, 'the piece the old tab of the member asked for was not answered as missing').toBeGreaterThan(0)

    expect(watched.loads(), 'the old tab of the member was read again more than once').toBe(1)
    expect((await whatThePageIs(tab.page)).release, 'the member\'s page read again is not the second release').toBe(THE_SECOND_RELEASE)
    expect(theAddress(tab.page), 'the member\'s page was not read again at the screen he pressed').toBe('/sr/moja-clanarina')
    await shown(theAccountMenu(tab.page), 'the member is not signed in after the page was read again')
    await shown(tab.page.getByRole('heading', { level: 1, name: words('membership.title') }), 'the one press did not reach the screen that asks for a member')
  })
})

test('P6, the same release under the tab: nothing is missing and nothing is read again', async ({ browser }) => {
  await stack.deploy('two')

  const tab = await aTab(browser, undefined)

  await withVisits([tab], async () => {
    await open(tab, `${stack.state.portal}/sr`)
    expect((await whatThePageIs(tab.page)).release, 'the tab of the second release does not say so').toBe(THE_SECOND_RELEASE)

    const watched = watch(tab.page)

    await press(theCalendar(tab.page))
    await shown(tab.page.getByRole('heading', { level: 1, name: words('calendar.title') }), 'the calendar is not reached on the release the tab was opened over')
    await untilItStopsTalking(tab)
    expect(watched.missing, 'a tab over its own release missed a piece').toEqual([])
    expect(watched.loads(), 'a tab over its own release was read again').toBe(0)
    quiet(tab, 'a visitor went to the calendar on the release his tab was opened over')
  })
})

test('P6, never in a circle: a tab the browser itself has read again meets the new release, and is not read again but shows the screen\'s failure', async ({ browser }) => {
  const tab = await aTab(browser, undefined)

  await withVisits([tab], async () => {
    await open(tab, `${stack.state.portal}/sr`)
    tab.ears.aLoadingBegins()
    await tab.page.reload()
    await tab.page.locator('h1').first().waitFor({ state: 'attached', timeout: 30_000 })
    await untilItStopsTalking(tab)
    expect(await howItWasLoaded(tab.page), 'the tab was not read again by the browser before the deploy').toBe('reload')

    const watched = watch(tab.page)
    const entries = await theHistory(tab.page)
    const failures = await theFailuresDrawn(tab.page)

    await theNextReleaseUnder(tab.page)
    await press(theCalendar(tab.page))
    await shown(tab.page.getByRole('heading', { level: 1, name: words('error.title') }), 'the tab read again by hand does not show the screen\'s failure')
    /* THE OBSERVER OF THE CASES ABOVE SEES A FAILURE THAT IS DRAWN, so its empty list there is a measurement. */
    await expect.poll(() => failures().length, { message: 'the observer of the failure did not see the failure this tab shows', timeout: 5_000 }).toBeGreaterThan(0)
    /* The one entry the router writes for the failure, and none for a reload that did not happen. */
    expect(await theHistory(tab.page), 'a tab that is not read again had an entry written for a reload').toBe(entries + 1)

    expect(watched.missing.length, 'the piece the tab read again by hand asked for was not answered as missing').toBeGreaterThan(0)

    expect(watched.loads(), 'the tab read again by hand was read again once more').toBe(0)
    expect((await whatThePageIs(tab.page)).release, 'the tab read again by hand moved to the second release').toBeNull()
  })
})
