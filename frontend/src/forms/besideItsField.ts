/**
 * WHERE A SHEET OPENED FROM A FIELD STANDS: against the window, under the field or over it. The calendar of a date
 * (`DatePicker.tsx`) and the choice of an hour (`TimeField.tsx`) both stand by it.
 *
 * Against the window and not inside the field, because a calendar drawn inside its own field is cut off by whatever
 * scrolls around that field. Since 23.08.2026 one of them stands in a cell of a table whose box scrolls sideways, and
 * `overflow-x: auto` makes the other axis `auto` too by the rule of the property itself: measured that day, 20 pixels
 * of 245 were left of it.
 *
 * Called after the sheet is drawn rather than while it is: the side it goes on depends on how tall it came out, and
 * pressing the button may itself move the page, so a measurement taken before the draw is a measurement of where things
 * used to be.
 */
export function standBesideItsField(drawn: HTMLElement, field: HTMLElement): void {
  const at = field.getBoundingClientRect()
  /* The window as the reader sees it, which is not `window.innerWidth`: that
     counts the scrollbar, and a sheet placed against it sits under the bar by
     whatever the bar is wide. Measured 23.08.2026 on this machine, 19px. */
  const room = {
    across: document.documentElement.clientWidth,
    down: document.documentElement.clientHeight,
  }
  /* Never wider than that, whatever the letters are: seven columns of `2rem` are
     448px of grid at 200% text, and the columns give way under a cap
     (`.datepicker__grid`). Written before the box is measured, so what is
     measured is the box as it will be drawn. A `fixed` box that hangs over the
     edge cannot be scrolled to, and ten days of the month came back `null` from
     `elementFromPoint` on a 360px telephone: the whole weekend column, on every
     date field on the portal. WCAG 2.2 SC 1.4.4 asks that nothing be lost up to
     200%. */
  /* Both written **before** the box is measured, because both change how wide it
     is. Left in the sheet's own `absolute`, the box is as wide as the column of
     the form allows and measures 320px where it will be drawn 344; the clamp
     then reads a width that is not the width and places the sheet 16px under the
     right edge. Measured 23.08.2026. */
  drawn.style.position = 'fixed'
  drawn.style.maxInlineSize = `${String(room.across - 16)}px`

  const its = drawn.getBoundingClientRect()
  /* Under the field where it fits under, over it otherwise, and then held inside
     the window whatever came of that: on a short window neither side has room,
     and a calendar half above the top edge is as unusable as one below the
     bottom. Both ends are written every time, and `top` alone decides; leaving
     one empty lets the rule in the sheet take over (`.datepicker__pop` carries
     `top: calc(100% + …)`, which on a `fixed` element is the height of the
     window), and with both ends set the height resolved to nought. Measured on
     23.08.2026 at five sizes: 22 pixels tall, under the bottom edge, and
     `elementFromPoint` over a day answered `null`. */
  const wanted = at.bottom + its.height <= room.down ? at.bottom + 8 : at.top - its.height - 8
  const top = Math.max(8, Math.min(wanted, room.down - its.height - 8))
  /* And never out of the window sideways either. A calendar is wider than a cell
     of a table, and at 150% text on a 360px screen it stood 42px past the right
     edge with nothing to scroll it back: `fixed` does not move with the page. */
  const across = Math.max(8, Math.min(at.left, room.across - its.width - 8))

  drawn.style.insetInlineStart = `${String(across)}px`
  drawn.style.top = `${String(top)}px`
  drawn.style.bottom = 'auto'
}
