/**
 * THE STACK ITSELF, BEFORE ANY FLOW OF THE PORTAL IS MEASURED ON IT (ADL A33, phase 0, its second change).
 * Three cases here and the fourth in `stackGone.e2e.ts`; each of them on every day of the suite, one day
 * per run.
 *
 * <p>Every case first asks whether the stack is there (`stackIsUp`), and a stack that is not is
 * `NOT MEASURED`, never a pass and never a fault the suite caught.
 */
import { expect, test } from '@playwright/test'
import { watchTheTokensIssued, whatItSaid } from './support/answers.ts'
import { aFreshAddress, linksIn, theLetterTo } from './support/mailbox.ts'
import { Person } from './support/portal.ts'
import { register, signIn } from './support/seed.ts'
import { imageOfTheContainer, notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'

const day = theDay()

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

/** The address the backend is told to write into its letters (compose.e2e.yml), outside the league's domain. */
const THE_PORTAL_IN_A_LETTER = 'https://btl-e2e.test'

/** The day in Belgrade a moment falls on, as `YYYY-MM-DD`. */
const belgradeDay = (at: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Belgrade', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)

test('the server answers, and the containers answering are the images built in this run', async ({ request }) => {
  /* THE IDENTITY FIRST: a stack left over from another build, or a tag that pointed at another image,
     answers just as happily, and only the id of the image the container was made from tells them apart. */
  expect(imageOfTheContainer(state.project, day, 'backend'), 'the backend container was made from another image').toBe(
    state.images.backend,
  )
  expect(imageOfTheContainer(state.project, day, 'frontend'), 'the frontend container was made from another image').toBe(
    state.images.frontend,
  )

  const page = await request.get(`${state.portal}/`)

  expect(page.status(), 'nginx did not serve the portal').toBe(200)
  expect(await page.text(), 'what nginx served at / is not the portal').toContain('<div id="root">')

  const competitors = await request.get(`${state.portal}/api/competitors`)

  expect(competitors.status(), 'nginx did not reach the backend').toBe(200)
  expect(Array.isArray(await competitors.json()), 'the backend answered /api/competitors with something not a list').toBe(true)
})

test('the day is the same in the browser and on the server, and it is the day of the run', async ({ page }) => {
  /* THE BROWSER'S DAY, pinned the way the geometry pins it (frontend/geometry/support/harness.ts) and read
     back in the page, so a pin that did not take is seen rather than assumed. */
  await page.clock.setFixedTime(new Date(`${day}T12:00:00Z`))
  await page.goto(`${state.portal}/sr`)

  const browsers = await page.evaluate(() =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Belgrade',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date()),
  )

  /* THE SERVER'S DAY, from a moment the server works out from its one clock and nothing the browser sent:
     the end of a confirmation link, seven days after the letter is sent (TheMomentAConfirmationLinkEnds,
     written from `clock.instant()`), which the letter says in words. Not the `Date` header, which is the
     machine's (WhatTimeItIs), and not a date the inbox or a queue shows, which the database writes with its
     own now(). */
  const email = aFreshAddress('day')
  const registered = await register(new Person(state.backend), { day, backend: state.backend, mailbox: state.mailbox }, email, 'E2eDay')

  expect(registered.status, `the registration that asks for the letter: ${registered.text}`).toBe(204)

  const letter = await theLetterTo(state.mailbox, email)
  const until = /Link važi do (\d{2})\.(\d{2})\.(\d{4})\./.exec(letter.text)

  if (until === null) {
    throw notMeasured(`the confirmation letter does not say until when its link holds: ${letter.text.slice(0, 400)}`)
  }

  const [, dd, mm, yyyy] = until
  const sent = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd) - 7, 12))
  const servers = belgradeDay(sent)

  expect(browsers, 'the browser reads another day').toBe(day)
  expect(servers, 'the server reads another day').toBe(day)
})

test('a letter arrives, it names the portal, and the link in it opens and confirms the address', async ({ page }) => {
  const email = aFreshAddress('link')

  /* THROUGH NGINX, the way the portal's own screen sends it, so the letter is asked for past the limits and
     the proxy that production has. */
  const registered = await register(new Person(state.portal), { day, backend: state.backend, mailbox: state.mailbox }, email, 'E2eLink')

  expect(registered.status, `the registration through nginx: ${registered.text}`).toBe(204)

  /* A THIRD PERSON'S LETTER, LATER THAN HIS: the letter is picked by the address it was sent to, and with
     another letter arriving after it, a case that read „the latest" would open somebody else's link. */
  const somebodyElse = aFreshAddress('decoy')

  expect((await register(new Person(state.backend), { day, backend: state.backend, mailbox: state.mailbox }, somebodyElse, 'E2eDecoy')).status).toBe(204)
  await theLetterTo(state.mailbox, somebodyElse)

  const before = await signIn(new Person(state.backend), email)

  expect(before.status, 'an address nobody confirmed could sign in, so confirming it would prove nothing').not.toBe(204)

  const [link, ...more] = linksIn(await theLetterTo(state.mailbox, email))

  expect(more, 'the confirmation letter carries more than one link').toEqual([])

  if (link === undefined) {
    throw new Error('the confirmation letter carries no link')
  }

  const written = new URL(link)

  /* THE LETTER NAMES THE PORTAL'S ADDRESS FROM THE SETTINGS, exactly, and not the host anybody asked from:
     a link to the request's host would mail the token to whoever wrote that host (WhatTheMessageSays). */
  expect(written.origin, 'the letter does not carry the address the backend was given').toBe(THE_PORTAL_IN_A_LETTER)

  /* ONLY THEN is it pointed at the stack, which is the one thing about it that is the suite's. THE CASE WAITS FOR THE
     SERVER'S ANSWER to the token, the wait asked for before the link is opened so the answer cannot come first, and only
     then reads the screen (PENDING, „Nestabilan e2e tok: potvrda adrese vezom iz mejla”: twice in one day the sentence was
     not there within the five seconds of an assertion, while the route had not yet answered). AND NOT THE ANSWER TO THE COOKIE
     RACE, which the portal sends again after (`theCookieRace`): this browser holds no cookie, and on 11.12 and 13.12.2026 that
     403 was the answer this case read, while the member's screen went on to be refused with it. */
  const tokens = watchTheTokensIssued(page.context())
  const answered = page.waitForResponse(
    async (one) => new URL(one.url()).pathname === '/api/email-confirmation' && one.request().method() === 'POST' && !(await tokens.theCookieRace(one)),
    { timeout: 60_000 },
  )

  await page.goto(`${state.portal}${written.pathname}${written.search}${written.hash}`)

  const confirmation = await answered

  expect(confirmation.status(), `what the route of the confirmation answered: ${await whatItSaid(confirmation)}`).toBeLessThan(300)
  await expect(page.getByRole('heading', { level: 1, name: 'Potvrda adrese' })).toBeVisible()
  /* The screen says what the server answered: the route-announcer beside it is a status of its own, so
     the sentence is asked for by its words and the one that would say the link failed must be absent. */
  await expect(page.getByRole('status').filter({ hasText: 'Adresa je potvrđena. Sada možeš da se prijaviš.' })).toBeVisible()
  await expect(page.getByText('Veza je istekla ili je već iskorišćena.')).toHaveCount(0)

  const after = await signIn(new Person(state.backend), email)

  expect(after.status, `the address the link confirmed cannot sign in: ${after.text}`).toBe(204)
})
