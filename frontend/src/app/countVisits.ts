import type { Location, NavigationType, To } from 'react-router'
import { isLocale } from '../i18n/config'
import { askTheServer } from '../pages/account/askTheServer'
import { canonicalPath } from './head'
import { seoKeyFor } from './routes'
import { arrival, withoutTheMark, type Opened, type VisitSource } from './whereFrom'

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
 * **It is listened to from outside React** (`main.tsx`), on the router: no screen waits for it and none can be broken
 * by it. What is said goes out one after another, and whatever becomes of it is said to nobody.
 */

/** As much of the router as this needs. */
export type ARouter = {
  state: { location: Location; historyAction: `${NavigationType}` }
  subscribe: (listener: (state: ARouter['state']) => void) => () => void
  navigate: (to: To, how: { replace: true; preventScrollReset: true; state: unknown }) => Promise<void> | void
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

/**
 * Listens to the router for as long as the page is open.
 *
 * @param settled when the first word may go out. Not at once: the first requests of a page are the portal's own, and
 *                the token they are answered with is the one this uses (`askTheServer.ts`).
 */
export function countVisits(router: ARouter, browser: ABrowser, settled: Promise<unknown>): void {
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

    /* After the lines above, because the router tells of this at once and it is the same page. */
    const clean = withoutTheMark(location.search)

    if (clean !== null) {
      void router.navigate(
        { pathname: location.pathname, search: clean, hash: location.hash },
        { replace: true, preventScrollReset: true, state: location.state },
      )
    }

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
  router.subscribe(look)
}
