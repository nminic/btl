import { byTheMoment } from './startOrder'
import type { BtlEvent, Race } from './types'

/**
 * THE HOUR AN EVENT STARTS AT ON ONE OF ITS DAYS, „09:00" by the clock of the place, and an empty text where nobody wrote it.
 *
 * The race of that day that starts first, found the way the day is put in order (`startOrder.ts`). A training or a
 * gathering has no race and carries its hour itself (owner, 27.12.2026: „Zasto za BTL sredom ne pise 18:00").
 */
export function startClock(
  event: Pick<BtlEvent, 'date' | 'startTime'>,
  /** The event's own races. */
  races: readonly Race[],
  day: string,
): string {
  const [first] = races.filter((race) => race.date === day && race.startTime !== '').sort(byTheMoment)

  return first?.startTime ?? (day === event.date ? event.startTime : '')
}
