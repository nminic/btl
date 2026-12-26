import { configure, getConfig, screen, within } from '@testing-library/react'
import type { BtlEvent, Race, Result } from '../../data/types'
import sr from '../../i18n/sr.json'
import { must } from '../../test/at'
import { anEvent, openEvent } from '../../test/anEventPage'
import { aRace } from '../../test/aRace'
import { SLOW } from '../../test/slow'

/* Every wait is half of the case's own clock, so that one which never comes fails on what it asked for and not on the
   clock of the case (btl/CLAUDE.md, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })
vi.setConfig({ testTimeout: SLOW })

it('gives a wait half of the clock of a case', () => {
  expect(getConfig().asyncUtilTimeout).toBe(SLOW / 2)
})

/**
 * THE HEAD OF AN EVENT in its three moments (owner, 26.12.2026): the leaf, the town with the country and the day of the
 * week, the organiser's page, and the one figure of the moment.
 */
const head = () => must(screen.getByRole('heading', { level: 1 }).closest('header'), 'the head')
const figure = () => head().querySelector('.event-count')?.textContent ?? null
const leaf = () => [...must(head().querySelector('.event-leaf'), 'a leaf').children].map((one) => one.textContent)
const line = () => must(head().querySelector('.event-head__meta'), 'the line').textContent

const on = (...dates: string[]): Race[] => dates.map((date, at) => aRace({ id: at + 1, name: `Trka ${String(at)}`, date }))

function run(id: number, over: Partial<Result>): Result {
  return {
    id,
    memberNumber: '000007',
    raceId: 1,
    raceName: 'Trka 0',
    eventName: 'Naša trka',
    eventSlug: 'nasa-trka-2027',
    date: '2027-04-18',
    distanceKm: 21.1,
    ascentM: 0,
    descentM: 0,
    seconds: 6000,
    points: 10,
    category: 'half',
    inItsSeason: true,
    inItsStanding: true,
    runner: { firstName: 'Ana', lastName: 'Primer', gender: 'F', ageBand: '40-54', beginner: false },
    ...over,
  }
}

describe('the head of an event', () => {
  it('says where it is and on which day of the week, with the date on the leaf and in words for whoever hears it', async () => {
    await openEvent({ races: on('2027-04-18'), today: '2027-01-01' })

    expect(leaf()).toEqual(['apr 2027', '18'])
    expect(head().querySelector('.event-leaf')).toHaveAttribute('aria-hidden', 'true')
    expect(line()).toBe('Beograd, Srbija · 18. aprila 2027., nedelja')
    expect(within(head()).queryByRole('link', { name: sr.event.organiserPage })).toBeNull()
  }, SLOW)

  it('stands on the day of the event itself while its races cannot be read, which their own box says', async () => {
    await openEvent({
      event: anEvent({ date: '2027-04-18' }),
      races: on('2027-04-17', '2027-04-18'),
      failing: '/api/races',
      today: '2027-01-01',
    })

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(leaf()).toEqual(['apr 2027', '18'])
    expect(figure()).toBe('107 dana do starta')
    expect(screen.queryByRole('region', { name: 'Staza' })).toBeNull()
  }, SLOW)

  it("leads to the organiser's page in a window of its own, in his words and not his address", async () => {
    await openEvent({
      event: anEvent({ link: 'https://primer.rs/trka' }),
      races: on('2027-04-18'),
      today: '2027-01-01',
    })

    const link = within(head()).getByRole('link', { name: sr.event.organiserPage })

    expect(link).toHaveAttribute('href', 'https://primer.rs/trka')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noreferrer noopener')
    expect(line()).not.toContain('primer.rs')
  }, SLOW)

  it.each<[string, string[], string[], string]>([
    ['two days', ['2027-04-18', '2027-04-17'], ['apr 2027', '17–18'], '17. aprila 2027. i 18. aprila 2027., subota i nedelja'],
    [
      'three days',
      ['2027-04-16', '2027-04-18', '2027-04-17'],
      ['apr 2027', '16–18'],
      'od 16. aprila 2027. do 18. aprila 2027., petak – nedelja',
    ],
    ['a turn of the month', ['2027-04-30', '2027-05-01'], ['apr 2027', '30–1'], '30. aprila 2027. i 1. maja 2027., petak i subota'],
  ])('says all of them for %s, off the races and not off the event', async (_what, dates, days, said) => {
    await openEvent({ races: on(...dates), today: '2027-01-01' })

    /* The dates of the races are read after the event is, so the head is asked until it says them. */
    await screen.findByText(days[1] ?? '')
    expect(leaf()).toEqual(days)
    expect(line()).toBe(`Beograd, Srbija · ${said}`)
  }, SLOW)
})

describe('the figure of the head', () => {
  it.each<[string, BtlEvent['kind'], string]>([
    ['2027-04-17', 'race', '1 dan do starta'],
    ['2027-04-16', 'race', '2 dana do starta'],
    ['2027-03-28', 'unscored', '21 dan do starta'],
    ['2027-04-17', 'training', '1 dan do treninga'],
    ['2027-04-13', 'training', '5 dana do treninga'],
    ['2027-04-17', 'gathering', '1 dan do skupa'],
    ['2027-04-18', 'race', 'Danas je dan trke'],
    ['2027-04-18', 'training', 'Danas je trening'],
    ['2027-04-18', 'gathering', 'Danas je skup'],
  ])('on %s of a %s of 18 April says „%s"', async (today, kind, said) => {
    await openEvent({
      event: anEvent({ kind }),
      races: kind === 'race' || kind === 'unscored' ? on('2027-04-18') : [],
      today,
    })

    expect(figure()).toBe(said)
  }, SLOW)

  it.each([
    [['2027-04-17', '2027-04-18'], '2027-04-16', '1 dan do starta'],
    [['2027-04-17', '2027-04-18'], '2027-04-17', 'Danas prvi dan'],
    [['2027-04-17', '2027-04-18'], '2027-04-18', 'Danas drugi dan'],
    [['2027-04-16', '2027-04-19'], '2027-04-16', 'Danas prvi dan'],
    /* A day of the weekend with no race on it is a day of it all the same. */
    [['2027-04-16', '2027-04-19'], '2027-04-18', 'Danas 3. dan'],
    [['2027-04-16', '2027-04-19'], '2027-04-19', 'Danas poslednji dan'],
  ])('of an event of %j read on %s says „%s"', async (dates, today, said) => {
    await openEvent({ races: on(...dates), today })

    await screen.findByText(must(said.split(/ (.*)/)[1], 'the words'))
    expect(figure()).toBe(said)
  }, SLOW)

  it('counts the members who ran once it has been run, each once, and nobody of another event or without a number', async () => {
    await openEvent({
      races: on('2027-04-18'),
      results: [
        run(1, {}),
        run(2, { raceId: 2 }),
        run(3, { memberNumber: '000032' }),
        run(4, { memberNumber: null, runner: null }),
        run(5, { memberNumber: '000001', eventSlug: 'druga-trka-2026' }),
      ],
      today: '2027-04-19',
    })

    await screen.findByText('naša člana su trčala')
    expect(figure()).toBe('2 naša člana su trčala')
  }, SLOW)

  it('says that they took part in an event the league does not score', async () => {
    await openEvent({
      event: anEvent({ kind: 'unscored' }),
      races: on('2027-04-18'),
      unscoredResults: [run(1, { points: 0 })],
      today: '2027-04-19',
    })

    await screen.findByText('naš član je učestvovao')
    expect(figure()).toBe('1 naš član je učestvovao')
  }, SLOW)

  it('is not there after an event nobody of ours ran, rather than a nought', async () => {
    await openEvent({
      races: on('2027-04-18'),
      results: [run(5, { eventSlug: 'druga-trka-2026' })],
      today: '2027-04-19',
    })

    await screen.findByText(sr.event.noResults)
    expect(figure()).toBeNull()
  }, SLOW)
})
