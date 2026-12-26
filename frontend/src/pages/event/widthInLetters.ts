import { useLayoutEffect, useState, type RefObject } from 'react'

/**
 * HOW WIDE A BOX IS IN `rem`, so that what is placed in it by letters goes on fitting when the reader makes them bigger.
 *
 * <p>Read before the first paint and again whenever the box changes size, the shape of `components/heightOnto.ts`. Nought
 * where nothing lays it out.
 */
export function useWidthInLetters(box: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0)

  useLayoutEffect(() => {
    const read = () => {
      const letter = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16

      setWidth((box.current?.clientWidth ?? 0) / letter)
    }

    read()

    const watching = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read)

    if (box.current !== null) {
      watching?.observe(box.current)
    }

    return () => {
      watching?.disconnect()
    }
  }, [box])

  return width
}
