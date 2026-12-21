import {
  BOOK_REASONS,
  type BookReason,
  type RosterBook,
  type RosterBookLine,
  type RosterBrought,
  type RosterReferrals,
} from '../../data/types'
import type { Translate } from '../../i18n/context'
import { money } from '../../i18n/format'

/**
 * WHAT THE TWO WINDOWS OF THE COLUMN „PREPORUKE” READ AND SAY (phase 5b): where they read (`RosterBookApi`, by the
 * competitor and never by the number, since a registration with no number may have both), the answers narrowed by
 * looking at them, and the words of a line of the book.
 */

export function referralsAt(competitorId: number): string {
  return `/api/roster/${competitorId}/referrals`
}

export function bookAt(competitorId: number): string {
  return `/api/roster/${competitorId}/balance`
}

/** The one rate a balance moves between monies at (PDL 26, 27.09.2026: „120 je kurs i tako ostaje do daljnjeg”). */
export const RATE = 120

type Money = 'RSD' | 'EUR'

function isMoney(value: unknown): value is Money {
  return value === 'RSD' || value === 'EUR'
}

function isRecord(value: unknown): value is object {
  return typeof value === 'object' && value !== null
}

function isReason(value: unknown): value is BookReason {
  return BOOK_REASONS.some((one) => one === value)
}

function optional<T>(value: unknown, is: (one: unknown) => one is T): T | undefined | null {
  return value === undefined ? undefined : is(value) ? value : null
}

const isString = (value: unknown): value is string => typeof value === 'string'

const isNumber = (value: unknown): value is number => typeof value === 'number'

function balanceIn(body: unknown): { amount: number; currency: Money } | null {
  if (!isRecord(body)) {
    return null
  }

  const amount: unknown = Reflect.get(body, 'amount')
  const currency: unknown = Reflect.get(body, 'currency')

  return isNumber(amount) && isMoney(currency) ? { amount, currency } : null
}

function broughtIn(body: unknown): RosterBrought | null {
  if (!isRecord(body)) {
    return null
  }

  const competitorId: unknown = Reflect.get(body, 'competitorId')
  const memberNumber = optional(Reflect.get(body, 'memberNumber'), isString)
  const firstName: unknown = Reflect.get(body, 'firstName')
  const lastName: unknown = Reflect.get(body, 'lastName')
  const seasons: unknown = Reflect.get(body, 'seasons')
  const reward = optional(Reflect.get(body, 'reward'), isNumber)
  const rewardCurrency = optional(Reflect.get(body, 'rewardCurrency'), isMoney)

  if (
    !isNumber(competitorId) ||
    memberNumber === null ||
    !isString(firstName) ||
    !isString(lastName) ||
    !Array.isArray(seasons) ||
    !seasons.every(isNumber) ||
    reward === null ||
    rewardCurrency === null
  ) {
    return null
  }

  return {
    competitorId,
    firstName,
    lastName,
    seasons: seasons.filter(isNumber),
    ...(memberNumber === undefined ? {} : { memberNumber }),
    ...(reward === undefined || rewardCurrency === undefined ? {} : { reward: { amount: reward, currency: rewardCurrency } }),
  }
}

/** `GET /api/roster/{competitorId}/referrals`, or null for anything that is not that answer. */
export function referralsIn(body: unknown): RosterReferrals | null {
  if (!isRecord(body)) {
    return null
  }

  const brought: unknown = Reflect.get(body, 'brought')
  const rewardsOfTheDeleted: unknown = Reflect.get(body, 'rewardsOfTheDeleted')
  const balance = balanceIn(Reflect.get(body, 'balance'))

  if (!Array.isArray(brought) || !isNumber(rewardsOfTheDeleted) || balance === null) {
    return null
  }

  const each = brought.map(broughtIn)
  const all = each.filter((one): one is RosterBrought => one !== null)

  return all.length === each.length ? { brought: all, rewardsOfTheDeleted, balance } : null
}

type Named = NonNullable<RosterBookLine['referred']>

function isNamed(body: unknown): body is Named {
  return (
    isRecord(body) &&
    isString(Reflect.get(body, 'firstName')) &&
    isString(Reflect.get(body, 'lastName')) &&
    optional(Reflect.get(body, 'memberNumber'), isString) !== null
  )
}

function lineIn(body: unknown): RosterBookLine | null {
  if (!isRecord(body)) {
    return null
  }

  const on: unknown = Reflect.get(body, 'on')
  const reason: unknown = Reflect.get(body, 'reason')
  const season = optional(Reflect.get(body, 'season'), isNumber)
  const amount: unknown = Reflect.get(body, 'amount')
  const currency: unknown = Reflect.get(body, 'currency')
  const after: unknown = Reflect.get(body, 'after')
  const recordedBy: unknown = Reflect.get(body, 'recordedBy')
  const referred = optional(Reflect.get(body, 'referred'), isNamed)

  if (
    !isString(on) ||
    !isReason(reason) ||
    season === null ||
    !isNumber(amount) ||
    !isMoney(currency) ||
    !isNumber(after) ||
    !isString(recordedBy) ||
    referred === null
  ) {
    return null
  }

  return {
    on,
    reason,
    amount,
    currency,
    after,
    recordedBy,
    ...(season === undefined ? {} : { season }),
    ...(referred === undefined ? {} : { referred }),
  }
}

/** `GET /api/roster/{competitorId}/balance`, or null for anything that is not that answer. */
export function bookIn(body: unknown): RosterBook | null {
  if (!isRecord(body)) {
    return null
  }

  const lines: unknown = Reflect.get(body, 'lines')
  const balance = balanceIn(Reflect.get(body, 'balance'))

  if (!Array.isArray(lines) || balance === null) {
    return null
  }

  const each = lines.map(lineIn)
  const all = each.filter((one): one is RosterBookLine => one !== null)

  return all.length === each.length ? { lines: all, balance } : null
}

/** An amount with its sign, as a line of the book moves the balance: „+600 RSD”, „−1.200 RSD”. */
export function signed(amount: number, currency: string, locale: string): string {
  return `${amount < 0 ? '−' : '+'}${money(Math.abs(amount), locale)} ${currency}`
}

/**
 * WHAT A LINE OF THE BOOK SAYS, by its reason and, where one reason moves both ways, by its sign (the draft of phase 5,
 * „Kako se svaka stavka knjige piše rečima”): a change of country is the whole of one money out and the restated amount
 * into the other, and a reversal gives back what a season took or takes back the surplus it credited.
 */
export function lineSays(line: RosterBookLine, t: Translate): string {
  const season = line.season ?? ''

  switch (line.reason) {
    case 'referral':
      return line.referred === undefined
        ? t('rosterScreen.bookSays.referralOfTheDeleted')
        : t('rosterScreen.bookSays.referral', {
            name: [`${line.referred.firstName} ${line.referred.lastName}`, line.referred.memberNumber]
              .filter(Boolean)
              .join(' · '),
          })
    case 'membership':
      return t('rosterScreen.bookSays.membership', { season })
    case 'overpayment':
      return t('rosterScreen.bookSays.overpayment', { season })
    case 'conversion':
      return line.amount < 0
        ? t('rosterScreen.bookSays.conversionOut', { currency: line.currency })
        : t('rosterScreen.bookSays.conversionIn', { currency: line.currency, rate: RATE })
    case 'reversal':
      return line.amount < 0
        ? t('rosterScreen.bookSays.reversalTaken', { season })
        : t('rosterScreen.bookSays.reversalGiven', { season })
  }
}
