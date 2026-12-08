import { ProfileLink } from './profile/ProfileLink'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { PageMeta } from '../app/PageMeta'
import { useToday } from '../clock/useClock'
import { Markdown } from '../components/Markdown'
import { Resource } from '../components/Resource'
import {
  combineResources,
  RESULTS,
  useCompetitors,
  useEventsInTheReadersLanguage,
  useRaces,
  useResults,
} from '../data/useResource'
import {
  formatDate,
  formatDuration,
  formatNumber,
  formatPoints,
  formatShortDate,
} from '../i18n/format'
import { useI18n } from '../i18n/useI18n'
import { mineClass } from '../components/mine'
import { memberOf } from '../data/derive'
import { raceLabel, raceMeasure } from '../data/raceLabel'
import { inEventOrder } from '../data/raceOrder'
import { outsideLink } from '../data/outsideLink'
import { kindHasRaces } from '../data/types'
import type { Race, BtlEvent, Result, ShownText } from '../data/types'
import type { ResourceState } from '../data/useResource'
import { UNSCORED_RESULTS, useEveryResult, useUnscoredResults } from '../data/unscoredResults'
import { useSession } from '../session/useSession'
import { EventActions } from './event/EventActions'
import { measureHeadingKey, measureKey } from './event/measureHeading'
import { drawsWhoIsGoing, RaceGoing, readsWhoIsGoing, WhoIsGoing, type Going } from './event/GoingToEvent'
import { isActiveMember } from '../roles/activeMemberOrAdministration'
import { useRole } from '../roles/useRole'
import { OverallMark } from './event/OverallMark'
import { EventComments } from './event/EventComments'
import { theLeagueDeleted, THE_LEAGUE_ENTERING } from './event/leagueResultWrites'
import type { Answer } from './account/askTheServer'
import { ServerSaid } from './account/ServerSaid'
import { SYMBOL } from '../app/actionSymbol'
import { ActionLink } from '../components/ActionButton'
import { DeleteSheet } from './admin/DeleteSheet'
import { DeletionSaid } from './admin/DeletionSaid'
import { QUEUE } from './admin/queues'
import { queueRight, useMay } from './admin/rights'
import { useAReportIsOpen } from './member/reportingOpen'
import './Profile.css'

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

/**
 * Who from the league ran here, and how it went.
 *
 * The event used to end at the list of its races, which made it the one screen
 * on the portal that answers a question with a question: a visitor arriving from
 * the calendar to see yesterday's race found the distances and nothing about
 * anybody. PDL P10 asked for this outright ("na svakoj trci u kalendaru se
 * istorijski vidi ko ju je istrčao i sa kojim rezultatom"), and the owner asked
 * for it again on 31.07.2026, from the other end: the name of a race on a
 * profile is a link, and this is what it should lead to.
 *
 * Ordered by points, which is the order that means something in this league. The
 * result carries the address of its event, so this is a filter and not a join
 * through the races.
 *
 * A name is a link only while the membership is live (PDL P11); the name itself
 * stays in the table for every season the person raced, because the history did
 * happen. An event nobody from the league ran gets no section at all rather than
 * a table saying so: for the whole of next season's calendar that sentence would
 * be on every screen and would mean nothing but "not yet".
 *
 * **An unscored race reads its own list and draws „–” for the points** (PDL, 14.11.2026, „Strana
 * događaja nebodovane trke prikazuje rezultate članova kao kod bodovane, sa „–” u koloni bodova”):
 * `/api/results` serves only the scored ones, and a run of an unscored race is at
 * `/api/unscored-results` (`data/unscoredResults.ts`). A kind is the whole event's („Vrsta se bira
 * samo za ceo događaj”), so an event reads one of the two lists and never both, and each wrapper below
 * calls exactly one of the two hooks.
 */
function EventResults({ slug, date, unscored }: { slug: string; date: string; unscored: boolean }) {
  return unscored ? (
    <UnscoredEventResults slug={slug} date={date} />
  ) : (
    <ScoredEventResults slug={slug} date={date} />
  )
}

function ScoredEventResults({ slug, date }: { slug: string; date: string }) {
  return <EventResultsTable slug={slug} date={date} results={useResults()} scored filedUnder={RESULTS} />
}

function UnscoredEventResults({ slug, date }: { slug: string; date: string }) {
  return (
    <EventResultsTable
      slug={slug}
      date={date}
      results={useUnscoredResults()}
      scored={false}
      filedUnder={UNSCORED_RESULTS}
    />
  )
}

/**
 * THE ORDER OF THE ROWS: by points at a scored race, the order that means something in this league,
 * and at an unscored one, where nothing is scored, by race and then by time. PDL, 15.11.2026, the
 * owner on the questions of the author of steps 2b and 3: „Na strani nebodovanog događaja rezultati
 * idu po trci, redom kojim trke stoje na događaju, a unutar trke od najbržeg vremena”. The races in
 * the order they stand on the event are `inEventOrder`'s, the one place that order is decided.
 */
function inTheOrderOfThePage(ran: Result[], scored: boolean, races: Race[]): Result[] {
  if (scored) {
    return ran.toSorted((left, right) => right.points - left.points)
  }

  const order = inEventOrder(races).map((race) => race.id)

  return ran.toSorted(
    (left, right) => order.indexOf(left.raceId) - order.indexOf(right.raceId) || left.seconds - right.seconds,
  )
}

function EventResultsTable({
  slug,
  date,
  results,
  scored,
  filedUnder,
}: {
  slug: string
  date: string
  results: ResourceState<Result[]>
  scored: boolean
  /** What a row taken away with the x is filed under, the list it was read from (`useLive`). */
  filedUnder: typeof RESULTS | typeof UNSCORED_RESULTS
}) {
  const { locale, t } = useI18n()
  const today = useToday()
  /* Whoever is reading, so their own result is marked here as their row is in
     every standing (owner, 05.08.2026). Null for a visitor. */
  const { memberNumber: mine, remove } = useSession()
  /* The races too, for the order of an unscored event's rows (`inTheOrderOfThePage`); the page has
     read them already for its own table, so this is the same answer and not a second request. */
  const state = combineResources(results, useCompetitors(), useRaces())
  /* The pencil and the x on every row, for whoever checks results (PDL P9, 18.10.2026, the owner:
     „Na nivou reda takmičara želim dva ekonomična dugmeta za edit (olovka) i brisanje (x)”). */
  const manages = useMay()(ENTERS_RESULTS)
  /* WHAT THE LAST DELETION SAID, drawn over the table (PDL, 24.10.2026, „Rezultat je obrisan.") and taken back by the next
     refusal and when the list goes (`admin/DeletionSaid.tsx`). */
  const [said, setSaid] = useState('')
  /* Why the last x was refused, beside the row it was pressed on, until the next press. */
  const [refused, setRefused] = useState<{ id: number; answer: Exclude<Answer, { got: 'done' }> } | null>(
    null,
  )

  /* An event still to be run draws no section here at all, so while its data is
     on its way it must not hold a box open either: the reader would watch a
     space that resolves into nothing, and on a broken connection an alert about
     a section that was never going to be there. The comments at the foot say
     the same thing the same way (event/EventComments.tsx). */
  if (date > today && state.status !== 'ready') {
    return null
  }

  return (
    <Resource state={state} inline label={t('event.results')}>
      {([results, competitors, races]) => {
        const here = results.filter((one) => one.eventSlug === slug)
        const raced = new Set(here.map((one) => one.raceId))
        const ran = inTheOrderOfThePage(
          here,
          scored,
          races.filter((race) => raced.has(race.id)),
        )

        if (ran.length === 0) {
          /* A race that has not been run yet gets nothing at all: for the whole
             of next season's calendar the sentence would be on every screen and
             would mean only "not yet". A race that has been run and has nobody
             from the league in it is a fact worth saying, and it is the
             difference between the portal being empty and the race being
             unattended. */
          return date > today ? null : (
            <>
              <h2 className="profile__section">{t('event.results')}</h2>
              <DeletionSaid said={said} clear={setSaid} />
              <p className="profile__empty">{t('event.noResults')}</p>
            </>
          )
        }

        /* A lookup and not a tally, which is why the results are read whole here
           while every figure reads them through `numbered` (`data/derive.ts`).
           This table draws one row per run, and a run by somebody with no member
           number to look up is still a run that happened; what it has instead of
           a name is settled below. */
        const byNumber = new Map(competitors.map((one) => [one.memberNumber, one]))

        return (
          <>
            <h2 className="profile__section">
              {t('event.results')} <span className="profile__count">{ran.length}</span>
            </h2>

            <DeletionSaid said={said} clear={setSaid} />

            <div className="table-scroll">
              <table className="table table--results">
                <caption className="visually-hidden">{t('event.results')}</caption>
                {/* THE WIDTHS OF THE FIGURES (owner, 20.10.2026: „U ovoj tabelici umesto
                    distance zelim da pise naziv trke. Ove ostale kolone desno od toga slozi
                    ekonomicno i jednakih sirina"). Two columns of words, the member and the race,
                    take what is left; every column to the right of them is one of these and they
                    are all the same width (`Profile.css`, `.results__figure`). Said on a `col`
                    and not on the heads, so that a head cannot be given a width of its own and
                    the cells under it do not need a class. The three that a telephone does not
                    draw are named as such here too, because a column the table does not draw
                    must not be a column the browser still gives a share to. */}
                <colgroup>
                  <col />
                  <col className="table__hide-phone" />
                  <col className="results__figure table__hide-phone" />
                  <col className="results__figure table__hide-phone" />
                  <col className="results__figure table__hide-phone" />
                  <col className="results__figure" />
                  <col className="results__figure" />
                  {manages && <col className="results__figure" />}
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">{t('event.competitor')}</th>
                    {/* The race, by its name, and no longer the group it falls in (owner,
                        20.10.2026). Since 16.10.2026 this was „Distanca" (Kraća trka ...
                        Ultramaraton, which he named so because „Ultramaraton nije dužina"),
                        and on an event of several races that told the reader which length a
                        run was but not which race; the length is the next column in any case.
                        The word is the one the lists of results of a member already put over
                        the race (`profile.columns.race`), and the name is the one the result
                        carries (`raceName`, `data/types.ts`), so nothing is asked of the
                        server that the page did not already have.

                        Like the column it replaces it goes with the phone columns, with the
                        three figures after it. Left in, the table was three hundred and
                        thirty six pixels inside a box of three hundred and twenty eight, which
                        is the horizontal scroll PDL P24 forbids on a table, and a name of a
                        race is the widest thing in the row. */}
                    <th scope="col" className="table__hide-phone">
                      {t('profile.columns.race')}
                    </th>
                    <th scope="col" className="table__hide-phone">
                      {t('profile.columns.length')}
                    </th>
                    <th scope="col" className="table__hide-phone">
                      {t('profile.columns.ascent')}
                    </th>
                    <th scope="col" className="table__hide-phone">
                      {t('profile.columns.descent')}
                    </th>
                    <th scope="col">{t('profile.columns.time')}</th>
                    <th scope="col">{t('profile.columns.points')}</th>
                    {manages && <th scope="col">{t('event.options')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {ran.map((result) => {
                    /* WHOSE RUN IT WAS, AND THE TWO QUESTIONS ARE ANSWERED BY TWO DOORS.

                       The name is the result's own (`runner`, `ResultApi.Runner`), on every row
                       that has one, so it has one home. PDL P11, the owner's choice of 03.10.2026
                       between offered outcomes: „Ime ide uz stari rezultat člana kome je istekla
                       članarina.” - the result of a season he was a member in carries the name as
                       plain text, with no link to the profile, and the list of current competitors
                       stays as it is; and 10.10.2026 (question 33, S1), the name goes with every
                       served result of a member with a number. Until this read `runner`, a member
                       who is not on `/api/competitors` was headed here by his number.

                       Whether the name is a link is the list's question (`data/derive.ts`,
                       `memberOf`): a member it carries leads to his profile, and one it does not
                       carry - his fee has run out - is the name as words. Nothing is not a key of
                       the map and is asked about before it rather than let through it, which is the
                       same statement `numbered` makes for every figure.

                       A run by somebody with no number carries `runner: null` (`ResultApi`), so its
                       cell stays empty and its controls are named by the portal's own word below. */
                    const person = memberOf(byNumber, result)
                    const name =
                      result.runner === null ? null : `${result.runner.firstName} ${result.runner.lastName}`
                    /* What the pencil and the x are named by: the name, and for a run
                       by somebody with no number the portal's own word for a member it cannot name
                       (`event.someMember`), so neither control is named by nothing. */
                    const named = name ?? t('event.someMember')

                    return (
                      /* The rows of whoever is reading, marked as they are in
                         every standing (owner, 05.08.2026; src/components/mine.ts).
                         More than one of them where somebody ran two races of
                         the same event. */
                      <tr key={result.id} className={mineClass(result.memberNumber, mine)}>
                        <td>
                          {/* A profile to lead to, which is one question since
                              21.09.2026: a member whose fee has run out is not in
                              the list the portal is answered with, so there is no
                              record here to ask a second thing of (PDL P11, owner
                              13.09.2026). */}
                          {person !== undefined ? (
                            <ProfileLink competitor={person}>{name}</ProfileLink>
                          ) : (
                            name
                          )}
                          {mineClass(result.memberNumber, mine) === undefined ? null : (
                            <span className="visually-hidden"> {t('rankings.myRow')}</span>
                          )}
                        </td>
                        <td className="table__hide-phone">{result.raceName}</td>
                        <td className="table__hide-phone">
                          {formatNumber(result.distanceKm, locale, 2)}
                        </td>
                        <td className="table__hide-phone">{formatNumber(result.ascentM, locale)}</td>
                        <td className="table__hide-phone">{formatNumber(result.descentM, locale)}</td>
                        <td>{formatDuration(result.seconds)}</td>
                        <td className="table__points">
                          {scored ? (
                            formatPoints(result.points, locale)
                          ) : (
                            /* „–” and not 0,00: the league did not score this run at nothing, it did
                               not score it (PDL, 14.11.2026). Said to a screen reader in words, as
                               the profile says it (`profile.noPoints`). */
                            <>
                              <span aria-hidden="true">–</span>
                              <span className="visually-hidden">{t('profile.noPoints')}</span>
                            </>
                          )}
                        </td>
                        {manages && (
                          <td>
                            <div className="entity-row-actions">
                              {/* The pencil: the same screen as the entry, with this one row and its
                                  member fixed (`event/EnterResults.tsx`). Named by whose run it is,
                                  because a column of pencils is one control said many times over
                                  (WCAG 2.2 SC 2.4.4). */}
                              <ActionLink
                                symbol={SYMBOL.pencil}
                                word={t('leagueResults.edit')}
                                className="button button--secondary button--compact"
                                name={t('leagueResults.editNamed', { name: named })}
                                to={`/${locale}/kalendar/${slug}/rezultati?trka=${String(result.raceId)}&rezultat=${String(result.id)}`}
                              />
                              {/* The x: asked in a sheet, as every deletion on the portal is (PDL, 24.10.2026), and named
                                  by the run it takes away. */}
                              <DeleteSheet
                                name={named}
                                asks={t('results.deleteAsk')}
                                look="button button--secondary button--compact"
                                onDelete={() =>
                                  theLeagueDeleted(result.raceId, result.id).then((answer) => {
                                    if (answer.got === 'done') {
                                      /* Gone at once rather than on the next read; the served
                                         list really has lost it (`leagueResultWrites.ts` drops it). */
                                      remove(filedUnder, String(result.id))
                                      setRefused(null)
                                      setSaid(t('results.deleted'))

                                      return
                                    }

                                    setRefused({ id: result.id, answer })
                                    setSaid('')
                                  })
                                }
                              />
                            </div>
                            {refused !== null && refused.id === result.id && (
                              /* A 404 is said in the portal's own words for a number, as on every
                                 screen that draws this question (`admin/deletionInFlight.test.tsx`). */
                              <ServerSaid answer={refused.answer} refusals={THE_LEAGUE_ENTERING} />
                            )}
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )
      }}
    </Resource>
  )
}

/** What the reader is shown of the description: what the server said, or the words as written where it said nothing. */
function shownOf(event: BtlEvent): ShownText {
  return event.descriptionShown ?? { text: event.description, language: null, machine: false }
}

export function EventDetail() {
  const { locale, t } = useI18n()
  const { slug } = useParams()
  const events = useEventsInTheReadersLanguage()
  /* Read for what it is worth rather than waited for: the buttons at the top of
     the screen must not hold up the name and the date, and the only one that
     needs the races is the copy. */
  const races = useRaces()
  /* For the deletion, which takes what hangs off the event with it, and for whether the reader ran
     here: both are about a run whichever list serves it, so an unscored event's are counted too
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

            <div className="profile">
              {/* The name and what can be done with it, on the row every screen
                  with a control keeps (owner, 05.08.2026; Rankings.css).

                  Three things came off this head on 06.08.2026, all on the
                  owner's word: the way back to the calendar, because the browser
                  already has one; the line reading the date, the city and the
                  status; and the organiser. What is left is the name of the
                  event and what a reader can do about it (event/EventActions.tsx).

                  The buttons wait for the races and the results, and this is not
                  impatience: they act on both. Deleting takes them with it and
                  copying carries them across, and drawn against what had not
                  loaded yet the question said "and 0 of its races", the deletion
                  left every race behind and the copy came across empty. The way
                  to the form that changes the event acts on neither and waits with
                  them all the same, so the row is drawn once and not grown by a
                  control that arrives after the others. */}
              <header className="profile__head rankings--tooled">
                <h1>{event.name}</h1>
                {/* What everybody thought of this race, in one place and only
                    here (owner, 11.08.2026). It draws nothing until it has
                    something to say, so it never moves the name under the
                    reader's eye. */}
                <OverallMark eventId={event.id} />
                {races.status === 'ready' && results.status === 'ready' && (
                  <EventActions event={event} races={races.data} results={results.data} />
                )}
              </header>

              {/* What the organiser says this race is, and where they say the
                  rest of it. Both were asked for on the form and carried onto a
                  copy from that same day, and until now no screen drew either, so
                  an address that could not be opened was a record rather than a
                  link. Owner, 23.08.2026, on what an event's page shows: it
                  „pokazuje detalje, opis i link ka strani organizatora ako
                  postoji, ali bez trka" for a gathering, which is the sentence
                  that puts both of them above the table rather than under it.

                  Prose and not a heading, because a heading over one paragraph is
                  a label on a thing that names itself; the owner took the heading
                  off the table below for the same reason.

                  Empty draws nothing at all, which is what „ako postoji" means and
                  is also the ordinary case: neither field is required, and no
                  event in the file carries either.

                  Written with the editor and kept as Markdown since 16.10.2026
                  (PDL, „Ispravke sa ekrana 16.10.2026"), so it is drawn the way a
                  written page is: under the name of the event, an h1, so a
                  heading of its own is an h2, and a link to another site in a
                  window of its own, like the organiser's page below it. A
                  description written before the editor has no marks in it and is
                  the paragraph it always was.

                  A mailbox typed into it is a link to write to (PDL, „Ispravke sa
                  ekrana 17.10.2026"); an address of a site typed bare is not, which
                  is the terms' and the prizes' alone (PDL P15). The address under
                  the words of a link is asked what the terms ask of theirs: one
                  whose host as typed is not the host that opens is words (owner,
                  17.10.2026, chosen with my recommendation, PDL „Odgovori vlasnika
                  17.10.2026, jezik pošte (PR 545) i uređivač (PR 546)"). */}
              {/* WHAT THIS READER IS SHOWN OF IT, and not the description as written (owner, PDL P18,
                  25.11.2026, „Automatski prevod sadržaja koji posetilac vidi”): the machine's translation into
                  the language of the address, or the words as written where there is none yet. Marked with the
                  language they are really in, so that a screen reader reads Serbian on /en as Serbian (ADL A7),
                  and, where they are the machine's, said to be so beside them (owner, 25.11.2026, „uz mašinski
                  preveden tekst stoji kratka oznaka”). An answer that carries no `descriptionShown` is one asked
                  in no language, and then the words are the ones written. */}
              {shownOf(event).text !== '' && (
                <div className="event__said">
                  <Markdown
                    text={shownOf(event).text}
                    under={1}
                    addresses="mail"
                    outward
                    lang={shownOf(event).language ?? undefined}
                  />
                  {shownOf(event).machine && <p className="event__translated">{t('translation.machine')}</p>}
                </div>
              )}

              {/* And the address, asked of the store again rather than taken on
                  trust from the form that stored it (`data/outsideLink.ts` says
                  why both ask). Anything that is not an address this portal is
                  willing to hand a browser draws nothing, exactly as an event that
                  carries none does: a repaired address is one nobody wrote.

                  The words and nothing beside them (owner, 03.10.2026: „Nije
                  potrebno da postoji i ispisan link organizatora, dovoljno je da
                  postoji linkovan tekst „Strana organizatora"."). Until that day the
                  host of the address stood under the words, inside the anchor, on
                  the reasoning that words which are the portal's own say nothing
                  about where the press lands; for this link that reasoning is
                  taken off, and the moderator's queue is the one screen that still
                  draws a host (`styles/outsideLink.css`). `rel` and `target` stay,
                  and so does the question above: what decides whether there is a
                  link at all is still `outsideLink`. */}
              {outsideLink(event.link) !== undefined && (
                <p className="event__where">
                  <a
                    href={outsideLink(event.link)}
                    rel="noreferrer noopener"
                    target="_blank"
                  >
                    {t('event.organiserPage')}
                  </a>
                </p>
              )}

              {/* No heading over it since 23.08.2026 (owner: „Naslov TRKE ne
                  treba da postoji"). The table names itself in a caption a
                  screen reader reads and nobody sees.

                  And nothing at all for a gathering or a training, which have no
                  races (owner, 23.08.2026): such an event „i dalje stoji u
                  kalendaru, može se otvoriti, i pokazuje detalje, opis i link ka
                  strani organizatora ako postoji, ali bez trka". Measured by a
                  round before this line was here: a gathering drew a table with
                  four headings and no rows, which is exactly the „a race whose
                  distances nobody has entered yet" that its tile was given its own
                  colour to deny, so the tile and the page said opposite things. */}
              {kindHasRaces(event.kind) && <RaceTable event={event} />}

              <EventResults slug={event.slug} date={event.date} unscored={event.kind === 'unscored'} />

              {/* Who is going stood here, under the results and for the whole event, until 28.11.2026: it
                  is in the row of each race since (owner, PDL P6, „Najava dolaska ide na nivo TRKE";
                  `RaceTable` above). */}

              {/* At the foot of the event, which is where the owner put it
                  (06.08.2026): a reader looks at the races and the results
                  first, and what other people thought of it after.

                  Nothing at all before the race, for the reason the results
                  above give: nobody can rate a race that has not been run, so
                  "Za ovaj događaj još nema komentara." would stand on
                  every screen of next season's calendar and would mean only
                  "not yet". */}
              <EventComments eventId={event.id} date={event.date} />
            </div>
          </>
        )
      }}
    </Resource>
  )
}
