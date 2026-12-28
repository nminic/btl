import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { DOTS } from '../src/data/types.ts'
import type { BtlEvent, Race } from '../src/data/types.ts'
import { notMeasured, SLACK, label, test } from './support/harness.ts'
import type { At } from './support/harness.ts'

/**
 * WHERE THE MONTH OF THE CALENDAR STANDS, ASKED OF CHROME (owner, 27.12.2026: „Kreni sa izradom sređene mreže, sa satom i
 * mestom"; ADL A33, A63). What a tile says is held by `pages/calendar/month.test.tsx`; here is what only a browser knows:
 *
 * 1. no word is broken in the middle and none runs out of its tile, with the longest words the calendar of 2027 holds,
 *    down to the narrowest grid, on a telephone, and at 200% text;
 * 2. a bar stands over exactly the days of its event, with its lengths at its right end, and no tile stands over another;
 * 3. the lengths stand level with the first line of the name, and the number of members under them, in the line of the
 *    hour and the place („Može li broj ljudi ispod tačkica, u redu gde su vreme i mesto?");
 * 4. every colour on a tile can be read on the ground the browser gave that tile;
 * 5. a finger opens the page of the event at once, on a screen with a mouse as well, and only a mouse opens the box;
 * 6. no day of the month is out of reach and the page never moves sideways.
 *
 * Relations between boxes the same page drew, and never pixels: the runner draws in another font.
 */

const MONTH = '2027-04'
const CALENDAR = `/sr/kalendar?mesec=${MONTH}`
const ME = '000021'

const on = (day: number) => `${MONTH}-${String(day).padStart(2, '0')}`

const MEMBERS: unknown[] = JSON.parse(
  readFileSync(fileURLToPath(new URL('../src/test/mock/competitors.json', import.meta.url)), 'utf-8'),
)

/** An active member as `/api/me` says him. */
const him = () => ({
  role: 'competitor',
  account: 1,
  mailLanguage: 'sr',
  seasonsOpenForAReport: [2027],
  member: MEMBERS.find((one: unknown) => Reflect.get(Object(one), 'memberNumber') === ME),
})

let numbered = 0

/** An event with one race on each of the days, and the lengths shared out among them in turn. */
function anEvent(name: string, days: number[], more: Partial<BtlEvent> = {}, dots: Race['dots'] = ['short'], at = '09:00') {
  numbered += 1

  const id = numbered
  const event: BtlEvent = {
    id,
    slug: `dogadjaj-${id}`,
    name,
    /* A day none of its races is on, so that the range can only have come from the races. */
    date: days.length > 1 ? on(1) : on(days[0] ?? 1),
    city: 'Novi Sad',
    country: 'RS',
    kind: 'race',
    featured: false,
    highlighted: false,
    description: '',
    link: '',
    copiedFrom: null,
    startTime: '',
    startsAt: '',
    ...more,
  }
  const races: Race[] = days.map((day, index) => ({
    id: id * 10 + index,
    eventId: id,
    name: 'Trka',
    renamed: false,
    kind: 'length',
    limitSeconds: 0,
    startTime: at,
    cutoffSeconds: 0,
    endsAt: '',
    startsAt: at === '' ? '' : `${on(day)}T${at}:00Z`,
    date: on(day),
    distanceKm: 10,
    ascentM: 0,
    descentM: 0,
    category: 'short',
    dots: dots.filter((_, nth) => nth % days.length === index),
  }))

  return { event, races }
}

const gold = { featured: true, highlighted: true }

/* April 2027 begins on a Thursday: Saturdays 3, 10, 17, 24, and the weeks from Monday the 5th. The words are the longest of
   the events of 2027 as they stand in the calendar, each on the kind of day it is on there. */
const BAR = anEvent('Fruškogorski planinski ultramaraton', [10, 11], { city: 'Sremska Kamenica' }, DOTS.slice(0, 5))
const AFTER_IT = anEvent('Podbrdo trail running festival', [12], { country: 'SI', city: 'Podbrdo' })
const BEFORE_IT = anEvent('Novogodišnji Ultrabalaton', [9], { country: 'HU', city: 'Balatonfured' }, ['ultra', 'marathon'], '18:00')
const UNDER_IT = anEvent('Teljesítménytúra dezorijentiring', [10], { country: 'HU', city: 'Budapest' })
const ACROSS = anEvent('Zagrebački proljetni polumaraton', [17, 18, 19, 20], { city: 'Zagreb', country: 'HR' }, ['half', 'short'])
const SIX_DOTS = anEvent('Šest dužina', [14], {}, [...DOTS], '18:00')
const NO_HOUR = anEvent('Bez sata', [13], {}, ['short', 'half'], '')
const HIS = anEvent('Beogradski maraton', [24], { city: 'Beograd' }, ['marathon', 'half'])
const HIS_GOLD = anEvent('Ljubljanski maraton', [25], { city: 'Ljubljana', country: 'SI', ...gold }, DOTS.slice(0, 5))
const KINDS = (['race', 'training', 'gathering', 'unscored'] as const).flatMap((kind, index) => [
  anEvent(`Obična ${kind}`, [index + 5], { kind, startTime: kind === 'training' ? '18:00' : '' }, kind === 'race' ? DOTS.slice(0, 5) : []),
  anEvent(`Zlatna ${kind}`, [index + 5], { kind, ...gold }, kind === 'race' ? DOTS.slice(0, 5) : []),
])
const CROWD = [1, 2, 3, 4, 5, 6].map((one) => anEvent(`Trka ${one}`, [28], {}, ['short'], `0${one}:00`))
const ALL = [BAR, AFTER_IT, BEFORE_IT, UNDER_IT, ACROSS, SIX_DOTS, NO_HOUR, HIS, HIS_GOLD, ...KINDS, ...CROWD]

const ANSWERS = {
  '/api/events': ALL.map((one) => one.event),
  '/api/races': ALL.flatMap((one) => one.races),
}

/** The same month for an active member who goes to two of them, with one other on every event. */
const HIS_ANSWERS = {
  ...ANSWERS,
  '/api/me': him(),
  '/api/attendance': [
    ...ALL.map((one) => ({ raceId: one.races[0]?.id ?? 0, memberNumber: '000032', resultEntered: false })),
    ...[HIS, HIS_GOLD].map((one) => ({ raceId: one.races[0]?.id ?? 0, memberNumber: ME, resultEntered: false })),
  ],
}

const linkTo = (one: { event: BtlEvent }) => `a.tile[href="/sr/kalendar/${one.event.slug}"]`
const READY = linkTo(AFTER_IT)
const READY_HIS = `${linkTo(HIS)} .tile__going`

const GRID: At[] = [780, 900, 1014, 1280, 1440].map((width) => ({ width, text: 100 }))
const LIST: At[] = [
  { width: 360, text: 100 },
  { width: 390, text: 100 },
  { width: 768, text: 100 },
  { width: 360, text: 200 },
  { width: 1280, text: 200 },
  { width: 1920, text: 200 },
]

/** The words of the tiles that are broken in the middle, the ones that run out of their tile, and the tiles that stand over
 *  one another. */
const whatIsWrong = () => {
  const broken: string[] = []
  const out: string[] = []
  const over: string[] = []
  const tiles = [...document.querySelectorAll('a.tile')]
  const boxes = tiles.map((one) => one.getBoundingClientRect())

  for (const [index, tile] of tiles.entries()) {
    const box = boxes[index] ?? tile.getBoundingClientRect()
    const walk = document.createTreeWalker(tile, NodeFilter.SHOW_TEXT)

    for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
      if (node.parentElement?.closest('.visually-hidden') !== null) {
        continue
      }

      for (const word of (node.textContent ?? '').matchAll(/[^\s-]+/g)) {
        const range = document.createRange()

        range.setStart(node, word.index)
        range.setEnd(node, word.index + word[0].length)

        const drawn = [...range.getClientRects()]

        if (new Set(drawn.map((one) => Math.round(one.top))).size > 1) {
          broken.push(word[0])
        }
        if (drawn.some((one) => one.left < box.left - 0.5 || one.right > box.right + 0.5 || one.bottom > box.bottom + 0.5)) {
          out.push(word[0])
        }
      }
    }

    for (const dot of tile.querySelectorAll('.length-dot')) {
      const its = dot.getBoundingClientRect()

      if (its.right > box.right + 0.5 || its.bottom > box.bottom + 0.5) {
        out.push(`a dot of ${tile.textContent ?? ''}`)
      }
    }

    for (const [other, its] of boxes.entries()) {
      if (
        other > index &&
        its.left < box.right - 0.5 &&
        box.left < its.right - 0.5 &&
        its.top < box.bottom - 0.5 &&
        box.top < its.bottom - 0.5
      ) {
        over.push(`${tile.textContent ?? ''} / ${tiles[other]?.textContent ?? ''}`)
      }
    }
  }

  return { tiles: tiles.length, broken, out, over }
}

/** Days whose number cannot be brought on the screen by moving the page alone. */
const daysOutOfReach = () => {
  const root = document.documentElement
  const numbers = [...document.querySelectorAll('.day__number, .agenda__number')]
  const out = numbers.filter((number) => {
    const before = number.getBoundingClientRect()

    scrollTo(before.left + scrollX - innerWidth / 2, before.top + scrollY - innerHeight / 2)

    const box = number.getBoundingClientRect()
    const x = box.left + Math.min(14, box.width / 2)
    const y = box.top + box.height / 2
    const hit = x >= 0 && x <= root.clientWidth && y >= 0 && y <= innerHeight ? document.elementFromPoint(x, y) : null

    return hit === null || !number.contains(hit)
  })

  scrollTo(0, 0)

  return { days: numbers.length, out: out.map((one) => one.textContent) }
}

for (const at of [...GRID, ...LIST]) {
  const grid = GRID.includes(at)

  test(`the month is ${grid ? 'a grid' : 'a list'}, no word in it is broken, nothing stands over anything, ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, CALENDAR, READY_HIS, HIS_ANSWERS)

    expect(await page.locator('.month').count(), 'which of the two shapes is drawn').toBe(grid ? 1 : 0)

    const wrong = await page.evaluate(whatIsWrong)

    /* In the grid the crowded day shows five of its six; in the list each day of a bar has a tile. */
    expect(wrong.tiles, 'every event is drawn').toBeGreaterThanOrEqual(ALL.length - 1)
    expect(wrong.broken, 'words broken in the middle').toEqual([])
    expect(wrong.out, 'what runs out of its tile').toEqual([])
    expect(wrong.over, 'tiles over one another').toEqual([])

    const reach = await page.evaluate(daysOutOfReach)

    expect(reach.out, 'days that cannot be reached').toEqual([])
    expect(reach.days).toBeGreaterThan(grid ? 29 : 14)
    expect(probe.sideways, 'the page scrolls sideways').toBe(0)
    expect(probe.widened, 'the page was made wider than the screen').toBe(0)
  })
}

/* A READER'S LETTERS ARE OFTEN WIDER THAN THIS MACHINE'S. The sheet asks for the system's sans, and the one of the runner
   broke „Novogodišnji” in a weekday column and „Teljesítménytúra” on a telephone at 200% text while Windows drew both whole
   (CI of PR 1098). So the same claims are read once more in Arial, or Liberation Sans, which has its widths and is what
   the runner draws in. */
const WIDE_LETTERS = "Arial, 'Liberation Sans', sans-serif"

for (const at of [...GRID, ...LIST]) {
  test(`no word is broken or runs out in wider letters, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, CALENDAR, READY_HIS, HIS_ANSWERS)

    await page.addStyleTag({ content: `:root { --sans: ${WIDE_LETTERS}; }` })

    const family = await page.locator('.tile__name').first().evaluate((one) => getComputedStyle(one).fontFamily)

    expect(family, 'NOT MEASURED: the wider letters did not take').toMatch(/^Arial/)

    const wrong = await page.evaluate(whatIsWrong)

    expect(wrong.tiles, 'every event is drawn').toBeGreaterThanOrEqual(ALL.length - 1)
    expect(wrong.broken, 'words broken in the middle').toEqual([])
    expect(wrong.out, 'what runs out of its tile').toEqual([])
    expect(wrong.over, 'tiles over one another').toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'the page scrolls sideways').toBeLessThanOrEqual(0)
  })
}

/* A TOWN LONGER THAN ITS TILE (owner, 27.12.2026: „Ispravi i dugačka imena mesta u kalendaru"; review of PR 1098, S1): real
   towns of the codebook ran out of a weekday column, and a made up one pushed a telephone sideways. A word is never broken:
   what does not fit ends in three dots, and the country, the hour and the number of members stay whole. */
const SZEGED_WAY = [
  anEvent('Prvi', [6], { city: 'Hódmezővásárhely', country: 'HU' }),
  anEvent('Drugi', [7], { city: 'Hajdúböszörmény', country: 'HU' }),
  anEvent('Treći', [8], { city: 'Hódmezővásárhely', country: 'HU' }),
  anEvent('Traka', [13, 14], { city: 'Hajdúböszörmény', country: 'HU' }),
  anEvent('Vikend', [17], { city: 'Törökszentmiklós', country: 'HU' }),
  anEvent('Izmišljen', [21], { city: 'Llanfairpwllgwyngyllgogerychwyrndrobwll', country: 'GB' }),
]

/** One other member goes to each but the third, so a tile with no number of members is measured too. */
const FAR_ANSWERS = {
  '/api/events': SZEGED_WAY.map((one) => one.event),
  '/api/races': SZEGED_WAY.flatMap((one) => one.races),
  '/api/me': him(),
  '/api/attendance': SZEGED_WAY.filter((_, nth) => nth !== 2).map((one) => ({
    raceId: one.races[0]?.id ?? 0,
    memberNumber: '000032',
    resultEntered: false,
  })),
}

const thePlaces = () =>
  [...document.querySelectorAll('a.tile')].map((tile) => {
    const outer = tile.getBoundingClientRect()
    const place = tile.querySelector('.tile__place')
    const box = place?.getBoundingClientRect()
    const wrong: string[] = []
    const inside = (its: DOMRect, what: string) => {
      if (its.left < outer.left - 0.5 || its.right > outer.right + 0.5 || its.bottom > outer.bottom + 0.5) {
        wrong.push(`${what} of ${tile.getAttribute('href') ?? ''} by ${Math.round(its.right - outer.right)} and ${Math.round(its.bottom - outer.bottom)}`)
      }
    }

    if (!place || !box) {
      return { wrong: ['no place'], shown: 0 }
    }

    inside(box, 'the place')
    for (const one of tile.querySelectorAll('.tile__at, .tile__going, .tile__lengths')) {
      /* The words of it and not its box: the hour of a line that begins a tile hangs its padding off the edge. */
      const words = document.createRange()

      words.selectNodeContents(one)
      inside(one.classList.contains('tile__at') ? words.getBoundingClientRect() : one.getBoundingClientRect(), one.className)
    }

    const sheet = getComputedStyle(place)

    for (const node of place.querySelectorAll(':scope > [aria-hidden]')) {
      /* The two letters themselves: the comma before them belongs to the town and may go with its end. */
      const text = node.lastChild

      if (!(text instanceof Text)) {
        wrong.push('no country')
        continue
      }

      const code = document.createRange()

      code.setStart(text, text.length - 2)
      code.setEnd(text, text.length)

      const its = code.getBoundingClientRect()

      if (its.width === 0 || its.left < box.left - 0.5 || its.right > box.right + 0.5 || its.bottom > outer.bottom + 0.5) {
        wrong.push('the country is cut')
      }
    }

    const town = place.firstChild

    if (!(town instanceof Text)) {
      return { wrong: ['no town'], shown: 0 }
    }

    for (const word of town.data.matchAll(/[^\s-]+/g)) {
      const range = document.createRange()

      range.setStart(town, word.index)
      range.setEnd(town, word.index + word[0].length)

      const drawn = [...range.getClientRects()]

      if (new Set(drawn.map((one) => Math.round(one.top))).size > 1) {
        wrong.push(`broken: ${word[0]}`)
      }
      if (drawn.some((one) => one.right > box.right + 0.5) && (sheet.overflowX !== 'clip' || sheet.textOverflow !== 'ellipsis')) {
        wrong.push(`runs out with no three dots: ${word[0]}`)
      }
    }

    /* How much of the town can be seen, in letters of its own size. */
    return { wrong, shown: box.width / Number.parseFloat(sheet.fontSize) }
  })

for (const at of [...GRID, ...LIST]) {
  for (const font of ['', WIDE_LETTERS]) {
    test(`a long town stays inside its tile, ${font === '' ? 'the letters of this machine' : 'wider letters'}, ${label(at)}`, async ({ open }) => {
      const { page } = await open(at, CALENDAR, '.tile__going', FAR_ANSWERS)

      if (font !== '') {
        await page.addStyleTag({ content: `:root { --sans: ${font}; }` })
      }

      const places = await page.evaluate(thePlaces)

      expect(places.length, 'every one of them is drawn').toBeGreaterThanOrEqual(SZEGED_WAY.length)
      expect(places.flatMap((one) => one.wrong)).toEqual([])
      expect(Math.min(...places.map((one) => one.shown)), 'the beginning of the town is seen').toBeGreaterThan(4)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'the page scrolls sideways').toBeLessThanOrEqual(0)
    })
  }
}

for (const at of GRID) {
  test(`a bar stands over the days of its event and its lengths at its right end, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, CALENDAR, READY, ANSWERS)
    const seen = await page.evaluate(
      ({ bar, across, under }) => {
        const box = (one: Element | null | undefined) => {
          const its = one?.getBoundingClientRect()

          return its === undefined ? null : { left: its.left, right: its.right, top: its.top, bottom: its.bottom }
        }
        const ground = (day: number) =>
          box([...document.querySelectorAll('.day')][day - 1]?.querySelector('.day__ground'))
        const last = (one: Element | null | undefined) => box([...(one?.querySelectorAll('.length-dot') ?? [])].at(-1))
        const pieces = [...document.querySelectorAll(across)]

        return {
          bar: box(document.querySelector(bar)),
          barDots: last(document.querySelector(bar)),
          under: box(document.querySelector(under)),
          pieces: pieces.map((one) => ({ box: box(one), dots: last(one) })),
          days: { 10: ground(10), 11: ground(11), 17: ground(17), 18: ground(18), 19: ground(19), 20: ground(20) },
        }
      },
      { bar: linkTo(BAR), across: linkTo(ACROSS), under: linkTo(UNDER_IT) },
    )
    const over = (piece: typeof seen.bar, from: typeof seen.bar, to: typeof seen.bar, what: string) => {
      const left = (piece?.left ?? Number.NaN) - (from?.left ?? Number.NaN)
      const right = (to?.right ?? Number.NaN) - (piece?.right ?? Number.NaN)

      expect(left, `${what} begins at the edge of its first day`).toBeGreaterThanOrEqual(0)
      expect(left, `${what} begins at the edge of its first day`).toBeLessThan(8)
      expect(right, `${what} ends at the edge of its last`).toBeGreaterThanOrEqual(0)
      expect(right, `${what} ends at the edge of its last`).toBeLessThan(8)
    }
    const atTheEnd = (piece: typeof seen.bar, dots: typeof seen.bar, what: string) => {
      const room = (piece?.right ?? Number.NaN) - (dots?.right ?? Number.NaN)

      expect(room, `the lengths of ${what} stand at its right end`).toBeGreaterThan(0)
      expect(room, `the lengths of ${what} stand at its right end`).toBeLessThan(12)
    }

    over(seen.bar, seen.days[10], seen.days[11], 'the bar of a weekend')
    atTheEnd(seen.bar, seen.barDots, 'the bar of a weekend')
    expect(seen.under?.top ?? 0, 'what is only in its first day stands under it').toBeGreaterThan(seen.bar?.bottom ?? Number.NaN)

    /* Saturday to Tuesday: one piece to the Sunday, and one more from the Monday. */
    expect(seen.pieces).toHaveLength(2)
    over(seen.pieces[0]?.box ?? null, seen.days[17], seen.days[18], 'the first piece')
    over(seen.pieces[1]?.box ?? null, seen.days[19], seen.days[20], 'the second piece')
    atTheEnd(seen.pieces[0]?.box ?? null, seen.pieces[0]?.dots ?? null, 'the first piece')
    atTheEnd(seen.pieces[1]?.box ?? null, seen.pieces[1]?.dots ?? null, 'the second piece')
  })
}

/** For every tile: the middle of the line its lengths stand beside, the middle of the first of them, and the same two of the
 *  number of members and the line it stands in. */
const theLines = () =>
  [...document.querySelectorAll('a.tile')].flatMap((tile) => {
    const middle = (one: Element | null) => {
      if (one === null) {
        return null
      }

      const words = document.createRange()

      words.selectNodeContents(one)

      const line = [...words.getClientRects()].find((its) => its.width > 1.5)

      return line === undefined ? null : line.top + line.height / 2
    }
    const dot = tile.querySelector('.length-dot')?.getBoundingClientRect()
    const name = tile.querySelector('.tile__name')
    const at = tile.querySelector('.tile__at')
    const place = tile.querySelector('.tile__place')
    const narrow = getComputedStyle(tile.querySelector('.tile__note') ?? tile).display === 'contents'
    const going = middle(tile.querySelector('.tile__going > [aria-hidden]:not(svg)'))

    return [
      {
        which: tile.textContent ?? '',
        dotOff: dot === undefined ? null : dot.top + dot.height / 2 - ((narrow ? (middle(at) ?? middle(place)) : middle(name)) ?? Number.NaN),
        /* In a narrow tile with no hour the lengths stand beside the place, so the number has the line under both. */
        goingOff: going === null || (narrow && at === null && dot !== undefined) ? null : going - ((narrow ? middle(place) : (middle(at) ?? middle(place))) ?? Number.NaN),
        underTheDots: going === null || dot === undefined ? null : going - (dot.top + dot.height / 2),
      },
    ]
  })

for (const at of [GRID[1], GRID[3], LIST[0], LIST[3]].filter((one) => one !== undefined)) {
  test(`the lengths stand level with the line beside them and the number of members under them, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, CALENDAR, READY_HIS, HIS_ANSWERS)
    const lines = await page.evaluate(theLines)
    const withDots = lines.filter((one) => one.dotOff !== null)
    const withNumber = lines.filter((one) => one.goingOff !== null)

    expect(withDots.length).toBeGreaterThan(10)
    expect(withNumber.length).toBeGreaterThan(10)

    /* A dot of 8,8px is seen to stand high or low from about two pixels; at twice the letters, twice that. */
    const seen = (2 * at.text) / 100

    for (const one of withDots) {
      expect(Math.abs(one.dotOff ?? Number.NaN), `the first length of „${one.which}"`).toBeLessThanOrEqual(seen)
    }
    for (const one of withNumber) {
      expect(Math.abs(one.goingOff ?? Number.NaN), `the number of „${one.which}"`).toBeLessThanOrEqual(seen)
      if (one.underTheDots !== null) {
        expect(one.underTheDots, `the number of „${one.which}" is under its lengths`).toBeGreaterThan(4)
      }
    }
  })
}

/** Every colour on every tile against the ground of that tile, as the browser worked them out: the letters, and the dots. */
const theContrasts = () => {
  const channels = (colour: string) => (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number)
  const light = (colour: string) => {
    const [red = 0, green = 0, blue = 0] = channels(colour).map((one) => {
      const part = one / 255

      return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
    })

    return 0.2126 * red + 0.7152 * green + 0.0722 * blue
  }
  const ratio = (one: string, other: string) => {
    const [high = 0, low = 0] = [light(one), light(other)].sort((left, right) => right - left)

    return (high + 0.05) / (low + 0.05)
  }

  return [...document.querySelectorAll('a.tile')].flatMap((tile) => {
    const ground = getComputedStyle(tile).backgroundColor
    const of = (selector: string, property: 'color' | 'backgroundColor' | 'fill', floor: number) =>
      [...tile.querySelectorAll(selector)].map((one) => ({
        what: `${selector} on ${tile.className}`,
        ratio: ratio(getComputedStyle(one)[property], ground),
        floor,
      }))

    return [
      ...of('.tile__name, .tile__at, .tile__place, .tile__going', 'color', 4.5),
      ...of('.length-dot', 'backgroundColor', 3),
      ...of('.going-tick__disc', 'fill', 3),
    ]
  })
}

/* Before the month, when he is going to two of them, and after it, when every day of it is past. */
for (const [day, going] of [['2027-03-20', true], ['2027-06-20', false]] as const) {
  test.describe(`read on ${day}`, () => {
    test.use({ theDay: day })

    test('every colour on a tile can be read on the ground the tile was given, whatever the tile is', async ({ open }) => {
      const { page } = await open({ width: 1280, text: 100 }, CALENDAR, READY_HIS, HIS_ANSWERS)
      const found = await page.evaluate(theContrasts)

      for (const kind of ['training', 'gathering', 'unscored', 'featured']) {
        expect(found.some((one) => one.what.includes(`tile--${kind}`)), `a tile that is ${kind}`).toBe(true)
      }
      expect(found.some((one) => one.what.includes('tile--featured tile--mine')), 'a golden one he goes to').toBe(going)
      expect(found.filter((one) => one.what.startsWith('.length-dot')).length).toBeGreaterThan(20)
      expect(found.filter((one) => one.ratio < one.floor)).toEqual([])
    })
  })
}

/** The box with the timetable, or nothing. */
const box = (page: Page) => page.getByRole('tooltip')

for (const at of [GRID[1], GRID[4]].filter((one) => one !== undefined)) {
  test(`the timetable opens for the mouse inside the window and clear of its tile, and stays while the mouse is on it, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, CALENDAR, READY, ANSWERS)

    for (const one of [BAR, HIS_GOLD, AFTER_IT, SIX_DOTS]) {
      await page.locator(linkTo(one)).first().hover()
      await expect(box(page), one.event.name).toContainText(one.event.name)

      const its = await box(page).boundingBox()
      const tile = await page.locator(linkTo(one)).first().boundingBox()
      const window = await page.evaluate(() => ({ width: document.documentElement.clientWidth, height: innerHeight }))

      expect(its?.x ?? -1).toBeGreaterThanOrEqual(0)
      expect((its?.x ?? 0) + (its?.width ?? Infinity)).toBeLessThanOrEqual(window.width)
      expect(its?.y ?? -1).toBeGreaterThanOrEqual(0)
      expect((its?.y ?? 0) + (its?.height ?? Infinity)).toBeLessThanOrEqual(window.height)
      expect(
        (its?.y ?? 0) >= (tile?.y ?? 0) + (tile?.height ?? 0) ||
          (its?.y ?? 0) + (its?.height ?? 0) <= (tile?.y ?? 0) ||
          (its?.x ?? 0) >= (tile?.x ?? 0) + (tile?.width ?? 0) ||
          (its?.x ?? 0) + (its?.width ?? 0) <= (tile?.x ?? 0),
        `the box covers the tile of ${one.event.name}`,
      ).toBe(true)
    }

    /* Across onto it, and away. */
    const its = await box(page).boundingBox()

    await page.mouse.move((its?.x ?? 0) + 20, (its?.y ?? 0) + 20, { steps: 4 })
    await page.waitForTimeout(500)
    await expect(box(page)).toBeVisible()
    await page.mouse.move(1, 1)
    await expect(box(page)).toHaveCount(0)
  })
}

for (const at of [LIST[0], LIST[2], GRID[3]].filter((one) => one !== undefined)) {
  test(`the timetable the keyboard opened stays when the mouse crosses it and goes away, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, CALENDAR, READY, ANSWERS)

    await page.locator(linkTo(HIS)).focus()
    await page.keyboard.press('Shift+Tab')
    await expect(box(page)).toBeVisible()

    const its = await box(page).boundingBox()

    await page.mouse.move((its?.x ?? 0) + 20, (its?.y ?? 0) + 20, { steps: 4 })
    await page.waitForTimeout(300)
    await page.mouse.move(1, 1)
    await page.waitForTimeout(600)
    await expect(box(page), 'the mouse took away what the keyboard holds open').toBeVisible()
    await page.keyboard.press('Escape')
    await expect(box(page)).toHaveCount(0)
  })
}

/** The tile before `HIS` with the focus the keyboard gave it, and the box it opened. */
async function openedByTheKeyboard(page: Page) {
  await page.locator(linkTo(HIS)).focus()
  await page.keyboard.press('Shift+Tab')
  await expect(box(page)).toBeVisible()

  /* The element itself: an event of several weeks has a tile in each. */
  const tile = (await page.evaluateHandle(() => document.activeElement)).asElement()

  if (tile === null) {
    throw notMeasured('no tile has the focus')
  }

  return tile
}

for (const at of [LIST[0], GRID[1], GRID[3]].filter((one) => one !== undefined)) {
  test(`a timetable put away from the keyboard and opened again by the mouse goes with the mouse, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, CALENDAR, READY, ANSWERS)
    const tile = await openedByTheKeyboard(page)

    await page.keyboard.press('Escape')
    await expect(box(page)).toHaveCount(0)
    await tile.hover()
    await expect(box(page)).toBeVisible()
    await page.mouse.move(1, 1)
    await expect(box(page), 'it stayed after the mouse had left').toHaveCount(0)
  })

  test(`a timetable stays under the mouse when the focus leaves its tile, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, CALENDAR, READY, ANSWERS)

    await openedByTheKeyboard(page)

    const its = await box(page).boundingBox()

    await page.mouse.move((its?.x ?? 0) + 20, (its?.y ?? 0) + 20, { steps: 4 })
    await page.evaluate(() => (document.activeElement as HTMLElement).blur())
    await page.waitForTimeout(600)
    await expect(box(page), 'it closed under the mouse').toBeVisible()
    await page.mouse.move(1, 1)
    await expect(box(page)).toHaveCount(0)
  })

  test(`a timetable that moved away from a resting mouse is not held by it, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, CALENDAR, READY, ANSWERS)

    await openedByTheKeyboard(page)

    const its = await box(page).boundingBox()

    await page.mouse.move((its?.x ?? 0) + 20, (its?.y ?? 0) + 20, { steps: 4 })
    /* On to the next tile by the keyboard, whose box stands elsewhere, and then off it. */
    await page.keyboard.press('Tab')
    await page.waitForTimeout(600)
    await page.evaluate(() => (document.activeElement as HTMLElement).blur())
    await page.waitForTimeout(600)

    /* The box is gone, unless the mouse has come to be on it or on its tile. */
    const left = await page.evaluate(() => {
      const its = document.querySelector('.timetable')
      const tiles = its === null ? [] : [...document.querySelectorAll(`[aria-describedby="${its.id}"]`)]

      return its === null ? null : { said: its.textContent, under: [its, ...tiles].some((one) => one.matches(':hover')), hovered: [...document.querySelectorAll(':hover')].at(-1)?.className }
    })

    expect(left === null || left.under, `a box nobody is on stays: ${JSON.stringify(left)}`).toBe(true)
    await page.keyboard.press('Escape')
    await expect(box(page)).toHaveCount(0)
  })
}

for (const at of [{ width: 360, text: 100, touch: true }, { width: 1280, text: 100, touch: true }] satisfies At[]) {
  test(`a finger opens the page of the event at once and never the timetable, ${label(at)}`, async ({ open }) => {
    /* Owner, 27.12.2026: „Neka dodir odmah otvara stranu događaja". The wide one has a mouse as well: the same page then opens
       the box for it, so what is measured is the finger and not a page that has no box. */
    const { page } = await open(at, CALENDAR, READY, ANSWERS)

    await page.evaluate(() => {
      new MutationObserver(() => {
        if (document.querySelector('.timetable') !== null) {
          document.documentElement.dataset.opened = 'yes'
        }
      }).observe(document.body, { childList: true, subtree: true })
    })

    if (at.width > 1000) {
      await page.locator(linkTo(AFTER_IT)).hover()
      await expect(box(page)).toBeVisible()
      await page.mouse.move(1, 1)
      await expect(box(page)).toHaveCount(0)
      await page.evaluate(() => {
        delete document.documentElement.dataset.opened
      })
    }

    /* A slow finger, on the glass for longer than the mouse has to wait for the box: a quick one is gone to the event before
       a box that opens for it could have been drawn. */
    await page.locator(linkTo(AFTER_IT)).scrollIntoViewIfNeeded()

    const tile = await page.locator(linkTo(AFTER_IT)).boundingBox()
    const glass = await page.context().newCDPSession(page)

    await glass.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: (tile?.x ?? 0) + 20, y: (tile?.y ?? 0) + 12 }],
    })
    await page.waitForTimeout(300)
    await glass.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForURL(`**/sr/kalendar/${AFTER_IT.event.slug}`, { timeout: 10_000 })
    await page.waitForTimeout(400)
    expect(await page.evaluate(() => document.documentElement.dataset.opened)).toBeUndefined()
  })
}

test('the keyboard reaches a tile under the row that stays over the list, and opens the timetable with it', async ({ open }) => {
  const { page } = await open({ width: 390, text: 100 }, CALENDAR, READY, ANSWERS)

  await page.locator(linkTo(HIS)).focus()
  await page.keyboard.press('Shift+Tab')
  await expect(box(page)).toBeVisible()

  const seen = await page.evaluate(() => ({
    link: document.activeElement?.getBoundingClientRect().top ?? Number.NaN,
    row: document.querySelector('.calendar__bar')?.getBoundingClientRect().bottom ?? Number.NaN,
  }))

  expect(seen.link, 'the tile is not under the row').toBeGreaterThanOrEqual(seen.row - SLACK)
})
