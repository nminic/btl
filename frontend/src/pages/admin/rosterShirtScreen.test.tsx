import { configure, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Roster, RosterRow } from '../../data/types'
import { forgetTheRosterChoice } from '../../session/theRosterChoiceOfTheReader'
import sr from '../../i18n/sr.json'
import { renderAt } from '../../test/render'
import { filesIn } from '../../test/filesInAZip'
import { did, refused } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { ADDRESS, bodyOf, json, sample, serving, theRosterRow, written } from '../../test/theRosterScreen'
import { setupUser } from '../../test/user'

/**
 * THE SHIRTS ON THE SCREEN „TAKMIČARI” (owner, 27.12.2026: „Evidencija majica moze”, and 28.12.2026: „dva checkboxa, prvi da
 * govori da li je majica naručena, a drugi da li je predata”): the two boxes in the row, the window with the order and its
 * Excel file, and the filter.
 *
 * <p>Stevan Ilić was given an L and is an M today, so a screen that drew his size of today would say M. The season on sale
 * is 2028 where a case chooses the other one, so „the chosen season” is never the season on sale by chance.
 */

/* Every wait is given half of the time a case has (`btl/CLAUDE.md`, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })

beforeEach(forgetTheRosterChoice)

afterEach(() => {
  vi.restoreAllMocks()
})

/** Everybody who holds 2027 holds 2028 as well, and Petar has the shirt of 2028 alone. */
const twoSeasons = (rows: RosterRow[]): RosterRow[] =>
  rows.map((one) => ({
    ...one,
    memberships: one.memberships?.flatMap((held) => [held, { ...held, season: 2028 }]),
    shirts:
      one.competitorId === 105 ? [{ season: 2028, size: 'S', gender: 'M', orderedOn: '2028-01-05', orderedBy: 'Nikola Minić', givenOn: '2028-01-15', givenBy: 'Nikola Minić' }] : one.shirts,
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

const boxIn = (row: HTMLElement, which: 'Naručena' | 'Predata', season = 2027) =>
  within(row).getByRole('checkbox', { name: new RegExp(`^${which}: majica ${season},`) })

describe('the two boxes „Majica” in the row of a member', () => {
  it('say the size that was ordered, the days and who, his size of today, and the size alone while he has none', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const stevan = await theRosterRow(user, 'Stevan Ilić')
    const words = 'naručena 04.01.2027. · Nikola Minić · predata 10.01.2027. · Milena Savić · sada M'

    expect(boxIn(stevan, 'Naručena')).toBeChecked()
    expect(boxIn(stevan, 'Naručena')).toHaveAccessibleName(`Naručena: majica 2027, veličina L, Stevan Ilić, ${words}`)
    expect(boxIn(stevan, 'Predata')).toBeChecked()
    expect(boxIn(stevan, 'Predata')).toHaveAccessibleName(`Predata: majica 2027, veličina L, Stevan Ilić, ${words}`)
    expect(within(shirtCell(stevan)).getByTitle(`L · ${words}`)).toHaveTextContent('L · sada M')
    /* „Naručena” stands first (the owner's order), under its own word in the head. */
    expect(within(shirtCell(stevan)).getAllByRole('checkbox')).toEqual([boxIn(stevan, 'Naručena'), boxIn(stevan, 'Predata')])
    expect(screen.getAllByRole('columnheader').at(-2)).toHaveTextContent(/^MajicaMajicanaručenapredata$/)

    const marko = await theRosterRow(user, 'Marko Petrović')

    for (const which of ['Naručena', 'Predata'] as const) {
      expect(boxIn(marko, which)).not.toBeChecked()
      expect(boxIn(marko, which)).toHaveAccessibleName(`${which}: majica 2027, veličina XL, Marko Petrović, nije naručena`)
      expect(boxIn(marko, which)).not.toHaveAttribute('aria-disabled')
    }

    expect(within(shirtCell(marko)).getByTitle('XL · nije naručena')).toHaveTextContent(/^Veličina XL$/)

    /* Dragan withdrew and Sara never paid: neither is a member of the season. */
    expect(within(shirtCell(await theRosterRow(user, 'Dragan Pavlović'))).queryByRole('checkbox')).toBeNull()
    expect(shirtCell(await theRosterRow(user, 'Sara Nikolić'))).toHaveTextContent(/^$/)

    server.stop()
  }, SLOW)

  it('write each of the two and take it back, of the chosen season and not of the season on sale', async () => {
    const roster = sample(twoSeasons, 2028)
    const server = serving(roster, (path, init) => {
      if (path !== '/api/roster/105/shirt') {
        return null
      }

      const asked = JSON.parse(String(init?.body))
      const ordered = { season: 2027, size: 'M' as const, gender: 'M' as const, orderedOn: '2028-01-20', orderedBy: 'Milena Savić' }
      const now = asked.given === true ? { ...ordered, givenOn: '2028-01-21', givenBy: 'Milena Savić' } : asked.ordered === false ? null : ordered

      roster.competitors = roster.competitors.map((one) =>
        one.competitorId === 105 ? { ...one, shirts: [...(now === null ? [] : [now]), ...(one.shirts ?? []).filter((had) => had.season !== 2027)] } : one,
      )

      return now === null ? did() : json(now)
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    expect(boxIn(await theRosterRow(user, 'Petar Lazić'), 'Naručena', 2028)).toBeChecked()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sezona' }), '2027')

    for (const [which, says, ordered, given] of [
      ['Naručena', 'je zabeležena kao naručena', true, false],
      ['Predata', 'je zabeležena kao predata', true, true],
      ['Predata', 'više nije zabeležena kao predata', true, false],
      ['Naručena', 'više nije zabeležena kao naručena', false, false],
    ] as const) {
      await user.click(boxIn(await theRosterRow(user, 'Petar Lazić'), which))
      await screen.findByText(`Petar Lazić: majica 2027 ${says}.`)
      await waitFor(async () => {
        const petar = await theRosterRow(user, 'Petar Lazić')

        expect([boxIn(petar, 'Naručena'), boxIn(petar, 'Predata')].map((one) => one.matches(':checked'))).toEqual([ordered, given])
      })
    }

    expect(written(server.asked).map((one) => [one.path, one.init?.method, bodyOf(one.init)])).toEqual([
      ['/api/roster/105/shirt', 'PUT', { season: 2027, ordered: true }],
      ['/api/roster/105/shirt', 'PUT', { season: 2027, given: true }],
      ['/api/roster/105/shirt', 'PUT', { season: 2027, given: false }],
      ['/api/roster/105/shirt', 'PUT', { season: 2027, ordered: false }],
    ])

    server.stop()
  }, SLOW)

  it('says why „Naručena” does not come off a shirt he has, and asks the server nothing', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const box = boxIn(await theRosterRow(user, 'Stevan Ilić'), 'Naručena')

    expect(box).toHaveAttribute('aria-disabled', 'true')
    await user.click(box)
    await screen.findByText('Majica je predata, pa ostaje i naručena. Prvo skini Predata.')
    expect(box).toBeChecked()
    expect(written(server.asked)).toEqual([])

    server.stop()
  }, SLOW)

  it('says why the server refused, and leaves the box as it stood', async () => {
    const server = serving(sample(), () => refused('notAMemberOfTheSeason', 409))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await user.click(boxIn(await theRosterRow(user, 'Jovana Radić'), 'Predata'))
    await screen.findByText('Takmičar nije član te sezone, pa majica nije zabeležena.')
    expect(boxIn(await theRosterRow(user, 'Jovana Radić'), 'Predata')).not.toBeChecked()

    server.stop()
  }, SLOW)
})

describe('the order by the column „Majica”', () => {
  const sizesDown = () => screen.getAllByRole('row').slice(1).map((one) => shirtCell(one).querySelector('.roster-shirt__size')?.textContent ?? '')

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

/** Ana holds the season as well, so there are three women and two men to order for, and the one number is never the other. */
const withAna = (rows: RosterRow[]): RosterRow[] =>
  rows.map((one) => (one.competitorId === 106 ? { ...one, memberships: [{ season: 2027, basis: 'feeExempt', ranked: true }] } : one))

/** A server that keeps the file, orders and takes back as `RosterShirtApi` does, over the rows of the list it serves. */
function theMaker(roster: Roster, before: () => Response | null = () => null) {
  const orderedOf = (row: RosterRow, size: NonNullable<RosterRow['shirtSize']>): RosterRow => ({
    ...row,
    shirts: [...(row.shirts ?? []), { season: 2027, size, gender: row.gender, orderedOn: '2027-01-20', orderedBy: 'Milena Savić' }],
  })

  let ordered: Roster['shirtFiles']

  return serving(roster, (path, init) => {
    const refusal = before()

    if (refusal !== null) {
      return refusal
    }

    const asked = JSON.parse(String(init?.body))

    /* One box of one row, which only makes the list be read again. */
    if (!path.startsWith('/api/roster/shirts/')) {
      return did()
    }

    if (path === '/api/roster/shirts/file') {
      roster.shirtFiles = [{ ...asked, takenAt: '2026-12-28T18:30:00Z', takenBy: 'Milena Savić' }]

      return did()
    }

    if (path === '/api/roster/shirts/order') {
      ordered = roster.shirtFiles
      roster.shirtFiles = []
      const sizes = new Map(asked.shirts.map((one: { competitorId: number; size: 'M' }) => [one.competitorId, one.size]))

      roster.competitors = roster.competitors.map((one) => (sizes.has(one.competitorId) ? orderedOf(one, one.shirtSize ?? 'M') : one))

      return json({ at: '2027-01-20T10:00:00.123456Z' })
    }

    roster.shirtFiles = ordered
    /* Marko was given his in the meantime. */
    roster.competitors = roster.competitors.map((one) =>
      one.competitorId === 101 || one.competitorId === 103 ? one : { ...one, shirts: [] },
    )

    return json({ shirts: 4 })
  })
}

describe('the window „Majice”', () => {
  const linesOf = (sheet: HTMLElement) =>
    within(sheet)
      .getAllByRole('row')
      .map((one) => Array.from(one.children, (cell) => cell.textContent))

  const open = async (user: ReturnType<typeof setupUser>, season = 2027) => {
    await user.click(await screen.findByRole('button', { name: 'Majice' }))

    return screen.findByRole('dialog', { name: `Majice, ${season}` })
  }

  const press = async (user: ReturnType<typeof setupUser>, sheet: HTMLElement, name: string) =>
    user.click(within(sheet).getByRole('button', { name }))

  /** Every file the page hands to the browser, with its name. */
  function downloads() {
    const kept: { file: Blob; name: string }[] = []
    let last: Blob | null = null

    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: (file: Blob) => {
          last = file

          return 'blob:majice'
        },
        revokeObjectURL: () => undefined,
      }),
    )
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function keep(this: HTMLAnchorElement) {
      if (last !== null) {
        kept.push({ file: last, name: this.download })
      }
    })

    return kept
  }

  /* Of the six members Stevan has his (an L, he is an M today), Marko (XL) and Petar (M) are men, and Jovana (S), Ana (L) and
     Ivana (XXL) women. */
  const BEFORE = [
    ['Veličina', 'Nenaručeno', 'Naručeno', 'Predato'],
    ['M muške', 'Ž ženske', 'M muške', 'Ž ženske'],
    ['XS', '0', '0', '0', '0', '0'],
    ['S', '0', '1', '0', '0', '0'],
    ['M', '1', '0', '0', '0', '0'],
    ['L', '0', '1', '1', '0', '1'],
    ['XL', '1', '0', '0', '0', '0'],
    ['XXL', '0', '1', '0', '0', '0'],
    ['XXXL', '0', '0', '0', '0', '0'],
    ['Ukupno', '2', '3', '1', '0', '1'],
  ]

  it('counts men and women of every size of the chosen season over the whole list, whatever the search leaves', async () => {
    const server = serving(sample((rows) => twoSeasons(withAna(rows)), 2028))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await theRosterRow(user, 'Petar Lazić')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sezona' }), '2027')
    await user.type(screen.getByRole('searchbox'), 'Petar')

    const sheet = await open(user)

    expect(linesOf(sheet)).toEqual(BEFORE)
    await press(user, sheet, 'Zatvori')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(written(server.asked)).toEqual([])

    server.stop()
  }, SLOW)

  it('hands over the Excel file, orders exactly whom it counted, and takes that order back', async () => {
    const kept = downloads()
    const roster = sample(withAna)
    const server = theMaker(roster)
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await open(user)

    /* Not downloaded yet, so the question says it, and „Odustani” writes nothing. */
    await press(user, sheet, 'Označi kao naručene (5)')

    const acts = within(sheet).getByRole('group', { name: 'Narudžbina' })

    expect(acts).toHaveFocus()
    expect(acts).toHaveTextContent('Označiti kao naručene: 5 majica?')
    expect(acts).toHaveTextContent('Muških 2, ženskih 3. Sve prelaze u kolonu Naručeno.')
    expect(acts).toHaveTextContent('Excel za ovu narudžbinu još nije preuzet.')
    await press(user, sheet, 'Odustani')
    expect(acts).toHaveFocus()

    await press(user, sheet, 'Preuzmi Excel')
    expect((await within(sheet).findByText('Excel je preuzet: 5 majica.')).closest('[role="status"]')).not.toBeNull()
    expect(kept.map((one) => one.name)).toEqual(['BTL-majice-2027.xlsx'])

    const rows = new DOMParser()
      .parseFromString((await filesIn(kept[0]?.file ?? new Blob())).get('xl/worksheets/sheet1.xml') ?? '', 'application/xml')
      .querySelectorAll('row')

    /* What the window counts as not ordered, and not what was ordered: the third and the fourth number stay out. */
    expect([...rows].map((one) => [...one.children].map((cell) => cell.textContent))).toEqual([
      ['Veličina', 'M', 'Ž'],
      ...BEFORE.slice(2).map((line) => line.slice(0, 3)),
    ])

    await press(user, sheet, 'Označi kao naručene (5)')
    expect(acts).toHaveTextContent('Excel je preuzet 28.12.2026. 19:30 (Milena Savić). Brojevi u njemu su isti kao sada.')
    expect(acts).not.toHaveTextContent('Od tada')
    /* Somebody joins after the count and before the press: the order does not name her, and she waits. */
    roster.competitors = roster.competitors.map((one) =>
      one.competitorId === 110 ? { ...one, memberships: [{ season: 2027, basis: 'feeExempt', ranked: true }] } : one,
    )
    await press(user, sheet, 'Da, naručene su')

    await within(sheet).findByText('Označeno kao naručeno: 5 majica.')
    await waitFor(() => expect(linesOf(sheet).at(-1)).toEqual(['Ukupno', '0', '1', '3', '3', '1']))
    expect(acts).toHaveFocus()

    await press(user, sheet, 'Poništi')
    await within(sheet).findByText('Vraćeno među nenaručene: 4 majice. Ostale su u međuvremenu predate ili izmenjene, pa nisu dirane.')
    await waitFor(() => expect(linesOf(sheet).at(-1)).toEqual(['Ukupno', '1', '4', '2', '0', '1']))
    expect(within(sheet).queryByRole('button', { name: 'Poništi' })).toBeNull()

    /* The file is this order's again, and the list is not the one it was written out of: Marko has his, and Sara joined. */
    await press(user, sheet, 'Označi kao naručene (5)')
    expect(acts).toHaveTextContent('Excel je preuzet 28.12.2026. 19:30 (Milena Savić). Od tada se spisak promenio:')
    expect(within(acts).getAllByRole('listitem').map((one) => one.textContent)).toEqual([
      'L, ženske: u Excelu 1, sada 2',
      'XL, muške: u Excelu 1, sada 0',
    ])
    expect(acts).toHaveTextContent('Preuzmi Excel ponovo, pa ga pošalji umesto starog.')

    expect(written(server.asked).map((one) => [one.path, one.init?.method, bodyOf(one.init)])).toEqual([
      ['/api/roster/shirts/file', 'POST', { season: 2027, men: [0, 0, 1, 0, 1, 0, 0], women: [0, 1, 0, 1, 0, 1, 0] }],
      [
        '/api/roster/shirts/order',
        'POST',
        {
          season: 2027,
          shirts: [
            { competitorId: 103, size: 'XL', gender: 'M' },
            { competitorId: 104, size: 'S', gender: 'F' },
            { competitorId: 105, size: 'M', gender: 'M' },
            { competitorId: 106, size: 'L', gender: 'F' },
            { competitorId: 107, size: 'XXL', gender: 'F' },
          ],
        },
      ],
      ['/api/roster/shirts/order/undo', 'POST', { season: 2027, at: '2027-01-20T10:00:00.123456Z' }],
    ])

    server.stop()
  }, SLOW)

  it('knows the file when the window is opened again, and says every number that has changed since it was taken', async () => {
    const kept = downloads()
    const roster = sample(withAna)
    const server = theMaker(roster)
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const first = await open(user)

    await press(user, first, 'Preuzmi Excel')
    await within(first).findByText('Excel je preuzet: 5 majica.')
    await press(user, first, 'Zatvori')

    const again = await open(user)

    await press(user, again, 'Označi kao naručene (5)')
    expect(within(again).getByText('Excel je preuzet 28.12.2026. 19:30 (Milena Savić). Brojevi u njemu su isti kao sada.')).toBeVisible()

    /* The same five, and Petar's sex was put right: the number of shirts says nothing of it. */
    roster.competitors = roster.competitors.map((one) => (one.competitorId === 105 ? { ...one, gender: 'F' } : one))
    await press(user, again, 'Zatvori')
    await user.click(boxIn(await theRosterRow(user, 'Stevan Ilić'), 'Predata'))
    await waitFor(async () => expect(await theRosterRow(user, 'Petar Lazić')).toHaveTextContent('Ž 40-54'))

    const last = await open(user)

    await press(user, last, 'Označi kao naručene (5)')
    expect(within(last).getAllByRole('listitem').map((one) => one.textContent)).toEqual([
      'M, muške: u Excelu 1, sada 0',
      'M, ženske: u Excelu 0, sada 1',
    ])
    expect(kept).toHaveLength(1)

    server.stop()
  }, SLOW)

  it('says the file of the chosen season alone, and hands over none the server did not write down', async () => {
    const kept = downloads()
    const files = { ...sample(withAna), shirtFiles: [{ season: 2028, takenAt: '2026-12-28T18:30:00Z', takenBy: 'Milena Savić', men: [], women: [] }] }
    const server = serving(files, () => refused('theFormIsNotComplete', 400))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await open(user)

    await press(user, sheet, 'Preuzmi Excel')
    await within(sheet).findByText('Majica nije zabeležena. Osveži stranu i pokušaj ponovo.')
    expect(kept).toEqual([])
    expect(within(sheet).queryByText(/^Excel je preuzet/)).toBeNull()
    await press(user, sheet, 'Označi kao naručene (5)')
    expect(within(sheet).getByText('Excel za ovu narudžbinu još nije preuzet.')).toBeVisible()

    server.stop()
  }, SLOW)

  it.each([
    ['the Excel file is taken', '/api/roster/shirts/file'],
    ['an order is written down', '/api/roster/shirts/order'],
    ['an order is taken back', '/api/roster/shirts/order/undo'],
  ])('says the site is locked where %s, and hands nothing over', async (_, locked) => {
    const kept = downloads()
    const roster = sample(withAna)
    const server = serving(roster, (path) =>
      path === locked
        ? new Response('', { status: 401, headers: { 'www-authenticate': 'Basic realm="restricted"' } })
        : json({ at: '2027-01-20T10:00:00.123456Z' }),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await open(user)

    if (locked === '/api/roster/shirts/file') {
      await press(user, sheet, 'Preuzmi Excel')
    } else {
      await press(user, sheet, 'Označi kao naručene (5)')
      await press(user, sheet, 'Da, naručene su')
    }

    if (locked === '/api/roster/shirts/order/undo') {
      await user.click(await within(sheet).findByRole('button', { name: 'Poništi' }))
    }

    expect(await within(sheet).findByRole('alert')).toHaveTextContent(sr.server.locked)
    expect(within(sheet).getByRole('link', { name: sr.server.lockedOpen })).toBeVisible()
    expect(kept).toEqual([])

    server.stop()
  }, SLOW)

  it('keeps the focus and is closed by Escape when a refusal leaves nobody to order for', async () => {
    const roster = sample(withAna)
    const server = theMaker(roster, () => {
      roster.competitors = roster.competitors.map((one) => ({
        ...one,
        shirts: [{ season: 2027, size: 'M', gender: one.gender, orderedOn: '2027-01-20', orderedBy: 'Nikola Minić' }],
      }))

      return refused('theCountHasMoved', 409)
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await open(user)

    await press(user, sheet, 'Označi kao naručene (5)')
    await press(user, sheet, 'Da, naručene su')
    await within(sheet).findByRole('button', { name: 'Označi kao naručene (0)' })
    expect(within(sheet).queryByRole('button', { name: 'Da, naručene su' })).toBeNull()
    expect(within(sheet).getByRole('group', { name: 'Narudžbina' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()

    server.stop()
  }, SLOW)

  it('says that nothing was marked when somebody has changed since, and shows the new numbers', async () => {
    const roster = sample(withAna)
    const server = theMaker(roster, () => {
      roster.competitors = roster.competitors.map((one) => (one.competitorId === 105 ? { ...one, shirtSize: 'XXXL' } : one))

      return refused('theCountHasMoved', 409)
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await open(user)

    await press(user, sheet, 'Označi kao naručene (5)')
    await press(user, sheet, 'Da, naručene su')
    await within(sheet).findByText(/^Spisak se u međuvremenu promenio, pa nijedna majica nije označena\./)
    await waitFor(() => expect(linesOf(sheet)[8]).toEqual(['XXXL', '1', '0', '0', '0', '0']))
    expect(within(sheet).queryByText(/^Označeno/)).toBeNull()

    server.stop()
  }, SLOW)

  it('takes the whole order back, and offers no „Poništi” where the answer does not say which order it was', async () => {
    const answers = [json({ at: '2027-01-20T10:00:00Z' }), json({}), json({})]
    const server = serving(sample(withAna), () => answers.shift() ?? null)
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await open(user)
    const mark = async () => {
      await press(user, sheet, 'Označi kao naručene (5)')
      await press(user, sheet, 'Da, naručene su')
      await within(sheet).findByText('Označeno kao naručeno: 5 majica.')
    }

    await mark()
    await press(user, sheet, 'Poništi')
    await within(sheet).findByText('Vraćeno među nenaručene: 5 majica.')
    await mark()
    expect(within(sheet).queryByRole('button', { name: 'Poništi' })).toBeNull()

    server.stop()
  }, SLOW)

  it.each([
    ['every shirt is ordered', (rows: RosterRow[]) => rows.filter((one) => one.competitorId === 101), 'Sve majice su naručene. Kad se neko učlani, pojaviće se u koloni Nenaručeno.'],
    ['the season has no members', (rows: RosterRow[]) => rows.filter((one) => one.competitorId === 110), 'Te sezone još nema članova.'],
  ])('says why there is nothing to order when %s', async (_, change, why) => {
    const kept = downloads()
    const server = serving(sample(change))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await open(user)

    for (const name of ['Preuzmi Excel', 'Označi kao naručene (0)']) {
      const button = within(sheet).getByRole('button', { name })

      expect(button).toHaveAttribute('aria-disabled', 'true')
      expect(button).toHaveAccessibleDescription(why)
      await user.click(button)
    }

    expect(kept).toEqual([])
    expect(within(sheet).queryByRole('button', { name: 'Da, naručene su' })).toBeNull()

    server.stop()
  }, SLOW)
})

describe('the filter „Majica” of the panel', () => {
  it.each([
    ['nije naručena', ['Ivana Đorđević-Vukmirović', 'Jovana Radić', 'Petar Lazić']],
    ['naručena, nije predata', ['Marko Petrović']],
    ['predata', ['Stevan Ilić']],
  ])('leaves the members of the season whose shirt is „%s”', async (state, whom) => {
    const server = serving(
      sample((rows) =>
        rows.map((one) =>
          one.competitorId === 103 ? { ...one, shirts: [{ season: 2027, size: 'S', gender: 'M', orderedOn: '2027-01-04', orderedBy: 'Nikola Minić' }] } : one,
        ),
      ),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await theRosterRow(user, 'Petar Lazić')
    await user.click(screen.getByRole('button', { name: 'Filteri' }))
    await user.click(within(screen.getByRole('group', { name: 'Majica 2027' })).getByRole('checkbox', { name: state }))

    const names = within(screen.getByRole('table', { name: 'Takmičari (administracija)' }))
      .getAllByRole('checkbox', { name: /^Naručena: majica 2027/ })
      .map((one) => one.getAttribute('aria-label')?.split(', ')[2])

    expect(names.sort()).toEqual(whom)

    server.stop()
  }, SLOW)
})
