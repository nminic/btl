import { act } from '@testing-library/react'
import type { RouteObject } from 'react-router'
import { routeObjects } from '../app/routeObjects'
import { ModerationWindow } from '../pages/admin/RosterWindows'

/**
 * WHERE THE CASES OF THE CARDS OF A RACING PROFILE DRAW THE WINDOW THEY ARE DECIDED IN.
 *
 * <p>Since phase 5d the cards of a racing profile are decided in the window of moderation over the table „Takmičari”
 * and nowhere else. The cases about the cards draw that same window (`ModerationWindow`), over every card that waits
 * and not over one member's: what the window keeps to one member is held by the screen's own cases
 * (`rosterScreen.test.tsx`, „the window of moderation”). The address is the tests' own and the portal has none like it.
 */
export const THE_WINDOW = 'test/moderacija-profila'

export const routesWithTheWindow: RouteObject[] = routeObjects.map((route) =>
  route.path === '/:locale' && !route.index
    ? {
        ...route,
        children: [
          ...(route.children ?? []),
          { path: THE_WINDOW, element: <ModerationWindow title="Moderacija profila" onClose={() => undefined} /> },
        ],
      }
    : route,
)

/**
 * THE WINDOW HEARS NO LETTER BEFORE THE SECOND FRAME AFTER A CARD APPEARS (`useTheLettersOfAQueue`, owner, 21.12.2026,
 * PDL „Događaji faza 2 (radna lista)”, (g)), so a case that presses one waits for those two frames first.
 */
export async function theWindowHearsLetters(): Promise<void> {
  await act(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            done()
          })
        })
      }),
  )
}
