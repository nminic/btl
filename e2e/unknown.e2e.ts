/**
 * P5, THE ADDRESSES THE PORTAL DOES NOT HAVE OR HAS WITHOUT A LANGUAGE, in three shapes, each as the code
 * writes it:
 *
 * <ol>
 *   <li><b>An address nobody has</b> (`/sr/nema-ovoga`): nginx falls back to `index.html` for every address
 *       (`try_files`), so the page is served; the router has no screen and `NotFound` sends the reader to the
 *       front page in his language, replacing the address (owner, 30.07.2026, `pages/NotFound.tsx`). What is
 *       held is that nothing answers 500 or more, that the reader ends on the front page of HIS language and
 *       that the page says nothing wrong. The status nginx answers with is not held: it is 200 today, which
 *       is how a single page application behind `try_files` answers, and it is written into the annotations
 *       of the case as what was found.</li>
 *   <li><b>An address with no language</b> (`/politika-privatnosti`): `LocaleLayout` sends a first segment that
 *       is not a language on to `/sr`, with the query and the hash it came with.</li>
 *   <li><b>A link out of a letter</b>, which the server writes with no language (`postedAddresses.json`, which
 *       a case of the backend pins to what `Message.values()` posts): it ends where the same address with a
 *       language ends, token and all. The list is READ from that file, so a fourth address is a fourth case.</li>
 * </ol>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { whatItSaid } from './support/answers.ts'
import { THE_VISITOR_OPENS, isBehindADoor, readTheRouter } from './support/addresses.ts'
import { aTokenOfANewAddress, aTokenTheServerIssued } from './support/letters.ts'
import { whatWasHeard } from './support/listening.ts'
import { aVisitor, open, untilItStopsTalking, type Visit } from './support/opening.ts'
import { words } from './support/words.ts'
import { E2E, notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'

const day = theDay()

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

const posted: unknown = JSON.parse(readFileSync(join(E2E, '..', 'frontend', 'src', 'app', 'postedAddresses.json'), 'utf-8'))

const rows: unknown[] = Array.isArray(posted) ? posted : []
const THE_ADDRESSES_THE_SERVER_POSTS: string[] = rows.filter((one): one is string => typeof one === 'string' && one.startsWith('/'))

if (THE_ADDRESSES_THE_SERVER_POSTS.length === 0 || THE_ADDRESSES_THE_SERVER_POSTS.length !== rows.length) {
  throw notMeasured('postedAddresses.json is not a list of addresses the server writes into its letters')
}
const router = readTheRouter()

/** Where the visitor ended, as the browser's address bar says it after the portal's own redirects. */
const whereIEnded = (visit: Visit) => {
  const at = new URL(visit.page.url())

  return `${at.pathname}${at.search}${at.hash}`
}

const headingOf = (visit: Visit) => visit.page.locator('h1').first().innerText()

/**
 * THE ANSWER A SCREEN OF A LETTER WAITS ON, by the address the letter links to: the screen of a confirmation posts its token as it
 * is drawn and says what the server answered (`pages/account/ConfirmAddress.tsx`), so it is not what the address ends on until the route has
 * answered (PENDING, „Nestabilan e2e tok: potvrda adrese vezom iz mejla": this case fell twice on 10.12.2026, on 2027-11-22 and on
 * 2026-09-30, when the reading came before the answer, as `stack.e2e.ts` had before C6 of PR 909). The screen of a new address posts
 * on a press of its button (`press`) and not as it is drawn. The addresses that post nothing at all are not in it.
 */
const THE_ROUTE_THE_SCREEN_WAITS_ON: Record<string, { route: string; drawn: string; press?: string }> = {
  '/potvrda-adrese': { route: '/api/email-confirmation', drawn: 'confirmAddress.done' },
  '/potvrda-nove-adrese': { route: '/api/email-change', drawn: 'confirmNewAddress.done', press: 'confirmNewAddress.submit' },
}

/**
 * Opens an address of a letter and, where its screen waits on a route, waits for that route's answer, which is asked for BEFORE the
 * address is opened so that the answer cannot come first, and asks that it is a success (a token the server issued is never
 * refused); then waits for the screen to DRAW what the answer says (the sentence of `drawn`, read from the dictionary, in a `status`: the
 * screen draws one heading in all three of its states, so the heading proves nothing about the answer, PENDING, PR 915, medium 2) and
 * again for the page to stop talking, so what the screen draws from the answer is read, and heard, once drawn.
 */
async function openWhereTheAnswerIsAwaited(visit: Visit, address: string, waitedOn: { route: string; drawn: string; press?: string } | undefined): Promise<void> {
  const route = waitedOn?.route
  const answered =
    waitedOn === undefined
      ? undefined
      : /* Not the answer to the cookie race, which the portal sends again after (`theCookieRace`, `stack.e2e.ts`). */
        visit.page.waitForResponse(async (one) => new URL(one.url()).pathname === route && one.request().method() === 'POST' && !(await visit.ears.theCookieRace(one)), {
          timeout: 60_000,
        })

  /* A wait nobody reaches because the opening threw is a handled one, so it cannot end the process after the case has ended. */
  void answered?.catch(() => undefined)
  await open(visit, address)

  if (waitedOn?.press !== undefined) {
    await visit.page.getByRole('button', { name: words(waitedOn.press) }).click()
  }

  if (answered !== undefined && waitedOn !== undefined) {
    const answer = await answered

    expect(answer.status(), `what ${route ?? ''} answered the link of a letter: ${await whatItSaid(answer)}`).toBeLessThan(300)
    await expect(visit.page.getByRole('status').filter({ hasText: words(waitedOn.drawn) }), `the screen of ${address} did not draw what the route answered`).toBeVisible()
    await untilItStopsTalking(visit)
  }
}

for (const [wrote, language] of [
  ['/sr/nema-ovoga', 'sr'],
  ['/sr/kalendar/nema/ovoga/ni-ovoga', 'sr'],
  ['/en/nema-ovoga', 'en'],
  ['/nema-ovoga', 'sr'],
] as const) {
  test(`an address nobody has, ${wrote}, ends on the front page in ${language} and says nothing wrong`, async ({ browser }, info) => {
    const visit = await aVisitor(browser, state)

    try {
      const front = await aVisitor(browser, state)

      await open(front, `${state.portal}/${language}`)

      visit.ears.aLoadingBegins()

      const answered = await visit.page.goto(`${state.portal}${wrote}`)

      info.annotations.push({ type: 'found', description: `nginx answered ${wrote} with ${answered?.status()}` })
      await visit.page.locator('h1').first().waitFor({ state: 'attached' })
      await visit.page.waitForTimeout(1500)

      expect(answered?.status(), 'nginx answered with a fault').toBeLessThan(500)
      expect(whereIEnded(visit), 'where the visitor ended').toBe(`/${language}`)
      expect(await headingOf(visit), 'the heading of the front page').toBe(await headingOf(front))
      expect(whatWasHeard(visit.ears.heard()), `what the page at ${wrote} said`).toEqual([])
      await front.context.close()
    } finally {
      await visit.context.close()
    }
  })
}

test('an address with no language is sent on to the same address in Serbian, with its query and its hash', async ({ browser }) => {
  const visit = await aVisitor(browser, state)

  try {
    await open(visit, `${state.portal}/politika-privatnosti?e2e=1&other=%C5%A1#e2e-hash`)

    expect(whereIEnded(visit)).toBe('/sr/politika-privatnosti?e2e=1&other=%C5%A1#e2e-hash')
    expect(whatWasHeard(visit.ears.heard())).toEqual([])
  } finally {
    await visit.context.close()
  }
})

test('the bare address of the portal is sent on to the front page in Serbian', async ({ browser }) => {
  const visit = await aVisitor(browser, state)

  try {
    await open(visit, `${state.portal}/`)

    expect(whereIEnded(visit)).toBe('/sr')
  } finally {
    await visit.context.close()
  }
})

for (const written of THE_ADDRESSES_THE_SERVER_POSTS) {
  test(`the link ${written}?token=… of a letter, with no language, ends where it ends with one, token and all`, async ({ browser }) => {
    /* THE READER THE LINK WAS WRITTEN FOR: a visitor opens the addresses a visitor opens, and a member, with
       his session, the ones that are behind a door. And a TOKEN THE SERVER ISSUED, one for each opening,
       because the screen of a confirmation posts it (as it is drawn, or on its button) and a token nobody
       issued is rightly answered 400, which the console would say; a link out of a letter carries one that was. */
    const reader = isBehindADoor(written.slice(1), router) ? 'standing' : undefined
    /* A link of one kind opens nothing on the route of another, so a new address is asked for where that is the screen. */
    const aToken = written === '/potvrda-nove-adrese' ? aTokenOfANewAddress : aTokenTheServerIssued
    const query = `?token=${await aToken(state)}`
    const without = await aVisitor(browser, state, reader)
    const withOne = await aVisitor(browser, state, reader)
    const nextQuery = `?token=${await aToken(state)}`

    try {
      const route = THE_ROUTE_THE_SCREEN_WAITS_ON[written]

      await openWhereTheAnswerIsAwaited(without, `${state.portal}${written}${query}`, route)
      await openWhereTheAnswerIsAwaited(withOne, `${state.portal}/sr${written}${nextQuery}`, route)

      expect(whereIEnded(without).replace(query, '?token=T'), 'where the link of the letter ended').toBe(whereIEnded(withOne).replace(nextQuery, '?token=T'))
      expect(await headingOf(without)).toBe(await headingOf(withOne))
      expect(whatWasHeard(without.ears.heard())).toEqual([])

      /* AND THE ADDRESS IS THE SCREEN'S OWN where the visitor may open it, which is what makes the two ends
         above being equal a measurement and not two redirects to the same front page. */
      const ended = new URL(without.page.url())
      const kept = ended.pathname === `/sr${written}`

      test.info().annotations.push({
        type: 'found',
        description: kept ? `${written} stays on its own screen for a visitor` : `${written} sends a visitor on to ${ended.pathname}`,
      })

      if (THE_VISITOR_OPENS.includes(written.slice(1))) {
        expect(kept, `${written} is an address a visitor opens, and it did not stay on its own screen`).toBe(true)
        expect(ended.search, 'the token of the letter').toBe(query)
      }
    } finally {
      await without.context.close()
      await withOne.context.close()
    }
  })
}
