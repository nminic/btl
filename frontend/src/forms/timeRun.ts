import type { WrittenBoxes } from './clock'

/**
 * A TIME TYPED WITHOUT A BREAK, read as the three boxes it stands in (owner, 30.12.2026, over the draft of the easier entry:
 * „Kreni"). The three boxes stay three and are walked with Tab (owner, 20.12.2026: „tri mala polja koja se prelaze tabom");
 * what is read here is somebody who only presses digits: 14530 is 1:45:30 and 4810 is 48:10.
 *
 * <p><b>The whole run is read again after every digit</b>, never the last digit alone, because where a digit belongs is
 * settled by the ones that follow: 4 is an hour until 81 cannot be its minutes. So what stands in the boxes is always what
 * has been read, and nothing waits for the reader to leave them: a telephone sends a form without taking the cursor away.
 */

/** What the race says about a time on it: whether an hour of one digit is the usual one, and the fastest there is. */
export type Pace = { oneDigitHours: boolean; fastest: number | null }

/** As many digits as three boxes hold: 200 hours is the most the form takes. */
export const LONGEST_RUN = 7

export const ROOM: Record<keyof WrittenBoxes, number> = { hours: 3, minutes: 2, seconds: 2 }

function secondsOf(boxes: WrittenBoxes): number {
  return Number(boxes.hours) * 3600 + Number(boxes.minutes) * 60 + Number(boxes.seconds)
}

function fits(boxes: WrittenBoxes): boolean {
  return Number(boxes.minutes) < 60 && Number(boxes.seconds) < 60
}

/** The digits counted from the end: two of seconds, two of minutes, and the hours in front of them. */
export function fromTheEnd(digits: string): WrittenBoxes {
  return { hours: digits.slice(0, -4), minutes: digits.slice(-4, -2), seconds: digits.slice(-2) }
}

/** How many digits of the run the hours take while it is still being typed. A nought in front is the first of two. */
function hoursOf(run: string, pace: Pace): number {
  return pace.oneDigitHours && !run.startsWith('0') ? 1 : 2
}

/**
 * The boxes a run stands in.
 *
 * <p>Two readings, and the run says which: from the front, the way it is typed (1 : 45 : 3), and from the end, the way a time
 * is written (48 : 10). The second is taken where the first cannot be a time, or where a run of this length on this race
 * could have been that fast; where nobody ran it that fast the digits are still being typed, and stay where they are.
 */
export function readRun(run: string, pace: Pace): WrittenBoxes {
  const front = hoursOf(run, pace)
  const typed = { hours: run.slice(0, front), minutes: run.slice(front, front + 2), seconds: run.slice(front + 2) }

  if (run.length > front + 4) {
    return fromTheEnd(run)
  }

  if (run.length === 3 && !fits(typed)) {
    return { hours: '', minutes: run.slice(0, 2), seconds: run.slice(2) }
  }

  const written = fromTheEnd(run)
  const couldBe = pace.fastest === null || secondsOf(written) >= pace.fastest

  return run.length >= 4 && fits(written) && (couldBe || !fits(typed)) ? written : typed
}

/** Which box the next digit goes into. */
export function boxAfter(run: string, boxes: WrittenBoxes, pace: Pace): keyof WrittenBoxes {
  if (boxes.seconds !== '' || boxes.minutes.length === ROOM.minutes) {
    return 'seconds'
  }

  return boxes.minutes !== '' || run.length >= hoursOf(run, pace) ? 'minutes' : 'hours'
}

/**
 * A run closed by the reader himself, with Tab, Enter or a colon, while its second box holds one digit: „10" and Tab is ten
 * hours, not one hour and no minutes. Nothing where the run closes on a full box, which is where it stands already.
 */
export function closedAsHours(run: string, boxes: WrittenBoxes): WrittenBoxes | null {
  return boxes.minutes.length === 1 && boxes.seconds === '' ? { hours: run, minutes: '', seconds: '' } : null
}

/**
 * A time that arrives whole, pasted or dictated: three figures are hours, minutes and seconds, two are minutes and seconds,
 * whatever parts them („1:45:30", „1.45.30", „1,45,30", „1h 45m 30s"), and one long figure is read from its end.
 * Nothing for a text that is not a whole time, which is a digit typed into one box.
 */
export function readWhole(text: string): WrittenBoxes | null {
  const [first = '', second, third] = text.match(/\d+/g) ?? []

  if (second === undefined) {
    return first.length >= 4 ? fromTheEnd(first.slice(-LONGEST_RUN)) : null
  }

  return third === undefined
    ? { hours: '', minutes: first, seconds: second }
    : { hours: first, minutes: second, seconds: third }
}
