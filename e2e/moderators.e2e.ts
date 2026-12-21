/**
 * A2: THE SUPERADMIN NAMES A MODERATOR, THE LETTER COMES, HE SETS HIS PASSWORD AND SIGNS IN, WORKS ONLY OVER THE RIGHT
 * HE WAS GIVEN, AND THE RIGHT IS TAKEN AWAY WHILE HE IS SIGNED IN (predlog e2e, phase 2).
 *
 * <p>The decisions it walks, each by its own words in the PDL (P21):
 * <ul>
 *   <li>„Nov moderator dobija pozivnicu na mejl, a lozinku postavlja sam." and „Nalog do tog trenutka nema lozinku i ne
 *       može da se prijavi." (18.09.2026)</li>
 *   <li>„Moderator vidi samo redove i entitete za koje ima pravo." (30.07.2026), which covers the main navigation: „grupa
 *       čiji su svi ekrani zatvoreni se ne crta"; and „Adresa koju čovek ne sme da otvori vodi na naslovnu stranu, a ne
 *       na poruku." (30.07.2026)</li>
 *   <li>„moderator piše odmah ono za šta ima štikliranu privilegiju, a ono za šta je nema ne može uopšte" (13.09.2026),
 *       answered 404 to somebody signed in (ADL A8).</li>
 *   <li>„„Obriši moderatora" skida ulogu i prava, a nalog ostaje." (19.09.2026), and „Nalog ostaje, skidaju se samo
 *       prava moderatora." (25.10.2026).</li>
 * </ul>
 *
 * <p><b>Three moderators with three different rights</b>, so that a right read off another moderator, or off every
 * moderator at once, is told from the right of the one asking: the new one (`entity:events`), a second one made for
 * this case (`entity:leagues`), and the seed's (`queue:results`).
 *
 * <p><b>THE SESSION AFTER A RIGHT IS TAKEN AWAY IS NOT ASSERTED.</b> No decision says whether a moderator stays signed
 * in when a box is unticked (coordinator, 08.12.2026, a boundary written into the pull request), so what is held there
 * is only that he may no longer do the thing: the write is refused (404 signed in, or 401 if the session went) and
 * nothing is written. After „Obriši moderatora" it IS asserted that he can still sign in and that his session still
 * answers, because there the decision is „Nalog ostaje".
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { aMark, dayFrom, theModerator, typed } from './support/league.ts'
import { whatWasHeard } from './support/listening.ts'
import { aFreshAddress, linksIn, THE_PORTAL_IN_A_LETTER } from './support/mailbox.ts'
import { aVisitor, open, untilItStopsTalking, type Visit } from './support/opening.ts'
import { Person } from './support/portal.ts'
import { aModeratorWith, mailWords } from './support/profile.ts'
import { theRowWith } from './support/reading.ts'
import { theAccountMenu } from './support/signingIn.ts'
import { notMeasured, readState, sessionsFolder, stackIsUp, theDay, type State } from './support/stack.ts'
import { press, shown, withVisits } from './support/visits.ts'
import { counted, words } from './support/words.ts'

const day = theDay()

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

/** The run's password, which a moderator of this case sets through his letter and signs in with. */
const password = () => state.password

/** The list of moderators on the superadmin's screen. */
const theList = (page: Page) => page.getByRole('table', { name: words('admin.moderators'), exact: true })

/** The box of one right of one moderator, in the matrix the screen draws from 1000px. */
const theBox = (page: Page, who: string, right: string) => page.getByRole('checkbox', { name: words('rights.box', { who, action: words(right) }), exact: true })

/** The way into administration in the main navigation. */
const theWayIn = (page: Page) => page.getByRole('link', { name: words('nav.admin'), exact: true })

/** The name of a cell of the table of races of the administration, „Trka, 1. trka" (E1's own). */
const raceCell = (field: string, at: number) => `${words(field)}, ${words('admin.form.raceNumber', { which: at })}`

/** What the page said that it should not have, a refusal of one address excepted (profile.e2e.ts, `quietBut`). */
function quietBut(visit: Visit, what: string, path: string) {
  const heard = whatWasHeard(visit.ears.heard()).filter((one) => !(one.startsWith('console: ') && /status of 4\d\d/.test(one) && one.includes(path)))

  expect(heard, `what the page said while ${what}`).toEqual([])
}

type Summary = { ID: string; To: { Address: string }[]; Subject?: string }

/**
 * EVERY LETTER TO ONE ADDRESS, waited for until at least one is there or twenty seconds have gone, and then read as
 * they stand: a letter that went to somebody else is an assertion about this address and never „not measured".
 */
async function theLettersTo(address: string): Promise<{ subject: string; text: string }[]> {
  const until = performance.now() + 20_000
  const query = encodeURIComponent(`to:"${address}"`)
  let found: Summary[] = []

  while (performance.now() < until) {
    const read: unknown = await (await fetch(`${state.mailbox}/api/v1/search?query=${query}`)).json()
    const listed: unknown[] = typeof read === 'object' && read !== null && 'messages' in read && Array.isArray(read.messages) ? read.messages : []

    found = listed
      .filter((one: unknown): one is Summary => typeof one === 'object' && one !== null && 'ID' in one && 'To' in one && Array.isArray(one.To))
      .filter((one) => one.To.some((to) => to.Address.toLowerCase() === address.toLowerCase()))

    if (found.length > 0) {
      break
    }

    await new Promise((resolve) => setTimeout(resolve, 250))
  }

  const letters: { subject: string; text: string }[] = []

  for (const one of found) {
    const letter: unknown = await (await fetch(`${state.mailbox}/api/v1/message/${one.ID}`)).json()
    const text = typeof letter === 'object' && letter !== null && 'Text' in letter && typeof letter.Text === 'string' ? letter.Text : ''

    letters.push({ subject: one.Subject ?? '', text })
  }

  return letters
}

/** What `GET /api/me` says of a session: the role and the rights given one by one, or the status it answered. */
async function whatTheServerSays(person: Person): Promise<{ status: number; role?: string; rights?: unknown }> {
  const answer = await person.send('GET', '/api/me')

  if (answer.status !== 200) {
    return { status: answer.status }
  }

  const read: unknown = answer.json()
  const role = typeof read === 'object' && read !== null && 'role' in read && typeof read.role === 'string' ? read.role : undefined
  const rights = typeof read === 'object' && read !== null && 'rights' in read ? read.rights : undefined

  return { status: 200, role, rights }
}

/** An event as the administration's route takes it (`support/league.ts`, `anEvent`). */
const anEventNamed = (name: string) => ({
  name,
  date: dayFrom(day, 25),
  placeId: null,
  city: 'Beograd',
  country: 'RS',
  kind: 'race',
  featured: false,
  description: '',
  link: '',
})

/** Whether the public calendar serves an event of that name. */
async function theCalendarHolds(name: string): Promise<boolean> {
  const read: unknown = (await new Person(state.backend).send('GET', '/api/events')).json()

  return (Array.isArray(read) ? read : []).some((one: unknown) => typeof one === 'object' && one !== null && 'name' in one && one.name === name)
}

/**
 * A LEAGUE AS THE ADMINISTRATION'S ROUTE TAKES IT, for the season the day allows (the seed's way: „the running one or
 * the next", worked out by the server), and what the route answered to the last attempt.
 */
async function aLeagueBy(person: Person, mark: string) {
  const asked = (season: number) => person.send('POST', '/api/leagues', { name: `E2e Adva liga ${mark}`, slug: `e2e-adva-${mark}`, season })
  let answer = await asked(Number(day.slice(0, 4)))

  for (const later of [1, 2]) {
    if (answer.status !== 400 || !answer.text.includes('theSeasonIsNotThisOneOrTheNext')) {
      break
    }

    answer = await asked(Number(day.slice(0, 4)) + later)
  }

  return answer
}

/** Where a page ended, without the slash on the end. */
const whereItEnded = (visit: Visit) => new URL(visit.page.url()).pathname.replace(/\/$/, '')

test('A2: the superadmin names a moderator, his letter sets his password, he works only over the right he was given, and loses it while signed in', async ({ browser }) => {
  test.setTimeout(300_000)

  const mark = aMark()
  const first = 'E2e'
  const last = `Novi${mark}`
  const who = `${first} ${last}`
  /* HIS ADDRESS IS NOT THE FIRST OF THE LIST, which is ordered by the address (`ModeratorApi`): the seed's moderator
     and the second one of this case are `moderator-...`, and `novi-...` comes after them. */
  const email = aFreshAddress('novi')
  const seeds = theModerator(state)
  const adminVisit = await aVisitor(browser, state, 'superadmin')
  const his = await aVisitor(browser, state)

  await withVisits([adminVisit, his], async () => {
    /* THE SUPERADMIN NAMES HIM ON THE SCREEN OF MODERATORS. */
    await open(adminVisit, `${state.portal}/sr/administracija/moderatori`)
    await press(adminVisit.page.getByRole('button', { name: words('admin.form.new.moderators'), exact: true }))

    const form = adminVisit.page.getByRole('form', { name: words('admin.form.new.moderators') })
    const typedIn = { firstName: first, lastName: last, email }

    await form.getByLabel(words('admin.field.firstName'), { exact: true }).fill(first)
    await form.getByLabel(words('admin.field.lastName'), { exact: true }).fill(last)
    await form.getByLabel(words('admin.field.email'), { exact: true }).fill(email)

    const [invited] = await Promise.all([
      adminVisit.page.waitForResponse((one) => new URL(one.url()).pathname === '/api/moderators' && one.request().method() === 'POST'),
      form.getByRole('button', { name: words('form.submit'), exact: true }).click(),
    ])

    expect(invited.status(), 'what POST /api/moderators answered through nginx').toBe(201)
    expect(new URL(invited.url()).origin, 'the invitation did not go through nginx').toBe(new URL(state.portal).origin)
    expect(invited.request().postDataJSON(), 'what the screen sent to name him').toEqual(typedIn)

    const made: unknown = await invited.json()
    const id = typeof made === 'object' && made !== null && 'id' in made && typeof made.id === 'number' ? made.id : undefined

    if (id === undefined) {
      throw notMeasured(`POST /api/moderators answered no id: ${JSON.stringify(made)}`)
    }

    await untilItStopsTalking(adminVisit)
    await press(adminVisit.page.getByRole('button', { name: words('admin.form.back'), exact: true }))
    await expect(theRowWith(theList(adminVisit.page), last), 'the list does not show the moderator who was named').toHaveCount(1)
    await expect(theRowWith(theList(adminVisit.page), last, words('rights.none')).first(), 'the new moderator is not shown without a right').toBeAttached()

    /* THE LETTER: ONE, TO HIM, WITH ONE LINK OF THE PORTAL. */
    const letters = await theLettersTo(email)

    expect(letters.map((one) => one.subject), 'the invitations that reached his address').toEqual([mailWords('invitedAsAModerator.subject')])

    const [letter] = letters
    const links = letter === undefined ? [] : linksIn({ to: email, subject: letter.subject, text: letter.text })

    expect(links, 'the invitation does not carry exactly one link').toHaveLength(1)

    const link = new URL(links[0] ?? 'http://nowhere.invalid/')

    expect(link.origin, 'the invitation does not carry the address the backend was given').toBe(THE_PORTAL_IN_A_LETTER)

    /* UNTIL THE LINK IS SPENT HE CANNOT SIGN IN, with the very password that signs him in afterwards. */
    expect((await new Person(state.backend).send('POST', '/api/sign-in', { email, password: password() })).status, 'a moderator who has not set his password signed in').toBe(401)

    /* HE SETS HIS PASSWORD THROUGH THE LINK, ON THE SCREEN. */
    his.ears.aLoadingBegins()
    await his.page.goto(`${state.portal}${link.pathname}${link.search}${link.hash}`)
    await shown(his.page.getByRole('heading', { level: 1, name: words('newPassword.title') }))
    await his.page.getByLabel(words('newPassword.password'), { exact: true }).fill(password())
    await his.page.getByLabel(words('newPassword.passwordRepeat'), { exact: true }).fill(password())

    const [set] = await Promise.all([
      his.page.waitForResponse((one) => new URL(one.url()).pathname === '/api/password-reset' && one.request().method() === 'POST'),
      his.page.getByRole('button', { name: words('newPassword.submit') }).click(),
    ])

    expect(set.status(), 'what POST /api/password-reset answered to his invitation').toBe(204)

    /* AND SIGNS IN THROUGH THE FORM, spaced from any other case's sign-in by the gap nginx allows (`signingIn.ts`). */
    await open(his, `${state.portal}/sr/prijava`)
    await his.page.waitForTimeout(6_500)
    await his.page.getByLabel(words('signIn.email')).fill(email)
    await his.page.getByLabel(words('signIn.password'), { exact: true }).fill(password())

    const [signed] = await Promise.all([
      his.page.waitForResponse((one) => new URL(one.url()).pathname === '/api/sign-in' && one.request().method() === 'POST'),
      his.page.getByRole('button', { name: words('signIn.submit') }).click(),
    ])

    if (signed.status() === 429) {
      throw notMeasured('nginx refused the sign-in with 429')
    }

    expect(signed.status(), 'the password he set through his invitation does not sign him in').toBe(204)
    await shown(theAccountMenu(his.page), 'the page does not draw him signed in')
    await untilItStopsTalking(his)

    /* HIS OWN SESSION, as the browser holds it, so that what is asked of the server below is asked as HIM. */
    const folder = sessionsFolder(day)

    mkdirSync(folder, { recursive: true })

    const sessionFile = join(folder, `a2-${mark}.json`)

    await his.context.storageState({ path: sessionFile })

    const him = Person.fromTheSessionIn(state.backend, sessionFile)

    expect(await whatTheServerSays(him), 'what the server says of him before he is given a right').toEqual({ status: 200, role: 'moderator', rights: [] })

    /* THE SECOND MODERATOR, WITH ANOTHER RIGHT, and the seed's with a third. Made only now, through the routes: made before
       him, a fault of the invitation would stop the case in its setting instead of at the assertion about HIS letter. */
    const second = await aModeratorWith(state, 'entity:leagues')

    /* WITHOUT A RIGHT: no way into administration, and its address sends him to the front page. */
    await open(his, `${state.portal}/sr`)
    await expect(theWayIn(his.page), 'a moderator with no right is shown the way into administration').toHaveCount(0)
    await open(his, `${state.portal}/sr/administracija/dogadjaji`)
    expect(whereItEnded(his), 'a moderator with no right was let into the screen of events').toBe('/sr')

    /* THE SUPERADMIN TICKS „uređivanje događaja" FOR HIM, AND FOR NOBODY ELSE. */
    const [ticked] = await Promise.all([
      adminVisit.page.waitForResponse((one) => new URL(one.url()).pathname === `/api/moderators/${String(id)}` && one.request().method() === 'PUT'),
      press(theBox(adminVisit.page, who, 'rights.action.entity.events')),
    ])

    expect(ticked.status(), 'what PUT /api/moderators/{id} answered to the box').toBe(200)
    expect(ticked.request().postDataJSON(), 'what the box sent').toEqual({ rights: ['entity:events'] })
    await untilItStopsTalking(adminVisit)
    await expect(theRowWith(theList(adminVisit.page), last, counted('rights.granted', 1)).first(), 'his row does not count the one right').toBeAttached()

    expect(await whatTheServerSays(him), 'what the server says of him once he is given a right').toEqual({ status: 200, role: 'moderator', rights: ['entity:events'] })

    /* WITH IT: the routes of the events, and not the screen of leagues. The way in is not shown to him since phase 4 of
       „Događaji”: the box of the events opens no screen until the rights are carried over by page (the boundary below). */
    await open(his, `${state.portal}/sr`)
    await expect(theWayIn(his.page), 'a moderator whose only box is the events is shown the way into administration').toHaveCount(0)
    await open(his, `${state.portal}/sr/administracija/lige`)
    expect(whereItEnded(his), 'a moderator over the events was let into the screen of leagues').toBe('/sr')
    /* A BOUNDARY SINCE PHASE 4 OF „DOGAĐAJI” (21.12.2026), written down and not decided: the address of the events is the
       screen „Događaji”, the superadmin's alone until the rights are carried over by page (the plan of 20.12.2026, „Jedno pravo
       po strani”), so the box opens the routes below and not the screen. There are no moderators (owner, 20.12.2026). */
    await open(his, `${state.portal}/sr/administracija/dogadjaji`)
    expect(whereItEnded(his), 'a moderator over the events was let into the screen „Događaji”, which is the superadmin\'s alone').toBe('/sr')

    /* HE WRITES WHAT HE MAY, AND NOT WHAT HE MAY NOT; THE OTHER TWO THE OTHER WAY ROUND. */
    expect((await him.send('POST', '/api/events', anEventNamed(`E2e Adva njegov ${mark}`))).status, 'the moderator over the events could not make an event').toBe(201)
    expect((await aLeagueBy(him, `${mark}a`)).status, 'the moderator over the events made a league').toBe(404)
    expect((await second.person.send('POST', '/api/events', anEventNamed(`E2e Adva drugi ${mark}`))).status, 'the moderator over the leagues made an event').toBe(404)
    expect((await aLeagueBy(second.person, `${mark}b`)).status, 'the moderator over the leagues could not make a league').toBe(201)
    expect((await seeds.send('POST', '/api/events', anEventNamed(`E2e Adva treci ${mark}`))).status, 'the moderator over the queue of results made an event').toBe(404)

    /* THE RIGHT IS TAKEN AWAY WHILE HE IS SIGNED IN, with the form of a new event open on his screen. */
    const eventName = `E2e Adva oduzeto ${mark}`

    await press(his.page.getByRole('button', { name: words('admin.form.new.events'), exact: true }))

    const eventForm = his.page.getByRole('form', { name: words('admin.form.new.events') })

    await eventForm.getByLabel(words('admin.field.eventName'), { exact: true }).fill(eventName)
    await eventForm.getByLabel(words('admin.field.date'), { exact: true }).fill(typed(dayFrom(day, 25)))
    await eventForm.getByLabel(words('admin.field.city'), { exact: true }).fill('Beograd')
    await press(his.page.getByRole('listbox', { name: words('form.places') }).getByRole('option').first())
    await press(eventForm.getByRole('button', { name: words('admin.form.new.races'), exact: true }))
    await eventForm.getByLabel(raceCell('admin.field.raceName', 1), { exact: true }).fill(eventName)
    await eventForm.getByLabel(raceCell('admin.field.distanceKm', 1), { exact: true }).fill('10')

    const [untick] = await Promise.all([
      adminVisit.page.waitForResponse((one) => new URL(one.url()).pathname === `/api/moderators/${String(id)}` && one.request().method() === 'PUT'),
      press(theBox(adminVisit.page, who, 'rights.action.entity.events')),
    ])

    expect(untick.status(), 'what PUT /api/moderators/{id} answered to the box taken off').toBe(200)
    expect(untick.request().postDataJSON(), 'what the box taken off sent').toEqual({ rights: [] })
    await untilItStopsTalking(adminVisit)
    await expect(theRowWith(theList(adminVisit.page), last, words('rights.none')).first(), 'his row still counts a right').toBeAttached()

    /* HE SAVES THE FORM HE OPENED WHILE HE HELD THE RIGHT: refused, and nothing is written. What the screen says over
       the refusal is not asserted (no decision names its words). */
    const [saved] = await Promise.all([
      his.page.waitForResponse((one) => new URL(one.url()).pathname === '/api/events' && one.request().method() === 'POST'),
      eventForm.getByRole('button', { name: words('form.submit'), exact: true }).click(),
    ])

    expect([401, 404], `the event he saved after the right was taken away was answered ${String(saved.status())}`).toContain(saved.status())
    expect(await theCalendarHolds(eventName), 'the event he saved after the right was taken away was written').toBe(false)

    /* HIS NEXT REQUEST, WITH THE SAME SESSION, IS REFUSED AS WELL. */
    const again = await him.send('POST', '/api/events', anEventNamed(`E2e Adva posle ${mark}`))

    expect([401, 404], `an event he asked for after the right was taken away was answered ${String(again.status)}`).toContain(again.status)
    console.log(`e2e ${day}: A2, the save of the open form after the right was taken away answered ${String(saved.status())}, the next request ${String(again.status)}`)

    const after = await whatTheServerSays(him)

    if (after.status === 200) {
      expect(after.rights, 'the server still gives him the right that was taken away').toEqual([])
    }

    /* THE SCREEN: the address sends him to the front page and the way in is gone. */
    await open(his, `${state.portal}/sr/administracija/dogadjaji`)
    expect(whereItEnded(his), 'a moderator whose right was taken away was let into the screen of events').toBe('/sr')
    await expect(theWayIn(his.page), 'a moderator whose right was taken away is still shown the way into administration').toHaveCount(0)
    quietBut(his, 'he was named, signed in, worked and lost his right', '/api/events')

    /* „OBRIŠI MODERATORA": THE SECOND ONE, AND HIS ACCOUNT STAYS. A THIRD ONE, THE SEED'S, HOLDS WHAT HE HELD BEFORE
       (PENDING, PR 900, medium: a statement that took the ticks of every moderator and not of the one named left the
       case green). He is read before and after, so that a seed that held nothing would not pass for a right that was kept. */
    const seedsBefore = await whatTheServerSays(seeds)

    expect(seedsBefore, 'the moderator of the seed does not hold the one right the case relies on').toEqual({ status: 200, role: 'moderator', rights: ['queue:results'] })
    await open(adminVisit, `${state.portal}/sr/administracija/moderatori`)
    await press(adminVisit.page.getByRole('button', { name: words('admin.form.deleteNamed', { name: second.name }), exact: true }))

    const [gone] = await Promise.all([
      adminVisit.page.waitForResponse((one) => /^\/api\/moderators\/\d+$/.test(new URL(one.url()).pathname) && one.request().method() === 'DELETE'),
      press(adminVisit.page.getByRole('dialog', { name: words('admin.moderatorDeleteAsk') }).getByRole('button', { name: words('admin.form.delete'), exact: true })),
    ])

    expect(gone.status(), 'what DELETE /api/moderators/{id} answered').toBe(204)
    await untilItStopsTalking(adminVisit)
    await expect(theRowWith(theList(adminVisit.page), second.name.split(' ')[1] ?? second.name), 'the deleted moderator is still on the list').toHaveCount(0)
    await expect(theRowWith(theList(adminVisit.page), last), 'deleting another moderator took this one off the list').toHaveCount(1)

    const stripped = await whatTheServerSays(second.person)

    expect(stripped.status, 'the session of the deleted moderator was ended, while his account stays').toBe(200)
    expect(stripped.role, 'the deleted moderator is still a moderator').not.toBe('moderator')
    expect((await aLeagueBy(second.person, `${mark}c`)).status, 'the deleted moderator still made a league').toBe(404)
    expect(await whatTheServerSays(seeds), 'deleting one moderator took the right of another').toEqual(seedsBefore)

    const signsInAgain = await new Person(state.backend).send('POST', '/api/sign-in', { email: second.email, password: password() })

    expect(signsInAgain.status, 'the deleted moderator can no longer sign in, while his account stays').toBe(204)
    expect(whatWasHeard(adminVisit.ears.heard()), 'what the screen of moderators said to the superadmin').toEqual([])
  })
})
