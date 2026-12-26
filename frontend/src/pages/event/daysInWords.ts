import type { EventDays } from '../../data/eventDays'
import { daysBetween } from '../../forms/dateField'
import type { Locale } from '../../i18n/config'
import type { Translate } from '../../i18n/context'
import { formatDayInSentence, formatWeekday } from '../../i18n/format'

/** The days of an event in words, beside its leaf: read out in full, and drawn only as the days of the week, because the
 *  leaf is the date for the eye. */
export function daysInWords(days: EventDays, t: Translate, locale: Locale): { said: string; weekday: string } {
  const { first, last } = days

  if (first === last) {
    return { said: formatDayInSentence(first, locale), weekday: formatWeekday(first, locale) }
  }

  const two = daysBetween(first, last) === 1

  return {
    said: t(two ? 'event.head.twoDays' : 'event.head.moreDays', {
      first: formatDayInSentence(first, locale),
      last: formatDayInSentence(last, locale),
    }),
    weekday: t(two ? 'event.head.twoWeekdays' : 'event.head.moreWeekdays', {
      first: formatWeekday(first, locale),
      last: formatWeekday(last, locale),
    }),
  }
}
