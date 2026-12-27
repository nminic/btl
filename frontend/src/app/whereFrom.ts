/**
 * WHERE A VISIT CAME FROM, in one word (`VisitSource.java` holds the same five).
 *
 * Read in the browser, so that the address of the page the reader came from is never sent: the server is told
 * „facebook" and not which page of it.
 */

export type VisitSource = 'direct' | 'facebook' | 'search' | 'site' | 'reopened'

/** What the browser knows of how this page came to be open. */
export type Opened = {
  /** The query of the address it was opened at. */
  search: string
  /** The host of the portal itself. */
  host: string
  /** The page the reader came from, where the browser says. */
  referrer: string
  /** How it was loaded, in the browser's word: `navigate`, `reload`, `back_forward`, or nothing. */
  how: string | undefined
}

export type Arrival = {
  source: VisitSource
  /** The mark of the Facebook post whose link was followed. */
  post?: string
  /** The page that was already open, read once more. */
  again: boolean
}

/** The mark a link in a Facebook post carries: `?fb=270314`, the day of the post, and a letter for another one that day. */
const THE_MARK = /[?&]fb=([0-9]{6}[a-z]?)(?=&|$)/

const FACEBOOK = /(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$|^com\.facebook\./

const SEARCH =
  /^(www\.)?google(\.[a-z]{2,3}){1,2}$|(^|\.)(bing\.com|duckduckgo\.com|ecosia\.org|qwant\.com|startpage\.com|search\.brave\.com|search\.yahoo\.com|yandex(\.[a-z]{2,3}){1,2})$|^com\.google\.android\.googlequicksearchbox$/

/** The page where Google asks a member for his permission sends him back here: he never left, for the count. */
const ON_THE_WAY_BACK = /^accounts\.google\.com$/

function hostOf(referrer: string): string | undefined {
  try {
    return new URL(referrer).hostname
  } catch {
    return undefined
  }
}

/** Reads the arrival; what is not known is „direct", which the screen calls „direct or unknown". */
export function arrival({ search, host, referrer, how }: Opened): Arrival {
  if (how === 'reload' || how === 'back_forward') {
    return { source: 'reopened', again: true }
  }

  const post = THE_MARK.exec(search)?.[1]

  if (post !== undefined) {
    return { source: 'facebook', post, again: false }
  }

  /* What Facebook itself adds to every link followed from it, and the only trace where its application says no referrer. */
  if (/[?&]fbclid=/.test(search)) {
    return { source: 'facebook', again: false }
  }

  const from = hostOf(referrer)

  if (from === undefined) {
    return { source: 'direct', again: false }
  }

  if (from === host || ON_THE_WAY_BACK.test(from)) {
    return { source: 'reopened', again: false }
  }

  if (FACEBOOK.test(from)) {
    return { source: 'facebook', again: false }
  }

  return { source: SEARCH.test(from) ? 'search' : 'site', again: false }
}

/**
 * The query without the mark of a post, or `null` where there is none. Everything else in it stays letter for letter:
 * a filter put through `URLSearchParams` comes out written another way.
 */
export function withoutTheMark(search: string): string | null {
  if (!THE_MARK.test(search)) {
    return null
  }

  const left = search
    .slice(1)
    .split('&')
    .filter((one) => !THE_MARK.test(`?${one}`))

  return left.length === 0 ? '' : `?${left.join('&')}`
}

/**
 * Takes the mark out of the address the page was opened at, and answers with the query as it was.
 *
 * **Before there is a router** (`router.ts`), so that the router has never seen the mark: it is no step in the history,
 * no way back leads to it, and no screen on its way is asked to start again.
 */
export function takeTheMarkOut(page: {
  location: Pick<Location, 'origin' | 'pathname' | 'search' | 'hash'>
  history: Pick<History, 'state' | 'replaceState'>
}): string {
  const { origin, pathname, search, hash } = page.location
  const left = withoutTheMark(search)

  if (left !== null) {
    try {
      page.history.replaceState(page.history.state, '', `${origin}${pathname}${left}${hash}`)
    } catch {
      /* A browser may refuse it (Safari does after a hundred in half a minute). The mark then stays in the address, and
         the portal is drawn all the same. */
    }
  }

  return search
}
