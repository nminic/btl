/**
 * D1 TO D3: WHAT A MEMBER WRITES ABOUT HIMSELF, FROM „MOJI PODACI" TO EVERY READER OF IT (predlog e2e, phase 2,
 * „profil i verifikacija sa slanjem slike").
 *
 * <p>Each case makes its own members and its own moderator with the right it needs (`support/profile.ts`), and
 * asserts about them and nothing else. The flows are driven through the screens; what a case needs to be
 * WAITING already (another member's picture or words, set ahead so that his are not first in the queue) is sent
 * through the routes, and is never what the case measures.
 *
 * <p><b>The owner's decisions these cases hold</b>, by the words they are found with in PDL:
 * <ul>
 *   <li>„Odobrenje čeka samo ono što javnost vidi kao sadržaj, biografija i slika; lični podaci stupaju odmah."
 *       (24.09.2026) D1 reads the public side at once and asks that nothing of his went to the queue; D3 reads that
 *       the words do not reach it until a moderator approves them.</li>
 *   <li>„Slika koja čeka se na profilu ne vidi dok nije odobrena." (27.09.2026), with the owner's words „Clan i ne
 *       treba da vidi svoju sliku dok nije odobrena. Kad je bude ugledao po prvi put tad ce znati da je slika i
 *       odobrena."</li>
 *   <li>„Na ekranu za slanje slike vidi se slika koja čeka, sa krugom i oznakom da čeka odobrenje." (27.09.2026)</li>
 *   <li>„Ponovno slanje pregazi red koji čeka, ne pravi drugi." (27.09.2026), for a new picture and for the circle
 *       moved over the same one; and a picture only a row of the queue holds is served by no public address (ADL A60).</li>
 *   <li>„Biografija je treći boks u istom redu, zove se „Svojim rečima" i prikazuje se uvek, i kad je biografija
 *       prazna." (31.07.2026) and „Dok tekst o sebi čeka odobrenje, član ga vidi u Podešavanjima sa oznakom da čeka i
 *       može da ga ispravi pre odluke; na profilu se do odobrenja vidi stari, odobren tekst." (18.10.2026)</li>
 *   <li>„Prazan tekst znači brisanje biografije i stupa odmah, bez moderacije." (19.09.2026)</li>
 *   <li>„Obe odluke o profilnoj slici, odobravanje i odbijanje, važe samo za sliku koju je moderator video"
 *       (10.10.2026): D2 lets the member send another picture while the moderator holds the first on his screen.</li>
 * </ul>
 *
 * <p><b>Derived, and not a decision of the owner's:</b> that the member does not see his waiting picture in the
 * circle of the header either (his own menu), and not only in the head of his profile. It is derived from the
 * owner's sentence „Clan i ne treba da vidi svoju sliku dok nije odobrena", which names no place, and the one
 * place he sees it is the screen he sends from. So the case asks that the print of the waiting picture is nowhere
 * in the page of his profile, the header included.
 *
 * <p><b>Measured here, and not claimed:</b> that a text corrected before the decision stays ONE row of the queue
 * (the route's own comment says it keeps its id, `VerificationWriteApi.Answered`). A second row is a fault of the
 * portal the case names, and never a fault of the case.
 *
 * <p><b>What these cases do not reach, written here as a boundary and not as a pass:</b> a profile the member hides
 * and a member whose fee lapsed (P4, the PR of privacy); taking a picture down (no control on the screen, the
 * owner's decision); handing a picture back with an instruction; a moderator over his own record (the seed's
 * moderator has none); the 360 characters, the kinds of file and EXIF (the layers hold them); a file over nginx's
 * 7m; where the circle stands on the screen (the geometry, ADL A63: here it is three numbers through the routes);
 * two decisions at one instant (`VerificationDecisionConcurrencyTest`); the moderator's decision about a text that
 * changed under him (D2 measures it for the picture only); and the English screens.
 */
import { expect, test, type Locator, type Page } from '@playwright/test'
import { WHAT_THIS_SCREEN_SENDS } from '../frontend/src/pages/member/myAccount.ts'
import { whatItSaid } from './support/answers.ts'
import { aMark, aPaidMember, aPictureOfNoise, theSuperadmin, type Member } from './support/league.ts'
import { whatWasHeard } from './support/listening.ts'
import { aVisitor, aVisitorWith, open, untilItStopsTalking, type Visit } from './support/opening.ts'
import { Person } from './support/portal.ts'
import {
  aModeratorWith,
  aPictureToSend,
  aVisitorAsksFor,
  digestIn,
  hisPictures,
  theDigestOf,
  thePreviewOf,
  theProfileRowsOf,
  thePublicListAsText,
  thePublicRecordOf,
  theQueueOrderOf,
  theSourcesIn,
  theModeratorWithoutTheRight,
} from './support/profile.ts'
import { literally, theRowWith } from './support/reading.ts'
import { theRosterScreen, theWindow } from './support/roster.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { press, quiet, shown, withVisits } from './support/visits.ts'
import { words } from './support/words.ts'

const day = theDay()

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

/** A label of a form that may carry a star or „(neobavezno)" after it, which is the form's to add. */
const startingWith = (text: string) => new RegExp(`^${literally(text)}`)

/** Opens „Moji podaci" in a visit and waits for its heading. */
async function hisData(visit: Visit) {
  await open(visit, `${state.portal}/sr/moji-podaci`)
  await shown(visit.page.getByRole('heading', { level: 1, name: words('nav.myData') }))
}

/** The page of a member's profile, opened in a visit. */
async function hisProfile(visit: Visit, member: Member) {
  await open(visit, `${state.portal}/sr/takmicar/${member.memberNumber}`)
}

/** The name in the head of a profile, as the page says it. */
const theNameOnTheProfile = (page: Page) => page.getByRole('heading', { level: 1 })

/** The box „Svojim rečima" on a profile. */
const theWordsOnTheProfile = (page: Page) => page.getByRole('region', { name: words('profile.bio'), exact: true })

/** The panel of the picture and the panel of the words on „Moji podaci". */
const thePicturePanel = (page: Page) => page.getByRole('region', { name: words('picture.title'), exact: true })
const theWordsPanel = (page: Page) => page.getByRole('region', { name: words('bio.title'), exact: true })

/**
 * THE WINDOW OF MODERATION OVER THE SCREEN TAKMIČARI, and the card of one member's picture or words in it. Since phase 5d the
 * queue „Trkački profil" is no screen of its own (owner, 22.12.2026, Q1: the old address leads on to the screen Takmičari): „Odobri
 * fotografiju" and „Odobri biografiju" on the row of the member open a window over the table with the cards of that member alone
 * (`RosterModeration`, which draws the very `PendingQueue` the screen was), so the window is opened again each time the case
 * wants the page read afresh.
 *
 * <p>The screen is the superadmin's alone, so the one who decides here is the superadmin; what the moderator who holds only
 * `queue:profiles` reads and is refused is asked of the routes below, which the screen does not change.
 */
async function opensHisCard(visit: Visit, member: Member, kind: 'photo' | 'bio'): Promise<Locator> {
  const table = await theRosterScreen(visit, state, member.name)

  await press(theRowWith(table, member.name).getByRole('button', { name: words(kind === 'photo' ? 'rosterScreen.approvePhoto' : 'rosterScreen.approveBio'), exact: true }))

  const sheet = theWindow(visit.page, words('rosterScreen.moderationTitle', { name: member.name }))

  await shown(sheet, 'the button of the row opened no window of moderation')

  return sheet.getByRole('listitem').filter({ hasText: member.name }).filter({ hasText: words(`verification.body.${kind}`) })
}

/** What the page said that it should not have, but for the refusals the case itself provoked at one path. */
function quietBut(visit: Visit, what: string, path: string) {
  const heard = whatWasHeard(visit.ears.heard()).filter((one) => !(one.startsWith('console: ') && /status of 4\d\d/.test(one) && one.includes(path)))

  expect(heard, `what the page said while ${what}`).toEqual([])
}

/** Chooses a file on the picture panel of a member's own screen, and waits until the cropper is open over it. */
async function choosesAPicture(page: Page, bytes: Buffer) {
  await thePicturePanel(page).getByLabel(words('picture.choose'), { exact: true }).setInputFiles({ name: 'slika.png', mimeType: 'image/png', buffer: bytes })
  await shown(thePicturePanel(page).getByRole('group', { name: words('crop.choosing') }), 'the cropper did not open over the chosen picture')
}

/** Presses „Pošalji" on the picture panel and hands back what `POST /api/me/photo` answered, and the request. */
async function sendsThePicture(page: Page) {
  const [answered] = await Promise.all([
    page.waitForResponse((one) => new URL(one.url()).pathname === '/api/me/photo' && one.request().method() === 'POST', { timeout: 60_000 }),
    press(thePicturePanel(page).getByRole('button', { name: words('picture.send'), exact: true })),
  ])

  return answered
}

/** What a moderator presses „Odobri" on, once the card says it may: a card holding a picture waits for it to load. */
async function approves(moderator: Visit, card: Locator) {
  const button = card.getByRole('button', { name: words('review.approve'), exact: true })

  await expect(button).toBeVisible({ timeout: 15_000 })
  await expect(button, 'the card does not let the moderator approve it').not.toHaveAttribute('aria-disabled', 'true', { timeout: 15_000 })

  const [decided] = await Promise.all([
    moderator.page.waitForResponse((one) => /^\/api\/verification\/\d+\/decision$/.test(new URL(one.url()).pathname) && one.request().method() === 'POST'),
    button.click(),
  ])

  return decided
}


test('D1: a member changes every field of his data on „Moji podaci", they stand at once, the public side shows the name and the town and never the telephone or the address', async ({ browser }) => {
  test.setTimeout(240_000)

  const member = await aPaidMember(state, 'Podaci')
  const other = await aPaidMember(state, 'Nepromenjen')
  const mark = aMark()
  const oldFirst = member.name.split(' ')[0] ?? ''
  /* A TOWN OF THE CODEBOOK IN THE SAME COUNTRY AS THE ONE HE REGISTERED IN, and one whose name no other town begins
     with, so the list the field offers holds it once. The same country, because a town in another one moves the
     money he is billed in (`ACountryMovesTheMoney`), which is not this case. */
  const before: unknown = (await member.person.send('GET', '/api/me')).json()
  const was = typeof before === 'object' && before !== null && 'member' in before && typeof before.member === 'object' && before.member !== null ? before.member : {}
  const wasCity = 'city' in was ? String(was.city) : ''
  const wasCountry = 'country' in was ? String(was.country) : ''
  const places: unknown = (await new Person(state.backend).send('GET', '/api/places')).json()
  const towns = (Array.isArray(places) ? places : []).filter((one: unknown): one is [number, string, string] => Array.isArray(one) && typeof one[1] === 'string' && one[2] === wasCountry)
  const town = towns.find(([, name]) => name !== wasCity && /^[A-ZČĆŽŠĐ][a-zčćžšđ]+$/.test(name) && !towns.some(([, other]) => other !== name && other.startsWith(name)))

  if (town === undefined) {
    throw notMeasured(`the codebook holds no second town of ${wasCountry} to move ${member.name} to`)
  }

  const typed: Record<string, string> = {
    firstName: `Novoime${mark}`,
    lastName: `Novoprezimić${mark}`,
    address: `Nova ulica ${mark} 7`,
    phone: `+381 64 ${String(100 + Math.floor(Math.random() * 900))} ${String(1000 + Math.floor(Math.random() * 9000))}`,
    city: town[1],
    country: wasCountry,
    shirtSize: 'XL',
    viberCommunity: 'true',
  }

  /* THE FLOOR, FIRST HALF: the fields the screen's own list names (`WHAT_THIS_SCREEN_SENDS`), so a field added there that
     this case does not type fails it by its name. The list is hand-written and `whatChanged` also sends a key that is not on
     it (`viberCommunity`), so it is no floor by itself: the second half below reads the body the request really carried. */
  for (const field of WHAT_THIS_SCREEN_SENDS) {
    expect(Object.hasOwn(typed, field), `„Moji podaci" sends ${field}, and D1 does not type it`).toBe(true)
  }

  const his = await aVisitorWith(browser, state, member.session)
  const visitor = await aVisitor(browser, state)

  await withVisits([his, visitor], async () => {
    const page = his.page

    await hisData(his)
    await page.getByLabel(words('registration.firstName'), { exact: true }).fill(typed.firstName ?? '')
    await page.getByLabel(words('registration.lastName'), { exact: true }).fill(typed.lastName ?? '')
    await page.getByLabel(words('registration.address'), { exact: true }).fill(typed.address ?? '')
    await page.getByLabel(startingWith(words('registration.phone'))).fill(typed.phone ?? '')
    await page.getByLabel(words('registration.city'), { exact: true }).fill(town[1])
    await press(page.getByRole('listbox', { name: words('form.places') }).getByRole('option', { name: startingWith(town[1]) }).first())
    await page.getByLabel(startingWith(words('registration.shirtSize'))).selectOption('XL')
    await page.getByLabel(words('registration.viberCommunity'), { exact: true }).check()

    const [saved] = await Promise.all([
      page.waitForResponse((one) => new URL(one.url()).pathname === '/api/me' && one.request().method() === 'PUT'),
      press(page.getByRole('button', { name: words('account.save'), exact: true })),
    ])

    expect(saved.status(), `what PUT /api/me answered: ${await whatItSaid(saved)}`).toBeLessThan(300)
    expect(new URL(saved.url()).origin, 'the data did not go through nginx').toBe(new URL(state.portal).origin)
    await shown(page.getByRole('status').filter({ hasText: words('account.saved') }))

    /* THE FLOOR, SECOND HALF, TIED TO WHAT THE REQUEST CARRIED: every key of the body that went over the wire has its own row
       in `typed`, and every one of them is read back below. A key the screen sends that this case does not know fails it by
       its name, whichever list the screen keeps. */
    const sentBody: unknown = saved.request().postDataJSON()

    if (typeof sentBody !== 'object' || sentBody === null || Array.isArray(sentBody)) {
      throw notMeasured(`the body of PUT /api/me could not be read as an object: ${String(saved.request().postData()).slice(0, 200)}`)
    }

    const sentKeys = Object.keys(sentBody)

    expect(sentKeys.length, 'the request of „Moji podaci" carried no key').toBeGreaterThan(0)

    for (const key of sentKeys) {
      expect(Object.hasOwn(typed, key), `„Moji podaci" sent ${key} in its request, and D1 does not type it`).toBe(true)
    }

    /* EVERY KEY THE SCREEN SENT IS ONE THE ROUTE READ, which is the whole of this case: the route drops a key it
       does not know without a word (owner, 20.10.2026), so a key renamed on one side would be saved as nothing. */
    const after: unknown = (await member.person.send('GET', '/api/me')).json()
    const now = typeof after === 'object' && after !== null && 'member' in after && typeof after.member === 'object' && after.member !== null ? after.member : {}

    for (const field of Object.keys(typed)) {
      expect(field in now ? String(Reflect.get(now, field)) : undefined, `the route did not keep ${field} as the screen sent it`).toBe(typed[field])
    }

    /* AND THE SCREEN DRAWS IT AGAIN after a load, off the server and not off what the visit remembers. */
    await hisData(his)
    await expect(page.getByLabel(words('registration.lastName'), { exact: true })).toHaveValue(typed.lastName ?? '')
    await expect(page.getByLabel(startingWith(words('registration.phone')))).toHaveValue(typed.phone ?? '')
    await expect(page.getByLabel(words('registration.viberCommunity'), { exact: true }), 'after a load the screen does not draw the wish for the Viber community').toBeChecked()

    /* NOTHING OF IT WAITS FOR ANYBODY: personal data take effect at once, and no row of his is in the queue. */
    const queued: unknown = (await theSuperadmin(state).send('GET', '/api/verification')).json()

    expect(
      (Array.isArray(queued) ? queued : []).filter((one: unknown) => typeof one === 'object' && one !== null && 'memberNumber' in one && one.memberNumber === member.memberNumber),
      'a change of his personal data was put in front of a moderator',
    ).toEqual([])

    /* HIS OWN TAB, moved to his profile through his menu and not loaded again: what this visit already holds of
       the list of members is not what it draws. */
    await press(page.getByRole('button', { name: new RegExp(`^(${words('shell.openAccount')}|${words('shell.openMyMenu')})$`) }))
    await press(page.getByRole('link', { name: words('nav.myProfile'), exact: true }))
    await expect(theNameOnTheProfile(page), 'his own tab draws the name he had').toContainText(`${typed.firstName ?? ''} ${typed.lastName ?? ''}`)

    /* A VISITOR, and the public answer through nginx: the name and the town, and the two private fields nowhere. */
    await hisProfile(visitor, member)
    await expect(theNameOnTheProfile(visitor.page)).toContainText(`${typed.firstName ?? ''} ${typed.lastName ?? ''}`)
    await expect(theNameOnTheProfile(visitor.page), 'the profile still names him as he registered').not.toContainText(oldFirst)

    const shownToAll = await visitor.page.content()

    expect(shownToAll.includes(typed.address ?? '-'), 'his postal address is on his public profile').toBe(false)
    expect(shownToAll.includes(typed.phone ?? '-'), 'his telephone is on his public profile').toBe(false)

    const record = await thePublicRecordOf(state, member.memberNumber)

    expect(record?.firstName).toBe(typed.firstName)
    expect(record?.lastName).toBe(typed.lastName)
    expect(record?.city).toBe(town[1])

    const list = await thePublicListAsText(state)

    expect(list.includes(typed.phone ?? '-'), 'the public list of members carries his telephone').toBe(false)
    expect(list.includes(typed.address ?? '-'), 'the public list of members carries his postal address').toBe(false)
    expect((await thePreviewOf(state, member.memberNumber)).title, 'the preview of his profile names him as he was').toContain(`${typed.firstName ?? ''} ${typed.lastName ?? ''}`)

    /* AND NOBODY ELSE WAS CHANGED: the request names no member, so the other member of the case is as he registered. */
    expect((await thePublicRecordOf(state, other.memberNumber))?.firstName, 'another member was changed').toBe(other.name.split(' ')[0])

    quiet(his, 'he changed his data')
    quiet(visitor, 'a visitor read his profile')
  })
})

test('D2: a picture through nginx to Spring: one of three megabytes goes and waits, one over the portal\'s five is refused in the portal\'s own words', async ({ browser }) => {
  test.setTimeout(240_000)

  const member = await aPaidMember(state, 'Velika')
  /* OVER THE PORTAL'S FIVE MEGABYTES (`WhatAPictureIs.AT_MOST_BYTES`) AND UNDER THE CONTAINER'S SIX, so the portal is
     the one that answers it, and over a megabyte, so a nginx at its own default would have answered it first. */
  const tooBig = aPictureOfNoise(1360, 1360)
  /* A PHOTOGRAPH OF A TELEPHONE'S SIZE, over nginx's default of one megabyte and under the portal's five. */
  const real = aPictureOfNoise(1000, 1000)

  expect(tooBig.length, 'the picture meant to be over the portal\'s limit is not').toBeGreaterThan(5 * 1024 * 1024)
  expect(tooBig.length + 4096, 'the picture meant to be under the container\'s limit is not').toBeLessThan(6 * 1024 * 1024)
  expect(real.length, 'the real picture is under nginx\'s default and measures nothing about nginx').toBeGreaterThan(2 * 1024 * 1024)

  const his = await aVisitorWith(browser, state, member.session)

  await withVisits([his], async () => {
    const page = his.page

    await hisData(his)
    await choosesAPicture(page, real)

    const taken = await sendsThePicture(page)

    expect(new URL(taken.url()).origin, 'the picture did not go through nginx').toBe(new URL(state.portal).origin)
    expect(taken.status(), `what POST /api/me/photo answered to a picture of ${String(real.length)} bytes: ${await whatItSaid(taken)}`).toBeLessThan(300)
    await shown(thePicturePanel(page).getByText(words('picture.waitingNote')), 'the screen does not say the picture waits')

    /* THE BYTES THE MEMBER SENT ARE THE BYTES HE IS SHOWN (measured, not assumed: the server cleans every picture of
       its metadata, and a picture that carries none is to come back as it went). */
    expect(digestIn((await hisPictures(member.person)).waiting?.photo), 'the print of the waiting picture is not the print of the bytes he sent').toBe(theDigestOf(real))
    expect((await member.person.send('GET', `/api/me/photo/${theDigestOf(real)}`)).status, 'he is not served the picture he sent').toBe(200)

    await choosesAPicture(page, tooBig)

    const refused = await sendsThePicture(page)

    expect(refused.status(), 'a picture over the limit of the portal was taken').toBeGreaterThanOrEqual(400)
    expect(await refused.text(), 'the picture over the limit was refused by something other than the portal').toContain('thePictureIsTooBig')
    await shown(thePicturePanel(page).getByText(words('picture.sendRefused.thePictureIsTooBig')), 'the screen does not say the picture is too big in the words of the portal')
    expect(digestIn((await hisPictures(member.person)).waiting?.photo), 'a refused picture took the place of the one that waits').toBe(theDigestOf(real))

    quietBut(his, 'he sent one picture too big and one that went', '/api/me/photo')
  })
})

test('D2: a picture waits, three readers see three things, a second send and a moved circle overwrite the one row, and only the approved picture is ever public', async ({ browser }) => {
  test.setTimeout(420_000)

  const member = await aPaidMember(state, 'Slika')
  const before = await aPaidMember(state, 'Ranija')
  const moderator = await aModeratorWith(state, 'queue:profiles')
  const withoutTheRight = theModeratorWithoutTheRight(state)
  const pictures = [aPictureOfNoise(400, 400), aPictureOfNoise(420, 400), aPictureOfNoise(400, 420), aPictureOfNoise(440, 400)]
  const [first, second, third, fourth] = pictures
  const hers = aPictureOfNoise(400, 400)

  if (first === undefined || second === undefined || third === undefined || fourth === undefined) {
    throw notMeasured('the case made fewer than four pictures')
  }

  /* ANOTHER MEMBER'S PICTURE WAITS FIRST, so his is never the first card of the queue and „the first card" cannot
     stand in for „his card". */
  const sentFirst = await before.person.sendForm('POST', '/api/me/photo', aPictureToSend(hers))

  if (sentFirst.status > 299) {
    throw notMeasured(`the picture of the member set ahead was refused: ${String(sentFirst.status)} ${sentFirst.text.slice(0, 200)}`)
  }

  const shareBefore = (await thePreviewOf(state, member.memberNumber)).image
  const his = await aVisitorWith(browser, state, member.session)
  const visitor = await aVisitor(browser, state)
  const checker = await aVisitor(browser, state, 'superadmin')

  await withVisits([his, visitor, checker], async () => {
    await hisData(his)
    await choosesAPicture(his.page, first)
    expect((await sendsThePicture(his.page)).status()).toBeLessThan(300)

    const d1 = theDigestOf(first)

    /* ON THE SCREEN HE SENDS FROM: the picture, in its circle, with the mark that it waits (27.09.2026). */
    await shown(thePicturePanel(his.page).getByText(words('picture.waitingNote')))
    await hisData(his)
    await shown(thePicturePanel(his.page).getByText(words('picture.waitingNote')), 'after a load the screen does not say the picture waits')
    await expect(thePicturePanel(his.page).getByRole('img', { name: words('picture.sentAlt') }).first()).toBeVisible()
    expect(digestIn((await hisPictures(member.person)).waiting?.photo)).toBe(d1)

    /* ON HIS PROFILE, NOT EVEN TO HIM, the header included (derived, see the head of this file), nor to a visitor. */
    await hisProfile(his, member)
    expect((await his.page.content()).includes(d1), 'the member sees his waiting picture on his profile or in his header').toBe(false)
    await hisProfile(visitor, member)
    expect((await visitor.page.content()).includes(d1), 'a visitor sees a picture that waits').toBe(false)
    expect((await aVisitorAsksFor(state, `/api/photos/${d1}`)).status, 'the public address serves a picture only the queue holds').toBe(404)
    expect((await before.person.send('GET', `/api/me/photo/${d1}`)).status, 'another member is served his waiting picture').toBe(404)
    expect((await thePreviewOf(state, member.memberNumber)).image, 'the card of his profile for networks changed while the picture waits').toBe(shareBefore)

    /* THE MODERATOR WITH THE RIGHT IS SERVED THE ROW AND ITS PICTURE; THE ONE WITHOUT IT, NEITHER. */
    const [row] = await theProfileRowsOf(moderator.person, member.memberNumber, 'photo')

    if (row === undefined) {
      throw new Error('his picture is not in the queue of the moderator who holds queue:profiles')
    }

    expect((await moderator.person.send('GET', `/api/verification/${String(row.id)}/photo`)).status).toBe(200)
    expect(await theProfileRowsOf(withoutTheRight, member.memberNumber, 'photo'), 'a moderator without queue:profiles is served the row').toEqual([])
    expect((await withoutTheRight.send('GET', `/api/verification/${String(row.id)}/photo`)).status, 'a moderator without the right is served the picture').toBe(404)

    const order = await theQueueOrderOf(moderator.person)
    const [hersRow] = await theProfileRowsOf(moderator.person, before.memberNumber, 'photo')

    expect(order.indexOf(hersRow?.id ?? -1), 'the member set ahead is not ahead of him in the queue').toBeLessThan(order.indexOf(row.id))

    /* A SECOND PICTURE WHILE THE FIRST WAITS: the same row, now holding the second. */
    await hisData(his)
    await choosesAPicture(his.page, second)
    expect((await sendsThePicture(his.page)).status()).toBeLessThan(300)

    const overwritten = await theProfileRowsOf(moderator.person, member.memberNumber, 'photo')

    expect(overwritten.map((one) => one.id), 'a second send made a second row, or another row').toEqual([row.id])
    expect(overwritten[0]?.photoId, 'the row still holds the first picture').not.toBe(row.photoId)
    expect(digestIn((await hisPictures(member.person)).waiting?.photo)).toBe(theDigestOf(second))

    /* THE CIRCLE MOVED OVER THE SAME PICTURE: no file goes, and the same row holds the same picture in another circle. */
    await hisData(his)

    const size = thePicturePanel(his.page).getByLabel(words('crop.size'), { exact: true })

    await size.focus()
    await size.press('ArrowLeft')
    await size.press('ArrowLeft')
    await size.press('ArrowLeft')

    const moved = await sendsThePicture(his.page)

    expect(moved.status(), `what the moved circle was answered: ${await whatItSaid(moved)}`).toBeLessThan(300)
    /* THAT NO FILE WENT IS ASKED OF THE ROW AND NOT OF THE REQUEST: Playwright hands back neither the body nor its size
       for a request that carries a file, so both checks of the request let through the mutation that sends the picture
       again with the moved circle (measured). A file sent again is a new picture, which the row's `photoId` below names. */

    const [circled] = await theProfileRowsOf(moderator.person, member.memberNumber, 'photo')

    expect(circled?.id, 'the moved circle made another row').toBe(row.id)
    expect(circled?.photoId, 'the moved circle changed the picture').toBe(overwritten[0]?.photoId)
    expect(Number(circled?.crop?.size), 'the row does not hold the circle he moved').toBeLessThan(Number(overwritten[0]?.crop?.size))

    /* THE MODERATOR'S DECISION IS ABOUT THE PICTURE HE SAW: he has the second on his screen, the member sends a
       third, and the approval of the second is refused; nothing is public. */
    const waitingCard = await opensHisCard(checker, member, 'photo')

    await expect(waitingCard).toHaveCount(1)
    await hisData(his)
    await choosesAPicture(his.page, third)
    expect((await sendsThePicture(his.page)).status()).toBeLessThan(300)

    const stale = await approves(checker, waitingCard)

    expect(stale.status(), 'the approval of a picture the member has replaced went through').toBe(409)
    expect((await thePublicRecordOf(state, member.memberNumber))?.photo, 'a picture became public that nobody approved').toBeNull()

    /* NOW THE APPROVAL OF WHAT HE SEES, ON HIS CARD AND NOT ON THE FIRST ONE. */
    const approved = await approves(checker, await opensHisCard(checker, member, 'photo'))

    expect(approved.status(), `what the approval answered: ${await whatItSaid(approved)}`).toBeLessThan(300)

    const d3 = theDigestOf(third)

    await hisProfile(visitor, member)
    await expect(visitor.page.locator(`main img[src="/api/photos/${d3}"]`).first(), 'the approved picture is not in the head of his profile').toBeAttached()
    expect((await aVisitorAsksFor(state, `/api/photos/${d3}`)).bytes.equals(third), 'the public address does not serve the bytes he sent').toBe(true)
    await hisProfile(his, member)
    expect((await his.page.content()).includes(d3), 'the member does not see his approved picture').toBe(true)
    expect((await thePreviewOf(state, member.memberNumber)).image, 'the card of his profile for networks did not change with the approved picture').not.toBe(shareBefore)

    /* THE OTHER MEMBER'S PICTURE STILL WAITS, and is not public. */
    expect(await theProfileRowsOf(moderator.person, before.memberNumber, 'photo'), 'approving his card decided another member\'s').toHaveLength(1)
    expect((await aVisitorAsksFor(state, `/api/photos/${theDigestOf(hers)}`)).status).toBe(404)

    /* A NEW PICTURE OVER THE APPROVED ONE: the approved one stays on the profile until the new one is approved. */
    await hisData(his)
    await shown(thePicturePanel(his.page).getByText(words('picture.standingNote')))
    await choosesAPicture(his.page, fourth)
    expect((await sendsThePicture(his.page)).status()).toBeLessThan(300)

    const now = await hisPictures(member.person)

    expect(digestIn(now.standing?.photo)).toBe(d3)
    expect(digestIn(now.waiting?.photo)).toBe(theDigestOf(fourth))

    /* THE SCREEN HE SENDS FROM, OPENED AGAIN WITH BOTH PICTURES THERE, and asked of the PANEL OF THE PICTURE only: the circle
       of the header legitimately draws the approved picture, so the same question of the whole page fails on a right portal.
       The panel draws the one that waits (27.09.2026), and not the approved one under the mark that it waits. */
    await hisData(his)
    await shown(thePicturePanel(his.page).getByText(words('picture.waitingNote')), 'with an approved picture standing, the screen does not say the new one waits')
    await expect
      .poll(async () => (await theSourcesIn(thePicturePanel(his.page))).some((src) => src.includes(theDigestOf(fourth))), {
        message: 'the panel of the picture does not draw the picture that waits',
      })
      .toBe(true)
    expect(
      (await theSourcesIn(thePicturePanel(his.page))).filter((src) => src.includes(d3)),
      'the panel of the picture draws the approved picture under the mark that the new one waits',
    ).toEqual([])
    await hisProfile(visitor, member)
    expect((await visitor.page.content()).includes(theDigestOf(fourth)), 'the new picture is on the profile before it is approved').toBe(false)
    await expect(visitor.page.locator(`main img[src="/api/photos/${d3}"]`).first(), 'the approved picture left the profile while the new one waits').toBeAttached()

    /* AND ON THE LIST OF MEMBERS, a second reader of the same picture. */
    await open(visitor, `${state.portal}/sr/takmicari`)
    await visitor.page.getByLabel(words('competitors.search'), { exact: true }).fill(member.name.split(' ')[0] ?? '')
    await untilItStopsTalking(visitor)

    const listed = await visitor.page.content()

    expect(listed.includes(d3), 'the list of members does not draw his approved picture').toBe(true)
    expect(listed.includes(theDigestOf(fourth)), 'the list of members draws his waiting picture').toBe(false)

    quiet(his, 'he sent his pictures and read his profile')
    quiet(visitor, 'a visitor read his profile')
    quietBut(checker, 'the moderator approved a picture that had changed', '/decision')
  })
})

test('D3: his words wait in the queue, a correction overwrites them, the profile shows the approved words until the next are approved, and an empty text removes them at once', async ({ browser }) => {
  test.setTimeout(300_000)

  const member = await aPaidMember(state, 'Reci')
  const before = await aPaidMember(state, 'Ranije')
  const moderator = await aModeratorWith(state, 'queue:profiles')
  const withoutTheRight = theModeratorWithoutTheRight(state)
  const mark = aMark()
  const [t1, t2, t3, hers] = [`Prvi tekst ${mark}.`, `Ispravljen tekst ${mark}.`, `Treći tekst ${mark}.`, `Njen tekst ${mark}.`]

  /* ANOTHER MEMBER'S WORDS WAIT FIRST, so his card is never the first. */
  const sentFirst = await before.person.send('PUT', '/api/me', { bio: hers })

  if (sentFirst.status > 299) {
    throw notMeasured(`the words of the member set ahead were refused: ${String(sentFirst.status)} ${sentFirst.text.slice(0, 200)}`)
  }

  const his = await aVisitorWith(browser, state, member.session)
  const visitor = await aVisitor(browser, state)
  const checker = await aVisitor(browser, state, 'superadmin')

  /** Writes his words on „Moji podaci" and presses „Pošalji". */
  async function writes(words_: string) {
    await hisData(his)
    await theWordsPanel(his.page).getByLabel(startingWith(words('profile.bio'))).fill(words_)

    const [sent] = await Promise.all([
      his.page.waitForResponse((one) => new URL(one.url()).pathname === '/api/me' && one.request().method() === 'PUT'),
      press(theWordsPanel(his.page).getByRole('button', { name: words('bio.send'), exact: true })),
    ])

    expect(sent.status(), `what PUT /api/me answered: ${await whatItSaid(sent)}`).toBeLessThan(300)
  }

  await withVisits([his, visitor, checker], async () => {
    await writes(t1)
    await shown(theWordsPanel(his.page).getByText(words('bio.waitingNote')), 'the screen does not say his words wait')

    /* THE BOX STANDS ON THE PROFILE, AND IT IS EMPTY: the words wait. */
    await hisProfile(visitor, member)
    await expect(theWordsOnTheProfile(visitor.page)).toBeVisible()
    await expect(theWordsOnTheProfile(visitor.page)).toContainText(words('profile.bioEmpty'))
    expect((await thePublicRecordOf(state, member.memberNumber))?.bio ?? '', 'his words are public before anybody approved them').toBe('')

    const [row] = await theProfileRowsOf(moderator.person, member.memberNumber, 'bio')

    expect(row?.body, 'his words are not in the queue of the moderator who holds queue:profiles').toBe(t1)
    expect(await theProfileRowsOf(withoutTheRight, member.memberNumber, 'bio'), 'a moderator without queue:profiles is served his words').toEqual([])

    /* A CORRECTION BEFORE THE DECISION: one row, holding the corrected words (measured; see the head of this file). */
    await writes(t2)

    const corrected = await theProfileRowsOf(moderator.person, member.memberNumber, 'bio')

    expect(corrected.map((one) => one.body), 'a correction of his words did not overwrite the one row').toEqual([t2])
    expect(corrected[0]?.id, 'a correction of his words made another row').toBe(row?.id)
    await hisData(his)
    await expect(theWordsPanel(his.page).getByLabel(startingWith(words('profile.bio')))).toHaveValue(t2)
    await shown(theWordsPanel(his.page).getByText(words('bio.waitingNote')))

    /* THE APPROVAL, ON HIS CARD: the profile shows them, and the other member's words are still nobody's to read. */
    const approved = await approves(checker, await opensHisCard(checker, member, 'bio'))

    expect(approved.status(), `what the approval answered: ${await whatItSaid(approved)}`).toBeLessThan(300)
    await hisProfile(visitor, member)
    await expect(theWordsOnTheProfile(visitor.page)).toContainText(t2)
    expect((await thePublicRecordOf(state, before.memberNumber))?.bio ?? '', 'approving his words published another member\'s').toBe('')

    /* NEW WORDS OVER THE APPROVED ONES: the approved stay on the profile, the new ones wait, and he sees them waiting. */
    await writes(t3)
    await hisProfile(visitor, member)
    await expect(theWordsOnTheProfile(visitor.page)).toContainText(t2)
    await expect(theWordsOnTheProfile(visitor.page), 'the new words are public before they are approved').not.toContainText(t3)
    await hisData(his)
    await expect(theWordsPanel(his.page).getByLabel(startingWith(words('profile.bio')))).toHaveValue(t3)
    await shown(theWordsPanel(his.page).getByText(words('bio.waitingNote')))

    /* AN EMPTY TEXT FROM THE OTHER MEMBER, WHOSE WORDS ARE APPROVED NOW: they leave the profile at once, and nothing waits. */
    expect((await approves(checker, await opensHisCard(checker, before, 'bio'))).status()).toBeLessThan(300)
    expect((await thePublicRecordOf(state, before.memberNumber))?.bio).toBe(hers)

    const removed = await before.person.send('PUT', '/api/me', { bio: '' })

    expect(removed.status, `what an empty text was answered: ${removed.text.slice(0, 200)}`).toBeLessThan(300)
    expect((await thePublicRecordOf(state, before.memberNumber))?.bio ?? '', 'an empty text did not remove the words at once').toBe('')
    expect(await theProfileRowsOf(moderator.person, before.memberNumber, 'bio'), 'an empty text was put in front of a moderator').toEqual([])

    quiet(his, 'he wrote his words')
    quiet(visitor, 'a visitor read his profile')
    quiet(checker, 'the moderator approved words')
  })
})
