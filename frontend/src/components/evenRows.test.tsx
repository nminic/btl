import { act, render, screen } from '@testing-library/react'
import { evenRows } from './evenRows'
import { Segmented } from './Segmented'

/**
 * MORE BUTTONS THAN A ROW HOLDS (owner, 26.12.2026: „zasto se ovoliko nebulozno lomi mnogo duzih trka u gornjem redu, a manje
 * kracih u donjem? Ne moze li ravnomernije?"). jsdom lays nothing out, so the widths are handed in; what a browser makes of
 * it is `geometry/eventPage.geometry.ts`'s.
 */
const rowsOf = (count: number, fit: number) => {
  const starts = [...evenRows(count, fit).starts]

  return starts.map((from, at) => (starts[at + 1] ?? count) - from)
}

describe('the rows a choice breaks into', () => {
  it.each([
    [13, 8, [7, 6]],
    [9, 8, [5, 4]],
    [13, 5, [5, 4, 4]],
    [11, 4, [4, 4, 3]],
    [8, 8, [8]],
    [3, 2, [2, 1]],
    [3, 1, [1, 1, 1]],
  ])('%i where %i fit', (count, fit, rows) => {
    expect(rowsOf(count, fit)).toEqual(rows)
    expect(evenRows(count, fit).columns).toBe(rows[0])
  })

  it('are as few as hold them, never fuller than the room and never two apart, the longer first', () => {
    for (let count = 2; count <= 20; count++) {
      for (let fit = 1; fit <= 20; fit++) {
        const rows = rowsOf(count, fit)

        expect(rows.reduce((sum, one) => sum + one, 0)).toBe(count)
        expect(rows).toHaveLength(Math.ceil(count / fit))
        expect(Math.max(...rows)).toBeLessThanOrEqual(fit)
        expect(Math.max(...rows) - Math.min(...rows)).toBeLessThanOrEqual(1)
        expect(rows.toSorted((left, right) => right - left)).toEqual(rows)
      }
    }
  })
})

describe('the choice that breaks evenly', () => {
  /* Thirteen buttons of 50 but for the first, of 60, so what fits is told by the widest and not by any other. */
  const OPTIONS = Array.from({ length: 13 }, (_, at) => ({ key: String(at), content: `dužina ${String(at)}` }))
  let room = 0
  let changed: (() => void) | null = null
  let watched: Element[] = []

  class FakeResizeObserver {
    private readonly callback: () => void

    constructor(callback: () => void) {
      this.callback = callback
    }

    observe(what: Element) {
      watched.push(what)
      changed = this.callback
    }

    disconnect() {
      watched = []
      changed = null
    }
  }

  beforeEach(() => {
    room = 0
    changed = null
    watched = []
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => room)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      /* Drawn out while it is not being asked, which is what a width must not be read as. */
      const asked = this.parentElement?.classList.contains('seg--asked') === true

      return DOMRect.fromRect({ width: asked ? (this.textContent === 'dužina 0' ? 60 : 50) : 500, height: 32 })
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  const draw = (even: boolean, count = 13) =>
    render(<Segmented even={even} label="Dužina" options={OPTIONS.slice(0, count)} value="1" onChange={() => undefined} />)
  const group = () => screen.getByRole('group', { name: 'Dužina' })
  const begin = () => screen.getAllByRole('button').flatMap((one, at) => (one.classList.contains('seg__b--first') ? [at] : []))

  it('is rows of one width, and one row as before once the room holds them all', () => {
    room = 500
    draw(true)

    /* 499 over 60 is eight. */
    expect(group()).toHaveClass('seg--even')
    expect(group()).not.toHaveClass('seg--asked')
    expect(group().style.getPropertyValue('--columns')).toBe('7')
    expect(begin()).toEqual([0, 7])
    expect(watched).toEqual([group().parentElement])

    room = 300
    act(() => changed?.())
    expect(group().style.getPropertyValue('--columns')).toBe('4')
    expect(begin()).toEqual([0, 4, 7, 10])

    /* Twelve of 50 and one of 60, and a hair. */
    room = 661
    act(() => changed?.())
    expect(group()).toHaveClass('seg', { exact: true })
    expect(group().style.getPropertyValue('--columns')).toBe('')
    expect(begin()).toEqual([])

    room = 660
    act(() => changed?.())
    expect(group()).toHaveClass('seg--even')
  })

  it('leaves room for the gaps, the edge and the padding of the group', () => {
    room = 500
    vi.spyOn(globalThis, 'getComputedStyle').mockReturnValue(
      Object.assign(document.createElement('i').style, {
        columnGap: '4px',
        paddingLeft: '30px',
        paddingRight: '30px',
        borderLeftWidth: '2px',
        borderRightWidth: '2px',
      }),
    )
    draw(true)

    /* 435 and a gap over 64 is six: three rows. */
    expect(group().style.getPropertyValue('--columns')).toBe('5')
  })

  it('has one in a row where not even one fits', () => {
    room = 40
    draw(true, 3)

    expect(group().style.getPropertyValue('--columns')).toBe('1')
    expect(begin()).toEqual([0, 1, 2])
  })

  it('is measured only where it is asked for, and stops being watched when it goes', () => {
    room = 500
    const plain = draw(false)

    expect(group()).toHaveClass('seg', { exact: true })
    expect(watched).toEqual([])
    plain.unmount()

    const { unmount } = draw(true)

    expect(watched).toHaveLength(1)
    unmount()
    expect(watched).toEqual([])
  })

  it('is one row where nothing is laid out, and is measured once where nothing can be watched', () => {
    vi.stubGlobal('ResizeObserver', undefined)
    const { unmount } = draw(true)

    expect(group()).toHaveClass('seg', { exact: true })
    unmount()

    room = 500
    draw(true)
    expect(group()).toHaveClass('seg--even')
  })
})
