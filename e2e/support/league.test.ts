/**
 * THE TABLES OF THE ROADS A RESULT TAKES, AND OF WHETHER IT STANDS, NAME EVERY DAY OF THE SUITE AND NO OTHER, and on no day close both roads:
 * a day on which neither a member nor the league may enter a result is a day on which E3 and E4 cannot be set up,
 * and that has to be decided, not found. Whether each table agrees with the server is held on the stack, by the
 * first case of `results.e2e.ts`. Runs in the e2e job, before the suite (`npm run guards`).
 */
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import {
  A_LAPSED_RUN_IS_WITHHELD_ON,
  A_MEMBER_REPORTS_ON,
  A_RESULT_STANDS_ON,
  THE_CATEGORY_IS_CHOSEN_ON,
  THE_LEAGUE_ENTERS_ON,
  THE_PAIR_LINE_STANDS_ON,
  THE_SLIP_IS_DRAWN_ON,
  dayFrom,
  typed,
} from './league.ts'
import { DAYS } from './stack.ts'

test('every table of the days names every day of the suite and no other', () => {
  assert.deepEqual(Object.keys(A_MEMBER_REPORTS_ON).sort(), [...DAYS].sort())
  assert.deepEqual(Object.keys(THE_LEAGUE_ENTERS_ON).sort(), [...DAYS].sort())
  assert.deepEqual(Object.keys(A_RESULT_STANDS_ON).sort(), [...DAYS].sort())
  assert.deepEqual(Object.keys(THE_CATEGORY_IS_CHOSEN_ON).sort(), [...DAYS].sort())
  assert.deepEqual(Object.keys(THE_SLIP_IS_DRAWN_ON).sort(), [...DAYS].sort())
  assert.deepEqual(Object.keys(THE_PAIR_LINE_STANDS_ON).sort(), [...DAYS].sort())
  assert.deepEqual(Object.keys(A_LAPSED_RUN_IS_WITHHELD_ON).sort(), [...DAYS].sort())
})

test('the pair line stands on one day at least and not on one at least, and a lapsed run is withheld on one day at least and served on one at least, so P4 measures both halves of each', () => {
  assert.ok(DAYS.some((day) => THE_PAIR_LINE_STANDS_ON[day] === true))
  assert.ok(DAYS.some((day) => THE_PAIR_LINE_STANDS_ON[day] === false))
  assert.ok(DAYS.some((day) => A_LAPSED_RUN_IS_WITHHELD_ON[day] === true))
  assert.ok(DAYS.some((day) => A_LAPSED_RUN_IS_WITHHELD_ON[day] === false))
})

test('the slip is drawn on one day of the suite at least and not drawn on one at least, so C1 measures both halves', () => {
  assert.ok(DAYS.some((day) => THE_SLIP_IS_DRAWN_ON[day] === true))
  assert.ok(DAYS.some((day) => THE_SLIP_IS_DRAWN_ON[day] === false))
})

test('the category is open on one day of the suite at least and shut on one at least, so D4 measures both halves', () => {
  assert.ok(DAYS.some((day) => THE_CATEGORY_IS_CHOSEN_ON[day] === true))
  assert.ok(DAYS.some((day) => THE_CATEGORY_IS_CHOSEN_ON[day] === false))
})

test('on every day of the suite one road at least is open', () => {
  for (const day of DAYS) {
    assert.ok(A_MEMBER_REPORTS_ON[day] === true || THE_LEAGUE_ENTERS_ON[day] === true, `${day} closes both roads`)
  }
})

test('a day is counted across the end of a month and of a year, and written as the date fields take it', () => {
  assert.equal(dayFrom('2026-09-30', 1), '2026-10-01')
  assert.equal(dayFrom('2027-01-02', -5), '2026-12-28')
  assert.equal(typed('2027-11-05'), '05/11/2027')
})
