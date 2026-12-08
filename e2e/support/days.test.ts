/**
 * THE JOB OF CI RUNS THE SUITE ON EVERY DAY OF IT AND ON NO OTHER. The matrix of the e2e job in
 * `.github/workflows/verify.yml` is a list written by hand, and until the third day it had no floor: a day added to
 * `DAYS` and not to the matrix would have every guard green and never be run. The floor is `DAYS`, read by the same
 * parser of YAML the other guards use, so the matrix is asked as GitHub reads it and not as a text. Runs in the e2e
 * job, before the suite (`npm run guards`).
 */
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { parse } from 'yaml'
import { DAYS, E2E } from './stack.ts'

/** What a matrix entry names as its day, or nothing: an entry of `include` or `exclude` is a combination of keys. */
function dayOf(entry: unknown): string | undefined {
  const day: unknown = typeof entry === 'object' && entry !== null && 'day' in entry ? entry.day : undefined

  return typeof day === 'string' ? day : undefined
}

/**
 * The days the e2e job RUNS, as GitHub reads its matrix and not as the list of `day` alone (PENDING, PR 895, low:
 * `include: - day: '2027-06-15'` adds a fourth day and `exclude: - day: '2027-03-15'` takes the third away, and a
 * guard that read only `matrix.day` passed both). The list first, then every `exclude` that names a day of it
 * takes that day out, and every `include` that names a day puts it in (an `include` is applied after the
 * `exclude` and may bring back one it removed). `undefined` where the job has no matrix of days.
 */
export function theDaysOfTheMatrix(workflow: string): string[] | undefined {
  const read: unknown = parse(workflow)
  const jobs: unknown = typeof read === 'object' && read !== null && 'jobs' in read ? read.jobs : undefined
  const e2e: unknown = typeof jobs === 'object' && jobs !== null && 'e2e' in jobs ? jobs.e2e : undefined
  const strategy: unknown = typeof e2e === 'object' && e2e !== null && 'strategy' in e2e ? e2e.strategy : undefined
  const matrix: unknown = typeof strategy === 'object' && strategy !== null && 'matrix' in strategy ? strategy.matrix : undefined

  if (typeof matrix !== 'object' || matrix === null || !('day' in matrix) || !Array.isArray(matrix.day)) {
    return undefined
  }

  const listed = matrix.day.filter((one): one is string => typeof one === 'string')
  const excluded: unknown = 'exclude' in matrix ? matrix.exclude : undefined
  const included: unknown = 'include' in matrix ? matrix.include : undefined
  const removed = new Set(Array.isArray(excluded) ? excluded.map(dayOf) : [])
  const added = Array.isArray(included) ? included.map(dayOf) : []

  return [...new Set([...listed.filter((one) => !removed.has(one)), ...added.filter((one): one is string => one !== undefined)])]
}

const WORKFLOW = join(E2E, '..', '.github', 'workflows', 'verify.yml')

test('the e2e job of CI runs on every day of the suite and on no other', () => {
  const days = theDaysOfTheMatrix(readFileSync(WORKFLOW, 'utf-8'))

  assert.ok(days !== undefined, 'the e2e job of verify.yml names no matrix of days')
  assert.deepEqual([...days].sort(), [...DAYS].sort())
})

test('and the question measures: a matrix without a day, or with another one, is told apart', () => {
  const asIs = readFileSync(WORKFLOW, 'utf-8')
  const line = `day: [${DAYS.map((day) => `'${day}'`).join(', ')}]`

  assert.ok(asIs.includes(line), `verify.yml no longer holds the line this question changes: ${line}`)
  assert.notDeepEqual(theDaysOfTheMatrix(asIs.replace(line, `day: [${DAYS.slice(0, -1).map((day) => `'${day}'`).join(', ')}]`)), DAYS)
  assert.notDeepEqual(theDaysOfTheMatrix(asIs.replace(line, `day: [${[...DAYS, '2027-06-15'].map((day) => `'${day}'`).join(', ')}]`)), DAYS)
})

test('and a day brought in by `include` or taken out by `exclude` is a day the job runs, or does not', () => {
  const asIs = readFileSync(WORKFLOW, 'utf-8')
  const line = `day: [${DAYS.map((day) => `'${day}'`).join(', ')}]`
  const third = DAYS[DAYS.length - 1]

  assert.ok(third !== undefined, 'the suite has no days')
  assert.deepEqual(theDaysOfTheMatrix(asIs.replace(line, `${line}
        include:
          - day: '2027-06-15'`))?.sort(), [...DAYS, '2027-06-15'].sort())
  assert.deepEqual(theDaysOfTheMatrix(asIs.replace(line, `${line}
        exclude:
          - day: '${third}'`))?.sort(), DAYS.filter((day) => day !== third).sort())
})
