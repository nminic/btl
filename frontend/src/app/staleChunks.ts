import { createPath } from 'react-router'

/**
 * A PIECE OF THE PORTAL THAT IS NO LONGER ON THE SERVER, and the one reload that fetches the new one.
 *
 * <p>Since the portal is loaded screen by screen (`app/screens.tsx`), a tab opened before a deploy still
 * holds the old list of pieces, each named by a digest of its contents, and the deploy has replaced them:
 * the first screen that tab opens afterwards asks for a file that is not there. Vite says so with the
 * event `vite:preloadError` and, unless somebody answers it, the screen fails. The answer is the page read
 * again, which brings the new list (the coordinator's decision of 22.11.2026, reported to the owner).
 *
 * <p><b>Read again AT THE ADDRESS THE READER ASKED FOR</b> (PDL, owner, 09.12.2026, „Stara kartica posle
 * novog izdanja: posle ponovnog učitavanja portal sam otvara ekran koji je čitalac tražio.”). The router
 * does not move to a screen before the screen is loaded (`app/screens.tsx`), so when the piece is found
 * missing the address in the bar is still the one the reader is leaving, and a bare reload brought him
 * back there: one press for nothing and a second to arrive (measured by e2e on 09.12.2026). Where the
 * reader is going is known to one party only, the router, as the navigation it has under way; so before
 * the reload the entry that navigation was about to write is written in its place, the way the router
 * writes it ({@link theEntry}), and the reload reads that. The address keeps its query, its part after
 * `#` and its language, and the entry keeps the state the navigation carried, which is where the sign in
 * page reads the screen to send the reader back to (`pages/member/backAfterSignIn.ts`). A step through
 * the browser's own history has already moved the address, and a page with nothing under way is
 * already where it is going, so neither writes anything.
 *
 * <p><b>Once, and never in a circle, and remembered by the browser rather than by a store of ours.</b> A
 * page that the browser itself says was loaded by a reload (`PerformanceNavigationTiming.type`) is not read
 * again: a piece that is missing right after a fresh read is not a stale tab, and reloading for it for
 * ever would be a page that never stops loading. Where the browser does not say how the page was loaded,
 * nothing is read again either, for the same reason. Writing the entry first changes none of that: the
 * page is still read again by a reload, and nothing is written where it is not read again.
 *
 * <p><b>Why not a mark in `sessionStorage`, which the coordinator offered as an example.</b> Every store the
 * portal writes in the browser is named in the privacy policy, and `pages/writtenPages.test.tsx` holds the
 * code to that text; a new store would need a sentence in a legal document, and those are written in the
 * owner's words only. The browser's own answer needs neither, and neither does the entry of the history,
 * which is the one the router would have written a moment later. What it costs: a reader who has reloaded
 * the page by hand and then meets a deploy in the same page is shown the screen's failure instead of a
 * fresh page, and reloads once more himself.
 */

/** As much of the window as this needs, so a case can hand it a page of its own. */
export type APage = {
  addEventListener: (type: string, listener: (event: Event) => void) => void
  location: { reload: () => void }
  history: {
    readonly state: unknown
    pushState: (data: unknown, unused: string, url: string) => void
    replaceState: (data: unknown, unused: string, url: string) => void
  }
  performance: { getEntriesByType: (type: string) => readonly unknown[] }
}

/** Where a navigation is going, as the router keeps it. */
type Destination = { pathname: string; search: string; hash: string; state: unknown; key: string }

/** As much of the router's navigation as this needs: `router.state.navigation`, under way or not. */
export type Underway = { state: string; location: Destination | undefined; historyAction: string | undefined }

/** Whether the browser says this page was loaded by a reload, or cannot say how it was loaded. */
function notToBeReadAgain(page: APage): boolean {
  const how: unknown = Reflect.get(Object(page.performance.getEntriesByType('navigation')[0]), 'type')

  return typeof how !== 'string' || how === 'reload'
}

/**
 * The entry of the history the router writes for a location: its state, its key and its place in the
 * history. INSIDE KNOWLEDGE OF THE ROUTER (`getHistoryState` of react-router's browser history), which is
 * why `app/staleChunks.router.test.tsx` holds it to what the real router writes for the same navigation.
 */
function theEntry(where: Destination, index: number): { usr: unknown; key: string; idx: number } {
  return { usr: where.state, key: where.key, idx: index }
}

/** The place of the entry the page stands on, the way the router counts it. */
function placeOf(page: APage): number {
  const idx: unknown = Reflect.get(Object(page.history.state), 'idx')

  return typeof idx === 'number' ? idx : 0
}

/** Writes where the navigation under way was going, as the router would have, so a reload reads it. */
function moveTo(page: APage, underway: Underway): void {
  const where = underway.location

  if (underway.state !== 'loading' || where === undefined) {
    return
  }

  if (underway.historyAction === 'PUSH') {
    page.history.pushState(theEntry(where, placeOf(page) + 1), '', createPath(where))
  } else if (underway.historyAction === 'REPLACE') {
    page.history.replaceState(theEntry(where, placeOf(page)), '', createPath(where))
  }
}

/**
 * Reads the page again, once, when Vite says a piece of the portal could not be loaded, at the address of
 * the navigation the router has under way (`underway`, read at the moment the piece is found missing).
 */
export function reloadOnceWhenAPieceIsGone(page: APage, underway: () => Underway): void {
  page.addEventListener('vite:preloadError', (event) => {
    if (notToBeReadAgain(page)) {
      return
    }

    event.preventDefault()
    moveTo(page, underway())
    page.location.reload()
  })
}
