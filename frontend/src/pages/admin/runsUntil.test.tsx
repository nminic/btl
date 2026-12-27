import { screen, within } from '@testing-library/react'
import { useState } from 'react'
import { must } from '../../test/at'
import { renderWithI18n } from '../../test/render'
import { timeField, timeIn, typeTime } from '../../test/timeField'
import { setupUser } from '../../test/user'
import { EventRaces } from './EventRaces'
import { newRaceRow, type RaceRow } from './raceRows'
import { RunsUntil } from './RunsUntil'

/**
 * WHEN A RACE STARTS AND WHEN IT ENDS, SAID WHILE IT IS TYPED (owner, 27.12.2026: „kraj trke se vidi odmah"), by the rule
 * the page of the event has: „Kad limita nema, piše samo start."
 */
const row = (over: Partial<RaceRow>): RaceRow => ({ ...newRaceRow('Trka', '15/05/2027', []), distanceKm: '10', ...over })

const said = (over: Partial<RaceRow>, locale: 'sr' | 'en' = 'sr') => {
  const { container } = renderWithI18n(<RunsUntil row={row(over)} />, locale)

  return container.textContent
}

describe('what is said of the hours of a race', () => {
  it.each<[string, Partial<RaceRow>, string]>([
    ['the start and the limit give the end', { start: '09:30', cutoffHours: '3:00' }, 'Start 9:30, limit 3:00, do 12:30'],
    ['no limit, and the start stands alone', { start: '09:30' }, 'Start 9:30'],
    ['no start says nothing', { cutoffHours: '3:00' }, ''],
    ['nothing at all', {}, ''],
    ['half typed is read as it stands', { start: '9:', cutoffHours: '3:' }, 'Start 9:00, limit 3:00, do 12:00'],
    ['a wrong start says nothing', { start: '25:', cutoffHours: '3:00' }, ''],
    ['a wrong limit leaves the start', { start: '09:30', cutoffHours: '300:' }, 'Start 9:30'],
    ['minutes that cannot be leave the start', { start: '09:30', cutoffHours: '3:75' }, 'Start 9:30'],
    ['midnight is the next day', { start: '20:00', cutoffHours: '4:00' }, 'Start 20:00, limit 4:00, do 0:00 sutradan'],
    ['over midnight', { start: '20:00', cutoffHours: '7:48' }, 'Start 20:00, limit 7:48, do 3:48 sutradan'],
    ['over a day and more', { start: '10:00', cutoffHours: '46:00' }, 'Start 10:00, limit 46:00, do 8:00 (+2 dana)'],
    ['the night the clocks go forward', { date: '27/03/2027', start: '20:00', cutoffHours: '10:00' }, 'Start 20:00, limit 10:00, do 7:00 sutradan'],
    ['a race with no day yet', { date: '', start: '09:30', cutoffHours: '3:00' }, 'Start 9:30, limit 3:00, do 12:30'],
    ['a free race', { kind: 'free', distanceKm: '', start: '08:00', cutoffHours: '5:00' }, 'Start 8:00, limit 5:00, do 13:00'],
    /* What a timed race lasts, and never a limit typed before it was made one. */
    ['a timed race ends when its time is over', { kind: 'time', distanceKm: '', start: '10:00', limitHours: '6:00', cutoffHours: '2:00' }, 'Start 10:00, do 16:00'],
    ['a timed race with no duration yet', { kind: 'time', distanceKm: '', start: '10:00', cutoffHours: '2:00' }, 'Start 10:00'],
    ['a race of a length once given a duration', { start: '10:00', limitHours: '6:00' }, 'Start 10:00'],
    ['a limit with seconds', { start: '09:00', cutoffHours: '2:19:48' }, 'Start 9:00, limit 2:19:48, do 11:19'],
  ])('%s', (_, over, words) => {
    expect(said(over)).toBe(words)
  })

  it('sets off the hours in it and nothing else', () => {
    const { container } = renderWithI18n(<RunsUntil row={row({ start: '10:00', cutoffHours: '46:00' })} />)

    expect([...container.querySelectorAll('strong')].map((one) => one.textContent)).toEqual(['10:00', '46:00', '8:00'])
  })

  it('is said in English with the same figures', () => {
    expect(said({ start: '20:00', cutoffHours: '7:48' }, 'en')).toBe('Start 20:00, time limit 7:48, until 3:48 the next day')
    expect(said({ start: '10:00', cutoffHours: '46:00' }, 'en')).toBe('Start 10:00, time limit 46:00, until 8:00 (+2 days)')
  })
})

/** The table with a home for its rows. */
function Table({ starts, locked = false }: { starts: RaceRow[]; locked?: boolean }) {
  const [rows, setRows] = useState(starts)

  return <EventRaces eventName="Trka" eventDate="15/05/2027" rows={rows} onRows={setRows} refused={false} hasRaces locked={locked} />
}

const lineOf = (n: number) =>
  must(
    screen.getByRole('group', { name: `${String(n)}. trka` }).querySelector('.race__runs'),
    'the line of the hours of a race',
  )

describe('in the races of an event', () => {
  const RACES = [
    row({ place: 'a', name: 'Maraton', start: '09:00', cutoffHours: '6:00' }),
    row({ place: 'b', name: 'Desetka', start: '09:00', cutoffHours: '1:30' }),
    row({ place: 'c', name: 'Petica', start: '11:15' }),
  ]

  it('stands under each race with its own hours, and follows them as they are typed', async () => {
    const user = setupUser()

    renderWithI18n(<Table starts={RACES} />)
    expect([1, 2, 3].map((n) => lineOf(n).textContent)).toEqual([
      'Start 9:00, limit 6:00, do 15:00',
      'Start 9:00, limit 1:30, do 10:30',
      'Start 11:15',
    ])

    await typeTime(user, timeField('Limit, 3. trka'), '0:45')
    expect(lineOf(3)).toHaveTextContent('Start 11:15, limit 0:45, do 12:00')
    expect(lineOf(3)).toHaveAttribute('aria-live', 'polite')
  })

  it('a start chosen from the picker is that of every race that starts with it, and of no other', async () => {
    const user = setupUser()

    renderWithI18n(<Table starts={RACES} />)
    await user.click(screen.getByRole('button', { name: 'Izaberi vreme: Start, 1. trka' }))
    await user.click(within(screen.getByRole('group', { name: 'Sati' })).getByRole('button', { name: '10' }))
    await user.click(within(screen.getByRole('group', { name: 'Minuti' })).getByRole('button', { name: '30' }))

    expect([1, 2, 3].map((n) => timeIn(timeField(`Start, ${String(n)}. trka`)))).toEqual(['10:30', '10:30', '11:15'])
    expect(lineOf(2)).toHaveTextContent('Start 10:30, limit 1:30, do 12:00')
  })

  it('a limit is taken away on the race it is of alone', async () => {
    const user = setupUser()

    renderWithI18n(<Table starts={RACES} />)
    await user.click(screen.getByRole('button', { name: 'Izaberi limit: Limit, 2. trka' }))
    await user.click(screen.getByRole('button', { name: 'Bez limita' }))

    expect(timeIn(timeField('Limit, 1. trka'))).toBe('6:00')
    expect(timeIn(timeField('Limit, 2. trka'))).toBe('')
    expect(lineOf(2).textContent).toBe('Start 9:00')
  })

  it('a duration has common ones to choose and no way to none', async () => {
    const user = setupUser()

    renderWithI18n(<Table starts={[row({ kind: 'time', distanceKm: '', start: '10:00' })]} />)
    await user.click(screen.getByRole('button', { name: 'Izaberi trajanje: Trajanje, 1. trka' }))
    expect(screen.queryByRole('button', { name: 'Bez limita' })).not.toBeInTheDocument()

    await user.click(within(screen.getByRole('group', { name: 'Česta trajanja' })).getByRole('button', { name: '24:00' }))
    expect(lineOf(1)).toHaveTextContent('Start 10:00, do 10:00 sutradan')
  })

  it('and while the save is out nothing of it changes', async () => {
    const user = setupUser()

    renderWithI18n(<Table starts={RACES} locked />)
    await user.click(screen.getByRole('button', { name: 'Izaberi vreme: Start, 1. trka' }))
    await user.click(screen.getByRole('textbox', { name: 'Start, 1. trka, sati' }))
    await user.keyboard('7')

    expect(screen.queryByRole('group', { name: 'Izaberi vreme' })).not.toBeInTheDocument()
    expect(timeIn(timeField('Start, 1. trka'))).toBe('09:00')
  })
})
