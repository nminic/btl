import { useEffect, useRef, useState } from 'react'
import { TOAST_MILLISECONDS, TOAST_TICK_MILLISECONDS, type Said } from './useToast'
import './Toast.css'

/**
 * THE BUBBLE THAT SAYS HOW AN ACTION WENT (owner, 19.12.2026: „Ovako neka poruka ne sme da se pojavi i gurne celu
 * tabelu nanize"). It stands over the content in a corner, takes no room in the page, and goes after four seconds.
 * The same bubble says a refusal of the server as well as a success.
 *
 * The status element is in the document the whole time, empty or not, because a live region that is created together
 * with its words is often not announced. It never takes the focus. The countdown stops while the focus is on something
 * in the bubble and goes on with what was left, so somebody who reads slowly is not cut off (WCAG 2.2.1). The pointer
 * does not stop it, because the bubble does not take the pointer (owner, 20.12.2026, „Klik prolazi kroz oblačić”): a
 * click and the mouse go through it to the control under it.
 * A new thing said replaces the old and starts the four seconds again.
 */
export function Toast({ said }: { said: Said | null }) {
  const [gone, setGone] = useState<number | null>(null)
  const [held, setHeld] = useState(false)
  const left = useRef(TOAST_MILLISECONDS)
  const lastStamp = useRef<number | null>(null)

  if (said !== null && lastStamp.current !== said.stamp) {
    lastStamp.current = said.stamp
    left.current = TOAST_MILLISECONDS
  }

  const stamp = said?.stamp ?? null
  const shown = stamp !== null && gone !== stamp

  useEffect(() => {
    if (!shown || held) {
      return undefined
    }

    /* THE TIME LEFT IS COUNTED IN TICKS AND NOT READ OFF A CLOCK: the portal has one clock (`clock/context.ts`,
       `clock/oneClock.test.ts`) and this is not a question of what day it is. Each tick takes its own length off what
       is left, a pause is the interval stopped, and the words that were held go on from what is left. What a pause
       loses is the part of a tick that was running, never more than one tick, and it falls to the reader's side (a
       little more time, never less). */
    const timer = setInterval(() => {
      left.current -= TOAST_TICK_MILLISECONDS

      if (left.current <= 0) {
        clearInterval(timer)
        setGone(stamp)
      }
    }, TOAST_TICK_MILLISECONDS)

    return () => {
      clearInterval(timer)
    }
  }, [shown, held, stamp])

  return (
    <div role="status" className="toast">
      {shown && (
        <div
          key={stamp}
          className="toast__bubble"
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
        >
          {said?.words}
        </div>
      )}
    </div>
  )
}
