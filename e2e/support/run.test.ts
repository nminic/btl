/**
 * TWO RUNS ON ONE MACHINE SHARE NOTHING THAT IS WRITTEN OR TAGGED (review of PR 882, NIZAK 2).
 *
 * <p>The state of a run, the file that names its images for compose and the tag of each image all carry the
 * run's name, so a second local run cannot overwrite the first one's state or move the image it is about to
 * start. On CI nothing changes: the run is GitHub's run id and attempt, one machine to a day.
 *
 * <p>Runs in the e2e job, before the suite (`npm run guards`).
 */
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { imagesFile, stateFile, thisRun } from './stack.ts'

const KEPT = { run: process.env.E2E_RUN, id: process.env.GITHUB_RUN_ID, attempt: process.env.GITHUB_RUN_ATTEMPT }

function restore() {
  for (const [name, value] of [
    ['E2E_RUN', KEPT.run],
    ['GITHUB_RUN_ID', KEPT.id],
    ['GITHUB_RUN_ATTEMPT', KEPT.attempt],
  ] as const) {
    if (value === undefined) {
      delete process.env[name]
    } else {
      process.env[name] = value
    }
  }
}

test('two runs name different state files and different image files, for the same day', () => {
  try {
    process.env.E2E_RUN = 'first'
    const first = [stateFile('2026-09-30'), imagesFile()]

    process.env.E2E_RUN = 'second'
    const second = [stateFile('2026-09-30'), imagesFile()]

    assert.notEqual(first[0], second[0])
    assert.notEqual(first[1], second[1])
    assert.ok(first[0]?.includes('first') && second[0]?.includes('second'))
  } finally {
    restore()
  }
})

test('a run that nobody named is named once and keeps its name, which is what the workers inherit', () => {
  try {
    delete process.env.E2E_RUN
    delete process.env.GITHUB_RUN_ID

    const made = thisRun()

    assert.match(made, /^[0-9a-f]{8}$/)
    assert.equal(thisRun(), made)
    assert.equal(process.env.E2E_RUN, made)
  } finally {
    restore()
  }
})

test('on GitHub the run is its id and attempt, as the project name has always been', () => {
  try {
    delete process.env.E2E_RUN
    process.env.GITHUB_RUN_ID = '123'
    process.env.GITHUB_RUN_ATTEMPT = '2'

    assert.equal(thisRun(), '123-2')
  } finally {
    restore()
  }
})
