import { useCallback, useState, type ReactNode } from 'react'

/** How long the bubble stays (owner, PDL, the anchor „Poruka o ishodu radnje na Takmičarima je oblačić”: 4 seconds). */
export const TOAST_MILLISECONDS = 4000

/** The length of one tick of the countdown (`Toast`), which divides the four seconds. */
export const TOAST_TICK_MILLISECONDS = 100

/** One thing said in the bubble. `stamp` is what makes the same words said twice two things, so the second restarts the countdown. */
export interface Said {
  words: ReactNode
  stamp: number
}

let stamps = 0

/** The state behind a `Toast`: `say` replaces what is shown, and `null` takes it away. */
export function useToast(): [Said | null, (words: ReactNode) => void] {
  const [said, setSaid] = useState<Said | null>(null)
  const say = useCallback((words: ReactNode) => {
    stamps += 1
    setSaid(words === null ? null : { words, stamp: stamps })
  }, [])

  return [said, say]
}
