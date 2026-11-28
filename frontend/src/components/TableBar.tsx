import type { ReactNode } from 'react'
import './TableBar.css'

/**
 * THE BAR OVER A TABLE OF ADMINISTRATION, in one row (owner, 28.11.2026, plan of administration 7.1,
 * approved with the drafts): the filter and the search first, then how many rows are shown as quiet text
 * on the right, and the button that makes a new record at the end of the row (owner, 30.07.2026: „Dugme
 * „Nov [entitet]" stoji na kraju reda u kom je pretraga, a ne iznad nje").
 *
 * Laid out here once so that every screen of administration draws the same bar; each screen still writes
 * its own controls, with their labels tied to them (WCAG 2.2 SC 3.3.2). Where the row is too narrow, the
 * controls wrap and the count and the button stay together at the end.
 */
export function TableBar({
  children,
  count,
  action,
}: {
  /** The filter and the search, in that order. */
  children: ReactNode
  /** How many rows are shown, said as words („31 član"). */
  count?: ReactNode
  /** The button that makes a new record, where the screen has one. */
  action?: ReactNode
}) {
  return (
    <div className="tablebar">
      {children}
      {(count !== undefined || action !== undefined) && (
        <div className="tablebar__end">
          {count !== undefined && <p className="tablebar__count">{count}</p>}
          {action}
        </div>
      )}
    </div>
  )
}
