import { expect } from '@playwright/test'
import { SLACK, label, notMeasured, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THAT „BTL U GOOGLE KALENDARU" FITS A TELEPHONE IN EVERY STATE, ASKED OF CHROME (PDL, 26.12.2026, „BTL kalendar na
 * članovom Google nalogu"; the owner adds it from his telephone, „napravio sam sa mobilnog, zelim tu da sve zavrsim";
 * the UI standard of the repository, `CLAUDE.md`).
 *
 * <ol>
 * <li>On every width, in both languages and at 200% text, nothing on the page holds more than its own width and the page
 * does not move sideways.
 * <li>On a telephone at the reader's own text the button that adds the calendar is on the first screen, as wide as the
 * page.
 * </ol>
 */
const MEMBER = {
  memberNumber: '000001',
  country: 'RS',
  firstSeason: 2014,
  membershipBasis: 'payment',
  active: true,
  referralCode: '7f07b38ff7ee7543',
  referredCount: 4,
  firstName: 'Vladan',
  lastName: 'Đurišić',
  gender: 'M',
  city: 'Beograd',
  ageBand: '40-54',
  beginner: false,
  categorySeason: 2027,
  categories: [{ season: 2027, ageBand: '40-54', beginner: false }],
  bio: '',
  profileHidden: false,
  birthdayShown: 'none',
  address: 'Bulevar Pupina 10',
  phone: '+381 60 123 456',
  shirtSize: 'L',
}

const answering = (state: string, lastWritten: string | null = null): Answers => ({
  '/api/me': { role: 'competitor', account: 1, member: MEMBER, mailLanguage: 'sr' },
  '/api/me/google-calendar': { available: true, state, what: 'all', lastWritten },
})

const STATES = {
  none: answering('none'),
  connecting: answering('connecting'),
  on: answering('on', '2026-12-26T14:05:00Z'),
  broken: answering('broken', '2026-12-26T14:05:00Z'),
}

const WIDTHS: At[] = [
  { width: 360, text: 100 },
  { width: 360, text: 200 },
  { width: 768, text: 100 },
  { width: 1280, text: 100, height: 500 },
]

for (const language of ['sr', 'en']) {
  for (const [state, answers] of Object.entries(STATES)) {
    for (const at of WIDTHS) {
      test(`the Google calendar, ${state}, ${language}, ${label(at)}`, async ({ open }) => {
        const { page, probe } = await open(at, `/${language}/google-kalendar`, '.google__what', answers)

        expect(probe.widened, 'the page was widened by something running off its right edge').toBe(0)
        expect(probe.sideways, 'the page scrolls sideways').toBe(0)
        expect(
          await page.evaluate(() =>
            [...document.querySelectorAll('main .member *:not(.visually-hidden)')]
              .filter((one) => getComputedStyle(one).display !== 'inline' && one.scrollWidth > one.clientWidth + 1)
              .map((one) => `${one.tagName} ${one.className}`),
          ),
          'nothing holds more than its own width',
        ).toEqual([])

        if (at.width === 360 && at.text === 100 && state === 'none') {
          const button = await page.locator('.google__add').boundingBox()
          const choices = await page.locator('.google__what').boundingBox()
          const height = await page.evaluate(() => window.innerHeight)

          if (button === null || choices === null) {
            throw notMeasured('the page did not draw the button or the choices')
          }

          expect(button.y + button.height, 'the button stands on the first screen').toBeLessThanOrEqual(height)
          expect(Math.abs(button.width - choices.width), 'as wide as the page').toBeLessThanOrEqual(SLACK)
        }
      })
    }
  }
}
