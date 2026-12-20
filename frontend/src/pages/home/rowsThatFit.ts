import { useLayoutEffect, useState, type RefObject } from 'react'

/**
 * HOW MANY RACES „Priprema, pozor, SAD!" SHOWS (PDL P24, variant A, owner 18.11.2026, changed 20.12.2026).
 *
 * „Kad nema aktivnog sponzora, „Priprema, pozor, SAD!” prikazuje onoliko trka koliko stane do dna, a
 * kad sponzor postoji prikazuje četiri; kolone su uvek poravnate." **The four is overturned**: „kalendar
 * treba da prikazuje bar 6 trka" (owner, 20.12.2026), so with a sponsor the calendar takes what is left of
 * the column in whole rows, as without one, and never fewer than six. And on a telephone:
 * „Broj trka u „Priprema, pozor, SAD!” na telefonu je isti kao na desktopu: [...] bez sponzora isti broj
 * koji izračuna desktop (oko devet)." With a sponsor the telephone shows the six, which is the fewest
 * there are (my derivation, not a sentence of the owner's: nothing there is measured to fill).
 */

/**
 * The fewest races there are with a sponsor, on every width, and the number there are where nothing
 * can be measured (one column, jsdom): „kalendar treba da prikazuje bar 6 trka" (owner, 20.12.2026,
 * PDL „Kalendar uz sponzora prikazuje najmanje šest trka"). It was four until then, a number the box of
 * the day took out of the column; since 20.12.2026 the box is as tall as it needs, and the calendar takes
 * what is left in whole rows, as without a sponsor, but never fewer than these.
 */
export const AT_LEAST_WITH_A_SPONSOR = 6

/**
 * Without a sponsor, wherever there is no bottom to fill to: one column (a telephone, a tablet), jsdom,
 * and the first drawing before anything has been measured.
 *
 * It is the number the two columns measure where the page has stopped growing, so that a telephone
 * shows what a desktop does („isti broj koji izračuna desktop"). The column of the page is at most
 * 1100px wide (`app/Shell.css`), which it reaches at a window of about 1115px with the scrollbar, and
 * from there on the left column, and so the bottom, no longer moves.
 *
 * Measured in Chrome on the built bundle, 20.11.2026, with the sample data and no sponsor: at 1115,
 * 1280 and 1440 the list is 454,88px tall under rows of 49,80px, which is nine whole rows and 6,70px
 * over. Narrower, the address of the president wraps longer and the desktop counts more or as many:
 * nine at 860, 900 and 1024, ten at 960 and 1000. Measure it again if the left column ever changes.
 */
export const FITS_WITHOUT_A_SPONSOR = 9

/**
 * Where the front page stands in two columns: „Podela važi od 860px" (PDL P24). It is the query
 * `Home.css` splits the page at, and a case holds the two to each other (`homeLayoutStyle.test.ts`).
 */
export const TWO_COLUMNS = '(min-width: 53.75em)'

/**
 * The number of races, given the list they stand in.
 *
 * In two columns, with a sponsor or without, the list is as tall
 * as the column beside it leaves it (`Home.css` takes its own height out of the reckoning with
 * `contain: size`, so the rows drawn in it never make it taller), and the answer is how many whole rows
 * stand in that height. A row cut in half is not shown: it would be a race whose name is half there.
 *
 * In one column there is no bottom to fill to, and the list is as tall as its own rows: counting them
 * would only count what was drawn. So there the answer is the number above, and the query is asked
 * every time, so that a window narrowed across 860px goes back to it.
 *
 * At least one, so that a column squeezed for a moment never empties the list: a list with no rows
 * would say „nothing ahead" over races there are, and would have no row left to measure when the
 * column is given its room back. The height of a row is read off the rows drawn. The shape of reading
 * is `components/growing.ts`'s `useColumns`: once by hand, then watched, and nothing at all where
 * there is no layout to read.
 *
 * @param list    the list of races, which is what is measured
 * @param sponsored whether there is a sponsor of the day: the answer is then never under
 *                {@link AT_LEAST_WITH_A_SPONSOR}, and in one column it is that number
 * @param available how many races there are to draw in it, whatever fits. Not a measure of anything: it is there so that the
 *                height of a row is read again when races come back into a list that had none (a length
 *                chosen that has no race ahead, and then another), because a list with no rows has no
 *                row to measure and the count it keeps would otherwise be the one of before the
 *                window or the text was changed.
 */
export function useRowsThatFit(
  list: RefObject<HTMLElement | null>,
  sponsored: boolean,
  available: number,
): number {
  const alone = sponsored ? AT_LEAST_WITH_A_SPONSOR : FITS_WITHOUT_A_SPONSOR
  const [rows, setRows] = useState<number | null>(null)

  useLayoutEffect(() => {
    const at = list.current

    if (at === null || typeof ResizeObserver === 'undefined') {
      return
    }

    /* Named here rather than read off the ref inside, so what is measured is the element the effect
       was set up for (`useColumns`'s own reason). */
    const room: HTMLElement = at

    function count() {
      if (!window.matchMedia(TWO_COLUMNS).matches) {
        setRows(null)
        return
      }

      /* The rows are of one height (a name never wraps, `.extract__name`), so the tallest of them is
         the height of any. */
      const row = Math.max(0, ...[...room.children].map((one) => one.getBoundingClientRect().height))

      /* Nothing laid out yet: the number stands where it was. */
      if (row === 0) {
        return
      }

      setRows(Math.max(sponsored ? AT_LEAST_WITH_A_SPONSOR : 1, Math.floor(room.getBoundingClientRect().height / row)))
    }

    count()

    const watching = new ResizeObserver(count)
    watching.observe(room)

    return () => {
      watching.disconnect()
    }
  }, [list, sponsored, available])

  return rows ?? alone
}
