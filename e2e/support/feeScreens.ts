/**
 * READING THE SCREENS OF THE FEE: „Moja članarina" and its slip, the administration's list of payments, and the body of a
 * request a press sent. Shared by `fee.e2e.ts` and `pricing.e2e.ts`, which run in two projects.
 *
 * <p><b>An amount is read as a figure and a money</b>, never compared as text, so a case says which number it expected and
 * the portal's way of writing it („6.000 RSD", „5.400,50 RSD") is the portal's own.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import type { FeeMember } from './fee.ts'
import { open, type Visit } from './opening.ts'
import type { Person } from './portal.ts'
import { literally } from './reading.ts'
import { notMeasured, type State } from './stack.ts'
import { shown } from './visits.ts'
import { words } from './words.ts'

/** A label of a form that may carry „(neobavezno)" or a star after it, which is the form's to add. */
export const startingWith = (text: string) => new RegExp(`^${literally(text)}`)

/**
 * TYPES INTO A FIELD ONCE AN ASSERTION HAS SAID IT IS THERE, the shape of `press`: a field a fault took off the screen, or
 * renamed, fails the case with its name in a quarter of a minute, and never as a case that ran out of its own time.
 */
export async function typeInto(field: Locator, value: string): Promise<void> {
  await expect(field).toBeVisible({ timeout: 15_000 })
  await field.fill(value)
}

/** A sentence of the dictionary with its `{season}` left to be any year, as a pattern. */
export const anyYear = (key: string, whole = true) =>
  new RegExp(`^${literally(words(key, { season: '\u0000' })).replace('\u0000', '\\d{4}')}${whole ? '$' : ''}`)

/** Opens „Moja članarina" in a visit and waits for its heading. */
export async function hisMembership(visit: Visit, state: State) {
  await open(visit, `${state.portal}/sr/moja-clanarina`)
  await shown(visit.page.getByRole('heading', { level: 1, name: words('membership.title'), exact: true }))
}

/** The panel that takes a payment, named by its heading: the first payment of somebody with no number, or a renewal. */
export const thePaymentPanel = (page: Page, neverPaid: boolean) =>
  page.getByRole('region', { name: anyYear(neverPaid ? 'membership.firstPayment' : 'membership.renewal') })

/** The code of the slip in a panel, by its name. */
export const theCodeOf = (panel: Locator) => panel.getByRole('img', { name: words('membership.ipsQrLabel'), exact: true })

/** What the written half of a slip says, label by label, as the eye reads it (`dt` and the `dd` after it). */
export async function theSlipSays(panel: Locator): Promise<Record<string, string>> {
  const slip = panel.locator('dl').first()

  /* ASKED FIRST, so a panel that draws no slip (an amount that did not arrive) fails the case by name in a quarter of a
     minute, and never as a case that ran out of its own time (btl/CLAUDE.md, odeljak 25). */
  await expect(slip, 'the panel draws no written slip').toBeVisible({ timeout: 15_000 })

  return slip.evaluate((list) => {
    const said: Record<string, string> = {}
    let label = ''

    for (const one of [...list.children]) {
      const text = (one.textContent ?? '').replace(/\s+/g, ' ').trim()

      if (one.tagName === 'DT') {
        label = text
      } else if (one.tagName === 'DD' && label !== '') {
        said[label] = text
      }
    }

    return said
  })
}

/** An amount as the portal writes it („6.000 RSD", „5.400,50 RSD") as its figure and its money. */
export function anAmount(written: string | undefined): { figure: number; currency: string } {
  const read = /^(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?) (RSD|EUR)$/.exec(written ?? '')

  if (read === null) {
    throw new Error(`"${String(written)}" is not an amount as the portal writes one`)
  }

  return { figure: Number((read[1] ?? '').replace(/\./g, '').replace(',', '.')), currency: read[2] ?? '' }
}

/** The code's amount field, `RSD6000,00`, as its figure. */
export function theCodesAmount(field: string | undefined): number {
  const read = /^RSD(\d+),(\d{2})$/.exec(field ?? '')

  if (read === null) {
    throw new Error(`the code's amount is "${String(field)}", which is not RSD with two decimals`)
  }

  return Number(`${read[1] ?? ''}.${read[2] ?? ''}`)
}

/** The administration's list of payments (`verifikacija/uplate`), opened in a visit. */
export async function thePayments(visit: Visit, state: State) {
  await open(visit, `${state.portal}/sr/administracija/verifikacija/uplate`)
  await shown(visit.page.getByRole('heading', { level: 2, name: anyYear('verification.paymentsSeason', false) }))
}

/** The table of those who owe, on the list of payments. */
export const theOwing = (page: Page) =>
  page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: words('verification.expected'), exact: true }) })

/** The rows of a table that hold a text, in the order the table draws them. */
export async function theOrderOf(table: Locator, text: string): Promise<string[]> {
  return (await table.getByRole('row').filter({ hasText: text }).allTextContents()).map((one) => one.replace(/\s+/g, ' ').trim())
}

export type Due = { competitorId: number; expected: number; currency: string }

/** What the server says somebody owes, off the list of payments, or nothing where he is not on it. */
export async function hisDue(admin: Person, member: FeeMember): Promise<Due | undefined> {
  const read: unknown = (await admin.send('GET', '/api/payments')).json()
  const accounts: unknown = typeof read === 'object' && read !== null && 'accounts' in read ? read.accounts : []
  const found: unknown = (Array.isArray(accounts) ? accounts : []).find(
    (one: unknown) => typeof one === 'object' && one !== null && 'firstName' in one && one.firstName === member.firstName,
  )

  return typeof found === 'object' && found !== null && 'competitorId' in found && 'expected' in found && 'currency' in found
    ? { competitorId: Number(found.competitorId), expected: Number(found.expected), currency: String(found.currency) }
    : undefined
}

export async function hisDueOrNone(admin: Person, member: FeeMember): Promise<Due> {
  const due = await hisDue(admin, member)

  if (due === undefined) {
    throw notMeasured(`${member.name} is not on the list of payments`)
  }

  return due
}

/**
 * What a route answered, for the message of an assertion, read within five seconds: a body the browser no longer holds is
 * never what a case waits on until its own time runs out (measured: a `204` whose page moved on).
 */
export async function whatItSaid(response: { text: () => Promise<string> }): Promise<string> {
  return Promise.race([response.text().catch(() => '(no body)'), new Promise<string>((resolve) => setTimeout(() => resolve('(no body read in 5 s)'), 5_000))])
}

/** The body of the request a press sent, as an object, or `NOT MEASURED`. */
export function theBodyOf(request: { postDataJSON: () => unknown; postData: () => string | null }, what: string): Record<string, unknown> {
  const sent: unknown = request.postDataJSON()

  if (typeof sent !== 'object' || sent === null || Array.isArray(sent)) {
    throw notMeasured(`the body of ${what} could not be read as an object: ${String(request.postData()).slice(0, 200)}`)
  }

  return { ...sent }
}

/** What a page says, as one list of amounts, where the row of a member on the list of payments says what he is expected to pay. */
export async function theExpectedOnTheList(page: Page, member: FeeMember): Promise<{ figure: number; currency: string }> {
  const row = theOwing(page).getByRole('row').filter({ hasText: member.name })

  await expect(row, `the list of payments has no single row of ${member.name}`).toHaveCount(1)

  const written = await row.locator('.activate__figure').textContent()

  return anAmount((written ?? '').replace(/\s+/g, ' ').trim())
}
