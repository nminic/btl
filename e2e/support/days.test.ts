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

/** The days the matrix of the e2e job names, as the parsed workflow holds them. */
export function theDaysOfTheMatrix(workflow: string): unknown {
  const read: unknown = parse(workflow)
  const jobs: unknown = typeof read === 'object' && read !== null && 'jobs' in read ? read.jobs : undefined
  const e2e: unknown = typeof jobs === 'object' && jobs !== null && 'e2e' in jobs ? jobs.e2e : undefined
  const strategy: unknown = typeof e2e === 'object' && e2e !== null && 'strategy' in e2e ? e2e.strategy : undefined
  const matrix: unknown = typeof strategy === 'object' && strategy !== null && 'matrix' in strategy ? strategy.matrix : undefined

  return typeof matrix === 'object' && matrix !== null && 'day' in matrix ? matrix.day : undefined
}

const WORKFLOW = join(E2E, '..', '.github', 'workflows', 'verify.yml')

test('the e2e job of CI runs on every day of the suite and on no other', () => {
  const days = theDaysOfTheMatrix(readFileSync(WORKFLOW, 'utf-8'))

  assert.ok(Array.isArray(days), `the e2e job of verify.yml names no matrix of days: ${JSON.stringify(days)}`)
  assert.deepEqual([...days].sort(), [...DAYS].sort())
})

test('and the question measures: a matrix without a day, or with another one, is told apart', () => {
  const asIs = readFileSync(WORKFLOW, 'utf-8')
  const line = `day: [${DAYS.map((day) => `'${day}'`).join(', ')}]`

  assert.ok(asIs.includes(line), `verify.yml no longer holds the line this question changes: ${line}`)
  assert.notDeepEqual(theDaysOfTheMatrix(asIs.replace(line, `day: [${DAYS.slice(0, -1).map((day) => `'${day}'`).join(', ')}]`)), DAYS)
  assert.notDeepEqual(theDaysOfTheMatrix(asIs.replace(line, `day: [${[...DAYS, '2027-06-15'].map((day) => `'${day}'`).join(', ')}]`)), DAYS)
})
