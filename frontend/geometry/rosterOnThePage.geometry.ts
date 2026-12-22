import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'
import { label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE PAGE OF A COMPETITOR, PHASE 5c, ASKED OF CHROME (owner, 21.12.2026, N5): „Članstvo i preporuke” and „Pisma i nalog”
 * under the head, „Obriši profil” at the foot, for a member with a number and for somebody without one, at 1280, 768 and
 * 360 on both languages. Every block and the deletion stand inside the screen, the page never scrolls sideways, and the
 * three stand in the owner's order. A picture of every page is kept beside the report (`BTL_ROSTER_PICTURES`).
 */

test.use({ theDay: '2026-12-19' })

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

const PICTURES = process.env.BTL_ROSTER_PICTURES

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

const SERVED: { seasonOnSale: number; competitors: Record<string, unknown>[] } = JSON.parse(
  readFileSync(join(MOCK, 'roster.json'), 'utf-8'),
)

/** The data the form reads, the longest town and address a post office prints. */
const DATA = {
  memberNumber: '000001',
  firstName: 'Vladan',
  lastName: 'Đurišić',
  fatherName: 'Petar',
  gender: 'M',
  birthDate: '1980-04-02',
  idNumber: 'AB12345',
  email: 'vladan.djurisic.sa.dugom.adresom@primer.rs',
  emailConfirmed: true,
  viberCommunity: false,
  address: 'Bulevar oslobođenja 1',
  phone: '060111222',
  placeId: null,
  city: 'Beograd',
  country: 'RS',
  shirtSize: 'L',
}

/* Petar Lazić of the sample stands in as 000001, a member the public sample carries, with a reset sent once; Sara
   Nikolić is somebody without a number with a reminder that is due. */
const SAMPLE: Answers = {
  ...everyAnswer(),
  '/api/frozen-seasons': [],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
  '/api/members/000001/data': DATA,
  '/api/members/unnumbered/110/data': { ...DATA, memberNumber: '', firstName: 'Sara', lastName: 'Nikolić' },
  '/api/roster': {
    seasonOnSale: SERVED.seasonOnSale,
    competitors: SERVED.competitors.map((one) =>
      one.competitorId === 105
        ? {
            ...one,
            memberNumber: '000001',
            firstName: 'Vladan',
            lastName: 'Đurišić',
            lastSent: { newPassword: { id: 3, at: '2026-12-03T13:20:00Z' } },
          }
        : one,
    ),
  },
}

const WIDTHS: { at: At; name: string }[] = [
  { at: { width: 1280, text: 100, height: 800 }, name: '1280' },
  { at: { width: 768, text: 100, height: 1024 }, name: '768' },
  { at: { width: 360, text: 100, height: 780 }, name: '360' },
]

const PAGES = [
  { path: '/sr/takmicar/000001/podaci', deletion: 'Obriši profil', name: 'clan', language: 'sr' },
  { path: '/en/takmicar/000001/podaci', deletion: 'Delete profile', name: 'clan', language: 'en' },
  { path: '/sr/administracija/podaci-clana/110', deletion: 'Obriši prijavu', name: 'bez-broja', language: 'sr' },
  { path: '/en/administracija/podaci-clana/110', deletion: 'Delete registration', name: 'bez-broja', language: 'en' },
] as const

/** The box stands inside the screen. */
async function inside(page: Page, what: string, box: { x: number; width: number } | null) {
  const width = await page.evaluate(() => document.documentElement.clientWidth)

  expect(box, `${what} has no box`).not.toBeNull()
  expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= width + 0.5, `${what} stands outside the screen`).toBe(true)
}

for (const { at, name } of WIDTHS) {
  for (const { path, deletion, name: who, language } of PAGES) {
    test(`the blocks and the deletion of the page stand inside the screen, ${who}, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page, probe } = await open(at, path, '.roster-page', SAMPLE)
      const blocks = page.locator('section.roster-page')
      const button = page.getByRole('button', { name: deletion, exact: true })

      await expect(blocks).toHaveCount(2)
      await expect(button).toBeVisible()
      await page.mouse.move(1, 1)
      expect(probe.sideways, 'the page scrolls sideways').toBe(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)

      for (const index of [0, 1]) {
        await inside(page, `block ${String(index + 1)}`, await blocks.nth(index).boundingBox())
      }

      await inside(page, 'the deletion', await button.boundingBox())

      /* THE ORDER THE OWNER CHOSE, measured on the screen: the second block under the first, and the deletion under both. */
      const first = await blocks.nth(0).boundingBox()
      const second = await blocks.nth(1).boundingBox()
      const foot = await button.boundingBox()

      expect((second?.y ?? 0) >= (first?.y ?? 0) + (first?.height ?? 0) - 0.5, 'the letters stand under the membership').toBe(true)
      expect((foot?.y ?? 0) >= (second?.y ?? 0) + (second?.height ?? 0) - 0.5, 'the deletion stands under the blocks').toBe(true)

      if (PICTURES !== undefined) {
        mkdirSync(PICTURES, { recursive: true })
        await page.screenshot({ path: join(PICTURES, `stranica-${who}-${language}-${name}.png`), fullPage: true })
      }
    })
  }
}
