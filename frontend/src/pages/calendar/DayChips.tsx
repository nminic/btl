import { Link } from 'react-router'
import { dotsAt } from '../../data/derive'
import type { BtlEvent, Race } from '../../data/types'
import { useI18n } from '../../i18n/useI18n'
import { useMembersGoing } from './MembersGoing'
/* For the five colours of `.length-dot`, which live in the table sheet because
   the results table draws them too (styles/table.css). Asked for here rather
   than left to the screen, since this file has no sheet of its own to ask
   through (ADL A7).

   That is the dots and not the chip. The rest of what this draws, `.chip` and
   the two names under it, is in Calendar.css and arrives the same borrowed way
   the dots used to: the screen around this one asks for it. Only table.css is
   read by the test that keeps this honest, so the rest is named in ADL A7 as
   still open rather than quietly fixed here. */
import '../../styles/table.css'

/**
 * The classes that say what kind of tile an event gets, the same for the one line of the page of a day (`chip`) and for the
 * tile of the month (`tile`, `MonthTile.tsx`), so the two cannot come to colour one event differently.
 *
 * A gathering and a training take a colour of their own, because they carry no lengths
 * and would otherwise read as a race whose distances nobody has entered yet (owner,
 * 23.08.2026). A race keeps the tile it always had, so it takes no modifier.
 *
 * And a featured event is gold over whichever of the three it is (owner, 12.11.2026:
 * „Kad su istaknuti događaji prikazani u kalendaru, neka cela pločica bude zlatna").
 * On top of the kind and not instead of it: the kind still decides the edge, its colour
 * and how wide it is (owner, the same evening; `pages/Calendar.css`, `.chip--featured`).
 *
 * **Gold is read off `highlighted` and never off `featured`** (owner, PDL 24.11.2026, „Istakni događaje"):
 * an event is highlighted by its own choice or by a league that highlights its events, the server works out
 * which, and both are drawn alike. `featured` is the event's own choice alone, which is what its form shows.
 */
export function tileClass(event: BtlEvent, base: 'chip' | 'tile'): string {
  return [
    base,
    event.kind === 'race' ? '' : `${base}--${event.kind}`,
    event.highlighted ? `${base}--featured` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

/**
 * One event on the page of its day: the name and the lengths it holds, on one line (owner, 31.07.2026).
 *
 * The month has a tile of its own since 27.12.2026, with the hour and the place under the name (`MonthTile.tsx`). This one
 * is left as it was: the order was about the page of the calendar.
 *
 * The dots are the same colours the ring and the results table use, one per length actually run there. Their names travel
 * with them, because a colour on its own says nothing to anybody who cannot separate two of them.
 */
export function EventChip({ event, races }: { event: BtlEvent; races: Race[] }) {
  const { locale, t } = useI18n()
  const lengths = dotsAt(event, races)
  /* How many members are going, for an active member and nobody else, and nothing where it is none (owner,
     28.11.2026; `MembersGoing.tsx`). */
  const going = useMembersGoing(event.id)

  return (
    <Link className={tileClass(event, 'chip')} to={`/${locale}/kalendar/${event.slug}`} title={event.name}>
      <span className="chip__name">{event.name}</span>
      {/* That it is singled out, in words, because the gold is the only thing that
          draws it (owner, 12.11.2026, „neka cela pločica bude zlatna"; WCAG 2.2
          SC 1.4.1). Spoken and not shown, which is the shape the tile's kind and the
          weekend of a day already take: a tile a seventh of the page wide has no room
          for a visible word, and the gold says it to whoever can see it. */}
      {event.highlighted && <span className="visually-hidden">, {t('calendar.featured')}</span>}
      {/* And the word beside the colour, for whoever cannot separate two of them
          (WCAG 2.2 SC 1.4.1). Only where the tile is not a race: a race is what
          the calendar is made of, and saying so on every one of them would be
          read out on every tile of every day. */}
      {event.kind !== 'race' && (
        <span className="visually-hidden">{t(`event.kind.${event.kind}`)}</span>
      )}
      <span className="chip__lengths">
        {/* Small, and BEFORE the dots (owner, 28.11.2026: „pre tačaka ispisuje sitnim brojem"). The figure is
            drawn and the sentence is said, so a reader who hears the tile hears what the figure counts. */}
        {going > 0 && (
          <span className="chip__going">
            <span aria-hidden="true">{going}</span>
            <span className="visually-hidden">{t('calendar.membersGoing', { count: going })}, </span>
          </span>
        )}
        {lengths.map((one) => (
          <span key={one} className={`length-dot length-dot--${one}`} aria-hidden="true" />
        ))}
        <span className="visually-hidden">
          {lengths.map((one) => t(`category.${one}`)).join(', ')}
        </span>
      </span>
    </Link>
  )
}
