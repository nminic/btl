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
 */
export function EntryWay({ event, races, league }: { event: BtlEvent; races: readonly Race[]; league: boolean }) {
  const { locale, t } = useI18n()
  const [open, setOpen] = useState(false)
  const to = (race: Race) =>
    `/${locale}/kalendar/${event.slug}/${league ? 'rezultati' : 'prijava'}?trka=${String(race.id)}`
  const [first] = races

  if (first === undefined) {
    return null
  }

  if (races.length === 1) {
    return (
      <Link className="button button--cta" to={to(first)}>
        {t('event.enterResult')}
      </Link>
    )
  }

  return (
    <div className="entry-way">
      <button type="button" className="button button--cta" aria-expanded={open} onClick={() => setOpen(!open)}>
        {t('event.enterResult')}
      </button>
      {open && (
        <ul className="entry-way__races">
          {races.map((race) => {
            const label = raceLabel(race, [...races], locale)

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
 *  whoever enters them for others (PDL P9, 18.10. and 24.11.2026). */
export function EntryBox({
  event,
  races,
  league,
  nobody,
}: {
  event: BtlEvent
  races: readonly Race[]
  league: boolean
  /** Whether no member has a result here yet. */
  nobody: boolean
}) {
  const { t } = useI18n()
  const said = league
    ? [nobody && t('event.noResults'), t('event.after.entry.others')]
    : [
        t(nobody ? 'event.after.entry.first' : 'event.after.entry.join'),
        event.kind !== 'unscored' && t('event.after.entry.scored'),
      ]

  return (
    <EventCard title={league ? t('event.results') : t('event.after.entry.ask')}>
      <p className="event-words">{said.filter(Boolean).join(' ')}</p>
      <div className="event-acts">
        <EntryWay event={event} races={races} league={league} />
      </div>
    </EventCard>
  )
}
