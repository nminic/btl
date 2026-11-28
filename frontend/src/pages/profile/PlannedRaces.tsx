import { useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useToday } from '../../clock/useClock'
import { Unreadable } from '../../components/Unreadable'
import { plannedBy } from '../../data/going'
import type { BtlEvent, Race } from '../../data/types'
import { combinePair, useAttendance, useEvents, useRaces } from '../../data/useResource'
import { raceMeasure } from '../../data/raceLabel'
import { formatNumber, formatShortDate } from '../../i18n/format'
import '../../styles/table.css'
import { useI18n } from '../../i18n/useI18n'
import { isActiveMemberOrAdministration } from '../../roles/activeMemberOrAdministration'
import { useRole } from '../../roles/useRole'
import { useSession } from '../../session/useSession'

/**
 * THE RACES A MEMBER SAID HE IS GOING TO, at the head of the list of his results.
 *
 * Owner, 28.11.2026 (PDL P6, „Najava dolaska ide na nivo TRKE"): „Hocu da se izlistavaju trke na profilu
 * takmičara za koje se prijavio da ide u budućnosti. Treba da bude istaknuto drugacijom bojom, ili umesto BTL
 * bodova da stoji Planirano / Planned labela". Chosen the same day between offered outcomes: the planned race
 * stands in the list of results, AT THE TOP, in another colour, with „Planirano" / „Planned" where the points
 * would be, nearest first, and it is gone once the day of the race has passed; and it is seen by active members
 * and the administration (the readers of who is going since 03.10.2026), and by nobody else, who is asked
 * nothing of the server for it.
 *
 * The colour is never the only thing that says it (ADL A7): the word stands in the cell of the points, which is
 * the cell a reader reads a result by, so a row that is planned says so in words.
 */
export type Planned = {
  /** The planned races, nearest first, each with the event its link leads to. */
  races: { race: Race; event: BtlEvent }[]
  /** What stands above the table where who is going could not be read, or nothing. */
  failure: ReactNode
}

const NOTHING_PLANNED: Planned = { races: [], failure: null }

/**
 * The planned races of one member, for a reader who may be shown them, handed to the profile.
 *
 * <p><b>The reading is a sibling of the profile and not its parent</b>, the shape `event/GoingToEvent.tsx`'s
 * `WhoIsGoing` has and for its reason: put around the profile, the component that asks would make the profile a
 * different tree for a visitor and for a member, and the whole profile would be drawn anew the moment the server
 * says who is reading.
 */
export function PlannedOf({
  memberNumber,
  children,
}: {
  memberNumber: string
  children: (planned: Planned) => ReactNode
}) {
  const { role } = useRole()
  const { signedIn } = useSession()
  const reads = isActiveMemberOrAdministration(role, signedIn)
  const [read, setRead] = useState<Planned>(NOTHING_PLANNED)

  return (
    <>
      {children(reads ? read : NOTHING_PLANNED)}
      {reads && <Read memberNumber={memberNumber} onRead={setRead} />}
    </>
  )
}

/** What stands above the table where who is going could not be read: the sentence and the way to ask again. */
function Unread({ reading, onRetry }: { reading: boolean; onRetry: () => void }) {
  const { t } = useI18n()

  return <Unreadable said={t('profile.plannedUnreadable')} reading={reading} onRetry={onRetry} />
}

function Read({ memberNumber, onRead }: { memberNumber: string; onRead: (planned: Planned) => void }) {
  const today = useToday()
  const attendance = useAttendance()
  const races = useRaces()
  const events = useEvents()

  /* While it is read, the results stand alone, and the planned rows arrive at the top when it lands: the
     profile is not held back for the one part of it that is an addition. A read that failed is SAID, with the
     way to ask again, above the table (the decision of 02.10.2026, „Spisak koji ne moze da se ucita KAZE to"),
     and never drawn as a member who plans nothing. */
  const planned = useMemo<Planned>(() => {
    const state = combinePair(combinePair(attendance, races), events)

    if (state.status === 'error') {
      return {
        races: [],
        failure: <Unread reading={state.reading} onRetry={state.readAgain} />,
      }
    }

    if (state.status !== 'ready') {
      return NOTHING_PLANNED
    }

    const [[going, all], calendar] = state.data

    return {
      races: plannedBy(going, all, memberNumber, today).flatMap((race) => {
        const event = calendar.find((one) => one.id === race.eventId)

        /* A race the calendar does not serve has no event to lead to and is not drawn. */
        return event === undefined ? [] : [{ race, event }]
      }),
      failure: null,
    }
  }, [attendance, races, events, memberNumber, today])

  /* Before the paint, so the rows are drawn in the same frame as the answer. */
  useLayoutEffect(() => {
    onRead(planned)
  }, [planned, onRead])

  return null
}

/** One planned race, as a row of the table of results: the same cells, „Planirano" where the points stand. */
export function PlannedRow({ race, event }: { race: Race; event: BtlEvent }) {
  const { locale, t } = useI18n()

  return (
    <tr className="profile__planned">
      <td>{formatShortDate(race.date, locale)}</td>
      <td>
        <Link to={`/${locale}/kalendar/${event.slug}`}>{race.name}</Link>
      </td>
      <td className="table__points">
        <span className={`profile__dot profile__dot--${race.category}`} aria-hidden="true" />
        <span className="visually-hidden">
          {t(`category.${race.category}`)}
          {': '}
        </span>
        {/* What the race is measured by, from the one place that answers it: a length, how long it lasts, or
            nothing for a free race (`data/raceLabel.ts`), and never a length of nought for a race of a time. */}
        {raceMeasure(race, locale, 2)}
      </td>
      <td className="table__hide-phone">{formatNumber(race.ascentM, locale)}</td>
      <td className="table__hide-phone">{formatNumber(race.descentM, locale)}</td>
      {/* No time: the race has not been run. A dash for the eye and the words for the ear, the shape the
          unscored row's points take. */}
      <td className="table__hide-phone">
        <span aria-hidden="true">–</span>
        <span className="visually-hidden">{t('profile.notRunYet')}</span>
      </td>
      <td className="table__points">
        <span className="profile__planned-word">{t('profile.planned')}</span>
      </td>
    </tr>
  )
}
