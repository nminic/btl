import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { FocusEvent, PointerEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** How long the pointer rests on a tile before its timetable opens, and how long it may be away before it goes, in
 *  milliseconds: long enough to cross from the tile onto the box (WCAG 2.2 SC 1.4.13, „hoverable"). */
export const OPENS_AFTER = 130
export const GOES_AFTER = 220

/** What stands between the box and the edge of the window, and between the box and its tile, in pixels. */
const EDGE = 8
const APART = 6

type Shown = { key: string; on: HTMLElement; draw: () => ReactNode }

/** What a link that has a timetable is given. */
export type Held = {
  onPointerOver: (coming: PointerEvent<HTMLElement>) => void
  onPointerOut: (going: PointerEvent<HTMLElement>) => void
  onFocus: (arrived: FocusEvent<HTMLElement>) => void
  onBlur: () => void
  'aria-describedby': string | undefined
}

/**
 * THE BOX THAT OPENS OVER THE CALENDAR WITH THE WHOLE TIMETABLE OF AN EVENT, one for the month (owner, 27.12.2026, the
 * approved draft).
 *
 * **For a mouse and for a keyboard, and never for a finger** (owner, 27.12.2026: „Neka dodir odmah otvara stranu
 * događaja"). What decides is how the reader reached the tile and not how wide the screen is: a pointer that says it is a
 * touch opens nothing, on a laptop with a mouse as well, and the link goes where every link goes. Focus counts only where
 * the browser would draw a ring for it, which is the keyboard.
 *
 * WCAG 2.2 SC 1.4.13: Escape puts it away and leaves the focus where it was, the pointer may go onto it, and it stays
 * until the pointer or the focus has left. A press anywhere but on the tile or the box puts it away too.
 */
export function useTimetableBox(): {
  /** What the link by this key is given, and what is drawn in the box while it is open for it. */
  hold: (key: string, draw: () => ReactNode) => Held
  /** The box, or nothing while none is open. */
  box: ReactNode
} {
  const id = useId()
  const [shown, setShown] = useState<Shown | null>(null)
  const [drawn, setDrawn] = useState<HTMLElement | null>(null)
  const timer = useRef(0)

  const box = useMemo(() => {
    const now = (next: Shown | null) => {
      window.clearTimeout(timer.current)
      setShown(next)
    }
    const soon = (next: Shown | null, after: number) => {
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setShown(next), after)
    }

    return {
      open: (next: Shown) => now(next),
      openSoon: (next: Shown) => soon(next, OPENS_AFTER),
      /* The pointer leaving does not take away what the keyboard holds open: the box of a tile with a focus ring stays
         until the focus or Escape puts it away (WCAG 2.2 SC 1.4.13, „persistent"). */
      goSoon: () => {
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(
          () => setShown((now) => (now?.on.matches(':focus-visible') === true ? now : null)),
          GOES_AFTER,
        )
      },
      stay: () => window.clearTimeout(timer.current),
      go: () => now(null),
    }
  }, [])

  useEffect(() => box.stay, [box])

  const on = shown?.on ?? null

  useEffect(() => {
    if (on === null) {
      return
    }

    const tile = on

    /* On the way down and not stopped, as every box of the portal hears it (`components/ActionButton.tsx`). */
    function onKeyDown(pressed: KeyboardEvent) {
      if (pressed.key === 'Escape') {
        box.go()
      }
    }

    function onPress(pressed: globalThis.PointerEvent) {
      const under = pressed.target
      const inside = under instanceof Node && (tile.contains(under) || drawn?.contains(under) === true)

      if (!inside || pressed.pointerType === 'touch') {
        box.go()
      }
    }

    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('pointerdown', onPress, true)

    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('pointerdown', onPress, true)
    }
  }, [on, drawn, box])

  useLayoutEffect(() => {
    if (on === null || drawn === null) {
      return
    }

    const tile = on
    const card = drawn

    function place() {
      /* The window without its scrollbar (`forms/DatePicker.tsx`). */
      const across = document.documentElement.clientWidth
      const down = document.documentElement.clientHeight
      const at = tile.getBoundingClientRect()
      const its = card.getBoundingClientRect()
      const inside = (wanted: number, size: number, room: number) =>
        Math.max(EDGE, Math.min(wanted, room - size - EDGE))
      const under = at.bottom + APART
      const over = at.top - its.height - APART
      let top = under
      let left = inside(at.left, its.width, across)

      if (under + its.height > down - EDGE) {
        top = over
      }

      /* Room neither under nor over: beside the tile, so it never covers what it is about. */
      if (top < EDGE) {
        top = inside(at.top, its.height, down)
        left = at.right + EDGE + its.width < across ? at.right + EDGE : inside(at.left - its.width - EDGE, its.width, across)
      }

      card.style.top = `${String(top)}px`
      card.style.left = `${String(left)}px`
    }

    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)

    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [on, drawn, shown])

  /** From one part of a link to another is not a coming nor a going. */
  const within = (moved: PointerEvent<HTMLElement>) =>
    moved.relatedTarget instanceof Node && moved.currentTarget.contains(moved.relatedTarget)

  return {
    hold: (key, draw) => ({
      onPointerOver(coming) {
        if (coming.pointerType !== 'touch' && !within(coming)) {
          box.openSoon({ key, on: coming.currentTarget, draw })
        }
      },
      onPointerOut(going) {
        if (going.pointerType !== 'touch' && !within(going)) {
          box.goSoon()
        }
      },
      onFocus(arrived) {
        if (arrived.currentTarget.matches(':focus-visible')) {
          box.open({ key, on: arrived.currentTarget, draw })
        }
      },
      onBlur: box.goSoon,
      'aria-describedby': shown?.key === key ? id : undefined,
    }),
    box:
      shown === null
        ? null
        : createPortal(
            <div
              id={id}
              role="tooltip"
              className="timetable"
              ref={setDrawn}
              onPointerEnter={box.stay}
              onPointerLeave={box.goSoon}
            >
              {shown.draw()}
            </div>,
            document.body,
          ),
  }
}
