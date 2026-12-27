import { movedOn } from '../../clock/movedOn'
import { readClock, readLength, writtenLength } from '../../forms/clockField'
import { daysBetween, isoDate } from '../../forms/dateField'
import { formatClock } from '../../i18n/format'
import type { Translate } from '../../i18n/context'
import { useI18n } from '../../i18n/useI18n'
import { takesACutoff, whyWrong, type RaceRow } from './raceRows'

/** A day on which no clock moves, for a race whose own day is not written yet. */
const AN_ORDINARY_DAY = '2027-01-15'

/** An hour or a length in the sentence, which is what the reader looks for in it. */
const AN_HOUR = /(\d+(?::\d{2})+)/

/**
 * WHEN A RACE STARTS AND WHEN IT ENDS, said under its boxes while they are filled (owner, 27.12.2026: „kraj trke se vidi
 * odmah"): „Start 9:30, limit 3:00, do 12:30". By the rule the event's page already has: the end is worked out and never
 * typed, a race with no limit says its start alone („Kad limita nema, piše samo start"), and one whose hour nobody has
 * written says nothing. A box that is wrong says nothing either: its own sentence stands beside it.
 */
function inWords(row: RaceRow, t: Translate): string {
  const start = readClock(row.start) ?? ''

  if (start === '') {
    return ''
  }

  const at = formatClock(start)
  /* A timed race is over when its time is, so what it lasts is where it ends. */
  const timed = !takesACutoff(row)
  const length = timed ? 'limitHours' : 'cutoffHours'
  const seconds = whyWrong(row, length) === undefined ? readLength(row[length]) : null

  if (seconds === null) {
    return t('event.lanes.start', { at })
  }

  const from = isoDate(row.date) || AN_ORDINARY_DAY
  const { day, clock } = movedOn(from, start, seconds)
  const days = daysBetween(from, day)
  const hour = formatClock(clock)
  const end =
    days === 0
      ? hour
      : days === 1
        ? t('admin.race.endsNextDay', { hour })
        : t('admin.race.endsLater', { hour, days: String(days) })

  return timed
    ? t('event.lanes.startUntil', { at, end })
    : t('event.lanes.startLimit', { at, limit: writtenLength(seconds), end })
}

export function RunsUntil({ row }: { row: RaceRow }) {
  const { t } = useI18n()

  /* Always here, so that what comes into it is read out as it changes. */
  return (
    <p className="race__runs" aria-live="polite">
      {inWords(row, t)
        .split(AN_HOUR)
        .map((part, at) => (at % 2 === 0 ? part : <strong key={at}>{part}</strong>))}
    </p>
  )
}
