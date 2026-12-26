import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ruleFor } from '../test/stylesheet'

/**
 * Arrangements that no rendered test can see, each found by an independent round and each
 * measured in Chrome rather than argued: the buttons of an event, the head of a
 * competitor, and the words an organiser writes under the name of an event. The table of races
 * they began with is gone since 25.12.2026 (owner, „Start i cilj"): the races are lanes, and what
 * the sheet says of them is in `event/eventPageStyle.test.ts`.
 *
 * jsdom lays nothing out and applies no stylesheet (ADL A18), so what is asked here is that the
 * rules are written and declare what they are meant to declare. Whether they win is a question
 * for a browser, and the numbers each comment carries are what was measured there.
 */
const profile = readFileSync(join(process.cwd(), 'src/pages/Profile.css'), 'utf-8')
const shared = readFileSync(join(process.cwd(), 'src/styles/table.css'), 'utf-8')

describe('what can be done with an event', () => {
  it('gives the four things that can be done with an event one size, in the box that holds them', () => {
    /* Owner, 16.10.2026: „Dodaj komentar dugme gore levo je bezrazložno veliko". Three of the four are
       `<button>`, which takes the browser's own font (Arial, 13,33px), and one is a link, which takes the
       page's (16px on a line of 24,8px): 37px and 46,8px. One font for the four, said once, in `rem` so
       that they grow with the text together. The box wears the class in `EventActions.tsx`, and
       `pages/event/eventActions.test.tsx` asks that all four are in it. */
    const row = ruleFor(profile, '.event__actions .button', 'Profile.css')

    expect(row.getPropertyValue('font-family')).toBe('inherit')
    expect(row.getPropertyValue('font-size')).toBe('0.85rem')
    expect(row.getPropertyValue('line-height')).toBe('1.2')
    /* Nothing here sets a height or a padding: a height is what two kinds of control would be made to
       agree on by being wrong in the same direction, and the padding is the shared button's. */
    expect(row.getPropertyValue('height')).toBe('')
    expect(row.getPropertyValue('padding')).toBe('')
  })
})

describe('the head of a competitor', () => {
  it('keeps the face beside the name until the text is twice its size', () => {
    /* Owner, 23.08.2026: „sa leve strane povelika okrugla slika". A flex line
       breaks on the hypothetical size of its items and not on what they could
       shrink to, so a basis of `auto` reads the whole line under the name and asks
       for more than a phone has: measured on the 313px a 360px phone really gives,
       the circle stood above the name at 100%, 125%, 150% and 200% alike.

       A basis of 8rem is the block's own smallest usable width rounded down to the
       scale: its `min-content` is 129,73px at a 16px root and 8rem is 128. A hair
       under, on purpose and at no cost, because `min-inline-size: 0` lets the block
       shrink past its basis anyway and the basis is read for whether the row breaks
       rather than for how narrow the block may get. Measured after: beside the name
       at 100%, 125% and 150%, and above it at 200%, where breaking is what keeps the
       page from scrolling sideways. */
    const identity = ruleFor(profile, '.profile__identity', 'Profile.css')

    expect(identity.getPropertyValue('flex-basis'), 'the row breaks on the length of the line')
      .toBe('8rem')
    expect(identity.getPropertyValue('flex-shrink')).toBe('1')
  })

  it('may break into two rows rather than push the page sideways', () => {
    /* The circle is sized in `rem`, so it grows with the reader's text: at 200% on
       a 360px screen it is 104px rather than 52px, and beside it the season's
       `select` has an intrinsic width of its own that `min-inline-size: 0` cannot
       talk down. Measured before: the page scrolled sideways by 44px, which is the
       one thing the portal never does (WCAG 2.2 SC 1.4.10). Measured after: 360px
       of content in 360px of screen at 100%, 150% and 200%. */
    expect(
      ruleFor(profile, '.profile__head--person', 'Profile.css').getPropertyValue('flex-wrap'),
    ).toBe('wrap')
  })
})

describe('what the organiser says the event is', () => {
  it('runs the full width of the column, and breaks a word that would not', () => {
    /* Two declarations and the absence of a third, which is the point of this
       case. A measure stood here for an afternoon on 27.08.2026 and came off: the
       owner asked on 12.08.2026 for prose to run the full width („Sve strane
       treba da koriste punu širinu strane za prikaz teksta"), and `StaticPage.css`
       and `Markdown.css` both obey it in as many words. A cap here would have made
       this the one paragraph on the portal that breaks early, and the comment
       justifying it claimed to match pages that measure nothing at all.

       The field takes 5000 characters and refuses nothing, so all 5000 may arrive as
       one word, which is the single input that pushes a page sideways. That is
       what `overflow-wrap` is for, and it is the half of this rule a browser
       round would catch late and a reader would catch first. */
    const said = ruleFor(profile, '.event__said', 'Profile.css')

    expect(said.getPropertyValue('overflow-wrap')).toBe('anywhere')
    expect(
      said.getPropertyValue('max-inline-size'),
      'the description is capped, and the portal caps no prose',
    ).toBe('')
    expect(
      said.getPropertyValue('max-width'),
      'the description is capped, and the portal caps no prose',
    ).toBe('')
  })
})

describe('the results table on a profile and on an event, headed in full', () => {
  it('lets the head of a pinned column break at its space, which the shared head does not', () => {
    /* Owner, 16.10.2026: the three figures are „Dužina (km)", „Uspon (m)" and „Spust (m)". The columns
       of this table are pinned to the widest VALUE (`tableWidths.test.ts`), and the shared head does
       not break (`white-space: nowrap`), so „USPON (M)" ran past the 48px a pinned column of 4rem leaves
       it and under the column beside it (`scrollWidth` over `clientWidth`, measured in Chrome 154 at 768
       and 1280). Broken at the space the unit goes under the name. The pinned widths are not touched. */
    /* Since 29.11.2026 (owner: „zaglavlje za uspon i spust se prelomilo u dva reda") the heads are one line
       wherever the five figures are drawn, and break only on a telephone, which draws three and says so in
       its own query. */
    expect(ruleFor(profile, '.profile__results .table th', 'Profile.css').getPropertyValue('white-space')).toBe(
      'nowrap',
    )
    expect(
      /@media \(max-width: 699\.98px\)[\s\S]*\.profile__results \.table th \{\s*white-space: normal;/.test(
        readFileSync(join(process.cwd(), 'src/pages/Profile.css'), 'utf-8'),
      ),
      'a telephone breaks the heads at their spaces',
    ).toBe(true)
    expect(
      ruleFor(shared, '.table th', 'table.css').getPropertyValue('white-space'),
      'the shared head no longer holds its words together, so this rule is a rule for nothing',
    ).toBe('nowrap')
  })
})
