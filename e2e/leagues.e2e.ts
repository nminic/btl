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
 * <p><b>Not asserted, and why</b>: that a league of the next season is hidden from visitors until 21 November. PDL
 * („[IZVEDENO 03.10.2026 …] Liga za narednu godinu se ne prikazuje javnosti pre 15. oktobra tekuće godine.", moved to
 * 21.11 on 10.11.2026) asks for it, and the portal does not do it (measured 09.12.2026 on 15.03.2027: a league of 2028 is
 * served and drawn to a visitor). The owner chose, the same day, that it is fixed by a PR of the portal of its own after
 * phases 3 and 4 of e2e, so no case here is left red over it.
 */
import { expect, test, type Page, type Response } from '@playwright/test'
import { whatItSaid } from './support/answers.ts'
import { aMark, aPictureOfNoise, anEvent, theSuperadmin } from './support/league.ts'
import { aVisitor, open, untilItStopsTalking } from './support/opening.ts'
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

/** Every league a visitor is served through nginx, every field the route answers. */
async function theServedLeagues(): Promise<Record<string, unknown>[]> {
  const read: unknown = await (await fetch(`${state.portal}/api/leagues`, { signal: AbortSignal.timeout(30_000) })).json()

  return (Array.isArray(read) ? read : []).filter((one: unknown): one is Record<string, unknown> => typeof one === 'object' && one !== null)
}

const theServedLeague = async (slug: string) => (await theServedLeagues()).find((one) => one.slug === slug)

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
    await press(desk.page.getByRole('button', { name: words('admin.form.new.leagues'), exact: true }))

    const form = desk.page.getByRole('form', { name: words('admin.form.new.leagues') })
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

    expect(made?.season, 'the league is not served with the season it was made for').toBe(season)
    expect(made?.name, 'the league is not served with the name it was made with').toBe(name)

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

    /* ONE RACE OF THE DAY, THROUGH THE SCREEN, in the form of the league under its prizes. */
    await press(desk.page.getByRole('button', { name: words('admin.form.back'), exact: true }))
    await open(desk, `${state.portal}/sr/administracija/lige`)
    await press(desk.page.getByRole('button', { name: words('admin.form.openNamed', { name }), exact: true }))

    const edit = desk.page.getByRole('form', { name: words('admin.form.edit.leagues') })

    await press(edit.getByRole('button', { name: words('admin.leagueRacesOf', { name }), exact: true }))

    const events = edit.getByLabel(words('admin.chooseEvent'), { exact: true })

    await shown(events, 'the races of the league did not open')
    expect(await events.locator('option').allTextContents(), 'the screen offers an event of another season').not.toContain(next.name)
    await events.selectOption({ label: ours.name })
    await edit.getByLabel(words('admin.chooseRace'), { exact: true }).selectOption(String(ten.id))

    const adding = await writesTo(desk.page, new RegExp(`^/api/leagues/${String(made?.id)}/races$`), 'POST', edit.getByRole('button', { name: words('admin.addRace'), exact: true }))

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

    expect({ status: bytes.status, print: theDigestOf(Buffer.from(await bytes.arrayBuffer())) }, 'the mark is not served through nginx to a visitor as the file that was set').toEqual({ status: 200, print: theDigestOf(picture) })
    expect(await theServedLeague(thirdSlug), 'the seed\'s league moved').toEqual(thirdBefore)

    /* A VISITOR READS IT: the sheet of the league among the leagues of its season, with its event and not the other one, and the page of its table. */
    await open(visitor, `${state.portal}/sr/lige?sezona=${String(season)}&liga=${slug}`)

    const sheet = visitor.page.getByRole('article', { name, exact: true })

    await shown(sheet, 'the sheet of the league is not drawn to a visitor')
    await expect(sheet, 'the sheet of the league does not name the event it counts a race of').toContainText(ours.name)
    await expect(sheet, 'the sheet of the league names an event of another season').not.toContainText(next.name)
    /* THE SHEET DRAWS THE SMALL CIRCLE ALREADY CUT, OR THE MARK ITSELF: either is the league's, by the addresses the route gave. */
    await expect(sheet.locator(`img[src="${String(marked?.logo)}"], img[src="${String(marked?.smallLogo)}"]`).first(), 'the sheet does not draw the league\'s mark').toBeAttached()

    await open(visitor, `${state.portal}/sr/liga/${slug}`)
    await expect(visitor.page.getByRole('heading', { level: 1 }), 'the page of the league\'s table is not the league\'s').toContainText(name)
    quiet(visitor, 'a visitor read the league')
  })
})
