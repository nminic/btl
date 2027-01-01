import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SLACK, label, notMeasured, test } from './support/harness.ts'
import { readPng } from './support/pixels.ts'
import type { Answers, At } from './support/harness.ts'

/*
 * THE PAGE OF AN EVENT AFTER THE RACE (owner, 25. and 26.12.2026, from the approved draft).
 *
 * What is measured at 360, 768 and 1280, and with the text at 200%:
 *
 * 1. **„alignment mora da bude pod konac"** (owner, 25.12.2026): the name beside a large face, and the name of the next
 *    running beside its leaf, begin on the pixel the name of the event begins on; in „Vidimo se opet" the name and the
 *    number stand on one baseline and the two lines under them on another; the faces of a list begin on one pixel and so
 *    do its names, the first face of a list stands on the
 *    line of the heading of its box, and the gold ring of the reader's own does not stand out of that line.
 * 2. **The finish**: the faster is further to the right, nobody stands on another's name, all of them inside the line, and
 *    a name and a time under every face for as many as have the room (14, 8 and 5) and for the only one.
 * 3. **The number of days stands under the place in a narrow box**, not beside it.
 * 4. **The page does not scroll sideways.**
 */

test.use({ theDay: '2027-02-01' })

const event = (id: number, year: number, copiedFrom: number | null) => ({
  id,
  slug: `nasa-trka-${String(year)}`,
  name: 'Beogradski polumaraton na savskom keju',
  date: `${String(year)}-01-1${String(year % 10)}`,
  city: 'Beograd',
  country: 'RS',
  kind: 'race',
  description: '',
  link: 'https://primer.rs',
  copiedFrom,
  startTime: '',
  featured: false,
  highlighted: false,
})
const race = (id: number, of: ReturnType<typeof event>) => ({
  id,
  eventId: of.id,
  name: 'Polumaraton',
  renamed: false,
  date: of.date,
  kind: 'length',
  limitSeconds: 0,
  /* Written, so that what stands on this page after the race stands without them (owner, 26.12.2026). */
  startTime: '09:00',
  cutoffSeconds: 12600,
  endsAt: `${of.date}T12:30`,
  startsAt: '',
  distanceKm: 21.1,
  ascentM: 14,
  descentM: 14,
  category: 'half',
  dots: ['half'],
})

const EVENTS = [event(5, 2025, null), event(6, 2026, 5), event(7, 2027, 6), { ...event(8, 2028, 7), date: '2028-01-17' }]
const RACES = EVENTS.map((one) => race(one.id * 10, one))
const PEOPLE = Array.from({ length: 41 }, (_, at) => ({
  memberNumber: String(at + 1).padStart(6, '0'),
  firstName: ['Aleksandra', 'Vladan', 'Ana', 'Konstantin'][at % 4] ?? '',
  lastName: ['Hadživukašinović', 'Đurišić', 'Ilić'][at % 3] ?? '',
}))
/** The reader, third at the finish. */
const ME = '000003'

const run = (id: number, who: number, year: number, seconds: number) => {
  const of = EVENTS.find((one) => one.slug.endsWith(String(year))) ?? event(0, year, null)
  const { memberNumber, firstName, lastName } = PEOPLE[who] ?? { memberNumber: '', firstName: '', lastName: '' }

  return {
    id,
    memberNumber,
    raceId: of.id * 10,
    raceName: 'Polumaraton',
    eventName: of.name,
    eventSlug: of.slug,
    date: of.date,
    distanceKm: 21.1,
    ascentM: 14,
    descentM: 14,
    seconds,
    points: 20 - id / 10,
    category: 'half',
    inItsSeason: false,
    inItsStanding: false,
    runner: { firstName, lastName, gender: 'F', ageBand: null, beginner: null, photo: null },
  }
}

/** So many of them in 2027, half a minute apart, the middle of them as close as two runners come in, and three every year before. */
const answers = (many: number, me: string | null, active = true): Answers => ({
  '/api/events': EVENTS,
  '/api/races': RACES,
  '/api/results': [
    ...Array.from({ length: many }, (_, at) => run(at + 1, at, 2027, 5400 + (at > 5 ? 150 + at : at * 30))),
    ...[2025, 2026].flatMap((year, of) => (many === 1 ? [] : [0, 2, 3].map((who) => run(500 + of * 10 + who, who, year, 6000 + who * 60)))),
  ],
  '/api/unscored-results': [],
  '/api/competitors': [],
  '/api/comments': [],
  '/api/frozen-seasons': [],
  '/api/attendance': [],
  ...(me === null ? {} : { '/api/me': {
          role: 'competitor',
          account: 1,
          mailLanguage: 'sr',
          seasonsOpenForAReport: [2027],
          member: { ...PEOPLE.find((one) => one.memberNumber === me), gender: 'F', active, photo: null, seasons: [], categories: [] },
        } }),
})
const PATH = '/sr/kalendar/nasa-trka-2027'

const WIDTHS = [
  { width: 360, text: 100 },
  { width: 768, text: 100 },
  { width: 1280, text: 100 },
  { width: 360, text: 200 },
  { width: 1280, text: 200 },
] satisfies At[]

/** Nothing is read while the faces are still running in. */
const theyAreIn = (page: Page) =>
  page.evaluate(() => Promise.all(document.getAnimations().map((one) => one.finished)).then(() => undefined))

const read = (page: Page) =>
  page.evaluate(() => {
    const left = (one: Element | null | undefined) => one?.getBoundingClientRect().left ?? Number.NaN
    /* Where the letters of an element stand: a line of nothing put in front of them sits on their baseline. */
    const baseline = (of: string) => {
      const one = document.querySelector(of)

      if (one === null) {
        return Number.NaN
      }

      const mark = document.createElement('i')

      mark.style.cssText = 'display:inline-block;inline-size:0;block-size:0'
      one.prepend(mark)

      const { bottom } = mark.getBoundingClientRect()

      mark.remove()

      return bottom
    }
    const lists = ['.worth__list', '.club', '.ran-table'].flatMap((one) => {
      const list = document.querySelector(one)
      const box = list?.closest('.profile__card, .ran-results')
      /* How far outside of its circle the gold of the reader's own is drawn: a shadow of a spread, or an outline. */
      const out = (face: Element) => {
        const circle = face.querySelector('.portrait')

        if (!face.classList.contains('ran-face--me') || circle === null) {
          return 0
        }

        const { boxShadow, outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(circle)
        const shadow = /0px 0px 0px (\d+(?:\.\d+)?)px/.exec(boxShadow)
        const outline = outlineStyle === 'none' ? 0 : Number.parseFloat(outlineWidth) + Number.parseFloat(outlineOffset)

        return Math.max(0, outline, Number(shadow?.[1] ?? 0))
      }

      return list === null || box === null || box === undefined
        ? []
        : [
            {
              one,
              edge: left(box.querySelector('h2')),
              rows: [...list.querySelectorAll('.ran-face')].map((face) => ({
                face: left(face),
                mine: face.classList.contains('ran-face--me'),
                ring: out(face),
                name: left(face.nextElementSibling),
              })),
            },
          ]
    })

    return {
      h1: left(document.querySelector('.event-head h1')),
      only: left(document.querySelector('.only-run h2')),
      again: left(document.querySelector('.again__name')),
      lists,
      baselines: {
        name: baseline('.again__name'),
        number: baseline('.again__count b'),
        place: baseline('.again__place b'),
        days: baseline('.again__count span'),
      },
    }
  })

for (const at of WIDTHS) {
  /* Twice the letters on a telephone leave the name of the event no room beside the leaf, so it stands under it. */
  const beside = !(at.width === 360 && at.text === 200)

  test(`the names stand on the line of the name of the event, ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, PATH, '.only-run', answers(1, '000001'))
    const alone = await read(page)

    if (beside) {
      expect(Math.abs(alone.only - alone.h1), 'the only one does not begin under the event').toBeLessThanOrEqual(0.5)
      expect(Math.abs(alone.again - alone.h1), 'the next running does not begin under the event').toBeLessThanOrEqual(0.5)
    }

    expect(probe.sideways).toBe(0)
  })

  test(`the next running stands on two lines, the number under the place where there is no room, ${label(at)}`, async ({
    open,
  }) => {
    const { page, probe } = await open(at, PATH, '.again', answers(9, ME))
    const { baselines: on } = await read(page)
    const room = await page.locator('.again').evaluate((box) => box.clientWidth / Number.parseFloat(getComputedStyle(box).fontSize))

    if (Number.isNaN(on.name + on.number + on.place + on.days)) {
      throw notMeasured('the next running is not on the page')
    }

    if (on.number < on.place) {
      expect(room, 'a narrow box keeps the number beside the name').toBeGreaterThan(26)
      expect(Math.abs(on.name - on.number), 'the name and the number are not on one line').toBeLessThanOrEqual(0.5)
      expect(Math.abs(on.place - on.days), 'the place and the days are not on one line').toBeLessThanOrEqual(0.5)
    } else {
      expect(room, 'a wide box puts the number under the place').toBeLessThan(30)
      expect(on.place, 'the number is not under the place').toBeGreaterThan(on.name)
      expect(on.days).toBeGreaterThanOrEqual(on.number - 0.5)
    }

    expect(probe.sideways).toBe(0)
  })

  test(`the faces of a list begin on one pixel, and its names on another, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, PATH, '.club', answers(9, ME))
    const { lists } = await read(page)

    expect(lists.map((one) => one.one)).toEqual(['.worth__list', '.club', '.ran-table'])

    for (const { one, edge, rows } of lists) {
      /* His own run is told in „Tvoj dan", so the ring is asked of the other two; and what is worth remembering is the one
         list that may stand in two columns. */
      expect(rows.length, `${one}: too few to agree`).toBeGreaterThanOrEqual(3)
      expect(rows.some((row) => row.mine), `${one}: his own ring`).toBe(one !== '.worth__list')
      expect(new Set(rows.map((row) => Math.round(row.face))).size, `${one}: the faces do not begin on one line`).toBeLessThanOrEqual(one === '.worth__list' ? 2 : 1)
      expect(new Set(rows.map((row) => Math.round(row.name - row.face))).size, `${one}: the names do not begin on one line`).toBe(1)

      if (one !== '.ran-table') {
        expect(
          Math.abs(Math.min(...rows.map((row) => row.face)) - edge),
          `${one}: the faces do not begin where the heading of the box does`,
        ).toBeLessThanOrEqual(0.5)
      }

      for (const row of rows) {
        expect(row.face - row.ring, `${one}: a ring stands out of the left edge`).toBeGreaterThanOrEqual(edge - 0.5)
      }
    }
  })

  for (const many of [1, 5, 6, 8, 9, 14, 15, 40]) {
    test(`${String(many)} at the finish stand in the order they came in and on nobody, ${label(at)}`, async ({ open }) => {
      const { page, probe } = await open(at, PATH, '.finish__one', answers(many, ME))

      await theyAreIn(page)

      const seen = await page.evaluate(() => {
        const edges = (one: Element) => {
          const { left, right, top, bottom } = one.getBoundingClientRect()

          return { left, right, top, bottom }
        }
        const track = document.querySelector('.finish__track')

        return track === null
          ? null
          : {
              track: edges(track),
              card: edges(track.closest('.profile__card') ?? track),
              ones: [...document.querySelectorAll('.finish__one')].map((one) => {
                const words = one.querySelector('.finish__said')
                const face = one.querySelector('.ran-face')

                return {
                  face: edges(face ?? one),
                  words: words === null || getComputedStyle(words).opacity === '0' ? null : edges(words),
                }
              }),
            }
      })

      if (seen === null || seen.ones.length !== many) {
        throw notMeasured(`the line drew ${String(seen?.ones.length)} of ${String(many)}`)
      }

      const named = seen.ones.filter((one) => one.words !== null).length
      const room = at.width === 360 ? 5 : at.width === 768 ? 8 : 14

      /* Twice the letters may leave less room than the band has, and never more. */
      if (at.text === 100) {
        expect(named, 'the names under the faces').toBe(many > room ? 0 : many)
      }

      const centre = (box: { left: number; right: number }) => (box.left + box.right) / 2

      seen.ones.forEach(({ face, words }, place) => {
        const slower = seen.ones[place + 1]

        if (slower !== undefined) {
          expect(centre(face), 'the faster is not further to the right').toBeGreaterThanOrEqual(centre(slower.face) - SLACK)
        }

        for (const box of words === null ? [face] : [face, words]) {
          expect(box.left, 'somebody stands out of the box').toBeGreaterThanOrEqual(seen.card.left - SLACK)
          expect(box.right, 'somebody stands out of the box').toBeLessThanOrEqual(seen.card.right + SLACK)
          expect(box.top, 'somebody stands over the line').toBeGreaterThanOrEqual(seen.track.top - SLACK)
          expect(box.bottom, 'somebody stands under the line').toBeLessThanOrEqual(seen.track.bottom + SLACK)
        }

        if (words === null) {
          return
        }

        for (const other of seen.ones.slice(place + 1)) {
          for (const box of other.words === null ? [other.face] : [other.face, other.words]) {
            for (const his of [face, words]) {
              const apart =
                his.right <= box.left + SLACK || box.right <= his.left + SLACK || his.bottom <= box.top + SLACK || box.bottom <= his.top + SLACK

              expect(apart, 'somebody stands on another').toBe(true)
            }
          }
        }
      })

      expect(probe.sideways).toBe(0)
    })
  }
}

for (const at of WIDTHS) {
  test(`a year of the club that leads to its running is enough for a finger and looks as the year of the page does, ${label(at)}`, async ({ open }) => {
    /* The page of the year before, so the last column, whose cell has no padding on its outer side, is a link. */
    const { page } = await open(at, '/sr/kalendar/nasa-trka-2026', '.club__year', answers(9, ME))
    const years = await page.locator('.club thead').evaluate((head) => {
      const here = head.querySelector('.club__here')
      const edge = head.closest('table')?.getBoundingClientRect().right ?? Number.NaN

      return [...head.querySelectorAll('.club__year')].map((one) => {
        const box = one.getBoundingClientRect()
        const cell = one.parentElement?.getBoundingClientRect()

        return {
          width: box.width,
          height: box.height,
          out: box.right - edge,
          fills: box.width - (cell?.width ?? Number.NaN),
          line: getComputedStyle(one).textDecorationLine,
          as: here === null ? null : [one, here].map((of) => getComputedStyle(of).fontSize + getComputedStyle(of).fontWeight),
        }
      })
    })

    expect(years).toHaveLength(2)

    for (const one of years) {
      expect(Math.min(one.width, one.height), 'WCAG 2.2 SC 2.5.8').toBeGreaterThanOrEqual(24)
      expect(one.out, 'past the table it stands in').toBeLessThanOrEqual(SLACK)
      expect(Math.abs(one.fills), 'as wide as its column').toBeLessThanOrEqual(SLACK)
      expect(one.line).toBe('none')
      expect(new Set(one.as).size).toBe(1)
    }
  })
}

/* Six years and a long surname leave the last column the least room, on the page of a race still ahead read by somebody
   who is told nothing of who is going, where that column is a link. */
const LONG_AGO = [2022, 2023, 2024].map((year, at) => event(2 + at, year, at === 0 ? null : 1 + at))
const SIX: Answers = {
  ...answers(9, null),
  '/api/events': [...LONG_AGO, { ...event(5, 2025, 4) }, ...EVENTS.slice(1)],
  '/api/races': [...LONG_AGO.map((one) => race(one.id * 10, one)), ...RACES],
  '/api/results': [2022, 2023, 2024, 2025, 2026].flatMap((year, of) =>
    [0, 1, 2].map((who) => {
      const of_ = [...LONG_AGO, ...EVENTS].find((one) => one.slug.endsWith(String(year))) ?? event(0, year, null)

      return {
        ...run(500 + of * 10 + who, who, 2026, 6000 + who * 60),
        raceId: of_.id * 10,
        eventSlug: of_.slug,
        date: of_.date,
        runner: { firstName: 'Aleksandra', lastName: 'Hadživukašinović', gender: 'F', ageBand: null, beginner: null, photo: null },
      }
    }),
  ),
}

for (const at of WIDTHS) {
  test(`the last year of a long club is enough for a finger beside a long surname, ${label(at)}`, async ({ open }) => {
    /* The page of the race still ahead, whose own year has no column. */
    const { page, probe } = await open(at, '/sr/kalendar/nasa-trka-2028', '.club__year', SIX)
    const widths = await page
      .locator('.club thead th:last-child > .club__year')
      .evaluateAll((years) => years.map((one) => one.getBoundingClientRect().width))

    if (widths.length !== 1) {
      throw notMeasured('the last column of the club is not a link')
    }

    expect(widths[0], 'WCAG 2.2 SC 2.5.8').toBeGreaterThanOrEqual(24)
    expect(probe.sideways).toBe(0)
  })
}

for (const at of WIDTHS) {
  test(`what a deletion has not yet said takes no room between the boxes, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, PATH, '.only-run', answers(1, '000001'))
    const read = await page.locator('.event-page__stack').evaluate((stack) => {
      const drawn = [...stack.children].filter((one) => !one.matches('[role="status"]:empty'))
      const [head, next] = drawn.map((one) => one.getBoundingClientRect())

      return {
        waiting: stack.querySelectorAll(':scope > [role="status"]:empty').length,
        gap: (next?.top ?? Number.NaN) - (head?.bottom ?? Number.NaN),
        set: Number.parseFloat(getComputedStyle(stack).rowGap),
      }
    })

    if (read.waiting !== 1) {
      throw notMeasured('the place where a deletion is said is not on the page')
    }

    expect(Math.abs(read.gap - read.set), 'an empty place stands between the head and the first box').toBeLessThanOrEqual(0.5)
  })
}

/** A photograph of one blue, so that a gold pixel over it can only be the ring. */
const PHOTOGRAPH = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#0040ff"/></svg>')}`

/*
 * THE READER'S RING IS SEEN, WHETHER HE HAS A PHOTOGRAPH OR NOT, in the two lists of a box. Asked of what Chrome painted
 * and not of what the sheet says: a ring the circle paints on itself lies under its photograph, and every computed value
 * of it reads the same. The four pixels are one inside of the edge of the circle, at its four ends.
 */
for (const at of WIDTHS.filter((one) => one.text === 100 && one.width !== 768)) {
  for (const [photo, list] of [PHOTOGRAPH, null].flatMap((one) => [[one, '.club'], [one, '.worth__list']] as const)) {
    test(`the gold ring of the reader's own is painted ${photo === null ? 'round his letters' : 'over his photograph'} in ${list}, ${label(at)}`, async ({
      open,
    }) => {
      const mine = '000001'
      const { page } = await open(at, PATH, list, {
        ...answers(9, mine),
        '/api/competitors': PEOPLE.map((one) => ({
          ...one,
          profileHidden: false,
          photo,
          crop: null,
          smallPhoto: null,
        })),
      })

      await theyAreIn(page)

      const gold = await page.evaluate(() => {
        const probe = document.body.appendChild(document.createElement('i'))

        probe.style.color = 'var(--gold-button)'

        const colour = getComputedStyle(probe).color

        probe.remove()

        return (colour.match(/\d+/g) ?? []).slice(0, 3).map(Number)
      })

      /* In the box of what is worth remembering the reader stands only where his day says nothing of its own, which takes a
         weekend of two races; the class his face would wear is put on the first one there by hand. */
      if (list === '.worth__list') {
        await page.locator(`${list} .ran-face`).first().evaluate((face) => face.classList.add('ran-face--me'))
      }

      const circle = page.locator(`${list} .ran-face--me .portrait`).first()

      if ((await circle.count()) === 0) {
        throw notMeasured(`${list} does not show the reader`)
      }

      /* The photograph is on the circle where the case says it has one, or the case measures the other thing. */
      await expect(circle.locator('img')).toHaveCount(photo === null ? 0 : 1)
      if (photo !== null) {
        await expect.poll(() => circle.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
      }

      /* The ring is a layer over the circle, so the circle has to be what that layer is laid against. */
      await expect(circle).toHaveCSS('position', 'relative')

      const drawn = readPng(await circle.screenshot())
      const middle = Math.floor(drawn.width / 2)
      const ends: [number, number][] = [
        [middle, 1],
        [middle, drawn.height - 2],
        [1, middle],
        [drawn.width - 2, middle],
      ]

      for (const [x, y] of ends) {
        const seen = drawn.at(x, y)

        expect(
          Math.max(...seen.map((part, of) => Math.abs(part - (gold[of] ?? 0)))),
          `${list}: at ${String(x)}, ${String(y)} of the circle stands ${seen.join()} and not the gold`,
        ).toBeLessThanOrEqual(40)
      }

      /* And round nobody else's: at the same four places of the other circles of the list there is no gold. */
      const others = await page.locator(`${list} .ran-face:not(.ran-face--me) .portrait`).all()

      if (list === '.club' && others.length === 0) {
        throw notMeasured(`${list} shows nobody beside the reader`)
      }

      for (const other of others.slice(0, 3)) {
        const its = readPng(await other.screenshot())
        const [half, deep] = [Math.floor(its.width / 2), its.height]

        for (const [x, y] of [[half, 1], [half, deep - 2], [1, half], [its.width - 2, half]] as const) {
          expect(
            Math.max(...its.at(x, y).map((part, of) => Math.abs(part - (gold[of] ?? 0)))),
            `${list}: the circle of somebody else stands in gold at ${String(x)}, ${String(y)}`,
          ).toBeGreaterThan(40)
        }
      }
    })
  }
}

test.describe('what is said of a deletion', () => {
  for (const at of WIDTHS) {
    for (const [who, me] of [['the member from the box of his run', '000001'], ['the superadmin from the rows', null]] as const) {
      test(`is on the screen once ${who} has deleted it, ${label(at)}`, async ({ open }) => {
        const { page } = await open({ ...at, height: at.width === 360 ? 740 : 800 }, PATH, me === null ? '.ran-table' : '.only-run', {
          ...answers(me === null ? 9 : 1, me),
          ...(me === null
            ? { '/api/me': { role: 'superadmin', account: 2, mailLanguage: 'sr', seasonsOpenForAReport: [2027] } }
            : {}),
        })

        await page.route('**/api/**', (route) =>
          route.request().method() === 'DELETE' ? route.fulfill({ status: 204 }) : route.fallback(),
        )
        const from = page.locator(me === null ? '.ran-table' : '.only-run')

        await from.getByRole('button', { name: /^Obriši: / }).first().click()
        await page.getByRole('dialog').getByRole('button', { name: /Obriši/ }).click()

        const words = page.getByText('Rezultat je obrisan.')

        await expect(words).toBeVisible()
        /* All of it, but for the part of a pixel a scroll leaves. */
        await expect(words).toBeInViewport({ ratio: 0.99 })
      })
    }
  }
})

/* A member whose fee has lapsed has nothing to press beside his run, and the box keeps no room for it: under its last
   words stands its own padding and nothing more. */
test.describe('his day with nothing to press', () => {
  for (const at of WIDTHS.filter((one) => one.text === 100)) {
    test(`keeps no room for buttons, ${label(at)}`, async ({ open }) => {
      const { page } = await open(at, PATH, '.my-day', answers(9, '000001', false))

      await expect(page.locator('.my-day .button--cta')).toHaveCount(0)

      const under = await page.locator('.my-day').evaluate((card) => {
        const style = getComputedStyle(card)
        const lowest = Math.max(
          ...[...card.children].filter((one) => one.checkVisibility() && one.childElementCount + (one.textContent ?? '').length > 0).map((one) => one.getBoundingClientRect().bottom),
        )

        return {
          room: Math.round(card.getBoundingClientRect().bottom - lowest),
          own: Math.round(parseFloat(style.paddingBottom) + parseFloat(style.borderBottomWidth)),
        }
      })

      expect(under.room).toBe(under.own)
    })
  }
})
