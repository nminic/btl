import { formatClock } from '../i18n/format'
import {
  clockFault,
  inTwoBoxes,
  lengthFault,
  outOfTwoBoxes,
  readClock,
  readLength,
  storedClock,
  writtenLength,
} from './clockField'

/** An hour typed, an hour kept and an hour written (owner, 27.12.2026: „ne treba da bude sa tačkom npr 9.00, nego sa
 *  dvotačkom"). */
describe('an hour in a form', () => {
  it.each([
    ['9', '09:00'],
    ['9:', '09:00'],
    ['930', '09:30'],
    ['0930', '09:30'],
    ['9.30', '09:30'],
    ['9,30', '09:30'],
    ['9:30', '09:30'],
    ['9:5', '09:05'],
    [' 09:00 ', '09:00'],
    ['0:00', '00:00'],
    ['23:59', '23:59'],
    ['', ''],
    ['  ', ''],
  ])('is read out of „%s" as „%s"', (typed, kept) => {
    expect(clockFault(typed)).toBeUndefined()
    expect(readClock(typed)).toBe(kept)
    expect(storedClock(typed)).toBe(kept)
  })

  it.each([
    ['24', 'hoursPast'],
    ['25:', 'hoursPast'],
    ['100:00', 'hoursPast'],
    ['9:60', 'minutesPast'],
    ['23:99', 'minutesPast'],
    [':30', 'notAnHour'],
    ['devet', 'notAnHour'],
    ['9h', 'notAnHour'],
    ['-9', 'notAnHour'],
    ['9:00:00', 'notAnHour'],
  ])('is not „%s", which is told „%s", and does not leave a form', (typed, fault) => {
    expect(clockFault(typed)).toBe(fault)
    expect(readClock(typed)).toBeNull()
    expect(() => storedClock(typed)).toThrow(`Not an hour: ${typed}`)
  })

  it('is written without the nought before it and with a colon, and comes back as it was kept', () => {
    expect(formatClock('09:00')).toBe('9:00')
    expect(formatClock('16:30')).toBe('16:30')
    expect(formatClock('00:05')).toBe('0:05')
    expect(formatClock('')).toBe('')
    expect(readClock(formatClock('09:05'))).toBe('09:05')
  })
})

describe('a length of time in a form', () => {
  it.each([
    ['3', 3 * 3600],
    ['3:', 3 * 3600],
    ['3:00', 3 * 3600],
    ['130', 5400],
    ['3.30', 12600],
    [':30', 1800],
    ['0:06', 360],
    ['46:00', 46 * 3600],
    ['100:', 100 * 3600],
    ['2:19:48', 8388],
  ])('is read out of „%s" as %i seconds', (typed, seconds) => {
    expect(lengthFault(typed)).toBeUndefined()
    expect(readLength(typed)).toBe(seconds)
  })

  it.each([
    ['3:60', 'minutesPast'],
    ['tri', 'notALength'],
    ['-3', 'notALength'],
  ])('is not „%s", which is told „%s"', (typed, fault) => {
    expect(lengthFault(typed)).toBe(fault)
    expect(readLength(typed)).toBeNull()
  })

  it('is nothing where nothing is written, and that is no fault', () => {
    expect(lengthFault('')).toBeUndefined()
    expect(readLength('')).toBeNull()
    expect(readLength('  ')).toBeNull()
  })

  it.each([
    [360, '0:06'],
    [3 * 3600, '3:00'],
    [46 * 3600, '46:00'],
    [100 * 3600, '100:00'],
    [8388, '2:19:48'],
  ])('is written, %i seconds, as „%s", and says the same length again', (seconds, written) => {
    expect(writtenLength(seconds)).toBe(written)
    expect(readLength(written)).toBe(seconds)
  })
})

describe('the two boxes', () => {
  it.each([
    ['', '', ''],
    ['9', '9', ''],
    ['9:', '9', ''],
    [':3', '', '3'],
    ['09:30', '09', '30'],
    ['130', '130', ''],
    ['2:19:48', '2', '19'],
  ])('show „%s" as „%s" and „%s"', (text, hours, minutes) => {
    expect(inTwoBoxes(text)).toEqual({ hours, minutes })
  })

  it.each([
    ['', '', ''],
    ['9', '', '9:'],
    ['', '30', ':30'],
    ['100', '00', '100:00'],
  ])('and „%s" and „%s" are the text „%s"', (hours, minutes, text) => {
    expect(outOfTwoBoxes(hours, minutes)).toBe(text)
  })
})
