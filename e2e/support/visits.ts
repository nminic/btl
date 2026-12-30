/**
 * THE BROWSERS OF ONE CASE OF THE LEAGUE, each a person with a session of his own, and what they say.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { whatWasHeard } from './listening.ts'
import type { Visit } from './opening.ts'
import { literally, theCellUnder, theRowWith } from './reading.ts'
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

/** The box of the link of a result, which stands closed until its button under „Dokaz" is pressed (`ProofFields.tsx`). */
export async function theLink(page: Page): Promise<Locator> {
  await press(page.getByRole('button', { name: words('form.proof.link'), exact: true }))

  return page.getByLabel(new RegExp(`^${literally(words('newResult.link'))}`))
}

/** Waits for what only the next screen has, by an assertion and with a wait shorter than the case's own. */
export const shown = (what: Locator, why?: string) => expect(what, why).toBeVisible({ timeout: 30_000 })

/** What the page said that it should not have (`listening.ts`), which every visit of these cases expects to be nothing. */
export const quiet = (visit: Visit, what: string) => expect(whatWasHeard(visit.ears.heard()), `what the page said while ${what}`).toEqual([])

/** The lane of a race on the page of an event still ahead: its name, its climb and its fall, and its length at the end. */
export const theLaneOf = (page: Page, race: string) =>
  page.getByRole('region', { name: words('event.lanes.atTheStart'), exact: true }).getByRole('listitem').filter({ hasText: race })

/**
 * GOES FROM THE PAGE OF AN EVENT TO THE FORM FOR A RESULT ON ONE OF ITS RACES. On the lane of the race the way carries the
 * name of the race. Where somebody has a result already there are no lanes, and one button opens the list of the races,
 * or leads straight to the form where the event had one race.
 */
export async function entersOn(page: Page, race: string): Promise<void> {
  const main = page.getByRole('main')
  const named = main.getByRole('link', { name: new RegExp(`^${literally(words('event.enterResultNamed', { race }))}`) })
  const list = main.getByRole('button', { name: words('event.enterResult'), exact: true })
  const straight = main.getByRole('link', { name: words('event.enterResult'), exact: true })

  await expect(named.or(list).or(straight).first(), 'the page of the event has no way to a result').toBeVisible({ timeout: 15_000 })

  if ((await named.count()) > 0) {
    return press(named)
  }

  if ((await list.count()) > 0) {
    await press(list)

    return press(named)
  }

  return press(straight)
}

/** The table of the races of a member on his profile. */
export const theRacesOnTheProfile = (page: Page) => page.getByRole('table', { name: words('profile.racesHeading'), exact: true })

/** The table of the members' results on the page of an event. */
export const theResultsOfTheEvent = (page: Page) => page.getByRole('table', { name: words('event.results'), exact: true })

/** The only result of an event that has been run, which has a box of its own under the name of its member and no table. */
const theOnlyRunOf = (page: Page, name: string) => page.getByRole('region', { name, exact: true })

/** The runs of a member on the page of an event: his rows of the table, or the box of the only run. */
export const theRunsOf = (page: Page, name: string) => theRowWith(theResultsOfTheEvent(page), name).or(theOnlyRunOf(page, name))

/** Says that the page of an event holds one run of a member, on that race and with that many points. */
export async function hisRunIs(page: Page, name: string, race: string, points: string, why: string): Promise<void> {
  await expect(theRunsOf(page, name), 'the page of the event does not hold one run of his').toHaveCount(1)

  if ((await theOnlyRunOf(page, name).count()) > 0) {
    await expect(theOnlyRunOf(page, name), 'the page of the event puts his run on another race').toContainText(race)
    /* The figures of the blue row count up to what they are, so the last one is waited for. */
    await expect(theOnlyRunOf(page, name), why).toContainText(new RegExp(`(^|[^\\d.,])${literally(points)}[^\\d]`))

    return
  }

  const results = theResultsOfTheEvent(page)

  expect(await theCellUnder(results, theRowWith(results, name), words('profile.columns.points')), why).toBe(points)
  expect(await theCellUnder(results, theRowWith(results, name), words('profile.columns.race')), 'the page of the event puts his run on another race').toBe(race)
}
