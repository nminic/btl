/**
 * P1, THE SMOKE: EVERY ADDRESS A VISITOR OPENS, OPENED ON THE REAL SERVER, AND THREE THINGS LISTENED FOR ON
 * EACH (ADL A33, phase 1): an error in the console, a violation of the content security policy, and an
 * answer of 500 or more, the ones after the first drawing included.
 *
 * <p>The cases are made from the router (`support/addresses.ts`), one for every address a visitor opens, and
 * the floor under that list is `support/addresses.test.ts`. They are made BEFORE the stack is up, because the
 * job lists them before it runs them, so which cases exist on a day cannot depend on the seed: the one
 * address that depends on the day, a team's, is made on the days a team may be made
 * (`A_TEAM_MAY_BE_MADE_ON`), and the case at the end holds that table, to what the server did; the one of the transfers is held by `teamEdits.e2e.ts`.
 */
import { expect, test } from '@playwright/test'
import { THE_VISITOR_OPENS, isBehindADoor, readTheRouter } from './support/addresses.ts'
import { whatWasHeard } from './support/listening.ts'
import { aVisitor, open, theAddressOf } from './support/opening.ts'
import { A_TEAM_MAY_BE_MADE_ON, THE_WINDOW_IS_OPEN_ON } from './support/seed.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { words } from './support/words.ts'

const day = theDay()
const teamMayBeMade = A_TEAM_MAY_BE_MADE_ON[day]
const windowIsOpen = THE_WINDOW_IS_OPEN_ON[day]

if (teamMayBeMade === undefined || windowIsOpen === undefined) {
  throw notMeasured(`${day} is a day of the suite and a table of the days does not say whether teams can be made on it`)
}

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

const router = readTheRouter()

/** A profile asked for by its number alone is written by the portal with the name after a dash (`pages/profileAddress.ts`); it is the same screen. */
/**
 * WHAT THE ADDRESS OF A SCREEN LOOKS LIKE, made from the router's own path and from nothing the seed made: the
 * language, then every part of the path as it is written and every `:value` as one segment. The expectation is
 * therefore not the address the case itself built, which would agree with itself whichever address it was.
 */
const theShapeOf = (path: string) =>
  new RegExp(`^/sr${path === '' ? '' : `/${path.split('/').map((part) => (part.startsWith(':') ? '[^/]+' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/')}`}$`)

const withoutHisName =(pathname: string) => pathname.replace(/(\/takmicar\/[0-9]{6})-[^/]*/, '$1')

for (const path of router.all.filter((one) => THE_VISITOR_OPENS.includes(one))) {
  if (path === 'tim/:slug' && !teamMayBeMade) {
    continue
  }

  test(`a visitor opens /sr/${path} and the page says nothing wrong`, async ({ browser }) => {
    const visit = await aVisitor(browser, state)

    try {
      const asked = theAddressOf(path, state)

      await open(visit, asked)

      /* THE SCREEN OF THE ADDRESS, and not the one the portal sends a visitor to when it has none: a page that
         has been taken somewhere else says nothing wrong about the address it was asked for. */
      expect(withoutHisName(new URL(visit.page.url()).pathname), `where the visitor ended after asking for ${asked}`).toMatch(
        theShapeOf(path),
      )
      expect(whatWasHeard(visit.ears.heard()), `what the page at /sr/${path} said`).toEqual([])
    } finally {
      await visit.context.close()
    }
  })
}

/**
 * THE OTHER HALF OF THE LIST: EVERY ADDRESS SAID TO BE BEHIND A DOOR, OPENED AS A VISITOR, SHUTS HIM OUT
 * (PENDING, PR 884, medium: `lige` moved into `THE_BEHIND_A_DOOR` dropped out of the smoke above and nothing noticed,
 * because the floor under the two lists holds that every address is on one of them and not that it is on the RIGHT one).
 * The administration is the business of `doors.e2e.ts`; what is behind a door here is the account menu and the screens
 * that ask who is reading. A parameter that only names a thing the visitor is not to see (`:id` of a message) is any
 * number: the door is shut before the thing is looked up.
 */
for (const path of router.all.filter((one) => isBehindADoor(one, router) && one !== 'administracija' && !one.startsWith('administracija/'))) {
  if (path === 'tim/:slug/izmena' && !teamMayBeMade) {
    continue
  }

  test(`a visitor who opens /sr/${path} is shut out of it`, async ({ browser }) => {
    const visit = await aVisitor(browser, state)

    try {
      const asked = theAddressOf(path.replace(':id', '1'), state)

      await open(visit, asked)

      /* TWO WAYS TO BE SHUT OUT, both measured on the server (08.12.2026): the visitor is sent to another address, or he
         stays on the address and the screen says that it needs a sign in (`signIn.needed`, the door of the account
         screens). What he is never shown is the screen itself. */
      if (new URL(visit.page.url()).pathname === new URL(asked).pathname) {
        await expect(visit.page.locator('h1').first(), `a visitor opened ${path}, which is behind a door, and is shown a screen that is not the door`).toHaveText(words('signIn.needed'))
      }
    } finally {
      await visit.context.close()
    }
  })
}

test('the teams agree with the day: made where a team may be made, refused for that reason where not', async ({ request }) => {
  const teams: unknown = await (await request.get(`${state.portal}/api/teams`)).json()
  const listed = Array.isArray(teams) ? teams : []

  if (teamMayBeMade) {
    expect(state.refused.team, 'a team may be made on this day and the route refused the team').toBeUndefined()
    expect(state.facts.team?.slug, 'a team may be made on this day and the seed made no team').toBeTruthy()
    expect(JSON.stringify(listed), 'the team the seed made is not in the list of teams').toContain(state.facts.team?.slug ?? '-')
  } else {
    expect(state.facts.team, 'no team may be made on this day and the seed made a team').toBeUndefined()
    /* THE REASON IS READ OUT OF THE BODY THE SERVER ANSWERED THE SEED'S REQUEST WITH, so it is there only if the request was sent
       and refused for that reason, and the empty list below is the list of a window that was shut and not of a seed that never
       asked (`support/seed.ts`). */
    const said: unknown = JSON.parse(state.refused.team ?? 'null')

    expect(typeof said === 'object' && said !== null && 'reason' in said ? said.reason : undefined, 'no team may be made and the route did not say so').toBe('theWindowIsShut')
    expect(listed, 'no team may be made and there is a team in the list').toEqual([])
  }
})
