import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { getConfig } from '@testing-library/dom'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { arrivedResource, loadResource } from '../../data/client'
import { forgetTheRosterChoice } from '../../session/theRosterChoiceOfTheReader'
import { must } from '../../test/at'
import { renderAt } from '../../test/render'
import { did } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { ADDRESS, bodyOf, json, sample, serving, theRosterRow, written } from '../../test/theRosterScreen'
import { WHAT_READS_OR_SHOWS_ACTIVE } from './whatActiveMoves'

/**
 * THE WINDOWS OF „TAKMIČARI” ABOUT MONEY AND WHAT LEAVES THEM (phase 5d, the review of PR 966): the payment over an
 * exemption in „Sve sezone” (owner, 22.12.2026, „Dugme u prozor Članstvo”), the lines of a statement, the focus after one
 * leaves, and what every window of the screen does while its request is out.
 */

/* Every wait has half of what a case has, so one that never comes is told by its own assertion (btl, section 25). */
const waitsOf = getConfig().asyncUtilTimeout

beforeAll(() => {
  configure({ asyncUtilTimeout: SLOW / 2 })
})

afterAll(() => {
  configure({ asyncUtilTimeout: waitsOf })
})

beforeEach(forgetTheRosterChoice)

type User = ReturnType<typeof setupUser>

/** A line of a statement about Milica, unless the case says otherwise. */
function aLine(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 7,
    dated: '2026-12-17',
    statement: 3,
    position: 1,
    payer: 'MILICA TASIC',
    payerAccount: null,
    amount: 4800,
    currency: 'RSD',
    paymentCode: '289',
    purpose: 'Clanarina 2027',
    reference: null,
    season: 2027,
    state: 'waiting',
    member: null,
    candidates: [MILICA],
    waitsBecause: 'reliable',
    ...overrides,
  }
}

const MILICA = { competitorId: 108, memberNumber: null, firstName: 'Milica', lastName: 'Tasić', city: 'Subotica' }
/* The same name in another town, which only the town tells apart. */
const NAMESAKE = { competitorId: 110, memberNumber: null, firstName: 'Milica', lastName: 'Tasić', city: 'Sombor' }
/* Petar holds the season on sale, so he owes nothing; Ana holds none and pays in euro. */
const PETAR = { competitorId: 105, memberNumber: '000027', firstName: 'Petar', lastName: 'Lazić', city: 'Beograd' }
const ANA = { competitorId: 106, memberNumber: '000030', firstName: 'Ana', lastName: 'Kovač', city: 'Zagreb' }

/** The served sample with Sara of Milica's name, so two namesakes owe. */
function withTheNamesake() {
  return sample((rows) =>
    rows.map((one) => (one.competitorId === 110 ? { ...one, firstName: 'Milica', lastName: 'Tasić', city: 'Sombor', tasks: [] } : one)),
  )
}

async function theStatement(user: User): Promise<HTMLElement> {
  await screen.findByRole('table', { name: 'Takmičari (administracija)' })
  await user.click(screen.getByRole('button', { name: 'Import izvoda' }))

  const sheet = await screen.findByRole('dialog', { name: 'Import izvoda' })

  await waitFor(() => {
    expect(within(sheet).queryAllByRole('listitem').length).toBeGreaterThan(0)
  })

  return sheet
}

function lineOf(sheet: HTMLElement, payer: string): HTMLElement {
  return must(
    within(sheet)
      .getAllByRole('listitem')
      .find((one) => one.textContent.includes(payer)),
    payer,
  )
}

describe('the payment over an exemption (owner, 22.12.2026)', () => {
  /* Stevan is exempt for the season on sale. His expected sum, his fee and his balance are changed so that the amount
     typed, the sum missing and the sum expected are three numbers. */
  function stevan(balance = 0) {
    return sample((rows) => rows.map((one) => (one.competitorId === 101 ? { ...one, expected: 4800, price: 4500, balance } : one)))
  }

  async function theSheet(user: User): Promise<HTMLElement> {
    await user.click(within(await theRosterRow(user, 'Stevan Ilić')).getByRole('button', { name: 'Sve sezone' }))

    const seasons = await screen.findByRole('dialog', { name: 'Sve sezone: Stevan Ilić' })

    await user.click(within(seasons).getByRole('button', { name: 'Upiši uplatu' }))

    return screen.findByRole('dialog', { name: 'Upiši uplatu' })
  }

  it('sends the amount typed in one step over the exemption, and says the basis changed', async () => {
    const server = serving(stevan(), () => did())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theSheet(user)

    await user.type(within(sheet).getByRole('textbox', { name: 'Uplaćeno (RSD)' }), '4900')
    await user.click(within(sheet).getByRole('button', { name: 'Upiši uplatu' }))

    expect(await screen.findByText('Osnov članstva je promenjen.')).toBeVisible()
    expect(written(server.asked).map((one) => [one.path, one.init?.method])).toEqual([['/api/members/000003/membership', 'PUT']])
    expect(bodyOf(written(server.asked)[0]?.init)).toEqual({ from: 'feeExempt', to: 'payment', received: 4900, method: 'ips' })
    expect(screen.queryByRole('dialog')).toBeNull()

    server.stop()
  }, SLOW)

  it('asks before a shortfall, comes back on „Ne” with the sum kept, and sends it on „Da”', async () => {
    const server = serving(stevan(100), () => did())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theSheet(user)

    await user.type(within(sheet).getByRole('textbox', { name: 'Uplaćeno (RSD)' }), '4000')
    await user.click(within(sheet).getByRole('button', { name: 'Upiši uplatu' }))

    let asking = await screen.findByRole('dialog', { name: 'Prihvatam umanjen ukupan iznos?' })

    expect(asking.textContent).toContain('Stevan Ilić')
    expect(asking.textContent).toContain('700 RSD')
    await user.click(within(asking).getByRole('button', { name: 'Ne' }))

    const back = await screen.findByRole('dialog', { name: 'Upiši uplatu' })

    expect(within(back).getByRole('textbox', { name: 'Uplaćeno (RSD)' })).toHaveValue('4000')
    expect(written(server.asked)).toEqual([])

    await user.click(within(back).getByRole('button', { name: 'Upiši uplatu' }))
    asking = await screen.findByRole('dialog', { name: 'Prihvatam umanjen ukupan iznos?' })
    await user.click(within(asking).getByRole('button', { name: 'Da' }))

    await waitFor(() => expect(written(server.asked)).toHaveLength(1))
    expect(bodyOf(written(server.asked)[0]?.init)).toEqual({ from: 'feeExempt', to: 'payment', received: 4000, method: 'ips' })

    server.stop()
  }, SLOW)

  it('says an empty press and a refusal of the server, and keeps the sheet', async () => {
    const server = serving(stevan(), () => Response.json({ reason: 'theBasisHasChanged' }, { status: 409 }))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theSheet(user)

    await user.click(within(sheet).getByRole('button', { name: 'Upiši uplatu' }))
    expect(within(sheet).getByRole('textbox', { name: 'Uplaćeno (RSD)' })).toHaveAttribute('aria-invalid', 'true')
    expect(written(server.asked)).toEqual([])

    await user.type(within(sheet).getByRole('textbox', { name: 'Uplaćeno (RSD)' }), '4800')
    await user.click(within(sheet).getByRole('button', { name: 'Upiši uplatu' }))

    expect(await within(sheet).findByRole('alert')).toBeVisible()
    expect(screen.getByRole('dialog', { name: 'Upiši uplatu' })).toBe(sheet)

    server.stop()
  }, SLOW)

  /* The money is booked on the season on sale whatever the row said, so the button stands beside that season alone. */
  it('stands beside the season on sale alone, among two exempt seasons', async () => {
    const server = serving(
      sample(
        (rows) =>
          rows.map((one) =>
            one.competitorId === 101
              ? { ...one, memberships: [{ season: 2027, basis: 'feeExempt', ranked: true }, { season: 2028, basis: 'feeExempt', ranked: true }] }
              : one,
          ),
        2028,
      ),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await user.click(within(await theRosterRow(user, 'Stevan Ilić')).getByRole('button', { name: 'Sve sezone' }))

    const seasons = await screen.findByRole('dialog', { name: 'Sve sezone: Stevan Ilić' })
    const offered = within(seasons).getAllByRole('button', { name: 'Upiši uplatu' })

    expect(offered).toHaveLength(1)
    expect(must(offered[0]?.closest('li'), 'its season').textContent).toContain('2028')

    server.stop()
  }, SLOW)

  it('says an amount that cannot be read, and sends nothing', async () => {
    const server = serving(stevan(), () => did())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theSheet(user)

    await user.type(within(sheet).getByRole('textbox', { name: 'Uplaćeno (RSD)' }), '48,5abc')

    expect(within(sheet).getByText('Iznos unesi samo ciframa, bez tačaka i zareza.')).toBeVisible()
    await user.click(within(sheet).getByRole('button', { name: 'Upiši uplatu' }))
    expect(written(server.asked)).toEqual([])

    server.stop()
  }, SLOW)

  it('is offered on an exemption of the season on sale and on no payment', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await user.click(within(await theRosterRow(user, 'Petar Lazić')).getByRole('button', { name: 'Sve sezone' }))

    const seasons = await screen.findByRole('dialog', { name: 'Sve sezone: Petar Lazić' })

    expect(within(seasons).getByRole('button', { name: 'Promeni osnov u oslobođenje' })).toBeVisible()
    expect(within(seasons).queryByRole('button', { name: 'Upiši uplatu' })).toBeNull()

    server.stop()
  }, SLOW)
})

describe('a line of a statement (owner, 25.10.2026 and 29.11.2026)', () => {
  it('names two namesakes with their towns, chooses neither, and says so', async () => {
    const server = serving(withTheNamesake(), () => null, [aLine({ candidates: [MILICA, NAMESAKE], waitsBecause: 'twoLines' })])
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const line = lineOf(await theStatement(user), 'MILICA TASIC')

    expect(line.textContent).toContain('Milica Tasić · bez broja · Subotica; Milica Tasić · bez broja · Sombor')
    expect(line.textContent).toContain('2 predloga po imenu, nijedan nije izabran')
    expect(within(line).getByRole('button', { name: 'Potvrdi' })).toBeDisabled()

    server.stop()
  }, SLOW)

  /* The one who owes stands second, so „the first candidate” cannot pass for him. */
  it.each([
    ['holds the season on sale', PETAR],
    ['pays in another money', ANA],
  ])('chooses the one who owes where the other %s, and names the other', async (_what, other) => {
    const server = serving(sample(), () => null, [aLine({ candidates: [other, MILICA], waitsBecause: 'twoLines' })])
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const line = lineOf(await theStatement(user), 'MILICA TASIC')
    const said = [...line.querySelectorAll('p')].map((one) => one.textContent)

    expect(said).toContain('Milica Tasić · bez broja · Subotica · Sezona 2027')
    expect(said).toContain(
      `predlog po imenu uplatioca · predlog: ${other.firstName} ${other.lastName} · ${other.memberNumber} · ${other.city}`,
    )

    await user.click(within(line).getByRole('button', { name: 'Potvrdi' }))

    /* The window that follows says the town of a man with no number. */
    const decision = await screen.findByRole('dialog', { name: 'Aktiviranje članstva, 2027' })

    expect(decision.textContent).toContain('Milica Tasić · Subotica')

    server.stop()
  }, SLOW)

  it('carries the town into the question of the activation too', async () => {
    const server = serving(sample(), () => null, [aLine({ amount: 4000, waitsBecause: 'notTheExpectedAmount' })])
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await user.click(within(lineOf(await theStatement(user), 'MILICA TASIC')).getByRole('button', { name: 'Potvrdi' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Aktiviranje članstva, 2027' })).getByRole('button', { name: 'Aktiviraj' }))

    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Uplaćeno (RSD)' })).toBeNull())
    expect(screen.getByRole('dialog').textContent).toContain('Milica Tasić · Subotica')

    server.stop()
  }, SLOW)

  /* Every value is its own, and the next line prints none of them. */
  it('says everything the statement printed beside its own line', async () => {
    const server = serving(sample(), () => null, [
      aLine({
        payer: 'RODITELJ',
        purpose: 'ZA SINA PETRA',
        reference: '2027000027',
        paymentCode: '221',
        payerAccount: '105-0000000001234-56',
        statement: 41,
        dated: '2026-12-16',
        candidates: [PETAR],
      }),
      aLine({ id: 8, payer: 'DRUGI', purpose: 'Clanarina', reference: '97163', paymentCode: '289', payerAccount: '200-11-33' }),
    ])
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theStatement(user)

    expect([...lineOf(sheet, 'RODITELJ').querySelectorAll('p')].map((one) => one.textContent)).toContain(
      'Svrha: ZA SINA PETRA · Poziv na broj 2027000027 · Šifra plaćanja 221 · Račun 105-0000000001234-56 · Izvod broj 41 od 16.12.2026.',
    )
    expect(lineOf(sheet, 'RODITELJ').textContent).toContain('predlog po pozivu na broj')
    expect(lineOf(sheet, 'DRUGI').textContent).not.toContain('ZA SINA PETRA')

    server.stop()
  }, SLOW)

  it('prints no label for what the statement did not print', async () => {
    const server = serving(sample(), () => null, [aLine({ purpose: '', paymentCode: null })])
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const line = lineOf(await theStatement(user), 'MILICA TASIC')

    expect([...line.querySelectorAll('p')].map((one) => one.textContent)).toContain('Izvod broj 3 od 17.12.2026.')

    server.stop()
  }, SLOW)

  it('names a member with no town by his name and number alone', async () => {
    const server = serving(
      sample((rows) => rows.map((one) => (one.competitorId === 105 ? { ...one, city: undefined } : one))),
      () => null,
      [aLine({ candidates: [] })],
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const line = lineOf(await theStatement(user), 'MILICA TASIC')

    await user.click(within(line).getByRole('button', { name: 'Ispravi' }))
    await user.type(within(line).getByRole('searchbox'), 'Petar')

    expect(within(line).getByRole('button', { name: /^Izaberi/ }).textContent).toBe('Izaberi: Petar Lazić · 000027')

    server.stop()
  }, SLOW)

  /* A refusal is about the act it answered, so the next act that goes through takes its sentence with it. */
  it('drops the sentence of a refusal once the next act goes through', async () => {
    let refuses = true
    const server = serving(
      sample(),
      () => (refuses ? new Response(null, { status: 500 }) : did()),
      [aLine()],
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theStatement(user)

    await user.click(within(sheet).getByRole('button', { name: 'Nije članarina' }))
    expect(await within(sheet).findByRole('alert')).toBeVisible()

    refuses = false
    await user.click(within(sheet).getByRole('button', { name: 'Nije članarina' }))
    await waitFor(() => expect(written(server.asked)).toHaveLength(2))
    await within(sheet).findByText('Nije članarina', { selector: '[role=status]' })

    expect(within(sheet).queryByRole('alert')).toBeNull()

    server.stop()
  }, SLOW)

  it('writes a sum with paras into the field as whole dinars', async () => {
    const server = serving(sample(), () => did(), [aLine({ amount: 4800.5, waitsBecause: 'twoLines' })])
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await user.click(within(lineOf(await theStatement(user), 'MILICA TASIC')).getByRole('button', { name: 'Potvrdi' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Aktiviranje članstva, 2027' })).getByRole('button', { name: 'Aktiviraj' }))

    /* Read at once and not waited for: the field is what the window opened with. */
    await waitFor(() => expect(written(server.asked).length + screen.queryAllByRole('alert').length).toBeGreaterThan(0))
    expect(bodyOf(written(server.asked)[0]?.init)).toMatchObject({ received: 4800 })

    server.stop()
  }, SLOW)

  it('reads the lines again after a line is decided', async () => {
    let waiting = [aLine(), aLine({ id: 8, payer: 'DRUGI', candidates: [] })]
    const server = serving(
      sample(),
      () => {
        waiting = waiting.slice(1)

        return did()
      },
      () => json(waiting),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theStatement(user)

    await user.click(within(lineOf(sheet, 'MILICA TASIC')).getByRole('button', { name: 'Nije članarina' }))

    await waitFor(() => expect(within(sheet).queryByText(/MILICA TASIC/)).toBeNull())
    expect(within(sheet).getAllByRole('listitem')).toHaveLength(1)
    expect(server.asked.filter((one) => one.path === '/api/statements/lines')).toHaveLength(2)

    server.stop()
  }, SLOW)
})

describe('the lines of the statements that could not be read (review of PR 966, N3)', () => {
  it('says so and asks again, and draws the lines once they arrive with the focus in the window', async () => {
    let failing = true
    const server = serving(
      sample(),
      () => did(),
      () => (failing ? new Response(null, { status: 500 }) : json([aLine({ id: 1, payer: 'PRVA', candidates: [] })])),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    /* By hand and not through `theStatement`, which waits for a line. */
    await screen.findByRole('table', { name: 'Takmičari (administracija)' })
    await user.click(screen.getByRole('button', { name: 'Import izvoda' }))

    const sheet = await screen.findByRole('dialog', { name: 'Import izvoda' })

    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Podaci se ne mogu učitati.')
    expect(within(sheet).queryByText('Nema uplata koje čekaju.')).toBeNull()

    failing = false
    await user.click(within(sheet).getByRole('button', { name: 'Pokušaj ponovo' }))

    expect(await within(sheet).findByText('PRVA', { exact: false })).toBeVisible()
    expect(within(sheet).queryByRole('alert')).toBeNull()
    expect(sheet.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(document.body)

    server.stop()
  }, SLOW)
})

describe('asking for the lines again (review of PR 988, N6)', () => {
  it('says that it is reading while the second read is out', async () => {
    let asked = 0
    let arrive: (answer: Response) => void = () => {}
    const server = serving(
      sample(),
      () => did(),
      () => {
        asked += 1

        return asked === 1
          ? new Response(null, { status: 500 })
          : new Promise<Response>((resolve) => {
              arrive = resolve
            })
      },
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await screen.findByRole('table', { name: 'Takmičari (administracija)' })
    await user.click(screen.getByRole('button', { name: 'Import izvoda' }))

    const sheet = await screen.findByRole('dialog', { name: 'Import izvoda' })

    await user.click(await within(sheet).findByRole('button', { name: 'Pokušaj ponovo' }))

    expect(within(sheet).getByText('Učitavanje')).toBeVisible()
    expect(within(sheet).queryByRole('alert')).toBeNull()
    expect(within(sheet).getByRole('button', { name: 'Pokušaj ponovo' })).toHaveAttribute('aria-disabled', 'true')

    arrive(json([aLine({ id: 1, payer: 'PRVA', candidates: [] })]))
    expect(await within(sheet).findByText('PRVA', { exact: false })).toBeVisible()
    server.stop()
  }, SLOW)
})

describe('the keys and the focus over the lines (owner, 04.12.2026)', () => {
  const THREE = () => [
    aLine({ id: 1, payer: 'PRVA', candidates: [] }),
    aLine({ id: 2, payer: 'DRUGA', candidates: [] }),
    aLine({ id: 3, payer: 'TRECA', candidates: [] }),
  ]

  /** The server leaves out what was set aside. */
  function leaving() {
    let waiting = THREE()

    return serving(
      sample(),
      (path) => {
        waiting = waiting.filter((one) => !path.includes(`/${String(one.id)}/`))

        return did()
      },
      () => json(waiting),
    )
  }

  it('moves by the arrows from a line and from its button, wraps at neither end, and leaves the box its arrows', async () => {
    const server = leaving()
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theStatement(user)
    const line = (payer: string) => lineOf(sheet, payer)

    line('PRVA').focus()
    await user.keyboard('{ArrowUp}')
    expect(line('PRVA')).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(line('DRUGA')).toHaveFocus()

    within(line('DRUGA')).getByRole('button', { name: 'Nije članarina' }).focus()
    await user.keyboard('{ArrowDown}')
    expect(line('TRECA')).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(line('TRECA')).toHaveFocus()
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}')
    expect(line('TRECA')).toHaveFocus()
    expect(fireEvent.keyDown(line('TRECA'), { key: 'Home' })).toBe(true)

    await user.click(within(line('DRUGA')).getByRole('button', { name: 'Ispravi' }))

    const box = within(line('DRUGA')).getByRole('searchbox')

    box.focus()
    await user.keyboard('{ArrowDown}')
    expect(box).toHaveFocus()
    /* No line is a stop of Tab. */
    expect(line('PRVA')).toHaveAttribute('tabindex', '-1')

    server.stop()
  }, SLOW)

  it.each([
    ['the next one, from the first', 'PRVA', 'DRUGA'],
    ['the next one, from the middle', 'DRUGA', 'TRECA'],
    ['the one before, from the last', 'TRECA', 'DRUGA'],
  ])('after „Nije članarina” gives the focus to %s', async (_what, gone, next) => {
    const server = leaving()
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theStatement(user)

    await user.click(within(lineOf(sheet, gone)).getByRole('button', { name: 'Nije članarina' }))

    await waitFor(() => expect(lineOf(sheet, next)).toHaveFocus())

    server.stop()
  }, SLOW)

  it('leaves the focus on the line whose „Potvrdi” went out and came back greyed, so Escape closes the window', async () => {
    /* The line was reliable when read; by the time it was confirmed two men answer to it, so nothing is booked and it
       stays, naming both, with „Potvrdi” switched off under the focus (review of PR 966, K2-N1). */
    let waiting = [aLine({ id: 1, payer: 'PRVA' }), aLine({ id: 2, payer: 'DRUGA', candidates: [] })]
    const server = serving(
      sample(),
      () => {
        waiting = [aLine({ id: 1, payer: 'PRVA', candidates: [MILICA, NAMESAKE], waitsBecause: 'severalNamed' }), waiting[1] ?? {}]

        return json([{ line: 1, outcome: 'notReliable', reason: null }])
      },
      () => json(waiting),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theStatement(user)

    await user.click(within(lineOf(sheet, 'PRVA')).getByRole('button', { name: 'Potvrdi' }))
    await waitFor(() => expect(within(lineOf(sheet, 'PRVA')).getByRole('button', { name: 'Potvrdi' })).toBeDisabled())
    await waitFor(() => expect(lineOf(sheet, 'PRVA')).toHaveFocus())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()

    server.stop()
  }, SLOW)

  it('leaves the focus on „Potvrdi” where the line stayed and the button can still be pressed', async () => {
    let reads = 0
    const server = serving(
      sample(),
      () => json([{ line: 1, outcome: 'refused', reason: null }]),
      () => {
        reads += 1

        return json([aLine({ id: 1, payer: 'PRVA' }), aLine({ id: 2, payer: 'DRUGA', candidates: [] })])
      },
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theStatement(user)
    const confirm = () => within(lineOf(sheet, 'PRVA')).getByRole('button', { name: 'Potvrdi' })

    await user.click(confirm())
    await waitFor(() => expect(reads).toBe(2))
    await waitFor(() => expect(within(sheet).getByText(/Proknjiženo: 0/)).toBeInTheDocument())
    expect(confirm()).toHaveFocus()

    server.stop()
  }, SLOW)

  it('keeps the focus in the window when the last line leaves, so Escape closes it', async () => {
    let waiting = [aLine()]
    const server = serving(
      sample(),
      () => {
        waiting = []

        return did()
      },
      () => json(waiting),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theStatement(user)

    await user.click(within(sheet).getByRole('button', { name: 'Nije članarina' }))
    await waitFor(() => expect(within(sheet).getByText('Nije članarina', { selector: '[role=status]' })).toHaveFocus())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()

    server.stop()
  }, SLOW)
})

describe('the deletion of a registration that is gone (owner, 24.11.2026)', () => {
  async function deleting(user: User): Promise<void> {
    await user.click(within(await theRosterRow(user, 'Nikola Jovanović')).getByRole('button', { name: 'Obriši prijavu, Nikola Jovanović' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Obriši prijavu?' })).getByRole('button', { name: 'Obriši' }))
  }

  it('reads the list again and closes without a sentence on a 404', async () => {
    const server = serving(sample(), () => new Response(null, { status: 404 }))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await theRosterRow(user, 'Nikola Jovanović')

    const readBefore = server.asked.filter((one) => one.path === '/api/roster').length

    await deleting(user)

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(server.asked.filter((one) => one.path === '/api/roster').length).toBeGreaterThan(readBefore))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByText(/Prijava je obrisana/)).toBeNull()

    server.stop()
  }, SLOW)

  it('leads from the page of the competitor back to the list without a sentence', async () => {
    const server = serving(sample(), () => new Response(null, { status: 404 }))
    const user = setupUser()
    const { router } = renderAt('/sr/administracija/podaci-clana/109', 'superadmin')

    await user.click(await screen.findByRole('button', { name: 'Obriši prijavu' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Obriši prijavu?' })).getByRole('button', { name: 'Obriši' }))

    await waitFor(() => expect(router.state.location.pathname).toBe(ADDRESS))
    expect(await screen.findByRole('table', { name: 'Takmičari (administracija)' })).toBeVisible()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText(/Prijava je obrisana/)).toBeNull()
    expect(router.state.location.state).toBeNull()

    server.stop()
  }, SLOW)

  it('keeps the window and its sentence on any other refusal', async () => {
    const server = serving(sample(), () => new Response(null, { status: 500 }))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await deleting(user)

    const sheet = screen.getByRole('dialog', { name: 'Obriši prijavu?' })

    expect(await within(sheet).findByRole('alert')).toBeVisible()

    server.stop()
  }, SLOW)
})

/**
 * NOTHING IS CLOSED UNDER A REQUEST THAT IS OUT, in any window of the screen that sends one. The floor under the list is
 * the module itself: every component that takes `useOneAtATime` has a way here.
 */
describe('a window whose request is out', () => {
  const never = () => new Promise<Response>(() => {})

  async function press(user: User, dialog: string | RegExp, button: string | RegExp): Promise<void> {
    await user.click(within(await screen.findByRole('dialog', { name: dialog })).getByRole('button', { name: button }))
  }

  async function row(user: User, name: string, button: string | RegExp): Promise<void> {
    await user.click(within(await theRosterRow(user, name)).getByRole('button', { name: button }))
  }

  async function box(user: User, name: string): Promise<void> {
    await theRosterRow(user, name)
    await user.click(screen.getByRole('checkbox', { name: `Članstvo 2027, ${name}` }))
  }

  const WINDOWS: Record<string, (user: User) => Promise<void>> = {
    RosterActivation: async (user) => {
      await box(user, 'Ana Kovač')
      await user.type(within(await screen.findByRole('dialog')).getByRole('textbox', { name: 'Uplaćeno (EUR)' }), '43')
      await press(user, 'Aktiviranje članstva, 2027', 'Aktiviraj')
    },
    YesOrNo: async (user) => {
      await row(user, 'Petar Lazić', 'Sve sezone')
      await press(user, 'Sve sezone: Petar Lazić', 'Promeni osnov u oslobođenje')
      await press(user, /oslobođenje/, 'Da')
    },
    RosterDeactivate: async (user) => {
      await box(user, 'Petar Lazić')
      await user.click(within(await screen.findByRole('dialog')).getByRole('radio', { name: /^Greška u evidenciji/ }))
      await press(user, 'Deaktiviranje članstva, 2027', 'Deaktiviraj')
    },
    RosterReactivate: async (user) => {
      await box(user, 'Dragan Pavlović')
      await press(user, 'Aktiviranje članstva, 2027', 'Aktiviraj')
    },
    RosterPaymentOverTheExemption: async (user) => {
      await row(user, 'Stevan Ilić', 'Sve sezone')
      await press(user, 'Sve sezone: Stevan Ilić', 'Upiši uplatu')
      await user.type(within(await screen.findByRole('dialog', { name: 'Upiši uplatu' })).getByRole('textbox'), '4800')
      await press(user, 'Upiši uplatu', 'Upiši uplatu')
    },
    RosterDeleteRegistration: async (user) => {
      await row(user, 'Nikola Jovanović', 'Obriši prijavu, Nikola Jovanović')
      await press(user, 'Obriši prijavu?', 'Obriši')
    },
    RosterLetterWindow: async (user) => {
      await row(user, 'Ivana Đorđević-Vukmirović', 'Pošalji pozivnicu, Ivana Đorđević-Vukmirović')
      await press(user, 'Pošalji pozivnicu', 'Pošalji')
    },
    RosterDeleteProfile: async (user) => {
      await theRosterRow(user, 'Petar Lazić')
      await user.click(must(screen.getAllByRole('button', { name: /^Obriši profil/ })[0], 'a deletion of a profile'))
      await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Obriši' }))
    },
    RosterStatement: async (user) => {
      await user.click(within(lineOf(await theStatement(user), 'STEVAN')).getByRole('button', { name: 'Nije članarina' }))
    },
    RosterCredit: async (user) => {
      await user.click(within(lineOf(await theStatement(user), 'STEVAN')).getByRole('button', { name: 'Potvrdi' }))
      await press(user, /^Ručna provera/, 'Potvrdi')
    },
  }

  it('is every component of the module that sends one', () => {
    const source = readFileSync('src/pages/admin/RosterWindows.tsx', 'utf8')
    const sending = source
      .split(/\n(?=(?:export )?function )/)
      .filter((part) => part.includes('= useOneAtATime()'))
      .map((part) => must(/^(?:export )?function (\w+)/.exec(part), 'a component')[1])

    expect(Object.keys(WINDOWS).sort()).toEqual(sending.sort())
  })

  it.each(Object.entries(WINDOWS))('stays through Escape and its way out: %s', async (_name, open) => {
    const exempt = { competitorId: 101, memberNumber: '000003', firstName: 'Stevan', lastName: 'Ilić', city: 'Niš' }
    const server = serving(sample(), never, [
      aLine({ id: 10, payer: 'STEVAN ILIC', amount: 2400, candidates: [], member: exempt, state: 'alreadyRecorded', waitsBecause: null }),
    ])
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await open(user)
    await waitFor(() => expect(written(server.asked)).toHaveLength(1))

    const window = screen.getByRole('dialog')

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog'), 'closed by Escape').toBe(window)

    /* The way out is the last button of a window, and is pressed like any other. */
    const out = must(
      within(window)
        .getAllByRole('button', { name: /^(Odustani|Ne|Zatvori)$/ })
        .at(-1),
      'a way out',
    )

    await user.click(out)
    expect(screen.queryByRole('dialog'), 'closed by its way out').toBe(window)

    server.stop()
  }, SLOW)
})

/* THE QUESTION BEFORE A SHORTFALL SENDS TOO, from both sheets that ask it, and is not closed under its own request. */
describe('a question about a shortfall whose request is out', () => {
  const never = () => new Promise<Response>(() => {})

  async function theSheetOfTheExemption(user: User): Promise<HTMLElement> {
    await user.click(within(await theRosterRow(user, 'Stevan Ilić')).getByRole('button', { name: 'Sve sezone' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Upiši uplatu' }))

    return screen.findByRole('dialog', { name: 'Upiši uplatu' })
  }

  async function theSheetOfAnActivation(user: User): Promise<HTMLElement> {
    await theRosterRow(user, 'Ana Kovač')
    await user.click(screen.getByRole('checkbox', { name: 'Članstvo 2027, Ana Kovač' }))

    return screen.findByRole('dialog')
  }

  it.each([
    ['over an exemption', theSheetOfTheExemption, 'Upiši uplatu', '1000'],
    ['of an activation', theSheetOfAnActivation, 'Aktiviraj', '10'],
  ])('stays through Escape and „Ne”: %s', async (_what, theSheet, button, short) => {
    const server = serving(sample(), never)
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theSheet(user)

    await user.type(within(sheet).getByRole('textbox'), short)
    await user.click(within(sheet).getByRole('button', { name: button }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Da' }))
    await waitFor(() => expect(written(server.asked)).toHaveLength(1))

    const question = screen.getByRole('dialog')

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog'), 'closed by Escape').toBe(question)
    await user.click(within(question).getByRole('button', { name: 'Ne' }))
    expect(screen.queryByRole('dialog'), 'left by „Ne”').toBe(question)

    server.stop()
  }, SLOW)
})

describe('the window of moderation left by „Zatvori” (phase 2)', () => {
  it('reads the list again, since what it decided moves the work list', async () => {
    const server = serving(sample())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const reads = () => server.asked.filter((one) => one.path === '/api/roster').length

    await user.click(within(await theRosterRow(user, 'Jovana Radić')).getByRole('button', { name: 'Odobri biografiju' }))

    const window = await screen.findByRole('dialog')
    const before = reads()

    await user.click(within(window).getByRole('button', { name: 'Zatvori' }))

    await waitFor(() => expect(reads()).toBeGreaterThan(before))

    server.stop()
  }, SLOW)
})

/**
 * AFTER AN ACT OF A ROW, what says whether a man is active and the queue of moderation are dropped
 * (`RosterRowParts.tsx#afterARosterAction`), so no screen opened afterwards draws him as he was.
 */
describe('what is read again after an act of a row', () => {
  it('forgets the queue and everything that reads whether a man is active', async () => {
    const forgotten = [...WHAT_READS_OR_SHOWS_ACTIVE, 'verification'] as const
    const server = serving(sample(), () => did())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    await user.click(within(await theRosterRow(user, 'Stevan Ilić')).getByRole('button', { name: 'Sve sezone' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Upiši uplatu' }))

    const sheet = await screen.findByRole('dialog', { name: 'Upiši uplatu' })

    await user.type(within(sheet).getByRole('textbox'), '4800')
    await Promise.allSettled(forgotten.map((name) => loadResource(name)))

    const held = forgotten.map((name) => arrivedResource(name))

    expect(forgotten.filter((_name, at) => held[at] === undefined), 'never landed, so nothing is measured').toEqual([])

    /* His own envelope among them, since a payment may send him a message (review of PR 966, N1). */
    await loadResource('inbox')
    expect(arrivedResource('inbox')).not.toBeUndefined()

    await user.click(within(sheet).getByRole('button', { name: 'Upiši uplatu' }))
    await screen.findByText('Osnov članstva je promenjen.')

    expect(forgotten.filter((name, at) => arrivedResource(name) === held[at])).toEqual([])
    expect(arrivedResource('inbox')).toBeUndefined()

    server.stop()
  }, SLOW)
})

describe('the eight men offered for a corrected line', () => {
  /* The first men of the list hold „cir" only without their marks, the rest as typed. */
  it.each([
    [1, [1, 2, 3, 4, 5, 6, 7, 8]],
    [3, [0, 3, 4, 5, 6, 7, 8, 9]],
  ])('gives the places to those the letters name as typed, %i of ten marked, in the order of the list', async (marked, places) => {
    const ten = sample((rows) => rows.map((one, at) => ({ ...one, firstName: at < marked ? 'Ćira' : 'Cira', lastName: `Broj${String(at)}` })))
    const server = serving(ten, () => did(), () => json([aLine()]))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theStatement(user)
    const line = lineOf(sheet, 'MILICA TASIC')

    await user.click(within(line).getByRole('button', { name: 'Ispravi' }))
    await user.type(within(line).getByRole('searchbox'), 'cir')

    const offered = within(line)
      .getAllByRole('button', { name: /Broj/ })
      .map((one) => Number(/Broj(\d)/.exec(one.textContent)?.[1]))

    expect(offered).toEqual(places)

    server.stop()
  }, SLOW)
})
