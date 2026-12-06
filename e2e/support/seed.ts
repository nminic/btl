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
import { E2E, notMeasured, thisRun } from './stack.ts'

/** The superadmin is named by an address in the backend's settings (compose.e2e.yml), never made. */
export const SUPERADMIN = 'superadmin@btl-e2e.test'

/** One password for the run, made here and never written down: the sessions are what is kept. */
const PASSWORD = `E2e-${randomBytes(12).toString('hex')}`

type Where = { day: string; backend: string; mailbox: string }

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
 * A REGISTRATION AS THE FORM SENDS IT, straight to the backend. Answers what the route answered, so a case
 * can send it through nginx and the seed can send it past.
 */
export async function register(person: Person, where: Where, email: string, firstName: string) {
  return person.send('POST', '/api/registration', {
    firstName,
    lastName: 'Etoetović',
    fatherName: 'Seed',
    birthDate: bornThirtyYearsBefore(where.day),
    gender: 'M',
    beginner: true,
    email,
    password: PASSWORD,
    passwordRepeat: PASSWORD,
    address: 'Ulica probe 1',
    placeId: await aTownOfTheCodebook(where),
    idNumber: 'AB1234567',
    shirtSize: 'L',
    healthStatement: true,
  })
}

/** Registered, confirmed through his letter, and signed in: a member who has not paid. */
async function aConfirmedMember(where: Where, who: string, email = aFreshAddress(who)): Promise<Person> {
  const person = new Person(where.backend)

  expect200s(`the registration of ${email}`, await register(person, where, email, `E2e${who}`))

  const [link] = linksIn(await theLetterTo(where.mailbox, email))

  if (link === undefined) {
    throw notMeasured(`the letter to ${email} carries no link`)
  }

  expect200s(`the confirmation of ${email}`, await person.send('POST', '/api/email-confirmation', { token: theTokenOf(link) }))

  return signedIn(where, email)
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

type Due = { competitorId: number; firstName: string; expected: number }

async function theDueOf(admin: Person, firstName: string): Promise<Due> {
  const read: unknown = (await admin.send('GET', '/api/payments')).json()
  const accounts: unknown = typeof read === 'object' && read !== null && 'accounts' in read ? read.accounts : []
  const found = (Array.isArray(accounts) ? accounts : []).find(
    (one: unknown): one is Due =>
      typeof one === 'object' && one !== null && 'firstName' in one && one.firstName === firstName,
  )

  if (found === undefined) {
    throw notMeasured(`GET /api/payments does not list ${firstName}, who has just registered and not paid`)
  }

  return found
}

/** What the run made, and what a route refused, each role by its name. */
export type Made = { roles: Record<string, string>; refused: Record<string, string> }

export async function seed(where: Where): Promise<Made> {
  const folder = join(E2E, '.state', `${thisRun()}-${where.day}`)
  mkdirSync(folder, { recursive: true })

  const made: Made = { roles: {}, refused: {} }
  /* What `GET /api/me` calls each of the people this seed makes, asked of every one of them before the session
     is kept (review of PR 882, NIZAK 3), and not only of the superadmin: a seed whose moderator the server
     reads as a competitor would hand every later case the wrong reader. */
  const READ_AS: Record<string, string> = { superadmin: 'superadmin', moderator: 'moderator' }
  const keep = async (role: string, person: Person) => {
    const expected = READ_AS[role] ?? 'competitor'
    const said = (await whoAmI(person)).role

    if (said !== expected) {
      throw notMeasured(`the seed made "${role}" and the server calls him ${said}, not ${expected}`)
    }

    const file = join(folder, `${role}.json`)
    person.keepTheSessionIn(file)
    made.roles[role] = file
  }

  const admin = await aConfirmedMember(where, 'Superadmin', SUPERADMIN)
  const asAdmin = await whoAmI(admin)

  if (asAdmin.role !== 'superadmin') {
    throw notMeasured(`${SUPERADMIN} is named in BTL_SUPERADMIN_EMAIL and the server calls him ${asAdmin.role}`)
  }

  await keep('superadmin', admin)

  const neverPaid = await aConfirmedMember(where, 'NeverPaid')

  if ((await whoAmI(neverPaid)).member?.memberNumber !== undefined) {
    throw notMeasured('a member who has never paid holds a member number')
  }

  await keep('neverPaid', neverPaid)

  /* STANDING: the superadmin books his payment, which is what the Payments screen's „Potvrdi" sends. */
  const standing = await aConfirmedMember(where, 'Standing')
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

    await keep('standing', standing)

    /* LAPSED: paid, and then the season his payment bought is cancelled, which leaves him his number. */
    const lapsed = await aConfirmedMember(where, 'Lapsed')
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
          })
        : hisPayment

    if (cancelled.status < 200 || cancelled.status > 299) {
      made.refused.lapsed = `cancelling his season answered ${cancelled.status}: ${cancelled.text.slice(0, 300)}`
    } else {
      const after = await whoAmI(lapsed)

      if (after.member?.active !== false || after.member.memberNumber === undefined) {
        throw notMeasured(`a member whose only season was cancelled is not lapsed: ${JSON.stringify(after.member)}`)
      }

      await keep('lapsed', lapsed)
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

  expect200s('giving the moderator one right', await admin.send('PUT', `/api/moderators/${String(id)}`, { rights: ['queue:results'] }))

  const moderator = await signedIn(where, email)
  const asModerator = await whoAmI(moderator)

  if (asModerator.member !== undefined) {
    throw notMeasured('a moderator the superadmin invited holds a competitor record')
  }

  await keep('moderator', moderator)

  return made
}
