import { useId, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useToday } from '../../clock/useClock'
import { Unreadable } from '../../components/Unreadable'
import { plannedBy } from '../../data/going'
import { raceMeasure } from '../../data/raceLabel'
import { raceKind } from '../../data/raceKind'
import type { BtlEvent, Race } from '../../data/types'
import { combinePair, useAttendance, useEvents, useRaces } from '../../data/useResource'
import { formatNumber, formatShortDate } from '../../i18n/format'
import '../../styles/table.css'
import { useI18n } from '../../i18n/useI18n'
import { isActiveMemberOrAdministration } from '../../roles/activeMemberOrAdministration'
import { useRole } from '../../roles/useRole'
import { useSession } from '../../session/useSession'

/**
 * THE RACES A MEMBER SAID HE IS GOING TO, in a small table of their own above his results.
 *
 * Owner, 28.11.2026 (PDL P6, „Najava dolaska ide na nivo TRKE"): „Hocu da se izlistavaju trke na profilu
 * takmičara za koje se prijavio da ide u budućnosti. Treba da bude istaknuto drugacijom bojom, ili umesto BTL
 * bodova da stoji Planirano / Planned labela". Chosen the same day between offered outcomes: nearest first,
 * „Planirano" / „Planned" where the points would be, gone once the day of the race has passed, seen by active
 * members and the administration (the readers of who is going since 03.10.2026) and by nobody else, who is
 * asked nothing of the server for it. And on the question of the filters of the profile, the owner: „Da, ali
 * onda je mozda pametnije ipak ih izdvojiti u posebnu tabelicu": the season and the length chosen below are
 * about what has been run, so the planned races stand apart from them, under a heading of their own, and
 * nothing stands where there are none.
 *
 * The colour is never the only thing that says it (ADL A7): the heading and the word in the cell of the points
 * say it in words.
 */
export function PlannedRaces({ memberNumber }: { memberNumber: string }) {
  const { role } = useRole()
  const { signedIn } = useSession()

  /* A component of its own for the reading, so the three lists are asked for only by a reader who is going to
     be shown them; nothing around it changes shape when the server says who is reading. */
  return isActiveMemberOrAdministration(role, signedIn) ? <Read memberNumber={memberNumber} /> : null
}

function Read({ memberNumber }: { memberNumber: string }) {
  const { t } = useI18n()
  const today = useToday()
  const attendance = useAttendance()
  const races = useRaces()
  const events = useEvents()
  const state = useMemo(() => combinePair(combinePair(attendance, races), events), [attendance, races, events])

  /* A read that failed is SAID, with the way to ask again (the decision of 02.10.2026, „Spisak koji ne moze da
     se ucita KAZE to"), and never drawn as a member who plans nothing. While it is read, nothing: the profile is
     not held back for the one part of it that is an addition. */
  if (state.status === 'error') {
    return (
      <section className="profile__planned" aria-labelledby="profile-planned">
        <h2 className="profile__section" id="profile-planned">
          {t('profile.plannedHeading')}
        </h2>
        <Unreadable said={t('profile.plannedUnreadable')} reading={state.reading} onRetry={state.readAgain} />
      </section>
    )
  }

  if (state.status !== 'ready') {
    return null
  }

  const [[going, all], calendar] = state.data
  const planned = plannedBy(going, all, memberNumber, today).flatMap((race) => {
    const event = calendar.find((one) => one.id === race.eventId)

    /* A race the calendar does not serve has no event to lead to and is not drawn. */
    return event === undefined ? [] : [{ race, event }]
  })

  /* Nothing at all where he plans nothing (owner, 28.11.2026). */
  if (planned.length === 0) {
    return null
  }

  return (
    <Folded count={planned.length}>
      <div className="table-scroll">
        <table className="table profile__planned-table">
          <caption className="visually-hidden">{t('profile.plannedHeading')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('profile.columns.date')}</th>
              <th scope="col">{t('profile.columns.race')}</th>
              <th scope="col">{t('profile.columns.length')}</th>
              <th scope="col" className="table__hide-phone">
                {t('profile.columns.ascent')}
              </th>
              <th scope="col" className="table__hide-phone">
                {t('profile.columns.descent')}
              </th>
              <th scope="col">{t('profile.columns.points')}</th>
            </tr>
          </thead>
          <tbody>
            {planned.map(({ race, event }) => (
              <PlannedRow key={race.id} race={race} event={event} />
            ))}
          </tbody>
        </table>
      </div>
    </Folded>
  )
}

/**
 * The block of the planned races, FOLDED until the member opens it.
 *
 * Owner, 30.11.2026 (PDL, „Planirane trke na profilu su podrazumevano sklopljene"): „Zelim da na profilu
 * Planirane trke budu po default-u collapsed". The heading holds the button that opens it, the pattern of
 * a disclosure (`aria-expanded` on the button, `aria-controls` naming the panel), so the keyboard and a screen
 * reader get it from the element and nothing else. The panel is `hidden` while folded, which takes the table
 * out of the tab order and the reading order as well as out of sight. Headed the way every block of the
 * profile is (`profile__section`).
 */
function Folded({ count, children }: { count: number; children: ReactNode }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const panel = useId()

  return (
    <section className="profile__planned" aria-labelledby="profile-planned">
      <h2 className="profile__section" id="profile-planned">
        <button
          type="button"
          className="profile__planned-toggle"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setOpen((was) => !was)}
        >
          <span className="profile__planned-chevron" aria-hidden="true" />
          {/* The number of the planned races beside the heading, in the shape the heading of the results has it,
              „Trke 283" (`profile__count`, `CompetitorProfile.tsx`): said as one phrase, „Planirane trke 3", and
              drawn while the block is folded as well (owner, 30.11.2026, PDL „Uz naslov „Planirane trke” stoji
              broj"). It counts the rows the table draws, so a race the calendar does not serve is in neither. */}
          <span>
            {t('profile.plannedHeading')} <span className="profile__count">{count}</span>
          </span>
        </button>
      </h2>
      <div id={panel} hidden={!open}>
        {children}
      </div>
    </section>
  )
}

/** One planned race: the cells of a result, „Planirano" where the points stand. */
function PlannedRow({ race, event }: { race: Race; event: BtlEvent }) {
  const { locale, t } = useI18n()
  const measured = raceKind(race.kind) === 'length'

  return (
    <tr>
      <td>{formatShortDate(race.date, locale)}</td>
      <td>
        <Link to={`/${locale}/kalendar/${event.slug}`}>{race.name}</Link>
      </td>
      <td className="table__points">
        <span
          className={`profile__dot profile__dot--${measured ? race.category : 'unmeasured'}`}
          aria-hidden="true"
        />
        <span className="visually-hidden">
          {t(`category.${measured ? race.category : 'unmeasured'}`)}
          {': '}
        </span>
        {/* Only a race of a length says its length. A race of a time, which has no length fixed in advance and
            only a limit in hours, stands as the dot alone, the way a free race does, and not as „1 h" (owner,
            30.11.2026, PDL „Planirane trke na profilu su podrazumevano sklopljene"). Its dot is the violet of a
            race with no length (owner, 30.11.2026, PDL „Tacka na profilu za duzinu planirane trke"), as in the
            calendar, and not the blue of the short races. A free race has nothing to say there already
            (`data/raceLabel.ts`). */}
        {measured ? raceMeasure(race, locale, 2) : null}
      </td>
      <td className="table__hide-phone">{formatNumber(race.ascentM, locale)}</td>
      <td className="table__hide-phone">{formatNumber(race.descentM, locale)}</td>
      <td className="table__points">
        <span className="profile__planned-word">{t('profile.planned')}</span>
      </td>
    </tr>
  )
}
