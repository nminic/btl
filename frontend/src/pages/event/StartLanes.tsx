import { useId } from 'react'
import { Link } from 'react-router'
import { Resource } from '../../components/Resource'
import type { EventDays, EventMoment } from '../../data/eventDays'
import { raceKind } from '../../data/raceKind'
import { raceLabel, raceMeasure } from '../../data/raceLabel'
import { inEventOrder } from '../../data/raceOrder'
import type { BtlEvent, Race } from '../../data/types'
import { useRaces } from '../../data/useResource'
import { formatClock, formatNumber, formatWeekdayAndDay } from '../../i18n/format'
import type { Locale } from '../../i18n/config'
import type { Translate } from '../../i18n/context'
import { useI18n } from '../../i18n/useI18n'
import { isActiveMember } from '../../roles/activeMemberOrAdministration'
import { useSession } from '../../session/useSession'
import { EVENTS } from '../admin/entityForms'
import { entityRight, useMay } from '../admin/rights'
import { mayBeReported, useOpenSeasons } from '../member/reportingOpen'
import { colourOf } from './courseChoice'
import { limitInWords } from './limitInWords'
import { GoingFaces, goingToTheRace, useGoingSwitch, type Going } from './GoingToEvent'

/**
 * THE RIGHT THAT CHECKS RESULTS, WHICH ALSO ENTERS, CHANGES AND DELETES THEM FROM THIS PAGE (PDL P9,
 * 18.10.2026, „[izabrao uz moju preporuku] Unos rezultata sa strane događaja otvara pravo provere
 * rezultata"). It is the right over the events since 26.12.2026, when a right became the whole section
 * (`admin/rights.ts`).
 */
export const ENTERS_RESULTS = entityRight(EVENTS).key

const TITLE: Record<EventMoment, string> = {
  before: 'event.lanes.atTheStart',
  during: 'event.lanes.atTheStartToday',
  after: 'event.races',
}

/**
 * THE RACES OF AN EVENT AS LANES FROM THE START TO THE FINISH, with the members who are going standing on the start
 * (owner, 25.12.2026, the direction „Start i cilj", and 26.12.2026, the approved draft). They take the place of the table
 * of races: a lane says what a row of it said, the name, the day where the event has more than one, the length or the
 * limit, and the climb and the fall.
 *
 * A lane is as long as its race is, against the longest one of the event: lengths against lengths and limits against
 * limits, and a race with no measure is half of it. The shortest keeps a length that can still be seen, and room for the
 * faces on it.
 *
 * In the owner's order (PDL P6, 18.10.2026, `data/raceOrder.ts`). Nothing at all where no race is entered.
 */
export function StartLanes({
  event,
  days,
  moment,
  today,
  going,
  bare = false,
}: {
  event: BtlEvent
  days: EventDays
  moment: EventMoment
  today: string
  /** Who is going, for a reader who is shown it, and `null` for everybody else (`GoingToEvent.tsx`). */
  going: Going | null
  /** Whether the lanes say only what a race is: nothing can be done on them yet, for want of the runs. */
  bare?: boolean
}) {
  const { t } = useI18n()
  const races = useRaces()
  const title = useId()

  return (
    <Resource state={races} inline label={t('event.races')}>
      {(all) => {
        const mine = inEventOrder(all.filter((race) => race.eventId === event.id))

        if (mine.length === 0) {
          return null
        }

        const longest = (kind: 'length' | 'time') =>
          Math.max(...mine.filter((race) => raceKind(race.kind) === kind).map(extentOf), 0.001)
        const share = (race: Race) => {
          const kind = raceKind(race.kind)

          return kind === 'free' ? 0.5 : Math.max(0.14, extentOf(race) / longest(kind))
        }

        return (
          <section className="profile__card" aria-labelledby={title}>
            <div className="event-page__box-head">
              <h2 className="profile__card-title" id={title}>
                {t(TITLE[moment])}
              </h2>
            </div>

            <ol className="event-lanes">
              {mine.map((race) => (
                <Lane
                  key={race.id}
                  event={event}
                  race={race}
                  among={mine}
                  share={share(race)}
                  severalDays={days.first !== days.last}
                  moment={moment}
                  today={today}
                  going={going}
                  bare={bare}
                />
              ))}
            </ol>

            {/* Said once for every lane: that who is going is being read, or that it cannot be, with the way to ask
                again. The lanes themselves stand all the same. */}
            {going !== null && (
              <Resource state={going.state} inline label={t('event.going')}>
                {() => null}
              </Resource>
            )}
          </section>
        )
      }}
    </Resource>
  )
}

/** How long a race is or lasts, in the unit of its own kind. */
function extentOf(race: Race): number {
  return raceKind(race.kind) === 'time' ? race.limitSeconds : race.distanceKm
}

function Lane({
  event,
  race,
  among,
  share,
  severalDays,
  moment,
  today,
  going,
  bare,
}: {
  event: BtlEvent
  race: Race
  among: Race[]
  share: number
  severalDays: boolean
  moment: EventMoment
  today: string
  going: Going | null
  bare: boolean
}) {
  const { locale, t } = useI18n()
  const { memberNumber, signedIn } = useSession()
  /* A moderator who checks results enters them for others from this lane (PDL P9, 18.10.2026, the
     owner: „UKOLIKO SAM ULOGOVAN KAO MODERATOR / ADMINISTRATOR ... Klikom na unesi rezultat,
     očekivano je da unosim rezultate za takmičare koje potvrđujem automatski"), whether or not he
     races himself; his own run is one of the rows he may fill in. */
  const forOthers = useMay()(ENTERS_RESULTS)
  /* His own way in, only for a race of a season the server names open for his report (PDL P9, 19.10. and
     24.11.2026, `member/reportingOpen.ts`) and only while his fee stands, which the server asks first of all
     (`ResultWriteApi`, `activeMember`; owner, 10.10.2026: what somebody who has not paid may not do, „rezultate”
     among it). The moderator's way in above is asked neither: he enters results for others, of any year
     (21.10.2026). */
  const seasons = useOpenSeasons(memberNumber)
  const label = raceLabel(race, among, locale)
  const goingSwitch = useGoingSwitch({ raceId: race.id, label, going, me: memberNumber })

  /* Still ahead by Belgrade's day, a race run today included (owner, 07.11.2026). A race that has been run has no
     switch, for „ne može se prijaviti na trke u prošlosti" (owner, 28.11.2026), and nobody going to it any more
     (PDL P6, „nestaje kad datum trke prođe"). */
  const ahead = race.date >= today
  const people = ahead ? goingToTheRace(going, race.id, locale) : []
  /* The way into the form, one per race, for whoever is signed in (owner, 23.08.2026). PDL P9 refuses a result dated in
     the future, and a race carries its own day, so on the Saturday of a weekend the two Saturday races can be reported
     and the Sunday one cannot. */
  const canEnter = !bare && (forOthers || (isActiveMember(signedIn) && mayBeReported(race, seasons))) && race.date <= today
  const saysGoing = !bare && ahead && isActiveMember(signedIn)
  /* A race of an earlier day of the weekend, while the event still runs. */
  const over = moment === 'during' && !ahead
  const measure = raceMeasure(race, locale, 2, 0)

  return (
    <li
      className={over ? 'event-lane event-lane--over' : 'event-lane'}
      style={{ '--lane': colourOf(race), '--share': share.toFixed(3), '--crowd': Math.min(6, people.length) }}
    >
      <div className="event-lane__name">
        <b>{race.name}</b>
        <About race={race} severalDays={severalDays} today={today} hour={ahead ? startInWords(race, t, locale) : ''} />
      </div>

      <div className="event-lane__way">
        <div className="event-lane__track">
          <GoingFaces people={people} label={label} me={memberNumber} />
        </div>
        <span className="event-lane__end">{measure === '' ? t('event.lanes.free') : measure}</span>
      </div>

      {(canEnter || saysGoing || over) && (
        <div className="event-lane__act">
          {saysGoing && goingSwitch.button}
          {canEnter && (
            /* A link and not a button, like everything else on the portal that leads somewhere. The race rides in the
               address, which is what lets the form stop asking which one it was. Named by the race it leads to, because
               several of these stand on one page and „Unesi rezultat" three times over is one entry said three times
               in a screen reader's list of links (WCAG 2.2 SC 2.4.4). */
            <Link
              className="button button--secondary button--compact"
              aria-label={t('event.enterResultNamed', { race: label })}
              to={
                forOthers
                  ? `/${locale}/kalendar/${event.slug}/rezultati?trka=${race.id}`
                  : `/${locale}/kalendar/${event.slug}/prijava?trka=${race.id}`
              }
            >
              {t('event.enterResult')}
            </Link>
          )}
          {over && !canEnter && <span className="event-lane__over">{t('event.lanes.over')}</span>}
        </div>
      )}

      {saysGoing && goingSwitch.said}
    </li>
  )
}

/**
 * WHEN A RACE STARTS AND UNTIL WHEN ITS COURSE IS OPEN, in the words the owner read before he chose them: „Start 9.00,
 * limit 6 sati, do 15.00", and „Kad limita nema, piše samo start." (26.12.2026). The end is the server's, worked out by
 * the clock of the place, and carries its day where that is another one. A timed race lasts what its lane already says,
 * so only its start and its end are here.
 *
 * What a phone guesses for the length of an entry is never here: it is not a limit anybody set.
 */
function startInWords(race: Race, t: Translate, locale: Locale): string {
  const at = formatClock(race.startTime)
  const limit = race.cutoffSeconds === 0 ? '' : limitInWords(race.cutoffSeconds, t)

  if (at === '') {
    return limit === '' ? '' : t('event.lanes.limit', { limit })
  }

  if (race.endsAt === '') {
    return t('event.lanes.start', { at })
  }

  const day = race.endsAt.slice(0, 10)
  const hour = formatClock(race.endsAt.slice(11, 16))
  const end = day === race.date ? hour : `${hour}, ${formatWeekdayAndDay(day, locale)}`

  return limit === '' ? t('event.lanes.startUntil', { at, end }) : t('event.lanes.startLimit', { at, limit, end })
}

/** The line under the name: the day, where the event has more than one (owner, 10.08.2026), its hour while the race is
 *  ahead (owner, 26.12.2026: „Kad trka prođe, start i limit se sklanjaju"), and the climb and the fall,
 *  where either was entered: a pair of noughts would say that somebody measured the course and found it flat. */
function About({
  race,
  severalDays,
  today,
  hour,
}: {
  race: Race
  severalDays: boolean
  today: string
  hour: string
}) {
  const { locale, t } = useI18n()
  const climbs = race.ascentM > 0 || race.descentM > 0

  if (!severalDays && !climbs && hour === '') {
    return null
  }

  const ascent = formatNumber(race.ascentM, locale)
  const descent = formatNumber(race.descentM, locale)

  return (
    <small>
      {severalDays && (race.date === today ? t('event.lanes.today') : formatWeekdayAndDay(race.date, locale))}
      {severalDays && (hour !== '' || climbs) && ' · '}
      {hour}
      {hour !== '' && climbs && ' · '}
      {climbs && (
        <>
          <span aria-hidden="true">{`+${ascent} / −${descent} m`}</span>
          <span className="visually-hidden">{t('event.lanes.climb', { ascent, descent })}</span>
        </>
      )}
    </small>
  )
}
