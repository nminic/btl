import { act, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { useWidth } from './useWidth'

/**
 * HOW WIDE THE LINE OF THE FINISH IS, in sixteenths of the reader's letter. jsdom lays nothing out and has no
 * `ResizeObserver`, so both are stood in for; what a browser makes of it is `geometry/afterTheRace.geometry.ts`'s.
 */
let changed: (() => void) | null = null
let watched: Element | null = null

class FakeResizeObserver {
  private readonly callback: () => void

  constructor(callback: () => void) {
    this.callback = callback
  }

  observe(what: Element) {
    changed = this.callback
    watched = what
  }

  disconnect() {
    changed = null
    watched = null
  }
}

function Probe({ wide, attached = true }: { wide: number; attached?: boolean }) {
  const of = useRef<HTMLDivElement>(null)
  const width = useWidth(of, 320)

  return (
    <div
      ref={(at) => {
        if (at !== null) {
          Object.defineProperty(at, 'clientWidth', { configurable: true, value: wide })
        }

        of.current = attached ? at : null
      }}
    >
      <output>{width}</output>
    </div>
  )
}

const width = () => Number(screen.getByRole('status').textContent)

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
})

afterEach(() => {
  vi.unstubAllGlobals()
  document.documentElement.style.fontSize = ''
})

describe('the width of a drawing', () => {
  it('is its own, at once and each time it changes, until it goes', () => {
    const { rerender, unmount } = render(<Probe wide={800} />)

    expect(width()).toBe(800)
    expect(watched).toContainElement(screen.getByRole('status'))
    rerender(<Probe wide={500} />)
    act(() => changed?.())
    expect(width()).toBe(500)
    unmount()
    expect(changed).toBeNull()
  })

  it('is half as many of a letter twice as large', () => {
    document.documentElement.style.fontSize = '32px'
    render(<Probe wide={800} />)

    expect(width()).toBe(400)
  })

  it.each([
    ['nothing is laid out', () => render(<Probe wide={0} />)],
    ['there is nothing to measure', () => render(<Probe wide={800} attached={false} />)],
    [
      'the browser has no resize observer',
      () => {
        vi.stubGlobal('ResizeObserver', undefined)
        render(<Probe wide={800} />)
      },
    ],
  ])('is the one handed in where %s', (_, draw) => {
    draw()

    expect(width()).toBe(320)
  })
})
