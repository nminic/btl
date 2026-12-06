/**
 * THE FOURTH CASE OF THE STACK: once the stack is stopped, the check every case makes first throws
 * `NOT MEASURED`. Without it a check that waved everything through would leave the suite green over a stack
 * that was never there, which is the one outcome a suite must not have.
 *
 * <p>It runs in a project of its own after the other three (`playwright.config.ts`, `dependencies`),
 * because it stops the stack they measure; the teardown brings it down by name afterwards.
 */
import { expect, test } from '@playwright/test'
import { compose, readState, stackIsUp, theDay } from './support/stack.ts'

const day = theDay()

test('a stack that has been stopped is NOT MEASURED, and never a pass', async () => {
  const state = readState(day)

  /* It was there: otherwise the throw below would say nothing about stopping it. */
  await stackIsUp(state)

  const stopped = compose(state.project, day, 'stop', '--timeout', '10')

  expect(stopped.code, `docker compose stop: ${stopped.err}`).toBe(0)

  await expect(stackIsUp(state)).rejects.toThrow(/^NOT MEASURED: /)
})
