import { configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../../data/client'
import type { Roster, RosterBook, RosterRow } from '../../data/types'
import { must } from '../../test/at'
import { renderAt } from '../../test/render'
import { serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { forgetTheRosterChoice } from '../../session/theRosterChoiceOfTheReader'
import { setupUser } from '../../test/user'
import served from '../../test/mock/roster.json'

/**
 * THE WINDOWS „PREPORUKE” AND „ISTORIJA BALANSA” OF THE SCREEN „TAKMIČARI” (phase 5b): which numbers open them, what
 * each says, and that neither adds anything up of its own. The roster is the served sample (`test/mock/roster.json`).
 */

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function sample(change: (rows: RosterRow[]) => RosterRow[] = (rows) => rows, seasonOnSale = 2027): Roster {
  const rows: RosterRow[] = JSON.parse(JSON.stringify(served.competitors))

  return { seasonOnSale, competitors: change(rows) }
}

/** Petar's referrals: the balance the window says is the SERVER's, 1.800, and not his row's 1.200. */
/** As the route serves it: the reward and its money in two fields. */
const HIS_REFERRALS = {
  brought: [
    { competitorId: 201, memberNumber: '000045', firstName: 'Luka', lastName: 'Marić', seasons: [2027], reward: 600, rewardCurrency: 'RSD' },
    { competitorId: 202, memberNumber: '000058', firstName: 'Teodora', lastName: 'Šimić', seasons: [2028], reward: 600, rewardCurrency: 'RSD' },
    { competitorId: 203, memberNumber: '000061', firstName: 'Mira', lastName: 'Bez Nagrade', seasons: [2027] },
  ],
  rewardsOfTheDeleted: 1,
  balance: { amount: 1800, currency: 'RSD' },
}

/**
 * Every reason of the book, both signs of the two that move either way, and a reward whose member is deleted. „Balans
 * danas” is served as 1.801 while the lines in dinars end on 1.800: a window that added the lines up itself would say
 * the second.
 */
const HIS_BOOK: RosterBook = {
  lines: [
    /* He came back from Montenegro: out of euros and into dinars, so the words follow the sign and not the money. */
    { on: '2026-12-15', reason: 'conversion', amount: 1800, currency: 'RSD', after: 1800, recordedBy: 'Petar Lazić' },
    { on: '2026-12-15', reason: 'conversion', amount: -15, currency: 'EUR', after: 0, recordedBy: 'Petar Lazić' },
    { on: '2026-12-14', reason: 'reversal', season: 2027, amount: -1200, currency: 'RSD', after: 1800, recordedBy: 'Kasa Uplatić' },
    { on: '2026-12-13', reason: 'reversal', season: 2027, amount: 600, currency: 'RSD', after: 3000, recordedBy: 'Kasa Uplatić' },
    { on: '2026-12-12', reason: 'membership', season: 2027, amount: -600, currency: 'RSD', after: 2400, recordedBy: 'Milena Savić' },
    { on: '2026-12-11', reason: 'overpayment', season: 2027, amount: 1200, currency: 'RSD', after: 3000, recordedBy: 'Milena Savić' },
    { on: '2026-11-20', reason: 'referral', amount: 600, currency: 'RSD', after: 1800, recordedBy: 'Milena Savić' },
    {
      on: '2026-11-12',
      reason: 'referral',
      amount: 600,
      currency: 'RSD',
      after: 1200,
      recordedBy: 'Milena Savić',
      referred: { firstName: 'Luka', lastName: 'Marić', memberNumber: '000045' },
    },
  ],
  balance: { amount: 1801, currency: 'RSD' },
}

function serving(roster: Roster, windows: (path: string, asked: number) => Response | Promise<Response> | null = () => null) {
  clearResourceCache()
  const times = new Map<string, number>()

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

    if (path === '/api/roster') {
      return json(roster)
    }

    const asked = (times.get(path) ?? 0) + 1
    times.set(path, asked)

    return windows(path, asked)
  })
}

function rowOf(name: string): HTMLElement {
  return must(screen.getByRole('link', { name }).closest('tr'), `the row of ${name}`)
}

function cellsOf(sheet: HTMLElement): string[][] {
  return within(sheet)
    .getAllByRole('row')
    .slice(1)
    .map((one) => within(one).getAllByRole('cell').map((cell) => cell.textContent ?? ''))
}

beforeEach(forgetTheRosterChoice)

/* EVERY WAIT OF THIS FILE IS GIVEN HALF OF THE TIME A CASE HAS, as `saveWhileSaving.test.tsx` does and for its reason: a
   wait that never succeeds then fails on its own words, never on the clock of the case. */
configure({ asyncUtilTimeout: SLOW / 2 })

describe('the column „Preporuke” opens its two windows', () => {
  it('the number only where somebody was brought in, and the balance only where the book has a line, at nought too', async () => {
    const server = serving(sample())
    renderAt('/sr/administracija/takmicari?prikaz=svi', 'superadmin', null, undefined, '2026-12-19')
    await screen.findByRole('table', { name: 'Takmičari (administracija)' })

    expect(within(rowOf('Petar Lazić')).getByRole('button', { name: '2 preporuke, Preporuke: Petar Lazić' })).toBeVisible()
    expect(within(rowOf('Petar Lazić')).getByRole('button', { name: '1.200 RSD, Istorija balansa: Petar Lazić' })).toBeVisible()
    /* Stevan earned and spent: nought, and a history. */
    expect(within(rowOf('Stevan Ilić')).getByRole('button', { name: '0 RSD, Istorija balansa: Stevan Ilić' })).toBeVisible()
    /* Dragan brought nobody and his balance never moved: words, and nothing to press. */
    expect(within(rowOf('Dragan Pavlović')).getByText('0 preporuka')).toBeVisible()
    expect(within(rowOf('Dragan Pavlović')).getByText('0 EUR')).toBeVisible()
    expect(within(rowOf('Dragan Pavlović')).queryByRole('button', { name: /preporuk|Istorija balansa/ })).toBeNull()

    server.stop()
  }, SLOW)
})

describe('„Preporuke”', () => {
  it('names whom the server names, with the standing in the season chosen above the table and the reward of the book', async () => {
    /* THE SEASON CHOSEN IS 2027 AND THE SEASON ON SALE 2028, so a window reading the season on sale says Teodora is a
       member. */
    const server = serving(sample((rows) => rows, 2028), (path) =>
      path === '/api/roster/105/referrals' ? json(HIS_REFERRALS) : path === '/api/roster/105/balance' ? json(HIS_BOOK) : null,
    )
    const user = setupUser()
    renderAt('/sr/administracija/takmicari?prikaz=svi&sezona=2027', 'superadmin', null, undefined, '2027-12-19')
    await screen.findByRole('table', { name: 'Takmičari (administracija)' })

    await user.click(within(rowOf('Petar Lazić')).getByRole('button', { name: '2 preporuke, Preporuke: Petar Lazić' }))
    const sheet = await screen.findByRole('dialog', { name: 'Preporuke: Petar Lazić · 000027' })

    await within(sheet).findByText(/^Petar je preporučio 3 člana\./)
    expect(within(sheet).getByText(/sa stanjem u sezoni 2027 i nagradom koju je za njih dobio\.$/)).toBeVisible()
    expect(within(sheet).getByRole('columnheader', { name: 'Stanje u 2027' })).toBeVisible()
    expect(cellsOf(sheet)).toEqual([
      ['Luka Marić · 000045', 'član 2027', '+600 RSD'],
      ['Teodora Šimić · 000058', 'nije član 2027', '+600 RSD'],
      ['Mira Bez Nagrade · 000061', 'član 2027', '–bez nagrade'],
    ])
    expect(within(sheet).getByRole('link', { name: 'Luka Marić · 000045' })).toHaveAttribute('href', '/sr/takmicar/000045/podaci')
    expect(
      within(sheet).getByText(
        '1 nagrada ovde nije navedena jer je preporučeni član u međuvremenu obrisan. Ostaje u istoriji balansa.',
      ),
    ).toBeVisible()
    expect(within(sheet).getByText('Ko je došao preko linka, a nije postao član, ovde se ne navodi i ne broji.')).toBeVisible()
    expect(within(sheet).getByText(/^Balans danas: 1\.800 RSD/)).toBeVisible()

    /* AND FROM IT THE HISTORY, since his book has a line. */
    await user.click(within(sheet).getByRole('button', { name: 'Istorija balansa' }))
    expect(await screen.findByRole('dialog', { name: 'Istorija balansa: Petar Lazić · 000027' })).toBeVisible()

    server.stop()
  }, SLOW)

  it('is hers too with no number, in her words, and offers no history where her book has no line', async () => {
    const server = serving(
      sample((rows) => rows.map((one) => (one.firstName === 'Sara' ? { ...one, referrals: 1, balanceHistory: false } : one))),
      (path) =>
        path === '/api/roster/110/referrals'
          ? json({
              brought: [{ competitorId: 204, firstName: 'Bez', lastName: 'Broja', seasons: [2027], reward: 600, rewardCurrency: 'RSD' }],
              rewardsOfTheDeleted: 0,
              balance: { amount: 0, currency: 'RSD' },
            })
          : null,
    )
    const user = setupUser()
    renderAt('/sr/administracija/takmicari?prikaz=svi', 'superadmin', null, undefined, '2026-12-19')
    await screen.findByRole('table', { name: 'Takmičari (administracija)' })

    await user.click(within(rowOf('Sara Nikolić')).getByRole('button', { name: '1 preporuka, Preporuke: Sara Nikolić' }))
    const sheet = await screen.findByRole('dialog', { name: 'Preporuke: Sara Nikolić · bez broja' })

    await within(sheet).findByText(/^Sara je preporučila 1 člana\. Ovde su svi koji su preko njenog linka/)
    expect(within(sheet).queryByText(/u međuvremenu obrisan/)).toBeNull()
    /* A member with no number has no page to lead to: his name, and no link. */
    expect(cellsOf(sheet)).toEqual([['Bez Broja', 'član 2027', '+600 RSD']])
    expect(within(sheet).queryByRole('link')).toBeNull()
    expect(within(sheet).getByText('Balans danas: 0 RSD')).toBeVisible()
    expect(within(sheet).queryByRole('button', { name: 'Istorija balansa' })).toBeNull()

    server.stop()
  }, SLOW)

  it('says a failed read in words, draws no list, and reads again on „Pokušaj ponovo”', async () => {
    const server = serving(sample(), (path, asked) =>
      path === '/api/roster/105/referrals' ? (asked === 1 ? json({}, 500) : json(HIS_REFERRALS)) : null,
    )
    const user = setupUser()
    renderAt('/sr/administracija/takmicari?prikaz=svi', 'superadmin', null, undefined, '2026-12-19')
    await screen.findByRole('table', { name: 'Takmičari (administracija)' })

    await user.click(within(rowOf('Petar Lazić')).getByRole('button', { name: '2 preporuke, Preporuke: Petar Lazić' }))
    const failed = await screen.findByRole('dialog', { name: 'Preporuke: Petar Lazić · 000027' })

    await within(failed).findByText('Preporuke se trenutno ne mogu učitati. Pokušaj ponovo za koji trenutak.')
    expect(within(failed).queryByRole('table')).toBeNull()

    await user.click(within(failed).getByRole('button', { name: 'Pokušaj ponovo' }))
    const read = await screen.findByRole('dialog', { name: 'Preporuke: Petar Lazić · 000027' })

    await within(read).findByText(/^Petar je preporučio 3 člana\./)
    expect(server.asked.filter((one) => one.path === '/api/roster/105/referrals')).toHaveLength(2)

    server.stop()
  }, SLOW)

  it('says the same of an answer that is not one and of a server that cannot be reached', async () => {
    const server = serving(sample(), (path, asked) =>
      path === '/api/roster/105/referrals' ? (asked === 1 ? json({ brought: 'Luka' }) : Promise.reject(new TypeError('offline'))) : null,
    )
    const user = setupUser()
    renderAt('/sr/administracija/takmicari?prikaz=svi', 'superadmin', null, undefined, '2026-12-19')
    await screen.findByRole('table', { name: 'Takmičari (administracija)' })

    await user.click(within(rowOf('Petar Lazić')).getByRole('button', { name: '2 preporuke, Preporuke: Petar Lazić' }))
    const sheet = await screen.findByRole('dialog', { name: 'Preporuke: Petar Lazić · 000027' })
    const unreadable = 'Preporuke se trenutno ne mogu učitati. Pokušaj ponovo za koji trenutak.'

    await within(sheet).findByText(unreadable)
    await user.click(within(sheet).getByRole('button', { name: 'Pokušaj ponovo' }))
    await waitFor(() => expect(server.asked.filter((one) => one.path === '/api/roster/105/referrals')).toHaveLength(2))
    expect(await screen.findByText(unreadable)).toBeVisible()

    server.stop()
  }, SLOW)

  it('is drawn at once, saying it reads, and the answer then fills the same window', async () => {
    let answer: (response: Response) => void = () => undefined
    const late = new Promise<Response>((resolve) => {
      answer = resolve
    })
    const server = serving(sample(), (path) => (path === '/api/roster/105/referrals' ? late : null))
    const user = setupUser()
    renderAt('/sr/administracija/takmicari?prikaz=svi', 'superadmin', null, undefined, '2026-12-19')
    await screen.findByRole('table', { name: 'Takmičari (administracija)' })

    await user.click(within(rowOf('Petar Lazić')).getByRole('button', { name: '2 preporuke, Preporuke: Petar Lazić' }))
    const waiting = await screen.findByRole('dialog', { name: 'Preporuke: Petar Lazić · 000027' })

    expect(within(waiting).getByText('Učitava se…')).toHaveAttribute('role', 'status')
    expect(within(waiting).queryByText(/Petar je preporučio/)).toBeNull()
    expect(within(waiting).getByRole('button', { name: 'Zatvori' })).toBeTruthy()

    answer(json(HIS_REFERRALS))
    expect(await screen.findByText(/Petar je preporučio/)).toBeTruthy()
    expect(screen.queryByText('Učitava se…')).toBeNull()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)

    server.stop()
  }, SLOW)

  it('stays open on „Pokušaj ponovo” while the second read is out, and closes on „Zatvori” while it waits', async () => {
    let answer: (response: Response) => void = () => undefined
    const second = new Promise<Response>((resolve) => {
      answer = resolve
    })
    const server = serving(sample(), (path, asked) =>
      path === '/api/roster/105/referrals' ? (asked === 1 ? json({}, 500) : second) : null,
    )
    const user = setupUser()
    renderAt('/sr/administracija/takmicari?prikaz=svi', 'superadmin', null, undefined, '2026-12-19')
    await screen.findByRole('table', { name: 'Takmičari (administracija)' })

    await user.click(within(rowOf('Petar Lazić')).getByRole('button', { name: '2 preporuke, Preporuke: Petar Lazić' }))
    const failed = await screen.findByRole('dialog', { name: 'Preporuke: Petar Lazić · 000027' })
    await within(failed).findByText('Preporuke se trenutno ne mogu učitati. Pokušaj ponovo za koji trenutak.')

    await user.click(within(failed).getByRole('button', { name: 'Pokušaj ponovo' }))
    await waitFor(() => expect(server.asked.filter((one) => one.path === '/api/roster/105/referrals')).toHaveLength(2))
    const again = screen.getByRole('dialog', { name: 'Preporuke: Petar Lazić · 000027' })

    expect(within(again).getByText('Učitava se…')).toHaveAttribute('role', 'status')

    await user.click(within(again).getByRole('button', { name: 'Zatvori' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    answer(json(HIS_REFERRALS))
    await second
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.queryByRole('dialog')).toBeNull()

    server.stop()
  }, SLOW)

  it('left before its answer arrives, draws nothing when it does', async () => {
    let answer: (response: Response) => void = () => undefined
    const late = new Promise<Response>((resolve) => {
      answer = resolve
    })
    const server = serving(sample(), (path) => (path === '/api/roster/105/referrals' ? late : null))
    const user = setupUser()
    const view = renderAt('/sr/administracija/takmicari?prikaz=svi', 'superadmin', null, undefined, '2026-12-19')
    await screen.findByRole('table', { name: 'Takmičari (administracija)' })

    await user.click(within(rowOf('Petar Lazić')).getByRole('button', { name: '2 preporuke, Preporuke: Petar Lazić' }))
    view.unmount()
    answer(json(HIS_REFERRALS))
    await late
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.queryByRole('dialog')).toBeNull()

    server.stop()
  }, SLOW)
})

describe('„Istorija balansa”', () => {
  it('is his book as the server wrote it, newest first, every reason in its words and the balance of today the server’s', async () => {
    const server = serving(sample(), (path) => (path === '/api/roster/105/balance' ? json(HIS_BOOK) : null))
    const user = setupUser()
    renderAt('/sr/administracija/takmicari?prikaz=svi', 'superadmin', null, undefined, '2026-12-19')
    await screen.findByRole('table', { name: 'Takmičari (administracija)' })

    await user.click(within(rowOf('Petar Lazić')).getByRole('button', { name: '1.200 RSD, Istorija balansa: Petar Lazić' }))
    const sheet = await screen.findByRole('dialog', { name: 'Istorija balansa: Petar Lazić · 000027' })

    await within(sheet).findByText('Balans danas: 1.801 RSD')
    expect(within(sheet).getAllByRole('columnheader').map((one) => one.textContent)).toEqual([
      'Datum',
      'Promena',
      'Iznos',
      'Balans posle',
      'Ko je upisao',
    ])
    expect(cellsOf(sheet)).toEqual([
      ['15.12.2026.', 'Promena zemlje: u RSD, po kursu 120', '+1.800 RSD', 'posle: 1.800 RSD', 'Petar Lazić'],
      ['15.12.2026.', 'Promena zemlje: iz EUR', '−15 EUR', 'posle: 0 EUR', 'Petar Lazić'],
      ['14.12.2026.', 'Poništeno za 2027: višak skinut sa balansa', '−1.200 RSD', 'posle: 1.800 RSD', 'Kasa Uplatić'],
      ['13.12.2026.', 'Poništeno za 2027: vraćeno na balans', '+600 RSD', 'posle: 3.000 RSD', 'Kasa Uplatić'],
      ['12.12.2026.', 'Članarina 2027 iz balansa', '−600 RSD', 'posle: 2.400 RSD', 'Milena Savić'],
      ['11.12.2026.', 'Višak uplate za 2027', '+1.200 RSD', 'posle: 3.000 RSD', 'Milena Savić'],
      ['20.11.2026.', 'Preporuka (član je obrisan)', '+600 RSD', 'posle: 1.800 RSD', 'Milena Savić'],
      ['12.11.2026.', 'Preporuka: Luka Marić · 000045', '+600 RSD', 'posle: 1.200 RSD', 'Milena Savić'],
    ])

    server.stop()
  }, SLOW)

  it('says when the balance never moved, and a failed read in its own words', async () => {
    const server = serving(sample((rows) => rows.map((one) => (one.firstName === 'Dragan' ? { ...one, balanceHistory: true } : one))), (path, asked) =>
      path === '/api/roster/102/balance'
        ? asked === 1
          ? json({}, 500)
          : json({ lines: [], balance: { amount: 0, currency: 'EUR' } })
        : null,
    )
    const user = setupUser()
    renderAt('/sr/administracija/takmicari?prikaz=svi', 'superadmin', null, undefined, '2026-12-19')
    await screen.findByRole('table', { name: 'Takmičari (administracija)' })

    await user.click(within(rowOf('Dragan Pavlović')).getByRole('button', { name: '0 EUR, Istorija balansa: Dragan Pavlović' }))
    const failed = await screen.findByRole('dialog', { name: 'Istorija balansa: Dragan Pavlović · 000008' })

    await within(failed).findByText('Istorija balansa se trenutno ne može učitati. Pokušaj ponovo za koji trenutak.')
    await user.click(within(failed).getByRole('button', { name: 'Pokušaj ponovo' }))
    await waitFor(() => expect(screen.getByText('Balans se još nije menjao.')).toBeVisible())
    expect(screen.queryByRole('table', { name: /Istorija/ })).toBeNull()

    server.stop()
  }, SLOW)
})

describe('the waits of this file', () => {
  it('are shorter than a case, so a wait that never succeeds says why', () => {
    expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
  })
})
