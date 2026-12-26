/**
 * READING WHAT A SCREEN DRAWS IN ITS TABLES, by the words of the column the screen names and never by where a
 * cell happens to stand: a column the owner moves leaves the case reading the same figure, and a column that is
 * gone stops the case with the name of the column.
 *
 * <p><b>The text of a cell is its `textContent`</b>, not `innerText`: the stylesheet draws some of the portal's
 * words in capitals, and what a cell says is what it holds.
 */
import { expect, type Locator } from '@playwright/test'

/**
 * What each of the elements says at this width, without what it does not draw (`display: none`) or hides from a reader
 * of the screen (`aria-hidden`): a cell of the races of an event carries the name of its column for the width of a
 * telephone and draws it only there, so its `textContent` is „Uspon120" while what it says is „120". The text is the
 * text of the nodes and not `innerText`, which would hand back the capitals the stylesheet draws.
 */
async function saidBy(elements: Locator): Promise<string[]> {
  return elements.evaluateAll((all) =>
    all.map((one) => {
      const walker = document.createTreeWalker(one, NodeFilter.SHOW_TEXT)
      let said = ''

      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        let drawn = true

        for (let element = node.parentElement; element !== null && element !== one.parentElement; element = element.parentElement) {
          if (getComputedStyle(element).display === 'none' || element.getAttribute('aria-hidden') === 'true') {
            drawn = false
            break
          }
        }

        said += drawn ? (node.textContent ?? '') : ''
      }

      return said.replace(/\s+/g, ' ').trim()
    }),
  )
}

/** The row of a table that holds every one of the texts, which are a case's own records (a name, a race). */
export const theRowWith = (table: Locator, ...texts: string[]): Locator =>
  texts.reduce((row, text) => row.filter({ hasText: text }), table.getByRole('row'))

/** What the cell of `row` under the column called `header` says, trimmed. The row must be one, and the column must be there. */
export async function theCellUnder(table: Locator, row: Locator, header: string): Promise<string> {
  await expect(row, `no single row of the table holds what the case is looking for`).toHaveCount(1)

  const headers = await saidBy(table.getByRole('columnheader'))
  const at = headers.indexOf(header)

  expect(at, `the table has no column "${header}", its columns are ${JSON.stringify(headers)}`).toBeGreaterThanOrEqual(0)

  /* The cell that heads its row, where a table has one, is a cell of the row like the others. */
  const cells = await saidBy(row.getByRole('cell').or(row.getByRole('rowheader')))

  expect(cells.length, `the row has ${cells.length} cells for ${headers.length} columns: ${JSON.stringify(cells)}`).toBe(headers.length)

  return cells[at] ?? ''
}

/** A number of points as the portal writes it, two decimals after a comma. */
export const POINTS = /^\d+,\d{2}$/

/** The pattern of a text written as it is, for a name with characters a pattern would read. */
export const literally = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
