import { methodFor, type PaymentMethod } from '../../data/paymentQr'
import {
  DEACTIVATION_REASONS,
  type DeactivationReason,
  type Gender,
  type MembershipBasis,
  type MembershipDue,
} from '../../data/types'
import { WHEN_BOOKING_A_PAYMENT, whatToDo, type Typed } from './activation'

/**
 * WHAT A SEASON OF A COMPETITOR OFFERS ON THE SCREEN „TAKMIČARI”, AND WHAT EACH OFFER SENDS (`RosterWindows.tsx`).
 *
 * The owner, 18.10.2026 (PDL P8, the section „Osnov članstva ima jedan dom”): „Osnov se menja i uplata
 * stornira opcijama na redu člana u moderaciji članova, ne posebnim ekranom.” And, each chosen with the
 * recommendation: „Promene osnova na redu člana idu u oba smera. Oslobođenje se može povući (storno) i
 * preko njega se može upisati uplata; aktivacija iz balansa se može stornirati”, and „Iz aktivacije iz
 * balansa se na redu ne prelazi direktno u uplatu ni u oslobođenje: storno (balans se vraća
 * protivstavkom), pa nova radnja.”
 *
 * Its own module rather than functions beside the row, for the reason `activation.ts` gives: a test
 * that has to mount React to ask which options a basis leads to measures a render, not a decision.
 *
 * A PAYMENT OVER THE EXEMPTION IS IN „Sve sezone”, beside the change the other way (owner, 22.12.2026, PDL „Promena
 * oslobođenja u uplatu”: „Dugme u prozor Članstvo”): one step through `PUT`, so his team, his racing pair and his right
 * to rank stay. It was an option of the row on the old screen „Članovi” until phase 5d.
 */

/**
 * What the season on sale offers BESIDE its deactivation, worked out from its basis. The deactivation itself needs no
 * field: every basis may be cancelled.
 */
export type Offered = {
  /** „Promeni osnov u oslobođenje”: from a payment only. */
  toTheExemption: boolean
  /** „Upiši uplatu” over the exemption: from an exemption only. */
  paymentOverTheExemption: boolean
}

export function offeredFor(basis: MembershipBasis | undefined): Offered {
  return { toTheExemption: basis === 'payment', paymentOverTheExemption: basis === 'feeExempt' }
}

/** The address of every act of this file, built in one place so a test cannot agree with a typo. */
export function membershipOnTheRow(memberNumber: string): string {
  return `/api/members/${memberNumber}/membership`
}

/**
 * `MemberMembershipApi.Cancelling`: the basis the screen showed, which the route compares with the
 * season as it stands and refuses when they differ (PDL P8, [IZVEDENO 18.10.2026] „Zahtev za storno ili
 * promenu nosi osnov koji je ekran pokazao”), and the season of the box, which is the season the route
 * cancels (owner, 22.10.2026: „da dodam ili oduzmem neku štikliranu unazad”). The route reads no season
 * off its clock for this, so the body is the only place the season is said.
 */
export function cancelling(
  basis: MembershipBasis,
  season: number,
  reason: DeactivationReason,
  note: string,
  undoesThePayment?: boolean,
): { basis: MembershipBasis; season: number; reason: DeactivationReason; note?: string; undoesThePayment?: boolean } {
  const said = note.trim()
  const chosen = asksAboutThePayment(basis, reason) && undoesThePayment !== undefined ? { undoesThePayment } : {}

  return said === '' ? { basis, season, reason, ...chosen } : { basis, season, reason, note: said, ...chosen }
}

/**
 * WHETHER THE WINDOW ASKS IF THE PAYMENT IS UNDONE: „Uz „Drugi razlog” administrator pri deaktiviranju bira i da li
 * se uplata poništava” (owner, 19.12.2026), and only a season on a payment has one to undo. The route's own condition
 * (`MemberMembershipApi.cancelling`), which refuses that reason of a payment without the choice.
 */
export function asksAboutThePayment(basis: MembershipBasis, reason: DeactivationReason): boolean {
  return reason === 'other' && basis === 'payment'
}

/**
 * THE REASONS A SEASON'S BASIS TAKES, the route's own rule (`MemberMembershipApi.offered`): the four of the owner
 * (19.12.2026); a balance has two, „Član aktiviran iz balansa ima samo dva razloga deaktiviranja, „Stornirana uplata” i
 * „Greška u evidenciji”, i oba vraćaju balans”; and an exemption holds no money, so „Stornirana uplata” is not its.
 */
export function reasonsFor(basis: MembershipBasis): DeactivationReason[] {
  return DEACTIVATION_REASONS.filter((reason) =>
    basis === 'balance'
      ? reason === 'paymentReversed' || reason === 'recordingError'
      : reason !== 'paymentReversed' || basis === 'payment',
  )
}

/**
 * THE PAYMENT A SEASON STANDS ON, SPLIT INTO WHAT WAS BOOKED AS THE MEMBERSHIP AND THE CREDIT, as
 * `MemberMembershipApi.ThePaymentOfTheSeason` answers it, in the money of the payment. The window of a deactivation
 * says both before it is confirmed: „Prozor pre potvrde pokazuje oba iznosa (primer R4: „Članstvo za 2027. se gasi. Od
 * uplate od 6.000 RSD stornira se samo članarina od 4.800 RSD. Kredit od 1.200 RSD ostaje evidentiran. Trenutni
 * balans se ne menja.”)” (owner, 20.12.2026).
 */
export type PaymentOfTheSeason = {
  received: number
  asMembership: number
  credit: number
  currency: 'RSD' | 'EUR'
  /** What „Greška u evidenciji” would take off the balance now, from the function that takes it (owner, 20.12.2026). */
  takenBack: number
  takenBackCurrency: 'RSD' | 'EUR'
  /** `credit` in `takenBackCurrency`: the two currencies differ for a member who changed country since he paid. */
  creditToday: number
}

/** Where the window reads it: the address of the acts of the row, with the season asked as a parameter. */
export function paymentOfTheSeasonAt(memberNumber: string, season: number): string {
  return `${membershipOnTheRow(memberNumber)}?season=${season}`
}

/**
 * The seven fields, narrowed by looking at them; null for a season that stands on no payment, which the route answers
 * with the four empty, and for anything else that is not this answer.
 */
export function paymentOfTheSeasonIn(body: unknown): PaymentOfTheSeason | null {
  if (typeof body !== 'object' || body === null) {
    return null
  }

  const received: unknown = Reflect.get(body, 'received')
  const asMembership: unknown = Reflect.get(body, 'asMembership')
  const credit: unknown = Reflect.get(body, 'credit')
  const currency: unknown = Reflect.get(body, 'currency')
  const takenBack: unknown = Reflect.get(body, 'takenBack')
  const takenBackCurrency: unknown = Reflect.get(body, 'takenBackCurrency')
  const creditToday: unknown = Reflect.get(body, 'creditToday')

  if (
    typeof received !== 'number' ||
    typeof asMembership !== 'number' ||
    typeof credit !== 'number' ||
    (currency !== 'RSD' && currency !== 'EUR') ||
    typeof takenBack !== 'number' ||
    (takenBackCurrency !== 'RSD' && takenBackCurrency !== 'EUR') ||
    typeof creditToday !== 'number'
  ) {
    return null
  }

  return { received, asMembership, credit, currency, takenBack, takenBackCurrency, creditToday }
}

/** The read itself: null for whatever is not the answer, so the window says nothing it was not told. */
export async function readThePaymentOfTheSeason(memberNumber: string, season: number): Promise<PaymentOfTheSeason | null> {
  try {
    const answer = await fetch(paymentOfTheSeasonAt(memberNumber, season))

    return answer.ok ? paymentOfTheSeasonIn(await answer.json()) : null
  } catch {
    return null
  }
}

/** „Ponovno aktiviranje ... koristi postojeću uplatu iste sezone kao osnov” (owner, 19.12.2026): the season, on the
 *  payment that stands for it, through the address an exemption is granted at. */
export function reactivating(season: number): { basis: 'payment'; season: number } {
  return { basis: 'payment', season }
}

/** `MemberMembershipApi.Granting`: the one basis a season he holds none of may be granted, and the season. */
export function granting(season: number): { basis: 'feeExempt'; season: number } {
  return { basis: 'feeExempt', season }
}

/**
 * WHETHER THE BOX OF A SEASON ACTS, which is the route's own answer (`MemberMembershipApi.whyNot`): the
 * season on sale, and a season the freeze has written down (`GET /api/frozen-seasons`, the row and never
 * the clock, ADL 08.11.2026). The owner, 24.11.2026, chosen with the recommendation: „Sezona koja se
 * završila ne dira se od 15.10. do zamrzavanja 1.1. u 16:00: njena kućica je u tom prozoru neaktivna, a
 * posle zamrzavanja se sme štiklirati i odštiklirati.” So a season between the two is drawn and does not
 * act, and a season the screen has not yet read as frozen does not act either: the route would refuse it.
 */
export function actsOn(seasonOnSale: number, season: number, frozen: readonly number[]): boolean {
  return season === seasonOnSale || frozen.includes(season)
}

/** `MemberMembershipApi.Changing` from a payment to the exemption. */
export const TO_THE_EXEMPTION: { from: 'payment'; to: 'feeExempt' } = { from: 'payment', to: 'feeExempt' }

/**
 * THE REST OFF HIS BALANCE, ALWAYS: „Ostalo se skida sa balansa” (owner, 18.10.2026), and PDL P8, „[IZVEDENO
 * 18.10.2026] Na redu člana balans se uvek koristi za ostatak; nema kućice kao na ekranu Uplate.” The route books it so
 * (`MemberMembershipApi`, `includeBalance` true).
 */
const THE_BALANCE_ALWAYS_PAYS = true

/** `MemberMembershipApi.Changing`'s money: what arrived and how. */
export type Booking = { received: number; method: PaymentMethod }

/** `MemberMembershipApi.Changing` from the exemption to a payment, with what arrived and how. */
export function overTheExemption(booking: Booking): Booking & { from: 'feeExempt'; to: 'payment' } {
  return { from: 'feeExempt', to: 'payment', ...booking }
}

export type Press =
  /** Nothing can be sent: the field is empty, holds a nought, cannot be read, or the money has no way to arrive. */
  | { press: 'nothing' }
  /** The money with the balance covers it, or more came. */
  | { press: 'sends'; body: Booking }
  /** „Prihvatam umanjen ukupan iznos?” before anything is sent (PDL P8, 18.10.2026). */
  | { press: 'asksAboutTheShortfall'; short: number; body: Booking }

/**
 * WHAT ONE PRESS OF „Upiši uplatu” SENDS, AND WHETHER IT ASKS FIRST. The decision is `activation.ts#whatToDo`, asked
 * with the balance always in, and the way the money arrived follows the money he pays in (`methodFor`).
 */
export function recording(
  one: Pick<MembershipDue, 'currency' | 'expected' | 'price' | 'balance'>,
  typed: Typed,
): Press {
  if (typed.got !== 'amount') {
    return { press: 'nothing' }
  }

  const method = methodFor(one.currency)

  if (method === null) {
    return { press: 'nothing' }
  }

  const body: Booking = { received: typed.value, method }
  const what = whatToDo(typed, one.expected, one.price, one.balance, THE_BALANCE_ALWAYS_PAYS)

  return what.does === 'asksAboutTheShortfall'
    ? { press: 'asksAboutTheShortfall', short: what.short, body }
    : { press: 'sends', body }
}

/** Four of the five reasons `MemberMembershipApi` declares, in this screen's words; the fifth is below. */
const THE_ROWS_OWN: Record<string, string> = {
  theFormIsNotComplete: 'admin.membershipRefused.theFormIsNotComplete',
  theBasisIsNotKnown: 'admin.membershipRefused.theBasisIsNotKnown',
  thisChangeIsNotOffered: 'admin.membershipRefused.thisChangeIsNotOffered',
  theBasisHasChanged: 'admin.membershipRefused.theBasisHasChanged',
}

/**
 * The fifth reason, which only the two acts that name a season meet: a season the box may not name now
 * (`MemberMembershipApi.THE_SEASON_IS_NOT_OFFERED`), in the owner's words of 24.11.2026: „Ova sezona se
 * sada ne može menjati.” `PUT` names no season, so the change and the payment over the exemption never meet it.
 */
const THE_BOXES_OWN: Record<string, string> = {
  theSeasonIsNotOffered: 'admin.membershipRefused.theSeasonIsNotOffered',
}

/** What only a deactivation meets: a reason the route does not know or the basis does not take, another reason
 *  with no explanation, a note too long (`MemberMembershipApi`, 19.12.2026). */
const THE_REASONS_OWN: Record<string, string> = {
  theReasonIsNotKnown: 'admin.membershipRefused.theReasonIsNotKnown',
  theReasonIsNotOffered: 'admin.membershipRefused.theReasonIsNotOffered',
  theReasonIsNotExplained: 'admin.membershipRefused.theReasonIsNotExplained',
  theNoteIsTooLong: 'admin.membershipRefused.theNoteIsTooLong',
}

/**
 * WHAT A CANCELLATION CAN BE REFUSED WITH: three of the four, and the season's. `thisChangeIsNotOffered`
 * is the change's alone, because `DELETE` names no change.
 */
export const WHEN_CANCELLING: Record<string, string> = {
  ...Object.fromEntries(Object.entries(THE_ROWS_OWN).filter(([reason]) => reason !== 'thisChangeIsNotOffered')),
  ...THE_BOXES_OWN,
  ...THE_REASONS_OWN,
}

/** WHAT A CHANGE TO THE EXEMPTION CAN BE REFUSED WITH: all four, and nothing of a booking. */
export const WHEN_CHANGING_TO_THE_EXEMPTION: Record<string, string> = THE_ROWS_OWN

/**
 * WHAT A GRANT CAN BE REFUSED WITH: all four as well, because `POST` names a basis and refuses any
 * but the exemption with `thisChangeIsNotOffered`, and a season that stands by then on another basis
 * with `theBasisHasChanged`; and the season's, because it names a season.
 */
export const WHEN_GRANTING_AN_EXEMPTION: Record<string, string> = { ...THE_ROWS_OWN, ...THE_BOXES_OWN }

/**
 * WHAT A PAYMENT OVER THE EXEMPTION CAN BE REFUSED WITH: the four, and what `BookingAPayment` can answer to money that
 * names no reference and no line of a statement and a man found by his number under a lock, which leaves out the two
 * about a reference, the one about a competitor who is not there and the five about a line.
 */
export const WHEN_PAYING_OVER_THE_EXEMPTION: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(WHEN_BOOKING_A_PAYMENT).filter(
      ([reason]) =>
        reason !== 'theReferenceIsNotShaped' &&
        reason !== 'theReferenceIsTaken' &&
        reason !== 'theCompetitorDoesNotExist' &&
        reason !== 'theStatementLineIsNotKnown' &&
        reason !== 'theStatementLineIsSettled' &&
        reason !== 'theStatementLineHasGivenItsSurplus' &&
        reason !== 'theAmountIsNotTheStatementLines' &&
        reason !== 'theMemberDoesNotPayInDinars',
    ),
  ),
  ...THE_ROWS_OWN,
}

/**
 * THE WORD OF THE COLUMN „OSNOV" (owner, 22.10.2026, chosen with the recommendation: „Uplata",
 * „Oslobođen", for a woman „Oslobođena", „Balans"), as the key of the dictionary that says it.
 */
export function basisWordOf(basis: MembershipBasis, gender: Gender): string {
  return basis === 'feeExempt' ? `admin.basisWord.feeExempt${gender}` : `admin.basisWord.${basis}`
}
