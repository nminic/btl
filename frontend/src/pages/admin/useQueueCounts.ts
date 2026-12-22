import { ROSTER_TASKS } from '../../data/types'
import { dataOr, failed, useRosterForTheCount } from '../../data/useResource'
import { useSession } from '../../session/useSession'
import { useMayAskWhatWaits, useMayOpen, usePermittedQueues } from './mayOpen'
import { usePendingForTheCount, waitingIn } from './pending'
import type { Queue } from './queues'
import { addressWithChoice, ROSTER_PATH } from './rosterList'

/** The view „Zahteva akciju” of „Takmičari” with every kind, written into the address so it wins over the remembered choice. */
const WORK_OF_THE_ROSTER = `${ROSTER_PATH}?${addressWithChoice(new URLSearchParams(), 'action', new Set(ROSTER_TASKS)).toString()}`

/** What is waiting in each queue this person may work in, in the order of `QUEUES`. */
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
 * Only the queues this person may open (owner, 30.07.2026): a moderator is not to be aware
 * that there are actions nobody gave him, and a number that counted the rest would send him
 * looking for work he cannot reach.
 */
export function useQueueCounts(): QueueCounts {
  const { decisions } = useSession()
  const mayAsk = useMayAskWhatWaits()
  const items = usePendingForTheCount(mayAsk)
  const queues = usePermittedQueues()
  const waiting = dataOr(items, [])
  const mayOpenRoster = useMayOpen()(ROSTER_PATH)
  const roster = useRosterForTheCount(mayOpenRoster)
  const onTheRoster = dataOr(roster, { seasonOnSale: 0, competitors: [] }).competitors.filter((row) =>
    row.tasks.some((task) => task.kind !== 'bio' && task.kind !== 'photo'),
  ).length

  return {
    counted: queues.map((queue) => ({
      queue,
      count: queue.id === 'payments' ? onTheRoster : waitingIn(waiting, decisions, queue.id).length,
    })),
    /* An answer that is not asked for is never going to arrive, and a screen that waited for it (the
       way into administration) would wait for ever. */
    answered: (!mayAsk || items.status !== 'loading') && (!mayOpenRoster || roster.status !== 'loading'),
    failed: failed(items),
  }
}

/**
 * Where administration opens: the first queue with something waiting in it (owner, 28.11.2026,
 * PDL P21, O1: „klik na „Administracija” vodi na prvi red koji nešto čeka”).
 *
 * The address of a queue leads on to the screen its work waits on (`app/screens.tsx`), with that work chosen, and the
 * address of the members to „Takmičari”, „Svi takmičari”. Work counted off „Takmičari” itself leads to its view „Zahteva
 * akciju” with every kind, since the old address of the payments would choose the payments alone.
 *
 * In the order of `QUEUES`, and only among the queues this person may open, since a queue he
 * may not open is one he is not to know about (owner, 30.07.2026).
 *
 * Where nothing waits, the members, as the option the owner chose says („ako ništa ne čeka, na
 * Članove”, plan of 28.11.2026, O1-B). For somebody who may not open the members, the first record
 * he may, then the first queue he may, then the front page: MY derivation from the decision of
 * 30.07.2026 („Njihove adrese otvaraju prvi red odnosno prvi entitet koji ta osoba sme, a naslovnu
 * kad ne sme nijedan"), and not the owner's words. The members are the first of the records
 * (`ENTITY_FORMS`), so the first record he may open is the members whenever he may.
 *
 * The last step, the front page (`''`), is not reached through the portal: somebody who may open
 * neither a record nor a queue is turned away by the door of administration before this is asked
 * (`needs.ts`, `adminFlows.test.tsx`, „sends away a moderator who holds nothing at all"). It stands so
 * the answer is an address whatever is handed in, and not a branch nobody can walk.
 */
export function whereAdministrationOpens(counted: QueueCounts['counted'], entities: { path: string }[]): string {
  const first = counted.find(({ count }) => count > 0)?.queue

  if (first?.id === 'payments') {
    return WORK_OF_THE_ROSTER
  }

  return first?.path ?? entities[0]?.path ?? counted[0]?.queue.path ?? ''
}
