import type { Location, NavigationType } from 'react-router'
import { isLocale } from '../i18n/config'
import { askTheServer } from '../pages/account/askTheServer'
import { canonicalPath } from './head'
import { seoKeyFor } from './routes'
import { howThePageWasLoaded, type APage } from './staleChunks'
import { arrival, type Opened, type VisitSource } from './whereFrom'

/**
 * TELLS THE SERVER THAT A PAGE WAS OPENED, so that visits can be counted as totals (owner, 27.12.2026).
 *
 * **What is said:** the kind of page (`seoKey`, a word of `routes.ts`), where the visit came from in one word, and the
 * mark of the Facebook post whose link was followed. Never an address, a name, a number of a member or a query.
 *
 * **What is kept, and where:** in this module, while the page is open. Nothing is written into the browser.
 *
 * **A visit is one opening of the portal.** Another page of it is another path under the language, so a filter, a
 * change of language and the same page once more are none. An address the portal replaces with another one by itself is
 * one page and not two, and the one counted is the one asked for.
 *
 * **It only listens.** The router tells of itself while a screen is still on its way, with the address before it, so
 * whoever answered it by asking it to go somewhere would be told again, and ask again, until the page fell over.
 *
 * **It is listened to from outside React** (`main.tsx`), on the router: no screen waits for it and none can be broken
 * by it. What is said goes out one after another, and whatever becomes of it is said to nobody.
 */

/** As much of the router as this needs. */
export type ARouter = {
  state: { location: Location; historyAction: `${NavigationType}` }
  subscribe: (listener: (state: ARouter['state']) => void) => () => void
}

export type ABrowser = Opened & {
  /** Whether a program drives this browser, which is how our own probes of the portal open it. */
  automated: boolean
}

/** The visit under way, as the server answered it and as far as it has gone. */
type Visit = {
  day: string
  signedIn: boolean
  source: string
  page: string
  post: string | undefined
  pages: number
  form: boolean
}

let visit: Visit | undefined

/**
 * What a registration says of the visit it is sent from, for the totals of the day; nothing where no visit is counted.
 */
export function whereThisVisitCameFrom(): { visitSource?: string; visitPost?: string } {
  if (visit === undefined) {
    return {}
  }

  return visit.post === undefined
    ? { visitSource: visit.source }
    : { visitSource: visit.source, visitPost: visit.post }
}

/** The visit the server says has begun, or nothing where it began none. */
function begunIn(body: unknown, page: string, post: string | undefined): Visit | undefined {
  const said = Object(body)
  const day: unknown = Reflect.get(said, 'day')
  const signedIn: unknown = Reflect.get(said, 'signedIn')
  const source: unknown = Reflect.get(said, 'source')

  return typeof day === 'string' && typeof signedIn === 'boolean' && typeof source === 'string'
    ? { day, signedIn, source, page, post, pages: 1, form: page === 'register' }
    : undefined
}

async function tellItBegan(page: string, came: { source: VisitSource; post?: string; again: boolean }): Promise<void> {
  const answer = await askTheServer('/api/visits', { page, ...came })

  visit = answer.got === 'done' ? begunIn(answer.body, page, came.post) : undefined
}

async function tellAnother(mine: Visit, page: string, from: string): Promise<void> {
  const form = page === 'register' && !mine.form
  const answer = await askTheServer('/api/visits', {
    page,
    from,
    begun: { day: mine.day, signedIn: mine.signedIn, source: mine.source, page: mine.page },
    second: mine.pages === 1,
    form,
  })

  if (answer.got !== 'done') {
    return
  }

  /* The day turned while the portal stood open: the server began a visit of today's. */
  const anew = begunIn(answer.body, page, undefined)

  visit = anew ?? { ...mine, pages: mine.pages + 1, form: mine.form || form }
}

/** Does it, and whatever goes wrong in it goes no further: no page of the portal is worth less than a total of them. */
function quietly(counting: () => void): void {
  try {
    counting()
  } catch {
    /* This one is not counted. */
  }
}

/**
 * Listens to the router for as long as the page is open, and **never throws**: it is started before the portal is drawn
 * and called from inside the router, so an error here would be a portal that is not drawn or a link that does not open.
 *
 * @param read    reads the browser. Handed over and not read by the caller, so that what a browser does not have, or
 *                refuses to say, is met in here.
 * @param settled when the first word may go out. Not at once: the first requests of a page are the portal's own, and
 *                the token they are answered with is the one this uses (`askTheServer.ts`).
 */
export function countVisits(router: ARouter, read: () => ABrowser, settled: Promise<unknown>): void {
  quietly(() => listen(router, read(), settled))
}

/** As much of the window as the count reads. */
export type AWindowOfAVisit = Pick<APage, 'performance'> & {
  location: { hostname: string }
  document: { referrer: string }
  navigator: { webdriver: boolean }
}

/**
 * THE COUNT JOINED TO THE BROWSER IT RUNS IN, the one call `main.tsx` makes. Here and not there, because that file is
 * outside every case: handed the wrong field, or nothing, the count would be wrong or silent and no case would know.
 * The first word goes out half a second later, because nothing about a total may stand in front of what the reader came
 * for.
 *
 * @param search the query the portal was opened with, the mark of a post still in it (`router.ts`)
 */
export function countTheVisitsOfThePortal(router: ARouter, page: AWindowOfAVisit, search: string): void {
  countVisits(
    router,
    () => ({
      search,
      host: page.location.hostname,
      referrer: page.document.referrer,
      how: howThePageWasLoaded(page),
      automated: page.navigator.webdriver,
    }),
    new Promise((settled) => setTimeout(settled, 500)),
  )
}

function listen(router: ARouter, browser: ABrowser, settled: Promise<unknown>): void {
  if (browser.automated) {
    return
  }

  const came = arrival(browser)
  let begun = false
  let last: string | undefined
  let from = ''
  /* An address with no language in it is sent on to one that has it, and it is that one which is counted. */
  let owed = true
  let saying: Promise<unknown> = settled

  const look = ({ location, historyAction }: ARouter['state']) => {
    const [, locale, ...rest] = location.pathname.split('/')

    if (!isLocale(locale)) {
      owed = true
      return
    }

    const path = canonicalPath(rest.join('/'))
    const counted = path !== last && (owed || historyAction !== 'REPLACE')

    last = path
    owed = false

    if (!counted) {
      return
    }

    const page = seoKeyFor(path) ?? 'notFound'
    const left = from
    from = page

    if (!begun) {
      begun = true
      saying = saying.then(() => tellItBegan(page, came))
      return
    }

    /* Where no visit was begun (the server counts none, or was not reached) nothing more is said. */
    saying = saying.then(() => (visit === undefined ? undefined : tellAnother(visit, page, left)))
  }

  look(router.state)
  router.subscribe((state) => quietly(() => look(state)))
}
