import { raceNameWithin } from './raceNameWithin'

/* THE NAME OF A RACE UNDER THE NAME OF ITS EVENT (owner, 27.12.2026): nothing that is already written over it or beside it. */

describe('what a race adds to the name of its event', () => {
  it.each([
    ['Zagreb21', 'ZAGREB21 - štafeta', 21.1, 'štafeta'],
    ['Beogradski maraton', 'Beogradski maraton', 42.2, ''],
    /* The beginning of the event's name, up to a space or a comma. */
    ['Fruškogorski maraton 2027', 'Fruškogorski maraton - Mali', 20, 'Mali'],
    ['Split, dva dana', 'Split - noćna', 10, 'noćna'],
    /* The length stands beside it, so it is not said again; another number is a name. */
    ['Tivat', 'Tivat - 10 km', 10, ''],
    ['Tivat', 'Tivat - 7,5k', 7.5, ''],
    ['Tivat', 'Tivat - 110k', 111.5, '110k'],
    /* A name of its own stays whole, also one that only begins the same. */
    ['Beogradski maraton', 'Beogradski polumaraton', 21.1, 'Beogradski polumaraton'],
    ['Splitska trka', 'Split - 10k', 10, 'Split - 10k'],
  ])('under „%s", of „%s" (%s km) is „%s"', (event, name, distanceKm, said) => {
    expect(raceNameWithin(event, { name, distanceKm })).toBe(said)
  })
})
