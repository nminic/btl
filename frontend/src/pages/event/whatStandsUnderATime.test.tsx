import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { FormValues } from '../../forms/types'
import { renderWithI18n } from '../../test/render'
import { aboutTheTime, kmInTheBox } from './TimeSaid'

/**
 * WHAT STANDS UNDER THE TIME OF A RESULT (owner, 30.12.2026, over the draft): how it was read and its pace, or why it can
 * hardly be so. The length and the limit are two sources, and each case gives them numbers that cannot stand for each other.
 */
function said(values: FormValues, { km = null, limit = 0 }: { km?: number | null; limit?: number }): string | null {
  const { container } = renderWithI18n(<>{aboutTheTime(() => km, () => limit).says(values)}</>)

  return container.textContent === '' ? null : container.textContent
}

const time = (hours: string, minutes: string, seconds: string): FormValues => ({ hours, minutes, seconds })

describe('under the boxes of a time', () => {
  it.each([
    ['the time and its pace', time('1', '45', '30'), { km: 21.1 }, '1:45:30, tempo 5:00 po kilometru'],
    ['minutes alone, on ten kilometres', time('', '48', '10'), { km: 10 }, '48:10, tempo 4:49 po kilometru'],
    ['a pace past an hour, which is still minutes', time('70', '00', '00'), { km: 60 }, '70:00:00, tempo 70:00 po kilometru'],
    ['the time alone where the length is not known', time('1', '45', '30'), {}, '1:45:30'],
    [
      'that it is faster than anybody',
      time('', '45', '30'),
      { km: 21.1 },
      '45:30 je brže od svetskog vrha na ovoj dužini. Proveri da li su sati upisani.',
    ],
    [
      'that it is past the limit',
      time('6', '00', '01'),
      { km: 42.2, limit: 21600 },
      '6:00:01 je duže od limita trke, koji je 6 sati. Proveri vreme.',
    ],
    ['nothing of a limit it is exactly at', time('6', '00', '00'), { km: 42.2, limit: 21600 }, '6:00:00, tempo 8:32 po kilometru'],
    [
      'that it is past the limit where the length is not known',
      time('7', '00', '00'),
      { limit: 21600 },
      '7:00:00 je duže od limita trke, koji je 6 sati. Proveri vreme.',
    ],
  ])('says %s', (_, values, race, sentence) => {
    expect(said(values, race)).toBe(sentence)
  })

  it.each([
    ['nothing is typed', time('', '', '')],
    ['the seconds are half typed', time('1', '45', '3')],
    ['the minutes are no minutes', time('', '75', '00')],
    ['the seconds are no seconds', time('', '45', '61')],
    ['it is no time at all', time('0', '00', '00')],
  ])('says nothing while %s', (_, values) => {
    expect(said(values, { km: 10, limit: 60 })).toBeNull()
  })

  it('never says what the run is worth', () => {
    /* Owner, 28.09.2026: no points before the league confirms the result. */
    said(time('1', '45', '30'), { km: 21.1 })

    expect(screen.queryByText(/bod/i)).toBeNull()
  })
})

describe('the length in the box', () => {
  it.each([
    ['21.1', 21.1],
    ['21,1', 21.1],
    ['0', null],
    ['', null],
    ['-3', null],
    ['pet', null],
  ])('of „%s" is %s', (typed, km) => {
    expect(kmInTheBox({ distanceKm: typed })).toBe(km)
  })
})
