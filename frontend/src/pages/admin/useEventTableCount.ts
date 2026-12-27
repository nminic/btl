import type { BtlEvent, Race } from '../../data/types'
import { combineResources, useHowManyTimesDropped, useResource, type ResourceState } from '../../data/useResource'
import { useSession } from '../../session/useSession'
import { useMayOpen } from './mayOpen'
import { useWorkOfTheEvents, waitingIn } from './pending'
import { EVENT_TABLE_PATH, eventsShown } from './eventTableList'
import { countsOf, EVENT_TASKS, everyTask, workOf, type EventTaskKind } from './eventWork'
import { waitingWorkOf, worked, type WaitingWork } from './waitingWork'

/** The work list of „Događaji” by kind, which the number below and the panel (`panel/WaitingBlock.tsx`) both read. */
export function useEventTableWork(): ResourceState<WaitingWork<EventTaskKind>> {
  const { decisions } = useSession()
  const mayOpen = useMayOpen()(EVENT_TABLE_PATH)
  const events = useResource<BtlEvent[]>('events', { revision: useHowManyTimesDropped('events'), asked: mayOpen })
  const races = useResource<Race[]>('races', { revision: useHowManyTimesDropped('races'), asked: mayOpen })

  return worked(combineResources(events, races, useWorkOfTheEvents(mayOpen)), ([theEvents, theRaces, waiting]) => {
    const work = workOf(
      eventsShown(theEvents),
      theRaces,
      waitingIn(waiting.runs, decisions, 'results'),
      waitingIn(waiting.comments, decisions, 'comments'),
    )

    return waitingWorkOf(
      EVENT_TASKS,
      countsOf(work),
      everyTask(work).map(({ kind, item }) => ({ kind, since: item.date })),
    )
  })
}

/**
 * HOW MANY TASKS THE VIEW „ZAHTEVA AKCIJU” OF THE SCREEN „DOGAĐAJI” HOLDS, for the navigation, and nothing for a reader
 * who may not open the screen (the plan of 20.12.2026: „Faza 2: radna lista. … broj uz „Događaji” bez nule”). Tasks and
 * not events (owner, 19.12.2026: „Broj uz „Događaji” i uz „Zahteva akciju” broji stavke …, ne događaje”).
 *
 * <p>Counted off the same three answers the screen draws from, through the same function (`workOf`, `countsOf`), so the
 * number beside the entry and the number beside the view cannot part: a task on a training, which the screen does not
 * draw, is not counted either.
 *
 * <p><b>Every answer or no number</b> (the plan, „Stanja ekrana”: „brojevi uz prikaze i u navigaciji se ne pišu dok nisu
 * poznati”; the review of PR 944 found the same as a high finding on „Timovi”). Counted over the items alone, before the
 * events and the races, a report finds no event to stand under and is not counted, and a number short by it is a
 * number that sends the administrator the wrong way.
 *
 * <p>ADDED TO THE NUMBER IN THE HEADER (`app/Shell`, `useWaiting`): what this counts is what the old rows „Rezultati” and
 * „Komentari” counted, and they are rows of the strip no more, so the work is counted once (owner, 21.12.2026, PDL Timovi faza 3, (e)).
 *
 * @returns the number of tasks, or `undefined` for a reader who may not open the screen and while any of the three
 *          answers has not arrived
 */
export function useEventTableCount(): number | undefined {
  const mayOpen = useMayOpen()(EVENT_TABLE_PATH)
  const work = useEventTableWork()

  return mayOpen && work.status === 'ready' ? work.data.total : undefined
}
