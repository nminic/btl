import { describe, expect, it } from 'vitest'
import type { RosterRow, RosterTask } from '../../data/types'
import {
  addressWithFilters,
  addressWithSort,
  CATEGORY_ORDER,
  chosenCount,
  columnOf,
  DETAILS_OF,
  filtersIn,
  inTheOrderOf,
  meetsFilters,
  nextSortOf,
  NO_FILTERS,
  offeredOf,
  screenParamsOf,
  seasonIn,
  sortIn,
  SORT_DETAILS,
  standingOf,
  valuesOf,
  type Filters,
} from './rosterFilters'
import { addressWithChoice } from './rosterList'

/**
 * PHASE 5a OF THE SCREEN „TAKMIČARI”, the panel „Filteri” and the sort, asked without a screen (owner, 21.12.2026, PDL
 * „[ODLUKE 21.12.2026, vlasnik, Takmičari faza 5 …]”, P2, P3, N1 to N3; the draft `finalno/takmicari-faza5-nacrt-v1.html`).
 * Every case keeps the two sources of one value apart: the chosen season is never the season on sale, a row is never the
 * only one of its kind, and the id of a row never runs in the order of the value it is sorted by.
 */

function row(over: Partial<RosterRow> & { competitorId: number }): RosterRow {
  return { firstName: 'Ime', lastName: 'Prezime', gender: 'M', categories: [], tasks: [], ...over }
}

const task = (kind: RosterTask['kind'], since = '2027-01-01', season?: number): RosterTask =>
  season === undefined ? { kind, since } : { kind, since, line: 7, amount: 4800, season }

function only(over: Partial<Filters['values']>, from: string | null = null, to: string | null = null): Filters {
  return { values: { ...NO_FILTERS.values, ...over }, from, to }
}

const ids = (rows: readonly RosterRow[]) => rows.map((one) => one.competitorId)

describe('a filter reads the chosen season and never the season on sale', () => {
  /* The season on sale is 2028 in every case here, and the man holds 2027 alone, so „aktivno” is true of the chosen
     season and false of the one on sale (F1). */
  const held = row({
    competitorId: 30,
    memberships: [{ season: 2027, basis: 'payment', ranked: true, paid: 4800, paidCurrency: 'RSD' }],
    categories: [
      { season: 2027, ageBand: '40-54', beginner: false },
      { season: 2028, ageBand: '55+', beginner: false },
    ],
  })

  it('the membership, its basis and the standing of its payment', () => {
    expect(valuesOf('membership', held, 2027)).toEqual(['active'])
    expect(valuesOf('membership', held, 2028)).toEqual(['inactive'])
    expect(valuesOf('basis', held, 2027)).toEqual(['payment'])
    expect(valuesOf('basis', held, 2028)).toEqual([])
    expect(valuesOf('payment', held, 2028)).toEqual(['notPaid'])
    expect(meetsFilters(held, only({ membership: ['active'] }), 2027)).toBe(true)
    expect(meetsFilters(held, only({ membership: ['active'] }), 2028)).toBe(false)
  })

  it('the category, which moves with the season as the column does (F2)', () => {
    expect(valuesOf('category', held, 2027)).toEqual(['M40-54'])
    expect(valuesOf('category', held, 2028)).toEqual(['M55+'])
    expect(meetsFilters(held, only({ category: ['M55+'] }), 2027)).toBe(false)
    expect(meetsFilters(held, only({ category: ['M55+'] }), 2028)).toBe(true)
  })
})

describe('the standing of a season, as the first line of the column Članstvo says it', () => {
  const season = 2027

  it('a line of a statement for the season is „čeka potvrdu” before anything else, and one for another season is not', () => {
    const waits = row({ competitorId: 1, tasks: [task('payment', '2027-01-01', 2027)] })
    const elsewhere = row({ competitorId: 2, tasks: [task('payment', '2027-01-01', 2028)] })

    expect(standingOf(waits, season)).toBe('awaiting')
    expect(standingOf(elsewhere, season)).toBe('notPaid')
  })

  it('the reasons of a season left: storno and an error of the records are one, a withdrawal and another reason their own', () => {
    const left = (competitorId: number, reason?: 'paymentReversed' | 'recordingError' | 'withdrawal' | 'other') =>
      row({
        competitorId,
        changes: [
          {
            season,
            action: 'cancelled',
            basisBefore: 'payment',
            ...(reason === undefined ? {} : { reason }),
            decidedOn: '2027-01-02',
            decidedBy: 'Admin',
          },
        ],
      })

    expect([left(1, 'paymentReversed'), left(2, 'recordingError'), left(3), left(4, 'withdrawal'), left(5, 'other')].map((one) => valuesOf('payment', one, season))).toEqual([
      ['reversed'],
      ['reversed'],
      ['reversed'],
      ['withdrew'],
      ['deactivated'],
    ])
  })

  it('a season held on a payment is „pun” or „umanjen” as the server says, and an exemption or a balance is neither (N8)', () => {
    const exempt = row({ competitorId: 1, memberships: [{ season, basis: 'feeExempt', ranked: true }] })
    const onBalance = row({ competitorId: 2, memberships: [{ season, basis: 'balance', ranked: true }] })
    const full = row({ competitorId: 3, memberships: [{ season, basis: 'payment', ranked: true, paid: 4800, reduced: false }] })
    const reduced = row({ competitorId: 4, memberships: [{ season, basis: 'payment', ranked: true, paid: 4200, reduced: true }] })
    /* THE SEASON CHOSEN AND NOT ANOTHER: reduced in the season before, full in this one. */
    const twoSeasons = row({
      competitorId: 5,
      memberships: [
        { season: season - 1, basis: 'payment', ranked: true, paid: 4200, reduced: true },
        { season, basis: 'payment', ranked: true, paid: 4800, reduced: false },
      ],
    })

    expect([exempt, onBalance, full, reduced, twoSeasons].map((one) => valuesOf('payment', one, season))).toEqual([
      [],
      [],
      ['full'],
      ['reduced'],
      ['full'],
    ])
    expect(standingOf(exempt, season)).toBe('feeExempt')
  })
})

describe('the address and the registration', () => {
  it('four values, „bez naloga” its own, and an invitation never counted among the unconfirmed (F16)', () => {
    const rows = [
      row({ competitorId: 1, invitation: 'passwordSet', emailConfirmed: true }),
      row({ competitorId: 2, invitation: 'passwordSet', emailConfirmed: false }),
      row({ competitorId: 3, invitation: 'due', emailConfirmed: false }),
      row({ competitorId: 4, invitation: 'noAccount', emailConfirmed: false }),
    ]

    expect(rows.map((one) => valuesOf('address', one, 2027))).toEqual([['confirmed'], ['unconfirmed'], ['invitation'], ['noAccount']])
  })

  it('the link of an unconfirmed registration ran out exactly where the work list holds him, and nobody else has a link', () => {
    const good = row({ competitorId: 1, invitation: 'passwordSet', emailConfirmed: false })
    const ranOut = row({ competitorId: 2, invitation: 'passwordSet', emailConfirmed: false, tasks: [task('unconfirmed')] })
    const confirmed = row({ competitorId: 3, invitation: 'passwordSet', emailConfirmed: true })

    expect([good, ranOut, confirmed].map((one) => valuesOf('link', one, 2027))).toEqual([['valid'], ['expired'], []])
  })

  it('the day of registration between two days, both taken, and a man with no account outside any of them', () => {
    const rows = [
      row({ competitorId: 1, registeredOn: '2026-10-31' }),
      row({ competitorId: 2, registeredOn: '2026-11-01' }),
      row({ competitorId: 3, registeredOn: '2026-11-30' }),
      row({ competitorId: 4, registeredOn: '2026-12-01' }),
      row({ competitorId: 5 }),
    ]

    expect(ids(rows.filter((one) => meetsFilters(one, only({}, '2026-11-01', '2026-11-30'), 2027)))).toEqual([2, 3])
    expect(ids(rows.filter((one) => meetsFilters(one, only({}, '2026-11-30'), 2027)))).toEqual([3, 4])
    expect(ids(rows.filter((one) => meetsFilters(one, only({}, null, '2026-11-01'), 2027)))).toEqual([1, 2])
  })
})

describe('filters together and values within one', () => {
  /* Two filters hold together and two values of one filter mean any of them (F3); every row meets exactly one side, so
     an AND turned into an OR, or the other way round, moves at least one of them. */
  const rows = [
    row({ competitorId: 1, country: 'RS', viber: true }),
    row({ competitorId: 2, country: 'RS', viber: false }),
    row({ competitorId: 3, country: 'HR', viber: true }),
    row({ competitorId: 4, country: 'BA', viber: true }),
  ]

  it('all of the filters, any of the values', () => {
    expect(ids(rows.filter((one) => meetsFilters(one, only({ country: ['RS', 'HR'] }), 2027)))).toEqual([1, 2, 3])
    expect(ids(rows.filter((one) => meetsFilters(one, only({ country: ['RS', 'HR'], viber: ['yes'] }), 2027)))).toEqual([1, 3])
    expect(ids(rows.filter((one) => meetsFilters(one, only({ country: ['RS'], viber: ['no'] }), 2027)))).toEqual([2])
  })

  it('a country by its code, whatever it is called (F17)', () => {
    expect(meetsFilters(rows[0] ?? row({ competitorId: 0 }), only({ country: ['Srbija'] }), 2027)).toBe(false)
  })

  it('referrals and balance as yes or no, a bio and a photo of a man with no number „nema”', () => {
    const numbered = row({ competitorId: 1, memberNumber: '000001', referrals: 2, balance: 0, bio: 'waiting', photo: 'approved' })
    const unnumbered = row({ competitorId: 2, referrals: 0, balance: -600, bio: 'approved' })

    expect(['referrals', 'balance', 'bio', 'photo'].map((key) => valuesOf(key === 'referrals' ? 'referrals' : key === 'balance' ? 'balance' : key === 'bio' ? 'bio' : 'photo', numbered, 2027))).toEqual([
      ['some'],
      ['none'],
      ['waiting'],
      ['approved'],
    ])
    expect(valuesOf('referrals', unnumbered, 2027)).toEqual(['none'])
    expect(valuesOf('balance', unnumbered, 2027)).toEqual(['some'])
    expect(valuesOf('bio', unnumbered, 2027)).toEqual(['none'])
  })

  it('a man with no town meets no choice of a town, and the towns offered are only the ones the list holds', () => {
    const towns = [
      row({ competitorId: 1, city: 'Čačak' }),
      row({ competitorId: 2, city: 'Zrenjanin' }),
      row({ competitorId: 3, city: 'Šabac' }),
      row({ competitorId: 4 }),
      row({ competitorId: 5, city: 'Beograd' }),
    ]

    expect(meetsFilters(row({ competitorId: 4 }), only({ place: ['Beograd'] }), 2027)).toBe(false)
    /* „Č” after „C” and „Š” before „Z”, never at the end where the order of the code points puts them: the Serbian
       alphabet. */
    expect(offeredOf('place', towns, 2027)).toEqual(['Beograd', 'Čačak', 'Šabac', 'Zrenjanin'])
  })

  it('one town however it is typed, offered in the spelling written most often and met by either', () => {
    const towns = [
      row({ competitorId: 1, city: 'beograd' }),
      row({ competitorId: 2, city: ' Beograd ' }),
      row({ competitorId: 3, city: 'Beograd' }),
      row({ competitorId: 4, city: '   ' }),
      row({ competitorId: 5, city: 'Niš' }),
      row({ competitorId: 6, city: 'Nis' }),
    ]

    expect(offeredOf('place', towns, 2027)).toEqual(['Beograd', 'Nis', 'Niš'])
    const met = (chosen: string) => ids(towns.filter((one) => meetsFilters(one, only({ place: [chosen] }), 2027)))
    expect(met('Beograd')).toEqual([1, 2, 3])
    expect(met('BEOGRAD ')).toEqual([1, 2, 3])
    expect(met('Niš')).toEqual([5])
  })

  it('the categories offered in the order of the panel, only those the chosen season holds', () => {
    const many = [
      row({ competitorId: 1, gender: 'F', categories: [{ season: 2027, ageBand: '25-39', beginner: false }] }),
      row({ competitorId: 2, gender: 'M', categories: [{ season: 2027, ageBand: '40-54', beginner: true }] }),
      row({ competitorId: 3, gender: 'M', categories: [{ season: 2027, ageBand: '55+', beginner: false }, { season: 2028, ageBand: '24-', beginner: false }] }),
    ]

    expect(offeredOf('category', many, 2027)).toEqual(['M55+', 'Ž25-39', 'M R'])
    expect(CATEGORY_ORDER.indexOf('M24-')).toBe(0)
  })
})

describe('a row that has nothing for a filter or a detail', () => {
  /* What a reader with fewer rights is served, or a man who never typed a town: no value meets any choice, and every sort
     puts him at the end. */
  const bare = row({ competitorId: 1, memberNumber: '000001', city: '' })
  const full = row({
    competitorId: 2,
    memberNumber: '000002',
    city: 'Beograd',
    country: 'RS',
    referrals: 0,
    balance: 5,
    currency: 'RSD',
    bio: 'none',
    photo: 'none',
  })

  it('meets no choice of the address, the town, and counts no referral and no balance', () => {
    expect(valuesOf('address', bare, 2027)).toEqual([])
    expect(valuesOf('category', bare, 2027)).toEqual([])
    expect(valuesOf('country', bare, 2027)).toEqual([])
    expect(valuesOf('place', bare, 2027)).toEqual([])
    expect(valuesOf('referrals', bare, 2027)).toEqual(['none'])
    expect(valuesOf('balance', bare, 2027)).toEqual(['none'])
  })

  it('stands at the end of every sort it has nothing for', () => {
    for (const detail of ['place', 'country', 'referrals', 'balance', 'bio', 'photo'] as const) {
      expect(ids(inTheOrderOf([bare, full], { detail, order: 'ascending' }, 2027, 2027))).toEqual([2, 1])
      expect(ids(inTheOrderOf([bare, full], { detail, order: 'descending' }, 2027, 2027))).toEqual([2, 1])
    }
  })

  it('a balance in a money the portal does not know goes after the euros', () => {
    const rows = [row({ competitorId: 1, balance: 1 }), row({ competitorId: 2, balance: 9, currency: 'EUR' })]

    expect(ids(inTheOrderOf(rows, { detail: 'balance', order: 'ascending' }, 2027, 2027))).toEqual([2, 1])
  })

  it('has no amount while a line waits for the season, nor where nothing of his money is served', () => {
    const waits = row({
      competitorId: 1,
      memberships: [{ season: 2027, basis: 'payment', ranked: true, paid: 1, paidCurrency: 'RSD' }],
      tasks: [task('payment', '2027-01-01', 2027)],
    })
    const unknown = row({ competitorId: 2 })
    const known = row({ competitorId: 3, memberships: [{ season: 2027, basis: 'payment', ranked: true, paid: 9000, paidCurrency: 'RSD' }] })

    expect(ids(inTheOrderOf([waits, unknown, known], { detail: 'amount', order: 'ascending' }, 2027, 2027))).toEqual([3, 1, 2])
  })
})

describe('the choice in the address', () => {
  it('goes there and comes back whole, and a word nobody knows is dropped', () => {
    const filters = only({ address: ['noAccount'], country: ['RS', 'HR'], place: ['Novi Sad'], payment: ['awaiting'] }, '2026-11-01', null)
    const written = addressWithFilters(new URLSearchParams('prikaz=svi&nesto=drugo'), filters)

    expect(written.get('prikaz')).toBe('svi')
    expect(written.get('nesto')).toBe('drugo')
    expect(written.getAll('adresa')).toEqual(['bez-naloga'])
    expect(filtersIn(written)).toEqual(filters)
    expect(filtersIn(new URLSearchParams('adresa=nesto&od=1.11.2026'))).toEqual(NO_FILTERS)
    expect(chosenCount(filters)).toBe(5)
  })

  it('only the words the screen owns are its own, so a return through the menu finds them', () => {
    const address = addressWithFilters(addressWithChoice(new URLSearchParams('tuđe=1'), 'action', new Set(['payment'])), only({ viber: ['yes'] }))

    address.set('sezona', '2027')
    expect(screenParamsOf(address).toString()).toBe('prikaz=akcija&vrsta=payment&viber=da&sezona=2027')
  })

  it('a season only among the offered ones', () => {
    expect(seasonIn(new URLSearchParams('sezona=2027'), [2027, 2028])).toBe(2027)
    expect(seasonIn(new URLSearchParams('sezona=2026'), [2027, 2028])).toBeNull()
    expect(seasonIn(new URLSearchParams(''), [2027])).toBeNull()
  })

  it('the sort by every detail, the words phase 4 wrote included', () => {
    for (const detail of SORT_DETAILS) {
      for (const order of ['ascending', 'descending'] as const) {
        expect(sortIn(addressWithSort(new URLSearchParams(''), { detail, order }))).toEqual({ detail, order })
      }
    }

    expect(sortIn(new URLSearchParams('redosled=akcije-obrnuto'))).toEqual({ detail: 'actions', order: 'descending' })
    expect(sortIn(new URLSearchParams('redosled=nesto'))).toBeNull()
    expect(addressWithSort(new URLSearchParams('redosled=broj'), null).has('redosled')).toBe(false)
  })
})

describe('a press on a head', () => {
  it('sorts by the first detail of its column, then turns, then gives the default back', () => {
    expect(nextSortOf('location', null)).toEqual({ detail: 'place', order: 'ascending' })
    expect(nextSortOf('location', { detail: 'place', order: 'ascending' })).toEqual({ detail: 'place', order: 'descending' })
    expect(nextSortOf('location', { detail: 'place', order: 'descending' })).toBeNull()
  })

  it('from a second detail of its column, or from another column, goes to its first detail, ascending', () => {
    expect(nextSortOf('location', { detail: 'country', order: 'descending' })).toEqual({ detail: 'place', order: 'ascending' })
    expect(nextSortOf('who', { detail: 'place', order: 'ascending' })).toEqual({ detail: 'lastName', order: 'ascending' })
  })

  it('every detail belongs to the column that lists it, and to no other', () => {
    for (const detail of SORT_DETAILS) {
      expect(DETAILS_OF[columnOf(detail)]).toContain(detail)
    }

    expect(Object.values(DETAILS_OF).flat().sort()).toEqual([...SORT_DETAILS].sort())
  })
})

describe('the order', () => {
  it('money inside its currency, dinars before euros in both directions, never converted (F10)', () => {
    /* 40 EUR is worth more than 4.800 RSD at the rate of 120 and less as a bare number: neither may decide. */
    const rows = [
      row({ competitorId: 1, balance: 40, currency: 'EUR' }),
      row({ competitorId: 2, balance: 4800, currency: 'RSD' }),
      row({ competitorId: 3, balance: 10, currency: 'EUR' }),
      row({ competitorId: 4, balance: 600, currency: 'RSD' }),
    ]

    expect(ids(inTheOrderOf(rows, { detail: 'balance', order: 'ascending' }, 2027, 2027))).toEqual([4, 2, 3, 1])
    expect(ids(inTheOrderOf(rows, { detail: 'balance', order: 'descending' }, 2027, 2027))).toEqual([2, 4, 1, 3])
  })

  it('the amount the column writes: what arrived on a held season, or what is expected for the season on sale', () => {
    const rows = [
      row({ competitorId: 1, memberships: [{ season: 2027, basis: 'payment', ranked: true, paid: 4200, paidCurrency: 'RSD' }] }),
      row({ competitorId: 2, currency: 'RSD', expected: 4800, price: 4800, balance: 0 }),
      row({ competitorId: 3, memberships: [{ season: 2027, basis: 'feeExempt', ranked: true }], currency: 'RSD', expected: 1, price: 1, balance: 0 }),
      row({ competitorId: 4, memberships: [{ season: 2027, basis: 'payment', ranked: true, paid: 40, paidCurrency: 'EUR' }] }),
    ]

    expect(ids(inTheOrderOf(rows, { detail: 'amount', order: 'ascending' }, 2027, 2027))).toEqual([1, 2, 4, 3])
    /* In a season not on sale nothing is expected, and the row has no amount. */
    expect(ids(inTheOrderOf(rows, { detail: 'amount', order: 'descending' }, 2027, 2028))).toEqual([1, 4, 2, 3])
  })

  it('the first and the second detail of one column order differently (F11)', () => {
    const rows = [
      row({ competitorId: 1, city: 'Zagreb', country: 'HR' }),
      row({ competitorId: 2, city: 'Beograd', country: 'RS' }),
      row({ competitorId: 3, city: 'Niš', country: 'RS' }),
      row({ competitorId: 4, city: 'Sarajevo', country: 'BA' }),
    ]

    expect(ids(inTheOrderOf(rows, { detail: 'place', order: 'ascending' }, 2027, 2027))).toEqual([2, 3, 4, 1])
    /* Bosna i Hercegovina, Hrvatska, Srbija: by the name, not by the code (BA, HR, RS would agree here, so the code is
       asked in the next line). */
    expect(ids(inTheOrderOf(rows, { detail: 'country', order: 'ascending' }, 2027, 2027))).toEqual([4, 1, 2, 3])
    expect(ids(inTheOrderOf([row({ competitorId: 5, country: 'ME' }), row({ competitorId: 6, country: 'DE' })], { detail: 'country', order: 'ascending' }, 2027, 2027))).toEqual([5, 6])
  })

  it('the shirt by the size the cell writes, and of one size whoever has none first and whoever was given it last, in both directions', () => {
    const held = [{ season: 2027, basis: 'feeExempt' as const, ranked: true }]
    const ordered = (size: 'XS' | 'S') => ({ season: 2027, size, gender: 'M' as const, orderedOn: '2027-01-03', orderedBy: 'Milena Savić' })
    const given = (size: 'XS' | 'S') => [{ ...ordered(size), givenOn: '2027-01-09', givenBy: 'Milena Savić' }]
    const rows = [
      row({ competitorId: 1, shirtSize: 'XXL', memberships: held }),
      row({ competitorId: 2, shirtSize: 'S', memberships: held, shirts: given('S') }),
      row({ competitorId: 3, shirtSize: 'S', memberships: held }),
      /* No member of 2027: nothing in the column, so at the end however small his size is. */
      row({ competitorId: 4, shirtSize: 'XS', memberships: [{ season: 2028, basis: 'feeExempt', ranked: true }] }),
      row({ competitorId: 6, shirtSize: 'S', memberships: held, shirts: [ordered('S')] }),
      /* An M today who was given an XS stands among the XS. */
      row({ competitorId: 5, shirtSize: 'M', memberships: held, shirts: given('XS') }),
    ]

    expect(ids(inTheOrderOf(rows, { detail: 'shirt', order: 'ascending' }, 2027, 2027))).toEqual([5, 3, 6, 2, 1, 4])
    expect(ids(inTheOrderOf(rows, { detail: 'shirt', order: 'descending' }, 2027, 2027))).toEqual([1, 3, 6, 2, 5, 4])
  })

  it('two rows of one value stand in the order they were written in, in both directions (F12)', () => {
    const rows = [row({ competitorId: 9, lastName: 'Ilić' }), row({ competitorId: 3, lastName: 'Ilić' }), row({ competitorId: 5, lastName: 'Antić' })]

    expect(ids(inTheOrderOf(rows, { detail: 'lastName', order: 'ascending' }, 2027, 2027))).toEqual([5, 3, 9])
    expect(ids(inTheOrderOf(rows, { detail: 'lastName', order: 'descending' }, 2027, 2027))).toEqual([3, 9, 5])
  })

  it('a row with nothing for the detail at the end in both directions (F13, F14)', () => {
    const rows = [
      row({ competitorId: 1 }),
      row({ competitorId: 2, memberNumber: '000009', registeredOn: '2026-11-01' }),
      row({ competitorId: 3, memberNumber: '000002', registeredOn: '2026-10-24' }),
    ]

    for (const detail of ['number', 'registered'] as const) {
      expect(ids(inTheOrderOf(rows, { detail, order: 'ascending' }, 2027, 2027))).toEqual([3, 2, 1])
      expect(ids(inTheOrderOf(rows, { detail, order: 'descending' }, 2027, 2027))).toEqual([2, 3, 1])
    }
  })

  it('Viber: not for Viber first, a man with no telephone among them', () => {
    const rows = [row({ competitorId: 1, viber: true, phone: '1' }), row({ competitorId: 2 }), row({ competitorId: 3, viber: false, phone: '2' })]

    expect(ids(inTheOrderOf(rows, { detail: 'viber', order: 'ascending' }, 2027, 2027))).toEqual([2, 3, 1])
  })

  it('the standing in the order of the plan, the held ones first, in the chosen season', () => {
    const rows = [
      row({ competitorId: 1, tasks: [task('payment', '2027-01-01', 2027)] }),
      row({ competitorId: 2, memberships: [{ season: 2027, basis: 'balance', ranked: true }] }),
      row({ competitorId: 3 }),
      row({ competitorId: 4, memberships: [{ season: 2027, basis: 'payment', ranked: true, paid: 1, paidCurrency: 'RSD' }] }),
      row({ competitorId: 5, memberships: [{ season: 2028, basis: 'payment', ranked: true, paid: 1, paidCurrency: 'RSD' }] }),
    ]

    expect(ids(inTheOrderOf(rows, { detail: 'standing', order: 'ascending' }, 2027, 2028))).toEqual([4, 2, 3, 5, 1])
  })

  it('a bio: none, waiting, approved, and a man with no number at the end', () => {
    const rows = [
      row({ competitorId: 1, memberNumber: '1', bio: 'approved' }),
      row({ competitorId: 2, bio: 'none' }),
      row({ competitorId: 3, memberNumber: '3', bio: 'waiting' }),
      row({ competitorId: 4, memberNumber: '4', bio: 'none' }),
    ]

    expect(ids(inTheOrderOf(rows, { detail: 'bio', order: 'ascending' }, 2027, 2027))).toEqual([4, 3, 1, 2])
    expect(ids(inTheOrderOf(rows, { detail: 'bio', order: 'descending' }, 2027, 2027))).toEqual([1, 3, 4, 2])
  })

  it('the category in the chosen season, men by age, women by age, then the beginners', () => {
    const rows = [
      row({ competitorId: 1, gender: 'F', categories: [{ season: 2027, ageBand: '25-39', beginner: false }] }),
      row({ competitorId: 2, gender: 'M', categories: [{ season: 2027, ageBand: '25-39', beginner: true }] }),
      row({ competitorId: 3, gender: 'M', categories: [{ season: 2027, ageBand: '55+', beginner: false }, { season: 2028, ageBand: '24-', beginner: false }] }),
      row({ competitorId: 4 }),
    ]

    expect(ids(inTheOrderOf(rows, { detail: 'category', order: 'ascending' }, 2027, 2028))).toEqual([3, 1, 2, 4])
  })

  it('the first name, the referrals and the photo each by their own value', () => {
    const rows = [
      row({ competitorId: 1, memberNumber: '1', firstName: 'Žarko', referrals: 0, photo: 'approved' }),
      row({ competitorId: 2, memberNumber: '2', firstName: 'Ana', referrals: 3, photo: 'none' }),
    ]

    expect(ids(inTheOrderOf(rows, { detail: 'firstName', order: 'ascending' }, 2027, 2027))).toEqual([2, 1])
    expect(ids(inTheOrderOf(rows, { detail: 'referrals', order: 'ascending' }, 2027, 2027))).toEqual([1, 2])
    expect(ids(inTheOrderOf(rows, { detail: 'photo', order: 'ascending' }, 2027, 2027))).toEqual([2, 1])
    expect(ids(inTheOrderOf(rows, { detail: 'basis', order: 'ascending' }, 2027, 2027))).toEqual([1, 2])

    /* The basis in the order of the panel: payment, exemption, balance; nothing held at the end. */
    const held = (competitorId: number, basis: 'payment' | 'feeExempt' | 'balance') =>
      row({ competitorId, memberships: [{ season: 2027, basis, ranked: true }] })

    expect(ids(inTheOrderOf([held(1, 'balance'), row({ competitorId: 2 }), held(3, 'payment'), held(4, 'feeExempt')], { detail: 'basis', order: 'ascending' }, 2027, 2027))).toEqual([3, 4, 1, 2])
  })
})
