import { useEffect, useState } from 'react'
import { belgradeDay, realNow } from './context'
import { ahead } from './movedOn'
import { useClock } from './useClock'

/**
 * THE SAME HOUR ON ANOTHER DAY: the instant at which the clocks of Belgrade show, on `day`, what they show at `now`.
 *
 * For a portal whose day was moved (`DateSwitch.tsx`, QA): the switch names a day and no hour, so the hour goes on being
 * the real one, and what is counted in seconds agrees with every day the same screen says.
 */
export function atThisHourOf(day: string, now: number): number {
  const moved = now + Date.parse(day) - Date.parse(belgradeDay(new Date(now)))

  /* The clocks may have been moved between the two days. */
  return moved + ahead(now) - ahead(moved)
}

const reading = () => ({ now: realNow() })

/**
 * WHETHER A MOMENT WAS STILL TO COME WHEN THIS WAS OPENED, by the same clock as the seconds. Read once and never again, so
 * that nothing on a page somebody is reading changes places at the moment itself.
 */
export function useWasAhead(moment: string): boolean {
  const { simulated } = useClock()
  const [now] = useState(realNow)

  return Date.parse(moment) > (simulated === null ? now : atThisHourOf(simulated, now))
}

/**
 * HOW MANY SECONDS ARE LEFT TO A MOMENT, and nought or less once it has come; null where there is no moment.
 *
 * **Read off the clock every time and never counted down**, so a tab that was in the background and a phone that slept say
 * what is true the moment they are looked at: coming back into view is a reading of its own, because a browser slows the
 * timer of a tab nobody sees.
 *
 * **By the clock of the machine, as the day of the portal is** (`context.ts`), and moved with it. A machine whose clock is
 * wrong is wrong by as much here as in everything else the portal says of the day: a second clock beside that one, the
 * server's, would let the figure disagree with „Danas je dan trke" on the same screen.
 *
 * A second that has begun is still a second, so the last thing it says before the moment is one and never nought.
 */
export function useSecondsTo(moment: string): number | null {
  const { simulated } = useClock()
  /* A new object at every reading, so that the next one is asked for even where the clock has not moved: a browser may
     hand out its time in steps coarser than a timer is late by. */
  const [read, setReading] = useState(reading)
  const { now } = read
  const then = Date.parse(moment)
  /* No moment is no instant, and neither is a field an older server does not answer with. */
  const away = Number.isNaN(then) ? null : then - (simulated === null ? now : atThisHourOf(simulated, now))
  const waiting = away !== null && away > 0

  /* The next reading falls where the figure changes, however late this one was. */
  useEffect(() => {
    if (!waiting) {
      return
    }

    const next = setTimeout(() => setReading(reading()), away % 1000 || 1000)

    return () => clearTimeout(next)
  }, [waiting, away, read])

  useEffect(() => {
    if (!waiting) {
      return
    }

    const look = () => setReading(reading())

    document.addEventListener('visibilitychange', look)

    return () => document.removeEventListener('visibilitychange', look)
  }, [waiting])

  return away === null ? null : Math.ceil(away / 1000)
}
