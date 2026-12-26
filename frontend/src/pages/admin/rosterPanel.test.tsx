import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../../data/client'
import type { Roster, RosterRow } from '../../data/types'
import { forgetTheRosterChoice } from '../../session/theRosterChoiceOfTheReader'
import { must } from '../../test/at'
import { matchingMedia } from '../../test/media'
import { renderAt } from '../../test/render'
import { serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import served from '../../test/mock/roster.json'
import { PHONE_PANEL } from './RosterPanel'

/**
 * THE PANEL „FILTERI” AND THE SORT OF THE SCREEN „TAKMIČARI”, PHASE 5a, as a reader meets them (owner, 21.12.2026, PDL
 * „[ODLUKE 21.12.2026, vlasnik, Takmičari faza 5 …]”, P2, P3, N1 to N3; the draft `finalno/takmicari-faza5-nacrt-v1.html`,
 * „5a Filteri”, „Redosled”, „Telefon”). The served sample is the superadmin's (`test/mock/roster.json`): ten people,
 * five with a task.
 */

const ADDRESS = '/sr/administracija/takmicari'

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

function sample(change: (rows: RosterRow[]) => RosterRow[] = (rows) => rows, seasonOnSale = 2027): Roster {
  const rows: RosterRow[] = JSON.parse(JSON.stringify(served.competitors))

  return { seasonOnSale, competitors: change(rows) }
}

function serving(roster: Roster) {
  clearResourceCache()

  return serverThat((path, init) => {
    if ((init?.method ?? 'GET') !== 'GET') {
      return null
    }

    if (path === '/api/frozen-seasons') {
      return json([{ season: 2027 }])
    }

    if (path === '/api/statements/lines') {
      return json([])
    }

    return path === '/api/roster' ? json(roster) : null
  })
}

async function table(): Promise<HTMLElement> {
  return screen.findByRole('table', { name: 'Takmičari (administracija)' })
}

function namesIn(of: HTMLElement): string[] {
  return within(of)
    .getAllByRole('row')
    .slice(1)
    .map((one) => within(one).getAllByRole('link')[0]?.textContent ?? '')
}

function panel(): HTMLElement {
  return screen.getByRole('dialog', { name: 'Filteri' })
}

function filterBox(name: string): HTMLElement {
  return must(
    within(panel())
      .getAllByRole('group')
      .find((one) => one.tagName === 'FIELDSET' && one.querySelector(':scope > legend')?.textContent === name),
    `the filter ${name}`,
  )
}

/** The row of the choice over the table. */
function choice(): HTMLElement {
  return screen.getByRole('group', { name: 'Izabrani filteri i redosled' })
}

beforeEach(forgetTheRosterChoice)

afterEach(() => {
  window.matchMedia = matchingMedia(() => false)
})

describe('the panel „Filteri”', () => {
  it('narrows the list at once, says how many of how many, and leaves every count whole', async () => {
    const server = serving(sample())
    const user = setupUser()
    const opened = renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2026-12-19')

    const drawn = await table()

    /* Nothing chosen: no row of the choice, and the screen as it was. */
    expect(screen.queryByRole('group', { name: 'Izabrani filteri i redosled' })).toBeNull()

    const button = screen.getByRole('button', { name: 'Filteri' })

    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    await user.click(within(filterBox('Država')).getByRole('checkbox', { name: 'Srbija' }))
    await user.click(within(filterBox('Viber')).getByRole('checkbox', { name: 'da' }))

    /* Srbija and Viber: Stevan, Marko, Petar, Milica. Both filters hold together (Hrvatska's Ana is for Viber and out;
       Jovana is in Srbija and not for Viber, and out). */
    expect(namesIn(drawn)).toEqual(['Stevan Ilić', 'Marko Petrović', 'Petar Lazić', 'Milica Tasić'])
    expect(opened.router.state.location.search).toBe('?prikaz=svi&drzava=RS&viber=da')
    expect(screen.getByRole('button', { name: 'Filteri (2)' })).toBeVisible()
    /* A second country is any of the two (Ana is back). */
    await user.click(within(filterBox('Država')).getByRole('checkbox', { name: 'Hrvatska' }))
    expect(namesIn(drawn)).toContain('Ana Kovač')

    /* „Prikazano N od M”, and the counts beside the views stay whole: the filter changes only the list. */
    expect(within(choice()).getByText('Prikazano 5 od 10')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Svi takmičari 10' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Zahteva akciju 5' })).toBeVisible()
    expect(within(choice()).getByText('Država: Srbija ili Hrvatska')).toBeVisible()
    expect(within(choice()).getByText('Viber: da')).toBeVisible()

    /* Esc shuts it and gives the focus back to the button, and the choice stays. */
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Filteri' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Filteri (2)' })).toHaveFocus()
    expect(namesIn(drawn)).toHaveLength(5)

    /* A chip takes its filter away, and „Poništi filtere” every one. */
    await user.click(within(choice()).getByRole('button', { name: 'Ukloni filter Viber' }))
    expect(opened.router.state.location.search).toBe('?prikaz=svi&drzava=RS&drzava=HR')
    expect(namesIn(drawn)).toHaveLength(8)
    /* The ✕ took itself away: the focus stays in the row, on the last control that stands (review of PR 956). */
    expect(within(choice()).getByRole('button', { name: 'Poništi filtere' })).toHaveFocus()
    await user.click(within(choice()).getByRole('button', { name: 'Poništi filtere' }))
    expect(opened.router.state.location.search).toBe('?prikaz=svi')
    expect(namesIn(drawn)).toHaveLength(10)
    expect(screen.queryByRole('group', { name: 'Izabrani filteri i redosled' })).toBeNull()
    /* The whole row went with the press, so the focus is on the button the filters are chosen by. */
    expect(screen.getByRole('button', { name: 'Filteri' })).toHaveFocus()

    server.stop()
  }, SLOW)

  it('refuses the repeats of a held Enter on the ✕ of a chip, on „Poništi filtere” and on „Filteri”', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2026-12-19')

    await table()
    await user.click(screen.getByRole('button', { name: 'Filteri' }))
    await user.click(within(filterBox('Država')).getByRole('checkbox', { name: 'Hrvatska' }))
    await user.keyboard('{Escape}')

    /* Asked of the keydown itself, since a repeat is a flag of the event that a button presses itself on unless the
       default is taken: the first press keeps its default, every repeat loses it. The keyboard of `userEvent` sets no
       such flag, so a held key cannot be typed here. */
    for (const one of [
      within(choice()).getByRole('button', { name: 'Ukloni filter Država' }),
      within(choice()).getByRole('button', { name: 'Poništi filtere' }),
      screen.getByRole('button', { name: /^Filteri/ }),
    ]) {
      expect(fireEvent.keyDown(one, { key: 'Enter', repeat: true }), `${one.textContent ?? ''} answered a repeat`).toBe(false)
      expect(fireEvent.keyDown(one, { key: 'Enter' }), `${one.textContent ?? ''} refused a press`).toBe(true)
      expect(fireEvent.keyDown(one, { key: 'Tab', repeat: true }), 'a held Tab was stopped').toBe(true)
    }

    server.stop()
  }, SLOW)

  it('keeps the focus where the chip of the order stood, after the filters before it (review of PR 988, N6)', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2026-12-19')

    await table()
    await user.click(screen.getByRole('button', { name: 'Filteri' }))
    await user.click(within(filterBox('Država')).getByRole('checkbox', { name: 'Hrvatska' }))
    await user.selectOptions(within(panel()).getByRole('combobox', { name: 'Poređaj po' }), 'Lokacija: država')
    await user.keyboard('{Escape}')

    /* The chip of the order stands after the one filter: what takes its place is „Poništi filtere”, and not the ✕ of
       the first chip. */
    await user.click(within(choice()).getByRole('button', { name: 'Vrati podrazumevani redosled' }))
    expect(within(choice()).getByRole('button', { name: 'Poništi filtere' })).toHaveFocus()
    server.stop()
  }, SLOW)

  it('shuts on a press outside it, and says why the list is empty with a way out', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2026-12-19')

    await table()
    await user.click(screen.getByRole('button', { name: 'Filteri' }))
    await user.click(within(filterBox('Država')).getByRole('checkbox', { name: 'Hrvatska' }))
    await user.click(within(filterBox('Balans')).getByRole('checkbox', { name: 'nema' }))
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('dialog', { name: 'Filteri' })).toBeNull()

    expect(screen.queryByRole('table', { name: 'Takmičari (administracija)' })).toBeNull()
    expect(screen.getByText(/Nijedan takmičar ne odgovara izabranim filterima/)).toBeVisible()
    expect(within(choice()).getByText('Prikazano 0 od 10')).toBeVisible()

    const out = screen.getAllByRole('button', { name: 'Poništi filtere' })

    await user.click(must(out.at(-1), 'the way out under the empty list'))
    expect(await table()).toBeVisible()
    /* The button went with the empty list, and the focus is on „Filteri” and not on the `body` (review of PR 994, N5). */
    expect(screen.getByRole('button', { name: /^Filteri/ })).toHaveFocus()

    server.stop()
  }, SLOW)

  it('reads the chosen season and not the season on sale (F1)', async () => {
    /* 2028 is on sale and the screen is read on a day of it; Stevan, Marko, Jovana, Petar and Ivana hold 2027 and
       nothing of 2028, so „aktivno” in 2027 is five people and in 2028 nobody. */
    const server = serving(sample((rows) => rows, 2028))
    const user = setupUser()
    const opened = renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2027-11-25')

    const drawn = await table()

    await user.selectOptions(screen.getByRole('combobox', { name: /Sezona/ }), '2027')
    expect(opened.router.state.location.search).toContain('sezona=2027')
    await user.click(screen.getByRole('button', { name: 'Filteri' }))
    expect(within(panel()).getByRole('group', { name: 'Članstvo u sezoni 2027' })).toBeVisible()
    await user.click(within(filterBox('Članstvo 2027')).getByRole('checkbox', { name: 'aktivno' }))

    expect(namesIn(drawn)).toEqual(['Stevan Ilić', 'Marko Petrović', 'Jovana Radić', 'Petar Lazić', 'Ivana Đorđević-Vukmirović'])
    expect(within(choice()).getByText('Članstvo 2027: aktivno')).toBeVisible()

    await user.selectOptions(screen.getByRole('combobox', { name: /Sezona/ }), '2028')
    await waitFor(() => expect(screen.queryByRole('table', { name: 'Takmičari (administracija)' })).toBeNull())
    expect(within(choice()).getByText('Članstvo 2028: aktivno')).toBeVisible()

    server.stop()
  }, SLOW)

  it('in the work list narrows the kinds chosen, M being the view and the counts staying whole (N2)', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    const drawn = await table()

    expect(namesIn(drawn)).toEqual(['Milica Tasić', 'Jovana Radić', 'Ana Kovač', 'Nikola Jovanović', 'Sara Nikolić'])
    await user.click(screen.getByRole('button', { name: 'Filteri' }))
    await user.click(within(filterBox('Potvrda adrese')).getByRole('checkbox', { name: 'potvrđena' }))

    /* Nikola has not confirmed his address: four of the five of the work list, never four of ten. */
    expect(namesIn(drawn)).toEqual(['Milica Tasić', 'Jovana Radić', 'Ana Kovač', 'Sara Nikolić'])
    expect(within(choice()).getByText('Prikazano 4 od 5')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Zahteva akciju 5' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Svi takmičari 10' })).toBeVisible()

    server.stop()
  }, SLOW)

  it('takes a town typed or picked, and shows it as a mark with its ✕', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2026-12-19')

    const drawn = await table()

    await user.click(screen.getByRole('button', { name: 'Filteri' }))

    const field = within(filterBox('Mesto')).getByRole('combobox', { name: 'Upiši mesto' })

    await user.type(field, 'novi sad{Enter}')
    expect(namesIn(drawn)).toEqual(['Jovana Radić', 'Sara Nikolić'])
    fireEvent.change(field, { target: { value: 'Niš' } })
    expect(namesIn(drawn)).toEqual(['Stevan Ilić', 'Jovana Radić', 'Sara Nikolić'])
    /* A town nobody lives in is not taken. */
    await user.type(field, 'Tokio{Enter}')
    expect(namesIn(drawn)).toHaveLength(3)
    /* A town already chosen is not taken twice. */
    await user.clear(field)
    await user.type(field, 'Niš{Enter}')
    expect(within(filterBox('Mesto')).getAllByRole('button', { name: 'Ukloni mesto Niš' })).toHaveLength(1)
    await user.click(within(filterBox('Mesto')).getByRole('button', { name: 'Ukloni mesto Novi Sad' }))
    expect(namesIn(drawn)).toEqual(['Stevan Ilić'])

    server.stop()
  }, SLOW)

  it('takes a town the address spells otherwise for the same town, and offers and takes it no second time', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(`${ADDRESS}?prikaz=svi&mesto=NI%C5%A0`, 'superadmin', null, undefined, '2026-12-19')

    const drawn = await table()

    await user.click(screen.getByRole('button', { name: /^Filteri/ }))

    const field = within(filterBox('Mesto')).getByRole('combobox', { name: 'Upiši mesto' })

    expect(namesIn(drawn)).toEqual(['Stevan Ilić'])
    expect(filterBox('Mesto').querySelector('datalist option[value="Niš"]')).toBeNull()
    await user.type(field, 'niš{Enter}')
    expect(within(filterBox('Mesto')).getAllByRole('button', { name: /^Ukloni mesto/ })).toHaveLength(1)
    await user.clear(field)
    await user.type(field, ' NOVI sad {Enter}')
    expect(within(filterBox('Mesto')).getByRole('button', { name: 'Ukloni mesto Novi Sad' })).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it('takes the days of registration, both of them included', async () => {
    const server = serving(sample())
    const user = setupUser()
    const opened = renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2026-12-19')

    const drawn = await table()

    await user.click(screen.getByRole('button', { name: 'Filteri' }))
    await user.type(within(filterBox('Datum prijave')).getByRole('textbox', { name: 'Datum prijave od' }), '02112026')
    await user.type(within(filterBox('Datum prijave')).getByRole('textbox', { name: 'Datum prijave do' }), '05122026')

    expect(opened.router.state.location.search).toBe('?prikaz=svi&od=2026-11-02&do=2026-12-05')
    expect(namesIn(drawn)).toEqual(['Petar Lazić', 'Ana Kovač', 'Nikola Jovanović', 'Sara Nikolić'])
    expect(within(choice()).getByText('Datum prijave: od 02.11.2026. do 05.12.2026.')).toBeVisible()

    /* A box emptied is no bound: from the second of November on, Milica is back. */
    const to = within(filterBox('Datum prijave')).getByRole('textbox', { name: 'Datum prijave do' })

    await user.clear(to)
    expect(opened.router.state.location.search).toBe('?prikaz=svi&od=2026-11-02')
    expect(namesIn(drawn)).toContain('Milica Tasić')
    expect(within(choice()).getByText('Datum prijave: od 02.11.2026.')).toBeVisible()
    await user.type(to, '05122026')

    /* Shut and opened again, the boxes say the days the address holds; the filters cleared in the panel, both are empty. */
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Filteri (1)' }))
    expect(within(filterBox('Datum prijave')).getByRole('textbox', { name: 'Datum prijave od' })).toHaveValue('02/11/2026')
    expect(within(filterBox('Datum prijave')).getByRole('textbox', { name: 'Datum prijave do' })).toHaveValue('05/12/2026')
    await user.click(within(panel()).getByRole('button', { name: 'Poništi filtere' }))
    expect(within(filterBox('Datum prijave')).getByRole('textbox', { name: 'Datum prijave od' })).toHaveValue('')
    expect(within(filterBox('Datum prijave')).getByRole('textbox', { name: 'Datum prijave do' })).toHaveValue('')
    expect(namesIn(drawn)).toHaveLength(10)

    /* And a chip takes the day away as well. */
    await user.type(within(filterBox('Datum prijave')).getByRole('textbox', { name: 'Datum prijave do' }), '01112026')
    expect(namesIn(drawn)).toHaveLength(5)
    await user.click(within(choice()).getByRole('button', { name: 'Ukloni filter Datum prijave' }))
    expect(namesIn(drawn)).toHaveLength(10)

    server.stop()
  }, SLOW)
  it('takes a box away on a second press, and names a category the way the column does', async () => {
    const server = serving(sample())
    const user = setupUser()
    const opened = renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2026-12-19')

    const drawn = await table()

    await user.click(screen.getByRole('button', { name: 'Filteri' }))

    const box = within(filterBox('Kategorija u 2027')).getAllByRole('checkbox')[0]

    await user.click(must(box, 'the first category'))
    expect(namesIn(drawn).length).toBeLessThan(10)
    expect(within(choice()).getByText(/^Kategorija u 2027: /)).toBeVisible()
    await user.click(must(box, 'the first category'))
    expect(opened.router.state.location.search).toBe('?prikaz=svi')
    expect(namesIn(drawn)).toHaveLength(10)

    server.stop()
  }, SLOW)
})

describe('the sort', () => {
  it('a head sorts by the first detail of its column, turns on the second press, and gives the default back on the third', async () => {
    const server = serving(sample())
    const user = setupUser()
    const opened = renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2026-12-19')

    const drawn = await table()
    const head = screen.getByRole('button', { name: 'Poređaj po mestu' })

    await user.click(head)
    expect(opened.router.state.location.search).toBe('?prikaz=svi&redosled=mesto')
    expect(head.closest('th')).toHaveAttribute('aria-sort', 'ascending')
    expect(head).toHaveAttribute('title', 'Poređano: mesto, rastuće')
    /* Banja Luka, Beograd (Marko before Petar, the order they were written in), Kragujevac, Niš, Novi Sad … */
    expect(namesIn(drawn).slice(0, 4)).toEqual(['Dragan Pavlović', 'Marko Petrović', 'Petar Lazić', 'Nikola Jovanović'])
    expect(within(choice()).getByText('Poređano: mesto, rastuće')).toBeVisible()

    await user.click(head)
    expect(head.closest('th')).toHaveAttribute('aria-sort', 'descending')
    expect(namesIn(drawn)[0]).toBe('Ana Kovač')

    await user.click(head)
    expect(head.closest('th')).toHaveAttribute('aria-sort', 'none')
    expect(opened.router.state.location.search).toBe('?prikaz=svi')
    expect(namesIn(drawn)[0]).toBe('Stevan Ilić')

    server.stop()
  }, SLOW)

  it('„Poređaj po” offers the second detail, the arrow stands on its column, and its head goes to the first detail', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2026-12-19')

    const drawn = await table()

    await user.click(screen.getByRole('button', { name: 'Filteri' }))
    await user.selectOptions(within(panel()).getByRole('combobox', { name: 'Poređaj po' }), 'Lokacija: država')
    await user.click(within(panel()).getByRole('button', { name: /Opadajuće/ }))

    /* Srbija first, Hrvatska, Crna Gora, Bosna i Hercegovina last: by the name, descending. */
    expect(namesIn(drawn)[0]).toBe('Stevan Ilić')
    expect(namesIn(drawn).at(-1)).toBe('Dragan Pavlović')
    expect(within(choice()).getByText('Poređano: država, opadajuće')).toBeVisible()

    const head = screen.getByRole('button', { name: 'Poređaj po mestu' })

    expect(head.closest('th')).toHaveAttribute('aria-sort', 'descending')
    expect(head).toHaveAttribute('title', 'Poređano: država, opadajuće')
    await user.keyboard('{Escape}')
    await user.click(head)
    expect(within(choice()).getByText('Poređano: mesto, rastuće')).toBeVisible()

    /* Another detail keeps the direction chosen, and the first option is the default order. */
    await user.click(screen.getByRole('button', { name: 'Filteri' }))
    await user.selectOptions(within(panel()).getByRole('combobox', { name: 'Poređaj po' }), 'Takmičar: ime')
    expect(within(choice()).getByText('Poređano: ime, rastuće')).toBeVisible()
    await user.click(within(panel()).getByRole('button', { name: /Opadajuće/ }))
    await user.selectOptions(within(panel()).getByRole('combobox', { name: 'Poređaj po' }), 'Takmičar: članski broj')
    expect(within(choice()).getByText('Poređano: članski broj, opadajuće')).toBeVisible()
    expect(namesIn(drawn)[0]).toBe('Ivana Đorđević-Vukmirović')
    await user.selectOptions(within(panel()).getByRole('combobox', { name: 'Poređaj po' }), 'Podrazumevano: po članskom broju')
    expect(screen.queryByText(/Poređano:/)).toBeNull()
    expect(within(panel()).getByRole('button', { name: /Rastuće/ })).toBeDisabled()
    await user.selectOptions(within(panel()).getByRole('combobox', { name: 'Poređaj po' }), 'Lokacija: država')
    await user.keyboard('{Escape}')

    /* The ✕ of the chip gives the default order back. */
    await user.click(within(choice()).getByRole('button', { name: 'Vrati podrazumevani redosled' }))
    expect(head.closest('th')).toHaveAttribute('aria-sort', 'none')

    server.stop()
  }, SLOW)

  it('in the work list takes the place of the order by kind (F15)', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    const drawn = await table()

    expect(namesIn(drawn)).toEqual(['Milica Tasić', 'Jovana Radić', 'Ana Kovač', 'Nikola Jovanović', 'Sara Nikolić'])
    await user.click(screen.getByRole('button', { name: 'Poređaj po prezimenu' }))
    expect(namesIn(drawn)).toEqual(['Nikola Jovanović', 'Ana Kovač', 'Sara Nikolić', 'Jovana Radić', 'Milica Tasić'])

    server.stop()
  }, SLOW)
})

describe('what stays', () => {
  it('the search, the season, the panel and the sort through the button Back, the search never in the address (F7, F8)', async () => {
    const server = serving(sample((rows) => rows, 2028))
    const user = setupUser()
    const opened = renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2027-11-25')

    const drawn = await table()

    await user.type(screen.getByRole('searchbox'), 'ić')
    await user.selectOptions(screen.getByRole('combobox', { name: /Sezona/ }), '2027')
    await user.click(screen.getByRole('button', { name: 'Filteri' }))
    await user.click(within(filterBox('Viber')).getByRole('checkbox', { name: 'da' }))
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Poređaj po prezimenu' }))

    const before = namesIn(drawn)

    /* „ić”, for Viber, by the surname in the Serbian alphabet (Đ after D and before I). */
    expect(before).toEqual(['Ivana Đorđević-Vukmirović', 'Stevan Ilić', 'Petar Lazić', 'Marko Petrović', 'Milica Tasić'])
    expect(opened.router.state.location.search).not.toContain('i%C4%87')
    expect(opened.router.state.location.search).not.toContain('ić')

    await act(async () => {
      await opened.router.navigate('/sr')
    })
    await act(async () => {
      await opened.router.navigate(-1)
    })

    const again = await table()

    expect(screen.getByRole('searchbox')).toHaveValue('ić')
    expect(screen.getByRole('combobox', { name: /Sezona/ })).toHaveValue('2027')
    expect(screen.getByRole('button', { name: 'Filteri (1)' })).toBeVisible()
    expect(namesIn(again)).toEqual(before)

    server.stop()
  }, SLOW)

  it('the same through the menu, whose address says nothing, and nothing once the reader changes', async () => {
    const server = serving(sample())
    const user = setupUser()
    const first = renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2026-12-19')

    await table()
    await user.type(screen.getByRole('searchbox'), 'Pet')
    await user.click(screen.getByRole('button', { name: 'Filteri' }))
    await user.click(within(filterBox('Država')).getByRole('checkbox', { name: 'Srbija' }))
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Poređaj po mestu' }))
    first.unmount()

    const again = renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')
    const drawn = await table()

    expect(again.router.state.location.search).toBe('')
    expect(screen.getByRole('searchbox')).toHaveValue('Pet')
    expect(screen.getByRole('button', { name: 'Filteri (1)' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Poređaj po mestu' }).closest('th')).toHaveAttribute('aria-sort', 'ascending')
    expect(namesIn(drawn)).toEqual(['Marko Petrović', 'Petar Lazić'])
    again.unmount()

    forgetTheRosterChoice()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')
    await table()
    expect(screen.getByRole('searchbox')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Filteri' })).toBeVisible()

    server.stop()
  }, SLOW)
})

describe('what is taken off stays off, entered through the menu (V1)', () => {
  /* The address of the menu says nothing at all: no `prikaz` either, since the work list is the default view. Every case
     begins there, where the memory is read, and not at `?prikaz=svi`, where the address always has a word. */
  const ways: readonly [string, (user: ReturnType<typeof setupUser>) => Promise<void>][] = [
    [
      'the ✕ of the last chip',
      async (user) => {
        await user.click(within(choice()).getByRole('button', { name: 'Ukloni filter Država' }))
      },
    ],
    [
      '„Poništi filtere”',
      async (user) => {
        await user.click(within(choice()).getByRole('button', { name: 'Poništi filtere' }))
      },
    ],
  ]

  it.each(ways)('%s leaves the filter off, on the screen and on the next entry through the menu', async (_name, take) => {
    const server = serving(sample())
    const user = setupUser()
    const first = renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')
    const drawn = await table()
    const before = namesIn(drawn).length

    await user.click(screen.getByRole('button', { name: 'Filteri' }))
    await user.click(within(filterBox('Država')).getByRole('checkbox', { name: 'Hrvatska' }))
    await user.keyboard('{Escape}')
    expect(namesIn(drawn).length).toBeLessThan(before)

    await take(user)
    expect(screen.getByRole('button', { name: 'Filteri' })).toBeVisible()
    expect(namesIn(drawn)).toHaveLength(before)
    expect(screen.queryByRole('group', { name: 'Izabrani filteri i redosled' })).toBeNull()
    first.unmount()

    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')
    expect(namesIn(await table())).toHaveLength(before)
    expect(screen.getByRole('button', { name: 'Filteri' })).toBeVisible()

    server.stop()
  }, SLOW)

  it('the third press on a heading gives the default order back, and the next entry finds it', async () => {
    const server = serving(sample())
    const user = setupUser()
    const first = renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    await table()

    const head = () => screen.getByRole('button', { name: 'Poređaj po prezimenu' }).closest('th')

    await user.click(screen.getByRole('button', { name: 'Poređaj po prezimenu' }))
    expect(head()).toHaveAttribute('aria-sort', 'ascending')
    await user.click(screen.getByRole('button', { name: 'Poređaj po prezimenu' }))
    expect(head()).toHaveAttribute('aria-sort', 'descending')
    await user.click(screen.getByRole('button', { name: 'Poređaj po prezimenu' }))
    expect(head()).not.toHaveAttribute('aria-sort', 'ascending')
    expect(head()).not.toHaveAttribute('aria-sort', 'descending')
    first.unmount()

    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')
    await table()
    expect(head()).not.toHaveAttribute('aria-sort', 'ascending')
    expect(head()).not.toHaveAttribute('aria-sort', 'descending')

    server.stop()
  }, SLOW)
})

describe('where the focus goes from the open panel (V2, WCAG 2.2 2.4.11)', () => {
  it('on a computer Tab past its last control shuts it, and no control under it takes the focus while it is open', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2026-12-19')

    await table()
    await user.click(screen.getByRole('button', { name: 'Filteri' }))
    expect(panel()).toHaveFocus()

    let steps = 0

    while (screen.queryByRole('dialog', { name: 'Filteri' }) !== null && steps < 120) {
      await user.tab()
      steps += 1

      const stillOpen = screen.queryByRole('dialog', { name: 'Filteri' })

      if (stillOpen !== null) {
        expect(stillOpen.contains(document.activeElement)).toBe(true)
      }
    }

    expect(screen.queryByRole('dialog', { name: 'Filteri' })).toBeNull()
    expect(steps).toBeGreaterThan(10)
    expect(document.activeElement).not.toBe(document.body)

    server.stop()
  }, SLOW)

  it('a control of the panel that is switched off under the focus gives the focus to the panel, and one that does not leave it alone (VK2-1)', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(`${ADDRESS}?prikaz=svi&viber=da`, 'superadmin', null, undefined, '2026-12-19')

    await table()
    await user.click(screen.getByRole('button', { name: 'Filteri (1)' }))

    const clear = within(panel()).getByRole('button', { name: 'Poništi filtere' })

    /* What Chrome does when the press switches the button off: the blur has a null `relatedTarget` and the focus is on the body. */
    clear.focus()
    act(() => clear.blur())
    await waitFor(() => expect(panel()).toHaveFocus())

    /* The window losing the focus blurs the same way and leaves the focus on its control: that is left alone. */
    const sort = within(panel()).getByRole('combobox', { name: 'Poređaj po' })

    sort.focus()
    fireEvent.blur(sort)
    await new Promise((resolve) => window.setTimeout(resolve, 20))
    expect(sort).toHaveFocus()

    /* A panel that was shut in the turn between has nothing to give the focus to. */
    act(() => sort.blur())
    fireEvent.keyDown(document, { key: 'Escape' })
    await new Promise((resolve) => window.setTimeout(resolve, 20))
    expect(screen.queryByRole('dialog', { name: 'Filteri' })).toBeNull()

    server.stop()
  }, SLOW)

  it('on a telephone the focus walks round inside the panel both ways, and Esc gives it back to the button', async () => {
    window.matchMedia = matchingMedia((query) => query === PHONE_PANEL)

    const server = serving(sample())
    const user = setupUser()
    renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2026-12-19')

    await table()

    const button = screen.getByRole('button', { name: 'Filteri' })

    await user.click(button)
    expect(panel()).toHaveAttribute('aria-modal', 'true')

    const seen = new Set<Element | null>()

    for (let step = 0; step < 40; step += 1) {
      await user.tab()
      expect(panel().contains(document.activeElement)).toBe(true)
      seen.add(document.activeElement)
    }

    /* Round, not stuck: more than a few different controls were visited, the first of them again among them. */
    expect(seen.size).toBeGreaterThan(5)

    /* Backwards from the first control of the panel, and from the sheet itself where the focus stands on opening. */
    for (let step = 0; step < 40; step += 1) {
      await user.tab({ shift: true })
      expect(panel().contains(document.activeElement)).toBe(true)
    }

    panel().focus()
    await user.tab({ shift: true })
    expect(panel().contains(document.activeElement)).toBe(true)
    expect(panel()).not.toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Filteri' })).toBeNull()
    expect(button).toHaveFocus()

    server.stop()
  }, SLOW)

  it('on a computer the panel is not modal', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2026-12-19')

    await table()
    await user.click(screen.getByRole('button', { name: 'Filteri' }))
    expect(panel()).not.toHaveAttribute('aria-modal')

    server.stop()
  }, SLOW)
})

describe('on a telephone', () => {
  it('every filter opens on a press and says what is chosen while shut, and the button at the foot only shuts', async () => {
    window.matchMedia = matchingMedia((query) => query === PHONE_PANEL)

    const server = serving(sample())
    const user = setupUser()
    renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2026-12-19')

    await table()
    await user.click(screen.getByRole('button', { name: 'Filteri' }))

    const viber = within(panel()).getByRole('button', { name: /^Viber/ })

    expect(viber).toHaveAttribute('aria-expanded', 'false')
    expect(within(panel()).queryByRole('checkbox', { name: 'da' })).toBeNull()
    await user.click(viber)
    await user.click(within(panel()).getByRole('checkbox', { name: 'da' }))
    await user.click(viber)
    expect(viber).toHaveTextContent('Viber da')

    /* „Poređaj po” is the only way to a sort on a telephone, and it is in the panel. */
    expect(within(panel()).getByRole('combobox', { name: 'Poređaj po' })).toBeVisible()
    await user.click(within(panel()).getByRole('button', { name: 'Prikaži 6 takmičara' }))
    expect(screen.queryByRole('dialog', { name: 'Filteri' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Filteri (1)' })).toHaveFocus()

    server.stop()
  }, SLOW)
})
