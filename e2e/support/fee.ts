/**
 * THE MEMBERS A CASE OF THE FEE MAKES FOR ITSELF, AND WHAT THE SERVER SAYS THEY OWE: from Serbia or from abroad,
 * with a number or without one, with a balance or with none. Each is made through the portal's own routes and never
 * by SQL (ADL A33, „Podaci za e2e nastaju kroz same rute portala"), and each carries a mark nobody else in the run is
 * given, so a case asserts about its own records.
 *
 * <p><b>Where a member lives decides how he pays</b>, and that is why a case picks his town: PDL „Način plaćanja zavisi
 * od države člana, do daljnjeg." A member of Serbia pays by the slip with its code, in dinars, and is never shown
 * PayPal; a member from abroad pays by PayPal, in euro. The seed's members all live in the first town of the codebook,
 * which is abroad, so a member of Serbia is registered here in the first Serbian town `/api/places` serves.
 *
 * <p><b>A member with a number and no season on sale</b> is the seed's „lapsed" shape: paid, and then the season his
 * payment bought is cancelled, which leaves him his number (`seed.ts`).
 *
 * <p><b>A member with a balance</b> is one who brought somebody in: the newcomer registers with his code and pays, and
 * the referrer is credited the row „Preporuka novog člana" in his own money (PDL, the referral, „na balans
 * automatski, u trenutku kad se novom članu aktivira članarina"). That is the only road to a balance the routes give
 * without making him a member of the season on sale.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { aMark } from './league.ts'
import { Person } from './portal.ts'
import { aConfirmedMember, theDueOf, type Where } from './seed.ts'
import { notMeasured, sessionsFolder, type State } from './stack.ts'

/** One row of the price list as `GET /api/pricing` serves it. */
export type PriceRow = { key: string; label: string; kind: string; from: string | null; to: string | null; eur: number; rsd: number | null; ranking: boolean | null }

const isRow = (one: unknown): one is PriceRow =>
  typeof one === 'object' && one !== null && 'key' in one && typeof one.key === 'string' && 'kind' in one && 'eur' in one && typeof one.eur === 'number'

/** The price list the server serves today, to anybody. */
export async function thePriceList(state: State): Promise<PriceRow[]> {
  const answer = await new Person(state.backend).send('GET', '/api/pricing')
  const read: unknown = answer.status === 200 ? answer.json() : null

  if (!Array.isArray(read) || !read.every(isRow)) {
    throw notMeasured(`GET /api/pricing answered ${answer.status}: ${answer.text.slice(0, 300)}`)
  }

  return read
}

/**
 * THE PERIOD OF THE PRICE LIST IN FORCE ON A DAY, read off the served rows by their first and last day and never by a
 * key written here: the one period whose days hold the day's month and day. On none of the suite's days is the list
 * read as another day (`SeasonClock.dayThePriceListIsReadOn` moves only the first sale of 2026), so the day is the day.
 */
export function theRowInForceOn(rows: PriceRow[], day: string): PriceRow {
  const monthAndDay = day.slice(5)
  const found = rows.filter((row) => row.kind === 'period' && row.from !== null && row.to !== null && row.from <= monthAndDay && monthAndDay <= row.to)

  if (found.length !== 1 || found[0] === undefined) {
    throw notMeasured(`${found.length} periods of the price list hold ${day}: ${JSON.stringify(rows)}`)
  }

  return found[0]
}

/** The first town of the codebook in a country, by the two letters `/api/places` serves beside each town. */
export async function aTownIn(state: State, country: string): Promise<number> {
  const read: unknown = (await new Person(state.backend).send('GET', '/api/places')).json()
  const town: unknown = (Array.isArray(read) ? read : []).find((one: unknown) => Array.isArray(one) && one[2] === country)

  if (!Array.isArray(town) || typeof town[0] !== 'number') {
    throw notMeasured(`GET /api/places serves no town in ${country}`)
  }

  return town[0]
}

/** The season the server sells today, as the administration's list of payments names it. */
export async function theSeasonOnSale(admin: Person): Promise<number> {
  const read: unknown = (await admin.send('GET', '/api/payments')).json()
  const season = typeof read === 'object' && read !== null && 'season' in read ? read.season : undefined

  if (typeof season !== 'number') {
    throw notMeasured(`GET /api/payments names no season: ${JSON.stringify(read).slice(0, 200)}`)
  }

  return season
}

type Me = { memberNumber?: string; active?: boolean; membershipSeason?: number; referralCode?: string; country?: string }

/** What `GET /api/me` says of the member this person is. */
export async function hisRecord(person: Person): Promise<Me> {
  const read: unknown = (await person.send('GET', '/api/me')).json()
  const member: unknown = typeof read === 'object' && read !== null && 'member' in read ? read.member : undefined

  if (typeof member !== 'object' || member === null) {
    throw notMeasured(`GET /api/me carries no member: ${JSON.stringify(read).slice(0, 300)}`)
  }

  return { ...member }
}

/** A member of a case of the fee. `memberNumber` is null for somebody who has never paid. */
export type FeeMember = {
  firstName: string
  name: string
  email: string
  competitorId: number
  memberNumber: string | null
  session: string
  person: Person
}

export type Making = {
  /** Where he lives: `RS`, or anywhere else, which is the seed's own town abroad. */
  from: 'RS' | 'abroad'
  /**
   * Never paid; paid and his season cancelled, which leaves him a number, no season on sale and a cancelled payment
   * of it; or freed of the fee and that cancelled, which leaves him a number, no season on sale and NO payment of it,
   * the shape a line of a statement can be reliable for (owner, 20.12.2026, phase 3 (c): „Sezona u kojoj član ima samo
   * storniranu uplatu: nova stavka ide na ručnu proveru.”).
   */
  paid: 'never' | 'lapsed' | 'freedThenCancelled'
  /** The code of the member who brought him. */
  referredBy?: string
}

function expectMade(what: string, answer: { status: number; text: string }) {
  if (answer.status < 200 || answer.status > 299) {
    throw notMeasured(`${what} answered ${answer.status}: ${answer.text.slice(0, 300)}`)
  }
}

/** Books what a member is expected to pay, as the Payments screen's „Aktiviraj" does: the setting of a case, never what it measures. */
export async function bookHisFee(admin: Person, firstName: string): Promise<string> {
  const due = await theDueOf(admin, firstName)
  const paid = await admin.send('POST', '/api/payments', { competitorId: due.competitorId, received: due.expected, useTheBalance: false, method: due.currency === 'RSD' ? 'ips' : 'paypal' })

  expectMade(`booking the payment of ${firstName}`, paid)

  const booked: unknown = paid.json()
  const number = typeof booked === 'object' && booked !== null && 'memberNumber' in booked ? booked.memberNumber : undefined

  if (typeof number !== 'string') {
    throw notMeasured(`booking the payment of ${firstName} gave no number: ${paid.text}`)
  }

  return number
}

/**
 * A MEMBER OF A CASE, made as `making` says and named `E2e<who><mark>`. Answers his id on the list of payments, which
 * is the key the Payments screen sends, read while he still owes.
 */
export async function aFeeMember(state: State, who: string, making: Making): Promise<FeeMember> {
  const tag = `${who}${aMark()}`
  const firstName = `E2e${tag}`
  const where: Where = { day: state.day, backend: state.backend, mailbox: state.mailbox }
  const placeId = making.from === 'RS' ? await aTownIn(state, 'RS') : undefined
  const { person, email } = await aConfirmedMember(where, tag, undefined, {
    ...(placeId === undefined ? {} : { placeId }),
    ...(making.referredBy === undefined ? {} : { referredBy: making.referredBy }),
  })
  const admin = Person.fromTheSessionIn(state.backend, state.roles.superadmin ?? '')
  const due = await theDueOf(admin, firstName)
  let memberNumber: string | null = null

  if (making.paid === 'lapsed') {
    memberNumber = await bookHisFee(admin, firstName)

    const season = (await hisRecord(person)).membershipSeason

    expectMade(`cancelling the season of ${firstName}`, await admin.send('DELETE', `/api/members/${memberNumber}/membership`, { basis: 'payment', season, reason: 'recordingError' }))

    const after = await hisRecord(person)

    if (after.active !== false || after.memberNumber !== memberNumber) {
      throw notMeasured(`${firstName} was paid for and cancelled, and is not a member with a number and no season: ${JSON.stringify(after)}`)
    }
  }

  if (making.paid === 'freedThenCancelled') {
    expectMade(`freeing ${firstName} of the fee`, await admin.send('POST', '/api/memberships', { competitorId: due.competitorId, ground: 'feeExempt' }))

    const freed = await hisRecord(person)

    memberNumber = freed.memberNumber ?? null

    expectMade(
      `cancelling the exemption of ${firstName}`,
      await admin.send('DELETE', `/api/members/${memberNumber ?? ''}/membership`, { basis: 'feeExempt', season: freed.membershipSeason, reason: 'recordingError' }),
    )

    const after = await hisRecord(person)

    if (after.active !== false || memberNumber === null || after.memberNumber !== memberNumber) {
      throw notMeasured(`${firstName} was freed of the fee and cancelled, and is not a member with a number and no season: ${JSON.stringify(after)}`)
    }
  }

  const folder = sessionsFolder(state.day)

  mkdirSync(folder, { recursive: true })

  const session = join(folder, `${tag}.json`)

  person.keepTheSessionIn(session)

  return { firstName, name: `${firstName} Etoetović`, email, competitorId: due.competitorId, memberNumber, session, person }
}

/**
 * A MEMBER OF SERBIA WITH A NUMBER AND A BALANCE, and the newcomer he brought: he is made lapsed, the newcomer registers
 * with his code and is paid for, and the server credits him the referral in dinars. Answers him and the balance the
 * server says he holds, asked of `GET /api/me/membership`.
 */
export async function aMemberWithABalance(state: State, who: string): Promise<{ member: FeeMember; balance: number }> {
  const member = await aFeeMember(state, who, { from: 'RS', paid: 'lapsed' })
  const code = (await hisRecord(member.person)).referralCode

  if (code === undefined) {
    throw notMeasured(`${member.name} has no referral code to bring anybody in with`)
  }

  const brought = await aFeeMember(state, `${who}Doveden`, { from: 'RS', paid: 'never', referredBy: code })
  const admin = Person.fromTheSessionIn(state.backend, state.roles.superadmin ?? '')

  await bookHisFee(admin, brought.firstName)

  const owed: unknown = (await member.person.send('GET', '/api/me/membership')).json()
  const balance = typeof owed === 'object' && owed !== null && 'balance' in owed && typeof owed.balance === 'object' && owed.balance !== null && 'amount' in owed.balance ? owed.balance.amount : undefined

  if (typeof balance !== 'number' || balance <= 0) {
    throw notMeasured(`${member.name} brought ${brought.name} in, who paid, and holds no balance: ${JSON.stringify(owed)}`)
  }

  return { member, balance }
}
