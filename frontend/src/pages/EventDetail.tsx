import { Link, useParams } from 'react-router'
import { PageMeta } from '../app/PageMeta'
import { useToday } from '../clock/useClock'
import { Markdown } from '../components/Markdown'
import { Resource } from '../components/Resource'
import {
  useEventsInTheReadersLanguage,
  useRaces,
} from '../data/useResource'
import {
  formatDate,
  formatNumber,
  formatShortDate,
} from '../i18n/format'
import { useI18n } from '../i18n/useI18n'
import { raceLabel, raceMeasure } from '../data/raceLabel'
import { inEventOrder } from '../data/raceOrder'
import { daysOf, momentOf } from '../data/eventDays'
import { kindHasRaces } from '../data/types'
import type { Race, BtlEvent, ShownText } from '../data/types'
import { useEveryResult } from '../data/unscoredResults'
import { useSession } from '../session/useSession'
import { EventActions } from './event/EventActions'
import { measureHeadingKey, measureKey } from './event/measureHeading'
import { drawsWhoIsGoing, RaceGoing, readsWhoIsGoing, WhoIsGoing, type Going } from './event/GoingToEvent'
import { isActiveMember } from '../roles/activeMemberOrAdministration'
import { useRole } from '../roles/useRole'
import { EventHead } from './event/EventHead'
import { AfterTheRace, EventResults } from './event/AfterTheRace'
import { EventComments } from './event/EventComments'
import { useRunDeletion } from './event/runDeletion'
import { QUEUE } from './admin/queues'
import { queueRight, useMay } from './admin/rights'
import { useAReportIsOpen } from './member/reportingOpen'
import './Profile.css'
import './event/EventPage.css'

/**
 * THE RIGHT THAT CHECKS RESULTS, WHICH ALSO ENTERS, CHANGES AND DELETES THEM FROM THIS PAGE (PDL P9,
 * 18.10.2026, „[izabrao uz moju preporuku] Unos rezultata sa strane događaja otvara pravo provere
 * rezultata"). Asked of the one list of rights rather than spelt here.
 */
const ENTERS_RESULTS = queueRight(QUEUE.results).key

/* The races load separately from the event on purpose: the name of the event is
 * useful the moment it arrives, and the race table is the heavier half. The date
 * and the organiser used to be named here too; both came off the head on
 * 06.08.2026. */
function RaceTable({ event }: { event: BtlEvent }) {
  const { locale, t } = useI18n()
  const races = useRaces()
  const today = useToday()
  const { memberNumber, signedIn } = useSession()
  const { role } = useRole()
  /* WHO IS GOING TO EACH RACE, in a row under it, for an active member and the administration (owner,
     28.11.2026, PDL P6, „Najava dolaska ide na nivo TRKE"; readers of 03.10.2026). Nobody else is drawn it
     and nothing is asked of the server for him (`event/GoingToEvent.tsx`). */
  const readsGoing = readsWhoIsGoing(role, signedIn)
  /* A moderator who checks results enters them for others from this row (PDL P9, 18.10.2026, the
     owner: „UKOLIKO SAM ULOGOVAN KAO MODERATOR / ADMINISTRATOR ... Klikom na unesi rezultat,
     očekivano je da unosim rezultate za takmičare koje potvrđujem automatski"), whether or not he
     races himself; his own run is one of the rows he may fill in. */
  const forOthers = useMay()(ENTERS_RESULTS)
  /* His own way in, only while the server names a season open for his report (PDL P9, 24.11.2026,
     `member/reportingOpen.tsx`). The moderator's way in above is not asked this: he enters results
     for others as before. */
  const reports = useAReportIsOpen(memberNumber)

  return (
    <Resource state={races} inline label={t('event.races')}>
      {(all) => {
        /* In the owner's order (PDL P6, 18.10.2026, `data/raceOrder.ts`), and told
           whether that is more than one morning. */
        const mine = inEventOrder(all.filter((race) => race.eventId === event.id))
        const overDays = new Set(mine.map((race) => race.date)).size > 1

        /* The way into the form, one per race, for whoever is signed in (owner,
           23.08.2026). It replaces the one button that stood over the table and
           asked which race afterwards: the row already knows.

           A race that has not been run yet gets no button, and a whole event of
           them gets no column. PDL P9 refuses a result dated in the future, and
           a race carries its own day, so on the Saturday of a weekend the two
           Saturday races can be reported and the Sunday one cannot. A column of
           empty cells would say the opposite. */
        const canEnter = (race: Race) => (forOthers || (memberNumber !== null && reports)) && race.date <= today
        const options = mine.some(canEnter)
        /* Who is going is a column only where some race of the event is still ahead: on an event that has been
           run nobody is going any more and nothing can be said (owner, 28.11.2026: „ne može se prijaviti na trke
           u prošlosti"), so a column of empty cells would say nothing. */
        const ahead = mine.filter((race) => race.date >= today)

        const table = (going: Going | null) => {
          const column = going !== null && ahead.length > 0 && drawsWhoIsGoing(going, isActiveMember(signedIn), ahead)

          return (
          /* One markup and two shapes (owner, 03.10.2026): „kad se otvara na
             mobilnom želim da bude Naziv trke a ispod nje tri podatka, pa onda naziv
             nove trke pa ispod nje njena tri podatka". A telephone gets a block per
             race, and from the wide layout up the same elements are a table with the
             name wider than the figures. `Profile.css` says how, and why it is one
             markup and not two: a second copy of every figure would be a second copy
             in the accessibility tree.

             What the table has is read off the table and counted nowhere. The day is
             a column only on an event that runs over more than one morning, and the
             way in only for somebody who may report a result, and the sheet asks
             whether those cells are in the table (`:has`), so each of the two facts
             has one home, which is the cell. They were a number written beside the
             headings it counted until 03.10.2026, and the two were measured
             disagreeing on 23.08.2026: five columns drawn in the width of four, 253px
             short of the edge.

             The box is a container, `event-races`, because the width of every column
             is a share of it. */
          <div className="table-scroll event-races">
            <table className="table table--races">
              {/* Named, like every other table on the portal. Two tables stand on
                  this screen once anybody has run the event, and a screen reader
                  offered two unnamed ones cannot say which is which.

                  It is the only name the table has since 23.08.2026: the heading
                  „TRKE" over it went on the owner's word, and a caption says the
                  same thing to a screen reader without a second line of type. */}
              <caption className="visually-hidden">{t('event.races')}</caption>
              <thead>
                <tr>
                  {/* The name first, because it is what a race is read by since
                      isporuka 121: „u opisu događaja gde su izlistane trke nedostaje
                      naziv trke u prvoj koloni" (owner, 23.08.2026). Every race in
                      the file is named after its event, so this column repeats the
                      heading above it until somebody renames one, which is exactly
                      what the name is for. */}
                  <th scope="col" className="event-races__name">
                    {t('event.raceName')}
                  </th>
                  {/* The day, drawn only where the event runs over more than one
                      (owner, 10.08.2026). A column of one repeated date under a
                      heading that already says the day is a column that says
                      nothing. */}
                  {overDays && (
                    <th scope="col" className="event-races__day">
                      {t('event.raceDay')}
                    </th>
                  )}
                  {/* Not „Dužina" for every event, and not „Mera" at all. A race of a
                      length is measured by its length, a timed race by how long it
                      lasts, and a free race by nothing until somebody has run it
                      (30.08.2026), and on 30.08.2026 the heading was „Mera" to be
                      true of all three. The owner took that word off on 16.10.2026:
                      „Nisam rekao da se bilo gde više pominje MERA. Pominje se
                      dužina ili trajanje zavisno od toga kakva je trka. BEZ MERE."
                      So the heading is what the races of THIS event are measured by,
                      chosen among his three offered ways with the assistant's
                      recommendation: „Dužina" where every race is of a length or
                      free, „Trajanje" where every race is timed, and „Dužina /
                      trajanje" where they are mixed (`event/measureHeading.ts`). The
                      climb and the fall have no unit in the heading, as he chose.

                      Only this table. The table of results below is a table of runs
                      that happened, and every one of those has a length.

                      The climb and the fall stay on a telephone since 03.10.2026
                      (they carried `table__hide-phone` before): the owner asked for
                      three figures under the name. */}
                  <th scope="col" className="event-races__measure">
                    {t(measureHeadingKey(mine))}
                  </th>
                  <th scope="col" className="event-races__ascent">
                    {t('event.ascent')}
                  </th>
                  <th scope="col" className="event-races__descent">
                    {t('event.descent')}
                  </th>
                  {options && (
                    <th scope="col" className="event-races__way-in">
                      {t('event.options')}
                    </th>
                  )}
                  {/* WHO IS GOING, IN THE ROW OF THE RACE (owner, 28.11.2026: „Na desktopu u istom redu, na
                      mobilnom ispod"): the last column of the table shape, and on a telephone, where a race is
                      a block, the foot of the block (`Profile.css`). */}
                  {column && (
                    <th scope="col" className="event-races__going">
                      {t('event.going')}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {mine.map((race) => {
                  /* What the race is measured by, from the one place that
                     answers that (`data/raceLabel.ts`): its length, how long
                     it lasts, or nothing at all.

                     Empty for a free race and not „0,00". The grid of a
                     competition settled that shape on 31.07.2026: a race
                     somebody did not run is an empty cell and not a nought,
                     „jer nula tvrdi da je trčao i osvojio nula". A nought here
                     says the same untrue thing, that somebody measured this
                     course and it came to nothing.

                     Two decimals, which is finer than the name of a race
                     writes. That difference is not decoration: `raceLabel`
                     parts two races of one name on one morning by the finer
                     reading and says so, and it says so about this table. */
                  const measure = raceMeasure(race, locale, 2)

                  return (
                    <tr key={race.id}>
                      <td className="event-races__name">{race.name}</td>
                      {overDays && (
                        <td className="event-races__day">{formatShortDate(race.date, locale)}</td>
                      )}
                      {/* The words over a figure, which is how a figure is told on
                          a telephone, where the head of the table is not drawn
                          (`Profile.css`). The same three words as the head, so the
                          dictionary has nothing new in it; they are not in the
                          owner's sentence, and are what the head said before it
                          stopped being drawn there, so that a figure under a name is
                          not a bare number.

                          Real text and not generated content: it is the only name
                          the figure has on a telephone, and content a stylesheet
                          generates is not text of the page (WCAG failure technique
                          F87). Not over a measure that is not there: a free race has
                          none, and a word over an empty cell is a label on nothing. */}
                      <td className="event-races__measure">
                        {/* The word of THIS race and not of the table: on an event of
                            mixed races the head says both, and a figure under a name
                            on a telephone says which one it is. */}
                        {measure !== '' && (
                          <span className="event-races__label">{t(measureKey(race.kind))}</span>
                        )}
                        {measure}
                      </td>
                      <td className="event-races__ascent">
                        <span className="event-races__label">{t('event.ascent')}</span>
                        {formatNumber(race.ascentM, locale)}
                      </td>
                      <td className="event-races__descent">
                        <span className="event-races__label">{t('event.descent')}</span>
                        {formatNumber(race.descentM, locale)}
                      </td>
                      {options && (
                        <td className="event-races__way-in">
                          {canEnter(race) && (
                            /* A link and not a button, like everything else on
                               the portal that leads somewhere. The race rides in
                               the address, which is what lets the form stop
                               asking which one it was. */
                            <Link
                              className="button button--secondary button--compact"
                              /* Named by the race it leads to, because three of
                                 these stand in one table and „Unesi rezultat"
                                 three times over is one entry said three times in
                                 a screen reader's list of links (WCAG 2.2 SC
                                 2.4.4). The row does not name itself: it has no
                                 `th`, so nothing else tells them apart. Said the
                                 way every screen says a race, by its name and its
                                 length (data/raceLabel.ts). */
                              aria-label={t('event.enterResultNamed', {
                                race: raceLabel(race, mine, locale),
                              })}
                              to={
                                forOthers
                                  ? `/${locale}/kalendar/${event.slug}/rezultati?trka=${race.id}`
                                  : `/${locale}/kalendar/${event.slug}/prijava?trka=${race.id}`
                              }
                            >
                              {t('event.enterResult')}
                            </Link>
                          )}
                        </td>
                      )}
                      {/* Who is going to it, while it is still ahead by Belgrade's day (a race run today
                          included, owner, 07.11.2026). A race that has been run has an empty cell: no switch, for
                          „ne može se prijaviti na trke u prošlosti" (owner, 28.11.2026), and nobody going to it any
                          more (PDL P6, „nestaje kad datum trke prođe"). Empty and not a blank, so the sheet takes it
                          out of the block of a telephone (`:empty`). */}
                      {column && (
                        <td className="event-races__going">
                          {race.date >= today && (
                            <RaceGoing
                              race={race}
                              label={raceLabel(race, mine, locale)}
                              going={going}
                              me={memberNumber}
                              mayGo={isActiveMember(signedIn)}
                            />
                          )}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          )
        }

        return <WhoIsGoing reads={readsGoing}>{table}</WhoIsGoing>
      }}
    </Resource>
  )
}

/** What the reader is shown of the description: what the server said, or the words as written where it said nothing (an
 *  answer that carries no `descriptionShown` is one asked in no language). */
function shownOf(event: BtlEvent): ShownText {
  return event.descriptionShown ?? { text: event.description, language: null, machine: false }
}

export function EventDetail() {
  const { locale, t } = useI18n()
  const { slug } = useParams()
  const events = useEventsInTheReadersLanguage()

  return (
    <Resource state={events}>
      {(all) => {
        const event = all.find((one) => one.slug === slug)

        if (event === undefined) {
          return <h1>{t('event.notFound')}</h1>
        }

        return (
          <>
            {/* An event is shared as a link far more often than it is browsed to,
                so the date goes in the name: a shared link that says only "Trka
                kroz Košutnjak" leaves out the one thing the person needs. */}
            <PageMeta
              title={t('seo.event.recordTitle', {
                name: event.name,
                date: formatDate(event.date, locale),
              })}
              description={t('seo.event.recordDescription', {
                name: event.name,
                city: event.city,
              })}
            />

            <EventPage event={event} />
          </>
        )
      }}
    </Resource>
  )
}

/**
 * THE PAGE OF ONE EVENT, which is one of three by the day it is read on (owner, 26.12.2026, the approved draft): what is
 * worth knowing before it, on its day, and once it has been run. Both orders are written out below, one under the
 * other, so what stands where is read here and nowhere else.
 *
 * What every page has is the head over everything and, under the boxes, the results and the comments; what stands
 * between them is a stack with one gap (`event-page__stack`, `event/EventPage.css`), and boxes that share a row on a wide
 * screen stand in `event-page__pair`.
 */
function EventPage({ event }: { event: BtlEvent }) {
  const today = useToday()
  /* Read for what they are worth rather than waited for: the head must not hold up the name and the date. */
  const races = useRaces()
  /* For the deletion, which takes what hangs off the event with it, for whether the reader ran here and for how many
     members did: all of it is about a run whichever list serves it, so an unscored event's are counted too
     (`useEveryResult`). */
  const results = useEveryResult()
  const deletion = useRunDeletion(event.kind === 'unscored')
  const days = daysOf(event, races.status === 'ready' ? races.data : [])
  const moment = momentOf(days, today)
  /* Nothing of races at all for a gathering or a training (owner, 23.08.2026: such an event „i dalje stoji u kalendaru,
     može se otvoriti, i pokazuje detalje, opis i link ka strani organizatora ako postoji, ali bez trka"). */
  const hasRaces = kindHasRaces(event.kind)

  return (
    <div className="profile event-page">
      <div className="event-page__stack">
        <EventHead
          event={event}
          days={days}
          moment={moment}
          today={today}
          results={results.status === 'ready' ? results.data : null}
        >
          {/* The buttons wait for the races and the results, and this is not impatience: they act on both. Deleting
              takes them with it and copying carries them across, and drawn against what had not loaded yet the question
              said "and 0 of its races". The way to the form that changes the event acts on neither and waits with them
              all the same, so the row is drawn once and not grown by a control that arrives after the others. */}
          {races.status === 'ready' && results.status === 'ready' && (
            <EventActions event={event} races={races.data} results={results.data} rates={moment !== 'after'} />
          )}
        </EventHead>

        {hasRaces && moment === 'after' && (
          <AfterTheRace event={event} days={days} deletion={deletion} lanes={<RaceTable event={event} />} />
        )}

        <Description event={event} />

        {hasRaces && moment !== 'after' && (
          <>
            <RaceTable event={event} />
            {/* PLACE: THE EARLIER RUNNINGS, on the page before the race: the same two boxes, inside the pair with
                „Staza" and „Koliko bi ti donela?", or under it over the whole width. */}
          </>
        )}
      </div>

      {hasRaces && <EventResults event={event} moment={moment} deletion={deletion} />}

      {/* At the foot of the event, which is where the owner put it (06.08.2026): a reader looks at the races and the
          results first, and what other people thought of it after.

          Nothing at all before the race, for the reason the results above give: nobody can rate a race that has not
          been run, so "Za ovaj događaj još nema komentara." would stand on every screen of next season's calendar and
          would mean only "not yet". */}
      {hasRaces && <EventComments eventId={event.id} date={event.date} />}
    </div>
  )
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
function Description({ event }: { event: BtlEvent }) {
  const { t } = useI18n()
  const shown = shownOf(event)

  if (shown.text === '') {
    return null
  }

  return (
    <div className="profile__card event__said">
      <Markdown text={shown.text} under={1} addresses="mail" outward lang={shown.language ?? undefined} />
      {shown.machine && <p className="event__translated">{t('translation.machine')}</p>}
    </div>
  )
}
