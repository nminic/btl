import { describe, expect, it } from 'vitest'
import type { RosterRow, RosterTask, RosterTaskKind } from '../../data/types'
import {
  addressWithChoice,
  categoryIn,
  choiceInAddress,
  choiceOf,
  columnsFor,
  countsOf,
  daysBetween,
  heldIn,
  inTheOrderOfAction,
  inTheOrderOfAll,
  matches,
  phoneShown,
  seasonsOffered,
  unconfirmed,
  tableColumns,
  dueOf,
  pairedPaymentsOf,
  leftIn,
  standingIn,
  addressWithTheNextSort,
  inTheOrderOfActions,
  letterIsDue,
  sortInAddress,
  COLUMN_WIDTHS,
  type Operational,
} from './rosterList'

const EVERY_KIND = new Set(['payment', 'bio', 'photo', 'unconfirmed', 'reminder'] as const)

/** Every kind the screen draws until phase 4: all but the reminder (owner, 19.12.2026). */
const EVERY_KIND_SHOWN = new Set(['payment', 'bio', 'photo', 'unconfirmed', 'reminder'] as const)

function row(over: Partial<RosterRow> & { competitorId: number }): RosterRow {
  return {
    firstName: 'Ime',
    lastName: 'Prezime',
    gender: 'M',
    categories: [],
    tasks: [],
    ...over,
  }
}

const task = (kind: RosterTask['kind'], since: string): RosterTask => ({ kind, since })

describe('the counts of the screen „Takmičari”', () => {
  it('count people and never tasks, the work list and every kind alike', () => {
    /* Two tasks of one man and one of another: the kind of a bio is two people, the work list three, and a man
       with three tasks of two kinds is one in the work list (owner, 19.12.2026: „Broj radne liste je broj
       jedinstvenih takmičara”). */
    const rows = [
      row({ competitorId: 1, tasks: [task('bio', '2027-01-02'), task('photo', '2027-01-03'), task('bio', '2027-01-04')] }),
      row({ competitorId: 2, tasks: [task('bio', '2027-01-01')] }),
      row({ competitorId: 3, tasks: [task('reminder', '2027-01-01')] }),
      row({ competitorId: 4 }),
    ]

    expect(countsOf(rows)).toEqual({
      all: 4,
      action: 3,
      kinds: { payment: 0, bio: 2, photo: 1, unconfirmed: 0, reminder: 1 },
    })
  })
})

describe('„Svi takmičari” with no sort chosen', () => {
  it('goes by the member number, and the registrations with none last, the newest first', () => {
    const rows = [
      row({ competitorId: 10, registeredOn: '2027-01-05' }),
      row({ competitorId: 11, memberNumber: '000007' }),
      row({ competitorId: 12, registeredOn: '2027-03-01' }),
      row({ competitorId: 13, memberNumber: '000002' }),
      row({ competitorId: 14, registeredOn: '2027-01-05' }),
      row({ competitorId: 15 }),
    ]

    expect(inTheOrderOfAll(rows).map((one) => one.competitorId)).toEqual([13, 11, 12, 14, 10, 15])
  })
})

describe('„Zahteva akciju”', () => {
  it('goes by the priority of the most pressing kind, then the oldest task first', () => {
    const rows = [
      row({ competitorId: 1, tasks: [task('reminder', '2026-01-01')] }),
      row({ competitorId: 2, tasks: [task('photo', '2027-02-01'), task('reminder', '2026-01-01')] }),
      row({ competitorId: 3, tasks: [task('bio', '2027-01-15')] }),
      row({ competitorId: 4, tasks: [task('payment', '2027-03-01')] }),
      row({ competitorId: 5, tasks: [task('unconfirmed', '2026-06-01')] }),
      row({ competitorId: 6 }),
    ]

    expect(inTheOrderOfAction(rows, EVERY_KIND).map((one) => one.competitorId)).toEqual([4, 3, 2, 5, 1])
  })

  it('shows only the rows with a task of a chosen kind, and orders them by the chosen kinds alone', () => {
    const rows = [
      row({ competitorId: 1, tasks: [task('payment', '2027-03-01'), task('reminder', '2026-01-01')] }),
      row({ competitorId: 2, tasks: [task('reminder', '2026-06-01')] }),
      row({ competitorId: 3, tasks: [task('bio', '2027-01-01')] }),
    ]

    /* With only the reminders chosen, the payment of the first does not put him first: his reminder is older. */
    expect(inTheOrderOfAction(rows, new Set(['reminder'] as const)).map((one) => one.competitorId)).toEqual([1, 2])
  })

  it('breaks a tie of priority and day by the key, so the order is total', () => {
    const rows = [
      row({ competitorId: 9, tasks: [task('bio', '2027-01-01')] }),
      row({ competitorId: 3, tasks: [task('photo', '2027-01-01')] }),
    ]

    expect(inTheOrderOfAction(rows, EVERY_KIND).map((one) => one.competitorId)).toEqual([3, 9])
  })
})

describe('the search', () => {
  const ana = row({ competitorId: 1, memberNumber: '000123', firstName: 'Ana', lastName: 'Ilić' })

  it('finds a part of the number, of a name, of a surname, and the two names written together', () => {
    expect(['0012', 'an', 'ILIĆ', 'ana ilić', '  ', ''].map((term) => matches(ana, term))).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
    ])
    expect(matches(ana, 'Marko')).toBe(false)
    expect(matches(row({ competitorId: 2 }), '000')).toBe(false)
  })
})

describe('a telephone as the table shows it', () => {
  it('loses its spaces and dashes, and a number starting with nought gets the code of his country', () => {
    expect(phoneShown('+381 64 123-4567', 'RS')).toBe('+381641234567')
    expect(phoneShown('064 123 4567', 'RS')).toBe('+381641234567')
    expect(phoneShown('091-234-5678', 'HR')).toBe('+385912345678')
    expect(phoneShown('00387 65 123 456', 'BA')).toBe('+38765123456')
  })

  it('is shown as it is written where it cannot be tidied', () => {
    expect(phoneShown('064 123 4567', 'US')).toBe('064 123 4567')
    expect(phoneShown('064 123 4567', undefined)).toBe('064 123 4567')
    expect(phoneShown('poziv posle 18h', 'RS')).toBe('poziv posle 18h')
    expect(phoneShown('381641234567', 'RS')).toBe('381641234567')
  })
})

describe('the small answers of a row', () => {
  const him = row({
    competitorId: 1,
    categories: [
      { season: 2027, ageBand: '40-54', beginner: false },
      { season: 2028, ageBand: '55+', beginner: false },
    ],
    memberships: [{ season: 2027, basis: 'payment', ranked: true, paid: 4200, paidCurrency: 'RSD' }],
  })

  it('reads the membership and the category of the season asked about, and nothing of another', () => {
    expect(heldIn(him, 2027)?.paid).toBe(4200)
    expect(heldIn(him, 2028)).toBeUndefined()
    expect(heldIn(row({ competitorId: 2 }), 2027)).toBeUndefined()
    expect(categoryIn(him, 2028)?.ageBand).toBe('55+')
    expect(categoryIn(him, 2029)).toBeUndefined()
  })

  it('counts whole days, and offers every season from the first to the one on sale', () => {
    expect(daysBetween('2027-11-17', '2027-11-26')).toBe(9)
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2)
    expect(seasonsOffered(2027, 2028)).toEqual([2027, 2028])
    expect(seasonsOffered(2027, 2027)).toEqual([2027])
  })

  it('calls unconfirmed only a registration that set its own password', () => {
    expect(unconfirmed(row({ competitorId: 1, emailConfirmed: false, invitation: 'passwordSet' }))).toBe(true)
    expect(unconfirmed(row({ competitorId: 2, emailConfirmed: false, invitation: 'due' }))).toBe(false)
    expect(unconfirmed(row({ competitorId: 3, emailConfirmed: true, invitation: 'passwordSet' }))).toBe(false)
    expect(unconfirmed(row({ competitorId: 4 }))).toBe(false)
  })
})

describe('the widths of the columns', () => {
  it('are the draft v3 in per cent for the eight, and keep their proportions where some are left out', () => {
    const eight = tableColumns(columnsFor({ members: true, payments: true, profiles: true }))

    expect(eight.reduce((sum, one) => sum + one.width, 0)).toBeCloseTo(100, 6)
    expect(eight.map((one) => one.key)).toEqual(Object.keys(COLUMN_WIDTHS))

    const three = tableColumns(['who', 'registered', 'profile'])

    expect(three.reduce((sum, one) => sum + one.width, 0)).toBeCloseTo(100, 6)
    expect((three[0]?.width ?? 0) / (three[1]?.width ?? 1)).toBeCloseTo(COLUMN_WIDTHS.who / COLUMN_WIDTHS.registered, 6)
  })
})

describe('the row as the activation reads it', () => {
  const whole = row({
    competitorId: 7,
    memberNumber: '000007',
    city: 'Niš',
    currency: 'EUR',
    expected: 43,
    price: 40,
    balance: 12.75,
  })

  it('carries his money, and a blank number and town where he has none', () => {
    expect(dueOf(whole)).toEqual({
      competitorId: 7,
      memberNumber: '000007',
      firstName: 'Ime',
      lastName: 'Prezime',
      city: 'Niš',
      currency: 'EUR',
      expected: 43,
      price: 40,
      balance: 12.75,
      mayBeDeleted: false,
    })
    expect(dueOf({ ...whole, memberNumber: undefined, city: undefined })).toMatchObject({ memberNumber: '', city: '' })
  })

  it('is nothing where the rights left any part of his money out', () => {
    for (const left of ['currency', 'expected', 'price', 'balance'] as const) {
      expect(dueOf({ ...whole, [left]: undefined }), left).toBeNull()
    }
  })
})

describe('the columns a reader is drawn', () => {
  it('are the eight for the superadmin and for whoever holds the members, and each right its own otherwise', () => {
    const all = { members: true, payments: true, profiles: true }

    expect(columnsFor(all)).toEqual([
      'who',
      'registered',
      'location',
      'phone',
      'membership',
      'referrals',
      'profile',
      'actions',
    ])
    expect(columnsFor({ ...all, payments: false, profiles: false })).toEqual(columnsFor(all))
    expect(columnsFor({ members: false, payments: false, profiles: true })).toEqual(['who', 'registered', 'profile'])
    expect(columnsFor({ members: false, payments: true, profiles: false })).toEqual([
      'who',
      'registered',
      'location',
      'membership',
      'referrals',
    ])
  })
})

describe('the orders, at their edges', () => {
  it('puts a registration with no day after one with a day, whichever side of the comparison it is on', () => {
    const dated = row({ competitorId: 1, registeredOn: '2027-01-01' })
    const undated = row({ competitorId: 2 })

    expect(inTheOrderOfAll([undated, dated]).map((one) => one.competitorId)).toEqual([1, 2])
    expect(inTheOrderOfAll([dated, undated]).map((one) => one.competitorId)).toEqual([1, 2])
  })

  it('finds the most pressing task of a row wherever it stands in his list', () => {
    const rows = [
      /* A later, more pressing task after an older, less pressing one. */
      row({ competitorId: 1, tasks: [task('reminder', '2026-01-01'), task('payment', '2027-05-01')] }),
      /* Two of one step, the older second. */
      row({ competitorId: 2, tasks: [task('photo', '2027-02-01'), task('bio', '2027-01-10')] }),
      /* Two of one step, the older first. */
      row({ competitorId: 3, tasks: [task('bio', '2027-01-05'), task('photo', '2027-03-01')] }),
    ]

    expect(inTheOrderOfAction(rows, EVERY_KIND).map((one) => one.competitorId)).toEqual([1, 3, 2])
  })
})

describe('the choice of the filters in the address', () => {
  it('reads the filter and the kinds, and nothing that is not one of them', () => {
    expect(choiceInAddress(new URLSearchParams('prikaz=svi'))).toEqual({ operational: 'all', kinds: null })
    expect(choiceInAddress(new URLSearchParams('prikaz=akcija&vrsta=payment,photo,nonsense'))).toEqual({
      operational: 'action',
      kinds: new Set(['payment', 'photo']),
    })
    expect(choiceInAddress(new URLSearchParams('prikaz=nonsense'))).toEqual({ operational: null, kinds: null })
    expect(choiceInAddress(new URLSearchParams(''))).toEqual({ operational: null, kinds: null })
    /* An address that names no kind at all is a reader who switched every kind off, not one who chose none. */
    expect(choiceInAddress(new URLSearchParams('vrsta='))).toEqual({ operational: null, kinds: new Set() })
  })

  it('writes it over the address as it stood, and writes the kinds only while they are not all of them', () => {
    const stood = new URLSearchParams('izmena=1')

    expect(addressWithChoice(stood, 'action', EVERY_KIND).toString()).toBe('izmena=1&prikaz=akcija')
    expect(addressWithChoice(stood, 'all', new Set(['photo', 'payment'])).toString()).toBe(
      'izmena=1&prikaz=svi&vrsta=payment%2Cphoto',
    )
    expect(addressWithChoice(new URLSearchParams('vrsta=bio'), 'action', EVERY_KIND).toString()).toBe('prikaz=akcija')
    expect(addressWithChoice(stood, 'action', new Set()).toString()).toBe('izmena=1&prikaz=akcija&vrsta=')
    expect(stood.toString()).toBe('izmena=1')
  })
})

describe('the choice the screen opens on', () => {
  const KEPT: { operational: Operational; kinds: ReadonlySet<RosterTaskKind> | null } = {
    operational: 'all',
    kinds: new Set<RosterTaskKind>(['bio']),
  }

  it('is the address\'s when it says a filter, whole, with every kind when it names none', () => {
    expect(choiceOf(new URLSearchParams('prikaz=akcija'), KEPT)).toEqual({ operational: 'action', kinds: EVERY_KIND_SHOWN })
    expect(choiceOf(new URLSearchParams('prikaz=akcija&vrsta=photo'), KEPT)).toEqual({
      operational: 'action',
      kinds: new Set(['photo']),
    })
  })

  it('is what was kept where the address says no filter, and the default of the owner where nothing was', () => {
    expect(choiceOf(new URLSearchParams(''), KEPT)).toEqual({ operational: 'all', kinds: new Set<RosterTaskKind>(['bio']) })
    expect(choiceOf(new URLSearchParams('vrsta=photo'), KEPT)).toEqual({ operational: 'all', kinds: new Set<RosterTaskKind>(['bio']) })
    expect(choiceOf(new URLSearchParams(''), { operational: 'action', kinds: null })).toEqual({
      operational: 'action',
      kinds: EVERY_KIND_SHOWN,
    })
    expect(choiceOf(new URLSearchParams(''), null)).toEqual({ operational: null, kinds: EVERY_KIND_SHOWN })
  })
})

describe('phase 2: what a season left says, and what it can be activated on again', () => {
  const PAID = { season: 2027, amount: 4800, currency: 'RSD' as const, recordedOn: '2026-11-04', recordedBy: 'N. N.' }

  it('draws and counts the reminder since phase 4, a man with two kinds once', () => {
    const rows = [
      row({ competitorId: 1, tasks: [{ kind: 'reminder', since: '2026-11-20' }] }),
      row({ competitorId: 2, tasks: [{ kind: 'reminder', since: '2026-11-20' }, { kind: 'bio', since: '2026-12-01' }] }),
      row({ competitorId: 3 }),
    ]

    expect(countsOf(rows)).toEqual({
      all: 3,
      action: 2,
      kinds: { payment: 0, bio: 1, photo: 0, unconfirmed: 0, reminder: 2 },
    })
  })

  it('says why a season not held was left, by the last act on that season and no other', () => {
    const changes = [
      { season: 2027, action: 'cancelled' as const, basisBefore: 'payment' as const, reason: 'withdrawal' as const, decidedOn: '2026-11-20', decidedBy: 'N. N.' },
      { season: 2028, action: 'cancelled' as const, basisBefore: 'payment' as const, reason: 'other' as const, note: 'x', decidedOn: '2027-11-25', decidedBy: 'N. N.' },
    ]

    expect(leftIn(row({ competitorId: 1, memberships: [], changes }), 2027)).toBe('withdrawal')
    expect(leftIn(row({ competitorId: 1, memberships: [], changes }), 2028)).toBe('other')
    /* A cancellation written before the reasons is a storno. */
    const before = { season: 2027, action: 'cancelled' as const, basisBefore: 'payment' as const, decidedOn: '2026-11-20', decidedBy: 'N. N.' }

    expect(leftIn(row({ competitorId: 1, memberships: [], changes: [before] }), 2027)).toBe('cancelled')
    /* Activated again: nothing was left. */
    expect(
      leftIn(
        row({
          competitorId: 1,
          memberships: [],
          changes: [...changes, { season: 2027, action: 'reactivated', basisAfter: 'payment', decidedOn: '2026-11-22', decidedBy: 'N. N.' }],
        }),
        2027,
      ),
    ).toBeNull()
    /* A row served without its history (a right that does not read the money) says nothing either. */
    expect(leftIn(row({ competitorId: 1, memberships: [] }), 2027)).toBeNull()
    /* Held: nothing to say. */
    expect(
      leftIn(row({ competitorId: 1, memberships: [{ season: 2027, basis: 'payment', ranked: true }], changes }), 2027),
    ).toBeNull()
  })

  it('activates again only on the payment of that season that stands, never a cancelled one or another season\'s', () => {
    const payments = [
      { ...PAID, cancelled: true },
      { ...PAID, season: 2028, recordedOn: '2027-11-22', cancelled: false },
    ]

    expect(standingIn(row({ competitorId: 1, memberships: [], payments }), 2027)).toBeUndefined()
    expect(standingIn(row({ competitorId: 1, memberships: [], payments }), 2028)).toEqual(payments[1])
    expect(
      standingIn(row({ competitorId: 1, memberships: [{ season: 2028, basis: 'payment', ranked: true }], payments }), 2028),
    ).toBeUndefined()
  })
})

describe('the lines of a statement paired with a man', () => {
  const base = { kind: 'payment' as const, since: '2027-11-25' }

  it('are the tasks of a payment that name their line, what arrived and its season, and no other task', () => {
    const tasks: RosterTask[] = [
      { ...base, line: 7, amount: 4800, season: 2027 },
      { ...base, line: 8, amount: 4800 },
      { ...base, line: 9, season: 2027 },
      { ...base, amount: 4800, season: 2027 },
      { kind: 'bio', since: '2027-11-20' },
    ]

    expect(pairedPaymentsOf(row({ competitorId: 1, tasks }))).toEqual([
      { kind: 'payment', since: '2027-11-25', line: 7, amount: 4800, season: 2027 },
    ])
  })
})

describe('phase 4: the letter of a row and the sort by Akcije', () => {
  it('calls a letter due only where the work list holds the task of that same letter', () => {
    /* A REMINDER TASK IS NO DUE LINK, and an expired link no due reminder: the task and the letter are two sources. */
    expect(letterIsDue(row({ competitorId: 1, letter: 'reminder', tasks: [task('reminder', '2026-11-27')] }))).toBe(true)
    expect(letterIsDue(row({ competitorId: 1, letter: 'confirmation', tasks: [task('unconfirmed', '2026-11-27')] }))).toBe(true)
    expect(letterIsDue(row({ competitorId: 1, letter: 'confirmation', tasks: [task('reminder', '2026-11-27')] }))).toBe(false)
    expect(letterIsDue(row({ competitorId: 1, letter: 'reminder', tasks: [task('unconfirmed', '2026-11-27')] }))).toBe(false)
    expect(letterIsDue(row({ competitorId: 1, letter: 'invitation', tasks: [task('unconfirmed', '2026-11-27')] }))).toBe(false)
    expect(letterIsDue(row({ competitorId: 1, tasks: [task('reminder', '2026-11-27')] }))).toBe(false)
  })

  it('puts the due letters first, then the ones that may go, then the rows with none, the oldest sending first and „nikad” before all', () => {
    const dueOld = row({
      competitorId: 1,
      letter: 'reminder',
      tasks: [task('reminder', '2026-11-27')],
      lastSent: { reminder: { id: 1, at: '2026-11-01T10:00:00Z' } },
    })
    const dueNever = row({ competitorId: 2, letter: 'confirmation', tasks: [task('unconfirmed', '2026-11-27')] })
    /* THE LAST SENDING OF ANOTHER LETTER THAN THE ROW'S OWN: a reset long ago is not his reminder's „nikad”. */
    const mayNever = row({
      competitorId: 3,
      letter: 'reminder',
      lastSent: { newPassword: { id: 9, at: '2026-01-01T10:00:00Z' } },
    })
    const mayRecent = row({ competitorId: 4, letter: 'invitation', lastSent: { invitation: { id: 2, at: '2026-12-01T10:00:00Z' } } })
    const none = row({ competitorId: 5 })
    const noneToo = row({ competitorId: 6 })

    expect(inTheOrderOfActions([none, mayRecent, dueOld, noneToo, mayNever, dueNever], 'ascending').map((one) => one.competitorId))
      .toEqual([2, 1, 3, 4, 5, 6])
    expect(inTheOrderOfActions([none, mayRecent, dueOld, noneToo, mayNever, dueNever], 'descending').map((one) => one.competitorId))
      .toEqual([5, 6, 4, 3, 1, 2])
  })

  it('keeps the sort in the address, the next press turning it, and reads nothing it does not know', () => {
    expect(sortInAddress(new URLSearchParams(''))).toBeNull()
    expect(sortInAddress(new URLSearchParams('redosled=nesto'))).toBeNull()
    expect(sortInAddress(addressWithTheNextSort(new URLSearchParams('prikaz=svi')))).toBe('ascending')
    expect(addressWithTheNextSort(new URLSearchParams('prikaz=svi')).get('prikaz')).toBe('svi')
    expect(sortInAddress(addressWithTheNextSort(new URLSearchParams('redosled=akcije')))).toBe('descending')
    expect(sortInAddress(addressWithTheNextSort(new URLSearchParams('redosled=akcije-obrnuto')))).toBe('ascending')
  })
})
