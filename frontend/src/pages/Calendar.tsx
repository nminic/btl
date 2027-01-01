import { useRef, useState, type RefObject } from 'react'
import { Link, useLinkClickHandler, useLocation } from 'react-router'
import { PHONE_CALENDAR_ON } from '../app/phoneCalendarSwitch'
import { PHONE_CALENDAR_ADDRESS } from '../app/routes'
import { useToday } from '../clock/useClock'
import { DeletionSaid } from './admin/DeletionSaid'
import { Resource } from '../components/Resource'
import { defaultMonth, isWithinTheCalendar, monthFrom, shiftMonth } from '../data/derive'
import { combinePair, useEvents, useRaces } from '../data/useResource'
import { formatMonth } from '../i18n/format'
import { useI18n } from '../i18n/useI18n'
import { LengthLegend } from './calendar/LengthLegend'
import './Calendar.css'
import { MembersGoing } from './calendar/MembersGoing'
import { MonthAgenda, MonthGrid } from './calendar/Month'
import { useAgenda } from './calendar/monthShape'
import { useFilterParams } from '../app/useFilterParams'
import { eventWasDeleted } from './eventDeleted'
import { isActiveMember } from '../roles/activeMemberOrAdministration'
import { useSession } from '../session/useSession'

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
 * name: the link around it has one, and a symbol is a drawing rather than a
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

/** A month of this screen as an address. The steps are links and not buttons so that a search engine, which follows nothing
 *  but addresses, walks the months as a reader does (owner, 01.01.2027: „Kreni sa vezama između trka").
 *
 *  None of them is draggable: a browser takes a press that slides a few pixels for the drag of a link and gives no click,
 *  where the buttons these were changed the month. */
const addressOf = (month: string) => `?mesec=${month}`

/**
 * THE WAY ON AT THE END OF THE LIST, so nobody scrolls back up for it; the reader is taken to the top of the next month and
 * stands on its arrow.
 *
 * The router's own handler goes first, and is not left to the link. It writes down how far down the page stood, so it has
 * to do that before the page is moved, or Back would come to the top of the month and not to where it was left. And it says
 * whose press this is: one with Ctrl, Cmd, Shift or Alt is the browser's, opens elsewhere and moves nothing here.
 */
function Following({ month, rel, arrow }: { month: string; rel?: string; arrow: RefObject<HTMLAnchorElement | null> }) {
  const { locale, t } = useI18n()
  const follow = useLinkClickHandler(addressOf(month), { preventScrollReset: true })

  return (
    <Link
      className="calendar__following"
      draggable={false}
      to={addressOf(month)}
      rel={rel}
      onClick={(pressed) => {
        follow(pressed)

        if (pressed.defaultPrevented) {
          window.scrollTo(0, 0)
          arrow.current?.focus({ preventScroll: true })
        }
      }}
    >
      <span>
        <span className="visually-hidden">{t('calendar.nextMonth')},</span>{' '}
        <span className="calendar__following-month">{formatMonth(month, locale)}</span>
      </span>
      <Chevron />
    </Link>
  )
}

export function Calendar() {
  const { locale, t } = useI18n()
  const { signedIn } = useSession()
  const [params, setParams] = useFilterParams()
  const state = combinePair(useEvents(), useRaces())
  const today = useToday()
  const agenda = useAgenda()
  const nextStep = useRef<HTMLAnchorElement>(null)
  const arrived = useLocation().state
  const [said, setSaid] = useState(() => (eventWasDeleted(arrived) ? t('admin.eventGone') : ''))

  return (
    <div className={agenda ? 'calendar calendar--agenda rankings--tooled' : 'calendar rankings--tooled'}>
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
          const previous = shiftMonth(month, -1)
          const following = shiftMonth(month, 1)
          /* A reader may step on for ever; a search engine is told where the calendar ends. */
          const relOf = (one: string) => (isWithinTheCalendar(one, events, races) ? undefined : 'nofollow')
          const Month = agenda ? MonthAgenda : MonthGrid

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
                <h2 className="calendar__month" aria-live="polite">{formatMonth(month, locale)}</h2>
                {/* `preventScrollReset`, as `useFilterParams` says it: another month is not an arrival. */}
                <Link
                  className="calendar__step"
                  draggable={false}
                  aria-label={t('calendar.previousMonth')}
                  to={addressOf(previous)}
                  rel={relOf(previous)}
                  preventScrollReset
                >
                  <Chevron back />
                </Link>
                <Link
                  ref={nextStep}
                  className="calendar__step"
                  draggable={false}
                  aria-label={t('calendar.nextMonth')}
                  to={addressOf(following)}
                  rel={relOf(following)}
                  preventScrollReset
                >
                  <Chevron />
                </Link>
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

              {/* By the month, so a box opened over one month never stands over the next. */}
              <Month key={month} month={month} today={today} events={events} races={races} />

              {agenda && <Following month={following} rel={relOf(following)} arrow={nextStep} />}

              <LengthLegend month />
            </>
          )
        }}
      </Resource>
      </MembersGoing>
    </div>
  )
}
