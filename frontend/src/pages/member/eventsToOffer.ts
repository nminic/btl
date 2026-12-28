import { townShown } from '../../data/townShown'
import { kindHasRaces, type BtlEvent, type Race } from '../../data/types'
import { byStart } from '../../data/startOrder'
import type { Suggestion } from '../../forms/types'
import { fieldDate } from '../../forms/dateField'
import { formatNumericDate } from '../../i18n/format'
import { racesToOffer } from './racesToOffer'

/**
 * THE EVENTS A MEMBER MAY NAME FOR A RESULT, AS THE ENTRIES OF THE BOX „DOGAĐAJ".
 *
 * <p>PDL P9, owner, 19.10.2026: „Prvo ima naziv događaja koji je autocomplete iz baze, ali mogu da
 * unesem novu vrednost", and of what it offers: „autocomplete ne treba da vuce dogadjaje van aktuelne
 * sezone". So an event is offered when:
 *
 * <ul>
 * <li>it is a race - an event of another kind holds no races (owner, 23.08.2026), and a run is on a
 * race (the coordinator's answer Q9 of 7a, 19.10.2026);
 * <li>its year is a season open for a report at this moment, which the server says
 * (`MeApi.WhoIAm.seasonsOpenForAReport`, the window's one home) and this does not work out;
 * <li>it has begun by today: its day is its first race's, and a run is on a race already run.
 * </ul>
 *
 * <p><b>Choosing one fills the day of the race with the event's own day, and locks only the event</b>
 * (`holds`): „Povuce se datum dogadjaja po default-u, a onda se prepopuni i datum trke, ali ga mogu
 * dalje menjati" (owner, 19.10.2026). The event's key rides in the values as `eventId`, which no box
 * draws, the way `raceId` rides beside a race (`racesToOffer.ts`).
 *
 * <p>Newest first, and inside a day as well (`data/startOrder.ts`).
 *
 * @param open  the seasons the server says are open, possibly none (before 2027, owner: „NIŠTA!")
 * @param today the day the portal agrees on, as every screen compares days
 */
export function eventsToOffer(events: BtlEvent[], open: number[], today: string, locale = 'sr'): Suggestion[] {
  return offered(events, today, (year) => open.includes(year), locale)
}

/**
 * THE EVENTS THE MODERATOR'S OWN SCREEN OFFERS, A RACE EVENT OF EVERY YEAR BEGUN BY TODAY, those before
 * 2027 included (PDL P9, owner, 21.10.2026: „Moderator i admin smeju da unose rezultate za BILO KOJU
 * prethodnu godinu”, which overturns „NE NUDE SE STARIJI DOGAĐAJI VAN TEKUĆE SEZONE!” of 20.10.2026 for
 * this screen). The member's form keeps {@link eventsToOffer}.
 *
 * <p>The same name may stand in two years, and then both are offered with their days, and a name typed
 * exactly links neither (`forms/exactName.ts`): choosing is the reader's.
 */
export function everyEventToOffer(events: BtlEvent[], today: string): Suggestion[] {
  return offered(events, today, () => true, 'sr')
}

/** The race events begun by today whose year is wanted, newest first, as the entries of the box. */
function offered(events: BtlEvent[], today: string, wanted: (year: number) => boolean, locale: string): Suggestion[] {
  return events
    /* An unscored race as well as a scored one (PDL, 14.11.2026): both hold races a run is at. */
    .filter((one) => kindHasRaces(one.kind) && wanted(yearOf(one.date)) && one.date <= today)
    .toSorted((left, right) => byStart(left, right, -1))
    .map((one) => ({
      id: String(one.id),
      value: one.name,
      said: [one.name, formatNumericDate(one.date), townShown(one.city, one.country, locale)].filter((part) => part !== '').join(' – '),
      /* And the event's kind beside its key, which no box draws and nothing sends (the kind of a chosen event
         is the event's, PDL 14.11.2026, (4)): the member's form reads it to ask the climb or not, and a broken
         link empties it with the key. */
      fills: { eventId: String(one.id), date: fieldDate(one.date), kindOfTheChosenEvent: one.kind },
      holds: ['eventId'],
    }))
}

/**
 * THE RACES OF THE EVENT HE CHOSE, as the entries of the box for the race: „ako je postojeća vrednost, polje trka postaje autocomplete u koji se ukucava postojeća ili
 * nova trka" (owner, 19.10.2026). Nothing where no event of the calendar is chosen: a new event has
 * no races, and its race takes the name the event was given (`FormRenderer`, `follows`).
 *
 * <p>Through `racesToOffer`, so a race offered here fills and locks exactly what it does everywhere
 * else, and its day and measure read the same, and nothing still to come is offered.
 *
 * <p><b>No season is asked of a race here, and that is measured, not left out</b>: the event was
 * offered only in a season open for a report, and a race of it run by today is in that season or in
 * the year today is in, which is open whenever the event's is. A second filter would be a branch no
 * state of the calendar can reach.
 *
 * @param chosen the key of the chosen event as the values hold it, or empty where none is chosen
 */
export function racesOfTheChosenEvent(
  events: BtlEvent[],
  races: Race[],
  chosen: string,
  today: string,
  locale: string,
): Suggestion[] {
  const event = events.find((one) => String(one.id) === chosen)

  return event === undefined ? [] : racesToOffer([event], races, today, locale)
}

/** The year of a day kept as `yyyy-MM-dd`, which is how every record keeps one. */
function yearOf(day: string): number {
  return Number(day.slice(0, 4))
}
