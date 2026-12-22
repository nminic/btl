import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { must } from '../../test/at'
import { everyRule, ruleFor } from '../../test/stylesheet'

/**
 * WHAT `SectionNav.css` SAYS ABOUT THE NAMES OF THE ICONS OF ADMINISTRATION, read off the sheet (owner, 16.11.2026: „Na telefonu stoji
 * samo simbol, bez reči ispod; reč ostaje ime za čitač ekrana”, which the row of administration takes over with its shape, 23.12.2026).
 * Where the icons stand and how wide they are is Chrome's to answer (`geometry/adminStrip.geometry.ts`). The shape of
 * `app/phoneHeaderStyle.test.ts`, which holds the same of the header.
 */

const SHEET = readFileSync(join(process.cwd(), 'src/pages/admin/SectionNav.css'), 'utf-8')
const PORTAL = readFileSync(join(process.cwd(), 'src/index.css'), 'utf-8')
const COMPONENT = readFileSync(join(process.cwd(), 'src/pages/admin/SectionNav.tsx'), 'utf-8')

describe('the words of the navigation of administration, as its sheet writes them', () => {
  it.each(['.adminsection__name', '.adminsection__alarmwords'])('moves %s out of sight with what `.visually-hidden` carries', (words) => {
    /* ADL A7, 31.07.2026: „Skrivanje se radi pomeranjem van vidnog polja (ista pravila koja nosi `visually-hidden`), nikad
       uklanjanjem". */
    const recipe = ruleFor(PORTAL, '.visually-hidden', 'index.css')
    /* The names at every width, and the sentence of the warning in the strip alone, so its rule is inside the query. */
    const rules = everyRule(SHEET, 'pages/admin/SectionNav.css').filter((rule) => rule.selectorText === words)

    expect(rules).toHaveLength(1)

    const here = must(rules[0], words).style
    const named = [...recipe].sort()

    expect(named.length, '.visually-hidden in index.css declares nothing').toBeGreaterThan(5)
    expect([...here].sort()).toEqual(named)

    for (const property of named) {
      expect(here.getPropertyValue(property), `the names say something else about ${property}`).toBe(recipe.getPropertyValue(property))
    }

    /* The class the sheet speaks of is the one the component draws. */
    expect(COMPONENT).toContain(`className="${words.slice(1)}"`)
  })

  it('never takes a name, an icon or the warning away, at any width and by any rule', () => {
    const rules = everyRule(SHEET, 'pages/admin/SectionNav.css')

    expect(rules.length).toBeGreaterThan(10)

    for (const rule of rules) {
      expect(rule.style.getPropertyValue('display'), rule.selectorText).not.toBe('none')
      expect(rule.style.getPropertyValue('visibility'), rule.selectorText).not.toBe('hidden')
    }
  })
})
