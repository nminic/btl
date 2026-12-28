import { Link } from 'react-router'
import { countryName } from '../../data/countryName'
import { dotsAt } from '../../data/derive'
import { startClock } from '../../data/startClock'
import { townShown } from '../../data/townShown'
import type { BtlEvent, Race } from '../../data/types'
import { formatClock } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { tileClass } from './DayChips'
import { GoingTick, PersonMark } from './marks'
import { useWhoGoes } from './MembersGoing'
import type { Held } from './TimetableBox'
/* For the colours of `.length-dot` (ADL A7). */
import '../../styles/table.css'
import './Month.css'

/**
 * ONE EVENT ON THE CALENDAR (owner, 27.12.2026: „Kreni sa izradom sređene mreže, sa satom i mestom"): its name in full, and
 * under it the hour of the first start and the town with its country, the dots of its lengths on the right and the number
 * of members going under them („Može li broj ljudi ispod tačkica, u redu gde su vreme i mesto? Taman se prištedi prostor").
 *
 * The same order that turned over two older ones: a tile is no longer one line (31.07.2026) and a name is never cut
 * (22.09.2026). The page of one day keeps the one line it had (`EventChip`).
 *
 * How the parts are set out is the sheet's and goes by the width of the column the tile stands in (`Month.css`); what it
 * says is here and is the same in every one.
 */
export function MonthTile({
  event,
  races,
  day,
  whole,
  range = '',
  held,
}: {
  event: BtlEvent
  /** The event's own races, of all its days. */
  races: readonly Race[]
  /** The day whose first start is written. */
  day: string
  /** Whether the lengths are of the whole event, as on a bar over all its days, or of that day alone. */
  whole: boolean
  /** The days of an event of more than one, in words. */
  range?: string
  held: Held
}) {
  const { locale, t } = useI18n()
  const { counts, events } = useWhoGoes()
  const at = formatClock(startClock(event, races, day))
  const lengths = dotsAt(event, whole ? races : races.filter((race) => race.date === day))
  const going = counts.get(event.id) ?? 0
  const mine = events.has(event.id)

  return (
    <Link
      {...held}
      className={[
        tileClass(event, 'tile'),
        mine && 'tile--mine',
        at === '' && 'tile--no-hour',
        lengths.length === 0 && 'tile--no-lengths',
        going === 0 && 'tile--no-count',
      ]
        .filter(Boolean)
        .join(' ')}
      to={`/${locale}/kalendar/${event.slug}`}
    >
      <span className="tile__name">
        {mine && <GoingTick />}
        {event.name}
        {/* What the colours say, in words, for whoever does not see them (WCAG 2.2 SC 1.4.1). A scored race is what the
            calendar is made of and is not named on every tile. */}
        <span className="visually-hidden">
          {[
            mine && t('calendar.mine'),
            event.kind !== 'race' && t(`event.kind.${event.kind}`),
            event.highlighted && t('calendar.featured'),
            range,
          ]
            .filter(Boolean)
            .map((one) => `, ${String(one)}`)
            .join('')}
        </span>
      </span>{' '}
      <span className="tile__note">
        {at !== '' && <span className="tile__at">{at}</span>}{' '}
        {event.city !== '' && (
          <span className="tile__place">
            {townShown(event.city, event.country, locale)}
            {/* The two letters for the eye and the name of the country for the ear. */}
            {event.country !== '' && (
              <>
                <span aria-hidden="true">, {event.country}</span>
                <span className="visually-hidden">, {countryName(event.country)}</span>
              </>
            )}
          </span>
        )}
      </span>{' '}
      {lengths.length > 0 && (
        <span className="tile__lengths">
          {lengths.map((one) => (
            <span key={one} className={`length-dot length-dot--${one}`} aria-hidden="true" />
          ))}
          <span className="visually-hidden">{lengths.map((one) => t(`category.${one}`)).join(', ')}</span>
        </span>
      )}{' '}
      {going > 0 && (
        <span className="tile__going">
          <PersonMark />
          <span aria-hidden="true">{going}</span>
          <span className="visually-hidden">{t('calendar.membersGoing', { count: going })}</span>
        </span>
      )}
    </Link>
  )
}
