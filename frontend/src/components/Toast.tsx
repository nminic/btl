import { useEffect, useRef, useState } from 'react'
import { seenPart } from './seenPart'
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
 *
 * <p>It stands at the foot of what the reader SEES, which with the keyboard of a telephone open is above the keyboard
 * and not at the foot of the window (`seenPart`): whoever is typing is the one who would otherwise never see it.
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

  /* How much of the foot of the window is out of sight. Followed only while a bubble stands. */
  const [covered, setCovered] = useState(0)

  useEffect(() => {
    const view = window.visualViewport

    if (!shown || !view) {
      return undefined
    }

    const place = () => {
      setCovered(window.innerHeight - seenPart().bottom)
    }

    place()
    view.addEventListener('resize', place)
    view.addEventListener('scroll', place)

    return () => {
      view.removeEventListener('resize', place)
      view.removeEventListener('scroll', place)
    }
  }, [shown])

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
    /* Nothing is written where nothing is covered, so the stylesheet alone places it, as before. */
    <div
      role="status"
      className="toast"
      style={{ insetBlockEnd: covered > 0 ? `calc(var(--space-16) + ${covered}px)` : undefined }}
    >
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
