import { act, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { BtlEvent, Race } from '../../data/types'
import { I18nProvider } from '../../i18n/I18nProvider'
import { matchingMedia } from '../../test/media'
import { setupUser } from '../../test/user'
import { CalendarExtract } from './CalendarExtract'
import { AT_LEAST_WITH_A_SPONSOR, FITS_WITHOUT_A_SPONSOR, SPONSOR_ROOM, TWO_COLUMNS } from './rowsThatFit'

/**
 * HOW MANY RACES „Priprema, pozor, SAD!" SHOWS (PDL P24, variant A, owner 18.11.2026, and 20.12.2026):
 * as many whole rows as fit to the bottom, with a sponsor never fewer than six („kalendar treba da prikazuje
 * bar 6 trka"), and on a telephone the number the desktop measures without a sponsor („isti broj koji
 * izračuna desktop (oko devet)") and the six with one.
 *
 * **Every number in a case is different from every other**, so no answer satisfies a case by being one
 * of the others: there are twelve races ahead, six is the floor with a sponsor, nine the number
 * that stands for a desktop, and the measured room holds seven rows (350 over rows of 50) or six and
 * a half (325). Twelve ahead is more than any of them, so a list that showed everything there is would
 * be caught as well.
 */

const event = (id: number): BtlEvent => ({
  id,
  slug: `trka-${String(id)}`,
  name: `Trka ${String(id)}`,
  date: `2027-04-${String(id).padStart(2, '0')}`,
  city: 'Beograd',
  country: 'RS',
  kind: 'race',
  description: '',
  link: '',
  startTime: '',
  startsAt: '',
  copiedFrom: null,
  featured: false,
  highlighted: false,
})

const TWELVE = Array.from({ length: 12 }, (_, index) => event(index + 1))

const draw = (events: BtlEvent[], sponsored: boolean) => render(page(events, sponsored))

function page(events: BtlEvent[], sponsored: boolean) {
  return (
    <I18nProvider locale="sr">
      <MemoryRouter>
        {/* The grid `Home.tsx` stands it in, which carries the second class only with a sponsor. */}
        <div data-testid="grid" className={sponsored ? 'home__split home__split--sponsored' : 'home__split'}>
          <CalendarExtract events={events} races={[]} today="2027-04-01" sponsored={sponsored} />
        </div>
      </MemoryRouter>
    </I18nProvider>
  )
}

const rows = () => screen.getAllByRole('listitem').length

/** What the browser would say about the room: how tall the list is, how tall a row is, and how much less the last one. */
const room = { list: 0, row: 0, tail: 0 }

/** What the grid says stands round the logo of the sponsor. */
const roundTheLogo = () => screen.getByTestId('grid').style.getPropertyValue(SPONSOR_ROOM)
let observed: (() => void)[] = []
let frames: ((() => void) | undefined)[] = []
const disconnected = vi.fn()

class Watching {
  private readonly told: () => void
  constructor(told: () => void) {
    this.told = told
  }
  observe() {
    observed.push(this.told)
  }
  disconnect() {
    disconnected()
  }
}

function told() {
  act(() => {
    for (const one of observed) {
      one()
    }
  })
}

/** The next frame comes, with whatever was still waiting for it. */
function drawnAgain() {
  act(() => {
    for (const waiting of frames.splice(0)) {
      waiting?.()
    }
  })
}

/** The window grows or shrinks: what was measured is measured again. */
function resized() {
  told()
  drawnAgain()
}

describe('the races of „Priprema, pozor, SAD!"', () => {
  const previous = window.matchMedia

  afterEach(() => {
    window.matchMedia = previous
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    observed = []
    frames = []
    disconnected.mockClear()
  })

  /** Two columns or one, and a room of the given heights, read off the list and its rows. */
  function laidOut(columns: 1 | 2, list: number, row: number) {
    window.matchMedia = matchingMedia((query) => columns === 2 && query === TWO_COLUMNS)
    room.list = list
    room.row = row
    room.tail = 0
    vi.stubGlobal('ResizeObserver', Watching)
    vi.stubGlobal('requestAnimationFrame', (told: () => void) => frames.push(told))
    vi.stubGlobal('cancelAnimationFrame', (one: number) => {
      frames[one - 1] = undefined
    })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const last = this.tagName === 'LI' && this.nextElementSibling === null

      return new DOMRect(0, 0, 100, this.tagName === 'UL' ? room.list : room.row - (last ? room.tail : 0))
    })
  }

  it('with a sponsor shows as many whole rows as stand to the bottom, like without one', () => {
    laidOut(2, 350, 50)
    draw(TWELVE, true)

    expect(rows()).toBe(7)
  })

  /* „kalendar treba da prikazuje bar 6 trka" (owner, 20.12.2026). A room of four rows (200 over 50) is the
     old four, and it is six now; MUTATION: the floor back at 4 shows four here. */
  it('with a sponsor never fewer than six, however little room the column leaves', () => {
    laidOut(2, 200, 50)
    draw(TWELVE, true)

    expect(rows()).toBe(AT_LEAST_WITH_A_SPONSOR)
    expect(AT_LEAST_WITH_A_SPONSOR).toBe(6)
  })

  /* „Moze malo da se otkine iz gornjeg kalendarskog boksa ovaj prazan prostor i da se rasporedi iznad i ispod
     logoa sponzora?" (owner, 31.12.2026). Rows of 50, the last one 13 less, and a column that leaves 366 for the
     list and the logo together: seven rows are 350, so 16 are over, and with the 13 of the last row 29 stand
     round the logo. */
  describe('gives the logo of the sponsor what it has over its whole rows', () => {
    /** The column leaves so much for the two of them, and the list has it without what the logo was given. */
    const leaves = (whole: number) => {
      room.list = whole - (Number.parseFloat(roundTheLogo()) || room.tail)
    }

    function drawn() {
      laidOut(2, 353, 50)
      room.tail = 13
      const { rerender, unmount } = draw(TWELVE, true)

      again = (events) => {
        rerender(page(events, true))
      }
      gone = unmount
    }

    let again: (events: BtlEvent[]) => void
    let gone: () => void

    it('and the number of races stays what it was before the logo was given anything', () => {
      drawn()

      expect(rows()).toBe(7)
      expect(roundTheLogo()).toBe('29.00px')
    })

    /* The list is shorter by what the logo took (337, which alone is six rows). MUTATION: `given` left out. */
    it('and does not take it back at the next count', () => {
      drawn()
      leaves(366)
      expect(room.list).toBe(337)
      resized()

      expect(rows()).toBe(7)
      expect(roundTheLogo()).toBe('29.00px')
    })

    it('and gives another race the room once there is enough for one', () => {
      drawn()
      leaves(405)
      resized()

      expect(rows()).toBe(8)
      expect(roundTheLogo()).toBe('18.00px')
    })

    it('and only the room under the last race where the column has no more than six rows', () => {
      drawn()
      leaves(290)
      resized()

      expect(rows()).toBe(6)
      expect(roundTheLogo()).toBe('13.00px')
    })

    it('and a fraction of a pixel moves neither the races nor the logo', () => {
      drawn()
      leaves(366.3)
      resized()
      expect(roundTheLogo()).toBe('29.00px')

      leaves(399.8)
      resized()
      expect(rows()).toBe(8)
      expect(roundTheLogo()).toBe('13.00px')
    })

    /* At the edge of the eighth row, where each of the two layouts measures a hundredth its own way. MUTATION: one
       measure for both ways, which answers seven, then eight, then seven. */
    it('and keeps the number it has at the very edge of another', () => {
      drawn()
      leaves(399.51)
      resized()
      expect(rows()).toBe(8)

      leaves(399.49)
      resized()
      expect(rows()).toBe(8)

      leaves(398.9)
      resized()
      expect(rows()).toBe(7)

      leaves(399.49)
      resized()
      expect(rows()).toBe(7)
    })

    /* The one race a filter leaves is the last one, 37 tall and not 50. MUTATION: its height for the height of a row. */
    it('and leaves the logo where it stood when a filter leaves one race', () => {
      drawn()
      leaves(366)
      again(TWELVE.slice(0, 1))

      expect(rows()).toBe(1)
      expect(roundTheLogo()).toBe('29.00px')
    })

    it('and not before the next frame, once for however many times it is told', () => {
      drawn()
      leaves(405)
      told()
      told()

      expect(roundTheLogo()).toBe('29.00px')
      expect(frames.filter((one) => one !== undefined)).toHaveLength(1)

      drawnAgain()
      expect(roundTheLogo()).toBe('18.00px')
    })

    it('and waits for no frame once it is gone', () => {
      drawn()
      told()
      gone()

      expect(frames.filter((one) => one !== undefined)).toHaveLength(0)
    })

    it('and leaves it to the sheet in one column', () => {
      drawn()
      window.matchMedia = matchingMedia(() => false)
      resized()

      expect(roundTheLogo()).toBe('')
    })

    it('and nothing where there is no sponsor', () => {
      laidOut(2, 366, 50)
      draw(TWELVE, false)

      expect(rows()).toBe(7)
      expect(roundTheLogo()).toBe('')
    })
  })

  it('without a sponsor the floor is one row, not six', () => {
    laidOut(2, 200, 50)
    draw(TWELVE, false)

    expect(rows()).toBe(4)
  })

  it('with a sponsor in one column shows the six, and not the nine of a column with none', () => {
    laidOut(1, 600, 50)
    draw(TWELVE, true)

    expect(rows()).toBe(6)
  })

  it('shows what there is when there is less than that', () => {
    draw(TWELVE.slice(0, 3), true)

    expect(rows()).toBe(3)
  })

  it('without a sponsor, in two columns, shows as many whole rows as stand to the bottom', () => {
    laidOut(2, 350, 50)
    draw(TWELVE, false)

    expect(rows()).toBe(7)
  })

  it('and never a row cut in half', () => {
    laidOut(2, 325, 50)
    draw(TWELVE, false)

    expect(rows()).toBe(6)
  })

  it('and counts again when the column changes height, never down to no row at all', () => {
    laidOut(2, 20, 50)
    draw(TWELVE, false)

    expect(rows()).toBe(1)

    room.list = 350
    resized()

    expect(rows()).toBe(7)
  })

  it('in one column shows the number the desktop measures, and not the rows it drew', () => {
    /* A list in one column is as tall as its own rows, so counting it answers whatever it drew. */
    laidOut(1, 600, 50)
    draw(TWELVE, false)

    expect(rows()).toBe(FITS_WITHOUT_A_SPONSOR)
    expect(FITS_WITHOUT_A_SPONSOR).toBe(9)
  })

  it('goes back to that number when the window narrows to one column', () => {
    laidOut(2, 350, 50)
    draw(TWELVE, false)
    expect(rows()).toBe(7)

    window.matchMedia = matchingMedia(() => false)
    resized()

    expect(rows()).toBe(FITS_WITHOUT_A_SPONSOR)
  })

  it('keeps the number it has while nothing is laid out', () => {
    laidOut(2, 350, 0)
    draw(TWELVE, false)

    expect(rows()).toBe(FITS_WITHOUT_A_SPONSOR)
  })

  it('shows that number where nothing can be measured at all', () => {
    draw(TWELVE, false)

    expect(rows()).toBe(FITS_WITHOUT_A_SPONSOR)
  })

  /* The length filter can leave the list with nothing in it (`lengthFilter.test.tsx`), and a list with no rows
     has no row to measure. Whatever happens to the room while it is empty is not told to anybody, because
     the list's own size does not change (it takes the column's, `contain: size`), so the count has to be
     read again when races come back. */
  it('reads the room again when races come back into a list that had none', async () => {
    const user = setupUser()
    const short = (id: number): Race => ({
      id,
      eventId: id,
      name: 'Trka',
      renamed: false,
      kind: 'length',
      startTime: '',
      cutoffSeconds: 0,
      endsAt: '',
      startsAt: '',
      limitSeconds: 0,
      date: '2027-04-03',
      distanceKm: 5,
      ascentM: 0,
      descentM: 0,
      category: 'short',
      dots: ['short'],
    })

    laidOut(2, 350, 50)
    const { unmount } = render(
      <I18nProvider locale="sr">
        <MemoryRouter>
          <CalendarExtract events={TWELVE} races={TWELVE.map((one) => short(one.id))} today="2027-04-01" sponsored={false} />
        </MemoryRouter>
      </I18nProvider>,
    )
    expect(rows()).toBe(7)

    const group = screen.getByRole('group', { name: 'Distanca' })

    await user.click(within(group).getByRole('button', { name: /Ultra/ }))
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)

    // The column is shorter now, and nobody was told: the list drew nothing and so did not change size.
    room.list = 250
    await user.click(within(group).getByRole('button', { name: /^Sve/ }))

    expect(rows()).toBe(5)

    /* Gone before the next case begins, or the disconnecting it does is counted in that one. */
    unmount()
    disconnected.mockClear()
  })

  it('stops watching when it is gone', () => {
    laidOut(2, 350, 50)
    const { unmount } = draw(TWELVE, false)

    unmount()

    expect(disconnected).toHaveBeenCalledTimes(1)
  })
})
