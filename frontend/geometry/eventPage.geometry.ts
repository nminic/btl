import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SLACK, label, notMeasured, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/*
 * THE PAGE OF AN EVENT BEFORE THE RACE (owner, 26.12.2026, „Kreni sa izradom strane događaja", from the approved draft).
 *
 * What is measured at 360, 768 and 1280, and with the text at 200%:
 *
 * 1. **One line for every name** (owner, 26.12.2026: „alignment mora da bude pod konac"): a name in a box, laid out in
 *    the columns the page gives it, begins on the pixel the name of the event begins on, and the boxes begin on the pixel
 *    the leaf does.
 * 2. **The circle is where the hand is**: dragged, it stands under the pointer; and the arrows, Home and End move it.
 * 3. **Those who ran it before stand on nobody**: over the line, inside the box, none on the name of another, with the
 *    foot of the line of each at the place of his time.
 * 4. **The page does not scroll sideways.**
 */

test.use({ theDay: '2027-02-01' })

const event = (over: Record<string, unknown>) => ({
  id: 10,
  slug: 'nasa-trka-2027',
  name: 'Beogradski polumaraton na savskom keju',
  date: '2027-04-18',
  city: 'Beograd',
  country: 'RS',
  kind: 'race',
  description: '',
  link: 'https://primer.rs',
  copiedFrom: 5,
  startTime: '',
  featured: false,
  highlighted: false,
  ...over,
})
const race = (id: number, eventId: number, date: string) => ({
  id,
  eventId,
  name: 'Polumaraton',
  renamed: false,
  date,
  kind: 'length',
  limitSeconds: 0,
  /* The longest line a lane says of its hours: a limit that ends on another day. */
  startTime: '18:00',
  cutoffSeconds: 86400,
  endsAt: '2027-04-19T18:00',
  startsAt: '',
  distanceKm: 21.1,
  ascentM: 14,
  descentM: 14,
  category: 'half',
  dots: ['half'],
})
/* Seven of last year, four of them within ten minutes of one another, and one at the slow end of the line. */
const SECONDS = [5400, 6000, 6150, 6300, 6600, 8000, 9000]
const ANSWERS: Answers = {
  '/api/events': [event({}), event({ id: 5, slug: 'nasa-trka-2026', date: '2026-04-19', copiedFrom: null })],
  '/api/races': [race(1, 10, '2027-04-18'), race(2, 5, '2026-04-19')],
  '/api/results': SECONDS.map((seconds, at) => ({
    id: at + 1,
    memberNumber: `0000${String(at + 10)}`,
    raceId: 2,
    raceName: 'Polumaraton',
    eventName: 'Naša trka',
    eventSlug: 'nasa-trka-2026',
    date: '2026-04-19',
    distanceKm: 21.1,
    ascentM: 14,
    descentM: 14,
    seconds,
    points: 10,
    category: 'half',
    inItsSeason: false,
    inItsStanding: false,
    runner: { firstName: 'Aleksandra', lastName: 'Primerović', gender: 'F', ageBand: null, beginner: null },
  })),
  '/api/unscored-results': [],
  '/api/competitors': [],
  '/api/comments': [],
  '/api/frozen-seasons': [],
  '/api/attendance': [],
}
const PATH = '/sr/kalendar/nasa-trka-2027'

const WIDTHS = [
  { width: 360, text: 100 },
  { width: 768, text: 100 },
  { width: 1280, text: 100 },
  { width: 360, text: 200 },
  { width: 1280, text: 200 },
] satisfies At[]

/** Where the circle stands and where the line it moves on begins and ends, by their centres. */
const theCircle = (page: Page) =>
  page.evaluate(() => {
    const centre = (one: Element | null | undefined) => {
      const box = one?.getBoundingClientRect()

      return box === undefined ? Number.NaN : box.left + box.width / 2
    }
    const ticks = [...document.querySelectorAll('.event-plan__tick')]

    return { at: centre(document.querySelector('.event-plan__me')), left: Math.min(...ticks.map(centre)), right: Math.max(...ticks.map(centre)) }
  })

for (const at of WIDTHS) {
  test(`a name in a box begins under the name of the event, ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, PATH, '.event-plan__other', ANSWERS)
    const seen = await page.evaluate(() => {
      const box = document.querySelector('.event-page__stack .profile__card')

      if (box === null) {
        return null
      }

      /* A row as a box of the page lays one out: a face and a name. */
      const row = document.createElement('div')

      row.style.cssText = 'display:grid;grid-template-columns:var(--face-column) minmax(0,1fr);column-gap:var(--face-gap)'
      row.append(document.createElement('i'), document.createElement('b'))
      box.append(row)

      const left = (one: Element | null | undefined) => one?.getBoundingClientRect().left ?? Number.NaN
      const read = {
        name: left(row.lastElementChild),
        h1: left(document.querySelector('.event-head h1')),
        meta: left(document.querySelector('.event-head__meta')),
        leaf: left(document.querySelector('.event-leaf')),
        heading: left(document.querySelector('.event-course h2')),
        track: left(document.querySelector('.event-course__track rect')),
        boxes: [...document.querySelectorAll('.event-page__stack > .profile__card, .event-page__pair > :first-child')].map(left),
      }

      row.remove()

      return read
    })

    if (seen === null || seen.boxes.length < 2) {
      throw notMeasured('the page drew no boxes')
    }

    /* Twice the letters on a telephone leave the name no room beside the leaf, so it stands under it. */
    const beside = !(at.width === 360 && at.text === 200)

    expect(Math.abs((beside ? seen.name : seen.leaf) - seen.h1), 'a name does not begin on the line of the names').toBeLessThanOrEqual(0.5)
    expect(seen.meta).toBeCloseTo(seen.h1, 1)
    seen.boxes.forEach((box) => expect(box).toBeCloseTo(seen.leaf, 1))
    expect(seen.track, 'the track does not begin under the heading of its box').toBeCloseTo(seen.heading, 0)
    expect(probe.sideways).toBe(0)
  })

  test(`those who ran it before stand over the line and on nobody, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, PATH, '.event-plan__other', ANSWERS)
    const seen = await page.evaluate(() => {
      const card = document.querySelector('.event-plan__me')?.closest('.profile__card')?.getBoundingClientRect()
      const line = document.querySelector('.event-plan__line')?.getBoundingClientRect()
      const out = document.querySelector('.event-plan__out')?.getBoundingClientRect()
      const drop = (one: Element) => Number.parseFloat(getComputedStyle(one, '::after').blockSize)

      return {
        card: { left: card?.left ?? Number.NaN, right: card?.right ?? Number.NaN },
        line: { top: line?.top ?? Number.NaN, bottom: line?.bottom ?? Number.NaN },
        out: out?.bottom ?? Number.NaN,
        ticks: [...document.querySelectorAll('.event-plan__tick')]
          .map((one) => one.getBoundingClientRect())
          .map(({ left, right }) => ({ left, right }))
          .toSorted((one, other) => one.left - other.left),
        them: [...document.querySelectorAll('.event-plan__other')].map((one) => {
          const { left, right, top, bottom } = one.getBoundingClientRect()

          return { left, right, top, bottom, foot: bottom + drop(one) }
        }),
      }
    })

    expect(seen.them.length).toBe(at.width === 360 ? 4 : 7)

    expect(seen.ticks.length).toBeGreaterThanOrEqual(3)
    seen.ticks.slice(1).forEach((tick, before) => {
      expect(tick.left, 'two figures of the line stand on one another').toBeGreaterThan(seen.ticks[before]?.right ?? Number.NaN)
    })

    seen.them.forEach((one, place) => {
      expect(one.left, 'one of them stands out of the box').toBeGreaterThanOrEqual(seen.card.left - SLACK)
      expect(one.right, 'one of them stands out of the box').toBeLessThanOrEqual(seen.card.right + SLACK)
      expect(one.top, 'one of them stands on the figures').toBeGreaterThanOrEqual(seen.out - SLACK)
      expect(one.foot, 'his line does not reach the line of the times').toBeGreaterThanOrEqual(seen.line.top - (24 * at.text) / 100)
      expect(one.foot, 'his line runs past the line of the times').toBeLessThanOrEqual(seen.line.bottom + SLACK)

      for (const other of seen.them.slice(place + 1)) {
        const apart = one.right <= other.left + SLACK || other.right <= one.left + SLACK || one.bottom <= other.top + SLACK || other.bottom <= one.top + SLACK

        expect(apart, 'two of them stand on one another').toBe(true)
      }
    })
  })

  test(`the circle stands under the hand and answers the keys, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, PATH, '.event-plan__other', ANSWERS)
    const slider = page.getByRole('slider')
    const said = () => slider.getAttribute('aria-valuetext')

    await slider.scrollIntoViewIfNeeded()

    const before = await theCircle(page)
    const box = await slider.boundingBox()

    if (box === null || !(before.right > before.left)) {
      throw notMeasured('the line was not drawn')
    }

    const level = box.y + box.height / 2
    const target = before.left + (before.right - before.left) * 0.8

    await page.mouse.move(before.at, level)
    await page.mouse.down()
    await page.mouse.move(target, level, { steps: 5 })

    /* A step of the line is the most it may be off by. */
    expect(Math.abs((await theCircle(page)).at - target), 'the circle is not under the pointer').toBeLessThanOrEqual(3)
    await page.mouse.up()

    const dragged = await said()

    await page.keyboard.press('ArrowRight')
    expect((await theCircle(page)).at, 'an arrow to the right does not move it to the right').toBeGreaterThan(before.at)
    expect(await said()).not.toBe(dragged)

    await page.keyboard.press('ArrowLeft')
    expect(await said()).toBe(dragged)

    await page.keyboard.press('Home')
    expect((await theCircle(page)).at).toBeCloseTo(before.left, 0)
    await page.keyboard.press('End')
    expect((await theCircle(page)).at).toBeCloseTo(before.right, 0)
  })
}

/* An event of fourteen lengths, which breaks the choice of „Staza" and that of the plan into rows. */
const MANY: Answers = {
  ...ANSWERS,
  '/api/races': [134.3, 100, 84.4, 66.2, 55, 42.2, 33.1, 25, 21.1, 15, 12, 10, 7, 5].map((distanceKm, at) => ({
    ...race(100 + at, 10, '2027-04-18'),
    distanceKm,
  })),
}

for (const at of WIDTHS) {
  test(`no length of a long choice stands out of its round corners, ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, PATH, '.event-course .seg', MANY)

    for (const choice of ['.event-course .seg', '.event-plan .seg']) {
      const out = await page.locator(choice).evaluate((group) => {
        const around = group.getBoundingClientRect()
        const corner = Math.min(Number.parseFloat(getComputedStyle(group).borderTopLeftRadius), around.height / 2)

        return [...group.querySelectorAll('button')].map((button) => {
          const box = button.getBoundingClientRect()
          /* A button is round at its ends, so what may stand out is the circle of its end against that of the corner. */
          const own = Math.min(box.height, box.width) / 2
          const left = box.left - around.left < around.right - box.right
          const top = box.top - around.top < around.bottom - box.bottom
          const x = left ? around.left + corner - (box.left + own) : box.right - own - (around.right - corner)
          const y = top ? around.top + corner - (box.top + own) : box.bottom - own - (around.bottom - corner)

          return x <= 0 || y <= 0 ? 0 : Math.hypot(x, y) + own - corner
        })
      })

      if (out.length < 14) {
        throw notMeasured(`${choice} does not hold the fourteen lengths`)
      }

      expect(Math.max(...out), `a length stands out of the corner of ${choice}`).toBeLessThanOrEqual(SLACK)
    }

    expect(probe.sideways).toBe(0)
  })
}

/* The choice breaks into rows that hold the same number of buttons but for one, all of one width (owner, 26.12.2026: „zasto
   se ovoliko nebulozno lomi mnogo duzih trka u gornjem redu, a manje kracih u donjem? Ne moze li ravnomernije?"). By the
   number of lengths, and once with two of one length, whose names carry the climb and are three times as long. */
const lengthsOf = (count: number, twins: boolean): Answers => ({
  ...ANSWERS,
  '/api/races': [134.3, 108.2, 59.6, 42.2, 35.9, 33.1, 32.2, 31, 22.7, 19.6, 18.8, 16.3, 10.1]
    .slice(-count)
    .map((distanceKm, at) => ({
      ...race(100 + at, 10, '2027-04-18'),
      distanceKm: twins && at < 2 ? 135 : distanceKm,
      ascentM: 900 + at * 311,
      descentM: 900 + at * 311,
    })),
})

for (const at of WIDTHS) {
  test(`a long choice breaks into even rows, ${label(at)}`, async ({ open }) => {
    test.setTimeout(90_000)

    let broken = 0

    for (const [count, twins] of [[2, false], [6, false], [7, false], [9, false], [13, false], [6, true], [13, true]] as const) {
      /* A window lower than the page, which with one race of a length is a short one. */
      const { page, probe } = await open({ ...at, height: 500 }, PATH, '.event-course .seg', lengthsOf(count, twins))

      for (const choice of ['.event-course .seg', '.event-plan .seg']) {
        const { rows, widths, cut, units } = await page.locator(choice).evaluate((group) => {
          const boxes = [...group.querySelectorAll('button')].map((one) => ({ box: one.getBoundingClientRect(), one }))
          const inRows = new Map<number, number>()

          for (const { box } of boxes) {
            inRows.set(Math.round(box.top), (inRows.get(Math.round(box.top)) ?? 0) + 1)
          }

          return {
            rows: [...inRows.values()],
            widths: boxes.map(({ box }) => box.width),
            cut: boxes.some(({ one }) => one.scrollWidth > one.clientWidth),
            units: boxes.every(({ one }) => /^[\d.,]+\u00a0km/.test(one.textContent ?? '')),
          }
        })
        const what = `${choice} with ${String(count)} lengths${twins ? ', two of them one' : ''}: ${rows.join(' and ')}`

        expect(widths, what).toHaveLength(count)
        expect(Math.max(...rows) - Math.min(...rows), what).toBeLessThanOrEqual(1)
        expect(units, `${what}, a length without its unit`).toBe(true)
        expect(cut, `${what}, a name out of its button`).toBe(false)

        if (rows.length > 1) {
          broken += 1
          expect(Math.max(...widths) - Math.min(...widths), `${what}, widths`).toBeLessThanOrEqual(SLACK)
        }
      }

      expect(probe.sideways, `with ${String(count)} lengths`).toBe(0)
    }

    if (broken === 0) {
      throw notMeasured('no choice of this width broke into rows')
    }
  })
}

/* A race to a limit writes a tenth of a kilometre under its line, which makes its figures the longest there are. */
const limited = (hours: number): Answers => ({
  ...ANSWERS,
  '/api/races': [1, 2].map((id) => ({
    ...race(id, id === 1 ? 10 : 5, id === 1 ? '2027-04-18' : '2026-04-19'),
    name: 'Na vreme',
    kind: 'time',
    distanceKm: 0,
    ascentM: 0,
    descentM: 0,
    limitSeconds: hours * 3600,
    cutoffSeconds: 0,
    endsAt: '2027-04-18T19:00',
    startsAt: '',
    dots: [],
  })),
  '/api/results': [],
})

const NARROW = [{ width: 360, text: 125 }, { width: 360, text: 150 }, { width: 360, text: 175 }, { width: 768, text: 200 }] satisfies At[]

for (const at of [...WIDTHS, ...NARROW]) {
  test(`the figures under a line of a race to a limit stand apart, ${label(at)}`, async ({ open }) => {
    for (const hours of [1, 24]) {
      /* A window lower than the page, so that a desktop draws its scrollbar. */
      const { page, probe } = await open({ ...at, height: 500 }, PATH, '.event-plan__tick', limited(hours))
      const seen = await page.evaluate(() => ({
        ticks: [...document.querySelectorAll('.event-plan__tick')]
          .map((one) => ({ left: one.getBoundingClientRect().left, right: one.getBoundingClientRect().right }))
          .toSorted((one, other) => one.left - other.left),
      }))

      expect(seen.ticks.length).toBeGreaterThanOrEqual(2)
      expect(probe.sideways).toBe(0)
      seen.ticks.slice(1).forEach((tick, before) => {
        expect(tick.left, `two figures of a line of ${String(hours)} h stand on one another`).toBeGreaterThan(seen.ticks[before]?.right ?? Number.NaN)
      })
    }
  })
}

/* A time with its hours and its seconds is as wide as a figure of a limit. */
const ofALength = (distanceKm: number): Answers => ({
  ...ANSWERS,
  '/api/races': [{ ...race(1, 10, '2027-04-18'), distanceKm }],
  '/api/results': [],
})

for (const at of [...WIDTHS, ...NARROW]) {
  test(`the figures under a line of a short length stand apart, ${label(at)}`, async ({ open }) => {
    test.setTimeout(90_000)

    for (const distanceKm of [1, 5, 8, 10, 12, 15, 21.1]) {
      const { page, probe } = await open({ ...at, height: 500 }, PATH, '.event-plan__tick', ofALength(distanceKm))
      const ticks = await page.locator('.event-plan__tick').evaluateAll((all) =>
        all.map((one) => ({ left: one.getBoundingClientRect().left, right: one.getBoundingClientRect().right })).toSorted((one, other) => one.left - other.left),
      )

      expect(ticks.length).toBeGreaterThanOrEqual(2)
      expect(probe.sideways).toBe(0)
      ticks.slice(1).forEach((tick, before) => {
        expect(tick.left, `two figures of a line of ${String(distanceKm)} km stand on one another`).toBeGreaterThan(ticks[before]?.right ?? Number.NaN)
      })
    }
  })
}

/* A run event of its own day or of an earlier one has its head drawn while its races or its results are on the way (`EventDetail.tsx`), and
   the page that comes leaves the name where it was: after a race somebody of the league ran, after one nobody of the
   league ran, on the second day of a weekend with nothing in yet, and where the read ends in a refusal. */
const SECOND_DAY = event({ id: 7, slug: 'vikend-2027', date: '2027-01-31', copiedFrom: null })
const ITS_DAY = event({ id: 8, slug: 'danas-2027', date: '2027-02-01', copiedFrom: null })
const TODAY = { ...ANSWERS, '/api/events': [ITS_DAY], '/api/races': [race(1, 8, '2027-02-01')], '/api/results': [] }
/** A run of one member on race 1 of an event. */
const aRunOf = (memberNumber: string, eventSlug: string, date: string) => ({
  id: 1,
  memberNumber,
  raceId: 1,
  raceName: 'Polumaraton',
  eventName: 'Naša trka',
  eventSlug,
  date,
  distanceKm: 21.1,
  ascentM: 14,
  descentM: 14,
  seconds: 6000,
  points: 10,
  category: 'half',
  inItsSeason: false,
  inItsStanding: false,
  runner: { firstName: 'Aleksandra', lastName: 'Primerović', gender: 'F', ageBand: null, beginner: null },
})
const HELD = [
  { of: 'run by the league', slug: 'nasa-trka-2026', answers: ANSWERS },
  { of: 'nobody of the league ran', slug: 'nasa-trka-2026', answers: { ...ANSWERS, '/api/results': [] } },
  {
    of: 'on its second day with nothing in',
    slug: 'vikend-2027',
    answers: {
      ...ANSWERS,
      '/api/events': [SECOND_DAY],
      '/api/races': [race(1, 7, '2027-01-31'), race(2, 7, '2027-02-01')],
      '/api/results': [],
    },
  },
  { of: 'on its day with nothing in', slug: 'danas-2027', answers: TODAY },
  { of: 'run on its day', slug: 'danas-2027', answers: { ...TODAY, '/api/results': [aRunOf('000010', 'danas-2027', '2027-02-01')] } },
]
const SCREENS = [...WIDTHS, { width: 768, text: 200 }] satisfies At[]

for (const at of SCREENS) {
  for (const { of, slug, answers } of HELD) {
    for (const [reader, read, ends] of (['visitor', 'member', 'superadmin'] as const).flatMap((who) =>
      (['races', 'results'] as const).flatMap((what) => [[who, what, 'comes'], [who, what, 'is refused']] as const),
    )) {
      test(`the name of an event ${of} stays where it is while its ${read} ${ends}, ${reader}, ${label(at)}`, async ({ open }) => {
        /* Low enough that a page of one weekend with nothing in draws its scrollbar. */
        const { page } = await open({ ...at, height: 400 }, PATH, 'h1', answers)
        let release = () => {}
        const until = new Promise<void>((resolve) => {
          release = resolve
        })

        if (reader !== 'visitor') {
          const role = reader === 'member' ? 'competitor' : 'superadmin'

          await page.route('**/api/me', (route) =>
            route.fulfill({ json: { role, account: 1, member: { memberNumber: '000001', feeStands: true } } }),
          )
        }

        await page.route(`**/api/${read}*`, async (route) => {
          await until

          return ends === 'comes' ? route.fallback() : route.fulfill({ status: 500, json: {} })
        })
        await page.goto(page.url().replace('nasa-trka-2027', slug))
        if (read === 'races') {
          await page.locator('.loader--inline').first().waitFor()
        } else {
          await page.locator('.event-page__stack .event-page__box-head, .event-page__stack .loader').first().waitFor()
        }

        await page.locator('.event-count:not(.event-count--room)').waitFor({ state: 'attached' })

        const where = () =>
          page.evaluate(() => {
            const box = document.querySelector('h1')?.getBoundingClientRect()

            return {
              x: box?.left ?? Number.NaN,
              y: (box?.top ?? Number.NaN) + window.scrollY,
              /* What is left to the name, which a figure of another width would take from it or give it. */
              wide: document.querySelector('.event-head__words')?.getBoundingClientRect().width ?? Number.NaN,
              over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            }
          })
        const waiting = await where()

        expect(await page.locator('.event-leaf > span').first().isVisible(), 'the number on the leaf').toBe(read === 'results')
        expect(await page.locator('.event__actions button:visible').count(), 'buttons of what is not read yet').toBe(0)
        expect(await page.locator('.event-count:not(.event-count--room)').isVisible(), 'the page was drawn, so nothing was measured').toBe(false)
        expect(waiting.over).toBeLessThanOrEqual(0)

        release()
        await page.locator('.event-head:not(.event-head--held)').waitFor()
        await page.locator('.event-page .loader').first().waitFor({ state: 'detached' })
        await page.waitForLoadState('networkidle')

        const come = await where()

        expect(come.over).toBeLessThanOrEqual(0)

        /* Whatever the figure turned out to be, it takes from the row what was kept for it, and stands in the middle of
           the head where it is beside the name. */
        expect(Math.abs(come.wide - waiting.wide), `the room of the name changed: ${JSON.stringify([waiting, come])}`).toBeLessThanOrEqual(SLACK)

        const off = await page.evaluate(() => {
          const box = (q: string) => document.querySelector(q)?.getBoundingClientRect()
          /* What is drawn of it, and not its box, which may be as tall as the room. */
          const drawn = [
            ...(document.querySelector('.event-head .event-count:not(.event-count--room, .event-count--nobody)')?.children ?? []),
          ].map((one) => one.getBoundingClientRect())
          const figure =
            drawn.length === 0
              ? undefined
              : {
                  left: Math.min(...drawn.map((one) => one.left)),
                  top: Math.min(...drawn.map((one) => one.top)),
                  bottom: Math.max(...drawn.map((one) => one.bottom)),
                }
          const words = box('.event-head__words')
          const head = box('.event-head')

          return figure !== undefined && words !== undefined && head !== undefined && figure.left >= words.right
            ? Math.abs((figure.top + figure.bottom - head.top - head.bottom) / 2)
            : 0
        })

        expect(off, 'the figure beside the name is not in the middle of the head').toBeLessThanOrEqual(2)

        /* No empty row is left where nobody of ours ran: the head ends with the leaf or the words beside it. */
        if (of === 'nobody of the league ran' && ends === 'comes') {
          const spare = await page.evaluate(() => {
            const bottom = (q: string) => document.querySelector(q)?.getBoundingClientRect().bottom ?? Number.NaN

            return bottom('.event-head') - Math.max(bottom('.event-leaf'), bottom('.event-head__words'))
          })

          expect(spare, 'an empty row under the name').toBeLessThanOrEqual(SLACK)
        }
        expect(
          Math.max(Math.abs(come.x - waiting.x), Math.abs(come.y - waiting.y)),
          `the name moved: ${JSON.stringify([waiting, come])}`,
        ).toBeLessThanOrEqual(SLACK)
      })
    }
  }
}

/* The runs of an earlier day come before the races and nobody of the league ran: a telephone gives a figure of nobody no
   row, and dropped while the page is still waited for it would take the circle up with it. */
for (const at of SCREENS) {
  test(`the circle stays where it is when the runs come before the races, ${label(at)}`, async ({ open }) => {
    const { page } = await open({ ...at, height: 400 }, PATH, 'h1', { ...ANSWERS, '/api/results': [] })
    let release = () => {}
    const until = new Promise<void>((resolve) => {
      release = resolve
    })

    await page.route('**/api/races*', () => new Promise<void>(() => undefined))
    await page.route('**/api/results*', async (route) => {
      await until

      return route.fallback()
    })
    await page.goto(page.url().replace('nasa-trka-2027', 'nasa-trka-2026'))
    await page.locator('.event-head--held .event-count').first().waitFor({ state: 'attached' })

    const ring = () =>
      page.evaluate(() => (document.querySelector('.event-page .loader__ring')?.getBoundingClientRect().top ?? Number.NaN) + window.scrollY)
    const before = await ring()

    release()
    await page.locator('.event-count:not(.event-count--room, .event-count--awaited)').waitFor({ state: 'attached' })

    expect(Math.abs((await ring()) - before), 'the circle moved').toBeLessThanOrEqual(SLACK)
  })
}

/* On the day itself with no run in, what stands under the head is drawn while the runs are waited for, once they are late:
   the head is as tall then as on the page they turn out to leave, so none of it moves when they come. */
for (const at of SCREENS) {
  test(`the head of the day is as tall while the runs are waited for as after them, ${label(at)}`, async ({ open }) => {
    const { page } = await open({ ...at, height: 400 }, PATH, 'h1', TODAY)
    let release = () => {}
    const until = new Promise<void>((resolve) => {
      release = resolve
    })

    await page.route('**/api/results*', async (route) => {
      await until

      return route.fallback()
    })
    await page.goto(page.url().replace('nasa-trka-2027', 'danas-2027'))
    await page.locator('.event-head--held .event-count').first().waitFor({ state: 'attached' })

    const tall = () => page.evaluate(() => document.querySelector('.event-head')?.getBoundingClientRect().height ?? Number.NaN)
    const before = await tall()

    release()
    await page.locator('.event-head:not(.event-head--held) .event-count').first().waitFor({ state: 'attached' })

    expect(Math.abs((await tall()) - before), 'the head changed its height').toBeLessThanOrEqual(SLACK)
  })
}
