import { eventsInTheLeague, offersFor } from '../pages/admin/leagueTableList'
import { inPeriod } from '../pages/admin/eventTableList'
import { racesByEvent } from '../pages/league/leagueCounting'
import { leagueTable } from '../pages/league/leagueTable'
import { eventsToOffer, everyEventToOffer } from '../pages/member/eventsToOffer'
import { aDayOfStarts, FROM_THE_FIRST, FROM_THE_LAST, THE_DAY, theRacesOf } from '../test/aDayOfStarts'
import { anEvent } from '../test/anEventPage'
import { aRace } from '../test/aRace'
import { eventsOnDay, monthDrawing, upcomingSeries } from './derive'
import { plannedBy } from './going'
import { byStart, onTheDay } from './startOrder'
import type { BtlEvent, League, Race } from './types'

const league = (raceIds: number[], season = 2027): League => ({
  id: 1,
  slug: 'liga',
  name: 'Liga',
  season,
  raceIds,
  eventIds: [],
  rules: '',
  prizes: '',
  logo: null,
  crop: null,
  smallLogo: null,
  frozen: false,
  highlightsEvents: false,
})

/** The tiles of the days of May 2027, in the order each day draws them. */
const tilesOfMay = (events: BtlEvent[], races: Race[], perDay = 9) =>
  monthDrawing(events, races, 2027, 5, perDay).map(({ drawn }) =>
    drawn.flatMap((one) => (one.at === 'hollow' ? [] : [one.event.name])),
  )

/**
 * EVERY LIST THAT GOES BY THE DAY, over the same day (owner, 27.12.2026: „hronološki od prve do poslednje”, „i gde još misliš
 * da treba”).
 */
const LISTS: Record<string, (events: BtlEvent[], races: Race[]) => string[]> = {
  'the month of the calendar': (events, races) => tilesOfMay(events, races)[8] ?? [],
  'the day of the calendar': (events, races) => eventsOnDay(events, races, THE_DAY).map((one) => one.name),
  '„Priprema, pozor, SAD!”': (events) => upcomingSeries(events, '2027-05-01', 9).map((one) => one.name),
  '„Predstojeći” of the administration': (events) =>
    inPeriod(events, 'upcoming', null, '2027-05-01').map((one) => one.name),
  'the events of a league in the administration': (events, races) =>
    eventsInTheLeague(league(races.map((one) => one.id)), races, events).map((one) => one.event.name),
  'what a league may take': (events, races) =>
    offersFor(league([]), races, events, (one) => one.name, () => '')
      .filter((one) => one.race === null)
      .map((one) => one.label),
  'the events of a league on its page': (events, races) => racesByEvent(races, events).map((one) => one.event.name),
  'the columns of the standing of a league': (events, races) =>
    leagueTable(league(races.map((one) => one.id)), events, races, [], []).columns.map((one) => one.name),
}

describe('a day goes from the first start to the last', () => {
  it.each(Object.entries(LISTS))('in %s', (_, listed) => {
    const events = aDayOfStarts()

    expect(listed(events, theRacesOf(events))).toEqual(FROM_THE_FIRST)
    /* And whatever order they are handed over in. */
    expect(listed(events.toReversed(), theRacesOf(events))).toEqual(FROM_THE_FIRST)
  })

  it('and two of one name that nobody wrote an hour for go by their numbers', () => {
    const two = [4, 3].map((id) => anEvent({ id, slug: `t-${String(id)}`, name: 'Trening', kind: 'training', date: THE_DAY }))

    expect(eventsOnDay(two, [], THE_DAY).map((one) => one.id)).toEqual([3, 4])
  })

  it('and the day before it stands before it, whatever its hour', () => {
    const late = anEvent({ id: 50, name: 'Subota uveče', date: '2027-05-08', startsAt: '2027-05-08T20:00:00Z' })
    const early = anEvent({ id: 40, name: 'Ponoć', date: '2027-05-10', startsAt: '2027-05-09T04:00:00Z' })

    expect([early, ...aDayOfStarts(), late].sort((one, other) => byStart(one, other)).map((one) => one.name)).toEqual([
      'Subota uveče',
      ...FROM_THE_FIRST,
      'Ponoć',
    ])
  })
})

describe('a list from the newest goes from the last start of its day', () => {
  const events = aDayOfStarts()

  it('and its days from the last one, whatever their hours', () => {
    const days = [
      anEvent({ id: 1, name: 'Petak', date: '2027-05-07', startsAt: '2027-05-07T20:00:00Z' }),
      anEvent({ id: 2, name: 'Nedelja', date: '2027-05-09', startsAt: '2027-05-09T05:00:00Z' }),
      anEvent({ id: 3, name: 'Subota', date: '2027-05-08', startsAt: '2027-05-08T10:00:00Z' }),
    ]

    expect(inPeriod(days, 'past', null, '2027-06-01').map((one) => one.id)).toEqual([2, 3, 1])
    expect(everyEventToOffer(days, '2027-06-01').map((one) => one.value)).toEqual(['Nedelja', 'Subota', 'Petak'])
  })

  it('in „Prošli” of the administration', () => {
    expect(inPeriod(events, 'past', null, '2027-06-01').map((one) => one.name)).toEqual(FROM_THE_LAST)
  })

  it('in the box „Događaj” of a result, the member’s and the moderator’s', () => {
    expect(eventsToOffer(events, [2027], '2027-06-01').map((one) => one.value)).toEqual(FROM_THE_LAST)
    expect(everyEventToOffer(events, '2027-06-01').map((one) => one.value)).toEqual(FROM_THE_LAST)
  })
})

describe('a day before the hours were written keeps the order it had', () => {
  const events = ['2026-12-31', '2027-01-01'].map((date) =>
    aDayOfStarts(date).map((one) => ({ ...one, startsAt: '' })),
  )
  const handed = ['Avala', 'Cer', 'Bizon', 'Zlatar', 'Ada', 'Arena']
  const named = ['Ada', 'Arena', 'Avala', 'Bizon', 'Cer', 'Zlatar']

  it('which was the server’s in the calendar and in the box of a result, and the name in the administration and a league', () => {
    const [before = [], after = []] = events
    const on = (list: BtlEvent[], day: string) => eventsOnDay(list, theRacesOf(list), day).map((one) => one.name)

    expect(on(before, '2026-12-31')).toEqual(handed)
    expect(on(after, '2027-01-01')).toEqual(named)
    expect(everyEventToOffer(before, '2027-06-01').map((one) => one.value)).toEqual(handed)
    expect(inPeriod(before, 'past', null, '2027-06-01').map((one) => one.name)).toEqual(named)
    expect(racesByEvent(theRacesOf(before), before).map((one) => one.event.name)).toEqual(named)
  })

  it('and the number in the lists of a league in the administration', () => {
    const [before = []] = events
    const races = theRacesOf(before)
    const byNumber = (list: BtlEvent[]) =>
      eventsInTheLeague(league(races.map((one) => one.id), 2026), races, list).map((one) => one.event.name)
    const offered = offersFor(league([], 2026), races, before.toReversed(), (one) => one.name, () => '')

    expect(byNumber(before.toReversed())).toEqual(handed)
    expect(offered.filter((one) => one.race === null).map((one) => one.label)).toEqual(handed)
  })

  it('though an hour somebody did write puts it first', () => {
    const [before = []] = events
    const one = before.map((event) => (event.id === 5 ? { ...event, startsAt: '2026-12-31T22:00:00Z' } : event))

    expect(eventsOnDay(one, theRacesOf(one), '2026-12-31').map((event) => event.name)).toEqual([
      'Ada', 'Avala', 'Cer', 'Bizon', 'Zlatar', 'Arena',
    ])
  })
})

describe('an event of more days goes by the first start of the day it is drawn on', () => {
  /* The weekend begins last on the Saturday and first on the Sunday, and its own answer is the Saturday's. */
  const weekend = anEvent({ id: 1, name: 'Vikend', date: '2027-05-08', startsAt: '2027-05-08T16:00:00Z' })
  const events = [
    weekend,
    anEvent({ id: 2, name: 'Subotnja', date: '2027-05-08', startsAt: '2027-05-08T08:00:00Z' }),
    anEvent({ id: 3, name: 'Nedeljna', date: '2027-05-09', startsAt: '2027-05-09T07:00:00Z' }),
    /* Before the weekend's Sunday, though the weekend began the day before. */
    anEvent({ id: 4, name: 'Zora', date: '2027-05-09', startsAt: '2027-05-09T03:00:00Z' }),
  ]
  const races = [
    aRace({ id: 1, eventId: 1, date: '2027-05-08', startsAt: '2027-05-08T16:00:00Z' }),
    aRace({ id: 2, eventId: 1, date: '2027-05-09', startsAt: '2027-05-09T10:00:00Z' }),
    aRace({ id: 3, eventId: 1, date: '2027-05-09', startsAt: '2027-05-09T06:00:00Z' }),
    aRace({ id: 4, eventId: 1, date: '2027-05-09', startsAt: '' }),
    aRace({ id: 5, eventId: 1, date: '2027-05-11', startsAt: '2027-05-11T05:00:00Z' }),
    aRace({ id: 6, eventId: 2, date: '2027-05-08', startsAt: '2027-05-08T08:00:00Z' }),
    /* Another event's, earlier than any of the weekend's: it says nothing of it. */
    aRace({ id: 7, eventId: 3, date: '2027-05-09', startsAt: '2027-05-09T07:00:00Z' }),
    aRace({ id: 8, eventId: 9, date: '2027-05-09', startsAt: '2027-05-09T01:00:00Z' }),
  ]
  const on = (day: string) => eventsOnDay(events, races, day).map((one) => one.name)

  it('on the page of each day', () => {
    expect(on('2027-05-08')).toEqual(['Subotnja', 'Vikend'])
    expect(on('2027-05-09')).toEqual(['Zora', 'Vikend', 'Nedeljna'])
  })

  it('and has no start on a day between, on which nothing of it is run', () => {
    expect(onTheDay(weekend, races, '2027-05-10').startsAt).toBe('')
    expect(onTheDay(weekend, races, '2027-05-09')).toEqual({
      id: 1, name: 'Vikend', date: '2027-05-09', startsAt: '2027-05-09T06:00:00Z',
    })
  })
})

describe('the month of the calendar', () => {
  it('goes by the start of the day a tile stands on, not of the day its event was entered under', () => {
    const events = [
      anEvent({ id: 1, name: 'Prvog u mesecu', date: '2027-05-01' }),
      anEvent({ id: 2, name: 'Raniji', date: THE_DAY, startsAt: '2027-05-09T06:00:00Z' }),
      anEvent({ id: 3, name: 'Kasniji', date: THE_DAY, startsAt: '2027-05-09T08:00:00Z' }),
    ]
    const races = [
      aRace({ id: 1, eventId: 1, date: THE_DAY, startsAt: '2027-05-09T07:00:00Z' }),
      ...theRacesOf(events.slice(1)),
    ]

    expect(tilesOfMay(events, races)[8]).toEqual(['Raniji', 'Prvog u mesecu', 'Kasniji'])
  })

  it('sends to the page of the day what is run last', () => {
    const events = aDayOfStarts()
    const [day] = monthDrawing(events, theRacesOf(events), 2027, 5, 2).slice(8)

    expect(day?.drawn.map((one) => one.at === 'chip' && one.event.name)).toEqual(['Bizon', 'Arena'])
    expect(day?.hidden).toBe(4)
  })

  it('draws the bar that starts first above one of the same days, and by the number before the hours were written', () => {
    const bars = (year: string, starts: string[]) => {
      const events = starts.map((startsAt, at) =>
        anEvent({ id: at + 1, name: ['Prva', 'Druga'][at] ?? '', date: `${year}-05-08`, startsAt }),
      )
      const races = events.flatMap((event) =>
        [event.date, `${year}-05-09`].map((date, at) => aRace({ id: event.id * 10 + at, eventId: event.id, date })),
      )

      return monthDrawing(events.toReversed(), races, Number(year), 5, 5)[7]?.drawn.map(
        (one) => one.at === 'scale' && one.event.name,
      )
    }

    expect(bars('2027', ['2027-05-08T10:00:00Z', '2027-05-08T07:00:00Z'])).toEqual(['Druga', 'Prva'])
    expect(bars('2027', ['2027-05-08T07:00:00Z', '2027-05-08T10:00:00Z'])).toEqual(['Prva', 'Druga'])
    expect(bars('2026', ['', ''])).toEqual(['Prva', 'Druga'])
  })
})

describe('„Priprema, pozor, SAD!”', () => {
  it('takes of two runs of one name the first of the day', () => {
    const events = [
      anEvent({ id: 1, name: 'Krug', date: THE_DAY, startsAt: '2027-05-09T16:00:00Z' }),
      anEvent({ id: 2, name: 'Drugi', date: THE_DAY, startsAt: '2027-05-09T10:00:00Z' }),
      anEvent({ id: 3, name: 'Krug', date: THE_DAY, startsAt: '2027-05-09T06:00:00Z' }),
    ]

    expect(upcomingSeries(events, THE_DAY, 9).map((one) => one.next.id)).toEqual([3, 2])
  })
})

describe('the races a member is going to', () => {
  it('go by the moment of each, and those the start does not part as the races of one event do', () => {
    const races = [
      aRace({ id: 1, name: 'A kratka', distanceKm: 5, date: THE_DAY, startsAt: '2027-05-09T08:00:00Z' }),
      aRace({ id: 2, name: 'B duga', distanceKm: 42.2, date: THE_DAY, startsAt: '2027-05-09T08:00:00Z' }),
      aRace({ id: 3, name: 'C bez sata', distanceKm: 100, date: THE_DAY }),
      aRace({ id: 4, name: 'D rana', distanceKm: 1, date: THE_DAY, startsAt: '2027-05-09T05:00:00Z' }),
      aRace({ id: 5, name: 'E dan ranije', distanceKm: 1, date: '2027-05-08', startsAt: '2027-05-08T18:00:00Z' }),
      aRace({ id: 6, name: 'F tuđa', distanceKm: 1, date: THE_DAY, startsAt: '2027-05-09T04:00:00Z' }),
    ]
    const going = races.map((race) => ({
      raceId: race.id,
      memberNumber: race.id === 6 ? '000009' : '000002',
      resultEntered: false,
    }))

    expect(plannedBy(going, races, '000002', '2027-05-01').map((race) => race.id)).toEqual([5, 4, 2, 1, 3])
  })
})
