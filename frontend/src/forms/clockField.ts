/* An hour of a day and a length of time as they are typed into two small boxes with a fixed colon between them
 * (`TimeField.tsx`; owner, 27.12.2026: „Unos vremena ne treba da bude sa tačkom npr 9.00, nego sa dvotačkom i da imaju
 * dva mala polja"), and as they are kept: an hour the way the server keeps it, „09:00", and a length in whole seconds.
 * The same division a date and a number have (`dateField.ts`, `numberField.ts`).
 *
 * WHAT THE TWO BOXES HOLD IS ONE TEXT, the hours and the minutes around a colon. While somebody is typing it may be half
 * of one: „9:" has no minutes yet and is nine o'clock, „:30" has no hours yet. Digits with no colon are read as they are
 * said, the last two of three or four being the minutes: „930" and „0930" are half past nine.
 */

/** The hours, then the minutes behind a colon, a dot or a comma, then the seconds a length read off the server may have. */
const SHAPE = /^(\d{0,3})(?:[.:,](\d{0,2})(?::(\d{2}))?)?$/

/** Three or four digits with nothing between them. */
const A_RUN = /^(\d{1,2})(\d{2})$/

/** What is wrong with an hour of a day, which is three things a reader is told to do something different about. */
export type ClockFault = 'hoursPast' | 'minutesPast' | 'notAnHour'

/** And with a length of time, which has no last hour. */
export type LengthFault = 'minutesPast' | 'notALength'

type Parts = { hours: string; minutes: string; seconds: string }

function partsOf(text: string): Parts | undefined {
  const [whole, hours = '', minutes = '', seconds = ''] = SHAPE.exec(text.trim().replace(A_RUN, '$1:$2')) ?? []

  return whole === undefined ? undefined : { hours, minutes, seconds }
}

/** Why this is no hour of a day, or nothing where it is one or where nothing is written. */
export function clockFault(text: string): ClockFault | undefined {
  if (text.trim() === '') {
    return undefined
  }

  const parts = partsOf(text)

  if (parts === undefined || parts.hours === '' || parts.seconds !== '') {
    return 'notAnHour'
  }

  if (Number(parts.hours) > 23) {
    return 'hoursPast'
  }

  return Number(parts.minutes) > 59 ? 'minutesPast' : undefined
}

/** The hour as it is kept, an empty string of an empty box, and null of anything that is no hour of a day. */
export function readClock(text: string): string | null {
  const parts = partsOf(text)

  if (parts === undefined || clockFault(text) !== undefined) {
    return null
  }

  return text.trim() === '' ? '' : `${parts.hours.padStart(2, '0')}:${parts.minutes.padStart(2, '0')}`
}

/**
 * An hour as it leaves a form. It throws on one that cannot be read, like `storedDate` and for its reason: the rules
 * refuse it before the door, so one that arrives here is a fault and not an hour nobody gave (ADL A14).
 */
export function storedClock(text: string): string {
  const kept = readClock(text)

  if (kept === null) {
    throw new Error(`Not an hour: ${text}`)
  }

  return kept
}

/** A length of time in seconds, and null of a text that says none, an empty one among them. */
export function readLength(text: string): number | null {
  const parts = partsOf(text)

  if (parts === undefined || text.trim() === '' || lengthFault(text) !== undefined) {
    return null
  }

  return Number(parts.hours) * 3600 + Number(parts.minutes) * 60 + Number(parts.seconds)
}

/** Why this is no length of time, or nothing where it is one or where nothing is written. Minutes alone are one: half an
 *  hour is a length, and it is no hour of a day. */
export function lengthFault(text: string): LengthFault | undefined {
  const parts = partsOf(text)

  if (parts === undefined) {
    return 'notALength'
  }

  return Number(parts.minutes) > 59 ? 'minutesPast' : undefined
}

/**
 * A length of time as the two boxes hold it, „3:00", with the seconds behind it where it has any. The boxes do not show
 * those and nobody can type them, but a limit read off the server with them (2:19:48) is kept as it is until somebody
 * changes it, so an event saved for something else does not cut it short.
 */
export function writtenLength(totalSeconds: number): string {
  const two = (figure: number) => String(figure).padStart(2, '0')
  const seconds = totalSeconds % 60
  const inBoxes = `${String(Math.floor(totalSeconds / 3600))}:${two(Math.floor((totalSeconds % 3600) / 60))}`

  return seconds === 0 ? inBoxes : `${inBoxes}:${two(seconds)}`
}

/** What each of the two boxes shows of that text. */
export function inTwoBoxes(text: string): { hours: string; minutes: string } {
  const at = text.indexOf(':')

  return at === -1 ? { hours: text, minutes: '' } : { hours: text.slice(0, at), minutes: text.slice(at + 1, at + 3) }
}

/** And the two boxes as that text, with its colon always, so a hundred hours (`100:`) are not the run of digits that says
 *  one o'clock. */
export function outOfTwoBoxes(hours: string, minutes: string): string {
  return hours === '' && minutes === '' ? '' : `${hours}:${minutes}`
}
