import { configure, fireEvent, getConfig, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { inputElement } from '../../test/at'
import { renderAt } from '../../test/render'
import { refused, serverThat, type Asked } from '../../test/serverAnswers'
import { setupUser } from '../../test/user'
import { STATEMENT_LINES, STATEMENTS } from './statement'

/**
 * THE BANK STATEMENT ON THE PAYMENTS SCREEN (owner, 24.10.2026, PDL „Učitavanje izvoda iz banke na
 * ekranu Uplate"): the file is sent to the server, which reads it, books what qualifies and says so,
 * and the list under the box shows every payment that still waits and whom it may be about.
 *
 * <p>The cases of the box that stood in `pages/adminFlows.test.tsx` moved here with it, because the
 * box now speaks to a route and every one of them needs a server in front.
 */

/**
 * THE CLOCK OF A CASE OF THIS FILE, which is Vitest's own when nothing sets another, and every wait here
 * is given half of it (`btl/CLAUDE.md`, section 25, and `saveWhileSaving.test.tsx`, the precedent). Left
 * at `test/setup.ts`'s `SLOW`, a wait for a sentence that never comes outlives the case, and the case
 * ends on its clock instead of on its assertion: measured 25.10.2026, a mutation that stopped the list
 * from being read again ended in „Test timed out in 5000ms", which is no measurement.
 */
const A_CASE_HAS = 5_000

configure({ asyncUtilTimeout: A_CASE_HAS / 2 })

const PAYMENTS = '/sr/administracija/verifikacija/uplate'

const DUSKO = { competitorId: 4, memberNumber: '000004', firstName: 'Duško', lastName: 'Kunić', city: 'Beograd' }

function aLine(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    id: 1,
    dated: '2026-10-23',
    statement: 1,
    position: 1,
    payer: 'DUŠKO KUNIĆ, KRALJA PETRA 1, BEOGRAD',
    payerAccount: '200-0000000000001-11',
    amount: 4200,
    currency: 'RSD',
    paymentCode: '289',
    purpose: 'Članarina za 2027. godinu',
    reference: null,
    season: 2027,
    state: 'waiting',
    member: null,
    candidates: [],
    waitsBecause: 'noReference',
    ...overrides,
  }
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
}

let stop = (): void => {}

afterEach(() => {
  stop()
})

/** A server for the two addresses of the statement; everything else goes on to the disc. */
function aServer(answers: { lines?: unknown[]; taken?: () => Response }): Asked[] {
  const server = serverThat((path, init) => {
    if (path === STATEMENT_LINES) {
      return json(answers.lines ?? [])
    }

    if (path === STATEMENTS && init?.method === 'POST') {
      return answers.taken === undefined ? null : answers.taken()
    }

    return null
  })

  stop = server.stop

  return server.asked
}

function sentStatements(asked: Asked[]): Asked[] {
  return asked.filter((one) => one.path === STATEMENTS && one.init?.method === 'POST')
}

const A_PDF = (): File => new File(['%PDF-1.7'], 'izvod-oktobar.pdf', { type: 'application/pdf' })

describe('the statement box', () => {
  it('sends the PDF as one part to the route and says what the server did with it', async () => {
    const asked = aServer({
      taken: () =>
        json({
          number: 1,
          dated: '2026-10-23',
          lines: [
            aLine({ id: 1, state: 'alreadyRecorded', member: DUSKO, waitsBecause: null }),
            aLine({ id: 2, payer: 'NEKO DRUGI', candidates: [] }),
          ],
        }),
    })
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    await user.upload(await screen.findByLabelText('Izaberi PDF izvoda'), A_PDF())

    expect(
      await screen.findByText(
        'Izvod broj 1 od 23.10.2026. je učitan. Ništa se ne knjiži samo od sebe. Uplate koje čekaju tvoju potvrdu: 1,' +
          ' a među njima je pouzdano uparenih: 0. Uplate koje su već bile evidentirane: 1.',
      ),
    ).toBeVisible()
    expect(screen.getByText('Već evidentirano: Duško Kunić (000004), Beograd, sezona 2027')).toBeVisible()

    const sent = sentStatements(asked)

    expect(sent).toHaveLength(1)
    expect(sent[0]?.init?.body).toBeInstanceOf(FormData)
  })

  it('says it is reading the statement while the server has not answered', async () => {
    let answer = (_taken: Response): void => {}
    const server = serverThat((path, init) =>
      path === STATEMENTS && init?.method === 'POST'
        ? new Promise<Response>((resolve) => {
            answer = resolve
          })
        : path === STATEMENT_LINES
          ? json([])
          : null,
    )
    stop = server.stop
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    await user.upload(await screen.findByLabelText('Izaberi PDF izvoda'), A_PDF())

    expect(await screen.findByText('Čitam izvod izvod-oktobar.pdf…')).toBeVisible()

    answer(json({ number: 5, dated: '2026-10-27', lines: [] }))

    expect(await screen.findByText(/Izvod broj 5 od 27\.10\.2026\. je učitan/)).toBeVisible()
    expect(screen.queryByText(/Čitam izvod/)).not.toBeInTheDocument()
  })

  it('takes a real PDF whose type the machine never wrote down', async () => {
    const asked = aServer({ taken: () => json({ number: 2, dated: '2026-10-24', lines: [] }) })
    renderAt(PAYMENTS, 'superadmin')

    /* Handed over rather than picked, because `user.upload` matches `accept` against the type alone;
       a browser matches the extension as well, so a `.pdf` with no type does reach the screen there. */
    fireEvent.change(inputElement(await screen.findByLabelText('Izaberi PDF izvoda')), {
      target: { files: [new File(['%PDF-1.4 ...'], 'izvod.pdf', { type: '' })] },
    })

    expect(await screen.findByText(/Izvod broj 2 od 24\.10\.2026\. je učitan/)).toBeVisible()
    expect(sentStatements(asked)).toHaveLength(1)
  })

  it('refuses anything renamed to look like a statement, and sends nothing', async () => {
    const asked = aServer({})
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    // A spreadsheet with the extension changed, which is what a hurried administrator actually does.
    await user.upload(
      await screen.findByLabelText('Izaberi PDF izvoda'),
      new File(['ime;iznos'], 'izvod.pdf', { type: 'application/pdf' }),
    )

    expect(await screen.findByText(/mora biti PDF/)).toBeVisible()
    expect(sentStatements(asked)).toEqual([])
  })

  it('refuses a file that is not a statement handed over anyway, and sends nothing', async () => {
    const asked = aServer({})
    renderAt(PAYMENTS, 'superadmin')

    /* `accept` already turns a CSV away in the dialog, and `user.upload` honours that, so the one case
       worth testing is somebody choosing "all files" and handing over a CSV anyway. */
    fireEvent.change(inputElement(await screen.findByLabelText('Izaberi PDF izvoda')), {
      target: { files: [new File(['ime;iznos'], 'izvod.csv', { type: 'text/csv' })] },
    })

    expect(await screen.findByText(/mora biti PDF/)).toBeVisible()
    expect(sentStatements(asked)).toEqual([])
  })

  it('asks the dialog for PDFs only', async () => {
    aServer({})
    renderAt(PAYMENTS, 'superadmin')

    expect(await screen.findByLabelText('Izaberi PDF izvoda')).toHaveAttribute('accept', 'application/pdf')
  })

  it('replaces what it said last time rather than piling messages up', async () => {
    aServer({ taken: () => json({ number: 3, dated: '2026-10-25', lines: [] }) })
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    const pick = await screen.findByLabelText('Izaberi PDF izvoda')

    await user.upload(pick, A_PDF())
    expect(await screen.findByText(/Izvod broj 3/)).toBeVisible()

    await user.upload(pick, new File(['ne pdf'], 'drugi.pdf', { type: 'application/pdf' }))
    expect(await screen.findByText(/mora biti PDF/)).toBeVisible()
    expect(screen.queryByText(/Izvod broj 3/)).not.toBeInTheDocument()
  })

  it('says nothing at all when the picking was called off', async () => {
    const asked = aServer({})
    renderAt(PAYMENTS, 'superadmin')

    /* Opening the dialog and closing it again fires the same event with an empty list. */
    fireEvent.change(inputElement(await screen.findByLabelText('Izaberi PDF izvoda')), {
      target: { files: [] },
    })

    expect(screen.queryByText(/je učitan|Čitam izvod/)).not.toBeInTheDocument()
    expect(screen.queryByText(/mora biti PDF/)).not.toBeInTheDocument()
    expect(sentStatements(asked)).toEqual([])
  })

  it('says the refusal of the server in its own words', async () => {
    aServer({ taken: () => refused('theStatementIsOfAnotherAccount') })
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    await user.upload(await screen.findByLabelText('Izaberi PDF izvoda'), A_PDF())

    expect(
      await screen.findByText(
        'Ovo je izvod drugog računa. Portal čita samo izvod računa 105-0000000003284-71.',
      ),
    ).toBeVisible()
    expect(screen.queryByText(/je učitan/)).not.toBeInTheDocument()
  })

  it('says so when it cannot read what the server answered', async () => {
    aServer({ taken: () => json({ number: 'jedan' }) })
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    await user.upload(await screen.findByLabelText('Izaberi PDF izvoda'), A_PDF())

    expect(await screen.findByText(/Izvod je primljen/)).toBeVisible()
  })

  /**
   * A STATEMENT THAT BOOKED A PAYMENT CHANGES WHO OWES, so the list is read again, as after an
   * activation; and what the box said about it is still there once the list is back.
   */
  it('reads what waits again after a statement, and says a line confirmed earlier is already booked', async () => {
    const asked = aServer({
      taken: () =>
        json({
          number: 4,
          dated: '2026-10-26',
          lines: [
            aLine({ state: 'booked', member: DUSKO, reference: '2027000004', waitsBecause: null }),
            aLine({ id: 2, state: 'credited', member: DUSKO, amount: 2400, waitsBecause: null }),
          ],
        }),
    })
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    await user.upload(await screen.findByLabelText('Izaberi PDF izvoda'), A_PDF())

    expect(await screen.findByText('Već proknjiženo: Duško Kunić (000004), Beograd, 4.200 RSD')).toBeVisible()
    /* AND A LINE CREDITED WHOLE TO THE BALANCE OF AN EXEMPT MEMBER (owner, 20.12.2026). */
    expect(screen.getByText('Upisano u balans: Duško Kunić (000004), Beograd, 2.400 RSD')).toBeVisible()
    await waitFor(() =>
      expect(asked.filter((one) => one.path === STATEMENT_LINES).length).toBeGreaterThanOrEqual(2),
    )
    expect(screen.getByText(/Izvod broj 4 od 26\.10\.2026\. je učitan/)).toBeVisible()
  })
})

describe('the payments that wait', () => {
  it('are listed with what the statement printed, why they wait and whom they may be about', async () => {
    aServer({
      lines: [
        aLine({
          id: 1,
          payer: 'ANA ANIĆ, ULICA 3',
          reference: '2027999999',
          waitsBecause: 'unknownReference',
          candidates: [
            { competitorId: 6, memberNumber: '000006', firstName: 'Ana', lastName: 'Anić', city: 'Beograd' },
            { competitorId: 7, memberNumber: null, firstName: 'Ana', lastName: 'Anić', city: 'Niš' },
          ],
        }),
        aLine({ id: 2, payer: 'SUPRUGA NIKOLIĆ', amount: 4100, payerAccount: null, paymentCode: null }),
      ],
    })
    renderAt(PAYMENTS, 'superadmin')

    const table = await screen.findByRole('table', { name: /Uplate sa izvoda koje čekaju potvrdu/ })
    const rows = within(table).getAllByRole('row')

    expect(rows).toHaveLength(3)

    const ana = within(rows[1] ?? table)

    expect(ana.getByText(/ANA ANIĆ, ULICA 3/)).toBeVisible()
    expect(ana.getByText('Račun 200-0000000000001-11')).toBeVisible()
    expect(ana.getByText('Poziv na broj 2027999999')).toBeVisible()
    expect(ana.getByText('Šifra plaćanja 289')).toBeVisible()
    expect(ana.getByText('Izvod broj 1 od 23.10.2026.')).toBeVisible()
    /* AND THE STATEMENT IN THE TITLE OF THE PURPOSE, where a desktop puts the words out of sight (the review of
       the drafts, 28.11.2026: „broj izvoda prelazi u title"). */
    expect(ana.getByText('Članarina za 2027. godinu').closest('td')).toHaveAttribute(
      'title',
      'Članarina za 2027. godinu\nIzvod broj 1 od 23.10.2026.',
    )
    expect(ana.getByText('Poziv na broj ne imenuje nijednog člana.')).toBeVisible()
    /* Neither namesake owes this season on the list the default answer serves, so neither can be chosen; both are
       still named under the box, and nothing says there is no suggestion. */
    expect(ana.getByText('predlog: Ana Anić (000006), Beograd')).toBeVisible()
    expect(ana.getByText('predlog: Ana Anić, Niš')).toBeVisible()
    expect(ana.queryByText('nema predloga')).not.toBeInTheDocument()

    const wife = within(rows[2] ?? table)

    expect(wife.getByText(/4\.100 RSD/)).toBeVisible()
    expect(wife.getByText('nema predloga')).toBeVisible()
    expect(wife.getByText('Uplata nema poziv na broj.')).toBeVisible()
    expect(wife.queryByText(/^Račun /)).not.toBeInTheDocument()
    expect(wife.queryByText(/^Šifra plaćanja/)).not.toBeInTheDocument()
  })

  it('say a reason the screen does not know in its own word, the way a refusal it does not know is said', async () => {
    aServer({ lines: [aLine({ waitsBecause: 'somethingNew' })] })
    renderAt(PAYMENTS, 'superadmin')

    expect(await screen.findByText('somethingNew')).toBeVisible()
  })

  it('are not drawn into a screen that has already gone', async () => {
    let answer = (_lines: Response): void => {}
    const server = serverThat((path) =>
      path === STATEMENT_LINES
        ? new Promise<Response>((resolve) => {
            answer = resolve
          })
        : null,
    )
    stop = server.stop

    const { unmount } = renderAt(PAYMENTS, 'superadmin')

    await screen.findByLabelText('Izaberi PDF izvoda')
    await waitFor(() => expect(server.asked.some((one) => one.path === STATEMENT_LINES)).toBe(true))
    unmount()
    answer(json([aLine({})]))

    await new Promise((settled) => setTimeout(settled, 0))
    expect(screen.queryByText(/čekaju potvrdu/)).not.toBeInTheDocument()
  })

  it('say so when none waits', async () => {
    aServer({ lines: [] })
    renderAt(PAYMENTS, 'superadmin')

    expect(await screen.findByText('Nijedna uplata sa izvoda ne čeka potvrdu.')).toBeVisible()
  })

  it('are not drawn at all when they could not be read', async () => {
    const server = serverThat((path) => (path === STATEMENT_LINES ? new Response(null, { status: 500 }) : null))
    stop = server.stop
    renderAt(PAYMENTS, 'superadmin')

    await screen.findByLabelText('Izaberi PDF izvoda')
    await waitFor(() => expect(server.asked.some((one) => one.path === STATEMENT_LINES)).toBe(true))

    expect(screen.queryByText(/čekaju potvrdu/)).not.toBeInTheDocument()
    expect(screen.queryByText('Nijedna uplata sa izvoda ne čeka potvrdu.')).not.toBeInTheDocument()
  })
})

/**
 * „POTVRDI" AND „NIJE ČLANARINA" (owner, 25.10.2026, PDL „Učitavanje izvoda: dva odgovora od 25.10.2026").
 *
 * <p>The list of who owes is served here with three members: Duško in dinars, whom the line suggests;
 * Ana in euro, whom the line also suggests and who cannot be booked from dinars; and Marko in dinars,
 * whom the line does not suggest, so that „Drugi član" has somebody to open who is not on the line.
 */
describe('a payment that waits, confirmed or set aside', () => {
  const DUE = {
    season: 2027,
    accounts: [
      { competitorId: 4, memberNumber: '000004', firstName: 'Duško', lastName: 'Kunić', city: 'Beograd',
        currency: 'RSD', expected: 4200, price: 4200, balance: 0 },
      { competitorId: 6, memberNumber: '000006', firstName: 'Ana', lastName: 'Anić', city: 'Zagreb',
        currency: 'EUR', expected: 38, price: 35, balance: 0 },
      { competitorId: 27, memberNumber: '000027', firstName: 'Marko', lastName: 'Marković', city: 'Niš',
        currency: 'RSD', expected: 4200, price: 4200, balance: 0 },
    ],
  }

  const ANA = { competitorId: 6, memberNumber: '000006', firstName: 'Ana', lastName: 'Anić', city: 'Zagreb' }

  function aServerOfPayments(lines: unknown[][], setAside: () => Response = () => new Response(null, { status: 204 })) {
    let read = 0
    const server = serverThat((path, init) => {
      if (path === '/api/payments' && (init?.method ?? 'GET') === 'GET') {
        return json(DUE)
      }

      if (path === '/api/payments' && init?.method === 'POST') {
        return new Response(JSON.stringify({ paymentId: 1 }), { status: 201 })
      }

      if (path === STATEMENT_LINES) {
        read += 1

        return json(lines[Math.min(read, lines.length) - 1] ?? [])
      }

      if (path.endsWith('/set-aside') && init?.method === 'POST') {
        return setAside()
      }

      return null
    })

    stop = server.stop

    return server.asked
  }

  const WAITING = aLine({ id: 7, amount: 4200, candidates: [DUSKO, ANA] })

  it('opens the suggested member’s row with the line’s amount written in, and books it there naming the line', async () => {
    const asked = aServerOfPayments([[WAITING]])
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    /* THE ONE SUGGESTED MEMBER WHO CAN BE CHOSEN IS IN THE BOX BEFORE ANYBODY TOUCHES IT (O9, 28.11.2026), said
       to be the suggestion, and Ana, suggested and in euro, is named under it and is in no list. */
    expect(await screen.findByRole('combobox', { name: 'Član za ovu uplatu' })).toHaveValue(
      'Duško Kunić (000004), Beograd',
    )
    expect(screen.getByRole('combobox', { name: 'Član za ovu uplatu' })).toHaveAccessibleDescription(
      'predlog po imenu uplatioca predlog: Ana Anić (000006), Zagreb',
    )
    /* AND NO DESCRIPTION OF THE EMPTY BOX BESIDE IT: „Ime ili članski broj” is the rows of results' alone (PDL
       04.12.2026, review of PR 871). */
    expect(screen.getByRole('combobox', { name: 'Član za ovu uplatu' })).not.toHaveAttribute('placeholder')

    await user.click(screen.getByRole('button', { name: 'Potvrdi: Duško Kunić (000004), Beograd' }))

    /* „POTVRDI" OPENS AND BOOKS NOTHING (owner, 26.11.2026: „otvara članov red sa upisanim iznosom"): no payment
       has gone to the server by the press, only by „Aktiviraj" below. */
    expect(asked.filter((one) => one.path === '/api/payments' && one.init?.method === 'POST')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: /Potvrdi: Ana Anić/ })).not.toBeInTheDocument()
    expect(
      screen.getByText(
        'Otvoren je red za uplatu sa izvoda: DUŠKO KUNIĆ, KRALJA PETRA 1, BEOGRAD, 4.200 RSD. Proveri iznos i pritisni Aktiviraj.',
      ),
    ).toBeVisible()

    const table = screen.getByRole('table', { name: 'Uplate i aktivacija članova' })
    const rows = within(table).getAllByRole('row')

    expect(rows).toHaveLength(2)

    const field = within(rows[1] ?? table).getByLabelText(/Uplaćeno/)

    expect(field).toHaveValue('4200')
    expect(field).toHaveFocus()

    await user.click(within(rows[1] ?? table).getByRole('button', { name: 'Aktiviraj' }))

    await waitFor(() => expect(asked.some((one) => one.path === '/api/payments' && one.init?.method === 'POST')).toBe(true))

    const sent = asked.find((one) => one.path === '/api/payments' && one.init?.method === 'POST')

    expect(JSON.parse(String(sent?.init?.body))).toEqual({
      competitorId: 4,
      received: 4200,
      useTheBalance: true,
      method: 'ips',
      reference: null,
      statementLine: 7,
    })
  })

  /** PARAS ARE NOT FOLLOWED (owner, 26.10.2026): a line of 4.200,50 opens the row with 4.200 in it. */
  it('writes a line with paras into the row in whole dinars, rounded down, and books that', async () => {
    const asked = aServerOfPayments([[{ ...WAITING, amount: 4200.5 }]])
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    await user.click(await screen.findByRole('button', { name: 'Potvrdi: Duško Kunić (000004), Beograd' }))

    const rows = within(screen.getByRole('table', { name: 'Uplate i aktivacija članova' })).getAllByRole('row')

    expect(within(rows[1] ?? document.body).getByLabelText(/Uplaćeno/)).toHaveValue('4200')

    await user.click(within(rows[1] ?? document.body).getByRole('button', { name: 'Aktiviraj' }))
    await waitFor(() => expect(asked.some((one) => one.path === '/api/payments' && one.init?.method === 'POST')).toBe(true))

    const sent = asked.find((one) => one.path === '/api/payments' && one.init?.method === 'POST')

    expect(JSON.parse(String(sent?.init?.body))).toMatchObject({ received: 4200, statementLine: 7 })
  })

  /**
   * ALREADY RECORDED AND STILL ON THE LIST (owner, 26.10.2026): marked so, with whom, and with „Nije
   * članarina" and nothing else, because there is nothing to book.
   */
  it('keeps a line already recorded on the list, marked, with only „Nije članarina"', async () => {
    aServerOfPayments([[aLine({ id: 9, state: 'alreadyRecorded', member: DUSKO, candidates: [], waitsBecause: null })]])
    renderAt(PAYMENTS, 'superadmin')

    const table = await screen.findByRole('table', { name: /Uplate sa izvoda koje čekaju potvrdu/ })
    const row = within(within(table).getAllByRole('row')[1] ?? table)

    expect(row.getByText('Već evidentirano: Duško Kunić (000004), Beograd, sezona 2027')).toBeVisible()
    expect(row.getByRole('button', { name: 'Nije članarina' })).toBeVisible()
    expect(row.queryByRole('button', { name: /Potvrdi/ })).not.toBeInTheDocument()
    expect(row.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('lets the opened row go and shows everybody again', async () => {
    aServerOfPayments([[WAITING]])
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    await user.click(await screen.findByRole('button', { name: 'Potvrdi: Duško Kunić (000004), Beograd' }))
    await user.click(screen.getByRole('button', { name: 'Prikaži sve' }))

    expect(within(screen.getByRole('table', { name: 'Uplate i aktivacija članova' })).getAllByRole('row')).toHaveLength(4)
    expect(screen.queryByText(/Otvoren je red/)).not.toBeInTheDocument()
  })

  /**
   * THE FOCUS AFTER „Prikaži sve" (owner, 04.12.2026): it goes to the search box, as after an activation, and
   * not to the document where the button's own leaving left it. The first assertions are the other half: while
   * the row is open the focus is in its „Uplaćeno" field and NOT in the box, so reaching the box afterwards is
   * done by the button and not by the state the case started in.
   */
  it('puts the focus in the search box when „Prikaži sve" closes the opened row', async () => {
    const asked = aServerOfPayments([[WAITING]])
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    const search = 'Pretraga po članskom broju, imenu ili prezimenu'

    /* Something typed in the search first, which a list read again would lose (review of PR 873, below). */
    await user.type(await screen.findByRole('searchbox', { name: search }), 'Kunić')
    await user.click(await screen.findByRole('button', { name: 'Potvrdi: Duško Kunić (000004), Beograd' }))

    expect(screen.getByLabelText(/Uplaćeno/)).toHaveFocus()
    expect(screen.getByRole('searchbox', { name: search })).not.toHaveFocus()

    const readsOfTheList = () => asked.filter((one) => one.path === '/api/payments' && (one.init?.method ?? 'GET') === 'GET').length
    const readBefore = readsOfTheList()

    await user.click(screen.getByRole('button', { name: 'Prikaži sve' }))

    expect(screen.queryByRole('button', { name: 'Prikaži sve' })).not.toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: search })).toHaveFocus()
    expect(document.body).not.toHaveFocus()

    /* AND THE FOCUS IS THE BUTTON'S, NOT A LIST DRAWN AGAIN (review of PR 873): the box also takes the focus when the list
       is read again after an activation (`afterAnActivation`), so a „Prikaži sve" that read the list again would pass the
       assertions above while losing what was typed in the search and chosen on the other lines of the statement. The list
       is not asked for again, and the words in the search stay. */
    await waitFor(() => expect(screen.getByRole('searchbox', { name: search })).toHaveValue('Kunić'))
    expect(readsOfTheList()).toBe(readBefore)
  })

  /**
   * ANOTHER MEMBER IS CHOSEN IN THE SAME BOX AND OPENED BY THE SAME TICK (owner, 28.11.2026, O9: „predlog po imenu i
   * „Drugi član” postaju jedan izbor člana sa jednom kvačicom „Potvrdi”"), which keeps what 26.11.2026 decided of
   * it: „isti znak i ista reč kao kod predloženog člana […]; neaktivno dok član nije izabran." Named for the member
   * chosen, the words under the box say he is another member, and the row it opens is his.
   */
  it('opens another member’s row by the same tick, chosen in the same box', async () => {
    aServerOfPayments([[WAITING]])
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    const box = await screen.findByRole('combobox', { name: 'Član za ovu uplatu' })
    const suggested = screen.getByRole('button', { name: 'Potvrdi: Duško Kunić (000004), Beograd' })
    const drawing = suggested.innerHTML

    /* A NAME TYPED IS NOBODY UNTIL ONE IS CHOSEN, as on the panel of a team: the tick is off, and said so. */
    await user.clear(box)
    await user.type(box, 'Mar')

    expect(screen.getByRole('button', { name: 'Potvrdi: otvara članov red sa upisanim iznosom' })).toBeDisabled()
    expect(box).toHaveAccessibleDescription(/predlog po imenu uplatioca nije izabran/)

    await user.click(await screen.findByRole('option', { name: 'Marko Marković (000027), Niš' }))

    const tick = screen.getByRole('button', { name: 'Potvrdi: Marko Marković (000027), Niš' })

    expect(tick).toBeEnabled()
    expect(tick.innerHTML).toBe(drawing)
    expect(box).toHaveAccessibleDescription(/^drugi član/)
    expect(screen.getAllByRole('button', { name: /^Potvrdi/ })).toHaveLength(1)

    await user.click(tick)

    const rows = within(screen.getByRole('table', { name: 'Uplate i aktivacija članova' })).getAllByRole('row')

    expect(rows).toHaveLength(2)
    expect(within(rows[1] ?? document.body).getByText(/Marko Marković/)).toBeVisible()
    expect(within(rows[1] ?? document.body).getByLabelText(/Uplaćeno/)).toHaveValue('4200')
  })

  /**
   * ONE LIST, EVERY MEMBER IN IT ONCE, THE SUGGESTED ONES FIRST (the guard of the review of PR 843, 28.11.2026, kept
   * in the shape of O9: one member, one row of the list). Ana, suggested and in euro, is in no list, because the line
   * is dinars; Duško, suggested, comes before Marko, who is not.
   */
  it('offers every member who owes in the line’s money once, the suggested member first', async () => {
    aServerOfPayments([[WAITING]])
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    await user.click(await screen.findByRole('combobox', { name: 'Član za ovu uplatu' }))

    expect(within(await screen.findByRole('listbox', { name: 'Ponuđeni članovi' })).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Duško Kunić (000004), Beograd',
      'Marko Marković (000027), Niš',
    ])
  })

  it('sets a line aside, and the list that waits is read again without it', async () => {
    const asked = aServerOfPayments([[WAITING], []])
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    await user.click(await screen.findByRole('button', { name: 'Nije članarina' }))

    expect(await screen.findByText('Nijedna uplata sa izvoda ne čeka potvrdu.')).toBeVisible()
    expect(asked.filter((one) => one.path === '/api/statements/lines/7/set-aside')).toHaveLength(1)
  })

  it('says why a line could not be set aside, and keeps it', async () => {
    aServerOfPayments([[WAITING]], () => refused('theStatementLineIsSettled', 409))
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    await user.click(await screen.findByRole('button', { name: 'Nije članarina' }))

    expect(await screen.findByText('Ova stavka izvoda je već zatvorena. Osveži stranicu.')).toBeVisible()
    expect(screen.getByText(/DUŠKO KUNIĆ, KRALJA PETRA 1/)).toBeVisible()
  })

  it('sends one setting aside for two presses fired at once', async () => {
    let answer = (_done: Response): void => {}
    const server = serverThat((path, init) => {
      if (path === STATEMENT_LINES) {
        return json([WAITING])
      }

      if (path.endsWith('/set-aside') && init?.method === 'POST') {
        return new Promise<Response>((resolve) => {
          answer = resolve
        })
      }

      return path === '/api/payments' ? json(DUE) : null
    })
    stop = server.stop
    renderAt(PAYMENTS, 'superadmin')

    const press = await screen.findByRole('button', { name: 'Nije članarina' })

    fireEvent.click(press)
    fireEvent.click(press)
    await waitFor(() => expect(server.asked.filter((one) => one.path.endsWith('/set-aside'))).toHaveLength(1))
    expect(press).toHaveAttribute('aria-disabled', 'true')

    answer(new Response(null, { status: 204 }))
    await waitFor(() => expect(press).not.toHaveAttribute('aria-disabled'))
    expect(server.asked.filter((one) => one.path.endsWith('/set-aside'))).toHaveLength(1)
  })
})

/**
 * THE SCREEN AS THE OWNER APPROVED IT ON 28.11.2026 (PDL, „Ekrani su odobreni i gradnja kreće"): one choice of a
 * member on a line (O9), the words under it, the arrow of a line on a telephone, the two links to the parts of the
 * screen, and the count in the heading of who is not a member yet.
 *
 * <p>Every axis of the box is set apart in the answer, so a right and a wrong source of the same value never give
 * the same screen: two lines that suggest two different members, two namesakes who both owe, a reference that names
 * the member and one that names nobody, and a member the search leaves alone among several.
 */
describe('the one choice of a member on a line, and the shape of the screen', () => {
  const MARKO = { competitorId: 27, memberNumber: '000027', firstName: 'Marko', lastName: 'Marković', city: 'Niš' }
  const KOSTA = { competitorId: 50, memberNumber: '', firstName: 'Konstantin', lastName: 'Obrenović', city: 'Kragujevac' }
  const KOSTA_TOO = { competitorId: 17, memberNumber: '000017', firstName: 'Konstantin', lastName: 'Obrenović', city: 'Novi Sad' }

  const owing = (one: typeof DUSKO) => ({ ...one, currency: 'RSD', expected: 4200, price: 4200, balance: 0 })

  const DUE = { season: 2027, accounts: [owing(DUSKO), owing(MARKO), owing(KOSTA), owing(KOSTA_TOO)] }

  function aServerOfLines(lines: unknown[]): Asked[] {
    const server = serverThat((path, init) => {
      if (path === '/api/payments' && (init?.method ?? 'GET') === 'GET') {
        return json(DUE)
      }

      return path === STATEMENT_LINES ? json(lines) : null
    })

    stop = server.stop

    return server.asked
  }

  const boxOf = (row: HTMLElement) => within(row).getByRole('combobox', { name: 'Član za ovu uplatu' })

  async function linesOnTheScreen(): Promise<HTMLElement[]> {
    const table = await screen.findByRole('table', { name: /Uplate sa izvoda koje čekaju potvrdu/ })

    return within(table).getAllByRole('row').slice(1)
  }

  it('fills each box from its own line, and each tick opens its own line’s member', async () => {
    /* Two lines, two suggestions: Duško's line first, Marko's second, so a box filled from the first line of the list
       would show Duško twice. */
    aServerOfLines([
      aLine({ id: 1, candidates: [DUSKO] }),
      aLine({ id: 2, payer: 'MARKOVIĆ MARKO', amount: 4100, candidates: [MARKO] }),
    ])
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    const [duskos, markos] = await linesOnTheScreen()

    expect(boxOf(duskos ?? document.body)).toHaveValue('Duško Kunić (000004), Beograd')
    expect(boxOf(markos ?? document.body)).toHaveValue('Marko Marković (000027), Niš')

    await user.click(within(markos ?? document.body).getByRole('button', { name: 'Potvrdi: Marko Marković (000027), Niš' }))

    const rows = within(screen.getByRole('table', { name: 'Uplate i aktivacija članova' })).getAllByRole('row')

    expect(rows).toHaveLength(2)
    expect(within(rows[1] ?? document.body).getByText(/Marko Marković/)).toBeVisible()
    expect(within(rows[1] ?? document.body).getByLabelText(/Uplaćeno/)).toHaveValue('4100')
  })

  it('chooses nobody for two namesakes who both owe, and offers both of them first', async () => {
    aServerOfLines([aLine({ id: 5, payer: 'OBRENOVIĆ KONSTANTIN', candidates: [KOSTA, KOSTA_TOO] })])
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    const [line] = await linesOnTheScreen()
    const box = boxOf(line ?? document.body)

    expect(box).toHaveValue('')
    expect(box).toHaveAccessibleDescription('2 predloga po imenu, nijedan nije izabran')
    expect(within(line ?? document.body).getByRole('button', { name: /^Potvrdi/ })).toBeDisabled()

    await user.click(box)

    expect(within(await screen.findByRole('listbox', { name: 'Ponuđeni članovi' })).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Konstantin Obrenović, Kragujevac',
      'Konstantin Obrenović (000017), Novi Sad',
      'Duško Kunić (000004), Beograd',
      'Marko Marković (000027), Niš',
    ])

    await user.click(screen.getByRole('option', { name: 'Konstantin Obrenović (000017), Novi Sad' }))

    /* A namesake chosen by hand is still the line's suggestion, not another member. */
    expect(box).toHaveAccessibleDescription('predlog po imenu uplatioca')
  })

  it('says where the member in the box came from by whom it holds, not by whether it was filled', async () => {
    aServerOfLines([aLine({ id: 1, candidates: [DUSKO] })])
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    const [line] = await linesOnTheScreen()
    const box = boxOf(line ?? document.body)

    expect(box).toHaveAccessibleDescription('predlog po imenu uplatioca')

    await user.click(box)
    await user.click(await screen.findByRole('option', { name: 'Marko Marković (000027), Niš' }))

    expect(box).toHaveAccessibleDescription('drugi član')

    await user.click(box)
    await user.click(await screen.findByRole('option', { name: 'Duško Kunić (000004), Beograd' }))

    expect(box).toHaveAccessibleDescription('predlog po imenu uplatioca')
  })

  it('names the reference as the source where it names the member, and the name where it names nobody', async () => {
    aServerOfLines([
      aLine({ id: 1, reference: '2027000004', waitsBecause: 'notTheExpectedAmount', amount: 4000, candidates: [DUSKO] }),
      aLine({ id: 2, reference: '2027999999', waitsBecause: 'unknownReference', candidates: [MARKO] }),
    ])
    renderAt(PAYMENTS, 'superadmin')

    const [byReference, byName] = await linesOnTheScreen()

    expect(boxOf(byReference ?? document.body)).toHaveAccessibleDescription('predlog po pozivu na broj')
    expect(boxOf(byName ?? document.body)).toHaveAccessibleDescription('predlog po imenu uplatioca')

    /* And a name typed over it, chosen by nobody yet, says the same source and that it is not chosen. */
    await setupUser().type(boxOf(byReference ?? document.body), 'x')

    expect(boxOf(byReference ?? document.body)).toHaveAccessibleDescription('predlog po pozivu na broj nije izabran')
  })

  it('opens the details of one line by its arrow, and of no other', async () => {
    aServerOfLines([aLine({ id: 1, candidates: [DUSKO] }), aLine({ id: 2, candidates: [MARKO] })])
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    const [first, second] = await linesOnTheScreen()
    const arrow = within(first ?? document.body).getByRole('button', { name: 'Prikaži podatke uplate' })
    const other = within(second ?? document.body).getByRole('button', { name: 'Prikaži podatke uplate' })

    expect(arrow).toHaveAttribute('aria-expanded', 'false')

    await user.click(arrow)

    expect(arrow).toHaveAttribute('aria-expanded', 'true')
    expect(arrow).toHaveAccessibleName('Sakrij podatke uplate')
    expect(first).toHaveClass('statement__line--open')
    expect(other).toHaveAttribute('aria-expanded', 'false')
    expect(second).not.toHaveClass('statement__line--open')

    /* And what it opens is this line's own purpose. */
    const controlled = document.getElementById(arrow.getAttribute('aria-controls') ?? '')

    expect(controlled?.closest('tr')).toBe(first)
    expect(controlled).toHaveTextContent(/Članarina za 2027\. godinu/)
    expect(document.getElementById(other.getAttribute('aria-controls') ?? '')?.closest('tr')).toBe(second)

    await user.click(arrow)

    expect(arrow).toHaveAttribute('aria-expanded', 'false')
  })

  it('leads its two links to the two headings of the screen', async () => {
    aServerOfLines([aLine({ id: 1, candidates: [DUSKO] })])
    renderAt(PAYMENTS, 'superadmin')

    await linesOnTheScreen()

    const statement = screen.getByRole('link', { name: 'Izvod' })
    const due = screen.getByRole('link', { name: 'Nisu članovi' })

    expect(document.querySelector(statement.getAttribute('href') ?? 'nothing')).toBe(
      screen.getByRole('heading', { level: 2, name: /Uplate sa izvoda koje čekaju potvrdu/ }),
    )
    expect(document.querySelector(due.getAttribute('href') ?? 'nothing')).toBe(
      screen.getByRole('heading', { level: 2, name: /Nisu članovi za sezonu 2027/ }),
    )
  })

  it('counts in the heading the members the search leaves, once', async () => {
    aServerOfLines([])
    const user = setupUser()
    renderAt(PAYMENTS, 'superadmin')

    expect(await screen.findByRole('heading', { level: 2, name: 'Nisu članovi za sezonu 2027 4' })).toBeVisible()

    await user.type(screen.getByLabelText('Pretraga po članskom broju, imenu ili prezimenu'), 'Obrenović')

    expect(screen.getByRole('heading', { level: 2, name: 'Nisu članovi za sezonu 2027 2' })).toBeVisible()
    /* Said in the heading and nowhere else on the screen (the review of the drafts: „ostaje samo u naslovu celine"). */
    expect(screen.getAllByText('2', { selector: '.member *' })).toHaveLength(1)
  })
})

describe('what a case of this file may end in', () => {
  it('is an assertion and never its own clock: every wait is given less time than a case has', () => {
    expect(getConfig().asyncUtilTimeout).toBeLessThan(A_CASE_HAS)
  })
})
