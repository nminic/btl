/**
 * N12, D8 AND E5: WHAT CANNOT BE UNDONE, AND WHERE ITS CONSEQUENCE HAS TO ARRIVE (predlog e2e, phase 3).
 *
 * <p><b>The decisions, by their text</b> (PDL and ADL, searched for, never by line):
 * <ul>
 *   <li>PDL 20.11.2026: „Izuzetak: nalog koji nikad nije postao član briše se sam, dugmetom na kraju strane „Moja
 *       članarina”.”, the owner: „jednostavno da se obriše član kao da nikad nije ni registrovan”; „Prozor nosi samo
 *       „Obriši nalog?” i „Ovo ne može da se vrati.”. Posle brisanja portal odjavi člana i otvori naslovnu sa porukom
 *       [...]”; „Mejl posle brisanja se ne šalje.” - N12;</li>
 *   <li>PDL 03.10.2026: „hoću i da imam pravo da ga izbrišem potpuno pri čemu se onda brišu svi njegovi rezultati”; PDL
 *       11.08.2026, „Arhiviranih takmičara nema.”: „obrisan zauvek, sa profilom i sa rezultatima (gde god se ime
 *       pominjalo, stoji anonimizovan zapis)”; ADL 06.09.2026: „Zamenski tekst je `<Obrisani član>`”; PDL „Kod izričitog
 *       brisanja mora se ukloniti i članski broj”; ADL 31.07.2026: „Rupe se ne pune: brisanje na zahtev prekida vezu
 *       broja i osobe, ali broj ostaje potrošen”; PDL 18.10.2026, „Raskid para: ime u nominativu”: „kad administrator
 *       obriše člana: „Vaš trkački par za sezonu [godina] je raskinut, jer je nalog vašeg partnera obrisan.”” (since
 *       21.11.2026 in „ti”, PDL „Na sajtu se ne persira”) - D8;</li>
 *   <li>PDL 24.08.2026: „Brisanje trke odnosi i njene rezultate.”, „Rezultati se uklanjaju po identitetu trke, na svakom
 *       putu kojim trka nestaje.”; PDL 11.08.2026: „Obrisan događaj nosi sa sobom sve svoje trke”; „Član se ne obaveštava
 *       kad mu rezultat nestane sa obrisanom trkom.”; PDL 28.09.2026: „Brisanje događaja radi odmah, ali pre brisanja pita
 *       sa brojem: koliko rezultata odlazi zajedno sa događajem.” - E5.</li>
 * </ul>
 *
 * <p><b>N12 IS NOT „A MEMBER DELETES HIMSELF”</b>, which is how the row of the proposal reads: the button is only for an
 * account that never became a member, so N12 measures both sides of `mayLeave` (coordinator, 09.12.2026, approving the
 * reading derived from the decision of 20.11.2026). A member with a number, standing or lapsed, has no button and the
 * route answers him 404. Such an account is on no public screen, so the public screens are measured in D8.
 *
 * <p><b>The public screens are not a list</b> (`support/everywhere.ts`): every address of the router a visitor opens,
 * opened for this case's records, read for what it draws and for what the server handed it. Before the deletion the
 * case finds where the deleted member stood and where a third member stands; after it, the deleted one stands nowhere and
 * the third one on the very same screens, with the same link to his profile.
 *
 * <p><b>What is not measured here, named:</b> the line in the server's log a deletion should leave (PDL 20.11.2026,
 * „Brisanje naloga ostavlja jedan red u logu servera”), a decision without a guard until the portal carries out
 * PENDING NIZAK 6; the ducats of a deleted run; the standing of a league whose race is deleted (the case's race is in
 * no league); a frozen season, which is the journey's (`journey.e2e.ts`, at 16:30 on 1 January 2028).
 */
import { expect, test, type Page } from '@playwright/test'
import { whatItSaid } from './support/answers.ts'
import { aFeeMember } from './support/fee.ts'
import { hisInbox, holding } from './support/inbox.ts'
import { aCountedResult, aMark, aPaidMember, anEvent, dayFrom, theSuperadmin, type Member } from './support/league.ts'
import { aFreshAddress } from './support/mailbox.ts'
import { aVisitor, aVisitorWith, open, untilItStopsTalking } from './support/opening.ts'
import { Person } from './support/portal.ts'
import { register, signIn } from './support/seed.ts'
import { holdsTheNumber, whatEveryPublicScreenSays, whereItIsDrawn, whereItStands, type Everywhere, type Filling } from './support/everywhere.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { theRowWith } from './support/reading.ts'
import { theRosterScreen, theWindow } from './support/roster.ts'
import { press, quiet, shown, theResultsOfTheEvent, withVisits } from './support/visits.ts'
import { counted, words } from './support/words.ts'

const day = theDay()

let state: State

test.describe.configure({ timeout: 600_000 })

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

function made(what: string, answer: { status: number; text: string }) {
  if (answer.status < 200 || answer.status > 299) {
    throw notMeasured(`${what} answered ${answer.status}: ${answer.text.slice(0, 300)}`)
  }
}

/** What `GET /api/me` says of the reader of a session, and its status. */
async function whoHeIs(person: Person): Promise<{ status: number; me: Record<string, unknown> }> {
  const answer = await person.send('GET', '/api/me')
  const read: unknown = answer.status === 200 ? answer.json() : null

  return { status: answer.status, me: typeof read === 'object' && read !== null ? { ...read } : {} }
}

/** How many letters the mail catcher holds for an address. */
async function lettersTo(address: string): Promise<number> {
  const read: unknown = await (await fetch(`${state.mailbox}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`)).json()

  return typeof read === 'object' && read !== null && 'messages' in read && Array.isArray(read.messages) ? read.messages.length : -1
}

/** The roster of the administration as text, which is where an account that never paid stands (`GET /api/roster`, phase 5d). */
async function onTheRoster(): Promise<string> {
  return (await theSuperadmin(state).send('GET', '/api/roster')).text
}

test('N12: an account that never became a member deletes itself at the end of „Moja članarina”, is gone from the sign in and the administration, and may register again; a member with a number may not', async ({ browser }) => {
  /* THE THIRD ONE IS REGISTERED JUST BEFORE THE ONE WHO LEAVES, so his account is the one next to it, and THE LEAVER IS
     ASKED ABOUT HIMSELF: a route that deleted the account beside the asker's deletes the third one. */
  const third = await aFeeMember(state, 'Ostaje', { from: 'abroad', paid: 'never' })
  const leaver = await aFeeMember(state, 'Odlazi', { from: 'abroad', paid: 'never' })
  const lapsed = await aFeeMember(state, 'Istekao', { from: 'abroad', paid: 'lapsed' })
  const standing = await aPaidMember(state, 'Stoji')

  for (const [who, person, may] of [
    ['the account that never paid', leaver.person, true],
    ['the third account that never paid', third.person, true],
    ['a member who stands', standing.person, false],
    ['a member whose season lapsed, who holds a number', lapsed.person, false],
  ] as const) {
    expect((await whoHeIs(person)).me.mayLeave, `the server does not say whether ${who} may leave as the decision does`).toBe(may)
  }

  const lettersBefore = await lettersTo(leaver.email)
  const his = await aVisitorWith(browser, state, leaver.session)
  const members = [await aVisitorWith(browser, state, standing.session), await aVisitorWith(browser, state, lapsed.session)]

  await withVisits([his, ...members], async () => {
    /* THE TWO WITH A NUMBER ARE OFFERED NOTHING. */
    for (const one of members) {
      await open(one, `${state.portal}/sr/moja-clanarina`)
      await expect(one.page.getByRole('button', { name: words('membership.deleteAccount'), exact: true }), 'a member with a number is offered to delete his account').toHaveCount(0)
      quiet(one, 'a member with a number read „Moja članarina"')
    }

    await open(his, `${state.portal}/sr/moja-clanarina`)
    await press(his.page.getByRole('button', { name: words('membership.deleteAccount'), exact: true }))

    const sheet = his.page.getByRole('dialog', { name: words('membership.deleteAccountAsk'), exact: true })

    await expect(sheet, 'the sheet does not say it cannot be undone').toContainText(words('membership.deleteAccountFinal'))

    const [gone] = await Promise.all([
      his.page.waitForResponse((one) => new URL(one.url()).pathname === '/api/me' && one.request().method() === 'DELETE'),
      press(sheet.getByRole('button', { name: words('membership.deleteAccount'), exact: true })),
    ])

    expect(gone.status(), `what the deletion was answered: ${await whatItSaid(gone)}`).toBe(204)
    await shown(his.page.getByText(words('home.accountDeleted'), { exact: true }), 'the front page does not say the account is deleted')
    expect(new URL(his.page.url()).pathname, 'the deleted account was not taken to the front page').toBe('/sr')
    await untilItStopsTalking(his)
    quiet(his, 'the account deleted itself')
  })

  /* GONE FROM THE SIGN IN: answered as an address nobody ever registered with, and his session answers nobody. */
  const nobody = await signIn(new Person(state.backend), aFreshAddress('nikad'))
  const him = await signIn(new Person(state.backend), leaver.email)

  expect(him.status, 'the deleted account still signs in').not.toBe(204)
  expect(`${him.status} ${him.text}`, 'the deleted account is refused otherwise than an address nobody registered with').toBe(`${nobody.status} ${nobody.text}`)
  expect((await whoHeIs(leaver.person)).status, 'the session of the deleted account still answers somebody').toBe(401)

  /* THE THIRD ONE, BESIDE HIM, IS UNTOUCHED, and so are the two with a number. */
  expect((await signIn(new Person(state.backend), third.email)).status, 'the account registered just before the deleted one no longer signs in').toBe(204)

  for (const [who, person] of [
    ['the third account', third.person],
    ['the member who stands', standing.person],
    ['the lapsed member', lapsed.person],
  ] as const) {
    expect((await whoHeIs(person)).status, `${who} is gone with the deleted account`).toBe(200)
  }

  /* THE ADMINISTRATION: the roster no longer holds him, and still holds the third one. */
  const listed = await onTheRoster()

  expect(listed, 'the roster still holds the deleted account').not.toContain(leaver.firstName)
  expect(listed, 'the roster lost the third account').toContain(third.firstName)

  /* THE TWO WITH A NUMBER, ASKED STRAIGHT: the route answers what an address that is not there answers, and both stay. */
  for (const [who, person] of [
    ['the member who stands', standing.person],
    ['the lapsed member', lapsed.person],
  ] as const) {
    const refused = await person.send('DELETE', '/api/me')

    expect(refused.status, `${who} deleted his own account`).toBe(404)
    expect((await whoHeIs(person)).status, `${who} is gone after a refused deletion`).toBe(200)
  }

  /* NO LETTER: what he had before the deletion is all he has. */
  await new Promise((resolve) => setTimeout(resolve, 3_000))
  expect(await lettersTo(leaver.email), 'a letter was sent to the deleted account').toBe(lettersBefore)

  /* „KAO DA NIKAD NIJE NI REGISTROVAN”: his address registers again. Derived from the owner's words of 20.11.2026 and not
     a decision of its own (coordinator, 09.12.2026). */
  const again = await register(new Person(state.backend), { day: state.day, backend: state.backend, mailbox: state.mailbox }, leaver.email, `${leaver.firstName}Ponovo`)

  expect(again.status, `the address of the deleted account could not register again: ${again.text.slice(0, 300)}`).toBeLessThan(300)
})

/** A member's runs as his profile serves them: the ids of their races. */
async function hisRaces(member: Member): Promise<number[]> {
  const read: unknown = (await new Person(state.backend).send('GET', `/api/competitors/${member.memberNumber}/results`)).json()

  return (Array.isArray(read) ? read : [])
    .map((one: unknown) => (typeof one === 'object' && one !== null && 'raceId' in one ? Number(one.raceId) : -1))
    .sort((a, b) => a - b)
}

/** A rating with a comment the member writes on an event he ran, approved by the superadmin through the queue's route. */
async function anApprovedComment(member: Member, eventId: number, text: string): Promise<void> {
  made(`the comment of ${member.name}`, await member.person.send('POST', '/api/comments', { eventId, organisation: 4, value: 4, ambience: 4, body: text }))

  const admin = theSuperadmin(state)
  const queue: unknown = (await admin.send('GET', '/api/verification')).json()
  const waiting = (Array.isArray(queue) ? queue : []).find(
    (one: unknown) => typeof one === 'object' && one !== null && 'queue' in one && one.queue === 'comments' && 'memberNumber' in one && one.memberNumber === member.memberNumber && 'body' in one && one.body === text,
  )
  const id: unknown = typeof waiting === 'object' && waiting !== null && 'id' in waiting ? waiting.id : undefined

  if (typeof id !== 'number') {
    throw notMeasured(`the comment of ${member.name} does not wait in the queue of comments`)
  }

  made(`approving the comment of ${member.name}`, await admin.send('POST', `/api/verification/${String(id)}/decision`, { approved: true, reason: '' }))
}

/** A pair: he asks, she accepts, and the season the route made it for. */
async function aPair(man: Member, woman: Member): Promise<number> {
  const asking = await man.person.send('POST', '/api/pairs', { memberNumber: woman.memberNumber })

  made(`${man.name} asking ${woman.name}`, asking)

  const read: unknown = asking.json()
  const accepted = await woman.person.send('PUT', `/api/pairs/${String(typeof read === 'object' && read !== null && 'id' in read ? read.id : '')}`, { accepted: true })

  made(`${woman.name} accepting ${man.name}`, accepted)

  const pair: unknown = accepted.json()

  return typeof pair === 'object' && pair !== null && 'season' in pair && typeof pair.season === 'number' ? pair.season : -1
}

/** The first name of a member of a case, which carries his mark and is given to nobody else in the run. */
const firstNameOf = (member: Member) => member.name.split(' ')[0] ?? member.name

test('D8: the superadmin deletes a member with results, and he is gone from every public screen, for a visitor and for a member, while the member beside him stays on every screen he stood on; his comment is anonymised, his partner is told, and his number is never given again', async ({ browser }) => {
  const mark = aMark()
  const event = await anEvent(state, `E2e Brisanje ${mark}`, dayFrom(day, -6), [
    { name: `Brisanje deset ${mark}`, date: dayFrom(day, -6), kind: 'length', distanceKm: 10, ascentM: 0, descentM: 0 },
  ])
  const race = event.races[0]

  if (race === undefined) {
    throw notMeasured('the event of D8 was made without its race')
  }

  /* PAID IN THIS ORDER: his partner, the member who stays, and he LAST, so his number is the highest ever given and the
     one beside his is the member who stays. */
  const partner = await aPaidMember(state, 'Partnerka', { gender: 'F' })
  const stays = await aPaidMember(state, 'Ostaje')
  const gone = await aPaidMember(state, 'Brise')

  await aCountedResult(state, stays, race.id, 10, 3300)
  await aCountedResult(state, gone, race.id, 10, 3000)
  await anApprovedComment(stays, event.id, `Ostaje komentar ${mark}`)
  await anApprovedComment(gone, event.id, `Brise komentar ${mark}`)

  const season = await aPair(gone, partner)
  const filling: Filling = {
    memberNumber: gone.memberNumber,
    event: event.slug,
    date: event.date,
    league: state.facts.league?.slug ?? '',
    ...(state.facts.team === undefined ? {} : { team: state.facts.team.slug }),
  }
  const hisProfile = [
    { path: 'takmicar/:memberNumber', address: `${state.portal}/sr/takmicar/${stays.memberNumber}` },
    { path: 'takmicar/:memberNumber/priznanja', address: `${state.portal}/sr/takmicar/${stays.memberNumber}/priznanja` },
  ]
  const readers: [string, string | undefined][] = [
    ['a visitor', undefined],
    ['a member', state.roles.standing],
  ]

  if (state.roles.standing === undefined) {
    throw notMeasured(`the seed made no standing member on ${day}: ${JSON.stringify(state.refused)}`)
  }

  const goneName = firstNameOf(gone)
  const staysName = firstNameOf(stays)
  const before: Record<string, Everywhere> = {}

  for (const [reader, session] of readers) {
    before[reader] = await whatEveryPublicScreenSays(browser, state, session, filling, hisProfile)

    const read = before[reader]
    const his = whereItStands(read, (said) => said.includes(goneName))

    /* THE SETTING, AND NOT YET THE CASE: he stands on his own profile and on the page of his event before he is deleted. */
    for (const must of [`${state.portal}/sr/kalendar/${event.slug}`, `${state.portal}/sr/takmicar/${gone.memberNumber}`]) {
      if (!his.includes(must)) {
        throw notMeasured(`${reader} does not read ${gone.name} at ${must} before he is deleted: he stands at ${JSON.stringify(his)}`)
      }
    }

    /* THE MEMBER WHO STAYS IS DRAWN, and not only served (PENDING, PR 904, medium 2): the menu of the account serves every
       member's name to a member on every screen, so „he stands there" read off the bodies held even where the page drew
       no result at all. On the page of the event he ran and on his own profile a counted run and its runner are drawn on
       every day of the suite, so that is asked, and every other screen he is drawn on is compared after the deletion. */
    const drawnAt = whereItIsDrawn(read, (drawn) => drawn.includes(staysName))

    expect(
      [`${state.portal}/sr/kalendar/${event.slug}`, `${state.portal}/sr/takmicar/${stays.memberNumber}`].filter((must) => !drawnAt.includes(must)),
      `${reader} is not drawn the member who stays where his run and his profile are: he is drawn at ${JSON.stringify(drawnAt)}`,
    ).toEqual([])
    test.info().annotations.push({ type: 'found', description: `${reader} is drawn ${stays.name} at ${drawnAt.map((one) => new URL(one).pathname).join(', ')}` })
  }

  if (JSON.stringify(await hisRaces(gone)) !== JSON.stringify([race.id])) {
    throw notMeasured(`the profile of ${gone.name} does not serve his run before he is deleted`)
  }

  const inboxOfStays = (await hisInbox(stays.person)).length
  const desk = await aVisitor(browser, state, 'superadmin')

  await withVisits([desk], async () => {
    /* „OBRIŠI PROFIL" STANDS IN THE COLUMN AKCIJE OF HIS ROW on the screen Takmičari, named by its action and by whose it is, and asks
       „Obriši profil?" before it sends (phase 5c, owner, 21.12.2026, N7), through the route the screen Članovi sent. */
    const table = await theRosterScreen(desk, state, goneName)
    const row = theRowWith(table, goneName)

    await press(row.getByRole('button', { name: words('rosterScreen.actionOf', { action: words('rosterScreen.deleteProfile'), name: gone.name }), exact: true }))

    const sheet = theWindow(desk.page, words('rosterScreen.deleteProfileAsk'))
    const [deleted] = await Promise.all([
      desk.page.waitForResponse((one) => new URL(one.url()).pathname === `/api/competitors/${gone.memberNumber}` && one.request().method() === 'DELETE'),
      press(sheet.getByRole('button', { name: words('admin.form.delete'), exact: true })),
    ])

    expect(deleted.status(), `what the deletion of the member was answered: ${await whatItSaid(deleted)}`).toBe(204)
    await shown(desk.page.getByText(words('admin.memberGone'), { exact: true }), 'the screen does not say the member is deleted')
    await expect(row, 'the deleted member is still a row of the members').toHaveCount(0)
    quiet(desk, 'the superadmin deleted a member')
  })

  for (const [reader, session] of readers) {
    const after = await whatEveryPublicScreenSays(browser, state, session, filling, hisProfile)
    const was = before[reader]

    if (was === undefined) {
      throw notMeasured(`${reader} read nothing before the deletion`)
    }

    /* HE STANDS NOWHERE: not his name, and not his number, except in the address of his own profile, which the reader
       typed and which the screen may say back. */
    expect(whereItStands(after, (said) => said.includes(goneName)), `${reader} still reads the deleted member's name`).toEqual([])
    expect(
      after.read.filter((one) => !one.path.startsWith('takmicar/:memberNumber') || one.address.includes(stays.memberNumber)).filter((one) => holdsTheNumber(one.said, gone.memberNumber)).map((one) => one.address),
      `${reader} still reads the deleted member's number`,
    ).toEqual([])

    /* HIS PROFILE IS AN ADDRESS THE PORTAL NO LONGER HAS, and such an address ends on the front page (the owner,
       30.07.2026, `NotFound.tsx`); before the deletion it was his profile. */
    const hisOwn = after.read.filter((one) => one.path.startsWith('takmicar/:memberNumber') && one.address.includes(gone.memberNumber))

    expect(hisOwn.map((one) => one.landed), `${reader} opening the profile of the deleted member does not end on the front page`).toEqual(hisOwn.map(() => '/sr'))
    expect(was.read.filter((one) => hisOwn.some((his) => his.address === one.address)).map((one) => one.landed.replace(/(\/takmicar\/[0-9]{6})-[^/]*/, '$1')), `${reader} did not read the profile of the member before he was deleted`).toEqual(
      hisOwn.map((one) => new URL(one.address).pathname),
    )

    /* THE MEMBER BESIDE HIM IS DRAWN WHERE HE WAS DRAWN, with the link to his profile, on every screen that is still the
       screen it was: asked of what the pages draw, since the bodies of the answers name him on every screen of a member. */
    const still = (everywhere: Everywhere): Everywhere => ({ ...everywhere, read: everywhere.read.filter((one) => !hisOwn.some((his) => his.address === one.address)) })

    expect(whereItIsDrawn(still(after), (drawn) => drawn.includes(staysName)), `${reader} is no longer drawn the member who stays where he was drawn`).toEqual(
      whereItIsDrawn(still(was), (drawn) => drawn.includes(staysName)),
    )
    expect(
      whereItIsDrawn(still(after), (drawn) => drawn.includes(`/takmicar/${stays.memberNumber}`)),
      `${reader} is no longer drawn the link to the member who stays where it was drawn`,
    ).toEqual(whereItIsDrawn(still(was), (drawn) => drawn.includes(`/takmicar/${stays.memberNumber}`)))
  }

  /* HIS PROFILE AND HIS RESULTS ARE GONE FROM THE SERVER, AND THE OTHER ONE'S RESULT IS STILL ON THE RACE. */
  /* A DELETED NUMBER AND A NUMBER NOBODY HOLDS ARE ONE ANSWER, an empty list (`ResultApi.resultsOf`), and the list of members does not name it. */
  expect(await hisRaces(gone), 'the runs of the deleted member are still served').toEqual([])
  expect(holdsTheNumber((await new Person(state.backend).send('GET', '/api/competitors')).text, gone.memberNumber), 'the list of members still serves the deleted number').toBe(false)
  expect(await hisRaces(stays), 'the run of the member who stays is gone with the deleted one').toEqual([race.id])
  expect((await whoHeIs(gone.person)).status, 'the session of the deleted member still answers somebody').toBe(401)

  /* WHERE HIS NAME WAS, THE STAND-IN: a member reads his comment as „<Obrisani član>" and the other comment by its author. */
  const reader = await aVisitor(browser, state, 'standing')

  await withVisits([reader], async () => {
    await open(reader, `${state.portal}/sr/kalendar/${event.slug}`)

    const comments = reader.page.getByRole('list', { name: words('event.comments'), exact: true }).getByRole('listitem')

    await expect(comments.filter({ hasText: `Brise komentar ${mark}` }), 'the comment of the deleted member does not stand under the stand-in').toContainText(words('frozen.deletedMan'))
    await expect(comments.filter({ hasText: `Ostaje komentar ${mark}` }), 'the comment of the member who stays lost his name').toContainText(stays.name)
    quiet(reader, 'a member read the event of the deleted member')
  })

  /* HIS PARTNER IS TOLD, IN THE WORDS OF THE DECISION; THE MEMBER WHO STAYS IS TOLD NOTHING. */
  const told = `Tvoj trkački par za sezonu ${String(season)} je raskinut, jer je nalog tvog partnera obrisan.`

  expect(holding(await hisInbox(partner.person), told).length, 'his partner is not told the pair is broken because his account is deleted').toBe(1)
  expect((await hisInbox(stays.person)).length, 'the member who stays was told something of the deletion').toBe(inboxOfStays)

  /* HIS NUMBER IS SPENT: the next member is given the one after it, and the deleted member was the highest. */
  const next = await aPaidMember(state, 'Sledeci')

  expect(next.memberNumber, 'the number of the deleted member was given again, or another one skipped').toBe(String(Number(gone.memberNumber) + 1).padStart(gone.memberNumber.length, '0'))
})

/** The ids of every race the calendar serves, which the administration and a visitor read alike (`GET /api/races`). */
async function theRaces(): Promise<number[]> {
  const read: unknown = (await new Person(state.backend).send('GET', '/api/races')).json()

  return (Array.isArray(read) ? read : []).map((one: unknown) => (typeof one === 'object' && one !== null && 'id' in one ? Number(one.id) : -1))
}

/** The rows of the results of an event that name a member, as a reader of `page` is shown them. */
const hisRows = (page: Page, member: Member) => theRowWith(theResultsOfTheEvent(page), member.name)

test('E5: a race with results is deleted, and its results go with it for the administration and for the public while the races beside it keep theirs; then the event is deleted after saying how many results go, and the event made beside it stays', async ({ browser }) => {
  const mark = aMark()
  const date = dayFrom(day, -6)
  const one = await aPaidMember(state, 'Prvi')
  const two = await aPaidMember(state, 'Drugi')
  /* A THIRD RESULT ON THE RACE c, so that after the race a is gone the event keeps 2 races and 3 results, and a sheet that
     counted the results as races, or the races as results, says another number (PENDING, PR 904, medium 1). */
  const three = await aPaidMember(state, 'Treci')
  const event = await anEvent(state, `E2e Peta ${mark}`, date, [
    { name: `Peta a ${mark}`, date, kind: 'length', distanceKm: 10, ascentM: 0, descentM: 0 },
    { name: `Peta b ${mark}`, date, kind: 'length', distanceKm: 5, ascentM: 0, descentM: 0 },
    { name: `Peta c ${mark}`, date, kind: 'length', distanceKm: 21.1, ascentM: 0, descentM: 0 },
  ])
  /* MADE JUST AFTER IT, on the same day: its id is the one after the event's, and its race the one after the last. */
  const beside = await anEvent(state, `E2e Pored ${mark}`, date, [{ name: `Pored deset ${mark}`, date, kind: 'length', distanceKm: 10, ascentM: 0, descentM: 0 }])
  const [a, b, c] = event.races
  const [d] = beside.races

  if (a === undefined || b === undefined || c === undefined || d === undefined) {
    throw notMeasured('the events of E5 were made without their races')
  }

  await aCountedResult(state, one, a.id, 10, 3000)
  await aCountedResult(state, one, b.id, 5, 1500)
  await aCountedResult(state, two, a.id, 10, 3300)
  await aCountedResult(state, two, c.id, 21.1, 6600)
  await aCountedResult(state, two, d.id, 10, 3400)
  await aCountedResult(state, three, c.id, 21.1, 7200)

  const inboxes = [(await hisInbox(one.person)).length, (await hisInbox(two.person)).length, (await hisInbox(three.person)).length]

  /* THE RACE: deleted through its route, as the administration's save of the event does. */
  const deleted = await theSuperadmin(state).send('DELETE', `/api/races/${String(a.id)}`)

  expect(deleted.status, `what the deletion of the race was answered: ${deleted.text.slice(0, 300)}`).toBe(204)

  const races = await theRaces()

  expect(races, 'the calendar still serves the deleted race').not.toContain(a.id)
  expect([b.id, c.id, d.id].filter((id) => !races.includes(id)), 'a race beside the deleted one is gone').toEqual([])
  expect(await hisRaces(one), 'the first member keeps a run of the deleted race, or lost the other one').toEqual([b.id])
  expect(await hisRaces(two), 'the second member keeps a run of the deleted race, or lost another one').toEqual([c.id, d.id].sort((x, y) => x - y))
  expect(await hisRaces(three), 'the third member lost his run of the race c with the race a').toEqual([c.id])
  expect([(await hisInbox(one.person)).length, (await hisInbox(two.person)).length, (await hisInbox(three.person)).length], 'a member was told his result went with the race').toEqual(inboxes)

  /* „NEMA TRKE” ON BOTH SIDES: a visitor and the superadmin read the event without the race and without its results. */
  const visitor = await aVisitor(browser, state)
  const desk = await aVisitor(browser, state, 'superadmin')

  await withVisits([visitor, desk], async () => {
    for (const [who, visit] of [
      ['a visitor', visitor],
      ['the superadmin', desk],
    ] as const) {
      await open(visit, `${state.portal}/sr/kalendar/${event.slug}`)
      await shown(theResultsOfTheEvent(visit.page), `${who} is not shown the results of the event`)
      await expect(visit.page.getByRole('main'), `${who} still reads the deleted race`).not.toContainText(a.name)
      await expect(hisRows(visit.page, one), `${who} does not read the first member once, on the race left`).toHaveCount(1)
      await expect(hisRows(visit.page, two), `${who} does not read the second member once, on the race left`).toHaveCount(1)
      await expect(hisRows(visit.page, three), `${who} does not read the third member once, on the race left`).toHaveCount(1)
      quiet(visit, `${who} read the event after its race was deleted`)
    }

    /* THE EVENT: deleted on its own page, after the sheet says how many races and results go with it. */
    await press(desk.page.getByRole('button', { name: words('admin.form.deleteNamed', { name: event.name }), exact: true }))

    const sheet = desk.page.getByRole('dialog', { name: words('admin.eventDeleteAsk'), exact: true })

    /* 2 RACES AND 3 RESULTS, two numbers that differ, so neither can stand for the other. */
    await expect(sheet, 'the sheet does not say how many races and results go with the event').toContainText(
      words('admin.eventDeleteTakes', { races: counted('admin.eventDeleteRaces', 2), results: counted('admin.eventDeleteResults', 3) }),
    )

    const [gone] = await Promise.all([
      desk.page.waitForResponse((answer) => new URL(answer.url()).pathname === `/api/events/${String(event.id)}` && answer.request().method() === 'DELETE'),
      press(sheet.getByRole('button', { name: words('admin.form.delete'), exact: true })),
    ])

    expect(gone.status(), `what the deletion of the event was answered: ${await whatItSaid(gone)}`).toBe(204)
    await untilItStopsTalking(desk)
    quiet(desk, 'the superadmin deleted the event')

    /* THE CALENDAR OF THE DAY NAMES THE EVENT BESIDE IT AND NOT THE DELETED ONE. */
    await open(visitor, `${state.portal}/sr/kalendar/dan/${date}`)
    await shown(visitor.page.getByText(beside.name).first(), 'the calendar of the day lost the event beside the deleted one')
    await expect(visitor.page.getByRole('main'), 'the calendar of the day still names the deleted event').not.toContainText(event.name)

    await open(visitor, `${state.portal}/sr/kalendar/${beside.slug}`)
    await expect(hisRows(visitor.page, two), 'the event beside the deleted one lost its result').toHaveCount(1)
    quiet(visitor, 'a visitor read the calendar after the event was deleted')
  })

  const racesAfter = await theRaces()

  expect([b.id, c.id].filter((id) => racesAfter.includes(id)), 'a race of the deleted event is still served').toEqual([])
  expect(racesAfter, 'the race of the event beside it is gone').toContain(d.id)
  expect(await hisRaces(one), 'the first member keeps a run of the deleted event').toEqual([])
  expect(await hisRaces(two), 'the second member keeps a run of the deleted event, or lost the one beside it').toEqual([d.id])
  expect(await hisRaces(three), 'the third member keeps a run of the deleted event').toEqual([])
  expect((await new Person(state.backend).send('GET', '/api/events')).text, 'the calendar still serves the deleted event').not.toContain(`"${event.slug}"`)
})
