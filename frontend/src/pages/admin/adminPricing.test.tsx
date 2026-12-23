import { act, configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import { useClock } from '../../clock/useClock'
import { clearResourceCache } from '../../data/client'
import { money } from '../../i18n/format'
import { must } from '../../test/at'
import { aChange, members, pricesOnTheServer, THE_DAY, theRows, type Prices } from '../../test/pricesOnTheServer'
import { expectFrontPage, moderatorWith, renderAt } from '../../test/render'
import { answeredWith } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'

/**
 * THE SCREEN „CENOVNIK”: its two tables, the line over them and the history of a row (owner, 23.12.2026: „Napravi i plan za
 * staticne strane i cenovnik, tako da bude u istom fazonu kao sve ostalo”, and „Prihvatam sve” over `cenovnik-plan-v1.html`).
 *
 * <p><b>THE ROW THAT IS IN SALE IS NEVER THE FIRST</b>, how many owe is another number in each currency, and what was changed
 * last is another thing in each row: the dinars, the euros, the name, and nothing there is a record of.
 */

vi.setConfig({ testTimeout: SLOW })
configure({ asyncUtilTimeout: SLOW / 2 })

it('waits less than a case has, so a miss is an assertion and never the clock', () => {
  expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
})

let server: Prices | null = null

function open(more: Partial<Prices> = {}, locale = 'sr', role: 'superadmin' | 'moderator' = 'superadmin', rights = ['entity:pricing']) {
  server = pricesOnTheServer(more)

  return { user: setupUser(), ...renderAt(`/${locale}/administracija/cenovnik`, role, null, moderatorWith(rights), THE_DAY) }
}

afterEach(() => {
  server?.stop()
  server = null
  clearResourceCache()
})

const rowOf = async (name: string) => must((await screen.findByRole('button', { name })).closest('tr'), `the row ${name}`)
const cellsOf = async (name: string) =>
  within(await rowOf(name))
    .getAllByRole('cell')
    /* Without the head of its column, which a card shows and a table does not. */
    .map((one) =>
      [...one.querySelectorAll('.two-lines__first, .two-lines__second')]
        .map((line) => line.textContent)
        .filter((words) => words !== '')
        .join('|'),
    )
/** Every row of a table, each cell by the lines in it. */
const linesOf = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .map((row) =>
      [...row.querySelectorAll('td')].map((cell) =>
        [...cell.querySelectorAll('.two-lines__first, .two-lines__second')]
          .map((line) => line.textContent)
          .filter((words) => words !== '')
          .join('|'),
      ),
    )
    .filter((cells) => cells.length > 0)
const heads = (table: HTMLElement) => within(table).getAllByRole('columnheader').map((one) => one.textContent)

/** The regular row's dinars moved, the late row's euros, the season row's name; the early row nobody has touched. */
const CHANGED = theRows({
  regular: { lastChange: aChange('regular', { rsd: 4500 }, {}) },
  late: { lastChange: aChange('late', { eur: 45 }, {}) },
  season: { lastChange: aChange('season', { label: 'Do kraja sezone' }, {}) },
  referral: { locked: false, lockMovesOn: '2027-11-21', alsoMovesSeason: 2027 },
})

describe('the tables of the price list', () => {
  it('say over them which season is sold, by which row, and when the next one begins', async () => {
    open()

    const line = await screen.findByText(/^Danas se prodaje sezona 2027/)

    expect(line).toHaveTextContent('Danas se prodaje sezona 2027, po ovom redu cenovnika: 1. do 31. decembra. Od 1. 1. 2027. važi sledeći red.')
    /* The name is Serbian in every language of the administration. */
    expect(within(line).getByText('1. do 31. decembra')).toHaveAttribute('lang', 'sr')
  })

  it('say only when the next one begins where no period is in sale today', async () => {
    open({ rows: theRows({ regular: { inSaleNow: false } }) })

    expect(await screen.findByText('Od 1. 1. 2027. važi sledeći red.')).toBeVisible()
    expect(screen.queryByText(/Danas se prodaje/)).toBeNull()
  })

  it('hold the four periods and the price of a junior in the first, with what each costs and whether it is in force today', async () => {
    open({ rows: CHANGED })

    const table = await screen.findByRole('table', { name: 'Cenovnik' })

    expect(heads(table)).toEqual(['Period', 'Cena', 'Pravo rangiranja', 'Danas', 'Poslednja izmena', 'Akcije'])
    expect(within(table).getAllByRole('row')).toHaveLength(6)
    expect((await cellsOf('21. do 30. novembra')).slice(0, 5)).toEqual(['21. do 30. novembra|svake godine, 21.11. - 30.11.', '4.200 RSD|35 EUR', 'Da', '', 'nije zabeležena'])
    expect((await cellsOf('1. do 31. decembra')).slice(0, 5)).toEqual([
      '1. do 31. decembra|svake godine, 1.12. - 31.12.',
      '4.800 RSD|40 EUR',
      'Da',
      'važi danas|duguje 9 članova',
      /* Half past eleven at night in London is the next day in Belgrade. */
      '10. 2. 2027.|bilo 4.500 RSD',
    ])
    expect((await cellsOf('1. januara do 31. marta')).at(4)).toBe('10. 2. 2027.|bilo 45 EUR')
    expect((await cellsOf('1. aprila do 20. novembra')).slice(2, 5)).toEqual(['Ne', '', '10. 2. 2027.|promenjen naziv'])
    expect((await cellsOf('Uzrast do 14 godina')).slice(0, 4)).toEqual([
      'Uzrast do 14 godina|cela sezona, po godištu',
      '2.400 RSD|20 EUR',
      'Prema periodu uplate',
      'važi danas|duguju 3 člana',
    ])
  })

  it('hold the referral and the charge in the second, with whose each is and when it may be changed', async () => {
    open()

    const table = await screen.findByRole('table', { name: 'Preporuka i taksa' })

    expect(screen.getByRole('heading', { level: 2, name: 'Preporuka i taksa' })).toBeVisible()
    expect(heads(table)).toEqual(['Stavka', 'Iznos', 'Kome', 'Kad se menja', 'Poslednja izmena', 'Akcije'])
    expect(within(table).getAllByRole('row')).toHaveLength(3)
    await rowOf('Preporuka novog člana')
    expect(linesOf(screen.getByRole('table', { name: 'Preporuka i taksa' })).map((one) => one[1]), 'the referral stands over the charge, as the heading says').toEqual(['600 RSD|5 EUR', '3 EUR|nema dinarsku cenu'])
    expect((await cellsOf('Preporuka novog člana')).slice(0, 4)).toEqual(['Preporuka novog člana|upisuje se na balans', '600 RSD|5 EUR', 'preporučiocu', 'zaključano|otvara se 1. 1. 2027.'])
    expect((await cellsOf('Taksa za obradu plaćanja')).slice(0, 4)).toEqual(['Taksa za obradu plaćanja|dodaje se uz članarinu', '3 EUR|nema dinarsku cenu', 'uplata iz inostranstva', 'uvek'])
    /* A locked amount is not an action. */
    expect(within(await rowOf('Preporuka novog člana')).getAllByRole('button').map((one) => one.textContent)).toEqual(['Preporuka novog člana', 'Istorija izmena'])
  })

  it('say when an open referral locks', async () => {
    open({ rows: CHANGED })

    expect((await cellsOf('Preporuka novog člana')).at(3)).toBe('otvoreno|zaključava se 21. 11. 2027.')
  })

  it.each([
    [1, 0, 'duguje 1 član'],
    [1, 1, 'duguju 2 člana'],
    [2, 3, 'duguje 5 članova'],
    [20, 1, 'duguje 21 član'],
  ])('count both currencies together: %i in dinars and %i in euro', async (dinars, euro, words) => {
    open({ rows: theRows({ regular: { inDinars: members(dinars), inEuro: members(euro) } }) })

    expect((await cellsOf('1. do 31. decembra')).at(3)).toBe(`važi danas|${words}`)
  })

  it('say nothing of who owes where nobody does, and nothing by a row that is not in sale', async () => {
    open({ rows: theRows({ regular: { inDinars: members(0), inEuro: members(0, 0, 4) }, early: { inDinars: members(3) } }) })

    expect((await cellsOf('1. do 31. decembra')).at(3)).toBe('važi danas')
    expect((await cellsOf('21. do 30. novembra')).at(3)).toBe('')
  })

  it('say a row is free where it costs nothing', async () => {
    open({ rows: theRows({ early: { eur: 0, rsd: 0 } }) })

    expect((await cellsOf('21. do 30. novembra')).at(1)).toBe('besplatno')
  })

  it('mark the period in sale, and neither the junior price nor another period', async () => {
    open()

    await screen.findByRole('table', { name: 'Cenovnik' })

    expect([...document.querySelectorAll('.price-table__on-sale')].map((one) => one.closest('tr'))).toEqual([await rowOf('1. do 31. decembra')])
  })

  it('stand in English with the names of the rows as they were written', async () => {
    open({}, 'en')

    const name = await screen.findByRole('button', { name: '1. do 31. decembra' })

    expect(name).toHaveAttribute('lang', 'sr')
    expect(await cellsOf('1. do 31. decembra')).toEqual(['1. do 31. decembra|every year, 1.12. - 31.12.', '4,800 RSD|40 EUR', 'Yes', 'applies today|9 members owe', 'not recorded', 'Change history'])
  })
})

/** Turns the day, as the clock of the portal does at midnight in Belgrade. */
function Midnight() {
  const { simulate } = useClock()

  return (
    <button type="button" onClick={() => simulate('2027-01-01')}>
      ponoć
    </button>
  )
}

describe('the turn of the day', () => {
  const STANDING = '/api/pricing/standing'
  const inForce = () => [...document.querySelectorAll('.price-table__on-sale')].map((one) => one.closest('tr')?.querySelector('button')?.textContent)
  const reads = () => must(server, 'a server').asked.filter((one) => one.path === STANDING).length
  const show = (more: Partial<Prices> = {}) => {
    server = pricesOnTheServer(more)

    return { user: setupUser(), ...renderAt('/sr/administracija/cenovnik', 'superadmin', null, moderatorWith([]), THE_DAY, <Midnight />) }
  }
  /** From midnight on the server sells the season by the next row. */
  const theServerTurns = () => {
    const kept = must(server, 'a server')

    kept.countedAt = '2026-12-31T23:00:30Z'
    kept.rows = kept.rows.map((one) => (one.kind === 'period' ? { ...one, inSaleNow: one.key === 'late' } : one))
  }

  it('asks the server again what is in force, with the table drawn all the while', async () => {
    let let_go: () => void = () => undefined
    let held = false
    const { user } = show({
      answering: (path) => {
        if (path !== STANDING || !held) {
          return null
        }

        held = false

        return new Promise<Response>((done) => (let_go = () => done(new Response(JSON.stringify(must(server, 'a server').standing())))))
      },
    })

    await screen.findByRole('button', { name: '1. do 31. decembra' })
    expect(inForce()).toEqual(['1. do 31. decembra'])
    expect(reads()).toBe(1)
    held = true
    theServerTurns()
    await user.click(screen.getByRole('button', { name: 'ponoć' }))
    await waitFor(() => expect(reads()).toBe(2))
    /* The server alone says what is in force, so until he has answered nothing moves. */
    expect(inForce()).toEqual(['1. do 31. decembra'])
    let_go()
    await waitFor(() => expect(inForce()).toEqual(['1. januara do 31. marta']))
    /* Half a minute after midnight in Belgrade is still the day before in Greenwich, and is not read as another day. */
    await act(() => new Promise((done) => setTimeout(done, 100)))
    expect(reads()).toBe(2)
  })

  it('asks once and not without end where the day of the server has not turned yet', async () => {
    const { user } = show()

    await screen.findByRole('button', { name: '1. do 31. decembra' })
    await user.click(screen.getByRole('button', { name: 'ponoć' }))
    await waitFor(() => expect(reads()).toBe(2))
    await act(() => new Promise((done) => setTimeout(done, 100)))
    expect(reads()).toBe(2)
  })

  it('asks again where the list was read the day before and the screen is opened today', async () => {
    /* What was read before midnight is what the visit still holds; no day turns on this screen. */
    server = pricesOnTheServer({
      answering: (path) => {
        if (path !== STANDING || reads() !== 2) {
          return null
        }

        theServerTurns()

        return null
      },
    })
    renderAt('/sr/administracija/cenovnik', 'superadmin', null, moderatorWith([]), '2027-01-01')
    await waitFor(() => expect(inForce()).toEqual(['1. januara do 31. marta']))
    expect(reads()).toBe(2)
  })

  it.each(['answers', 'fails'])('leaves an open window and what is typed in it where the server %s', async (how) => {
    let failing = false
    const { user } = show({ answering: (path) => (failing && path === STANDING ? answeredWith(500) : null) })

    await user.click(await screen.findByRole('button', { name: '1. do 31. decembra' }))

    const box = await screen.findByLabelText('Iznos u dinarima')

    await user.clear(box)
    await user.type(box, '5000')
    failing = how === 'fails'
    theServerTurns()
    await user.click(screen.getByRole('button', { name: 'ponoć', hidden: true }))
    await waitFor(() => (failing ? expect(screen.getByText(/^Cene su ispod/)).toBeInTheDocument() : expect(inForce()).toEqual(['1. januara do 31. marta'])))
    expect(screen.getByLabelText('Iznos u dinarima')).toBe(box)
    expect(box).toHaveValue('5000')
  })
})

describe('the cards of a narrow screen', () => {
  let sizes: (() => void)[] = []
  let sheet: HTMLStyleElement | null = null
  const names = () => [...document.querySelectorAll('.price-table__link')].map((one) => one.textContent)
  const THE_YEAR = ['21. do 30. novembra', '1. do 31. decembra', '1. januara do 31. marta', '1. aprila do 20. novembra']
  const THE_REST = ['Uzrast do 14 godina', 'Preporuka novog člana', 'Taksa za obradu plaćanja']
  const FROM_DECEMBER = ['1. do 31. decembra', '1. januara do 31. marta', '1. aprila do 20. novembra', '21. do 30. novembra', ...THE_REST]
  /** What `TwoLines.css` does under its width; jsdom knows no `@container`. */
  const asCards = () => {
    sheet = document.createElement('style')
    sheet.textContent = '.two-lines__table tbody { display: block }'
    document.head.append(sheet)
  }

  beforeEach(() => {
    sizes = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private readonly told: () => void

        constructor(told: () => void) {
          this.told = told
        }

        observe() {
          sizes.push(this.told)
        }

        disconnect() {
          sizes = sizes.filter((one) => one !== this.told)
        }
      },
    )
  })

  afterEach(() => {
    sheet?.remove()
    sheet = null
    vi.unstubAllGlobals()
  })

  it('begin with the period in force today and go on through the year, the junior after them although it is in force too', async () => {
    asCards()
    open()
    await screen.findByRole('button', { name: '1. do 31. decembra' })
    expect(names()).toEqual(FROM_DECEMBER)
  })

  it('stand in the order of the season where no period is in force', async () => {
    asCards()
    open({ rows: theRows({ regular: { inSaleNow: false } }) })
    await screen.findByRole('button', { name: '1. do 31. decembra' })
    expect(names()).toEqual([...THE_YEAR, ...THE_REST])
  })

  it('are the rows of the season on a wide screen, and change over as the screen is turned, the focus staying where it was', async () => {
    const { user, unmount } = open()

    await screen.findByRole('button', { name: '1. do 31. decembra' })
    expect(names()).toEqual([...THE_YEAR, ...THE_REST])

    const amount = screen.getByRole('button', { name: /Izmena cene: 21\. do 30\. novembra$/ })

    await user.tab()
    act(() => amount.focus())
    asCards()
    act(() => sizes.forEach((one) => one()))
    expect(names()).toEqual(FROM_DECEMBER)
    expect(amount).toHaveFocus()
    sheet?.remove()
    act(() => sizes.forEach((one) => one()))
    expect(names()).toEqual([...THE_YEAR, ...THE_REST])
    unmount()
    expect(sizes).toEqual([])
  })
})

describe('reading the price list', () => {
  it('draws the empty table while it is read, then says that it could not be, and asks again', async () => {
    let read = 0
    let let_go: (answer: Response) => void = () => undefined
    const { user } = open({
      answering: (path) => {
        if (path !== '/api/pricing/standing') {
          return null
        }

        read += 1

        return read === 1 ? new Promise<Response>((done) => (let_go = done)) : null
      },
    })
    const table = await screen.findByRole('table', { name: 'Cenovnik' })

    expect(must(table.closest('[aria-busy]'), 'the table that waits')).toHaveAttribute('aria-busy', 'true')

    let_go(answeredWith(500))
    await user.click(await screen.findByRole('button', { name: 'Pokušaj ponovo' }))

    expect(await screen.findByRole('button', { name: '1. do 31. decembra' })).toBeVisible()
  })

  it('shows the prices where whom they touch could not be counted, lets nothing be changed, and gives it all back once it is', async () => {
    let failing = true
    const { user } = open({ answering: (path) => (failing && path === '/api/pricing/standing' ? answeredWith(500) : null) })

    expect(await screen.findByText('Cene su ispod, ali se nije učitalo koga bi izmena dotakla, pa cena može da se menja tek kad se i to učita.')).toBeVisible()

    const [prices, extras] = screen.getAllByRole('table')

    expect(heads(must(prices, 'the prices'))).toEqual(['Period', 'Cena', 'Pravo rangiranja'])
    expect(linesOf(must(prices, 'the prices'))).toEqual(
      theRows()
        .filter((one) => one.kind === 'period' || one.kind === 'level')
        .map((one) => [one.label, `${money(must(one.rsd, one.key), 'sr')} RSD|${money(one.eur, 'sr')} EUR`, one.ranking === null ? 'Prema periodu uplate' : one.ranking ? 'Da' : 'Ne']),
    )
    expect(linesOf(must(extras, 'the extras')).map((one) => one[1])).toEqual(['600 RSD|5 EUR', '3 EUR'])
    expect(screen.getAllByRole('button').filter((one) => one.closest('table') !== null)).toEqual([])

    failing = false
    await user.click(screen.getByRole('button', { name: 'Pokušaj ponovo' }))

    expect(await screen.findByRole('button', { name: '1. do 31. decembra' })).toBeVisible()
    expect(screen.queryByText(/^Cene su ispod/)).toBeNull()
    expect(screen.getAllByRole('table')).toHaveLength(2)
  })

  it('says it once where the prices could not be read either', async () => {
    open({ answering: (path) => (path.startsWith('/api/pricing') ? answeredWith(500) : null) })

    expect(await screen.findByRole('button', { name: 'Pokušaj ponovo' })).toBeVisible()
    await waitFor(() => expect(must(server, 'the server').asked.map((one) => one.path)).toContain('/api/pricing'))
    expect(screen.queryByText(/^Cene su ispod/)).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('is of whoever holds the right to it, and of no other moderator', async () => {
    const { unmount } = open({}, 'sr', 'moderator')

    expect(await screen.findByRole('button', { name: '1. do 31. decembra' })).toBeVisible()
    unmount()
    server?.stop()

    open({}, 'sr', 'moderator', ['queue:results'])

    await expectFrontPage()
    expect(must(server, 'a server').asked.filter((one) => one.path === '/api/pricing/standing')).toEqual([])
  })
})

describe('the history of a row', () => {
  const CHANGES = {
    regular: [
      aChange('regular', { rsd: 4500 }, {}, { changedBy: 'Nikola Minić' }),
      aChange('regular', { rsd: 4500, eur: 38, label: 'Decembar' }, { rsd: 4500 }, { changedAt: '2026-12-24T09:05:00Z' }),
    ],
    processing: [aChange('processing', { eur: 2 }, {})],
  }
  const lines = (window: HTMLElement) =>
    within(window)
      .getAllByRole('row')
      .slice(1)
      .map((row) => [...row.children].map((cell) => [...cell.childNodes].filter((one) => !(one instanceof Element && one.classList.contains('price-history__label'))).map((one) => one.textContent).join('')))

  it('says when, who, from what to what, and last what stood before the first change there is a record of', async () => {
    const { user } = open({ changes: CHANGES, rows: CHANGED })

    await user.click(within(await rowOf('1. do 31. decembra')).getByRole('button', { name: 'Istorija izmena: 1. do 31. decembra' }))

    const window = await screen.findByRole('dialog', { name: 'Istorija izmena: 1. do 31. decembra' })

    await within(window).findByRole('table')
    expect(heads(window)).toEqual(['Kada', 'RSD', 'EUR', 'Ko'])
    expect(lines(window)).toEqual([
      ['10.02.2027. 00:30', '4.500 →postalo 4.800', '40', 'Nikola Minić'],
      ['24.12.2026. 10:05Naziv: "Decembar" → "1. do 31. decembra"', '4.500', '38 →postalo 40', 'Mila Petrović'],
      ['do tada', '4.500', '38', 'nije zabeleženo'],
    ])
    expect(within(window).getByText(/^Upisuje se i promena naziva/)).toBeVisible()
    expect(within(window).getAllByRole('button').map((one) => one.textContent)).toEqual(['Zatvori'])
    await user.click(within(window).getByRole('button', { name: 'Zatvori' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(await rowOf('1. do 31. decembra')).getByRole('button', { name: 'Istorija izmena: 1. do 31. decembra' })).toHaveFocus()
  })

  it('opens from the day of the last change too, and gives the focus back to it', async () => {
    const { user } = open({ changes: CHANGES, rows: CHANGED })
    const day = within(await rowOf('1. do 31. decembra')).getByRole('button', { name: '10. 2. 2027. Istorija izmena: 1. do 31. decembra' })

    await user.click(day)
    await screen.findByRole('dialog', { name: 'Istorija izmena: 1. do 31. decembra' })
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(day).toHaveFocus()
  })

  it('has no column of dinars for the charge, which has no price in them', async () => {
    const { user } = open({ changes: CHANGES })

    await user.click(within(await rowOf('Taksa za obradu plaćanja')).getByRole('button', { name: /^Istorija/ }))

    const window = await screen.findByRole('dialog')

    await within(window).findByRole('table')
    expect(heads(window)).toEqual(['Kada', 'EUR', 'Ko'])
    expect(lines(window)).toEqual([
      ['10.02.2027. 00:30', '2 →postalo 3', 'Mila Petrović'],
      ['do tada', '2', 'nije zabeleženo'],
    ])
  })

  it('says of a row nobody has changed since that its history begins with its introduction, and not that it never changed', async () => {
    const { user } = open()

    await user.click(within(await rowOf('21. do 30. novembra')).getByRole('button', { name: /^Istorija/ }))

    const window = await screen.findByRole('dialog')

    expect(await within(window).findByText('Za ovaj red još nema zabeleženih izmena. Istorija se beleži od svog uvođenja, pa ranijih izmena u njoj nema.')).toBeVisible()
    expect(within(window).queryByRole('table')).toBeNull()
  })

  it('says that it could not be read, and asks again', async () => {
    let failing = true
    const { user } = open({ changes: CHANGES, answering: (path) => (failing && path.endsWith('/changes') ? answeredWith(500) : null) })

    await user.click(within(await rowOf('1. do 31. decembra')).getByRole('button', { name: /^Istorija/ }))

    const window = await screen.findByRole('dialog')
    const again = await within(window).findByRole('button', { name: 'Pokušaj ponovo: Istorija izmena' })

    failing = false
    await user.click(again)
    await waitFor(() => expect(within(window).getByRole('table')).toBeVisible())
  })
})
