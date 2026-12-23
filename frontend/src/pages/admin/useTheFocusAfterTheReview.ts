import { useEffect, useState } from 'react'

/**
 * WHERE THE FOCUS GOES WHEN THE GROUP REVIEW CLOSES AND ITS BUTTON IS NO MORE (owner, 22.12.2026, PDL „grupni pregled, Događaji”,
 * (f): „Kad posle zatvaranja prozora dugmeta „Odobri sve” više nema, fokus ide na naslov radne liste „Zahteva akciju”.”):
 * where the sheet gave the focus back to the button that opened it, the focus is there and nothing is done; where that button
 * has left (everything fit was approved, so nothing of the list may go into a group) the focus is on the body, and the title of
 * the work list is the pressed one of the views, which says „Zahteva akciju”.
 *
 * <p><b>Where the views are not drawn either</b>, the focus goes to `main`, as the portal does wherever what the reader
 * stood on is replaced by another screen (`components/Resource.tsx`, `app/useNewScreen.ts`).
 *
 * <p>One home for every screen that opens the review („Događaji”, „Timovi” and „Takmičari”).
 *
 * @param buttonGone whether „Odobri sve” is not drawn now
 * @param views      what the group of the screen's views is called
 * @return what the screen calls once the review has closed
 */
export function useTheFocusAfterTheReview(buttonGone: boolean, views: string): () => void {
  const [justClosed, setJustClosed] = useState(false)

  useEffect(() => {
    if (!justClosed) {
      return
    }

    setJustClosed(false)

    /* Where the button is still drawn, putting the focus back on it is `Prompt`'s, and is left to it. */
    if (!buttonGone || (document.activeElement !== null && document.activeElement !== document.body)) {
      return
    }

    const group = [...document.querySelectorAll('[role="group"]')].find((one) => one.getAttribute('aria-label') === views)
    const pressed = group?.querySelector<HTMLElement>('[aria-pressed="true"]')

    if (pressed != null) {
      pressed.focus()

      return
    }

    /* No views to go to: the list could not be read after the sending, and its failure stands in place of it. */
    document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true })
  }, [justClosed, buttonGone, views])

  return () => setJustClosed(true)
}
