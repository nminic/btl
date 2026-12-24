import { useEffect, useRef, useState, type RefObject } from 'react'

/** The first control a screen marked as wrong, in the order it draws them. */
const THE_FIRST_WRONG = '[aria-invalid="true"]'

/**
 * THE CURSOR GOES TO WHAT IS WRONG, AFTER A PRESS THE SCREEN REFUSED ITSELF, on the rows of results of the event's page
 * and on the row of a result in the table of events alike (review of PR 994, S2). A sentence drawn into a row says
 * nothing to a keyboard or a screen reader by itself: the press that was refused otherwise leaves the cursor where it
 * was, as if it had done something.
 *
 * <p>The debt is a state of its own, a new one on every press, so it is paid after the draw that carries the marks and
 * also where a second press finds the same fault and nothing else on the screen changes. A redraw for any other reason
 * (typing, a row taken away, the server's refusal, which is announced as an alert) owes nothing and moves nothing. A
 * browser brings what takes the focus into view.
 *
 * @returns the ref of what the controls stand in, and the call a refused press makes: with no address the first marked
 *          control, else the one named (a box that really lacks its value, where the whole row is marked)
 */
export function useCursorOnTheFault<Held extends HTMLElement>(): [RefObject<Held | null>, (address?: string) => void] {
  const held = useRef<Held>(null)
  const [owed, setOwed] = useState<{ address: string }>()

  useEffect(() => {
    if (owed !== undefined) {
      held.current?.querySelector<HTMLElement>(owed.address)?.focus()
    }
  }, [owed])

  return [
    held,
    (address = THE_FIRST_WRONG) => {
      setOwed({ address })
    },
  ]
}
