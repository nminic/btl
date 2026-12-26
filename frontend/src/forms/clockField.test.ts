import { formatClock } from '../i18n/format'
import { readClock, storedClock } from './clockField'

/** An hour typed, an hour kept and an hour written: „Zapis sata prati postojeći oblik portala", „9.00". */
describe('an hour in a form', () => {
  it.each([
    ['9', '09:00'],
    ['9.00', '09:00'],
    ['9:05', '09:05'],
    ['9,30', '09:30'],
    [' 09:00 ', '09:00'],
    ['0.00', '00:00'],
    ['23.59', '23:59'],
    ['', ''],
    ['  ', ''],
  ])('is read out of „%s" as „%s"', (typed, kept) => {
    expect(readClock(typed)).toBe(kept)
    expect(storedClock(typed)).toBe(kept)
  })

  it.each(['24', '9.60', '9.5', '900', 'devet', '9h', '-9', '9.00.00'])('is not „%s", and does not leave a form', (typed) => {
    expect(readClock(typed)).toBeNull()
    expect(() => storedClock(typed)).toThrow(`Not an hour: ${typed}`)
  })

  it('is written without the nought before it and with a dot, and comes back as it was kept', () => {
    expect(formatClock('09:00')).toBe('9.00')
    expect(formatClock('16:30')).toBe('16.30')
    expect(formatClock('00:05')).toBe('0.05')
    expect(formatClock('')).toBe('')
    expect(readClock(formatClock('09:05'))).toBe('09:05')
  })
})
