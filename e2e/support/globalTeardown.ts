/**
 * THE STACK OF THIS RUN, its logs kept and then brought down by its project name and by nothing wider.
 * `BTL_E2E_KEEP=1` leaves it up, for somebody who wants to look at it by hand.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { bringTheJourneyDown } from './journey.ts'
import { bringTheReleaseDown } from './release.ts'
import { E2E, compose, readState, sessionsFolder, stateFile, theDay, type State } from './stack.ts'

export function bringDown(state: State) {
  const logs = compose(state.project, state.day, 'logs', '--no-color', '--timestamps')
  const folder = join(E2E, 'test-results')

  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, `stack-${state.day}.log`), logs.out + logs.err)

  if (process.env.BTL_E2E_KEEP === '1') {
    return
  }

  compose(state.project, state.day, 'down', '--volumes', '--remove-orphans', '--timeout', '10')
}

/** The cookies of the test members of this run and day, which are somebody's session on the stack that is going away. */
export function forgetTheSessions(day: string) {
  if (process.env.BTL_E2E_KEEP === '1') {
    return
  }

  rmSync(sessionsFolder(day), { recursive: true, force: true })
}

export default async function globalTeardown() {
  const day = theDay()

  if (existsSync(stateFile(day))) {
    bringDown(readState(day))
  }

  /* THE JOURNEY'S STACK, which its last case brings down; here too, so a case that failed half way leaves nothing up. */
  bringTheJourneyDown()

  /* AND THE RELEASE STACK OF P6, for the same reason. */
  bringTheReleaseDown()

  forgetTheSessions(day)
}
