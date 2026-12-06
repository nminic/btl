/**
 * ONE STACK FOR THE DAY OF THIS RUN: built, brought up under a project name of its own, waited for, and
 * seeded through the portal's routes. Its state is written before the seed starts, so a seed that fails
 * still leaves the teardown a name to bring down.
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { theImages } from './images.ts'
import { seed } from './seed.ts'
import { bringDown } from './globalTeardown.ts'
import { E2E, compose, notMeasured, published, stateFile, theDay, type State } from './stack.ts'

/** How long the stack is given to report every service healthy: the backend's start_period is 90 s. */
const THE_STACK_COMES_UP = 300

export default async function globalSetup() {
  const day = theDay()
  const run = process.env.GITHUB_RUN_ID
    ? `${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT ?? '1'}`
    : randomUUID().slice(0, 8)
  const project = `btl-e2e-${run}-${day}`
  const images = theImages()

  mkdirSync(join(E2E, '.state'), { recursive: true })

  const up = compose(project, day, 'up', '--detach', '--wait', '--wait-timeout', String(THE_STACK_COMES_UP))
  const state: State = {
    day,
    project,
    backend: '',
    portal: '',
    mailbox: '',
    images,
    roles: {},
    refused: {},
  }

  writeFileSync(stateFile(day), JSON.stringify(state, null, 2))

  try {
    if (up.code !== 0) {
      throw notMeasured(`the stack of ${day} did not come up (${String(up.code)}): ${up.err.slice(-2000)}`)
    }

    state.backend = published(project, day, 'backend', 8080)
    state.portal = published(project, day, 'frontend', 80)
    state.mailbox = published(project, day, 'mailpit', 8025)

    writeFileSync(stateFile(day), JSON.stringify(state, null, 2))

    const made = await seed({ day, backend: state.backend, mailbox: state.mailbox })

    state.roles = made.roles
    state.refused = made.refused

    console.log(`e2e ${day}: roles made through the routes: ${Object.keys(made.roles).join(', ')}`)

    for (const [role, why] of Object.entries(made.refused)) {
      console.log(`e2e ${day}: the routes refused the role ${role} on this day: ${why}`)
    }

    writeFileSync(stateFile(day), JSON.stringify(state, null, 2))
  } catch (failed) {
    bringDown(state)
    throw failed
  }
}
