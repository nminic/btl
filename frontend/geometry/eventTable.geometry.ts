import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'
import { label, LATER_THAN_THE_SECOND_PRESS, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE SCREEN „DOGAĐAJI”, PHASE 1, ASKED OF CHROME (the plan of 20.12.2026, „Kriterijumi prihvatanja”, G01: „Ikonice
 * Akcija staju u svim nivoima, simbol centriran do 0,5 px; nijedna radnja nije skraćena; nema bočnog klizanja”, and the
 * brief of the phase: „rezerva akcije najmanje 8 px; podredovi poravnati do 1 px; centriranje do 0,5 px; brojevi na
 * telefonu isti kao na računaru”).
 *
 * 1. **Every row is one line of its own height**: an event and a race 38px, a result 34px (the plan, „Red događaja i
 *    red trke su visoki 38 px, red rezultata 34 px”), and in a row every cell's words stand on one middle, to a pixel.
 * 2. **No action is cut, and each leaves at least 8px to the edge of its cell**, on Serbian and English, at 1280 and
 *    1366, the longest names of the sample included.
 * 3. **Every symbol of „Akcije” is centred by the box of its drawing** in the box of its button, to half a pixel.
 * 4. **The page never scrolls sideways**, and below about 1040px of content the rows are cards that say the same
 *    numbers as the table.
 *
 * A picture of every screen is kept beside the report of the phase only when `BTL_EVENTS_PICTURES` names a folder.
 */

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

const PICTURES = process.env.BTL_EVENTS_PICTURES

/** Every answer of the sample, under the address it answers (`roster.geometry.ts`). */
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

const SAMPLE: Answers = {
  ...everyAnswer(),
  '/api/frozen-seasons': [],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
}

type Served = Record<string, unknown> & { id: number; name: string; city: string; date: string }

const EVENTS: Served[] = JSON.parse(readFileSync(join(MOCK, 'events.json'), 'utf-8'))
const RACES: Served[] = JSON.parse(readFileSync(join(MOCK, 'races.json'), 'utf-8'))
const RUNNERS: Record<string, unknown>[] = JSON.parse(readFileSync(join(MOCK, 'results/runners.json'), 'utf-8'))

/** The longest names an event and its town can carry, on every event. */
const LONG_EVENTS = EVENTS.map((one) => ({ ...one, name: `${one.name} Ultra Trail Fruška gora Memorijal`, city: 'Sremski Karlovci' }))

/** The widest data the sample can carry: the longest names of an event, a race, a town and a member, on every row. */
const LONG: Answers = {
  ...SAMPLE,
  '/api/events': LONG_EVENTS,
  '/api/races': RACES.map((one) => ({ ...one, name: `${one.name} Ultra Trail Fruška gora Memorijal 108K` })),
  '/api/results/runners': RUNNERS.map((one) => ({ ...one, lastName: 'Karađorđević-Obrenović-Hadživukašinović' })),
}

const DESKTOPS: { at: At; name: string }[] = [
  { at: { width: 1280, text: 100, height: 800 }, name: '1280x800' },
  { at: { width: 1366, text: 100, height: 768 }, name: '1366x768' },
]

/* „Događaji”, named in the address: since phase 2 the screen opens on „Zahteva akciju” where something waits, and the
   sample holds comments waiting (the plan: „Ekran se otvara na „Zahteva akciju” kad nešto čeka”). */
const LANGUAGES = [
  { path: '/sr/administracija/dogadjaji?prikaz=dogadjaji', unfold: /^Raširi/, add: /^\+ Rezultat/, language: 'sr' },
  { path: '/en/administracija/dogadjaji?prikaz=dogadjaji', unfold: /^Expand/, add: /^\+ Result/, language: 'en' },
] as const

const READY = '.event-table__table tbody tr'

/** Unfolds the first event of the page that has a result, and opens the row that enters a result under its first race. */
async function unfoldTheFirst(page: Page, unfold: RegExp, add: RegExp): Promise<void> {
  const first = page.locator('.event-table__row--event').filter({ hasText: /· [1-9]\d* (rezultat|result)/ }).first()

  await first.getByRole('button', { name: unfold }).click()
  await expect(page.locator('.event-table__row--race').first()).toBeVisible()
  await page.locator('.event-table__row--race').filter({ hasText: /[1-9]\d* (rezultat|result)/ }).first().getByRole('button', { name: add }).click()
  await expect(page.locator('.event-table__row--entry')).toHaveCount(1)
  await page.mouse.move(1, 1)
}

/** What every row of the table says of its height, its middles, the room its actions leave and its symbols. */
async function readTheRows(page: Page) {
  return page.evaluate(() => {
    /* The row being entered and the sentence of the season above it are not rows of the list. */
    const rows = [...document.querySelectorAll('.event-table__table tbody tr:not(.event-table__row--entry):not(.event-table__row--season)')]

    return rows.map((row) => {
      const kind = row.classList.contains('event-table__row--event')
        ? 'event'
        : row.classList.contains('event-table__row--race')
          ? 'race'
          : 'result'
      /* The middle of the words of every cell that holds any, as the eye reads a line. */
      const middles = [...row.querySelectorAll('td')]
        .map((cell) => {
          const range = document.createRange()

          range.selectNodeContents(cell)

          const boxes = [...range.getClientRects()].filter((one) => one.height > 0 && one.width > 0)

          return boxes.length === 0 ? null : (Math.min(...boxes.map((one) => one.top)) + Math.max(...boxes.map((one) => one.bottom))) / 2
        })
        .filter((one): one is number => one !== null)
      const spare: { room: number; words: string }[] = []
      const cut: string[] = []

      for (const cell of row.querySelectorAll('td')) {
        const style = getComputedStyle(cell)
        const inner = cell.getBoundingClientRect().right - parseFloat(style.paddingRight)

        for (const one of cell.querySelectorAll('.event-table__link, .event-table__time, .event-table__icon')) {
          if (one instanceof HTMLElement && one.scrollWidth > one.clientWidth + 0.5) {
            cut.push(one.textContent ?? '')
          }

          spare.push({ room: inner - one.getBoundingClientRect().right, words: one.getAttribute('aria-label') ?? one.textContent ?? '' })
        }
      }

      const symbols = [...row.querySelectorAll('.event-table__icon')].map((button) => {
        const svg = button.querySelector('svg')
        const box = button.getBoundingClientRect()

        if (!(svg instanceof SVGGraphicsElement)) {
          return { x: Infinity, y: Infinity }
        }

        const drawn = svg.getBBox()
        const matrix = svg.getScreenCTM()
        const left = (matrix?.a ?? 1) * drawn.x + (matrix?.e ?? 0)
        const top = (matrix?.d ?? 1) * drawn.y + (matrix?.f ?? 0)
        const width = (matrix?.a ?? 1) * drawn.width
        const height = (matrix?.d ?? 1) * drawn.height

        return { x: left + width / 2 - (box.left + box.width / 2), y: top + height / 2 - (box.top + box.height / 2) }
      })

      return { kind, height: row.getBoundingClientRect().height, middles, spare, cut, symbols }
    })
  })
}

/** The numbers a screen says of every event, race and result, read off the words of the column „Rezultati”. */
async function theNumbers(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('.event-table__results')].map((cell) =>
      [...(cell.textContent ?? '').matchAll(/\d+(?:[:.,]\d+)*/g)].map((one) => one[0]).join(' '),
    ),
  )
}

for (const { at, name } of DESKTOPS) {
  for (const { path, unfold, add, language } of LANGUAGES) {
    for (const [what, answers] of [
      ['the sample', SAMPLE],
      ['the longest names', LONG],
    ] as const) {
      test(`the events stand in one line a row with room for every action, ${language}, ${what}, at ${label(at)}`, async ({ open }) => {
        const { page, probe } = await open(at, path, READY, answers)

        await unfoldTheFirst(page, unfold, add)

        expect(probe.sideways, 'the page scrolls sideways').toBe(0)
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)

        const rows = await readTheRows(page)

        expect(rows.filter((row) => row.kind === 'event').length, 'a page of fifty events').toBe(50)
        expect(rows.some((row) => row.kind === 'result'), 'the unfolded event shows its results').toBe(true)

        for (const row of rows) {
          const tall = row.kind === 'result' ? 34 : 38

          expect(Math.abs(row.height - tall), `a row of ${row.kind} ${row.height}px tall`).toBeLessThanOrEqual(0.5)
          expect(Math.max(...row.middles) - Math.min(...row.middles), `the words of a row of ${row.kind} on one middle`).toBeLessThanOrEqual(1)
          expect(row.cut, 'an action is cut').toEqual([])

          for (const one of row.spare) {
            expect(one.room, `„${one.words}” leaves ${one.room.toFixed(1)}px in its cell`).toBeGreaterThanOrEqual(8)
          }

          for (const one of row.symbols) {
            expect(Math.abs(one.x), 'the symbol stands off the middle of its button, across').toBeLessThanOrEqual(0.5)
            expect(Math.abs(one.y), 'the symbol stands off the middle of its button, down').toBeLessThanOrEqual(0.5)
          }
        }

        if (PICTURES !== undefined && what === 'the sample') {
          mkdirSync(PICTURES, { recursive: true })
          await page.screenshot({ path: join(PICTURES, `dogadjaji-${language}-${name}.png`) })
        }
      })
    }
  }
}

const NARROW: At[] = [
  { width: 768, text: 100, height: 1024 },
  { width: 360, text: 100, height: 812 },
  { width: 360, text: 200, height: 812 },
]

for (const at of NARROW) {
  for (const { path, unfold, add, language } of LANGUAGES) {
    test(`the events are cards below about 1040px of content and say the numbers of the table, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page, probe } = await open(at, path, READY, SAMPLE)

      await unfoldTheFirst(page, unfold, add)

      expect(probe.sideways, 'the page scrolls sideways').toBe(0)

      const shape = await page.evaluate(() => {
        const box = document.querySelector('.event-table__frame')
        const row = document.querySelector('.event-table__table tbody tr')

        return {
          content: box?.getBoundingClientRect().width ?? 0,
          row: row === null ? '' : getComputedStyle(row).display,
          words: [...document.querySelectorAll('.event-table__icon-word')].filter((one) => one.getBoundingClientRect().width > 0).length,
          clipped: [...document.querySelectorAll('.event-table__icon, .event-table__link, .event-table__time')]
            .filter((one) => one instanceof HTMLElement && one.scrollWidth > one.clientWidth + 0.5)
            .map((one) => one.textContent),
          /* How far the drawn symbol of each action stands off the middle of its control, down: across it the words
             stand beside it (owner, 20.12.2026: measured at 360px as well; review of PR 941, N2). */
          off: [...document.querySelectorAll('.event-table__icon')].flatMap((button) => {
            const svg = button.querySelector('svg')
            const box = button.getBoundingClientRect()

            if (!(svg instanceof SVGGraphicsElement) || box.height === 0) {
              return []
            }

            const drawn = svg.getBBox()
            const matrix = svg.getScreenCTM()
            const top = (matrix?.d ?? 1) * drawn.y + (matrix?.f ?? 0)

            return [Math.abs(top + ((matrix?.d ?? 1) * drawn.height) / 2 - (box.top + box.height / 2))]
          }),
        }
      })

      expect(shape.off.length, 'no symbol of an action was measured').toBeGreaterThan(0)
      expect(Math.max(...shape.off), 'a symbol stands off the middle of its control, down').toBeLessThanOrEqual(0.5)
      expect(shape.content, 'the content is narrower than the table needs').toBeLessThan(1040)
      expect(shape.row, 'a row is a card, not a row of a table').not.toBe('table-row')
      expect(shape.words, 'an action of a card carries its words').toBeGreaterThan(0)
      expect(shape.clipped, 'an action of a card is cut').toEqual([])

      if (PICTURES !== undefined) {
        mkdirSync(PICTURES, { recursive: true })
        await page.screenshot({ path: join(PICTURES, `kartice-${language}-${at.width}-${at.text}.png`), fullPage: false })
      }
    })
  }
}

/* THE MARK „NEBODOVANA TRKA” BESIDE THE NAME (owner, 21.12.2026, PDL „Događaji faza 4 (prelaz)”, (a): „Tabela Događaja nosi
   sitnu sivu oznaku „nebodovan” uz naziv događaja čije se trke ne boduju”), asked on every event of a page by serving every
   event as unscored, with the longest names of the sample: on a desktop the row keeps its one line and its height and the
   name is what is cut, never the mark; on a card the name wraps and the mark stands whole beside it, inside the card. Nothing scrolls sideways at any of the three widths. */
/* The words of the mark are read from the dictionary, key `eventTable.unscoredMark`, never written here: the case measures the
   mark the portal draws, whatever the owner's words for it are. */
interface TheWordsOfTheMark {
  eventTable: { unscoredMark: string }
  event: { kind: { unscored: string } }
}
const wordsOf = (code: 'sr' | 'en'): TheWordsOfTheMark =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../src/i18n/${code}.json`, import.meta.url)), 'utf-8'))
const DICTIONARY = { sr: wordsOf('sr'), en: wordsOf('en') }
const UNSCORED_MARK = { sr: DICTIONARY.sr.eventTable.unscoredMark, en: DICTIONARY.en.eventTable.unscoredMark }
/* `event.kind.unscored` is the NAME of the kind, which the mark replaced beside the name of an event (PDL, (a)). */
const UNSCORED_KIND_NAME = { sr: DICTIONARY.sr.event.kind.unscored, en: DICTIONARY.en.event.kind.unscored }

const ALL_UNSCORED: Answers = {
  ...LONG,
  '/api/events': LONG_EVENTS.map((one) => ({ ...one, kind: 'unscored' })),
}

for (const at of [{ width: 1280, text: 100, height: 800 }, ...NARROW] satisfies At[]) {
  for (const { path, language } of LANGUAGES) {
    test(`the mark of an unscored event stands whole beside the longest name, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page, probe } = await open(at, path, READY, ALL_UNSCORED)

      expect(probe.sideways, 'the page scrolls sideways').toBe(0)

      const seen = await page.evaluate(() =>
        [...document.querySelectorAll('.event-table__row--event')].map((row) => {
          const mark = row.querySelector('.event-table__unscored')
          const name = row.querySelector('.event-table__open')
          const cell = row.querySelector('td.event-table__name')

          if (!(mark instanceof HTMLElement) || !(name instanceof HTMLElement) || !(cell instanceof HTMLElement)) {
            return null
          }

          const box = mark.getBoundingClientRect()
          const room = cell.getBoundingClientRect()
          const style = getComputedStyle(cell)

          return {
            words: mark.textContent ?? '',
            width: box.width,
            whole: mark.scrollWidth <= mark.clientWidth + 0.5,
            inside: box.right <= room.right - parseFloat(style.paddingRight) + 0.5 && box.left >= room.left - 0.5,
            nameCut: name.scrollWidth > name.clientWidth + 0.5,
            height: row.getBoundingClientRect().height,
            table: getComputedStyle(row).display === 'table-row',
          }
        }),
      )

      expect(seen.length, 'a page of events').toBeGreaterThan(0)

      for (const one of seen) {
        expect(one, 'an event served as unscored draws no mark').not.toBeNull()
        expect(one?.words).toBe(UNSCORED_MARK[language])
        expect(one?.words, 'the mark is the name of the kind, not the small mark').not.toBe(UNSCORED_KIND_NAME[language])
        expect(one?.width, 'the mark draws no box').toBeGreaterThan(0)
        expect(one?.whole, 'the mark is cut').toBe(true)
        expect(one?.inside, 'the mark stands outside its cell').toBe(true)

        if (one?.table === true) {
          expect(Math.abs((one?.height ?? 0) - 38), 'a row of an event with the mark is not 38px tall').toBeLessThanOrEqual(0.5)
        }
      }

      if (at.width === 1280) {
        expect(seen.some((one) => one?.nameCut === true), 'no longest name gave way to the mark').toBe(true)
      }
    })
  }
}

test('a card says the same numbers as the table, sr, at 360px against 1280px', async ({ open }) => {
  const wide = await open({ width: 1280, text: 100, height: 800 }, LANGUAGES[0].path, READY, SAMPLE)

  await unfoldTheFirst(wide.page, LANGUAGES[0].unfold, LANGUAGES[0].add)

  const onTheComputer = await theNumbers(wide.page)
  const narrow = await open({ width: 360, text: 100, height: 812 }, LANGUAGES[0].path, READY, SAMPLE)

  await unfoldTheFirst(narrow.page, LANGUAGES[0].unfold, LANGUAGES[0].add)

  expect(await theNumbers(narrow.page)).toEqual(onTheComputer)
  expect(onTheComputer.length, 'numbers were read').toBeGreaterThan(50)
})

/**
 * THE ROW THAT ENTERS A RESULT, ON A FREE RACE: the member and the six small boxes (the course and the three of the
 * time, owner, 20.12.2026: „tri mala polja koja se prelaze tabom”). Every race of the sample is served as a free one,
 * which is the widest row the screen draws.
 */
const FREE: Answers = { ...LONG, '/api/races': RACES.map((one) => ({ ...one, kind: 'free' })) }

/** The boxes of the open row: where each stands, and the sentences read out for them. */
async function theBoxesOfTheEntry(page: Page) {
  return page.evaluate(() => {
    const inputs = [...document.querySelectorAll('.event-table__entry input')].filter((one) => one instanceof HTMLInputElement)
    const tops = inputs.map((one) => one.getBoundingClientRect().top)

    return {
      count: inputs.length,
      names: inputs.map((one) => one.closest('label')?.querySelector('.event-table__figure-word')?.textContent ?? one.getAttribute('aria-label') ?? ''),
      spread: Math.max(...tops) - Math.min(...tops),
      overshoot: Math.max(...inputs.map((one) => one.getBoundingClientRect().right)) - document.documentElement.clientWidth,
      undershoot: Math.min(...inputs.map((one) => one.getBoundingClientRect().left)),
      small: inputs.filter((one) => one.getBoundingClientRect().width < 20).length,
    }
  })
}

test('the row of a free race stands in one line on 1280px, six small boxes after the member, sr', async ({ open }) => {
  const { page, probe } = await open({ width: 1280, text: 100, height: 800 }, LANGUAGES[0].path, READY, FREE)

  await unfoldTheFirst(page, LANGUAGES[0].unfold, LANGUAGES[0].add)

  const boxes = await theBoxesOfTheEntry(page)

  expect(probe.sideways, 'the page scrolls sideways').toBe(0)
  expect(boxes.count, 'the member and six boxes').toBe(7)
  expect(boxes.names.slice(1), 'the boxes of a free race, in the order of the event page').toEqual([
    'Pređeno (km)',
    'Uspon (m)',
    'Spust (m)',
    'Sati',
    'Minuti',
    'Sekunde',
  ])
  expect(boxes.spread, 'the boxes stand on one line').toBeLessThanOrEqual(1)
  expect(boxes.small, 'a box too narrow to read').toBe(0)
})

for (const at of NARROW.slice(1)) {
  test(`the row of a free race keeps its six boxes inside the screen, one under another, at ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, LANGUAGES[0].path, READY, FREE)

    await unfoldTheFirst(page, LANGUAGES[0].unfold, LANGUAGES[0].add)

    const boxes = await theBoxesOfTheEntry(page)

    expect(probe.sideways, 'the page scrolls sideways').toBe(0)
    expect(boxes.count).toBe(7)
    expect(boxes.overshoot, 'a box leaves the screen on the right').toBeLessThanOrEqual(0)
    expect(boxes.undershoot, 'a box leaves the screen on the left').toBeGreaterThanOrEqual(0)
  })
}

/**
 * PHASE 2: THE WORK LIST AND ITS WINDOWS (the plan of 20.12.2026, „Faza 2: radna lista”), measured on the same three
 * rules as the list: one line a row, every action whole with 8px of room, and nothing sideways; and a window that stays
 * inside the screen at every width. The sample waits with every kind: reports at two races of one event, a correction of a
 * counted result, a new race under the event its member chose and one on its own day, and a comment.
 */
const RESULTS: Record<string, unknown>[] = JSON.parse(readFileSync(join(MOCK, 'results.json'), 'utf-8'))
const VERIFICATION: Record<string, unknown>[] = JSON.parse(readFileSync(join(MOCK, 'verification.json'), 'utf-8'))
const COMMENT = VERIFICATION.filter((one) => one.queue === 'comments')[0]
const RACED = RACES.filter((race) => race.date < '2026-09-01' && RESULTS.some((one) => one.raceId === race.id))
const FIRST_RACE = RACED[0]
const COUNTED = RESULTS.find((one) => one.raceId === FIRST_RACE?.id)

function waiting(over: Record<string, unknown>): Record<string, unknown> {
  return {
    ...COMMENT,
    queue: 'results',
    kind: '',
    subjectId: '',
    body: '',
    raceKind: 'length',
    distanceKm: 21.1,
    ascentM: 250,
    descentM: 250,
    seconds: 6300,
    eventKind: 'race',
    ...over,
  }
}

const WORK_LIST = [
  waiting({ id: '9001', date: '2026-09-10', memberNumber: '000003', who: 'Milica Pavlović', subject: FIRST_RACE?.name, raceId: FIRST_RACE?.id, raceDate: FIRST_RACE?.date }),
  waiting({ id: '9002', date: '2026-09-11', memberNumber: '000004', who: 'Stefan Đorđević', subject: FIRST_RACE?.name, raceId: FIRST_RACE?.id, raceDate: FIRST_RACE?.date }),
  waiting({
    id: '9003',
    date: '2026-09-09',
    kind: 'correction',
    memberNumber: COUNTED?.memberNumber,
    who: 'Nikola Ilić',
    subject: FIRST_RACE?.name,
    raceId: FIRST_RACE?.id,
    raceDate: FIRST_RACE?.date,
    seconds: 6400,
  }),
  waiting({ id: '9004', date: '2026-09-12', memberNumber: '000005', who: 'Luka Marić', subject: 'Zimska trka Zemunski kej', eventName: 'Zimska trka Zemunski kej', raceId: null, raceDate: '2026-09-05', city: 'Beograd', country: 'RS' }),
  waiting({ id: '9005', date: '2026-09-13', memberNumber: '000006', who: 'Jelena Marković', subject: 'Nova trka 10 km', eventId: FIRST_RACE?.eventId, eventName: 'x', raceId: null, raceDate: FIRST_RACE?.date }),
  { ...COMMENT, id: '9006', date: '2026-09-14', subjectId: String(FIRST_RACE?.eventId) },
]

const WORK: Answers = { ...SAMPLE, '/api/verification': WORK_LIST }
const WORK_LONG: Answers = { ...LONG, '/api/verification': WORK_LIST }
const WORK_PATHS = [
  { path: '/sr/administracija/dogadjaji?prikaz=akcija', language: 'sr', approve: /^Odobri prijavu/ },
  { path: '/en/administracija/dogadjaji?prikaz=akcija', language: 'en', approve: /^Approve the report/ },
] as const

for (const { at, name } of DESKTOPS) {
  for (const { path, language } of WORK_PATHS) {
    for (const [what, answers] of [
      ['the sample', WORK],
      ['the longest names', WORK_LONG],
    ] as const) {
      test(`the work list stands in one line a row with room for every action, ${language}, ${what}, at ${label(at)}`, async ({ open }) => {
        const { page, probe } = await open(at, path, READY, answers)

        await page.mouse.move(1, 1)
        expect(probe.sideways, 'the page scrolls sideways').toBe(0)

        const rows = await readTheRows(page)

        expect(rows.filter((row) => row.kind === 'result').length, 'the runs that wait, under their races').toBe(3)

        for (const row of rows) {
          const tall = row.kind === 'result' ? 34 : 38

          expect(Math.abs(row.height - tall), `a row of ${row.kind} ${row.height}px tall`).toBeLessThanOrEqual(0.5)
          expect(Math.max(...row.middles) - Math.min(...row.middles), `the words of a row of ${row.kind} on one middle`).toBeLessThanOrEqual(1)
          expect(row.cut, 'an action is cut').toEqual([])

          for (const one of row.spare) {
            expect(one.room, `„${one.words}” leaves ${one.room.toFixed(1)}px in its cell`).toBeGreaterThanOrEqual(8)
          }
        }

        if (PICTURES !== undefined && what === 'the sample') {
          mkdirSync(PICTURES, { recursive: true })
          await page.screenshot({ path: join(PICTURES, `radna-lista-${language}-${name}.png`) })
        }
      })
    }
  }
}

for (const at of [{ width: 1280, text: 100, height: 800 }, ...NARROW] satisfies At[]) {
  for (const { path, language, approve } of WORK_PATHS) {
    test(`the work list and the window of a report stay inside the screen, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page, probe } = await open(at, path, READY, WORK)

      expect(probe.sideways, 'the page scrolls sideways').toBe(0)

      const clipped = await page.evaluate(() =>
        [...document.querySelectorAll('.event-table__link, .filter-row__kind')]
          .filter((one) => one instanceof HTMLElement && one.scrollWidth > one.clientWidth + 0.5)
          .map((one) => one.textContent),
      )

      expect(clipped, 'an action or a kind is cut').toEqual([])

      await page.getByRole('button', { name: approve }).first().click()

      const dialog = page.getByRole('dialog')

      await expect(dialog).toBeVisible()

      const box = await dialog.evaluate((one) => {
        const rect = one.getBoundingClientRect()

        return {
          left: rect.left,
          right: rect.right,
          width: document.documentElement.clientWidth,
          inner: one.scrollWidth - one.clientWidth,
          /* What reaches past the window's right edge, named, so a window that scrolls says why. */
          past: [...one.querySelectorAll('*')]
            .filter((inside) => inside.getBoundingClientRect().right > rect.right + 0.5)
            .map((inside) => `${inside.tagName.toLowerCase()}.${inside.className}: ${(inside.textContent ?? '').slice(0, 40)}`),
        }
      })

      expect(box.left, 'the window leaves the screen on the left').toBeGreaterThanOrEqual(0)
      expect(box.right, 'the window leaves the screen on the right').toBeLessThanOrEqual(box.width + 0.5)
      expect(box.past, 'something reaches past the window').toEqual([])
      expect(box.inner, 'the window scrolls sideways').toBeLessThanOrEqual(0)
      expect(probe.sideways, 'the page scrolls sideways under the window').toBe(0)

      if (PICTURES !== undefined) {
        mkdirSync(PICTURES, { recursive: true })
        await page.screenshot({ path: join(PICTURES, `prozor-${language}-${at.width}-${at.text}.png`) })
      }
    })
  }
}

/**
 * PHASE 3: THE WINDOW OF EVERY COMMENT OF AN EVENT (the plan of 20.12.2026, „Faza 3: komentari”; PDL „Događaji faza 3
 * (komentari)”, (c)), opened from the screen „Događaji” with a comment waiting and the published under it: the window
 * stays inside the screen at every width, nothing reaches past it, nothing in it scrolls sideways and no action is cut,
 * with the sample and with the longest name and the longest word a comment can carry.
 */
const COMMENTS: Record<string, unknown>[] = JSON.parse(readFileSync(join(MOCK, 'comments.json'), 'utf-8'))
/* The first event of the sample, one of three of its year, so it stands on the first page of „Prošli”. */
const OF_THE_EVENT = EVENTS.find((one) => one.id === 1)
const ALL_COMMENTS_PATHS = [
  { path: `/sr/administracija/dogadjaji?prikaz=dogadjaji&godina=${String(OF_THE_EVENT?.date.slice(0, 4))}`, language: 'sr' },
  { path: `/en/administracija/dogadjaji?prikaz=dogadjaji&godina=${String(OF_THE_EVENT?.date.slice(0, 4))}`, language: 'en' },
] as const
/* Every published comment of the sample put on that event, and one comment of it waiting, so the window holds both kinds. */
const ON_THE_EVENT = COMMENTS.map((one): Record<string, unknown> => ({ ...one, eventId: OF_THE_EVENT?.id }))
const ITS_WAITING = [{ ...COMMENT, id: '9106', date: '2026-09-14', subjectId: String(OF_THE_EVENT?.id), subject: OF_THE_EVENT?.name }]
const COMMENTS_SAMPLE: Answers = { ...SAMPLE, '/api/verification': ITS_WAITING, '/api/comments': ON_THE_EVENT }
const COMMENTS_LONG: Answers = {
  ...SAMPLE,
  '/api/verification': ITS_WAITING,
  '/api/comments': ON_THE_EVENT.map((one) => ({
    ...one,
    who: 'Aleksandra Karađorđević-Obrenović-Hadživukašinović',
    body: `${String(one.body)} Najneverovatnijeorganizovanatrkanaplanetizemljiikadaodrzana.`,
  })),
}

for (const at of [{ width: 1280, text: 100, height: 800 }, ...NARROW] satisfies At[]) {
  for (const { path, language } of ALL_COMMENTS_PATHS) {
    for (const [what, answers] of [
      ['the sample', COMMENTS_SAMPLE],
      ['the longest names', COMMENTS_LONG],
    ] as const) {
      /* THE LONGEST NAME IS NOT ASKED AT 360px WITH TEXT AT 200 %: a name never breaks inside a word (owner, 20.10.2026,
         „Imena i nazivi trka se nikad ne lome usred reči”), and „Hadživukašinović” alone is wider than any card there
         (measured: 1.3px past the window). The same holds for every card of the portal that draws a name. */
      if (what === 'the longest names' && at.text === 200) {
        continue
      }

      test(`the window of every comment stays inside the screen, ${language}, ${what}, at ${label(at)}`, async ({ open }) => {
        const { page, probe } = await open(at, path, READY, answers)

        await page.locator('td.event-table__comments .event-table__link--attention').first().click()

        const dialog = page.getByRole('dialog')

        await expect(dialog).toBeVisible()
        /* The published list, which is read after the cards of what waits, so it is waited for. */
        await expect(dialog.getByRole('list', { name: /^(Objavljeni|Published)$/ })).toBeVisible()

        const box = await dialog.evaluate((one) => {
          const rect = one.getBoundingClientRect()

          return {
            left: rect.left,
            right: rect.right,
            width: document.documentElement.clientWidth,
            inner: one.scrollWidth - one.clientWidth,
            cards: one.querySelectorAll('.submissions__item').length,
            /* THE BUBBLE OF THE WINDOW IS MEASURED AGAINST THE SCREEN, not against the window: it is fixed in the corner of
               the screen from 35em (`components/Toast.css`), so it stands past the window by its design. */
            past: [...one.querySelectorAll('*')]
              .filter((inside) => inside.getBoundingClientRect().right
                > (inside.closest('.toast') === null ? rect.right : document.documentElement.clientWidth) + 0.5)
              .map((inside) => `${inside.tagName.toLowerCase()}.${inside.className} by ${(inside.getBoundingClientRect().right - rect.right).toFixed(1)}px: ${(inside.textContent ?? '').slice(0, 40)}`),
            cut: [...one.querySelectorAll('button')]
              .filter((inside) => inside.scrollWidth > inside.clientWidth + 0.5)
              .map((inside) => inside.textContent),
          }
        })

        /* The comment that waits and every published comment of the sample. */
        expect(box.cards, 'the cards of the window').toBe(1 + COMMENTS.length)
        expect(box.left, 'the window leaves the screen on the left').toBeGreaterThanOrEqual(0)
        expect(box.right, 'the window leaves the screen on the right').toBeLessThanOrEqual(box.width + 0.5)
        expect(box.past, 'something reaches past the window').toEqual([])
        expect(box.inner, 'the window scrolls sideways').toBeLessThanOrEqual(0)
        expect(box.cut, 'a button of the window is cut').toEqual([])
        expect(probe.sideways, 'the page scrolls sideways under the window').toBe(0)

        if (PICTURES !== undefined && what === 'the sample') {
          mkdirSync(PICTURES, { recursive: true })
          await page.screenshot({ path: join(PICTURES, `komentari-${language}-${at.width}-${at.text}.png`) })
        }
      })
    }
  }
}

/**
 * THE COMMENT THAT WAITS IS MARKED ORANGE AND READ WHOLE (the plan of 20.12.2026: „Komentar koji čeka je istaknut
 * narandžasto”; owner, 19.12.2026, PDL „Ekran „Događaji” u administraciji”: „Komentari se vide celi”). The sample's
 * waiting comment is shorter than anything that could cut it and no case asked the colour of its edge (review of
 * PR 954, round 2, N1; review of PR 957, round 2, N4), so this one carries a long comment.
 */
const LONG_COMMENT = Array.from({ length: 60 }, (_, at) => `Rečenica ${String(at + 1)} komentara koji čeka.`).join(' ')

test('the comment that waits stands whole, with an orange edge no published comment has, at 360px', async ({ open }) => {
  const { page } = await open({ width: 360, text: 100 }, ALL_COMMENTS_PATHS[0].path, READY, {
    ...COMMENTS_SAMPLE,
    '/api/verification': ITS_WAITING.map((one) => ({ ...one, body: LONG_COMMENT })),
  })

  await page.locator('td.event-table__comments .event-table__link--attention').first().click()

  const dialog = page.getByRole('dialog')

  await expect(dialog.getByRole('list', { name: /^(Objavljeni|Published)$/ })).toBeVisible()

  const seen = await dialog.evaluate((one) => {
    /* Found by its own words and not by the class that marks it, so the mark is what is asked. */
    const body = [...one.querySelectorAll('p.pending__body')].find((p) => p.textContent?.startsWith('Rečenica 1 ')) ?? null
    const card = body?.closest('.submissions__item') ?? null
    const probe = one.appendChild(document.createElement('span'))

    probe.style.color = 'var(--attention)'

    const orange = getComputedStyle(probe).color

    probe.remove()

    return {
      orange,
      words: body?.textContent ?? '',
      hidden: body === null ? Number.NaN : body.scrollHeight - body.clientHeight,
      waiting: card === null ? '' : getComputedStyle(card).borderLeftColor,
      published: [...one.querySelectorAll('.submissions__item')]
        .filter((other) => other !== card)
        .map((other) => getComputedStyle(other).borderLeftColor),
    }
  })

  expect(seen.words, 'the comment is not drawn whole').toBe(LONG_COMMENT)
  expect(seen.hidden, 'the comment is clipped').toBeLessThanOrEqual(1)
  expect(seen.waiting, 'the card that waits is not orange').toBe(seen.orange)
  expect(seen.published.length).toBeGreaterThan(0)
  expect(seen.published, 'a published card is orange too').not.toContain(seen.orange)
})

/**
 * A COMMENT THAT WAITS STANDS OPEN AND WHOLE (owner, 22.12.2026, PDL „Komentari nisu redovi tabele”: „„Komentari se
 * vide celi” važi i na telefonu; komentar koji čeka odobrenje je uvek otvoren, sa celim tekstom, i ne sklapa se.”), at
 * 360, 768 and 1280, with a long text of several lines and with one word that has no place to break. The paragraph is
 * asked to be DRAWN (a folded card measures 0 by 0, and nothing of it is cut off then) and to hold nothing it does not
 * show, and no card of the window carries a button that folds it.
 */
const WHOLE_SENTENCE = 'Organizacija je bila odlična, okrepe na svakom kilometru, a staza dobro obeležena.'
const WAITING_WHOLE = [
  { what: 'a long comment', body: Array.from({ length: 8 }, () => WHOLE_SENTENCE).join('\n') },
  { what: 'one word with no space', body: 'Najneverovatnijeorganizovanatrka'.repeat(8) },
] as const

for (const at of [
  { width: 360, text: 100, height: 740 },
  { width: 768, text: 100, height: 1024 },
  { width: 1280, text: 100, height: 800 },
] satisfies At[]) {
  for (const { what, body } of WAITING_WHOLE) {
    test(`a comment that waits stands open and whole, ${what}, at ${label(at)}`, async ({ open }) => {
      const answers: Answers = { ...COMMENTS_SAMPLE, '/api/verification': [{ ...ITS_WAITING[0], body }] }
      const { page } = await open(at, ALL_COMMENTS_PATHS[0].path, READY, answers)

      await page.locator('td.event-table__comments .event-table__link--attention').first().click()

      const dialog = page.getByRole('dialog')

      await expect(dialog.getByRole('list', { name: 'Objavljeni' })).toBeVisible()

      const waiting = dialog.getByRole('list', { name: /^Čeka/ })

      await expect(waiting).toBeVisible()

      const seen = await waiting.evaluate((one) => ({
        toggles: [...one.querySelectorAll('.pending__toggle')].filter((inside) => inside.getClientRects().length > 0).length,
        texts: [...one.querySelectorAll<HTMLElement>('.pending__item .pending__body')].map((text) => {
          const drawn = text.getBoundingClientRect()

          return {
            drawn: drawn.width > 0 && drawn.height > 0,
            cutBelow: text.scrollHeight - text.clientHeight,
            cutBeside: text.scrollWidth - text.clientWidth,
            pastItsCard: drawn.bottom - (text.closest('.pending__item')?.getBoundingClientRect().bottom ?? 0),
            /* The window clips what stands past its side, so a word wider than it is a word not read. */
            pastTheWindow: drawn.left + text.scrollWidth - (text.closest('[role="dialog"]')?.getBoundingClientRect().right ?? 0),
          }
        }),
      }))

      expect(seen.texts, 'the texts of the comments that wait').toHaveLength(1)
      expect(seen.texts[0]?.drawn, 'the text is drawn').toBe(true)
      expect(seen.texts[0]?.cutBelow, 'the text is cut off below').toBeLessThanOrEqual(0)
      expect(seen.texts[0]?.cutBeside, 'the text is cut off at the side').toBeLessThanOrEqual(0)
      expect(seen.texts[0]?.pastItsCard, 'the text runs out of its card').toBeLessThanOrEqual(0.5)
      expect(seen.texts[0]?.pastTheWindow, 'the text runs past the window').toBeLessThanOrEqual(0.5)
      expect(seen.toggles, 'a button that folds a card of a comment').toBe(0)

      if (PICTURES !== undefined) {
        mkdirSync(PICTURES, { recursive: true })
        await page.screenshot({ path: join(PICTURES, `komentar-ceka-${what === 'a long comment' ? 'dug' : 'rec'}-${at.width}.png`) })
      }
    })
  }
}

/* AND WITH THE TEXT AT 200 % ON A TELEPHONE, from both places the window opens from: an open card is no wider than the
   window. The work list opens what waits alone, with no published comment under it. In both languages, and with the box
   of a deletion measured again with its letters spread by 0.07em, about a tenth wider: the letters of Linux are wider
   than those of Windows, and the box stood past the window on the one and not the other (review of PR 974, V1). */
for (const [from, path, opening, list_, deletes] of [
  ['the column of the event, sr', ALL_COMMENTS_PATHS[0].path, 'td.event-table__comments .event-table__link--attention', /^Čeka/, /^Obriši/],
  ['the column of the event, en', ALL_COMMENTS_PATHS[1].path, 'td.event-table__comments .event-table__link--attention', /^Waiting/, /^Delete/],
  ['the work list, sr', '/sr/administracija/dogadjaji?prikaz=akcija', 'role=button[name=/^Komentari na čekanju: /]', /^Čeka/, /^Obriši/],
  ['the work list, en', '/en/administracija/dogadjaji?prikaz=akcija', 'role=button[name=/^Comments waiting: /]', /^Waiting/, /^Delete/],
] as const) {
  test(`a comment that waits stays inside its window, opened from ${from}, at 360px, text 200%`, async ({ open }) => {
    const { page } = await open({ width: 360, text: 200, height: 740 }, path, READY, COMMENTS_SAMPLE)

    await page.locator(opening).first().click()

    const waiting = page.getByRole('dialog').getByRole('list', { name: list_ })

    await expect(waiting.locator('.pending__body')).toBeVisible()

    const past = await waiting.evaluate((list) => {
      const right = list.closest('[role="dialog"]')?.getBoundingClientRect().right ?? 0

      return [...list.querySelectorAll('.pending__item, .pending__item *')]
        .filter((inside) => inside.getBoundingClientRect().right > right + 0.5)
        .map((inside) => `${inside.tagName.toLowerCase()}.${String(inside.getAttribute('class'))}`)
    })

    expect(past, 'something of a waiting card reaches past the window').toEqual([])

    /* AND WITH THE BOX OF A DELETION OPEN in the card (review of PR 970, N1 and N2): the card grows the box of the
       reason and its two buttons, and nothing of them may stand past the window or push it sideways. */
    /* A press at once from where the window was opened answers no button of it (`components/Prompt.tsx`). */
    await page.waitForTimeout(LATER_THAN_THE_SECOND_PRESS)
    await waiting.getByRole('button', { name: deletes }).first().click()
    await expect(waiting.getByRole('textbox')).toBeVisible()

    for (const spread of ['0', '0.07em']) {
      await page.addStyleTag({ content: `.review__reason * { letter-spacing: ${spread}; }` })

      const open_ = await waiting.evaluate((list) => {
        const window_ = list.closest('[role="dialog"]')
        const right = window_?.getBoundingClientRect().right ?? 0
        const broken: string[] = []
        let asked = 0

        for (const place of list.querySelectorAll('.review__reason label, .review__reason button')) {
          const walker = document.createTreeWalker(place, NodeFilter.SHOW_TEXT)

          for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
            for (const word of (node.textContent ?? '').matchAll(/\S+/g)) {
              const range = document.createRange()

              range.setStart(node, word.index)
              range.setEnd(node, word.index + word[0].length)
              asked += 1

              if (range.getClientRects().length > 1) {
                broken.push(word[0])
              }
            }
          }
        }

        return {
          asked,
          broken,
          past: [...list.querySelectorAll('.pending__item, .pending__item *')]
            .filter((inside) => inside.getBoundingClientRect().right > right + 0.5)
            .map((inside) => `${inside.tagName.toLowerCase()}.${String(inside.getAttribute('class'))} by ${(inside.getBoundingClientRect().right - right).toFixed(1)}px`),
          sideways: window_ === null ? Number.NaN : window_.scrollWidth - window_.clientWidth,
        }
      })

      expect(open_.past, `something of the open deletion reaches past the window, letters spread ${spread}`).toEqual([])
      expect(open_.sideways, `the window scrolls sideways with the deletion open, letters spread ${spread}`).toBeLessThanOrEqual(0)
      expect(open_.asked, 'no word of the open deletion was read').toBeGreaterThan(4)
      expect(open_.broken, `a word of the open deletion is broken by its letters, letters spread ${spread}`).toEqual([])
    }
  })
}

/**
 * NO WORD OF A FACT OF „DOGAĐAJI” IS BROKEN BY ITS LETTERS ON A TELEPHONE AT 200 % (review of PR 971, S2: „Ultra”, „km” and
 * „1:45:00” stood over several lines beside their names), in the window of one report and in every group of the group
 * review. A word with an address or a hyphen in it may break, and one wider than the whole list, which no layout holds on a
 * line. At 100 % the name of a fact stands beside its value, as it did.
 */
async function theWordsOfTheFacts(page: Page): Promise<{ asked: number; broken: string[]; beside: boolean[] }> {
  return page.evaluate(() => {
    const broken: string[] = []
    const beside: boolean[] = []
    const pen = document.createElement('canvas').getContext('2d')
    let asked = 0

    for (const list of document.querySelectorAll('[role="dialog"] dl.event-work__facts')) {
      if (list.getClientRects().length === 0 || list.closest('.group-review__item--away') !== null) {
        continue
      }

      for (const name of list.querySelectorAll(':scope > dt')) {
        const value = name.nextElementSibling

        if (value !== null) {
          beside.push(value.getBoundingClientRect().left >= name.getBoundingClientRect().right - 0.5)
        }
      }

      for (const place of list.querySelectorAll('dt, dd')) {
        const walker = document.createTreeWalker(place, NodeFilter.SHOW_TEXT)

        for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
          for (const word of (node.textContent ?? '').matchAll(/\S+/g)) {
            const style = getComputedStyle(node.parentElement ?? place)

            if (pen !== null) {
              pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
            }

            if (/[./-]/.test(word[0].slice(0, -1)) || (pen?.measureText(word[0]).width ?? 0) > list.clientWidth) {
              continue
            }

            const range = document.createRange()

            range.setStart(node, word.index)
            range.setEnd(node, word.index + word[0].length)

            if (range.getClientRects().length > 0) {
              asked += 1

              if (range.getClientRects().length > 1) {
                broken.push(word[0])
              }
            }
          }
        }
      }
    }

    return { asked, broken, beside }
  })
}

for (const text of [100, 200] as const) {
  const at: At = { width: 360, text, height: 812 }

  test(`the facts of a report and of the group review break no word by its letters, at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, WORK_PATHS[0].path, READY, WORK_LONG)

    await page.getByRole('button', { name: WORK_PATHS[0].approve }).first().click()
    await expect(page.getByRole('dialog')).toBeVisible()

    /* The first paragraph of a window stands where its body begins: a box that asks its width holds the room above that
       paragraph inside itself, and made the window taller (review of PR 974, N2). */
    const room = () =>
      page.getByRole('dialog').evaluate((dialog) => {
        const body = dialog.querySelector('.prompt__body')

        return (body?.querySelector('p')?.getBoundingClientRect().top ?? Number.NaN) - (body?.getBoundingClientRect().top ?? Number.NaN)
      })

    expect(await room(), 'room of its own above the window of a report').toBeCloseTo(0, 0)

    const single = await theWordsOfTheFacts(page)

    expect(single.asked, 'no word of the window of a report was read').toBeGreaterThan(5)
    expect(single.broken, 'a word of the window of a report is broken by its letters').toEqual([])

    if (text === 100) {
      expect(single.beside, 'a name of a fact stands over its value at the ordinary text').not.toContain(false)
    }

    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByRole('button', { name: 'Odobri sve', exact: true }).click()
    await page.locator('.group-review__group').waitFor({ state: 'visible' })
    expect(await room(), 'room of its own above the window of the group review').toBeCloseTo(0, 0)

    let asked = 0

    for (let step = 0; step < 20; step += 1) {
      const read = await theWordsOfTheFacts(page)

      asked += read.asked
      expect(read.broken, 'a word of the group review is broken by its letters').toEqual([])

      const next = page.getByRole('dialog').getByRole('button', { name: /^(Pregledane \(\d+\), dalje|Dalje)$/ })

      if ((await next.count()) === 0) {
        break
      }

      /* A second press in the half second of a new group moves nothing (`GroupReview.tsx`). */
      await page.waitForTimeout(700)
      await next.click()
    }

    expect(asked, 'no word of the group review was read').toBeGreaterThan(20)
  })
}
