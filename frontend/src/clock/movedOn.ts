import { THE_LEAGUES_ZONE } from './context'

/* What the clocks of Belgrade show at an instant. The day and the hour the way this module takes them, which is the way
 * Swedish writes them. */
const ON_THE_WALL = new Intl.DateTimeFormat('sv-SE', {
  timeZone: THE_LEAGUES_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

const A_DAY = 24 * 60 * 60 * 1000

/** How far the clocks of Belgrade are from the world's at an instant. */
export function ahead(instant: number): number {
  return Date.parse(`${ON_THE_WALL.format(new Date(instant)).replace(' ', 'T')}Z`) - instant
}

/**
 * WHAT THE CLOCK SHOWS SO MANY SECONDS AFTER A DAY AND AN HOUR, as „2027-05-15" and „12:30".
 *
 * Over the instant and not over the figures, by the rule the server ends a race with (`WhenARaceRuns`): a race of ten
 * hours that starts at 20:00 on the night the clocks go forward ends at 07:00. In the league's zone, where the server
 * counts in the zone of the country of the event, which only the server knows; the two differ on those two nights of a
 * year alone, and only for a country that moves its clocks on another night or not at all.
 *
 * The offset is the one of the day before where it still holds at that hour, else the one of the day after. An hour the
 * clocks jump over has neither and is counted from the one before, as the server counts it.
 */
export function movedOn(day: string, clock: string, seconds: number): { day: string; clock: string } {
  const figures = Date.parse(`${day}T${clock}:00Z`)
  const before = figures - ahead(figures - A_DAY)
  const after = figures - ahead(figures + A_DAY)
  const start = before + ahead(before) !== figures && after + ahead(after) === figures ? after : before
  const end = ON_THE_WALL.format(new Date(start + seconds * 1000))

  return { day: end.slice(0, 10), clock: end.slice(11, 16) }
}
