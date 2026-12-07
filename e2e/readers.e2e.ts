/**
 * N9, N10 AND N11: WHAT THE SCREEN DOES WITH WHO IS READING, MEASURED AGAINST WHAT THE SERVER SAYS OF HIM.
 *
 * <ul>
 *   <li><b>N9, one tab and two people.</b> The portal keeps the answers of the server for a whole visit, and
 *       signing in and out happen in place, with nothing reloaded. Two faults of that shape were written down
 *       and are fixed in the code (`session/theCachesFollowTheReader.ts`, PENDING 28771 and PR 473), so these
 *       cases hold the CORRECT behaviour: the competitors are asked for again for the next reader, and the team
 *       of a member who hides his profile is the same team after a sign-in in place as after a load. The second
 *       half needs a team, which exists only on the days the window of transfers is open
 *       (`THE_WINDOW_IS_OPEN_ON`): on the days it is shut it is NOT measured, and that is a written boundary. The queue
 *       of the administration (`GET /api/verification`) being asked for again for the next person is NOT measured
 *       by any case here, and the note under the first case says why.</li>
 *   <li><b>N10, the session gone in the middle of a form.</b> The cookie is taken out of the browser
 *       while the form is filled, so no time has to pass. NOTHING RECORDS WHAT THE SCREEN SHOULD SAY then
 *       (the sentence that is drawn today is the one for a busy server, `server.wrong`), so the case holds only
 *       what cannot be argued with: a warning is drawn and it is not the one for success, nothing is claimed as
 *       saved, what was typed is still in the form, nothing answers 500 or more, and the console says exactly one
 *       line, for exactly that one 401. The ears are NOT given an exception for it: this case says what it expects.</li>
 *   <li><b>N11, the menu of four readers.</b> What `GET /api/me` says of each person tells which reader the
 *       portal draws (no `member` at all: an account; a `member` with no number: somebody who has not paid; one
 *       whose season is not running: lapsed; the rest: standing), and the menu must be the one
 *       `accountMenuFor` of `routes.ts` itself works out for that reader. Where each reader lands at a screen
 *       that is not open to him is held only where a decision is written (PDL 22.10.2026 and 07.11.2026).</li>
 * </ul>
 */
import { expect, test, type Page } from '@playwright/test'
import { readTheRouter } from './support/addresses.ts'
import { whatWasHeard } from './support/listening.ts'
import { aVisitor, open, untilItStopsTalking, type Visit } from './support/opening.ts'
import { Person } from './support/portal.ts'
import { THE_WINDOW_IS_OPEN_ON } from './support/seed.ts'
import { signsOutThroughTheMenu, theAccountMenu, theFormSignsIn, theServerSaysOf } from './support/signingIn.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { words } from './support/words.ts'

const day = theDay()
const windowIsOpen = THE_WINDOW_IS_OPEN_ON[day] === true

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

function emailOf(role: string): string {
  const person = state.people[role]

  if (person === undefined) {
    throw notMeasured(`the seed made no ${role} on ${state.day}: ${JSON.stringify(state.refused)}`)
  }

  return person.email
}

/** Counts the requests the page makes to one path, and the status of each answer. */
function watching(page: Page, pathname: string) {
  const seen: { status: number | null }[] = []

  page.on('response', (answer) => {
    if (new URL(answer.url()).pathname === pathname && answer.request().method() === 'GET') {
      seen.push({ status: answer.status() })
    }
  })

  return seen
}

test('N9: the tab that was a visitor and became a member, and then nobody again, asks the server for the competitors each time it changes', async ({ browser }) => {
  const visit = await aVisitor(browser, state)

  try {
    const asked = watching(visit.page, '/api/competitors')

    await open(visit, `${state.portal}/sr/takmicari`)

    const asVisitor = asked.length

    if (asVisitor === 0) {
      throw notMeasured('the screen of the competitors did not ask for the competitors, so there is nothing for the next reader to be answered from')
    }

    /* A MEMBER SIGNS IN, IN PLACE: the page is not loaded again, and what the tab holds is what a visitor was answered. */
    await theFormSignsIn(visit, state, emailOf('standing'), state.password, true)
    await goWithoutALoad(visit, '/sr/top-liste')

    const asMember = asked.length

    /* WHAT THIS LEG MEASURES IS THAT THE COMPETITORS WERE ASKED FOR AGAIN AFTER THE SIGN-IN, and not that the tab dropped what
       a visitor was answered: measured on 07.12.2026, taking `competitors` out of the list the tab drops on a change of
       reader, and dropping nothing at all, did NOT fail this leg, because something else on the screen asks again after a
       sign-in. The guard of the drop is the sign-out leg below, which fails on both. */
    expect(asMember, 'the competitors were not asked for again after the sign-in in place').toBeGreaterThan(asVisitor)
    expect(asked.at(-1)?.status).toBe(200)

    /* AND HE SIGNS OUT, IN PLACE: the next screen is read by nobody. */
    await signsOutThroughTheMenu(visit.page)
    await goWithoutALoad(visit, '/sr/takmicari')

    expect(asked.length, 'the competitors a member was answered were kept in the tab and drawn to a visitor').toBeGreaterThan(asMember)
    expect(whatWasHeard(visit.ears.heard()), 'what the page said while one person came and went').toEqual([])
  } finally {
    await visit.context.close()
  }
})

/*
 * N9 AND THE QUEUE OF THE ADMINISTRATION (PENDING 28771, `GET /api/verification`) IS NOT MEASURED, and that is a
 * boundary written here rather than a case that reads green: the only readers whose header asks for it are
 * staff, the stack has ONE superadmin (the address is in the settings of the backend) and a moderator the
 * seed makes holds no rights in the portal (`roles/context.ts`, „A REAL SESSION LEAVES THIS NULL”), so he is
 * never asked for it either. Two different readers who both ask do not exist on this stack.
 */

/**
 * Goes to an address by the history the router listens to, so the page is not loaded again, and waits for it to stop talking.
 *
 * <p><b>It waits for what only the NEW screen has, which is its heading</b>: the heading of the screen that was there is
 * in the document at the moment of the click, so waiting for `h1` to be attached was satisfied at once and what was left
 * was a pause of a second and a half, which a slow runner lost (PR 885, review). The heading is compared with the one
 * the old screen had, so the screens of one case must not share a heading, and they do not.
 */
async function goWithoutALoad(visit: Visit, to: string): Promise<void> {
  const before = await visit.page.locator('h1').first().innerText()

  await visit.page.evaluate((address) => {
    window.history.pushState({}, '', address)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, to)
  await visit.page.waitForFunction((was) => (document.querySelector('h1')?.textContent ?? '').trim() !== was.trim(), before, { timeout: 30_000 })
  await untilItStopsTalking(visit)
}

if (windowIsOpen) {
  test('N9: a member who hides his profile is in his team after he signs in without the page being loaded again, exactly as after a load', async ({ browser }) => {
    const slug = state.facts.team?.slug
    const standing = state.roles.standing

    if (slug === undefined || standing === undefined) {
      throw notMeasured(`no team or no standing member on ${state.day}: ${JSON.stringify(state.refused)}`)
    }

    const him = Person.fromTheSessionIn(state.backend, standing)
    const hid = await him.send('PUT', '/api/me', { profileHidden: true })

    try {
      expect(hid.status, `hiding the profile of the member: ${hid.text.slice(0, 200)}`).toBe(200)

      const visit = await aVisitor(browser, state)

      try {
        /* NOBODY IS SIGNED IN, and the front of the competitors is read as a visitor is answered. */
        await open(visit, `${state.portal}/sr/takmicari`)
        await theFormSignsIn(visit, state, emailOf('standing'), state.password, true)

        /* THE TEAM IS OPENED WITHOUT A LOAD. */
        await goWithoutALoad(visit, `/sr/tim/${slug}`)

        const inPlace = await visit.page.locator('main').innerText()

        visit.ears.aLoadingBegins()
        await visit.page.reload()
        await visit.page.locator('h1').first().waitFor({ state: 'attached', timeout: 30_000 })
        await untilItStopsTalking(visit)

        const afterALoad = await visit.page.locator('main').innerText()

        /* THE TEAM HAS ONE MEMBER, the organizer the seed made it with, and the page counts him in its head
           („1 član"): a page after a load that counts nobody is a page there is nothing to compare against. */
        expect(afterALoad, 'the team page after a load does not count the one member it was made with').toMatch(/\b1 član\b/)
        expect(inPlace, 'the team a hidden member signed in to, without a load, is not the team after a load').toBe(afterALoad)
        expect(whatWasHeard(visit.ears.heard())).toEqual([])
      } finally {
        await visit.context.close()
      }
    } finally {
      await him.send('PUT', '/api/me', { profileHidden: false })
    }
  })
}

test('N10: the session is gone in the middle of a form: a warning that is not success, nothing saved, what was typed still there, one 401 in the console and nothing else', async ({ browser }) => {
  const visit = await aVisitor(browser, state, 'standing')
  const typed = `E2e-${Date.now()}-new-password`

  try {
    await open(visit, `${state.portal}/sr/podesavanja`)

    const page = visit.page

    await page.getByLabel(words('account.oldPassword'), { exact: true }).fill(state.password)
    await page.getByLabel(words('account.newPassword'), { exact: true }).fill(typed)
    await page.getByLabel(words('account.repeatPassword'), { exact: true }).fill(typed)

    /* THE SESSION GOES: the cookie is taken out of the browser and the token for writes stays, so what the
       server answers is a 401 for nobody being signed in and not a 403 for a token that is missing. */
    await visit.context.clearCookies({ name: '__Host-btl' })

    const [answered] = await Promise.all([
      page.waitForResponse((one) => new URL(one.url()).pathname === '/api/me/password' && one.request().method() === 'PUT'),
      page.getByRole('button', { name: words('account.passwordSubmit') }).click(),
    ])

    expect(answered.status(), 'what the server answered to a write with no session').toBe(401)

    await expect(page.getByRole('alert'), 'no warning was drawn').toBeVisible()
    await expect(page.getByText(words('account.passwordDone')), 'the screen says the password was changed').toHaveCount(0)
    await expect(page.getByLabel(words('account.newPassword'), { exact: true }), 'what was typed is gone').toHaveValue(typed)
    await expect(page.getByLabel(words('account.repeatPassword'), { exact: true })).toHaveValue(typed)
    await untilItStopsTalking(visit)

    const heard = visit.ears.heard()

    expect(heard.server, 'something answered 500 or more').toEqual([])
    expect(heard.failed).toEqual([])
    expect(heard.csp).toEqual([])
    expect(heard.console, 'the console said something other than the one 401 of this write').toHaveLength(1)
    expect(heard.console.join('\n')).toContain('401')
    expect(heard.console.join('\n')).toContain('/api/me/password')

    /* AND NOTHING WAS CHANGED ON THE SERVER: the password the member had still opens his account. */
    const signed = await new Person(state.backend).send('POST', '/api/sign-in', { email: emailOf('standing'), password: state.password })

    expect(signed.status, 'the old password no longer signs him in').toBe(204)
  } finally {
    await visit.context.close()
  }
})

/**
 * Which reader the menu is drawn for, from what the server says of the person: the member number and whether the fee
 * stands. The role is read in one place only, because the answer of `GET /api/me` does not tell an account that has
 * no profile (a moderator the seed makes) from a member who has not paid, and the portal draws them differently.
 */
async function theReaderOf(role: string): Promise<'neverPaid' | 'lapsed' | 'standing' | 'account'> {
  const said = await theServerSaysOf(state, role)

  if (said.memberNumber === null) {
    return role === 'moderator' ? 'account' : 'neverPaid'
  }

  return said.active === false ? 'lapsed' : 'standing'
}

const THE_READERS = ['neverPaid', 'lapsed', 'standing', 'moderator']

for (const role of THE_READERS) {
  test(`N11: the menu of ${role} is the one accountMenuFor draws for the reader the server says he is`, async ({ browser }) => {
    const reader = await theReaderOf(role)
    const visit = await aVisitor(browser, state, role)

    try {
      await open(visit, `${state.portal}/sr`)
      await theAccountMenu(visit.page).click()

      const drawn = (await visit.page.locator('.account__link').allTextContents()).map((one) => one.trim())
      const expected = readTheRouter()
        .menuFor(reader)
        .map((one) => (one.unfinishedLabelKey === undefined ? [words(one.labelKey)] : [words(one.labelKey), words(one.unfinishedLabelKey)]))

      expect(drawn, `the entries of the menu of ${reader}, with the sign-out button last`).toHaveLength(expected.length + 1)
      expected.forEach((names, at) => expect(names, `the ${at + 1}th entry of the menu of ${reader}`).toContain(drawn[at]))
      expect(drawn.at(-1)).toBe(words('myProfile.signOut'))

      expect(whatWasHeard(visit.ears.heard())).toEqual([])
    } finally {
      await visit.context.close()
    }
  })
}

/** Where a screen of a member that is not open to the reader sends him, as it is written down. */
const WHERE_A_READER_ENDS: { role: string; asks: string; ends: string; decision: string }[] = [
  { role: 'neverPaid', asks: 'moji-rezultati', ends: 'moja-clanarina', decision: 'PDL 22.10.2026, „Direktna adresa strane koja mu nije otvorena preusmerava na Članarinu”' },
  { role: 'lapsed', asks: 'moji-podaci', ends: 'moja-clanarina', decision: 'PDL 07.11.2026, „adresa ga šalje na „Moja članarina”' },
  { role: 'standing', asks: 'moji-podaci', ends: 'moji-podaci', decision: 'a member whose fee stands opens his own data' },
]

for (const one of WHERE_A_READER_ENDS) {
  test(`N11: ${one.role} asks for /sr/${one.asks} and ends on /sr/${one.ends} (${one.decision})`, async ({ browser }) => {
    const visit = await aVisitor(browser, state, one.role)

    try {
      await open(visit, `${state.portal}/sr/${one.asks}`)
      expect(new URL(visit.page.url()).pathname).toBe(`/sr/${one.ends}`)
      expect(whatWasHeard(visit.ears.heard())).toEqual([])
    } finally {
      await visit.context.close()
    }
  })
}

test('N11: where an account with no profile ends at /sr/moji-podaci is measured and told, not held (no decision of the owner says where)', async ({ browser }, info) => {
  const visit = await aVisitor(browser, state, 'moderator')

  try {
    await open(visit, `${state.portal}/sr/moji-podaci`)
    info.annotations.push({ type: 'observed', description: `an account with no profile asks for /sr/moji-podaci and ends on ${new URL(visit.page.url()).pathname}` })
  } finally {
    await visit.context.close()
  }
})
