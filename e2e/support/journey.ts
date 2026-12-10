/**
 * THE JOURNEY: ONE STACK OF ITS OWN WHOSE SERVER IS RESTARTED AT LATER AND LATER MOMENTS OVER THE SAME DATABASE
 * (predlog e2e: „Tokovi kojima treba treći dan (P7, C4, R8, T6) dižu server ponovo na izabran dan nad istom bazom.
 * Dizanje je izmereno na 7,3 s, pa je „putovanje kroz vreme” restart, a ne nova ruta.”).
 *
 * <p><b>Why a restart and nothing less.</b> The server's clock is made once, when the process starts
 * (`WhatTimeItIs`, `Clock.offset` worked out when the bean is made), so a second moment is a second process. The
 * freeze of a season runs the moment the process starts as well (`ASeasonFreezes`, `initialDelay = 0`; PDL, owner,
 * 05.11.2026, „Potvrđeno: posao zamrzavanja proba odmah pri dizanju servera"), so a server brought up after 16:00 on
 * 1 January freezes the season behind it by itself, which is what P7 and T6 read.
 *
 * <p><b>Why a stack of its own and not the run's.</b> The stages are moments of the league's calendar (the eve and
 * the first day of the yearly window, the morning and the afternoon of 1 January) and not the day of the run, and the
 * clock may only move forward over one database: V18 holds the moments of one row against each other
 * (`expires_at > created_at`), and a session opened in 2028 read by a server in 2027 is a row from the future. The
 * run's stack stays on its day for every other project, and the journey is the same on every machine of the matrix
 * (coordinator, 08.12.2026, from ADL A33 „Ceo e2e se pušta na oba dana suite-a").
 *
 * <p><b>What is measured, and is NOT MEASURED when it fails, about the restart itself</b>, because it is the stack
 * and not the portal: the database container is the very one of the first stage at every stage; the server says, in
 * the log of the container that answers, that it read the moment of the stage; the containers are the images built in
 * this run; and nginx in front reaches the new backend.
 *
 * <p>The project is named by the run (`btl-e2e-<run>-journey`), it is brought down by that name and by nothing wider,
 * and the global teardown brings it down too if a case left it up.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { aFreshAddress, linksIn, theLetterTo } from './mailbox.ts'
import { Person } from './portal.ts'
import { aConfirmedMember, signIn, SUPERADMIN, thePasswordOfThisProcess, type Registering } from './seed.ts'
import { E2E, composeWith, journeyFile, journeySessions, notMeasured, thisRun, type State } from './stack.ts'
import type { Images } from './images.ts'
import type { Member } from './league.ts'

/**
 * THE STAGES, IN THE ORDER THEY ARE TRAVELLED, each a file under `journey/` that pins the clock and nothing else
 * (`compareWithQa.test.ts` holds both, and that every moment is later than the one before it).
 *
 * <ul>
 *   <li><b>15.03.2027</b>, the middle of the first season: members pay 2027 with the right to rank (the third day of
 *       the suite, for the reason `THE_THIRD_DAY` gives), and pairs are made, for 2028 (`transfersTakeEffect`).</li>
 *   <li><b>20.11.2027 and 21.11.2027</b>, the eve and the first day of the yearly window: PDL „Ciklus od 21. novembra
 *       (10.11.2026)”, „Sve što se otvaralo 11.11. pomera se na 21.11.: prodaja naredne sezone, [...] i „stara sezona
 *       se ne dira”." (C4).</li>
 *   <li><b>1.1.2028 at 09:00, 10:30 and 15:00</b>, either side of the end of the reports of 2027 at 10:00 (PDL P9,
 *       19.10.2026, „Član prijavljuje samo rezultate aktuelne sezone"), the half hour after it so that an end moved later
 *       than 10:00 is seen (PENDING, PR 903: with the end at 14:00 every case of 09:00 and 15:00 passed), and before the
 *       freeze (R8, P7, T6).</li>
 *   <li><b>1.1.2028 at 16:30</b>, after the freeze of 2027 and the beginning of 2028, the first season that drops
 *       anybody (PDL 05.11.2026, „Ispadanje iz timova i parova prvi put radi 1.1.2028.").</li>
 * </ul>
 */
export const STAGES = [
  '2027-03-15T12:00:00+01:00',
  '2027-11-20T12:00:00+01:00',
  '2027-11-21T12:00:00+01:00',
  '2028-01-01T09:00:00+01:00',
  '2028-01-01T10:30:00+01:00',
  '2028-01-01T15:00:00+01:00',
  '2028-01-01T16:30:00+01:00',
] as const

export type Stage = (typeof STAGES)[number]

/** The file of a stage, relative to `e2e/`: `journey/2028-01-01T1630.yml`. */
export const theFileOf = (stage: string) => join('journey', `${stage.slice(0, 10)}T${stage.slice(11, 13)}${stage.slice(14, 16)}.yml`)

/** The project of the journey of this run. */
export const theJourneysProject = () => `btl-e2e-${thisRun()}-journey`

/** Where the journey writes what its teardown needs, and the sessions of its people (`stack.ts`, the one home of `.state`). */
const theJourneysFile = journeyFile
const theJourneysSessions = journeySessions

const AN_ANSWER = 10_000

async function answers(at: string): Promise<number> {
  try {
    return (await fetch(at, { signal: AbortSignal.timeout(AN_ANSWER) })).status
  } catch {
    return 0
  }
}

/** One person of the journey: made once, signed in again at every stage (a session lives thirty days). */
export type Traveller = { firstName: string; name: string; email: string; memberNumber: string; gender: 'M' | 'F' }

/** The stack of the journey, at one stage. */
export class Journey {
  readonly project = theJourneysProject()

  private at = -1

  private database = ''

  state: State

  private constructor(images: Images) {
    this.state = {
      day: '',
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

  /** The stage the stack stands at. */
  get stage(): Stage {
    const stage = STAGES[this.at]

    if (stage === undefined) {
      throw notMeasured('the journey has not begun')
    }

    return stage
  }

  private compose(...args: string[]) {
    return composeWith(this.project, theFileOf(this.stage), ...args)
  }

  /** The journey's stack brought up at its first stage, with a superadmin and a moderator who holds `queue:results`. */
  static async begin(images: Images): Promise<Journey> {
    const journey = new Journey(images)

    mkdirSync(theJourneysSessions(), { recursive: true })
    journey.at = 0
    writeFileSync(theJourneysFile(), JSON.stringify({ project: journey.project, stage: journey.stage }))

    const up = journey.compose('up', '--detach', '--wait', '--wait-timeout', '300')

    if (up.code !== 0) {
      throw notMeasured(`the journey's stack did not come up at ${journey.stage} (${String(up.code)}): ${up.err.slice(-2000)}`)
    }

    journey.database = journey.containerOf('postgres')
    await journey.arrived()

    const where = journey.where()
    const { person: admin } = await aConfirmedMember(where, 'Superadmin', SUPERADMIN)

    journey.keep('superadmin', admin)

    const email = aFreshAddress('journey-moderator')
    const invited = await admin.send('POST', '/api/moderators', { firstName: 'E2e', lastName: 'Putnik', email })

    made('inviting the moderator of the journey', invited)

    const [link] = linksIn(await theLetterTo(where.mailbox, email))
    const token = link === undefined ? null : new URL(link).searchParams.get('token')

    if (token === null || token === '') {
      throw notMeasured(`the invitation to ${email} carries no token`)
    }

    const password = thePasswordOfThisProcess()

    made('setting the moderator his password', await new Person(where.backend).send('POST', '/api/password-reset', { token, password, passwordRepeat: password }))

    const read: unknown = invited.json()
    const id: unknown = typeof read === 'object' && read !== null && 'id' in read ? read.id : null

    made('giving the moderator queue:results', await admin.send('PUT', `/api/moderators/${String(id)}`, { rights: ['queue:results'] }))

    journey.state.people.moderator = { email, name: 'E2e Putnik' }
    journey.state.people.superadmin = { email: SUPERADMIN, name: 'E2eSuperadmin Etoetović' }
    await journey.signTheRolesIn()

    return journey
  }

  /**
   * THE SERVER RESTARTED AT A LATER STAGE: the backend is made again from the same image with the clock of the stage,
   * nginx is restarted so that it resolves the new backend, the database is left as it is, and the roles sign in again.
   */
  async moveTo(stage: Stage): Promise<void> {
    const next = STAGES.indexOf(stage)

    if (next <= this.at) {
      throw notMeasured(`the journey stands at ${this.stage} and cannot go to ${stage}: it only moves forward`)
    }

    this.at = next
    writeFileSync(theJourneysFile(), JSON.stringify({ project: this.project, stage: this.stage }))

    const up = this.compose('up', '--detach', '--wait', '--wait-timeout', '300', 'backend')

    if (up.code !== 0) {
      throw notMeasured(`the backend of the journey did not come up at ${stage} (${String(up.code)}): ${up.err.slice(-2000)}`)
    }

    /* nginx resolves backend:8080 when it starts (compose.e2e.yml), and the backend is a new container. */
    const restarted = this.compose('restart', 'frontend')

    if (restarted.code !== 0) {
      throw notMeasured(`nginx of the journey did not restart at ${stage}: ${restarted.err.slice(-500)}`)
    }

    await this.arrived()
    await this.signTheRolesIn()
  }

  /** The published ports read again, the stack asked whether it is the one it should be, and whether it answers. */
  private async arrived(): Promise<void> {
    this.state.day = this.stage.slice(0, 10)
    this.state.backend = this.published('backend', 8080)
    this.state.portal = this.published('frontend', 80)
    this.state.mailbox = this.published('mailpit', 8025)

    const database = this.containerOf('postgres')

    if (this.database !== '' && database !== this.database) {
      throw notMeasured(`the database of the journey is another container at ${this.stage} (${database}, not ${this.database})`)
    }

    for (const [service, image] of [
      ['backend', this.state.images.backend],
      ['frontend', this.state.images.frontend],
    ] as const) {
      const inspected = spawnSync('docker', ['inspect', '--format', '{{.Image}}', this.containerOf(service)], { encoding: 'utf-8' })

      if ((inspected.stdout ?? '').trim() !== image) {
        throw notMeasured(`the ${service} of the journey was made from another image than this run built`)
      }
    }

    const pinned = /the clock of this server is PINNED: it read (\S+) when it started/.exec(this.theServersLog())
    const expected = new Date(this.stage).toISOString().replace('.000Z', 'Z')

    if (pinned?.[1] !== expected) {
      throw notMeasured(`the backend of the journey says it read ${String(pinned?.[1])} when it started, not ${expected}`)
    }

    for (let tries = 0; tries < 30; tries += 1) {
      if ((await answers(`${this.state.backend}/api/competitors`)) === 200 && (await answers(`${this.state.portal}/api/competitors`)) === 200) {
        return
      }

      await new Promise((resolve) => setTimeout(resolve, 1_000))
    }

    throw notMeasured(`the journey's stack at ${this.stage} does not answer 200 on the backend and through nginx`)
  }

  private containerOf(service: string): string {
    const id = this.compose('ps', '-q', service).out.trim()

    if (id === '') {
      throw notMeasured(`the journey has no running ${service} at ${this.stage}`)
    }

    return id
  }

  private published(service: string, inside: number): string {
    const asked = this.compose('port', service, String(inside))
    const at = asked.out.trim().split(/\r?\n/)[0] ?? ''

    if (asked.code !== 0 || !/^127\.0\.0\.1:\d+$/.test(at)) {
      throw notMeasured(`${service}:${inside} of the journey is published at "${at}" (${asked.err.trim()})`)
    }

    return `http://${at}`
  }

  /** What the backend that answers now has written to its log: the container is new at every stage, so this is its own. */
  theServersLog(): string {
    const logs = this.compose('logs', '--no-color', 'backend')

    return logs.out + logs.err
  }

  /** Where a person of the journey is registered, as the seed's helpers take it. */
  where() {
    return { day: this.state.day, backend: this.state.backend, mailbox: this.state.mailbox }
  }

  private keep(role: string, person: Person) {
    const file = join(theJourneysSessions(), `${role}.json`)

    person.keepTheSessionIn(file)
    this.state.roles[role] = file
  }

  private async signTheRolesIn(): Promise<void> {
    for (const role of ['superadmin', 'moderator']) {
      const email = this.state.people[role]?.email

      if (email === undefined) {
        throw notMeasured(`the journey has no ${role}`)
      }

      const person = new Person(this.state.backend)

      made(`signing the ${role} of the journey in at ${this.stage}`, await signIn(person, email))
      this.keep(role, person)
    }
  }

  /** A person of the journey signed in at this stage: his session for a browser, and he himself for the routes. */
  async signedIn(who: Traveller): Promise<Member> {
    const person = new Person(this.state.backend)

    made(`signing ${who.name} in at ${this.stage}`, await signIn(person, who.email))

    const session = join(theJourneysSessions(), `${who.firstName}.json`)

    person.keepTheSessionIn(session)

    return { name: who.name, memberNumber: who.memberNumber, session, person }
  }

  /** A confirmed account of the journey, with no number yet. */
  async aConfirmed(tag: string, registering: Registering = {}): Promise<{ person: Person; email: string; firstName: string; name: string }> {
    const { person, email } = await aConfirmedMember(this.where(), tag, undefined, registering)

    return { person, email, firstName: `E2e${tag}`, name: `E2e${tag} Etoetović` }
  }

  /** The journey's stack, its log kept and then brought down by its name. */
  end(): void {
    bringTheJourneyDown()
  }
}

function made(what: string, answer: { status: number; text: string }) {
  if (answer.status < 200 || answer.status > 299) {
    throw notMeasured(`${what} answered ${answer.status}: ${answer.text.slice(0, 300)}`)
  }
}

/**
 * THE JOURNEY'S STACK BROUGHT DOWN BY ITS NAME, if this run has one: called after its last case and by the global
 * teardown, so a case that failed half way does not leave it up. Its log is kept beside the run's.
 */
export function bringTheJourneyDown(): void {
  const file = theJourneysFile()

  if (!existsSync(file)) {
    return
  }

  const read: unknown = JSON.parse(readFileSync(file, 'utf-8'))
  const stage = typeof read === 'object' && read !== null && 'stage' in read && typeof read.stage === 'string' ? read.stage : STAGES[0]
  const logs = composeWith(theJourneysProject(), theFileOf(stage), 'logs', '--no-color', '--timestamps')
  const folder = join(E2E, 'test-results')

  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'stack-journey.log'), logs.out + logs.err)

  if (process.env.BTL_E2E_KEEP === '1') {
    return
  }

  composeWith(theJourneysProject(), theFileOf(stage), 'down', '--volumes', '--remove-orphans', '--timeout', '10')
  rmSync(file, { force: true })
  rmSync(theJourneysSessions(), { recursive: true, force: true })
}
