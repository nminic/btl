import type { Band } from './loyalty'

/**
 * WHERE EACH MEMBER STANDS ON THE WAY TO THE LINE (owner, 26.12.2026: „treba da se zove Ulazak u cilj, a da brza vremena
 * idu desno, a sporija levo … ciljnu traku skroz desno"), in units of a sixteenth of the letter, so that a reader who
 * has set larger letters gets a larger drawing and not circles over one another.
 *
 * The place is how far he was behind the best on that race, and never the time itself: the best stands at the tape and
 * the left edge is at least forty per cent weaker, so a small difference is not drawn as a large one.
 */

/** The name and the time stand under a circle up to this many circles; over it they are shown on the pointer and the
 *  focus, and an axis is drawn (owner, 26.12.2026: „ime i vreme stoje uz kružić i kad je samo jedan rezultat"). */
export const NAMED_UP_TO: Record<Band, number> = { desk: 14, tablet: 8, phone: 5 }

const LEAST_SPAN = 0.4

/** The room one figure under the line takes with the space beside it, so that no two stand on one another where the
 *  letters are big and the line short (WCAG 1.4.4). */
const ROOM_FOR_A_TICK = 64

/** Under this width a line of more than twelve is drawn in smaller circles. */
const NARROW = 420

export type FinishLine = {
  named: boolean
  small: boolean
  height: number
  /** By the order the figures were handed in. */
  places: { left: number; bottom: number }[]
  /** The way from the last of a row to the tape. */
  ways: { left: number; bottom: number }[]
  /** The figures under the line, where the circles do not carry their own. */
  ticks: { left: number; figure: number }[]
}

/**
 * @param figures the seconds, or the kilometres of a race against the clock, the best first
 * @param timed   whether more is better
 */
export function finishLineOf(figures: readonly number[], timed: boolean, width: number, band: Band): FinishLine {
  const named = figures.length <= NAMED_UP_TO[band]
  const small = !named && width < NARROW && figures.length > 12
  const best = figures[0] ?? 0
  const behind = (figure: number) => (best === 0 ? 0 : timed ? 1 - figure / best : figure / best - 1)
  const span = Math.max(LEAST_SPAN, ...figures.map(behind))
  const [start, end] = small ? [18, 36] : named ? [46, 62] : [24, 44]
  const x = (share: number) => width - end - (share / span) * (width - start - end)
  const apart = small ? 33 : named ? (band === 'phone' ? 76 : 84) : 44
  const rowHeight = small ? 38 : named ? 80 : 46
  const foot = named ? 6 : 10
  /* How far left the last circle of each row stands, the lowest row first. */
  const rows: number[] = []

  const places = figures.map((figure) => {
    const left = x(behind(figure))
    const free = rows.findIndex((last) => last - left >= apart)
    const row = free === -1 ? rows.length : free

    rows[row] = left

    return { left, bottom: foot + row * rowHeight }
  })
  const middle = small ? 13 : named ? 47 : 17
  const marks = Math.max(2, Math.min(band === 'phone' ? 3 : 5, Math.floor((width - start - end) / ROOM_FOR_A_TICK) + 1))

  return {
    named,
    small,
    height: rows.length * rowHeight + (named ? 8 : 12),
    places,
    ways: rows.map((left, row) => ({ left, bottom: foot + row * rowHeight + middle })),
    ticks: named
      ? []
      : Array.from({ length: marks }, (_, at) => {
          const share = (span * at) / (marks - 1)

          return { left: x(share), figure: best * (timed ? 1 - share : 1 + share) }
        }),
  }
}
