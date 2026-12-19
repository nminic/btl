/**
 * THE NUMBERS OF THE TABLE OF TWO LINES (`TwoLines.tsx`), in a module of their own so the drawing and the test of
 * its geometry read one source (`geometry/roster.geometry.ts`). Owner, 19.12.2026: „Zajednički raspored i zajedničke
 * konstante za dimenzije podredova; brojevi iz specifikacije su polazne vrednosti”, and „Prvi podred tabele je 13 px
 * (drugi ostaje 12 px)”.
 */
export const TWO_LINES = {
  /** The first line: its height and its type (owner, 19.12.2026: „Prvi podred tabele je 13 px”). */
  first: 20,
  firstSize: 13,
  /** The second line, and the space between the two. */
  second: 16,
  secondSize: 12,
  gap: 2,
  /** The space inside a cell, both ways („razmak ćelije 9 px”, the draft v3). */
  padding: 9,
} as const

/** How tall a row is: the two lines, the space between them and the space inside the cell above and below. */
export const ROW_HEIGHT = TWO_LINES.padding * 2 + TWO_LINES.first + TWO_LINES.gap + TWO_LINES.second
