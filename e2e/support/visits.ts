/**
 * THE BROWSERS OF ONE CASE OF THE LEAGUE, each a person with a session of his own, and what they say.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { whatWasHeard } from './listening.ts'
import type { Visit } from './opening.ts'
import { literally, theRowWith } from './reading.ts'
import { words } from './words.ts'

/** Runs `body` with each visit, and closes every one of them however it ends. */
export async function withVisits(visits: Visit[], body: () => Promise<void>): Promise<void> {
  try {
    await body()
  } finally {
    for (const one of visits) {
      await one.context.close()
    }
  }
}

/**
 * PRESSES WHAT A CASE NEEDS TO BE THERE, once an assertion has said it is: a control a fault took off the screen fails
 * the case with the name of the control in a quarter of a minute, and never as a case that ran out of time
 * (btl/CLAUDE.md, odeljak 25: a case that ends on its clock measured nothing).
 */
export async function press(control: Locator): Promise<void> {
  await expect(control).toBeVisible({ timeout: 15_000 })
  await control.click()
}

/** Waits for what only the next screen has, by an assertion and with a wait shorter than the case's own. */
export const shown = (what: Locator, why?: string) => expect(what, why).toBeVisible({ timeout: 30_000 })

/** What the page said that it should not have (`listening.ts`), which every visit of these cases expects to be nothing. */
export const quiet = (visit: Visit, what: string) => expect(whatWasHeard(visit.ears.heard()), `what the page said while ${what}`).toEqual([])

/** The table of races on the page of an event, and the row of one race in it. */
export const theRacesOfTheEvent = (page: Page) => page.getByRole('table', { name: words('event.races'), exact: true })

/** The link „Unesi rezultat" on the row of a race of the page of an event, which is the one way to the form of that race. */
export const theWayToEnter = (page: Page, race: string) =>
  theRowWith(theRacesOfTheEvent(page), race).getByRole('link', { name: new RegExp(`^${literally(words('event.enterResult'))}`) })

/** The queue of results as the moderator is shown it. */
export const theQueueOfResults = (page: Page) => page.getByRole('table', { name: words('review.waiting'), exact: true })

/** The table of the races of a member on his profile. */
export const theRacesOnTheProfile = (page: Page) => page.getByRole('table', { name: words('profile.racesHeading'), exact: true })

/** The table of the members' results on the page of an event. */
export const theResultsOfTheEvent = (page: Page) => page.getByRole('table', { name: words('event.results'), exact: true })
