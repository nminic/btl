import type { ReactNode } from 'react'
import type { CourseLine, CoursePoint } from '../../../data/courses'
import { formatDistance, formatNumber } from '../../../i18n/format'
import { useI18n } from '../../../i18n/useI18n'
import { FinishMark, PointMark, StartMark } from './marks'
import { isALoop } from './routes'

/** How near the reader stands to a place he is said to be at, in kilometres. */
const THERE = 0.05

/**
 * EVERY PLACE OF A COURSE IN ORDER, with its number, what it is and how far from the start: what the map says to somebody who
 * does not see it, and the way for everybody to the place itself, on the map and on the profile.
 */
export function RoutePoints({ line, km, timed, onMove }: { line: CourseLine; km: number; timed: boolean; onMove: (km: number) => void }) {
  const { locale, t } = useI18n()
  /* The nearest of them, since two may stand a few steps from each other. */
  const nearest = Math.min(THERE, ...[0, line.lengthKm, ...line.points.map((one) => one.km)].map((at) => Math.abs(at - km)))
  const about = (kind: CoursePoint['kind']) => (kind === 'aid' ? t('event.route.aid') : kind === 'control' ? t('event.route.control') : '')
  const apart = isALoop(line)
    ? t('event.route.whereItStarts')
    : t('event.route.fromTheStart', { far: formatDistance(line.apartM / 1000, locale, 1) })

  const row = (key: string, at: number, mark: ReactNode, name: string, more: string, number?: number) => (
    <li key={key}>
      <button type="button" className="route-points__one" aria-current={nearest < THERE && Math.abs(at - km) === nearest ? 'true' : undefined} onClick={() => onMove(at)}>
        <svg className="route-points__mark" viewBox="0 0 20 20" aria-hidden="true">
          {mark}
        </svg>
        <span>
          {number !== undefined && <span className="visually-hidden">{`${formatNumber(number, locale)}. `}</span>}
          {name} <small>{more}</small>
        </span>
        <span className="route-points__km">
          {formatNumber(at, locale, 1)} <small>km</small>
        </span>
      </button>
    </li>
  )

  return (
    <ol className="route-points">
      {row('start', 0, <StartMark at={[10, 10]} r={8.5} />, t('event.route.start'), '')}
      {line.points.map(({ id, kind, name, km: at }, index) =>
        row(
          String(id),
          at,
          <PointMark kind={kind} number={index + 1} at={[10, 10]} r={8.6} />,
          name,
          about(kind),
          index + 1,
        ),
      )}
      {row('finish', line.lengthKm, <FinishMark at={[10, 10]} r={8.5} />, timed ? t('event.route.end') : t('event.route.finish'), apart)}
    </ol>
  )
}
