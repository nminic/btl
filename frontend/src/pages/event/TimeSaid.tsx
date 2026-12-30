import { referenceSeconds } from '../../data/scoring'
import { fromBoxes } from '../../forms/clock'
import { parseNumber } from '../../forms/numberField'
import type { AboutTheTime } from '../../forms/TimeRow'
import type { FormValues } from '../../forms/types'
import { formatDuration, formatPace } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { limitInWords } from './limitInWords'
import './TimeSaid.css'

const TWO_DIGITS = /^[0-5]\d$/

/** The time in the boxes once it is whole, or nought while it is being typed and where it is no time. */
function wholeTime(values: FormValues): number {
  return TWO_DIGITS.test(String(values.seconds)) && Number(values.minutes) < 60 ? fromBoxes(values) : 0
}

/** The length that stands in the box of the form, or null while it is no length. */
export function kmInTheBox(values: FormValues): number | null {
  const km = parseNumber(String(values.distanceKm))

  return km !== null && km > 0 ? km : null
}

/**
 * HOW THE TIME WAS READ, AND WHETHER IT CAN BE SO (owner, 30.12.2026, over the draft of the easier entry): the time and the
 * pace it makes, or that nobody has run this length that fast, or that it is past the limit of the race. It says so and stops
 * nothing: what is wrong is for the member to see, and what is right is his to send.
 *
 * <p>No points here or anywhere before the league confirms the result (owner, 28.09.2026).
 */
function TimeSaid({ values, km, limitSeconds }: { values: FormValues; km: number | null; limitSeconds: number }) {
  const { t } = useI18n()
  const seconds = wholeTime(values)
  const time = formatDuration(seconds)

  if (seconds === 0) {
    return null
  }

  if (km !== null && seconds < referenceSeconds(km)) {
    return <p className="time-said time-said--check">{t('newResult.tooFast', { time })}</p>
  }

  if (limitSeconds > 0 && seconds > limitSeconds) {
    return (
      <p className="time-said time-said--check">
        {t('newResult.tooLong', { time, limit: limitInWords(limitSeconds, t) })}
      </p>
    )
  }

  return (
    <p className="time-said">
      {km === null ? time : t('newResult.timeAndPace', { time, pace: formatPace(seconds, km) })}
    </p>
  )
}

/** The length and the limit of the race the time is on, as the two screens a result is sent from know them. */
export function aboutTheTime(
  km: (values: FormValues) => number | null,
  limitSeconds: (values: FormValues) => number,
): AboutTheTime {
  return {
    km,
    says: (values) => <TimeSaid values={values} km={km(values)} limitSeconds={limitSeconds(values)} />,
  }
}
