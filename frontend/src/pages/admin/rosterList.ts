import {
  ROSTER_TASKS,
  type DeactivationReason,
  type MembershipDue,
  type RosterLetter,
  type RosterPaid,
  type RosterRow,
  type RosterTaskKind,
} from '../../data/types'

/** Where the screen „Takmičari” answers, below the language. */
export const ROSTER_PATH = 'administracija/takmicari'

/**
 * WHAT THE SCREEN „TAKMIČARI” WORKS OUT FROM THE WHOLE LIST, with no screen in it, so every rule can be
 * asked without mounting a table (owner, 19.12.2026, PDL „Ekran „Takmičari” u administraciji”).
 *
 * The list arrives whole and nothing pages it (owner: „Bez serverske paginacije”), so every count here is
 * over the whole list and never over what one screen shows.
 */

/** The two operational filters (owner, 19.12.2026: „filteri „Svi takmičari” i „Zahteva akciju””). */
export type Operational = 'all' | 'action'

/** The parameters of the address that hold the choice of the filters, so a refresh and the button Back find it
 *  where it was left and the browser keeps nothing for it (19.12.2026: the policy of privacy names every store
 *  the portal keeps in a browser, and its words are the owner's alone). */
export const OPERATIONAL_PARAM = 'prikaz'
export const KINDS_PARAM = 'vrsta'

const OPERATIONAL_IN_ADDRESS = { all: 'svi', action: 'akcija' } satisfies Record<Operational, string>

/**
 * WHAT THE ADDRESS SAYS OF THE FILTERS: the operational filter (`null` while it is not there or says
 * nothing the screen knows, so the screen opens as the owner decided: „Otvara se na radnoj listi kad nije
 * prazna, inače na „Svi takmičari”. Izbor se pamti dok se ne promeni.”) and the kinds of the work list
 * (`null` while the address names none, which is every kind). A kind the screen does not know is dropped.
 */
export function choiceInAddress(params: URLSearchParams): {
  operational: Operational | null
  kinds: ReadonlySet<RosterTaskKind> | null
} {
  const said = params.get(OPERATIONAL_PARAM)
  const operational: Operational | null =
    said === OPERATIONAL_IN_ADDRESS.all ? 'all' : said === OPERATIONAL_IN_ADDRESS.action ? 'action' : null
  const kinds = params.get(KINDS_PARAM)

  return {
    operational,
    kinds:
      kinds === null
        ? null
        : new Set(ROSTER_TASKS.filter((kind) => kinds.split(',').includes(kind))),
  }
}

/**
 * THE CHOICE THE SCREEN OPENS ON: the address when it says a filter (and then the whole choice is the address's,
 * the kinds it names or every kind), otherwise what the reader chose earlier in the visit, otherwise nothing,
 * which is the default of the owner's decision („Otvara se na radnoj listi kad nije prazna, inače na „Svi
 * takmičari””).
 */
export function choiceOf(
  params: URLSearchParams,
  remembered: { operational: Operational; kinds: ReadonlySet<RosterTaskKind> | null } | null,
): { operational: Operational | null; kinds: ReadonlySet<RosterTaskKind> } {
  const said = choiceInAddress(params)
  const own = said.operational === null ? remembered : said
  const every: ReadonlySet<RosterTaskKind> = new Set(ROSTER_TASKS)

  return {
    operational: own === null ? null : own.operational,
    kinds: own?.kinds ?? every,
  }
}

/** The address with the choice written into it, every other parameter left as it stood. The kinds are
 *  written only while they are not all of them, so the address of the plain screen stays plain. */
export function addressWithChoice(
  params: URLSearchParams,
  operational: Operational,
  kinds: ReadonlySet<RosterTaskKind>,
): URLSearchParams {
  const next = new URLSearchParams(params)

  next.set(OPERATIONAL_PARAM, OPERATIONAL_IN_ADDRESS[operational])

  if (ROSTER_TASKS.every((kind) => kinds.has(kind))) {
    next.delete(KINDS_PARAM)
  } else {
    next.set(KINDS_PARAM, ROSTER_TASKS.filter((kind) => kinds.has(kind)).join(','))
  }

  return next
}

/**
 * THE PRIORITY OF EACH KIND, the specification's own order, which the owner accepted: „1. Nerešene uplate.
 * 2. Moderacija profila. 3. Nepotvrđene prijave. 4. Podsetnici za uplatu.” A bio and a photo are one step,
 * „Moderacija profila”.
 */
export const PRIORITY: Record<RosterTaskKind, number> = {
  payment: 0,
  bio: 1,
  photo: 1,
  unconfirmed: 2,
  reminder: 3,
}

/** The kinds a row has a task of, each once. */
export function kindsOf(row: RosterRow): Set<RosterTaskKind> {
  return new Set(row.tasks.map((task) => task.kind))
}

/** Whether the row has a task of one of the chosen kinds. */
export function needsActionOf(row: RosterRow, chosen: ReadonlySet<RosterTaskKind>): boolean {
  return row.tasks.some((task) => chosen.has(task.kind))
}

/**
 * THE COUNTS OF THE TWO FILTERS AND OF EVERY KIND, and every one of them is a count of PEOPLE: „Broj radne
 * liste je broj jedinstvenih takmičara” (owner, 19.12.2026), and a kind's count is how many people have a
 * task of it, never how many tasks there are.
 */
export function countsOf(rows: readonly RosterRow[]): {
  all: number
  action: number
  kinds: Record<RosterTaskKind, number>
} {
  const kinds: Record<RosterTaskKind, number> = { payment: 0, bio: 0, photo: 0, unconfirmed: 0, reminder: 0 }

  for (const row of rows) {
    for (const kind of kindsOf(row)) {
      kinds[kind] += 1
    }
  }

  return { all: rows.length, action: rows.filter((row) => row.tasks.length > 0).length, kinds }
}

/**
 * „SVI TAKMIČARI” WITH NO SORT CHOSEN (owner, 19.12.2026): „ide po članskom broju, a prijave bez broja na
 * kraju, najnovije prve.” Two registrations of one day are ordered by the key, the later first, so the
 * order is total.
 */
export function inTheOrderOfAll(rows: readonly RosterRow[]): RosterRow[] {
  return [...rows].sort((one, other) => {
    if (one.memberNumber !== undefined && other.memberNumber !== undefined) {
      return one.memberNumber.localeCompare(other.memberNumber)
    }

    if (one.memberNumber !== undefined || other.memberNumber !== undefined) {
      return one.memberNumber === undefined ? 1 : -1
    }

    const day = (other.registeredOn ?? '').localeCompare(one.registeredOn ?? '')

    return day !== 0 ? day : other.competitorId - one.competitorId
  })
}

/** The most pressing of a row's tasks among the chosen kinds: its priority and the day it began. */
function mostPressing(row: RosterRow, chosen: ReadonlySet<RosterTaskKind>): { step: number; since: string } {
  return row.tasks
    .filter((task) => chosen.has(task.kind))
    .map((task) => ({ step: PRIORITY[task.kind], since: task.since }))
    .reduce((best, one) =>
      one.step < best.step || (one.step === best.step && one.since < best.since) ? one : best,
    )
}

/**
 * „ZAHTEVA AKCIJU” IN THE ORDER OF ITS PRIORITY (the specification, accepted by the owner): the most
 * pressing kind first, and „Unutar istog prioriteta najstariji nerešeni zahtev prvi”. Only the rows with a
 * task of a chosen kind, because „Tabela uvek pokazuje samo redove koji odgovaraju izabranom filteru”.
 */
export function inTheOrderOfAction(rows: readonly RosterRow[], chosen: ReadonlySet<RosterTaskKind>): RosterRow[] {
  return rows
    .filter((row) => needsActionOf(row, chosen))
    .map((row) => ({ row, pressing: mostPressing(row, chosen) }))
    .sort(
      (one, other) =>
        one.pressing.step - other.pressing.step ||
        one.pressing.since.localeCompare(other.pressing.since) ||
        one.row.competitorId - other.row.competitorId,
    )
    .map(({ row }) => row)
}

/**
 * THE SEARCH (the specification, accepted: „Obezbediti brzu pretragu po: Imenu. Prezimenu. Članskom broju.”):
 * a part of the member number, or a part of the name and surname joined by a space, the shape
 * `PaymentsDueApi` searches in, so a name copied whole off a bank statement is found.
 */
export function matches(row: RosterRow, term: string): boolean {
  const asked = term.trim().toLocaleLowerCase('sr')

  if (asked === '') {
    return true
  }

  return (
    (row.memberNumber ?? '').includes(asked) ||
    `${row.firstName} ${row.lastName}`.toLocaleLowerCase('sr').includes(asked)
  )
}

/**
 * THE CALLING CODE OF EACH COUNTRY A MEMBER MAY LIVE IN, for the display of a telephone and nothing else.
 * A country not named here is left as written, which the decision allows: „broj koji se ne da srediti
 * pokazuje se kako je upisan”.
 */
const CALLING_CODES: Record<string, string> = {
  AL: '355',
  AT: '43',
  BA: '387',
  BG: '359',
  CH: '41',
  DE: '49',
  GR: '30',
  HR: '385',
  HU: '36',
  IT: '39',
  ME: '382',
  MK: '389',
  RO: '40',
  RS: '381',
  SI: '386',
  XK: '383',
}

/**
 * A TELEPHONE AS THE TABLE SHOWS IT (owner, 19.12.2026, chosen with the assistant's recommendation):
 * „Tabela skida razmake i crtice i dopisuje pozivni broj države člana kad broj počinje nulom; upisan podatak
 * se ne menja, a broj koji se ne da srediti pokazuje se kako je upisan.”
 *
 * A number starting with two noughts already carries a calling code, so the two noughts are written as
 * the plus they stand for rather than given a second code (the assistant's reasoning: a code put before
 * „00381” would be wrong twice).
 */
export function phoneShown(phone: string, country: string | undefined): string {
  const bare = phone.replace(/[\s-]/g, '')

  if (/^\+\d{6,}$/.test(bare)) {
    return bare
  }

  if (/^00\d{6,}$/.test(bare)) {
    return `+${bare.slice(2)}`
  }

  const code = country === undefined ? undefined : CALLING_CODES[country]

  if (code !== undefined && /^0\d{5,}$/.test(bare)) {
    return `+${code}${bare.slice(1)}`
  }

  return phone
}

/** The membership a row holds in a season, or nothing. */
export function heldIn(row: RosterRow, season: number): NonNullable<RosterRow['memberships']>[number] | undefined {
  return row.memberships?.find((one) => one.season === season)
}

/**
 * WHY A SEASON THE ROW DOES NOT HOLD WAS LEFT, read off the last act on it: the reason of a deactivation that no
 * reactivation followed, `cancelled` for one written before the reasons existed, or nothing where the season was
 * never held or is held now (the draft v3: „Stornirano”, „Odustao”, „Deaktiviran”).
 */
export function leftIn(row: RosterRow, season: number): DeactivationReason | 'cancelled' | null {
  if (heldIn(row, season) !== undefined) {
    return null
  }

  const last = (row.changes ?? []).filter((one) => one.season === season).at(-1)

  return last === undefined || last.action !== 'cancelled' ? null : (last.reason ?? 'cancelled')
}

/**
 * THE PAYMENT A SEASON LEFT CAN BE ACTIVATED AGAIN ON: the payment of THAT season which stands, while the season
 * is not held (owner, 19.12.2026: „Ponovno aktiviranje posle odustajanja koristi postojeću uplatu iste sezone kao
 * osnov, bez nove finansijske transakcije”). The server asks the same of its own rows (`MemberMembershipApi`).
 */
export function standingIn(row: RosterRow, season: number): RosterPaid | undefined {
  return heldIn(row, season) === undefined
    ? row.payments?.find((one) => one.season === season && !one.cancelled)
    : undefined
}

/** The category a row runs in, in a season. */
export function categoryIn(row: RosterRow, season: number): RosterRow['categories'][number] | undefined {
  return row.categories.find((one) => one.season === season)
}

/** Whole days from one day to another, both written `YYYY-MM-DD`. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

/**
 * WHETHER A ROW IS A REGISTRATION THAT HAS NOT CONFIRMED ITS ADDRESS: an account that set its own password
 * and has not confirmed. A member the administration entered, who has no password yet, is waiting for an
 * invitation and not for a confirmation, so he is not one.
 */
export function unconfirmed(row: RosterRow): boolean {
  return row.emailConfirmed === false && row.invitation === 'passwordSet'
}

/**
 * THE SEASONS THE SCREEN OFFERS, the first season of the league to the season on sale: „Sve sezone
 * pokazuje članstva od 2027. nadalje” (owner, 19.12.2026), and nothing is sold beyond the season on sale.
 */
export function seasonsOffered(first: number, onSale: number): number[] {
  return Array.from({ length: Math.max(onSale - first + 1, 1) }, (_, step) => first + step)
}

/**
 * THE WIDTHS OF THE EIGHT COLUMNS, in per cent of the table, as the draft v3 measured them at 1280px with
 * at least 8px to spare in every column that carries an action (owner, 19.12.2026). Where a reader's rights
 * leave some columns out, the ones that stay keep their proportions.
 */
export const COLUMN_WIDTHS = {
  who: 13.7,
  /* WIDER THAN THE DRAFT v3 BY WHAT THE COLUMN AKCIJE GAVE UP (phase 4): its second line holds the age of an unconfirmed
     registration, „Nepotvrđena · 14 d.” (owner, 20.12.2026), and Akcije holds three symbols where Komunikacija held
     words. */
  registered: 12.2,
  location: 9.96,
  phone: 11.59,
  membership: 18.2,
  referrals: 9.39,
  profile: 12.46,
  actions: 12.5,
} as const

export type RosterColumn = keyof typeof COLUMN_WIDTHS

/**
 * WHICH COLUMNS A READER'S RIGHTS DRAW, the screen's half of the decision the server keeps for the fields
 * (owner, 19.12.2026: „Moderator vidi samo kolone svog prava. Pravo samo nad Trkačkim profilom: ime i kolona
 * Profil ...”; „Moderator profila vidi i datum prijave”): the competitor and the day of registration to
 * any of the three rights, the location, the membership and the referrals to the members or the payments,
 * the telephone and the actions to the members, the profile to the members or the profiles
 * (`RosterApi.Rights`, where the choices that are the assistant's reasoning are said).
 */
export function columnsFor(rights: { members: boolean; payments: boolean; profiles: boolean }): RosterColumn[] {
  const money = rights.members || rights.payments

  return [
    'who',
    'registered',
    ...(money ? (['location'] as const) : []),
    ...(rights.members ? (['phone'] as const) : []),
    ...(money ? (['membership', 'referrals'] as const) : []),
    ...(rights.members || rights.profiles ? (['profile'] as const) : []),
    ...(rights.members ? (['actions'] as const) : []),
  ]
}

/**
 * THE ROW AS THE ACTIVATION OF THE SCREEN UPLATE READS ONE (`MembershipDue`, `activation.ts`), or nothing where the
 * reader's rights left its money out: the activation is offered only where the server answered what he is
 * expected to send, in which money, and what his balance holds.
 */
/** A line of a statement paired with the man of a row, every field of it known (`RosterApi.Task`). */
export type PairedPayment = { kind: 'payment'; since: string; line: number; amount: number; season: number }

/**
 * THE LINES OF A STATEMENT PAIRED WITH HIM, as the tasks of his row name them: the server sends the line, what arrived
 * and the season it was taken for on every task of a payment, and a task that lacks one is no payment to draw.
 */
export function pairedPaymentsOf(row: RosterRow): PairedPayment[] {
  return row.tasks.flatMap((task) =>
    task.kind === 'payment' && task.line !== undefined && task.amount !== undefined && task.season !== undefined
      ? [{ kind: 'payment', since: task.since, line: task.line, amount: task.amount, season: task.season }]
      : [],
  )
}

export function dueOf(row: RosterRow): MembershipDue | null {
  const { currency, expected, price, balance } = row

  if (currency === undefined || expected === undefined || price === undefined || balance === undefined) {
    return null
  }

  return {
    competitorId: row.competitorId,
    memberNumber: row.memberNumber ?? '',
    firstName: row.firstName,
    lastName: row.lastName,
    city: row.city ?? '',
    currency,
    expected,
    price,
    balance,
    mayBeDeleted: false,
  }
}

/** The columns drawn with their widths, in per cent of the table, adding up to a hundred. */
export function tableColumns(columns: readonly RosterColumn[]): { key: RosterColumn; width: number }[] {
  const whole = columns.reduce((sum, column) => sum + COLUMN_WIDTHS[column], 0)

  return columns.map((key) => ({ key, width: (COLUMN_WIDTHS[key] / whole) * 100 }))
}

/**
 * WHETHER THE LETTER OF A ROW IS DUE, the one thing drawn orange in the column Akcije (the plan of 20.12.2026:
 * „Narandžasto je samo pismo koje je dospelo (istekao link, dospeo podsetnik)”): a new link where his last one ran out,
 * a reminder where the work list holds it. The tasks are the server's (`RosterApi`), and so is the letter.
 */
export function letterIsDue(row: RosterRow): boolean {
  const dueAs: Record<RosterLetter, RosterTaskKind | null> = {
    confirmation: 'unconfirmed',
    reminder: 'reminder',
    invitation: null,
  }
  const task = row.letter === undefined ? null : dueAs[row.letter]

  return task !== null && row.tasks.some((one) => one.kind === task)
}

/** The parameter of the address that holds the sort by the column Akcije, and its two values. */
export const SORT_PARAM = 'redosled'

export type ActionsSort = 'ascending' | 'descending'

const SORT_IN_ADDRESS = { ascending: 'akcije', descending: 'akcije-obrnuto' } satisfies Record<ActionsSort, string>

/** What the address says of the sort, `null` while it says nothing the screen knows. */
export function sortInAddress(params: URLSearchParams): ActionsSort | null {
  const said = params.get(SORT_PARAM)

  return said === SORT_IN_ADDRESS.ascending ? 'ascending' : said === SORT_IN_ADDRESS.descending ? 'descending' : null
}

/** The address with the next press on the head of Akcije written into it: none, then ascending, then descending. */
export function addressWithTheNextSort(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params)

  next.set(SORT_PARAM, SORT_IN_ADDRESS[sortInAddress(params) === 'ascending' ? 'descending' : 'ascending'])

  return next
}

/**
 * „SORTIRANJE PO AKCIJAMA (PO STANJU, NE PO IKONICI)” (the plan of 20.12.2026), in the order the owner chose on
 * 21.12.2026, (f): „prvo dospela pisma, pa pisma koja mogu a nisu dospela, pa redovi bez pisma; unutar grupe najstarije
 * poslednje slanje prvo, „nikad” pre svih; drugi klik obrće”. The last sending is the one of the letter the row offers.
 * Rows the order cannot tell apart keep the order they came in, so a sort over the work list keeps its own order
 * within a tie.
 */
export function inTheOrderOfActions(rows: readonly RosterRow[], sort: ActionsSort): RosterRow[] {
  const step = (row: RosterRow) => (letterIsDue(row) ? 0 : row.letter !== undefined ? 1 : 2)
  /* „Nikad” before every moment: the empty string is before every moment written the same way. */
  const last = (row: RosterRow) => (row.letter === undefined ? '' : (row.lastSent?.[row.letter]?.at ?? ''))
  const sign = sort === 'ascending' ? 1 : -1

  return [...rows].sort((one, other) => sign * (step(one) - step(other) || last(one).localeCompare(last(other))))
}
