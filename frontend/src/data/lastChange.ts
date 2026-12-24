import type { PageSection } from './types'

/**
 * THE DAY A WRITTEN PAGE LAST CHANGED HAS TWO HOMES, and one of them speaks at a time. A text from before the versions
 * ends with the line „Poslednja izmena: …” that was typed into it; a version published since is without it, and the
 * portal writes its day (`GET /api/page-days`). The line is known by the exact shape `PageText.undated` takes it out by.
 */
const THE_LINE_OF_THE_LAST_CHANGE = /(?:^|\n)(?:Poslednja izmena|Last amended): \d{1,2}\.\d{1,2}\.\d{4}\.$/

/** Whether a text ends by saying the day it was last changed. */
export function saysItsDay(body: string): boolean {
  return THE_LINE_OF_THE_LAST_CHANGE.test(body)
}

/** The text without that line, which is how two versions are compared: the day is the portal's and no change of the words. */
export function withoutItsDay(body: string): string {
  return saysItsDay(body) ? body.replace(THE_LINE_OF_THE_LAST_CHANGE, '').trimEnd() : body
}

/** The day the portal writes under a page, or nothing: the page has not changed since there are versions, or its own text
 *  still says the day. */
export function theDayToWrite(sections: readonly PageSection[], lastChangedOn: string | null): string | null {
  return sections.some((one) => saysItsDay(one.body)) ? null : lastChangedOn
}
