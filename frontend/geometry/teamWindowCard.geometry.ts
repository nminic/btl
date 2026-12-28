import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import { answer, label, notMeasured, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE CARD IN THE WINDOW OF A TEAM'S PROPOSAL OR CHANGE STAYS INSIDE THE SHEET AFTER „ISPRAVI”, ON A TELEPHONE, A TABLET AND A
 * DESKTOP (review of PR 946, round 2, V2: „Na 360 px kartica u prozoru „Predlog tima” izlazi 36 px van lista čim se otvori
 * „Ispravi””).
 *
 * <p>Measured in Chrome over the built bundle, because the sideways scroll the page reports is zero here: the sheet clips what
 * leaves it, so a card 36px wider than the sheet is cut off on the right and `scrollWidth` says nothing. What is asked is where
 * every element of the card stands against the sheet that holds it, and the card itself against it. Relations, never pixels.
 */

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

function everyAnswer(dir = MOCK, prefix = ''): Record<string, unknown> {
  return Object.fromEntries(
    readdirSync(dir, { withFileTypes: true }).flatMap((entry): [string, unknown][] => {
      const at = join(dir, entry.name)

      if (entry.isDirectory()) {
        return Object.entries(everyAnswer(at, `${prefix}${entry.name}/`))
      }

      return entry.name.endsWith('.json')
        ? [[`/api/${prefix}${entry.name.slice(0, -'.json'.length)}`, JSON.parse(readFileSync(at, 'utf-8'))]]
        : []
    }),
  )
}

const ALL = everyAnswer()
const QUEUE: Record<string, unknown>[] = JSON.parse(readFileSync(join(MOCK, 'verification.json'), 'utf-8'))
const TEMPLATE = QUEUE.find((one) => one.queue === 'teams') ?? {}

/* A proposal and a change, each with a name of the length of a real one. */
const ITEMS = [
  { ...TEMPLATE, id: '901', date: '2026-12-17', kind: '', subjectId: '', subject: 'Fruškogorski vukovi', city: 'Sremski Karlovci' },
  { ...TEMPLATE, id: '902', date: '2026-12-18', kind: 'teamEdit', subjectId: '3', subject: 'Vardarski krug', city: 'Skoplje', country: 'MK' },
]

const ANSWERS: Answers = {
  ...ALL,
  '/api/verification': [...QUEUE.filter((one) => one.queue !== 'teams'), ...ITEMS],
  '/api/frozen-seasons': [],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
}

const AT: At[] = [
  { width: 360, text: 100 },
  { width: 768, text: 100 },
  { width: 1280, text: 100, height: 500 },
]

const WINDOWS = [
  { opener: /^Odobri predlog/, title: /^Predlog tima:/ },
  { opener: /^Odobri izmenu/, title: /^Izmena tima/ },
] as const

for (const at of AT) {
  for (const one of WINDOWS) {
    test(`every element of the card stays inside its sheet after „Ispravi”, ${String(one.title)}, ${label(at)}`, async ({ open }) => {
      const { page } = await open(at, '/sr/administracija/timovi?prikaz=akcija', 'table', ANSWERS)

      await page.getByRole('button', { name: one.opener }).first().click()

      const sheet = page.getByRole('dialog', { name: one.title })

      await sheet.waitFor()
      await answer(sheet.getByRole('button', { name: 'Ispravi', exact: true }))
      await sheet.getByRole('textbox').first().waitFor()
      await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)))

      const seen = await sheet.evaluate((dialog) => {
        const box = dialog.getBoundingClientRect()
        const card = dialog.querySelector('.pending__item')
        const parts = card === null ? [] : [card, ...card.querySelectorAll('*')]

        return {
          found: card !== null,
          left: box.left,
          right: box.right,
          parts: parts.map((part) => {
            const drawn = part.getBoundingClientRect()

            return { what: `${part.tagName.toLowerCase()}.${part.className} ${(part.textContent ?? '').slice(0, 24)}`, left: drawn.left, right: drawn.right, wide: drawn.width > 0 }
          }),
        }
      })

      if (!seen.found || seen.parts.length < 10) {
        throw notMeasured('the card of the window was not drawn')
      }

      for (const part of seen.parts.filter((each) => each.wide)) {
        expect(part.left, `${part.what} starts left of the sheet`).toBeGreaterThanOrEqual(seen.left - 0.5)
        expect(part.right, `${part.what} ends right of the sheet`).toBeLessThanOrEqual(seen.right + 0.5)
      }
    })
  }
}

/* AND WITH THE TEXT AT 200 % ON A TELEPHONE, with a name whose words are longer than what the card leaves a line: the
   card, its buttons and the fields of an open correction stay inside the sheet. „Sada” and „Traži” stand in a box of their
   own which scrolls, and are not part of the card. */
const LONG = 'Sremskokarlovački planinarsko-trkački klub Fruškogorskihvukova'
const NAMED: Answers = { ...ANSWERS, '/api/verification': ITEMS.map((one) => ({ ...one, subject: LONG })) }

for (const one of WINDOWS) {
  test(`a long name leaves the card inside its sheet, ${String(one.title)}, at 360px, text 200%`, async ({ open }) => {
    const { page } = await open({ width: 360, text: 200, height: 740 }, '/sr/administracija/timovi?prikaz=akcija', 'table', NAMED)

    await page.getByRole('button', { name: one.opener }).first().click()

    const sheet = page.getByRole('dialog', { name: one.title })

    await sheet.waitFor()

    for (const state of ['closed', 'with a correction open']) {
      if (state !== 'closed') {
        await answer(sheet.getByRole('button', { name: 'Ispravi', exact: true }))
        await sheet.getByRole('textbox').first().waitFor()
      }

      const seen = await sheet.evaluate((dialog) => {
        const right = dialog.getBoundingClientRect().right
        const card = dialog.querySelector('.pending__item')
        const parts = card === null ? [] : [card, ...card.querySelectorAll('*')].filter((part) => part.getBoundingClientRect().width > 0)

        return {
          asked: parts.length,
          sideways: dialog.scrollWidth - dialog.clientWidth,
          past: parts
            .filter((part) => part.getBoundingClientRect().right > right + 0.5)
            .map((part) => `${part.tagName.toLowerCase()}.${String(part.getAttribute('class'))}`),
        }
      })

      if (seen.asked < 10) {
        throw notMeasured('the card of the window was not drawn')
      }

      expect(seen.past, `something of the card reaches past the sheet, ${state}`).toEqual([])
      expect(seen.sideways, `the sheet scrolls sideways, ${state}`).toBeLessThanOrEqual(0)
    }
  })
}

/* A PROPOSAL SOMEBODY ELSE DECIDED IS NAMED IN THE BUBBLE OF THE NEXT WINDOW (owner, 28.12.2026): with the longest name the
   form takes and the text at 200 % the bubble is whole on the screen of a telephone, and „Zatvori” stands above it. */
const LONGEST = LONG.slice(0, 60)

for (const height of [640, 740]) {
  test(`the bubble that names a decided proposal is whole and over nothing, 360x${String(height)} at 200%`, async ({ open }) => {
    let waiting = [
      { ...TEMPLATE, id: '901', date: '2026-12-17', kind: '', subjectId: '', subject: LONGEST },
      { ...TEMPLATE, id: '903', date: '2026-12-18', kind: '', subjectId: '', subject: 'Dunavski galebovi' },
    ]
    const { page } = await open({ width: 360, text: 200, height }, '/sr/administracija/timovi?prikaz=akcija', 'table', { ...ANSWERS, '/api/verification': waiting })

    await page.route((url) => url.pathname === '/api/verification', (route) => route.fulfill({ json: waiting }))
    await page.route('**/api/verification/*/decision', (route) => {
      waiting = waiting.slice(1)

      return route.fulfill({ status: 409, json: { reason: 'O stavci je već odlučeno.' } })
    })
    await page.getByRole('button', { name: /^Odobri predlog/ }).first().click()

    const first = page.getByRole('dialog', { name: `Predlog tima: ${LONGEST}` })

    await answer(first.getByRole('button', { name: 'Odobri', exact: true }))

    const next = page.getByRole('dialog', { name: 'Predlog tima: Dunavski galebovi' })
    const bubble = next.locator('.toast__bubble')

    await expect(bubble).toHaveText(`O predlogu "${LONGEST}" je već odlučeno.`)
    await page.locator('.prompt').evaluate((one) => one.scrollTo(0, one.scrollHeight))

    const foot = await next.getByRole('button', { name: 'Zatvori' }).last().evaluate((one) => one.getBoundingClientRect().bottom)
    const box = await bubble.evaluate((one) => {
      const drawn = one.getBoundingClientRect()

      return { top: drawn.top, bottom: drawn.bottom, left: drawn.left, right: drawn.right, cut: one.scrollWidth > one.clientWidth + 1 }
    })

    expect(box.top).toBeGreaterThanOrEqual(foot)
    expect(box.top).toBeGreaterThanOrEqual(0)
    expect(box.bottom).toBeLessThanOrEqual(height)
    expect(box.left).toBeGreaterThanOrEqual(0)
    expect(box.right).toBeLessThanOrEqual(360)
    expect(box.cut).toBe(false)
  })
}
