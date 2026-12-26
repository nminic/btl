import { askTheServer, type Answer } from '../account/askTheServer'

/**
 * THE BTL CALENDAR ON A MEMBER'S GOOGLE ACCOUNT: what the server says about it, read field by field
 * (`btl-produkt/predlozi/kalendar-sloj/ugovor.md`, owner, 26.12.2026: „ALI JA NE ZELIM TRKU PO TRKU, JA ZELIM CEO KALENDAR
 * KAO NOVI LAYER!”).
 *
 * <p>The permission Google gives stays on the server. This side never sees it: it hears an address of Google to go to, and
 * later whether the calendar stands.
 */
export const MY_GOOGLE_CALENDAR = '/api/me/google-calendar'
export const START_WITH_GOOGLE = '/api/me/google-calendar/start'

/** Where the box stands in the settings, for the ways that lead to it. */
export const GOOGLE_CALENDAR_BOX = 'google-kalendar'

/** The whole calendar of the league, or only the races he said he is going to. */
export const WHAT_GOES_IN = ['all', 'mine'] as const

export type WhatGoesIn = (typeof WHAT_GOES_IN)[number]

const STATES = ['none', 'connecting', 'on', 'broken'] as const

export type GoogleCalendar = {
  /** Whether the server can offer it at all, which it cannot without the settings of Google. */
  available: boolean
  /** `connecting` is after the permission and before the first writing is done; whoever gave none stays at `none`. */
  state: (typeof STATES)[number]
  what: WhatGoesIn
  lastWritten: string | null
}

/** An address the server does not have answers 404, which is a portal that does not offer this: a server older than the
 *  page, and a member whose fee ended a moment ago. */
const NOT_OFFERED: GoogleCalendar = { available: false, state: 'none', what: 'all', lastWritten: null }

/** The answer of the server, or nothing where it is not one: a field of another shape is not guessed at. */
export function googleCalendarIn(body: unknown): GoogleCalendar | null {
  if (typeof body !== 'object' || body === null) {
    return null
  }

  const available: unknown = Reflect.get(body, 'available')
  const saidState: unknown = Reflect.get(body, 'state')
  const saidWhat: unknown = Reflect.get(body, 'what')
  const lastWritten: unknown = Reflect.get(body, 'lastWritten')
  const state = STATES.find((one) => one === saidState)
  const what = WHAT_GOES_IN.find((one) => one === saidWhat)

  return typeof available === 'boolean' &&
    state !== undefined &&
    what !== undefined &&
    (lastWritten === null || (typeof lastWritten === 'string' && !Number.isNaN(Date.parse(lastWritten))))
    ? { available, state, what, lastWritten }
    : null
}

/** Asks for it, and answers nothing where the server could not be heard or its answer could not be read. */
export async function readMyGoogleCalendar(): Promise<GoogleCalendar | null> {
  try {
    const answer = await fetch(MY_GOOGLE_CALENDAR)

    if (answer.status === 404) {
      return NOT_OFFERED
    }

    return answer.ok ? googleCalendarIn(await answer.json()) : null
  } catch {
    return null
  }
}

/** The page of Google the server sends him to, and nothing where the address is any other: the whole page goes there. */
export function googleAddressIn(body: unknown): string | null {
  const address: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, 'address') : null

  return typeof address === 'string' && address.startsWith('https://accounts.google.com/') ? address : null
}

/** What the server says in the address when it brings him back from Google. */
const RETURNS = ['on', 'refused', 'failed'] as const

export type Returned = (typeof RETURNS)[number]

export function returnedWith(said: string | null): Returned | null {
  return RETURNS.find((one) => one === said) ?? null
}

/**
 * WHETHER THIS PAGE IS OPEN INSIDE ANOTHER APPLICATION, where Google turns a sign-in away
 * („disallowed_useragent”).
 *
 * <p>Only what names itself: an Android view inside an application writes `; wv)`, and Facebook with its Messenger,
 * Instagram and Viber write their own names. Anything else is taken for a browser, because a warning over a browser that
 * works takes the button away from somebody who could have used it.
 */
export function isInsideAnotherApp(userAgent: string): boolean {
  return /; wv\)|\bFB(?:AN|AV|_IAB)\b|\bInstagram\b|\bViber\//.test(userAgent)
}

/** An answer that is not a yes. */
export type NotDone = Exclude<Answer, { got: 'done' }>

/** Asks where to go, and answers the page of Google or what stands in the way. */
export async function askForGoogle(what: WhatGoesIn, language: string): Promise<{ address: string } | NotDone> {
  const answer = await askTheServer(START_WITH_GOOGLE, { what, language })

  if (answer.got !== 'done') {
    return answer
  }

  const address = googleAddressIn(answer.body)

  /* A yes with no page of Google in it is not a yes. */
  return address === null ? { got: 'wrong', status: 200 } : { address }
}

/** The reasons the server names, and what the member is told. */
export const WHEN_ADDING_TO_GOOGLE: Record<string, string> = {
  theFormIsNotComplete: 'googleCalendar.notChosen',
  tooManyAttempts: 'server.tooManyAttempts',
}

/** The fee ended while the page was open, which is the only way a member who was drawn it is answered 404. */
export const WHEN_GOOGLE_IS_NOT_HIS: Record<number, string> = {
  404: 'googleCalendar.withTheFee',
}
