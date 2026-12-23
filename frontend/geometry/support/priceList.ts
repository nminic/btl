import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Answers } from './harness.ts'

/**
 * WHAT THE SCREEN „CENOVNIK” IS MEASURED OVER: the seven rows of the sample with their own names, a row of each state the list
 * can say, and the widest every datum can be (a name of a hundred letters, the ceilings of both amounts, three-figure counts).
 */
const MOCK = fileURLToPath(new URL('../../src/test/mock/', import.meta.url))

function everyAnswer(dir = MOCK, prefix = ''): Record<string, unknown> {
  return Object.fromEntries(
    readdirSync(dir, { withFileTypes: true }).flatMap((entry): [string, unknown][] => {
      const at = join(dir, entry.name)

      if (entry.isDirectory()) {
        return Object.entries(everyAnswer(at, `${prefix}${entry.name}/`))
      }

      return entry.name.endsWith('.json')
        ? [[`/api/${prefix}${entry.name.slice(0, -'.json'.length)}`, JSON.parse(readFileSync(at, 'utf-8'))]]
        : []
    }),
  )
}

type Row = { key: string; label: string; eur: number; rsd: number | null }
type Standing = { rows: Row[] }

const SAMPLE: Standing = JSON.parse(readFileSync(join(MOCK, 'pricing', 'standing.json'), 'utf-8'))
const written = ({ key, label, eur, rsd }: Row) => ({ key, label, eur, rsd })
const MILA = 'Aleksandra Stefanović-Radosavljević'

const change = (row: Row, less: number, changedAt: string, changedBy = 'Nikola Minić') => ({
  changedAt,
  changedBy,
  before: { ...written(row), eur: row.eur - less, rsd: row.rsd === null ? null : row.rsd - less * 120 },
  after: written(row),
})

const with_ = (how: (row: Row) => object): Standing => ({ ...SAMPLE, rows: SAMPLE.rows.map((row) => ({ ...row, ...how(row) })) })

const standing = with_((row) => ({ lastChange: ['regular', 'junior'].includes(row.key) ? change(row, 2, '2026-12-12T10:04:00Z') : null }))
const regular = SAMPLE.rows.find((one) => one.key === 'regular')

if (regular === undefined) {
  throw new Error('the sample has no period on sale to measure')
}

/** Three changes, one of them of the name, by somebody with a long name. */
export const THE_CHANGES = [
  change(regular, 2, '2026-12-12T10:04:00Z'),
  { ...change(regular, 0, '2026-12-05T08:30:00Z', MILA), before: { ...written(regular), label: 'Od prvog do poslednjeg dana decembra, osnovna cena' } },
  change(regular, 5, '2026-11-20T21:15:00Z', MILA),
]

export const THE_PRICES: Answers = {
  ...everyAnswer(),
  '/api/frozen-seasons': [],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
  '/api/pricing/standing': standing,
  '/api/pricing/regular/changes': THE_CHANGES,
  '/api/pricing/early/changes': [],
}

/** The referral while it may be changed. */
export const REFERRAL_OPEN: Answers = {
  ...THE_PRICES,
  '/api/pricing/standing': with_((row) => (row.key === 'referral' ? { locked: false, lockMovesOn: '2027-11-21', alsoMovesSeason: 2027 } : {})),
}

const MANY = { owing: 888, codePrepared: 888, nothingToTransfer: 888 }

export const THE_WIDEST: Answers = {
  ...THE_PRICES,
  '/api/pricing/standing': with_((row) => ({
    label: `${row.label} ${'veoma dug naziv reda cenovnika '.repeat(4)}`.slice(0, 99),
    eur: 1000,
    rsd: row.rsd === null ? null : 200000,
    inSaleNow: true,
    inDinars: MANY,
    inEuro: MANY,
    recorded: 8888,
    lastChange: change({ ...row, eur: 1000, rsd: row.rsd === null ? null : 200000 }, 1, '2026-12-28T10:04:00Z', MILA),
  })),
}
