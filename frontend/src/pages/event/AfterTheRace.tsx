import { useMemo, type ReactNode, useState } from 'react'
import { useToday } from '../../clock/useClock'
import { Resource } from '../../components/Resource'
import { totalsOf } from '../../data/derive'
import type { EventDays, EventMoment } from '../../data/eventDays'
import { inEventOrder } from '../../data/raceOrder'
import { useEditions, type Edition } from '../../data/servedEditions'
import type { BtlEvent, Competitor, Race, Result } from '../../data/types'
import { useUnscoredResults } from '../../data/unscoredResults'
import {
  combineFour,
  combinePair,
  settled,
  useCompetitors,
  useRaces,
  useResults,
  type ResourceState,
  type Settled,
} from '../../data/useResource'
import { useI18n } from '../../i18n/useI18n'
import { useSession } from '../../session/useSession'
import { DeletionSaid } from '../admin/DeletionSaid'
import { Counters } from '../home/Counters'
import { mayBeReported, useOpenSeasons } from '../member/reportingOpen'
import { isActiveMember } from '../../roles/activeMemberOrAdministration'
import { PastCards, PastUnreadable, type Place } from './EarlierRunnings'
import { EntryBox, EntryWay } from './EntryBox'
import { FinishCard } from './FinishCard'
import { milestoneOf } from './milestones'
import { MyDay, OnlyRun, RateIt } from './MyDay'
import { NextEdition, nextOf } from './NextEdition'
import { inTheOrderOfThePage } from './pageOrder'
import { ResultsTable } from './ResultsTable'
import type { Readers } from './RunnerFace'
import type { RunDeletion } from './runDeletion'
import { useEntersForOthers, RunTools } from './RunTools'
import { runningsOf, runsOf, runsOfMember } from './runs'
import { useBand } from './useBand'
import { useLate } from './useLate'
import { theRarest, WorthRemembering } from './WorthRemembering'

type Read = [
  /** Every scored run of the league. */
  scored: Result[],
  /** Every run the league does not score. */
  unscored: Result[],
  competitors: Competitor[],
  races: Race[],
]

/** What the page after the race is drawn from, in one read, so that nothing on it moves once it has been drawn. The other
 *  runnings are waited for and not depended on: a page without them is a page without two boxes. */
export function useAfterTheRace(event: BtlEvent, deletion: RunDeletion): ResourceState<[Read, Settled<Edition[]>]> {
  return combinePair(
    combineFour(
      useResults(deletion.revision),
      useUnscoredResults(deletion.revision),
      useCompetitors(),
      useRaces(),
    ),
    settled(useEditions(event.slug)),
  )
}

/** The runs of the event and whoever reads them, worked out once for the boxes and for the table under them. */
function useTheDay(event: BtlEvent, [scored, unscored, competitors, races]: Read) {
  const { memberNumber: me, signedIn } = useSession()
  const today = useToday()
  const league = useEntersForOthers()
  const seasons = useOpenSeasons(me)
  /* The server takes a result, a change and a new one, only from a member whose fee stands (`ResultWriteApi`). */
  const active = isActiveMember(signedIn)

  return useMemo(() => {
    const counts = event.kind !== 'unscored'
    const own = inEventOrder(races.filter((race) => race.eventId === event.id))
    const results = inTheOrderOfThePage(
      (counts ? scored : unscored).filter((one) => one.eventSlug === event.slug),
      counts,
      own,
    )
    const mine = me === null ? [] : results.filter((one) => one.memberNumber === me)
    const run = own.filter((race) => race.date <= today)
    /* The ones he may report his own run on: those of a season that is open for it. */
    const open = active ? run.filter((race) => mayBeReported(race, seasons)) : []
    const readers: Readers = { people: new Map(competitors.map((one) => [one.memberNumber, one])), me }

    return {
      counts,
      own,
      results,
      mine,
      readers,
      run,
      /* Whoever enters results for others is offered that and not his own form, as on the lanes before the race. */
      enters: league ? ('league' as const) : open.length > 0 && mine.length === 0 ? ('himself' as const) : null,
      /* The races an entry may be made on: every one run for the league, the open ones for a member himself. */
      enterable: league ? run : open,
      active,
      /* The races he has no result on, for a member who has one on another of the same event. */
      left: league || mine.length === 0 ? [] : open.filter((race) => mine.every((one) => one.raceId !== race.id)),
    }
  }, [event, scored, unscored, competitors, races, me, today, league, seasons, active])
}

/** For a place that leaves the words where they are when it goes. */
const keep = () => undefined

/**
 * THE PAGE OF AN EVENT ONCE IT HAS BEEN RUN (owner, 25. and 26.12.2026, the approved draft): the total of the day, who came
 * in when, what of it is worth remembering, the reader's own day, everybody who ever came, and the next time.
 *
 * What stands beside what depends on how much there is, so that no box is left half empty: a long list of what is worth
 * remembering has the reader's day and the next running beside it one over the other, a short one the day alone. A page
 * with one run has no list and no table, because that run has a box of its own.
 *
 * @param lanes what is drawn where nobody of ours ran: the races themselves
 * @param ahead what of the races stands before the read is in, once it is late or has failed
 * @param children what stands under the page: it waits for the read, so that nothing drawn above it moves it, and once the
 *   read is late or has failed it stands over that and does not leave the reader with nothing. Keyed by the caller, so
 *   that it is moved under the page and not drawn anew, and a reader in it keeps the keyboard
 * @param late whether the page was already waited for as long as that, so what was drawn then is not taken back
 */
export function AfterTheRace({
  event,
  days,
  lanes,
  ahead,
  late,
  deletion,
  children,
}: {
  event: BtlEvent
  days: EventDays
  lanes: ReactNode
  ahead: ReactNode
  late: boolean
  deletion: RunDeletion
  children: ReactNode
}) {
  const { t } = useI18n()
  const state = useAfterTheRace(event, deletion)
  const long = useLate(state.status === 'loading')
  /* Kept once a read has failed: asked again, it can be back to loading while another read is still out, and what stood
     beside the failure is not taken away. */
  const [refused, setRefused] = useState(false)

  if (state.status === 'error' && !refused) {
    setRefused(true)
  }

  /* Until the page is read and not only while it is loading: a read that fails after what had come was shown leaves it
     where it is, beside what says so. */
  const early = state.status !== 'ready' && (late || long || refused)

  return (
    <>
      {early && children}
      {early && ahead}
      <Resource state={state} inline label={t('event.results')}>
        {([read, editions]) => (
          <TheDay event={event} days={days} lanes={lanes} deletion={deletion} read={read} editions={editions} />
        )}
      </Resource>
      {state.status === 'ready' && children}
    </>
  )
}

function TheDay({
  event,
  days,
  lanes,
  deletion,
  read,
  editions,
}: {
  event: BtlEvent
  days: EventDays
  lanes: ReactNode
  deletion: RunDeletion
  read: Read
  editions: Settled<Edition[]>
}) {
  const { t } = useI18n()
  const band = useBand()
  const today = useToday()
  const [scored, , , races] = read
  const { counts, own, results, mine, readers, enters, enterable, left, active } = useTheDay(event, read)
  const known = editions.status === 'ready'
  const runnings = useMemo(
    () => runningsOf(known ? editions.data : [], event, races, results),
    [known, editions, event, races, results],
  )
  const milestones = useMemo(() => {
    const byId = new Map(races.map((race) => [race.id, race]))

    return runnings
      .filter((one) => one.id === event.id)
      .flatMap(runsOf)
      .map((one) => ({ run: one, milestone: milestoneOf(one, known ? runnings : null, scored, byId) }))
  }, [races, runnings, event, known, scored])

  const only = results.length === 1
  const total = (
    <Counters totals={totalsOf(results)} races={false} row said={t('event.after.total')} scored={counts} />
  )
  const itsMilestone = (result: Result | undefined) => milestones.find((one) => one.run.result.id === result?.id)
  const his = (memberNumber: string | null) => runsOfMember(runnings, memberNumber)
  const theOnly = only ? itsMilestone(results[0]) : undefined
  const myDay = only ? undefined : itsMilestone(mine[0])

  /* Whose run has a box of its own is not told a second time beside it. */
  const elsewhere = only ? results : myDay === undefined ? [] : mine
  const remembered = theRarest(
    milestones.flatMap(({ run: ran, milestone }) =>
      milestone === null || elsewhere.includes(ran.result) ? [] : [{ run: ran, milestone }],
    ),
  )
  const worth = (first: number) => <WorthRemembering remembered={remembered} first={first} readers={readers} />

  const next = nextOf(runnings, event, today)
  const again = next === undefined ? null : <NextEdition edition={next} />
  /* What he can do beside his own run, in either of the two boxes it may have. */
  const hisWays = (
    <>
      {/* A rating, like a result, is taken from a member whose fee stands alone (`CommentWriteApi`, `activeMember`). */}
      {active && <RateIt slug={event.slug} />}
      {left.length > 0 && <EntryWay event={event} races={left} league={false} besides={own} />}
    </>
  )
  const box =
    myDay !== undefined ? (
      <MyDay
        run={myDay.run}
        here={his(readers.me)}
        milestone={myDay.milestone}
        scored={counts}
        action={hisWays}
      />
    ) : enters !== null && enterable.length > 0 ? (
      <EntryBox
        event={event}
        races={enterable}
        league={enters === 'league'}
        nobody={results.length === 0}
        woman={readers.people.get(readers.me ?? '')?.gender === 'F'}
      />
    ) : null

  const past = (place: Place) =>
    editions.status === 'error' ? (
      place === 'pair' && <PastUnreadable failed={editions} />
    ) : (
      <PastCards place={place} runnings={runnings} here={event.id} readers={readers} band={band} />
    )
  const fromTheBox: RunDeletion = {
    ...deletion,
    remove: (result, asTheLeague) => deletion.remove(result, asTheLeague, 'box'),
  }
  /* With a long list the day and the next running share the column beside it. */
  const long = myDay !== undefined && remembered.length > 4

  return (
    <>
      {/* Where the only run stood: deleting it takes its box away, and what is said of that stands in its place, in
          front of whoever pressed (PDL, 24.10.2026). Always on the page, as a live region is (`DeletionSaid.tsx`). */}
      {/* It does not take the words back when it goes: the page it stands on goes only with the event, or back to the page
          of the day when the run deleted was the one that had ended it, and there the words are said under the boxes. */}
      <DeletionSaid inView said={deletion.saidAt === 'box' ? deletion.said : ''} clear={keep} />
      {theOnly !== undefined && (
        <OnlyRun
          run={theOnly.run}
          here={his(theOnly.run.result.memberNumber)}
          milestone={theOnly.milestone}
          readers={readers}
          action={mine.length === 1 && hisWays}
          tools={<RunTools result={theOnly.run.result} slug={event.slug} me={readers.me} deletion={fromTheBox} />}
        >
          {total}
        </OnlyRun>
      )}
      {results.length > 1 && total}
      {results.length === 0 ? (
        lanes
      ) : (
        <FinishCard
          races={own}
          results={results}
          readers={readers}
          band={band}
          several={days.first !== days.last}
        />
      )}

      {long ? (
        <div className="event-page__pair">
          {worth(band === 'desk' ? 7 : 6)}
          {again === null ? (
            box
          ) : (
            <div className="event-page__column">
              {box}
              {again}
            </div>
          )}
          {past('pair')}
        </div>
      ) : (
        <>
          {myDay !== undefined ? (
            <>
              <div className="event-page__pair">
                {worth(4)}
                {box}
              </div>
              {again}
            </>
          ) : (
            <>
              {worth(8)}
              <div className="event-page__pair">
                {box}
                {again}
              </div>
            </>
          )}
          <div className="event-page__pair">{past('pair')}</div>
        </>
      )}
      {past('under')}
    </>
  )
}

/**
 * „REZULTATI ČLANOVA" UNDER THE BOXES, on the days of the event as well as after it (PDL P9: the day of the race itself
 * counts). Nothing of it before the race: for the whole of next season's calendar the sentence would mean only „not
 * yet". After it, an event of one run has no table, since the run has a box of its own, and one of none says so to a
 * reader whom no box above has told it.
 *
 * What a deletion said stands here whatever is left of the table, because the last run deleted takes the table with it.
 */
export function EventResults({
  event,
  moment,
  deletion,
}: {
  event: BtlEvent
  moment: EventMoment
  deletion: RunDeletion
}) {
  const { t } = useI18n()
  const state = useAfterTheRace(event, deletion)

  /* After the race the boxes above are drawn from the same read, so it is they who say that it is on its way or did not
     arrive: said here too, one failure would be two alerts and one wait two lines that are read out alike. */
  if (moment === 'before' || (moment === 'after' && state.status !== 'ready')) {
    return null
  }

  return (
    <Resource state={state} inline label={t('event.results')}>
      {([read]) => <TheRows event={event} after={moment === 'after'} deletion={deletion} read={read} />}
    </Resource>
  )
}

function TheRows({
  event,
  after,
  deletion,
  read,
}: {
  event: BtlEvent
  after: boolean
  deletion: RunDeletion
  read: Read
}) {
  const { t } = useI18n()
  const band = useBand()
  const { counts, own, results, mine, readers, run, enters, enterable } = useTheDay(event, read)
  const told = after && (results.length === 1 || (enters !== null && enterable.length > 0))

  return (
    <>
      {/* First and in one place whatever stands under it: the one that said it is the one that takes it back when it goes
          (`DeletionSaid.tsx`), and the last run of the event takes the table with it. What was deleted from the box of
          the only run is said where that box stood, above, and here where it took those boxes with it: on the day of the
          race the last run deleted turns the page back into the page of the day. */}
      <DeletionSaid inView said={deletion.saidAt === 'rows' || !after ? deletion.said : ''} clear={deletion.setSaid} />
      {results.length > (after ? 1 : 0) ? (
        <ResultsTable
          results={results}
          races={own}
          slug={event.slug}
          scored={counts}
          readers={readers}
          band={band}
          deletion={deletion}
          /* His own day took the place of the box, so whoever enters results and ran here himself finds the way in here. */
          entry={after && enters === 'league' && mine.length > 0 && <EntryWay event={event} races={run} league />}
        />
      ) : (
        !told && (
          <>
            <h2 className="profile__section">{t('event.results')}</h2>
            <p className="profile__empty">{t('event.noResults')}</p>
          </>
        )
      )}
    </>
  )
}
