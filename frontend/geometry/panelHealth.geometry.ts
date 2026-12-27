import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import { SLACK, label, test } from './support/harness.ts'
import type { At } from './support/harness.ts'

/**
 * THE HEALTH OF THE SYSTEM ON THE PANEL OF THE ADMINISTRATION (PDL P21, 27.12.2026), at its worst: every line in trouble and the
 * errors open, one of them in a place as long as the table takes (V149, 200 characters without one space to break at).
 *
 * Nothing of it stands out of its card and the page does not scroll sideways, at 360, 768 and 1280 and at 200% text at 360.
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

const AT_ITS_WORST = {
  errors: {
    lastDay: 7,
    last: '2026-12-27T10:42:00Z',
    kinds: [
      { at: '2026-12-27T10:42:00Z', place: 'PaymentApi.record', kind: 'PSQLException', times: 6 },
      { at: '2026-12-27T02:15:00Z', place: 'o'.repeat(200), kind: 'K'.repeat(100), times: 1 },
    ],
  },
  builtAt: '2026-12-27T15:05:00Z',
  copy: { state: 'failed', run: '2026-12-27T03:00:08Z', good: '2026-12-26T03:00:08Z', bytes: 33_817_217 },
  proof: { state: 'old', run: '2026-11-02T04:00:13Z', good: '2026-11-02T04:00:13Z', bytes: 33_817_217 },
  disk: { state: 'low', free: 3_400_000_000, total: 39_964_635_136 },
  calendars: { offered: true, linked: 12, failing: 2, broken: 1, lastWritten: '2026-12-27T16:16:52Z' },
}

const ANSWERS = {
  ...everyAnswer(),
  '/api/me': { role: 'superadmin', account: 11, mailLanguage: 'sr' },
  '/api/panel/health': AT_ITS_WORST,
}

const WIDTHS: At[] = [
  { width: 360, text: 100 },
  { width: 360, text: 200 },
  { width: 768, text: 100 },
  { width: 1280, text: 100 },
]

for (const at of WIDTHS) {
  test(`the health of the system stays inside its card at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija', '.health', ANSWERS)
    await page.locator('.health summary').click()
    await expect(page.locator('.health__errors li')).toHaveCount(2)

    const out = await page.evaluate(() => {
      const card = document.querySelector('.health')?.parentElement?.closest('section')?.getBoundingClientRect()
      const lines = [...document.querySelectorAll('.health *')].map((one) => one.getBoundingClientRect())

      return {
        measured: lines.length,
        past: card === undefined ? NaN : Math.max(...lines.map((one) => one.right - card.right)),
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        wide: [...document.querySelectorAll('body *')]
          .filter((one) => one.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5)
          .map((one) => `${one.tagName}.${one.getAttribute('class') ?? ''}`)
          .slice(0, 12),
      }
    })

    expect(out.measured).toBeGreaterThan(20)
    expect(out.past).toBeLessThanOrEqual(SLACK)
    expect(out.sideways, out.wide.join(', ')).toBe(0)
  })
}
