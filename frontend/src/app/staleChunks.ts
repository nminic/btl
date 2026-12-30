import { createPath } from 'react-router'
import { confirmationOver } from '../pages/sent'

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
 * <p><b>The level under a confirmation is not where the reader is going</b> (`pages/sent.ts`). While it
 * is on its way he stands on the confirmation of what he has sent, and the entry of that page already
 * carries it; written as his destination, the reload would show him the level and no confirmation. So
 * both entries the portal was about to write are written here, the level in the place of the
 * confirmation and the confirmation over it, and the reload reads the confirmation with the level one
 * step back (owner, 05.09.2026, on where back leads).
 *
 * <p><b>One entry for one document, however many presses wait for the reload</b> (review of PR 907, low).
 * The reload is not instant, and a reader who presses a second link before it lands starts a second
 * navigation whose piece is missing too. Pushed again, that wrote a second entry, so the reader arrived
 * at the screen he asked for last and a step back took him to the first one, a screen he never saw. So
 * the first write of a document is whatever the navigation does, and every write after it REPLACES the
 * entry the first one wrote, in its place: the reload reads the last press, and a step back leaves it for
 * the screen he really left.
 *
 * <p><b>The reload goes out even when the write fails</b> (review of PR 907, low). A browser may refuse a
 * write to the history (Safari throws `SecurityError` past a hundred of them in thirty seconds), and the
 * failure has already been taken from the screen, which waits for the piece for ever. So the reload is in
 * a `finally`: at worst the page is read again where it stands, which is what it did before the address
 * was written at all.
 *
 * <p><b>Opening the list of languages reads nothing again; choosing a language reads the page again at the
 * address of the language chosen, with one press</b> (PDL, 10.12.2026, the owner chose between offered
 * outcomes, with the coordinator's recommendation: „Meni jezika na staroj kartici: otvaranje menija ne
 * osvežava ništa; tek izbor jezika učitava stranu, i to na adresi izabranog jezika, jednim klikom.”). The
 * list asks for the book of the other language ahead of time (`app/LanguageMenu.tsx`), and on a stale tab
 * that book is a piece that is gone: read again for it, the page dropped whatever the reader had typed
 * into a form and not yet sent, for a press that asked for nothing. So a piece found missing while the
 * only thing waiting for it is that look ahead ({@link lookAhead}) is left to fail, quietly, where it was
 * asked; the press on a language asks for the same book again, and that ask is the reader's
 * ({@link aLanguageIsChosen}): the page is read again at the address of the language chosen, written the
 * way the router writes the entry of a link.
 *
 * <p><b>Left to fail only where nobody else waits</b> (review of PR 910, low). A book is asked for once
 * however many wait for it (`i18n/config.ts`, `loadDictionary`), so a look ahead and a reader can be
 * waiting for the very same piece: the reader whose step through the history (or a typed address) lands
 * on the language the list is looking ahead at waits for its book before anything is drawn
 * (`app/LocaleLayout.tsx`), and left to fail there, his page stayed empty for good. A reader who waits for
 * a piece says so ({@link aReaderWaitsFor}), and while one does, a missing piece reads the page again as
 * it would with no look ahead out. THE BOUNDARY, not measured in a browser: a piece of a screen that a
 * form asks for with no navigation under way (the text editor, `components/TextEditor.tsx`) does not say
 * so, and found missing in the moment a look ahead is still out it is left to fail as well, and the
 * screen says that a part of it did not load.
 *
 * <p><b>The later of two asks decides the address</b> (review of PR 910, low; „the reload reads the last
 * press”, above). A press on a language and a press on a link can both be waiting when a piece is found
 * missing, and the router stays under way until the reload lands, so whether it is under way does not
 * say which came last. The press on a language says which navigation it found under way
 * ({@link aLanguageIsChosen}): while that same navigation is still the one under way, the language is the
 * later ask, and a navigation started since is.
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
  /** Not in every browser, and not in jsdom at all. */
  performance?: { getEntriesByType?: (type: string) => readonly unknown[] }
}

/** Where a navigation is going, as the router keeps it. */
type Destination = { pathname: string; search: string; hash: string; state: unknown; key: string }

/** As much of the router's navigation as this needs: `router.state.navigation`, under way or not. */
export type Underway = { state: string; location: Destination | undefined; historyAction: string | undefined }

/** How the browser says this page was loaded (`navigate`, `reload`, `back_forward`), or nothing where it cannot say. */
export function howThePageWasLoaded(page: Pick<APage, 'performance'>): string | undefined {
  const how: unknown = Reflect.get(Object(page.performance?.getEntriesByType?.('navigation')[0]), 'type')

  return typeof how === 'string' ? how : undefined
}

/** Whether the browser says this page was loaded by a reload, or cannot say how it was loaded. */
function notToBeReadAgain(page: APage): boolean {
  const how = howThePageWasLoaded(page)

  return how === undefined || how === 'reload'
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

/** A key for an entry the router did not write, made the way the router makes one (`createKey`). */
function aKey(): string {
  return Math.random().toString(36).substring(2, 10)
}

/** How many looks ahead of the language control are out, how many readers wait for a piece, and the language
 *  chosen, if one is on its way. */
let lookingAhead = 0
let readersWaiting = 0
let chosen: { to: string; stillThere: () => boolean; overtook: string | undefined } | undefined

/**
 * Asks for a piece AHEAD OF TIME, for nobody who is waiting for it: a missing piece that only this is
 * waiting for reads nothing again (owner, 10.12.2026, above). Counted until the ask settles, and the
 * failure is the ask's to keep: nothing is waiting for it.
 */
export function lookAhead(ask: () => Promise<unknown>): void {
  lookingAhead += 1
  void ask()
    .catch(() => undefined)
    .finally(() => {
      lookingAhead -= 1
    })
}

/**
 * Asks for a piece that a READER is waiting for, with nothing drawn until it comes (`app/LocaleLayout.tsx`):
 * while it is out, a piece found missing is read again even with a look ahead out (review of PR 910, above).
 * Counted until the ask settles, and the answer and the failure are the caller's.
 */
export function aReaderWaitsFor<T>(ask: () => Promise<T>): Promise<T> {
  readersWaiting += 1

  return ask().finally(() => {
    readersWaiting -= 1
  })
}

/**
 * The reader has chosen a language whose book is on its way, and the page goes to `to` when it arrives;
 * `stillThere` says whether the reader is still where he pressed. A piece found missing meanwhile reads the
 * page again at `to` (owner, 10.12.2026, above), unless he has pressed a link since.
 *
 * @param overtook the key of the location the router's navigation was going to when the language was
 *                 pressed, and nothing when none was under way: the press is later than that navigation
 *                 and earlier than any other
 * @returns what to call once the book has arrived or failed
 */
export function aLanguageIsChosen(to: string, stillThere: () => boolean, overtook: string | undefined): () => void {
  chosen = { to, stillThere, overtook }

  return () => {
    chosen = undefined
  }
}

/** A new entry or the entry replaced, where the router has one of the two under way, and nothing where
 *  it has a step through the browser's history or nothing at all. */
function whereTheRouterGoes(underway: Underway): { where: Destination; push: boolean } | undefined {
  const where = underway.location
  const action = underway.historyAction

  return underway.state === 'loading' && where !== undefined && (action === 'PUSH' || action === 'REPLACE')
    ? { where, push: action === 'PUSH' }
    : undefined
}

/** Writes the level under the confirmation the page stands on, and the confirmation over it again. */
function writeUnder(page: APage, level: Destination, confirmation: string): void {
  const stands = page.history.state
  const place = placeOf(page)

  page.history.replaceState(theEntry({ ...level, state: null }, place), '', createPath(level))
  page.history.pushState({ ...Object(stands), idx: place + 1 }, '', confirmation)
}

/** The address of the language chosen, while the reader is still where he chose it, and whether it was
 *  chosen after the navigation now under way, if one is. */
function theLanguageChosen(going: Underway): { where: Destination; later: boolean } | undefined {
  return chosen !== undefined && chosen.stillThere()
    ? {
        where: { pathname: chosen.to, search: '', hash: '', state: null, key: aKey() },
        later: going.state === 'idle' || going.location?.key === chosen.overtook,
      }
    : undefined
}

/**
 * Reads the page again, once, when Vite says a piece of the portal could not be loaded, at the address of
 * the navigation the router has under way (`underway`, read at the moment the piece is found missing), or
 * of the language chosen; and not for a piece only a look ahead was waiting for.
 */
export function reloadOnceWhenAPieceIsGone(page: APage, underway: () => Underway): void {
  let written = false

  page.addEventListener('vite:preloadError', (event) => {
    const going = underway()
    const language = theLanguageChosen(going)
    const onlyAhead = lookingAhead > 0 && readersWaiting === 0

    if (notToBeReadAgain(page) || (onlyAhead && going.state === 'idle' && language === undefined)) {
      return
    }

    event.preventDefault()

    try {
      /* The later of the two asks (above): the language where it was pressed after the navigation under way,
         the navigation where it started after the press. */
      const asked =
        language?.later === true
          ? { where: language.where, push: true }
          : going.state !== 'idle'
            ? whereTheRouterGoes(going)
            : undefined

      const over = asked === undefined ? undefined : confirmationOver(asked.where.state)

      if (asked !== undefined && over !== undefined) {
        /* Once: a second piece of the same level found missing would write the level a second time. */
        if (!written) {
          writeUnder(page, asked.where, over)
        }

        written = true
      } else if (asked !== undefined) {
        if (asked.push && !written) {
          page.history.pushState(theEntry(asked.where, placeOf(page) + 1), '', createPath(asked.where))
        } else {
          page.history.replaceState(theEntry(asked.where, placeOf(page)), '', createPath(asked.where))
        }

        written = true
      }
    } finally {
      page.location.reload()
    }
  })
}
