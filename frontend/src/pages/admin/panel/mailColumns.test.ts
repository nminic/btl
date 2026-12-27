import { describe, expect, it } from 'vitest'
import { ticksFor } from './mailColumns'

describe('the axis of the columns of the post', () => {
  it.each([
    [0, [0, 1]],
    [1, [0, 1]],
    [4, [0, 1, 2, 3, 4]],
    [5, [0, 2, 4, 6]],
    [13, [0, 5, 10, 15]],
    [20, [0, 5, 10, 15, 20]],
    [21, [0, 10, 20, 30]],
    [300, [0, 100, 200, 300]],
    [401, [0, 200, 400, 600]],
  ])('reaches %i in four round steps at the most', (highest, ticks) => {
    expect(ticksFor(highest)).toEqual(ticks)
  })
})
