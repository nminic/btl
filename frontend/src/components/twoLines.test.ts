import { describe, expect, it } from 'vitest'
import { ROW_HEIGHT, TWO_LINES } from './twoLinesMeasures'

describe('the numbers of the table of two lines', () => {
  it('are the ones the owner chose: 13px over 12px, 9px inside a cell, and a row of 56px', () => {
    /* Owner, 19.12.2026: „Prvi podred tabele je 13 px (drugi ostaje 12 px)”, and the draft v3 he approved: „Unutrašnji
       razmak ćelije je 9 px”, „red 56 px”. The geometry case reads the same module and measures the drawing against it
       (`geometry/roster.geometry.ts`), so the two can only be wrong together, and this is where that is caught. */
    expect([TWO_LINES.firstSize, TWO_LINES.secondSize, TWO_LINES.padding]).toEqual([13, 12, 9])
    expect(ROW_HEIGHT).toBe(56)
  })
})
