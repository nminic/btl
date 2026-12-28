import { useId } from 'react'
import { useEvents } from '../../data/useResource'
import { editionsOf } from '../../data/editions'
import { byStart } from '../../data/startOrder'
import type { BtlEvent } from '../../data/types'
import { formatDayInSentence } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { CalendarLeaf } from './CalendarLeaf'

/** As many as one row of a wide screen holds; a telephone draws the first four of them (`EventPage.css`). */
const MOST = 6

/**
 * „SLEDEĆI TERMINI" of an event with no races, a training or a gathering that repeats (the approved draft, 26.12.2026): this
 * date and the ones after it, each a leaf of the calendar, with this one framed in gold.
 *
 * The dates of one series are told by what an event was copied from, in both directions, since the next training is a copy
 * of this one and this one a copy of the last (`data/editions.ts`). Nothing where no other date is ahead.
 */
export function NextDates({ event, today }: { event: BtlEvent; today: string }) {
  const { locale, t } = useI18n()
  const events = useEvents()
  const title = useId()

  /* Another way of saying what the calendar already says, so it holds no box open while it is read and says nothing where it
     cannot be: the page above it has said that. */
  if (events.status !== 'ready') {
    return null
  }

  const ahead = datesAhead(events.data, event, today)

  if (ahead.every((one) => one.id === event.id)) {
    return null
  }

  return (
    <section className="profile__card" aria-labelledby={title}>
      <div className="event-page__box-head">
        <h2 className="profile__card-title" id={title}>
          {t('event.nextDates')}
        </h2>
      </div>
      <ul className="event-dates">
        {ahead.map((one) => (
          <li key={one.id} aria-current={one.id === event.id ? 'date' : undefined}>
            <CalendarLeaf days={{ first: one.date, last: one.date }} small />
            <span className="visually-hidden">{formatDayInSentence(one.date, locale)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** This date and the ones of the series after it, as far as they are still ahead, the soonest first. */
function datesAhead(events: BtlEvent[], event: BtlEvent, today: string): BtlEvent[] {
  const oldest = editionsOf(events, event.id).at(-1)?.id

  return events
    .filter((one) => one.date >= today && one.date >= event.date && editionsOf(events, one.id).at(-1)?.id === oldest)
    .sort((left, right) => byStart(left, right))
    .slice(0, MOST)
}
