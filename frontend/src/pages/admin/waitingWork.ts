import type { ResourceState } from '../../data/useResource'

/**
 * WHAT WAITS ON ONE SCREEN OF THE ADMINISTRATION, once and for both of its readers: the number beside its entry in the
 * navigation, and the first block of the panel, which says the same number by kind and how long the oldest of each has
 * waited (PDL, 27.12.2026, „Početni panel administracije se pravi po nacrtu”). One count and two readers, so the panel
 * can never say another number than the strip beside it.
 */
export type WaitingWork<K extends string> = {
  /** The number the navigation carries. Not always the sum of the kinds: a competitor with two kinds is counted once. */
  total: number
  /** The kinds something waits in, in the order of the screen; a kind nothing waits in is not here. */
  kinds: { kind: K; count: number; since: string }[]
}

/**
 * @param order  every kind of the screen, in the order it offers them
 * @param counts what the screen counts (`countsOf` of its own list)
 * @param days   the day every one of the tasks counted has waited since, `YYYY-MM-DD`
 */
export function waitingWorkOf<K extends string>(
  order: readonly K[],
  counts: { action: number; kinds: Record<K, number> },
  days: readonly { kind: K; since: string }[],
): WaitingWork<K> {
  return {
    total: counts.action,
    kinds: order.flatMap((kind) => {
      const [oldest] = days
        .filter((one) => one.kind === kind)
        .map((one) => one.since)
        .sort()

      return oldest === undefined ? [] : [{ kind, count: counts.kinds[kind], since: oldest }]
    }),
  }
}

/** The state of a read with what is worked out of its answer in the place of the answer. */
export function worked<A, B>(state: ResourceState<A>, by: (data: A) => B): ResourceState<B> {
  return state.status === 'ready' ? { status: 'ready', data: by(state.data) } : state
}
