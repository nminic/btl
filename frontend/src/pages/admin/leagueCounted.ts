/**
 * HOW MANY DAYS A LEAGUE COUNTS, WORKED OUT OF THE RACES IT COUNTS (`League.raceIds`).
 *
 * **Until 21.12.2026 this module also read `raceIds` off the answer as an `unknown`** (`countedRacesOf`), a leftover
 * of the days before the portal's type carried the field; its own note said „the day somebody does move it, it is
 * `league.raceIds` and this reading of an `unknown` goes”. The screen „Lige” of 21.12.2026 reads `league.raceIds`,
 * so it went.
 */

import type { BtlEvent, Race } from '../../data/types'
import { racesByEvent, type EventRaces } from '../league/leagueCounting'

/**
 * THOSE RACES UNDER THE DAY EACH OF THEM BELONGS TO, AND IT IS ONE CALL SO THAT THE COUNT IN THE ROW
 * ON THE ROW AND THE BOX UNDER IT CANNOT DISAGREE.
 *
 * **This exists because they did disagree, on QA, and the owner read it as work lost**
 * (28.09.2026, his own words: „Popunim ovo ovako i onda se nista ne sacuva, nije se
 * kreirala Liga sa ovim dogadjajem"). Nothing had been lost: `league` held its row,
 * `league_race` held four, and `GET /api/leagues` answered with every one of them. The row
 * said „Bez dogadjaja" because it was counting `League.eventIds` - the field of the answer
 * this screen was served BEFORE the panel under it wrote anything - while the panel was
 * counting what it had just written. A true record and a false sentence about it.
 *
 * **The portal had already answered which of the two numbers is right, and not here.**
 * `pages/Leagues.tsx` stopped reading `eventIds` on 13.09.2026 for the same reason on the
 * public list („the row follows the box rather than the other way round"), and
 * `V20__league_reads_races` is what settles it: from that migration on, a competition's days
 * ARE the days of its races. So the count is taken off the races and the days are grouped out
 * of them, never the other way about.
 *
 * **What it costs, named rather than left to be found.** A served answer cannot tell the two
 * readings apart - `LeagueApi` builds `eventIds` by aggregating over the races it counts - so
 * this changes no number the server produces. It changes two: a competition entered during
 * this visit, whose `eventIds` is the empty list `entityForms.ts` gives a new record and can
 * never be anything else; and the generated file's `brdska-2019`, whose list of days was
 * written by hand and holds one day whose races nothing counts. Both now read as what they
 * are.
 */
export function countedDaysOf(counted: number[], races: Race[], events: BtlEvent[]): EventRaces[] {
  return racesByEvent(
    races.filter((race) => counted.includes(race.id)),
    events,
  )
}
