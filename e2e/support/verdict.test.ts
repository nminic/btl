/**
 * THE VERDICT, OVER RECORDED REPORTS OF REAL RUNS OF THIS SUITE, ONE FOR EACH VERDICT IT CAN GIVE.
 *
 * <p>btl/CLAUDE.md, 20b: „parser ispisa se pusti nad zatečenim ZELENIM I CRVENIM logom pre serije", and
 * each state must give a verdict of its own. The reports under `verdict-fixtures/` are Playwright's JSON
 * reports of runs of this suite on this stack, cut down to the fields the verdict reads and with no path of
 * the machine they ran on: a green run, a run whose filter matched one case of the four `--list` names, a
 * filter that matched none, a run under a mutation that broke an assertion, a run whose stack check failed
 * before every case, and a run with one case skipped.
 *
 * <p>Runs in the e2e job, before the suite (`npm run guards`).
 */
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { E2E } from './stack.ts'
import { verdictOf, type Verdict } from './verdict.ts'

const fixture = (name: string): unknown => JSON.parse(readFileSync(join(E2E, 'support', 'verdict-fixtures', `${name}.json`), 'utf-8'))

const LIST = fixture('list')

const EACH: [string, Verdict][] = [
  ['measured', 'measured'],
  ['count-mismatch', 'count mismatch'],
  ['nothing-ran', 'nothing ran'],
  ['failed', 'failed'],
  ['not-measured', 'not measured'],
  ['skipped', 'skipped'],
]

for (const [name, verdict] of EACH) {
  test(`the recorded run "${name}" is read as ${verdict}`, () => {
    assert.equal(verdictOf(fixture(name), LIST, name === 'measured' || name === 'count-mismatch' ? 0 : 1).verdict, verdict)
  })
}

test('the six recorded runs give six different verdicts, so no two states read alike', () => {
  const read = EACH.map(([name]) => verdictOf(fixture(name), LIST, 0).verdict)

  assert.equal(new Set(read).size, EACH.length, `the verdicts were ${read.join(', ')}`)
})

test('--list names the four cases of the stack, so a count of four passed is all of them', () => {
  assert.equal(verdictOf(fixture('measured'), LIST, 0).listed, 4)
})

test('a run in which every case passed and Playwright still ended with 1 is not measured green', () => {
  assert.equal(verdictOf(fixture('measured'), LIST, 1).verdict, 'failed')
})

test('a report that cannot be read is nothing that ran', () => {
  assert.equal(verdictOf(null, LIST, 0).verdict, 'nothing ran')
})
