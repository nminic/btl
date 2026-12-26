/* An hour is typed the way whoever types it writes one („9", „9.00", „9:00", „09:00") and kept the way the server
 * keeps it, „09:00": the same division a date and a number have (`dateField.ts`, `numberField.ts`). The portal writes it
 * back as „9.00" (`i18n/format.ts`, `formatClock`).
 */

/** The hour alone, or the hour and two digits of minutes behind a dot, a colon or a comma. */
const SHAPE = /^(\d{1,2})(?:[.:,](\d{2}))?$/

/** The hour as it is kept, an empty string of an empty box, and null of anything that is no hour of a day. */
export function readClock(text: string): string | null {
  const written = text.trim()

  if (written === '') {
    return ''
  }

  const [, hour, minute = '00'] = SHAPE.exec(written) ?? []

  return hour === undefined || Number(hour) > 23 || Number(minute) > 59 ? null : `${hour.padStart(2, '0')}:${minute}`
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
