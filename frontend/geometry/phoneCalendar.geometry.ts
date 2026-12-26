import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SLACK, label, notMeasured, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'
import { PHONE_CALENDAR_ON } from '../src/app/phoneCalendarSwitch.ts'

/**
 * WHERE THE PANELS OF „KALENDAR U TELEFONU" STAND, ASKED OF CHROME, and that the secret address, which is one word of
 * over a hundred letters, breaks inside its own box instead of pushing the page sideways (PDL, 25.12.2026, „kalendar u
 * telefonu"; the drawing `kalendar-telefon-v1.html`; the UI standard of the repository, `CLAUDE.md`).
 *
 * <ol>
 * <li>From `51.25em` what goes in stands over the address, and the way to add the calendar stands beside both; under
 * that width the three stand one under the other, the way to add it before the address.
 * <li>On every device, in both languages, no box that holds the address runs past the panel it stands in, and the page
 * does not move sideways.
 * </ol>
 *
 * <p>The address is as long as the longest one the server makes and has no place to break at: a run of one letter is what
 * a browser breaks worst. Relations and never pixels, for the reason `settings.geometry.ts` gives.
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

const ANSWERS: Answers = {
  '/api/me': { role: 'competitor', account: 1, member: MEMBER, mailLanguage: 'sr' },
  '/api/me/calendar': {
    active: true,
    contents: 'mine',
    address: `https://www.balkanskatrkackaliga.com/api/my-calendar/${'W'.repeat(96)}.ics`,
    canMakeAnAddress: true,
  },
}

const CONTENTS = 'section[aria-labelledby="phone-contents"]'
const HOW = 'section[aria-labelledby="phone-how"]'
const ADDRESS = 'section[aria-labelledby="phone-address"]'

const WIDTHS: (At & { columns: 1 | 2 })[] = [
  { width: 360, text: 100, columns: 1 },
  { width: 360, text: 200, columns: 1 },
  { width: 768, text: 100, columns: 1 },
  { width: 819, text: 100, columns: 1 },
  { width: 820, text: 100, columns: 2 },
  { width: 1280, text: 100, height: 500, columns: 2 },
  { width: 1280, text: 200, height: 500, columns: 1 },
]

const LANGUAGES = {
  sr: ['iPhone', 'Android', 'Računar'],
  en: ['iPhone', 'Android', 'Computer'],
}

/* The page cannot be opened while it is taken off the portal (`src/app/phoneCalendarSwitch.ts`), so nothing here is
 * measured then; the cases are kept and run again the day it is back. */
test.skip(!PHONE_CALENDAR_ON, 'the calendar in the telephone is taken off the portal')

const boxOf = async (page: Page, panel: string) => {
  const box = await page.locator(panel).boundingBox()

  if (box === null) {
    throw notMeasured(`the page did not draw ${panel}`)
  }

  return { left: box.x, right: box.x + box.width, top: box.y, bottom: box.y + box.height }
}

for (const [language, devices] of Object.entries(LANGUAGES)) {
  for (const { columns, ...at } of WIDTHS) {
    test(`the calendar on a telephone, ${language}, ${label(at)}`, async ({ open }) => {
      const { page, probe } = await open(at, `/${language}/kalendar-u-telefonu`, HOW, ANSWERS)
      const [contents, how, address] = [await boxOf(page, CONTENTS), await boxOf(page, HOW), await boxOf(page, ADDRESS)]

      expect(probe.widened, 'the page was widened by something running off its right edge').toBe(0)
      expect(probe.sideways, 'the page scrolls sideways').toBe(0)

      if (columns === 2) {
        expect(Math.abs(contents.top - how.top), 'the way to add it stands beside what goes in').toBeLessThanOrEqual(SLACK)
        expect(contents.right, 'and to the right of it').toBeLessThanOrEqual(how.left + SLACK)
        expect(Math.abs(address.left - contents.left), 'the address stands on the left').toBeLessThanOrEqual(SLACK)
        expect(address.top, 'under what goes in').toBeGreaterThanOrEqual(contents.bottom - SLACK)
      } else {
        expect(how.top, 'the way to add it stands under what goes in').toBeGreaterThanOrEqual(contents.bottom - SLACK)
        expect(address.top, 'the address stands under the way to add it').toBeGreaterThanOrEqual(how.bottom - SLACK)
      }

      for (const device of devices) {
        await page.getByRole('button', { name: device, exact: true }).click()

        if (device === 'iPhone') {
          await page.locator(`${HOW} summary`).click()
        }

        if (device === 'iPhone') {
          /* The sentence under „Dugme ne otvara kalendar?" stands off its question by the step of the steps, which grows with the text. */
          const summary = await boxOf(page, `${HOW} summary`)
          const under = await boxOf(page, `${HOW} summary + p`)

          expect(Math.abs(under.top - summary.bottom - (8 * at.text) / 100), `${device}: one step of 8px between the question and its answer`).toBeLessThanOrEqual(SLACK)
        }

        const panel = await boxOf(page, HOW)
        const written = await boxOf(page, `${HOW} .pay__payload`)
        const seen = await page.evaluate(() => ({
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          /* A sentence only a screen reader is given is one pixel wide on purpose. */
          past: [...document.querySelectorAll('main .member *:not(.visually-hidden)')]
            .filter((one) => getComputedStyle(one).display !== 'inline' && one.scrollWidth > one.clientWidth + 1)
            .map((one) => `${one.tagName} ${one.className}`),
        }))

        if (columns === 2) {
          const between = (await boxOf(page, ADDRESS)).top - (await boxOf(page, CONTENTS)).bottom

          /* The taller way to add it must not push the address away from what goes in: the row that grows is the second. */
          expect(Math.abs(between - (address.top - contents.bottom)), `${device}: the address stays right under what goes in`).toBeLessThanOrEqual(SLACK)
        }

        expect(written.left, `${device}: the address starts inside its panel`).toBeGreaterThanOrEqual(panel.left)
        expect(written.right, `${device}: the address ends inside its panel`).toBeLessThanOrEqual(panel.right)
        expect(seen.past, `${device}: nothing holds more than its own width`).toEqual([])
        expect(seen.sideways, `${device}: the page scrolls sideways`).toBeLessThanOrEqual(0)
      }
    })
  }
}

/**
 * WIDER LETTERS AND A NARROWER PAGE THAN THIS MACHINE DRAWS: the words of what goes in are the longest on the page, and
 * on the runner they did not fit at 360px and 200% text while they did here (review of PR 1039, V1). A runner's sans is
 * wider than the Windows one and its page is narrower by the scrollbar, so both are asked for by hand.
 */
const NARROWEST = 345

const STATES = {
  'with a calendar': ANSWERS,
  'with none yet': { ...ANSWERS, '/api/me/calendar': { active: true, contents: null, address: null, canMakeAnAddress: true } },
}

for (const language of Object.keys(LANGUAGES)) {
  for (const [state, answers] of Object.entries(STATES)) {
    for (const font of ['Arial', 'Verdana']) {
      test(`what goes in stays in its panel, ${language}, ${state}, ${font}, ${NARROWEST}px, text 200%`, async ({ open }) => {
        const { page } = await open({ width: NARROWEST, text: 200 }, `/${language}/kalendar-u-telefonu`, CONTENTS, answers)

        await page.addStyleTag({ content: `:root { --sans: ${font}; }` })
        const past = await page.evaluate(() =>
          [...document.querySelectorAll('main .member *:not(.visually-hidden)')]
            .filter((one) => getComputedStyle(one).display !== 'inline' && one.scrollWidth > one.clientWidth + 1)
            .map((one) => `${one.tagName} ${one.className}`),
        )
        const panel = await boxOf(page, CONTENTS)

        for (const button of await page.locator(`${CONTENTS} button`).all()) {
          const box = await button.boundingBox()

          expect(box === null ? null : box.x + box.width, 'a choice ends inside its panel').toBeLessThanOrEqual(panel.right + SLACK)
          expect(await button.evaluate((one) => one.scrollWidth - one.clientWidth), 'and holds its words').toBeLessThanOrEqual(1)
        }

        expect(past, 'nothing holds more than its own width').toEqual([])
      })
    }
  }
}
