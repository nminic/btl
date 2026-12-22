/** Where a statement is taken. Written once so the screen and the cases about it cannot part. */
export const STATEMENTS = '/api/statements'

/** Where the payments of every statement that still wait for a person are read. */
export const STATEMENT_LINES = '/api/statements/lines'

/**
 * A member a payment on a statement may be about: the one its reference names, or one whose first and
 * last name the payer is (owner, 24.10.2026, PDL „Učitavanje izvoda iz banke": „Uplata bez poziva na
 * broj dobija predlog člana po imenu i prezimenu uplatioca"). The number and the town are what tell two
 * of one name apart, as on the list below it.
 */
export type Candidate = {
  competitorId: number
  memberNumber: string
  firstName: string
  lastName: string
  city: string
}

/**
 * What a payment on a statement is: booked, credited whole to the balance of an exempt member (owner, 20.12.2026),
 * already settled by the member it is about, set aside as no membership fee („Nije članarina", owner, 25.10.2026),
 * or waiting.
 */
export type LineState = 'booked' | 'credited' | 'alreadyRecorded' | 'setAside' | 'waiting'

/** Where „Nije članarina" closes one line. */
export function setAsideAt(line: number): string {
  return `${STATEMENT_LINES}/${line}/set-aside`
}

/** „Potvrdi sve pouzdane (N)” (owner, 19.12.2026): the lines the window showed as reliable. */
export const CONFIRM_RELIABLE = `${STATEMENT_LINES}/confirm-reliable`

/** „Odveži stavku” (owner, 20.12.2026). */
export function unbindAt(line: number): string {
  return `${STATEMENT_LINES}/${line}/unbind`
}

/** The whole amount of the line onto the balance of an exempt member (owner, 20.12.2026). */
export function toTheBalanceAt(line: number): string {
  return `${STATEMENT_LINES}/${line}/to-the-balance`
}

/** What the group confirmation can be refused with as a whole. */
export const WHEN_CONFIRMING_THE_GROUP: Record<string, string> = {
  theFormIsNotComplete: 'rosterScreen.statementRefused.theFormIsNotComplete',
}

/** What „Odveži stavku” can be refused with. */
export const WHEN_UNBINDING: Record<string, string> = {
  theFormIsNotComplete: 'rosterScreen.statementRefused.theFormIsNotComplete',
  theStatementLineIsSettled: 'review.statement.setAsideRefused.theStatementLineIsSettled',
  theStatementLineIsNotHis: 'rosterScreen.statementRefused.theStatementLineIsNotHis',
}

/** What the credit of an exempt member can be refused with: its own word, and the booking's for the line. */
export const WHEN_CREDITING: Record<string, string> = {
  theFormIsNotComplete: 'rosterScreen.statementRefused.theFormIsNotComplete',
  theMemberIsNotExempt: 'rosterScreen.statementRefused.theMemberIsNotExempt',
  theCompetitorDoesNotExist: 'verification.activationRefused.theCompetitorDoesNotExist',
  theStatementLineIsNotKnown: 'verification.activationRefused.theStatementLineIsNotKnown',
  theStatementLineIsSettled: 'verification.activationRefused.theStatementLineIsSettled',
  theStatementLineHasGivenItsSurplus: 'verification.activationRefused.theStatementLineHasGivenItsSurplus',
  theMemberDoesNotPayInDinars: 'verification.activationRefused.theMemberDoesNotPayInDinars',
}

/** What one line of the group confirmation came to (`StatementApi.Outcome`). */
export type Outcome = { line: number; outcome: 'booked' | 'settled' | 'notReliable' | 'refused'; reason: string | null }

/** The outcomes of a group confirmation, narrowed by looking at them (ADL A14), or null when they are not. */
export function outcomesIn(body: unknown): Outcome[] | null {
  if (!Array.isArray(body)) {
    return null
  }

  const outcomes: Outcome[] = []

  for (const one of body) {
    if (typeof one !== 'object' || one === null) {
      return null
    }

    const line: unknown = Reflect.get(one, 'line')
    const outcome: unknown = Reflect.get(one, 'outcome')
    const reason: unknown = Reflect.get(one, 'reason')

    if (
      typeof line !== 'number' ||
      (outcome !== 'booked' && outcome !== 'settled' && outcome !== 'notReliable' && outcome !== 'refused') ||
      (reason !== null && typeof reason !== 'string')
    ) {
      return null
    }

    outcomes.push({ line, outcome, reason })
  }

  return outcomes
}

/** What closing a line can be refused with (`StatementApi`, `refusals.test.ts` reads the route). */
export const WHEN_SETTING_A_LINE_ASIDE: Record<string, string> = {
  theStatementLineIsSettled: 'review.statement.setAsideRefused.theStatementLineIsSettled',
}

/**
 * One payment a statement says arrived, as `StatementApi` answers it.
 *
 * Everything the statement printed about it, which is what the decision names („uplatioca, njegov
 * račun, iznos, šifru plaćanja, svrhu i poziv na broj kad postoji"), and what the portal made of it.
 */
export type StatementLine = {
  id: number
  /** The day of the statement it is on, and its number. */
  dated: string
  statement: number
  payer: string
  payerAccount: string
  amount: number
  currency: string
  paymentCode: string
  purpose: string
  reference: string
  /** The season being paid for when the statement was taken. */
  season: number
  state: LineState
  /** Whom it was booked to, or who already holds the season; null while it waits. */
  member: Candidate | null
  /** While it waits: whom it may be about, both namesakes when there are two. */
  candidates: Candidate[]
  /** While it waits: why it was not booked by itself, one of `WhyALineWaits`. */
  waitsBecause: string
}

/** What taking a statement did: nothing is booked by itself (owner, 19.12.2026), so only its lines. */
export type Taken = {
  number: number
  dated: string
  lines: StatementLine[]
}

/**
 * THE SENTENCE FOR EACH REASON A PAYMENT WAITS, one for every constant of `WhyALineWaits.java`, which
 * `statement.test.ts` reads, in both directions.
 */
export const WHY_IT_WAITS: Record<string, string> = {
  noReference: 'review.statement.why.noReference',
  unknownReference: 'review.statement.why.unknownReference',
  anotherSeason: 'review.statement.why.anotherSeason',
  notInDinars: 'review.statement.why.notInDinars',
  notTheExpectedAmount: 'review.statement.why.notTheExpectedAmount',
  reliable: 'review.statement.why.reliable',
  nobodyNamed: 'review.statement.why.nobodyNamed',
  unbound: 'review.statement.why.unbound',
  pairedMemberLeft: 'review.statement.why.pairedMemberLeft',
  noNumber: 'review.statement.why.noNumber',
  notTheSeasonOnSale: 'review.statement.why.notTheSeasonOnSale',
  aPaymentStands: 'review.statement.why.aPaymentStands',
  aCancelledPayment: 'review.statement.why.aCancelledPayment',
  twoLines: 'review.statement.why.twoLines',
}

/**
 * THE FOUR GROUPS OF THE WINDOW OF A STATEMENT, read off the server's words and never worked out here: „Pouzdano”
 * is the word `reliable`, „Verovatno nije članarina” the word `nobodyNamed`, „Već evidentirano” the state
 * `alreadyRecorded`, and every other waiting line is „Ručna provera” (owner, 19.12.2026 and 20.12.2026).
 */
export type LineGroup = 'reliable' | 'manual' | 'notAFee' | 'already'

/**
 * WHOM A LINE THAT WAITS IS ABOUT, when it is about one man: the member who already holds the season of a line
 * „already recorded”; else the one candidate who owes it („onaj koji duguje je unapred upisan”, owner, 29.11.2026), or
 * the one candidate there is; null for a line naming nobody or several, which „Ispravi” settles first.
 */
export function whomItIsAbout(line: StatementLine, owes: (one: Candidate) => boolean): Candidate | null {
  if (line.state === 'alreadyRecorded') {
    return line.member
  }

  const owing = line.candidates.filter(owes)
  const [one, ...more] = owing.length === 1 ? owing : line.candidates

  return one === undefined || more.length > 0 ? null : one
}

/** Where the suggestion of a line came from, or that several are suggested and none is chosen. */
export type Origin = { said: 'byName' | 'byReference' } | { said: 'severalNotChosen'; count: number }

/**
 * THE WORDS OF WHERE A LINE'S SUGGESTION CAME FROM (owner, 28.11.2026, O9, and 29.11.2026, PR 856): „predlog po pozivu
 * na broj” where the line's reference names the man chosen (`StatementApi.candidatesFor`), „predlog po imenu uplatioca”
 * otherwise, and how many are suggested where two of them owe and none is chosen. Nothing for a line that suggests
 * nobody or is already recorded, and nothing where nobody of several owes, since each of them is named on the line.
 *
 * @param chosen what `whomItIsAbout` answered
 */
export function originOf(
  line: StatementLine,
  chosen: Candidate | null,
  owes: (one: Candidate) => boolean,
): Origin | null {
  if (line.state === 'alreadyRecorded' || line.candidates.length === 0) {
    return null
  }

  if (chosen !== null) {
    const byReference =
      chosen.memberNumber !== '' && line.reference.length === 10 && line.reference.slice(4) === chosen.memberNumber

    return { said: byReference ? 'byReference' : 'byName' }
  }

  const owing = line.candidates.filter(owes)

  return owing.length > 1 ? { said: 'severalNotChosen', count: owing.length } : null
}

/**
 * THE LINE THAT TAKES THE FOCUS WHEN SOME LEAVE: the first that stays after the first that left, else the last that
 * stays before it, else none (owner, 04.12.2026: the line after, or the one before for the last).
 */
export function lineToFocusAfter(shown: readonly number[], left: readonly number[]): number | null {
  const at = shown.findIndex((id) => left.includes(id))
  const stays = (id: number) => !left.includes(id)

  return shown.slice(at + 1).find(stays) ?? shown.slice(0, at).reverse().find(stays) ?? null
}

export function groupOf(line: StatementLine): LineGroup {
  if (line.state === 'alreadyRecorded') {
    return 'already'
  }

  return line.waitsBecause === 'reliable' ? 'reliable' : line.waitsBecause === 'nobodyNamed' ? 'notAFee' : 'manual'
}

/** What `POST /api/statements` can refuse, each to its sentence (`refusals.test.ts` reads the route). */
export const WHEN_TAKING_A_STATEMENT: Record<string, string> = {
  theStatementIsMissing: 'review.statement.refused.theStatementIsMissing',
  theStatementIsTooLarge: 'review.statement.refused.theStatementIsTooLarge',
  theFileIsNotAStatement: 'review.statement.refused.theFileIsNotAStatement',
  theStatementIsOfAnotherAccount: 'review.statement.refused.theStatementIsOfAnotherAccount',
}

/** The file as the route takes it: one part, named `statement`. */
export function statementToSend(file: File): FormData {
  const body = new FormData()

  body.append('statement', file)

  return body
}

/**
 * The payments that wait, read straight off the route, or nothing at all.
 *
 * A plain `fetch` and no token, for the reason `member/myBalance.ts` gives beside its own read: a read
 * needs none. **Null covers every way this can fail**, the same decision: no server, 401, 404 for a
 * moderator without the tick, a body that is not JSON or not a list of lines. The screen then draws no
 * list rather than an empty one, because „nothing waits" is a claim and a failed read is not.
 */
export async function whatWaits(): Promise<StatementLine[] | null> {
  let answer: Response

  try {
    answer = await fetch(STATEMENT_LINES)
  } catch {
    return null
  }

  if (!answer.ok) {
    return null
  }

  try {
    return linesIn(await answer.json())
  } catch {
    return null
  }
}

/** What a taking answered, narrowed by looking at it (ADL A14), or null when it is not one. */
export function takenIn(body: unknown): Taken | null {
  if (typeof body !== 'object' || body === null) {
    return null
  }

  const number: unknown = Reflect.get(body, 'number')
  const dated: unknown = Reflect.get(body, 'dated')
  const lines = linesIn(Reflect.get(body, 'lines'))

  if (typeof number !== 'number' || typeof dated !== 'string') {
    return null
  }

  return lines === null ? null : { number, dated, lines }
}

/** A list of lines, every one of them looked at, or null when any one is not a line. */
export function linesIn(body: unknown): StatementLine[] | null {
  if (!Array.isArray(body)) {
    return null
  }

  const lines: StatementLine[] = []

  for (const one of body) {
    const line = lineIn(one)

    if (line === null) {
      return null
    }

    lines.push(line)
  }

  return lines
}

/** A field that must be a text, or null when it is not one. */
function text(body: object, name: string): string | null {
  const value: unknown = Reflect.get(body, name)

  return typeof value === 'string' ? value : null
}

/**
 * A field the statement may not have printed (the payer's account, the code, the reference), or the
 * member's number and town, which a member may not have: answered as null by the route and drawn as
 * nothing, so it is read as an empty text. Anything else that is not a text is no line at all.
 */
function textOrNothing(body: object, name: string): string | null {
  const value: unknown = Reflect.get(body, name)

  return value === null ? '' : text(body, name)
}

function lineIn(body: unknown): StatementLine | null {
  if (typeof body !== 'object' || body === null) {
    return null
  }

  const id: unknown = Reflect.get(body, 'id')
  const statement: unknown = Reflect.get(body, 'statement')
  const amount: unknown = Reflect.get(body, 'amount')
  const season: unknown = Reflect.get(body, 'season')
  const state: unknown = Reflect.get(body, 'state')
  const dated = text(body, 'dated')
  const payer = text(body, 'payer')
  const payerAccount = textOrNothing(body, 'payerAccount')
  const currency = text(body, 'currency')
  const paymentCode = textOrNothing(body, 'paymentCode')
  const purpose = text(body, 'purpose')
  const reference = textOrNothing(body, 'reference')
  const waitsBecause = textOrNothing(body, 'waitsBecause')
  const memberBody: unknown = Reflect.get(body, 'member')
  const member = memberBody === null ? null : candidateIn(memberBody)
  const candidatesBody: unknown = Reflect.get(body, 'candidates')

  if (
    typeof id !== 'number' ||
    typeof statement !== 'number' ||
    typeof amount !== 'number' ||
    typeof season !== 'number' ||
    (state !== 'booked' &&
      state !== 'credited' &&
      state !== 'alreadyRecorded' &&
      state !== 'setAside' &&
      state !== 'waiting') ||
    dated === null ||
    payer === null ||
    payerAccount === null ||
    currency === null ||
    paymentCode === null ||
    purpose === null ||
    reference === null ||
    waitsBecause === null ||
    (memberBody !== null && member === null) ||
    !Array.isArray(candidatesBody)
  ) {
    return null
  }

  const candidates: Candidate[] = []

  for (const one of candidatesBody) {
    const candidate = candidateIn(one)

    if (candidate === null) {
      return null
    }

    candidates.push(candidate)
  }

  return {
    id,
    dated,
    statement,
    payer,
    payerAccount,
    amount,
    currency,
    paymentCode,
    purpose,
    reference,
    season,
    state,
    member,
    candidates,
    waitsBecause,
  }
}

function candidateIn(body: unknown): Candidate | null {
  if (typeof body !== 'object' || body === null) {
    return null
  }

  const competitorId: unknown = Reflect.get(body, 'competitorId')
  const memberNumber = textOrNothing(body, 'memberNumber')
  const firstName = text(body, 'firstName')
  const lastName = text(body, 'lastName')
  const city = textOrNothing(body, 'city')

  if (
    typeof competitorId !== 'number' ||
    memberNumber === null ||
    firstName === null ||
    lastName === null ||
    city === null
  ) {
    return null
  }

  return { competitorId, memberNumber, firstName, lastName, city }
}
