import { configure, screen, within } from '@testing-library/react'
import { globSync, readFileSync } from 'node:fs'
import { must } from '../../test/at'
import { anEvent, openEvent } from '../../test/anEventPage'
import { aRace } from '../../test/aRace'
import { SLOW } from '../../test/slow'

/* Every wait is half of the case's own clock (btl/CLAUDE.md, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })
vi.setConfig({ testTimeout: SLOW })

/**
 * WHEN A RACE STARTS AND UNTIL WHEN ITS COURSE IS OPEN, ON THE PAGE OF THE EVENT (owner, 26.12.2026): „Start 9:00, limit
 * 6 sati, do 15:00", „Kad limita nema, piše samo start.", and once the race is over neither.
 *
 * No two races of the weekend start at one hour, have one limit or end at one time, and none of the hours is that of the
 * event of another day, so what stands on a lane can have come from its own race alone.
 */
const SATURDAY = '2027-04-17'
const SUNDAY = '2027-04-18'
const RACES = [
  aRace({ id: 1, name: 'Bez ičega', date: SATURDAY }),
  aRace({ id: 2, name: 'Samo start', date: SATURDAY, startTime: '10:30' }),
  aRace({
    id: 3,
    name: 'Sa limitom',
    date: SUNDAY,
    ascentM: 350,
    startTime: '09:00',
    cutoffSeconds: 21600,
    endsAt: `${SUNDAY}T15:00`,
    startsAt: '',
  }),
  aRace({ id: 4, name: 'Samo limit', date: SUNDAY, cutoffSeconds: 12600 }),
  aRace({
    id: 5,
    name: 'Dan i noć',
    kind: 'time',
    distanceKm: 0,
    limitSeconds: 86400,
    date: SATURDAY,
    startTime: '12:00',
    endsAt: `${SUNDAY}T12:00`,
    startsAt: '',
  }),
  aRace({ id: 6, name: 'Šest sati', kind: 'time', distanceKm: 0, limitSeconds: 21600, date: SUNDAY, startTime: '08:15', endsAt: `${SUNDAY}T14:15` }),
]
const WEEKEND = anEvent({ date: SATURDAY })

async function under(today: string, locale: 'sr' | 'en' = 'sr', races = RACES) {
  await openEvent({ event: WEEKEND, races, today, locale })

  const lanes = within(await screen.findByRole('region', { name: /^(Na startu|Danas na startu|Trke|At the start|At the start today|Races)$/ }))

  return (name: string) =>
    must(
      lanes.getAllByRole('listitem').find((one) => within(one).queryByText(name) !== null),
      name,
    ).querySelector('small')?.textContent ?? null
}

describe('the hours of a race on its lane', () => {
  it('are the start, the limit and the end of that race, between its day and its climb', async () => {
    const line = await under('2027-01-01')

    expect(line('Bez ičega')).toBe('sub 17.')
    expect(line('Samo start')).toBe('sub 17. · Start 10:30')
    expect(line('Sa limitom')).toMatch(/^ned 18\. · Start 9:00, limit 6 sati, do 15:00 · \+350/)
    /* A limit nobody gave a start to is still the limit, and no end is worked out of it. */
    expect(line('Samo limit')).toBe('ned 18. · Limit 3 h 30\'')
    /* What a timed race lasts is on its lane already; its end carries its day where that is another one. */
    expect(line('Dan i noć')).toBe('sub 17. · Start 12:00, do 12:00, ned 18.')
    expect(line('Šest sati')).toBe('ned 18. · Start 8:15, do 14:15')
  })

  it('are said in English with the same figures', async () => {
    const line = await under('2027-01-01', 'en')

    expect(line('Samo start')).toBe('Sat 17 · Start 10:30')
    expect(line('Sa limitom')).toMatch(/^Sun 18 · Start 9:00, time limit 6 hours, until 15:00 · /)
    expect(line('Samo limit')).toBe('Sun 18 · Time limit 3 h 30\'')
    expect(line('Šest sati')).toBe('Sun 18 · Start 8:15, until 14:15')
  })

  it('stand alone on an event of one morning whose race has no climb', async () => {
    const line = await under('2027-01-01', 'sr', [aRace({ id: 1, name: 'Ravna', date: SUNDAY, startTime: '09:00' })])

    expect(line('Ravna')).toBe('Start 9:00')
  })

  /* „Kad trka prođe, start i limit se sklanjaju" (owner, 26.12.2026), at the moment the lane itself is drawn as one of a
     race that is over: they stand through the whole day of the race, whatever the hour is, and not on the next one. */
  it('stand on the day of the race and are gone the day after, each race by its own day', async () => {
    const line = await under(SUNDAY)

    expect(line('Samo start')).toBe('sub 17.')
    expect(line('Dan i noć')).toBe('sub 17.')
    expect(line('Sa limitom')).toMatch(/Start 9:00, limit 6 sati, do 15:00/)
  })

  it('stand on the first morning of the weekend', async () => {
    const line = await under(SATURDAY)

    expect(line('Samo start')).toBe('danas · Start 10:30')
  })

  it('are nowhere on the page once every race of it is over', async () => {
    await under('2027-04-19')

    expect(document.body.textContent).not.toMatch(/Start \d|[Ll]imit \d/)
  })
})

describe('the hour of a training and of a gathering', () => {
  const at = (kind: 'training' | 'gathering' | 'race', startTime: string, date = SUNDAY) =>
    anEvent({ date, kind, startTime })
  const line = () => must(document.querySelector('.event-head__meta'), 'the line').textContent

  it.each(['training', 'gathering'] as const)('stands beside the day of a %s, before it and on it', async (kind) => {
    await openEvent({ event: at(kind, '18:30'), races: [], today: '2027-01-01' })
    expect(line()).toBe('Beograd, Srbija · 18. aprila 2027., nedelja u 18:30')
  })

  it('stands there on the day itself, and is gone the day after', async () => {
    await openEvent({ event: at('training', '18:30'), races: [], today: SUNDAY })
    expect(line()).toContain('nedelja u 18:30')
  })

  it('is gone the day after', async () => {
    await openEvent({ event: at('training', '18:30'), races: [], today: '2027-04-19' })
    expect(line()).toBe('Beograd, Srbija · 18. aprila 2027., nedelja')
  })

  it('is not said where nobody wrote it, and is said in English', async () => {
    await openEvent({ event: at('training', '10:00'), races: [], today: '2027-01-01', locale: 'en' })
    expect(line()).toMatch(/Sunday at 10:00$/)
  })
})

/* „Samo na strani događaja" (owner, 26.12.2026), and the month of the calendar since the next day, by his own order for it
   („Kreni sa izradom sređene mreže, sa satom i mestom", 27.12.2026): the hour on a tile (`data/startClock.ts`) and the
   timetable that opens beside it. The page of one day, the home page and every other list of races ahead still do not show
   the start. Read off the sources, so a screen that begins to is met here.
   The two forms of a result read the limit alone and since 30.12.2026, to say that a time is past it; neither shows an hour. */
it('is read by the page of the event, by the month of the calendar, by the form of the administration and by no other screen', () => {
  const readers = globSync('src/**/*.{ts,tsx}')
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => !/\.test\.|^src\/test\//.test(file) && /\b(startTime|endsAt|cutoffSeconds)\b/.test(readFileSync(file, 'utf-8')))

  expect(readers.sort()).toEqual([
    'src/data/startClock.ts',
    'src/data/types.ts',
    'src/pages/admin/EventForm.tsx',
    'src/pages/admin/entityForms.ts',
    'src/pages/admin/eventWrites.ts',
    'src/pages/admin/raceRows.ts',
    'src/pages/calendar/Timetable.tsx',
    'src/pages/event/EventHead.tsx',
    'src/pages/event/ReportResult.tsx',
    'src/pages/event/StartLanes.tsx',
    'src/pages/event/copiedRace.ts',
    'src/pages/event/copyOf.ts',
    'src/pages/member/NewResult.tsx',
  ])
})

/* And the moment of a start is what a list is put in order by, what the head of the page counts down to (27.12.2026) and
   what the page asks before it takes the day of the race for over,
   never what is shown: it is not the clock of the place. `entityForms.ts` leaves it empty on a record just made, where the
   server has not said it yet. */
it('and its moment is read where the order is decided, where it is counted down to, and nowhere else', () => {
  const readers = globSync('src/**/*.{ts,tsx}')
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => !/\.test\.|^src\/test\//.test(file) && /\bstartsAt\b/.test(readFileSync(file, 'utf-8')))

  expect(readers.sort()).toEqual([
    'src/data/derive.ts',
    'src/data/startOrder.ts',
    'src/data/types.ts',
    'src/pages/EventDetail.tsx',
    'src/pages/admin/entityForms.ts',
    'src/pages/event/EventHead.tsx',
  ])
})
