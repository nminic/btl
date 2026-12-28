import { configure, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { RosterRow } from '../../data/types'
import { forgetTheRosterChoice } from '../../session/theRosterChoiceOfTheReader'
import { renderAt } from '../../test/render'
import { did, refused } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { ADDRESS, bodyOf, json, sample, serving, theRosterRow, written } from '../../test/theRosterScreen'
import { setupUser } from '../../test/user'

/**
 * THE SHIRTS ON THE SCREEN „TAKMIČARI” (owner, 27.12.2026: „Evidencija majica moze”): the box in the row, the window of
 * the sizes, the filter and the line on the page of a competitor.
 *
 * <p>Stevan Ilić was given an L and is an M today, so a screen that drew his size of today would say M. The season on sale
 * is 2028 where a case chooses the other one, so „the chosen season” is never the season on sale by chance.
 */

/* Every wait is given half of the time a case has (`btl/CLAUDE.md`, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })

beforeEach(forgetTheRosterChoice)

/** Everybody who holds 2027 holds 2028 as well, and Petar has the shirt of 2028 alone. */
const twoSeasons = (rows: RosterRow[]): RosterRow[] =>
  rows.map((one) => ({
    ...one,
    memberships: one.memberships?.flatMap((held) => [held, { ...held, season: 2028 }]),
    shirts:
      one.competitorId === 105 ? [{ season: 2028, size: 'S', givenOn: '2028-01-15', givenBy: 'Nikola Minić' }] : one.shirts,
  }))

/** The cell of the column „Majica”, found by the place of its head, so a box drawn under another head is not found. */
function shirtCell(row: HTMLElement): HTMLElement {
  const heads = screen.getAllByRole('columnheader').map((one) => one.firstChild?.textContent)
  const cell = within(row).getAllByRole('cell')[heads.indexOf('Majica')]

  if (cell === undefined) {
    throw new Error('no column „Majica”')
  }

  /* The label of the card stands in the cell beside the datum and is hidden from a reader; the lines are asked alone. */
  const lines = cell.querySelector<HTMLElement>('.two-lines__lines')

  if (lines === null) {
    throw new Error('a cell with no lines')
  }

  return lines
}

const boxIn = (row: HTMLElement, season = 2027) => within(row).getByRole('checkbox', { name: new RegExp(`^Majica ${season},`) })

describe('the box „Majica” in the row of a member', () => {
  it('says the size he was given, the day and who, and his size of today while he has none', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const stevan = await theRosterRow(user, 'Stevan Ilić')

    expect(boxIn(stevan)).toBeChecked()
    expect(boxIn(stevan)).toHaveAccessibleName('Majica 2027, veličina L, Stevan Ilić, data 10.01.2027. · Milena Savić')
    expect(within(shirtCell(stevan)).getByText('L')).toHaveAttribute('title', 'data 10.01.2027. · Milena Savić')
    /* The cell holds the box and the size and nothing else, in the column „Majica” (owner, 27.12.2026). */
    expect(shirtCell(stevan)).toHaveTextContent(/^L$/)

    const marko = await theRosterRow(user, 'Marko Petrović')

    expect(boxIn(marko)).not.toBeChecked()
    expect(boxIn(marko)).toHaveAccessibleName('Majica 2027, veličina XL, Marko Petrović, nije data')
    expect(within(shirtCell(marko)).getByText('XL')).toBeVisible()

    /* Dragan withdrew and Sara never paid: neither is a member of the season. */
    expect(within(await theRosterRow(user, 'Dragan Pavlović')).queryByRole('checkbox', { name: /^Majica/ })).toBeNull()
    expect(within(await theRosterRow(user, 'Sara Nikolić')).queryByRole('checkbox', { name: /^Majica/ })).toBeNull()
    expect(shirtCell(await theRosterRow(user, 'Sara Nikolić'))).toHaveTextContent(/^$/)

    server.stop()
  }, SLOW)

  it('writes the shirt down and takes it back, of the chosen season and not of the season on sale', async () => {
    const roster = sample(twoSeasons, 2028)
    const server = serving(roster, (path, init) => {
      if (path !== '/api/roster/105/shirt') {
        return null
      }

      const given = JSON.parse(String(init?.body)).given === true
      const shirt = { season: 2027, size: 'M' as const, givenOn: '2028-01-20', givenBy: 'Milena Savić' }

      roster.competitors = roster.competitors.map((one) =>
        one.competitorId === 105 ? { ...one, shirts: [...(given ? [shirt] : []), ...(one.shirts ?? []).filter((had) => had.season !== 2027)] } : one,
      )

      return given ? json(shirt) : did()
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await theRosterRow(user, 'Petar Lazić')
    expect(boxIn(await theRosterRow(user, 'Petar Lazić'), 2028)).toBeChecked()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sezona' }), '2027')
    expect(boxIn(await theRosterRow(user, 'Petar Lazić'))).not.toBeChecked()

    await user.click(boxIn(await theRosterRow(user, 'Petar Lazić')))
    await screen.findByText('Petar Lazić: majica 2027 je zabeležena kao data.')
    await waitFor(async () => expect(boxIn(await theRosterRow(user, 'Petar Lazić'))).toBeChecked())

    await user.click(boxIn(await theRosterRow(user, 'Petar Lazić')))
    await screen.findByText('Petar Lazić: majica 2027 više nije zabeležena kao data.')
    await waitFor(async () => expect(boxIn(await theRosterRow(user, 'Petar Lazić'))).not.toBeChecked())

    expect(written(server.asked).map((one) => [one.path, one.init?.method, bodyOf(one.init)])).toEqual([
      ['/api/roster/105/shirt', 'PUT', { season: 2027, given: true }],
      ['/api/roster/105/shirt', 'PUT', { season: 2027, given: false }],
    ])

    server.stop()
  }, SLOW)

  it('says why the server refused, and leaves the box as it stood', async () => {
    const server = serving(sample(), () => refused('notAMemberOfTheSeason', 409))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await user.click(boxIn(await theRosterRow(user, 'Jovana Radić')))
    await screen.findByText('Takmičar nije član te sezone, pa majica nije zabeležena.')
    expect(boxIn(await theRosterRow(user, 'Jovana Radić'))).not.toBeChecked()

    server.stop()
  }, SLOW)
})

describe('the order by the column „Majica”', () => {
  const sizesDown = () => screen.getAllByRole('row').slice(1).map((one) => shirtCell(one).textContent)

  it('goes by the size, from its head and from „Poređaj po”', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin')

    await theRosterRow(user, 'Stevan Ilić')

    const head = screen.getByRole('button', { name: 'Poređaj po veličini majice' })

    await user.click(head)
    expect(head.closest('th')).toHaveAttribute('aria-sort', 'ascending')
    expect(sizesDown().slice(0, 5)).toEqual(['S', 'M', 'L', 'XL', 'XXL'])
    expect(sizesDown().slice(5).every((one) => one === '')).toBe(true)

    await user.click(head)
    expect(sizesDown().slice(0, 5)).toEqual(['XXL', 'XL', 'L', 'M', 'S'])

    await user.click(head)
    expect(head.closest('th')).toHaveAttribute('aria-sort', 'none')

    await user.click(screen.getByRole('button', { name: 'Filteri' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Poređaj po' }), 'Majica: veličina majice')
    expect(sizesDown().slice(0, 5)).toEqual(['S', 'M', 'L', 'XL', 'XXL'])
    expect(screen.getByText('Poređano: veličina majice, rastuće')).toBeVisible()

    server.stop()
  }, SLOW)
})

describe('the window „Majice”', () => {
  it('counts every size of the chosen season over the whole list, whatever the search leaves', async () => {
    const server = serving(sample(twoSeasons, 2028))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await theRosterRow(user, 'Petar Lazić')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sezona' }), '2027')
    await user.type(screen.getByRole('searchbox'), 'Petar')
    await user.click(screen.getByRole('button', { name: 'Majice' }))

    const sheet = await screen.findByRole('dialog', { name: 'Majice, 2027' })
    const lines = within(sheet)
      .getAllByRole('row')
      .map((one) => Array.from(one.children, (cell) => cell.textContent))

    expect(lines).toEqual([
      ['Veličina', 'Članovi', 'Dato', 'Preostalo'],
      ['XS', '0', '0', '0'],
      ['S', '1', '0', '1'],
      ['M', '1', '0', '1'],
      ['L', '1', '1', '0'],
      ['XL', '1', '0', '1'],
      ['XXL', '1', '0', '1'],
      ['XXXL', '0', '0', '0'],
      ['Ukupno', '5', '1', '4'],
    ])

    await user.click(within(sheet).getByRole('button', { name: 'Zatvori' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(written(server.asked)).toEqual([])

    server.stop()
  }, SLOW)
})

describe('the filter „Majica” of the panel', () => {
  it('leaves the members of the season who have not been given theirs', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await theRosterRow(user, 'Petar Lazić')
    await user.click(screen.getByRole('button', { name: 'Filteri' }))
    await user.click(within(screen.getByRole('group', { name: 'Majica 2027' })).getByRole('checkbox', { name: 'nije data' }))

    const names = within(screen.getByRole('table', { name: 'Takmičari (administracija)' }))
      .getAllByRole('checkbox', { name: /^Majica 2027/ })
      .map((one) => one.getAttribute('aria-label')?.split(', ')[2])

    expect(names).toHaveLength(4)
    expect(names).not.toContain('Stevan Ilić')

    server.stop()
  }, SLOW)
})
