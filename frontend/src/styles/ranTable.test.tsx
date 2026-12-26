import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { screen, within } from '@testing-library/react'
import { afterTheRace } from '../test/afterARace'
import { onA } from '../test/band'
import { ruleFor, unconditionalRules } from '../test/stylesheet'

/**
 * WHAT THE OWNER DECIDED OF THE ROWS OF „REZULTATI ČLANOVA" on the page of an event, held where it is decided: every cell
 * of a row on one centre (20.10.2026: „Red sa rezultatom člana nije centriran, ikonice su niže nego vrednosti u redu") and
 * every figure in a column of one width (the same day: „Ove ostale kolone desno od toga slozi ekonomicno i jednakih
 * sirina"), read from the right.
 *
 * jsdom lays nothing out, so this says that the rules are written and that the table the page draws is the one they are
 * written for; what Chrome makes of them is `geometry/resultsRow.geometry.ts`'s.
 */
const NAME = 'AfterRace.css'
const SHEET = readFileSync(join(process.cwd(), 'src/pages/event', NAME), 'utf-8')
const SHARED = readFileSync(join(process.cwd(), 'src/styles/table.css'), 'utf-8')
const CELLS = '.ran-table th, .ran-table td'

/** The rule for the two kinds of cell, which the sheet writes on two lines. */
const cells = (property: string) =>
  unconditionalRules(SHEET, NAME)
    .find((rule) => rule.selectorText.replaceAll(/\s+/g, ' ') === CELLS)
    ?.style.getPropertyValue(property)

const placed = (property: string) =>
  unconditionalRules(SHEET, NAME)
    .filter((rule) => /\.ran-table/.test(rule.selectorText) && rule.style.getPropertyValue(property) !== '')
    .map((rule) => rule.selectorText.replaceAll(/\s+/g, ' '))

describe('the sheet of the table of results', () => {
  it('puts every cell on one centre, and no cell anywhere else', () => {
    expect(cells('vertical-align')).toBe('middle')
    expect(placed('vertical-align')).toEqual([CELLS])
  })

  it('leaves every other table at the top of its row', () => {
    const shared = unconditionalRules(SHARED, 'table.css').filter(
      (rule) => rule.selectorText.replaceAll(/\s+/g, ' ') === '.table th, .table td',
    )

    expect(shared.map((rule) => rule.style.getPropertyValue('vertical-align'))).toEqual(['top'])
  })

  it('gives the figures one width in a share of the table, and nothing else in it a width', () => {
    expect(ruleFor(SHEET, '.ran-table__figure', NAME).getPropertyValue('width')).toBe('9%')
    expect(ruleFor(SHEET, '.ran-table--tablet .ran-table__figure', NAME).getPropertyValue('width')).toBe('14%')
    expect(placed('width')).toEqual(['.ran-table__figure', '.ran-table--tablet .ran-table__figure'])
  })

  it('reads every figure from the right and the words from the left', () => {
    expect(cells('text-align')).toBe('end')
    expect(placed('text-align')).toEqual([
      CELLS,
      '.ran-table tr > :first-child, .ran-table--desk tr > :nth-child(2), .ran-table--tablet tr > :nth-child(2)',
    ])
  })
})

describe('the table those rules are written for', () => {
  it.each([
    ['desk', 'superadmin', 6],
    ['desk', 'visitor', 5],
    ['tablet', 'superadmin', 3],
    ['tablet', 'visitor', 2],
  ] as const)('is the one on the page: on a %s for a %s it has %i figures, each with its column', async (band, as, figures) => {
    onA(band)
    await afterTheRace({ as })

    const table = await screen.findByRole('table', { name: 'Rezultati članova' })
    const columns = [...table.querySelectorAll('col')]

    expect(table).toHaveClass('ran-table', `ran-table--${band}`)
    expect(columns).toHaveLength(within(table).getAllByRole('columnheader').length)
    expect(columns.map((one) => one.classList.contains('ran-table__figure'))).toEqual([
      false,
      false,
      ...Array.from({ length: figures }, () => true),
    ])
  })

  it('has no columns of figures on a telephone, where they stand one under the other', async () => {
    onA('phone')
    await afterTheRace()

    expect((await screen.findByRole('table', { name: 'Rezultati članova' })).querySelector('col')).toBeNull()
  })
})
