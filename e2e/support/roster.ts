/**
 * THE ROSTER OF THE ADMINISTRATION (`GET /api/roster`), READ OFF THE SERVER, AND THE SCREEN „TAKMIČARI” THAT DRAWS IT.
 *
 * <p>Since phase 5d (owner, 22.12.2026, Q3: „Sve tri rute iz P7 se brišu u 5d, a e2e pomoćnici koji čitaju
 * `GET /api/payments` i `GET /api/members` u istom PR-u prelaze na `GET /api/roster`.”) the three lists the old screens
 * read are gone, and this is the one that serves what they served: every competitor with an account or a number, once,
 * with his memberships and what he owes for the season on sale (`RosterApi.Competitor`).
 *
 * <p><b>„Owes” is read off the row, not served as a list.</b> The old list of payments held an account (a competitor
 * the person registered himself) with no membership of the season on sale (`PaymentsDueApi.whoIsNotActiveIn`). A row of
 * the roster carries both facts, `registeredOn` for the account and `memberships` for the seasons held, so the same
 * question is asked of it here, and it is asked in one place.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { open, type Visit } from './opening.ts'
import type { Person } from './portal.ts'
import { notMeasured, type State } from './stack.ts'
import { shown } from './visits.ts'
import { words } from './words.ts'

/** What a case reads of one row of `GET /api/roster`. */
export type OnTheRoster = {
  competitorId: number
  memberNumber?: string
  firstName: string
  /** Absent for a member with no account (`RosterApi.Competitor.registeredOn`). */
  registeredOn?: string
  currency?: string
  expected?: number
  memberships: { season: number; basis: string }[]
}

export type TheRoster = { seasonOnSale: number; competitors: OnTheRoster[] }

const isRecord = (one: unknown): one is object => typeof one === 'object' && one !== null && !Array.isArray(one)

/** A field of an object read off the wire, or nothing, without a cast. */
const field = (one: object, name: string): unknown => (name in one ? Reflect.get(one, name) : undefined)

function rowOf(one: unknown): OnTheRoster | undefined {
  if (!isRecord(one)) {
    return undefined
  }

  const id = field(one, 'competitorId')
  const firstName = field(one, 'firstName')

  if (typeof id !== 'number' || typeof firstName !== 'string') {
    return undefined
  }

  const held = field(one, 'memberships')
  const number = field(one, 'memberNumber')
  const registered = field(one, 'registeredOn')
  const currency = field(one, 'currency')
  const expected = field(one, 'expected')

  return {
    competitorId: id,
    firstName,
    ...(typeof number === 'string' ? { memberNumber: number } : {}),
    ...(typeof registered === 'string' ? { registeredOn: registered } : {}),
    ...(typeof currency === 'string' ? { currency } : {}),
    ...(typeof expected === 'number' ? { expected } : {}),
    memberships: (Array.isArray(held) ? held : []).flatMap((season: unknown) => {
      const year = isRecord(season) ? field(season, 'season') : undefined
      const basis = isRecord(season) ? field(season, 'basis') : undefined

      return typeof year === 'number' && typeof basis === 'string' ? [{ season: year, basis }] : []
    }),
  }
}

/** The whole roster, as the administration reads it. A reader the server refuses is `NOT MEASURED`, never an empty list. */
export async function theRoster(admin: Person): Promise<TheRoster> {
  const answer = await admin.send('GET', '/api/roster')
  const read: unknown = answer.status === 200 ? answer.json() : null
  const season = isRecord(read) ? field(read, 'seasonOnSale') : undefined
  const competitors = isRecord(read) ? field(read, 'competitors') : undefined

  if (typeof season !== 'number' || !Array.isArray(competitors)) {
    throw notMeasured(`GET /api/roster answered ${String(answer.status)}: ${answer.text.slice(0, 300)}`)
  }

  return { seasonOnSale: season, competitors: competitors.flatMap((one: unknown) => rowOf(one) ?? []) }
}

/** What the server says somebody owes for the season on sale: his competitor, and the amount in his own money. */
export type Due = { competitorId: number; firstName: string; expected: number; currency: string }

/**
 * The row of somebody who owes the season on sale: an account, no membership of that season, and the amount the server
 * expects of him. Nothing for a row that does not owe, which is how „he is no longer on the list of those who owe” is
 * told now.
 */
export function theDueOn(roster: TheRoster, firstName: string): Due | undefined {
  const row = roster.competitors.find((one) => one.firstName === firstName)

  if (
    row === undefined ||
    row.registeredOn === undefined ||
    row.currency === undefined ||
    row.expected === undefined ||
    row.memberships.some((one) => one.season === roster.seasonOnSale)
  ) {
    return undefined
  }

  return { competitorId: row.competitorId, firstName, expected: row.expected, currency: row.currency }
}

/** The row of a competitor by his first name, or `NOT MEASURED`. */
export async function hisRowOnTheRoster(admin: Person, firstName: string): Promise<OnTheRoster> {
  const found = (await theRoster(admin)).competitors.find((one) => one.firstName === firstName)

  if (found === undefined) {
    throw notMeasured(`GET /api/roster does not serve ${firstName}`)
  }

  return found
}

/** The table of the screen „Takmičari”. */
export const theRosterTable = (page: Page) => page.getByRole('table', { name: words('rosterScreen.table'), exact: true })

/** The window the screen opens over the table, by its title. */
export const theWindow = (page: Page, title: string) => page.getByRole('dialog', { name: title, exact: true })

/** The address of the screen, on the view „Svi takmičari”, which is the one that lists a member who asks nothing. */
export const theRosterAddress = (state: State) => `${state.portal}/sr/administracija/takmicari?prikaz=svi`

/**
 * Opens the screen „Takmičari” on „Svi takmičari”, narrows it by a term when one is given, and hands back the table. The
 * term is what the row's own search takes (name, surname or number), typed into the box, never into the address.
 */
export async function theRosterScreen(visit: Visit, state: State, search?: string): Promise<Locator> {
  await open(visit, theRosterAddress(state))

  if (search !== undefined) {
    const box = visit.page.getByLabel(words('rosterScreen.search'), { exact: true })

    await expect(box).toBeVisible({ timeout: 15_000 })
    await box.fill(search)
  }

  const table = theRosterTable(visit.page)

  await shown(table, 'the screen Takmičari draws no table')

  return table
}

/** What the box of the membership of a row says of the season on sale, where the row owes it: the amount, as the portal writes it. */
export async function theExpectedOnTheRoster(table: Locator, row: Locator): Promise<string> {
  await expect(row, 'the screen Takmičari has no single row of the member').toHaveCount(1)

  const heads = (await table.getByRole('columnheader').allTextContents()).map((one) => one.replace(/\s+/g, ' ').trim())
  const at = heads.findIndex((one) => one.startsWith(words('rosterScreen.columns.membership')))

  expect(at, `the table has no column „${words('rosterScreen.columns.membership')}", its columns are ${JSON.stringify(heads)}`).toBeGreaterThanOrEqual(0)

  const written = row
    .getByRole('cell')
    .nth(at)
    .locator('.two-lines__first')
    .getByText(/^\d{1,3}(?:\.\d{3})*(?:,\d{1,2})? (?:RSD|EUR)$/)

  await expect(written, 'the box of the membership does not say what he owes for the season on sale').toHaveCount(1)

  return (await written.textContent())?.trim() ?? ''
}
