import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { PageMeta } from '../app/PageMeta'
import { belgradeDay } from '../clock/context'
import { useToday } from '../clock/useClock'
import { useWasAhead } from '../clock/useSecondsTo'
import { Markdown } from '../components/Markdown'
import { Resource } from '../components/Resource'
import { daysOf, momentOf, ranOnTheLastDay, type EventDays, type EventMoment } from '../data/eventDays'
import { kindHasRaces } from '../data/types'
import type { BtlEvent, Race, Result, ShownText } from '../data/types'
import { useEveryResult } from '../data/unscoredResults'
import { useEventsInTheReadersLanguage, useRaces, type ResourceState } from '../data/useResource'
import { useI18n } from '../i18n/useI18n'
import { useRole } from '../roles/useRole'
import { useSession } from '../session/useSession'
import { HOW_LONG_THE_DOOR_WAITS } from '../session/useTheServersSession'
import { AfterTheRace, EventResults, useAfterTheRace, type AllThatRan } from './event/AfterTheRace'
import { EarlierRunnings } from './event/EarlierRunnings'
import { EventActions } from './event/EventActions'
import { EventComments } from './event/EventComments'
import { EventHead } from './event/EventHead'
import { eventInTheHead } from './event/eventInTheHead'
import { readsWhoIsGoing, WhoIsGoing } from './event/GoingToEvent'
import { NextDates } from './event/NextDates'
import { RacesAhead } from './event/RacesAhead'
import { useRunDeletion, type RunDeletion } from './event/runDeletion'
import { StartLanes } from './event/StartLanes'
import './Profile.css'
import './event/EventPage.css'

/** What the reader is shown of the description: what the server said, or the words as written where it said nothing (an
 *  answer that carries no `descriptionShown` is one asked in no language). */
function shownOf(event: BtlEvent): ShownText {
  return event.descriptionShown ?? { text: event.description, language: null, machine: false }
}

export function EventDetail() {
  const { locale, t } = useI18n()
  const { slug } = useParams()
  const events = useEventsInTheReadersLanguage()
  /* Asked for with the event and not after it: read below, by a page that is mounted once the event has come, they would
     be a second round trip on every opening. Read for what they are worth rather than waited for: the head must not hold
     up the name and the date. */
  const races = useRaces()
  /* For the deletion, which takes what hangs off the event with it, for whether the reader ran here and for how many
     members did: all of it is about a run whichever list serves it, so an unscored event's are counted too
     (`useEveryResult`). */
  const results = useEveryResult()

  return (
    <Resource state={events}>
      {(all) => {
        const event = all.find((one) => one.slug === slug)

        if (event === undefined) {
          return <h1>{t('event.notFound')}</h1>
        }

        return (
          <>
            {/* An event is shared as a link far more often than it is browsed to, so its days and its town are in the
                title. The races say the days of it, so they are waited for. */}
            {races.status !== 'loading' && (
              <PageMeta {...eventInTheHead(event, races.status === 'ready' ? races.data : [], t, locale)} />
            )}

            {/* One page per event: what was said or chosen on one is not carried to another, where the router would
                otherwise keep the same page and only hand it the other event. */}
            <EventPage key={event.id} event={event} races={races} results={results} />
          </>
        )
      }}
    </Resource>
  )
}

/**
 * THE PAGE OF ONE EVENT, which is one of three by the day it is read on (owner, 26.12.2026, the approved draft): what is
 * worth knowing before it, on its day, and once it has been run, which is already on its last day once a run of that day is
 * in (owner, 26.12.2026). Both orders are written out below, one under the
 * other, so what stands where is read here and nowhere else.
 *
 * What every page has is the head over everything and, under the boxes, the results and the comments; what stands
 * between them is a stack with one gap (`event-page__stack`, `event/EventPage.css`), and boxes that share a row on a wide
 * screen stand in `event-page__pair`.
 */
function EventPage({
  event,
  races,
  results,
}: {
  event: BtlEvent
  races: ResourceState<Race[]>
  results: ResourceState<Result[]>
}) {
  const portalDay = useToday()
  const deletion = useRunDeletion(event.kind === 'unscored')
  const entered = races.status === 'ready' ? races.data : []
  const days = daysOf(event, entered)
  /* AN EVENING WEST OF HERE STARTS AFTER BELGRADE'S MIDNIGHT: the day of its race is over in Belgrade and nobody has set
     off. Opened before the first start, which the server says by the clock of the place (`startsAt`), the page is that of
     the last day until the day of that start is over in Belgrade, and from then on it moves on as any page left open. */
  const toStart = useWasAhead(event.startsAt)
  const today =
    toStart && portalDay > days.last && portalDay <= belgradeDay(new Date(event.startsAt)) ? days.last : portalDay
  const ran = results.status === 'ready' && ranOnTheLastDay(event, days, entered, results.data)
  const moment = momentOf(days, today, ran)
  /* Nothing of races at all for a gathering or a training (owner, 23.08.2026: such an event „i dalje stoji u kalendaru,
     može se otvoriti, i pokazuje detalje, opis i link ka strani organizatora ako postoji, ali bez trka"). */
  const hasRaces = kindHasRaces(event.kind)

  /* Which day is the last the races say, so from the day of the event on the page under the head is not drawn until they
     are in, whether or not the results are: with them still on their way today can turn out to be the last day or one
     past it, and a page drawn would be taken away. On the last day the runs say which page this is, so it waits for them
     as well. Before the day of the event nothing waits, and neither does a read that failed: the page of the day is drawn
     and the results say that they could not be read. */
  const undecided =
    (today >= event.date && races.status === 'loading') || (today === days.last && results.status === 'loading')
  const waits = hasRaces && undecided
  /* What the page is taken for while it is waited for, by the calendar alone: on a day of the event, that it is today.
     The figure keeps the height of that one and the lanes are titled for it, so that nothing moves where the runs turn out
     to leave it so. */
  const taken = waits ? (today > days.last ? 'after' : 'during') : moment
  /* Races that are still not in after that long say nothing about the days, so the first day is said as the event
     carries it: a read that hangs does not leave the page without a date. */
  const racesLate = useLate(hasRaces && races.status === 'loading')

  /* The head is drawn while the page is waited for, the leaf, the name and the line under it, so the name stands where it
     will stand: on the day of the event as on a day after it, since that is the day members stand on a weak network. The
     figure of the moment and what can be done with the event keep their place and are not shown (`EventHead.tsx`,
     `held`): neither is known yet. What stands under it is `UnderTheHead`.

     WHAT HAS NOT COME IS NOT SAID AND KEEPS ITS PLACE. Without the races only the first day is known, so the number on
     the leaf and the day of the week wait for them; without the results, how many ran and what can be done with the event
     wait, so that the name stays where it is when they come. */
  const eventRead = races.status === 'ready' && results.status === 'ready'
  const failed = races.status === 'error' || results.status === 'error'
  /* A read that ends in a refusal takes the buttons away, and from the day of the event, when the head is drawn while it
     is waited for, their room is kept, as the room of the figure is (`EventHead.tsx`), so the name is not moved by it. */
  const roomLeft = failed && today >= event.date

  return (
    <div className="profile event-page">
      <div className="event-page__stack">
        <EventHead
          event={event}
          days={days}
          moment={taken}
          today={today}
          results={results.status === 'ready' ? results.data : null}
          held={waits}
          daysAwaited={hasRaces && races.status === 'loading' && !racesLate}
          figureAwaited={hasRaces && results.status === 'loading'}
          actionsAwaited={!eventRead && !failed}
          refused={roomLeft}
        >
          {/* The buttons wait for the races and the results, and this is not impatience: they act on both. Deleting
              takes them with it and copying carries them across, and drawn against what had not loaded yet the question
              said "and 0 of its races". The way to the form that changes the event acts on neither and waits with them
              all the same, so the row is drawn once and not grown by a control that arrives after the others. */}
          {/* While the page is waited for they are only the room they will take, shown to nobody and not pressed. */}
          {(!failed || roomLeft) && (
            <EventActions
              event={event}
              races={entered}
              results={results.status === 'ready' ? results.data : []}
              rates={!waits && moment !== 'after'}
            />
          )}
        </EventHead>

        {hasRaces ? (
          <UnderTheHead
            event={event}
            races={races}
            days={days}
            today={today}
            moment={taken}
            waits={waits}
            deletion={deletion}
          />
        ) : (
          <>
            <Description event={event} />
            <NextDates event={event} today={today} />
          </>
        )}
      </div>

      {hasRaces && !waits && <EventResults event={event} moment={moment} deletion={deletion} />}

      {/* At the foot of the event, which is where the owner put it (06.08.2026): a reader looks at the races and the
          results first, and what other people thought of it after.

          Nothing at all before the race, for the reason the results above give: nobody can rate a race that has not
          been run, so "Za ovaj događaj još nema komentara." would stand on every screen of next season's calendar and
          would mean only "not yet". */}
      {hasRaces && !waits && <EventComments eventId={event.id} date={event.date} />}
    </div>
  )
}

/**
 * WHAT STANDS UNDER THE HEAD OF AN EVENT OF RACES: the words about it, the races, the boxes of its day, and whatever of
 * that is still being read.
 *
 * ONE RULE, KEPT IN ONE PLACE: WHAT WAS DRAWN OF THIS EVENT STAYS UNTIL THE PAGE THAT TAKES ITS PLACE IS DRAWN, however the
 * reads end meanwhile. So `stand` remembers that the words and the races were drawn, and is not worked out from how the
 * reads stand. Until then a page not yet read is a circle and nothing else, since what is drawn over the words would push
 * them down. Once it is late the words and the races stand over the circle; a read that fails before that is said first,
 * where a telephone shows it, and they stand under it. Another event is another page (`key`, above), with nothing drawn.
 *
 * The words, the races and what is being read are each one element of one list on every page, so a reader in the words or on
 * the button that asks again keeps the keyboard when they change places.
 *
 * On the page of the day nothing is read here, so the node the keyboard is put on after asking again (`Resource.tsx`)
 * says the name of the event: the results of that page stand further down, under the boxes, with a name of their own.
 *
 * @param moment which page it is, or, while `waits`, which it is taken for: the races are titled for it, so that nothing
 *   moves where the runs turn out to leave it so
 * @param waits whether it is not known yet which page this is
 */
function UnderTheHead({
  event,
  races,
  days,
  today,
  moment,
  waits,
  deletion,
}: {
  event: BtlEvent
  races: ResourceState<Race[]>
  days: EventDays
  /** The day the page of this event is read on, which the head is told as well. */
  today: string
  moment: EventMoment
  waits: boolean
  deletion: RunDeletion
}) {
  const { t } = useI18n()
  const { signedIn } = useSession()
  const { role } = useRole()
  const read = useAfterTheRace(event, deletion)
  /* The page of the day does not wait for this read: the table under it says how it ended. */
  const ofTheDay = !waits && moment !== 'after'
  const drawn = ofTheDay || read.status === 'ready'
  const late = useLate(!drawn)
  /* Where the words stand to what is read, over it or under it, and nothing while they have not been drawn. */
  const [stand, setStand] = useState<'over' | 'under' | null>(null)
  const unread = stand ?? (late ? 'over' : read.status === 'error' ? 'under' : null)
  const stands = ofTheDay ? 'over' : drawn ? 'under' : unread

  if (stands !== stand) {
    setStand(stands)
  }

  const reading = (
    <Resource<AllThatRan | null>
      key="reading"
      state={ofTheDay ? NOTHING_TO_READ : read}
      inline
      label={waits ? undefined : ofTheDay ? event.name : t('event.results')}
    >
      {(all) =>
        all !== null && (
          <AfterTheRace
            event={event}
            days={days}
            deletion={deletion}
            lanes={<StartLanes event={event} days={days} moment={moment} today={today} going={null} />}
            read={all[0]}
            editions={all[1]}
            courses={all[2]}
          />
        )
      }
    </Resource>
  )

  return (
    /* WHO IS GOING TO EACH RACE, for an active member and the administration (owner, 28.11.2026, PDL P6, „Najava
       dolaska ide na nivo TRKE"; readers of 03.10.2026). Nobody else is drawn it and nothing is asked of the server for
       him (`event/GoingToEvent.tsx`). One answer for the lanes and for the boxes under them, which open on the race the
       reader is going to. */
    <WhoIsGoing reads={ofTheDay && readsWhoIsGoing(role, signedIn)}>
      {(going) => (
        <>
          {stands !== 'over' && reading}
          {stands !== null && <Description key="said" event={event} stands={stands} />}
          {/* While the page is waited for the races say what they are, which is true whatever the runs say, and nothing can
              be done on them (`StartLanes.tsx`, `bare`). Once it has been run they are the page's own. */}
          {(ofTheDay || (!drawn && stands !== null && races.status === 'ready')) && (
            <StartLanes key="races" event={event} days={days} moment={moment} today={today} going={going} bare={!drawn} />
          )}
          {stands === 'over' && reading}
          {ofTheDay && races.status === 'ready' && (
            <>
              <RacesAhead event={event} races={races.data} today={today} going={going}>
                <EarlierRunnings event={event} races={races.data} place="pair" going={going} />
              </RacesAhead>
              <EarlierRunnings event={event} races={races.data} place="under" going={going} />
            </>
          )}
        </>
      )}
    </WhoIsGoing>
  )
}

const NOTHING_TO_READ = { status: 'ready', data: null } as const

/** Whether a wait has gone on for as long as the portal waits before it draws without the answer
 *  (`HOW_LONG_THE_DOOR_WAITS`). */
function useLate(waiting: boolean): boolean {
  const [late, setLate] = useState(false)

  useEffect(() => {
    if (!waiting) {
      return
    }

    const bound = setTimeout(() => setLate(true), HOW_LONG_THE_DOOR_WAITS)

    return () => clearTimeout(bound)
  }, [waiting])

  return late
}

/**
 * WHAT THE EVENT IS, IN THE WORDS OF WHOEVER ENTERED IT, in a box of its own and with no heading: a heading over one
 * paragraph is a label on a thing that names itself (owner, 26.12.2026, the approved draft). Nothing at all where nothing
 * is written.
 *
 * Written with the editor and kept as Markdown since 16.10.2026 (PDL, „Ispravke sa ekrana 16.10.2026"), so it is drawn
 * the way a written page is: under the name of the event, an h1, so a heading of its own is an h2, and a link to another
 * site in a window of its own, like the organiser's page in the head. A description written before the editor has no marks
 * in it and is the paragraph it always was.
 *
 * A mailbox typed into it is a link to write to (PDL, „Ispravke sa ekrana 17.10.2026"); an address of a site typed bare
 * is not, which is the terms' and the prizes' alone (PDL P15). The address under the words of a link is asked what the
 * terms ask of theirs: one whose host as typed is not the host that opens is words (owner, 17.10.2026, chosen with my
 * recommendation, PDL „Odgovori vlasnika 17.10.2026, jezik pošte (PR 545) i uređivač (PR 546)").
 *
 * WHAT THIS READER IS SHOWN OF IT, and not the description as written (owner, PDL P18, 25.11.2026, „Automatski prevod
 * sadržaja koji posetilac vidi”): the machine's translation into the language of the address, or the words as written
 * where there is none yet. Marked with the language they are really in, so that a screen reader reads Serbian on /en as
 * Serbian (ADL A7), and, where they are the machine's, said to be so beside them (owner, 25.11.2026, „uz mašinski preveden
 * tekst stoji kratka oznaka”).
 */
function Description({ event, stands }: { event: BtlEvent; stands?: 'over' | 'under' }) {
  const { t } = useI18n()
  const shown = shownOf(event)
  const box = useRef<HTMLDivElement>(null)
  /* A READER WITH THE KEYBOARD IN THE WORDS STAYS WHERE HE IS ON THE PAGE when they are taken from over what is read and put
     under it (`UnderTheHead`, `stands`). Chrome lays the page out as an element with the focus is taken from its place, with
     the page half drawn and short, and on a telephone that threw him to its top (measured 27.12.2026: from 297px to 0).
     Only then. While the words keep their place, and also when they go the other way, where it is what is read that is moved
     past them, what Chrome does with the scroll is what keeps him on the words (measured 27.12.2026: put back, they went
     305px up, over the top of the window). */
  const from = window.scrollY

  /* Run as `stands` changes and at no other drawing, with `from` of that drawing. Words first drawn under what is read have
     no keyboard in them yet, so `'under'` here is words that went there. */
  useLayoutEffect(() => {
    if (stands === 'under' && window.scrollY !== from && box.current?.contains(document.activeElement)) {
      window.scrollTo(0, from)
    }
    /* `from` is read, and on purpose not what runs this. */
    // oxlint-disable-next-line react/exhaustive-deps
  }, [stands])

  if (shown.text === '') {
    return null
  }

  return (
    <div className="profile__card event__said" ref={box}>
      <Markdown text={shown.text} under={1} addresses="mail" outward lang={shown.language ?? undefined} />
      {shown.machine && <p className="event__translated">{t('translation.machine')}</p>}
    </div>
  )
}
