import { useRef } from 'react'
import { render, screen } from '@testing-library/react'
import { useDrawnAsCards } from './useDrawnAsCards'

/** What a browser makes of it is `geometry/priceTable.geometry.ts`'s, and how the screen uses it `adminPricing.test.tsx`'s. */
function Probe({ attached }: { attached: boolean }) {
  const around = useRef<HTMLDivElement>(null)

  return (
    <div ref={attached ? around : undefined}>
      <table>
        <tbody style={{ display: 'block' }} />
      </table>
      <p>{useDrawnAsCards(around) ? 'cards' : 'a table'}</p>
    </div>
  )
}

afterEach(() => vi.unstubAllGlobals())

it('reads what is drawn where the browser tells of no sizes, and is a table where there is nothing to read', () => {
  vi.stubGlobal('ResizeObserver', undefined)

  const { unmount } = render(<Probe attached />)

  expect(screen.getByText('cards')).toBeVisible()
  unmount()
  vi.stubGlobal('ResizeObserver', class { observe = vi.fn(); disconnect = vi.fn() })
  render(<Probe attached={false} />)
  expect(screen.getByText('a table')).toBeVisible()
})
