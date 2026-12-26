import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { screen, within } from '@testing-library/react'
import { at, must } from '../../test/at'
import { offAPhone } from '../../test/offAPhone'
import { renderAt } from '../../test/render'
import { rulesInMedia, unconditionalRules } from '../../test/stylesheet'

/**
 * THE TABLE OF RACES OF A PROFILE ON A TELEPHONE (owner, 26.12.2026, over the approved drawing): three
 * columns, the race with its day under it, the distance with the time under it, and the points; a long name
 * in one line with three dots; the heading „Km / vreme" (his words: „Možda da se kolona zove u jednom redu
 * KM / VREME"). The tablet and the desk are as they were.
 *
 * <p>jsdom lays nothing out, so what is asked here is what stands in which cell and what the sheet says about
 * it; where it stands is asked of Chrome (`geometry/profileResultsColumns.geometry.ts`).
 */

const PHONE = '(max-width: 699.98px)'

async function table(): Promise<HTMLElement> {
  renderAt('/sr/takmicar/000021?sezona=sve')

  return screen.findByRole('table', { name: 'Trke' })
}

/** What a telephone alone draws in this box. */
const onAPhone = (box: Element): string =>
  [...box.querySelectorAll('.table__phone-only')].map((one) => one.textContent).join('|')

const profileCss = readFileSync(join(process.cwd(), 'src/pages/Profile.css'), 'utf-8')

/** The one declaration block a telephone's query of the profile's sheet writes for this selector. */
function onPhone(selector: string): CSSStyleDeclaration {
  const found = rulesInMedia(profileCss, PHONE, 'Profile.css').filter((rule) =>
    rule.selectorText.split(',').some((one) => one.trim() === selector),
  )

  expect(found.length, `no rule of a telephone for ${selector}`).toBeGreaterThan(0)

  return must(found[found.length - 1], selector).style
}

describe('the races of a profile on a telephone', () => {
  it('draw three columns, headed Trka, Km / vreme and Bodovi', async () => {
    const heads = within(await table()).getAllByRole('columnheader')
    const drawn = heads.filter((one) => !one.classList.contains('table__hide-phone'))

    expect(drawn.map((one) => onAPhone(one) || one.textContent)).toEqual(['Trka', 'Km / vreme', 'Bodovi'])
    /* Elsewhere the heading of the distance is the one it was. */
    expect(offAPhone(at(heads, 2))).toBe('Dužina (km)')
  })

  it('say under each race its own day, and under each distance its own time', async () => {
    const rows = within(await table()).getAllByRole('row').slice(1)
    const days = new Set<string>()
    const times = new Set<string>()

    for (const row of rows) {
      const cells = within(row).getAllByRole('cell')
      const day = must(at(cells, 0).textContent, 'the day')
      const time = must(at(cells, 5).textContent, 'the time')

      /* The day first, and „lični rekord" after it where the run is one. */
      expect(onAPhone(at(cells, 1)).replace(/ lični rekord$/, '')).toBe(day)
      expect(onAPhone(at(cells, 2))).toBe(time)
      days.add(day)
      times.add(time)
    }

    /* Rows that all say one day or one time would hold nothing above. */
    expect(days.size).toBeGreaterThan(5)
    expect(times.size).toBeGreaterThan(5)
  })

  it('keep the distance and the time to the right, on a telephone as elsewhere', () => {
    const column = '.profile__results .table td:nth-child(n + 3)'
    const wide = unconditionalRules(profileCss, 'Profile.css').filter((rule) => rule.selectorText.includes(column))

    expect(wide.map((rule) => rule.style.textAlign)).toContain('right')

    /* A telephone says nothing that would take it back, of the cells or of the time under the distance. */
    const said = rulesInMedia(profileCss, PHONE, 'Profile.css')
      .filter((rule) => /nth-child\(3\)|nth-child\(n|__under-length|\.table (th|td)(,|$)/m.test(rule.selectorText))
      .map((rule) => rule.style.textAlign)

    expect(said.length).toBeGreaterThan(2)
    expect(said.filter((one) => one !== '' && one !== 'right')).toEqual([])
  })

  it('keep the name of a race to one line, cut with three dots', () => {
    const cell = onPhone('.profile__results .table tbody td:nth-child(2)')

    expect(cell.whiteSpace).toBe('nowrap')
    expect(cell.overflow).toBe('hidden')
    expect(cell.textOverflow).toBe('ellipsis')
  })

  it('style the two lines under by the names the cells wear, on a telephone only', async () => {
    const [row] = within(await table()).getAllByRole('row').slice(1)
    const cells = within(must(row, 'a row')).getAllByRole('cell')

    expect(at(cells, 1).querySelector('.table__phone-only')).toHaveClass('profile__under-name')
    expect(at(cells, 2).querySelector('.table__phone-only')).toHaveClass('profile__under-length')

    /* The day may wrap, which is what puts „lični rekord" under it where the two do not fit; it is smaller
       than the time, and the time is not bold as the distance over it is. */
    expect(onPhone('.profile__under-name').whiteSpace).toBe('normal')
    expect(onPhone('.profile__under-name').fontSize).toBe('0.8rem')
    expect(onPhone('.profile__under-length').fontSize).toBe('0.875rem')
    expect(onPhone('.profile__under-length').fontWeight).toBe('400')
    expect(onPhone('.profile__results .table th .table__phone-only').whiteSpace).toBe('nowrap')

    /* Nothing of the two is written outside the query: a `display` of their own there would draw them on
       a desk beside the columns that say the same. */
    expect(
      unconditionalRules(profileCss, 'Profile.css').filter((rule) => rule.selectorText.includes('profile__under')),
    ).toEqual([])
    expect(onPhone('.profile__under-name').display).toBe('')
    expect(onPhone('.profile__under-length').display).toBe('')
  })
})
