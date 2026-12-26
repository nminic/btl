import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { ROW_HEIGHT, TWO_LINES } from '../src/components/twoLinesMeasures.ts'
import { answer, label, SLACK, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'
import { A_HEADING, AN_ARTICLE, BEHIND, CHANGED_PAGES, IN_SEASON, offering, THE_LONGEST, THE_PAGES, WITH_FINDINGS } from './support/writtenPages.ts'

/**
 * THE SCREEN „STATIČNE STRANE”, ITS WINDOWS AND WHAT A VISITOR SEES OF THE VERSIONS, MEASURED WHERE THEY ARE DRAWN (the plan
 * of 23.12.2026, table „Ose” and the coordinator's task: „360, 768, 1280 i 1366, i 360 uz tekst 200 odsto; bez vodoravnog
 * klizanja”).
 *
 * <p>The table in the shape of `sponsorTable.geometry.ts`. The windows by one question asked of each at every width:
 * nothing runs past the side of the window, nor past the side of anything in it that would scroll for it.
 */

const PICTURES = process.env.BTL_PAGES_PICTURES

async function picture(page: Page, name: string): Promise<void> {
  if (PICTURES !== undefined) {
    mkdirSync(PICTURES, { recursive: true })
    await page.screenshot({ path: join(PICTURES, `${name}.png`) })
  }
}

const READY = 'table.two-lines__table tbody tr .page-table__link'
const LANGUAGES = [
  { path: '/sr/administracija/strane', language: 'sr' },
  { path: '/en/administracija/strane', language: 'en' },
] as const

for (const width of [1280, 1366]) {
  const at: At = { width, text: 100, height: 560 }

  for (const { path, language } of LANGUAGES) {
    for (const [what, answers] of [
      ['the sample', THE_PAGES],
      ['the longest', THE_LONGEST],
    ] as const) {
      test(`the table of the pages stands in two lines with room for every action, ${language}, ${what}, at ${label(at)}`, async ({ open }) => {
        const { page, probe } = await open(at, path, READY, answers)

        expect(probe.sideways, 'the page scrolls sideways').toBe(0)

        const rows = await page.evaluate(() =>
          [...document.querySelectorAll('table.two-lines__table tbody tr')].map((row) => {
            const boxes = (what: string) => [...row.querySelectorAll(what)].map((one) => one.getBoundingClientRect())
            const spare: { room: number; words: string }[] = []

            for (const cell of row.querySelectorAll('td')) {
              const inner = cell.getBoundingClientRect().right - parseFloat(getComputedStyle(cell).paddingRight)

              for (const line of cell.querySelectorAll('.two-lines__first, .two-lines__second')) {
                if (line.querySelector('.page-table__action, .page-table__icon') !== null) {
                  spare.push({
                    room: inner - Math.max(...[...line.children].map((one) => one.getBoundingClientRect().right)),
                    words: (line.textContent ?? '').trim(),
                  })
                }
              }
            }

            return {
              height: row.getBoundingClientRect().height,
              firsts: boxes('.two-lines__first').map((one) => [one.top, one.height]),
              seconds: boxes('.two-lines__second').map((one) => [one.top, one.height]),
              spare,
            }
          }),
        )

        expect(rows).toHaveLength(4)

        const spread = (tops: number[]) => Math.max(...tops) - Math.min(...tops)

        for (const row of rows) {
          expect(Math.abs(row.height - (ROW_HEIGHT + 1)), `a row ${String(row.height)}px tall`).toBeLessThanOrEqual(0.5)
          expect(spread(row.firsts.map(([top]) => Number(top))), 'the first lines stand on one line').toBeLessThanOrEqual(1)
          expect(spread(row.seconds.map(([top]) => Number(top))), 'the second lines stand on one line').toBeLessThanOrEqual(1)
          expect(row.firsts.every(([, tall]) => Math.abs(Number(tall) - TWO_LINES.first) <= 0.5)).toBe(true)
          expect(row.seconds.every(([, tall]) => Math.abs(Number(tall) - TWO_LINES.second) <= 0.5)).toBe(true)
          expect(row.spare.length, 'a row with no action was measured').toBeGreaterThan(0)

          for (const one of row.spare) {
            expect(one.room, `„${one.words}” leaves ${one.room.toFixed(1)}px in its cell`).toBeGreaterThanOrEqual(8)
          }
        }

        await picture(page, `tabela-${language}-${String(width)}${what === 'the sample' ? '' : '-najduze'}`)
      })
    }
  }
}

const EVERY: At[] = [
  { width: 360, text: 100, height: 740 },
  { width: 360, text: 200, height: 740 },
  { width: 768, text: 100, height: 900 },
  { width: 1280, text: 100, height: 720 },
  { width: 1366, text: 100, height: 720 },
]

/** What of a window runs past a side, named: the page itself, the sheet, and everything in it past the sheet's edge that is
 *  not inside a box that scrolls on its own by design (a wide table of a written text, `.table-scroll`). */
const past = (sheet: Locator): Promise<string[]> =>
  sheet.evaluate((dialog, slack) => {
    const out: string[] = []
    const root = document.documentElement

    if (root.scrollWidth > root.clientWidth) {
      out.push('the page')
    }

    const edge = dialog.getBoundingClientRect()

    for (const one of dialog.querySelectorAll<HTMLElement>('*')) {
      const box = one.getBoundingClientRect()
      const drawn = box.width > 1 && box.height > 1 && getComputedStyle(one).visibility === 'visible'
      const scrolls = one.closest('.table-scroll, .markdown__table, [data-scrolls]') !== null

      if (drawn && !scrolls && (box.right > edge.right + slack || box.left < edge.left - slack)) {
        out.push(`${one.tagName}.${one.className} ${(one.textContent ?? '').slice(0, 40)}`)
      }
    }

    for (const one of [dialog, ...dialog.querySelectorAll<HTMLElement>('.page-window, .prompt__body, .page-editor, .table-scroll')]) {
      if (one.scrollWidth > one.clientWidth + 1 && !(one.classList.contains('table-scroll') && one.closest('.markdown, .page-window__page') !== null)) {
        out.push(`${one.className} scrolls sideways by ${String(one.scrollWidth - one.clientWidth)}`)
      }
    }

    return out
  }, SLACK)

/** Two controls that lie over each other, named. */
const met = (sheet: Locator): Promise<string[]> =>
  sheet.evaluate((dialog) => {
    /* A row of the list is drawn only as far as the list goes: the rest of it is in the list's own scroll. */
    const drawn = (one: HTMLElement): { left: number; right: number; top: number; bottom: number } => {
      const list = one.closest('.page-editor__list')?.getBoundingClientRect()
      const { left, right, top, bottom } = one.getBoundingClientRect()

      return list === undefined ? { left, right, top, bottom } : { left, right, top: Math.max(top, list.top), bottom: Math.min(bottom, list.bottom) }
    }
    const boxes = [...dialog.querySelectorAll<HTMLElement>('button, input, textarea, a')]
      .filter((one) => one.checkVisibility({ visibilityProperty: true }) && one.closest('.md-editor') === null)
      .map((one) => ({ box: drawn(one), words: `${one.getAttribute('aria-label') ?? ''}${one.textContent ?? ''}`.trim(), one }))

    return boxes.flatMap((one, at) =>
      boxes.slice(at + 1).flatMap((other) => {
        const across = Math.min(one.box.right, other.box.right) - Math.max(one.box.left, other.box.left)
        const down = Math.min(one.box.bottom, other.box.bottom) - Math.max(one.box.top, other.box.top)

        return across > 1 && down > 1 && !one.one.contains(other.one) ? [`${one.words} / ${other.words}`] : []
      }),
    )
  })

const sheetOf = (page: Page, name: RegExp) => page.getByRole('dialog', { name })

/** How far under the edge of the open box its heading begins: nothing that is empty may push it down. */
const headingUnderTheEdge = (sheet: Locator): Promise<number> =>
  sheet.locator('.page-box--open').evaluate((box) => {
    const heading = box.querySelector('.page-heading')?.getBoundingClientRect().top ?? NaN

    return Math.round(heading - box.getBoundingClientRect().top - parseFloat(getComputedStyle(box).paddingBlockStart))
  })

/** That every box of a window is of the height the portal shares, whatever the size of the text. */
async function areOfOneHeight(sheet: Locator): Promise<void> {
  const { tall, shared } = await sheet.evaluate((dialog) => ({
    tall: [...dialog.querySelectorAll('.field input, .field select')].map((one) => one.getBoundingClientRect().height),
    shared: parseFloat(getComputedStyle(document.documentElement).fontSize) * 3,
  }))

  expect(tall.length).toBeGreaterThan(0)

  for (const one of tall) {
    expect(one, 'a box of the window is not the shared height').toBeCloseTo(shared, 0)
  }
}

async function stands(sheet: Locator, what: string): Promise<void> {
  await sheet.waitFor({ state: 'visible' })
  await sheet.page().waitForFunction(() => document.getAnimations().length === 0)
  expect(await past(sheet), `${what} runs past the side`).toEqual([])
  expect(await met(sheet), `${what} has controls over each other`).toEqual([])
}

/** How far from the left edge of one thing the other begins: the words or the drawing, not the box around them. */
const apart = (sheet: Locator, one: string, other: string): Promise<number> =>
  sheet.evaluate(
    (dialog, [first, second]) => {
      const beginsAt = (selector: string): number => {
        const found = dialog.querySelector(selector)

        if (found === null) {
          return NaN
        }

        const words = document.createRange()

        words.selectNodeContents(found)

        return found instanceof SVGElement ? found.getBoundingClientRect().left : (words.getClientRects()[0]?.left ?? NaN)
      }

      return Math.abs(beginsAt(first) - beginsAt(second))
    },
    [one, other] as const,
  )

const openThe = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).filter({ visible: true }).first().click()

for (const at of EVERY) {
  const named = `${String(at.width)}${at.text === 200 ? '-200' : ''}`
  /* The window of a tablet is a telephone's too: 768 less its margins is under the 44em the two halves ask for. */
  const narrow = at.width < 1000
  const begin = (open: (at: At, path: string, ready: string, answers: Answers) => Promise<{ page: Page; probe: { sideways: number } }>, answers: Answers) =>
    open(at, '/sr/administracija/strane', READY, answers)

  if (at.width < 1000) {
    for (const { path, language } of LANGUAGES) {
      test(`the pages are cards, every action with its words and none cut, ${language}, at ${label(at)}`, async ({ open }) => {
        const { page, probe } = await open(at, path, READY, THE_LONGEST)

        expect(probe.sideways, 'the page scrolls sideways').toBe(0)

        const shape = await page.evaluate(() => {
          const row = document.querySelector('table.two-lines__table tbody tr')
          const word = document.querySelector('.page-table__icon-word')

          return {
            row: row === null ? '' : getComputedStyle(row).display,
            word: word?.getBoundingClientRect().width ?? 0,
            cut: [...document.querySelectorAll('.page-table__icon, .page-table__action')].flatMap((one) => {
              const line = one.closest('.two-lines__first, .two-lines__second')

              return line !== null && one.getBoundingClientRect().right > line.getBoundingClientRect().right + 0.5 ? [one.textContent ?? ''] : []
            }),
          }
        })

        expect(shape.row, 'a row is a card').not.toBe('table-row')
        expect(shape.word, 'an action of a card carries its words').toBeGreaterThan(1)
        expect(shape.cut, 'an action is cut at the edge of its line').toEqual([])
        await picture(page, `kartice-${language}-${named}`)
      })
    }
  }

  test(`the window of writing, its list and an open section, at ${label(at)}`, async ({ open }) => {
    const { page } = await begin(open, THE_PAGES)

    await openThe(page, /^Opšti pravilnik/)

    const sheet = sheetOf(page, /^Uređivanje/)

    await sheet.getByRole('textbox', { name: 'Uvodni tekst sekcije' }).waitFor()
    await stands(sheet, 'the window of writing')
    /* Nineteen sections, and the five articles of the one that is open. */
    expect(await sheet.locator('.page-editor__one').count()).toBe(24)
    await picture(page, `uredjivanje-${named}`)

    /* The corner of the box of the two languages goes round the button in it and not across it, one row or two. */
    const corner = await sheet.getByRole('group', { name: 'Jezik teksta' }).evaluate((box) => {
      const button = [...box.querySelectorAll('button')].at(0)?.getBoundingClientRect()
      const round = Math.min(parseFloat(getComputedStyle(box).borderTopLeftRadius), box.getBoundingClientRect().height / 2)

      return button === undefined ? Infinity : round - button.height / 2 - (button.top - box.getBoundingClientRect().top)
    })

    expect(corner, 'the corner of the languages cuts across the first of them').toBeLessThanOrEqual(4)

    const section = sheet.locator('.page-editor__section')

    const all = sheet.locator('.page-editor__one')
    const row = sheet.getByRole('combobox', { name: 'Otvorena sekcija' })

    /* ON A TELEPHONE ONE ROW THAT CHOOSES, side by side with the list where there is room for both; the text is there always. */
    await expect(section).toBeVisible()
    await expect(all.first()).toBeVisible({ visible: !narrow })
    await expect(row).toBeVisible({ visible: narrow })

    /* In English, over an article that waits for nothing, the line that says what became of a proposal is empty. */
    await answer(sheet.getByRole('button', { name: /^Engleski/ }))
    await answer(sheet.locator('.page-box').getByRole('button', { name: /^Izmeni: / }).first())
    await sheet.getByRole('textbox', { name: 'Tekst člana' }).waitFor()
    await expect(sheet.getByRole('button', { name: 'Predloži prevod' })).toHaveCount(0)
    expect(await headingUnderTheEdge(sheet), 'something empty stands over the heading').toBeLessThanOrEqual(1)
    await answer(sheet.getByRole('button', { name: /^Srpski/ }))

    if (narrow) {
      await row.selectOption(AN_ARTICLE)

      const one = await sheet.locator('.page-editor__pick').evaluate((line) => {
        const parts = [...line.children].map((part) => part.getBoundingClientRect())

        return { rows: new Set(parts.map((part) => Math.round(part.top))).size, least: Math.min(...parts.map((part) => Math.min(part.width, part.height))) }
      })

      expect(one.rows, 'the choice of a section is not one row').toBe(1)
      expect(one.least, 'a part of it is smaller than a finger').toBeGreaterThanOrEqual(24)
    } else {
      await answer(all.filter({ hasText: '4. Članarina' }).first())
      await answer(all.filter({ hasText: A_HEADING }).first())
    }

    await expect(sheet.getByRole('textbox', { name: /Naslov člana$/ })).toHaveValue(A_HEADING)
    await sheet.getByRole('textbox', { name: 'Tekst člana' }).waitFor()
    await stands(sheet, 'an open article')

    if (!narrow) {
      expect(
        await apart(sheet, '.page-editor__sections > li > .page-editor__one > .page-editor__name', '.page-editor__articles .page-editor__name'),
        'the name of an article does not begin where the name of its section does',
      ).toBeLessThanOrEqual(SLACK)
    }

    /* The drawing of the first arrow stands on the left edge of its row, where the actions under it begin when they wrap. */
    expect(
      await sheet.locator('.page-box--open .page-editor__acts').evaluate((acts) => {
        const drawing = acts.querySelector('.page-editor__arrow svg path')

        return Math.abs((drawing?.getBoundingClientRect().left ?? NaN) - acts.getBoundingClientRect().left)
      }),
      'the arrow is not drawn on the edge of the box',
    ).toBeLessThanOrEqual(1)
    await expect(sheet.locator('#page-box-open')).toBeInViewport()
    await picture(page, `uredjivanje-clan-${named}`)

    /* „Dodaj član ovde” before the first, between every two and after the last: three articles, four places, each for a finger. */
    const adders = await sheet.locator('.page-adder__button').evaluateAll((every) => every.map((one) => one.getBoundingClientRect().height))

    expect(adders).toHaveLength((await sheet.locator('.page-box').count()) + 1)

    for (const one of adders) {
      expect(one, 'a place to add at is smaller than a finger').toBeGreaterThanOrEqual(24)
    }

    /* The controls of a field are one height, and the two marks of the arrows can be pressed by a finger. */
    const tall = await sheet.evaluate((dialog) => {
      const control = [...dialog.querySelectorAll<HTMLElement>('.field input')].filter((one) => one.checkVisibility()).map((one) => one.getBoundingClientRect().height)
      const arrows = [...dialog.querySelectorAll<HTMLElement>('.page-editor__arrow')].filter((one) => one.checkVisibility()).map((one) => one.getBoundingClientRect())

      return { control, arrows: arrows.map((one) => Math.min(one.width, one.height)), token: parseFloat(getComputedStyle(document.documentElement).fontSize) * 3 }
    })

    expect(tall.control.length).toBeGreaterThan(0)

    for (const one of tall.control) {
      expect(one, 'a box of the window is not the shared height').toBeCloseTo(tall.token, 0)
    }

    for (const one of tall.arrows) {
      expect(one, 'an arrow is smaller than 24px').toBeGreaterThanOrEqual(24 - SLACK)
    }

    await answer(sheet.getByRole('button', { name: /^Engleski/ }))
    await sheet.getByRole('button', { name: 'Predloži prevod' }).waitFor()
    await stands(sheet, 'the English of an article')
    await picture(page, `uredjivanje-engleski-${named}`)

    /* What a suggestion changes, row by row, and the button that says it was read. */
    await sheet.getByRole('button', { name: 'Predloži prevod' }).click()
    await sheet.getByText(/^Šta se menja u engleskom/).waitFor()
    await expect(sheet.locator('.page-findings__list li')).toHaveCount(6)
    await stands(sheet, 'the suggestion of a translation')

    /* The name of the button he is told to press stands in the sentence whole. */
    const lines = await sheet.locator('#page-proposal').evaluate((said) => {
      const words = document.createTreeWalker(said, NodeFilter.SHOW_TEXT)
      const range = document.createRange()

      for (let one = words.nextNode(); one !== null; one = words.nextNode()) {
        const from = one.textContent?.indexOf('Pregledano') ?? -1

        if (from >= 0) {
          range.setStart(one, from)
          range.setEnd(one, from + 'Pregledano'.length)

          return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size
        }
      }

      return 0
    })

    expect(lines, 'the name of the button is broken over two lines').toBe(1)
    await picture(page, `uredjivanje-predlog-${named}`)

    /* Read, and in the place of that button the way on to the next one that waits. */
    await sheet.getByRole('button', { name: 'Pregledano', exact: true }).click()
    await expect(sheet.getByRole('button', { name: /^Sledeće za pregled: / })).toBeFocused()
    await stands(sheet, 'an English that is read, with the next one offered')
    await picture(page, `uredjivanje-pregledano-${named}`)
  })

  test(`the windows over an article: where it goes, what is lost with it and what the text refers to, at ${label(at)}`, async ({ open }) => {
    const { page } = await begin(open, THE_PAGES)

    await openThe(page, /^Opšti pravilnik/)

    const sheet = sheetOf(page, /^Uređivanje/)

    /* The article another one refers to, so the question has a place to name. */
    if (narrow) {
      await sheet.getByRole('combobox', { name: 'Otvorena sekcija' }).selectOption('c58')
    } else {
      await answer(sheet.locator('.page-editor__one').filter({ hasText: '14. Nagrade' }).first())
      await answer(sheet.locator('.page-editor__one').filter({ hasText: /^58\. / }).first())
    }

    await sheet.getByRole('textbox', { name: 'Tekst člana' }).waitFor()

    await answer(sheet.getByRole('button', { name: 'Premesti u drugu sekciju' }))

    const moves = sheetOf(page, /^Premesti: Član 58\./)

    await moves.getByRole('combobox', { name: 'Sekcija' }).selectOption('s4')
    await expect(moves.getByText(/^Biće Član 14\./)).toBeVisible()
    await stands(moves, 'the window that moves an article')
    await areOfOneHeight(moves)
    await picture(page, `premestanje-${named}`)
    await answer(moves.getByRole('button', { name: 'Odustani' }))

    await answer(sheet.getByRole('button', { name: 'Obriši član' }))

    const deletes = sheetOf(page, /^Obriši: Član 58\./)

    await expect(deletes.getByText(/^Član 67\. /)).toBeVisible()
    await stands(deletes, 'the question before an article is deleted')
    await picture(page, `brisanje-${named}`)
    await answer(deletes.getByRole('button', { name: 'Odustani' }))

    await answer(sheet.getByRole('button', { name: 'Pozovi se na član' }))

    const refers = sheetOf(page, /^Pozovi se na/)

    await refers.waitFor()
    await stands(refers, 'the window that chooses what the text refers to')
    await areOfOneHeight(refers)

    /* The line for why a choice was not put in takes no room while there is nothing to say: between the list and what
       stands under it there is the one gap of the window (review of PR 1042). */
    const under = await refers.evaluate((sheet) => {
      const top = sheet.querySelector('.md-editor__other')?.getBoundingClientRect().top
      const list = sheet.querySelector('.md-editor__targets')?.getBoundingClientRect().bottom
      const body = sheet.querySelector('.md-editor__fields')

      return { between: Math.round((top ?? 0) - (list ?? 0)), gap: body === null ? 0 : Math.round(parseFloat(getComputedStyle(body).rowGap)) }
    })

    expect(under.gap).toBeGreaterThan(0)
    expect(under.between).toBe(under.gap)
    await picture(page, `pozivanje-${named}`)
    await answer(refers.getByRole('button', { name: 'Otkaži' }))

    /* An article added after it: the numbers said beside it, and what takes it back. */
    await answer(sheet.getByRole('button', { name: /^Dodaj član ovde, posle: Član 58\./ }))
    await expect(sheet.getByRole('textbox', { name: /Naslov člana$/ })).toBeFocused()
    await expect(sheet.locator('.page-moved')).toContainText('Dodat je Član 59.')
    await expect(sheet.getByRole('textbox', { name: /Naslov člana$/ })).toBeInViewport()

    /* At twice the text the two are taller than the screen, and the one with the focus is the one that is seen. */
    if (at.text === 100) {
      await expect(sheet.locator('.page-moved')).toBeInViewport()
    }

    await stands(sheet, 'an article that was added')
    await picture(page, `dodat-clan-${named}`)
  })

  test(`the look at a draft, what stops it and what is different, at ${label(at)}`, async ({ open }) => {
    const { page } = await begin(open, BEHIND)

    await openThe(page, /^Opšti pravilnik/)
    await answer(page.getByRole('button', { name: 'Pregledaj i objavi' }))

    const sheet = sheetOf(page, /^Pregled i razlike/)

    await sheet.locator('.page-diff__added, .page-diff__removed').first().waitFor()
    await stands(sheet, 'the look at a draft')
    await picture(page, `pregled-${named}`)

    /* Unfolded, a section grows above its button: the button stays where it was, with the focus, and nothing runs out. */
    const button = sheet.getByRole('button', { name: /^Prikaži (ceo tekst|samo izmene): / }).first()
    const itStands = async () => {
      await page.waitForFunction(() => document.getAnimations().length === 0)

      return button.evaluate((one) => ({ top: one.getBoundingClientRect().top, scrolled: one.closest('.prompt')?.scrollTop ?? 0 }))
    }

    await button.evaluate((one) => {
      const window = one.closest('.prompt')

      window?.scrollBy(0, one.getBoundingClientRect().top - 300)
    })
    await button.focus()

    const folded = await itStands()

    await page.keyboard.press('Enter')
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await expect(button).toBeFocused()

    const unfolded = await itStands()

    expect(unfolded.scrolled - folded.scrolled, 'the section did not grow, so nothing is measured').toBeGreaterThan(200)
    expect(Math.abs(unfolded.top - folded.top), 'the button went from where it was pressed').toBeLessThan(2)
    await stands(sheet, 'the look at a draft with a section unfolded')
    await picture(page, `pregled-cela-${named}`)
    await page.keyboard.press('Enter')
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(Math.abs((await itStands()).top - folded.top), 'the button went away when the section was folded').toBeLessThan(2)

    /* Which references say another number now: three columns, and one under the other where they have no room. */
    await answer(sheet.getByRole('region', { name: 'Brojevi' }).getByRole('button', { name: 'Prikaži ih' }))
    await expect(sheet.getByRole('region', { name: 'Brojevi' }).locator('tbody tr')).toHaveCount(1)
    await stands(sheet, 'the numbers that moved')
    expect(
      await apart(sheet, '.page-numbers .page-findings__title', '.page-numbers__table tbody th'),
      'the table of the numbers does not begin where its title does',
    ).toBeLessThanOrEqual(SLACK)
    await picture(page, `pregled-brojevi-${named}`)
    await answer(sheet.getByRole('button', { name: 'Kako će izgledati' }))
    await stands(sheet, 'the page as it will be read')
    await picture(page, `pregled-strana-${named}`)
  })

  test(`the window of publishing, with everything that is missing said, at ${label(at)}`, async ({ open, theDay }) => {
    const next = Number(theDay.slice(0, 4)) + 1
    const { page } = await begin(open, offering(`${String(next)}-01-01`))

    await openThe(page, /^Opšti pravilnik/)
    await answer(page.getByRole('button', { name: 'Pregledaj i objavi' }))
    await answer(page.getByRole('button', { name: 'Dalje: objava' }))

    const sheet = sheetOf(page, /^Objavi Verziju/)

    /* The day the server offers stands in the box before anything is chosen. */
    await expect(sheet.getByRole('textbox', { name: 'Važi od' })).toHaveValue(`01/01/${String(next)}`)
    await stands(sheet, 'the window of publishing')
    await picture(page, `objava-${named}`)
    await sheet.getByRole('textbox', { name: 'Važi od' }).fill('')
    await answer(sheet.getByRole('button', { name: 'Objavi' }))
    await expect(sheet.getByText('Izaberi datum.')).toBeVisible()
    await expect(sheet.getByText('Označi da su izmene pročitane.')).toBeVisible()
    await stands(sheet, 'the window of publishing with its mistakes')
    await picture(page, `objava-greske-${named}`)

    const marks = await sheet.evaluate((dialog) =>
      [...dialog.querySelectorAll('input[type=radio], input[type=checkbox]')].map((one) => {
        const { width, height } = one.getBoundingClientRect()

        return [width, height]
      }),
    )

    expect(marks).toHaveLength(3)

    for (const [width, height] of marks) {
      expect(Math.abs(Number(width) - Number(height)), 'a mark is not square').toBeLessThanOrEqual(SLACK)
      expect(Number(height), 'a mark is as tall as a box').toBeLessThan(at.text * 0.3)
    }
  })

  test(`the window of publishing into the season that runs, at ${label(at)}`, async ({ open }) => {
    const { page } = await begin(open, IN_SEASON)

    await openThe(page, /^Opšti pravilnik/)
    await answer(page.getByRole('button', { name: 'Pregledaj i objavi' }))
    await answer(page.getByRole('button', { name: 'Dalje: objava' }))

    const sheet = sheetOf(page, /^Objavi Verziju/)

    await sheet.getByRole('radio', { name: 'Važi odmah' }).check()
    await expect(sheet.getByText(/^Pravilnik se menja dok traje sezona/)).toBeVisible()
    await stands(sheet, 'the window of publishing into the season')
    await picture(page, `objava-odmah-u-sezoni-${named}`)
  })

  test(`the versions of a page, one of them and two compared, at ${label(at)}`, async ({ open }) => {
    const { page } = await begin(open, THE_PAGES)

    await openThe(page, /^Verzije: Opšti/)

    const sheet = sheetOf(page, /^Verzije/)

    await sheet.getByRole('button', { name: 'Povuci Verziju 5' }).waitFor()
    await stands(sheet, 'the versions')
    await picture(page, `verzije-${named}`)

    await answer(sheet.getByRole('button', { name: 'Pogledaj Verziju 2' }))
    await sheetOf(page, /^Verzija 2/).locator('h3').first().waitFor()
    await stands(sheetOf(page, /^Verzija 2/), 'one version')
    await picture(page, `verzija-${named}`)
    await answer(sheetOf(page, /^Verzija 2/).getByRole('button', { name: 'Nazad' }))

    await answer(sheet.getByRole('button', { name: 'Vrati Verziju 2' }))
    await stands(sheetOf(page, /^Vrati Verziju 2/), 'the question of a restored version')
    await picture(page, `vracanje-${named}`)
  })

  test(`what a visitor sees of the versions of the rulebook, at ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, '/sr/pravilnik', '.page-foot', CHANGED_PAGES)

    expect(probe.sideways, 'the rulebook scrolls sideways').toBe(0)
    await picture(page, `javna-najava-${named}`)
    await page.locator('.page-foot').scrollIntoViewIfNeeded()
    await picture(page, `javna-dno-${named}`)

    const list = await open({ ...at, height: 300 }, '/sr/ranije-verzije/pravilnik', 'main li a', CHANGED_PAGES)

    expect(list.probe.sideways, 'the list of the versions scrolls sideways').toBe(0)
    await picture(list.page, `javna-spisak-${named}`)

    const one = await open(at, '/sr/ranije-verzije/pravilnik/2', 'main h2', CHANGED_PAGES)

    expect(one.probe.sideways, 'an earlier version scrolls sideways').toBe(0)
    await picture(one.page, `javna-verzija-${named}`)
  })
}

test('the findings of a draft stand in its window on a telephone at twice the text', async ({ open }) => {
  const { page } = await open({ width: 360, text: 200, height: 740 }, '/sr/administracija/strane', READY, WITH_FINDINGS)

  await openThe(page, /^Opšti pravilnik/)
  await answer(page.getByRole('button', { name: 'Pregledaj i objavi' }))

  const sheet = sheetOf(page, /^Pregled i razlike/)

  await sheet.getByText('i još 8').waitFor()
  await stands(sheet, 'the findings')
})

/**
 * TYPING IN THE RULEBOOK, NINETEEN SECTIONS AND SIXTY-EIGHT ARTICLES OF IT, ON A SLOW MACHINE („kucanje bez kašnjenja”, the coordinator, 23.12.2026,
 * reasoning and not an owner's number). The processor is slowed four times, and what is read is the browser's own time from
 * the key to the picture that shows it (Event Timing). Under 200 ms is what the web calls good (INP). Nine in ten, and not the
 * slowest: a slow window is slow at every key (56 to 64 ms on 23.12.2026), and one pause of a machine busy with other
 * measurements (208 ms, once) says nothing about it.
 */
test('a key typed in the eighty-seven boxes of the rulebook is drawn at once on a slow machine', async ({ open }) => {
  const { page } = await open({ width: 360, text: 100, height: 740 }, '/sr/administracija/strane', READY, THE_PAGES)

  await openThe(page, /^Opšti pravilnik/)
  await page.getByRole('combobox', { name: 'Otvorena sekcija' }).selectOption(AN_ARTICLE)

  const text = page.getByRole('textbox', { name: 'Tekst člana' })

  await text.waitFor()

  const devtools = await page.context().newCDPSession(page)

  await devtools.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.evaluate(() => {
    const seen: number[] = []

    /* The threshold is newer than the types of this package know, so the options are named before they are handed over. */
    const looking = { type: 'event', durationThreshold: 16, buffered: false }

    Object.assign(window, { seen })
    new PerformanceObserver((list) => {
      for (const one of list.getEntries()) {
        if (one.name === 'keydown' || one.name === 'keypress' || one.name === 'beforeinput') {
          seen.push(one.duration)
        }
      }
    }).observe(looking)
  })

  for (const box of [text, page.getByRole('textbox', { name: /Naslov člana$/ })]) {
    await box.click()
    await page.keyboard.type('Rečenica koja se kuca.', { delay: 60 })
  }

  await page.waitForTimeout(300)

  const seen: number[] = await page.evaluate(() => Reflect.get(window, 'seen'))

  expect(seen.length, 'no key was timed, so nothing was measured').toBeGreaterThan(20)

  const nineInTen = seen.sort((one, other) => one - other)[Math.floor(seen.length * 0.9)]

  test.info().annotations.push({ type: 'nine keys in ten', description: `${String(nineInTen)} ms of ${String(seen.length)} timed` })
  expect(nineInTen, `nine in ten of ${String(seen.length)} events of a key`).toBeLessThan(200)
})
