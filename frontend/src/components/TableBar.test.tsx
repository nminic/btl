import { render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { TableBar } from './TableBar'

/* The bar over a table of administration (plan of administration 7.1): the controls first, and the count
   and the button together at the end of the same row. */
describe('the bar over a table', () => {
  it('puts the controls first and the count before the button at the end', () => {
    render(
      <TableBar count="31 član" action={<button type="button">Dodaj</button>}>
        <label>
          Pretraga
          <input />
        </label>
      </TableBar>,
    )

    const search = screen.getByRole('textbox', { name: 'Pretraga' })
    const count = screen.getByText('31 član')
    const button = screen.getByRole('button', { name: 'Dodaj' })

    expect(search.compareDocumentPosition(count) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(count.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    /* The two at the end are one group, and the controls are not in it. */
    expect(count.parentElement).toBe(button.parentElement)
    expect(count.parentElement?.contains(search)).toBe(false)
  })

  it('draws no end at all where there is neither a count nor a button', () => {
    const { container } = render(
      <TableBar>
        <span>filter</span>
      </TableBar>,
    )

    expect(container.querySelector('.tablebar__end')).toBeNull()
  })

  it('draws the count alone, and the button alone', () => {
    const one = render(<TableBar count="3 događaja">x</TableBar>)

    expect(one.getByText('3 događaja')).toBeInTheDocument()
    one.unmount()

    render(<TableBar action={<button type="button">Nov</button>}>x</TableBar>)

    expect(screen.getByRole('button', { name: 'Nov' })).toBeInTheDocument()
    expect(document.querySelector('.tablebar__count')).toBeNull()
  })

  it('keeps the end of the row together when the controls wrap', () => {
    const css = readFileSync(join(process.cwd(), 'src/components/TableBar.css'), 'utf-8')

    expect(css).toMatch(/\.tablebar\s*\{[^}]*flex-wrap:\s*wrap/)
    expect(css).toMatch(/\.tablebar__end\s*\{[^}]*margin-inline-start:\s*auto/)
  })
})
