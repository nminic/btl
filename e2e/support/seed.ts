/**
 * THE PEOPLE OF ONE RUN, MADE THROUGH THE PORTAL'S OWN ROUTES, AND SIGNED IN ONCE EACH.
 *
 * <p>ADL A33, 05.12.2026: „Podaci za e2e nastaju kroz same rute portala, ne iz SQL fajla i ne iz snimka QA
 * baze (lični podaci)." So every account here is registered, confirmed through the letter the portal sent,
 * paid or cancelled by the superadmin's own requests, exactly as a person and the administration would.
 * Nothing in this package writes a row.
 *
 * <p><b>A role a route refuses on a day is not made at all</b>, and the refusal is written into the state
 * of the run with the route's own words. That is a boundary of the day, measured, and never a reason to
 * reach for the database (coordinator, 06.12.2026, from the decision above).
 *
 * <p><b>Each role is asked what the server says it is</b> (`GET /api/me`) before its session is kept: a
 * seed that made somebody other than it says would hand every later case the wrong reader, and that is
 * „not measured", never a fault of the portal.
 *
 * <p>The roles are the readers the portal tells apart (`frontend/src/app/routes.ts`, `MenuReader`: never
 * paid, lapsed, standing, an account with no competitor record), the superadmin, and a moderator with one
 * right. A moderator with every right is not made in this change: the list of rights is a table of the
 * database (V5, V111) that no route serves, so this package would have to carry its own copy of it.
 */
import { mkdirSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { aFreshAddress, linksIn, theLetterTo } from './mailbox.ts'
import { Person } from './portal.ts'
import { theDueOn, theRoster, type Due } from './roster.ts'
import { notMeasured, sessionsFolder } from './stack.ts'

/** The superadmin is named by an address in the backend's settings (compose.e2e.yml), never made. */
export const SUPERADMIN = 'superadmin@btl-e2e.test'

/**
 * ONE PASSWORD FOR THE RUN, made here and written into the state of the run (`.state/<run>-<day>.json`,
 * which git ignores) beside each role's address and name, because the case that signs a role in through
 * the form (N4) runs in another process and has to type it. It is an invented test value for a database
 * that lives as long as the run, and it is the only place it is written: the sessions stay what the other
 * cases are handed.
 */
const PASSWORD = `E2e-${randomBytes(12).toString('hex')}`

/**
 * The password of THIS process's people, for a stack this process seeds itself (the journey, `journey.ts`): its state
 * carries it as `password` the way the run's state carries the seed's, and `signIn` and `aConfirmedMember` use it.
 */
export const thePasswordOfThisProcess = () => PASSWORD

export type Where ={ day: string; backend: string; mailbox: string }

type Me = { role: string; member?: { memberNumber?: string; active: boolean; membershipSeason?: number } }

function isMe(read: unknown): read is Me {
  return typeof read === 'object' && read !== null && 'role' in read && typeof read.role === 'string'
}

async function whoAmI(person: Person): Promise<Me> {
  const answer = await person.send('GET', '/api/me')
  const read: unknown = answer.status === 200 ? answer.json() : null

  if (!isMe(read)) {
    throw notMeasured(`GET /api/me answered ${answer.status} to a person the seed has just signed in: ${answer.text}`)
  }

  return read
}

function expect200s(what: string, answer: { status: number; text: string }) {
  if (answer.status < 200 || answer.status > 299) {
    throw notMeasured(`${what} answered ${answer.status}: ${answer.text.slice(0, 300)}`)
  }
}

/** The token a link of the portal carries, which is what its screen sends back. */
function theTokenOf(link: string): string {
  const token = new URL(link).searchParams.get('token')

  if (token === null || token === '') {
    throw notMeasured(`the link ${link.replace(/token=[^&]+/, 'token=…')} carries no token`)
  }

  return token
}

let aTown: number | undefined

async function aTownOfTheCodebook(where: Where): Promise<number> {
  if (aTown === undefined) {
    const read: unknown = (await new Person(where.backend).send('GET', '/api/places')).json()
    const first: unknown = Array.isArray(read) ? read[0] : undefined

    if (!Array.isArray(first) || typeof first[0] !== 'number') {
      throw notMeasured('GET /api/places served no town to register in')
    }

    aTown = first[0]
  }

  return aTown
}

/** Thirty years before the day of the run, so nobody is a minor whichever day it is. */
const bornThirtyYearsBefore = (day: string) => `${Number(day.slice(0, 4)) - 30}${day.slice(4)}`

/**
 * What a case may change about a registration: the town he lives in (`placeId`, a key of `/api/places`), which
 * decides his country and so the money he pays in and the way he pays (PDL „Način plaćanja zavisi od države
 * člana, do daljnjeg."), and the code of the member who brought him (`referredBy`). Left out, a registration is
 * the seed's own: the first town of the codebook and nobody who brought him. The `gender` is a man's unless a case
 * names a woman: a racing pair is a man and a woman (`PairWriteApi`, `thePairWouldNotBeMixed`), and P4 makes one.
 */
export type Registering = { placeId?: number; referredBy?: string; gender?: 'M' | 'F' }

/**
 * THE SHORTEST A REGISTRATION FORM MAY HAVE STOOD OPEN, and a little over (owner, 27.12.2026, „Uradi korak 1"; the
 * server measures three seconds). A case that fills the form faster than a person waits this before it presses.
 */
export const AS_LONG_AS_A_PERSON_NEEDS = 3_100

/** The moment each backend handed out, asked for once and waited out once: the server keeps none, so it serves again. */
const formsOpened = new Map<string, Promise<string>>()

async function openTheForm(person: Person): Promise<string> {
  const answer = await person.send('GET', '/api/registration/form')

  expect200s('opening the registration form', answer)

  const read: unknown = answer.json()

  if (typeof read !== 'object' || read === null || !('formOpened' in read) || typeof read.formOpened !== 'string') {
    throw notMeasured(`GET /api/registration/form answered no moment: ${answer.text.slice(0, 200)}`)
  }

  await new Promise((resolve) => setTimeout(resolve, AS_LONG_AS_A_PERSON_NEEDS))

  return read.formOpened
}

/**
 * A REGISTRATION AS THE FORM SENDS IT, straight to the backend. Answers what the route answered, so a case
 * can send it through nginx and the seed can send it past.
 */
export async function register(person: Person, where: Where, email: string, firstName: string, registering: Registering = {}) {
  const body = {
    ...(registering.referredBy === undefined ? {} : { referredBy: registering.referredBy }),
    firstName,
    lastName: 'Etoetović',
    fatherName: 'Seed',
    birthDate: bornThirtyYearsBefore(where.day),
    gender: registering.gender ?? 'M',
    beginner: true,
    email,
    password: PASSWORD,
    passwordRepeat: PASSWORD,
    address: 'Ulica probe 1',
    placeId: registering.placeId ?? (await aTownOfTheCodebook(where)),
    idNumber: 'AB1234567',
    shirtSize: 'L',
    healthStatement: true,
  }
  const send = async () => {
    const opened = formsOpened.get(where.backend) ?? openTheForm(person)

    formsOpened.set(where.backend, opened)

    return person.send('POST', '/api/registration', { ...body, formOpened: await opened, formCheck: '' })
  }
  const answer = await send()

  /* A backend started again between two stages no longer reads the moment it handed out before, and says so, as it
     does to a person whose form stood open over a restart. He opens the form again, and so does this. */
  if (answer.status !== 400 || !answer.text.includes('registrationNotSentOpenAgain')) {
    return answer
  }

  formsOpened.delete(where.backend)

  return send()
}

/** Registered, confirmed through his letter, and signed in: a member who has not paid, and the address he did it with. */
export async function aConfirmedMember(
  where: Where,
  who: string,
  email = aFreshAddress(who),
  registering: Registering = {},
): Promise<{ person: Person; email: string }> {
  const person = new Person(where.backend)

  expect200s(`the registration of ${email}`, await register(person, where, email, `E2e${who}`, registering))

  const [link] = linksIn(await theLetterTo(where.mailbox, email))

  if (link === undefined) {
    throw notMeasured(`the letter to ${email} carries no link`)
  }

  expect200s(`the confirmation of ${email}`, await person.send('POST', '/api/email-confirmation', { token: theTokenOf(link) }))

  return { person: await signedIn(where, email), email }
}

/** Signing in with the run's password, and what the route answered. */
export const signIn = (person: Person, email: string) => person.send('POST', '/api/sign-in', { email, password: PASSWORD })

async function signedIn(where: Where, email: string): Promise<Person> {
  const person = new Person(where.backend)

  expect200s(`signing ${email} in`, await signIn(person, email))

  if (!person.holds('__Host-btl')) {
    throw notMeasured(`signing ${email} in handed out no __Host-btl`)
  }

  return person
}

/** What the roster says somebody who has registered and not paid owes for the season on sale (`GET /api/roster`, phase 5d). */
export async function theDueOf(admin: Person, firstName: string): Promise<Due> {
  const found = theDueOn(await theRoster(admin), firstName)

  if (found === undefined) {
    throw notMeasured(`GET /api/roster does not show ${firstName}, who has just registered and not paid, as owing the season on sale`)
  }

  return found
}

/**
 * WHAT THE RUN MADE THAT A CASE OPENS: the members whose profiles are shared, the event, the league and the
 * team, each by the address the route answered with. A field is absent when a route refused it that day, and
 * the refusal is in `refused` with the route's own words.
 */
export type Facts = {
  standing?: { memberNumber: string; name: string }
  second?: { memberNumber: string; name: string }
  lapsed?: { memberNumber: string; name: string }
  event?: { slug: string; date: string }
  league?: { slug: string }
  team?: { slug: string }
}

/** What the run made, and what a route refused, each role by its name. */
export type Made = {
  roles: Record<string, string>
  refused: Record<string, string>
  facts: Facts
  /** The address and the name each role was made with. */
  people: Record<string, Somebody>
  password: string
}

/** Who a role is: the address he signs in with and the name his record carries, empty for an account that has no record. */
export type Somebody = { email: string; name: string }

/**
 * WHETHER THE TRANSFER WINDOW IS OPEN ON EACH DAY OF THE SUITE (`SeasonClock.transferWindowOpen`: from 15.10.2026 in
 * 2026, from 21.11. in the years after, to 31.12.): what leaving a team, taking a member out of one, deleting one
 * and moving from team to team ask, and nothing else. PDL P13, 22.12.2026: „prelazak iz tima u tim i izlazak ostaju
 * samo u prelaznom roku do 31. decembra." On 15.03.2027 it is SHUT, and those four are refused with 409
 * `theWindowIsShut` (a case of `teamEdits.e2e.ts` holds that), although a team may be made and entered that day: see
 * `A_TEAM_MAY_BE_MADE_ON`, the table that decides that.
 *
 * <p>Written by hand because the list of cases is made BEFORE the stack is up (`playwright test --list` runs
 * ahead of the global setup, in the job), so which cases exist on a day cannot depend on the seed. THE SERVER
 * IS THE SOURCE OF TRUTH and the tables are held to it by the case „the teams agree with the days" (`public.e2e.ts`).
 * `addresses.test.ts` holds that each table names every day of the suite and no other.
 */
export const THE_WINDOW_IS_OPEN_ON: Record<string, boolean> = {
  '2026-09-30': false,
  '2027-11-22': true,
  '2027-03-15': false,
}

/**
 * WHETHER A TEAM CAN BE MADE ON EACH DAY OF THE SUITE, which is what decides whether the seed's team exists:
 * `POST /api/teams/direct` and `POST /api/teams` answer 409 `theWindowIsShut` (the direct one) or 404 (the proposal
 * of a member who is not let) while it cannot (`SeasonClock.aTeamMayBeEntered`: the transfer window, or from 1 January
 * to 31 March).
 *
 * <p>PDL P13, 22.12.2026, (a): „Član bez tima od 1. januara do 31. marta sme i da osnuje nov tim („Prijavi tim”); nov
 * tim dobija bodove svojih članova iz cele godine." So it is open on 15.03.2027, where `THE_WINDOW_IS_OPEN_ON` is
 * shut, and shut on 30.09.2026, before the window of that year opens.
 */
export const A_TEAM_MAY_BE_MADE_ON: Record<string, boolean> = {
  '2026-09-30': false,
  '2027-11-22': true,
  '2027-03-15': true,
}

/** The day ten days after the one of the run, as `YYYY-MM-DD`: an event of the calendar, counted from the day of the SUITE and never from `now()`. */
function tenDaysAfter(day: string): string {
  const at = new Date(`${day}T12:00:00Z`)

  at.setUTCDate(at.getUTCDate() + 10)

  return at.toISOString().slice(0, 10)
}

const slugOf = (answer: { json: () => unknown }): string | undefined => {
  const read = answer.json()

  return typeof read === 'object' && read !== null && 'slug' in read && typeof read.slug === 'string' ? read.slug : undefined
}

/**
 * AN EVENT, A LEAGUE AND A TEAM, MADE BY THE SUPERADMIN'S OWN REQUESTS: the three kinds of address of the
 * public screens that carry a name of a record (`kalendar/:slug`, `liga/:slug`, `tim/:slug`) and the day of
 * the calendar (`kalendar/dan/:date`).
 *
 * <p><b>The team is the one that depends on the day</b>: it is refused with `theWindowIsShut` while the
 * transfer window is shut, and that refusal is a boundary of the day, written into `refused.team` with the
 * route's own words and never worked around. Any other refusal is `NOT MEASURED`. Whether the refusal agrees
 * with the day is asked by a case and not here, so a seed that lies about it is a failure someone can see.
 */
async function theCalendarLeagueAndTeam(admin: Person, where: Where, made: Made) {
  const date = tenDaysAfter(where.day)
  const event = await admin.send('POST', '/api/events', { name: 'E2e Trka', date, placeId: await aTownOfTheCodebook(where) })

  expect200s('making an event', event)

  const eventSlug = slugOf(event)

  if (eventSlug === undefined) {
    throw notMeasured(`the event the route made carries no address: ${event.text}`)
  }

  made.facts.event = { slug: eventSlug, date }

  const leagueSlug = 'e2e-liga'
  /* THE SEASON A LEAGUE MAY BE MADE FOR is „the running one or the next" and the server works out which that
     is on the day it is pinned to (`SeasonClock.aLeagueMayBeMadeFor`), so the seed asks for the year of the
     day and then the two after it, and only the sentence about the season sends it on to the next. */
  let league = await admin.send('POST', '/api/leagues', { name: 'E2e liga', slug: leagueSlug, season: Number(where.day.slice(0, 4)) })

  for (const later of [1, 2]) {
    if (league.status !== 400 || !league.text.includes('theSeasonIsNotThisOneOrTheNext')) {
      break
    }

    league = await admin.send('POST', '/api/leagues', { name: 'E2e liga', slug: leagueSlug, season: Number(where.day.slice(0, 4)) + later })
  }

  expect200s('making a league', league)
  made.facts.league = { slug: leagueSlug }

  const countries: unknown = (await new Person(where.backend).send('GET', '/api/countries')).json()
  /* `/api/countries` answers `{ region: [{ code, name }], rest: [...] }` and a form sends the two letter code. */
  const inRegion: unknown = typeof countries === 'object' && countries !== null && 'region' in countries ? countries.region : undefined
  const first: unknown = Array.isArray(inRegion) ? inRegion[0] : undefined
  const country = typeof first === 'object' && first !== null && 'code' in first ? String(first.code) : ''

  if (country === '' || made.facts.standing === undefined) {
    throw notMeasured(`no country (${JSON.stringify(first)}) or no paid member to make a team of`)
  }

  const team = await admin.send('POST', '/api/teams/direct', {
    name: 'E2e tim',
    city: 'Beograd',
    country,
    organizerMemberNumber: made.facts.standing.memberNumber,
  })

  if (team.status === 201) {
    const slug = slugOf(team)

    if (slug === undefined) {
      throw notMeasured(`the team the route made carries no address: ${team.text}`)
    }

    made.facts.team = { slug }
  } else if (team.status === 409 && team.text.includes('theWindowIsShut')) {
    /* THE BODY OF THE ANSWER, AS THE SERVER GAVE IT and nothing of this sentence's own: a text that carried the name of the
       reason in a prefix written here was satisfied by a seed that never sent the request (PR 884, review). */
    made.refused.team = team.text.slice(0, 200)
  } else {
    throw notMeasured(`POST /api/teams/direct answered ${team.status}, which is neither a team nor the window being shut: ${team.text.slice(0, 300)}`)
  }
}

export async function seed(where: Where): Promise<Made> {
  const folder = sessionsFolder(where.day)
  mkdirSync(folder, { recursive: true })

  const made: Made = { roles: {}, refused: {}, facts: {}, people: {}, password: PASSWORD }
  /* What `GET /api/me` calls each of the people this seed makes, asked of every one of them before the session
     is kept (review of PR 882, NIZAK 3), and not only of the superadmin: a seed whose moderator the server
     reads as a competitor would hand every later case the wrong reader. */
  const READ_AS: Record<string, string> = { superadmin: 'superadmin', moderator: 'moderator' }
  const keep = async (role: string, person: Person, email: string, name: string) => {
    const expected = READ_AS[role] ?? 'competitor'
    const said = (await whoAmI(person)).role

    if (said !== expected) {
      throw notMeasured(`the seed made "${role}" and the server calls him ${said}, not ${expected}`)
    }

    const file = join(folder, `${role}.json`)
    person.keepTheSessionIn(file)
    made.roles[role] = file
    made.people[role] = { email, name }
  }

  const { person: admin } = await aConfirmedMember(where, 'Superadmin', SUPERADMIN)
  const asAdmin = await whoAmI(admin)

  if (asAdmin.role !== 'superadmin') {
    throw notMeasured(`${SUPERADMIN} is named in BTL_SUPERADMIN_EMAIL and the server calls him ${asAdmin.role}`)
  }

  await keep('superadmin', admin, SUPERADMIN, 'E2eSuperadmin Etoetović')

  const { person: neverPaid, email: neverPaidEmail } = await aConfirmedMember(where, 'NeverPaid')

  if ((await whoAmI(neverPaid)).member?.memberNumber !== undefined) {
    throw notMeasured('a member who has never paid holds a member number')
  }

  await keep('neverPaid', neverPaid, neverPaidEmail, 'E2eNeverPaid Etoetović')

  /* STANDING: the superadmin books his payment, which is what the Payments screen's „Potvrdi" sends. */
  const { person: standing, email: standingEmail } = await aConfirmedMember(where, 'Standing')
  const due = await theDueOf(admin, 'E2eStanding')
  const paid = await admin.send('POST', '/api/payments', {
    competitorId: due.competitorId,
    received: due.expected,
    useTheBalance: false,
    method: 'ips',
  })

  if (paid.status !== 201) {
    made.refused.standing = `POST /api/payments answered ${paid.status}: ${paid.text.slice(0, 300)}`
    made.refused.lapsed = 'a lapsed member is a paid one whose season is cancelled, and nobody could be paid'
  } else {
    const me = await whoAmI(standing)

    if (me.member?.active !== true || me.member.memberNumber === undefined) {
      throw notMeasured(`a member whose payment was booked is not active: ${JSON.stringify(me.member)}`)
    }

    await keep('standing', standing, standingEmail, 'E2eStanding Etoetović')
    made.facts.standing = { memberNumber: me.member.memberNumber, name: 'E2eStanding Etoetović' }

    /* A SECOND PAID MEMBER, so that a page that names „a member" can be told from the one that names THE
       member (P2): two members who are both visible and whose names and numbers differ. */
    const { person: second } = await aConfirmedMember(where, 'Second')
    const hisSecondDue = await theDueOf(admin, 'E2eSecond')
    const secondPaid = await admin.send('POST', '/api/payments', {
      competitorId: hisSecondDue.competitorId,
      received: hisSecondDue.expected,
      useTheBalance: false,
      method: 'ips',
    })

    expect200s('booking the payment of the second member', secondPaid)

    const meSecond = (await whoAmI(second)).member

    if (meSecond?.active !== true || meSecond.memberNumber === undefined || meSecond.memberNumber === me.member.memberNumber) {
      throw notMeasured(`the second paid member is not active with a number of his own: ${JSON.stringify(meSecond)}`)
    }

    made.facts.second = { memberNumber: meSecond.memberNumber, name: 'E2eSecond Etoetović' }

    /* LAPSED: paid, and then the season his payment bought is cancelled, which leaves him his number. */
    const { person: lapsed, email: lapsedEmail } = await aConfirmedMember(where, 'Lapsed')
    const hisDue = await theDueOf(admin, 'E2eLapsed')
    const hisPayment = await admin.send('POST', '/api/payments', {
      competitorId: hisDue.competitorId,
      received: hisDue.expected,
      useTheBalance: false,
      method: 'ips',
    })
    const booked: unknown = hisPayment.json()
    const number = typeof booked === 'object' && booked !== null && 'memberNumber' in booked ? booked.memberNumber : null
    const season = (await whoAmI(lapsed)).member

    const cancelled =
      typeof number === 'string'
        ? await admin.send('DELETE', `/api/members/${number}/membership`, {
            basis: 'payment',
            season: season?.membershipSeason,
            /* „Greška u evidenciji”, the reason that undoes what was booked as the storno of before 19.12.2026 did,
               which is the shape `support/fee.ts` gives its own lapsed member. */
            reason: 'recordingError',
          })
        : hisPayment

    if (cancelled.status < 200 || cancelled.status > 299) {
      made.refused.lapsed = `cancelling his season answered ${cancelled.status}: ${cancelled.text.slice(0, 300)}`
    } else {
      const after = await whoAmI(lapsed)

      if (after.member?.active !== false || after.member.memberNumber === undefined) {
        throw notMeasured(`a member whose only season was cancelled is not lapsed: ${JSON.stringify(after.member)}`)
      }

      await keep('lapsed', lapsed, lapsedEmail, 'E2eLapsed Etoetović')
      made.facts.lapsed = { memberNumber: String(number), name: 'E2eLapsed Etoetović' }
    }
  }

  /* A MODERATOR WITH ONE RIGHT, made by the superadmin, who sets his password from the invitation the
     portal mailed him. He has no competitor record, so he is also the menu's fourth reader, `account`. */
  const email = aFreshAddress('moderator')
  const invited = await admin.send('POST', '/api/moderators', { firstName: 'E2e', lastName: 'Moderator', email })

  expect200s('inviting a moderator', invited)

  const [link] = linksIn(await theLetterTo(where.mailbox, email))

  if (link === undefined) {
    throw notMeasured(`the invitation to ${email} carries no link`)
  }

  expect200s(
    'setting the invited moderator his password',
    await new Person(where.backend).send('POST', '/api/password-reset', {
      token: theTokenOf(link),
      password: PASSWORD,
      passwordRepeat: PASSWORD,
    }),
  )

  const madeModerator: unknown = invited.json()
  const id = typeof madeModerator === 'object' && madeModerator !== null && 'id' in madeModerator ? madeModerator.id : null

  expect200s('giving the moderator one right', await admin.send('PUT', `/api/moderators/${String(id)}`, { rights: ['entity:events'] }))

  const moderator = await signedIn(where, email)
  const asModerator = await whoAmI(moderator)

  if (asModerator.member !== undefined) {
    throw notMeasured('a moderator the superadmin invited holds a competitor record')
  }

  await keep('moderator', moderator, email, '')

  await theCalendarLeagueAndTeam(admin, where, made)

  return made
}
