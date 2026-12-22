import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { loadTheDevControlsBeforeDrawing } from '../app/devControls'
import { routesWithTheWindow } from './theWindowOfModeration'
import { ClockProvider } from '../clock/ClockProvider'
import type { Moderator } from '../data/types'
import { DEFAULT_LOCALE, type Locale } from '../i18n/config'
import { I18nProvider } from '../i18n/I18nProvider'
import { RIGHTS } from '../pages/admin/rights'
import { RoleProvider } from '../roles/RoleProvider'
import type { Role } from '../roles/context'
import { SessionProvider } from '../session/SessionProvider'
import { theCookieNames } from './setup'
import { useTheServersSession } from '../session/useTheServersSession'

/* THE TWO DEVELOPMENT CONTROLS, LOADED BEFORE ANY CASE DRAWS THE PORTAL, as `main.tsx` loads them before
   the portal is drawn (`app/devControls.ts`). Awaited here, at the top of a module of the suite, where no
   bundler cuts anything into pieces; the portal itself must not do this (same file). A case that mocks
   `dev/tools` gets what its mock says: nothing in a production build, the console in a refused one. */
await loadTheDevControlsBeforeDrawing()

/**
 * A moderator holding exactly the rights given, for the tests that care which.
 *
 * Not one of the four in the data file: those are what the matrix is drawn from
 * and a test that changed one of them would change what the matrix screen shows.
 */
export function moderatorWith(rights: string[]): Moderator {
  return {
    id: 1,
    firstName: 'Probni',
    lastName: 'Moderator',
    email: 'probni@primer.rs',
    rights,
  }
}

/**
 * Who a test gets when it asks for the role of a moderator and names nobody.
 *
 * Somebody holding every right there is, which is what "moderator" meant on
 * every screen before the matrix was enforced. Tests about a screen doing its
 * work therefore go on asking for the role and get an unrestricted one; a test
 * about what a limited moderator runs into names the rights it means.
 */
const ANY_MODERATOR = moderatorWith(RIGHTS.map((right) => right.key))

/**
 * Mounts the real route table at a real address, in a memory router.
 *
 * The router comes back with the render result, and any test that says something
 * about the address has to read it there. `window.location` is the wrong place
 * to look: a memory router never writes to it, so `expect(window.location.search)
 * .toBe('')` passes whatever the screen does, and one such assertion had been
 * sitting in the profile tests proving nothing.
 */
export function renderAt(
  path: string,
  role: Role = 'visitor',
  memberNumber: string | null = null,
  moderator: Moderator = ANY_MODERATOR,
  /** The day the portal is read as, for the screens that change with it. Left
   *  alone, a test runs on the real one, exactly as the portal does. */
  today: string | null = null,
  /**
   * Something drawn beside the portal, inside the same session.
   *
   * For what the session holds and no screen shows. The queues used to draw a
   * table of what had been decided, and tests read the decision off it; the
   * table is gone (owner, 06.08.2026), because what is settled is not work
   * standing before a moderator. What was decided is still the thing to hold, so
   * it is read where it lives rather than where it used to be drawn.
   */
  probe: ReactNode = null,
) {
  /* **AND THE COOKIE NAMES THE SAME PERSON THE SWITCH DOES**, since 21.09.2026. One
     answer on the portal is about the caller rather than about a resource: `GET /api/me`,
     which is where a member is told how his own membership is held (`session/context.ts`).
     Set here rather than in each case, so that a case reads as it always did; a case that
     means to measure a different answer puts its own server in front
     (`test/serverAnswers.ts`). Nothing where a case renders as nobody. */
  theCookieNames(
    memberNumber === null
      ? null
      : role === 'moderator'
        ? { role, memberNumber, rights: moderator.rights }
        : { role, memberNumber },
  )

  const router = createMemoryRouter(routesWithTheWindow, { initialEntries: [path] })

  return {
    ...render(
      <ClockProvider simulatedDay={today}>
        <RoleProvider initialRole={role} initialModerator={role === 'moderator' ? moderator : null}>
          <SessionProvider initialMemberNumber={memberNumber}>
            <RouterProvider router={router} />
            {probe}
          </SessionProvider>
        </RoleProvider>
      </ClockProvider>,
    ),
    router,
  }
}

/**
 * Waits until the front page is what is on screen.
 *
 * Where a closed door and an address the portal does not have both end up
 * (owner, 30.07.2026). Its own heading is the thing to look for: it is the only
 * level one heading on the portal that carries the name of the league, and it is
 * there precisely so the page has a name at all.
 */
export async function expectFrontPage(): Promise<void> {
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Balkanska trkačka liga' }),
  ).toBeInTheDocument()
}

/** For components that need translations but no routing. */
export function renderWithI18n(ui: ReactNode, locale: Locale = DEFAULT_LOCALE) {
  return render(
    <ClockProvider>
      <I18nProvider locale={locale}>{ui}</I18nProvider>
    </ClockProvider>,
  )
}

/**
 * THE QUESTION THE SHELL ASKS ABOVE EVERY SCREEN, for a case that mounts one directly.
 *
 * `GET /api/me` is asked once a visit from `app/Shell.tsx`, so a screen rendered at an
 * address gets it for nothing (`renderAt`). A case that mounts a component on its own
 * is not inside the shell and never asks, and since 21.09.2026 one screen needs the
 * answer: how a member's own fee is held reaches him through that route and no other
 * (`session/context.ts`).
 *
 * Put beside the screen rather than around it, the same way every other probe in these
 * tests is: it draws nothing, and what it changes it changes through the session both
 * of them are inside.
 */
export function AsksTheServerWhoIAm() {
  useTheServersSession()

  return null
}
