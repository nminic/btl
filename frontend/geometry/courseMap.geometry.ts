import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SLACK, label, notMeasured, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'
import { NIGDINA, NIGDINAS_RACES, nigdinasCourses } from '../src/test/nigdina.ts'

/*
 * THE COURSE OF A RACE ON THE PAGE OF ITS EVENT (owner, 27.12.2026, „Hocu ovaj tvoj predlog sa mapom, prebrutalan je").
 *
 * What is measured at 360, 768 and 1280, and with the text at 200%:
 *
 * 1. **The page does not scroll sideways**, whichever course is chosen and with all of them together.
 * 2. **No two marks of the profile stand on one another**, and none stands out of it: the marathon has eleven, and in
 *    the draft two of them touched on a telephone.
 * 3. **A finger that goes down the page moves the page** and not the reader along the course; one that goes along the
 *    profile moves him and not the page.
 * 4. **A course that comes late moves nothing that is read.** What can be seen while it is on its way stands over it, but for
 *    the foot of the page; the boxes that will be put down by it are not seen until then.
 */

test.use({ theDay: '2026-12-27' })

const COURSES = `/api/events/${NIGDINA.slug}/courses`
/* The picture of a map is not answered here: its place is kept by its size, and it is the place that is measured. */
const ANSWERS: Answers = {
  '/api/events': [NIGDINA],
  '/api/races': NIGDINAS_RACES,
  '/api/results': [],
  '/api/unscored-results': [],
  '/api/competitors': [],
  '/api/comments': [],
  '/api/frozen-seasons': [],
  '/api/attendance': [],
  [COURSES]: nigdinasCourses(),
}
const PATH = `/sr/kalendar/${NIGDINA.slug}`
const READY = '.route-profile input'

const WIDTHS = [
  { width: 360, text: 100 },
  { width: 768, text: 100 },
  { width: 1280, text: 100 },
  { width: 360, text: 200 },
  { width: 1280, text: 200 },
] satisfies At[]

const TELEPHONE = { width: 360, text: 100, touch: true } satisfies At

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const along = (page: Page) => page.locator(READY).evaluate((one) => (one instanceof HTMLInputElement ? Number(one.value) : Number.NaN))

for (const at of WIDTHS) {
  test(`no course makes the page scroll sideways, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, PATH, READY, ANSWERS)
    const choices = page.locator('.event-course .seg button')

    await expect(choices).toHaveCount(NIGDINAS_RACES.length + 1)

    for (const choice of await choices.all()) {
      await choice.click()
      await expect(choice).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('.route-map__ground')).toHaveCount(1)
      expect(await sideways(page), await choice.innerText()).toBe(0)
    }
  })

  test(`the marks of the marathon stand beside one another on its profile, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, PATH, READY, ANSWERS)
    const seen = await page.evaluate(() => {
      const box = document.querySelector('.route-profile svg')?.getBoundingClientRect()

      return {
        left: box?.left ?? Number.NaN,
        right: box?.right ?? Number.NaN,
        marks: [...document.querySelectorAll('.route-profile .route-mark > :first-child')]
          .map((one) => one.getBoundingClientRect())
          .map(({ left, right }) => ({ left, right })),
      }
    })

    /* With the letters twice as large on a telephone the marks are as well, and there only the stations keep theirs. */
    expect(seen.marks.length).toBe(at.width === 360 && at.text === 200 ? 5 : nigdinasCourses().courses[0]?.points.length)
    seen.marks.forEach((mark, place) => {
      expect(mark.left).toBeGreaterThanOrEqual(seen.left - SLACK)
      expect(mark.right).toBeLessThanOrEqual(seen.right + SLACK)
      expect(mark.left, 'two marks stand on one another').toBeGreaterThanOrEqual((seen.marks[place - 1]?.right ?? Number.NEGATIVE_INFINITY) - SLACK)
    })
  })
}

for (const at of WIDTHS) {
  test(`everything on the button of the file for a watch stands inside it, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, PATH, READY, ANSWERS)
    /* How far the arrow or a word reaches past either edge of the button, the words measured as they are written. */
    const out = await page.locator('.route-file').evaluate((button) => {
      const box = button.getBoundingClientRect()
      const written = document.createRange()

      written.selectNodeContents(button)

      return Math.max(
        ...[...written.getClientRects(), ...[...button.children].map((one) => one.getBoundingClientRect())]
          .flatMap((one) => [box.left - one.left, one.right - box.right, box.top - one.top, one.bottom - box.bottom]),
      )
    })

    expect(out).toBeLessThanOrEqual(SLACK)
  })
}

/** A finger put down at one place and taken to another, as a telephone sends it. */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  const devtools = await page.context().newCDPSession(page)
  const steps = 12

  await devtools.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })

  for (let step = 1; step <= steps; step += 1) {
    await devtools.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: from.x + ((to.x - from.x) * step) / steps, y: from.y + ((to.y - from.y) * step) / steps }],
    })
  }

  await devtools.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

async function theProfile(page: Page) {
  await page.locator('.route-profile').evaluate((one) => one.scrollIntoView({ block: 'center' }))

  const box = await page.locator('.route-profile').boundingBox()

  if (box === null) {
    throw notMeasured('the page drew no profile')
  }

  return { box, x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test('a finger that goes down over the profile moves the page and not the reader', async ({ open }) => {
  const { page } = await open(TELEPHONE, PATH, READY, ANSWERS)
  const { x, y } = await theProfile(page)
  const from = await page.evaluate(() => window.scrollY)

  await drag(page, { x, y }, { x: x + 4, y: y - 200 })
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(from + 100)
  expect(await along(page), 'the reader was moved along the course').toBe(0)
})

test('a finger that goes along the profile moves the reader and not the page', async ({ open }) => {
  const { page } = await open(TELEPHONE, PATH, READY, ANSWERS)
  const { box, y } = await theProfile(page)
  const from = await page.evaluate(() => window.scrollY)

  await drag(page, { x: box.x + 20, y }, { x: box.x + box.width / 2, y: y + 10 })
  await expect.poll(() => along(page)).toBeGreaterThan(150)
  expect(await page.evaluate(() => window.scrollY)).toBe(from)
})

for (const at of WIDTHS) {
  test(`a course that comes late moves nothing that is read, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, PATH, READY, ANSWERS)
    let come = () => {}
    const held = new Promise<void>((done) => {
      come = done
    })

    /* The page's own answer comes before the one of the harness. */
    await page.route(`**${COURSES}`, async (route) => {
      await held
      await route.fulfill({ status: 200, json: ANSWERS[COURSES] })
    })
    await page.reload()
    await page.locator('.event-page__pair--waiting').waitFor()
    const seen = () =>
      page.evaluate(() => ({
        lanes: document.querySelector('.event-page__stack > .profile__card')?.getBoundingClientRect(),
        hidden: [...document.querySelectorAll('.event-course, .event-plan')].map((one) => getComputedStyle(one).visibility),
      }))
    const drawn = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))

    /* As far down as there is anything of them left to read. */
    await page.evaluate(() => {
      window.scrollTo(0, window.scrollY + (document.querySelector('.event-page__stack > .profile__card')?.getBoundingClientRect().bottom ?? 0) - 120)
    })
    await drawn()

    const before = await seen()

    if ((await page.evaluate(() => window.scrollY)) === 0 || before.lanes === undefined || before.lanes.bottom <= 0) {
      throw notMeasured('the page is too short for a reader to have gone down it')
    }

    expect(before.hidden, 'a box under the course is seen before it has come').toEqual(['hidden', 'hidden'])
    come()
    await page.locator(READY).waitFor({ state: 'attached' })
    await drawn()

    const after = await seen()

    expect(after.hidden).toEqual(['visible', 'visible'])
    expect(after.lanes?.top).toBeCloseTo(before.lanes.top, 0)
  })
}

/* THE SAME COURSE IN THE WINDOW OF ITS EVENT (`pages/admin/RaceCourse.tsx`): the file on one race with a course, whose names
   are as long as an organiser writes them, and the box that asks for one on the others. */
const ADMIN: Answers = {
  ...ANSWERS,
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
  ...Object.fromEntries(NIGDINAS_RACES.map((one) => [`/api/races/${String(one.id)}/course`, { raceId: one.id, noCourse: true }])),
  '/api/races/8121/course': {
    raceId: 8121,
    fileName: 'Nigdina_izmisljena_trka_2027_ultramarathon_konacna_2.gpx',
    fileBytes: 106341,
    addedAt: '2026-12-27T18:05:00+01:00',
    measured: { km: 42.66, ascentM: 1052, descentM: 1051 },
    entered: { km: 42.7, ascentM: 700, descentM: 700 },
    warnings: ['theAscentDiffers'],
    mapState: 'preparing',
    points: nigdinasCourses().courses[0]?.points,
  },
}

for (const at of WIDTHS) {
  test(`the course of a race in the window of its event, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, `/sr/administracija/dogadjaji?prikaz=dogadjaji&izmena=${String(NIGDINA.id)}`, '.race-course__points select', ADMIN)
    const seen = await page.evaluate(() => {
      const window = document.querySelector('[role="dialog"]')
      const inside = window?.getBoundingClientRect()

      return {
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        inTheWindow: [...document.querySelectorAll('.race-course, .race-course *')].filter((one) => {
          const box = one.getBoundingClientRect()

          return inside !== undefined && box.width > 1 && (box.right > inside.right + 0.5 || box.left < inside.left - 0.5)
        }).length,
        boxes: [...document.querySelectorAll('.race-course select, .race-course input[type="file"]')].map((one) => one.getBoundingClientRect().height),
      }
    })

    /* A file for each of the five races, and a kind for each point of the one that has a course. */
    expect(seen.boxes.length).toBe(NIGDINAS_RACES.length + (nigdinasCourses().courses[0]?.points.length ?? 0))
    seen.boxes.forEach((height) => expect(height).toBeCloseTo((48 * at.text) / 100, 0))
    expect(seen.inTheWindow, 'something of the course stands out of the window').toBe(0)
    expect(seen.sideways).toBe(0)

    if (process.env.BTL_COURSE_PICTURES !== undefined && at.text === 100) {
      await page.locator('.race-course').first().screenshot({ path: `${process.env.BTL_COURSE_PICTURES}/administracija-${String(at.width)}.png` })
      await page.locator('.race-course').nth(1).screenshot({ path: `${process.env.BTL_COURSE_PICTURES}/administracija-bez-staze-${String(at.width)}.png` })
    }
  })
}
