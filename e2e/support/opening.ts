/**
 * OPENING AN ADDRESS THE WAY A VISITOR DOES, WITH THE EARS ON, AND WAITING UNTIL THE PAGE HAS STOPPED TALKING.
 *
 * <p>A page is not drawn when `goto` returns: the screens are loaded the first time they are opened and read
 * their records afterwards. So the case waits for what only this screen has (its heading), then for the
 * requests to stop: two readings of the count, a moment apart, that are the same. A fault that comes after
 * the first drawing is therefore inside the window the ears are listening in, and the ears are not taken off
 * after it either (`listening.ts`).
 */
import type { Browser, BrowserContext, Page } from '@playwright/test'
import { A_VERSION } from './addresses.ts'
import { listen, type Ears } from './listening.ts'
import { notMeasured, type State } from './stack.ts'
import type { Facts } from './seed.ts'

export type Visit = { context: BrowserContext; page: Page; ears: Ears }

/**
 * A visitor with nothing signed in, or with the session of one of the people the seed made when a role is
 * named, in a browser whose day is the day of the run.
 */
export async function aVisitor(browser: Browser, state: State, role?: string): Promise<Visit> {
  const session = role === undefined ? undefined : state.roles[role]

  if (role !== undefined && session === undefined) {
    throw notMeasured(`the seed made no ${role} on ${state.day}: ${JSON.stringify(state.refused)}`)
  }

  return aVisitorWith(browser, state, session)
}

/** A visitor with the session a file holds (a member a case made for itself), or nothing signed in. */
export async function aVisitorWith(browser: Browser, state: State, session: string | undefined): Promise<Visit> {
  const context = await browser.newContext(session === undefined ? {} : { storageState: session })
  const ears = await listen(context)
  const page = await context.newPage()

  await page.clock.setFixedTime(new Date(`${state.day}T12:00:00Z`))

  return { context, page, ears }
}

const A_MOMENT = 400

/** Waits until the page has asked for nothing for a moment, twice in a row. */
export async function untilItStopsTalking(visit: Visit): Promise<void> {
  let before = -1
  let still = 0

  for (let tries = 0; tries < 40 && still < 2; tries += 1) {
    await visit.page.waitForTimeout(A_MOMENT)

    const now = visit.ears.requestsSoFar()

    still = now === before ? still + 1 : 0
    before = now
  }

  if (still < 2) {
    throw notMeasured(`the page at ${visit.page.url()} kept asking the server for sixteen seconds`)
  }
}

/** Opens an address and waits for its heading and for the page to stop talking. */
export async function open(visit: Visit, address: string): Promise<void> {
  visit.ears.aLoadingBegins()
  await visit.page.goto(address)
  await visit.page.locator('h1').first().waitFor({ state: 'attached', timeout: 30_000 })
  await untilItStopsTalking(visit)
}

/** The address of a public screen for this run, the language first: the front page is the language alone. */
export function theAddressOf(path: string, state: State): string {
  const facts: Facts = state.facts

  const filled = path
    .split('/')
    .map((part, _at, parts) => {
      if (!part.startsWith(':')) {
        return part
      }

      const first = parts[0]
      const value =
        part === ':memberNumber'
          ? facts.standing?.memberNumber
          : part === ':date'
            ? facts.event?.date
            : part === ':code'
              ? 'e2ecode'
              : first === 'kalendar'
                ? facts.event?.slug
                : first === 'tim'
                  ? facts.team?.slug
                  : first === 'liga'
                    ? facts.league?.slug
                    : first === 'ranije-verzije'
                      ? A_VERSION[part]
                      : undefined

      if (value === undefined) {
        throw notMeasured(`${path} asks for ${part}, which the seed did not make on ${state.day} (${JSON.stringify(state.refused)})`)
      }

      return value
    })
    .join('/')

  return `${state.portal}/sr${filled === '' ? '' : `/${filled}`}`
}
