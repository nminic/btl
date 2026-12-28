import { useCallback, useLayoutEffect, useRef } from 'react'
import { SECOND_PRESS_WITHIN } from './lettersHand'

/**
 * WHAT CHANGED UNDER THE HAND IS SILENT UNTIL IT HAS BEEN DRAWN AND THE HAND HAS STOPPED (MY reading, from the reviews of
 * PRs 1113 and 1115, not a decision of the owner's): the one home of that rule, asked by the window of a waiting run
 * (`EventTableWork.tsx`) and by the cards of the queues (`PendingQueue.tsx`).
 *
 * <p>`marks` says, for each thing on the screen, what a decision about it would name (the moment of a run; the words, the
 * picture or the team of a card). A thing whose mark moves while it stands is quiet until the second frame after it was drawn
 * and for {@link SECOND_PRESS_WITHIN} after that, and every time it is asked while quiet it stays quiet that much longer. A
 * thing seen for the first time is not a changed one, and a thing the screen no longer holds for a moment is not forgotten.
 *
 * @return whether the thing is still not to be acted on, and if so, one more half second from this press
 */
export function useTheQuiet(marks: ReadonlyMap<string, string>): (id: string) => boolean {
  const held = useRef(new Map<string, { mark: string; until: number }>())

  useLayoutEffect(() => {
    for (const [id, mark] of marks) {
      const own = held.current.get(id)

      if (own === undefined) {
        held.current.set(id, { mark, until: 0 })
      } else if (own.mark !== mark) {
        own.mark = mark
        own.until = Number.POSITIVE_INFINITY
        /* A change that comes while these two frames are still asked for leaves them be: the later pair is the last to speak. */
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            own.until = performance.now() + SECOND_PRESS_WITHIN
          })
        })
      }
    }
  })

  return useCallback((id: string): boolean => {
    const own = held.current.get(id)
    const now = performance.now()

    if (own === undefined || now >= own.until) {
      return false
    }

    own.until = Math.max(own.until, now + SECOND_PRESS_WITHIN)

    return true
  }, [])
}
