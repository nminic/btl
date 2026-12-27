import { useSyncExternalStore } from 'react'

export type Screen = 'phone' | 'tablet' | 'desk'

/** The two widths this page changes its shape at (`EventPage.css`). */
const TABLET = '(min-width: 35em)'
const DESK = '(min-width: 51.25em)'

function subscribe(changed: () => void): () => void {
  const asked = [TABLET, DESK].map((query) => window.matchMedia(query))

  asked.forEach((query) => query.addEventListener('change', changed))

  return () => asked.forEach((query) => query.removeEventListener('change', changed))
}

function read(): Screen {
  if (window.matchMedia(DESK).matches) {
    return 'desk'
  }

  return window.matchMedia(TABLET).matches ? 'tablet' : 'phone'
}

/** Which of the two pictures of a map is asked for, and where the list of its points stands: what a style sheet cannot
 *  decide, since the picture that is not needed must not be asked for at all. */
export const useScreen = (): Screen => useSyncExternalStore(subscribe, read)
