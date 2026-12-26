import { raceKind } from '../../data/raceKind'
import { formatDuration, formatNumber } from '../../i18n/format'
import type { Run } from './runs'

/** What a run is told by: its time, and on a race against the clock the way run in it. */
export function figureOfRun({ race, result }: Run, locale: string, decimals = 1): string {
  return raceKind(race.kind) === 'time'
    ? `${formatNumber(result.distanceKm, locale, decimals)} km`
    : formatDuration(result.seconds)
}
