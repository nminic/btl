import { useLayoutEffect, useState, type RefObject } from 'react'

/** The rows a group of buttons breaks into: how many buttons the longest holds, and which buttons begin one. */
export type EvenRows = { columns: number; starts: ReadonlySet<number> }

/**
 * SO MANY BUTTONS IN AS FEW ROWS AS HOLD THEM, no two of which differ by more than one button, the longer rows first: thirteen
 * where eight fit are seven and six (owner, 26.12.2026: „zasto se ovoliko nebulozno lomi mnogo duzih trka u gornjem redu, a
 * manje kracih u donjem? Ne moze li ravnomernije?").
 *
 * @param fit how many of one width stand in a row, at least one
 */
export function evenRows(count: number, fit: number): EvenRows {
  const rows = Math.ceil(count / fit)
  const short = Math.floor(count / rows)
  const longer = count % rows
  const starts = Array.from({ length: rows }, (_, row) => row * short + Math.min(row, longer))

  return { columns: Math.ceil(count / rows), starts: new Set(starts) }
}

/** Two widths that differ by less than this are the same one: the browser rounds what it lays out. */
const A_HAIR = 1

/**
 * HOW MANY BUTTONS OF ONE WIDTH, that of the widest, stand in a row of the group; nothing while all of them stand in one row
 * as wide as each asks to be, and where nothing is laid out (a test's page).
 *
 * Each button is asked how wide its words are, whichever way the group is drawn at the time (`.seg--asked`). Read before the
 * first paint and again whenever the room changes, the shape of `heightOnto.ts`. The room is that of the parent, which has
 * no padding of its own (`.event-page__box-head`).
 */
export function useHowManyFit(group: RefObject<HTMLElement | null>, asked: boolean): number | null {
  const [fit, setFit] = useState<number | null>(null)

  /* After every render and not once: another language has other words. */
  useLayoutEffect(() => {
    const at = group.current
    const room = at?.parentElement

    if (!asked || at === null || !room) {
      return
    }

    const read = () => {
      setFit(room.clientWidth === 0 ? null : howManyFit(at, room.clientWidth))
    }

    read()

    const watching = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read)

    watching?.observe(room)

    return () => {
      watching?.disconnect()
    }
  })

  return fit
}

const px = (value: string) => Number.parseFloat(value) || 0

function howManyFit(group: HTMLElement, room: number): number | null {
  const around = getComputedStyle(group)
  const gap = px(around.columnGap)
  const inside =
    room - A_HAIR - px(around.paddingLeft) - px(around.paddingRight) - px(around.borderLeftWidth) - px(around.borderRightWidth)

  group.classList.add('seg--asked')

  const widths = [...group.children].map((button) => button.getBoundingClientRect().width)

  group.classList.remove('seg--asked')

  if (widths.reduce((sum, one) => sum + one + gap, -gap) <= inside) {
    return null
  }

  return Math.max(1, Math.floor((inside + gap) / (Math.max(...widths) + gap)))
}
