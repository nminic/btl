import { dataOr, failed, usePaymentsDueForTheCount } from '../../data/useResource'
import { useSession } from '../../session/useSession'
import { usePermittedQueues, useWhatTheCountsMayAsk } from './mayOpen'
import { usePendingForTheCount } from './pending'
import { countFor, notMembersYetIn, type Queue } from './queues'

/** What is waiting in each queue this person may work in, in the order the strip names them. */
export type QueueCounts = {
  counted: { queue: Queue; count: number }[]
  /** Whether both files the numbers come from have answered, one way or the other. */
  answered: boolean
  /** Whether the file of verification failed, so the numbers it feeds are short. */
  failed: boolean
}

/**
 * The numbers beside the queues, for the strip beside administration and for the way into it.
 *
 * Counted through `countFor`, one queue at a time (`queues.ts`), off the same two files the
 * counter in the header reads (`app/Shell.tsx`), so the tally, the list on a telephone, the
 * header and the choice of where administration opens are one number and cannot part
 * (owner, 30.07.2026: „Nijedan broj na portalu ne stoji na dva mesta", and the number beside
 * a queue „se broji kroz isto mesto kroz koje broji i brojač u zaglavlju").
 *
 * Read for what it is worth rather than waited for: a file still on its way counts as nought,
 * which is what keeps the strip from holding up the work beside it. Whoever has to wait for
 * the real numbers asks `answered`.
 *
 * Only the queues this person may open (owner, 30.07.2026): a moderator is not to be aware
 * that there are actions nobody gave him, and a number that counted the rest would send him
 * looking for work he cannot reach.
 */
export function useQueueCounts(): QueueCounts {
  const { decisions } = useSession()
  const mayAsk = useWhatTheCountsMayAsk()
  const items = usePendingForTheCount(mayAsk.verification)
  /* The Uplate tab is counted off the derived list and not off the file, because nothing
     writes that queue any more (`queues.ts`, `notMembersYet`). */
  const due = usePaymentsDueForTheCount(mayAsk.payments)
  const queues = usePermittedQueues()
  const waiting = {
    notMembersYet: notMembersYetIn(dataOr(due, null)),
    items: dataOr(items, []),
    decisions,
  }

  return {
    counted: queues.map((queue) => ({ queue, count: countFor(waiting, queue) })),
    /* An answer that is not asked for is never going to arrive, and a screen that waited for it (the
       way into administration) would wait for ever. */
    answered:
      (!mayAsk.verification || items.status !== 'loading') && (!mayAsk.payments || due.status !== 'loading'),
    failed: failed(items),
  }
}

/**
 * Where administration opens: the first queue with something waiting in it (owner, 28.11.2026,
 * PDL P21, O1: „klik na „Administracija” vodi na prvi red koji nešto čeka”).
 *
 * In the order of the strip, and only among the queues this person may open, since a queue he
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
  return (
    counted.find(({ count }) => count > 0)?.queue.path ?? entities[0]?.path ?? counted[0]?.queue.path ?? ''
  )
}
