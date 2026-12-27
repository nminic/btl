import { useSyncExternalStore } from 'react'

/** Under it the month is a list of days and from it up a grid of weeks: 780px at the browser's own letters. The lower half of
 *  the width `Calendar.css` has always turned at, written as `app/phoneHeader.ts` writes its own. */
const NARROW = 48.75

/** How wide the column of a page ever is, in pixels, whatever the letters (`.shell__main`, `app/Shell.css`). */
const COLUMN = 1100

/** The query of the narrower shape. */
export const AGENDA = `(max-width: ${String(NARROW - 0.00125)}em)`

/**
 * Whether the month is drawn as a list of days. Asked before the first paint, and in `em`, so a reader at 200% text is
 * answered by how many letters fit and not by how many pixels.
 *
 * The two shapes are two documents and not one moved about by the sheet, for the reason `app/phoneHeader.ts` gives: a day
 * of the list shows an event of two days on each of them, the grid draws it once across both, and the order they are read
 * in is not the same (WCAG 2.2 SC 1.3.2, 2.4.3).
 *
 * **The window is not the only thing that runs out.** The column of the page stops at 1100px, so at 200% text a window of
 * 1600px asks for the grid and has 32 letters for seven days. The root's own size says that, and no media query can.
 */
function isAgenda(): boolean {
  const letters = Number.parseFloat(getComputedStyle(document.documentElement).fontSize)

  return window.matchMedia(AGENDA).matches || letters * NARROW > COLUMN
}

function subscribe(changed: () => void): () => void {
  const query = window.matchMedia(AGENDA)

  query.addEventListener('change', changed)
  window.addEventListener('resize', changed)

  return () => {
    query.removeEventListener('change', changed)
    window.removeEventListener('resize', changed)
  }
}

export function useAgenda(): boolean {
  return useSyncExternalStore(subscribe, isAgenda)
}
