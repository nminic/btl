import { act, fireEvent, screen } from '@testing-library/react'
import { HOW_LONG_THE_DOOR_WAITS } from '../../session/useTheServersSession'
import sr from '../../i18n/sr.json'
import { anEvent, openEvent } from '../../test/anEventPage'
import { must } from '../../test/at'
import { aRace, aResult } from '../../test/raceHistory'
import { SLOW } from '../../test/slow'

/**
 * WHAT WAS DRAWN OF AN EVENT STAYS UNTIL THE PAGE THAT TAKES ITS PLACE IS DRAWN, WHATEVER THE READS DO (`EventDetail.tsx`,
 * `UnderTheHead`). Said of any order of events and not of the ones somebody thought of: twice a way round was found on
 * which the words and the races went, each past cases written for the one before it.
 *
 * Each case is one order: every read of the page comes, fails or hangs, before the bound or after it, and is asked again
 * where the page offers it. The seed makes the order, always the same one, and the order is written in what fails.
 */
const WORDS = 'Mapa je [tamo](https://primer.rs/mapa), prijave su [ovde](https://primer.rs/prijave), a slike [onde](https://primer.rs/slike).'
const DAY = '2026-12-26'
const before = anEvent({ id: 3, slug: 'trka-2025', date: '2025-12-26' })
const event = anEvent({ id: 4, slug: 'trka-2026', name: 'Trka uz reku', date: DAY, copiedFrom: 3, description: WORDS })
const raceBefore = aRace(30, before)
const race = { ...aRace(40, event, { name: 'Desetka' }), startTime: '09:00' }
const races = [raceBefore, race]
const ranBefore = aResult(300, raceBefore, before, '000002')
const ran = aResult(400, race, event, '000002')

const EDITIONS = `/api/events/${event.slug}/editions`
const READS = ['/api/races', '/api/results', '/api/unscored-results', '/api/competitors', EDITIONS] as const
type Read = (typeof READS)[number]

/** Numbers from 0 to 1, the same ones for the same seed. */
function numbersOf(seed: number): () => number {
  let state = seed

  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)

    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed

    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
}

/* By the elements and not by their roles, which would be worked out for the whole page some thirty times in a case. */
const words = () => [...document.querySelectorAll<HTMLElement>('.event__said')]
/** What says that the page is still being read, or that it could not be. The page of the day is drawn whatever became of
 *  the reads, and its own parts say what of them they lack. */
const unread = () =>
  figure().includes(sr.event.head.today)
    ? null
    : document.querySelector('.event-page__stack > .loader, .event-page__stack > .unreadable')
const noRaces = () => document.querySelector('.event-lanes') === null
const offered = () => [...document.querySelectorAll('.event-lane__act, .entry-way, .event-acts')]
const askingAgain = () => [...document.querySelectorAll<HTMLElement>('.unreadable button')]
/** The figure in the head, where it is said to anybody. */
const figure = () =>
  document.querySelector('.event-head:not(.event-head--held) .event-count:not([aria-hidden])')?.textContent ?? ''
const isBefore = (one: Element, other: Element) =>
  Boolean(one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING)

const PAGES = [
  ['on the day, with a run of it in', DAY, [ranBefore, ran]],
  ['on the day, with none', DAY, [ranBefore]],
  ['the day after', '2026-12-27', [ranBefore, ran]],
  ['long after, where nobody of ours ran', '2027-06-01', [ranBefore]],
] as const
const ORDERS = 16

describe.each(PAGES)('%s', (_page, today, results) => {
  it.each(Array.from({ length: ORDERS }, (_none, at) => at + 1))('takes nothing back, order %i', async (seed) => {
    vi.useFakeTimers()
    onTestFinished(() => void vi.useRealTimers())
    const next = numbersOf(seed)
    const oneOf = <T,>(all: readonly T[]) => must(all[Math.floor(next() * all.length)], 'one of them')
    const answers: Record<Read, unknown> = {
      '/api/races': races,
      '/api/results': results,
      '/api/unscored-results': [],
      '/api/competitors': [],
      [EDITIONS]: [],
    }
    const out = new Map<Read, ((response: Response) => void)[]>(READS.map((read) => [read, []]))
    const ended = new Map<Read, 'came' | 'failed'>()
    const asked = (read: Read) => must(out.get(read), 'a read')
    const order: string[] = []
    let waited = 0

    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
    const end = async (read: Read, how: 'came' | 'failed') => {
      order.push(`${read} ${how}`)
      ended.set(read, how)
      asked(read)
        .splice(0)
        .forEach((answer) => answer(how === 'came' ? Response.json(answers[read]) : new Response(null, { status: 500 })))
      await wait(0)
    }

    await openEvent({
      event,
      events: [before],
      races,
      today,
      as: 'superadmin',
      answering: (name) => {
        const read = READS.find((one) => one === name)

        return read === undefined ? null : new Promise<Response>((answer) => asked(read).push(answer))
      },
    })
    await wait(0)
    expect(screen.getByRole('heading', { level: 1, name: event.name })).toBeInTheDocument()

    let saidOnce = false
    let racesOnce = false
    /* Whether the words stand over what says that the page is being read, while it is. */
    let over: boolean | null = null

    const look = () => {
      const so = order.join(', ')
      const reading = unread()
      const [said] = words()

      if (racesOnce) {
        expect(noRaces() && reading !== null, `the races went: ${so}`).toBe(false)
      }

      if (saidOnce) {
        expect(words(), `the words went: ${so}`).toHaveLength(1)
        expect(document.activeElement, `the keyboard left the words: ${so}`).toHaveAttribute('href', 'https://primer.rs/prijave')
      }

      if (reading !== null) {
        expect(offered(), `offered before the page is read: ${so}`).toEqual([])
        expect(screen.queryByText(sr.event.noResults), `said that nobody ran: ${so}`).toBeNull()
        const failing = reading.matches('.unreadable')

        expect([...ended.values()].includes('failed') || !failing, `said to have failed: ${so}`).toBe(true)
        expect(failing || READS.some((read) => ended.get(read) !== 'came'), `said to be on its way: ${so}`).toBe(true)
      }

      if (ended.get('/api/results') !== 'came' || ended.get('/api/unscored-results') !== 'came') {
        expect(figure(), `a number before the runs are in: ${so}`).not.toMatch(/\d/)
      }

      if (reading === null || said === undefined) {
        over = null
      } else {
        const now = isBefore(said, reading)

        expect(over ?? now, `the words changed places while the page was read: ${so}`).toBe(now)
        over = now
      }

      if (!saidOnce && reading !== null) {
        const late = waited >= HOW_LONG_THE_DOOR_WAITS
        const failed = reading.matches('.unreadable')

        expect(said !== undefined, `the words ahead of the page: ${so}`).toBe(late || failed)
        expect(over, `what stands first: ${so}`).toBe(said === undefined ? null : late)
        /* What the races are is said with the words, once they are in. */
        expect(noRaces(), `the races ahead of the page: ${so}`).toBe(said === undefined || ended.get('/api/races') !== 'came')
      }

      if (said !== undefined && !saidOnce) {
        saidOnce = true
        act(() => must(document.querySelector<HTMLElement>('.event__said a[href="https://primer.rs/prijave"]'), 'the link').focus())
      }

      racesOnce ||= !noRaces()
    }

    look()

    for (let step = 0; step < 9; step += 1) {
      const on = READS.filter((read) => asked(read).length > 0)
      const chance = next()

      if (chance < 0.2 || (on.length === 0 && askingAgain().length === 0)) {
        const ms = oneOf([HOW_LONG_THE_DOOR_WAITS * 0.3, HOW_LONG_THE_DOOR_WAITS])

        order.push(`${String(ms)} ms`)
        waited += ms
        await wait(ms)
      } else if (askingAgain().length > 0 && (chance < 0.5 || on.length === 0)) {
        order.push('asked again')
        fireEvent.click(oneOf(askingAgain()))
        await wait(0)
      } else {
        await end(oneOf(on), next() < 0.45 ? 'failed' : 'came')
      }

      look()
    }

    /* And whatever happened, the page is read once every read has come. */
    for (let left = 0; left < 12 && (READS.some((read) => asked(read).length > 0) || askingAgain().length > 0); left += 1) {
      for (const read of READS.filter((one) => asked(one).length > 0)) {
        await end(read, 'came')
        look()
      }

      for (const button of askingAgain()) {
        fireEvent.click(button)
      }

      await wait(0)
      look()
    }

    expect(document.querySelector('.event-page .loader, .event-page .unreadable'), order.join(', ')).toBeNull()
    expect(words()).toHaveLength(1)
    /* And what was looked for all along is there to be found. */
    expect(offered().length).toBeGreaterThan(0)
  }, SLOW)
})
