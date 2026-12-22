import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'

/**
 * THE CARDS OF A RACING PROFILE, IN THE WINDOW THEY ARE DECIDED IN: „Moderacija profila” over the table „Takmičari”
 * (phase 5d, owner, 22.12.2026), which is where the queue „Trkački profil” went. The window shows the cards of one
 * competitor, so a guard that measures cards gives them all to the member below.
 */

/** The number of Jovana Radić in the sample of the roster, whose biography waits there. */
export const WHOSE_CARDS = '000019'

/** The screen the window is opened from. */
export const THE_ROSTER = '/sr/administracija/takmicari?prikaz=akcija'

/** What is drawn once the screen is ready for `openTheModeration`. */
export const THE_ROSTER_IS_READY = '.roster table tbody tr'

/** The roster of the sample, as the server answers it. */
export const ROSTER: unknown = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../src/test/mock/roster.json', import.meta.url)), 'utf-8'),
)

/** The window of moderation over her row, opened the way it is opened. */
export async function openTheModeration(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Odobri biografiju' }).filter({ visible: true }).first().click()
  await page.getByRole('dialog', { name: 'Moderacija profila: Jovana Radić' }).locator('.pending__item').first().waitFor()
}
