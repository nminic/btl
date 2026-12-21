/**
 * A4: A LEAGUE MADE AND ASSEMBLED ON THE SCREEN OF THE ADMINISTRATION, WITH ITS MARK, AND READ BY A VISITOR (predlog e2e,
 * phase 3: „Upis, fajl, javno čitanje, i zabrane posle zamrzavanja (P15a)."). The half after the freeze needs a season
 * that froze over a database that held the league before, which only the journey has, so it is measured there
 * (`journey.e2e.ts`, „A4 at 16:30 on 1.1.2028").
 *
 * <p><b>The decisions, by their words in PDL</b>:
 * <ul>
 *   <li>P15a, 22.09.2026: „Sprovodi se odluka od 23.08.2026 doslovno: liga se pravi za tekucu ili narednu godinu.";</li>
 *   <li>12.09.2026: „Propratna liga uzima samo događaje svoje sezone.", „i to čuva baza, a ne samo ekran";</li>
 *   <li>22.09.2026: „Trke ulaze u ligu jednu po jednu, i tokom godine te lige.";</li>
 *   <li>the league's mark, 23.11.2026: „administracija … bez odobravanja, i odmah važi", and it is public on „kartica lige na
 *       strani „Lige”, glava lista izabrane lige i strana pojedinačne lige" (`LeagueApi`).</li>
 * </ul>
 *
 * <p><b>And a league of the next season is the administration's alone until 21 November</b> (PDL: „Liga za narednu
 * godinu se ne prikazuje javnosti pre 15. oktobra tekuće godine.", moved to 21.11 on 10.11.2026, and „do tog datuma
 * ligu za narednu godinu vidi samo Administrator, a posle njega stoji javno kao i svaka druga"). Measured not done on
 * 09.12.2026 on 15.03.2027, when a league of 2028 was served and drawn to a visitor, and fixed the same day. So what the
 * visitor reads at the end depends on the day: on 15.03.2027 the newest season the form offers is 2028, and a visitor
 * is served nothing of it, finds no season of it to choose, and the page of its table says what the page of a league
 * nobody made says; on 22.11.2027 the same season is public and he reads it all. The superadmin reads it on both days.
 * On 30.09.2026 the newest season is 2027, which is public through the whole of 2026 (there is no season before it to be
 * „the next" of, derived from the decision of 10.11.2026 and the first sale), so that day reads as 22.11.2027 does.
 * The very boundary, 23:59 on the 20th against 00:00 on the 21st, is the backend's to measure (`LeagueApiTest`); the
 * journey reads the league of 2028 at noon on both days (`journey.e2e.ts`).
 */
import { expect, test, type Page, type Response } from '@playwright/test'
import { whatItSaid } from './support/answers.ts'
import { aMark, aPictureOfNoise, anEvent, theSuperadmin } from './support/league.ts'
import { aVisitor, open, untilItStopsTalking, type Visit } from './support/opening.ts'
import { digestIn, theDigestOf } from './support/profile.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { press, quiet, shown, withVisits } from './support/visits.ts'
import { words } from './support/words.ts'

const day = theDay()

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

/**
 * WHETHER THE NEWEST SEASON THE FORM OFFERS IS PUBLIC ON THE DAY OF THIS STACK, written by hand for each day there is,
 * and a day nobody wrote is not measured rather than guessed: the rule is the backend's (`SeasonClock.aLeagueIsPublic`),
 * and a copy of it here would be a second home of the boundary that agrees with the first by construction.
 */
const THE_NEWEST_SEASON_IS_PUBLIC: Record<string, boolean> = {
  '2026-09-30': true,
  '2027-03-15': false,
  '2027-11-22': true,
}

const asList = (read: unknown): Record<string, unknown>[] =>
  (Array.isArray(read) ? read : []).filter((one: unknown): one is Record<string, unknown> => typeof one === 'object' && one !== null)

/** Every league a visitor is served through nginx, every field the route answers. */
async function theLeaguesAVisitorIsServed(): Promise<Record<string, unknown>[]> {
  return asList(await (await fetch(`${state.portal}/api/leagues`, { signal: AbortSignal.timeout(30_000) })).json())
}

/** Every league the superadmin is served, which is every league there is, whatever the day. */
async function theLeaguesTheSuperadminIsServed(): Promise<Record<string, unknown>[]> {
  return asList((await theSuperadmin(state).send('GET', '/api/leagues')).json())
}

const theServedLeague = async (slug: string) => (await theLeaguesTheSuperadminIsServed()).find((one) => one.slug === slug)

const aVisitorIsServed = async (slug: string) => (await theLeaguesAVisitorIsServed()).find((one) => one.slug === slug)

/** Presses a control and hands back the answer of the route it writes to, by the shape of the path. */
async function writesTo(page: Page, path: RegExp, method: string, control: ReturnType<Page['getByRole']>): Promise<Response> {
  const [answered] = await Promise.all([
    page.waitForResponse((one) => path.test(new URL(one.url()).pathname) && one.request().method() === method, { timeout: 60_000 }),
    press(control),
  ])

  return answered
}

test('A4: a league made on the screen for a season the form offers, a race of its own season put in it and one of the next refused, its mark standing at once, and a visitor reading all of it', async ({ browser }) => {
  test.setTimeout(300_000)

  const mark = aMark()
  const name = `E2e Liga A ${mark}`
  const slug = `e2e-liga-a-${mark}`
  const picture = aPictureOfNoise(400, 400)
  const isPublic = THE_NEWEST_SEASON_IS_PUBLIC[day]

  if (isPublic === undefined) {
    throw notMeasured(`nobody wrote down whether the newest season the form offers is public on ${day}`)
  }
  /* THE THIRD LEAGUE, the seed's, made before this one and read back whole after every write here. */
  const thirdSlug = state.facts.league?.slug ?? ''
  const thirdBefore = await theServedLeague(thirdSlug)

  if (thirdBefore === undefined) {
    throw notMeasured(`the seed made no league on ${day} to stand beside the one measured`)
  }

  const desk = await aVisitor(browser, state, 'superadmin')
  const visitor = await aVisitor(browser, state)

  await withVisits([desk, visitor], async () => {
    /* „NOVA LIGA", THROUGH THE SCREEN, for the newest season the form offers. */
    await open(desk, `${state.portal}/sr/administracija/lige`)
    await press(desk.page.getByRole('button', { name: words('leagueTable.newLeague'), exact: true }))

    /* THE FORM IN A WINDOW, under the name of its part (the screen „Lige” of 21.12.2026). */
    const form = desk.page
      .getByRole('dialog', { name: words('leagueTable.newLeague'), exact: true })
      .getByRole('form', { name: words('leagueTable.part.data') })
    const seasons = (await form.getByLabel(words('rankings.season'), { exact: true }).locator('option').evaluateAll((all) => all.map((one) => one.getAttribute('value') ?? '')))
      .filter((one) => /^\d{4}$/.test(one))
      .map(Number)
    const season = Math.max(...seasons)

    if (seasons.length === 0) {
      throw notMeasured(`the form of a league offers no season on ${day}`)
    }

    await form.getByLabel(words('admin.field.leagueName'), { exact: true }).fill(name)
    await form.getByLabel(words('admin.address'), { exact: true }).fill(slug)
    await form.getByLabel(words('rankings.season'), { exact: true }).selectOption(String(season))

    const making = await writesTo(desk.page, /^\/api\/leagues$/, 'POST', form.getByRole('button', { name: words('form.submit'), exact: true }))

    expect(making.status(), `what „Nova liga" answered: ${await whatItSaid(making)}`).toBe(201)
    expect(new URL(making.url()).origin, 'the league was not made through nginx').toBe(new URL(state.portal).origin)
    quiet(desk, 'the superadmin made a league')

    const made = await theServedLeague(slug)

    expect(made?.season, 'the league is not served to the superadmin with the season it was made for').toBe(season)
    expect(made?.name, 'the league is not served to the superadmin with the name it was made with').toBe(name)
    expect((await aVisitorIsServed(slug)) !== undefined, `a visitor is served the league of ${String(season)} on ${day}`).toBe(isPublic)

    /* AND THE ROUTE REFUSES THE SEASON AFTER THE NEWEST THE FORM OFFERS: „tekuća ili naredna", the route as the form. */
    const tooLate = await theSuperadmin(state).send('POST', '/api/leagues', { name: `${name} kasna`, slug: `${slug}-kasna`, season: season + 1 })

    expect(tooLate.status, `a league was made for ${String(season + 1)} on ${day}: ${tooLate.text.slice(0, 200)}`).toBe(400)
    expect(tooLate.text, 'the refusal does not name the season').toContain('theSeasonIsNotThisOneOrTheNext')
    expect(await theServedLeague(`${slug}-kasna`), 'the refused league is served').toBeUndefined()

    /* TWO EVENTS, one of the league's season and one of the season after it, each with a race. */
    const ours = await anEvent(state, `E2e Liga dogadjaj ${mark}`, `${String(season)}-12-20`, [
      { name: `Liga deset ${mark}`, date: `${String(season)}-12-20`, kind: 'length', distanceKm: 10, ascentM: 0, descentM: 0 },
      { name: `Liga pet ${mark}`, date: `${String(season)}-12-20`, kind: 'length', distanceKm: 5, ascentM: 0, descentM: 0 },
    ])
    const next = await anEvent(state, `E2e Liga susedna ${mark}`, `${String(season + 1)}-01-10`, [
      { name: `Susedna deset ${mark}`, date: `${String(season + 1)}-01-10`, kind: 'length', distanceKm: 10, ascentM: 0, descentM: 0 },
    ])
    const [ten, five] = ours.races
    const [nextTen] = next.races

    if (ten === undefined || five === undefined || nextTen === undefined) {
      throw notMeasured('the events of A4 were made without their races')
    }

    /* ONE RACE OF THE DAY, THROUGH THE SCREEN: the window the new league was saved in is its change now, at „Trke u
       ligi”; opened again from its row, as the events above were made after it, so the box offers them. */
    await open(desk, `${state.portal}/sr/administracija/lige`)
    await press(desk.page.getByRole('button', { name, exact: true }))

    const edit = desk.page.getByRole('dialog', { name: words('leagueTable.changeTitle', { league: name }), exact: true })
    const box = edit.getByRole('combobox', { name: words('leagueTable.addEventOrRace', { season }), exact: true })

    await shown(box, 'the box of races of the league is not drawn')
    await box.fill(ours.name)

    const offered = desk.page.getByRole('listbox', { name: words('leagueTable.offered', { season }), exact: true })

    await shown(offered, 'the box offers nothing for the event of the league\'s season')
    expect(await offered.getByRole('option').allTextContents(), 'the screen offers an event of another season').not.toContain(next.name)

    const adding = await writesTo(desk.page, new RegExp(`^/api/leagues/${String(made?.id)}/races$`), 'POST', offered.getByRole('option').filter({ hasText: ten.name }))

    expect(adding.status(), `what „Dodaj u ligu" answered: ${await whatItSaid(adding)}`).toBeLessThan(300)
    expect(adding.request().postDataJSON(), 'the screen put another race in the league than the one chosen').toEqual({ raceId: ten.id })
    await untilItStopsTalking(desk)
    quiet(desk, 'the superadmin put a race in the league')

    expect((await theServedLeague(slug))?.raceIds, 'the league does not count exactly the race put in it').toEqual([ten.id])

    /* THE RACE OF THE NEXT SEASON, asked of the route as the screen does not offer it: refused, and nothing counted. */
    const refused = await theSuperadmin(state).send('POST', `/api/leagues/${String(made?.id)}/races`, { raceId: nextTen.id })

    expect(refused.status, `a race of ${String(season + 1)} went into a league of ${String(season)}: ${refused.text.slice(0, 200)}`).toBe(409)
    expect(refused.text, 'the refusal does not name the season of the race').toContain('theRaceIsNotOfTheLeaguesSeason')
    expect((await theServedLeague(slug))?.raceIds, 'the refused race is counted').toEqual([ten.id])

    /* ITS MARK, IN THE SAME FORM, STANDING AT ONCE. */
    const panel = edit.getByRole('region', { name: words('leagueMark.title'), exact: true })

    await panel.getByLabel(words('leagueMark.choose'), { exact: true }).setInputFiles({ name: 'znak.png', mimeType: 'image/png', buffer: picture })
    await shown(panel.getByRole('group', { name: words('crop.choosing') }), 'the cropper did not open over the league\'s mark')

    const marking = await writesTo(desk.page, new RegExp(`^/api/leagues/${String(made?.id)}/logo$`), 'POST', panel.getByRole('button', { name: words('leagueMark.save'), exact: true }))

    expect(marking.status(), `what „Sačuvaj znak" answered: ${await whatItSaid(marking)}`).toBeLessThan(300)

    const marked = await theServedLeague(slug)

    expect(digestIn(marked?.logo ?? null), 'the mark the league is served with is not the one set').toBe(theDigestOf(picture))

    const bytes = await fetch(`${state.portal}${String(marked?.logo)}`, { signal: AbortSignal.timeout(30_000) })

    /* The mark goes with its league: a visitor is served it exactly when he is served the league (PhotoApi, since the
       findings of PR 906), and before 21.11 the league of the next season is not his to see. */
    if (isPublic) {
      expect({ status: bytes.status, print: theDigestOf(Buffer.from(await bytes.arrayBuffer())) }, 'the mark is not served through nginx to a visitor as the file that was set').toEqual({ status: 200, print: theDigestOf(picture) })
    } else {
      expect(bytes.status, `the mark of a league ${String(season)} that is not public on ${day} is served to a visitor`).toBe(404)
    }
    expect(await theServedLeague(thirdSlug), 'the seed\'s league moved').toEqual(thirdBefore)

    /* THE SUPERADMIN READS IT ON „LIGE" ON EVERY DAY: „do tog datuma ligu za narednu godinu vidi samo Administrator". */
    await open(desk, `${state.portal}/sr/lige?sezona=${String(season)}&liga=${slug}`)

    const hisSheet = desk.page.getByRole('article', { name, exact: true })

    await shown(hisSheet, 'the sheet of the league is not drawn to the superadmin')
    await expect(hisSheet, 'the superadmin\'s sheet does not name the event the league counts a race of').toContainText(ours.name)
    quiet(desk, 'the superadmin read the league on „Lige"')

    if (isPublic) {
      await aVisitorReadsIt(visitor, { name, slug, season, ours: ours.name, next: next.name, logo: String(marked?.logo), smallLogo: String(marked?.smallLogo) })
    } else {
      await aVisitorFindsNothingOfIt(visitor, { name, slug, season })
    }
  })
})

type TheLeague = { name: string; slug: string; season: number }

/** A VISITOR READS IT: the sheet of the league among the leagues of its season, with its event and not the other one, and the page of its table. */
async function aVisitorReadsIt(visitor: Visit, league: TheLeague & { ours: string; next: string; logo: string; smallLogo: string }): Promise<void> {
  await open(visitor, `${state.portal}/sr/lige?sezona=${String(league.season)}&liga=${league.slug}`)

  const sheet = visitor.page.getByRole('article', { name: league.name, exact: true })

  await shown(sheet, 'the sheet of the league is not drawn to a visitor')
  await expect(sheet, 'the sheet of the league does not name the event it counts a race of').toContainText(league.ours)
  await expect(sheet, 'the sheet of the league names an event of another season').not.toContainText(league.next)
  /* THE SHEET DRAWS THE SMALL CIRCLE ALREADY CUT, OR THE MARK ITSELF: either is the league's, by the addresses the route gave. */
  await expect(sheet.locator(`img[src="${league.logo}"], img[src="${league.smallLogo}"]`).first(), 'the sheet does not draw the league\'s mark').toBeAttached()

  await open(visitor, `${state.portal}/sr/liga/${league.slug}`)
  await expect(visitor.page.getByRole('heading', { level: 1 }), 'the page of the league\'s table is not the league\'s').toContainText(league.name)
  quiet(visitor, 'a visitor read the league')
}

/**
 * A VISITOR FINDS NOTHING OF IT, and nothing that tells it from a league nobody made: no league of its season is served
 * to him, the control of „Lige" offers no such season and draws what an address naming a season and a league that do
 * not exist draws, and the page of its table says what the page of a league nobody made says (PDL 30.07.2026: „Ne
 * odnosi se na zapis kojeg nema na adresi koja postoji ... tamo ekran i dalje kaže da tog zapisa nema.").
 */
async function aVisitorFindsNothingOfIt(visitor: Visit, league: TheLeague): Promise<void> {
  expect((await theLeaguesAVisitorIsServed()).filter((one) => one.season === league.season), `a visitor is served a league of ${String(league.season)} on ${day}`).toEqual([])

  const nobodysSeason = league.season + 3
  const nobodysSlug = `${league.slug}-nema`

  await open(visitor, `${state.portal}/sr/lige?sezona=${String(nobodysSeason)}&liga=${nobodysSlug}`)

  const drawnForNothing = await visitor.page.getByRole('heading', { level: 2 }).allTextContents()

  await open(visitor, `${state.portal}/sr/lige?sezona=${String(league.season)}&liga=${league.slug}`)
  await expect(visitor.page.getByRole('article', { name: league.name, exact: true }), 'the sheet of the league is drawn to a visitor before 21 November').toHaveCount(0)
  expect(
    await visitor.page.getByLabel(words('rankings.season'), { exact: true }).locator('option').evaluateAll((all) => all.map((one) => one.getAttribute('value') ?? '')),
    'the control of „Lige" offers a visitor the season of the next league',
  ).not.toContain(String(league.season))
  expect(await visitor.page.getByRole('heading', { level: 2 }).allTextContents(), '„Lige" draws something else for the hidden league than for a league nobody made').toEqual(drawnForNothing)

  await open(visitor, `${state.portal}/sr/liga/${nobodysSlug}`)

  const forNobody = await visitor.page.getByRole('heading', { level: 1 }).textContent()

  expect(forNobody, 'the page of a league nobody made does not say there is no such league').toBe(words('leagues.notFound'))
  await open(visitor, `${state.portal}/sr/liga/${league.slug}`)
  await expect(visitor.page.getByRole('heading', { level: 1 }), 'the page of the hidden league says something else than the page of a league nobody made').toHaveText(forNobody ?? '')
  quiet(visitor, 'a visitor found nothing of the league of the next season')
}
