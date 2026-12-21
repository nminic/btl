/**
 * E1 TO E4: AN EVENT FROM THE ADMINISTRATION TO THE CALENDAR, ITS RACES KEPT AS THEY WERE WRITTEN, A RATING THROUGH THE
 * QUEUE OF COMMENTS, AND „IDEM NA TRKU" ON THE PROFILE (predlog e2e, phase 2).
 *
 * <p>Each case makes its own members, events and races (`support/league.ts`) and asserts about them and nothing
 * else. Every one runs on every day of the suite; where a half depends on the road a result takes on the day
 * (E3 needs a result that counts, E4 a result that waits), the road is the one the day leaves open and the
 * tables of `support/league.ts` say which.
 *
 * <p><b>WHAT E4 DOES NOT MEASURE, and it is a boundary written here and not a pass</b> (PENDING, PR 894, medium; PDL P6,
 * IZVEDENO 07.12.2026, „Vraćen rezultat se ne računa kao unet"): no case here SENDS A RESULT BACK, so a server that counted
 * a returned run as one that waits is not told apart by any of them. That half is held by the backend, and measured
 * 08.12.2026: `AttendanceApi` with `v.state = 'waiting'` turned into `v.state in ('waiting', 'rejected')` fails
 * `AttendanceApiTest` (18 cases, 1 failure, on its assertion).
 */
import { expect, test, type Page, type Request } from '@playwright/test'
import {
  A_MEMBER_REPORTS_ON,
  aCountedResult,
  aMark,
  aPaidMember,
  anEvent,
  dayFrom,
  theModerator,
  theWaitingRunOf,
  typed,
  type Member,
} from './support/league.ts'
import { aVisitor, aVisitorWith, open, untilItStopsTalking, type Visit } from './support/opening.ts'
import { aModeratorWith } from './support/profile.ts'
import { literally, theCellUnder, theRowWith } from './support/reading.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { press, quiet, shown, theRacesOfTheEvent, theWayToEnter, withVisits } from './support/visits.ts'
import { words } from './support/words.ts'

const day = theDay()

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

const startingWith = (text: string) => new RegExp(`^${literally(text)}`)

/** The name of a cell of the table of races of the administration, „Trka, 2. trka". */
const raceCell = (field: string, at: number) => `${words(field)}, ${words('admin.form.raceNumber', { which: at })}`

/** The requests a page sends to write races, as „METHOD /path", from the moment this is called. */
function theRaceWrites(page: Page): string[] {
  const seen: string[] = []

  page.on('request', (request: Request) => {
    const path = new URL(request.url()).pathname

    if (path.startsWith('/api/races') && request.method() !== 'GET') {
      seen.push(`${request.method()} ${path}`)
    }
  })

  return seen
}

/** What the table of races on the page of an event says of one race under a column. */
async function ofTheRace(page: Page, race: string, column: string): Promise<string> {
  return theCellUnder(theRacesOfTheEvent(page), theRowWith(theRacesOfTheEvent(page), race), words(column))
}

test('E1: the superadmin makes an event with two races on the screen of events, and the calendar, the day and the event show it', async ({ browser }) => {
  const mark = aMark()
  const name = `E2e Ejedan ${mark}`
  const date = dayFrom(day, 20)
  const races = [`Ejedan polumaraton ${mark}`, `Ejedan deset ${mark}`]
  const admin = await aVisitor(browser, state, 'superadmin')
  const visitor = await aVisitor(browser, state)

  await withVisits([admin, visitor], async () => {
    await open(admin, `${state.portal}/sr/administracija/dogadjaji`)
    await press(admin.page.getByRole('button', { name: words('admin.form.new.events'), exact: true }))

    const form = admin.page.getByRole('form', { name: words('admin.form.new.events') })

    await form.getByLabel(words('admin.field.eventName'), { exact: true }).fill(name)
    await form.getByLabel(words('admin.field.date'), { exact: true }).fill(typed(date))
    await form.getByLabel(words('admin.field.city'), { exact: true }).fill('Beograd')
    await press(admin.page.getByRole('listbox', { name: words('form.places') }).getByRole('option').first())

    for (const [at, race] of races.entries()) {
      await press(form.getByRole('button', { name: words('admin.form.new.races'), exact: true }))
      await form.getByLabel(raceCell('admin.field.raceName', at + 1), { exact: true }).fill(race)
      await form.getByLabel(raceCell('admin.field.distanceKm', at + 1), { exact: true }).fill(at === 0 ? '21.1' : '10')
    }

    const [made] = await Promise.all([
      admin.page.waitForResponse((answer) => new URL(answer.url()).pathname === '/api/events' && answer.request().method() === 'POST'),
      form.getByRole('button', { name: words('form.submit'), exact: true }).click(),
    ])

    expect(made.status(), 'the event was not made').toBe(201)
    await untilItStopsTalking(admin)
    quiet(admin, 'the superadmin made an event')

    /* THE DAY OF THE CALENDAR NAMES IT, and the way from it is the way to the event. */
    await open(visitor, `${state.portal}/sr/kalendar/dan/${date}`)
    await press(visitor.page.getByRole('main').getByRole('link', { name: startingWith(name) }))
    await shown(visitor.page.getByRole('heading', { level: 1, name }))
    await untilItStopsTalking(visitor)

    for (const [at, race] of races.entries()) {
      await expect(theRowWith(theRacesOfTheEvent(visitor.page), race), `the event does not show the race ${race}`).toHaveCount(1)
      expect(await ofTheRace(visitor.page, race, 'event.distance'), `the race ${race} does not have the length it was made with`).toContain(at === 0 ? '21,10' : '10,00')
    }

    /* AND THE CALENDAR ITSELF, at the month of the event, by the address its own buttons write (`?mesec=`): the
       month it opens on without one is its own choice (`defaultMonth`), and on a fresh stack it is not this one. */
    await open(visitor, `${state.portal}/sr/kalendar?mesec=${date.slice(0, 7)}`)
    await expect(visitor.page.getByRole('main').getByRole('link', { name: startingWith(name) }).first(), 'the calendar does not name the event').toBeAttached()
    quiet(visitor, 'a visitor read the calendar, the day and the event')
  })
})

test('E2: saving an event in which one timed race was renamed sends that race alone, and no race loses its climb and its fall', async ({ browser }) => {
  const mark = aMark()
  const event = await anEvent(state, `E2e Edva ${mark}`, dayFrom(day, 15), [
    { name: `Edva sest sati ${mark}`, date: dayFrom(day, 15), kind: 'time', limitSeconds: 21600, ascentM: 120, descentM: 80 },
    { name: `Edva polumaraton ${mark}`, date: dayFrom(day, 15), kind: 'length', distanceKm: 21.1, ascentM: 250, descentM: 250 },
  ])
  const [timed, measured] = event.races

  if (timed === undefined || measured === undefined) {
    throw notMeasured('the event of E2 was made without its two races')
  }

  const renamed = `Edva sest sati preimenovana ${mark}`
  const admin = await aVisitor(browser, state, 'superadmin')
  const visitor = await aVisitor(browser, state)

  await withVisits([admin, visitor], async () => {
    /* The window „Podaci događaja” of the screen „Događaji”, opened by its address, which is the road its row and the calendar
       take (phase 4 of „Događaji”, 21.12.2026). */
    await open(admin, `${state.portal}/sr/administracija/dogadjaji?izmena=${String(event.id)}`)

    const form = admin.page.getByRole('form', { name: words('admin.form.edit.events') })

    /* THE ROW OF THE TIMED RACE, found by the name it holds: the screen orders the races by its own rule, not by the order they were made in. */
    const rows = [1, 2].map((at) => form.getByLabel(raceCell('admin.field.raceName', at), { exact: true }))
    const values = await Promise.all(rows.map((one) => one.inputValue()))
    const row = rows[values.indexOf(timed.name)]

    expect(row, `the screen does not hold the race ${timed.name} among ${JSON.stringify(values)}`).toBeDefined()
    await row?.fill(renamed)

    const writes = theRaceWrites(admin.page)

    await Promise.all([
      admin.page.waitForResponse((answer) => new URL(answer.url()).pathname === `/api/events/${String(event.id)}` && answer.request().method() === 'PUT'),
      form.getByRole('button', { name: words('form.submit'), exact: true }).click(),
    ])
    await untilItStopsTalking(admin)
    quiet(admin, 'the superadmin saved the event')

    expect(writes, 'the save sent other races than the one that was renamed (ADL, 20.10.2026: „Čuvanje događaja šalje samo trke koje su promenjene")').toEqual([
      `PUT /api/races/${String(timed.id)}`,
    ])

    await open(visitor, `${state.portal}/sr/kalendar/${event.slug}`)
    expect(await ofTheRace(visitor.page, renamed, 'event.ascent'), 'the renamed timed race lost its climb').toBe('120')
    expect(await ofTheRace(visitor.page, renamed, 'event.descent'), 'the renamed timed race lost its fall').toBe('80')
    expect(await ofTheRace(visitor.page, measured.name, 'event.ascent'), 'the race nobody touched lost its climb').toBe('250')
    expect(await ofTheRace(visitor.page, measured.name, 'event.descent'), 'the race nobody touched lost its fall').toBe('250')
    quiet(visitor, 'a visitor read the event')
  })
})

/** The comments on the page of an event, and the one of a member. */
const hisComment = (page: Page, member: Member) =>
  page.getByRole('list', { name: words('event.comments'), exact: true }).getByRole('listitem').filter({ hasText: member.name })

/** Gives a mark of 1 to 5 to one of the three questions of a rating, by the keyboard, as the stars are drawn over the radios. */
async function marks(page: Page, question: string, mark: number) {
  await page.getByRole('radiogroup', { name: words(question), exact: true }).getByRole('radio', { name: words('event.rating.stars', { count: mark, of: 5 }), exact: true }).focus()
  await page.keyboard.press('Space')
}

test('E3: a member who ran the event rates it with a comment, nobody reads it before the superadmin approves it, and then a member does and a visitor does not', async ({ browser }) => {
  const mark = aMark()
  const event = await anEvent(state, `E2e Etri ${mark}`, dayFrom(day, -6), [
    { name: `Etri deset ${mark}`, date: dayFrom(day, -6), kind: 'length', distanceKm: 10, ascentM: 0, descentM: 0 },
  ])
  const race = event.races[0]

  if (race === undefined) {
    throw notMeasured('the event of E3 was made without its race')
  }

  /* „članovi mogu da ocene samo događaje na kojima imaju upisan rezultat" (PDL), so both have one. The other one
     rates first, so the comment the superadmin approves is never the only one waiting, nor the first. */
  const other = await aPaidMember(state, 'Drugi')
  const member = await aPaidMember(state, 'Ocena')

  await aCountedResult(state, other, race.id, 10, 3300)
  await aCountedResult(state, member, race.id, 10, 3000)
  expect((await other.person.send('POST', '/api/comments', { eventId: event.id, organisation: 1, value: 1, ambience: 1, body: `Drugi komentar ${mark}` })).status).toBe(201)

  const text = `Dobro organizovano, e2e ${mark}.`
  const his = await aVisitorWith(browser, state, member.session)
  const admin = await aVisitor(browser, state, 'superadmin')
  const reader = await aVisitor(browser, state, 'standing')
  const visitor = await aVisitor(browser, state)

  await withVisits([his, admin, reader, visitor], async () => {
    await open(his, `${state.portal}/sr/kalendar/${event.slug}`)
    await press(his.page.getByRole('link', { name: words('event.addComment'), exact: true }))
    await shown(his.page.getByRole('heading', { level: 1, name: event.name }))
    await untilItStopsTalking(his)
    await marks(his.page, 'event.rating.organisation', 4)
    await marks(his.page, 'event.rating.value', 5)
    await marks(his.page, 'event.rating.ambience', 3)
    await his.page.getByLabel(startingWith(words('event.commentText'))).fill(text)
    await press(his.page.getByRole('button', { name: words('event.commentSend'), exact: true }))
    await expect(his.page.getByRole('heading', { level: 1, name: words('event.commentTitle') }), 'the screen does not say the rating was sent').toBeVisible()
    quiet(his, 'he rated the event')

    /* BEFORE THE DECISION nobody else reads it, and a member with a fee that stands is the one who would. */
    await open(reader, `${state.portal}/sr/kalendar/${event.slug}`)
    await expect(hisComment(reader.page, member), 'his rating with a comment is published before anybody approved it').toHaveCount(0)

    /* THE SUPERADMIN APPROVES HIS, found by his name, in the window of the comments that wait on the event, which holds another
       one of the same event (the work list of the screen „Događaji” since its phase 4, 21.12.2026). */
    await open(admin, `${state.portal}/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari`)
    await press(admin.page.getByRole('button', { name: new RegExp(`^${words('eventTable.work.commentsTitle', { event: event.name }).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, `) }))

    const card = admin.page.getByRole('dialog', { name: words('eventTable.work.commentsTitle', { event: event.name }) }).getByRole('listitem').filter({ hasText: member.name })

    await expect(card, 'his comment is not in the window of the comments of the event').toHaveCount(1)
    await expect(card, 'the queue does not carry what he wrote').toContainText(text)
    await press(card.getByRole('button', { name: words('review.approve'), exact: true }))
    await expect(card, 'his comment is still in the queue after it was approved').toHaveCount(0)
    await untilItStopsTalking(admin)
    quiet(admin, 'the superadmin approved the comment')

    /* AFTER IT: a member reads his words and his marks, and a visitor reads neither. */
    await open(reader, `${state.portal}/sr/kalendar/${event.slug}`)
    await expect(hisComment(reader.page, member), 'his approved comment does not carry his words').toContainText(text)
    await expect(
      hisComment(reader.page, member).getByRole('img', { name: `${words('event.rating.organisation')}: ${words('event.rating.stars', { count: 4, of: 5 })}` }),
      'his approved comment does not carry the mark he gave the organisation',
    ).toBeVisible()
    await expect(hisComment(reader.page, other), 'the comment nobody approved is published').toHaveCount(0)
    quiet(reader, 'a member read the event')

    await open(visitor, `${state.portal}/sr/kalendar/${event.slug}`)
    await expect(visitor.page.getByRole('main'), 'a visitor reads a comment').not.toContainText(text)
    quiet(visitor, 'a visitor read the event')
  })
})

/** The races a member's profile plans, opened, as the reader of `visit` is shown them. */
async function thePlannedOn(visit: Visit, member: Member) {
  await open(visit, `${state.portal}/sr/takmicar/${member.memberNumber}`)

  const opener = visit.page.getByRole('button', { name: startingWith(words('profile.plannedHeading')) })

  if ((await opener.count()) === 1 && (await opener.getAttribute('aria-expanded')) !== 'true') {
    await press(opener)
  }

  return visit.page.getByRole('table', { name: words('profile.plannedHeading'), exact: true })
}

/** The button „Idem" of a race on the page of an event. */
const going = (page: Page, race: string) => page.getByRole('button', { name: startingWith(words('event.goingOnRace', { race })) })

async function goesTo(visit: Visit, race: string, pressed: boolean) {
  await press(going(visit.page, race))
  await expect(going(visit.page, race), `the button of ${race} does not say whether he is going`).toHaveAttribute('aria-pressed', String(pressed))
  await untilItStopsTalking(visit)
}

test('E4: „Idem" puts a race on his profile, a second press takes it off, and a result on it takes it off for whom the owner decided', async ({ browser }) => {
  const mark = aMark()
  /* TODAY: a race is planned to the end of its day and a result may be sent from its morning, so both hold at once. */
  const event = await anEvent(state, `E2e Ecetiri ${mark}`, day, [
    { name: `Ecetiri deset ${mark}`, date: day, kind: 'length', distanceKm: 10, ascentM: 0, descentM: 0 },
    { name: `Ecetiri pet ${mark}`, date: day, kind: 'length', distanceKm: 5, ascentM: 0, descentM: 0 },
  ])
  const [race, other] = event.races

  if (race === undefined || other === undefined) {
    throw notMeasured('the event of E4 was made without its two races')
  }

  const member = await aPaidMember(state, 'Idem')
  const his = await aVisitorWith(browser, state, member.session)
  const reader = await aVisitor(browser, state, 'standing')
  const admin = await aVisitor(browser, state, 'superadmin')
  const moderator = await aVisitor(browser, state, 'moderator')
  /* A MODERATOR WITHOUT THE RIGHT TO THE QUEUE OF RESULTS, made for this case with the right over the events only. PDL P6,
     07.12.2026, the part that is DERIVED and not the owner's own words (IZVEDENO 07.12.2026, from „Moderator vidi samo
     redove i entitete za koje ima pravo"): „moderatoru bez tog prava rezultat na čekanju se ne računa". So he is told
     what another member is told: the race stays planned while the result waits, and goes once it is approved. */
  const withoutTheQueue = await aVisitorWith(browser, state, (await aModeratorWith(state, 'entity:events')).session)

  await withVisits([his, reader, admin, moderator, withoutTheQueue], async () => {
    /* HE IS GOING TO BOTH RACES, AND THEN NOT TO THE SECOND. */
    await open(his, `${state.portal}/sr/kalendar/${event.slug}`)
    await goesTo(his, race.name, true)
    await goesTo(his, other.name, true)
    await goesTo(his, other.name, false)
    quiet(his, 'he said he was going')

    /* THE ADMINISTRATION IS SHOWN IT TOO, before the result is sent: without this the half below that says the race is gone
       for the superadmin and for the moderator would hold for a list the administration is never given. */
    for (const [who, visit] of [
      ['he himself', his],
      ['another member', reader],
      ['the superadmin', admin],
      ['the moderator who may read the queue of results', moderator],
      ['the moderator who may not read the queue of results', withoutTheQueue],
    ] as const) {
      const planned = await thePlannedOn(visit, member)

      await expect(theRowWith(planned, race.name), `${who} is not shown the race he is going to`).toHaveCount(1)
      await expect(theRowWith(planned, other.name), `${who} is shown the race he said he is not going to`).toHaveCount(0)
    }

    if (A_MEMBER_REPORTS_ON[day] === true) {
      /* A RESULT OF HIS THAT WAITS: gone for him and for the administration that may read the queue, still there for another member. */
      await open(his, `${state.portal}/sr/kalendar/${event.slug}`)
      await press(theWayToEnter(his.page, race.name))
      await shown(his.page.getByRole('heading', { level: 1, name: words('report.title') }))
      await untilItStopsTalking(his)
      await his.page.getByLabel(words('newResult.hours'), { exact: true }).fill('0')
      await his.page.getByLabel(words('newResult.minutes'), { exact: true }).fill('45')
      await his.page.getByLabel(words('newResult.seconds'), { exact: true }).fill('0')
      await his.page.getByLabel(words('newResult.link'), { exact: true }).fill('https://btl-e2e.test/rezultati')
      await press(his.page.getByRole('button', { name: words('report.submit'), exact: true }))
      await expect(his.page.getByRole('heading', { level: 1, name: words('newResult.doneTitle') }), 'the screen does not say the run was sent').toBeVisible()

      for (const [who, visit] of [['he himself', his], ['the superadmin', admin], ['the moderator who may read the queue of results', moderator]] as const) {
        await expect(theRowWith(await thePlannedOn(visit, member), race.name), `${who} is still shown a race his result waits on`).toHaveCount(0)
      }

      await expect(theRowWith(await thePlannedOn(reader, member), race.name), 'another member is no longer shown the race, so a result that waits was told to him').toHaveCount(1)
      await expect(
        theRowWith(await thePlannedOn(withoutTheQueue, member), race.name),
        'the moderator who may not read the queue of results is no longer shown the race, so a result that waits was told to him',
      ).toHaveCount(1)

      expect(
        (await theModerator(state).send('POST', `/api/verification/${String(await theWaitingRunOf(state, member, race.id))}/decision`, { approved: true, reason: '' })).status,
        'the moderator could not approve his run',
      ).toBe(200)
    } else {
      /* A RESULT THE LEAGUE ENTERS counts at once, and the race is gone for everybody. */
      await aCountedResult(state, member, race.id, 10, 2700)
      await expect(theRowWith(await thePlannedOn(his, member), race.name), 'he is still shown a race the league entered his result on').toHaveCount(0)
    }

    await expect(theRowWith(await thePlannedOn(reader, member), race.name), 'another member is still shown a race his result counts on').toHaveCount(0)
    await expect(
      theRowWith(await thePlannedOn(withoutTheQueue, member), race.name),
      'the moderator who may not read the queue of results is still shown a race his result counts on',
    ).toHaveCount(0)

    for (const visit of [his, reader, admin, moderator, withoutTheQueue]) {
      quiet(visit, 'his profile was read')
    }
  })
})
