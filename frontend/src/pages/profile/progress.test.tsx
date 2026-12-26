import { configure, screen, waitFor, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HisStanding, MonthsPlaces, SeasonStanding } from '../../data/hisStanding'
import { clearResourceCache, loadResource } from '../../data/client'
import type { Competitor, Result } from '../../data/types'
import { at, must } from '../../test/at'
import { componentsOf } from '../../test/javaRecords'
import { renderAt } from '../../test/render'
import { refused, runsAtBothDoors, serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'

/* THE RECORDS, THE STANDING AND THE BARS ON A PROFILE (owner, 25.12.2026, PDL „profil takmičara", over the
   approved drawing v5).

   THE AXES, and where the set-up pulls each pair of sources apart:

   - the place overall against the place in the category, and the total of each: 45 of 61 against 3 of 20, so
     neither can stand for the other;
   - the last month against the ones before it: every month has places of its own;
   - the run that is the record against the fastest of the page, the newest and the first on the list: the server
     names run 12, which is none of the three at its length, so a page that worked the record out for itself would
     name another run;
   - the season asked for against the one that is running: 2027 and 2028 are answered with other places, and the
     page is read on days of 2027, 2028 and 2029;
   - the key of the run against the key of its race: the race of each run carries the key of the run before it, so a
     mark given by the race would fall on another run;
   - the category of the season against the one he holds now: 2027 is answered as another category than 2028;
   - the scored list against the unscored: an unscored run carries the id of a record (each list has its own ids);
   - the reader: the member himself, another member and a visitor;
   - the read: ready, failed, and failed then ready. */

/* Every case draws a whole profile, so each has the longer clock, and every wait a quarter of it: a wait that finds
   nothing ends in its own words and not in the clock of the case, after another wait before it as well
   (`btl/CLAUDE.md`, section 25). */
vi.setConfig({ testTimeout: SLOW })
configure({ asyncUtilTimeout: SLOW / 4 })

const HE = '000002'
const ADDRESS = `/sr/takmicar/${HE}`

const stops: (() => void)[] = []

afterEach(() => {
  while (stops.length > 0) {
    stops.pop()?.()
  }
})

const run = (id: number, date: string, raceName: string, distanceKm: number, seconds: number, points: number): Result => ({
  id,
  memberNumber: HE,
  raceId: id + 1,
  raceName,
  eventName: `Događaj ${raceName}`,
  eventSlug: `slug-${String(id)}`,
  date,
  distanceKm,
  ascentM: 0,
  descentM: 0,
  seconds,
  points,
  category: 'short',
  inItsSeason: true,
  inItsStanding: true,
  runner: null,
})

/** Newest first, as the server serves them. Of the runs over 10 km the record is the middle one, and it is not the
 *  fastest: the page repeats what the server says and does not work it out. */
const RUNS = [
  run(14, '2027-07-05', 'Letnja desetka', 10, 2500, 12.34),
  run(13, '2027-05-02', 'Prolećni polumaraton', 21.1, 5400, 20),
  run(12, '2027-03-31', 'Martovska desetka', 10, 2528, 14.5),
  run(11, '2027-03-01', 'Prva desetka', 10, 2600, 10),
]

const EARLIER = run(5, '2025-04-06', 'Stara petica', 5, 1201, 150.4)

const season = (year: number, months: MonthsPlaces[], frozen = false): SeasonStanding => ({
  season: year,
  frozen,
  category: 'M40-54',
  overallOf: 61,
  categoryOf: 20,
  months,
})

const OF_2027 = season(2027, [
  { month: 3, overall: 50, category: 7 },
  { month: 5, overall: 47, category: 5 },
  { month: 7, overall: 45, category: 3 },
])

/** A finished season: its line goes to December, as the freeze wrote it. */
const THE_END_OF_2027 = [
  { month: 10, overall: 44, category: 12 },
  { month: 11, overall: 42, category: 10 },
  { month: 12, overall: 40, category: 9 },
]

const STANDING: HisStanding = {
  records: [
    { distanceKm: 10, result: 12 },
    { distanceKm: 21.1, result: 13 },
  ],
  seasons: [OF_2027],
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
}

/** The server with his runs and his standing; every other answer is the one of the disc. */
function served({
  runs = RUNS,
  unscored = [],
  standing = () => json(STANDING),
  members = null,
}: {
  runs?: Result[]
  unscored?: Result[]
  standing?: () => Response | Promise<Response>
  members?: Competitor[] | null
} = {}) {
  const server = serverThat(
    (path) =>
      runsAtBothDoors(path, 'results', runs) ??
      runsAtBothDoors(path, 'unscored-results', unscored) ??
      (path === `/api/competitors/${HE}/standing`
        ? standing()
        : members !== null && path === '/api/competitors'
          ? json(members)
          : null),
  )

  stops.push(server.stop)

  return server
}

/** Him standing in other seasons than the one the disc gives him. */
async function standingIn(...seasons: number[]): Promise<Competitor[]> {
  const all = await loadResource<Competitor[]>('competitors')

  return all.map((one) =>
    one.memberNumber === HE
      ? { ...one, categories: seasons.map((year) => ({ season: year, ageBand: '40-54' as const, beginner: false })) }
      : one,
  )
}

const draw = (address = ADDRESS, reader: string | null = null, today = '2027-07-20') =>
  renderAt(address, reader === null ? 'visitor' : 'competitor', reader, undefined, today)

const card = (name: string) => screen.findByRole('region', { name })

/** The rows of a table that is heard, as the words of their cells. */
const heard = (caption: string) =>
  within(screen.getByRole('table', { name: caption }))
    .getAllByRole('row')
    .slice(1)
    .map((row) => [...row.children].map((cell) => cell.textContent))

const headings = () => screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent)

describe('the records', () => {
  it('stand each in a row of its own: the length, the time, the race and the day, or that there is none', async () => {
    served()
    draw()

    const records = await card('Lični rekordi')
    const rows = within(records).getAllByRole('listitem')

    expect(rows).toHaveLength(4)
    expect(rows.map((row) => row.querySelector('.records__length')?.textContent)).toEqual([
      '5 km',
      '10 km',
      '21,1 km',
      '42,2 km',
    ])
    expect(at(rows, 0)).toHaveTextContent('još nema rezultata')
    expect(at(rows, 3)).toHaveTextContent('još nema rezultata')
    expect(within(at(rows, 1)).getByRole('link', { name: 'Martovska desetka' })).toHaveAttribute(
      'href',
      '/sr/kalendar/slug-12',
    )
    expect(at(rows, 1).querySelector('.records__time')?.textContent).toBe('42:08')
    expect(at(rows, 1).querySelector('.records__whole-day')?.textContent).toBe('31. 3. 2027.')
    expect(at(rows, 1).querySelector('.records__year')?.textContent).toBe('2027.')
    expect(within(at(rows, 2)).getByRole('link')).toHaveTextContent('Prolećni polumaraton')
  })

  it('stand between the first row of the profile and the standing, and the bars after it', async () => {
    served()
    draw()
    await card('Lični rekordi')

    expect(headings().filter((one) => !one.startsWith('Planirane'))).toEqual([
      ...headings().slice(0, headings().indexOf('Lični rekordi')),
      'Lični rekordi',
      'Plasman, sezona 2027.',
      'Po mesecima, 2027.',
      'Trke 4',
    ])
    const row = must(document.querySelector('.profile__row--bio'), 'the first row')

    expect(row.nextElementSibling).toBe(await card('Lični rekordi'))
  })

  it('are marked in the table of races as well: exactly the runs of the card, and no unscored run', async () => {
    served({ unscored: [run(12, '2027-06-01', 'Plivanje', 1.9, 2000, 0)] })
    draw()

    const table = await screen.findByRole('table', { name: 'Trke' })
    const rows = within(table).getAllByRole('row').slice(1)
    const marked = rows.filter((row) => row.textContent.includes('lični rekord'))

    expect(rows).toHaveLength(5)
    expect(marked.map((row) => within(row).getAllByRole('link')[0]?.textContent)).toEqual([
      'Prolećni polumaraton',
      'Martovska desetka',
    ])

    for (const row of marked) {
      /* Two in the document and one on the screen: beside the day under the name on a telephone, beside the
         name elsewhere. */
      const marks = within(row).getAllByText('lični rekord')

      expect(marks.map((one) => one.className)).toEqual(['table__hide-phone record-mark', 'record-mark'])
      expect(marks[1]?.parentElement).toHaveClass('table__phone-only')
    }
  })

  it('put nothing hidden between the name of a race and its mark on a wider screen', async () => {
    served()
    draw()

    const table = await screen.findByRole('table', { name: 'Trke' })
    const names = within(table)
      .getAllByRole('row')
      .filter((row) => row.textContent.includes('lični rekord'))
      .map((row) => must(within(row).getAllByRole('link')[0], 'the name'))

    expect(names).toHaveLength(2)

    for (const name of names) {
      /* The link, a space, the mark: Chrome drops the space where a box that is not drawn stands among them, and reads
         „Kratkalični rekord" (review of PR 1053). */
      expect(name.nextSibling?.textContent).toBe(' ')
      expect(name.nextSibling?.nextSibling).toBe(within(must(name.parentElement, 'the cell')).getAllByText('lični rekord')[0])
      expect(name.nextSibling?.nextSibling).toHaveClass('table__hide-phone')
    }
  })

  it('stay the same whichever year is chosen', async () => {
    served({ runs: [...RUNS, EARLIER] })
    draw(`${ADDRESS}?sezona=2025`)

    expect(within(await card('Lični rekordi')).getByRole('link', { name: 'Martovska desetka' })).toBeInTheDocument()
  })
})

describe('the standing', () => {
  it('is two lines, a dot for every month in which he stood, and the names alone in the legend', async () => {
    served()
    draw()

    const places = await card('Plasman, sezona 2027.')
    const drawn = (line: string) =>
      [...places.querySelectorAll(`.places__dot--${line} b`)].map((one) => one.textContent)

    expect(drawn('overall')).toEqual(['50.', '47.', '45.'])
    expect(drawn('category')).toEqual(['7.', '5.', '3.'])
    expect([...places.querySelectorAll('.places__dot--last b')].map((one) => one.textContent)).toEqual(['45.', '3.'])
    expect([...places.querySelectorAll('.places__months span:not(.places__ahead)')].map((one) => one.textContent)).toEqual([
      'jan',
      'feb',
      'mar',
      'apr',
      'maj',
      'jun',
      'jul',
    ])

    /* Seen: „Generalno" and „M 40-54" and nothing else (owner). Heard: where he stands as well. */
    const legend = must(places.querySelector('.progress__key'), 'the legend')
    const seen = [...legend.querySelectorAll('dt')].map((one) =>
      [...one.childNodes]
        .filter((part) => !(part instanceof HTMLElement && part.classList.contains('visually-hidden')))
        .map((part) => part.textContent)
        .join(''),
    )

    expect(seen).toEqual(['Generalno', 'M 40-54'])
    expect([...legend.querySelectorAll('dd')].map((one) => [one.className, one.textContent])).toEqual([
      ['visually-hidden', '45. mesto, članova sa trkom: 61'],
      ['visually-hidden', '3. mesto, članova sa trkom: 20'],
    ])
  })

  it('is written out for the reader who hears it, and what is drawn is not read to him twice', async () => {
    served()
    draw()

    const places = await card('Plasman, sezona 2027.')

    expect(heard('Mesto na kraju svakog meseca, sezona 2027')).toEqual([
      ['mar', '50.', '7.'],
      ['maj', '47.', '5.'],
      ['jul', '45.', '3.'],
    ])
    expect(places.querySelector('.places')).toHaveAttribute('aria-hidden', 'true')
  })

  it('draws one place in both as one dot of two colours', async () => {
    served({ standing: () => json({ records: [], seasons: [season(2027, [{ month: 7, overall: 1, category: 1 }])] }) })
    draw()

    const places = await card('Plasman, sezona 2027.')

    expect([...places.querySelectorAll('.places__dot')].map((one) => one.className)).toEqual([
      'places__dot places__dot--overall places__dot--shared places__dot--last',
      'places__dot places__dot--category places__dot--shared places__dot--last',
    ])
  })

  it('says when the lines start where he stands in the season without a run in it', async () => {
    served({ runs: [EARLIER], standing: () => json({ records: [{ distanceKm: 5, result: 5 }], seasons: [] }) })
    draw(ADDRESS, null, '2027-01-01')

    const places = await card('Plasman, sezona 2027.')

    expect(places).toHaveTextContent('Trend je vidljiv nakon prve trke u sezoni 2027.')
    expect(within(places).getAllByText('još nema mesta')).toHaveLength(2)
    expect(places.querySelectorAll('.places__dot')).toHaveLength(0)
  })

  it('is not drawn, and no reason is given, for a member who does not stand in the season', async () => {
    served({
      runs: [EARLIER],
      standing: () => json({ records: [], seasons: [] }),
      members: await standingIn(2026),
    })
    draw()

    const bars = await card('Po mesecima, 2025.')

    expect(headings().some((one) => one.startsWith('Plasman'))).toBe(false)
    expect(bars.parentElement?.className).toBe('progress progress--one')
  })

  it('is of the season chosen, and of the one the tables show where „Sve" is', async () => {
    const members = await standingIn(2027, 2028)
    const both: HisStanding = {
      records: [],
      seasons: [{ ...season(2027, THE_END_OF_2027, true), category: 'M25-39' }, season(2028, [{ month: 1, overall: 8, category: 2 }])],
    }

    served({ runs: [run(20, '2028-01-08', 'Zimska', 7, 2000, 9), ...RUNS], standing: () => json(both), members })
    const { unmount } = draw(ADDRESS, null, '2028-01-20')

    expect((await card('Plasman, sezona 2028.')).querySelector('.places__dot--overall b')?.textContent).toBe('8.')
    unmount()

    draw(`${ADDRESS}?sezona=2027`, null, '2028-01-20')
    const final = await card('Konačan plasman 2027.')

    expect([...final.querySelectorAll('.places__dot--overall b')].map((one) => one.textContent)).toEqual(['44.', '42.', '40.'])
    expect(final.querySelector('.places__dot--overall.places__dot--last b')?.textContent).toBe('40.')
    expect(final.querySelector('.progress__key')).toHaveTextContent('M 25-39')
    expect(final.querySelectorAll('.places__ahead'), 'a month of a finished season is drawn as one to come').toHaveLength(0)
    expect(final.querySelector('.progress__hint'), 'the whole line needs no sentence about what is missing').toBeNull()
    expect(heard('Mesto na kraju svakog meseca, sezona 2027')).toEqual([
      ['okt', '44.', '12.'],
      ['nov', '42.', '10.'],
      ['dec', '40.', '9.'],
    ])
  })

  it('is of the first season before it has begun, as the tables are', async () => {
    served({ runs: [EARLIER], standing: () => json({ records: [], seasons: [] }), members: await standingIn(2027) })
    draw(ADDRESS, null, '2026-12-25')

    expect(await card('Plasman, sezona 2027.')).toHaveTextContent('Trend je vidljiv nakon prve trke u sezoni 2027.')
  })

  it('has no card in a season behind, held without a scored run: no line will start in it any more', async () => {
    served({
      runs: [EARLIER],
      unscored: [run(9, '2027-06-01', 'Plivanje', 1.9, 2000, 0)],
      standing: () => json({ records: [], seasons: [] }),
      members: await standingIn(2027, 2028),
    })
    draw(`${ADDRESS}?sezona=2027`, null, '2028-02-20')

    await card('Po mesecima, 2027.')
    expect(headings().some((one) => one.startsWith('Plasman'))).toBe(false)
  })

  it('has no card in a year before the first season, and the bars say why', async () => {
    served({ runs: [...RUNS, EARLIER] })
    draw(`${ADDRESS}?sezona=2025`)

    const bars = await card('Po mesecima, 2025.')

    expect(bars).toHaveTextContent('Mesta se vode od sezone 2027, zato za ovu godinu nema plasmana.')
    expect(headings().some((one) => one.startsWith('Plasman'))).toBe(false)
  })
})

describe('the bars', () => {
  it('are of the months of the one year he ran in, by points and by kilometres', async () => {
    const user = setupUser()

    served()
    draw()
    const bars = await card('Po mesecima, 2027.')

    expect(heard('Bodovi po mesecima, 2027.')).toEqual([
      ['jan', '0,0', '0'],
      ['feb', '0,0', '0'],
      ['mar', '24,5', '2'],
      ['apr', '0,0', '0'],
      ['maj', '20,0', '1'],
      ['jun', '0,0', '0'],
      ['jul', '12,3', '1'],
    ])
    expect(bars.querySelectorAll('.bars__one--ahead')).toHaveLength(5)
    expect(bars.querySelectorAll('.bars__one--none')).toHaveLength(9)
    expect([...bars.querySelectorAll('.bars__value')].map((one) => one.textContent)).toEqual([
      '–',
      '–',
      '24,5',
      '–',
      '20,0',
      '–',
      '12,3',
      '',
      '',
      '',
      '',
      '',
    ])

    await user.click(within(bars).getByRole('button', { name: 'Kilometri' }))

    expect(heard('Kilometri po mesecima, 2027.')[2]).toEqual(['mar', '20,0', '2'])
    expect(within(bars).getByRole('button', { name: 'Kilometri' })).toHaveAttribute('aria-pressed', 'true')
    expect(at([...bars.querySelectorAll<HTMLElement>('.bars__one')], 3).style.getPropertyValue('--share')).toBe(
      String(20 / 21.1),
    )
  })

  it('are of the years where there is more than one, without places while no season has ended', async () => {
    served({ runs: [...RUNS, EARLIER] })
    draw()

    const bars = await card('Po godinama')

    expect(heard('Bodovi po godinama')).toEqual([
      ['2025', '150,4', '1'],
      ['2026', '0,0', '0'],
      ['2027', '56,8', '4'],
    ])
    /* Three digits before the point leave no room for a decimal in the bar. */
    expect([...bars.querySelectorAll('.bars__value')].map((one) => one.textContent)).toEqual(['150', '–', '56,8'])
    expect(bars.querySelectorAll('.bars__place')).toHaveLength(0)
    expect(bars.querySelector('.progress__hint')).toBeNull()

    await setupUser().click(within(bars).getByRole('button', { name: 'Kilometri' }))
    expect(heard('Kilometri po godinama')).toEqual([
      ['2025', '5,0', '1'],
      ['2026', '0,0', '0'],
      ['2027', '51,1', '4'],
    ])
  })

  it('carry his places under the years once a season he stood in has ended', async () => {
    const members = await standingIn(2027, 2028)

    served({
      runs: [run(20, '2028-06-08', 'Junska', 7, 2000, 9), ...RUNS, EARLIER],
      standing: () =>
        json({
          records: [],
          seasons: [
            season(2027, [{ month: 12, overall: 40, category: 9 }], true),
            season(2028, [
              { month: 6, overall: 30, category: 6 },
              { month: 7, overall: 31, category: 4 },
            ]),
          ],
        }),
      members,
    })
    const { unmount } = draw(ADDRESS, null, '2028-07-20')
    const bars = await card('Po godinama')

    expect(heard('Bodovi po godinama')).toEqual([
      ['2025', '150,4', '1', 'nema', 'nema'],
      ['2026', '0,0', '0', 'nema', 'nema'],
      ['2027', '56,8', '4', '40.', '9.'],
      ['2028', '9,0', '1', '31.', '4.'],
    ])
    expect(at([...bars.querySelectorAll('.bars__one')], 4)).toHaveTextContent('2028' + '9,0' + '1' + '31.' + '4.')
    expect(bars).toHaveTextContent('Mesta se vode od sezone 2027. Uz 2028. piše trenutno.')
    unmount()

    draw(ADDRESS, null, '2029-01-02')
    const later = await card('Po godinama')

    expect(later, 'nobody stands in 2029 yet, so nothing is said of it').toHaveTextContent('Mesta se vode od sezone 2027.')
    expect(later).not.toHaveTextContent('piše trenutno')
  })

  it('take the whole width where more years stand beside each other than half a page holds', async () => {
    served({ runs: [...RUNS, run(1, '2015-05-05', 'Davna', 7, 2000, 5)] })
    draw()

    const bars = await card('Po godinama')

    expect(bars.querySelector('.bars')?.className).toBe('bars bars--many')
    expect(bars.parentElement?.className).toBe('progress progress--one')
    expect(bars.parentElement?.children).toHaveLength(2)
  })
})

describe('a profile without a run', () => {
  it('says to the member himself what will stand here', async () => {
    served({ runs: [], standing: () => json({ records: [], seasons: [] }) })
    draw(ADDRESS, HE)

    expect(await card('Plasman, rekordi i grafikon')).toHaveTextContent(
      'Još nemaš nijednu trku. Čim ti prva bude potvrđena, ovde će stajati tvoje mesto, tvoji lični rekordi i grafikon po mesecima.',
    )
  })

  it.each([
    ['another member', '000001', []],
    ['a visitor', null, []],
    ['the member himself, who has an unscored run', HE, [run(9, '2027-06-01', 'Plivanje', 1.9, 2000, 0)]],
  ])('draws none of the cards for %s', async (_, reader, unscored) => {
    served({ runs: [], unscored, standing: () => json({ records: [], seasons: [] }) })
    draw(ADDRESS, reader)

    await waitFor(() => {
      expect(document.querySelector('.profile__row--bio')).not.toBeNull()
    })
    expect(document.querySelectorAll('.progress__card')).toHaveLength(0)
  })
})

describe('the read of the standing', () => {
  it('says so when the places and the records cannot be read, asks again, and draws the bars all the same', async () => {
    const user = setupUser()
    let fails = true

    served({ standing: () => (fails ? refused('broken', 500) : json(STANDING)) })
    draw()

    const said = await card('Lični rekordi i plasman')

    expect(said).toHaveTextContent('Lični rekordi i plasman se ne mogu učitati.')
    expect(await card('Po mesecima, 2027.')).toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'Trke' })).toBeInTheDocument()
    expect(screen.queryByText('lični rekord')).toBeNull()
    expect(headings(), 'a failed read is not a season without a place').not.toContain('Plasman, sezona 2027.')

    fails = false
    await user.click(within(said).getByRole('button', { name: 'Pokušaj ponovo' }))

    expect(await card('Lični rekordi')).toBeInTheDocument()
    expect(await card('Plasman, sezona 2027.')).toBeInTheDocument()
  })

  it('is waited for, so the table of races does not move under a reader who has begun to read it', async () => {
    let land: (answer: Response) => void = () => undefined
    const server = served({
      standing: () =>
        new Promise<Response>((resolve) => {
          land = resolve
        }),
    })

    draw()
    await waitFor(() => {
      expect(server.asked.map((one) => one.path)).toContain(`/api/competitors/${HE}/unscored-results`)
      expect(server.asked.map((one) => one.path)).toContain(`/api/competitors/${HE}/standing`)
    })
    expect(screen.queryByRole('table', { name: 'Trke' })).toBeNull()

    land(json(STANDING))
    expect(await card('Lični rekordi')).toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'Trke' })).toBeInTheDocument()
  })
})

describe('in English', () => {
  it('says all of it in English', async () => {
    served({ runs: [...RUNS, EARLIER] })
    draw(`/en/takmicar/${HE}`)

    expect(await card('Personal records')).toHaveTextContent('no result yet')
    expect(within(await card('Standing, 2027 season')).getByText('Overall')).toBeInTheDocument()
    expect(within(await card('By year')).getByRole('button', { name: 'Kilometres' })).toBeInTheDocument()
    expect(screen.getAllByText('personal record')).toHaveLength(4)
  })
})

/* THE JOINS: what one file writes and another reads by name. */
describe('what holds the files together', () => {
  const SHEET = readFileSync(join(process.cwd(), 'src', 'pages', 'profile', 'Progress.css'), 'utf-8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  )

  /* A class worn and not written is a rule that was lost, and one written and not worn draws nothing. */
  it('the sheet writes every class the cards wear, and the cards wear every class it writes', async () => {
    const members = await standingIn(2027, 2028)
    const worn = new Set<string>()
    const collect = () => {
      document
        .querySelectorAll('.progress__card, .progress__card *, .progress, .record-mark')
        .forEach((one) => one.classList.forEach((name) => worn.add(name)))
    }

    served({
      runs: [run(20, '2028-06-08', 'Junska', 7, 2000, 9), ...RUNS, run(1, '2015-05-05', 'Davna', 7, 2000, 5)],
      standing: () =>
        json({
          records: STANDING.records,
          seasons: [
            season(2027, [{ month: 12, overall: 40, category: 9 }], true),
            season(2028, [
              { month: 1, overall: 130, category: 2 },
              { month: 2, overall: 120, category: 2 },
              { month: 3, overall: 1, category: 1 },
            ]),
          ],
        }),
      members,
    })
    const first = draw(ADDRESS, null, '2028-07-20')

    await card('Po godinama')
    collect()
    first.unmount()
    const second = draw(`${ADDRESS}?sezona=2027`, null, '2028-07-20')

    await card('Po mesecima, 2027.')
    collect()
    second.unmount()
    stops.pop()?.()
    clearResourceCache()

    served({ runs: RUNS, standing: () => json({ records: [], seasons: [] }) })
    draw()
    await card('Po mesecima, 2027.')
    collect()

    const ours = /^(progress|records|places|bars|record-mark)(__|--|$)/
    const written = new Set([...SHEET.matchAll(/\.(-?[_a-z][\w-]*)/gi)].map((one) => at(one, 1)).filter((name) => ours.test(name)))

    expect(written.size).toBeGreaterThan(40)
    expect([...worn].filter((name) => ours.test(name)).sort()).toEqual([...written].sort())
  }, SLOW)

  it('the type of the answer names what the server names', () => {
    const API = 'CompetitorStandingApi.java'
    const month = at(OF_2027.months, 0)

    expect(componentsOf('HisStanding', API)).toEqual(Object.keys(STANDING).sort())
    expect(componentsOf('PersonalRecord', API)).toEqual(Object.keys(at(STANDING.records, 0)).sort())
    expect(componentsOf('Season', API)).toEqual(Object.keys(OF_2027).sort())
    expect(componentsOf('Place', 'PlacesByMonth.java')).toEqual(Object.keys(month).sort())
  })
})
