import type { Band } from '../pages/event/loyalty'
import { matchingMedia } from './media'

/** The width each of the three pages of an event begins at (`pages/event/useBand.ts`), in letters. */
const FROM: Record<Band, number> = { phone: 0, tablet: 43.75, desk: 56.25 }

const before = window.matchMedia

afterEach(() => {
  window.matchMedia = before
})

/** The page read on a telephone, a tablet or a computer, until the case ends, by a reader who has asked for less
 *  motion, so that the figures of the blue row stand from the start (`pages/home/useCountUp.ts`). */
export function onA(band: Band): void {
  window.matchMedia = matchingMedia((query) => {
    if (query.includes('prefers-reduced-motion')) {
      return true
    }

    const least = /min-width: ([\d.]+)em/.exec(query)?.[1]

    return least !== undefined && Number(least) <= FROM[band]
  })
}
