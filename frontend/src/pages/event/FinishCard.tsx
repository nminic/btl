import { useRef } from 'react'
import { raceKind } from '../../data/raceKind'
import { raceMeasure } from '../../data/raceLabel'
import type { Race, Result } from '../../data/types'
import { formatDuration, formatNumber, formatWeekdayAndDay } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { EventCard } from './EventCard'
import { finishLineOf } from './finishLine'
import type { Band } from './loyalty'
import { ProfileLink } from '../profile/ProfileLink'
import { nameOf, RunnerFace, shortNameOf, type Readers } from './RunnerFace'
import { groupOf, lengthColour } from './runs'
import { useWidth } from './useWidth'

const WIDTH_BEFORE_IT_IS_LAID_OUT: Record<Band, number> = { phone: 320, tablet: 480, desk: 860 }

/**
 * „ULAZAK U CILJ" (owner, 26.12.2026: „treba da se zove Ulazak u cilj, a da brza vremena idu desno, a sporija levo. Mozda
 * ima smisla dodati i ciljnu traku skroz desno"): a line for every race one of ours finished, with everybody who did
 * standing on it by how far behind the best of ours he came in, and the tape at the end.
 *
 * A name and a time stand under every circle, one circle included (owner, 26.12.2026: „Zasto se ovde nije ispisalo vreme
 * na grafikonu???"), up to as many as the page has room for (`finishLine.ts`). Over that a reader is told both on the
 * circle he points at or stands on. A screen reader is given the whole name and the figure of everybody either way, as
 * a list in the order they came in.
 *
 * @param races   the races of the event, in its order
 * @param several whether they are on more than one day, and then each says which
 */
export function FinishCard({
  races,
  results,
  readers,
  band,
  several,
}: {
  races: readonly Race[]
  results: readonly Result[]
  readers: Readers
  band: Band
  several: boolean
}) {
  const { locale, t } = useI18n()
  const finished = races
    .map((race) => ({ race, ran: results.filter((one) => one.raceId === race.id) }))
    .filter((one) => one.ran.length > 0)
  const nobody = races.filter((race) => !finished.some((one) => one.race === race))
  const measured = (race: Race) => raceMeasure(race, locale, 2, 0) || t('event.after.free')

  return (
    <EventCard title={t('event.after.finish.title')}>
      <ol className="finish">
        {finished.map(({ race, ran }) => (
          <Line
            key={race.id}
            race={race}
            ran={ran}
            measure={measured(race)}
            readers={readers}
            band={band}
            several={several}
          />
        ))}
      </ol>

      {nobody.length > 0 && (
        <p className="event-note">
          {t('event.after.finish.nobody', {
            races: nobody.map((race) => `${race.name} (${measured(race)})`).join(', '),
          })}
        </p>
      )}
    </EventCard>
  )
}

function Line({
  race,
  ran,
  measure,
  readers,
  band,
  several,
}: {
  race: Race
  ran: readonly Result[]
  measure: string
  readers: Readers
  band: Band
  several: boolean
}) {
  const { locale, t } = useI18n()
  const line = useRef<HTMLDivElement>(null)
  const width = useWidth(line, WIDTH_BEFORE_IT_IS_LAID_OUT[band])
  /* A race against the clock is told apart by the way run, every other by the time (PDL P4). */
  const timed = raceKind(race.kind) === 'time'
  const figureOf = (one: Result) => (timed ? one.distanceKm : one.seconds)
  const inOrder = ran.toSorted((left, right) => (figureOf(left) - figureOf(right)) * (timed ? -1 : 1))
  const drawn = finishLineOf(inOrder.map(figureOf), timed, width, band)
  const standing = inOrder.flatMap((one, at) => drawn.places.slice(at, at + 1).map((place) => ({ one, place, at })))
  const said = (figure: number, decimals: number) =>
    timed ? `${formatNumber(figure, locale, decimals)} km` : formatDuration(figure)
  const climbs = race.ascentM > 0 || race.descentM > 0
  const ascent = formatNumber(race.ascentM, locale)
  const descent = formatNumber(race.descentM, locale)
  const about = [
    ...(band === 'phone' ? [{ key: 'measure', seen: measure, heard: measure }] : []),
    ...(climbs
      ? [{ key: 'climb', seen: `+${ascent} / −${descent} m`, heard: t('event.after.finish.climb', { ascent, descent }) }]
      : []),
    ...(several ? [{ key: 'day', seen: formatWeekdayAndDay(race.date, locale), heard: formatWeekdayAndDay(race.date, locale) }] : []),
  ]
  const look = ['finish__track', !drawn.named && 'finish__track--axis', drawn.small && 'finish__track--small']

  return (
    <li className="finish__race" style={{ '--tone': lengthColour(groupOf(race)) }}>
      <div className="finish__name">
        <b>{race.name}</b>
        {about.length > 0 && (
          <small>
            <span aria-hidden="true">{about.map((one) => one.seen).join(' · ')}</span>
            <span className="visually-hidden">{about.map((one) => one.heard).join(', ')}</span>
          </small>
        )}
      </div>

      <div className="finish__way">
        <div
          ref={line}
          className={look.filter(Boolean).join(' ')}
          style={{ '--height': `${String(drawn.height / 16)}rem` }}
        >
          <div aria-hidden="true">
            {drawn.ways.map((one) => (
              <i
                key={one.bottom}
                className="finish__trail"
                style={{ '--left': `${String(one.left / 16)}rem`, '--bottom': `${String(one.bottom / 16)}rem` }}
              />
            ))}
            {drawn.ticks.map((one) => (
              <span key={one.figure} className="finish__tick" style={{ '--left': `${String(one.left / 16)}rem` }}>
                {said(one.figure, 0)}
              </span>
            ))}
          </div>
          <ol className="finish__line" aria-label={`${race.name}, ${measure}`}>
            {standing.map(({ one, place, at }) => {
              const person = one.memberNumber === null ? undefined : readers.people.get(one.memberNumber)
              const name = one.runner === null ? t('event.someMember') : nameOf(one.runner)
              const inside = (
                <>
                  <span className="finish__face">
                    <RunnerFace runner={one.runner} memberNumber={one.memberNumber} readers={readers} />
                  </span>
                  <span className="finish__said" aria-hidden="true">
                    {one.runner === null ? name : shortNameOf(one.runner)}
                    <b>{said(figureOf(one), 1)}</b>
                  </span>
                  <span className="visually-hidden">{`${name}, ${said(figureOf(one), 2)}`}</span>
                </>
              )

              return (
                <li
                  key={one.id}
                  className="finish__one"
                  style={{
                    '--left': `${String(place.left / 16)}rem`,
                    '--bottom': `${String(place.bottom / 16)}rem`,
                    '--place': at,
                  }}
                >
                  {person === undefined ? inside : <ProfileLink competitor={person}>{inside}</ProfileLink>}
                </li>
              )
            })}
          </ol>
        </div>

        {band !== 'phone' && (
          <span className="finish__end" aria-hidden="true">
            {measure}
          </span>
        )}
      </div>
    </li>
  )
}
