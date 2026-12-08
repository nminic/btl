/**
 * THE TEARDOWN FORGETS THE SESSIONS OF ITS OWN RUN AND DAY, and of no other (PENDING, PR 894, low: the cookies of the
 * test members stayed in `.state/<run>-<day>/` after every local run). Runs in the e2e job, before the suite
 * (`npm run guards`), and needs no stack.
 */
import { strict as assert } from 'node:assert'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { forgetTheSessions } from './globalTeardown.ts'
import { E2E, sessionsFolder, thisRun } from './stack.ts'

test('the folder of the sessions of this run and day is removed, with what is in it, and the folder of another run or day is not', () => {
  const day = '2027-03-15'
  const mine = sessionsFolder(day)
  const otherDay = sessionsFolder('2027-11-22')
  const otherRun = join(E2E, '.state', `${thisRun()}-another-${day}`)
  const kept = process.env.BTL_E2E_KEEP

  delete process.env.BTL_E2E_KEEP

  try {
    for (const folder of [mine, otherDay, otherRun]) {
      mkdirSync(folder, { recursive: true })
      writeFileSync(join(folder, 'member.json'), '{"cookies":[]}')
    }

    forgetTheSessions(day)

    assert.equal(existsSync(mine), false, 'the sessions of this run and day are still on the disk')
    assert.equal(existsSync(join(otherDay, 'member.json')), true, 'the sessions of another day of this run were removed')
    assert.equal(existsSync(join(otherRun, 'member.json')), true, 'the sessions of another run were removed')
  } finally {
    for (const folder of [mine, otherDay, otherRun]) {
      rmSync(folder, { recursive: true, force: true })
    }

    if (kept !== undefined) {
      process.env.BTL_E2E_KEEP = kept
    }
  }
})

test('and where the stack is kept for somebody to look at by hand, so are the sessions', () => {
  const day = '2027-03-15'
  const mine = sessionsFolder(day)
  const kept = process.env.BTL_E2E_KEEP

  process.env.BTL_E2E_KEEP = '1'

  try {
    mkdirSync(mine, { recursive: true })
    forgetTheSessions(day)
    assert.equal(existsSync(mine), true)
  } finally {
    rmSync(mine, { recursive: true, force: true })

    if (kept === undefined) {
      delete process.env.BTL_E2E_KEEP
    } else {
      process.env.BTL_E2E_KEEP = kept
    }
  }
})
