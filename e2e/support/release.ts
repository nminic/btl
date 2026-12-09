/**
 * P6: TWO RELEASES OF THE PORTAL, AND A STACK WHOSE FRONTEND IS REPLACED UNDER AN OPEN TAB (predlog e2e, phase 3: „portal
 * se gradi dvaput, sa različitim delovima, a kartica otvorena nad prvim izdanjem mora da preživi prelazak na ekran posle
 * podizanja drugog.").
 *
 * <p><b>The second release is the first with one line more</b>: the source of `frontend/` as it is, copied, and one
 * statement put at the end of `src/main.tsx` that writes the release on the page (`data-e2e-release`). The line changes the
 * piece the portal is loaded with, and every screen's piece names that one in its imports, so the screens' pieces change
 * their names too: the way a deploy replaces what an open tab still names. Nothing of the portal's code is changed in the
 * repository; the copy is made by this file, under `.state`, and on CI by the e2e job, which builds it beside the other two
 * images and hands its id over as `frontendNext`. The coordinator chose this over a build with `VITE_DEV_TOOLS=1` on
 * 09.12.2026, from the proposal's „portal se gradi dvaput, sa različitim delovima" (his reasoning, not the owner's words).
 *
 * <p><b>Why a stack of its own</b>: the frontend of the run's stack is what every other project reads, and replacing it
 * under them is replacing their portal. The stack here is the day's (`compose.e2e.yml` and `days/<day>.yml`), under a
 * project of the run (`btl-e2e-<run>-release`), with an override written under `.state` that names the release the
 * frontend is made from.
 *
 * <p><b>Why the port of nginx is pinned for the life of the stack</b>: a container made again gets a new port when the
 * system picks one, and a tab is bound to the origin it was opened at, so a new port is a new site and not a new release
 * under the same tab. The number is still the system's: it is asked for a free port when the stack comes up, and the
 * stack keeps it until it is brought down (coordinator, 09.12.2026). A port taken in the moment between is a stack that
 * does not come up, which is NOT MEASURED, never a pass.
 *
 * <p><b>What is NOT MEASURED about the deploy itself</b>, because it is the stack and not the portal: the frontend that
 * answers is made from the image of the release asked for, it answers at the same origin, and the page it serves names
 * another piece to start from than the one the first release served.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, appendFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { aConfirmedMember, SUPERADMIN, thePasswordOfThisProcess } from './seed.ts'
import { E2E, imagesFile, notMeasured, thisRun, type State } from './stack.ts'
import type { Images } from './images.ts'

/** The two releases: the one the run built, and the one with the line more. */
export type Release = 'one' | 'two'

/** What the line more writes on the page, and so what a tab of the second release says of itself. */
export const THE_SECOND_RELEASE = 'two'

/** The statement put at the end of `src/main.tsx` in the copy, and nowhere else. */
const THE_LINE = `\n/* e2e P6: the second release (e2e/support/release.ts). */\ndocument.documentElement.dataset.e2eRelease = '${THE_SECOND_RELEASE}'\n`

/** What of `frontend/` is not copied: what a build makes, and what the machine installed. */
const NOT_COPIED = new Set(['node_modules', 'dist', 'coverage', 'test-results', 'playwright-report'])

/** The copy of `frontend/` with the line more, made at `into` (a folder this file clears first). */
export function theSecondReleaseAt(into: string): string {
  const from = join(E2E, '..', 'frontend')

  rmSync(into, { recursive: true, force: true })
  mkdirSync(into, { recursive: true })
  cpSync(from, into, {
    recursive: true,
    filter: (source) => {
      const relative = source.slice(from.length).replaceAll('\\', '/').split('/').filter((part) => part !== '')

      return relative.length === 0 || !NOT_COPIED.has(relative[0] ?? '')
    },
  })

  const main = join(into, 'src', 'main.tsx')

  if (!existsSync(main)) {
    throw notMeasured(`the copy of frontend/ has no src/main.tsx at ${main}`)
  }

  appendFileSync(main, THE_LINE)

  return into
}

const AN_IMAGE_ID = /^sha256:[0-9a-f]{64}$/

/**
 * THE ID OF THE SECOND RELEASE'S IMAGE: the job's, by `frontendNext` in the file `BTL_E2E_IMAGES` names, and on a machine
 * built here from the copy. A job that hands no such id built no second release, and P6 is then NOT MEASURED.
 */
export function theSecondReleasesImage(): string {
  const given = process.env.BTL_E2E_IMAGES

  if (given !== undefined && given !== '') {
    const read: unknown = JSON.parse(readFileSync(given, 'utf-8'))
    const next: unknown = typeof read === 'object' && read !== null && 'frontendNext' in read ? read.frontendNext : undefined

    if (typeof next !== 'string' || !AN_IMAGE_ID.test(next)) {
      throw notMeasured(`${given} names no image of the second release (frontendNext)`)
    }

    return next
  }

  const context = theSecondReleaseAt(join(E2E, '.state', `${thisRun()}-release-context`))
  const iid = join(E2E, '.state', `${thisRun()}-frontend-next.iid`)
  const ran = spawnSync('docker', ['build', '--tag', `btl-e2e-frontend-next:${thisRun()}`, '--iidfile', iid, context], { stdio: 'inherit' })

  if (ran.status !== 0) {
    throw notMeasured(`docker build of the second release ended with ${String(ran.status)}`)
  }

  const id = readFileSync(iid, 'utf-8').trim()

  if (!AN_IMAGE_ID.test(id)) {
    throw notMeasured(`docker build of the second release wrote an id that is not one: ${id}`)
  }

  return id
}

/** The project of the release stack of this run. */
export const theReleasesProject = () => `btl-e2e-${thisRun()}-release`

/** Where the release stack writes what its teardown needs. */
const theReleasesFile = () => join(E2E, '.state', `${thisRun()}-release.json`)

/** The override that names the release the frontend is made from and the port it is pinned at. */
const theReleasesOverride = () => join(E2E, '.state', `${thisRun()}-release.yml`)

/** The folder of the sessions of the release stack's people. */
const theReleasesSessions = () => join(E2E, '.state', `${thisRun()}-release`)

/** The tag a release is given for the stack, by the id of its image. */
const theTagOf = (release: Release) => `btl-e2e-release:${thisRun()}-${release}`

function releaseCompose(day: string, ...args: string[]) {
  const ran = spawnSync(
    'docker',
    [
      'compose',
      '-p',
      theReleasesProject(),
      '-f',
      'compose.e2e.yml',
      '-f',
      join('days', `${day}.yml`),
      ...(existsSync(imagesFile()) ? ['-f', imagesFile()] : []),
      '-f',
      theReleasesOverride(),
      ...args,
    ],
    { cwd: E2E, encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 },
  )

  return { code: ran.status, out: ran.stdout ?? '', err: ran.stderr ?? '' }
}

/** A port of this machine nobody holds this moment, as the system picks it. */
async function aFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()

    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const at = server.address()

      server.close(() => (typeof at === 'object' && at !== null ? resolve(at.port) : reject(new Error('no port'))))
    })
  })
}

async function answers(at: string): Promise<number> {
  try {
    return (await fetch(at, { signal: AbortSignal.timeout(10_000) })).status
  } catch {
    return 0
  }
}

/** The pieces a page of the portal names in its head: the module it starts from, as nginx serves the page. */
export async function theEntryServedAt(portal: string): Promise<string> {
  const page = await (await fetch(`${portal}/sr`, { signal: AbortSignal.timeout(30_000) })).text()
  const entry = /<script type="module"[^>]*src="([^"]+)"/.exec(page)?.[1]

  if (entry === undefined) {
    throw notMeasured(`the page served at ${portal}/sr names no module to start from`)
  }

  return entry
}

/** The release stack of this run: its state for the helpers of a case, and the release its frontend is made from. */
export class ReleaseStack {
  readonly project = theReleasesProject()

  state: State

  private readonly ids: Record<Release, string>

  private port = 0

  private current: Release = 'one'

  private constructor(day: string, images: Images, two: string) {
    this.ids = { one: images.frontend, two }
    this.state = {
      day,
      project: this.project,
      backend: '',
      portal: '',
      mailbox: '',
      images,
      roles: {},
      refused: {},
      facts: {},
      people: {},
      password: thePasswordOfThisProcess(),
    }
  }

  /** The release the frontend is made from now. */
  get release(): Release {
    return this.current
  }

  private writeTheOverride(release: Release) {
    writeFileSync(
      theReleasesOverride(),
      `services:\n  frontend:\n    image: ${theTagOf(release)}\n    ports: !override\n      - "127.0.0.1:${String(this.port)}:80"\n`,
    )
    writeFileSync(theReleasesFile(), JSON.stringify({ project: this.project, day: this.state.day, release }))
  }

  /** The stack brought up on the day of the run with the first release, a superadmin and a member signed in. */
  static async begin(day: string, images: Images): Promise<ReleaseStack> {
    const two = theSecondReleasesImage()

    if (two === images.frontend) {
      throw notMeasured('the second release is the same image as the first')
    }

    const stack = new ReleaseStack(day, images, two)

    mkdirSync(theReleasesSessions(), { recursive: true })

    for (const release of ['one', 'two'] as const) {
      const tagged = spawnSync('docker', ['tag', stack.ids[release], theTagOf(release)], { encoding: 'utf-8' })

      if (tagged.status !== 0) {
        throw notMeasured(`the image of release ${release} could not be tagged: ${tagged.stderr}`)
      }
    }

    stack.port = await aFreePort()
    stack.writeTheOverride('one')

    const up = releaseCompose(day, 'up', '--detach', '--wait', '--wait-timeout', '300')

    if (up.code !== 0) {
      throw notMeasured(`the release stack did not come up on port ${String(stack.port)} (${String(up.code)}): ${up.err.slice(-2000)}`)
    }

    stack.state.backend = stack.published('backend', 8080)
    stack.state.mailbox = stack.published('mailpit', 8025)
    stack.state.portal = `http://127.0.0.1:${String(stack.port)}`
    await stack.arrived('one')

    const where = { day, backend: stack.state.backend, mailbox: stack.state.mailbox }

    await aConfirmedMember(where, 'Superadmin', SUPERADMIN)

    const { person, email } = await aConfirmedMember(where, 'Izdanje')
    const session = join(theReleasesSessions(), 'member.json')

    person.keepTheSessionIn(session)
    stack.state.roles.member = session
    stack.state.people.member = { email, name: 'E2eIzdanje Etoetović' }

    return stack
  }

  /**
   * THE FRONTEND MADE AGAIN FROM A RELEASE, with the backend and the database left as they are and the port as it was:
   * what `docker compose up -d frontend` does on the server, over the same origin.
   */
  async deploy(release: Release): Promise<void> {
    this.writeTheOverride(release)

    const up = releaseCompose(this.state.day, 'up', '--detach', '--wait', '--wait-timeout', '120', 'frontend')

    if (up.code !== 0) {
      throw notMeasured(`the frontend of release ${release} did not come up (${String(up.code)}): ${up.err.slice(-2000)}`)
    }

    await this.arrived(release)
  }

  /** The frontend asked whether it is the release asked for, at the pinned origin, and whether it answers. */
  private async arrived(release: Release): Promise<void> {
    const container = releaseCompose(this.state.day, 'ps', '-q', 'frontend').out.trim()
    const image = (spawnSync('docker', ['inspect', '--format', '{{.Image}}', container], { encoding: 'utf-8' }).stdout ?? '').trim()

    if (container === '' || image !== this.ids[release]) {
      throw notMeasured(`the frontend of the release stack is made from ${image || 'nothing'}, not from release ${release} (${this.ids[release]})`)
    }

    if (this.published('frontend', 80) !== this.state.portal) {
      throw notMeasured(`the frontend of release ${release} answers at another origin than ${this.state.portal}`)
    }

    for (let tries = 0; tries < 30; tries += 1) {
      if ((await answers(`${this.state.portal}/api/competitors`)) === 200 && (await answers(`${this.state.portal}/sr`)) === 200) {
        this.current = release

        return
      }

      await new Promise((resolve) => setTimeout(resolve, 1_000))
    }

    throw notMeasured(`the frontend of release ${release} does not answer at ${this.state.portal}`)
  }

  private published(service: string, inside: number): string {
    const asked = releaseCompose(this.state.day, 'port', service, String(inside))
    const at = asked.out.trim().split(/\r?\n/)[0] ?? ''

    if (asked.code !== 0 || !/^127\.0\.0\.1:\d+$/.test(at)) {
      throw notMeasured(`${service}:${inside} of the release stack is published at "${at}" (${asked.err.trim()})`)
    }

    return `http://${at}`
  }

  /** The stack brought down by its name, its log kept. */
  end(): void {
    bringTheReleaseDown()
  }
}

/**
 * THE RELEASE STACK BROUGHT DOWN BY ITS NAME, if this run has one, and the tags it was given taken off: called after the
 * last case of P6 and by the global teardown, so a case that failed half way does not leave it up.
 */
export function bringTheReleaseDown(): void {
  const file = theReleasesFile()

  if (!existsSync(file)) {
    return
  }

  const read: unknown = JSON.parse(readFileSync(file, 'utf-8'))
  const day = typeof read === 'object' && read !== null && 'day' in read && typeof read.day === 'string' ? read.day : ''
  const logs = releaseCompose(day, 'logs', '--no-color', '--timestamps')
  const folder = join(E2E, 'test-results')

  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'stack-release.log'), logs.out + logs.err)

  if (process.env.BTL_E2E_KEEP === '1') {
    return
  }

  releaseCompose(day, 'down', '--volumes', '--remove-orphans', '--timeout', '10')

  for (const release of ['one', 'two'] as const) {
    spawnSync('docker', ['rmi', theTagOf(release)], { encoding: 'utf-8' })
  }

  rmSync(file, { force: true })
  rmSync(theReleasesOverride(), { force: true })
  rmSync(theReleasesSessions(), { recursive: true, force: true })
  rmSync(join(E2E, '.state', `${thisRun()}-release-context`), { recursive: true, force: true })
}

/* `node support/release.ts <folder>`: the copy with the line more, for the e2e job to build beside the other two. */
if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const into = process.argv[2]

  if (into === undefined) {
    throw new Error('usage: node support/release.ts <folder>')
  }

  console.log(`the second release's source: ${theSecondReleaseAt(into)}`)
}
