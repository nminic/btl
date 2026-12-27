import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../i18n/I18nProvider'
import { must } from '../../test/at'
import { setupUser } from '../../test/user'
import { VisitsChart, type Bar } from './VisitsChart'

/** The bars of a case: no two have one number, and the tallest is neither the first nor the last. */
const BARS: Bar[] = [
  { key: 'a', title: 'ponedeljak', tick: '1.', quiet: 4, marked: 0, note: '' },
  { key: 'b', title: 'utorak', tick: '2.', quiet: 7, marked: 12, note: 'Nove medalje' },
  { key: 'c', title: 'sreda', tick: '3.', quiet: 0, marked: 3, note: '' },
  { key: 'd', title: 'četvrtak', tick: '4.', quiet: 0, marked: 0, note: '' },
]

const WORDS = { all: 'Posete', quiet: 'Sve ostale', marked: 'Sa Facebooka', note: 'Dan objave' }

const draw = (more: Partial<ComponentProps<typeof VisitsChart>> = {}) => {
  const chart = (props: Partial<ComponentProps<typeof VisitsChart>>) => (
    <I18nProvider locale="sr">
      <VisitsChart label="Posete po danima" bars={BARS} words={WORDS} {...props} />
    </I18nProvider>
  )
  const { container, rerender, unmount } = render(chart(more))

  return {
    unmount,
    again: (props: Partial<ComponentProps<typeof VisitsChart>>) => rerender(chart(props)),
    group: screen.getByRole('group', { name: 'Posete po danima' }),
    all: (of: string) => [...container.querySelectorAll(of)],
    box: () => container.querySelector('.visits-chart__box'),
    said: () => container.querySelector('[aria-live]')?.textContent,
    svg: must(container.querySelector('svg'), 'the drawing'),
  }
}

/** jsdom has no pointer events of its own, so a pointer is a mouse event under that name with the kind of pointer on it. */
const pointer = (at: Element, type: string, clientX: number, pointerType = 'mouse') =>
  fireEvent(at, Object.assign(new MouseEvent(type, { bubbles: true, clientX }), { pointerType }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.documentElement.style.fontSize = ''
})

describe('what is drawn', () => {
  it('is a part for each number that is one, the triangle under the bars with something published, and the highest number', () => {
    const { all, svg } = draw()

    expect(all('.visits-chart__quiet')).toHaveLength(2)
    expect(all('.visits-chart__marked')).toHaveLength(2)
    expect(all('.visits-chart__note')).toHaveLength(1)
    expect(all('.visits-chart__top').map((one) => one.textContent)).toEqual(['19'])
    expect(all('svg text[text-anchor="end"]').map((one) => one.textContent)).toEqual(['0', '5', '10', '15', '20'])
    expect(all('.visits-chart__ground')).toHaveLength(1)
    expect(all('.visits-chart__line')).toHaveLength(4)
    expect(svg).toHaveAttribute('aria-hidden', 'true')
  })

  it('stands on the ground and reaches the height of its number, with nothing of it upside down', () => {
    const { all } = draw()
    const ground = 250 - 36
    const heights = all('.visits-chart__quiet, .visits-chart__marked').map((one) => {
      const [, foot, head] = must(/^M[\d.]+ ([\d.]+)V[\d.]+Q[\d.]+ ([\d.]+) /.exec(must(one.getAttribute('d'), 'a path')), 'a column')

      return [Number(foot), Number(head)]
    })
    const y = (value: number) => 20 + (ground - 20) * (1 - value / 20)

    expect(heights).toEqual([
      [ground, y(4)],
      [ground, y(7)],
      /* Two pixels of nothing between the two parts of a bar. */
      [y(7) - 2, y(19)],
      [ground, y(3)],
    ])
  })

  it('keeps a part of one visit in sight on a chart of thousands', () => {
    const { all } = draw({ bars: [{ ...must(BARS[1], 'a bar'), quiet: 4000, marked: 1 }] })
    const [, foot, head] = must(/^M[\d.]+ ([\d.]+)V[\d.]+Q[\d.]+ ([\d.]+) /.exec(must(all('.visits-chart__marked')[0]?.getAttribute('d'), 'a path')), 'a column')

    expect(Number(foot) - Number(head)).toBeCloseTo(1)
  })

  it('is the ground and its lines alone where no bar has a visit', () => {
    const { all } = draw({ bars: [must(BARS[3], 'the empty day')] })

    expect(all('.visits-chart__quiet, .visits-chart__marked, .visits-chart__top')).toHaveLength(0)
    expect(all('.visits-chart__ground')).toHaveLength(1)
  })

  it('writes under as many bars as there is room for, always under the last, and is lower on a telephone', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(330)

    const many = Array.from({ length: 30 }, (_, at): Bar => ({ key: String(at), title: `dan ${at}`, tick: `${at}.`, quiet: at, marked: 0, note: '' }))
    const { all, svg } = draw({ bars: many })
    const ticks = all('.visits-chart__bar text:not(.visits-chart__top)')

    expect(svg).toHaveAttribute('viewBox', '0 0 330 200')
    expect(ticks.map((one) => one.textContent)).toEqual(['5.', '11.', '17.', '23.', '29.'])
    /* The last word ends with the chart, and would be cut by its edge under the middle of a narrow bar. */
    expect(ticks.at(-1)).toHaveAttribute('text-anchor', 'end')
    expect(ticks.at(-2)).toHaveAttribute('text-anchor', 'middle')
  })

  it('gives letters twice as large twice the room under and beside the bars', () => {
    document.documentElement.style.fontSize = '32px'

    const { all } = draw()

    expect(all('.visits-chart__ground')[0]).toHaveAttribute('d', 'M60 178.5H640')
  })

  it('is measured again when its room changes, and is let go with the screen', () => {
    const watched: { read: () => void; at?: Element; gone: boolean }[] = []

    vi.stubGlobal(
      'ResizeObserver',
      class {
        its: { read: () => void; at?: Element; gone: boolean }

        constructor(read: () => void) {
          this.its = { read, gone: false }
          watched.push(this.its)
        }

        observe(at: Element) {
          this.its.at = at
        }

        disconnect() {
          this.its.gone = true
        }
      },
    )

    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900)
    const { svg, group, unmount } = draw()

    expect(svg).toHaveAttribute('viewBox', '0 0 900 250')

    width.mockReturnValue(400)
    act(() => watched.forEach((one) => one.read()))
    act(() => watched.forEach((one) => one.read()))

    expect(svg).toHaveAttribute('viewBox', '0 0 400 200')
    expect(watched.map((one) => one.at)).toEqual([group])

    unmount()
    expect(watched.map((one) => one.gone)).toEqual([true])
  })
})

describe('the box over a bar', () => {
  /* The columns begin 30 pixels in and are 152.5 wide in the 640 a page without a layout has. */
  it('says the numbers of the bar the pointer is over, on the side of it that has the room, and says nothing aloud', () => {
    const { group, box, said, all } = draw()

    pointer(group, 'pointermove', 200)

    expect([...must(box(), 'the box').querySelectorAll('p')].map((one) => one.textContent)).toEqual([
      'utorak',
      'Posete 19',
      'Sa Facebooka 12',
      'Sve ostale 7',
      'Dan objave: Nove medalje',
    ])
    expect(box()).toHaveAttribute('aria-hidden', 'true')
    expect(must(box(), 'the box').getAttribute('style')).toContain('inset-inline-start')
    expect(said()).toBe('')
    expect(all('.visits-chart__bar--back')).toHaveLength(3)

    pointer(group, 'pointermove', 400)

    expect([...must(box(), 'the box').querySelectorAll('p')].map((one) => one.textContent)).toEqual(['sreda', 'Posete 3', 'Sa Facebooka 3', 'Sve ostale 0'])
    expect(must(box(), 'the box').getAttribute('style')).toContain('inset-inline-end')
  })

  it('is away beside the bars, and when the pointer leaves, and stays under a finger that was lifted', () => {
    const { group, box } = draw()

    pointer(group, 'pointermove', 200)
    pointer(group, 'pointermove', 10)
    expect(box()).toBeNull()

    pointer(group, 'pointermove', 200)
    pointer(group, 'pointerout', 200)
    expect(box()).toBeNull()

    pointer(group, 'pointerdown', 200, 'touch')
    pointer(group, 'pointerout', 200, 'touch')
    expect(box()).toHaveTextContent('utorak')
  })

  it('is walked with the arrows from the last bar, no further than either end, and is said aloud', async () => {
    const user = setupUser()
    const { group, box, said } = draw()

    await user.tab()
    expect(group).toHaveFocus()
    expect(said()).toBe('')

    await user.keyboard('{ArrowLeft}')
    expect(said()).toBe('četvrtak, Posete 0, Sa Facebooka 0, Sve ostale 0')

    await user.keyboard('{ArrowRight}')
    expect(box()).toHaveTextContent('četvrtak')

    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(said()).toBe('utorak, Posete 19, Sa Facebooka 12, Sve ostale 7, Dan objave: Nove medalje')

    await user.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}')
    expect(box()).toHaveTextContent('ponedeljak')

    await user.keyboard('{ArrowRight}')
    expect(box()).toHaveTextContent('utorak')

    /* Another key is the reader's own, and Escape puts the box away. */
    await user.keyboard('a')
    expect(box()).not.toBeNull()
    await user.keyboard('{Escape}')
    expect(box()).toBeNull()

    await user.keyboard('{ArrowRight}')
    await user.tab()
    expect(box()).toBeNull()
  })

  it('goes with a bar that is no longer there', async () => {
    const user = setupUser()
    const { again, box, said } = draw()

    await user.tab()
    await user.keyboard('{ArrowRight}')
    again({ bars: BARS.slice(0, 2) })

    expect(box()).toBeNull()
    expect(said()).toBe('')
  })
})
