/**
 * THE RECORDS A CASE OF THE LEAGUE MAKES FOR ITSELF, through the portal's own routes and never by SQL (ADL A33,
 * „Podaci za e2e nastaju kroz same rute portala"): a member who has paid, an event with its races, a result
 * that counts. Every one of them carries a name nobody else in the run is given, so a case asserts about its
 * own records and never about how many rows a list holds (predlog e2e, „tvrdi se samo o svojim zapisima").
 *
 * <p><b>Which road a result can take depends on the day of the suite</b>, and that is the server's answer, not
 * this file's. On 30.09.2026 a member may report nothing: „Član prijavljuje samo rezultate aktuelne sezone" and
 * nothing before 2027 (PDL P9, 19.10.2026, the words `WHEN_A_RESULT_IS_WRITTEN` cites), while the league may
 * still enter a run of that year for a member who holds the season in sale. On 22.11.2027 it is the other way
 * round: every membership sold after 14 October is of 2028, so the league's entry is refused with
 * `heHoldsNoMembershipOfTheRunningSeason`, while the member reports a run of 2027 himself. On 15.03.2027, the
 * third day, both roads are open: the member holds the running season 2027, paid before 31 March. The tables
 * below say so for each day, because the list of cases is made BEFORE the stack is up (the precedent is
 * `THE_WINDOW_IS_OPEN_ON` in `seed.ts`), and the case „the roads of a result agree with the day"
 * (`results.e2e.ts`) holds them to what the server answers. `league.test.ts` holds that they name every day of
 * the suite and no other.
 *
 * <p><b>And whether such a result counts in the standing of its season</b> is a table of its own,
 * `A_RESULT_STANDS_ON`, held to the server's `inItsStanding` by the same case: on 30.09.2026 a run is of a year
 * before the first season, on 22.11.2027 the member holds 2028 and not the year of his run, and only on the third
 * day is the run of a season the member holds with the right to rank. It decides whether R1 reads the table and
 * the top lists for his number or for his absence, and which board R5 reads.
 */
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { Person, type Answer } from './portal.ts'
import { aConfirmedMember, theDueOf, type Registering } from './seed.ts'
import { notMeasured, sessionsFolder, type State } from './stack.ts'

/** Whether a member may report a run of the running year himself on each day of the suite (`seasonsOpenForAReport`). */
export const A_MEMBER_REPORTS_ON: Record<string, boolean> = {
  '2026-09-30': false,
  '2027-11-22': true,
  '2027-03-15': true,
}

/** Whether the league may enter a run for a member who has just paid, on each day of the suite (`POST /api/races/{id}/results`). */
export const THE_LEAGUE_ENTERS_ON: Record<string, boolean> = {
  '2026-09-30': true,
  '2027-11-22': false,
  '2027-03-15': true,
}

/**
 * Whether a result of a few days before the day, of a member who has just paid, counts in the standing of its season
 * on each day of the suite (`inItsStanding` of `GET /api/competitors/{memberNumber}/results`).
 */
export const A_RESULT_STANDS_ON: Record<string, boolean> = {
  '2026-09-30': false,
  '2027-11-22': false,
  '2027-03-15': true,
}

/**
 * Whether the administration may choose a member's category for the season on sale, on each day of the suite
 * (`PUT /api/members/{memberNumber}/category`, `SeasonClock.categoryMayBeChosenFor`: before 10:00 on 1 January of the
 * season being chosen). On 30.09.2026 the season on sale is 2027 and on 22.11.2027 it is 2028, both before their
 * first of January; on 15.03.2027 it is 2027, which has begun, and the route answers 409 `theChoiceIsShut`. Held to
 * the server by D4 (`members.e2e.ts`), and to the days of the suite by `league.test.ts`.
 */
export const THE_CATEGORY_IS_CHOSEN_ON: Record<string, boolean> = {
  '2026-09-30': true,
  '2027-11-22': true,
  '2027-03-15': false,
}

/**
 * Whether „Moja članarina" draws the slip (and PayPal) to somebody who owes the season on sale, on each day of the
 * suite (`Membership.tsx`, `payable`: the yearly window, or the sale open and he does not hold the season). On
 * 30.09.2026 nothing is sold yet: PDL „Sezona se otvara 15. oktobra, ne 1. oktobra." (29.09.2026), the first sale
 * being 15.10.2026 (`FIRST_SALE`), and the panel says when renewal opens. On 15.03.2027 the running season is sold
 * outside the window (owner, 16.10.2026, „moze da uplati odmah za tekucu godinu"), and on 22.11.2027 the window is
 * open. Held to the screen by C1 (`fee.e2e.ts`), which asks for the slip where this says it is drawn and for the
 * sentence of the shut panel where it says it is not, and to the days of the suite by `league.test.ts`.
 */
export const THE_SLIP_IS_DRAWN_ON: Record<string, boolean> = {
  '2026-09-30': false,
  '2027-11-22': true,
  '2027-03-15': true,
}

/**
 * Whether a racing pair made on the day stands in the line of a profile, „Trkački par: [ime]", on each day of the suite.
 * The line names only the pair of the season shown as the running one (PDL P11, 18.10.2026, „Samo tekući";
 * `ProfileHead.tsx`, `seasonShown`, which is 2027 until 2027 is over), and a pair is made for the season its answer
 * takes effect in (`PairWriteApi`, `SeasonClock.transfersTakeEffect`): 2027 on 30.09.2026, and the season after the day
 * on 15.03.2027 and on 22.11.2027. Held to the server by P4 (`privacy.e2e.ts`), which reads the season the route made
 * the pair for, and to the days of the suite by `league.test.ts`.
 */
export const THE_PAIR_LINE_STANDS_ON: Record<string, boolean> = {
  '2026-09-30': true,
  '2027-11-22': false,
  '2027-03-15': false,
}

/**
 * Whether a run of the day's year, of a member whose fee has lapsed since, is withheld from `GET /api/results` on each
 * day of the suite. PDL, „Rezultati isteklog člana: iz ranijih sezona se serviraju, iz tekuće ne, i to ostaje kako jeste."
 * (25.09.2026), and the server never withholds a run before the league's first season for that reason
 * (`ResultApi.aRunIsServed`, `SeasonClock.FIRST_SEASON`): on 30.09.2026 the year of the run is 2026, before the first
 * season, and it is served. Held to the server by P4, and to the days of the suite by `league.test.ts`.
 */
export const A_LAPSED_RUN_IS_WITHHELD_ON: Record<string, boolean> = {
  '2026-09-30': false,
  '2027-11-22': true,
  '2027-03-15': true,
}

/** A day `days` after (or before, when negative) a day, as `YYYY-MM-DD`, counted from the day of the suite and never from `now()`. */
export function dayFrom(day: string, days: number): string {
  const at = new Date(`${day}T12:00:00Z`)

  at.setUTCDate(at.getUTCDate() + days)

  return at.toISOString().slice(0, 10)
}

/** `YYYY-MM-DD` as the date fields of the portal take it, `dd/mm/yyyy`. */
export const typed = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`

/** A few letters nobody else in this run is given, for the names a case makes. */
export function aMark(): string {
  return [...randomBytes(5)].map((byte) => String.fromCharCode(97 + (byte % 26))).join('')
}

function expectMade(what: string, answer: { status: number; text: string }) {
  if (answer.status < 200 || answer.status > 299) {
    throw notMeasured(`${what} answered ${answer.status}: ${answer.text.slice(0, 300)}`)
  }
}

function sessionOf(state: State, role: string): Person {
  const file = state.roles[role]

  if (file === undefined) {
    throw notMeasured(`the seed made no ${role} on ${state.day}: ${JSON.stringify(state.refused)}`)
  }

  return Person.fromTheSessionIn(state.backend, file)
}

/** The superadmin and the moderator the seed made, as people who talk to the backend. */
export const theSuperadmin = (state: State) => sessionOf(state, 'superadmin')
export const theModerator = (state: State) => sessionOf(state, 'moderator')

/** A member of this case: his name as the screens draw it, his number, and the file his session is kept in for a browser. */
export type Member = { name: string; memberNumber: string; session: string; person: Person }

/**
 * A MEMBER WHO HAS PAID, made the way the seed makes its own (registered, confirmed through his letter, and the
 * superadmin books his payment), and named with a mark nobody else is given. His session is kept in a file of
 * this run, which is what a browser of a case opens his screens with.
 */
export async function aPaidMember(state: State, who: string, registering: Registering = {}): Promise<Member> {
  const tag = `${who}${aMark()}`
  const where = { day: state.day, backend: state.backend, mailbox: state.mailbox }
  const { person } = await aConfirmedMember(where, tag, undefined, registering)
  const firstName = `E2e${tag}`
  const admin = theSuperadmin(state)
  const due = await theDueOf(admin, firstName)

  expectMade(
    `booking the payment of ${firstName}`,
    await admin.send('POST', '/api/payments', { competitorId: due.competitorId, received: due.expected, useTheBalance: false, method: 'ips' }),
  )

  const me: unknown = (await person.send('GET', '/api/me')).json()
  const member: unknown = typeof me === 'object' && me !== null && 'member' in me ? me.member : undefined
  const number = typeof member === 'object' && member !== null && 'memberNumber' in member && typeof member.memberNumber === 'string' ? member.memberNumber : undefined
  const active = typeof member === 'object' && member !== null && 'active' in member ? member.active : undefined

  if (number === undefined || active !== true) {
    throw notMeasured(`${firstName} was paid for and is not an active member with a number: ${JSON.stringify(member)}`)
  }

  const folder = sessionsFolder(state.day)

  mkdirSync(folder, { recursive: true })

  const session = join(folder, `${tag}.json`)

  person.keepTheSessionIn(session)

  return { name: `${firstName} Etoetović`, memberNumber: number, session, person }
}

/** One race as the administration's route takes it: a race of a length, or one run to a limit. */
export type ARace =
  | { name: string; date: string; kind: 'length'; distanceKm: number; ascentM: number; descentM: number }
  | { name: string; date: string; kind: 'time'; limitSeconds: number; ascentM: number; descentM: number }

export type AnEvent = { id: number; slug: string; name: string; date: string; races: { id: number; name: string }[] }

/** AN EVENT WITH ITS RACES, made by the superadmin's own requests (`POST /api/events`, `POST /api/races`), in Beograd. */
export async function anEvent(state: State, name: string, date: string, races: ARace[]): Promise<AnEvent> {
  const admin = theSuperadmin(state)
  const made = await admin.send('POST', '/api/events', {
    name,
    date,
    placeId: null,
    city: 'Beograd',
    country: 'RS',
    kind: 'race',
    featured: false,
    description: '',
    link: '',
  })

  expectMade(`making the event ${name}`, made)

  const event: unknown = made.json()
  const id = typeof event === 'object' && event !== null && 'id' in event && typeof event.id === 'number' ? event.id : undefined
  const slug = typeof event === 'object' && event !== null && 'slug' in event && typeof event.slug === 'string' ? event.slug : undefined

  if (id === undefined || slug === undefined) {
    throw notMeasured(`the event ${name} was made without an id or an address: ${made.text}`)
  }

  const made_races: { id: number; name: string }[] = []

  for (const race of races) {
    const answer = await admin.send('POST', '/api/races', {
      eventId: id,
      name: race.name,
      renamed: race.name !== name,
      date: race.date,
      kind: race.kind,
      limitSeconds: race.kind === 'time' ? race.limitSeconds : null,
      distanceKm: race.kind === 'length' ? race.distanceKm : null,
      ascentM: race.ascentM,
      descentM: race.descentM,
    })

    expectMade(`making the race ${race.name}`, answer)

    const read: unknown = answer.json()
    const raceId = typeof read === 'object' && read !== null && 'id' in read && typeof read.id === 'number' ? read.id : undefined

    if (raceId === undefined) {
      throw notMeasured(`the race ${race.name} was made without an id: ${answer.text}`)
    }

    made_races.push({ id: raceId, name: race.name })
  }

  return { id, slug, name, date, races: made_races }
}

/** The submission of a member on a race that waits in the queue of results, as the moderator is served it: its key and the moment it was sent. */
export async function theWaitingRunOf(state: State, member: Member, raceId: number): Promise<{ id: number; sentAt: string }> {
  const read: unknown = (await theModerator(state).send('GET', '/api/verification')).json()
  const found = (Array.isArray(read) ? read : []).find(
    (one: unknown) =>
      typeof one === 'object' && one !== null && 'memberNumber' in one && one.memberNumber === member.memberNumber && 'raceId' in one && one.raceId === raceId,
  )
  const id: unknown = typeof found === 'object' && found !== null && 'id' in found ? found.id : undefined
  const sentAt: unknown = typeof found === 'object' && found !== null && 'runSentAt' in found ? found.runSentAt : undefined

  if (typeof id !== 'number' || typeof sentAt !== 'string') {
    throw notMeasured(`no run of ${member.name} on the race ${raceId} waits in the queue of results with the moment it was sent`)
  }

  return { id, sentAt }
}

/** The moderator approving that submission as he was served it, naming the moment of the run he read, as the screen does. */
export async function approvingTheRunOf(state: State, member: Member, raceId: number): Promise<Answer> {
  const run = await theWaitingRunOf(state, member, raceId)

  return theModerator(state).send('POST', `/api/verification/${String(run.id)}/decision`, { approved: true, reason: '', seenRunSentAt: run.sentAt })
}

/**
 * A RESULT THAT COUNTS, by the road the day leaves open: reported by the member and approved by the moderator
 * where a member may report, entered by the league where it may enter. This is the SETTING of a case that needs
 * a result to stand (a rating, a correction), never the flow a case measures: the flows are measured through
 * the screens.
 */
export async function aCountedResult(state: State, member: Member, raceId: number, distanceKm: number, seconds: number): Promise<void> {
  if (A_MEMBER_REPORTS_ON[state.day] === true) {
    expectMade(
      `the report of ${member.name}`,
      await member.person.send('POST', '/api/results', { raceId, distanceKm, ascentM: 0, descentM: 0, seconds, link: 'https://btl-e2e.test/rezultati', comment: '' }),
    )
    expectMade(
      `approving the report of ${member.name}`,
      await approvingTheRunOf(state, member, raceId),
    )
  } else if (THE_LEAGUE_ENTERS_ON[state.day] === true) {
    expectMade(
      `the league entering a run of ${member.name}`,
      await theModerator(state).send('POST', `/api/races/${String(raceId)}/results`, {
        rows: [{ memberNumber: member.memberNumber, distanceKm: null, ascentM: null, descentM: null, seconds }],
      }),
    )
  } else {
    throw notMeasured(`on ${state.day} neither a member nor the league may enter a result`)
  }
}

/* A PICTURE THE SERVER TAKES AS ONE: a PNG made here, byte by byte, so the suite carries no file it did not
   write. Each pixel differs from its neighbours, so no step of the server can mistake it for an empty image. */
function crc32(bytes: Buffer): number {
  let crc = 0xffffffff

  for (const byte of bytes) {
    crc ^= byte

    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
    }
  }

  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  const sum = Buffer.alloc(4)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])

  length.writeUInt32BE(data.length)
  sum.writeUInt32BE(crc32(body))

  return Buffer.concat([length, body, sum])
}

/**
 * A PICTURE OF NOISE, every byte of every pixel drawn at random, so that deflate cannot shrink it: the file is as
 * large as its pixels (`width × height × 3` bytes and a little more), which is how a case sends a photograph of a
 * size it chose, and no two such pictures are ever the same file, so each has a print of its own.
 */
export function aPictureOfNoise(width: number, height: number): Buffer {
  const header = Buffer.alloc(13)

  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 2

  const raw = randomBytes((width * 3 + 1) * height)

  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 3 + 1)] = 0
  }

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 0 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

export function aPicture(width = 96, height = 64): Buffer {
  const header = Buffer.alloc(13)

  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 2

  const raw = Buffer.alloc((width * 3 + 1) * height)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = y * (width * 3 + 1) + 1 + x * 3

      raw[at] = (x * 5) % 256
      raw[at + 1] = (y * 7) % 256
      raw[at + 2] = 128
    }
  }

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
