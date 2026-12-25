import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/* THE LINE OF AN OUTLINED PILL (owner, 25.12.2026: „Ovo se graficki raspada, provali razliku u debljini okvira”; the
 * reason and the measurement stand at `--line-pill` in `tokens.css`).
 *
 * Every rule of an administration sheet, and of the row of filters over its tables, that draws a border round a pill
 * takes its width from the token. Asked of the sheets themselves, so a new chip cannot be written with `1px`.
 *
 * WHAT IS NOT HELD HERE: the drawing. jsdom draws nothing, and the browser of the geometry guards emulates the ratio of
 * the screen without snapping borders to device pixels (measured 25.12.2026: at an emulated 1,5 the computed border
 * stays 1px, at a forced device scale factor of 1,5 it is 0,667px), so nothing in the gate sees the ends of a pill. */

const SRC = join(process.cwd(), 'src')

const SHEETS = [
  'components/FilterRow.css',
  ...readdirSync(join(SRC, 'pages/admin'))
    .filter((name) => name.endsWith('.css'))
    .map((name) => `pages/admin/${name}`),
]

/** Every rule that rounds into a pill and draws a solid border, with the border as it is written. */
const PILLS = SHEETS.flatMap((path) =>
  readFileSync(join(SRC, path), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('}')
    .filter((rule) => rule.includes('border-radius: var(--radius-round)'))
    .flatMap((rule) =>
      [...rule.matchAll(/(?<![-\w])border:\s*([^;]*\bsolid\b[^;]*);/g)].map((border) => ({
        rule: `${path} | ${rule.slice(0, rule.indexOf('{')).trim()}`,
        border: border[1],
      })),
    ),
)

describe('the line of an outlined pill', () => {
  it('is met in the sheets it is asked of', () => {
    expect(PILLS.map((pill) => pill.rule)).toContain('pages/admin/RosterPanel.css | .roster-choice__chip')
  })

  it('comes from the token in every one of them', () => {
    expect(PILLS.filter((pill) => !pill.border?.startsWith('var(--line-pill) solid '))).toEqual([])
  })

  it('is at least two device pixels on a screen at 150%', () => {
    const written = /--line-pill:\s*([\d.]+)px;/.exec(readFileSync(join(SRC, 'styles/tokens.css'), 'utf-8'))?.[1]

    expect(Math.floor(Number(written) * 1.5)).toBeGreaterThanOrEqual(2)
  })
})
