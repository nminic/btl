import type { PageMeta } from '../../app/pageMetaContext'
import { daysOf } from '../../data/eventDays'
import { kindHasRaces, type BtlEvent, type Race } from '../../data/types'
import { daysBetween } from '../../forms/dateField'
import type { Locale } from '../../i18n/config'
import type { Translate } from '../../i18n/context'
import { formatClock, formatDate, formatDayAndMonth, formatDistance, formatElevation, formatLimit } from '../../i18n/format'

/**
 * THE TITLE AND THE DESCRIPTION OF AN EVENT, FOR THE TAB, THE SHARED LINK AND THE SEARCH ENGINES.
 *
 * The title is the one of the draft the owner accepted on 27.12.2026: „Beogradski maraton 2027, 17. i 18. april, Beograd",
 * and nothing after it. The description is worked out from the entry, because nobody writes descriptions of races (the
 * same day: „Bez opisa"). The server writes both into the page before this runs (`WhatAnEventSays`), and
 * `eventInTheHead.cases.json` is read by both sides, so what a network reads is what the tab says a moment later.
 */

type TheEvent = Pick<BtlEvent, 'id' | 'name' | 'date' | 'city' | 'kind' | 'startTime'>

/** Above this many figures the three longest are written, and how many races there are beside them. */
const AT_MOST = 4
const WHEN_MORE = 3

export function eventInTheHead(event: TheEvent, everyRace: readonly Race[], today: string, t: Translate, locale: Locale): PageMeta {
  /* A race that has been run has no hour and no limit any more, race by race, as on the page itself („Kad trka prođe,
     start i limit se sklanjaju sa strane događaja", owner, 26.12.2026). */
  const races = everyRace
    .filter((race) => kindHasRaces(event.kind) && race.eventId === event.id)
    .map((race) => (race.date < today ? { ...race, startTime: '', cutoffSeconds: 0 } : race))
  const startTime = event.date < today ? '' : event.startTime
  const { first, last } = daysOf(event, races)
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
      city: event.city,
    }),
    whole: true,
    description: [
      t('seo.event.recordDescription', { city: event.city, days }),
      ...(kindHasRaces(event.kind) ? ofTheRaces(races, t, locale) : [withoutRaces(event.kind, startTime, t)]),
    ].join(' '),
  }
}

function withoutRaces(kind: TheEvent['kind'], startTime: string, t: Translate): string {
  return startTime === '' ? t(`seo.event.${kind}`) : t(`seo.event.${kind}At`, { at: formatClock(startTime) })
}

/** „42,2 km", „800 m" below a kilometre, and „24 h" of a race that lasts so long. */
function figureOf(race: Race, locale: Locale): string {
  if (race.kind === 'time') {
    return formatLimit(race.limitSeconds)
  }

  return race.distanceKm < 1 ? formatElevation(race.distanceKm * 1000, locale) : formatDistance(race.distanceKm, locale, 1, 0)
}

function ofTheRaces(races: readonly Race[], t: Translate, locale: Locale): string[] {
  /* The races to a clock first, by how long they last, and then the others by length. */
  const longestFirst = [...races].sort((a, b) => b.limitSeconds - a.limitSeconds || b.distanceKm - a.distanceKm)

  return [
    ...figures(longestFirst, t, locale),
    ...firstStart(races, t),
    ...limitOfTheLongest(longestFirst, t, locale),
  ]
}

function figures(longestFirst: readonly Race[], t: Translate, locale: Locale): string[] {
  const each = longestFirst.filter((race) => race.kind !== 'free').map((race) => figureOf(race, locale))
  const all = [...new Set(each)]
  const shown = all.length > AT_MOST ? all.slice(0, WHEN_MORE) : all
  const rest = each.filter((figure) => !shown.includes(figure)).length
  const listed = rest > 0 ? [...shown, t('seo.event.others', { count: rest })] : shown
  const last = listed.at(-1)

  if (last === undefined) {
    return []
  }

  return [
    listed.length === 1
      ? t('seo.event.race', { list: last })
      : t('seo.event.races', { list: t('seo.event.andLast', { first: listed.slice(0, -1).join(', '), last }) }),
  ]
}

/** The first hour of the event, and only where every race has one: „the first" is not known otherwise. */
function firstStart(races: readonly Race[], t: Translate): string[] {
  const starts = [...new Set(races.map((race) => `${race.date} ${race.startTime}`))].sort()
  const [first] = starts

  if (first === undefined || races.some((race) => race.startTime === '')) {
    return []
  }

  return [t(`seo.event.${starts.length === 1 ? 'start' : 'firstStart'}`, { at: formatClock(first.slice(11)) })]
}

/** How long the course of the longest race is open, where somebody wrote it. A race with no length has nothing to be named
 *  by beside the others, so its limit is said only where it is alone. */
function limitOfTheLongest(longestFirst: readonly Race[], t: Translate, locale: Locale): string[] {
  const alone = longestFirst.length === 1
  const longest = longestFirst.find((race) => race.kind !== 'time' && (alone || race.kind !== 'free'))

  if (longest === undefined || longest.cutoffSeconds === 0) {
    return []
  }

  const limit = formatLimit(longest.cutoffSeconds)

  return [
    alone ? t('seo.event.limit', { limit }) : t('seo.event.limitOf', { length: figureOf(longest, locale), limit }),
  ]
}
