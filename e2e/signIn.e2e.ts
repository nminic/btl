/**
 * N4, SIGNING IN AND SIGNING OUT FROM A REAL BROWSER, FOR EVERY ROLE THE SEED MAKES.
 *
 * <p>The JUnit cases measure the cookie over a socket; nobody measured that a browser really RECEIVES it through
 * nginx and that the screen then draws the person who typed, and not somebody else. The two sources a wrong
 * answer could come from are told apart here:
 * <ul>
 *   <li>the context starts with NO session (no `storageState`), and a case asserts that BEFORE the form: no
 *       `__Host-btl` in the context and no menu on the screen, so a session handed to the browser from the
 *       outside cannot be what the screen draws;</li>
 *   <li>the person is told from the others by what the SERVER says of him (`GET /api/me` asked with the
 *       session the seed kept, which is not the browser's) and not by a word the case typed: the menu must
 *       name exactly that person.</li>
 * </ul>
 *
 * <p>The cookie is read where the browser keeps it, with its flags, and the response that set it is held to
 * have come from the address of nginx (the portal) and not from the backend's own port.
 */
import { expect, test } from '@playwright/test'
import { whatWasHeard } from './support/listening.ts'
import { aVisitor, open } from './support/opening.ts'
import { askTheServerAsThePage, signsOutThroughTheMenu, theAccountMenu, theFormSignsIn, theServerSaysOf, whatTheMenuShouldSayOf, whoTheMenuSays } from './support/signingIn.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { words } from './support/words.ts'

const day = theDay()

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

/** The roles the seed makes, each of which is signed in through the form. A role a route refused on a day is `NOT MEASURED` for that day. */
const THE_ROLES_THAT_SIGN_IN = ['superadmin', 'neverPaid', 'standing', 'lapsed', 'moderator']

for (const role of THE_ROLES_THAT_SIGN_IN) {
  test(`${role} signs in through the form and out through the menu, and the screen draws him and nobody else`, async ({ browser }) => {
    const person = state.people[role]

    if (person === undefined) {
      throw notMeasured(`the seed made no ${role} on ${state.day}: ${JSON.stringify(state.refused)}`)
    }

    /* NO SESSION GIVEN: the role is not named, so the context holds nothing the seed made. */
    const visit = await aVisitor(browser, state)

    try {
      await open(visit, `${state.portal}/sr`)

      expect((await visit.context.cookies()).map((one) => one.name), 'the browser held a session before the form was sent').not.toContain('__Host-btl')
      await expect(theAccountMenu(visit.page), 'the screen drew somebody signed in before the form was sent').toHaveCount(0)

      const signed = await theFormSignsIn(visit, state, person.email, state.password)

      expect(signed.status, 'what POST /api/sign-in answered').toBe(204)
      expect(signed.origin, 'the answer did not come through nginx').toBe(new URL(state.portal).origin)
      expect(signed.setCookie, 'the answer did not hand the browser the session').toContain('__Host-btl=')

      const kept = await visit.context.cookies()
      const session = kept.find((one) => one.name === '__Host-btl')

      expect(session, 'the browser did not keep the session it was handed').toBeDefined()
      expect(session?.httpOnly, 'the session is readable by the page').toBe(true)
      expect(session?.secure, 'the session is not marked Secure').toBe(true)
      expect(kept.map((one) => one.name), 'the browser holds no token for the writes').toContain('XSRF-TOKEN')

      /* WHO THE SCREEN DRAWS is who the server says the person is, asked with the session the seed kept. */
      const shouldBe = await whatTheMenuShouldSayOf(state, role)

      expect(await whoTheMenuSays(visit.page), 'the menu names somebody other than the person who signed in').toBe(shouldBe)

      /* AND THE SERVER, ASKED BY THE BROWSER'S OWN COOKIE, says the same person (the cookie, not a role, is what is held). */
      const asked = await askTheServerAsThePage(visit.page, '/api/me')

      expect(asked.status, 'the cookie the browser holds is not a session').toBe(200)
      /* THE NUMBER OF THE ACCOUNT IS READ OFF THE ANSWER AND COMPARED AS A NUMBER: found as the text `"account":1` it would also
         be found in `"account":10` to `"account":19` (PR 885, review). */
      const body: unknown = JSON.parse(asked.text)
      const account: unknown = typeof body === 'object' && body !== null && 'account' in body ? body.account : undefined

      expect(account, 'the browser\'s cookie is another person\'s').toBe((await theServerSaysOf(state, role)).account)

      await signsOutThroughTheMenu(visit.page)

      expect((await visit.context.cookies()).map((one) => one.name), 'the browser kept the session after signing out').not.toContain('__Host-btl')
      await expect(visit.page.getByRole('link', { name: words('shell.signIn') }).first(), 'the screen still draws him signed in').toBeVisible()
      await expect(theAccountMenu(visit.page)).toHaveCount(0)

      expect(whatWasHeard(visit.ears.heard()), `what the page said while ${role} signed in and out`).toEqual([])

      /* LAST, because a 401 asked for from the page is written to the console, the ear read on the line above. */
      expect((await askTheServerAsThePage(visit.page, '/api/me')).status, 'the server still knows him after he signed out').toBe(401)
    } finally {
      await visit.context.close()
    }
  })
}
