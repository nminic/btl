import { ROSTER_TASKS, type RosterTaskKind } from '../../data/types'
import { dataOr, failed, useRosterForTheCount } from '../../data/useResource'
import { useSession } from '../../session/useSession'
import { EVENT_TABLE_PATH } from './eventTableList'
import { addressWithView, type EventTaskKind } from './eventWork'
import { useMayAskWhatWaits, useMayOpen, usePermittedQueues } from './mayOpen'
import { usePendingForTheCount, waitingIn } from './pending'
import type { Queue, QueueId } from './queues'
import { addressWithChoice, ROSTER_PATH, type Operational } from './rosterList'
import { addressWithChoice as teamsWithChoice, TEAM_TABLE_PATH, TEAM_TASKS } from './teamTableList'

/* The screens with a view and the kinds of work chosen. Both are written into the address, which is what makes them win over
   whatever the reader chose last. */
const roster = (operational: Operational, kinds: readonly RosterTaskKind[]): string =>
  `${ROSTER_PATH}?${addressWithChoice(new URLSearchParams(), operational, new Set(kinds)).toString()}`
const events = (kinds: readonly EventTaskKind[]): string =>
  `${EVENT_TABLE_PATH}?${addressWithView(new URLSearchParams(), 'action', new Set(kinds)).toString()}`

/**
 * THE SCREEN WHAT WAITS IN EACH QUEUE WAITS ON, and the address it opens at with that work chosen. The queues had addresses of
 * their own that sent on to these, and they are gone (owner, 23.12.2026, PDL „osam strana administracije”, (f)), so the way in
 * says where it leads itself.
 */
const WORK_OF: Record<QueueId, { screen: string; at: string }> = {
  /* The three kinds its queue held: the reports, the corrections and the new races. */
  results: { screen: EVENT_TABLE_PATH, at: events(['report', 'correction', 'newRace']) },
  /* Every kind, since it is counted off „Takmičari” itself (`useQueueCounts`). */
  payments: { screen: ROSTER_PATH, at: roster('action', ROSTER_TASKS) },
  teams: {
    screen: TEAM_TABLE_PATH,
    at: `${TEAM_TABLE_PATH}?${teamsWithChoice(new URLSearchParams(), 'action', new Set(TEAM_TASKS)).toString()}`,
  },
  profiles: { screen: ROSTER_PATH, at: roster('action', ['bio', 'photo']) },
  comments: { screen: EVENT_TABLE_PATH, at: events(['comment']) },
}

/** What is waiting in each queue whose screen this person may open, in the order of `QUEUES`. */
export type QueueCounts = {
  counted: { queue: Queue; count: number }[]
  /** Whether the lists the numbers come from have answered, one way or the other. */
  answered: boolean
  /** Whether that list failed, so whatever is counted off it is short. */
  failed: boolean
}

/**
 * How many items each old queue holds, for the way into administration (`whereAdministrationOpens`), and whether the
 * list they are counted off could be read, which the strip beside administration says (`SectionNav.tsx`).
 *
 * NOT DRAWN ANYWHERE since phase 5d of „Takmičari”: no queue is a row of the strip any more, and the number in the header is
 * the sum of the numbers of the three screens (`app/Shell.tsx`). Counted through `waitingIn` as every other reader of the
 * list counts (`pending.ts`).
 *
 * THE QUEUE OF THE PAYMENTS IS COUNTED OFF „TAKMIČARI” AND NOT OFF THE ITEMS OF VERIFICATION, because there is no such
 * queue (owner, 27.09.2026: „Reda za verifikaciju uplate NEMA i ne uvodi se") and nothing writes it. A payment that waits is a
 * task of a row of „Takmičari”, and so are an address nobody confirmed and a reminder, which no queue holds at all: counted
 * here are the competitors with a task that is not a biography or a picture, which the queue of the profiles counts. So the way
 * in leads to „Takmičari” whenever its button „Zahteva akciju” shows a number (owner, 28.11.2026, PDL P21, O1), in the place
 * the payments have among the queues (MY derivation: nothing written orders the screens).
 *
 * Read for what it is worth rather than waited for: a list still on its way counts as nought. Whoever has to wait for the
 * real numbers asks `answered`.
 *
 * Only the queues this person may work in and whose screen he may open (owner, 30.07.2026): a moderator is not to be aware
 * that there are actions nobody gave him, and a number that counted the rest would send him
 * looking for work he cannot reach.
 */
export function useQueueCounts(): QueueCounts {
  const { decisions } = useSession()
  const mayAsk = useMayAskWhatWaits()
  const items = usePendingForTheCount(mayAsk)
  const open = useMayOpen()
  const queues = usePermittedQueues().filter((queue) => open(WORK_OF[queue.id].screen))
  const waiting = dataOr(items, [])
  const mayOpenRoster = open(ROSTER_PATH)
  const people = useRosterForTheCount(mayOpenRoster)
  const onTheRoster = dataOr(people, { seasonOnSale: 0, competitors: [] }).competitors.filter((row) =>
    row.tasks.some((task) => task.kind !== 'bio' && task.kind !== 'photo'),
  ).length

  return {
    counted: queues.map((queue) => ({
      queue,
      count: queue.id === 'payments' ? onTheRoster : waitingIn(waiting, decisions, queue.id).length,
    })),
    /* An answer that is not asked for is never going to arrive, and a screen that waited for it (the
       way into administration) would wait for ever. */
    answered: (!mayAsk || items.status !== 'loading') && (!mayOpenRoster || people.status !== 'loading'),
    failed: failed(items),
  }
}

/**
 * Where administration opens: the first queue with something waiting in it (owner, 28.11.2026,
 * PDL P21, O1: „klik na „Administracija” vodi na prvi red koji nešto čeka”), which since the old screens went is
 * the screen that work waits on, with that work chosen (`WORK_OF`).
 *
 * In the order of `QUEUES`, and only among the queues whose screen this person may open, since work he
 * may not reach is work he is not to know about (owner, 30.07.2026).
 *
 * Where nothing waits, „Takmičari” with everybody in it, as the option the owner chose says („ako ništa ne čeka, na
 * Članove”, plan of 28.11.2026, O1-B; „Članovi” is that screen since its phase 5d). For somebody who may not open it, the
 * first screen he may, and the front page where he may open none: MY derivation from the decision of
 * 30.07.2026 („Njihove adrese otvaraju prvi red odnosno prvi entitet koji ta osoba sme, a naslovnu
 * kad ne sme nijedan"), and not the owner's words. „Takmičari” is the first of the records
 * (`ENTITY_FORMS`), so it is the first one he may open whenever he may.
 *
 * The last step (`''`) is a moderator whose every right is over work whose screen the superadmin alone opens so far (`needs.ts`): he is
 * offered administration by his right and there is no screen of it for him yet.
 */
export function whereAdministrationOpens(counted: QueueCounts['counted'], entities: { path: string }[]): string {
  const first = counted.find(({ count }) => count > 0)?.queue

  if (first !== undefined) {
    return WORK_OF[first.id].at
  }

  const screen = entities[0]?.path ?? ''

  return screen === ROSTER_PATH ? roster('all', ROSTER_TASKS) : screen
}
