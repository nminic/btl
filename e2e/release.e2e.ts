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
 * <p><b>A BOUNDARY, FOUND AND NOT CHOSEN</b> (PDL, 09.12.2026, „Stara kartica posle novog izdanja"): the page is read again
 * at the address the tab STOOD at, and not at the one it was going to, because the router does not move to a screen before
 * the screen is loaded (`app/screens.tsx`, „The router waits for the screen before it moves to it"). So the reader is on the
 * new release and on the old screen, and a second press takes him where he was going. Measured on 09.12.2026 and given to
 * the owner, who chose that a small PR of the portal fixes it after e2e. Until then the cases below hold exactly that: one
 * reading of the page, the new release drawn, and the second press arriving. The day it is fixed, the assertion that names
 * the old address fails, and is the one to change.
 *
 * <p><b>Each piece the old tab asks for must be missing</b>, or nothing was measured: a tab that finds the piece it asks for
 * is a tab over a deploy that did not change it, and that is NOT MEASURED, never a pass.
 */
import { expect, test, type Browser, type Page } from '@playwright/test'
import { listen } from './support/listening.ts'
import { open, untilItStopsTalking, type Visit } from './support/opening.ts'
import { ReleaseStack, THE_SECOND_RELEASE, theEntryServedAt } from './support/release.ts'
import { theAccountMenu } from './support/signingIn.ts'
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

test('P6, a visitor: the old tab asks for a piece that is gone, is read again once into the new release, and the second press reaches the screen', async ({ browser }) => {
  const tab = await aTab(browser, undefined)

  await withVisits([tab], async () => {
    await open(tab, `${stack.state.portal}/sr`)
    expect((await whatThePageIs(tab.page)).release, 'the tab was opened over the second release').toBeNull()

    const watched = watch(tab.page)

    await theNextReleaseUnder(tab.page)
    await press(theCalendar(tab.page))
    await readAgain(tab, watched)

    /* A PIECE THE DEPLOY TOOK AWAY IS ANSWERED AS MISSING, and never with the page: nginx names the pieces to be kept for a
       year (`location /assets/`, `immutable`), so a page answered under a piece's name would be kept under it. Whether the
       deploy took the piece away at all is asked before the press (`theNextReleaseUnder`), so here it is a claim. */
    expect(watched.missing.length, 'the piece the old tab asked for was not answered as missing').toBeGreaterThan(0)
    expect(watched.loads(), 'the old tab was read again more than once').toBe(1)
    expect(await howItWasLoaded(tab.page), 'the page was not read again').toBe('reload')
    expect((await whatThePageIs(tab.page)).release, 'the page read again is not the second release').toBe(THE_SECOND_RELEASE)
    await shown(tab.page.getByRole('heading', { level: 1 }), 'the page read again draws no screen')
    await expect(tab.page.getByRole('heading', { level: 1, name: words('error.title') }), 'the page read again is the screen\'s failure').toHaveCount(0)
    /* THE BOUNDARY: read again at the address it stood at (PDL, 09.12.2026, „Stara kartica posle novog izdanja"). */
    expect(new URL(tab.page.url()).pathname, 'the page was read again somewhere else than the address the tab stood at').toBe('/sr')

    await press(theCalendar(tab.page))
    await shown(tab.page.getByRole('heading', { level: 1, name: words('calendar.title') }), 'the second press did not reach the calendar')
    expect(watched.loads(), 'the second press read the page again').toBe(1)
  })
})

test('P6, a member: the old tab of a member signed in is read again into the new release still signed in, and reaches a screen that asks for it', async ({ browser }) => {
  const tab = await aTab(browser, stack.state.roles.member)

  await withVisits([tab], async () => {
    await open(tab, `${stack.state.portal}/sr`)
    await shown(theAccountMenu(tab.page), 'the member is not signed in on the first release')

    const watched = watch(tab.page)

    await theNextReleaseUnder(tab.page)
    await press(theCalendar(tab.page))
    await readAgain(tab, watched)

    expect(watched.missing.length, 'the piece the old tab of the member asked for was not answered as missing').toBeGreaterThan(0)

    expect(watched.loads(), 'the old tab of the member was read again more than once').toBe(1)
    expect((await whatThePageIs(tab.page)).release, 'the member\'s page read again is not the second release').toBe(THE_SECOND_RELEASE)
    await shown(theAccountMenu(tab.page), 'the member is not signed in after the page was read again')

    await press(theAccountMenu(tab.page))
    await press(tab.page.getByRole('link', { name: words('nav.membership'), exact: true }))
    await shown(tab.page.getByRole('heading', { level: 1, name: words('membership.title') }), 'the member did not reach the screen that asks for a member')
    expect(watched.loads(), 'reaching the member\'s screen read the page again').toBe(1)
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

    await theNextReleaseUnder(tab.page)
    await press(theCalendar(tab.page))
    await shown(tab.page.getByRole('heading', { level: 1, name: words('error.title') }), 'the tab read again by hand does not show the screen\'s failure')

    expect(watched.missing.length, 'the piece the tab read again by hand asked for was not answered as missing').toBeGreaterThan(0)

    expect(watched.loads(), 'the tab read again by hand was read again once more').toBe(0)
    expect((await whatThePageIs(tab.page)).release, 'the tab read again by hand moved to the second release').toBeNull()
  })
})
