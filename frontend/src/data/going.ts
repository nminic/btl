import { inEventOrder } from './raceOrder'
import { byTheMoment } from './startOrder'
import type { Attending, Race } from './types'

/**
 * WHAT THE PORTAL WORKS OUT OF WHO SAID THEY ARE GOING, in one place, for the three screens that draw it:
 * the race on the page of an event, the tile of an event on the calendar, and the profile.
 *
 * A row names a race since 28.11.2026 (owner, PDL P6: „Želim da se takmicari prijavljuju ubuduće na nivou
 * trke, a ne događaja"), and the event of a race is the race's own field, so every question below that
 * is about an event is asked through the races and never through a field of the row.
 */

/**
 * Who is going to this race, by member number, in the order the server answered. A member whose result on it is in is not:
 * he has run it (owner, 26.12.2026: „Čim mi je uneto vreme to znači da se događaj završio!").
 */
export function goingTo(attendance: readonly Attending[], raceId: number): string[] {
  return attendance.filter((one) => one.raceId === raceId && !one.resultEntered).map((one) => one.memberNumber)
}

/**
 * HOW MANY DIFFERENT MEMBERS ARE GOING TO ANY RACE OF EACH EVENT, by the event's key.
 *
 * Owner, 28.11.2026: the number on the calendar „broji različite članove najavljene na bilo koju trku
 * događaja", so a member who said so on two races of one event is one, and not two. An event nobody is
 * going to has no entry, which is what lets the tile draw nothing at all for it („kad niko nije najavio
 * dolazak, ispred tačkica ne stoji ništa").
 */
export function membersGoingByEvent(
  attendance: readonly Attending[],
  races: readonly Race[],
): Map<number, number> {
  const eventOf = new Map(races.map((race) => [race.id, race.eventId]))
  const members = new Map<number, Set<string>>()

  for (const one of attendance) {
    const event = eventOf.get(one.raceId)

    /* A race this reader is not served is a race nothing on the calendar draws. */
    if (event !== undefined) {
      members.set(event, (members.get(event) ?? new Set()).add(one.memberNumber))
    }
  }

  return new Map([...members].map(([event, who]) => [event, who.size]))
}

/**
 * THE RACES ONE MEMBER SAID HE IS GOING TO AND THAT ARE STILL AHEAD, nearest first: by the day and by the moment of
 * their start (owner, 27.12.2026, `startOrder.ts`).
 *
 * Owner, 28.11.2026 (PDL P6, „Izgled i zatečene najave"): on the profile the planned race stands „na vrhu
 * … najbliža prva, i nestaje kad datum trke prođe". The server already answers only races still ahead
 * (`AttendanceApi.STILL_AHEAD`); the screen asks the day again by the clock it draws with, so a page left
 * open across midnight does not keep yesterday's race until the next read. A race run today is still
 * ahead (owner, 07.11.2026). Two races the start does not part go the way the races of one event do (`raceOrder.ts`).
 *
 * And gone as well once a result of his on THAT race is in (owner, 07.12.2026, PDL P6, „Planirana trka nestaje
 * sa liste planiranih": „Kad prodje datum planirane trke ILI kad se clanu unese rezultat sa planirane trke, ona
 * treba da nestane iz liste planiranih trka na njegovom profilu", and the one entered counts while it still
 * waits). Whether one is in is the server's to say for this reader (`Attending.resultEntered`), since a run that
 * waits is not public; a result on another race of the same event leaves this one planned.
 */
export function plannedBy(
  attendance: readonly Attending[],
  races: readonly Race[],
  memberNumber: string,
  today: string,
): Race[] {
  const his = new Set(
    attendance
      .filter((one) => one.memberNumber === memberNumber && !one.resultEntered)
      .map((one) => one.raceId),
  )

  return inEventOrder(races.filter((race) => his.has(race.id) && race.date >= today)).sort((left, right) =>
    byTheMoment(left, right),
  )
}
