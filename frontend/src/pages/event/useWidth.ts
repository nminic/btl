import { useLayoutEffect, useState, type RefObject } from 'react'

/**
 * HOW WIDE A DRAWING IS, in sixteenths of the reader's own letter, so that a place worked out in them is written in `rem`
 * and a reader with letters twice as large gets circles twice as far apart. Measured before the first paint, and again
 * whenever the page changes its width.
 *
 * @param fallback what is taken where nothing is laid out, which is a test's own page
 */
export function useWidth(of: RefObject<HTMLElement | null>, fallback: number): number {
  const [width, setWidth] = useState(0)

  useLayoutEffect(() => {
    const at = of.current

    if (at === null || typeof ResizeObserver === 'undefined') {
      return
    }

    const measure = () => {
      const letter = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16

      setWidth((at.clientWidth / letter) * 16)
    }

    measure()

    const watching = new ResizeObserver(measure)

    watching.observe(at)

    return () => {
      watching.disconnect()
    }
  }, [of])

  return width === 0 ? fallback : width
}
