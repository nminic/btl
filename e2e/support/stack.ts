/**
 * THE STACK OF ONE DAY: its name, its ports, its images, and the one question every case asks before it
 * measures anything, which is whether the stack is there at all.
 *
 * <p><b>A check that fails throws `NOT MEASURED`</b> and never reaches an assertion, the shape
 * `frontend/geometry/support/harness.ts` has (`notMeasured`): a server that does not answer, a day that is
 * not one of the suite's, a letter that did not arrive. The verdict (`verdict.ts`) counts such a failure as
 * „not measured" and never as a fault the suite caught.
 *
 * <p><b>One project per run and per day</b>, named so (`btl-e2e-<run>-<day>`), and every command names it:
 * the stack is brought down by that name and by nothing wider, so a run never touches another run, another
 * agent's stack, or any project this machine runs for a living.
 */
import type { Facts, Somebody } from './seed.ts'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  THE_DAY_THE_SUITE_IS_READ_AS,
  THE_OTHER_DAY_THE_SUITE_IS_READ_AS,
} from '../../frontend/src/test/theDay.ts'

export const notMeasured = (why: string) => new Error(`NOT MEASURED: ${why}`)

/** The folder of this package, which is where compose and the state of a run live. */
export const E2E = join(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * THE THIRD DAY OF THE E2E SUITE, IN THE MIDDLE OF A SEASON, and a day of this suite only: the vitest suite and the
 * geometry stay on the two days of `frontend/src/test/theDay.ts`. ADL A33, the owner's choice of 07.12.2026, „Treći
 * dan e2e svite, usred sezone, ide odmah, kao poseban PR."
 *
 * <p><b>15 March and not later</b>, because a member of the suite pays on the day of the suite, and a payment
 * booked after 31 March gives no right to rank in its season (PDL, „Sprovođenje „bez prava rangiranja": odgovori
 * od 28.10.2026", `SeasonClock.lastDayAnActivationRanks`): measured on 2027-06-15, his approved run answers
 * `inItsStanding: false` and the table does not name him. On this day a member paid for 2027 is in its table, a run
 * he reports is counted there once it is approved, the warm-up of the top lists is no longer shown, and the league
 * may enter a run too. Winter time in Belgrade until 28 March.
 */
export const THE_THIRD_DAY = '2027-03-15'

/** The days of the suite: the two the vitest suite and the geometry read, and the third one of this suite. */
export const DAYS = [THE_DAY_THE_SUITE_IS_READ_AS, THE_OTHER_DAY_THE_SUITE_IS_READ_AS, THE_THIRD_DAY]

/**
 * The day this run is read as, from `BTL_E2E_DAY`. Anything but one of the suite's days is not a run of this
 * suite: ADL A33, „Ceo e2e se pušta na oba dana suite-a", and the whole suite on the third day as well.
 */
export function theDay(): string {
  const day = process.env.BTL_E2E_DAY ?? ''

  if (!DAYS.includes(day)) {
    throw notMeasured(`BTL_E2E_DAY is "${day}", and the suite is read on ${DAYS.join(', ')} only`)
  }

  return day
}

/** What one run knows about its stack once it is up and seeded, written by `globalSetup.ts`. */
export type State = {
  day: string
  project: string
  /** The backend's own port, for the seed and for signing the roles in. */
  backend: string
  /** nginx from frontend/Dockerfile, which is the portal a reader opens. */
  portal: string
  /** The HTTP side of the mail catcher. */
  mailbox: string
  /** The id of each image as it was built in this run. */
  images: { backend: string; frontend: string }
  /** Each role the routes let the seed make on this day, and the file its session is kept in. */
  roles: Record<string, string>
  /** Each role a route refused on this day, with what the route said: a boundary, never made by SQL. */
  refused: Record<string, string>
  /** What the seed made that a case opens: the members, the event, the league and the team, by the addresses the routes gave them. */
  facts: Facts
  /** The address and name each role was made with, and the password every one of them signs in with: a test value of this run (`seed.ts`). */
  people: Record<string, Somebody>
  password: string
}

/**
 * THE NAME OF THIS RUN, and it is one per run and never one per machine (review of PR 882, NIZAK 2).
 * `E2E_RUN` names it when somebody wants it named; on GitHub it is the run id and its attempt; anywhere else
 * it is made once and kept in `E2E_RUN`, which is what the workers of Playwright inherit from the global
 * setup. Two runs on one machine therefore never write one state file and never share an image tag.
 */
export function thisRun(): string {
  const named = process.env.E2E_RUN

  if (named !== undefined && named !== '') {
    return named
  }

  const made = process.env.GITHUB_RUN_ID
    ? `${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT ?? '1'}`
    : randomUUID().slice(0, 8)

  process.env.E2E_RUN = made

  return made
}

/**
 * THE ONE HOME OF WHAT A RUN WRITES ON THE DISK, AND THE ONE FILE THAT NAMES IT (PENDING, PR 902, medium 2): every file and
 * folder of a run under `.state` is a function of this file, so the writer and the teardown that removes it read one
 * name, and no other source of the suite writes `.state` (`support/oneHome.test.ts` asks the parser of every source).
 */
const THE_STATE = join(E2E, '.state')

/**
 * The folder itself, made before anything is written into it, and THE PATH OF IT IS NOT HANDED OUT (PENDING, PR 909, medium 1: a
 * writer that took the bare path built `join(stateFolder(), …)` by itself and `support/oneHome.test.ts` did not see it, because
 * it asked only for the name `.state`). A path under it is one of the functions below, or it is not written.
 */
export function makeTheStateFolder(): void {
  mkdirSync(THE_STATE, { recursive: true })
}

/** A file or folder of this run under `.state`, named by the run first so that no other run's is ever the one touched. */
const ofThisRun = (name: string) => join(THE_STATE, `${thisRun()}-${name}`)

export const stateFile = (day: string) => ofThisRun(`${day}.json`)

/**
 * THE FOLDER OF THE SESSIONS OF THIS RUN'S TEST MEMBERS on one day (`support/league.ts#aPaidMember`, `support/seed.ts`,
 * `support/fee.ts`, `support/profile.ts` and `moderators.e2e.ts` write one file of cookies into it per member), named by
 * the run and the day so that no other run's is ever the one cleared. Held here once, for the writers and for the
 * teardown that removes it (PENDING, PR 894, low; PR 902, medium 2).
 */
export const sessionsFolder = (day: string) => ofThisRun(day)

/** The override that points the two services at the images this run built on this machine, if it built any. */
export const imagesFile = () => ofThisRun('images.yml')

/** The id of an image this run built on this machine (`support/images.ts`, `support/release.ts`), by its service. */
export const imageIdFile = (service: string) => ofThisRun(`${service}.iid`)

/** Where the journey writes what its teardown needs: the stage it stands at (`support/journey.ts`). */
export const journeyFile = () => ofThisRun('journey.json')

/** The folder of the sessions of the journey's people, of this run. */
export const journeySessions = () => ofThisRun('journey')

/** The copy of the portal with the line more that the second release is built from (`support/release.ts`). */
export const releaseContext = () => ofThisRun('release-context')

/** Where the release stack writes what its teardown needs. */
export const releaseFile = () => ofThisRun('release.json')

/** The override that names the release the frontend is made from and the port it is pinned at. */
export const releaseOverride = () => ofThisRun('release.yml')

/** The folder of the sessions of the release stack's people. */
export const releaseSessions = () => ofThisRun('release')

export function readState(day: string): State {
  const file = stateFile(day)

  if (!existsSync(file)) {
    throw notMeasured(`no stack was brought up for ${day}: ${file} is not there`)
  }

  const read: unknown = JSON.parse(readFileSync(file, 'utf-8'))

  if (!isState(read)) {
    throw notMeasured(`${file} is not the state of a stack`)
  }

  return read
}

function isState(read: unknown): read is State {
  return (
    typeof read === 'object' &&
    read !== null &&
    ['day', 'project', 'backend', 'portal', 'mailbox', 'images', 'roles', 'refused', 'facts', 'people', 'password'].every((key) => key in read)
  )
}

/** `docker compose` over this day's stack and nothing else, and what it said. */
export function compose(project: string, day: string, ...args: string[]) {
  return composeWith(project, join('days', `${day}.yml`), ...args)
}

/**
 * `docker compose` over one project with the moment of its clock given by `moment`, a file beside `compose.e2e.yml`
 * that sets the pinned clock and nothing else: a day of the suite (`days/`) or a stage of the journey (`journey/`).
 */
export function composeWith(project: string, moment: string, ...args: string[]) {
  const ran = spawnSync(
    'docker',
    ['compose', '-p', project, '-f', 'compose.e2e.yml', '-f', moment, ...(existsSync(imagesFile()) ? ['-f', imagesFile()] : []), ...args],
    { cwd: E2E, encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 },
  )

  return { code: ran.status, out: ran.stdout ?? '', err: ran.stderr ?? '', failed: ran.error }
}

/** The address on this machine a service's port inside the project was published at. */
export function published(project: string, day: string, service: string, inside: number): string {
  const asked = compose(project, day, 'port', service, String(inside))
  const at = asked.out.trim().split(/\r?\n/)[0] ?? ''

  if (asked.code !== 0 || !/^127\.0\.0\.1:\d+$/.test(at)) {
    throw notMeasured(`${service}:${inside} of ${project} is published at "${at}" (${asked.err.trim()})`)
  }

  return `http://${at}`
}

/** The id of the image the running container of a service was made from. */
export function imageOfTheContainer(project: string, day: string, service: string): string {
  const container = compose(project, day, 'ps', '-q', service).out.trim()

  if (container === '') {
    throw notMeasured(`${project} has no running ${service}`)
  }

  const inspected = spawnSync('docker', ['inspect', '--format', '{{.Image}}', container], { encoding: 'utf-8' })

  return (inspected.stdout ?? '').trim()
}

/** How long one answer may take before the stack counts as not there. */
const A_STACK_THAT_ANSWERS = 10_000

/**
 * WHETHER THE STACK IS THERE: the backend on its own port and the same route through nginx, each a 200.
 * Every case asks this first, and the case that stops the stack asks that it then throws.
 */
export async function stackIsUp(state: State): Promise<void> {
  const asked: [string, string][] = [
    ['the backend', `${state.backend}/api/competitors`],
    ['nginx in front of it', `${state.portal}/api/competitors`],
  ]

  for (const [who, at] of asked) {
    let status: number

    try {
      status = (await fetch(at, { signal: AbortSignal.timeout(A_STACK_THAT_ANSWERS) })).status
    } catch (unreached) {
      throw notMeasured(`${who} of ${state.project} does not answer at ${at}: ${String(unreached)}`)
    }

    if (status !== 200) {
      throw notMeasured(`${who} of ${state.project} answers ${status} at ${at}`)
    }
  }
}
