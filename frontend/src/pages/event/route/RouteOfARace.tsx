import { useMemo, useState, type ReactNode } from 'react'
import type { CourseLine, EventCourses } from '../../../data/courses'
import { raceKind } from '../../../data/raceKind'
import { formatDistance, formatElevation, formatNumber } from '../../../i18n/format'
import { Sentence } from '../../../i18n/Sentence'
import { useI18n } from '../../../i18n/useI18n'
import { colourOf, type Course } from '../courseChoice'
import { placeAt } from './geometry'
import { RouteMap } from './RouteMap'
import { RoutePoints } from './RoutePoints'
import { RouteProfile } from './RouteProfile'
import { isALoop } from './routes'
import './Route.css'
import { useScreen } from './useScreen'

/** A place and the one after it are the same to a reader who stands within this many kilometres of it. */
const THERE = 0.05

/** From how many points on the list is folded away wherever it does not stand beside the map. */
const MANY = 20

/**
 * THE COURSE OF ONE RACE: the map, what is on the way, and its heights (owner, 27.12.2026, the approved draft: „Hocu ovaj
 * tvoj predlog sa mapom, prebrutalan je"). How long the race is and how much it climbs is what is entered for the race and
 * never what the course measures.
 */
export function RouteOfARace({
  course,
  line,
  others,
  map,
}: {
  course: Course
  line: CourseLine
  /** The other courses of the event, which are drawn as dotted lines. */
  others: readonly CourseLine[]
  map: EventCourses['map']
}) {
  const { locale, t } = useI18n()
  const screen = useScreen()
  const [km, setKm] = useState(0)
  const { race } = course
  const colour = colourOf(race)
  const timed = raceKind(race.kind) !== 'length'
  const narrow = screen === 'phone'
  const names = { race: course.label }
  const label = isALoop(line)
    ? t('event.route.loop', names)
    : t('event.route.apart', { ...names, far: formatDistance(line.apartM / 1000, locale, 1) })
  const desk = screen === 'desk'
  const folded = narrow || (!desk && line.points.length > MANY)
  const said = useSaid(line, km, timed)
  const points = <RoutePoints line={line} km={km} timed={timed} onMove={setKm} />
  const rest = (
    <>
      {!folded && points}
      {line.climb !== null && <LongestClimb climb={line.climb} />}
      {folded && (
        <details className="route-fold">
          <summary>
            {line.points.length === 0
              ? t('event.route.startAndFinish')
              : t(line.points.some((one) => one.kind === 'other') ? 'event.route.everyPoint' : 'event.route.points', { count: line.points.length })}
          </summary>
          {points}
        </details>
      )}
      <Download line={line} />
      {line.maps === null && map.state === 'preparing' && <p className="route-note">{t('event.route.preparing')}</p>}
      {others.length > 0 && <p className="route-note">{t('event.route.others')}</p>}
    </>
  )

  return (
    <>
      <p className="event-course__what route-what">
        <b>{course.measure || course.name}</b>
        {course.measure !== '' && course.name !== '' && <span className="route-what__name">{course.name}</span>}
        {(race.ascentM > 0 || race.descentM > 0) && (
          <>
            <Figure text={t('event.route.ascent')} metres={race.ascentM} />
            <Figure text={t('event.route.descent')} metres={race.descentM} />
          </>
        )}
      </p>

      <div className="route">
        <RouteMap line={line} others={others} places={map.places} colour={colour} label={label} km={km} timed={timed} narrow={narrow} />
        {desk && <div className="route__side">{rest}</div>}
      </div>

      {/* Without its heights a course has no profile and so no way along it; its places are still gone to from the list. */}
      {line.heights && (
        <>
          <p className="route-read" aria-hidden="true">
            {said.map(({ text, brief, figure }, at) => (
              <span key={at}>
                <Sentence text={narrow ? (brief ?? text) : text} slot="figure">
                  <b>{figure}</b>
                </Sentence>
              </span>
            ))}
          </p>
          <RouteProfile
            line={line}
            colour={colour}
            name={course.label}
            km={km}
            said={said.map(({ text, figure }) => text.replace('{figure}', figure)).join(', ')}
            narrow={narrow}
            onMove={setKm}
          />
        </>
      )}
      {!desk && rest}
    </>
  )
}

function Figure({ text, metres }: { text: string; metres: number }): ReactNode {
  const { locale } = useI18n()

  return (
    <span>
      <Sentence text={text} slot="figure">
        <em>{formatElevation(metres, locale)}</em>
      </Sentence>
    </span>
  )
}

/** How much of the name of a station is written on a telephone, so that what is said takes two lines whatever the next one is
 *  called and the profile does not move under the finger. All of it is in the list and is read out. */
const MOST_OF_A_NAME = 18

const cut = (name: string): string => (name.length > MOST_OF_A_NAME ? `${name.slice(0, MOST_OF_A_NAME - 1).trimEnd()}…` : name)

type Said = { text: string; /** The same on a telephone, where that is shorter. */ brief?: string; figure: string }

/** Where the reader stands on a course, in three short sentences, each with its one figure. */
function useSaid(line: CourseLine, km: number, timed: boolean): Said[] {
  const { locale, t } = useI18n()

  return useMemo(() => {
    const next = line.points.find((one) => one.kind === 'aid' && one.km > km + THERE)
    const left = line.lengthKm - km
    const far = (kilometres: number) => formatDistance(kilometres, locale, 1)
    const toIt = (name: string) => t('event.route.nextNamedAid', { name })
    const last: Said =
      next !== undefined
        ? { text: toIt(next.name), brief: toIt(cut(next.name)), figure: far(next.km - km) }
        : left > THERE
          ? { text: timed ? t('event.route.toTheEnd') : t('event.route.toTheFinish'), figure: far(left) }
          : { text: '{figure}', figure: timed ? t('event.route.end') : t('event.route.finish') }

    return [
      { text: t('event.route.gone'), figure: far(km) },
      { text: t('event.route.height'), figure: formatElevation(placeAt(line.line, km).ele, locale) },
      last,
    ]
  }, [line, km, timed, locale, t])
}

function LongestClimb({ climb: { gainM, fromKm, toKm } }: { climb: NonNullable<CourseLine['climb']> }) {
  const { locale, t } = useI18n()
  const [from, to] = [formatNumber(fromKm, locale, 1), formatNumber(toKm, locale, 1)]

  return (
    <p className="route-climb">
      <Sentence text={fromKm < THERE ? t('event.route.climbFromTheStart', { to }) : t('event.route.climb', { from, to })} slot="gain">
        <b>{formatElevation(gainM, locale)}</b>
      </Sentence>
    </p>
  )
}

/** The course as a file for a watch, which stands beside every course (owner, 27.12.2026). What sort of file it is is a name
 *  and not a word, so it is not in the dictionary. */
function Download({ line: { file } }: { line: CourseLine }) {
  const { locale, t } = useI18n()

  return (
    <a className="route-file" href={file.url} download>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <path d="M9 2.5v8.5M5.5 7.8 9 11.2l3.5-3.4M3 15h12" />
      </svg>
      {/* One thing beside the arrow, so that where the letters are large it breaks into lines inside the button. */}
      <span>
        {t('event.route.download')} <small>GPX, {formatNumber(Math.max(1, Math.round(file.bytes / 1024)), locale)} KB</small>
      </span>
    </a>
  )
}
