import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { ClockProvider } from '../../clock/ClockProvider'
import { I18nProvider } from '../../i18n/I18nProvider'
import { RoleProvider } from '../../roles/RoleProvider'
import { SessionProvider } from '../../session/SessionProvider'
import { Roster as RosterScreen } from './Roster'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearResourceCache } from '../../data/client'
import type { Roster, RosterRow } from '../../data/types'
import { must } from '../../test/at'
import { moderatorWith, renderAt } from '../../test/render'
import { answeredWith, did, refused, serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { forgetTheRosterChoice } from '../../session/theRosterChoiceOfTheReader'
import { setupUser } from '../../test/user'
import served from '../../test/mock/roster.json'

/**
 * THE SCREEN „TAKMIČARI”, PHASE 1 (owner, 19.12.2026, PDL „Ekran „Takmičari” u administraciji”): what it opens on,
 * what each filter shows and counts, the columns and the lines of a row, and every action through the route it
 * calls. The served sample (`test/mock/roster.json`) is the superadmin's answer: ten people, five of them with a
 * task, one of each kind.
 */

const ADDRESS = '/sr/administracija/takmicari'

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

/** The served sample, with the rows a case changes. */
function sample(change: (rows: RosterRow[]) => RosterRow[] = (rows) => rows, seasonOnSale = 2027): Roster {
  const rows: RosterRow[] = JSON.parse(JSON.stringify(served.competitors))

  return { seasonOnSale, competitors: change(rows) }
}

/** A server that answers the list with `roster` and every write with what `write` says. */
function serving(
  roster: Roster,
  write: (path: string, init: RequestInit | undefined) => Response | Promise<Response> | null = () => null,
  frozen: { season: number }[] = [{ season: 2027 }],
  lines: unknown[] = [],
) {
  clearResourceCache()

  return serverThat((path, init) => {
    if ((init?.method ?? 'GET') !== 'GET') {
      return write(path, init)
    }

    if (path === '/api/frozen-seasons') {
      return json(frozen)
    }

    if (path === '/api/statements/lines') {
      return json(lines)
    }

    return path === '/api/roster' ? json(roster) : null
  })
}

async function table(): Promise<HTMLElement> {
  return screen.findByRole('table', { name: 'Takmičari (administracija)' })
}

function rowOf(name: string): HTMLElement {
  return must(screen.getByRole('link', { name }).closest('tr'), `the row of ${name}`)
}

function namesIn(of: HTMLElement): string[] {
  return within(of)
    .getAllByRole('row')
    .slice(1)
    .map((one) => within(one).getAllByRole('link')[0]?.textContent ?? '')
}

function bodyOf(init: RequestInit | undefined): unknown {
  return JSON.parse(String(init?.body ?? 'null'))
}

/** „Deaktiviraj” with a reason, and a note where one is given (owner, 19.12.2026, the four reasons). */
async function deactivate(user: ReturnType<typeof setupUser>, sheet: HTMLElement, reason: RegExp, note?: string) {
  await user.click(within(sheet).getByRole('radio', { name: reason }))

  if (note !== undefined) {
    await user.type(within(sheet).getByRole('textbox'), note)
  }

  await user.click(within(sheet).getByRole('button', { name: 'Deaktiviraj' }))
}

/* The choice is kept for the visit, so each case starts from a visit nobody has chosen in. */
beforeEach(forgetTheRosterChoice)

/** The bubble of the screen, found as a status that carries its class, and a failure that says so when it is not there. */
function theBubble(): HTMLElement {
  const found = screen.getAllByRole('status').find((one) => one.classList.contains('toast'))

  if (found === undefined) {
    throw new Error('the bubble is not in the document')
  }

  return found
}

describe('the screen „Takmičari”', () => {
  it('opens on „Zahteva akciju” while the work list holds anybody, with the counts of people', async () => {
    const server = serving(sample())
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    const drawn = await table()

    expect(screen.getByRole('button', { name: 'Zahteva akciju 5' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Svi takmičari 10' })).toHaveAttribute('aria-pressed', 'false')
    /* The most pressing first: the payment, then the profile (the bio before the photo, older), then the
       registration whose link ran out, then the reminder, which is drawn and counted since phase 4 (owner, 19.12.2026:
       „Vrsta „Podsetnici” se ne prikazuje do faze 4”). */
    expect(namesIn(drawn)).toEqual(['Milica Tasić', 'Jovana Radić', 'Ana Kovač', 'Nikola Jovanović', 'Sara Nikolić'])
    expect(
      within(screen.getByRole('group', { name: 'Vrste radne liste' }))
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Uplate 1', 'Biografije 1', 'Fotografije 1', 'Nepotvrđene 1', 'Podsetnici 1'])
    await waitFor(() => expect(document.title).toContain('Takmičari (administracija)'))

    server.stop()
  }, SLOW)

  it('opens on „Svi takmičari” when nobody needs anything, and keeps what was chosen in the address', async () => {
    const server = serving(sample((rows) => rows.map((one) => ({ ...one, tasks: [] }))))
    const user = setupUser()
    const first = renderAt(ADDRESS, 'superadmin')

    const drawn = await table()

    expect(screen.getByRole('button', { name: 'Svi takmičari 10' })).toHaveAttribute('aria-pressed', 'true')
    /* By the member number, and the registrations with none at the end, the newest first. */
    expect(namesIn(drawn)).toEqual([
      'Stevan Ilić',
      'Dragan Pavlović',
      'Marko Petrović',
      'Jovana Radić',
      'Petar Lazić',
      'Ana Kovač',
      'Ivana Đorđević-Vukmirović',
      'Milica Tasić',
      'Nikola Jovanović',
      'Sara Nikolić',
    ])

    await user.click(screen.getByRole('button', { name: 'Zahteva akciju 0' }))
    expect(screen.getByText('Nijedan takmičar ne zahteva akciju.')).toBeVisible()
    expect(first.router.state.location.search).toBe('?prikaz=akcija')
    first.unmount()

    /* A refresh is the same address drawn again, and the choice is there. */
    renderAt(`${ADDRESS}?prikaz=akcija`, 'superadmin')
    await screen.findByText('Nijedan takmičar ne zahteva akciju.')
    expect(screen.getByRole('button', { name: 'Zahteva akciju 0' })).toHaveAttribute('aria-pressed', 'true')

    server.stop()
  }, SLOW)

  it('keeps the kinds chosen in the address too, and leaves them there when the reader goes and comes back', async () => {
    const server = serving(sample())
    const user = setupUser()
    const opened = renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    const drawn = await table()
    const kinds = screen.getByRole('group', { name: 'Vrste radne liste' })

    await user.click(within(kinds).getByRole('button', { name: 'Biografije 1' }))

    expect(opened.router.state.location.search).toBe('?prikaz=akcija&vrsta=payment%2Cphoto%2Cunconfirmed%2Creminder')
    expect(namesIn(drawn)).toEqual(['Milica Tasić', 'Ana Kovač', 'Nikola Jovanović', 'Sara Nikolić'])

    /* Switching on every kind again leaves the address plain, and the choice of the filter in it. */
    await user.click(within(kinds).getByRole('button', { name: 'Biografije 1' }))
    expect(opened.router.state.location.search).toBe('?prikaz=akcija')
    await user.click(within(kinds).getByRole('button', { name: 'Uplate 1' }))

    /* Away to another screen and back with the button Back: the entry the reader stood on carries the choice, as
       a choice is written over the entry and is not a step of its own. */
    await act(async () => {
      await opened.router.navigate('/sr')
    })
    await act(async () => {
      await opened.router.navigate(-1)
    })

    await table()
    expect(opened.router.state.location.search).toBe('?prikaz=akcija&vrsta=bio%2Cphoto%2Cunconfirmed%2Creminder')
    expect(screen.getByRole('button', { name: 'Uplate 1' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Biografije 1' })).toHaveAttribute('aria-pressed', 'true')

    server.stop()
  }, SLOW)

  it('keeps nothing of the choice in the browser, which the policy of privacy would have to name', async () => {
    const server = serving(sample())
    const user = setupUser()
    const writing = vi.spyOn(Storage.prototype, 'setItem')

    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')
    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(screen.getByRole('button', { name: 'Zahteva akciju 5' }))
    await user.click(within(screen.getByRole('group', { name: 'Vrste radne liste' })).getByRole('button', { name: 'Uplate 1' }))

    expect(writing).not.toHaveBeenCalled()
    expect(window.sessionStorage).toHaveLength(0)
    expect(window.localStorage).toHaveLength(0)

    writing.mockRestore()
    server.stop()
  }, SLOW)

  it('opens a return through the menu on what was chosen, the kinds included', async () => {
    const server = serving(sample())
    const user = setupUser()
    const first = renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(screen.getByRole('button', { name: 'Zahteva akciju 5' }))
    await user.click(within(screen.getByRole('group', { name: 'Vrste radne liste' })).getByRole('button', { name: 'Uplate 1' }))
    first.unmount()

    /* The address of the menu says nothing, and the screen reads what was left. */
    const again = renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    await table()
    expect(screen.getByRole('button', { name: 'Zahteva akciju 5' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Uplate 1' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Biografije 1' })).toHaveAttribute('aria-pressed', 'true')
    expect(again.router.state.location.search).toBe('')

    server.stop()
  }, SLOW)

  it('lets the address win over what was chosen, and keeps what the address says', async () => {
    const server = serving(sample())
    const first = renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2026-12-19')

    await table()
    expect(screen.getByRole('button', { name: 'Svi takmičari 10' })).toHaveAttribute('aria-pressed', 'true')
    first.unmount()

    /* The address says the other thing: it wins, whatever is kept. */
    const second = renderAt(`${ADDRESS}?prikaz=akcija`, 'superadmin', null, undefined, '2026-12-19')

    await table()
    expect(screen.getByRole('button', { name: 'Zahteva akciju 5' })).toHaveAttribute('aria-pressed', 'true')
    second.unmount()

    /* And what it said is what the next return finds. */
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')
    await table()
    expect(screen.getByRole('button', { name: 'Zahteva akciju 5' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Svi takmičari 10' })).toHaveAttribute('aria-pressed', 'false')

    server.stop()
  }, SLOW)

  it('shows only the rows of the kinds chosen, and only the rows the search finds', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const drawn = await table()
    const kinds = screen.getByRole('group', { name: 'Vrste radne liste' })

    for (const off of ['Biografije 1', 'Fotografije 1', 'Nepotvrđene 1', 'Podsetnici 1']) {
      await user.click(within(kinds).getByRole('button', { name: off }))
    }

    expect(namesIn(drawn)).toEqual(['Milica Tasić'])

    await user.click(within(kinds).getByRole('button', { name: 'Uplate 1' }))
    expect(screen.getByText('Nijedan takmičar ne zahteva akciju.')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.type(screen.getByRole('searchbox', { name: 'Ime, prezime ili članski broj' }), '00004')

    expect(namesIn(await table())).toEqual(['Ivana Đorđević-Vukmirović'])

    await user.type(screen.getByRole('searchbox', { name: 'Ime, prezime ili članski broj' }), '9')
    expect(screen.getByText('Nijedan takmičar ne odgovara pretrazi.')).toBeVisible()

    server.stop()
  }, SLOW)

  /* „ČLAN SA NEPOTVRĐENOM ADRESOM E-POŠTE I DALJE POKAZUJE BROJ I KATEGORIJU U KOLONI TAKMIČAR („000013 · M 40-54”);
     „Nova potvrda maila” stands in the column Akcije and the age in the second line of „Datum prijave” (owner,
     20.12.2026). A member with a number whose address is not confirmed, beside a member with a number whose address is:
     both carry their number and category, and only his says the address waits. */
  it('draws the number and the category of a member whose address is not confirmed', async () => {
    const server = serving(
      sample((rows) =>
        rows.map((one) =>
          one.memberNumber === '000019' ? { ...one, emailConfirmed: false, invitation: 'passwordSet' as const } : one,
        ),
      ),
    )
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    await table()

    const jovana = rowOf('Jovana Radić')

    expect(within(jovana).getByText('000019 · Ž 25-39')).toBeVisible()
    expect(within(jovana).getByText(/^Nepotvrđena · \d+ d\.$/)).toBeVisible()
    expect(within(rowOf('Milica Tasić')).queryByText(/^Nepotvrđena/)).toBeNull()

    server.stop()
  }, SLOW)

  it('draws the eight columns of two lines, each datum where the decisions put it', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    const drawn = await table()

    expect(within(drawn).getAllByRole('columnheader').map((one) => one.firstChild?.textContent)).toEqual([
      'Takmičar',
      'Datum prijave',
      'Lokacija',
      'Telefon',
      'Članstvo',
      'Preporuke',
      'Profil',
      'Akcije',
    ])

    const jovana = rowOf('Jovana Radić')

    expect(within(jovana).getByText('000019 · Ž 25-39')).toBeVisible()
    expect(within(jovana).getByText('23.10.2026.')).toBeVisible()
    expect(within(jovana).getByText('Srbija')).toBeVisible()
    /* The telephone tidied for the eye, and written as he wrote it in the box the pointer opens. */
    expect(within(jovana).getByText('+381631112233')).toHaveAttribute('title', '063 111 2233')
    /* „Odobri biografiju” opens the window of moderation over the table (phase 2), not the old screen. */
    expect(within(jovana).getByRole('button', { name: 'Odobri biografiju' })).toBeVisible()
    expect(within(jovana).queryByRole('link', { name: 'Odobri biografiju' })).toBeNull()
    expect(within(jovana).getByRole('link', { name: 'Fotografija' })).toHaveAttribute('href', '/sr/takmicar/000019/podaci')
    expect(within(jovana).getByText('4.200 RSD')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))

    const stevan = rowOf('Stevan Ilić')

    expect(within(stevan).getByText('Oslobođen')).toBeVisible()
    expect(within(stevan).getByRole('link', { name: 'Dodaj biografiju' })).toBeVisible()
    expect(within(stevan).getByText('1 preporuka')).toBeVisible()
    expect(within(rowOf('Marko Petrović')).getByText('4 preporuke')).toBeVisible()
    expect(within(rowOf('Marko Petrović')).getByText('Balans')).toBeVisible()
    /* A SEASON NOT HELD SAYS WHY (the draft v3): a payment reversed is „Stornirano”, a withdrawal „Odustao”, and a
       season simply not paid what he is expected to send, in his money. */
    expect(within(rowOf('Dragan Pavlović')).getByText('Odustao')).toBeVisible()
    expect(within(rowOf('Ana Kovač')).getByText('Stornirano')).toBeVisible()
    expect(within(rowOf('Sara Nikolić')).getByText('4.800 RSD')).toBeVisible()

    const nikola = rowOf('Nikola Jovanović')

    expect(within(nikola).getByText('Nepotvrđena · 14 d.')).toBeVisible()
    expect(within(nikola).getByText('Bez telefona')).toBeInTheDocument()
    expect(within(nikola).getByRole('checkbox', { name: 'Viber, Nikola Jovanović' })).toBeDisabled()
    /* The category of a registration that has not confirmed its address is drawn as every other's (owner,
       19.12.2026, „Član sa nepotvrđenom adresom e-pošte i dalje pokazuje broj i kategoriju u koloni Takmičar”). */
    expect(within(nikola).getByText('M 25-39')).toBeVisible()
    expect(within(nikola).getByRole('link', { name: 'Nikola Jovanović' })).toHaveAttribute(
      'href',
      '/sr/administracija/podaci-clana/109',
    )

    /* A row with a task carries the line at its start; a row with none does not. */
    expect(rowOf('Milica Tasić')).toHaveClass('two-lines__row--attention')
    expect(stevan).not.toHaveClass('two-lines__row--attention')
    /* And a reminder carries the line since phase 4 (owner, 19.12.2026). */
    expect(rowOf('Sara Nikolić')).toHaveClass('two-lines__row--attention')

    server.stop()
  }, SLOW)

  it('shows the season chosen in the column Članstvo, the season on sale to begin with', async () => {
    const server = serving(
      sample(
        (rows) =>
          rows.map((one) => ({
            ...one,
            categories: [...one.categories, { season: 2028, ageBand: '55+', beginner: false }],
          })),
        2028,
      ),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))

    const season = screen.getByRole('combobox', { name: 'Sezona' })

    expect(season).toHaveValue('2028')
    expect(within(rowOf('Petar Lazić')).getByRole('checkbox', { name: 'Članstvo 2028, Petar Lazić' })).not.toBeChecked()
    expect(within(rowOf('Petar Lazić')).getByText('000027 · M 55+')).toBeVisible()

    await user.selectOptions(season, '2027')

    expect(within(rowOf('Petar Lazić')).getByRole('checkbox', { name: 'Članstvo 2027, Petar Lazić' })).toBeChecked()
    expect(within(rowOf('Petar Lazić')).getByText('000027 · M 40-54')).toBeVisible()

    server.stop()
  }, SLOW)
})

describe('the actions of a row, through the routes of today', () => {
  it('confirms a payment off its line: the amount that arrived is written in and the booking names the line', async () => {
    const server = serving(sample(), (path) => (path === '/api/payments' ? did() : null))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(within(rowOf('Milica Tasić')).getByRole('button', { name: 'Potvrdi uplatu' }))

    const sheet = await screen.findByRole('dialog', { name: 'Aktiviranje članstva, 2027' })

    expect(within(sheet).getByRole('textbox', { name: 'Uplaćeno (RSD)' })).toHaveValue('4800')

    await user.click(within(sheet).getByRole('button', { name: 'Aktiviraj' }))

    await screen.findByText('Uplata je upisana.')
    const sent = must(
      server.asked.find((one) => one.path === '/api/payments' && one.init?.method === 'POST'),
      'the booking',
    )

    expect(bodyOf(sent.init)).toMatchObject({ competitorId: 108, received: 4800, statementLine: 7 })

    server.stop()
  }, SLOW)

  it('deactivates a season with a reason and a note, asks a reason first, and says a refusal beside the sheet', async () => {
    let answer: Response = refused('theSeasonIsNotOffered', 409)
    const server = serving(sample(), (path) => (path === '/api/members/000027/membership' ? answer : null))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(within(rowOf('Petar Lazić')).getByRole('checkbox', { name: 'Članstvo 2027, Petar Lazić' }))

    const sheet = await screen.findByRole('dialog', { name: 'Deaktiviranje članstva, 2027' })

    /* The four reasons of a payment, each with what it does to the money (the draft v3). */
    expect(within(sheet).getAllByRole('radio').map((one) => one.closest('label')?.textContent)).toEqual([
      'Stornirana uplatauplata ostaje, označena stornirana',
      'Greška u evidencijiUplata i članstvo za 2027. se poništavaju, kao da ih nije bilo.',
      'Odustajanjeuplata ostaje, bez povraćaja',
      'Drugi razlogobavezno obrazloženje',
    ])

    /* NO REASON IS CHOSEN AHEAD, and a press without one sends nothing. */
    await user.click(within(sheet).getByRole('button', { name: 'Deaktiviraj' }))
    expect(within(sheet).getByText('Izaberi razlog.')).toBeVisible()
    expect(server.asked.filter((one) => one.path === '/api/members/000027/membership')).toEqual([])

    await deactivate(user, sheet, /^Odustajanje/, 'preselio se')
    /* The refusal in the words of the request that met it, beside the question, and the sheet stays. */
    expect(await within(sheet).findByText('Ova sezona se sada ne može menjati.')).toBeVisible()
    /* THE WINDOW IS NOT THE BUBBLE: a refusal beside the question stays the alert it was. */
    expect(within(sheet).getByRole('alert')).toHaveTextContent('Ova sezona se sada ne može menjati.')

    answer = did()
    await user.click(within(sheet).getByRole('button', { name: 'Deaktiviraj' }))
    await screen.findByText('Članstvo je deaktivirano.')

    const sent = server.asked.filter((one) => one.path === '/api/members/000027/membership')

    expect(sent.map((one) => one.init?.method)).toEqual(['DELETE', 'DELETE'])
    expect(bodyOf(sent[1]?.init)).toEqual({ basis: 'payment', season: 2027, reason: 'withdrawal', note: 'preselio se' })

    server.stop()
  }, SLOW)

  /* „ČLAN AKTIVIRAN IZ BALANSA IMA SAMO DVA RAZLOGA DEAKTIVIRANJA, „STORNIRANA UPLATA” I „GREŠKA U EVIDENCIJI”, I OBA
     VRAĆAJU BALANS” and „Uz „Drugi razlog” administrator pri deaktiviranju bira i da li se uplata poništava” (owner,
     19.12.2026). The balance of Marko Petrović is offered its two reasons, each saying the balance comes back; the payment
     of Petar Lazić asks, for „Drugi razlog”, whether the payment goes, chosen ahead neither way, and sends the choice,
     each way once: „Ne” meets a refusal and the sheet stays, then „Da” goes through. */
  it('offers a balance its two reasons and asks of „Drugi razlog” of a payment whether the payment goes', async () => {
    let answer: Response = refused('theSeasonIsNotOffered', 409)
    const server = serving(sample(), (path) => (path === '/api/members/000027/membership' ? answer : null))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(within(rowOf('Marko Petrović')).getByRole('checkbox', { name: 'Članstvo 2027, Marko Petrović' }))

    const onTheBalance = await screen.findByRole('dialog', { name: 'Deaktiviranje članstva, 2027' })

    expect(within(onTheBalance).getAllByRole('radio').map((one) => one.closest('label')?.textContent)).toEqual([
      'Stornirana uplatabalans se vraća',
      'Greška u evidencijibalans se vraća',
    ])
    await user.click(within(onTheBalance).getByRole('button', { name: 'Odustani' }))

    await user.click(within(rowOf('Petar Lazić')).getByRole('checkbox', { name: 'Članstvo 2027, Petar Lazić' }))

    const sheet = await screen.findByRole('dialog', { name: 'Deaktiviranje članstva, 2027' })

    expect(within(sheet).queryByRole('group', { name: 'Da li se uplata poništava?' })).toBeNull()

    await user.click(within(sheet).getByRole('radio', { name: /^Drugi razlog/ }))
    await user.type(within(sheet).getByRole('textbox'), 'vraceno uplatiocu')

    const asked = within(sheet).getByRole('group', { name: 'Da li se uplata poništava?' })

    expect(within(asked).getAllByRole('radio').map((one) => [one.closest('label')?.textContent, one instanceof HTMLInputElement && one.checked])).toEqual([
      ['Da, poništava se', false],
      ['Ne, uplata ostaje', false],
    ])

    await user.click(within(sheet).getByRole('button', { name: 'Deaktiviraj' }))
    expect(within(sheet).getByText('Izaberi da li se uplata poništava.')).toBeVisible()
    expect(server.asked.filter((one) => one.path === '/api/members/000027/membership')).toEqual([])

    await user.click(within(asked).getByRole('radio', { name: 'Ne, uplata ostaje' }))
    await user.click(within(sheet).getByRole('button', { name: 'Deaktiviraj' }))
    expect(await within(sheet).findByText('Ova sezona se sada ne može menjati.')).toBeVisible()

    answer = did()
    await user.click(within(asked).getByRole('radio', { name: 'Da, poništava se' }))
    await user.click(within(sheet).getByRole('button', { name: 'Deaktiviraj' }))
    await screen.findByText('Članstvo je deaktivirano.')

    const sent = server.asked.filter((one) => one.path === '/api/members/000027/membership')

    expect(sent.map((one) => bodyOf(one.init))).toEqual([
      { basis: 'payment', season: 2027, reason: 'other', note: 'vraceno uplatiocu', undoesThePayment: false },
      { basis: 'payment', season: 2027, reason: 'other', note: 'vraceno uplatiocu', undoesThePayment: true },
    ])

    server.stop()
  }, SLOW)

  /* „STORNO PLAĆENE ČLANARINE STORNIRA SAMO IZNOS KNJIŽEN KAO ČLANARINA; VIŠAK KNJIŽEN U BALANS OSTAJE. PROZOR PRE POTVRDE
     POKAZUJE OBA IZNOSA” (owner, 20.12.2026). The amounts are the read's own (9000, 6000 and 3000 dinars), none of them
     on the row of Petar Lazić (4800, 4200 and a balance of 1200), so a window that said the row's figures would not pass.
     The sentence stands beside „Stornirana uplata” and nowhere else: „Greška u evidenciji” still takes the credit back.
     A season on a balance holds no payment and is not read. */
  it('says both amounts of a payment that credited a surplus once „Stornirana uplata” is chosen, and only then', async () => {
    let split: unknown = { season: 2027, basis: 'payment', received: 9000, asMembership: 6000, credit: 3000, currency: 'RSD', takenBack: 3000, takenBackCurrency: 'RSD', creditToday: 3000 }
    const answered: Response[] = []
    const server = serverThat((path, init) => {
      if ((init?.method ?? 'GET') !== 'GET') {
        return path === '/api/members/000027/membership' ? did() : null
      }

      if (path === '/api/members/000027/membership?season=2027') {
        answered.push(json(split))

        return answered.at(-1) ?? null
      }

      return path === '/api/frozen-seasons' ? json([{ season: 2027 }]) : path === '/api/roster' ? json(sample()) : null
    })
    clearResourceCache()
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(within(rowOf('Marko Petrović')).getByRole('checkbox', { name: 'Članstvo 2027, Marko Petrović' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Deaktiviranje članstva, 2027' })).getByRole('button', { name: 'Odustani' }))

    expect(server.asked.filter((one) => one.path.startsWith('/api/members/000012/membership'))).toEqual([])

    await user.click(within(rowOf('Petar Lazić')).getByRole('checkbox', { name: 'Članstvo 2027, Petar Lazić' }))

    const sheet = await screen.findByRole('dialog', { name: 'Deaktiviranje članstva, 2027' })
    const said =
      'Članstvo za 2027. se gasi. Od uplate od 9.000 RSD stornira se samo članarina od 6.000 RSD. Kredit od 3.000 RSD' +
      ' ostaje evidentiran. Trenutni balans se ne menja.'

    await waitFor(() => expect(server.asked.filter((one) => one.path === '/api/members/000027/membership?season=2027')).toHaveLength(1))
    expect(within(sheet).queryByText(said)).toBeNull()

    await user.click(within(sheet).getByRole('radio', { name: /^Stornirana uplata/ }))
    /* Half the clock of the case, so a sentence with other amounts fails on this line and not on the clock. */
    await waitFor(() => expect(within(sheet).getByText(said)).toBeVisible(), { timeout: SLOW / 2 })

    /* „GREŠKA U EVIDENCIJI” SAYS WHAT IT DOES WITH THE REAL AMOUNTS (owner, 20.12.2026): the payment and the season
       undone, and the credit taken off the balance, since this payment credited one. */
    expect(within(sheet).getByRole('radio', { name: /^Greška u evidenciji/ }).closest('label')?.textContent).toBe(
      'Greška u evidencijiUplata i članstvo za 2027. se poništavaju, kao da ih nije bilo. Kredit od 3.000 RSD se skida' +
        ' sa balansa.',
    )

    for (const other of [/^Greška u evidenciji/, /^Odustajanje/, /^Drugi razlog/]) {
      await user.click(within(sheet).getByRole('radio', { name: other }))
      expect(within(sheet).queryByText(said), String(other)).toBeNull()
    }

    /* „„DRUGI RAZLOG” UZ „DA, PONIŠTAVA SE”: VIŠAK OSTAJE, KAO KOD „STORNIRANE UPLATE”” (owner, 20.12.2026): the
       sentence stands once the payment is undone, and goes when it is left. */
    await user.click(within(sheet).getByRole('radio', { name: 'Da, poništava se' }))
    expect(within(sheet).getByText(said)).toBeVisible()
    await user.click(within(sheet).getByRole('radio', { name: 'Ne, uplata ostaje' }))
    expect(within(sheet).queryByText(said)).toBeNull()

    await user.click(within(sheet).getByRole('radio', { name: /^Stornirana uplata/ }))
    await user.click(within(sheet).getByRole('button', { name: 'Deaktiviraj' }))
    await screen.findByText('Članstvo je deaktivirano.')
    expect(bodyOf(server.asked.find((one) => one.init?.method === 'DELETE')?.init)).toEqual({
      basis: 'payment',
      season: 2027,
      reason: 'paymentReversed',
    })

    /* A PAYMENT THAT CREDITED NOTHING says nothing more than the reason does. */
    split = { season: 2027, basis: 'payment', received: 4800, asMembership: 4800, credit: 0, currency: 'RSD', takenBack: 0, takenBackCurrency: 'RSD', creditToday: 0 }
    await user.click(within(rowOf('Petar Lazić')).getByRole('checkbox', { name: 'Članstvo 2027, Petar Lazić' }))

    const again = await screen.findByRole('dialog', { name: 'Deaktiviranje članstva, 2027' })

    /* THE ANSWER IS READ AND EVERYTHING IT STARTED HAS RUN before the reason is chosen, so a window that had not yet
       heard of the payment (no sentence either) cannot stand in for one that heard of a payment with no credit. */
    await waitFor(() => expect(answered[1]?.bodyUsed).toBe(true))
    await act(async () => {
      await new Promise((done) => setTimeout(done, 0))
    })
    await user.click(within(again).getByRole('radio', { name: /^Stornirana uplata/ }))
    expect(within(again).queryByText(/Kredit od/)).toBeNull()
    expect(within(again).getByRole('radio', { name: /^Greška u evidenciji/ }).closest('label')?.textContent).toBe(
      'Greška u evidencijiUplata i članstvo za 2027. se poništavaju, kao da ih nije bilo.',
    )

    server.stop()
  }, SLOW)

  it('activates the season on sale through the route of the payments, and grants a past season an exemption', async () => {
    const server = serving(
      sample(
        (rows) =>
          rows.map((one) => ({
            ...one,
            categories: [...one.categories, { season: 2028, ageBand: '55+', beginner: false }],
          })),
        2028,
      ),
      (path) => (path === '/api/payments' || path === '/api/members/000030/membership' ? did() : null),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(within(rowOf('Stevan Ilić')).getByRole('checkbox', { name: 'Članstvo 2028, Stevan Ilić' }))

    const sheet = await screen.findByRole('dialog', { name: 'Aktiviranje članstva, 2028' })

    await user.type(within(sheet).getByRole('textbox', { name: 'Uplaćeno (RSD)' }), '4800')
    await user.click(within(sheet).getByRole('button', { name: 'Aktiviraj' }))
    await screen.findByText('Uplata je upisana.')
    expect(bodyOf(server.asked.find((one) => one.path === '/api/payments' && one.init?.method === 'POST')?.init)).toMatchObject({
      competitorId: 101,
      received: 4800,
    })

    await user.selectOptions(screen.getByRole('combobox', { name: 'Sezona' }), '2027')
    /* Ana Kovač's payment of 2027 was reversed: nothing stands to activate on, so a past season is an exemption and
       never the activation on a payment that was cancelled. */
    await user.click(within(rowOf('Ana Kovač')).getByRole('checkbox', { name: 'Članstvo 2027, Ana Kovač' }))
    expect(screen.queryByRole('dialog', { name: 'Aktiviranje članstva, 2027' })).toBeNull()
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Odobri oslobođenje od članarine za sezonu 2027?' })).getByRole(
        'button',
        { name: 'Da' },
      ),
    )
    await screen.findByText('Oslobođenje je upisano.')
    expect(bodyOf(server.asked.find((one) => one.path === '/api/members/000030/membership')?.init)).toEqual({
      basis: 'feeExempt',
      season: 2027,
    })

    server.stop()
  }, SLOW)

  it('opens the seasons of a member, and says why the past ones cannot be changed when the freeze cannot be read', async () => {
    clearResourceCache()
    const server = serverThat((path, init) => {
      if ((init?.method ?? 'GET') !== 'GET') {
        return null
      }

      if (path === '/api/frozen-seasons') {
        return answeredWith(500)
      }

      return path === '/api/roster' ? json(sample()) : null
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(within(rowOf('Petar Lazić')).getByRole('button', { name: 'Sve sezone' }))

    const sheet = await screen.findByRole('dialog', { name: 'Sve sezone: Petar Lazić' })

    expect(within(sheet).getByRole('checkbox', { name: '2027' })).toBeChecked()
    expect(within(sheet).getByRole('button', { name: 'Promeni osnov u oslobođenje' })).toBeVisible()
    expect(within(sheet).getByText('Prošle sezone se trenutno ne mogu menjati. Pokušaj ponovo za koji minut.')).toBeVisible()

    await user.click(within(sheet).getByRole('button', { name: 'Zatvori' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    server.stop()
  }, SLOW)

  it('sends a new invitation, deletes a registration, and ticks the wish for Viber, each through its route', async () => {
    const server = serving(sample(), (path) => {
      if (path === '/api/members/000041/invitation') {
        return json({ email: 'ivana@primer.rs' })
      }

      return path === '/api/members/unnumbered/109' || path === '/api/members/000019/data' ? did() : null
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))

    /* THE INVITATION OPENS ITS WINDOW FIRST, with the last sending, and tells the route what it showed (phase 4). */
    await user.click(
      within(rowOf('Ivana Đorđević-Vukmirović')).getByRole('button', { name: 'Pošalji pozivnicu, Ivana Đorđević-Vukmirović' }),
    )
    const invitation = await screen.findByRole('dialog', { name: 'Pošalji pozivnicu' })

    expect(within(invitation).getByText('10.12.2026. 10:30')).toBeVisible()
    await user.click(within(invitation).getByRole('button', { name: 'Pošalji' }))
    await screen.findByText(/Nova pozivnica je poslata na ivana@primer.rs/)
    expect(bodyOf(server.asked.find((one) => one.path === '/api/members/000041/invitation')?.init)).toEqual({
      seen: true,
      lastSent: 5,
    })

    await user.click(within(rowOf('Jovana Radić')).getByRole('checkbox', { name: 'Viber, Jovana Radić' }))
    await screen.findByText('Jovana Radić je označen za Viber zajednicu.')
    expect(bodyOf(server.asked.find((one) => one.path === '/api/members/000019/data')?.init)).toEqual({
      viberCommunity: true,
    })

    await user.click(within(rowOf('Nikola Jovanović')).getByRole('button', { name: 'Obriši prijavu, Nikola Jovanović' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Obriši prijavu?' })).getByRole('button', { name: 'Obriši' }))
    await screen.findByText('Prijava je obrisana.')
    expect(server.asked.find((one) => one.path === '/api/members/unnumbered/109')?.init?.method).toBe('DELETE')

    server.stop()
  }, SLOW)
})

describe('who is drawn the screen and its number', () => {
  it('gives the superadmin the item „Takmičari” with the number of people its work list holds', async () => {
    renderAt('/sr/administracija/lige', 'superadmin')

    /* Found by its shape and then asked its number, so a count that is wrong fails on the number and not by waiting. */
    const item = await screen.findByRole('link', { name: /^Takmičari, \d+ na čekanju$/ })

    expect(item).toHaveAccessibleName('Takmičari, 5 na čekanju')
    expect(item).toHaveAttribute('href', ADDRESS)
  }, SLOW)

  it('gives the item no number while nobody needs anything', async () => {
    const server = serving(sample((rows) => rows.map((one) => ({ ...one, tasks: [] }))))
    renderAt('/sr/administracija/lige', 'superadmin')

    /* The item is drawn with nothing beside its name: „broj se pokazuje samo od 1 naviše” (owner, 19.12.2026). The
       public list of competitors in the header is called „Takmičari” as well, so the item is told by its address. */
    await waitFor(() => expect(document.querySelector(`a[href="${ADDRESS}"]`)).not.toBeNull())
    /* Read once the list has arrived: the strip asks for it after it is drawn. */
    await waitFor(() => expect(server.asked.some((one) => one.path === '/api/roster')).toBe(true))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(document.querySelector(`a[href="${ADDRESS}"]`)).toHaveAccessibleName('Takmičari')

    server.stop()
  }, SLOW)

  it('draws a moderator no such item and never asks for the list, whatever his rights', async () => {
    clearResourceCache()
    const server = serverThat(() => null)
    renderAt(
      '/sr/administracija/lige',
      'moderator',
      null,
      moderatorWith(['entity:leagues', 'entity:members', 'queue:payments', 'queue:profiles']),
    )

    await screen.findByRole('navigation', { name: 'Odeljak Podaci' })

    expect(screen.getAllByRole('link', { name: /^Takmičari/ }).map((one) => one.getAttribute('href'))).not.toContain(
      ADDRESS,
    )
    expect(server.asked.some((one) => one.path.startsWith('/api/roster'))).toBe(false)

    server.stop()
  }, SLOW)
})

/** What the server serves a reader of these rights (`RosterApi.Rights`): every field his rights do not open is absent. */
function forRights(roster: Roster, rights: { members: boolean; payments: boolean; profiles: boolean }): Roster {
  const money = [
    'city',
    'country',
    'memberships',
    'payments',
    'changes',
    'currency',
    'expected',
    'price',
    'balance',
    'referrals',
  ] as const
  const members = ['phone', 'viber', 'invitation', 'emailConfirmed', 'mayBeDeleted'] as const
  const kinds = {
    payment: rights.payments || rights.members,
    bio: rights.profiles,
    photo: rights.profiles,
    unconfirmed: rights.members,
    reminder: rights.members,
  }

  return {
    seasonOnSale: roster.seasonOnSale,
    competitors: roster.competitors.map((one) => {
      const kept: Record<string, unknown> = { ...one, tasks: one.tasks.filter((task) => kinds[task.kind]) }

      for (const field of [...(rights.members || rights.payments ? [] : money), ...(rights.members ? [] : members)]) {
        delete kept[field]
      }

      if (!rights.members && !rights.profiles) {
        delete kept.bio
        delete kept.photo
      }

      if (!rights.profiles) {
        for (const what of ['bio', 'photo'] as const) {
          if (kept[what] === 'waiting') {
            kept[what] = 'approved'
          }
        }
      }

      return JSON.parse(JSON.stringify(kept))
    }),
  }
}

/** The screen as a moderator of these rights would be drawn it, on the day it opens to moderators: mounted by
 *  itself, since its address is the superadmin's alone in phase 1 (`needs.ts`). */
function drawnAs(rights: string[], roster: Roster) {
  const server = serving(roster)

  render(
    <ClockProvider simulatedDay="2026-12-19">
      <I18nProvider locale="sr">
        <RoleProvider initialRole="moderator" initialModerator={moderatorWith(rights)}>
          <SessionProvider initialMemberNumber={null}>
            <MemoryRouter>
              <RosterScreen />
            </MemoryRouter>
          </SessionProvider>
        </RoleProvider>
      </I18nProvider>
    </ClockProvider>,
  )

  return server
}

describe('the screen as each right draws it', () => {
  it('draws the moderator of the profiles his three columns and the kinds of his right alone', async () => {
    const server = drawnAs(['queue:profiles'], forRights(sample(), { members: false, payments: false, profiles: true }))

    const drawn = await table()

    expect(within(drawn).getAllByRole('columnheader').map((one) => one.firstChild?.textContent)).toEqual([
      'Takmičar',
      'Datum prijave',
      'Profil',
    ])
    expect(screen.getByRole('button', { name: 'Zahteva akciju 2' })).toHaveAttribute('aria-pressed', 'true')
    expect(
      within(screen.getByRole('group', { name: 'Vrste radne liste' }))
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Biografije 1', 'Fotografije 1'])
    expect(namesIn(drawn)).toEqual(['Jovana Radić', 'Ana Kovač'])
    expect(screen.queryByRole('button', { name: 'Import izvoda' })).toBeNull()

    await setupUser().click(screen.getByRole('button', { name: 'Svi takmičari 10' }))

    /* „Dodaj biografiju” is the members' (`PUT /api/members/{n}/bio`), so a profile with nothing in it offers him nothing. */
    expect(within(rowOf('Stevan Ilić')).queryByRole('link', { name: 'Dodaj biografiju' })).toBeNull()
    expect(within(rowOf('Stevan Ilić')).getByRole('link', { name: 'Fotografija' })).toBeVisible()

    server.stop()
  }, SLOW)

  /* „Članstvo i uplate menja svako ko ima pravo nad Članovima ili pravo nad Uplatama” (owner, 19.12.2026; review of
     PR 930, S1): the moderator of the members activates the season on sale and is given the task of the payment. */
  it('gives the moderator of the members the activation of the season on sale and the task of the payment', async () => {
    const server = drawnAs(['entity:members'], forRights(sample(), { members: true, payments: false, profiles: false }))

    await table()
    expect(
      within(screen.getByRole('group', { name: 'Vrste radne liste' }))
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Uplate 1', 'Nepotvrđene 1', 'Podsetnici 1'])
    await setupUser().click(screen.getByRole('button', { name: 'Svi takmičari 10' }))

    expect(within(rowOf('Milica Tasić')).getByRole('button', { name: 'Potvrdi uplatu' })).toBeVisible()
    expect(within(rowOf('Sara Nikolić')).getByRole('checkbox', { name: 'Članstvo 2027, Sara Nikolić' })).toBeEnabled()
    /* What is waiting is the profiles' to say: to him the bio of Jovana is the one approved. */
    expect(within(rowOf('Jovana Radić')).getByRole('link', { name: 'Biografija' })).toBeVisible()

    server.stop()
  }, SLOW)

  it('gives the moderator of the payments the activation and none of the columns of the members', async () => {
    const server = drawnAs(['queue:payments'], forRights(sample(), { members: false, payments: true, profiles: false }))

    const drawn = await table()

    expect(within(drawn).getAllByRole('columnheader').map((one) => one.firstChild?.textContent)).toEqual([
      'Takmičar',
      'Datum prijave',
      'Lokacija',
      'Članstvo',
      'Preporuke',
    ])
    expect(namesIn(drawn)).toEqual(['Milica Tasić'])
    expect(within(rowOf('Milica Tasić')).getByRole('button', { name: 'Potvrdi uplatu' })).toBeVisible()
    /* „Import izvoda” opens the window of a statement over the table (phase 3), no longer the old screen Uplate. */
    expect(screen.getByRole('button', { name: 'Import izvoda' })).toBeVisible()

    server.stop()
  }, SLOW)

  it('draws empty the cells of a row the server sent without them', async () => {
    const server = serving(
      sample((rows) =>
        rows.map((one) =>
          one.competitorId === 101
            ? {
                ...one,
                registeredOn: undefined,
                city: undefined,
                country: undefined,
                referrals: undefined,
                currency: undefined,
                memberships: [],
                invitation: 'noAccount' as const,
              }
            : one,
        ),
      ),
    )
    renderAt(ADDRESS, 'superadmin')

    await table()
    await setupUser().click(screen.getByRole('button', { name: 'Svi takmičari 10' }))

    const stevan = rowOf('Stevan Ilić')

    expect(within(stevan).getByRole('checkbox', { name: 'Članstvo 2027, Stevan Ilić' })).toBeDisabled()
    expect(within(stevan).queryByText(/preporuk/)).toBeNull()
    expect(within(stevan).queryByText(/RSD|EUR/)).toBeNull()
    expect(within(stevan).queryByText('Srbija')).toBeNull()
    expect(within(stevan).getAllByText('–').length).toBeGreaterThan(0)

    server.stop()
  }, SLOW)
})

describe('the windows and the actions, at their edges', () => {
  it('asks about the ground where nothing is typed and the balance covers the fee, and grants through the memberships', async () => {
    const server = serving(
      sample((rows) => rows.map((one) => (one.competitorId === 108 ? { ...one, balance: 4800, tasks: [] } : one))),
      (path) => (path === '/api/memberships' ? did() : null),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(within(rowOf('Milica Tasić')).getByRole('checkbox', { name: 'Članstvo 2027, Milica Tasić' }))

    let sheet = await screen.findByRole('dialog', { name: 'Aktiviranje članstva, 2027' })
    const field = within(sheet).getByRole('textbox', { name: 'Uplaćeno (RSD)' })

    /* An amount that cannot be read is said beside the field, and the press sends nothing. */
    await user.type(field, 'pet')
    expect(within(sheet).getByText('Iznos unesi samo ciframa, bez tačaka i zareza.')).toBeVisible()
    expect(field).toHaveAccessibleDescription('Iznos unesi samo ciframa, bez tačaka i zareza.')
    await user.click(within(sheet).getByRole('button', { name: 'Aktiviraj' }))
    expect(server.asked.some((one) => one.init?.method === 'POST')).toBe(false)
    expect(field).toHaveFocus()

    await user.clear(field)
    expect(field).not.toHaveAccessibleDescription()
    await user.click(within(sheet).getByRole('checkbox'))
    await user.click(within(sheet).getByRole('checkbox'))
    await user.click(within(sheet).getByRole('button', { name: 'Aktiviraj' }))

    sheet = await screen.findByRole('dialog')
    await user.click(within(sheet).getByRole('button', { name: 'Odustani' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Aktiviranje članstva, 2027' })).getByRole('button', { name: 'Aktiviraj' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Odobri oslobođenje od članarine' }))

    await screen.findByText('Uplata je upisana.')
    expect(bodyOf(server.asked.find((one) => one.path === '/api/memberships')?.init)).toEqual({
      competitorId: 108,
      ground: 'feeExempt',
    })

    server.stop()
  }, SLOW)

  it('sends one deactivation for two presses with nothing awaited between them', async () => {
    let settle: (answer: Response) => void = () => undefined
    const server = serving(sample(), (path) =>
      path === '/api/members/000027/membership'
        ? new Promise<Response>((resolve) => {
            settle = resolve
          })
        : null,
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(within(rowOf('Petar Lazić')).getByRole('checkbox', { name: 'Članstvo 2027, Petar Lazić' }))

    const sheet = await screen.findByRole('dialog')

    await user.click(within(sheet).getByRole('radio', { name: /^Greška u evidenciji/ }))

    const da = within(sheet).getByRole('button', { name: 'Deaktiviraj' })

    act(() => {
      da.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      da.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })

    await waitFor(() => expect(server.asked.some((one) => one.path === '/api/members/000027/membership')).toBe(true))
    settle(did())
    await screen.findByText('Članstvo je deaktivirano.')
    expect(server.asked.filter((one) => one.path === '/api/members/000027/membership')).toHaveLength(1)

    server.stop()
  }, SLOW)

  it('sends one invitation for two presses, says a refusal, and an address it was not told', async () => {
    let settle: (answer: Response) => void = () => undefined
    let answer: () => Response | Promise<Response> = () =>
      new Promise<Response>((resolve) => {
        settle = resolve
      })
    const server = serving(sample(), (path) => (path === '/api/members/000041/invitation' ? answer() : null))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))

    await user.click(
      within(rowOf('Ivana Đorđević-Vukmirović')).getByRole('button', { name: 'Pošalji pozivnicu, Ivana Đorđević-Vukmirović' }),
    )
    const window = await screen.findByRole('dialog', { name: 'Pošalji pozivnicu' })
    const invite = within(window).getByRole('button', { name: 'Pošalji' })

    act(() => {
      invite.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      invite.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await waitFor(() => expect(server.asked.some((one) => one.path === '/api/members/000041/invitation')).toBe(true))
    settle(refused('aNewerOneWent', 409))
    await waitFor(() => expect(server.asked.filter((one) => one.path === '/api/members/000041/invitation')).toHaveLength(1))
    /* THE REFUSAL STANDS IN THE WINDOW IT WAS SENT FROM (the plan: „Greška posle radnje: Rečenica stoji u prozoru iz
       kog je radnja poslata”), and the window stays. */
    expect(await within(window).findByText('U međuvremenu je ovo pismo već poslato. Zatvori prozor i otvori ga ponovo.'))
      .toBeVisible()

    answer = () => did()
    await user.click(within(window).getByRole('button', { name: 'Pošalji' }))
    await screen.findByText(/pozivnica je poslata/i)

    server.stop()
  }, SLOW)

  it('ticks off the wish for Viber, ticks it for somebody with no number, and says a refusal', async () => {
    let refusing = true
    const server = serving(sample(), (path) => {
      if (path === '/api/members/000027/data') {
        return refusing ? refused('theViberCommunityHoldsThePhone', 409) : did()
      }

      return path === '/api/members/unnumbered/110/data' ? did() : null
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))

    await user.click(within(rowOf('Petar Lazić')).getByRole('checkbox', { name: 'Viber, Petar Lazić' }))
    await waitFor(() =>
      expect(
      screen.getAllByRole('status').find((one) => one.textContent?.includes('Viber') === true),
    ).toHaveClass('toast'),
    )
    /* THE BUBBLE IS A POLITE STATUS AND THE REFUSAL IN IT IS NOT AN ALERT (owner, PDL, „Oblačić poruke ostaje „samo kako
       sam rekao””): an alert inside a status is announced as urgent, which is not „isto za uspeh i grešku”. */
    expect(within(theBubble()).queryByRole('alert')).toBeNull()
    /* THE REFUSAL IS A BUBBLE OVER THE SCREEN AND NOT A LINE IN IT (owner, 19.12.2026): it stands in a status of its
       own and nowhere in the table, so the table is where it was. */
    expect(within(screen.getByRole('table')).queryByText(/Viber zajednic/)).toBeNull()

    refusing = false
    await user.click(within(rowOf('Petar Lazić')).getByRole('checkbox', { name: 'Viber, Petar Lazić' }))
    await screen.findByText('Petar Lazić više nije označen za Viber zajednicu.')
    expect(bodyOf(server.asked.filter((one) => one.path === '/api/members/000027/data').at(-1)?.init)).toEqual({
      viberCommunity: false,
    })

    await user.click(within(rowOf('Sara Nikolić')).getByRole('checkbox', { name: 'Viber, Sara Nikolić' }))
    await waitFor(() => expect(server.asked.filter((one) => one.init?.method === 'PUT')).toHaveLength(3))
    expect(server.asked.filter((one) => one.init?.method === 'PUT').at(-1)?.path).toBe('/api/members/unnumbered/110/data')
    await screen.findByText('Sara Nikolić je označen za Viber zajednicu.')

    server.stop()
  }, SLOW)

  it('changes the basis to the exemption from „Sve sezone”, and cancels and grants a season there', async () => {
    const server = serving(
      sample(
        (rows) =>
          rows.map((one) =>
            one.competitorId === 105
              ? {
                  ...one,
                  memberships: [
                    { season: 2027, basis: 'payment' as const, ranked: false, paid: 4800, paidCurrency: 'RSD' },
                    { season: 2028, basis: 'payment' as const, ranked: true, paid: 4800, paidCurrency: 'RSD' },
                  ],
                }
              : one,
          ),
        2028,
      ),
      () => did(),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(within(rowOf('Petar Lazić')).getByRole('button', { name: 'Sve sezone' }))

    let sheet = await screen.findByRole('dialog', { name: 'Sve sezone: Petar Lazić' })

    expect(within(sheet).getByText(/bez prava rangiranja/)).toBeVisible()
    await user.click(within(sheet).getByRole('button', { name: 'Promeni osnov u oslobođenje' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Da' }))
    await screen.findByText('Osnov članstva je promenjen.')
    expect(server.asked.find((one) => one.path === '/api/members/000027/membership')?.init?.method).toBe('PUT')

    await user.click(within(rowOf('Petar Lazić')).getByRole('button', { name: 'Sve sezone' }))
    sheet = await screen.findByRole('dialog', { name: 'Sve sezone: Petar Lazić' })
    await user.click(within(sheet).getByRole('checkbox', { name: '2027' }))
    await deactivate(user, await screen.findByRole('dialog', { name: 'Deaktiviranje članstva, 2027' }), /^Greška u evidenciji/)
    await screen.findByText('Članstvo je deaktivirano.')

    await user.click(within(rowOf('Ana Kovač')).getByRole('button', { name: 'Sve sezone' }))
    sheet = await screen.findByRole('dialog', { name: 'Sve sezone: Ana Kovač' })
    await user.click(within(sheet).getByRole('checkbox', { name: '2027' }))
    expect(await screen.findByRole('dialog', { name: 'Odobri oslobođenje od članarine za sezonu 2027?' })).toBeVisible()

    server.stop()
  }, SLOW)

  it('switches off the box of a past season held while the freeze cannot be read, and draws a category it lacks empty', async () => {
    clearResourceCache()
    const roster = sample(
      (rows) =>
        rows.map((one) =>
          one.competitorId === 110
            ? one
            : { ...one, categories: [...one.categories, { season: 2028, ageBand: '55+', beginner: false }] },
        ),
      2028,
    )
    const server = serverThat((path, init) => {
      if ((init?.method ?? 'GET') !== 'GET') {
        return null
      }

      if (path === '/api/frozen-seasons') {
        return answeredWith(500)
      }

      return path === '/api/roster' ? json(roster) : null
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sezona' }), '2027')

    expect(within(rowOf('Petar Lazić')).getByRole('checkbox', { name: 'Članstvo 2027, Petar Lazić' })).toBeDisabled()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Sezona' }), '2028')
    expect(within(rowOf('Sara Nikolić')).queryByText(/Ž /)).toBeNull()

    server.stop()
  }, SLOW)
})

describe('phase 2: the four reasons, the reactivation, the history and the window of moderation', () => {
  /**
   * „PONOVNO AKTIVIRANJE POSLE ODUSTAJANJA KORISTI POSTOJEĆU UPLATU ISTE SEZONE KAO OSNOV, BEZ NOVE FINANSIJSKE
   * TRANSAKCIJE” (owner, 19.12.2026). Dragan Pavlović left 2027 and his payment of 2027 stands: the box asks to
   * activate him again on it, says which payment, and books nothing.
   */
  it('activates a season left again on the payment of that season, and books nothing', async () => {
    const server = serving(sample(), (path) => (path === '/api/members/000008/membership' ? did() : null))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(within(rowOf('Dragan Pavlović')).getByRole('checkbox', { name: 'Članstvo 2027, Dragan Pavlović' }))

    const sheet = await screen.findByRole('dialog', { name: 'Aktiviranje članstva, 2027' })

    expect(
      within(sheet).getByText('Postojeća uplata od 43 EUR iz 04.11.2026. ponovo postaje osnov članstva. Nova uplata se ne upisuje.'),
    ).toBeVisible()
    expect(within(sheet).queryByRole('textbox')).toBeNull()

    await user.click(within(sheet).getByRole('button', { name: 'Aktiviraj' }))
    await screen.findByText('Članstvo je ponovo aktivno.')

    expect(server.asked.filter((one) => one.init?.method === 'POST').map((one) => [one.path, bodyOf(one.init)])).toEqual([
      ['/api/members/000008/membership', { basis: 'payment', season: 2027 }],
    ])

    server.stop()
  }, SLOW)

  /**
   * THE PAYMENT OF ANOTHER SEASON IS NO GROUND: on a day 2028 is on sale, Dragan's payment of 2027 does not make his
   * season 2028 one to activate again, so the box of 2028 is the activation of a new payment.
   */
  it('activates a season with no payment of its own through the payments, whatever stands for another season', async () => {
    const server = serving(
      sample(
        (rows) =>
          rows.map((one) => ({ ...one, categories: [...one.categories, { season: 2028, ageBand: '25-39', beginner: false }] })),
        2028,
      ),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(within(rowOf('Dragan Pavlović')).getByRole('checkbox', { name: 'Članstvo 2028, Dragan Pavlović' }))

    const sheet = await screen.findByRole('dialog', { name: 'Aktiviranje članstva, 2028' })

    expect(within(sheet).getByRole('textbox', { name: 'Uplaćeno (EUR)' })).toBeVisible()
    expect(within(sheet).queryByText(/Postojeća uplata/)).toBeNull()

    server.stop()
  }, SLOW)

  /** „Cela istorija se vidi u „Sve sezone”” (owner, 19.12.2026): the payment reversed stays, and so does the act. */
  it('lists every payment of a season and every act on it in „Sve sezone”', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(within(rowOf('Petar Lazić')).getByRole('button', { name: 'Sve sezone' }))

    const sheet = await screen.findByRole('dialog', { name: 'Sve sezone: Petar Lazić' })

    expect(within(sheet).getByText('Uplata 4.200 RSD, 03.11.2026., Nikola Minić · stornirana, zapis ostaje')).toBeVisible()
    expect(within(sheet).getByText('Uplata 4.800 RSD, 12.11.2026., Nikola Minić')).toBeVisible()
    expect(within(sheet).getByText(/^Deaktivirano 10\.11\.2026\. \(Greška u evidenciji\), Nikola Minić/)).toBeVisible()
    expect(within(sheet).getByText(/Napomena: uplata drugog člana/)).toBeVisible()

    server.stop()
  }, SLOW)

  /* EVERY KIND OF ACT ON THE TRAIL SAYS ITSELF IN „SVE SEZONE” (V63, V121): a change of basis, a cancellation written
     before the reasons existed, a reactivation, and the withdrawal after it; and the box of the season left, on the
     payment that stands, opens the reactivation. Beside it a row served with neither list opens as well. */
  it('says every kind of act in „Sve sezone” and reactivates from there', async () => {
    const server = serving(
      sample((rows) =>
        rows.map((one) =>
          one.memberNumber === '000008'
            ? {
                ...one,
                changes: [
                  { season: 2027, action: 'basisChanged' as const, basisBefore: 'payment' as const, basisAfter: 'feeExempt' as const, decidedOn: '2026-11-01', decidedBy: 'Nikola Minić' },
                  { season: 2027, action: 'cancelled' as const, basisBefore: 'feeExempt' as const, decidedOn: '2026-11-02', decidedBy: 'Nikola Minić' },
                  { season: 2027, action: 'reactivated' as const, basisAfter: 'payment' as const, decidedOn: '2026-11-03', decidedBy: 'Nikola Minić' },
                  ...(one.changes ?? []),
                ],
              }
            : one.memberNumber === '000003'
              ? { ...one, payments: undefined, changes: undefined }
              : one,
        ),
      ),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(within(rowOf('Dragan Pavlović')).getByRole('button', { name: 'Sve sezone' }))

    const sheet = await screen.findByRole('dialog', { name: 'Sve sezone: Dragan Pavlović' })

    expect(within(sheet).getByText('Osnov promenjen 01.11.2026.: Uplata u Oslobođen, Nikola Minić')).toBeVisible()
    expect(within(sheet).getByText('Deaktivirano 02.11.2026. (bez navedenog razloga), Nikola Minić')).toBeVisible()
    expect(within(sheet).getByText('Ponovo aktivirano 03.11.2026. postojećom uplatom, Nikola Minić')).toBeVisible()
    expect(within(sheet).getByText(/^Deaktivirano 20\.11\.2026\. \(Odustajanje\)/)).toBeVisible()

    await user.click(within(sheet).getByRole('checkbox'))
    expect(await screen.findByRole('dialog', { name: 'Aktiviranje članstva, 2027' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Odustani' }))

    await user.click(within(rowOf('Stevan Ilić')).getByRole('button', { name: 'Sve sezone' }))

    const bare = await screen.findByRole('dialog', { name: 'Sve sezone: Stevan Ilić' })

    expect(within(bare).getByRole('checkbox')).toBeChecked()
    expect(within(bare).queryAllByRole('listitem').filter((one) => one.closest('.roster__history') !== null)).toEqual([])

    server.stop()
  }, SLOW)

  /** A season on an exemption is not offered „Stornirana uplata”, which names a payment. */
  it('offers each basis only the reasons it takes', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(within(rowOf('Stevan Ilić')).getByRole('checkbox', { name: 'Članstvo 2027, Stevan Ilić' }))

    const exempt = await screen.findByRole('dialog', { name: 'Deaktiviranje članstva, 2027' })

    expect(within(exempt).getAllByRole('radio').map((one) => one.getAttribute('value'))).toEqual([
      'recordingError',
      'withdrawal',
      'other',
    ])
    /* An exemption has no payment, so „Greška u evidenciji” undoes the membership alone (owner, 20.12.2026). */
    expect(within(exempt).getByRole('radio', { name: /^Greška u evidenciji/ }).closest('label')?.textContent).toBe(
      'Greška u evidencijiČlanstvo za 2027. se poništava, kao da ga nije bilo.',
    )
    await user.click(within(exempt).getByRole('button', { name: 'Odustani' }))

    await user.click(within(rowOf('Marko Petrović')).getByRole('checkbox', { name: 'Članstvo 2027, Marko Petrović' }))
    expect(
      within(await screen.findByRole('dialog', { name: 'Deaktiviranje članstva, 2027' }))
        .getAllByRole('radio')
        .map((one) => one.getAttribute('value')),
    ).toEqual(['paymentReversed', 'recordingError'])

    server.stop()
  }, SLOW)

  /**
   * THE WINDOW OF MODERATION (owner, 19.12.2026, phase 2): „Odobri biografiju” opens the queue of the profiles over
   * the table with this member's cards alone, and without „Odobri sve”. The member here is 000010, whose bio waits in
   * the queue beside 000011's.
   */
  it('opens the window of moderation with the cards of this member alone', async () => {
    const server = serving(
      sample((rows) => rows.map((one) => (one.competitorId === 104 ? { ...one, memberNumber: '000010' } : one))),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(within(rowOf('Jovana Radić')).getByRole('button', { name: 'Odobri biografiju' }))

    const sheet = await screen.findByRole('dialog', { name: 'Moderacija profila: Jovana Radić' })

    expect(await within(sheet).findByText(/Miloje Stanojlović/)).toBeVisible()
    expect(within(sheet).queryByText(/Vukašin Todorović/)).toBeNull()
    expect(within(sheet).queryByRole('button', { name: 'Odobri sve' })).toBeNull()

    await user.click(within(sheet).getByRole('button', { name: 'Zatvori' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    server.stop()
  }, SLOW)

  /* A decision moves the work list, and the reader may leave the window by another way than „Zatvori” (a link, the button
     Back), which is where the list was read again until now: so the decision itself drops it. The biography and the picture
     are each decided, both ways, and a refusal that says the screen is behind reads it again as well. */
  it.each([
    ['approves the biography', 'Odobri', /Miloje Stanojlović/, 200],
    ['hands the biography back', 'Odbij', /Miloje Stanojlović/, 200],
    ['is told the text has changed', 'Odobri', /Miloje Stanojlović/, 409],
  ])('reads the list again where the moderator %s, with the window still open', async (_, press, words, status) => {
    const server = serving(
      sample((rows) => rows.map((one) => (one.competitorId === 104 ? { ...one, memberNumber: '000010' } : one))),
      (path) =>
        path.startsWith('/api/verification/')
          ? Response.json(status === 200 ? {} : { reason: 'Tekst je promenjen, pogledaj ga ponovo.' }, { status })
          : null,
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(within(rowOf('Jovana Radić')).getByRole('button', { name: 'Odobri biografiju' }))

    const sheet = await screen.findByRole('dialog', { name: 'Moderacija profila: Jovana Radić' })

    await within(sheet).findByText(words)
    const reads = () => server.asked.filter((one) => one.path === '/api/roster').length
    const before = reads()

    await user.click(within(sheet).getByRole('button', { name: press }))

    if (press === 'Odbij') {
      await user.type(within(sheet).getByRole('textbox', { name: /Razlog/ }), 'Napiši o trčanju.')
      await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))
    }

    await waitFor(() => expect(reads()).toBeGreaterThan(before), { timeout: 5000 })
    expect(screen.getByRole('dialog', { name: 'Moderacija profila: Jovana Radić' })).toBeVisible()

    server.stop()
  }, SLOW)
})

/** A line of a statement as `GET /api/statements/lines` answers it, about Milica unless the case says otherwise. */
function aLineOfAStatement(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 7,
    dated: '2026-12-17',
    statement: 3,
    position: 1,
    payer: 'MILICA TASIC, SUBOTICA',
    payerAccount: null,
    amount: 4800,
    currency: 'RSD',
    paymentCode: '289',
    purpose: 'Clanarina 2027',
    reference: null,
    season: 2027,
    state: 'waiting',
    member: null,
    candidates: [{ competitorId: 108, memberNumber: null, firstName: 'Milica', lastName: 'Tasić', city: 'Subotica' }],
    waitsBecause: 'reliable',
    ...overrides,
  }
}

const PETAR = { competitorId: 105, memberNumber: '000027', firstName: 'Petar', lastName: 'Lazić', city: 'Beograd' }
const STEVAN = { competitorId: 101, memberNumber: '000003', firstName: 'Stevan', lastName: 'Ilić', city: 'Niš' }

describe('the window of a statement (owner, 19.12.2026 and 20.12.2026, phase 3)', () => {
  /* „POTVRDI SVE POUZDANE (N)” SENDS THE LINES THE SERVER CALLS RELIABLE AND NO OTHER: the line of two lines has the
     same expected amount and one man, so a screen that worked out „reliable” for itself would send it too. The four
     groups are counted off the server's words. */
  it('groups the lines by the server’s words and confirms only the reliable ones at once', async () => {
    const lines = [
      aLineOfAStatement(),
      aLineOfAStatement({ id: 8, payer: 'PETAR LAZIC', candidates: [PETAR], waitsBecause: 'twoLines' }),
      aLineOfAStatement({ id: 9, payer: 'KOMUNALNO', candidates: [], waitsBecause: 'nobodyNamed', amount: 1250 }),
      aLineOfAStatement({ id: 10, payer: 'STEVAN ILIC', candidates: [], member: STEVAN, state: 'alreadyRecorded', waitsBecause: null }),
    ]
    const server = serving(
      sample(),
      (path) => (path === '/api/statements/lines/confirm-reliable' ? json([{ line: 7, outcome: 'booked', reason: null }]) : null),
      undefined,
      lines,
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Import izvoda' }))

    const sheet = await screen.findByRole('dialog', { name: 'Import izvoda' })

    expect(await within(sheet).findByText('Pouzdano 1 · Ručna provera 1 · Verovatno nije članarina 1 · Već evidentirano 1')).toBeVisible()

    await user.click(within(sheet).getByRole('button', { name: 'Potvrdi sve pouzdane (1)' }))

    const sent = must(
      server.asked.find((one) => one.path === '/api/statements/lines/confirm-reliable'),
      'the group confirmation',
    )

    expect(bodyOf(sent.init)).toEqual({ lines: [7] })
    expect(await within(sheet).findByText('Proknjiženo: 1. Nije proknjiženo: 0.')).toBeVisible()

    server.stop()
  }, SLOW)

  /* „POTVRDI” ON A LINE FOR A PERSON OPENS THE WINDOW OF THE DECISION: the activation of the season on sale with the
     line's amount written in, and the booking names the line; on the line of an exempt man it is the credit to his
     balance (owner, 20.12.2026). A line naming nobody has „Potvrdi” greyed until „Ispravi” chose the man. */
  it('opens the decision for a person and the credit for an exempt man, and greys „Potvrdi” without a man', async () => {
    const lines = [
      aLineOfAStatement({ id: 8, payer: 'PETAR LAZIC', amount: 6000, candidates: [PETAR], waitsBecause: 'notTheExpectedAmount' }),
      aLineOfAStatement({ id: 10, payer: 'STEVAN ILIC', amount: 2400, candidates: [], member: STEVAN, state: 'alreadyRecorded', waitsBecause: null }),
      aLineOfAStatement({ id: 11, payer: 'NEKO', candidates: [], waitsBecause: 'nobodyNamed' }),
    ]
    const server = serving(
      sample((rows) => rows.map((one) => (one.competitorId === 105 ? { ...one, memberships: [] } : one))),
      (path) => (path === '/api/payments' ? json({ paymentId: 1 }) : path.endsWith('/to-the-balance') ? json({}) : null),
      undefined,
      lines,
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Import izvoda' }))

    const sheet = await screen.findByRole('dialog', { name: 'Import izvoda' })
    const items = await within(sheet).findAllByRole('listitem')
    const nobody = must(items.find((one) => one.textContent.includes('NEKO')), 'the line of nobody')

    expect(within(nobody).getByRole('button', { name: 'Potvrdi' })).toBeDisabled()

    await user.click(within(must(items.find((one) => one.textContent.includes('STEVAN')), 'Stevan')).getByRole('button', { name: 'Potvrdi' }))

    /* WHICHEVER WINDOW OPENED, asked by its name at once, so a wrong window fails on this line and not on the clock of
       the case (`btl/CLAUDE.md`, section 25). */
    const credit = await screen.findByRole('dialog', { name: /^(Ručna provera|Aktiviranje članstva)/ })

    expect(credit).toHaveAccessibleName('Ručna provera: Stevan Ilić')

    await user.click(within(credit).getByRole('button', { name: 'Potvrdi' }))
    await waitFor(() => expect(server.asked.some((one) => one.path === '/api/statements/lines/10/to-the-balance')).toBe(true))
    expect(bodyOf(server.asked.find((one) => one.path === '/api/statements/lines/10/to-the-balance')?.init)).toEqual({
      competitorId: 101,
    })

    const again = await screen.findByRole('dialog', { name: 'Import izvoda' })
    const petar = must((await within(again).findAllByRole('listitem')).find((one) => one.textContent.includes('PETAR')), 'Petar')

    await user.click(within(petar).getByRole('button', { name: 'Potvrdi' }))

    const decision = await screen.findByRole('dialog', { name: 'Aktiviranje članstva, 2027' })

    expect(within(decision).getByRole('textbox', { name: 'Uplaćeno (RSD)' })).toHaveValue('6000')
    expect(within(decision).queryByRole('button', { name: 'Odveži stavku' })).toBeNull()

    server.stop()
  }, SLOW)

  /* A LINE OF ANOTHER SEASON THAN THE ONE CHOSEN IS IN THE SECOND LINE OF THE COLUMN, WITH ITS YEAR („Uplata 2028”),
     and never „Potvrdi uplatu” in the first: the season of the task, not the season shown. */
  it('draws a payment of another season in the second line with its year', async () => {
    const server = serving(
      sample(
        (rows) =>
          rows.map((one) =>
            one.competitorId === 108 ? { ...one, tasks: [{ kind: 'payment', since: '2027-11-25', line: 7, amount: 4800, season: 2028 }] } : one,
          ),
        2028,
      ),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    expect(within(rowOf('Milica Tasić')).getByRole('button', { name: 'Potvrdi uplatu' })).toBeVisible()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Sezona' }), '2027')

    expect(within(rowOf('Milica Tasić')).queryByRole('button', { name: 'Potvrdi uplatu' })).toBeNull()
    expect(within(rowOf('Milica Tasić')).getByRole('button', { name: 'Uplata za 2028' })).toBeVisible()

    server.stop()
  }, SLOW)

  /* „ODVEŽI STAVKU” FROM THE PAIRED LINE OF HIS ROW, and „Obriši prijavu” dimmed while it waits, its window naming the
     payment (owner, 20.12.2026, R2 and R4). */
  it('unbinds the paired line from the row and dims the deletion a paired payment holds', async () => {
    const server = serving(
      sample((rows) =>
        rows.map((one) =>
          one.competitorId === 109
            ? {
                ...one,
                mayBeDeleted: false,
                aPaymentHoldsTheDeletion: true,
                tasks: [{ kind: 'payment', since: '2026-12-17', line: 12, amount: 4800, season: 2027 }],
              }
            : one,
        ),
      ),
      (path) => (path === '/api/statements/lines/12/unbind' ? did() : null),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    expect(within(rowOf('Nikola Jovanović')).queryByRole('button', { name: 'Obriši prijavu' })).toBeNull()

    await user.click(
      within(rowOf('Nikola Jovanović')).getByRole('button', {
        name: 'Obriši prijavu: Nikola Jovanović, nije dostupno dok uparena uplata čeka',
      }),
    )

    const held = await screen.findByRole('dialog', { name: 'Obriši prijavu: nije dostupno' })

    expect(within(held).getByText('Brisanje nije dostupno dok se uplata ne razreši ili ne odveže.')).toBeVisible()

    /* „Pregledaj uplatu” opens the window of a statement; „Odveži stavku” stands on the row's own „Potvrdi uplatu”. */
    await user.click(within(held).getByRole('button', { name: 'Pregledaj uplatu' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Import izvoda' })).getByRole('button', { name: 'Zatvori' }))
    await user.click(within(rowOf('Nikola Jovanović')).getByRole('button', { name: 'Potvrdi uplatu' }))

    const activation = await screen.findByRole('dialog', { name: 'Aktiviranje članstva, 2027' })

    await user.click(within(activation).getByRole('button', { name: 'Odveži stavku' }))
    await screen.findByText('Stavka je odvezana i vraćena u ručnu proveru.')
    expect(bodyOf(server.asked.find((one) => one.path === '/api/statements/lines/12/unbind')?.init)).toEqual({
      competitorId: 109,
    })

    server.stop()
  }, SLOW)
})

/**
 * THE WINDOW THAT OPENED, asked by its name at once: whichever window opened is found, and its name is the assertion,
 * so a wrong window fails on that line and not on the clock of the case (`btl/CLAUDE.md`, section 25).
 */
async function theWindowNamed(name: string): Promise<HTMLElement> {
  const sheet = await screen.findByRole('dialog')

  expect(sheet).toHaveAccessibleName(name)

  return sheet
}

describe('every way through the window of a statement (phase 3)', () => {
  function inTheWindow(lines: unknown[], write: (path: string, init: RequestInit | undefined) => Response | null) {
    return serving(sample(), write, undefined, lines)
  }

  async function theWindow(user: ReturnType<typeof setupUser>): Promise<HTMLElement> {
    await table()
    await user.click(screen.getByRole('button', { name: 'Import izvoda' }))

    return screen.findByRole('dialog', { name: 'Import izvoda' })
  }

  function lineOf(sheet: HTMLElement, payer: string): HTMLElement {
    return must(
      within(sheet)
        .getAllByRole('listitem')
        .find((one) => one.textContent.includes(payer)),
      payer,
    )
  }

  /* A statement taken in the window says what it holds and reads the lines again; an answer that is no statement says
     it could not be read; a picking called off sends nothing. */
  it('takes a statement and says what it holds, or that it could not read it', async () => {
    let taken: unknown = { number: 9, dated: '2026-12-18', lines: [aLineOfAStatement()] }
    const server = inTheWindow([], (path) => (path === '/api/statements' ? json(taken) : null))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindow(user)
    const pick = within(sheet).getByLabelText('Izaberi PDF izvoda')

    await user.upload(pick, new File(['%PDF-1.7'], 'izvod.pdf', { type: 'application/pdf' }))
    expect(
      await within(sheet).findByText(
        'Izvod broj 9 od 18.12.2026. je učitan. Ništa se ne knjiži samo od sebe. Uplate koje čekaju tvoju potvrdu: 1, a' +
          ' među njima je pouzdano uparenih: 1. Uplate koje su već bile evidentirane: 0.',
      ),
    ).toBeVisible()

    taken = { nothing: true }
    await user.upload(pick, new File(['%PDF-1.7'], 'izvod2.pdf', { type: 'application/pdf' }))
    expect(await within(sheet).findByText('Izvod je primljen. Osveži stranu da vidiš proknjižene stavke.')).toBeVisible()

    const sentBefore = server.asked.filter((one) => one.path === '/api/statements').length

    fireEvent.change(pick, { target: { files: [] } })
    expect(server.asked.filter((one) => one.path === '/api/statements')).toHaveLength(sentBefore)

    server.stop()
  }, SLOW)

  /* „Potvrdi” on a reliable line is the group of one; an answer that is no list of outcomes books nothing it can name;
     „Nije članarina” closes a line; a word the screen does not know is not said. Closed after a change, the list of
     competitors is read again. */
  it('confirms one reliable line, sets one aside, and reads the list again when it closes after a change', async () => {
    const server = inTheWindow(
      [aLineOfAStatement(), aLineOfAStatement({ id: 9, payer: 'NOVA RECENICA', candidates: [], waitsBecause: 'somethingNew' })],
      (path) => (path === '/api/statements/lines/confirm-reliable' ? json({}) : path.endsWith('/set-aside') ? did() : null),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindow(user)

    expect(lineOf(sheet, 'NOVA RECENICA').textContent).not.toContain('somethingNew')

    await user.click(within(lineOf(sheet, 'MILICA')).getByRole('button', { name: 'Potvrdi' }))
    expect(await within(sheet).findByText('Proknjiženo: 0. Nije proknjiženo: 0.')).toBeVisible()
    expect(bodyOf(server.asked.find((one) => one.path === '/api/statements/lines/confirm-reliable')?.init)).toEqual({
      lines: [7],
    })

    await user.click(within(lineOf(sheet, 'NOVA RECENICA')).getByRole('button', { name: 'Nije članarina' }))
    await waitFor(() => expect(server.asked.some((one) => one.path === '/api/statements/lines/9/set-aside')).toBe(true))

    const readBefore = server.asked.filter((one) => one.path === '/api/roster').length

    await user.click(within(sheet).getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => expect(server.asked.filter((one) => one.path === '/api/roster').length).toBeGreaterThan(readBefore))

    server.stop()
  }, SLOW)

  /* „ISPRAVI” CHOOSES THE MAN, and the decision opened from the window goes back to it: closed without a word, or
     booked, after which the list is read again. A man with no number is named so. A man the list does not hold opens
     nothing. Closed with nothing changed, the window goes and the list is not read again. */
  it('corrects the man of a line, decides for him, and goes back to the window', async () => {
    const server = inTheWindow(
      [
        aLineOfAStatement({ id: 11, payer: 'NEKO', candidates: [], waitsBecause: 'nobodyNamed' }),
        aLineOfAStatement({ id: 13, payer: 'DVA IMENJAKA', candidates: [PETAR, STEVAN], waitsBecause: 'noReference' }),
        aLineOfAStatement({ id: 12, payer: 'ISTORIJA', candidates: [{ ...PETAR, competitorId: 999 }], waitsBecause: 'noReference' }),
      ],
      (path) => (path === '/api/payments' ? json({ paymentId: 1 }) : null),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    let sheet = await theWindow(user)

    expect(lineOf(sheet, 'DVA IMENJAKA').textContent).toContain('Petar Lazić · 000027 · Beograd; Stevan Ilić · 000003 · Niš')
    expect(within(lineOf(sheet, 'DVA IMENJAKA')).getByRole('button', { name: 'Potvrdi' })).toBeDisabled()

    await user.click(within(lineOf(sheet, 'ISTORIJA')).getByRole('button', { name: 'Potvrdi' }))
    expect(screen.getByRole('dialog', { name: 'Import izvoda' })).toBeVisible()

    await user.click(within(lineOf(sheet, 'NEKO')).getByRole('button', { name: 'Ispravi' }))
    await user.click(within(lineOf(sheet, 'NEKO')).getByRole('button', { name: 'Ispravi' }))
    expect(within(lineOf(sheet, 'NEKO')).queryByRole('searchbox')).toBeNull()

    await user.click(within(lineOf(sheet, 'NEKO')).getByRole('button', { name: 'Ispravi' }))
    await user.type(within(lineOf(sheet, 'NEKO')).getByRole('searchbox'), 'Milica')
    expect(within(lineOf(sheet, 'NEKO')).getByRole('button', { name: 'Izaberi: Milica Tasić · bez broja · Subotica' })).toBeVisible()
    await user.clear(within(lineOf(sheet, 'NEKO')).getByRole('searchbox'))
    await user.type(within(lineOf(sheet, 'NEKO')).getByRole('searchbox'), 'Petar')
    await user.click(within(lineOf(sheet, 'NEKO')).getByRole('button', { name: 'Izaberi: Petar Lazić · 000027 · Beograd' }))

    let decision = await theWindowNamed('Aktiviranje članstva, 2027')

    expect(within(decision).queryByRole('button', { name: 'Odveži stavku' })).toBeNull()
    await user.click(within(decision).getByRole('button', { name: 'Odustani' }))

    sheet = await theWindowNamed('Import izvoda')
    await user.click(within(lineOf(sheet, 'NEKO')).getByRole('button', { name: 'Ispravi' }))
    await user.type(within(lineOf(sheet, 'NEKO')).getByRole('searchbox'), 'Petar')
    await user.click(within(lineOf(sheet, 'NEKO')).getByRole('button', { name: 'Izaberi: Petar Lazić · 000027 · Beograd' }))
    decision = await theWindowNamed('Aktiviranje članstva, 2027')
    await user.click(within(decision).getByRole('button', { name: 'Aktiviraj' }))
    await screen.findByText('Uplata je upisana.')
    expect(await theWindowNamed('Import izvoda')).toBeVisible()
    expect(
      bodyOf(server.asked.find((one) => one.path === '/api/payments' && one.init?.method === 'POST')?.init),
    ).toMatchObject({
      competitorId: 105,
      statementLine: 11,
    })

    const readBefore = server.asked.filter((one) => one.path === '/api/roster').length

    await user.click(within(screen.getByRole('dialog', { name: 'Import izvoda' })).getByRole('button', { name: 'Zatvori' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(server.asked.filter((one) => one.path === '/api/roster')).toHaveLength(readBefore)

    server.stop()
  }, SLOW)

  /* THE CREDIT CLOSED WITHOUT A WORD goes back to the window, and so does the credit given, with the list read again. */
  it('goes back to the window from the credit, given or not', async () => {
    const server = inTheWindow(
      [aLineOfAStatement({ id: 10, payer: 'STEVAN ILIC', amount: 2400, candidates: [], member: STEVAN, state: 'alreadyRecorded', waitsBecause: null })],
      (path) => (path.endsWith('/to-the-balance') ? json({}) : null),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindow(user)

    await user.click(within(lineOf(sheet, 'STEVAN')).getByRole('button', { name: 'Potvrdi' }))
    await user.click(within(await theWindowNamed('Ručna provera: Stevan Ilić')).getByRole('button', { name: 'Odustani' }))

    const again = await theWindowNamed('Import izvoda')

    await user.click(within(lineOf(again, 'STEVAN')).getByRole('button', { name: 'Potvrdi' }))
    await user.click(within(await theWindowNamed('Ručna provera: Stevan Ilić')).getByRole('button', { name: 'Potvrdi' }))
    await screen.findByText('Iznos je upisan u balans.')
    expect(await theWindowNamed('Import izvoda')).toBeVisible()

    server.stop()
  }, SLOW)

  /* A LINE TAKEN FOR THE SEASON SHOWN BUT NOT ON SALE: the window says which season the confirmation buys (owner,
     20.12.2026, phase 3 (d)). Two lines of other seasons are „Uplate (2)”, which opens the window of a statement; one,
     on a man with a number, stands beside „Sve sezone” and opens his activation. The box of the season opens the
     activation with no line, and so with no „Odveži stavku”. */
  it('says the season a confirmation buys, draws the payments of other seasons, and offers no unbinding without a line', async () => {
    const server = serving(
      sample(
        (rows) =>
          rows.map((one) =>
            one.competitorId === 108
              ? {
                  ...one,
                  tasks: [
                    { kind: 'payment', since: '2027-11-20', line: 7, amount: 4800, season: 2027 },
                    { kind: 'payment', since: '2027-11-21', line: 10, amount: 4800, season: 2027 },
                    { kind: 'payment', since: '2027-11-25', line: 8, amount: 4800, season: 2028 },
                  ],
                }
              : one.competitorId === 105
                ? { ...one, tasks: [{ kind: 'payment', since: '2027-11-25', line: 9, amount: 4800, season: 2027 }] }
                : one,
          ),
        2028,
      ),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await table()
    await user.click(screen.getByRole('button', { name: /^Svi takmičari/ }))

    /* A man with a number: „Sve sezone · Uplata za 2027”, which opens his activation of the season on sale. */
    expect(within(rowOf('Petar Lazić')).getByRole('button', { name: 'Sve sezone' })).toBeVisible()
    await user.click(within(rowOf('Petar Lazić')).getByRole('button', { name: 'Uplata za 2027' }))
    await user.click(within(await theWindowNamed('Aktiviranje članstva, 2028')).getByRole('button', { name: 'Odustani' }))

    /* Two lines of another season: „Uplate (2)”, which opens the window of a statement. */
    await user.click(within(rowOf('Milica Tasić')).getByRole('button', { name: 'Uplate (2)' }))
    await user.click(within(await theWindowNamed('Import izvoda')).getByRole('button', { name: 'Zatvori' }))

    /* The season shown is the line's and not the one on sale: the window says which season it buys. */
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sezona' }), '2027')
    await user.click(within(rowOf('Milica Tasić')).getByRole('button', { name: 'Potvrdi uplatu' }))

    const buys = await theWindowNamed('Aktiviranje članstva, 2028')

    expect(within(buys).getByText(/Potvrdom se kupuje sezona 2028, koja je sada u prodaji\./)).toBeVisible()
    await user.click(within(buys).getByRole('button', { name: 'Odustani' }))

    /* The box of the season opens the activation with no line, and so with no „Odveži stavku”. */
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sezona' }), '2028')
    await user.click(within(rowOf('Sara Nikolić')).getByRole('checkbox', { name: 'Članstvo 2028, Sara Nikolić' }))

    const box = await theWindowNamed('Aktiviranje članstva, 2028')

    expect(within(box).queryByRole('button', { name: 'Odveži stavku' })).toBeNull()

    server.stop()
  }, SLOW)
})

/**
 * PHASE 4 (owner, 19.12.2026 to 21.12.2026): the column Akcije with its three places, the window before every letter with
 * its last sending, the sort by Akcije, and „Obriši profil”. The served sample carries a letter of each kind: Sara
 * Nikolić a reminder that is due, Nikola Jovanović a new link that is due, Ivana Đorđević-Vukmirović an invitation, and
 * Petar Lazić a reset sent before.
 */
describe('phase 4: the column Akcije and its letters', () => {
  /** The symbols of a row, by the name a reader hears, with the tone of each. */
  function actsOf(name: string): string[] {
    const cell = must(rowOf(name).querySelector<HTMLElement>('.roster__acts'), `the actions of ${name}`)

    return within(cell)
      .queryAllByRole('button')
      .map((one) => `${one.getAttribute('aria-label') ?? ''} [${[...one.classList].find((c) => c.startsWith('roster__icon--')) ?? ''}]`)
  }

  it('draws in each row the letter the server offers, the reset where it stands and the deletion of a registration or a profile', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))

    expect(actsOf('Sara Nikolić')).toEqual([
      'Podsetnik za uplatu, Sara Nikolić [roster__icon--attention]',
      'Reset lozinke, Sara Nikolić [roster__icon--plain]',
      'Obriši prijavu, Sara Nikolić [roster__icon--danger]',
    ])
    expect(actsOf('Nikola Jovanović')).toEqual([
      'Nova potvrda maila, Nikola Jovanović [roster__icon--attention]',
      'Obriši prijavu, Nikola Jovanović [roster__icon--danger]',
    ])
    expect(actsOf('Ivana Đorđević-Vukmirović')).toEqual([
      'Pošalji pozivnicu, Ivana Đorđević-Vukmirović [roster__icon--plain]',
      'Obriši profil, Ivana Đorđević-Vukmirović [roster__icon--danger]',
    ])
    expect(actsOf('Stevan Ilić')).toEqual([
      'Reset lozinke, Stevan Ilić [roster__icon--plain]',
      'Obriši profil, Stevan Ilić [roster__icon--danger]',
    ])
    /* A REGISTRATION A PAIRED PAYMENT HOLDS: the deletion dimmed, and the name says why. */
    expect(actsOf('Milica Tasić')).toEqual([
      'Reset lozinke, Milica Tasić [roster__icon--plain]',
      'Obriši prijavu: Milica Tasić, nije dostupno dok uparena uplata čeka [roster__icon--held]',
    ])
    /* AND ONE THAT MAY NOT BE DELETED AND IS HELD BY NOTHING offers no deletion at all. */
    expect(actsOf('Jovana Radić').some((one) => one.startsWith('Obriši prijavu'))).toBe(false)
    /* EVERY ROW KEEPS ITS THREE PLACES, the empty ones too, so the symbols stand one under another. */
    expect(rowOf('Stevan Ilić').querySelectorAll('.roster__act')).toHaveLength(3)
    /* THE WORDS OF A SYMBOL ARE IN THE BOX THE POINTER OPENS, and in the card beside it. */
    expect(within(rowOf('Stevan Ilić')).getByText('Reset lozinke', { selector: '.roster__icon-word' })).toBeInTheDocument()
    /* THE LAST SENDING OF THE LINK IS IN THE BOX OVER THE AGE, and the age is orange once the link ran out. */
    expect(within(rowOf('Nikola Jovanović')).getByText('Nepotvrđena · 14 d.')).toHaveAttribute(
      'title',
      'Poslednje slanje: 05.12.2026. 09:12',
    )
    expect(within(rowOf('Nikola Jovanović')).getByText('Nepotvrđena · 14 d.').closest('.roster__attention')).not.toBeNull()

    server.stop()
  }, SLOW)

  it('a reminder says „nikad” and when he comes back, sends what it showed, and says where the letter went', async () => {
    const server = serving(sample(), (path) => (path === '/api/roster/110/letter' ? json({ email: 'sara@primer.rs' }) : null))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    await table()
    await user.click(within(rowOf('Sara Nikolić')).getByRole('button', { name: 'Podsetnik za uplatu, Sara Nikolić' }))

    const window = await screen.findByRole('dialog', { name: 'Podsetnik za uplatu' })

    expect(within(window).getByText('Sara Nikolić · bez broja · prijava 20.11.2026.')).toBeVisible()
    expect(within(window).getByText('Postojeće pismo sa podacima za uplatu članarine za 2027. godinu')).toBeVisible()
    expect(within(window).getByText('nikad')).toBeVisible()
    expect(within(window).getByText('14 dana posle ovog slanja, ako do tada ne plati')).toBeVisible()
    await user.click(within(window).getByRole('button', { name: 'Pošalji' }))
    await screen.findByText('Pismo je poslato na sara@primer.rs.')
    expect(bodyOf(server.asked.find((one) => one.path === '/api/roster/110/letter')?.init)).toEqual({
      kind: 'reminder',
      lastSent: null,
    })

    server.stop()
  }, SLOW)

  /* (k) OF 21.12.2026: „prvi podsetnik u radnoj listi dolazi 7 dana posle registracije ... a pismo posle potvrde adrese se
     ne računa za rok radne liste ... Sledeći podsetnici idu 14 dana posle prethodnog podsetnika”. The three cases differ
     in the two things the sentence is chosen by, the flag of the sending and the day of the registration against today
     (2026-12-19): a real reminder keeps fourteen days; the letter after the address names the seventh day of the
     registration when it has not come, and says he is already in the list when it has. */
  it.each([
    ['a real reminder keeps „14 dana posle ovog slanja”', { id: 8, at: '2026-12-10T09:00:00Z' }, '2026-12-15', '14 dana posle ovog slanja, ako do tada ne plati'],
    ['the letter after the address names the seventh day of the registration', { id: 8, at: '2026-12-16T09:00:00Z', afterTheAddress: true as const }, '2026-12-15', '22.12.2026., 7 dana posle prijave, ako do tada ne plati'],
    ['the letter after the address of an old registration says he is already in the list', { id: 8, at: '2026-12-16T09:00:00Z', afterTheAddress: true as const }, '2026-11-20', 'Već je u listi, prijava je starija od 7 dana'],
  ])('%s', async (_name, sending, registeredOn, sentence) => {
    const server = serving(
      sample((rows) =>
        rows.map((one) => (one.competitorId === 110 ? { ...one, registeredOn, lastSent: { reminder: sending } } : one)),
      ),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    await table()
    await user.click(within(rowOf('Sara Nikolić')).getByRole('button', { name: 'Podsetnik za uplatu, Sara Nikolić' }))

    const window = await screen.findByRole('dialog', { name: 'Podsetnik za uplatu' })

    expect(within(window).getByText('Sledeći put u radnoj listi')).toBeVisible()
    expect(within(window).getByText(sentence)).toBeVisible()
    server.stop()
  }, SLOW)

  it('a reminder to a man with a number names no next time in the work list, because he is never in it', async () => {
    const server = serving(
      sample((rows) => rows.map((one) => (one.competitorId === 105 ? { ...one, letter: 'reminder' as const } : one))),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(within(rowOf('Petar Lazić')).getByRole('button', { name: 'Podsetnik za uplatu, Petar Lazić' }))

    const window = await screen.findByRole('dialog', { name: 'Podsetnik za uplatu' })

    expect(within(window).getByText(/Petar Lazić · 000027/)).toBeVisible()
    expect(within(window).getByText('Šta odlazi')).toBeVisible()
    expect(within(window).queryByText('Sledeći put u radnoj listi')).not.toBeInTheDocument()
    expect(within(window).queryByText('14 dana posle ovog slanja, ako do tada ne plati')).not.toBeInTheDocument()
    server.stop()
  }, SLOW)

  it('a reset names the last sending and sends its key; a new link says the age; a refusal stays in the window', async () => {
    let answer: () => Response = () => json({ email: 'petar@primer.rs' })
    const server = serving(sample(), (path) => (path.endsWith('/letter') ? answer() : null))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(within(rowOf('Petar Lazić')).getByRole('button', { name: 'Reset lozinke, Petar Lazić' }))

    const reset = await screen.findByRole('dialog', { name: 'Reset lozinke' })

    expect(within(reset).getByText('18.12.2026. 15:05')).toBeVisible()
    expect(within(reset).getByText('Postojeće pismo sa linkom za novu lozinku, koji važi 1 sat')).toBeVisible()
    await user.click(within(reset).getByRole('button', { name: 'Pošalji' }))
    await screen.findByText('Pismo je poslato na petar@primer.rs.')
    expect(bodyOf(server.asked.find((one) => one.path === '/api/roster/105/letter')?.init)).toEqual({
      kind: 'newPassword',
      lastSent: 4,
    })

    answer = () => refused('thePostDidNotTakeIt', 503)
    await user.click(within(rowOf('Nikola Jovanović')).getByRole('button', { name: 'Nova potvrda maila, Nikola Jovanović' }))

    const link = await screen.findByRole('dialog', { name: 'Nova potvrda maila' })

    expect(within(link).getByText('05.12.2026. 09:12')).toBeVisible()
    expect(within(link).getByText('Nepotvrđena · 14 d.')).toBeVisible()
    await user.click(within(link).getByRole('button', { name: 'Pošalji' }))
    /* WAITED FOR AS ANY WORDS AND THEN READ, so a refusal said in other words fails on the words and not by waiting. */
    const said = must(link.querySelector<HTMLElement>('.activate__said'), 'the place of a refusal in the window')

    await waitFor(() => expect(said.textContent).not.toBe(''))
    expect(said).toHaveTextContent('Pošta trenutno ne prima poruke, pa pismo nije poslato. Pokušaj ponovo za koji minut.')
    /* THE WINDOW STAYS FOR ANOTHER PRESS, and nothing closes it before the server says the letter went. */
    expect(screen.getByRole('dialog', { name: 'Nova potvrda maila' })).toBe(link)

    answer = () => refused('notThisLetter', 409)
    await user.click(within(link).getByRole('button', { name: 'Pošalji' }))
    expect(await within(link).findByText('Ovo pismo se ovom takmičaru više ne nudi.')).toBeVisible()

    answer = () => did()
    await user.click(within(link).getByRole('button', { name: 'Pošalji' }))
    await screen.findByText('Pismo je poslato.')

    server.stop()
  }, SLOW)

  it('sorts by Akcije, the due letters first and „nikad” before a sending, the next press turning it, in the address', async () => {
    const server = serving(sample())
    const user = setupUser()
    const opened = renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    const drawn = await table()

    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))

    const head = screen.getByRole('button', { name: 'Poređaj po akcijama' })

    expect(head.closest('th')).toHaveAttribute('aria-sort', 'none')
    await user.click(head)
    expect(opened.router.state.location.search).toContain('redosled=akcije')
    expect(head.closest('th')).toHaveAttribute('aria-sort', 'ascending')
    /* Nikola's link was sent, Sara's reminder never was: „nikad” first. Then the letter that may go (Ivana's
       invitation), then the rows with no letter, in the order „Svi takmičari” keeps. */
    expect(namesIn(drawn).slice(0, 4)).toEqual(['Sara Nikolić', 'Nikola Jovanović', 'Ivana Đorđević-Vukmirović', 'Stevan Ilić'])

    await user.click(head)
    expect(opened.router.state.location.search).toContain('redosled=akcije-obrnuto')
    expect(head.closest('th')).toHaveAttribute('aria-sort', 'descending')
    expect(namesIn(drawn).slice(-3)).toEqual(['Ivana Đorđević-Vukmirović', 'Nikola Jovanović', 'Sara Nikolić'])

    server.stop()
  }, SLOW)

  it('deletes the profile of a member with a number through the deletion of the screen Članovi, and says a refusal', async () => {
    let answer: () => Response = () => refused('Nalog ovog člana administrira portal, pa se član ne može obrisati odavde.', 409)
    const server = serving(sample(), (path) => (path.startsWith('/api/competitors/000003') ? answer() : null))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    await user.click(within(rowOf('Stevan Ilić')).getByRole('button', { name: 'Obriši profil, Stevan Ilić' }))

    const sheet = await screen.findByRole('dialog', { name: 'Obriši profil?' })

    expect(within(sheet).getByText('Stevan Ilić, 000003')).toBeVisible()
    await user.click(within(sheet).getByRole('button', { name: 'Obriši' }))
    expect(await within(sheet).findByText('Ovaj nalog je administrator portala i ne briše se odavde.')).toBeVisible()

    answer = () => did()
    await user.click(within(sheet).getByRole('button', { name: 'Obriši' }))
    await screen.findByText('Član je obrisan.')
    expect(server.asked.filter((one) => one.path === '/api/competitors/000003?account=delete').map((one) => one.init?.method))
      .toEqual(['DELETE', 'DELETE'])

    server.stop()
  }, SLOW)

  /**
   * THE TWO SOURCES OF ORANGE AND OF A LAST SENDING ARE KEPT APART: a row with a task that is not his letter's is not
   * orange (Ivana's invitation beside a bio that waits), an unconfirmed registration whose link still holds is not orange
   * (Nikola with no task), and each window shows the sending of its own letter (Sara's reset is not her reminder).
   */
  it('draws orange only the letter that is due and gives each window the last sending of its own letter', async () => {
    const server = serving(
      sample((rows) =>
        rows.map((one) =>
          one.competitorId === 107
            ? { ...one, tasks: [{ kind: 'bio' as const, since: '2026-12-01' }] }
            : one.competitorId === 109
              ? { ...one, tasks: [] }
              : one.competitorId === 110
                ? {
                    ...one,
                    lastSent: {
                      reminder: { id: 8, at: '2026-12-01T09:00:00Z' },
                      newPassword: { id: 9, at: '2026-12-15T13:00:00Z' },
                    },
                  }
                : one,
        ),
      ),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))

    expect(within(rowOf('Ivana Đorđević-Vukmirović')).getByRole('button', { name: /^Pošalji pozivnicu,/ })).toHaveClass(
      'roster__icon--plain',
    )
    expect(within(rowOf('Nikola Jovanović')).getByRole('button', { name: /^Nova potvrda maila,/ })).toHaveClass(
      'roster__icon--plain',
    )
    expect(within(rowOf('Nikola Jovanović')).getByText('Nepotvrđena · 14 d.').closest('.roster__attention')).toBeNull()

    await user.click(within(rowOf('Sara Nikolić')).getByRole('button', { name: 'Reset lozinke, Sara Nikolić' }))
    const reset = await screen.findByRole('dialog', { name: 'Reset lozinke' })

    expect(within(reset).getByText('15.12.2026. 14:00')).toBeVisible()
    expect(within(reset).queryByText('01.12.2026. 10:00')).toBeNull()
    await user.click(within(reset).getByRole('button', { name: 'Odustani' }))

    await user.click(within(rowOf('Sara Nikolić')).getByRole('button', { name: 'Podsetnik za uplatu, Sara Nikolić' }))
    const reminder = await screen.findByRole('dialog', { name: 'Podsetnik za uplatu' })

    expect(within(reminder).getByText('01.12.2026. 10:00')).toBeVisible()

    server.stop()
  }, SLOW)

  /**
   * THE EDGES OF A ROW: a registration the route would not let go offers no deletion; a man whose account has no day of
   * registration is named in a window without one; an invitation the server names for a man with no number is not drawn
   * (it has no address); and two presses on the wish for Viber send one request, the one guard of the actions that ask
   * nothing first.
   */
  it('draws no deletion the route refuses, names a man without his day, draws no invitation without a number, and sends Viber once', async () => {
    let settle: (answer: Response) => void = () => undefined
    const server = serving(
      sample((rows) =>
        rows.map((one) =>
          one.competitorId === 110
            ? { ...one, mayBeDeleted: false }
            : one.competitorId === 101
              ? { ...one, registeredOn: undefined }
              : one.competitorId === 109
                ? { ...one, letter: 'invitation' as const }
                : one,
        ),
      ),
      (path) =>
        path === '/api/members/000019/data'
          ? new Promise<Response>((resolve) => {
              settle = resolve
            })
          : null,
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    await table()
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))

    expect(within(rowOf('Sara Nikolić')).queryByRole('button', { name: /^Obriši/ })).toBeNull()
    expect(within(rowOf('Nikola Jovanović')).queryByRole('button', { name: /^Pošalji pozivnicu/ })).toBeNull()

    await user.click(within(rowOf('Stevan Ilić')).getByRole('button', { name: 'Reset lozinke, Stevan Ilić' }))
    expect(within(await screen.findByRole('dialog', { name: 'Reset lozinke' })).getByText('Stevan Ilić · 000003')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Odustani' }))

    const viber = within(rowOf('Jovana Radić')).getByRole('checkbox', { name: 'Viber, Jovana Radić' })

    act(() => {
      viber.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      viber.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await waitFor(() => expect(server.asked.some((one) => one.path === '/api/members/000019/data')).toBe(true))
    settle(did())
    await screen.findByText(/Viber zajednicu/)
    expect(server.asked.filter((one) => one.path === '/api/members/000019/data')).toHaveLength(1)

    server.stop()
  }, SLOW)
})
