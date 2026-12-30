import { describe, expect, it } from 'vitest'
import { boxAfter, closedAsHours, readRun, readWhole } from './timeRun'
import type { WrittenBoxes } from './clock'

/**
 * WHERE DIGITS TYPED WITHOUT A BREAK LAND (the draft of the easier entry, 30.12.2026). Every table walks a run digit by digit,
 * because what stands in the boxes on the way is what a reader sees and what a send takes.
 */
const HALF = { oneDigitHours: true, fastest: 3400 }
const TEN = { oneDigitHours: true, fastest: 1560 }
const HUNDRED = { oneDigitHours: false, fastest: 21600 }
const UNKNOWN = { oneDigitHours: true, fastest: null }

const written = ({ hours, minutes, seconds }: WrittenBoxes) => `${hours}|${minutes}|${seconds}`

describe('a run of digits', () => {
  it.each([
    ['1:45:30 on a half marathon', HALF, '14530', ['1||', '1|4|', '1|45|', '1|45|3', '1|45|30']],
    ['48:10 on ten kilometres', TEN, '4810', ['4||', '4|8|', '|48|1', '|48|10']],
    ['the same with the noughts of the hours', TEN, '004810', ['0||', '00||', '00|4|', '00|48|', '00|48|1', '00|48|10']],
    ['59:59, which could be five hours and more until its end', TEN, '5959', ['5||', '5|9|', '|59|5', '|59|59']],
    ['11:59:59 on a race of a hundred', HUNDRED, '115959', ['1||', '11||', '11|5|', '11|59|', '11|59|5', '11|59|59']],
    ['a hundred and twenty hours', HUNDRED, '1200500', ['1||', '12||', '12|0|', '12|00|', '12|00|5', '12|00|50', '120|05|00']],
    ['25:00 where nobody knows the length', UNKNOWN, '2500', ['2||', '2|5|', '2|50|', '|25|00']],
    /* Nobody ran ten kilometres in 15:30, so the hour of 1:53 stays an hour until its last digit says what it is. */
    ['1:53:05 on ten kilometres', TEN, '15305', ['1||', '1|5|', '1|53|', '1|53|0', '1|53|05']],
    ['ninety nine minutes after seven hours, which no reading makes a time', TEN, '0799', ['0||', '07||', '07|9|', '07|99|']],
  ])('reads %s', (_, pace, run, steps) => {
    expect([...run].map((_digit, at) => written(readRun(run.slice(0, at + 1), pace)))).toEqual(steps)
  })

  it('reads the end where the front cannot be a time, however fast that is', () => {
    /* Faster than anybody on ten kilometres, and what follows is the warning (`pages/event/TimeSaid.tsx`). */
    expect(written(readRun('1759', TEN))).toBe('|17|59')
  })

  it('sends the next digit to the box it belongs in', () => {
    const next = (run: string, pace = HALF) => boxAfter(run, readRun(run, pace), pace)

    expect(['1', '14', '145', '1453'].map((run) => next(run))).toEqual(['minutes', 'minutes', 'seconds', 'seconds'])
    expect(['1', '11', '115', '1159'].map((run) => next(run, HUNDRED))).toEqual(['hours', 'minutes', 'minutes', 'seconds'])
    expect(boxAfter('', readRun('', HALF), HALF)).toBe('hours')
  })

  it('is hours where the reader closes it with one digit in the second box, and nothing where the box was full', () => {
    expect(closedAsHours('10', readRun('10', HALF))).toEqual({ hours: '10', minutes: '', seconds: '' })
    expect(closedAsHours('145', readRun('145', HALF))).toBeNull()
    expect(closedAsHours('481', readRun('481', TEN))).toBeNull()
    expect(closedAsHours('1', readRun('1', HALF))).toBeNull()
  })
})

describe('a time that arrives whole', () => {
  it.each([
    ['1:45:30', '1|45|30'],
    ['1.45.30', '1|45|30'],
    ['1,45,30', '1|45|30'],
    [' 1h 45m 30s ', '1|45|30'],
    ['48:10', '|48|10'],
    ['46:59:00', '46|59|00'],
    ['14530', '1|45|30'],
    ['4810', '|48|10'],
    ['12005000', '200|50|00'],
  ])('reads %s', (text, boxes) => {
    const read = readWhole(text)

    expect(read === null ? null : written(read)).toBe(boxes)
  })

  it.each(['', '145', 'sat'])('leaves „%s" to the box it was typed into', (text) => {
    expect(readWhole(text)).toBeNull()
  })
})
