/**
 * R1 TO R5: A RESULT FROM THE SCREEN IT IS SENT ON TO EVERY SCREEN THAT READS IT (predlog e2e, phase 2, „upis pa
 * čitanje, kičma lige").
 *
 * <p>Each case makes its own members, its own event and its own races (`support/league.ts`), and asserts about
 * them and nothing else. The flows are driven through the screens; what a case only needs to STAND (a result
 * that counts before it is corrected) is made through the routes, and is never what the case measures.
 *
 * <p><b>Which cases exist depends on the day</b>, and that is the server's answer held by the first case here:
 * a member reports a run himself on 22.11.2027 and on 15.03.2027, the league enters one on 30.09.2026 and on
 * 15.03.2027 (`A_MEMBER_REPORTS_ON`, `THE_LEAGUE_ENTERS_ON`). So R1 to R4 run on the second and the third day, and
 * R5 on the first and the third.
 *
 * <p><b>The TABLE of a season and the TOP LISTS of a season are read for HIS NUMBER on the third day, 15.03.2027,
 * and only there</b> (`A_RESULT_STANDS_ON`, held to the server's `inItsStanding` by the first case). That is the
 * one day on which a member a case makes holds the running season with the right to rank: he pays before 31 March,
 * and a run he reports counts in its standing once it is approved (PDL P9, „Rezultat ulazi u rang liste tek posle
 * odobrenja"). On the other two days a run is in no standing: on 30.09.2026 the only season the table serves is
 * 2027 and no race of it has been run; on 22.11.2027 every member a case can make holds the season 2028, so a run
 * of 2027 is in none. R1 asserts the absence there, so a day on which that stops being true fails the case.
 *
 * <p><b>The table of the running season draws every member who holds it, with no race and 0,00</b> (PDL P7,
 * 18.10.2026), so on the third day a name in the table is no evidence of anything: R1 reads the NUMBER in his row,
 * and the number in the row of a member whose run on the same race still waits, which must stay 0,00.
 *
 * <p><b>The top lists before 1.1.2027 open on the warm-up</b>, which counts every result run before the first
 * season (PDL, „Zagrevanje: istorijski prikaz pre prve sezone", 12.11.2026), so on 30.09.2026 a result the league
 * just entered is on them, with its number, although the server says of it `inItsSeason: false, inItsStanding:
 * false`: R5 reads it there. After 1.1.2027 the warm-up „se ne prikazuje i ne ponavlja", the lists read a season,
 * and a season's list counts what the season's standing counts: R1 reads them for his number on the third day and
 * for his absence on 22.11.2027, and R5 reads the board of the season on the third day.
 *
 * <p><b>What R1 does not reach, and it is a boundary written here, not a pass:</b> the CATEGORY and the GENDER of
 * a table. Every member the suite makes registers as a man of the same year of birth and as a beginner
 * (`register` in `support/seed.ts`), so a table opened on another category or on the women has nobody of the suite
 * in it to be wrong about. Nor his PLACE in the table or on a board: the other cases of the day write into the
 * same season, in an order the suite does not fix. A board of the top lists holds ten places (`TopBoards.tsx`,
 * `PLACES`); a board full of better runs of other cases, with his not on it, is „not measured" and says so; a board
 * full of runs that are NOT better than his is a fault of the portal and is a failure (`theRowOnTheBoard`).
 *
 * <p><b>Nor the difference between `inItsStanding` and `inItsSeason`</b> (PENDING, PR 895, low): they differ only for a
 * run after 31 March by a member who did not hold the right to rank, and on none of the three days is there such a
 * member, so a `standingSeasonOf` that read `inItsSeason` would pass on all of them. A boundary written here, not a pass.
 */
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  A_MEMBER_REPORTS_ON,
  A_RESULT_STANDS_ON,
  THE_LEAGUE_ENTERS_ON,
  aCountedResult,
  aMark,
  aPaidMember,
  aPicture,
  anEvent,
  dayFrom,
  theModerator,
  typed,
  type Member,
} from './support/league.ts'
import { aVisitor, aVisitorWith, open, untilItStopsTalking, type Visit } from './support/opening.ts'
import { POINTS, literally, theCellUnder, theRowWith } from './support/reading.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import {
  press,
  quiet,
  shown,
  theRacesOnTheProfile,
  theResultsOfTheEvent,
  theWayToEnter,
  withVisits,
} from './support/visits.ts'
import { noticeWords, words } from './support/words.ts'

const day = theDay()
const aMemberReports = A_MEMBER_REPORTS_ON[day]
const theLeagueEnters = THE_LEAGUE_ENTERS_ON[day]
const aResultStands = A_RESULT_STANDS_ON[day]

if (aMemberReports === undefined || theLeagueEnters === undefined || aResultStands === undefined) {
  throw notMeasured(`${day} is a day of the suite and the tables of support/league.ts do not say which road a result takes on it`)
}

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

/** A label of a form that may carry „(neobavezno)" after it, which is the form's to add and not a word of the field. */
const startingWith = (key: string) => new RegExp(`^${literally(words(key))}`)

/** Fills the hours, minutes and seconds of a form, or of the part of a page given as `within`. */
async function theTime(within: Page | ReturnType<Page['getByRole']>, hours: string, minutes: string, seconds: string) {
  await within.getByLabel(words('newResult.hours'), { exact: true }).fill(hours)
  await within.getByLabel(words('newResult.minutes'), { exact: true }).fill(minutes)
  await within.getByLabel(words('newResult.seconds'), { exact: true }).fill(seconds)
}

/** Waits for the sentence a form of a result says once the server took it. */
const sent = (visit: Visit) =>
  expect(visit.page.getByRole('heading', { level: 1, name: words('newResult.doneTitle') }), 'the screen does not say the run was sent').toBeVisible()

/** Reports a run from the page of an event, the way a member does: the row of the race, its form, the time and a link. */
async function reportsFromTheEvent(visit: Visit, slug: string, race: string, time: [string, string, string]) {
  await open(visit, `${state.portal}/sr/kalendar/${slug}`)
  await press(theWayToEnter(visit.page, race))
  await shown(visit.page.getByRole('heading', { level: 1, name: words('report.title') }))
  await untilItStopsTalking(visit)
  await theTime(visit.page, ...time)
  await visit.page.getByLabel(words('newResult.link'), { exact: true }).fill('https://btl-e2e.test/rezultati')
  await press(visit.page.getByRole('button', { name: words('report.submit'), exact: true }))
  await sent(visit)
}

/** What the server says of a member's run on a race, read by the race and never as the first of his runs. */
async function hisRunOn(member: Member, raceId: number): Promise<Record<string, unknown>> {
  const served: unknown = (await member.person.send('GET', `/api/competitors/${member.memberNumber}/results`)).json()
  const found: unknown = (Array.isArray(served) ? served : []).find(
    (one: unknown) => typeof one === 'object' && one !== null && 'raceId' in one && one.raceId === raceId,
  )

  if (typeof found !== 'object' || found === null) {
    throw notMeasured(`the server serves no run of ${member.name} on the race ${String(raceId)}: ${JSON.stringify(served)}`)
  }

  return { ...found }
}

/** How many places a board of the top lists holds (`frontend/src/pages/TopBoards.tsx`, `PLACES`). */
const A_BOARD_HOLDS = 10

/** A figure as the portal prints it (`58,71`, `1.234,50`) as a number. */
function aFigure(printed: string): number {
  return Number(printed.replace(/\./g, '').replace(',', '.'))
}

/**
 * The one row of a board of the top lists that holds every one of the texts. A board holds ten places and the
 * other cases of the day write into the same season, so a board that is full of other runs, with this one not on
 * it, says nothing about the portal: that is „not measured", and it says the board is full.
 *
 * <p><b>But only where the runs that fill it are at least as good as this one</b> (PENDING, PR 895, medium): a full board
 * whose LAST place holds less than he does is a board that should hold him and does not, which is a fault of the
 * portal and a failure, not „not measured" (`atLeast` is his figure, `column` the one it is under). Ties are not a
 * fault: with an equal figure he may be the eleventh.
 */
async function theRowOnTheBoard(board: Locator, what: string, column: string, atLeast: string, ...texts: string[]): Promise<Locator> {
  const row = theRowWith(board, ...texts)

  try {
    await expect(row, `${what} is not on the board`).toHaveCount(1)
  } catch (missing) {
    const places = board.locator('tbody tr')
    const filled = await places.count()

    if (filled >= A_BOARD_HOLDS) {
      const lowest = await theCellUnder(board, places.last(), column)

      if (aFigure(lowest) >= aFigure(atLeast)) {
        throw notMeasured(`the board is full: ${what} is not on it, and its ${String(filled)} rows are runs of other cases of the day that are at least as good (the last holds ${lowest}, he holds ${atLeast}), so it says nothing about the portal`)
      }

      throw new Error(`the board is full and ${what} is not on it, although its last place holds ${lowest} and he holds ${atLeast}: the board does not hold the best ones`, { cause: missing })
    }

    throw missing
  }

  return row
}

/**
 * THE TASK OF A MEMBER'S RUN ON A RACE IN THE WORK LIST OF THE SCREEN „DOGAĐAJI”, after the page was opened again: the button
 * of its row that opens its window, whichever of the three kinds it is (a report, a correction, a new race). Since phase 4 of
 * „Događaji” (the plan of 20.12.2026) a run is decided in that window, and the queue „Rezultati” is gone; the screen is the
 * superadmin's, so the visit that decides is his (the boundary of phase 4: there are no moderators, owner, 20.12.2026).
 */
async function hisRowInTheQueue(moderator: Visit, member: Member, race: string) {
  await open(moderator, `${state.portal}/sr/administracija/dogadjaji?prikaz=akcija`)
  /* Searched by his name, as the work list is searched: the list holds every task of the stack, a page at a time. */
  await moderator.page.getByRole('searchbox', { name: words('eventTable.search'), exact: true }).fill(member.name)

  const named = [
    words('eventTable.work.approveNamed', { who: member.name, race }),
    words('eventTable.work.approveCorrectionNamed', { who: member.name, race }),
  ].map(literally)
  /* A run on a race the calendar does not hold is named by the EVENT its member typed, or by the race where he typed none
     (`eventWork.ts`, `nameOfANewRace`), and the member is his own in every case, so any name before his will do. */
  const placing = literally(words('eventTable.work.placeRaceNamed', { name: 'NAME', who: member.name })).replace('NAME', '.+')

  return moderator.page.getByRole('button', { name: new RegExp(`^(${[...named, placing].join('|')})$`) })
}

/** The window of the run, opened from its task (`hisRowInTheQueue`). */
async function itsWindow(moderator: Visit, task: Locator) {
  await press(task)

  const window = moderator.page.getByRole('dialog')

  await expect(window, 'the window of his run did not open').toHaveCount(1)

  return window
}

/** A button of the window by its word and the letter that presses it, as the window names it (`review.keyed`). */
const keyed = (word: string, key: string) => words('review.keyed', { word: words(word), key })

test('the roads of a result agree with the day: a member reports where the table says, and the league enters where it says', async () => {
  const member = await aPaidMember(state, 'Put')
  const me: unknown = (await member.person.send('GET', '/api/me')).json()
  const seasons = typeof me === 'object' && me !== null && 'seasonsOpenForAReport' in me ? me.seasonsOpenForAReport : undefined
  const year = Number(day.slice(0, 4))

  expect(Array.isArray(seasons), `GET /api/me does not say which seasons are open for a report: ${JSON.stringify(me)}`).toBe(true)
  expect(Array.isArray(seasons) && seasons.includes(year), `the table says a member ${aMemberReports ? 'may' : 'may not'} report a run of ${year} on ${day}`).toBe(aMemberReports)

  const event = await anEvent(state, `E2e Put ${aMark()}`, dayFrom(day, -5), [
    { name: `Put deset ${aMark()}`, date: dayFrom(day, -5), kind: 'length', distanceKm: 10, ascentM: 0, descentM: 0 },
  ])
  const raceId = event.races[0]?.id ?? -1
  const entered = await theModerator(state).send('POST', `/api/races/${String(raceId)}/results`, {
    rows: [{ memberNumber: member.memberNumber, distanceKm: null, ascentM: null, descentM: null, seconds: 3000 }],
  })

  if (theLeagueEnters) {
    expect(entered.status, `the table says the league enters a run on ${day}, and the route answered ${entered.text}`).toBe(201)
  } else {
    expect(entered.status, `the table says the league enters no run on ${day}, and the route took it`).toBe(400)
    expect(entered.text, 'the league is refused for another reason than the season the member holds').toContain('heHoldsNoMembershipOfTheRunningSeason')
    await aCountedResult(state, member, raceId, 10, 3000)
  }

  /* AND WHETHER THE RUN, NOW COUNTED BY THE ROAD THE DAY LEAVES OPEN, STANDS IN THE STANDING OF ITS SEASON. */
  expect((await hisRunOn(member, raceId)).inItsStanding, `the table says a run ${aResultStands ? 'stands' : 'does not stand'} in a standing on ${day}`).toBe(aResultStands)
})

if (aMemberReports) {
  test('R1: a member reports a run from the page of an event, the moderator approves it, and every screen that shows it says the same number of points', async ({ browser }) => {
    const mark = aMark()
    const event = await anEvent(state, `E2e Rjedan ${mark}`, dayFrom(day, -7), [
      { name: `Rjedan deset ${mark}`, date: dayFrom(day, -7), kind: 'length', distanceKm: 10, ascentM: 100, descentM: 100 },
      { name: `Rjedan polumaraton ${mark}`, date: dayFrom(day, -7), kind: 'length', distanceKm: 21.1, ascentM: 250, descentM: 250 },
    ])
    const [, race] = event.races

    if (race === undefined) {
      throw notMeasured('the event of R1 was made without its second race')
    }

    /* A SECOND RUN ON THE SAME RACE, sent FIRST, by another member, and left waiting: the row the moderator
       approves is therefore never the only one, nor the first, so approving „a row" is not approving his. */
    const decoy = await aPaidMember(state, 'Mamac')

    expect((await decoy.person.send('POST', '/api/results', { raceId: race.id, distanceKm: 21.1, ascentM: 250, descentM: 250, seconds: 7777, link: 'https://btl-e2e.test/mamac', comment: '' })).status).toBe(201)

    const member = await aPaidMember(state, 'Prijava')
    const his = await aVisitorWith(browser, state, member.session)
    const moderator = await aVisitor(browser, state, 'superadmin')
    const visitor = await aVisitor(browser, state)

    await withVisits([his, moderator, visitor], async () => {
      /* HE REPORTS THROUGH THE PAGE OF THE EVENT, from the row of the SECOND race. */
      await reportsFromTheEvent(his, event.slug, race.name, ['1', '45', '0'])

      /* THE MODERATOR APPROVES HIS ROW, found by his name and the race, in a queue that holds another run on the same race. */
      const row = await hisRowInTheQueue(moderator, member, race.name)

      await expect(row, 'his run is not in the queue of results').toHaveCount(1)
      await press((await itsWindow(moderator, row)).getByRole('button', { name: keyed('review.approve', 'O'), exact: true }))
      /* Opened again and searched again, so a row gone is gone from the list and not from the page shown. */
      await hisRowInTheQueue(moderator, member, race.name)
      await expect(row, 'his run is still in the queue after it was approved').toHaveCount(0)
      await untilItStopsTalking(moderator)
      quiet(moderator, 'the moderator approved the run')

      /* THE PROFILE, READ BY A VISITOR: the row of the race, and the sum, which for a member with one run is that run. */
      await open(visitor, `${state.portal}/sr/takmicar/${member.memberNumber}`)

      const races = theRacesOnTheProfile(visitor.page)
      const onTheProfile = await theCellUnder(races, theRowWith(races, race.name), words('profile.columns.points'))

      expect(onTheProfile, 'the profile does not draw a number of points for his run').toMatch(POINTS)
      await expect(visitor.page.getByRole('region', { name: words('profile.stats') }), 'the sum on the profile is not the one run he has').toContainText(onTheProfile)

      /* THE PAGE OF THE EVENT. */
      await open(visitor, `${state.portal}/sr/kalendar/${event.slug}`)

      const results = theResultsOfTheEvent(visitor.page)

      expect(await theCellUnder(results, theRowWith(results, member.name), words('profile.columns.points')), 'the page of the event says another number').toBe(onTheProfile)
      expect(await theCellUnder(results, theRowWith(results, member.name), words('profile.columns.race')), 'the page of the event puts his run on another race').toBe(race.name)
      quiet(visitor, 'a visitor read the profile and the event')

      /* HIS OWN LIST OF RESULTS, and the letter the portal put in his inbox when he sent it. */
      await open(his, `${state.portal}/sr/moji-rezultati`)

      const counted = his.page.getByRole('table', { name: words('myResults.counted'), exact: true })

      expect(await theCellUnder(counted, theRowWith(counted, race.name), words('profile.columns.points')), '„Moji rezultati" says another number').toBe(onTheProfile)

      /* The letter of receipt by its subject as well as by the race: on the third day a run that counts in the
         season also closes the category of beginners for the next one, and that letter names the race too. */
      await open(his, `${state.portal}/sr/poruke`)
      await expect(
        his.page.getByRole('main').getByRole('listitem').filter({ hasText: race.name }).filter({ hasText: noticeWords('results', 'resultEntered.subject') }),
        'the letter of receipt does not carry the number the profile draws',
      ).toContainText(`${onTheProfile} `)
      quiet(his, 'he sent his run and read it back')

      /* THE TABLE AND THE TOP LISTS: whether his run stands in the standing of its season is the day's
         (`A_RESULT_STANDS_ON`, see the note at the top), and the server is asked first, of this very run. */
      expect((await hisRunOn(member, race.id)).inItsStanding, `the table says his run ${aResultStands ? 'stands' : 'does not stand'} in a standing on ${day}`).toBe(aResultStands)

      if (aResultStands) {
        /* A RUN OF HIS OF THE YEAR BEFORE, entered by the league: on his profile and in no table or board of this
           season, so a table or a board that counts every season of his says 34,96, or 16,37, and not his number.
           Made after his profile was read, so the sum the profile drew above is still the one run. */
        const year = Number(day.slice(0, 4))
        const before = await anEvent(state, `E2e Rjedan lani ${mark}`, `${String(year - 1)}-10-10`, [
          { name: `Rjedan lani ${mark}`, date: `${String(year - 1)}-10-10`, kind: 'length', distanceKm: 10, ascentM: 0, descentM: 0 },
        ])
        const lastYear = before.races[0]

        if (lastYear === undefined) {
          throw notMeasured('the event of the year before was made without its race')
        }

        const entered = await theModerator(state).send('POST', `/api/races/${String(lastYear.id)}/results`, {
          rows: [{ memberNumber: member.memberNumber, distanceKm: null, ascentM: null, descentM: null, seconds: 2400 }],
        })

        if (entered.status !== 201) {
          throw notMeasured(`the league entering his run of ${String(year - 1)} answered ${String(entered.status)}: ${entered.text.slice(0, 300)}`)
        }

        expect((await hisRunOn(member, lastYear.id)).inItsSeason, 'his run of the year before is counted in a season').toBe(false)

        /* THE TABLE OF THE SEASON: his number, and the 0,00 of the member whose run on the same race still waits. */
        await open(visitor, `${state.portal}/sr/tabela`)
        await expect(
          visitor.page.getByRole('combobox', { name: words('rankings.season'), exact: true }).locator('option:checked'),
          'the table does not open on the season of his run',
        ).toHaveText(String(year))

        const table = visitor.page.getByRole('main').getByRole('table')

        expect(await theCellUnder(table, theRowWith(table, member.name), words('rankings.columns.points')), 'the table of the season says another number than his profile').toBe(onTheProfile)
        expect(await theCellUnder(table, theRowWith(table, decoy.name), words('rankings.columns.points')), 'the table counts a run that still waits').toBe('0,00')

        /* THE TOP LISTS OF THE SEASON: the board of the best single results, his number under his name and his race,
           no row of his run of the year before, and no row of the member whose run waits. */
        await open(visitor, `${state.portal}/sr/top-liste`)
        await expect(
          visitor.page.getByRole('combobox', { name: words('rankings.season'), exact: true }).locator('option:checked'),
          'the top lists do not open on the season of his run',
        ).toHaveText(String(year))

        const best = visitor.page.getByRole('table', { name: words('topBoards.bestRaces'), exact: true })
        const his = await theRowOnTheBoard(best, 'his run', words('topBoards.columns.points'), onTheProfile, member.name, race.name)

        expect(await theCellUnder(best, his, words('topBoards.columns.points')), 'the board of the best results says another number than his profile').toBe(onTheProfile)
        await expect(theRowWith(best, lastYear.name), 'the board of the season holds his run of the year before').toHaveCount(0)
        await expect(theRowWith(best, decoy.name), 'the board holds the run that still waits').toHaveCount(0)
        quiet(visitor, 'a visitor read the table and the top lists')
      } else {
        /* His run is in no standing on this day, and the screens agree. For the top lists that holds because the
           warm-up, the one view that counts a run before the first season and a run in no standing, is not shown
           after 1.1.2027 and never counts a run of 2027; on 30.09.2026 it is on them, and R5 reads it there. */
        for (const address of ['tabela', 'top-liste']) {
          await open(visitor, `${state.portal}/sr/${address}`)
          await expect(visitor.page.getByRole('main'), `/sr/${address} names him although his run is in no standing`).not.toContainText(member.name)
        }
      }
    })
  })

  test('R2: a run on a race the calendar does not hold, with a picture as its proof, reaches the moderator with the picture and his profile once a race is written for it', async ({ browser }) => {
    const mark = aMark()
    const member = await aPaidMember(state, 'Dokaz')
    const eventName = `E2e Rdva ${mark}`
    const raceName = `Rdva deset ${mark}`
    const his = await aVisitorWith(browser, state, member.session)
    const moderator = await aVisitor(browser, state, 'superadmin')
    const visitor = await aVisitor(browser, state)

    await withVisits([his, moderator, visitor], async () => {
      /* THE FORM AWAY FROM THE CALENDAR, reached from his own list of results. */
      await open(his, `${state.portal}/sr/moji-rezultati`)
      await press(his.page.getByRole('link', { name: words('myResults.add'), exact: true }))
      await shown(his.page.getByRole('heading', { level: 1, name: words('newResult.title') }))
      await untilItStopsTalking(his)

      const page = his.page

      await page.getByLabel(words('newResult.eventName'), { exact: true }).fill(eventName)
      await page.getByLabel(words('newResult.raceName'), { exact: true }).fill(raceName)
      await page.getByLabel(words('newResult.date'), { exact: true }).fill(typed(dayFrom(day, -3)))
      await page.getByLabel(words('newResult.city'), { exact: true }).fill('Beograd')
      await press(page.getByRole('listbox', { name: words('form.places') }).getByRole('option').first())
      await page.getByLabel(words('newResult.distanceKm'), { exact: true }).fill('10')
      await page.getByLabel(words('newResult.ascentM'), { exact: true }).fill('50')
      await page.getByLabel(words('newResult.descentM'), { exact: true }).fill('50')
      await theTime(page, '0', '48', '30')

      /* THE PICTURE, THROUGH THE BROWSER'S OWN CHOOSER, which is what the button opens; with it the comment becomes the proof's word. */
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: startingWith('newResult.photo') }).click()])

      await chooser.setFiles({ name: 'sat.png', mimeType: 'image/png', buffer: aPicture(96, 64) })
      await page.getByLabel(words('newResult.comment'), { exact: true }).fill('Snimak sa sata, e2e.')
      await press(page.getByRole('button', { name: words('newResult.submit'), exact: true }))
      await sent(his)
      quiet(his, 'he sent a run with a picture')

      /* THE MODERATOR SEES THE PICTURE HE SENT, as it came back through nginx, its own width and height. */
      const row = await hisRowInTheQueue(moderator, member, raceName)

      await expect(row, 'his run is not in the queue of results').toHaveCount(1)

      const window = await itsWindow(moderator, row)
      const picture = window.getByRole('img', { name: words('review.proofAlt', { who: member.name }) })

      await expect(picture, 'the picture he sent is not in the queue').toBeVisible()
      await expect
        .poll(() => picture.evaluate((image) => (image instanceof HTMLImageElement && image.complete ? `${image.naturalWidth}x${image.naturalHeight}` : 'not loaded')), {
          message: 'the picture in the queue is not the one he sent',
        })
        .toBe('96x64')

      /* AND APPROVES IT ON THE RACE HE DESCRIBED, which is how the event and the race enter the calendar. */
      /* The panel that names the race stands open in the window of a new race from the start. */
      await press(window.getByRole('group', { name: words('review.placeTitle') }).getByRole('button', { name: words('review.placeSave'), exact: true }))
      /* Opened again and searched again, so a row gone is gone from the list and not from the page shown. */
      await hisRowInTheQueue(moderator, member, raceName)
      await expect(row, 'his run is still in the queue after it was approved').toHaveCount(0)
      await untilItStopsTalking(moderator)
      quiet(moderator, 'the moderator approved the run on a new race')

      /* HIS PROFILE: the race he described, with a number of points, and a way to the event that is now in the calendar. */
      await open(visitor, `${state.portal}/sr/takmicar/${member.memberNumber}`)

      const races = theRacesOnTheProfile(visitor.page)
      const onTheProfile = await theCellUnder(races, theRowWith(races, raceName), words('profile.columns.points'))

      expect(onTheProfile, 'his profile does not draw a number of points for the run').toMatch(POINTS)

      await press(theRowWith(races, raceName).getByRole('link', { name: raceName }))
      await shown(visitor.page.getByRole('heading', { level: 1, name: eventName }))
      await untilItStopsTalking(visitor)

      const results = theResultsOfTheEvent(visitor.page)

      expect(await theCellUnder(results, theRowWith(results, member.name), words('profile.columns.points')), 'the event in the calendar says another number').toBe(onTheProfile)
      quiet(visitor, 'a visitor read the profile and the new event')
    })
  })

  test('R3: the moderator approves with a correction, refuses with a reason, and the refused run is sent again and approved', async ({ browser }) => {
    const mark = aMark()
    const event = await anEvent(state, `E2e Rtri ${mark}`, dayFrom(day, -6), [
      { name: `Rtri polumaraton ${mark}`, date: dayFrom(day, -6), kind: 'length', distanceKm: 21.1, ascentM: 250, descentM: 250 },
      { name: `Rtri deset ${mark}`, date: dayFrom(day, -6), kind: 'length', distanceKm: 10, ascentM: 0, descentM: 0 },
    ])
    const [corrected, refused] = event.races

    if (corrected === undefined || refused === undefined) {
      throw notMeasured('the event of R3 was made without its two races')
    }

    const member = await aPaidMember(state, 'Ispravka')
    const his = await aVisitorWith(browser, state, member.session)
    const moderator = await aVisitor(browser, state, 'superadmin')
    const visitor = await aVisitor(browser, state)
    const reason = `Link ne vodi na rezultate ${mark}.`
    const theRightLink = `https://btl-e2e.test/pravi-${mark}`

    await withVisits([his, moderator, visitor], async () => {
      /* HE SENDS 1:45:00 AND THE MODERATOR APPROVES 2:00:00 (the key `amended`, which the route reads and a renamed one it ignores). */
      await reportsFromTheEvent(his, event.slug, corrected.name, ['1', '45', '0'])

      const toCorrect = await hisRowInTheQueue(moderator, member, corrected.name)

      await press((await itsWindow(moderator, toCorrect)).getByRole('button', { name: keyed('review.amend', 'I'), exact: true }))

      const amending = moderator.page.getByRole('group', { name: words('review.amendTitle') })

      await theTime(amending, '2', '0', '0')
      await press(amending.getByRole('button', { name: words('review.amendSave'), exact: true }))
      /* Opened again and searched again, so a row gone is gone from the list and not from the page shown. */
      await hisRowInTheQueue(moderator, member, corrected.name)
      await expect(toCorrect, 'his run is still in the queue after it was approved with a correction').toHaveCount(0)
      await untilItStopsTalking(moderator)

      await open(visitor, `${state.portal}/sr/takmicar/${member.memberNumber}`)
      expect(
        await theCellUnder(theRacesOnTheProfile(visitor.page), theRowWith(theRacesOnTheProfile(visitor.page), corrected.name), words('profile.columns.time')),
        'the profile counts the time he sent and not the one the moderator approved',
      ).toBe('2:00:00')

      /* HE SENDS ANOTHER RUN AND THE MODERATOR REFUSES IT WITH A REASON. */
      await reportsFromTheEvent(his, event.slug, refused.name, ['0', '50', '0'])

      const toRefuse = await hisRowInTheQueue(moderator, member, refused.name)

      const refusing = await itsWindow(moderator, toRefuse)

      await press(refusing.getByRole('button', { name: keyed('eventTable.work.refuse', 'V'), exact: true }))
      await refusing.getByLabel(startingWith('review.reason')).fill(reason)
      await press(refusing.getByRole('button', { name: words('review.confirmSendBack'), exact: true }))
      /* Opened again and searched again, so a row gone is gone from the list and not from the page shown. */
      await hisRowInTheQueue(moderator, member, refused.name)
      await expect(toRefuse, 'his run is still in the queue after it was refused').toHaveCount(0)
      await untilItStopsTalking(moderator)

      /* HE READS THE REASON ON HIS LIST, AND SENDS THE RUN AGAIN WITH THE RIGHT LINK. */
      await open(his, `${state.portal}/sr/moji-rezultati`)

      const sentIn = his.page.getByRole('region', { name: startingWith('myResults.sentIn') }).getByRole('listitem').filter({ hasText: refused.name })

      await expect(sentIn, 'his list does not say the run was refused').toContainText(words('status.rejected'))
      await expect(sentIn, 'his list does not carry the reason the moderator wrote').toContainText(reason)
      await press(sentIn.getByRole('link', { name: words('myResults.sendAgainNamed', { name: refused.name }), exact: true }))
      await shown(his.page.getByRole('heading', { level: 1, name: words('newResult.title') }))
      await untilItStopsTalking(his)
      await his.page.getByLabel(startingWith('newResult.link')).fill(theRightLink)
      await press(his.page.getByRole('button', { name: words('newResult.submit'), exact: true }))
      await sent(his)
      quiet(his, 'he sent, read the refusal and sent again')

      /* THE MODERATOR SEES IT AGAIN, WITH THE LINK HE SENT THE SECOND TIME, AND APPROVES IT. */
      const again = await hisRowInTheQueue(moderator, member, refused.name)

      await expect(again, 'the run he sent again is not in the queue').toHaveCount(1)

      const decided = await itsWindow(moderator, again)

      /* The window names the host of the link, not the race (`EventTableWork.tsx`, the proof). */
      await expect(decided.getByRole('link', { name: new URL(theRightLink).host }), 'the window does not carry the link he sent again').toHaveAttribute('href', theRightLink)
      await press(decided.getByRole('button', { name: keyed('review.approve', 'O'), exact: true }))
      /* Opened again and searched again, so a row gone is gone from the list and not from the page shown. */
      await hisRowInTheQueue(moderator, member, refused.name)
      await expect(again, 'the run he sent again is still in the queue after it was approved').toHaveCount(0)
      await untilItStopsTalking(moderator)
      quiet(moderator, 'the moderator corrected, refused and approved')

      await open(visitor, `${state.portal}/sr/takmicar/${member.memberNumber}`)
      expect(
        await theCellUnder(theRacesOnTheProfile(visitor.page), theRowWith(theRacesOnTheProfile(visitor.page), refused.name), words('profile.columns.time')),
        'the run he sent again does not count on his profile',
      ).toBe('50:00')
      quiet(visitor, 'a visitor read the profile')
    })
  })

  test('R4: a member corrects a counted result and the old one stands until the moderator decides, then takes it back and the correction goes with it', async ({ browser }) => {
    const mark = aMark()
    const event = await anEvent(state, `E2e Rcetiri ${mark}`, dayFrom(day, -4), [
      { name: `Rcetiri polumaraton ${mark}`, date: dayFrom(day, -4), kind: 'length', distanceKm: 21.1, ascentM: 0, descentM: 0 },
      { name: `Rcetiri deset ${mark}`, date: dayFrom(day, -4), kind: 'length', distanceKm: 10, ascentM: 0, descentM: 0 },
    ])
    const [changed, kept] = event.races

    if (changed === undefined || kept === undefined) {
      throw notMeasured('the event of R4 was made without its two races')
    }

    const member = await aPaidMember(state, 'Povlacenje')

    /* TWO RESULTS OF HIS THAT COUNT, so the one he takes back is never his only one. */
    await aCountedResult(state, member, changed.id, 21.1, 6300)
    await aCountedResult(state, member, kept.id, 10, 3000)

    const his = await aVisitorWith(browser, state, member.session)
    const moderator = await aVisitor(browser, state, 'superadmin')
    const visitor = await aVisitor(browser, state)

    await withVisits([his, moderator, visitor], async () => {
      /* THE CORRECTION, FROM HIS LIST: a new time and a new proof. */
      await open(his, `${state.portal}/sr/moji-rezultati`)
      await press(his.page.getByRole('link', { name: words('myResults.changeNamed', { name: changed.name }), exact: true }))
      await shown(his.page.getByRole('heading', { level: 1, name: words('newResult.title') }))
      await untilItStopsTalking(his)
      await theTime(his.page, '1', '50', '0')
      await his.page.getByLabel(startingWith('newResult.link')).fill(`https://btl-e2e.test/ispravka-${mark}`)
      await press(his.page.getByRole('button', { name: words('newResult.submit'), exact: true }))
      await sent(his)

      /* WHILE IT WAITS: his list says so, and the result that counts is still the old one, on his list and on his profile. */
      await open(his, `${state.portal}/sr/moji-rezultati`)
      await expect(
        his.page.getByRole('region', { name: startingWith('myResults.sentIn') }).getByRole('listitem').filter({ hasText: changed.name }),
        'his list does not say the correction waits',
      ).toContainText(words('status.pending'))

      const counted = his.page.getByRole('table', { name: words('myResults.counted'), exact: true })

      expect(await theCellUnder(counted, theRowWith(counted, changed.name), words('profile.columns.time')), 'his list counts the correction before anybody decided it').toBe('1:45:00')

      await open(visitor, `${state.portal}/sr/takmicar/${member.memberNumber}`)
      expect(
        await theCellUnder(theRacesOnTheProfile(visitor.page), theRowWith(theRacesOnTheProfile(visitor.page), changed.name), words('profile.columns.time')),
        'the profile counts the correction before anybody decided it',
      ).toBe('1:45:00')

      const waiting = await hisRowInTheQueue(moderator, member, changed.name)

      await expect(await itsWindow(moderator, waiting), 'the window does not hold the time of the correction').toContainText('1:50:00')

      /* HE TAKES THE RESULT BACK, from his list, and the question is answered. */
      await open(his, `${state.portal}/sr/moji-rezultati`)
      await press(his.page.getByRole('button', { name: words('admin.form.deleteNamed', { name: changed.name }), exact: true }))
      await press(his.page.getByRole('dialog', { name: words('results.deleteAsk') }).getByRole('button', { name: words('admin.form.delete'), exact: true }))
      await expect(theRowWith(counted, changed.name), 'the result he took back is still on his list').toHaveCount(0)
      await untilItStopsTalking(his)
      quiet(his, 'he corrected a result and took it back')

      /* THE RESULT IS GONE FROM HIS PROFILE AT ONCE, THE OTHER ONE STAYS, AND THE CORRECTION IS GONE FROM THE QUEUE. */
      await open(visitor, `${state.portal}/sr/takmicar/${member.memberNumber}`)
      await expect(theRowWith(theRacesOnTheProfile(visitor.page), changed.name), 'the result he took back is still on his profile').toHaveCount(0)
      await expect(theRowWith(theRacesOnTheProfile(visitor.page), kept.name), 'the result he did not touch is gone from his profile').toHaveCount(1)
      quiet(visitor, 'a visitor read the profile')

      await expect(await hisRowInTheQueue(moderator, member, changed.name), 'the correction of a result that is gone still waits in the queue').toHaveCount(0)
      quiet(moderator, 'the moderator read the queue')
    })
  })
}

if (theLeagueEnters) {
  test('R5: the league enters a run for a member from the page of the event, and it is on his profile and on the event at once, with one number', async ({ browser }) => {
    const mark = aMark()
    const event = await anEvent(state, `E2e Rpet ${mark}`, dayFrom(day, -5), [
      { name: `Rpet deset ${mark}`, date: dayFrom(day, -5), kind: 'length', distanceKm: 10, ascentM: 0, descentM: 0 },
      { name: `Rpet polumaraton ${mark}`, date: dayFrom(day, -5), kind: 'length', distanceKm: 21.1, ascentM: 250, descentM: 250 },
    ])
    const [, race] = event.races

    if (race === undefined) {
      throw notMeasured('the event of R5 was made without its second race')
    }

    /* TWO MEMBERS THE TYPED WORDS BOTH MATCH, the other one made first, so the first one offered is not his. */
    const other = await aPaidMember(state, 'UnosA')
    const member = await aPaidMember(state, 'UnosB')

    /* AND A RUN OF THE OTHER ONE, on a race of an event of its own and longer than the one entered for him (15 km
       against 21,1), so the board of kilometres the case reads at the end holds a second member whose number is
       not his: a board that drew the first row's figure, or the first row's name, on every row would still pass on
       a board that holds one of them. */
    const farther = await anEvent(state, `E2e Rpet drugi ${mark}`, dayFrom(day, -5), [
      { name: `Rpet petnaest ${mark}`, date: dayFrom(day, -5), kind: 'length', distanceKm: 15, ascentM: 0, descentM: 0 },
    ])

    await aCountedResult(state, other, farther.races[0]?.id ?? -1, 15, 4800)

    const moderator = await aVisitor(browser, state, 'superadmin')
    const visitor = await aVisitor(browser, state)

    await withVisits([moderator, visitor], async () => {
      await open(moderator, `${state.portal}/sr/kalendar/${event.slug}`)
      await press(theWayToEnter(moderator.page, race.name))

      const inRow = (field: string) => words('leagueResults.inRow', { field, which: 1 })
      const who = moderator.page.getByRole('combobox', { name: inRow(words('leagueResults.member')), exact: true })

      await shown(who)
      await untilItStopsTalking(moderator)
      await who.fill('E2eUnos')

      const offered = moderator.page.getByRole('listbox', { name: words('form.members') })

      await expect(offered.getByRole('option', { name: `${other.name} (${other.memberNumber})`, exact: true }), 'the other member is not offered for the words typed').toBeVisible()
      await press(offered.getByRole('option', { name: `${member.name} (${member.memberNumber})`, exact: true }))
      await moderator.page.getByLabel(inRow(words('newResult.hours')), { exact: true }).fill('1')
      await moderator.page.getByLabel(inRow(words('newResult.minutes')), { exact: true }).fill('50')
      await moderator.page.getByLabel(inRow(words('newResult.seconds')), { exact: true }).fill('0')
      await press(moderator.page.getByRole('button', { name: words('leagueResults.save'), exact: true }))
      await expect(theResultsOfTheEvent(moderator.page), 'the page of the event was not opened again after the save').toBeVisible()
      await untilItStopsTalking(moderator)
      quiet(moderator, 'the league entered a run')

      await open(visitor, `${state.portal}/sr/takmicar/${member.memberNumber}`)

      const races = theRacesOnTheProfile(visitor.page)
      const onTheProfile = await theCellUnder(races, theRowWith(races, race.name), words('profile.columns.points'))

      expect(onTheProfile, 'his profile does not draw a number of points for the run').toMatch(POINTS)
      expect(await theCellUnder(races, theRowWith(races, race.name), words('profile.columns.time')), 'his profile does not hold the time the league entered').toBe('1:50:00')

      await open(visitor, `${state.portal}/sr/kalendar/${event.slug}`)

      const results = theResultsOfTheEvent(visitor.page)

      expect(await theCellUnder(results, theRowWith(results, member.name), words('profile.columns.points')), 'the page of the event says another number').toBe(onTheProfile)
      await expect(theRowWith(results, other.name), 'the run was entered for the other member').toHaveCount(0)
      quiet(visitor, 'a visitor read the profile and the event')

      /* THE TOP LISTS: before 1.1.2027 they open on the warm-up, and his run, which is in no season, is on it with the
         length the league entered for him; on the third day they open on the season, and his run stands in it
         (`A_RESULT_STANDS_ON`). The figure is read under his name and the other member's under his, and they are the
         two lengths the case made: 21,10 and 15,00. */
      await open(visitor, `${state.portal}/sr/top-liste`)
      await expect(
        visitor.page.getByRole('combobox', { name: words('rankings.season'), exact: true }).locator('option:checked'),
        aResultStands ? 'the top lists do not open on the season of his run' : 'the top lists do not open on the warm-up before the first season',
      ).toHaveText(aResultStands ? day.slice(0, 4) : words('rankings.warmUp'))

      const kilometers = visitor.page.getByRole('table', { name: words('topBoards.kilometers'), exact: true })
      const his = await theRowOnTheBoard(kilometers, 'his length', words('topBoards.columns.distance'), '21,10', member.name)
      const theOthers = await theRowOnTheBoard(kilometers, 'the length of the other member', words('topBoards.columns.distance'), '15,00', other.name)

      expect(await theCellUnder(kilometers, his, words('topBoards.columns.distance')), 'the top list of kilometres does not hold the length the league entered for him').toBe('21,10')
      expect(await theCellUnder(kilometers, theOthers, words('topBoards.columns.distance')), 'the top list of kilometres does not hold the length of the other member').toBe('15,00')
      quiet(visitor, 'a visitor read the top lists')
    })
  })
}
