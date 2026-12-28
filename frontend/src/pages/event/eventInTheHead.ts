import type { PageMeta } from '../../app/pageMetaContext'
import { daysOf } from '../../data/eventDays'
import { townShown } from '../../data/townShown'
import { kindHasRaces, type BtlEvent, type Race } from '../../data/types'
import { daysBetween } from '../../forms/dateField'
import type { Locale } from '../../i18n/config'
import type { Translate } from '../../i18n/context'
import { formatDate, formatDayAndMonth } from '../../i18n/format'

/**
 * THE TITLE AND THE DESCRIPTION OF AN EVENT, FOR THE TAB, THE SHARED LINK AND THE SEARCH ENGINES.
 *
 * The title is the one of the draft the owner accepted on 27.12.2026: „Beogradski maraton 2027, 17. i 18. april, Beograd",
 * and nothing after it. The description is the town and the days and nothing else („Samo mesto i datum", the same day), of a
 * training and of a gathering too: neither the races nor an hour stand in it. The server writes both into the page before
 * this runs (`WhatAnEventSays`), and `eventInTheHead.cases.json` is read by both sides, so what a network reads is what the
 * tab says a moment later.
 */

type TheEvent = Pick<BtlEvent, 'id' | 'name' | 'date' | 'city' | 'country' | 'kind'>

export function eventInTheHead(event: TheEvent, everyRace: readonly Race[], t: Translate, locale: Locale): PageMeta {
  const city = townShown(event.city, event.country, locale)
  const { first, last } = daysOf(event, kindHasRaces(event.kind) ? everyRace : [])
  const year = first.slice(0, 4)
  const between = (one: string, other: string) =>
    first === last ? other : t(`seo.event.${daysBetween(first, last) === 1 ? 'andLast' : 'upTo'}`, { first: one, last: other })
  /* The day alone where the month is the same as the other's: „17." of „17. april". */
  const shortened =
    first.slice(5, 7) === last.slice(5, 7)
      ? formatDayAndMonth(first, locale).replace(/ .*/, '')
      : formatDayAndMonth(first, locale)
  const days = between(
    year === last.slice(0, 4) ? shortened : formatDate(first, locale),
    formatDate(last, locale),
  )

  return {
    title: t('seo.event.recordTitle', {
      name: event.name.split(/\D+/).includes(year) ? event.name : `${event.name} ${year}`,
      days: between(shortened, formatDayAndMonth(last, locale)),
      city,
    }),
    whole: true,
    /* The days alone where there is no town; the calendar keeps no event without one. */
    description: t('seo.event.recordDescription', { city, days }).replace(/^, /, ''),
  }
}
