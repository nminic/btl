import { useEffect, useState } from 'react'
import { HOW_LONG_THE_DOOR_WAITS } from '../../session/useTheServersSession'

/** Whether a wait has gone on for as long as the portal waits before it draws without the answer
 *  (`HOW_LONG_THE_DOOR_WAITS`). Once late it stays late, so what was drawn for it is not taken back. */
export function useLate(waiting: boolean): boolean {
  const [late, setLate] = useState(false)

  useEffect(() => {
    if (!waiting) {
      return
    }

    const bound = setTimeout(() => setLate(true), HOW_LONG_THE_DOOR_WAITS)

    return () => clearTimeout(bound)
  }, [waiting])

  return late
}
