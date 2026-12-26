import { outsideLink } from '../../data/outsideLink'

/**
 * A MEMBER'S CALENDAR IN HIS PHONE: what the server says about it, read field by field (`MeCalendarApi`).
 *
 * <p><b>The address is a secret</b> (ADL: „URL feeda je tajna koja vredi kao pristup"): whoever has it reads which races
 * the member goes to. It lives in the answer and on the screen that draws it, and nowhere else: no storage, no address
 * of the portal, no title, no console.
 */

export const MY_CALENDAR = '/api/me/calendar'
export const MY_CALENDARS_NEW_ADDRESS = '/api/me/calendar/address'

/** Where a Google account takes a calendar by its address. The member pastes it there himself, so nothing of his is
 *  carried in this one. */
export const GOOGLE_CALENDAR = 'https://calendar.google.com/calendar/r/settings/addbyurl'

/** What the calendar is called in the phone, by the language of the member's mail: the `name` of
 *  `calendar/sr.properties` and `calendar/en.properties` on the server, which the screen test holds these to. */
export const CALENDAR_NAMES = { sr: 'BTL kalendar', en: 'BTL calendar' } as const

/** What the member may choose between, the first of them chosen before he touches it (owner, 25.12.2026: „Član bira šta
 *  ulazi, na početku „Trke na koje idem”"). */
export const CONTENTS = ['mine', 'whole'] as const

export type Contents = (typeof CONTENTS)[number]

export type PhoneCalendar = {
  /** Whether his fee stands. Without it the calendar he has is empty. */
  active: boolean
  /** What he chose, or nothing while he has no calendar. */
  contents: Contents | null
  /** The address he adds, or nothing where it cannot be shown. */
  address: string | null
  /** Whether the server can make one, which it cannot without the secret of its own. */
  canMakeAnAddress: boolean
}

/** What asking for it came to: his calendar, or nothing where the server has none to answer him (404), which is a member
 *  whose fee does not stand and who never made one. */
export type HeardOfMyCalendar = { calendar: PhoneCalendar | null }

/** The answer of the server, or nothing where it is not one: a field of another shape is not guessed at. */
export function calendarIn(body: unknown): PhoneCalendar | null {
  if (typeof body !== 'object' || body === null) {
    return null
  }

  const active: unknown = Reflect.get(body, 'active')
  const said: unknown = Reflect.get(body, 'contents')
  const written: unknown = Reflect.get(body, 'address')
  const canMakeAnAddress: unknown = Reflect.get(body, 'canMakeAnAddress')
  const contents = said === null ? null : CONTENTS.find((one) => one === said)
  const address = written === null ? null : typeof written === 'string' ? outsideLink(written) : undefined

  return typeof active === 'boolean' &&
    contents !== undefined &&
    address !== undefined &&
    typeof canMakeAnAddress === 'boolean'
    ? { active, contents, address, canMakeAnAddress }
    : null
}

/** Asks for it, and answers nothing where the server could not be heard or its answer could not be read. A session that
 *  ended under the page is one of those, as on every read of the portal. */
export async function whatTheServerSaysOfMyCalendar(): Promise<HeardOfMyCalendar | null> {
  const heard = await readMyCalendar()

  return heard === 'signedOut' ? null : heard
}

/** The same, telling a session that ended apart, for the page that has to say it. */
export async function readMyCalendar(): Promise<HeardOfMyCalendar | 'signedOut' | null> {
  let answer: Response

  try {
    answer = await fetch(MY_CALENDAR)
  } catch {
    return null
  }

  if (answer.status === 404) {
    return { calendar: null }
  }

  if (answer.status === 401) {
    return 'signedOut'
  }

  if (!answer.ok) {
    return null
  }

  let body: unknown

  try {
    body = await answer.json()
  } catch {
    return null
  }

  const calendar = calendarIn(body)

  return calendar === null ? null : { calendar }
}

/** The same address as an iPhone opens it: with this scheme it offers to subscribe instead of downloading a file. */
export function asASubscription(address: string): string {
  return address.replace(/^https?:/, 'webcal:')
}

/** The two reasons `MeCalendarApi` names, and what the member is told (`pages/account/refusals.test.ts`). */
export const WHEN_SETTING_UP_THE_CALENDAR: Record<string, string> = {
  theFormIsNotComplete: 'phoneCalendar.notChosen',
  noAddressCanBeMade: 'phoneCalendar.cannotBeMade',
}

/** The fee ended while the page was open, which is the only way a member who was drawn it is answered 404. */
export const WHEN_THE_CALENDAR_IS_NOT_HIS: Record<number, string> = {
  404: 'phoneCalendar.withTheFee',
}
