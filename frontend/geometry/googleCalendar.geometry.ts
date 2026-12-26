import { expect } from '@playwright/test'
import { label, notMeasured, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THAT THE BOX „GOOGLE KALENDAR" OF THE SETTINGS FITS A TELEPHONE IN EVERY STATE, ASKED OF CHROME (PDL, 26.12.2026, „BTL kalendar na
 * članovom Google nalogu"; the owner adds it from his telephone, „napravio sam sa mobilnog, zelim tu da sve zavrsim";
 * the UI standard of the repository, `CLAUDE.md`).
 *
 * <ol>
 * <li>On every width, in both languages and at 200% text, nothing on the page holds more than its own width and the page
 * does not move sideways.
 * <li>Whoever comes back from Google, or from the calendar of the portal, sees the head of the box and what he is told
 * without scrolling, also when the boxes above it arrive after it.
 * <li>Each of the two choices is a circle of the size of every other mark, with 24 pixels to press (WCAG 2.5.8).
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

/** His row of the list the privacy is drawn off. */
const ROW = {
  ...MEMBER,
  category: { season: 2027, ageBand: '40-54', beginner: false },
  teamId: null,
  teamSince: null,
  birthday: null,
  photo: null,
  crop: null,
}

const answering = (state: string, lastWritten: string | null = null): Answers => ({
  '/api/me': { role: 'competitor', account: 1, member: MEMBER, mailLanguage: 'sr' },
  '/api/me/google-calendar': { available: true, state, what: 'all', lastWritten },
  '/api/competitors': [ROW],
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
        const { page, probe } = await open(at, `/${language}/podesavanja`, '.google__what', answers)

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

        const marks = await page.locator('.google__what .field__confirm').evaluateAll((all) =>
          all.map((one) => {
            const mark = one.querySelector('input')?.getBoundingClientRect()
            const words = one.querySelector('label')?.getBoundingClientRect()

            return mark === undefined || words === undefined
              ? null
              : {
                  size: [Math.round(mark.width), Math.round(mark.height)],
                  middle: mark.top + mark.height / 2,
                  words: words.height,
                }
          }),
        )
        const [all, mine] = marks

        if (marks.length !== 2 || !all || !mine) {
          throw notMeasured('the page did not draw the two choices')
        }

        /* The circle is the 18 of every mark of the portal (owner, 02.10.2026), so what is held to the 24 of WCAG 2.5.8 is
           what a finger has: the words beside it, which press the same thing, and the room between the two circles. */
        const mark = (18 * at.text) / 100

        expect([all.size, mine.size], 'each circle is a square of the size of every other mark').toEqual([
          [mark, mark],
          [mark, mark],
        ])
        expect(Math.min(all.words, mine.words), 'the words that press it are 24 tall').toBeGreaterThanOrEqual(24)
        expect(mine.middle - all.middle, 'the circles are 24 apart').toBeGreaterThanOrEqual(24)

      })
    }
  }
}

for (const at of WIDTHS) {
  for (const [by, to] of [
    ['?google=failed', '.google__said'],
    ['#google-kalendar', '#google-kalendar h2'],
  ] as const) {
    test(`whoever is brought by ${by} sees the box, ${label(at)}`, async ({ open }) => {
      const { page } = await open(at, `/sr/podesavanja${by}`, '.google__what', STATES.none)

      await page.locator('section[aria-labelledby="settings-privacy"]').waitFor({ state: 'visible' })
      await expect
        .poll(() =>
          page.locator(to).evaluate((one) => {
            const { top, bottom, height } = one.getBoundingClientRect()

            return height > 0 && top >= 0 && bottom <= window.innerHeight
          }),
        )
        .toBe(true)
      expect(await page.evaluate(() => document.activeElement?.id)).toBe('google-kalendar')
      expect(new URL(page.url()).search, 'the address keeps no trace').toBe('')
    })
  }
}
