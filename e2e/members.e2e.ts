/**
 * D4 AND D5: THE ADMINISTRATION CHANGES A MEMBER FROM HIS CARD „PODACI", AND SENDS HIM A NEW INVITATION (predlog e2e,
 * phase 2, „profil i verifikacija sa slanjem slike").
 *
 * <p>Each case makes its own members, its own moderator with the right it needs (`support/profile.ts`) and its own
 * registrant, and asserts about them and nothing else. What a case needs to stand or to WAIT before the
 * administration acts (the member's own picture and words in the queue) is sent through the routes; what is measured
 * goes through the screens.
 *
 * <p><b>The owner's decisions these cases hold</b>, by the words they are found with in PDL:
 * <ul>
 *   <li>06.11.2026: „Izmena administracije stupa odmah na profil, bez reda za proveru, i član dobija poruku u
 *       sanduče da mu je administracija promenila sliku ili tekst o sebi", and (1) of the same day: „Kad
 *       administracija postavi sliku ili tekst, članova slika ili tekst koji čeka odobrenje se briše iz reda".</li>
 *   <li>[IZVEDENO 06.11.2026] „Administracija u boksu vidi samo odobrenu sliku i tekst, ne ono što čeka" (derived in
 *       the journal and told to the owner, not his sentence).</li>
 *   <li>23.11.2026: „Član ne dobija poruku kad administracija pomeri krug."</li>
 *   <li>24.11.2026, the category on the card, and „Neka idu bez poruke." for it; the season and the deadline are
 *       the member's own (`THE_CATEGORY_IS_CHOSEN_ON`, held here to the server).</li>
 *   <li>25.10.2026: „Nova pozivnica poništava sve ranije veze tog naloga (pozivnice i obnove lozinke), kao ispravka
 *       adrese.", and the envelope is offered exactly to a member with a number whose account has no password.</li>
 * </ul>
 *
 * <p><b>The right over the members is `entity:members`</b> (`CompetitorApi.OVER_THE_MEMBERS`): a moderator made with it
 * corrects the data here, and the seed's moderator, who holds `queue:results` only, is the reader without it, answered
 * 404 like an address that is not there (ADL A8).
 *
 * <p><b>What these cases do not reach, written here as a boundary:</b> the fields of the card that move a category or
 * an account (the gender, the date of birth, the address of post, the document, the father's name, the town and the
 * size), which the vitest suite and the backend hold field by field; the administration taking a picture down; a
 * member whose fee lapsed (P4); a moderator over his own record; whether the registrant without a number is written a
 * message (no decision says so either way, so nothing is asserted); the invitation's seven days (the clock would have
 * to move, phase 3).
 */
import { expect, test, type Page } from '@playwright/test'
import { whatItSaid } from './support/answers.ts'
import { aMark, aPaidMember, aPictureOfNoise, THE_CATEGORY_IS_CHOSEN_ON, theSuperadmin } from './support/league.ts'
import { THE_PORTAL_IN_A_LETTER, aFreshAddress, linksIn } from './support/mailbox.ts'
import { aVisitor, aVisitorWith, open, untilItStopsTalking, type Visit } from './support/opening.ts'
import { Person } from './support/portal.ts'
import {
  aModeratorWith,
  aPictureToSend,
  aVisitorAsksFor,
  digestIn,
  hisPictures,
  mailWords,
  theDigestOf,
  theInboxOf,
  theLettersAbout,
  theModeratorWithoutTheRight,
  theProfileRowsOf,
  thePublicListAsText,
  thePublicRecordOf,
  theSourcesIn,
} from './support/profile.ts'
import { literally, theRowWith } from './support/reading.ts'
import { theRosterScreen, theWindow } from './support/roster.ts'
import { aConfirmedMember, signIn, theDueOf } from './support/seed.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { press, quiet, shown, withVisits } from './support/visits.ts'
import { noticeWords, words } from './support/words.ts'

const day = theDay()
const theCategoryIsChosen = THE_CATEGORY_IS_CHOSEN_ON[day]

if (theCategoryIsChosen === undefined) {
  throw notMeasured(`${day} is a day of the suite and THE_CATEGORY_IS_CHOSEN_ON does not say whether the category is open on it`)
}

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

const startingWith = (text: string) => new RegExp(`^${literally(text)}`)

/** The card „Podaci" of a member, opened in a visit of the administration. */
async function hisCard(visit: Visit, memberNumber: string) {
  await open(visit, `${state.portal}/sr/takmicar/${memberNumber}/podaci`)
  await shown(visit.page.getByRole('button', { name: words('account.save'), exact: true }), 'the card „Podaci" of the member is not drawn to the administration')
}

const thePicturePanel = (page: Page) => page.getByRole('region', { name: words('picture.title'), exact: true })
const theWordsPanel = (page: Page) => page.getByRole('region', { name: words('bio.title'), exact: true })

/** Presses a button and hands back the answer of the route it writes to. */
async function writesTo(page: Page, path: string, method: string, button: ReturnType<Page['getByRole']>) {
  const [answered] = await Promise.all([
    page.waitForResponse((one) => new URL(one.url()).pathname === path && one.request().method() === method, { timeout: 60_000 }),
    press(button),
  ])

  return answered
}

/** The member's category as the public list carries it, `null` where it carries none. */
async function thePublicCategoryOf(memberNumber: string): Promise<unknown> {
  return (await thePublicRecordOf(state, memberNumber))?.category ?? null
}

const isBeginner = (category: unknown) => typeof category === 'object' && category !== null && 'beginner' in category ? category.beginner : undefined

test('D4: a moderator over the members corrects a member\'s data on his card, it is public at once and he is told, and the category follows the day and tells nobody', async ({ browser }) => {
  test.setTimeout(240_000)

  const member = await aPaidMember(state, 'Ispravljen')
  const third = await aPaidMember(state, 'Treci')
  const moderator = await aModeratorWith(state, 'entity:members')
  const withoutTheRight = theModeratorWithoutTheRight(state)
  const mark = aMark()
  const first = `Ispravka${mark}`
  const last = `Prezimeispravke${mark}`
  const phone = `+381 63 ${String(100 + Math.floor(Math.random() * 900))} ${String(1000 + Math.floor(Math.random() * 9000))}`

  /* THE READER WITHOUT THE RIGHT, at the route: as if the address were not there. */
  expect((await withoutTheRight.send('GET', `/api/members/${member.memberNumber}/data`)).status, 'a moderator without entity:members reads a member\'s data').toBe(404)
  expect(
    (await withoutTheRight.send('PUT', `/api/members/${member.memberNumber}/data`, { firstName: first })).status,
    'a moderator without entity:members corrects a member\'s data',
  ).toBe(404)

  const inboxBefore = (await theInboxOf(member.person)).length
  const checker = await aVisitorWith(browser, state, moderator.session)
  const admin = await aVisitor(browser, state, 'superadmin')
  const visitor = await aVisitor(browser, state)

  await withVisits([checker, admin, visitor], async () => {
    await hisCard(checker, member.memberNumber)
    await checker.page.getByLabel(words('registration.firstName'), { exact: true }).fill(first)
    await checker.page.getByLabel(words('registration.lastName'), { exact: true }).fill(last)
    await checker.page.getByLabel(startingWith(words('registration.phone'))).fill(phone)

    const saved = await writesTo(checker.page, `/api/members/${member.memberNumber}/data`, 'PUT', checker.page.getByRole('button', { name: words('account.save'), exact: true }))

    expect(saved.status(), `what the correction was answered: ${await whatItSaid(saved)}`).toBeLessThan(300)
    await shown(checker.page.getByRole('status').filter({ hasText: words('account.saved') }))

    /* AT ONCE AND IN PUBLIC, with no queue between: the name; and the telephone where only he and the administration read it. */
    const record = await thePublicRecordOf(state, member.memberNumber)

    expect(record?.firstName).toBe(first)
    expect(record?.lastName).toBe(last)
    await open(visitor, `${state.portal}/sr/takmicar/${member.memberNumber}`)
    await expect(visitor.page.getByRole('heading', { level: 1 })).toContainText(`${first} ${last}`)
    expect((await thePublicListAsText(state)).includes(phone), 'the corrected telephone is public').toBe(false)

    const me: unknown = (await member.person.send('GET', '/api/me')).json()

    expect(typeof me === 'object' && me !== null && 'member' in me && typeof me.member === 'object' && me.member !== null && 'phone' in me.member ? me.member.phone : undefined).toBe(phone)

    /* HE IS TOLD, IN HIS OWN INBOX, AND NOBODY ELSE IS. */
    const told = await theInboxOf(member.person)

    expect(told.filter((one) => one === noticeWords('data', 'corrected.subject')), 'the member is not told his data were corrected').toHaveLength(1)
    expect(await theInboxOf(third.person), 'a third member was told of the correction').not.toContain(noticeWords('data', 'corrected.subject'))

    /* THE CATEGORY, ON THE SAME CARD, BY THE DAY: open, it moves the public category and tells nobody; shut, it is
       held on the screen and the route refuses it. */
    await hisCard(admin, member.memberNumber)

    const byAge = admin.page.getByRole('radio', { name: words('registration.categoryByAge'), exact: true })
    const told2 = (await theInboxOf(member.person)).length

    if (theCategoryIsChosen) {
      expect(isBeginner(await thePublicCategoryOf(member.memberNumber)), 'a member who registered as a beginner is not one in public').toBe(true)

      const chosen = await writesTo(admin.page, `/api/members/${member.memberNumber}/category`, 'PUT', byAge)

      expect(chosen.status(), `what the category was answered: ${await whatItSaid(chosen)}`).toBeLessThan(300)
      expect(isBeginner(await thePublicCategoryOf(member.memberNumber)), 'the public category did not follow the administration\'s choice').toBe(false)
      expect((await theInboxOf(member.person)).length, 'the member was written a message about his category').toBe(told2)
    } else {
      await expect(byAge, `the category is shut on ${day} and the screen offers it`).toBeDisabled()

      const refused = await theSuperadmin(state).send('PUT', `/api/members/${member.memberNumber}/category`, { firstSeason: false })

      expect(refused.status, `the table says the category is shut on ${day}, and the route took it`).toBe(409)
      expect(refused.text).toContain('theChoiceIsShut')
    }

    expect((await withoutTheRight.send('GET', `/api/members/${member.memberNumber}/category`)).status, 'a moderator without entity:members reads the category').toBe(404)
    expect(told.length, 'the correction wrote him more or fewer than one message').toBe(inboxBefore + 1)

    quiet(checker, 'the moderator corrected the data')
    quiet(admin, 'the superadmin chose the category')
    quiet(visitor, 'a visitor read the profile')
  })
})

test('D4: the administration sets a member\'s picture and words at once, what of his waited leaves the queue, he is told, and a moved circle tells him nothing', async ({ browser }) => {
  test.setTimeout(300_000)

  const member = await aPaidMember(state, 'Uredjen')
  const third = await aPaidMember(state, 'Trecaosoba')
  const withoutTheRight = theModeratorWithoutTheRight(state)
  const his = aPictureOfNoise(400, 400)
  const theirs = aPictureOfNoise(420, 420)
  const mark = aMark()
  const hisWords = `Njegove reči ${mark}.`
  const theirWords = `Reči administracije ${mark}.`

  /* HIS OWN PICTURE AND WORDS WAIT FIRST, which is what the administration's change has to take out of the queue. */
  const sent = await member.person.sendForm('POST', '/api/me/photo', aPictureToSend(his))
  const wrote = await member.person.send('PUT', '/api/me', { bio: hisWords })

  if (sent.status > 299 || wrote.status > 299) {
    throw notMeasured(`the member's own picture or words were refused: ${String(sent.status)} ${String(wrote.status)}`)
  }

  const admin = theSuperadmin(state)

  expect(await theProfileRowsOf(admin, member.memberNumber, 'photo')).toHaveLength(1)
  expect(await theProfileRowsOf(admin, member.memberNumber, 'bio')).toHaveLength(1)
  expect(
    (await withoutTheRight.send('PUT', `/api/members/${member.memberNumber}/bio`, { bio: theirWords })).status,
    'a moderator without entity:members sets a member\'s words',
  ).toBe(404)

  const visit = await aVisitor(browser, state, 'superadmin')

  await withVisits([visit], async () => {
    await hisCard(visit, member.memberNumber)

    /* THE BOX SHOWS WHAT STANDS AND NOT WHAT WAITS (derived 06.11.2026). */
    await untilItStopsTalking(visit)
    expect(
      (await theSourcesIn(thePicturePanel(visit.page))).filter((src) => src.startsWith('/api/verification/')),
      'the administration\'s box draws a picture of the queue, which is a picture that waits',
    ).toEqual([])
    await expect(theWordsPanel(visit.page).getByLabel(startingWith(words('profile.bio'))), 'the administration\'s box holds the words that wait').not.toHaveValue(hisWords)

    await thePicturePanel(visit.page).getByLabel(words('picture.choose'), { exact: true }).setInputFiles({ name: 'slika.png', mimeType: 'image/png', buffer: theirs })
    await shown(thePicturePanel(visit.page).getByRole('group', { name: words('crop.choosing') }))

    const setPicture = await writesTo(
      visit.page,
      `/api/members/${member.memberNumber}/photo`,
      'POST',
      thePicturePanel(visit.page).getByRole('button', { name: words('theirBoxes.pictureSave'), exact: true }),
    )

    expect(setPicture.status(), `what the picture was answered: ${await whatItSaid(setPicture)}`).toBeLessThan(300)
    expect(new URL(setPicture.url()).origin, 'the picture did not go through nginx').toBe(new URL(state.portal).origin)

    const pictures = await hisPictures(member.person)

    expect(digestIn(pictures.standing?.photo), 'the administration\'s picture does not stand on his profile').toBe(theDigestOf(theirs))
    expect(pictures.waiting, 'his own picture still waits after the administration set one').toBeNull()
    expect(await theProfileRowsOf(admin, member.memberNumber, 'photo'), 'his picture is still in the queue').toEqual([])
    expect((await aVisitorAsksFor(state, `/api/photos/${theDigestOf(theirs)}`)).status).toBe(200)
    expect(await theInboxOf(member.person)).toContain(noticeWords('profile', 'picture.subject'))
    expect(await theInboxOf(third.person)).not.toContain(noticeWords('profile', 'picture.subject'))

    await theWordsPanel(visit.page).getByLabel(startingWith(words('profile.bio'))).fill(theirWords)

    const setWords = await writesTo(
      visit.page,
      `/api/members/${member.memberNumber}/bio`,
      'PUT',
      theWordsPanel(visit.page).getByRole('button', { name: words('theirBoxes.wordsSave'), exact: true }),
    )

    expect(setWords.status(), `what the words were answered: ${await whatItSaid(setWords)}`).toBeLessThan(300)
    expect((await thePublicRecordOf(state, member.memberNumber))?.bio, 'the administration\'s words are not public at once').toBe(theirWords)
    expect(await theProfileRowsOf(admin, member.memberNumber, 'bio'), 'his words are still in the queue').toEqual([])
    expect(await theInboxOf(member.person)).toContain(noticeWords('profile', 'words.subject'))

    /* THE CIRCLE MOVED BY THE ADMINISTRATION OVER THE PICTURE THAT STANDS: it moves, and nobody is written to. */
    const toldBefore = (await theInboxOf(member.person)).length
    const sizeBefore = Number(Reflect.get(Object((await thePublicRecordOf(state, member.memberNumber))?.crop), 'size'))

    await hisCard(visit, member.memberNumber)

    /* THE POSITIVE CONTROL OF THE CHECK ABOVE: the box does draw, and what it draws is the picture the administration set
       (the public address of its print), never an address of the queue. A box that drew nothing would pass the check above. */
    await untilItStopsTalking(visit)
    await expect
      .poll(async () => (await theSourcesIn(thePicturePanel(visit.page))).some((src) => src.includes(`/api/photos/${theDigestOf(theirs)}`)), {
        message: 'the box does not draw the picture the administration set',
      })
      .toBe(true)
    expect(
      (await theSourcesIn(thePicturePanel(visit.page))).filter((src) => src.startsWith('/api/verification/') || src.includes(theDigestOf(his))),
      'the box draws a picture of the queue or the one of his own that waited',
    ).toEqual([])

    const size = thePicturePanel(visit.page).getByLabel(words('crop.size'), { exact: true })

    await size.focus()
    await size.press('ArrowLeft')
    await size.press('ArrowLeft')

    const moved = await writesTo(
      visit.page,
      `/api/members/${member.memberNumber}/photo`,
      'POST',
      thePicturePanel(visit.page).getByRole('button', { name: words('theirBoxes.pictureSave'), exact: true }),
    )

    expect(moved.status(), `what the moved circle was answered: ${await whatItSaid(moved)}`).toBeLessThan(300)
    expect(Number(Reflect.get(Object((await thePublicRecordOf(state, member.memberNumber))?.crop), 'size')), 'the public circle did not move').toBeLessThan(sizeBefore)
    expect((await theInboxOf(member.person)).length, 'the member was written a message about a moved circle').toBe(toldBefore)

    quiet(visit, 'the superadmin set the picture and the words')
  })
})

test('D4: the administration corrects the data of somebody who registered and has no number, from the screen of his data, and he reads them on his own screen', async ({ browser }) => {
  const tag = `Bezbroja${aMark()}`
  const where = { day: state.day, backend: state.backend, mailbox: state.mailbox }
  const { person } = await aConfirmedMember(where, tag)
  const due = await theDueOf(theSuperadmin(state), `E2e${tag}`)
  const renamed = `Preimenovan${aMark()}`

  expect(
    (await theModeratorWithoutTheRight(state).send('GET', `/api/members/unnumbered/${String(due.competitorId)}/data`)).status,
    'a moderator without entity:members reads the data of a registrant',
  ).toBe(404)

  const visit = await aVisitor(browser, state, 'superadmin')

  await withVisits([visit], async () => {
    await open(visit, `${state.portal}/sr/administracija/podaci-clana/${String(due.competitorId)}`)
    await visit.page.getByLabel(words('registration.firstName'), { exact: true }).fill(renamed)

    const saved = await writesTo(
      visit.page,
      `/api/members/unnumbered/${String(due.competitorId)}/data`,
      'PUT',
      visit.page.getByRole('button', { name: words('account.save'), exact: true }),
    )

    expect(saved.status(), `what the correction was answered: ${await whatItSaid(saved)}`).toBeLessThan(300)

    const me: unknown = (await person.send('GET', '/api/me')).json()

    expect(typeof me === 'object' && me !== null && 'member' in me && typeof me.member === 'object' && me.member !== null && 'firstName' in me.member ? me.member.firstName : undefined).toBe(renamed)
    expect((await theDueOf(theSuperadmin(state), renamed)).competitorId, 'the roster serves another registrant under the new name').toBe(due.competitorId)
    expect((await thePublicListAsText(state)).includes(renamed), 'a registrant with no number is on the public list').toBe(false)

    quiet(visit, 'the superadmin corrected a registrant')
  })
})

test('D5: the superadmin sends a member entered by the administration a new invitation, the old link stops working, the new one sets his password, and the envelope is not offered again', async ({ browser }) => {
  test.setTimeout(240_000)

  const admin = theSuperadmin(state)
  const mark = aMark()
  const firstName = `E2ePozvan${mark}`
  const email = aFreshAddress('pozvan')
  const password = `E2e-${mark}-${String(Date.now())}`
  const places: unknown = (await new Person(state.backend).send('GET', '/api/places')).json()
  const town: unknown = Array.isArray(places) && Array.isArray(places[0]) ? places[0][0] : undefined
  const entered = await admin.send('POST', '/api/competitors', {
    members: [
      {
        firstName,
        lastName: 'Etoetović',
        fatherName: 'Seed',
        birthDate: `${Number(state.day.slice(0, 4)) - 30}${state.day.slice(4)}`,
        gender: 'M',
        beginner: true,
        email,
        address: 'Ulica probe 1',
        placeId: town,
        city: null,
        country: null,
        idNumber: 'AB1234567',
        phone: null,
        shirtSize: 'L',
        healthStatement: true,
        parentConsent: null,
        parentRelation: null,
      },
    ],
  })

  if (entered.status > 299) {
    throw notMeasured(`the group entry of one member answered ${String(entered.status)}: ${entered.text.slice(0, 300)}`)
  }

  const subject = mailWords('invitedAsAMember.subject')
  const [firstLetter] = await theLettersAbout(state.mailbox, email, subject, 1)
  const due = await theDueOf(admin, firstName)
  const paid = await admin.send('POST', '/api/payments', { competitorId: due.competitorId, received: due.expected, useTheBalance: false, method: 'ips' })

  if (paid.status > 299) {
    throw notMeasured(`booking the payment of a member entered by the administration answered ${String(paid.status)}: ${paid.text.slice(0, 300)}`)
  }

  const booked: unknown = paid.json()
  const memberNumber = typeof booked === 'object' && booked !== null && 'memberNumber' in booked && typeof booked.memberNumber === 'string' ? booked.memberNumber : undefined

  if (memberNumber === undefined) {
    throw notMeasured(`the payment of ${firstName} drew no member number: ${paid.text.slice(0, 300)}`)
  }

  /** The address of the screen a letter's link opens, on this stack, held to name the backend's own address first. */
  const onThisStack = (letter: string | undefined) => {
    const [link] = linksIn({ to: email, subject, text: letter ?? '' })

    if (link === undefined) {
      throw notMeasured('an invitation carries no link')
    }

    const written = new URL(link)

    expect(written.origin, 'the invitation does not carry the address the backend was given').toBe(THE_PORTAL_IN_A_LETTER)

    return `${state.portal}${written.pathname}${written.search}`
  }

  const oldLink = onThisStack(firstLetter)
  const visit = await aVisitor(browser, state, 'superadmin')
  const he = await aVisitor(browser, state)

  /** Opens the link of a letter and sets the password there, and hands back what the route answered. */
  async function setsThePasswordAt(link: string) {
    he.ears.aLoadingBegins()
    await he.page.goto(link)
    await shown(he.page.getByRole('heading', { level: 1, name: words('newPassword.title') }))
    await he.page.getByLabel(words('newPassword.password'), { exact: true }).fill(password)
    await he.page.getByLabel(words('newPassword.passwordRepeat'), { exact: true }).fill(password)

    return writesTo(he.page, '/api/password-reset', 'POST', he.page.getByRole('button', { name: words('newPassword.submit'), exact: true }))
  }

  await withVisits([visit, he], async () => {
    /* THE ENVELOPE OF THE COLUMN AKCIJE OF HIS ROW opens the window „Pošalji pozivnicu", and „Pošalji" in it sends the letter
       through the same route as ever (`invitationOnTheRow`). The icon is named by its action and by whose it is. */
    const table = await theRosterScreen(visit, state, firstName)
    const row = theRowWith(table, firstName)

    await expect(row, 'the screen Takmičari has no single row of the member').toHaveCount(1)
    await press(row.getByRole('button', { name: new RegExp(`^${literally(words('rosterScreen.actionOf', { action: words('rosterScreen.letter.invitation'), name: firstName }))}`) }))

    const letter = theWindow(visit.page, words('rosterScreen.letter.invitation'))

    await shown(letter, 'the envelope opened no window of the invitation')

    const sentAgain = await writesTo(
      visit.page,
      `/api/members/${memberNumber}/invitation`,
      'POST',
      letter.getByRole('button', { name: words('rosterScreen.send'), exact: true }),
    )

    expect(sentAgain.status(), `what the envelope was answered: ${await whatItSaid(sentAgain)}`).toBeLessThan(300)
    await shown(visit.page.getByText(words('admin.invitationSent', { email })), 'the screen does not say where the new invitation went')

    /* TWO INVITATIONS TO HIS ADDRESS NOW, the newest first (the mail catcher lists the newest first). */
    const [newest] = await theLettersAbout(state.mailbox, email, subject, 2)
    const newLink = onThisStack(newest)

    expect(newLink, 'the new invitation carries the old link').not.toBe(oldLink)

    /* THE OLD LINK NO LONGER WORKS. */
    const refused = await setsThePasswordAt(oldLink)

    expect(refused.status(), 'the link of the first invitation still sets a password').toBeGreaterThanOrEqual(400)
    await shown(he.page.getByText(words('newPassword.linkIsNotValid')))

    /* THE NEW ONE DOES, AND HE SIGNS IN WITH THE PASSWORD HE SET. */
    const set = await setsThePasswordAt(newLink)

    expect(set.status(), `what the new link was answered: ${await whatItSaid(set)}`).toBe(204)
    await shown(he.page.getByText(words('newPassword.done')))
    expect((await new Person(state.backend).send('POST', '/api/sign-in', { email, password })).status, 'the password set through the new invitation does not sign him in').toBe(204)
    expect((await signIn(new Person(state.backend), email)).status, 'somebody else\'s password signs him in').not.toBe(204)

    /* AND THE ENVELOPE IS NOT FOR HIM ANY MORE: the route refuses it, and no third letter goes. */
    const again = await admin.send('POST', `/api/members/${memberNumber}/invitation`, {})

    expect(again.status, 'a member who set his password is sent an invitation').toBeGreaterThanOrEqual(400)
    expect(again.text).toContain('thePasswordIsSet')
    await theLettersAbout(state.mailbox, email, subject, 2)

    quiet(visit, 'the superadmin sent a new invitation')
  })
})
