import { useSyncExternalStore } from 'react'
import type { Band } from './loyalty'

/** From here a page has room for a chart with the length beside it, and from the second for every year in full. The two
 *  widths are of the closed list the style sheets keep (`styles/scale.test.ts`), 700 and 900 pixels of an unset letter. */
const TABLET = '(min-width: 43.75em)'
const DESK = '(min-width: 56.25em)'

function subscribe(changed: () => void): () => void {
  const asked = [TABLET, DESK].map((query) => window.matchMedia(query))

  asked.forEach((query) => query.addEventListener('change', changed))

  return () => asked.forEach((query) => query.removeEventListener('change', changed))
}

function read(): Band {
  if (window.matchMedia(DESK).matches) {
    return 'desk'
  }

  return window.matchMedia(TABLET).matches ? 'tablet' : 'phone'
}

/**
 * WHICH OF THE THREE PAGES THE READER HAS IN FRONT OF HIM, for what a style sheet cannot decide: how many names fit under
 * a chart and how many runnings into a table (owner, 26.12.2026: „izostavljaju se tek preko 14 na računaru, 8 na
 * tabletu, 5 na telefonu"). In letters and not in pixels, so a reader with larger letters gets the shorter page.
 */
export function useBand(): Band {
  return useSyncExternalStore(subscribe, read)
}
