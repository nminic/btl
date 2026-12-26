import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { PHONE_CALENDAR_ON } from '../app/phoneCalendarSwitch'
import { PHONE_CALENDAR_ADDRESS } from '../app/routes'
import { useToday } from '../clock/useClock'
import { DeletionSaid } from './admin/DeletionSaid'
import { EVENTS } from './admin/entityForms'
import { useMay } from './admin/rights'
import { EVENT_TABLE_PATH } from './admin/eventTableList'
import { Resource } from '../components/Resource'
import {
  defaultMonth,
  monthDays,
  monthDrawing,
  monthFrom,
  monthNumbers,
  shiftMonth,
} from '../data/derive'
import type { Drawn } from '../data/derive'
import type { Race } from '../data/types'
import { combinePair, useEvents, useRaces } from '../data/useResource'
import { formatDate, formatMonth, formatShortDate } from '../i18n/format'
import { useI18n } from '../i18n/useI18n'
import { EventChip, EventScale, HollowLane } from './calendar/DayChips'
import { LengthLegend } from './calendar/LengthLegend'
import './Calendar.css'
import { IntoGoogle } from './calendar/IntoGoogle'
import { MembersGoing } from './calendar/MembersGoing'
import { useFilterParams } from '../app/useFilterParams'
import { eventWasDeleted } from './eventDeleted'
import { isActiveMember } from '../roles/activeMemberOrAdministration'
import { useSession } from '../session/useSession'

/* How many events a day shows before the rest go to the day's own page (owner,
 * 31.07.2026). Five: a day with six is rare enough that sending it to a page of
 * its own costs almost nobody a click, and a day with twelve would otherwise
 * make its whole row twelve chips tall.
 *
 * **Five LINES and not five events since 21.09.2026**, when a multi-day event became
 * a bar across its days (PDL P35). A lane held open under a bar is a line and counts
 * as one, so the height this number was chosen for is the height it still buys; what
 * it no longer promises is that five events are always drawn, and the count on the
 * way to the day's own page says how many were not. Measured over the served file
 * that day: of 27 days the rule changes, exactly one crosses this number at all
 * (1 June 2019, five to six). */
const EVENTS_PER_DAY = 5

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7]

/**
 * One day of the month.
 *
 * The row is as tall as its tallest day and a day is as tall as what is on it
 * (owner, 31.07.2026). No cell of a fixed height and nothing scrolling inside a
 * day: a scroll bar inside a square a seventh of the page wide is a thing nobody
 * finds, and a fixed height meant either cutting a Saturday with four races or
 * giving every empty Tuesday room for four.
 *
 * Today is ringed in gold and is the only day that is, so the ring means one
 * thing. Saturday and Sunday carry the number in gold instead, which is the
 * owner's own proposal (04.08.2026): a weekend is what a runner looks for first,
 * and the two marks stay apart because one is a ring and the other is ink. A
 * weekend that is also today wears both.
 */
function Day({
  day,
  month,
  today,
  weekend,
  drawn,
  hidden,
  races,
  first,
}: {
  day: number
  month: string
  today: string
  /** Saturday or Sunday. */
  weekend: boolean
  /** What this day draws, in order: the lanes of the bars that cross it, then the
   *  events run on it alone. Worked out for the whole month at once, because a bar
   *  has to sit at the same height in every day it crosses (`data/derive.ts`). */
  drawn: Drawn[]
  /** How many events the day holds that did not fit. */
  hidden: number
  races: Race[]
  /** Which column the first of the month sits in, on the days it is the first. */
  first?: number
}) {
  const { locale, t } = useI18n()
  /* The same right that opens the events screen itself, asked here so the
     shortcut and the screen it leads to can never disagree about who may use
     them (PDL P10, 12.08.2026). */
  const may = useMay()
  const date = `${month}-${String(day).padStart(2, '0')}`

  return (
    <div
      className={[
        'day',
        date === today ? 'day--today' : '',
        weekend ? 'day--weekend' : '',
        first === undefined ? '' : 'day--first',
      ]
        .filter(Boolean)
        .join(' ')}
      style={first === undefined ? undefined : { '--day-start': first }}
    >
      {/* The number is not a control any more. Pressing a day used to open a
          panel under the whole grid, which on a telephone is under everything,
          so it looked like nothing had happened. What leads somewhere is the
          event, and the day itself only when it holds more than fits. */}
      {/* Both marks are spoken as well as drawn: a colour cannot be the only
          way to know which day it is (WCAG 2.2 SC 1.4.1), and below tablet width
          the days stack with no column headings over them, so the ink is the
          only thing left saying that a day is a weekend at all. */}
      <span className="day__number">
        {day}
        {date === today && <span className="visually-hidden">, {t('calendar.today')}</span>}
        {weekend && <span className="visually-hidden">, {t('calendar.weekend')}</span>}
      </span>

      {/* A way into the form with this day already in it (owner, 12.08.2026),
          for the two people who build the calendar and nobody else. A visitor is
          not shown a control that would answer „this is not for you", which is
          the rule the screen of moderators keeps as well (PDL P28a).

          Its name carries the date, because ten of these stand on one screen and
          „Nov događaj" ten times over is ten identical names in a list of
          controls (WCAG 2.2 SC 2.4.6). Drawn as a plus and read as a sentence:
          the sign is `aria-hidden`, so the two cannot disagree (SC 2.5.3). */}
      {may(`entity:${EVENTS.id}`) && (
        <Link
          className="day__add"
          to={`/${locale}/${EVENT_TABLE_PATH}?nov=${date}`}
          aria-label={t('calendar.addOnDay', { date: formatShortDate(date, locale) })}
        >
          <span aria-hidden="true">{'+'}</span>
        </Link>
      )}

      {/* A bar across several days, a day of its own, or a lane held open under a
          bar. Keyed by the event where there is one and by the lane where there is
          not: a hollow lane has no identity of its own, and its place in the day IS
          what it is (`data/derive.ts`). */}
      {drawn.map((one, lane) =>
        one.at === 'hollow' ? (
          <HollowLane key={`lane-${lane}`} />
        ) : one.at === 'scale' ? (
          <EventScale key={one.event.id} piece={one} races={races} />
        ) : (
          <EventChip key={one.event.id} event={one.event} races={races} />
        ),
      )}

      {hidden > 0 && (
        <Link className="day__more" to={`/${locale}/kalendar/dan/${date}`}>
          {t('calendar.more', { count: hidden })}
          <span className="visually-hidden">, {formatDate(date, locale)}</span>
        </Link>
      )}
    </div>
  )
}

/**
 * The arrow on a step, drawn rather than typed.
 *
 * It was the characters &#8249; and &#8250;, and they sit low in their own line
 * box: measured on the page, their ink was four pixels below the middle of the
 * button while the word "Danas" beside them was half a pixel above it, which is
 * exactly the row not lining up that the owner reported (03.08.2026). Nothing
 * about the box was wrong; the glyph is drawn where the font says, and no amount
 * of centring the box moves the ink inside it.
 *
 * A path is centred because it is drawn centred, in the same shape and the same
 * stroke as the caret in the header (src/app/LanguageMenu.tsx). It carries no
 * name: the button around it has one, and a symbol is a drawing rather than a
 * label.
 */
function Chevron({ back = false }: { back?: boolean }) {
  return (
    <svg
      className="calendar__chevron"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={back ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} />
    </svg>
  )
}

/** The way to the page a member subscribes his phone from, drawn to a member whose fee stands and to nobody else (owner,
 *  25.12.2026: „Dugme na strani Kalendar i posebna strana"). */
function IntoThePhone() {
  const { locale, t } = useI18n()

  return (
    <p className="calendar__phone">
      <Link className="button button--secondary button--compact" to={`/${locale}/${PHONE_CALENDAR_ADDRESS}`}>
        <svg
          viewBox="0 0 24 24"
          width="17"
          height="17"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M8 3v4M16 3v4M3 10h18M12 13v5M9.5 15.5h5" />
        </svg>
        <span>{t('phoneCalendar.title')}</span>
      </Link>
    </p>
  )
}

export function Calendar() {
  const { locale, t } = useI18n()
  const { signedIn, memberNumber } = useSession()
  const [params, setParams] = useFilterParams()
  const state = combinePair(useEvents(), useRaces())
  const today = useToday()
  const arrived = useLocation().state
  const [said, setSaid] = useState(() => (eventWasDeleted(arrived) ? t('admin.eventGone') : ''))

  return (
    <div className="calendar rankings--tooled">
      {/* Outside the Resource: a screen that says nothing at all while it waits
          is the one thing every other screen here avoids. */}
      <h1>{t('calendar.title')}</h1>

      {/* „Događaj je obrisan, sa svojim trkama i rezultatima.", for whoever was brought here by the deletion of an event from
          its own page (PDL, 25.10.2026). Drawn only while there is something to say, for the reason `Teams.tsx` gives. */}
      {said !== '' && <DeletionSaid said={said} clear={setSaid} />}

      {/* The number of members going on each tile, for an active member (owner, 28.11.2026). */}
      <MembersGoing>
      <Resource state={state}>
        {([events, races]) => {
          const month = monthFrom(params.get('mesec'), defaultMonth(events, today))
          const { year, index } = monthNumbers(month)
          const { offset } = monthDays(year, index)
          /* Worked out for the whole month in one go rather than day by day, and
             that is the shape of the thing rather than a saving: a bar has to sit at
             the same height in every day it crosses, so which lane it takes is a fact
             about the month and cannot be decided inside one day (PDL P35). */
          const drawing = monthDrawing(events, races, year, index, EVENTS_PER_DAY)

          return (
            <>
              {/* The month, then the two steps, then Danas, level with the
                  heading at the far right (owner, 05.08.2026). It stood under
                  the heading in the other order until then, on its own line.
                  Read as it is written it is the three things in the order a
                  reader wants them: where am I, one month either way, back to
                  today.

                  The steps are arrows and nothing else, so each carries a name
                  of its own: a symbol is a drawing and a drawing is not a
                  label. */}
              <div className="calendar__bar rankings__head-tool">
                <h2 className="calendar__month">{formatMonth(month, locale)}</h2>
                <button
                  type="button"
                  className="calendar__step"
                  aria-label={t('calendar.previousMonth')}
                  onClick={() => setParams({ mesec: shiftMonth(month, -1) })}
                >
                  <Chevron back />
                </button>
                <button
                  type="button"
                  className="calendar__step"
                  aria-label={t('calendar.nextMonth')}
                  onClick={() => setParams({ mesec: shiftMonth(month, 1) })}
                >
                  <Chevron />
                </button>
                <button
                  type="button"
                  className="calendar__today"
                  /* Nothing to go back to when it is already here. Disabled
                     rather than hidden, so the row does not change shape under
                     somebody stepping through the months. */
                  disabled={month === today.slice(0, 7)}
                  onClick={() => setParams({ mesec: today.slice(0, 7) })}
                >
                  {t('calendar.today')}
                </button>
              </div>

              {/* Nothing is said about a month with no events in it (owner,
                  04.08.2026: "Ne treba da šetam mesec gore dole zbog tog
                  disclaimera"). The empty grid says it, and the sentence moved
                  the grid down a line every time somebody stepped past a quiet
                  month. The widget on the front page keeps its own, because
                  there the alternative is a card with nothing in it at all. */}

              {PHONE_CALENDAR_ON && isActiveMember(signedIn) && <IntoThePhone />}

              {isActiveMember(signedIn) && <IntoGoogle reader={String(memberNumber)} />}

              <div className="calendar__grid">
                {WEEKDAYS.map((weekday) => (
                  <div key={weekday} className="calendar__weekday">
                    {t(`calendar.weekdays.${weekday}`)}
                  </div>
                ))}

                {drawing.map(({ day, drawn, hidden }) => (
                  <Day
                    key={day}
                    day={day}
                    month={month}
                    today={today}
                    drawn={drawn}
                    hidden={hidden}
                    races={races}
                    /* Which day of the week it is, worked out from the column the
                       month starts in: the week runs from Monday, so the last two
                       of the seven are the weekend. */
                    weekend={(offset + day - 1) % 7 >= 5}
                    /* The first of the month carries which column it belongs in
                       and the rest follow it. Nothing is drawn for the days of
                       the month before or the month after: they were squares of
                       nothing, and they read as days with nothing on rather than
                       as days of another month.

                       The column is handed to CSS as a value and applied there,
                       never here. Written straight onto the element it placed
                       day one in column six on a telephone as well, where there
                       is no seven column grid to be in: the implicit grid then
                       grew six columns to hold it and the month spilled a
                       thousand pixels off the side of the screen. */
                    first={day === 1 ? offset + 1 : undefined}
                  />
                ))}
              </div>

              <LengthLegend />
            </>
          )
        }}
      </Resource>
      </MembersGoing>
    </div>
  )
}
