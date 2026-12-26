import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { contrast } from '../test/contrast'

/**
 * THE BLUE ROW OF TOTALS, on the page of an event and on a profile: white on it is read by everybody (coordinator, 26.12.2026:
 * „Plavi red: beli tekst najmanje 4,5:1, i na profilu"). Both ends of the blend, because a line of text crosses it.
 */
const sheet = readFileSync(join(process.cwd(), 'src/styles/counter.css'), 'utf-8')

const pill = /\.score__pill \{([^}]*)\}/.exec(sheet)?.[1] ?? ''

describe('the blue behind white figures', () => {
  const ends = /linear-gradient\(([^)]*)\)/.exec(pill)?.[1]?.match(/#[0-9a-f]{6}/gi) ?? []

  it('is a blend of two, under white', () => {
    expect(ends).toHaveLength(2)
    expect(pill).toMatch(/\bcolor: (#fff|#ffffff|var\(--white\));/)
  })

  it.each(ends)('%s is dark enough for white', (end) => {
    expect(contrast('#ffffff', end)).toBeGreaterThanOrEqual(4.5)
  })
})
