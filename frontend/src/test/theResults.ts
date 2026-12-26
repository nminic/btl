import { fireEvent, screen, waitFor } from '@testing-library/react'
import sr from '../i18n/sr.json'
import { must } from './at'

/** The table of the results on the page of an event (`pages/event/ResultsTable.tsx`), waited for and with every row in it:
 *  a table of many opens with the first of them. */
export async function findTheResults(timeout?: number): Promise<HTMLElement> {
  const table = await screen.findByRole('table', { name: sr.event.results }, { timeout })

  for (const more of must(table.closest('section'), 'the part the table is in').querySelectorAll('.event-more')) {
    fireEvent.click(more)
    await waitFor(() => {
      expect(more).toHaveTextContent(sr.event.after.showLess)
    })
  }

  return table
}

/** What a cell says, without what a screen reader is not told: the initials in the circle of a member are a drawing. */
export function saidIn(cell: Element): string {
  const copy = document.createElement('div')

  copy.innerHTML = cell.innerHTML
  copy.querySelectorAll('[aria-hidden="true"]').forEach((one) => one.remove())

  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim()
}

/** The cells of a row in the order of their heads, the member who heads it first. */
export const cellsOf = (row: Element): string[] => [...row.children].map(saidIn)
