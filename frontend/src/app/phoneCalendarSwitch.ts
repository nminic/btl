/**
 * WHETHER „KALENDAR U TELEFONU” CAN BE REACHED ON THE PORTAL, in this one place.
 *
 * Owner, 26.12.2026: „Skloni sve za kalendar sa produkcije, necemo se time baviti do daljnjeg. Dakle nemoj
 * unistavati kod, samo neka ne moze da se pridje tim sekcijama”. It is about the subscription of the calendar of a
 * telephone, not about the screen „Kalendar”.
 *
 * While it is off the button on the calendar is not drawn, the address of the page is an address the portal does not
 * have, and the sentence to a lapsed member on „Moja članarina” is neither drawn nor asked about.
 *
 * Bringing it back is this value and the `return 404;` lines of `nginx.conf` (and its snapshot,
 * `test/serverConfig.snapshot.json`); `test/serverConfig.test.ts` fails while the two disagree.
 *
 * Nothing may be imported here: the end to end walks and the geometry read this file without the application.
 */
export const PHONE_CALENDAR_ON: boolean = false
