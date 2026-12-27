import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'
import { label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE NOTES OF THE ADMINISTRATION (27.12.2026), ASKED OF CHROME at 1280, 768 and 360: the fourth act of the row stands beside
 * the other three and pushes nothing (the table fits its place as it did with three), the mark of a member with notes is
 * drawn on his symbol and on nobody else's, and the window stands inside the screen with the longest note there can be, a
 * word of five hundred letters, without scrolling sideways inside itself. The block of the panel is held by the same note.
 *
 * With `BTL_NOTES_PICTURES` set to a folder, every state is photographed into it, to be put beside the drawing.
 */

test.use({ theDay: '2026-12-27' })

const EVERYBODY = '/sr/administracija/takmicari?prikaz=svi'
const IS_READY = 'table.two-lines__table tbody tr, .two-lines__card'

const PICTURES = process.env.BTL_NOTES_PICTURES
const mock = (name: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../src/test/mock/${name}.json`, import.meta.url)), 'utf-8'))

async function picture(page: Page, name: string, at: At) {
  if (PICTURES !== undefined) {
    mkdirSync(PICTURES, { recursive: true })
    await page.screenshot({ path: join(PICTURES, `beleske-${name}-${String(at.width)}.png`) })
  }
}

const NOTES = [
  { id: 12, body: 'Javio da mu je broj telefona promenjen, zvati posle 17 časova.\nMajicu preuzima na Novogodišnjoj trci.', revision: 0, writtenOn: '2026-12-26', writtenBy: 'Nikola Minić' },
  { id: 7, body: 'Dvaput uplatio istu članarinu, dogovoreno da višak ide na balans.', revision: 1, writtenOn: '2026-12-02', writtenBy: 'Nikola Minić', editedOn: '2026-12-05', editedBy: 'Milena Đorđević-Vukmirović' },
]
const ONE_WORD = 'https://primer.rs/'.padEnd(500, 'w')

const SAMPLE: Answers = {
  ...Object.fromEntries(
    ['roster', 'competitors', 'events', 'races', 'teams', 'leagues', 'pages', 'verification', 'panel/season', 'panel/notes', 'roster/notes'].map((name) => [
      `/api/${name}`,
      mock(name),
    ]),
  ),
  '/api/frozen-seasons': [],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
  '/api/roster/105/notes': { notes: NOTES },
}

const WIDTHS: At[] = [
  { width: 1280, text: 100, height: 800 },
  { width: 768, text: 100, height: 1024 },
  { width: 360, text: 100, height: 780 },
]

/** The page and the sheet do not scroll sideways, and the sheet stands inside the screen. */
async function standsInside(page: Page) {
  expect(
    await page.evaluate(() => {
      const sheet = document.querySelector('[role="dialog"]')
      const box = sheet?.getBoundingClientRect()
      const root = document.documentElement
      const wide = [...(sheet?.querySelectorAll('*') ?? [])].filter(
        (one) => !one.classList.contains('visually-hidden') && one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).display !== 'inline',
      )

      return {
        inside: box !== undefined && box.left >= 0 && box.right <= root.clientWidth + 0.5 && box.top >= 0 && box.bottom <= root.clientHeight + 0.5,
        sideways: root.scrollWidth - root.clientWidth,
        wide: wide.map((one) => `${one.tagName}.${one.className}`),
      }
    }),
  ).toEqual({ inside: true, sideways: 0, wide: [] })
}

for (const at of WIDTHS) {
  test(`the row carries the act and the mark, and the window stands inside the screen, at ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, EVERYBODY, IS_READY, SAMPLE)
    const his = page.getByRole('button', { name: 'Beleške (2), Petar Lazić' }).filter({ visible: true })

    expect(probe, 'the page is pushed sideways').toEqual({ widened: 0, sideways: 0 })
    await expect(his).toHaveCount(1)
    await his.scrollIntoViewIfNeeded()

    const row = await his.evaluate((button) => {
      const acts = [...(button.closest('.roster__acts')?.querySelectorAll('button') ?? [])]
      const root = document.documentElement
      const box = button.closest('td, .two-lines__card')?.getBoundingClientRect()

      return {
        /* On a card the acts carry their words and go under one another where they must. */
        tops: root.clientWidth < 1040 ? 1 : new Set(acts.map((one) => Math.round(one.getBoundingClientRect().top))).size,
        past: acts.filter((one) => box === undefined || one.getBoundingClientRect().right > box.right + 0.5).length,
        many: button.closest('.roster__acts')?.querySelectorAll('.roster__act').length,
        small: acts.filter((one) => one.getBoundingClientRect().width < 24 || one.getBoundingClientRect().height < 24).length,
        scrolls: [...document.querySelectorAll('.table-scroll')].map((one) => one.scrollWidth - one.clientWidth).filter((one) => one > 0),
      }
    })

    expect(row, 'four places on one line, inside their cell').toEqual({ tops: 1, past: 0, many: 4, small: 0, scrolls: [] })

    /* THE MARK, asked of what is painted: a dot of its own size at the symbol of the two with notes. */
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll('.roster__face')]
          .filter((one) => one.getBoundingClientRect().width > 0)
          .filter((one) => getComputedStyle(one, '::after').content !== 'none' && parseFloat(getComputedStyle(one, '::after').width) >= 6)
          .map((one) => one.closest('button')?.getAttribute('aria-label')?.split(',')[0]),
      ),
    ).toEqual(expect.arrayContaining(['Beleške (2)', 'Beleške (1)']))
    expect(await page.locator('.roster__face--marked').filter({ visible: true }).count()).toBe(2)
    await picture(page, 'red', at)

    await his.click()
    await expect(page.getByRole('dialog').getByRole('listitem')).toHaveCount(2)
    await standsInside(page)
    await picture(page, 'prozor', at)

    /* THE OTHER WINDOW GOT THERE FIRST: the refusal and the text that stands now are both in sight, and so is the typed one. */
    await page.route('**/api/roster/105/notes/7', (route) => route.fulfill({ status: 409, json: { reason: 'theNoteHasMovedOn' } }))
    await page.getByRole('button', { name: 'Izmeni belešku od 02.12.2026.' }).click()
    await page.getByRole('textbox').fill('Dvaput uplatio istu članarinu, višak vraćen 20.12.')
    await page.getByRole('button', { name: 'Sačuvaj izmenu' }).click()
    await expect(page.getByRole('alert')).toContainText('Ovu belešku je u međuvremenu neko izmenio')
    await standsInside(page)
    await page.getByRole('alert').scrollIntoViewIfNeeded()
    await picture(page, 'dve-kartice', at)
    await page.getByRole('button', { name: 'Odustani' }).click()

    await page.getByRole('button', { name: 'Obriši belešku od 02.12.2026.' }).click()
    await standsInside(page)
    await picture(page, 'brisanje', at)
  })

  test(`a note of one word of five hundred letters widens nothing, at ${label(at)}`, async ({ open }) => {
    const long = { ...NOTES[0], body: ONE_WORD }
    const { page } = await open(at, EVERYBODY, IS_READY, { ...SAMPLE, '/api/roster/105/notes': { notes: [long] } })

    await page.getByRole('button', { name: 'Beleške (2), Petar Lazić' }).filter({ visible: true }).click()
    await expect(page.getByRole('dialog').getByRole('listitem')).toHaveCount(1)
    await standsInside(page)
    await page.getByRole('button', { name: 'Obriši belešku od 26.12.2026.' }).click()
    await standsInside(page)
  })

  test(`the last notes stand inside the panel, at ${label(at)}`, async ({ open }) => {
    const panel = await open(at, '/sr/administracija', '.panel-notes li', SAMPLE)

    expect(panel.probe, 'the page is pushed sideways').toEqual({ widened: 0, sideways: 0 })
    await panel.page.locator('.panel-season__months').waitFor()
    await panel.page.locator('.panel-notes').scrollIntoViewIfNeeded()
    await picture(panel.page, 'panel', at)

    const read: Record<string, unknown> = { ...Object(mock('panel/notes')) }
    const notes = [read.notes].flat().map((one) => ({ ...Object(one), body: ONE_WORD }))
    const long = await open(at, '/sr/administracija', '.panel-notes li', { ...SAMPLE, '/api/panel/notes': { notes } })

    expect(long.probe, 'a long word pushes the page').toEqual({ widened: 0, sideways: 0 })
  })
}
