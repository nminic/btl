import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import { SLACK, label, notMeasured, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/*
 * WHO IS GOING TO A RACE, AS CIRCLES AT THE START OF ITS LANE, MEASURED WITH THIRTY OF THEM (owner, 28.11.2026, PDL
 * P6: „stoje svi kružići, prelamaju se u više redova kad ih je mnogo"; and 26.12.2026, the approved draft of the page of
 * an event, where they stand on the lane of their race).
 *
 * What is measured at 360, 768 and 1280: the page never scrolls sideways; the circles wrap onto more than one line
 * inside the lane, between its start and its finish; every circle is a target of at least 24px (WCAG 2.2 SC 2.5.8);
 * and every lane of the event begins on one line. And the tile of the calendar carries the small number of members
 * going, inside its own day.
 */

test.use({ theDay: '2026-08-01' })

function sample<T>(name: string): T {
  const read: T = JSON.parse(readFileSync(fileURLToPath(new URL(`../src/test/mock/${name}.json`, import.meta.url)), 'utf-8'))

  return read
}

type Member = Record<string, unknown> & { memberNumber: string; firstName: string; lastName: string }

const EVERYBODY = sample<Member[]>('competitors').filter((one) => Reflect.get(one, 'active') !== false)

/* Thirty members on the long race of Beogradski maraton (race 126), the first of them signed in; and three on
   the short one, so the event has two races of different crowds. */
const THIRTY = EVERYBODY.slice(0, 30)
const READER = THIRTY[0]

const ANSWERS: Answers = {
  '/api/me': {
    role: 'competitor',
    account: 1,
    member: { memberNumber: READER?.memberNumber, firstName: READER?.firstName, lastName: READER?.lastName, active: true },
    seasonsOpenForAReport: [2027],
  },
  '/api/events': sample('events'),
  '/api/races': sample('races'),
  '/api/competitors': EVERYBODY,
  '/api/results': [],
  '/api/unscored-results': [],
  '/api/comments': [],
  '/api/frozen-seasons': [],
  '/api/attendance': [
    ...THIRTY.map((one) => ({ raceId: 126, memberNumber: one.memberNumber })),
    ...THIRTY.slice(5, 8).map((one) => ({ raceId: 125, memberNumber: one.memberNumber })),
  ],
}

const WIDTHS = [
  { width: 360, text: 100 },
  { width: 768, text: 100 },
  /* The narrowest screen a lane stands in one row with its name and its switch at (`event/EventPage.css`, 51.25em). */
  { width: 820, text: 100 },
  { width: 1280, text: 100 },
  /* And the largest text the portal is measured at, where the words take the most of the box. */
  { width: 360, text: 200 },
  { width: 1280, text: 200 },
  { width: 1700, text: 200 },
] satisfies At[]

for (const at of WIDTHS) {
  test(`thirty circles wrap on the lane of their race and the page does not move sideways, ${label(at)}`, async ({ open }) => {
    if (THIRTY.length < 30 || READER === undefined) {
      throw notMeasured(`the generated list has ${String(EVERYBODY.length)} active members, fewer than thirty`)
    }

    /* Short enough that the page scrolls, which is what a desktop reader has and what the harness asks for. */
    const { page, probe } = await open({ ...at, height: 480 }, '/sr/kalendar/beogradski-maraton-2027', '.event-lanes', ANSWERS)

    await page.locator('.going__faces').first().waitFor({ state: 'attached', timeout: 10_000 })
    await page.waitForFunction(() => document.getAnimations().length === 0)

    const seen = await page.evaluate(() => {
      const lanes = [...document.querySelectorAll('.event-lane')].map((lane) => {
        const track = lane.querySelector('.event-lane__track')?.getBoundingClientRect()
        const faces = [...lane.querySelectorAll('.going__face')].map((one) => one.getBoundingClientRect())

        return {
          name: lane.querySelector('.event-lane__name')?.getBoundingClientRect().width ?? 0,
          start: track?.left ?? Number.NaN,
          finish: (track?.right ?? Number.NaN) - 16,
          top: track?.top ?? Number.NaN,
          bottom: track?.bottom ?? Number.NaN,
          faces: faces.map(({ left, right, top, bottom }) => ({ left, right, top, bottom })),
        }
      })

      return { lanes, switches: document.querySelectorAll('.event-lane button[aria-pressed]').length }
    })
    const crowded = seen.lanes.find((lane) => lane.faces.length >= 30)

    if (crowded === undefined || seen.lanes.length < 2) {
      throw notMeasured(`the lanes drew ${seen.lanes.map((lane) => String(lane.faces.length)).join(', ')} circles`)
    }

    expect(crowded.faces.length, 'every one of the thirty is drawn').toBe(30)
    expect(
      new Set(crowded.faces.map((one) => Math.round(one.top))).size,
      'thirty circles stand on one line, so they did not wrap',
    ).toBeGreaterThan(1)

    for (const lane of seen.lanes) {
      expect(lane.name, 'the name of a race has no room for a word').toBeGreaterThanOrEqual((100 * at.text) / 100)
      expect(lane.start, 'one lane begins on another line than the rest').toBeCloseTo(crowded.start, 0)

      for (const face of lane.faces) {
        expect(Math.min(face.right - face.left, face.bottom - face.top), 'smaller than a target owes').toBeGreaterThanOrEqual(24)
        /* Two more on every side for the ring round a face. */
        expect(face.left - 2, 'a circle stands over the start').toBeGreaterThanOrEqual(lane.start - SLACK)
        expect(face.right + 2, 'a circle stands on the finish').toBeLessThanOrEqual(lane.finish + SLACK)
        expect(face.top - 2, 'a circle stands above its lane').toBeGreaterThanOrEqual(lane.top - SLACK)
        expect(face.bottom + 2, 'a circle stands under its lane').toBeLessThanOrEqual(lane.bottom + SLACK)
      }
    }

    /* One switch per race still ahead, and the event has two. */
    expect(seen.switches).toBe(2)
    expect(probe.sideways).toBe(0)
  })

  test(`the tile of the calendar carries the number of members going inside its own day, ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, '/sr/kalendar?mesec=2027-04', '.tile__going', ANSWERS)

    const seen = await page.evaluate(() => {
      const number = [...document.querySelectorAll('.tile__going')].find((one) => one.getBoundingClientRect().width > 0)
      const chip = number?.closest('.tile')?.getBoundingClientRect()
      const drawn = number?.getBoundingClientRect()

      return {
        text: number?.querySelector('span[aria-hidden="true"]')?.textContent ?? null,
        inside: chip !== undefined && drawn !== undefined && drawn.left >= chip.left - 0.5 && drawn.right <= chip.right + 0.5,
      }
    })

    if (seen.text === null) {
      throw notMeasured('no tile drew the number of members going')
    }

    /* Thirty on the long race and three of them on the short one: thirty different members. */
    expect(seen.text).toBe('30')
    expect(seen.inside, 'the number stands outside its tile').toBe(true)
    expect(probe.sideways).toBe(0)
  })
}
