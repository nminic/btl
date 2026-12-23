import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { must } from '../../test/at'
import { rulesInMedia } from '../../test/stylesheet'

/**
 * What `Entity.css` declares about the lines a race is drawn in, and nothing about who wins: jsdom applies no
 * stylesheet, so the sheet is read through its parser. What stood here before them held the refused button of a record
 * that may no longer be opened; the one screen that refused one was the old price list, and it went with it (23.12.2026).
 */
const css = readFileSync(join(process.cwd(), 'src/pages/admin/Entity.css'), 'utf-8')

/** Every rule of the sheet that applies unconditionally, with its selector. A rule
 *  inside `@media` or `@supports` is not among them, which is the point: a refusal
 *  that stops at a screen width is not a refusal. */
function unconditional(): { selector: string; style: CSSStyleDeclaration }[] {
  const tag = document.createElement('style')

  tag.textContent = css
  document.head.append(tag)

  const sheet = tag.sheet

  expect(sheet, 'jsdom did not parse Entity.css').not.toBeNull()

  const rules = [...(sheet?.cssRules ?? [])]
    .filter((rule): rule is CSSStyleRule => rule instanceof CSSStyleRule)
    .map((rule) => ({ selector: rule.selectorText, style: rule.style }))

  tag.remove()

  return rules
}

/** The one rule written for exactly this selector, and a failure naming it where
 *  there is none. */
/** A selector as one line with single spaces, whichever way the file was checked
 *  out and however it was wrapped.
 *
 *  `selectorText` gives back the line breaks the sheet is written with, and on
 *  Windows those are `
` while a template literal in this file is `
` by the
 *  language's own rule. A guard written against the one is red on the machine the
 *  portal is developed on and green on CI, which is the worst of both: the gate
 *  `CLAUDE.md` asks for before every PR fails on something that has nothing to do
 *  with what is being guarded, and the natural answer to a false alarm is to switch
 *  the guard off. Measured 23.08.2026 on a clean checkout of this branch: one test
 *  failed of 2154, and the same wording appeared for the fault the guard exists for.
 */
function oneLine(selector: string): string {
  return selector.replace(/\s+/g, ' ').trim()
}

/** A value or a selector with its runs of white space as one space, as the parser gives it back. */
const squashed = (text: string) => text.replace(/\s+/g, ' ').trim()

function ruleFor(selector: string): CSSStyleDeclaration {
  const found = unconditional().filter((rule) => oneLine(rule.selector) === oneLine(selector))

  expect(found.length, `${selector} is not an unconditional rule of Entity.css`).toBe(1)

  return must(found[0], `the rule ${selector}`).style
}

/**
 * THE LINES A RACE IS DRAWN IN (owner, 16.10.2026, PDL „Ispravke sa ekrana 16.10.2026": „sve ovo za
 * novu trku je užasno. U prvom redu mora da se vidi Trka, Datum, Vrsta, a onda u drugom redu...").
 *
 * <p>jsdom lays nothing out (ADL A18), so what is asked here is that the rules are written, that
 * they apply where they are meant to (below the wide query and inside it), and that nothing is left
 * in the sheet that scrolls a race sideways. Whether the page scrolls sideways at 360, 768 and 1280 is
 * a question for a browser and was measured in one; the numbers are in the pull request.
 *
 * <p>Read through the parser, as the rest of this file is, and not as text: a rule wrapped in
 * `@media print` stops applying on a screen and a text search still finds it.
 */
describe('the lines a race is drawn in', () => {
  const WIDE = '(min-width: 51.25em)'

  it('puts every field on a line of its own below the wide query, and thirds from it', () => {
    /* Mobile first (CLAUDE.md, UI standards): the plain rule is ONE column, which is what a telephone
       and a tablet get, and the thirds are written inside the same query the form above them uses
       (`forms/FormRenderer.css`, 51.25em, 820px). Written the other way round, thirds first and
       undone by a query, the two rules met at a width that a larger text size really reaches (WCAG
       2.2 SC 1.4.4). */
    expect(
      squashed(ruleFor('.race__row').getPropertyValue('grid-template-columns')),
      'a line of a race is not one column on a telephone',
    ).toBe('minmax(0, 1fr)')

    const inTheWide = rulesInMedia(css, WIDE, 'Entity.css').filter(
      (rule) => squashed(rule.selectorText) === '.race__row',
    )

    expect(inTheWide.length, 'the thirds are not one rule inside the wide query').toBe(1)
    expect(
      squashed(must(inTheWide[0], 'the thirds').style.getPropertyValue('grid-template-columns')),
      'a line of a race is not three equal columns from the wide query on',
    ).toBe('repeat(3, minmax(0, 1fr))')
  })

  it('lets a race be narrower than what is in it, which is what keeps the page from scrolling', () => {
    /* A `fieldset` carries `min-inline-size: min-content` from the browser and the lines inside are
       grids, so the widest single control sets a floor under the whole race (measured at 360, the
       same reason `.form__group` gives in `forms/FormRenderer.css`). Without the floor undone here a
       telephone scrolls sideways; `minmax(0, 1fr)` undoes it for a column and this undoes it for
       the box the columns are in. */
    expect(
      parseFloat(ruleFor('.race').getPropertyValue('min-inline-size')),
      'a race has a floor under it',
    ).toBe(0)
    expect(
      parseFloat(ruleFor('.race__row > .field').getPropertyValue('min-inline-size')),
      'a field of a race has a floor under it',
    ).toBe(0)
  })

  it('has nothing left in the sheet that scrolls a race sideways or lays it out as a table', () => {
    /* The races were a table in a box that scrolled sideways on every width below the widest
       (owner, 23.08.2026, chose that of three outcomes). It is the thing the owner took out, so it is
       asked by what the rules say and not by which rules there are: a new rule written about the
       races that scrolls them is as much the fault as the old one. */
    const about = unconditional().filter((rule) =>
      /entity-races|\.race\b|\.races\b|\.race__/.test(rule.selector),
    )

    expect(about.length, 'no rule is written about the races at all').toBeGreaterThan(3)

    for (const rule of about) {
      expect(
        [rule.style.getPropertyValue('overflow'), rule.style.getPropertyValue('overflow-x')],
        `${oneLine(rule.selector)} scrolls a race sideways`,
      ).toEqual(['', ''])
      expect(
        oneLine(rule.selector),
        `${oneLine(rule.selector)} still lays the races out as a table`,
      ).not.toMatch(/\.table|races__measure|races__kind|th:|td:/)
    }
  })

  it('says "1. trka" in the full colour of the text, and the way out of a race at its end', () => {
    expect(ruleFor('.race__legend').getPropertyValue('color'), 'the name of a race is muted').toBe(
      'var(--text)',
    )
    expect(ruleFor('.race__actions').getPropertyValue('justify-content')).toBe('flex-end')
  })
})
