import ts from 'typescript'
import { basename } from 'node:path'
import { seasonBeingRenewed } from './pricing'
import { sources, WHOLE_PORTAL } from '../test/sources'
import {
  boardsAreToppedUp,
  dayThePriceListIsReadOn,
  FIRST_SEASON,
  inYearlyWindow,
  nextSeasonOnOffer,
  referralMayBeSet,
  seasonRunning,
  seasonShown,
  transfersTakeEffect,
} from './season'
import { SLOW } from '../test/slow'

describe('the yearly window', () => {
  it('opens on the twenty-first of November and shuts with the year', () => {
    expect(inYearlyWindow('2027-10-15')).toBe(false)
    /* THE DAYS THAT CHANGED SIDES when the owner moved the window on 27.10.2026: from 15
       October to 10 November 2027 it used to be open and is shut. */
    expect(inYearlyWindow('2027-10-31')).toBe(false)
    expect(inYearlyWindow('2027-11-01')).toBe(false)
    /* AND THE DAYS THAT CHANGED SIDES ON 10.11.2026 (PDL, „Ciklus od 21. novembra"): from 11 to 20
       November 2027 the window used to be open and is shut. */
    expect(inYearlyWindow('2027-11-11')).toBe(false)
    expect(inYearlyWindow('2027-11-20')).toBe(false)
    expect(inYearlyWindow('2027-11-21')).toBe(true)
    expect(inYearlyWindow('2027-12-31')).toBe(true)
    expect(inYearlyWindow('2028-01-01')).toBe(false)
    expect(inYearlyWindow('2028-11-20')).toBe(false)
    expect(inYearlyWindow('2028-11-21')).toBe(true)
  })

  it('opens the first year, 2026, on the day of the first sale and in no other year', () => {
    /* Owner, 27.10.2026: „hocu da ove godine ljudi i dalje mogu da se prijavljuju i pre 11.11.
       po uslovima koji ce vaziti 11.11." The window of 2026 is open from 15 October, exactly as
       it has been, and the rule of every later year is the general one. */
    expect(inYearlyWindow('2026-09-30')).toBe(false)
    expect(inYearlyWindow('2026-10-14')).toBe(false)
    expect(inYearlyWindow('2026-10-15')).toBe(true)
    expect(inYearlyWindow('2026-11-01')).toBe(true)
    expect(inYearlyWindow('2026-11-10')).toBe(true)
    expect(inYearlyWindow('2026-11-11')).toBe(true)
    /* Owner, 10.11.2026: „Ove godine ostaje otvoreno kako je sada." */
    expect(inYearlyWindow('2026-11-20')).toBe(true)
    expect(inYearlyWindow('2026-12-31')).toBe(true)
    expect(inYearlyWindow('2027-01-01')).toBe(false)
  })

  it('reads the price list on the day the cycle opens during the first sale, and on its own day otherwise', () => {
    expect(dayThePriceListIsReadOn('2026-10-14')).toBe('10-14')
    expect(dayThePriceListIsReadOn('2026-10-15')).toBe('11-21')
    expect(dayThePriceListIsReadOn('2026-11-10')).toBe('11-21')
    expect(dayThePriceListIsReadOn('2026-11-11')).toBe('11-21')
    /* The eve of 21 November 2026 is still read as the day the cycle opens (owner, 10.11.2026). */
    expect(dayThePriceListIsReadOn('2026-11-20')).toBe('11-21')
    expect(dayThePriceListIsReadOn('2026-11-21')).toBe('11-21')
    expect(dayThePriceListIsReadOn('2026-11-25')).toBe('11-25')
    expect(dayThePriceListIsReadOn('2027-10-20')).toBe('10-20')
    expect(dayThePriceListIsReadOn('2027-11-20')).toBe('11-20')
  })

  /**
   * The year the league starts is written once, and every other name for it reads that one.
   *
   * **Two guards, because the fault has two shapes and neither sees the other.** A second name
   * holding the same number is harmless until somebody moves the first, and then half the portal
   * follows and half does not, silently, because the number was right in both places up to that
   * moment (review, 06.09.2026). And a body copied instead of called drifts the same way.
   *
   * **What it asks, exactly:** does any module the portal is written in — `.ts` and `.tsx`, which
   * is what `sources()` opens — write `FIRST_SEASON`'s own number as a number, anywhere but where
   * it is declared. Not „a year", and not „four digits in the two
   * thousands": those catch an interval in milliseconds and a price in dinars, and a guard that
   * fires on a change that is not a fault costs somebody a round for nothing (review,
   * 06.09.2026). It is the one number this rule is about, and nothing else.
   *
   * **Where it stops, said rather than guessed at, and measured on 06.09.2026.** A year written
   * inside a sentence is a string and no parser can tell it from prose, so this cannot see one.
   * Three were found this way and all three are gone — the greeting, the sentence a member freed
   * of the fee reads, and the label on the beginner category — each held by a case rather than by
   * this sweep. **How many remain is not something this can answer**, and saying „that was the
   * last" has been wrong twice; what closes the class is that every sentence with a value in it
   * is frozen in `i18n/valueInSentence.test.ts`, where a year arriving as a value has to be
   * written down by somebody. Nor does it open `.json`: the form definitions carry
   * `"max": 2027` twice, which is a live boundary of its own and is written down as such rather
   * than folded in here.
   */
  it('writes the year of the first season in exactly one place', () => {
    /* **Asked of the parser, not of the text.** A line that holds a year may be prose: a review
       written down in a comment, a date inside a sentence, a slug. Only the language can say
       which four digits are a number the portal computes with, and it is the one thing here
       that cannot be wrong about its own syntax. */
    const walked: string[] = []

    const written = sources().flatMap((one) => {
      const file = ts.createSourceFile(one.path, one.code, ts.ScriptTarget.Latest, true)
      const found: string[] = []

      const walk = (node: ts.Node): void => {
        if (ts.isNumericLiteral(node) && node.text === String(FIRST_SEASON)) {
          const [first] = node.parent.getText().split(/\r?\n/)

          found.push(`${basename(one.path)}: ${first?.trim() ?? ''}`)
        }

        ts.forEachChild(node, walk)
      }

      walk(file)
      /* Counted after the file has been read and not before: pushed at the head of the body, a
         filter written one line below it leaves the floor counting what was offered while the
         sweep reads nothing (review, 06.09.2026). This says what was parsed. */
      walked.push(one.path)

      return found
    })

    /* **Counted inside the walk, not beside it.** Written against `sources()` before the chain,
       the floor and the sweep are held together by nothing but the order of two lines: a filter
       slipped between them narrows what is read while the floor goes on counting what was
       offered, and the sweep can lose every screen in the portal without a word (review,
       06.09.2026). This counts what was actually opened. */
    expect(walked.length, 'the portal is still here').toBeGreaterThan(WHOLE_PORTAL)
    /* Built from the same constant the search is built from, so moving the year is not itself
       reported as „written in more than one place" (review, 06.09.2026). */
    expect(written).toEqual([`season.ts: FIRST_SEASON = ${FIRST_SEASON}`])
  }, SLOW)

  /* And the two names that answer „which season are we heading into" answer the same on every
     day that matters. Written as agreement rather than as a rule about the text, because what
     hurts is not a second copy but a second copy that says something else. */
  it('answers the same whether it is asked as a renewal or as a transfer', () => {
    for (const day of ['2026-09-30', '2026-10-01', '2026-12-31', '2027-01-01', '2025-11-15']) {
      expect(seasonBeingRenewed(day)).toBe(transfersTakeEffect(day))
    }
  })

  /* **The season a transfer lands in, on both sides of the window and on both sides of New
     Year.** It shared a body with „what is being sold" until 06.09.2026, and outside the window
     that body answered with the season that is **running**: a proposal decided on 5 January put
     its founder into a squad in the middle of a season. The two look alike and are not, so this
     asks on the days where they used to disagree. */
  it('lands a transfer at the start of a season, never inside one', () => {
    expect(transfersTakeEffect('2026-09-30')).toBe(2027)
    expect(transfersTakeEffect('2026-10-01')).toBe(2027)
    expect(transfersTakeEffect('2026-12-31')).toBe(2027)
    expect(transfersTakeEffect('2027-01-01')).toBe(2028)
    /* And never a season the league does not have: the clock can be put back, and
       „the next year" before the first season is a year nothing was run in. */
    expect(transfersTakeEffect('2025-11-15')).toBe(2027)
  })

  it('shuts the referral amount on the day the window opens, and not before', () => {
    /* Owner, 16.08.2026: „administrator podešava do 1.10. u 00 po CET za
       predstojeću godinu." The deadline and the opening of the window are one
       instant read two ways, which is why this is the negation of the window and
       not a second date to keep right.
     *
       Written here because the rule had no test of its own: the screen that
       obeys it was measured on 30 September and on 1 November, so the boundary,
       itself, the one day the sentence is about, was never touched. And because
       the negation is what makes 1 January true again, which is a fact about the
       running season the screen has to admit to (pages/admin/AdminPricing.tsx). */
    expect(referralMayBeSet('2026-09-30')).toBe(true)
    /* The days the period GAINED: this is the complement of the window, so a
       window that opens later leaves more room, not less. */
    expect(referralMayBeSet('2026-10-01')).toBe(true)
    expect(referralMayBeSet('2026-10-14')).toBe(true)
    expect(referralMayBeSet('2026-10-15')).toBe(false)
    expect(referralMayBeSet('2026-12-31')).toBe(false)
    expect(referralMayBeSet('2027-01-01')).toBe(true)
    expect(referralMayBeSet('2027-10-15')).toBe(true)
    expect(referralMayBeSet('2027-11-11')).toBe(true)
    expect(referralMayBeSet('2027-11-20')).toBe(true)
    expect(referralMayBeSet('2027-11-21')).toBe(false)
  })

  it('has no season running until the first one begins', () => {
    /* The one boundary this function exists for, and it had no test: the screen
       that reads it was measured in 2026 and in 2028, so the day the league's first
       season begins was never touched. A review made the comparison `<=` and the
       whole suite stayed green, which means that for the whole of 2027 the price
       list would silently drop the sentence „Sezona 2027 je u toku" and an
       administrator would set an amount in July 2027 without being told that the
       same save moves the amount standing for the season they are in.
     *
       The hour is not read, here or anywhere in this file. On 1 January until 16:00
       the portal has two seasons over one another (PDL P9 and P14: a result goes to
       the season that has closed, the widget already counts the new one), and this
       answers with the new one from midnight. Written down rather than pretended
       away, as with the hour in `referralMayBeSet` above. */
    expect(seasonRunning('2026-09-30')).toBeNull()
    expect(seasonRunning('2026-12-31')).toBeNull()
    expect(seasonRunning('2027-01-01')).toBe(2027)
    expect(seasonRunning('2027-12-31')).toBe(2027)
    expect(seasonRunning('2028-06-01')).toBe(2028)
  })

  it('shows the first season on every day before it, and the running one after', () => {
    /* Owner, 16.10.2026: „Prva sezona je 2027", and a seasonal view shows that
       season, empty, rather than an earlier one. The two days before it are
       2026 and the year the history starts, so a floor that reads „last year"
       or „the year before the first" cannot pass. */
    expect(seasonShown('2010-03-01')).toBe(2027)
    expect(seasonShown('2026-10-16')).toBe(2027)
    expect(seasonShown('2026-12-31')).toBe(2027)
    expect(seasonShown('2027-01-01')).toBe(2027)
    expect(seasonShown('2028-02-01')).toBe(2028)
  })
})

describe('the boards of the front page', () => {
  it('are topped up with members who have not scored until the last day of 2026, and from 1 January 2027 never', () => {
    /* Owner, 17.10.2026: „Top 10 na naslovnoj se od 1.1.2027 popunjava samo članovima sa
       bodovima. Do 1.1.2027 važi odluka P24." The two days either side of the boundary, so a
       boundary one day early or one day late cannot pass, and a day far on either side so a rule
       that is not about the boundary at all cannot either. */
    expect(boardsAreToppedUp('2010-03-01')).toBe(true)
    expect(boardsAreToppedUp('2026-12-30')).toBe(true)
    expect(boardsAreToppedUp('2026-12-31')).toBe(true)
    expect(boardsAreToppedUp('2027-01-01')).toBe(false)
    expect(boardsAreToppedUp('2027-01-02')).toBe(false)
    expect(boardsAreToppedUp('2028-06-01')).toBe(false)
  })
})

describe('the table of the season that has not begun', () => {
  it('is offered from the day the window opens to the last day of the year, and from no other', () => {
    /* PDL, owner, 18.10.2026: „2028 ce tek od [11.11] moci da se izabere". The days either side of both
       ends, so a window one day early or one day late cannot pass. */
    expect(nextSeasonOnOffer('2027-03-01')).toBeNull()
    expect(nextSeasonOnOffer('2027-11-11')).toBeNull()
    expect(nextSeasonOnOffer('2027-11-20')).toBeNull()
    expect(nextSeasonOnOffer('2027-11-21')).toBe(2028)
    expect(nextSeasonOnOffer('2027-12-31')).toBe(2028)
    expect(nextSeasonOnOffer('2028-01-01')).toBeNull()
    expect(nextSeasonOnOffer('2028-11-21')).toBe(2029)
  })

  it('is nothing at all in 2026, whatever the day, because the season shown is already the next one', () => {
    /* In 2026 the season shown is 2027 and the season a transfer lands in is 2027 as well, so there is no
       second season to offer. `2026-10-15` is the first day of the first sale, on which the window is open. */
    expect(nextSeasonOnOffer('2026-06-01')).toBeNull()
    expect(nextSeasonOnOffer('2026-10-15')).toBeNull()
    expect(nextSeasonOnOffer('2026-11-10')).toBeNull()
    expect(nextSeasonOnOffer('2026-11-11')).toBeNull()
    expect(nextSeasonOnOffer('2026-11-21')).toBeNull()
    expect(nextSeasonOnOffer('2026-12-31')).toBeNull()
  })

  it('is always later than the season shown when it is anything', () => {
    for (const day of ['2027-11-21', '2028-12-01', '2031-11-30']) {
      expect(nextSeasonOnOffer(day)).toBe(seasonShown(day) + 1)
    }
  })
})
