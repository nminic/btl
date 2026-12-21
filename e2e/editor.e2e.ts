/**
 * A5: THE EDITOR OF TEXT, FROM ITS BUTTONS TO THE SERVER AND BACK TO THE PUBLIC PAGE, AND THE WRITTEN PAGES WITH NO WAY TO
 * WRITE THEM (predlog e2e, phase 3, „Tekst iz uređivača putuje do servera i nazad na javnu stranu; samo nad bačenom e2e
 * bazom, nikad nad pravim tekstovima.").
 *
 * <p><b>WHAT A5 MEASURES IS DERIVED, and not a rewording of the row of the proposal by the owner</b>: the row names „Strane
 * portala kroz uređivač teksta", and PDL says „Pisane strane ostaju van portala (odluka od 18.09.2026 stoji); uređivač teksta
 * je za opis događaja i za Propozicije i Nagrade lige." (17.10.2026), with ADL 18.09.2026, „Nijedna pisana strana se ne
 * uređuje u portalu." So the editor is measured where that decision puts it, the Propozicije and Nagrade of a league and the
 * description of an event, and the written pages are measured as what the same decision makes them: listed in the
 * administration, and with no route that writes them (the coordinator approved this reading on 09.12.2026).
 *
 * <p><b>What the editor is</b>, PDL 16.10.2026: „Uređivač je „vidiš šta dobijaš"", with buttons for bold, italic, a heading,
 * a list and a link, and „tekst se čuva kao Markdown, isto kao pisane strane". Every text here is the case's own, written
 * into records the case made, on a database thrown away with the run.
 */
import { expect, test, type Locator, type Page } from '@playwright/test'
import { whatItSaid } from './support/answers.ts'
import { aMark, anEvent, dayFrom, theSuperadmin } from './support/league.ts'
import { aVisitor, open, untilItStopsTalking } from './support/opening.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { press, quiet, shown, withVisits } from './support/visits.ts'
import { words } from './support/words.ts'

const day = theDay()

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

function made(what: string, answer: { status: number; text: string }) {
  if (answer.status < 200 || answer.status > 299) {
    throw notMeasured(`${what} answered ${answer.status}: ${answer.text.slice(0, 300)}`)
  }
}

/** What one text is made of: a heading, a sentence with a bold and an italic part, a list of two, and a link. */
type Written = { heading: string; bold: string; italic: string; items: [string, string]; link: string; href: string }

const aText = (what: string): Written => {
  const mark = aMark()

  return {
    heading: `${what} naslov ${mark}`,
    bold: `${what} podebljano ${mark}`,
    italic: `${what} koso ${mark}`,
    items: [`${what} prva ${mark}`, `${what} druga ${mark}`],
    link: `${what} veza ${mark}`,
    href: `https://btl-e2e.test/${what.toLowerCase()}-${mark}`,
  }
}

/** The buttons of the editor whose box is `box`: the group of the nearest ancestor that holds one. */
const theToolsOf = (box: Locator) => box.locator('xpath=ancestor::*[.//*[@role="group"]][1]').getByRole('group', { name: words('editor.tools'), exact: true })

/**
 * WRITES A TEXT WITH THE EDITOR'S OWN BUTTONS, as a person does: the heading, then the bold and the italic turned on and off
 * around their words, the list, and the link through its box. Nothing is typed as a mark of Markdown.
 */
async function writesWithTheButtons(page: Page, box: Locator, text: Written): Promise<void> {
  const tools = theToolsOf(box)
  const button = (key: string) => tools.getByRole('button', { name: words(key), exact: true })

  await box.click()
  await page.keyboard.press('Control+A')
  await page.keyboard.press('Delete')
  await press(button('editor.heading'))
  await page.keyboard.type(text.heading)
  await page.keyboard.press('Enter')
  await press(button('editor.bold'))
  await page.keyboard.type(text.bold)
  await press(button('editor.bold'))
  await page.keyboard.type(' i ')
  await press(button('editor.italic'))
  await page.keyboard.type(text.italic)
  await press(button('editor.italic'))
  await page.keyboard.press('Enter')
  await press(button('editor.list'))
  await page.keyboard.type(text.items[0])
  await page.keyboard.press('Enter')
  await page.keyboard.type(text.items[1])
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await press(button('editor.link'))

  const linking = page.getByRole('dialog', { name: words('editor.link'), exact: true })

  await linking.getByLabel(words('editor.words'), { exact: true }).fill(text.link)
  await linking.getByLabel(words('editor.address'), { exact: true }).fill(text.href)
  await press(linking.getByRole('button', { name: words('editor.add'), exact: true }))
  await expect(linking, 'the box of the link did not close').toHaveCount(0)
}

/** That a drawn text holds each part as what it is: a heading, a bold and an italic part, two items of a list, and a link. */
async function holdsTheText(where: Locator, text: Written, what: string): Promise<void> {
  await expect(where.getByRole('heading', { name: text.heading, exact: true }), `${what}: the heading is not drawn as a heading`).toHaveCount(1)
  await expect(where.locator('strong', { hasText: text.bold }), `${what}: the bold part is not drawn bold`).toHaveCount(1)
  await expect(where.locator('em', { hasText: text.italic }), `${what}: the italic part is not drawn italic`).toHaveCount(1)
  await expect(where.getByRole('listitem').filter({ hasText: text.items[0] }), `${what}: the first item is not an item of a list`).toHaveCount(1)
  await expect(where.getByRole('listitem').filter({ hasText: text.items[1] }), `${what}: the second item is not an item of a list`).toHaveCount(1)
  await expect(where.getByRole('link', { name: text.link, exact: true }), `${what}: the link is not drawn as a link to where it was set`).toHaveAttribute('href', text.href)
}

/** That the Markdown kept on the server carries each part with its mark, and not as plain words. */
function keepsTheMarks(markdown: unknown, text: Written, what: string): void {
  const kept = String(markdown)

  expect(kept, `${what}: the heading is not kept as a heading of Markdown`).toMatch(new RegExp(`^#+ ${text.heading}$`, 'm'))
  expect(kept, `${what}: the bold part is not kept bold`).toMatch(new RegExp(`(\\*\\*|__)${text.bold}(\\*\\*|__)`))
  expect(kept, `${what}: the italic part is not kept italic`).toMatch(new RegExp(`(?<![*_])[*_]${text.italic}[*_](?![*_])`))
  expect(kept, `${what}: the first item is not kept as an item`).toMatch(new RegExp(`^[-*+] ${text.items[0]}$`, 'm'))
  expect(kept, `${what}: the link is not kept with where it leads`).toContain(`[${text.link}](${text.href})`)
}

test('A5, the league: Propozicije and Nagrade written with the editor\'s buttons are kept as Markdown, each in its own field, drawn so on the public sheet, and opened again as they were written', async ({ browser }) => {
  test.setTimeout(300_000)

  const mark = aMark()
  const admin = theSuperadmin(state)
  let league = await admin.send('POST', '/api/leagues', { name: `E2e Liga ured ${mark}`, slug: `e2e-liga-ured-${mark}`, season: Number(day.slice(0, 4)) })

  if (league.status === 400 && league.text.includes('theSeasonIsNotThisOneOrTheNext')) {
    league = await admin.send('POST', '/api/leagues', { name: `E2e Liga ured ${mark}`, slug: `e2e-liga-ured-${mark}`, season: Number(day.slice(0, 4)) + 1 })
  }

  made('making the league of A5', league)

  const id: unknown = (() => {
    const read: unknown = league.json()

    return typeof read === 'object' && read !== null && 'id' in read ? read.id : undefined
  })()
  const name = `E2e Liga ured ${mark}`
  const rules = aText('Propozicije')
  const prizes = aText('Nagrade')
  const desk = await aVisitor(browser, state, 'superadmin')
  const visitor = await aVisitor(browser, state)

  await withVisits([desk, visitor], async () => {
    await open(desk, `${state.portal}/sr/administracija/lige`)
    await press(desk.page.getByRole('button', { name, exact: true }))

    /* „Izmena lige” is a window over the table, and its form is named after its part (the screen „Lige”, 21.12.2026). */
    const form = desk.page
      .getByRole('dialog', { name: words('leagueTable.changeTitle', { league: name }), exact: true })
      .getByRole('form', { name: words('leagueTable.part.data') })
    const theRules = form.getByRole('textbox', { name: new RegExp(`^${words('leagues.rules')}`) })
    const thePrizes = form.getByRole('textbox', { name: new RegExp(`^${words('leagues.prizes')}`) })

    await writesWithTheButtons(desk.page, theRules, rules)
    await writesWithTheButtons(desk.page, thePrizes, prizes)

    const [saved] = await Promise.all([
      desk.page.waitForResponse((one) => new URL(one.url()).pathname === `/api/leagues/${String(id)}` && one.request().method() === 'PUT', { timeout: 60_000 }),
      press(form.getByRole('button', { name: words('form.submit'), exact: true })),
    ])

    expect(saved.status(), `what saving the league answered: ${await whatItSaid(saved)}`).toBeLessThan(300)
    expect(new URL(saved.url()).origin, 'the league was not saved through nginx').toBe(new URL(state.portal).origin)
    await untilItStopsTalking(desk)
    quiet(desk, 'the superadmin wrote the league\'s texts with the editor')

    /* KEPT AS MARKDOWN, EACH IN ITS OWN FIELD. */
    const read: unknown = await (await fetch(`${state.portal}/api/leagues`, { signal: AbortSignal.timeout(30_000) })).json()
    const served = (Array.isArray(read) ? read : []).find((one: unknown) => typeof one === 'object' && one !== null && 'id' in one && one.id === id)
    const field = (which: string): unknown => (typeof served === 'object' && served !== null && which in served ? Reflect.get(served, which) : undefined)

    keepsTheMarks(field('rules'), rules, 'Propozicije on the server')
    keepsTheMarks(field('prizes'), prizes, 'Nagrade on the server')
    expect(String(field('rules')), 'Propozicije on the server carry the words of Nagrade').not.toContain(prizes.bold)
    expect(String(field('prizes')), 'Nagrade on the server carry the words of Propozicije').not.toContain(rules.bold)

    /* DRAWN SO ON THE PUBLIC SHEET OF THE LEAGUE, each under its own heading. */
    await open(visitor, `${state.portal}/sr/lige?sezona=${String(field('season'))}&liga=${String(field('slug'))}`)

    const sheet = visitor.page.getByRole('article', { name, exact: true })

    await shown(sheet, 'the sheet of the league is not drawn to a visitor')

    const publicRules = sheet.getByRole('region', { name: words('leagues.rules'), exact: true })
    const publicPrizes = sheet.getByRole('region', { name: words('leagues.prizes'), exact: true })

    await holdsTheText(publicRules, rules, 'Propozicije on the public sheet')
    await holdsTheText(publicPrizes, prizes, 'Nagrade on the public sheet')
    await expect(publicRules, 'the public Propozicije carry the words of Nagrade').not.toContainText(prizes.bold)
    quiet(visitor, 'a visitor read the league\'s texts')

    /* AND OPENED AGAIN, THE EDITOR SHOWS THEM AS THEY WERE WRITTEN, EACH IN ITS OWN BOX: Nagrade opened from Propozicije
       would be saved over by them on the next save (PENDING, PR 905, medium 2). */
    await open(desk, `${state.portal}/sr/administracija/lige`)
    await press(desk.page.getByRole('button', { name, exact: true }))

    /* „Izmena lige” is a window over the table, and its form is named after its part (the screen „Lige”, 21.12.2026). */
    const opened = desk.page
      .getByRole('dialog', { name: words('leagueTable.changeTitle', { league: name }), exact: true })
      .getByRole('form', { name: words('leagueTable.part.data') })
    const rulesAgain = opened.getByRole('textbox', { name: new RegExp(`^${words('leagues.rules')}`) })
    const prizesAgain = opened.getByRole('textbox', { name: new RegExp(`^${words('leagues.prizes')}`) })

    await holdsTheText(rulesAgain, rules, 'Propozicije opened again')
    await holdsTheText(prizesAgain, prizes, 'Nagrade opened again')
    await expect(rulesAgain, 'Propozicije opened again carry the words of Nagrade').not.toContainText(prizes.bold)
    await expect(prizesAgain, 'Nagrade opened again carry the words of Propozicije').not.toContainText(rules.bold)
  })
})

test('A5, the event: a description written with the editor\'s buttons is kept as Markdown and drawn so on the public page of the event', async ({ browser }) => {
  test.setTimeout(300_000)

  const mark = aMark()
  const event = await anEvent(state, `E2e Opis ${mark}`, dayFrom(day, 12), [{ name: `Opis deset ${mark}`, date: dayFrom(day, 12), kind: 'length', distanceKm: 10, ascentM: 0, descentM: 0 }])
  const text = aText('Opis')
  const desk = await aVisitor(browser, state, 'superadmin')
  const visitor = await aVisitor(browser, state)

  await withVisits([desk, visitor], async () => {
    await open(desk, `${state.portal}/sr/administracija/dogadjaji`)
    await desk.page.getByRole('searchbox').fill(event.name)
    await press(desk.page.getByRole('button', { name: words('admin.form.openNamed', { name: event.name }), exact: true }))

    const form = desk.page.getByRole('form', { name: words('admin.form.edit.events') })

    await writesWithTheButtons(desk.page, form.getByRole('textbox', { name: new RegExp(`^${words('admin.field.eventDescription')}`) }), text)

    const [saved] = await Promise.all([
      desk.page.waitForResponse((one) => new URL(one.url()).pathname === `/api/events/${String(event.id)}` && one.request().method() === 'PUT', { timeout: 60_000 }),
      press(form.getByRole('button', { name: words('form.submit'), exact: true })),
    ])

    expect(saved.status(), `what saving the event answered: ${await whatItSaid(saved)}`).toBeLessThan(300)
    await untilItStopsTalking(desk)
    quiet(desk, 'the superadmin wrote the event\'s description with the editor')

    const read: unknown = (await theSuperadmin(state).send('GET', '/api/events')).json()
    const served = (Array.isArray(read) ? read : []).find((one: unknown) => typeof one === 'object' && one !== null && 'id' in one && one.id === event.id)

    keepsTheMarks(typeof served === 'object' && served !== null && 'description' in served ? served.description : undefined, text, 'the description on the server')

    await open(visitor, `${state.portal}/sr/kalendar/${event.slug}`)
    await shown(visitor.page.getByRole('heading', { level: 1, name: event.name }))
    await holdsTheText(visitor.page.getByRole('main'), text, 'the description on the public page of the event')
    quiet(visitor, 'a visitor read the event\'s description')
  })
})

test('A5, the written pages: the administration lists what the server serves and offers nothing that writes, and no route writes a page, not even for the superadmin', async ({ browser }) => {
  const admin = theSuperadmin(state)
  const before = await admin.send('GET', '/api/pages')

  made('reading the written pages', before)

  const pages: unknown = before.json()
  const titles = (Array.isArray(pages) ? pages : []).flatMap((one: unknown) => (typeof one === 'object' && one !== null && 'title' in one ? [String(one.title)] : []))
  const slugs = (Array.isArray(pages) ? pages : []).flatMap((one: unknown) => (typeof one === 'object' && one !== null && 'slug' in one ? [String(one.slug)] : []))
  const [first] = slugs

  if (first === undefined) {
    throw notMeasured('the server serves no written page')
  }

  /* EVERY WAY OF WRITING A PAGE, by the superadmin, is answered as a thing that is not there, and nothing moves. */
  const asked = [
    await admin.send('POST', '/api/pages', { slug: `e2e-${aMark()}`, title: 'E2e', sections: [] }),
    await admin.send('PUT', `/api/pages/${first}`, { title: 'E2e' }),
    await admin.send('PUT', '/api/pages', { slug: first, title: 'E2e' }),
    await admin.send('DELETE', `/api/pages/${first}`),
  ]

  expect(asked.map((one) => one.status >= 200 && one.status < 300), `a route wrote a page for the superadmin: ${JSON.stringify(asked.map((one) => [one.status, one.text.slice(0, 80)]))}`).toEqual([false, false, false, false])
  expect((await admin.send('GET', '/api/pages')).text, 'the written pages moved').toBe(before.text)

  const desk = await aVisitor(browser, state, 'superadmin')

  await withVisits([desk], async () => {
    await open(desk, `${state.portal}/sr/administracija/strane`)

    const table = desk.page.getByRole('table', { name: words('admin.pages'), exact: true })

    await shown(table, 'the administration\'s list of the written pages is not drawn')
    await expect(table.getByRole('row'), 'the list does not hold one row for each page the server serves, and the row of headings').toHaveCount(titles.length + 1)

    for (const title of titles) {
      await expect(table.getByRole('cell', { name: title, exact: true }).first(), `the list does not name the page ${title}`).toBeAttached()
    }

    const main = desk.page.getByRole('main')

    await expect(main.getByRole('button'), 'the list of the written pages offers a button').toHaveCount(0)
    await expect(main.getByRole('textbox'), 'the list of the written pages offers a box to type in').toHaveCount(0)
    await expect(main.getByRole('form'), 'the list of the written pages offers a form').toHaveCount(0)
    quiet(desk, 'the superadmin read the list of the written pages')
  })
})
