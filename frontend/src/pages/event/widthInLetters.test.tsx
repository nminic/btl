import { useRef } from 'react'
import { act, render, screen } from '@testing-library/react'
import { useWidthInLetters } from './widthInLetters'

/** What a browser makes of it is `geometry/eventPage.geometry.ts`'s; here a box is handed a width of its own. */
let width = 480
let changed: () => void = () => undefined

function Probe({ attached = true }: { attached?: boolean }) {
  const box = useRef<HTMLDivElement>(null)

  return (
    <div ref={attached ? box : undefined}>
      <p>{`${String(useWidthInLetters(box))} rem`}</p>
    </div>
  )
}

beforeEach(() => {
  width = 480
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.documentElement.style.fontSize = ''
})

it('is the width of the box in the letters of the page, and again when the box changes', () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        changed = callback
      }
      observe = vi.fn()
      disconnect = vi.fn()
    },
  )
  document.documentElement.style.fontSize = '32px'

  const { unmount } = render(<Probe />)

  expect(screen.getByText('15 rem')).toBeVisible()

  width = 640
  act(() => changed())
  expect(screen.getByText('20 rem')).toBeVisible()
  unmount()
})

it('counts a letter as sixteen where the page does not say, and tells nothing of a box that is not there', () => {
  vi.stubGlobal('ResizeObserver', undefined)

  const { unmount } = render(<Probe />)

  expect(screen.getByText('30 rem')).toBeVisible()
  unmount()

  vi.stubGlobal('ResizeObserver', class { observe = vi.fn(); disconnect = vi.fn() })
  render(<Probe attached={false} />)
  expect(screen.getByText('0 rem')).toBeVisible()
})
