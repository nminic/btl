import { useState } from 'react'
import { Link } from 'react-router'
import { raceLabel } from '../../data/raceLabel'
import type { BtlEvent, Race } from '../../data/types'
import { useI18n } from '../../i18n/useI18n'
import { EventCard } from './EventCard'

/**
 * THE WAY INTO THE FORM FOR A RESULT, which is asked for one race and never for an event: where the event had one, the
 * button leads there, and where it had more it opens the list of them on the spot.
 *
 * @param races   the races that have been run, in the order of the event
 * @param league  whoever checks results enters them for others (`EnterResults.tsx`), and a member his own
 *                (`ReportResult.tsx`)
 * @param besides every race of the event, for a member who has a result here and is offered the races he has none on:
 *                „Unesi rezultat" stands for each of them (owner, 23.08.2026), quieter than the way to rate the event
 */
export function EntryWay({
  event,
  races,
  league,
  besides,
}: {
  event: BtlEvent
  races: readonly Race[]
  league: boolean
  besides?: readonly Race[]
}) {
  const { locale, t } = useI18n()
  const look = besides === undefined ? 'button button--cta' : 'button button--secondary'
  const labelOf = (race: Race) => raceLabel(race, [...(besides ?? races)], locale)
  const [open, setOpen] = useState(false)
  const to = (race: Race) =>
    `/${locale}/kalendar/${event.slug}/${league ? 'rezultati' : 'prijava'}?trka=${String(race.id)}`
  const [only, ...others] = races

  if (only !== undefined && others.length === 0) {
    return (
      <Link
        className={look}
        to={to(only)}
        /* The one he has left is not the one the box beside it is about, so it is named. */
        aria-label={besides === undefined ? undefined : t('event.enterResultNamed', { race: labelOf(only) })}
      >
        {t('event.enterResult')}
      </Link>
    )
  }

  return (
    <div className="entry-way">
      <button type="button" className={look} aria-expanded={open} onClick={() => setOpen(!open)}>
        {t('event.enterResult')}
      </button>
      {open && (
        <ul className="entry-way__races">
          {races.map((race) => {
            const label = labelOf(race)

            return (
              <li key={race.id}>
                <Link to={to(race)} aria-label={t('event.enterResultNamed', { race: label })}>
                  {label}
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** „Trčao si ovde?", for a member who has no result here and whose season is open for one, and „Rezultati članova" for
 *  whoever enters them for others (PDL P9, 18.10. and 24.11.2026). A woman is asked „Trčala si ovde?" (owner,
 *  26.12.2026), and a reader whose gender the list does not say is asked as before. */
export function EntryBox({
  event,
  races,
  league,
  nobody,
  woman,
}: {
  event: BtlEvent
  races: readonly Race[]
  league: boolean
  /** Whether no member has a result here yet. */
  nobody: boolean
  /** Whether the reader is a woman. */
  woman: boolean
}) {
  const { t } = useI18n()
  const said = league
    ? [nobody && t('event.noResults'), t('event.after.entry.others')]
    : [
        t(nobody ? (woman ? 'event.after.entry.firstFemale' : 'event.after.entry.first') : 'event.after.entry.join'),
        event.kind !== 'unscored' && t('event.after.entry.scored'),
      ]

  return (
    <EventCard title={t(league ? 'event.results' : woman ? 'event.after.entry.askFemale' : 'event.after.entry.ask')}>
      <p className="event-words">{said.filter(Boolean).join(' ')}</p>
      <div className="event-acts">
        <EntryWay event={event} races={races} league={league} />
      </div>
    </EventCard>
  )
}
