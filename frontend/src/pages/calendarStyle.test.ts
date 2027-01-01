import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { everyRule, ruleFor, ruleInContainer, unremarked } from '../test/stylesheet'

/* WHAT THE SHEETS OF THE CALENDAR SAY, for the few decisions a sheet can lose on its own. Where any of it then stands is
   asked of a browser (`geometry/calendar.geometry.ts`), because jsdom lays nothing out (ADL A33). */

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf-8')
const month = read('src/pages/calendar/Month.css')
const calendar = read('src/pages/Calendar.css')

describe('the month', () => {
  it('writes the name of an event in full, in as many lines as it takes, broken between words', () => {
    /* [REPLACES the ellipsis of 22.09.2026 and the one line of 31.07.2026] Owner, 27.12.2026, the approved draft. Nothing
       in the sheet cuts letters, whatever part of the tile they are in, but the end of a town longer than its tile (owner,
       27.12.2026: „Ispravi i dugačka imena mesta u kalendaru"). */
    for (const rule of everyRule(month, 'Month.css')) {
      expect(rule.style.getPropertyValue('text-overflow'), rule.selectorText).toBe(rule.selectorText === '.tile__place' ? 'ellipsis' : '')
      expect(rule.style.getPropertyValue('-webkit-line-clamp'), rule.selectorText).toBe('')
      expect(rule.style.getPropertyValue('word-break'), rule.selectorText).toBe('')
      expect(rule.style.getPropertyValue('hyphens'), rule.selectorText).toBe('')
      expect(['', 'break-word'], rule.selectorText).toContain(rule.style.getPropertyValue('overflow-wrap'))
    }

    const name = ruleFor(month, '.tile__name', 'Month.css')

    expect(name.getPropertyValue('overflow')).toBe('')
    expect(name.getPropertyValue('white-space')).toBe('')
  })

  it('never takes a day or a part of one off the screen', () => {
    /* ADL A26: a reader on a telephone is never told less than a reader at a desk. What a telephone does not draw it does
       not have in the document either, and that is decided in the markup, where the cases of `calendar/month.test.tsx`
       hold it. */
    expect(unremarked(month)).not.toMatch(/display:\s*none|visibility:\s*hidden/)
  })

  it('gives a weekday six letters of room at least, and the rest to the weekend', () => {
    expect(ruleFor(month, '.month__weekdays, .month__week', 'Month.css').getPropertyValue('grid-template-columns')).toBe(
      'repeat(5, minmax(6rem, 1fr)) repeat(2, minmax(0, 2.1fr))',
    )
  })

  it('puts the hour with the lengths and the place with the number under the name where a tile is narrow', () => {
    const NARROW = '(width < 12.4em)'
    const inIt = (selector: string) => ruleInContainer(month, NARROW, selector, 'Month.css')

    expect(inIt('.tile .tile__name').getPropertyValue('grid-column')).toBe('1 / -1')
    expect(inIt('.tile__note').getPropertyValue('display')).toBe('contents')
    expect(inIt('.tile__at, .tile__place').getPropertyValue('grid-column')).toBe('1')
    expect(inIt('.tile__lengths, .tile__going').getPropertyValue('grid-area')).toBe('auto / 2')
  })
})

describe('the steps from month to month', () => {
  it('are drawn as the buttons they were, with no line of a link under them and in the ink of the page', () => {
    for (const step of [ruleFor(calendar, '.calendar__step', 'Calendar.css'), ruleFor(month, '.calendar__following', 'Month.css')]) {
      expect(step.getPropertyValue('text-decoration')).toBe('none')
      expect(step.getPropertyValue('color')).toBe('var(--text)')
    }
  })
})

describe('the page of one day', () => {
  it('keeps five dots to a line, from the token the dots are drawn from', () => {
    const row = ruleFor(calendar, '.chip__lengths', 'Calendar.css')

    expect(row.getPropertyValue('max-inline-size')).toBe('var(--length-dots-row)')
    expect(row.getPropertyValue('gap')).toBe('var(--dot-gap)')
  })
})
