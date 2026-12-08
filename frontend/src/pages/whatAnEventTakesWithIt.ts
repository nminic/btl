import { clearResourceCache, type ResourceName } from '../data/client'
import { RESULTS } from '../data/useResource'

/**
 * THE CACHED ANSWERS A DELETED EVENT OR RACE LEAVES STALE, held ONCE for every place that deletes one
 * (PENDING, PR 893, „Brisanje trke ili događaja ne baca keš `attendance`").
 *
 * <p>One statement on the server takes the event, its races, the results of those races and, through
 * `attending_race_fk` (V119, `on delete cascade`), every announcement of a member to go to them. The
 * three places that delete (`admin/AdminEvents.tsx#deleteOne`, `admin/AdminEvents.tsx` `forgetWhatWasRead`,
 * which also covers a race taken off the table, and `event/EventActions.tsx#erase`) each kept their own
 * three names, and none of them dropped `attendance`, so the calendar went on counting members going to a
 * race that was gone until the page was reloaded.
 *
 * <p><b>One list, so the three cannot drift</b>, the shape of `admin/whatActiveMoves.ts`. Comments are not
 * here: they hang off the event and the server removes them too, but nothing that draws one is on a screen
 * a deletion leaves the reader on, and the list is the one this change measured, not a promise about the
 * rest.
 */
export const WHAT_AN_EVENT_TAKES_WITH_IT = [
  'events',
  'races',
  RESULTS,
  'attendance',
] as const satisfies readonly ResourceName[]

/** Drops every answer in {@link WHAT_AN_EVENT_TAKES_WITH_IT}, the same four whichever place deleted. */
export function dropWhatAnEventTakesWithIt(): void {
  for (const name of WHAT_AN_EVENT_TAKES_WITH_IT) {
    clearResourceCache(name)
  }
}
