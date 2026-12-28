import { AGE_BANDS, categoryCodeFor } from '../../data/categories'
import { countryName } from '../../data/countryName'
import { townKey } from '../../data/derive'
import { MEMBERSHIP_BASES, SHIRT_SIZES, type ProfileState, type RosterRow } from '../../data/types'
import {
  categoryIn,
  dueOf,
  heldIn,
  inTheOrderOfActions,
  KINDS_PARAM,
  leftIn,
  OPERATIONAL_PARAM,
  pairedPaymentsOf,
  SORT_PARAM,
  unconfirmed,
  type RosterColumn,
} from './rosterList'
import { shirtIn } from './rosterShirts'

/**
 * THE PANEL „FILTERI” AND THE SORT OF THE SCREEN „TAKMIČARI”, PHASE 5a, with no screen in it, so every rule can be asked
 * without mounting a table (owner, 21.12.2026, PDL „[ODLUKE 21.12.2026, vlasnik, Takmičari faza 5 …]”, and the draft he
 * accepted, `finalno/takmicari-faza5-nacrt-v1.html`, its parts „5a Filteri”, „Redosled” and „Telefon”).
 *
 * The list arrives whole and nothing pages it (owner, 19.12.2026: „Bez serverske paginacije … filtriranje i sortiranje
 * rade u pregledaču”), so a filter and a sort are questions asked of the rows the screen already holds.
 *
 * <p><b>Different filters all hold together, and several values of one filter mean any of them</b> (the specification,
 * as the draft says it: „I između dimenzija i ILI unutar jedne”). Every filter is therefore one question, „which of my
 * values does this row have in the chosen season”, and a row is shown when, for every filter with a value chosen, the
 * answer meets the choice. A row that has no value at all for a filter (an address that is not a registration waiting
 * for its confirmation, a man with no town) meets no choice of it.
 */

/** Every filter of the panel, in the order the panel draws them. */
export const FILTERS = [
  'address',
  'link',
  'registered',
  'membership',
  'basis',
  'payment',
  'category',
  'shirt',
  'country',
  'place',
  'viber',
  'bio',
  'photo',
  'referrals',
  'balance',
] as const

export type FilterKey = (typeof FILTERS)[number]

/** The filters whose values are fixed words, each value with the word the address writes it with. */
export const FIXED_VALUES = {
  /* „Status korisničkog naloga” joined with the confirmation of the address (19.12.2026, derived and told), and „bez
     naloga” the fourth value (owner, 21.12.2026, P3). */
  address: { confirmed: 'potvrdjena', unconfirmed: 'nepotvrdjena', invitation: 'pozivnica', noAccount: 'bez-naloga' },
  /* „Starost prijave je „link važi / link istekao”, 7 dana od poslednjeg slanja pisma za potvrdu” (owner, 21.12.2026,
     P3, precised the same day). */
  link: { valid: 'vazi', expired: 'istekao' },
  membership: { active: 'aktivno', inactive: 'neaktivno' },
  basis: { payment: 'uplata', feeExempt: 'oslobodjenje', balance: 'balans' },
  /* THE STATES OF A PAYMENT, the table „Sva stanja kolone Članstvo” of the plan read as the column reads it. „Pun iznos”
     and „umanjen iznos” since phase 5b, from what the server says of a season held on a payment (owner, 21.12.2026,
     N8: „server uz članstvo šalje da li je prihvaćen manjak”). */
  payment: {
    full: 'pun',
    reduced: 'umanjen',
    awaiting: 'ceka',
    reversed: 'stornirano',
    withdrew: 'odustao',
    deactivated: 'deaktiviran',
    notPaid: 'nije-platio',
  },
  /* The shirt of the chosen season, of its members alone (owner, 27.12.2026). */
  shirt: { none: 'nije-narucena', ordered: 'narucena', given: 'predata' },
  viber: { yes: 'da', no: 'ne' },
  bio: { none: 'nema', waiting: 'ceka', approved: 'odobrena' },
  photo: { none: 'nema', waiting: 'ceka', approved: 'odobrena' },
  /* Da/ne (owner, 21.12.2026, P3): „Filteri po preporukama, balansu i starosti prijave su da/ne”. */
  referrals: { some: 'ima', none: 'nema' },
  balance: { some: 'ima', none: 'nema' },
} as const satisfies Partial<Record<FilterKey, Record<string, string>>>

export type FixedFilter = keyof typeof FIXED_VALUES

/** Whether a filter's values are fixed words. */
export function isFixed(key: FilterKey): key is FixedFilter {
  return key in FIXED_VALUES
}

/** Every filter whose values are chosen one by one, which is every filter but the day of registration. */
export type ValuedFilter = Exclude<FilterKey, 'registered'>

export const VALUED_FILTERS: readonly ValuedFilter[] = FILTERS.filter((key): key is ValuedFilter => key !== 'registered')

/** The filters whose values are whatever the list holds: a category in the chosen season, a country, a town. */
export type OpenFilter = 'category' | 'country' | 'place'

/** The word of each filter in the address. */
export const FILTER_PARAM: Record<FilterKey, string> = {
  address: 'adresa',
  link: 'link',
  registered: 'prijava',
  membership: 'clanstvo',
  basis: 'osnov',
  payment: 'uplata',
  category: 'kategorija',
  shirt: 'majica',
  country: 'drzava',
  place: 'mesto',
  viber: 'viber',
  bio: 'biografija',
  photo: 'fotografija',
  referrals: 'preporuke',
  balance: 'balans',
}

/** The chosen season in the address: „Šta ide u adresu: prikaz, vrste, sezona, filteri i redosled” (the draft). */
export const SEASON_PARAM = 'sezona'

/** The two bounds of the day of registration, `YYYY-MM-DD`, each in its own word of the address. */
export const FROM_PARAM = 'od'
export const TO_PARAM = 'do'

/**
 * What a choice of the panel is: for every filter but the day of registration the values chosen (none is no filter),
 * and for the day of registration its two bounds, either of them open.
 */
export type Filters = {
  values: Record<ValuedFilter, readonly string[]>
  from: string | null
  to: string | null
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

/** Every word of the address that belongs to the screen, so a return through the menu can find all of them at once. */
export const SCREEN_PARAMS: readonly string[] = [
  OPERATIONAL_PARAM,
  KINDS_PARAM,
  SORT_PARAM,
  SEASON_PARAM,
  FROM_PARAM,
  TO_PARAM,
  ...VALUED_FILTERS.map((key) => FILTER_PARAM[key]),
]

/** Only the words of the address the screen owns, every other one left out. */
export function screenParamsOf(params: URLSearchParams): URLSearchParams {
  const own = new URLSearchParams()

  params.forEach((value, key) => {
    if (SCREEN_PARAMS.includes(key)) {
      own.append(key, value)
    }
  })

  return own
}

/**
 * WHAT THE ADDRESS SAYS OF THE FILTERS. A fixed filter takes only the words it knows, an open one whatever is written
 * (it is matched against what the rows hold, so a word nobody holds simply meets nobody), and a bound of the day only a
 * whole day.
 */
export function filtersIn(params: URLSearchParams): Filters {
  const known = (key: FixedFilter): string[] => {
    const words: Record<string, string> = FIXED_VALUES[key]
    const said = params.getAll(FILTER_PARAM[key])

    return Object.entries(words)
      .filter(([, word]) => said.includes(word))
      .map(([value]) => value)
  }
  const open = (key: OpenFilter): string[] => [...new Set(params.getAll(FILTER_PARAM[key]).filter((one) => one !== ''))]
  const day = (word: string): string | null => {
    const said = params.get(word)

    return said !== null && ISO_DAY.test(said) ? said : null
  }

  return {
    values: {
      address: known('address'),
      link: known('link'),
      membership: known('membership'),
      basis: known('basis'),
      payment: known('payment'),
      category: open('category'),
      shirt: known('shirt'),
      country: open('country'),
      place: open('place'),
      viber: known('viber'),
      bio: known('bio'),
      photo: known('photo'),
      referrals: known('referrals'),
      balance: known('balance'),
    },
    from: day(FROM_PARAM),
    to: day(TO_PARAM),
  }
}

/** The address with the filters written into it, every other word left as it stood. */
export function addressWithFilters(params: URLSearchParams, filters: Filters): URLSearchParams {
  const next = new URLSearchParams(params)

  for (const key of VALUED_FILTERS) {
    next.delete(FILTER_PARAM[key])

    const chosen = filters.values[key]
    /* A fixed filter writes its words in the order the panel offers them, an open one what was chosen. */
    const written = isFixed(key)
      ? Object.entries(FIXED_VALUES[key])
          .filter(([value]) => chosen.includes(value))
          .map(([, word]) => word)
      : chosen

    for (const word of written) {
      next.append(FILTER_PARAM[key], word)
    }
  }

  next.delete(FROM_PARAM)
  next.delete(TO_PARAM)

  if (filters.from !== null) {
    next.set(FROM_PARAM, filters.from)
  }

  if (filters.to !== null) {
    next.set(TO_PARAM, filters.to)
  }

  return next
}

/** No filter at all. */
export const NO_FILTERS: Filters = {
  values: {
    address: [],
    link: [],
    membership: [],
    basis: [],
    payment: [],
    category: [],
    shirt: [],
    country: [],
    place: [],
    viber: [],
    bio: [],
    photo: [],
    referrals: [],
    balance: [],
  },
  from: null,
  to: null,
}

/** How many filters have something chosen, the N of „Filteri (N)”; the two bounds of a day are one filter. */
export function chosenCount(filters: Filters): number {
  return (
    Object.values(filters.values).filter((chosen) => chosen.length > 0).length +
    (filters.from !== null || filters.to !== null ? 1 : 0)
  )
}

/** The season the address names, or nothing where it names none the screen offers. */
export function seasonIn(params: URLSearchParams, offered: readonly number[]): number | null {
  const said = Number(params.get(SEASON_PARAM))

  return offered.includes(said) ? said : null
}

/**
 * WHERE A ROW STANDS IN A SEASON, as the first line of the column Članstvo says it (the plan, „Sva stanja kolone
 * Članstvo”), one answer per row: a line of a statement for that season waiting first, since the column then says
 * „Potvrdi uplatu” whatever else is true; then the season held, by its basis; then why a season not held was left; and
 * otherwise not paid.
 *
 * <p>„Pun iznos” and „umanjen iznos” are one answer here, `payment`, and the filter tells them apart by what the server
 * says of the season (`reduced`): a payment short of the list may be one a balance covered (the full fee) or one the
 * administration accepted as short, and only the book can say which (owner, 21.12.2026, N8).
 */
export type Standing = 'payment' | 'feeExempt' | 'balance' | 'notPaid' | 'awaiting' | 'reversed' | 'withdrew' | 'deactivated'

export function standingOf(row: RosterRow, season: number): Standing {
  if (pairedPaymentsOf(row).some((task) => task.season === season)) {
    return 'awaiting'
  }

  const held = heldIn(row, season)

  if (held !== undefined) {
    return held.basis
  }

  const left = leftIn(row, season)

  return left === null
    ? 'notPaid'
    : left === 'withdrawal'
      ? 'withdrew'
      : left === 'other'
        ? 'deactivated'
        : 'reversed'
}

/** The state of a bio or a photo as a filter reads it: a person with no number has no profile, „i ulazi u „nema”” (the draft). */
function profileOf(row: RosterRow, state: ProfileState | undefined): string[] {
  return [row.memberNumber === undefined || state === undefined ? 'none' : state]
}

/** Which values of a filter a row has in the chosen season (none, one, and never more than one but for nothing). */
export function valuesOf(key: ValuedFilter, row: RosterRow, season: number): string[] {
  switch (key) {
    case 'address':
      return row.invitation === 'noAccount'
        ? ['noAccount']
        : row.invitation === 'due'
          ? ['invitation']
          : row.emailConfirmed === true
            ? ['confirmed']
            : row.emailConfirmed === false
              ? ['unconfirmed']
              : []
    case 'link':
      /* Only a registration waiting for its confirmation has a link that is good or has run out, and it has run out
         exactly where the work list holds him („kao u radnoj listi”, the draft). */
      return unconfirmed(row) ? [row.tasks.some((task) => task.kind === 'unconfirmed') ? 'expired' : 'valid'] : []
    case 'membership':
      return [heldIn(row, season) === undefined ? 'inactive' : 'active']
    case 'basis': {
      const held = heldIn(row, season)

      return held === undefined ? [] : [held.basis]
    }
    case 'payment': {
      const standing = standingOf(row, season)

      /* A SEASON HELD ON A PAYMENT IS „pun” OR „umanjen” AS THE SERVER SAYS (N8); an exemption and a balance are states of
         their own, chosen through „Osnov”. */
      return standing === 'payment'
        ? [heldIn(row, season)?.reduced === true ? 'reduced' : 'full']
        : standing === 'feeExempt' || standing === 'balance'
          ? []
          : [standing]
    }
    case 'category': {
      const category = categoryIn(row, season)

      return category === undefined ? [] : [categoryCodeFor(row.gender, category.ageBand, category.beginner)]
    }
    case 'shirt': {
      const standing = shirtIn(row, season)

      return standing === null ? [] : [standing.state]
    }
    case 'country':
      return row.country === undefined ? [] : [row.country]
    case 'place':
      return row.city === undefined || townKey(row.city) === '' ? [] : [row.city.trim()]
    case 'viber':
      return [row.viber === true ? 'yes' : 'no']
    case 'bio':
      return profileOf(row, row.bio)
    case 'photo':
      return profileOf(row, row.photo)
    case 'referrals':
      return [(row.referrals ?? 0) > 0 ? 'some' : 'none']
    case 'balance':
      return [(row.balance ?? 0) !== 0 ? 'some' : 'none']
  }
}

/** Whether a row meets every filter chosen: all of them together, any value within one (the specification). */
export function meetsFilters(row: RosterRow, filters: Filters, season: number): boolean {
  if (filters.from !== null || filters.to !== null) {
    const day = row.registeredOn

    if (day === undefined || (filters.from !== null && day < filters.from) || (filters.to !== null && day > filters.to)) {
      return false
    }
  }

  return VALUED_FILTERS.every((key) => {
    const chosen = filters.values[key]

    const same = key === 'place' ? townKey : (value: string) => value

    return chosen.length === 0 || valuesOf(key, row, season).some((value) => chosen.map(same).includes(same(value)))
  })
}

/**
 * THE ORDER OF THE CATEGORIES, as the panel offers them and as the sort by category goes: the men by their age, then the
 * women by theirs, then the beginners (the draft, the table „Redosled”: „kategorija redom muške pa ženske, po uzrastu,
 * pa početničke”).
 */
export const CATEGORY_ORDER: readonly string[] = [
  ...AGE_BANDS.map((band) => categoryCodeFor('M', band, false)),
  ...AGE_BANDS.map((band) => categoryCodeFor('F', band, false)),
  categoryCodeFor('M', AGE_BANDS[0], true),
  categoryCodeFor('F', AGE_BANDS[0], true),
]

/** Words in the order of the Serbian alphabet, Č, Ć, Đ, Š and Ž in their places (the draft, the table „Redosled”). */
const ALPHABET = new Intl.Collator('sr-Latn')

/** One spelling of each town ({@link townKey}): the one written most often, and of two as often the one met first. */
function oneOfEachTown(written: readonly string[]): string[] {
  const often = new Map<string, number>()

  for (const town of written) {
    often.set(town, (often.get(town) ?? 0) + 1)
  }

  const kept = new Map<string, string>()

  /* The sort is stable, so of two written as often the one met first stays first. */
  for (const [town] of [...often].sort((one, other) => other[1] - one[1])) {
    if (!kept.has(townKey(town))) {
      kept.set(townKey(town), town)
    }
  }

  return [...kept.values()]
}

/** The open values a filter offers: only what the list holds („samo države koje u spisku postoje”, the draft). */
export function offeredOf(key: OpenFilter, rows: readonly RosterRow[], season: number): string[] {
  const written = rows.flatMap((row) => valuesOf(key, row, season))
  const held = key === 'place' ? oneOfEachTown(written) : [...new Set(written)]

  if (key === 'category') {
    return CATEGORY_ORDER.filter((code) => held.includes(code))
  }

  const name = key === 'country' ? countryName : (value: string) => value

  return held.sort((one, other) => ALPHABET.compare(name(one), name(other)))
}

/* ------------------------------------------------------------------------------------------------------------------ */

/**
 * EVERY DETAIL A ROW MAY BE SORTED BY, column by column, the first of each the one its head sorts by (owner, 21.12.2026,
 * P2: „Klik na zaglavlje sortira po prvom podatku kolone; izbor „Poređaj po” u panelu Filteri nudi sve podatke i jedini
 * je put na telefonu”), and the word the address writes each with.
 */
export const DETAILS_OF: Record<RosterColumn, readonly [SortDetail, ...SortDetail[]]> = {
  who: ['lastName', 'firstName', 'number', 'category'],
  registered: ['registered'],
  location: ['place', 'country'],
  phone: ['viber'],
  membership: ['standing', 'basis', 'amount'],
  referrals: ['referrals', 'balance'],
  profile: ['bio', 'photo'],
  shirt: ['shirt'],
  actions: ['actions'],
}

export const SORT_DETAILS = [
  'lastName',
  'firstName',
  'number',
  'category',
  'registered',
  'place',
  'country',
  'viber',
  'standing',
  'basis',
  'amount',
  'referrals',
  'balance',
  'bio',
  'photo',
  'shirt',
  'actions',
] as const

export type SortDetail = (typeof SORT_DETAILS)[number]

export type SortOrder = 'ascending' | 'descending'

export type Sort = { detail: SortDetail; order: SortOrder }

const DETAIL_IN_ADDRESS: Record<SortDetail, string> = {
  lastName: 'prezime',
  firstName: 'ime',
  number: 'broj',
  category: 'kategorija',
  registered: 'datum',
  place: 'mesto',
  country: 'drzava',
  viber: 'viber',
  standing: 'clanstvo',
  basis: 'osnov',
  amount: 'iznos',
  referrals: 'preporuke',
  balance: 'balans',
  bio: 'biografija',
  photo: 'fotografija',
  shirt: 'majica',
  /* The words phase 4 wrote („redosled=akcije”), so an address kept from it still means what it meant. */
  actions: 'akcije',
}

const BACKWARDS = '-obrnuto'

const COLUMN_OF: Record<SortDetail, RosterColumn> = {
  lastName: 'who',
  firstName: 'who',
  number: 'who',
  category: 'who',
  registered: 'registered',
  place: 'location',
  country: 'location',
  viber: 'phone',
  standing: 'membership',
  basis: 'membership',
  amount: 'membership',
  referrals: 'referrals',
  balance: 'referrals',
  bio: 'profile',
  photo: 'profile',
  shirt: 'shirt',
  actions: 'actions',
}

/** The column whose detail this is. */
export function columnOf(detail: SortDetail): RosterColumn {
  return COLUMN_OF[detail]
}

/** What the address says of the sort, `null` while it says nothing the screen knows. */
export function sortIn(params: URLSearchParams): Sort | null {
  const said = params.get(SORT_PARAM) ?? ''
  const order: SortOrder = said.endsWith(BACKWARDS) ? 'descending' : 'ascending'
  const word = order === 'descending' ? said.slice(0, -BACKWARDS.length) : said
  const detail = SORT_DETAILS.find((one) => DETAIL_IN_ADDRESS[one] === word)

  return detail === undefined ? null : { detail, order }
}

/** The address with a sort written into it, or with none (the default order of the view). */
export function addressWithSort(params: URLSearchParams, sort: Sort | null): URLSearchParams {
  const next = new URLSearchParams(params)

  if (sort === null) {
    next.delete(SORT_PARAM)
  } else {
    next.set(SORT_PARAM, `${DETAIL_IN_ADDRESS[sort.detail]}${sort.order === 'descending' ? BACKWARDS : ''}`)
  }

  return next
}

/**
 * THE NEXT PRESS ON THE HEAD OF A COLUMN: „prvi klik rastuće, drugi opadajuće, treći vraća podrazumevani redosled …
 * Kad je kolona poređana po drugom podatku (na primer Lokacija po državi), klik na njeno zaglavlje prelazi na prvi
 * podatak, rastuće” (the draft, the table „Redosled”, accepted by the owner, 21.12.2026).
 */
export function nextSortOf(column: RosterColumn, now: Sort | null): Sort | null {
  const first = DETAILS_OF[column][0]

  if (now === null || now.detail !== first) {
    return { detail: first, order: 'ascending' }
  }

  return now.order === 'ascending' ? { detail: first, order: 'descending' } : null
}

/**
 * What a row is sorted by for one detail: where it goes when it has nothing (`missing`, at the end in both directions),
 * the group of its money (dinars before euros, in both directions: „smer menja redosled unutar valute, ne redosled
 * valuta”), the value itself, and what orders two of one value the same way in both directions (of one size of shirt,
 * whoever has not been given it first).
 */
type Key = { missing: boolean; group: number; value: number | string; then: number }

const PRESENT = (value: number | string, group = 0, then = 0): Key => ({ missing: false, group, value, then })
const MISSING: Key = { missing: true, group: 0, value: 0, then: 0 }

/** Dinars first, then euros; a currency the portal does not know after both. */
function moneyGroup(currency: string | undefined): number {
  return currency === 'RSD' ? 0 : currency === 'EUR' ? 1 : 2
}

/** The order of the standings, the plan's table read top to bottom: the held ones, then the ones that are not. */
const STANDING_ORDER: readonly Standing[] = [
  'payment',
  'feeExempt',
  'balance',
  'notPaid',
  'awaiting',
  'reversed',
  'withdrew',
  'deactivated',
]

/** A bio or a photo: none, waiting, approved; a person with no number has no profile and goes to the end. */
const PROFILE_ORDER: readonly ProfileState[] = ['none', 'waiting', 'approved']

function profileKey(row: RosterRow, state: ProfileState | undefined): Key {
  return row.memberNumber === undefined || state === undefined ? MISSING : PRESENT(PROFILE_ORDER.indexOf(state))
}

/**
 * THE AMOUNT THE COLUMN ČLANSTVO WRITES in its first line, and the one the sort by amount reads: what arrived on a season
 * held on a payment, or what he is expected to send for the season on sale while it is not held and nothing else is said
 * there. Every other first line says words and no amount.
 */
function amountOf(row: RosterRow, season: number, seasonOnSale: number): Key {
  const held = heldIn(row, season)
  const standing = standingOf(row, season)

  if (held !== undefined && standing !== 'awaiting') {
    return held.paid === undefined ? MISSING : PRESENT(held.paid, moneyGroup(held.paidCurrency))
  }

  const due = dueOf(row)

  return standing === 'notPaid' && season === seasonOnSale && due !== null
    ? PRESENT(due.expected, moneyGroup(due.currency))
    : MISSING
}

function keyOf(detail: Exclude<SortDetail, 'actions'>, row: RosterRow, season: number, seasonOnSale: number): Key {
  switch (detail) {
    case 'lastName':
      return PRESENT(row.lastName)
    case 'firstName':
      return PRESENT(row.firstName)
    case 'number':
      return row.memberNumber === undefined ? MISSING : PRESENT(row.memberNumber)
    case 'category': {
      const category = categoryIn(row, season)

      return category === undefined
        ? MISSING
        : PRESENT(CATEGORY_ORDER.indexOf(categoryCodeFor(row.gender, category.ageBand, category.beginner)))
    }
    case 'registered':
      return row.registeredOn === undefined ? MISSING : PRESENT(row.registeredOn)
    case 'place':
      return row.city === undefined || row.city === '' ? MISSING : PRESENT(row.city)
    case 'country':
      return row.country === undefined ? MISSING : PRESENT(countryName(row.country))
    case 'viber':
      /* „Prvo oni koji nisu za Viber, pa oni koji jesu”, and „bez telefona ide sa „nije za Viber”” (the draft). */
      return PRESENT(row.viber === true ? 1 : 0)
    case 'standing':
      return PRESENT(STANDING_ORDER.indexOf(standingOf(row, season)))
    case 'basis': {
      const held = heldIn(row, season)

      return held === undefined ? MISSING : PRESENT(MEMBERSHIP_BASES.indexOf(held.basis))
    }
    case 'amount':
      return amountOf(row, season, seasonOnSale)
    case 'referrals':
      /* „Nema praznog: nula je vrednost” (the draft). */
      return row.referrals === undefined ? MISSING : PRESENT(row.referrals)
    case 'balance':
      return row.balance === undefined ? MISSING : PRESENT(row.balance, moneyGroup(row.currency))
    case 'bio':
      return profileKey(row, row.bio)
    case 'photo':
      return profileKey(row, row.photo)
    case 'shirt': {
      const standing = shirtIn(row, season)

      /* By the size the cell writes, in the order of the sizes; of one size, those still to be ordered first and those given last. */
      return standing === null ? MISSING : PRESENT(SHIRT_SIZES.indexOf(standing.size), 0, ['none', 'ordered', 'given'].indexOf(standing.state))
    }
  }
}

function compareValues(one: number | string, other: number | string): number {
  return typeof one === 'string' && typeof other === 'string' ? ALPHABET.compare(one, other) : Number(one) - Number(other)
}

/**
 * THE ROWS IN THE CHOSEN ORDER. A row with nothing for the detail goes to the end in both directions; money goes by its
 * currency first, dinars before euros, and the direction turns the order within a currency only (the draft; Master
 * specification 5.2: „Numeričko sortiranje iznosa samo unutar valute”; owner, 27.09.2026: the rate is used „na tačno
 * jednom mestu, kad član promeni zemlju”); and two rows of one value stand in the order they were written into the
 * portal, in both directions („Stabilni ID kao završni kriterijum”).
 *
 * <p>The sort by Akcije is phase 4's own (owner, 21.12.2026, (f)), which keeps the order a row came in within a tie, so
 * the order of the work list holds there.
 */
export function inTheOrderOf(rows: readonly RosterRow[], sort: Sort, season: number, seasonOnSale: number): RosterRow[] {
  if (sort.detail === 'actions') {
    return inTheOrderOfActions(rows, sort.order)
  }

  const detail = sort.detail
  const sign = sort.order === 'ascending' ? 1 : -1

  return rows
    .map((row) => ({ row, key: keyOf(detail, row, season, seasonOnSale) }))
    .sort(
      (one, other) =>
        Number(one.key.missing) - Number(other.key.missing) ||
        one.key.group - other.key.group ||
        sign * compareValues(one.key.value, other.key.value) ||
        one.key.then - other.key.then ||
        one.row.competitorId - other.row.competitorId,
    )
    .map(({ row }) => row)
}
