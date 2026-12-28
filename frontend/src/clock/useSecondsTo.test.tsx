import { act, render, screen } from '@testing-library/react'
import { setupUser } from '../test/user'
import { ClockProvider } from './ClockProvider'
import { useClock } from './useClock'
import { atThisHourOf, useSecondsTo } from './useSecondsTo'

/** Half past two in the afternoon of a summer day in Belgrade, and a little. */
const NOW = '2026-07-10T12:30:00.250Z'

function Left({ to }: { to: string }) {
  const { simulate } = useClock()

  return (
    <>
      <output>{String(useSecondsTo(to))}</output>
      <button type="button" onClick={() => simulate('2027-01-20')}>
        zima
      </button>
    </>
  )
}

const open = (to: string, day: string | null = null) =>
  render(
    <ClockProvider simulatedDay={day}>
      <Left to={to} />
    </ClockProvider>,
  )
const left = () => screen.getByRole('status').textContent
const goesOn = (ms: number) => act(() => vi.advanceTimersByTime(ms))

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(NOW))
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the seconds to a moment', () => {
  /* The second is what a field that was not answered with reads as. */
  it.each(['', String(undefined)])('are none where there is no moment: „%s"', (none) => {
    open(none)

    expect(left()).toBe('null')
  })

  it('change on the second itself, and the last is one and not nought', () => {
    open('2026-07-10T12:30:03Z')
    expect(left()).toBe('3')

    goesOn(749)
    expect(left()).toBe('3')
    goesOn(1)
    expect(left()).toBe('2')
    goesOn(1000)
    expect(left()).toBe('1')
    goesOn(999)
    expect(left()).toBe('1')
    goesOn(1)
    expect(left()).toBe('0')
  })

  it('stop being asked for once it has come, and are not asked for after it', () => {
    open('2026-07-10T12:30:01Z')
    goesOn(750)
    expect(left()).toBe('0')
    /* What is left is the clock of the day alone (`ClockProvider.tsx`). */
    expect(vi.getTimerCount()).toBe(1)

    goesOn(5000)
    expect(left()).toBe('0')
  })

  /* A tab in the background and a phone that slept: hours went by and no timer ran. */
  it('are read again when the page comes back into view, and not counted from where they stopped', () => {
    open('2026-07-10T18:00:00Z')
    expect(left()).toBe('19800')

    vi.setSystemTime(new Date('2026-07-10T17:59:50Z'))
    expect(left()).toBe('19800')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(left()).toBe('10')
  })

  /* A browser that guards against being recognised hands out its time in coarse steps, and a timer may be answered with
     the reading it was set by. */
  it('are asked for again where the clock has not moved since the last reading', () => {
    open('2026-07-10T12:30:03Z')
    const stands = vi.spyOn(Date, 'now').mockReturnValue(Date.parse(NOW))
    goesOn(750)
    goesOn(750)
    expect(left()).toBe('3')

    stands.mockRestore()
    goesOn(750)

    expect(left()).toBe('1')
  })

  it('and so are they where a timer was late', () => {
    open('2026-07-10T18:00:00Z')
    vi.setSystemTime(new Date('2026-07-10T17:00:00Z'))
    goesOn(750)

    expect(left()).toBe(String(3600))
  })

  /* The day of QA is moved and its hour is not: 14:30 in Belgrade, on the day the portal is on. */
  it('are counted from the day the portal is on, at the hour it is', () => {
    open('2026-08-01T12:30:10.250Z', '2026-08-01')
    expect(left()).toBe('10')

    goesOn(1000)
    expect(left()).toBe('9')
  })

  it('follow that day when it is moved, over a change of the clocks', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(NOW))
    open('2027-01-20T13:30:10.250Z')
    expect(Number(left())).toBeGreaterThan(190 * 86400)

    /* In January Belgrade is an hour nearer to the world's clock, so 14:30 there is 13:30 of it. */
    await setupUser().click(screen.getByRole('button', { name: 'zima' }))
    expect(left()).toBe('10')
  })
})

describe('the same hour on another day', () => {
  it.each([
    ['2026-07-10T12:30:00.250Z', '2026-07-12', '2026-07-12T12:30:00.250Z'],
    ['2026-07-10T12:30:00.250Z', '2027-01-20', '2027-01-20T13:30:00.250Z'],
    ['2027-01-20T13:30:00.000Z', '2026-07-10', '2026-07-10T12:30:00.000Z'],
    /* Half past midnight in Belgrade is still the day before by the world's clock. */
    ['2026-07-10T22:30:00.000Z', '2026-07-20', '2026-07-19T22:30:00.000Z'],
  ])('is what the clocks of Belgrade show: %s on %s', (now, day, then) => {
    expect(new Date(atThisHourOf(day, Date.parse(now))).toISOString()).toBe(then)
  })
})
