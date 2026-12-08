/**
 * WHAT THE CASES OF A MEMBER'S PROFILE MAKE FOR THEMSELVES AND READ BACK (D1 to D5, `profile.e2e.ts` and
 * `members.e2e.ts`): a moderator with the one right a case needs, the rows of the racing profile a moderator is
 * served, a member's inbox, the letters to one address by their subject, and what the public side of the portal
 * says of a member.
 *
 * <p><b>A moderator is made per case and never taken from the seed</b>, the way the seed makes its own (invited by
 * the superadmin, his password set from the letter, one right ticked): the seed's moderator holds `queue:results`
 * and nothing else, which is the reader with NO right over a racing profile or a member's card, and the cases use
 * him as exactly that. Like everything of this package, made through the portal's own routes (ADL A33).
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Locator } from '@playwright/test'
import { aMark, theSuperadmin } from './league.ts'
import { aFreshAddress, linksIn, theLetterTo } from './mailbox.ts'
import { Person } from './portal.ts'
import { E2E, notMeasured, thisRun, type State } from './stack.ts'

function expectMade(what: string, answer: { status: number; text: string }) {
  if (answer.status < 200 || answer.status > 299) {
    throw notMeasured(`${what} answered ${answer.status}: ${answer.text.slice(0, 300)}`)
  }
}

/** A moderator of this case: who he is to the backend, the file his session is kept in for a browser, his name, and the address he signs in with. */
export type Moderator = { person: Person; session: string; name: string; email: string }

/**
 * A MODERATOR WITH ONE RIGHT, the seed's shape (`seed.ts`): the superadmin invites him, he sets the run's password
 * through the link of his letter, the superadmin ticks the right, and he signs in. The right is a code of the
 * rights matrix (`queue:profiles`, `entity:members`), and a code the route does not know is refused there, which
 * is „not measured".
 */
export async function aModeratorWith(state: State, right: string): Promise<Moderator> {
  const admin = theSuperadmin(state)
  const email = aFreshAddress('moderator')
  const lastName = `Moderator${aMark()}`
  const invited = await admin.send('POST', '/api/moderators', { firstName: 'E2e', lastName, email })

  expectMade(`inviting a moderator with ${right}`, invited)

  const [link] = linksIn(await theLetterTo(state.mailbox, email))
  const token = link === undefined ? null : new URL(link).searchParams.get('token')

  if (token === null || token === '') {
    throw notMeasured(`the invitation to ${email} carries no token`)
  }

  expectMade(
    'setting the moderator his password',
    await new Person(state.backend).send('POST', '/api/password-reset', { token, password: state.password, passwordRepeat: state.password }),
  )

  const made: unknown = invited.json()
  const id = typeof made === 'object' && made !== null && 'id' in made ? made.id : null

  expectMade(`giving the moderator ${right}`, await admin.send('PUT', `/api/moderators/${String(id)}`, { rights: [right] }))

  const person = new Person(state.backend)

  /* THE RUN'S PASSWORD AS THE STATE CARRIES IT, and not the seed's `signIn`: that one reads the password of the module
     it was loaded in, and a worker of Playwright loads its own. */
  expectMade(`signing the moderator ${email} in`, await person.send('POST', '/api/sign-in', { email, password: state.password }))

  const folder = join(E2E, '.state', `${thisRun()}-${state.day}`)

  mkdirSync(folder, { recursive: true })

  const session = join(folder, `moderator-${lastName}.json`)

  person.keepTheSessionIn(session)

  return { person, session, name: `E2e ${lastName}`, email }
}

/** The seed's moderator, who holds `queue:results` and no right over a profile or a member's card. */
export function theModeratorWithoutTheRight(state: State): Person {
  const file = state.roles.moderator

  if (file === undefined) {
    throw notMeasured(`the seed made no moderator on ${state.day}: ${JSON.stringify(state.refused)}`)
  }

  return Person.fromTheSessionIn(state.backend, file)
}

/** One row of the queue as `GET /api/verification` serves it, the fields these cases read. */
export type QueueRow = { id: number; queue: string; memberNumber: string; kind: string | null; body: string | null; photoId: number | null; crop: { x: number; y: number; size: number } | null }

function isRow(one: unknown): one is QueueRow {
  return typeof one === 'object' && one !== null && 'id' in one && typeof one.id === 'number' && 'queue' in one && 'memberNumber' in one
}

/** Every row of the racing profile of one member of one kind (`photo` or `bio`) the reader is served, in the order of the queue. */
export async function theProfileRowsOf(reader: Person, memberNumber: string, kind: 'photo' | 'bio'): Promise<QueueRow[]> {
  const answer = await reader.send('GET', '/api/verification')

  if (answer.status === 404) {
    return []
  }

  const read: unknown = answer.json()

  return (Array.isArray(read) ? read : []).filter(isRow).filter((one) => one.queue === 'profiles' && one.memberNumber === memberNumber && one.kind === kind)
}

/** Where, in the whole queue the reader is served, each row stands: what a moderator meets first. */
export async function theQueueOrderOf(reader: Person): Promise<number[]> {
  const read: unknown = (await reader.send('GET', '/api/verification')).json()

  return (Array.isArray(read) ? read : []).filter(isRow).filter((one) => one.queue === 'profiles').map((one) => one.id)
}

/** The subjects of the messages in a person's inbox, newest as the route orders them. */
export async function theInboxOf(person: Person): Promise<string[]> {
  const answer = await person.send('GET', '/api/inbox')

  if (answer.status !== 200) {
    throw notMeasured(`GET /api/inbox answered ${answer.status}: ${answer.text.slice(0, 200)}`)
  }

  const read: unknown = answer.json()

  return (Array.isArray(read) ? read : []).map((one: unknown) => (typeof one === 'object' && one !== null && 'subject' in one ? String(one.subject) : ''))
}

/** What the public list of members says of one of them, asked through nginx the way any visitor asks. */
export async function thePublicRecordOf(state: State, memberNumber: string): Promise<Record<string, unknown> | undefined> {
  const read: unknown = await (await fetch(`${state.portal}/api/competitors`, { signal: AbortSignal.timeout(30_000) })).json()
  const found: unknown = (Array.isArray(read) ? read : []).find(
    (one: unknown) => typeof one === 'object' && one !== null && 'memberNumber' in one && one.memberNumber === memberNumber,
  )

  return typeof found === 'object' && found !== null ? { ...found } : undefined
}

/** The whole public list as text, for what must be in it nowhere. */
export async function thePublicListAsText(state: State): Promise<string> {
  return (await fetch(`${state.portal}/api/competitors`, { signal: AbortSignal.timeout(30_000) })).text()
}

/** The tags a network reads out of the page of a profile, as nginx writes them (`preview.e2e.ts`). */
export async function thePreviewOf(state: State, memberNumber: string): Promise<{ title?: string; image?: string }> {
  const page = await (await fetch(`${state.portal}/sr/takmicar/${memberNumber}`, { signal: AbortSignal.timeout(30_000) })).text()
  const content = (property: string) => new RegExp(`<meta\\s+(?:property|name)="${property}"\\s+content="([^"]*)"`).exec(page)?.[1]

  return { title: content('og:title'), image: content('og:image') }
}

/** What a visitor with no session is answered at an address through nginx, and the bytes. */
export async function aVisitorAsksFor(state: State, path: string): Promise<{ status: number; bytes: Buffer }> {
  const answer = await fetch(`${state.portal}${path}`, { signal: AbortSignal.timeout(30_000) })

  return { status: answer.status, bytes: Buffer.from(await answer.arrayBuffer()) }
}

/** The print the portal names a picture by, when it keeps the bytes it was sent (measured by D2, not assumed). */
export const theDigestOf = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

/**
 * The digest at the end of a picture's address, `/api/photos/<digest>` or `/api/me/photo/<digest>`, and nothing where
 * there is no picture: a picture that is not there is the portal's answer, which an assertion on the digest then
 * names, and never „not measured" (a source substitution that read another member's pictures was let through as „not
 * measured" while this threw).
 */
export function digestIn(address: unknown): string {
  return typeof address === 'string' ? address.slice(address.lastIndexOf('/') + 1) : ''
}

/** What `GET /api/me/photo` says a member has: the picture that waits and the one that stands, each with its circle. */
export type HeldPicture = { photo: string; crop: { x: number; y: number; size: number } }

export type HisPictures = { waiting: HeldPicture | null; standing: HeldPicture | null }

export async function hisPictures(person: Person): Promise<HisPictures> {
  const answer = await person.send('GET', '/api/me/photo')

  if (answer.status !== 200) {
    throw notMeasured(`GET /api/me/photo answered ${answer.status}: ${answer.text.slice(0, 200)}`)
  }

  const read: unknown = answer.json()

  if (typeof read !== 'object' || read === null || !('waiting' in read) || !('standing' in read)) {
    throw notMeasured(`GET /api/me/photo answered something that is not his pictures: ${answer.text.slice(0, 200)}`)
  }

  return { waiting: aHeldPicture(read.waiting), standing: aHeldPicture(read.standing) }
}

function aHeldPicture(read: unknown): HeldPicture | null {
  if (read === null) {
    return null
  }

  const crop: unknown = typeof read === 'object' && 'crop' in read ? read.crop : undefined
  const photo: unknown = typeof read === 'object' && read !== null && 'photo' in read ? read.photo : undefined
  const number = (name: string) => (typeof crop === 'object' && crop !== null && name in crop ? Number(Reflect.get(crop, name)) : Number.NaN)

  if (typeof photo !== 'string') {
    throw notMeasured(`a picture of GET /api/me/photo carries no address: ${JSON.stringify(read)}`)
  }

  return { photo, crop: { x: number('x'), y: number('y'), size: number('size') } }
}

/** A picture sent as the screen sends one, whole and with the whole circle: the setting of a case, never its flow. */
export function aPictureToSend(bytes: Buffer): FormData {
  const form = new FormData()

  form.append('picture', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), 'picture.png')
  form.append('cropX', '0.5')
  form.append('cropY', '0.5')
  form.append('cropSize', '1')

  return form
}

/**
 * The words of a letter the backend writes, read out of its own dictionary of mail
 * (`backend/src/main/resources/mail/sr.properties`) by its key, one line only: the shape of `noticeWords`.
 */
export function mailWords(key: string): string {
  const file = join(E2E, '..', 'backend', 'src', 'main', 'resources', 'mail', 'sr.properties')
  const line = readFileSync(file, 'utf-8')
    .split(/\r?\n/)
    .find((one) => one.startsWith(`${key}=`))
  const value = line?.slice(key.length + 1)

  if (value === undefined || value === '' || value.endsWith('\\')) {
    throw notMeasured(`mail/sr.properties has no one-line sentence at ${key}`)
  }

  return value
}

type Summary = { ID: string; To: { Address: string }[]; Subject?: string }

/**
 * THE LETTERS TO ONE ADDRESS THAT CARRY ONE SUBJECT, newest first, waited for until there are `count` of them: a
 * member entered by the administration is written more than one letter (the invitation, and the payment's), so
 * the one a case wants is picked by what it is and never by where it stands in his box.
 */
export async function theLettersAbout(mailbox: string, address: string, subject: string, count: number): Promise<string[]> {
  const until = performance.now() + 20_000
  const query = encodeURIComponent(`to:"${address}"`)

  while (performance.now() < until) {
    const read: unknown = await (await fetch(`${mailbox}/api/v1/search?query=${query}`)).json()
    const listed: unknown[] = typeof read === 'object' && read !== null && 'messages' in read && Array.isArray(read.messages) ? read.messages : []
    const all = listed.filter(
      (one: unknown): one is Summary => typeof one === 'object' && one !== null && 'ID' in one && 'To' in one && Array.isArray(one.To),
    )
    const found = all.filter((one) => one.Subject === subject && one.To.some((to) => to.Address.toLowerCase() === address.toLowerCase()))

    if (found.length > count) {
      throw new Error(`${found.length} letters "${subject}" were sent to ${address}, and ${count} were expected`)
    }

    if (found.length === count) {
      const texts: string[] = []

      for (const one of found) {
        const letter: unknown = await (await fetch(`${mailbox}/api/v1/message/${one.ID}`)).json()

        texts.push(typeof letter === 'object' && letter !== null && 'Text' in letter && typeof letter.Text === 'string' ? letter.Text : '')
      }

      return texts
    }

    await new Promise((resolve) => setTimeout(resolve, 250))
  }

  throw notMeasured(`fewer than ${count} letters "${subject}" reached ${address} in 20 s`)
}

/**
 * THE `src` OF EVERY PICTURE DRAWN INSIDE ONE PANEL, as the page holds them. A panel of a picture is asked by what it
 * draws and never by what the whole page carries: the header legitimately draws the approved picture of the same member.
 */
export async function theSourcesIn(panel: Locator): Promise<string[]> {
  return panel.locator('img').evaluateAll((drawn) => drawn.map((one) => one.getAttribute('src') ?? ''))
}
