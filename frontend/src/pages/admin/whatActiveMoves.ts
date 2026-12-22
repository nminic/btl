import { clearResourceCache, type ResourceName } from '../../data/client'

/**
 * THE CACHED ANSWERS THAT SAY SOMETHING DIFFERENT ONCE A MEMBER'S `active` HAS MOVED (PENDING 29656,
 * and the two that were left after it), held ONCE for every place on the moderator's side that moves it.
 *
 * <p><b>One place drops them since phase 5d of „Takmičari”</b>, `RosterRowParts.tsx#afterARosterAction`, after every act of
 * a row. Until then three screens moved the flag (a season cancelled or changed, a payment on a row, an activation) and
 * they used to keep three lists. PR 605 added `attendance` and
 * `comments` to the first and to nothing else, and the other two went on leaving five names behind
 * (`attendance`, `comments`, `pairs`, `teams`, `results`): a payment can make a lapsed member active,
 * and an activation draws a number and sets the flag, so the member belongs on the public list, in his
 * team's roster, in his pair, on the list of who is going and under his own comments, while the cache
 * this visit holds still says he does not.
 *
 * <p><b>One list, held to the backend's own code</b> (every cached name whose route asks `AMemberIsActive`); the list the
 * write itself is made on, `roster`, is dropped beside it by the caller. That floor
 * (`namesThatReadTheFlag`, `test/readsTheFlag.ts`) stays what it was, a regular expression over source text, and
 * misses what it missed (a line of SQL that is not a string literal of its own, a view or a function in
 * the database). The one name it finds and this list leaves out is `me/applications`, for the reason
 * written there.
 *
 * <p><b>Not here:</b> the inbox, which depends on whose row it is; and the deletion of a member
 * (`RosterWindows.tsx`), which removes him rather than moves a flag.
 */
export const WHAT_READS_OR_SHOWS_ACTIVE = [
  'competitors',
  'results',
  /* The races the league does not score carry the same member data as `results`, so the route asks the
     same flag (`GET /api/unscored-results`, PDL 14.11.2026) and is dropped with it. */
  'unscored-results',
  'teams',
  'pairs',
  'attendance',
  'comments',
] as const satisfies readonly ResourceName[]

/** Drops every answer in {@link WHAT_READS_OR_SHOWS_ACTIVE}, the same seven whatever moved the flag. */
export function dropWhatActiveMoves(): void {
  for (const name of WHAT_READS_OR_SHOWS_ACTIVE) {
    clearResourceCache(name)
  }
}
