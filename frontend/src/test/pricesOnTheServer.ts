import type { PriceChange, PriceMembers, PriceStanding, PriceStandingRow, PriceWritten } from '../data/types'
import sample from './mock/pricing/standing.json'
import { must } from './at'
import { refused, serverThat, type Asked } from './serverAnswers'

/** What was sent, as a record of whatever it carries. */
export function sentIn(init: RequestInit | undefined): Record<string, unknown> {
  const body: unknown = JSON.parse(String(init?.body ?? '{}'))

  return typeof body === 'object' && body !== null ? Object.fromEntries(Object.entries(body)) : {}
}

/**
 * THE PRICE LIST AS THE SERVER KEEPS IT, for the cases of the screen „Cenovnik” (23.12.2026): seven rows, what each would
 * touch, and the changes of each. A save is taken over the row its `seen` names and over no other.
 *
 * <p><b>WHAT IS IN SALE, HOW MANY OWE AND WHAT IS LOCKED IS WRITTEN BY THE CASE</b> and never worked out here from a date: a
 * stub that worked it out would agree with a screen that did the same.
 */

/** A day the second row is in sale on, so what a case is about is never the first of its kind. */
export const THE_DAY = '2026-12-23'

export const members = (owing: number, codePrepared = 0, nothingToTransfer = 0): PriceMembers => ({
  owing,
  codePrepared,
  nothingToTransfer,
})

/** The seven rows, one or more of them another way. */
export const theRows = (how: Record<string, Partial<PriceStandingRow>> = {}): PriceStandingRow[] =>
  sample.rows.map((row) => ({ ...row, ...how[row.key] }))

export const theRow = (key: string, how: Partial<PriceStandingRow> = {}): PriceStandingRow =>
  must(theRows({ [key]: how }).find((one) => one.key === key), key)

export function aChange(key: string, before: Partial<PriceWritten>, after: Partial<PriceWritten>, more: Partial<PriceChange> = {}): PriceChange {
  const { label, eur, rsd } = theRow(key)

  return {
    changedAt: '2027-02-09T23:30:00Z',
    changedBy: 'Mila Petrović',
    before: { key, label, eur, rsd, ...before },
    after: { key, label, eur, rsd, ...after },
    ...more,
  }
}

export type Prices = {
  /** The moment the server counted at, by its own clock. */
  countedAt: string
  /** The whole answer about the list, as it stands. */
  standing: () => PriceStanding
  rows: PriceStandingRow[]
  season: number
  changes: Record<string, PriceChange[]>
  /** What a case wants answered instead, asked first; null lets the server below answer. */
  answering: (path: string, init: RequestInit | undefined) => Response | Promise<Response> | null
  asked: Asked[]
  stop: () => void
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

export function pricesOnTheServer(more: Partial<Prices> = {}): Prices {
  const standing = (): PriceStanding => ({
    countedAt: kept.countedAt,
    seasonOnSale: kept.season,
    nextPeriod: { key: 'late', startsOn: '2027-01-01' },
    rows: kept.rows,
  })
  const kept: Prices = { countedAt: '2026-12-23T11:00:00Z', standing, rows: theRows(), season: 2027, changes: {}, answering: () => null, asked: [], stop: () => undefined, ...more }

  const answer = (path: string, init: RequestInit | undefined): Response | null => {
    if (path === '/api/pricing/standing') {
      return json(kept.standing())
    }

    const found = /^\/api\/pricing\/([a-z]+)(\/changes)?$/.exec(path)

    if (found === null) {
      return null
    }

    const key = must(found[1], 'a row')

    if (found[2] !== undefined) {
      return json(kept.changes[key] ?? [])
    }

    const row = must(kept.rows.find((one) => one.key === key), key)
    const { label, eur, rsd, seen } = sentIn(init)
    const stands = { label: row.label, eur: row.eur, rsd: row.rsd }

    if (JSON.stringify(seen) !== JSON.stringify(stands)) {
      return refused('thePriceListHasMoved', 409)
    }

    const now = { label: String(label), eur: Number(eur), rsd: rsd === null ? null : Number(rsd) }

    kept.rows = kept.rows.map((one) =>
      one.key === key ? { ...one, ...now, lastChange: aChange(key, stands, now, { changedAt: '2026-12-23T12:00:00Z' }) } : one,
    )

    return json({ key, ...now })
  }

  const server = serverThat((path, init) => kept.answering(path, init) ?? answer(path, init))

  kept.asked = server.asked
  kept.stop = server.stop

  return kept
}
