/**
 * THE SMOKE OF QA, ASKED OF THE STACK OF EVERY RUN (ADL A39, phase 4 of the end-to-end plan, step P2): `deploy/dim-qa.sh`
 * is the script the server runs after a deploy, and a script nobody runs until a deploy is a script that rots. This case
 * runs it, unchanged, over the nginx of this run's stack, and holds its three answers as the script itself defines them:
 *
 * <ul>
 *   <li><b>0</b>, every check was asked and every answer was right: the case passes;</li>
 *   <li><b>1</b>, an answer came and it was wrong: a fault the suite caught, and the script's own words are the message;</li>
 *   <li><b>2</b>, no verdict could be reached: `NOT MEASURED`, never a pass and never a fault of the portal.</li>
 * </ul>
 *
 * <p>It reads nothing of the stack but its address, and it is pointed at it by the two settings the script has for
 * measuring itself (`DIM_ADRESA`, `DIM_CHECKOUT`), the checkout being the one the images of this run were built from.
 * It sends only GET requests, so it changes nothing the other cases measure.
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { E2E, notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'

const day = theDay()

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

const THE_CHECKOUT = join(E2E, '..')
const THE_SCRIPT = join(THE_CHECKOUT, 'deploy', 'dim-qa.sh')

/** The script has 20 seconds for each of its requests and about twenty requests; an answer that never comes is not a verdict. */
const THE_SCRIPT_MAY_TAKE = 90_000

/** What the script said, the last of it, which is where it names what failed. */
const lastOf = (said: string) => said.trim().split(/\r?\n/).slice(-12).join('\n')

test('the smoke of QA passes over the stack of this run, and a run that reaches no verdict is NOT MEASURED', () => {
  const written = readFileSync(THE_SCRIPT, 'utf-8')
  /* A checkout made on Windows may hold the script with carriage returns, which `sh` reads as part of every word. The server's
     checkout is made on Linux and runs the file as it is; here the same bytes without the returns are run from a copy. */
  const copy = mkdtempSync(join(tmpdir(), 'edim-'))

  try {
    const script = written.includes('\r') ? join(copy, 'dim-qa.sh') : THE_SCRIPT

    if (script !== THE_SCRIPT) {
      writeFileSync(script, written.replace(/\r/g, ''))
    }

    const ran = spawnSync('sh', [script], {
      cwd: join(THE_CHECKOUT, 'deploy'),
      encoding: 'utf-8',
      timeout: THE_SCRIPT_MAY_TAKE,
      env: { ...process.env, DIM_ADRESA: state.portal, DIM_CHECKOUT: THE_CHECKOUT },
    })

    if (ran.error !== undefined || ran.status === null) {
      throw notMeasured(`dim-qa.sh did not end with an exit code (${String(ran.error ?? ran.signal)})`)
    }

    const said = `${lastOf(ran.stdout)}\n${lastOf(ran.stderr)}`

    if (ran.status === 2) {
      throw notMeasured(`dim-qa.sh reached no verdict over ${state.portal}: ${lastOf(ran.stderr)}`)
    }

    expect(ran.status, `dim-qa.sh over ${state.portal}:\n${said}`).toBe(0)
    expect(ran.stdout, 'dim-qa.sh ended 0 without saying that every check passed').toContain('SVE PROVERE PROSLE')
  } finally {
    rmSync(copy, { recursive: true, force: true })
  }
})
