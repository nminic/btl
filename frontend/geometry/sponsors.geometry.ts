import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import { test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'
import { THE_DAY_THE_SUITE_IS_READ_AS } from '../src/test/theDay.ts'

/**
 * THE FRONT PAGE WITH A SPONSOR (owner, 20.12.2026, PDL „Izgled sponzora"), MEASURED IN CHROME AT 360, 768,
 * 1280 AND 1366.
 *
 * jsdom lays nothing out, so every sentence below is a measurement:
 *
 * - **the calendar shows at least six races** with a sponsor („kalendar treba da prikazuje bar 6 trka"), and
 *   every one of them stands inside its card;
 * - **the box of the day is as tall as it needs** and takes none of the column's room: the calendar is what
 *   the column leaves, and the two columns end on one line;
 * - **the box stands 8px lower than the cards of the page** („Smanji još boks za 5 px", owner, 20.12.2026): 6px
 *   between its title, its logo and its text, and with that the calendar of the day the suite is read as has
 *   room for a **seventh race** at 1280 and 1366 (4.8px short before);
 * - **what the calendar has over stands round the logo**, as much over it as under it, and under the last race stands
 *   the padding of its card and nothing else (owner, 31.12.2026: „da se rasporedi iznad i ispod logoa sponzora");
 * - **the logo alone is the link** (owner, 20.12.2026: „Kako bi bilo da se izbaci linkovan naziv, nego da samo
 *   logo bude link?"): the link is as tall as the logo and no taller, the name is written nowhere in the box,
 *   and a keyboard that reaches the link draws a ring round it;
 * - **the text of the box is the text of the page**, as long as two sentences (the owner tried it three times
 *   as large and withdrew it: the box was 607px tall), in the width of the box, with none of it cut off or
 *   standing out sideways;
 * - **a logo of the strip stands on the dark page itself**, in no frame and on no plate, and **the line under
 *   the logos is as far from them as the line over them**, whatever the height of the logo;
 * - **no sideways scroll**.
 *
 * The logos are two drawings in the proportion of the real ones (a wide mark, three to one), so that the sizes
 * measured are the sizes a real logo is drawn at, and nothing depends on the bytes of a file.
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

/** A white mark of the given proportion, on nothing, as a picture the page can draw. */
const mark = (width: number, height: number) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${String(width)} ${String(height)}"><rect width="${String(width)}" height="${String(height)}" fill="#fff"/></svg>`)}`

const WIDE = mark(432, 128)
const WIDER = mark(472, 128)

const sponsor = (id: number, name: string, logo: string) => ({
  id,
  name,
  url: `https://primer.test/${String(id)}`,
  logo,
  description:
    'Dresovi i trenerke po meri, od dizajna i kroja do sublimacione štampe, od 2003. Preko 150 dizajnera, krojača, šivača i štampara opremaju klubove i reprezentacije širom regiona.',
  language: 'sr',
})

/** Twelve races ahead of the day the page is read as, one a week, so that the calendar has more than it shows. */
function ahead(day: string) {
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(`${day}T12:00:00Z`)

    date.setUTCDate(date.getUTCDate() + 7 * (index + 1))

    return {
      id: 900 + index,
      slug: `trka-${String(index)}`,
      name: `Trka ${String(index + 1)}`,
      date: date.toISOString().slice(0, 10),
      city: 'Beograd',
      country: 'RS',
      kind: 'race',
      featured: false,
      highlighted: false,
      description: '',
      link: '',
      copiedFrom: null,
      startTime: '',
    }
  })
}

/** Half a pixel: a box of a fraction of a pixel is the same box. */
const SAME = 0.5

/** A pixel: the two lines are drawn on whole pixels and a logo is centred on a half one. */
const ONE_PIXEL = 1

const WIDTHS: At[] = [360, 768, 1280, 1366].map((width): At => ({ width, text: 100 }))

for (const at of WIDTHS) {
  test(`a sponsor on the front page: six races, a box as tall as it needs, a frameless strip, at ${String(at.width)}px`, async ({
    open,
    theDay,
  }) => {
    const answers: Answers = {
      ...everyAnswer(),
      '/api/events': ahead(theDay),
      '/api/sponsors': {
        ofTheDay: sponsor(1, 'GB3', WIDE),
        strip: [sponsor(1, 'GB3', WIDE), sponsor(2, 'Sportska prodavnica', WIDER)],
      },
    }
    const { page, probe } = await open(at, '/sr', '.sponsor-strip__logo', answers)

    await page.evaluate(() => Promise.all([...document.querySelectorAll<HTMLImageElement>('img.sponsor-day__logo, img.sponsor-strip__logo')].map((one) => one.decode())))

    /* THE CALENDAR COUNTS ITS ROWS AGAIN ON THE FRAME AFTER ITS HEIGHT CHANGED (`home/rowsThatFit.ts`), so the page is
       read once the number of races and the room round the logo have stood still for twenty frames. Read at once, it
       was six races of the seven it settles on, about once in forty openings. */
    await page.evaluate(
      () =>
        new Promise<void>((settled) => {
          const now = () =>
            `${String(document.querySelectorAll('.home__next .extract__row').length)} ${document.querySelector<HTMLElement>('.home__split--sponsored')?.style.getPropertyValue('--sponsor-room') ?? ''}`
          let before = now()
          let still = 0

          const look = () => {
            const seen = now()

            still = seen === before ? still + 1 : 0
            before = seen

            if (still >= 20) {
              settled()
            } else {
              requestAnimationFrame(look)
            }
          }

          requestAnimationFrame(look)
        }),
    )

    const seen = await page.evaluate(() => {
      const box = (element: Element | null) => {
        if (element === null) {
          throw new Error('something the front page draws is not there')
        }

        const { top, bottom, left, right, width, height } = element.getBoundingClientRect()

        return { top, bottom, left, right, width, height }
      }
      const one = (selector: string) => document.querySelector(selector)
      const text = one('.sponsor-day__text')
      const tile = one('.sponsor-strip__tile')

      if (text === null || tile === null) {
        throw new Error('the box or the strip is not there')
      }

      const root = Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
      const card = box(one('.home__next > .card'))
      const strip = box(one('.sponsor-strip'))

      return {
        rows: [...document.querySelectorAll('.home__next .extract__row')].map((row) => box(row)),
        card,
        left: one('.home__colL') === null ? null : box(one('.home__colL')),
        right: one('.home__colR') === null ? null : box(one('.home__colR')),
        lastLeft: one('.home__address') === null ? null : box(one('.home__address')),
        lastRight: one('.home__calc') === null ? null : box(one('.home__calc')),
        textSize: Number.parseFloat(getComputedStyle(text).fontSize) / root,
        textFits: text.scrollWidth <= text.clientWidth,
        textBox: box(text),
        theBox: box(one('.sponsor-day')),
        underTheText: Number.parseFloat(getComputedStyle(one('.sponsor-day') ?? text).paddingBottom) + Number.parseFloat(getComputedStyle(one('.sponsor-day') ?? text).borderBottomWidth),
        logo: box(one('.sponsor-day__logo')),
        heading: box(one('#sponsor-heading')),
        underTheList: Number.parseFloat(getComputedStyle(one('.home__next > .card') ?? text).paddingBottom) + Number.parseFloat(getComputedStyle(one('.home__next > .card') ?? text).borderBottomWidth),
        link: box(one('.sponsor-day__link')),
        gap: Number.parseFloat(getComputedStyle(one('.sponsor-day') ?? text).rowGap),
        nameWritten: one('.sponsor-day__name') !== null,
        tileBorder: getComputedStyle(tile).borderTopWidth,
        tileBackground: getComputedStyle(tile).backgroundColor,
        strip,
        logos: [...document.querySelectorAll('.sponsor-strip__logo')].map((logo) => box(logo)),
        foot: box(one('.shell__footer')),
      }
    })

    expect(probe.sideways, 'the page scrolls sideways').toBe(0)

    /* CLOSER TOGETHER: 6px between title, logo and text, where a card keeps 10. MUTATION: the old gap
       (`var(--space-10)`), which also leaves the calendar 4.8px short of its seventh race below. */
    expect(seen.gap, 'the box keeps the gap of the other cards').toBe(6)

    /* THE SEVENTH RACE, on the day whose left column is the taller one (the other day's right column sets the
       height of the page, and no box can make room there). */
    if (at.width >= 1280 && theDay === THE_DAY_THE_SUITE_IS_READ_AS) {
      expect(seen.rows.length, 'the calendar has no room for a seventh race').toBeGreaterThanOrEqual(7)
    }

    /* THE LOGO ALONE IS THE LINK. MUTATIONS: the name back under the logo (the link grows by a line and the name
       is there); the logo drawn outside the link (no box to measure at all). */
    expect(seen.nameWritten, 'the name is written under the logo').toBe(false)
    expect(Math.abs(seen.link.height - seen.logo.height), 'the link is taller than the logo').toBeLessThanOrEqual(ONE_PIXEL)

    /* A KEYBOARD THAT REACHES IT DRAWS A RING (WCAG 2.4.7): focus comes by Tab and not by the script, since a
       ring that is drawn for `:focus-visible` is not drawn for a focus the script gave. */
    await page.locator('a.sponsor-day__link').focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')

    const ring = await page.evaluate(() => {
      const link = document.querySelector('a.sponsor-day__link')

      return link === document.activeElement && link !== null
        ? { style: getComputedStyle(link).outlineStyle, width: Number.parseFloat(getComputedStyle(link).outlineWidth) }
        : null
    })

    expect(ring, 'Tab did not land on the logo of the box').not.toBeNull()
    expect(ring?.style).not.toBe('none')
    expect(ring?.width).toBeGreaterThan(0)

    /* THE CALENDAR: six races, each inside its card. */
    expect(seen.rows.length, 'the calendar shows fewer than six races with a sponsor').toBeGreaterThanOrEqual(6)

    for (const row of seen.rows) {
      expect(row.bottom, 'a race stands out of the bottom of its card').toBeLessThanOrEqual(seen.card.bottom + SAME)
    }

    /* ROUND THE LOGO: as much over it as under it, at least the 12px and the line the last race gave up, and nothing
       left under that race but its card's own padding. MUTATIONS: the padding of `.sponsor-day__top` gone; `given` left
       out of the count (`rowsThatFit.ts`), which leaves a row's worth of emptiness under the last race. */
    const over = seen.logo.top - seen.heading.bottom
    const under = seen.textBox.top - seen.logo.bottom

    expect(Math.abs(over - under), `${String(over)}px over the logo and ${String(under)}px under it`).toBeLessThanOrEqual(ONE_PIXEL)
    expect(over, 'the logo was given nothing').toBeGreaterThanOrEqual(6 + 6.5 - SAME)
    expect(seen.card.bottom - seen.underTheList - (seen.rows.at(-1)?.bottom ?? 0), 'an empty strip under the last race').toBeLessThanOrEqual(ONE_PIXEL)

    /* THE BOX: the text of the page, whole, in its own width. */
    expect(seen.textSize).toBe(1)
    expect(seen.textFits, 'the text of the box is wider than the box').toBe(true)
    expect(seen.textBox.right).toBeLessThanOrEqual(seen.theBox.right + SAME)
    expect(seen.logo.height).toBe(82)
    /* AS TALL AS IT NEEDS: nothing stands under the text but the card's own padding and border, so the box has
       taken none of the room of the column. MUTATION: `.home__sponsor` back to `flex: 1 1 auto`. */
    expect(seen.theBox.bottom - seen.textBox.bottom, 'the box is taller than its own text, logo and name').toBeLessThanOrEqual(seen.underTheText + SAME)
    expect(seen.logo.right).toBeLessThanOrEqual(seen.theBox.right + SAME)

    /* TWO COLUMNS END ON ONE LINE, whichever of the two is the taller. */
    if (seen.left !== null && seen.right !== null && seen.lastLeft !== null && seen.lastRight !== null) {
      /* The grid stretches both columns to the taller one, so their own bottoms are always one line and say
         nothing. What says it is where the LAST BOX of each column ends: the address on the left and the
         calculator on the right. MUTATION: `flex: none` on `.home__split--sponsored .home__next` leaves the
         calendar at its six rows, the right column shorter than the left, and the calculator above the address. */
      expect(
        Math.abs(seen.lastLeft.bottom - seen.lastRight.bottom),
        `the address ends at ${String(seen.lastLeft.bottom)} and the calculator at ${String(seen.lastRight.bottom)}`,
      ).toBeLessThanOrEqual(SAME)
    }

    /* THE STRIP: on the page, in no frame. */
    expect(seen.tileBorder).toBe('0px')
    expect(seen.tileBackground).toBe('rgba(0, 0, 0, 0)')

    /* THE LINE OVER THE LOGOS (the strip's own border, one pixel) AND THE LINE UNDER THEM (the border of the foot). */
    for (const logo of seen.logos) {
      const over = logo.top - (seen.strip.top + 1)
      const under = seen.foot.top - logo.bottom

      expect(Math.abs(over - under), `the line under a logo is ${String(under)}px from it and the line over it ${String(over)}px`).toBeLessThanOrEqual(ONE_PIXEL)
    }
  })
}
