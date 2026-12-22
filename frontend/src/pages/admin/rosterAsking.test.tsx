import { configure, screen, waitFor, within } from '@testing-library/react'
import { getConfig } from '@testing-library/dom'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { forgetTheRosterChoice } from '../../session/theRosterChoiceOfTheReader'
import { renderAt } from '../../test/render'
import { did, refused } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { ADDRESS, bodyOf, sample, serving, theRosterRow, written } from '../../test/theRosterScreen'

/**
 * THE THREE QUESTIONS OF AN ACTIVATION, THROUGH THE SCREEN „TAKMIČARI” (`Asking`).
 *
 * <p>Carried over from the cases of the screen Uplate, which goes (phase 5d). Each man here is changed so that
 * every number on a question stands for one thing only: the fee, what he is expected to send, his balance and what
 * is missing are four different numbers, and the season on sale is not the year the portal is read in.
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

const SEASON = 2031
const NAME = 'Ana Kovač'
const BOX = `Članstvo ${String(SEASON)}, ${NAME}`
const WINDOW = `Aktiviranje članstva, ${String(SEASON)}`

/** Ana pays in euro: she is expected to send 43 and her fee is 40, with `balance` on her book. */
function ana(balance: number) {
  return sample(
    (rows) => rows.map((one) => (one.competitorId === 106 ? { ...one, balance, expected: 43, price: 40, tasks: [] } : one)),
    SEASON,
  )
}

async function theActivation(user: ReturnType<typeof setupUser>): Promise<HTMLElement> {
  await theRosterRow(user, NAME)
  await user.click(screen.getByRole('checkbox', { name: BOX }))

  return screen.findByRole('dialog', { name: WINDOW })
}

/** Types `typed` into the amount, where something is, and presses „Aktiviraj”. */
async function theQuestion(user: ReturnType<typeof setupUser>, typed = ''): Promise<HTMLElement> {
  const window = await theActivation(user)

  if (typed !== '') {
    await user.type(within(window).getByRole('textbox', { name: 'Uplaćeno (EUR)' }), typed)
  }

  await user.click(within(window).getByRole('button', { name: 'Aktiviraj' }))

  return screen.findByRole('dialog')
}

describe('the question about the ground (his cases 4 and 5)', () => {
  it.each([
    ['a balance short of the fee', 12.75, 'Odobri umanjen iznos iz balansa', 'Balans: 12,75 EUR'],
    ['a balance that covers the fee and not what she would send', 41, 'Odobri iz balansa', 'Balans: 41 EUR'],
  ])('names the man, the season, the fee and the balance, over %s', async (_what, balance, fromTheBalance, said) => {
    const server = serving(ana(balance), () => did())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    const sheet = await theQuestion(user)

    expect(sheet).toHaveAccessibleName(`Aktivacija članstva: ${NAME}, sezona ${String(SEASON)}.`)
    expect(within(sheet).getByText('Članarina: 40 EUR')).toBeVisible()
    expect(within(sheet).getByText(said)).toBeVisible()
    expect(within(sheet).queryByText(/Očekivan iznos/)).toBeNull()
    expect(written(server.asked)).toEqual([])

    await user.click(within(sheet).getByRole('button', { name: fromTheBalance }))

    await waitFor(() => expect(written(server.asked)).toHaveLength(1))
    expect(written(server.asked)[0]?.path).toBe('/api/memberships')
    expect(bodyOf(written(server.asked)[0]?.init)).toEqual({ competitorId: 106, ground: 'balance' })

    server.stop()
  }, SLOW)

  it('grants the exemption from the same question, and writes nothing where it is put away', async () => {
    const server = serving(ana(12.75), () => did())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    const sheet = await theQuestion(user)

    await user.click(within(sheet).getByRole('button', { name: 'Odustani' }))

    const window = await screen.findByRole('dialog', { name: WINDOW })

    expect(written(server.asked)).toEqual([])

    await user.click(within(window).getByRole('button', { name: 'Aktiviraj' }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Odobri oslobođenje od članarine' }),
    )

    await waitFor(() => expect(written(server.asked)).toHaveLength(1))
    expect(bodyOf(written(server.asked)[0]?.init)).toEqual({ competitorId: 106, ground: 'feeExempt' })

    server.stop()
  }, SLOW)
})

describe('the question about a shortfall (his cases 3 and 3b)', () => {
  it('names the man, the season, what is expected and what is missing, and books on „Da” alone', async () => {
    const server = serving(ana(12.75), () => Response.json({ paymentId: 1 }))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    const sheet = await theQuestion(user, '20')

    expect(sheet).toHaveAccessibleName('Prihvatam umanjen ukupan iznos?')
    expect(within(sheet).getByText(`${NAME}, sezona ${String(SEASON)}.`)).toBeVisible()
    expect(within(sheet).getByText('Očekivan iznos: 43 EUR')).toBeVisible()
    expect(within(sheet).getByText('Nedostaje: 10,25 EUR')).toBeVisible()

    await user.click(within(sheet).getByRole('button', { name: 'Ne' }))

    const window = await screen.findByRole('dialog', { name: WINDOW })

    expect(written(server.asked)).toEqual([])
    expect(within(window).getByRole('textbox', { name: 'Uplaćeno (EUR)' })).toHaveValue('20')

    await user.click(within(window).getByRole('button', { name: 'Aktiviraj' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Da' }))

    await waitFor(() => expect(written(server.asked)).toHaveLength(1))
    expect(written(server.asked)[0]?.path).toBe('/api/payments')
    expect(bodyOf(written(server.asked)[0]?.init)).toEqual({
      competitorId: 106,
      received: 20,
      useTheBalance: true,
      method: 'paypal',
      reference: null,
    })

    server.stop()
  }, SLOW)
})

describe('the question about the exemption (his case 6)', () => {
  it('names the man, the season and what he is expected to send, and grants on „Da” alone', async () => {
    const server = serving(ana(0), () => did())
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    const sheet = await theQuestion(user)

    expect(sheet).toHaveAccessibleName('Odobri oslobođenje od članarine?')
    expect(within(sheet).getByText(`${NAME}, sezona ${String(SEASON)}.`)).toBeVisible()
    expect(within(sheet).getByText('Očekivan iznos: 43 EUR')).toBeVisible()

    await user.click(within(sheet).getByRole('button', { name: 'Ne' }))

    const window = await screen.findByRole('dialog', { name: WINDOW })

    expect(written(server.asked)).toEqual([])

    await user.click(within(window).getByRole('button', { name: 'Aktiviraj' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Da' }))

    await waitFor(() => expect(written(server.asked)).toHaveLength(1))
    expect(bodyOf(written(server.asked)[0]?.init)).toEqual({ competitorId: 106, ground: 'feeExempt' })

    server.stop()
  }, SLOW)
})

describe('a question whose request is out', () => {
  it.each([
    ['about the ground', 12.75, '', 'Odobri umanjen iznos iz balansa', 'Odustani'],
    ['about a shortfall', 12.75, '20', 'Da', 'Ne'],
    ['about the exemption', 0, '', 'Da', 'Ne'],
  ])('says it is sending and cannot be put away, the one %s', async (_what, balance, typed, answer, decline) => {
    let settle: (said: Response) => void = () => undefined
    const server = serving(
      ana(balance),
      () =>
        new Promise<Response>((resolve) => {
          settle = resolve
        }),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    const sheet = await theQuestion(user, typed)

    expect(within(sheet).queryByText(/Šalje se/)).toBeNull()

    await user.click(within(sheet).getByRole('button', { name: answer }))

    expect(within(sheet).getByText(/Šalje se/)).toBeInTheDocument()

    await user.click(within(sheet).getByRole('button', { name: decline }))

    expect(screen.getByRole('dialog')).toBe(sheet)
    expect(written(server.asked)).toHaveLength(1)

    settle(refused('theMembershipIsAlreadyHeld', 409))
    server.stop()
  }, SLOW)
})
