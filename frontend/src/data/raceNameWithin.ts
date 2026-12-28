/**
 * WHAT A RACE ADDS TO THE NAME OF ITS EVENT, for a list that already stands under that name (owner, 27.12.2026, the approved
 * draft of the calendar): „ZAGREB21 - štafeta" under „ZAGREB21" is „štafeta".
 *
 * The part before „ - " is dropped where it is the event's name, or the beginning of it up to a space or a comma
 * („Beogradski maraton 2027" under „Beogradski maraton"). What is left and says only the length is nothing, because the
 * length stands beside it. A race with a name of its own keeps it whole.
 */
export function raceNameWithin(event: string, race: { name: string; distanceKm: number }): string {
  const cut = race.name.indexOf(' - ')
  const said = (cut < 0 ? race.name : race.name.slice(0, cut)).toLowerCase()
  const held = event.toLowerCase()

  if (held !== said && !(held.startsWith(said) && /^[\s,]/.test(held.slice(said.length)))) {
    return race.name
  }

  const rest = cut < 0 ? '' : race.name.slice(cut + 3)
  const length = /^([\d.,]+)\s*km?$/i.exec(rest)?.[1]

  return length !== undefined && Number(length.replace(',', '.')) === race.distanceKm ? '' : rest
}
