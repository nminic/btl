import { useLayoutEffect, useState, type RefObject } from 'react'

/**
 * WHETHER A TABLE OF TWO LINES IS DRAWN AS CARDS, read off what the browser has drawn. The width that decides is the one of
 * the table's own box and stands in `components/TwoLines.css` alone, so nothing here can disagree with it.
 *
 * <p>Read before the first paint, and again whenever the box changes size: a window that is turned or a text that grows
 * changes the height of the table where it does not change its width. The shape is the one of `components/heightOnto.ts`.
 *
 * @param around the element that holds the table and nothing else
 */
export function useDrawnAsCards(around: RefObject<HTMLElement | null>): boolean {
  const [cards, setCards] = useState(false)

  useLayoutEffect(() => {
    const read = () => {
      setCards([...(around.current?.querySelectorAll('tbody') ?? [])].some((body) => getComputedStyle(body).display === 'block'))
    }

    read()

    const watching = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read)

    if (around.current !== null) {
      watching?.observe(around.current)
    }

    return () => {
      watching?.disconnect()
    }
  }, [around])

  return cards
}
