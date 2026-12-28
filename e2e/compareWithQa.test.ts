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
 *   <li>each file under days/ is one of the suite's days (`DAYS` in support/stack.ts) and carries the pinned clock and nothing else;</li>
 *   <li>each file under journey/ is one stage of the journey (`STAGES` in support/journey.ts), carries its moment and
 *       nothing else, and the stages only move forward;</li>
 *   <li>no deployed stack includes or extends the e2e stack (review of PR 880, SREDNJI 1).</li>
 * </ul>
 */
import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { parse } from 'yaml'
import { STAGES, theFileOf } from './support/journey.ts'
import { DAYS, E2E } from './support/stack.ts'

const QA = join(E2E, '..', 'deploy', 'compose.qa.yml')
const STACK = join(E2E, 'compose.e2e.yml')
const DAYS_FOLDER = join(E2E, 'days')
const JOURNEY_FOLDER = join(E2E, 'journey')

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
  'backend.environment.BTL_VISITS_COUNTING': 'off in every run; QA reads its switch from .env, and an e2e stack reads no .env',
  'backend.environment.BTL_PORTAL_ADDRESS': 'outside the league domain, where the server refuses a pinned clock (ADL, 06.12.2026)',
  'backend.environment.BTL_SUPERADMIN_EMAIL': 'the superadmin of the run, on the suite own domain, read from no .env',
  'backend.environment.BTL_TRANSLATOR_KEY': 'no outside service from a run',
  'backend.environment.BTL_MAPS_OVERPASS': 'no outside service from a run, so a course is drawn there with no ground under it',
  'backend.environment.BTL_TRANSLATOR_REGION': 'no outside service from a run',
  'backend.environment.BTL_CALENDAR_SECRET': 'a run makes no calendar, and a server without the secret comes up',
  'backend.environment.BTL_GOOGLE_CLIENT_ID': 'no outside service from a run, and a server without the three comes up',
  'backend.environment.BTL_GOOGLE_CLIENT_SECRET': 'no outside service from a run, and a server without the three comes up',
  'backend.environment.BTL_GOOGLE_TOKEN_KEY': 'no outside service from a run, and a server without the three comes up',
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

/**
 * What the PARSED stack says that it must not say, asked of the parsed document and never of its text
 * (review of PR 882, SREDNJI 2 and 3). One list of reasons, each of them a property of the stack:
 * <ul>
 *   <li>nothing for docker compose to fill in: a `$` that is not `$$` anywhere in a string, an `environment`
 *       key with no value (compose then takes it from the shell or from .env), no `env_file`, no
 *       `extends`, no `include`;</li>
 *   <li>no mount of a path of the machine: the stack reaches no file that is not its own, through a volume of a
 *       service or through a named volume that is given driver options (a `bind` of a `device`, review of PR 883,
 *       NIZAK 3) or is not its own (`external`);</li>
 *   <li>every published port is `127.0.0.1::<container port>`, which the system picks, never a fixed one;</li>
 *   <li>no `container_name` and no `restart`, in any service, so a service added tomorrow is held too.</li>
 * </ul>
 */
export function problemsOf(read: unknown): string[] {
  const problems: string[] = []
  const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
  const walkStrings = (at: string, value: unknown) => {
    if (typeof value === 'string') {
      if (value.replaceAll('$$', '').includes('$')) {
        problems.push(`${at} has a variable for docker compose to fill in: ${value}`)
      }
    } else if (Array.isArray(value)) {
      value.forEach((inner, index) => walkStrings(`${at}[${index}]`, inner))
    } else if (isObject(value)) {
      for (const [key, inner] of Object.entries(value)) {
        walkStrings(`${at}.${key}`, inner)
      }
    }
  }

  walkStrings('', read)

  if (!isObject(read)) {
    return [...problems, 'the file is not a mapping']
  }

  for (const key of ['include', 'extends', 'env_file']) {
    if (key in read) {
      problems.push(`the file has a top level ${key}`)
    }
  }

  /* A NAMED VOLUME IS NOT A HOST PATH BY ITS NAME, and is one by its options: `driver_opts` with `o: bind` and a `device` is
     a mount of a path of the machine that no service's own `volumes` line shows. The stack has no named volume that
     needs options, so any is refused, and one that is `external` is a volume that is not the stack's own. */
  for (const [name, volume] of Object.entries(isObject(read.volumes) ? read.volumes : {})) {
    if (isObject(volume) && 'driver_opts' in volume) {
      problems.push(`the volume ${name} is given driver options, which can bind a path of the machine: ${JSON.stringify(volume.driver_opts)}`)
    }

    if (isObject(volume) && 'external' in volume) {
      problems.push(`the volume ${name} is external, so it is not the stack's own`)
    }
  }

  const services = isObject(read.services) ? read.services : {}

  for (const [name, service] of Object.entries(services)) {
    if (!isObject(service)) {
      problems.push(`${name} is not a mapping`)
      continue
    }

    for (const key of ['env_file', 'extends', 'include', 'container_name', 'restart']) {
      if (key in service) {
        problems.push(`${name} sets ${key}`)
      }
    }

    const environment = service.environment

    if (Array.isArray(environment)) {
      for (const entry of environment) {
        if (typeof entry !== 'string' || !entry.includes('=')) {
          problems.push(`${name} names an environment key with no value: ${String(entry)}`)
        }
      }
    } else if (isObject(environment)) {
      for (const [key, value] of Object.entries(environment)) {
        if (value === null || value === undefined) {
          problems.push(`${name}.environment.${key} has no value, so compose takes it from the shell or from .env`)
        }
      }
    }

    for (const port of Array.isArray(service.ports) ? service.ports : []) {
      if (typeof port !== 'string' || !/^127\.0\.0\.1::\d+$/.test(port)) {
        problems.push(`${name} publishes a port that is not 127.0.0.1::<port>: ${JSON.stringify(port)}`)
      }
    }

    for (const volume of Array.isArray(service.volumes) ? service.volumes : []) {
      const source = typeof volume === 'string' ? (volume.split(':')[0] ?? '') : isObject(volume) && volume.type === 'bind' ? '/' : ''

      if (/^([./~]|[A-Za-z]:)/.test(source)) {
        problems.push(`${name} mounts a path of the machine: ${JSON.stringify(volume)}`)
      }
    }
  }

  return problems
}

/** The stack, every file of a day and every stage of the journey. */
const e2eFiles = () => [
  STACK,
  ...readdirSync(DAYS_FOLDER).map((name) => join(DAYS_FOLDER, name)),
  ...readdirSync(JOURNEY_FOLDER).map((name) => join(JOURNEY_FOLDER, name)),
]

test('the e2e stack says nothing that an .env, a fixed port, a name, a restart or a mount of the machine could answer', () => {
  for (const file of e2eFiles()) {
    assert.deepEqual(problemsOf(parse(readFileSync(file, 'utf-8'))), [], `${file}`)
  }
})

/** Each of these changes the stack as a text, and the stack changed so must be refused by the parsed document. */
const MUTATED: [string, string, string][] = [
  ['a fixed port of the backend', '- "127.0.0.1::8080"', '- "8080:8080"'],
  ['a fixed port of the mail catcher', '- "127.0.0.1::8025"', '- "8025:8025"'],
  ['a port on every interface', '- "127.0.0.1::80"', '- "::80"'],
  ['a container_name', '  postgres:\n    image: postgres:18\n', '  postgres:\n    image: postgres:18\n    container_name: btl-postgres\n'],
  ['restart: always', '  postgres:\n    image: postgres:18\n', '  postgres:\n    image: postgres:18\n    restart: always\n'],
  ['a $VAR', 'BTL_PORTAL_ADDRESS: https://btl-e2e.test', 'BTL_PORTAL_ADDRESS: $ADDRESS'],
  ['a ${VAR}', 'BTL_PORTAL_ADDRESS: https://btl-e2e.test', 'BTL_PORTAL_ADDRESS: ${ADDRESS:-x}'],
  ['a bare key of the environment', 'BTL_TRANSLATOR_KEY: ""', 'BTL_TRANSLATOR_KEY:'],
  ['a mount of deploy/', '  frontend:\n    image: btl-e2e-frontend:local\n', '  frontend:\n    image: btl-e2e-frontend:local\n    volumes:\n      - ../deploy:/deploy:ro\n'],
  ['an env_file', '  frontend:\n    image: btl-e2e-frontend:local\n', '  frontend:\n    image: btl-e2e-frontend:local\n    env_file: .env\n'],
  ['an include', 'services:\n  postgres:', 'include:\n  - ../deploy/compose.qa.yml\nservices:\n  postgres:'],
  ['an extends', '  frontend:\n    image: btl-e2e-frontend:local\n', '  frontend:\n    image: btl-e2e-frontend:local\n    extends:\n      file: ../deploy/compose.qa.yml\n      service: frontend\n'],
]

for (const [what, from, to] of MUTATED) {
  test(`${what} in the e2e stack is refused`, () => {
    const text = readFileSync(STACK, 'utf-8').replaceAll('\r\n', '\n')

    assert.ok(text.includes(from), `the stack no longer contains the text this mutation changes: ${from}`)
    assert.deepEqual(problemsOf(parse(text)), [], 'the stack as it is must be clean for the mutation to mean anything')
    assert.notDeepEqual(problemsOf(parse(text.replace(from, to))), [])
  })
}

test('a key of the environment named with no value in the list form is refused', () => {
  assert.notDeepEqual(problemsOf({ services: { a: { environment: ['BTL_ANY'] } } }), [])
  assert.deepEqual(problemsOf({ services: { a: { environment: ['BTL_ANY=1'] } } }), [])
})

test('a named volume bound to a path of the machine, or not the stack\'s own, is refused, and a plain one is not', () => {
  const bound = { type: 'none', o: 'bind', device: '/opt/btl/deploy' }

  assert.notDeepEqual(problemsOf({ services: {}, volumes: { deploy: { driver: 'local', driver_opts: bound } } }), [])
  assert.notDeepEqual(problemsOf({ services: {}, volumes: { deploy: { external: true } } }), [])
  assert.deepEqual(problemsOf({ services: {}, volumes: { data: {} } }), [])
  assert.deepEqual(problemsOf({ services: {}, volumes: { data: null } }), [])
})

test('$$ is the way to write a dollar sign that compose does not fill in', () => {
  assert.deepEqual(problemsOf({ services: { a: { environment: { X: 'a$$b' } } } }), [])
})

/**
 * Whether a value in an `.env` beside `text` reaches `docker compose config`, asked of docker compose and
 * not of the text: every name the file mentions (an environment key, a `$NAME`) is given a canary in an
 * `.env` next to it, and the question is whether a canary comes back.
 */
export function envReaches(...texts: string[]): boolean {
  const names = new Set<string>()

  for (const text of texts) {
    for (const match of text.matchAll(/\$\{?([A-Za-z_]\w*)/g)) {
      names.add(match[1] ?? '')
    }

    for (const match of text.matchAll(/^\s+([A-Z][A-Z0-9_]*):/gm)) {
      names.add(match[1] ?? '')
    }
  }

  const folder = mkdtempSync(join(tmpdir(), 'btl-e2e-env-'))

  try {
    const files = texts.map((_, at) => `compose${at}.yml`)

    texts.forEach((text, at) => writeFileSync(join(folder, files[at] ?? ''), text))
    writeFileSync(join(folder, '.env'), [...names].map((name) => `${name}=CANARY_${name}`).join('\n'))

    const config = spawnSync('docker', ['compose', ...files.flatMap((file) => ['-f', file]), 'config'], { cwd: folder, encoding: 'utf-8' })

    if (config.status !== 0) {
      throw new Error(`docker compose config did not run: ${config.stderr}`)
    }

    return config.stdout.includes('CANARY_')
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

const dockerCompose = spawnSync('docker', ['compose', 'version'], { encoding: 'utf-8' }).status === 0

test('docker compose, asked with an .env that holds a value for every name the stack mentions, takes none of them', { skip: !dockerCompose && 'docker compose is not here: NOT MEASURED' }, () => {
  const stack = readFileSync(STACK, 'utf-8')

  assert.equal(envReaches(stack), false, 'the stack takes a value from an .env')

  for (const name of readdirSync(DAYS_FOLDER)) {
    assert.equal(envReaches(stack, readFileSync(join(DAYS_FOLDER, name), 'utf-8')), false, `${name} takes a value from an .env`)
  }
})

test('and the question measures: a $VAR, and a bare key, are filled in from that .env', { skip: !dockerCompose && 'docker compose is not here: NOT MEASURED' }, () => {
  assert.equal(envReaches('services:\n  a:\n    image: x\n    environment:\n      A: $VALUE_OF_A\n'), true)
  assert.equal(envReaches('services:\n  a:\n    image: x\n    environment:\n      BARE_KEY:\n'), true)
  assert.equal(envReaches('services:\n  a:\n    image: x\n    environment:\n      A: fixed\n'), false)
})

test('each day of the stack is one of the suite days, and carries the pinned clock at noon in Belgrade and nothing else', () => {
  const files = readdirSync(DAYS_FOLDER).sort()

  assert.deepEqual(files, DAYS.map((day) => `${day}.yml`).sort(), 'days/ is not one file for each day of the suite (DAYS in support/stack.ts)')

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

test('each stage of the journey pins its own moment and nothing else, and every stage is later than the one before it', () => {
  /* LATER AND NEVER EARLIER, because the journey's database is one: V18 holds the moments of a row against each other
     (`expires_at > created_at`), and a server brought up before a session it reads was opened reads a row from the future. */
  assert.deepEqual(readdirSync(JOURNEY_FOLDER).sort(), STAGES.map((stage) => theFileOf(stage).slice('journey/'.length)).sort(), 'journey/ is not one file for each stage (STAGES in support/journey.ts)')

  let before = Number.NEGATIVE_INFINITY

  for (const stage of STAGES) {
    const flat = flattened(join(E2E, theFileOf(stage)))

    assert.deepEqual([...flat.keys()], ['backend.environment.BTL_CLOCK_PINNED'], `${theFileOf(stage)} sets more than the pinned clock`)
    assert.equal(JSON.parse(flat.get('backend.environment.BTL_CLOCK_PINNED') ?? '""'), stage, `${theFileOf(stage)} pins another moment than its stage`)
    assert.match(stage, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/, `${stage} is no moment with its offset`)
    assert.ok(new Date(stage).getTime() > before, `${stage} is not later than the stage before it`)
    before = new Date(stage).getTime()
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

test('a day that takes a value from an .env is caught as well', { skip: !dockerCompose && 'docker compose is not here: NOT MEASURED' }, () => {
  assert.equal(envReaches('services:\n  a:\n    image: x\n', 'services:\n  a:\n    environment:\n      BTL_CLOCK_PINNED:\n'), true)
})
