import { screen, within } from '@testing-library/react'
import { must } from '../../test/at'
import { aRace, aResult, aRunning, anEvent } from '../../test/raceHistory'
import { listed, readersOf, renderBox } from '../../test/renderBox'
import { setupUser } from '../../test/user'
import { PastCards, type Place } from './EarlierRunnings'
import { PastVisits } from './PastVisits'
import type { Band } from './loyalty'

/**
 * „KLUB LOJALNOSTI" AND „ISTORIJSKA POSETA" (owner, 26.12.2026), as the two boxes draw and say them. Who is in the club and
 * in what order, and when the boxes take the whole page, is `loyalty.test.ts`'s.
 *
 * The runnings: the first year has a half and a marathon, so a dot of the wrong race shows; the second had nobody; the
 * member asked about is never the first of the club, and the running of the page is never the last one with a run.
 */
const THIS = 3

/** Runnings from 2020 on, one a year; `runs` says who came to each: the numbers of the members. */
function runnings(years: string[][]) {
  return years.map((members, at) => {
    const event = anEvent(at + 1, `${String(2020 + at)}-04-12`)
    const half = aRace((at + 1) * 10, event)
    const full = aRace((at + 1) * 10 + 1, event, { name: 'Bokeški maraton', distanceKm: 42.2, category: 'marathon' })

    return aRunning(
      event,
      [half, full],
      members.map((one, nth) =>
        aResult((at + 1) * 100 + nth, nth === 0 && at === 0 ? full : half, event, one, { seconds: 6000 + at * 60 + nth }),
      ),
    )
  })
}

const FOUR = runnings([['000001', '000002'], [], ['000002', '000003'], ['000002']])
const draw = (
  shown = FOUR,
  { place = 'pair', band = 'desk', me = null, going, locale = 'sr' }: {
    place?: Place
    band?: Band
    me?: string | null
    going?: { edition: (typeof FOUR)[number]; members: ReadonlySet<string> }
    locale?: 'sr' | 'en'
  } = {},
) =>
  renderBox(
    <PastCards
      place={place}
      runnings={shown}
      here={THIS}
      readers={readersOf([listed('000002'), listed('000003')], me)}
      band={band}
      going={going}
    />,
    { locale },
  )
const club = () => screen.getByRole('table', { name: 'Klub lojalnosti' })
const heard = (cell: Element) => cell.querySelector('.visually-hidden')?.textContent ?? ''
const rowOf = (name: string) => must(within(club()).getByRole('rowheader', { name }).closest('tr'), 'a row')
/** What a column is called, which is read out before every cell under it. */
const calledOf = (head: Element) => head.getAttribute('aria-label') ?? heard(head)
const headsHeard = () => within(club()).getAllByRole('columnheader').map(calledOf)
/** The ways out of the heads of the columns: what each is called, what is seen of it, and where it leads. */
const yearsLead = () =>
  within(must(within(club()).getAllByRole('rowgroup')[0], 'the head of the table'))
    .queryAllByRole('link')
    .map((one) => [heard(one), one.querySelector('[aria-hidden]')?.textContent, one.getAttribute('href')])

describe('the loyalty club', () => {
  it('has a row for everybody who ever came and a column for every running anybody came to', () => {
    draw()

    expect(within(club()).getAllByRole('rowheader').map((one) => one.textContent)).toEqual([
      expect.stringContaining('Ime000002 Petrović'),
      expect.stringContaining('Ime000003 Petrović'),
      expect.stringContaining('Ime000001 Petrović'),
    ])
    /* 2021 had nobody of ours, so it is no column. */
    expect(headsHeard()).toEqual(['Član', '2020', '2022', '2023'])
  })

  it('says of each dot the length and the time of that member on that running, and nothing where he did not come', () => {
    draw()

    expect([...rowOf('Ime000002 Petrović').querySelectorAll('td')].map(heard)).toEqual([
      'Polumaraton, 1:40:01',
      'Polumaraton, 1:42:00',
      'Polumaraton, 1:43:00',
    ])
    expect([...rowOf('Ime000001 Petrović').querySelectorAll('td')].map(heard)).toEqual(['Maraton, 1:40:00', '', ''])
    expect(rowOf('Ime000001 Petrović').querySelector('.club__dot')).toHaveStyle({ '--tone': 'var(--length-marathon)' })
  })

  it('says a race against the clock by the way run and a free one by its time, each under its own word', () => {
    const event = anEvent(1, '2020-04-12')
    const hours = aRace(1, event, { kind: 'time', distanceKm: 0, limitSeconds: 21_600 })
    const free = aRace(2, event, { kind: 'free', distanceKm: 0 })
    const again = anEvent(2, '2021-04-12')

    draw([
      aRunning(event, [hours, free], [
        aResult(1, hours, event, '000001', { distanceKm: 61.07 }),
        aResult(2, free, event, '000002', { seconds: 4000 }),
      ]),
      aRunning(again, [aRace(3, again)], [aResult(3, aRace(3, again), again, '000001')]),
    ])

    expect(heard(must(rowOf('Ime000001 Petrović').querySelector('td'), 'a cell'))).toBe('Na vreme, 61,1 km')
    expect(heard(must(rowOf('Ime000002 Petrović').querySelector('td'), 'a cell'))).toBe('Bez zadate dužine, 1:06:40')
  })

  it('marks the year of the page, the reader by his ring, and leads to a profile only where there is one', () => {
    draw(FOUR, { me: '000003' })

    expect(must(club().querySelector('.club__here'), 'the year').textContent).toContain('2022')
    expect(club().querySelectorAll('.club__here')).toHaveLength(1)
    expect(rowOf('Ime000003 Petrović').querySelector('.ran-face--me')).not.toBeNull()
    expect(club().querySelectorAll('.ran-face--me')).toHaveLength(1)
    expect(within(must(within(club()).getAllByRole('rowgroup')[1], 'the rows')).getAllByRole('link').map((one) => one.textContent)).toEqual([
      'Ime000002 Petrović',
      'Ime000003 Petrović',
    ])
  })

  it('shows the first seven and opens the rest in the same place, and back', async () => {
    const user = setupUser()

    draw(runnings([['1', '2', '3', '4', '5', '6', '7', '8', '9'], ['9']]))
    expect(within(club()).getAllByRole('rowheader')).toHaveLength(7)

    const more = screen.getByRole('button', { name: 'Prikaži svih 9' })

    expect(more).toHaveAttribute('aria-expanded', 'false')
    await user.click(more)
    expect(within(club()).getAllByRole('rowheader')).toHaveLength(9)
    expect(more).toHaveFocus()
    expect(more).toHaveAccessibleName('Prikaži manje')
    expect(more).toHaveAttribute('aria-expanded', 'true')
    await user.click(more)
    expect(within(club()).getAllByRole('rowheader')).toHaveLength(7)
  })

  it('has no button for seven', () => {
    draw(runnings([['1', '2', '3', '4', '5', '6', '7'], ['7']]))

    expect(screen.queryByRole('button')).toBeNull()
  })

  it.each([
    ['sr', 'Ranije', '2 puta', '1 put'],
    ['en', 'Before', '2 times', '1 time'],
  ] as const)('on a telephone keeps the last four and counts the ones before them, in %s', (locale, earlier, twice, once) => {
    draw(runnings([['2', '1'], ['2'], ['1'], ['2'], ['2'], ['2']]), { band: 'phone', locale })

    const table = screen.getByRole('table')
    const [, before, ...years] = within(table).getAllByRole('columnheader')

    expect(before).toHaveTextContent(earlier)
    expect(years.map((one) => [one.querySelector('[aria-hidden]')?.textContent, calledOf(one)])).toEqual([
      ['’22', '2022'],
      ['’23', '2023'],
      ['’24', '2024'],
      ['’25', '2025'],
    ])

    const [most, less] = within(table).getAllByRole('row').slice(1)

    expect(must(most?.querySelector('td'), 'his count').textContent).toBe(`2×${twice}`)
    expect(must(less?.querySelector('td'), 'the count of the other').textContent).toBe(`1×${once}`)
  })

  it('draws a dash and no count for somebody who came to none of the ones before', () => {
    draw(runnings([['1'], ['1'], ['2'], ['1'], ['1'], ['1']]), { band: 'phone' })

    expect(must(rowOf('Ime2 Petrović').querySelector('td'), 'the count').querySelector('.club__none')).not.toBeNull()
  })

  it('tells two runnings of one year apart by the month', () => {
    const spring = runnings([['1']])[0]
    const autumn = { ...must(runnings([['1']])[0], 'a running'), id: 9, date: '2020-10-12' }

    draw([must(spring, 'a running'), autumn])

    expect(headsHeard()).toEqual(['Član', '12. april 2020.', '12. oktobar 2020.'])
    expect(within(club()).getAllByRole('columnheader')[1]?.textContent).toContain('apr 2020')
  })

  it.each(['sr', 'en'] as const)('leads from every year but the one of the page to that running, by the name it had then, in %s', (locale) => {
    const [first, ...rest] = FOUR

    draw([{ ...must(first, 'the first'), name: 'Staro ime' }, ...rest], { locale })

    expect(
      within(must(screen.getAllByRole('rowgroup')[0], 'the head of the table'))
        .getAllByRole('link')
        .map((one) => [one.textContent, one.getAttribute('href')]),
    ).toEqual([
      ['2020Staro ime, 2020', `/${locale}/kalendar/trka-1`],
      ['2023Bokeški maraton, 2023', `/${locale}/kalendar/trka-4`],
    ])
    expect(screen.getByRole('link', { name: 'Staro ime, 2020' })).toBeVisible()
  })

  it('leads from two runnings of one year each to its own, and says the day', () => {
    const spring = must(runnings([['1']])[0], 'a running')

    draw([spring, { ...spring, id: 9, slug: 'trka-9', date: '2020-10-12' }])

    expect(yearsLead()).toEqual([
      ['Bokeški maraton, 12. april 2020.', 'apr 2020', '/sr/kalendar/trka-1'],
      ['Bokeški maraton, 12. oktobar 2020.', 'okt 2020', '/sr/kalendar/trka-9'],
    ])
  })

  it('before the race has a column of who is going, without the running of the page itself among the runs', () => {
    const ahead = aRunning(anEvent(9, '2024-04-12'), [], [])

    draw(FOUR, { going: { edition: ahead, members: new Set(['000003', '000099']) } })

    expect(headsHeard()).toEqual(['Član', '2020', '2022', '2023', '2024'])
    /* The column of who is going is the page the reader is on. */
    expect(yearsLead().map(([, seen]) => seen)).toEqual(['2020', '2023'])
    expect(must(within(club()).getAllByRole('columnheader').at(-1), 'the last')).toHaveClass('club__here')
    expect([...rowOf('Ime000003 Petrović').querySelectorAll('td')].map(heard).at(-1)).toBe('ide')
    expect([...rowOf('Ime000002 Petrović').querySelectorAll('td')].map(heard).at(-1)).toBe('')
    expect(within(must(club().closest('section'), 'the box')).getByText('Ide')).toBeInTheDocument()
  })
})

describe('how many of us each running had', () => {
  it('counts members, each once however many of its races he ran, and nobody without a number', () => {
    const [first] = runnings([['000001', '000002', '000003']])
    const event = anEvent(2, '2021-04-12')
    const half = aRace(20, event)
    const full = aRace(21, event, { name: 'Bokeški maraton', date: '2021-04-13', distanceKm: 42.2, category: 'marathon' })
    const twice = aRunning(event, [half, full], [
      aResult(201, half, event, '000002'),
      aResult(202, full, event, '000002'),
      aResult(203, half, event, '000003'),
      aResult(204, half, event, null),
    ])

    renderBox(<PastVisits shown={[must(first, 'the first running'), twice]} here={2} whole={false} band="desk" />)

    expect(screen.getByRole('img')).toHaveAccessibleName('Rezultati naših članova po izdanju: 2020: 3, 2021: 2')
    expect(document.querySelector('.visits__year--here b')).toHaveTextContent(/^2$/)
  })

  it('is a picture with the whole of it in words, a column for every running with the height of its runs', () => {
    draw()

    const chart = screen.getByRole('img', { name: 'Rezultati naših članova po izdanju: 2020: 2, 2022: 2, 2023: 1' })
    const columns = [...chart.querySelectorAll('.visits__year')]

    expect(columns.map((one) => one.querySelector('b')?.textContent)).toEqual(['2', '2', '1'])
    expect(columns.map((one) => one.querySelector('.visits__when')?.textContent)).toEqual(['2020', '2022', '2023'])
    expect(columns.map((one) => one.classList.contains('visits__year--here'))).toEqual([false, true, false])
    expect([...must(columns[0], 'the first').querySelectorAll('.visits__column i')].map((one) => one.getAttribute('style'))).toEqual([
      '--tone: var(--length-half); flex-grow: 1;',
      '--tone: var(--length-marathon); flex-grow: 1;',
    ])
    expect(must(columns[2]?.querySelector('.visits__column'), 'the last')).toHaveStyle({ flexGrow: '1' })
    expect(must(columns[2]?.firstElementChild, 'the air over it')).toHaveStyle({ flexGrow: '1' })
  })

  it('writes a dash over the running of the page where nobody came to it', () => {
    renderBox(<PastVisits shown={FOUR} here={2} whole={false} band="desk" />)

    expect(document.querySelector('.visits__year--here b')).toHaveTextContent('–')
  })

  it('on a telephone writes every other year of ten, the last one always', () => {
    renderBox(<PastVisits shown={runnings(Array.from({ length: 10 }, () => ['1']))} here={3} whole={false} band="phone" />)

    const years = [...document.querySelectorAll('.visits__when')].map((one) => (one.textContent ?? '').trim())

    expect(years).toEqual(['', '’21', '', '’23', '', '’25', '', '’27', '', '’29'])
    expect(document.querySelector('.visits--dense')).not.toBeNull()
  })

  it.each([
    [18, '2020'],
    [19, '’20'],
  ])('on a wide page with %i runnings writes the first as %s', (count, first) => {
    renderBox(<PastVisits shown={runnings(Array.from({ length: count }, () => ['1']))} here={3} whole band="desk" />)

    expect(document.querySelector('.visits__when')).toHaveTextContent(first)
    expect(document.querySelector('.visits--whole')).not.toBeNull()
  })
})

describe('where the two boxes stand', () => {
  const many = (count: number) => runnings(Array.from({ length: count }, () => ['1']))

  it.each([
    ['desk', 7, 'pair'],
    ['desk', 8, 'under'],
    ['tablet', 5, 'pair'],
    ['tablet', 6, 'under'],
    ['phone', 20, 'pair'],
  ] as const)('on a %s with %i runnings is the %s', (band, count, where) => {
    const other = where === 'pair' ? 'under' : 'pair'
    const first = draw(many(count), { band, place: other })

    expect(first.container).toBeEmptyDOMElement()
    first.unmount()
    draw(many(count), { band, place: where })
    expect(screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent)).toEqual([
      'Klub lojalnosti',
      'Istorijska poseta',
    ])
    expect(document.querySelector('.club--whole') !== null).toBe(where === 'under')
  })

  it('counts the column of who is going among the runnings', () => {
    const going = { edition: aRunning(anEvent(99, '2030-04-12'), [], []), members: new Set(['1']) }

    expect(draw(many(7), { place: 'pair', going }).container).toBeEmptyDOMElement()
  })

  it('counts the running of the page once where somebody who is going stands in the column it has already', () => {
    const shown = many(7)
    const going = { edition: must(shown[6], 'the last running'), members: new Set(['000002']) }

    draw(shown, { place: 'pair', going })

    expect(club()).toBeVisible()
    expect(document.querySelector('.club--whole')).toBeNull()
  })

  it.each([
    ['one running with a run and one without', [['1'], []]],
    ['none', [[], []]],
  ])('is nowhere with %s', (_, years) => {
    expect(draw(runnings(years)).container).toBeEmptyDOMElement()
  })
})
