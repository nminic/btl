import { movedOn } from './movedOn'

/** What a clock in Belgrade shows after so long (`WhenARaceRuns` is the rule on the server). */
describe('an hour moved on', () => {
  it.each([
    ['the same day', '2027-05-15', '09:30', 3 * 3600, '2027-05-15', '12:30'],
    ['midnight, which is the next day', '2027-05-15', '20:00', 4 * 3600, '2027-05-16', '00:00'],
    ['over the end of a year', '2027-12-31', '22:00', 5 * 3600, '2028-01-01', '03:00'],
    ['forty six hours', '2027-05-15', '10:00', 46 * 3600, '2027-05-17', '08:00'],
    ['with seconds, which are left out', '2027-05-15', '09:00', 8388, '2027-05-15', '11:19'],
    ['over the night the clocks go forward', '2027-03-27', '20:00', 10 * 3600, '2027-03-28', '07:00'],
    ['over the night they go back', '2027-10-30', '20:00', 10 * 3600, '2027-10-31', '05:00'],
    ['from the morning after they went forward', '2027-03-28', '09:00', 3600, '2027-03-28', '10:00'],
    ['from an hour that is there twice, the first of the two', '2027-10-31', '02:30', 3600, '2027-10-31', '02:30'],
    ['from an hour that is not there at all', '2027-03-28', '02:30', 3600, '2027-03-28', '04:30'],
  ])('%s', (_, day, clock, seconds, on, at) => {
    expect(movedOn(day, clock, seconds)).toEqual({ day: on, clock: at })
  })
})
