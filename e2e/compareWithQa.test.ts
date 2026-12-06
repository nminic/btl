/**
 * THE E2E STACK IS QA'S SHAPE, AND EVERY WAY IT DIFFERS IS NAMED.
 *
 * <p>Both files are parsed and every setting of every service flattened to its path, so the differences are
 * worked out from the two files and never listed from memory. `NAMED` below is written by hand, and it is
 * held in both directions: a difference with no row fails, and a row that is no longer a difference fails.
 * A setting added to QA tomorrow, or to the e2e stack, therefore asks for a sentence once, here.
 *
 * <p>It runs in the e2e job and nowhere else, because nothing of this package may block a merge while it is
 * advisory (ADL A33, „Prve dve nedelje e2e je savetodavan i broje se lažni padovi, a zatim blokira
 * spajanje"). TypeScript in this package rather than Java in the backend for the same reason: a class under
 * backend/src/test would run in the required backend job.
 *
 * <p>In the same file, because they are about the same files:
 * <ul>
 *   <li>the e2e stack reads no .env: no variable to fill in anywhere in it and no `env_file` (security review
 *       of PR 880, NIZAK 4), so deploy/.env cannot reach it;</li>
 *   <li>each file under days/ is one of the suite's two days and carries the pinned clock and nothing else;</li>
 *   <li>no deployed stack includes or extends the e2e stack (review of PR 880, SREDNJI 1).</li>
 * </ul>
 */
import { strict as assert } from 'node:assert'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { parse } from 'yaml'
import { DAYS, E2E } from './support/stack.ts'

const QA = join(E2E, '..', 'deploy', 'compose.qa.yml')
const STACK = join(E2E, 'compose.e2e.yml')
const DAYS_FOLDER = join(E2E, 'days')

/** Each difference from QA this stack makes on purpose, by the path of the setting or of a whole branch. */
const NAMED: Record<string, string> = {
  '.name': 'QA fixes its project name; every e2e run names its own project (btl-e2e-<run>-<day>), so two runs never share one',
  '.volumes': 'QA keeps its database and pictures in named volumes; an e2e stack keeps nothing past its run',
  'frontend.build': 'built outside compose from frontend/Dockerfile with no build arguments, which is how production builds it; QA passes VITE_DEV_TOOLS=1',
  'frontend.image': 'the image built in this run, whose id the first case asks the container for',
  'frontend.pull_policy': 'never pulled: it is the image built in this run or nothing',
  'frontend.container_name': 'a fixed name would let only one e2e project run on a machine',
  'frontend.restart': 'a stack that falls over is a failure of the run, not something to restart behind its back',
  'frontend.ports': 'published on a port the system picks (127.0.0.1::80), never a fixed one',
  'frontend.networks': 'the alias QA gives nginx is for the edge proxy, which an e2e stack does not have',
  'frontend.depends_on': 'nginx resolves backend:8080 when it starts, so in a stack started at once it waits for the backend',
  'postgres.environment.POSTGRES_DB': 'a database of the run, named for it',
  'postgres.environment.POSTGRES_USER': 'a database of the run, named for it',
  'postgres.environment.POSTGRES_PASSWORD': 'a throwaway database published on no port, with no secret to keep',
  'postgres.container_name': 'a fixed name would let only one e2e project run on a machine',
  'postgres.restart': 'a stack that falls over is a failure of the run, not something to restart behind its back',
  'postgres.volumes': 'an e2e database lives as long as its run',
  'postgres.healthcheck.test': 'the same check, over the database of the run',
  'backend.build': 'built outside compose from backend/Dockerfile as it is, and its id written down',
  'backend.image': 'the image built in this run, whose id the first case asks the container for',
  'backend.pull_policy': 'never pulled: it is the image built in this run or nothing',
  'backend.container_name': 'a fixed name would let only one e2e project run on a machine',
  'backend.restart': 'a stack that falls over is a failure of the run, not something to restart behind its back',
  'backend.volumes': 'pictures of a run are thrown away with it',
  'backend.ports': 'the seed and the sign-in of each role go straight to the backend, past nginx limits per client, on a port the system picks',
  'backend.environment.SPRING_DATASOURCE_URL': 'the database of the run',
  'backend.environment.SPRING_DATASOURCE_USERNAME': 'the database of the run',
  'backend.environment.SPRING_DATASOURCE_PASSWORD': 'the database of the run',
  'backend.environment.SPRING_MAIL_HOST': 'the mail catcher of the stack, never the relay that delivers',
  'backend.environment.SPRING_MAIL_PORT': 'the mail catcher of the stack, never the relay that delivers',
  'backend.environment.SPRING_MAIL_USERNAME': 'the mail catcher asks for nobody',
  'backend.environment.SPRING_MAIL_PASSWORD': 'the mail catcher asks for nobody',
  'backend.environment.SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH': 'the mail catcher asks for nobody',
  'backend.environment.SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE': 'the mail catcher speaks plain SMTP inside the project network',
  'backend.environment.SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_REQUIRED': 'the mail catcher speaks plain SMTP inside the project network',
  'backend.environment.BTL_PORTAL_ADDRESS': 'outside the league domain, where the server refuses a pinned clock (ADL, 06.12.2026)',
  'backend.environment.BTL_SUPERADMIN_EMAIL': 'the superadmin of the run, on the suite own domain, read from no .env',
  'backend.environment.BTL_TRANSLATOR_KEY': 'no outside service from a run',
  'backend.environment.BTL_TRANSLATOR_REGION': 'no outside service from a run',
  'backend.environment.BTL_ATTEMPTS_REGISTRATIONS_PER_HOUR': 'the seed registers every account of the run from one network, and five an hour would refuse the sixth',
  'mailpit': 'the mail catcher the letters of a run go to; QA sends through the real relay',
}

/** A setting at its path, every leaf of the file: `service.key.key`, and `.key` for the file itself. */
function flattened(file: string): Map<string, string> {
  const read: unknown = parse(readFileSync(file, 'utf-8'))
  const leaves = new Map<string, string>()
  const walk = (at: string, value: unknown) => {
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      for (const [key, inner] of Object.entries(value)) {
        walk(at === '' ? key : `${at}.${key}`, inner)
      }

      return
    }

    leaves.set(at, JSON.stringify(typeof value === 'number' || typeof value === 'boolean' ? String(value) : value))
  }

  if (typeof read === 'object' && read !== null) {
    for (const [key, value] of Object.entries(read)) {
      if (key === 'services' && typeof value === 'object' && value !== null) {
        for (const [service, settings] of Object.entries(value)) {
          walk(service, settings)
        }
      } else {
        walk(`.${key}`, value)
      }
    }
  }

  return leaves
}

const coveredBy = (path: string, row: string) => path === row || path.startsWith(`${row}.`)

/** Every path at which the two files do not say the same thing. */
export function differences(qa: Map<string, string>, stack: Map<string, string>): string[] {
  return [...new Set([...qa.keys(), ...stack.keys()])].filter((path) => qa.get(path) !== stack.get(path)).sort()
}

test('the e2e stack differs from QA exactly where NAMED says, in both directions', () => {
  const found = differences(flattened(QA), flattened(STACK))

  /* The floor: the comparison reached both files and the services of both. */
  assert.ok(flattened(QA).size > 30, 'compose.qa.yml read as fewer than thirty settings')
  assert.ok(flattened(STACK).size > 30, 'compose.e2e.yml read as fewer than thirty settings')

  const unnamed = found.filter((path) => !Object.keys(NAMED).some((row) => coveredBy(path, row)))
  const stale = Object.keys(NAMED).filter((row) => !found.some((path) => coveredBy(path, row)))

  assert.deepEqual(unnamed, [], `differences from QA no row of NAMED names: ${unnamed.join(', ')}`)
  assert.deepEqual(stale, [], `rows of NAMED that are no longer a difference from QA: ${stale.join(', ')}`)
})

/** The stack and every file of a day, as text. */
const e2eFiles = () => [STACK, ...readdirSync(DAYS_FOLDER).map((name) => join(DAYS_FOLDER, name))]

test('the e2e stack reads no .env: nothing to fill in, and no env_file', () => {
  for (const file of e2eFiles()) {
    const text = readFileSync(file, 'utf-8')

    assert.ok(!text.includes('${'), `${file} has a variable for docker compose to fill in, so an .env file can reach it`)
    assert.ok(!/^\s*env_file\s*:/m.test(text), `${file} names an env_file`)
    assert.ok(!/^\s*(extends|include)\s*:/m.test(text), `${file} pulls another compose file in`)
  }
})

test('each day of the stack is one of the suite days, and carries the pinned clock at noon in Belgrade and nothing else', () => {
  const files = readdirSync(DAYS_FOLDER).sort()

  assert.deepEqual(files, DAYS.map((day) => `${day}.yml`).sort(), 'days/ is not one file for each day of frontend/src/test/theDay.ts')

  for (const day of DAYS) {
    const read: unknown = parse(readFileSync(join(DAYS_FOLDER, `${day}.yml`), 'utf-8'))
    const flat = flattened(join(DAYS_FOLDER, `${day}.yml`))

    assert.deepEqual([...flat.keys()], ['backend.environment.BTL_CLOCK_PINNED'], `days/${day}.yml sets more than the pinned clock`)
    assert.ok(typeof read === 'object' && read !== null)

    const pinned = JSON.parse(flat.get('backend.environment.BTL_CLOCK_PINNED') ?? '""')
    const at = new Date(pinned)
    const inBelgrade = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Belgrade',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(at)
    const part = (type: string) => inBelgrade.find((one) => one.type === type)?.value

    assert.match(pinned, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/, `days/${day}.yml pins no moment with its offset`)
    assert.equal(`${part('year')}-${part('month')}-${part('day')}`, day, `days/${day}.yml pins another day`)
    assert.equal(part('hour'), '12', `days/${day}.yml pins a moment that is not noon in Belgrade`)
  }
})

test('no stack this repository deploys pulls the e2e stack in', () => {
  const deploy = join(E2E, '..', 'deploy')
  const stacks = readdirSync(deploy).filter((name) => /^compose\..*\.yml$/.test(name))

  assert.ok(stacks.length >= 2, 'deploy/ holds fewer than the two stacks this repository deploys')

  for (const name of stacks) {
    const flat = flattened(join(deploy, name))
    const pulling = [...flat.keys()].filter((path) => /(^|\.)(extends|include)(\.|$)/.test(path))

    assert.deepEqual(pulling, [], `deploy/${name} includes or extends another compose file`)
    assert.ok(![...flat.values()].some((value) => value.includes('e2e')), `deploy/${name} names the e2e stack`)
  }
})
