import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { first, must } from '../test/at'
import { PLATE_CLASSES } from '../test/plate'
import {
  everyRule,
  ruleFor,
  ruleInContainer,
  ruleInMedia,
  sheetsOf,
  unconditionalRules,
  unremarked,
} from '../test/stylesheet'
import { SLOW } from '../test/slow'

/**
 * The things the owner asked for on 07.09.2026 that live only in a stylesheet.
 *
 * **Why they need a guard at all.** Each is a decision, each is a line or two of CSS, and each was
 * measured by a review to be undoable with the whole gate staying green: `border-collapse` put back
 * to `collapse`, the two-column query put back on the list of competitions, the name put back in
 * capitals, the circle taken away at every width. jsdom applies no stylesheet, so nothing that
 * draws a screen can see any of them (ADL A33, `styles/tableScroll.test.ts` and
 * `styles/outsideHost.test.ts` exist for the same reason).
 *
 * **This file has been rewritten twice by review, and both times for the same cause** (07.09.2026).
 * Five rounds went on filters: „is this property said anywhere else", asked by naming the selectors,
 * the properties and the sheets to look at. Each round found one more name off the list, because a
 * reading that has to enumerate has no floor. The filters were then replaced by a golden text, and
 * the very next round showed the golden text had the same disease one level up: **its scope** was
 * chosen by searching sheets for the word `plate`, and two of the owner's five sentences are about
 * the **circle**, which is called `portrait` and is defined in a shared sheet that the plate's own
 * sheet imports on its first line. `.rankings__table .portrait { display: none }` took the circle
 * off the main standing at every width with the whole gate green.
 *
 * So nothing here chooses its own scope by pattern any more. Three questions, each handed to
 * something that already answers it:
 *
 * - **Which sheets dress the plate:** the import graph (`sheetsOf`), not a search for a word. It
 *   follows `@import`, so the shared sheet of the circle is in whether or not anyone remembers it.
 * - **Which classes the plate wears:** the DOM (`PLATE_CLASSES`, floored in
 *   `components/namePlate.test.tsx` by rendering a plate and reading `classList`). The outer
 *   element writes its two classes through a template, so no reading of the source has them.
 * - **What those sheets say:** the whole of their text, compared. Not „is this property written
 *   somewhere else", which cannot be asked completely, but „is this sheet the text a browser was
 *   measured against", which cannot be asked incompletely.
 *
 * The named cases below still say **what each decision is**, by reading the one rule that carries
 * it; that is the readable half, and each falls when its rule is deleted or changed. The golden
 * text and the sweep are the floor under them.
 *
 * **What is outside all of it, written rather than left for a review to find:**
 *
 * - **The cascade between sheets.** A rule elsewhere of higher specificity, or later in the bundle,
 *   overriding one of these. jsdom computes no cascade (ADL A33) and the portal has been bitten by
 *   exactly that (`pages/league/League.css` records it twice). Measured in a real browser instead:
 *   at 360 with the grid scrolled 260px sideways the horizontal rules of the scrolling half no
 *   longer cross „Član" and „Bodovi"; the list of competitions is one box of 328px; the main
 *   standing draws no circle and its rows are 75px again, while the top boards on the same width
 *   still draw all thirty of theirs, and at 1280 the circle is back on both.
 * - **What an existing rule of another widget says.** The sweep sees that
 *   `components/ColumnChart.css` writes `.portrait` nine times and fails when that becomes ten; it
 *   does not read what those nine say. They dress the circles of a chart, which draws no plate. A
 *   sheet is only in that list because it names one of these classes at all.
 * - **A sheet reaching the plate without naming a class**, through `[class~="portrait"]` or such.
 *   Nothing on the portal is written that way.
 */
const SRC = join(process.cwd(), 'src')
const LEAGUE = join(SRC, 'pages/league/League.css')
const LEAGUES = join(SRC, 'pages/Leagues.css')
const PLATE = join(SRC, 'components/NamePlate.css')
const RANKINGS = join(SRC, 'pages/Rankings.css')

/**
 * Every property a stylesheet can lay a track of columns with.
 *
 * A list, and one that can be complete: it is the CSS property set and not anything this portal
 * happens to write today. Four names cover both ways of asking for more than one column, the grid
 * (`grid-template-columns`, and the two shorthands that contain it) and the multi-column layout
 * (`column-count`, and the shorthand that contains it).
 */
const COLUMNS = ['grid-template-columns', 'grid-template', 'grid:', 'column-count', 'columns:']

/**
 * The whole of what dresses a name beside a circle, as it stood when a browser was measured
 * against it on 07.09.2026.
 *
 * **Both sheets, because the component brings both:** its own, and the shared one that makes the
 * circle a circle, which its first line imports. The second was missing from the first draft of
 * this text and a review took the circle away from every screen by changing one word in it, with
 * the whole gate green.
 *
 * Comments are blanked and empty lines dropped, so prose does not churn this and what is compared
 * is the CSS that acts. Kept here rather than in a `.snap` file on purpose: this repo checks out
 * with CRLF on one machine and LF on another, and a golden text nobody can regenerate with a flag
 * is a golden text nobody regenerates without reading it.
 *
 * **Seven of the owner's sentences are in here**, so the moment this fails is the moment to say
 * whether the edit keeps them: no capitals and no weight on a name (07.09.2026, and 13.08.2026 for
 * the weight); the circle beside the words rather than above them; two lines in the standing of a
 * competition and one in the tables; a pair as two circles above one another with a name beside
 * each; the circle smaller where the frozen column is capped; the circle round, in white on
 * one blue for every member (PDL P13, and `styles/circle.test.ts` says the same in words; the
 * colour per member number is abolished, PDL P28, 31.07.2026); and the
 * whole plate on the middle of its row rather than above it (28.09.2026, „Ceo taj boks treba
 * spustiti dodatno par piksela"), which is the `vertical-align` and is held in words by
 * `styles/plateInTheRow.test.ts`. **And one rule that follows from a decision and not from a
 * sentence** (02.10.2026): the circle that is a link of its own is not underlined, because the
 * initials stand inside it (`a.plate__faces`, `NamePlate`'s `faceTo`).
 */
const PLATE_SHEETS = `=== components/NamePlate.css ===
@import './Portrait.css';
.plate {
  display: inline-flex;
  vertical-align: middle;
  align-items: center;
  gap: var(--space-10);
  text-align: start;
  text-transform: none;
  letter-spacing: normal;
  font-weight: 400;
}
.plate .portrait {
  inline-size: 2.1rem;
  block-size: 2.1rem;
  font-size: 0.68rem;
}
a.plate__faces {
  text-decoration: none;
}
.plate__words {
  min-inline-size: 0;
}
.plate__given,
.plate__family {
  display: block;
  line-height: 1.2;
}
.plate--pair .plate__faces {
  display: grid;
  gap: var(--space-4);
}
.plate--pair .plate__words {
  display: grid;
  gap: var(--space-4);
}
@media (max-width: 699.98px) {
  .plate {
    gap: var(--space-6);
  }
  .plate .portrait {
    inline-size: 1.7rem;
    block-size: 1.7rem;
    font-size: 0.55rem;
  }
}

=== components/Portrait.css ===
.face-circle {
  border-radius: 50%;
  place-items: center;
  flex: none;
  overflow: hidden;
  background: hsl(214 45% 32%);
  color: var(--white);
  font-weight: 700;
  letter-spacing: 0.02em;
}
.portrait {
  display: grid;
  inline-size: 2.9rem;
  block-size: 2.9rem;
  font-size: 0.85rem;
}
.portrait--empty {
  background: transparent;
  border: 1px dashed var(--control-border);
}`

/**
 * Which sheets outside the plate's own name one of its classes, and how many times.
 *
 * Five of them dress the circle of another widget, which draws no plate: the chart on the top
 * boards, the ten faces on the front page, the head of a profile, the card of a competitor and
 * the header of a signed in member. The next is the owner's
 * own decision of 07.09.2026, „Krug se ne crta ispod 700px" (made „tek od 745px" on 02.10.2026 and
 * asked of the table's own box and not of the window after PR 461, in the case that reads it),
 * written against the main standing by name, and it is read as a rule two cases below. The last is
 * the sheet that DEFINES a class the
 * plate wears rather than one reaching in to redress it, and its entry says so.
 *
 * **Three entries arrived on 27.09.2026 and each is explained where it stands.** Two of them are
 * the whole of why this list matters: the card of a competitor and the header of a member had
 * their own circles, wearing their own class names, so no sweep for a class could see them - and
 * one of the two was a place the owner had named by name.
 *
 * A tenth mention in the chart fails this and is answered in one line. A **new** rule anywhere in
 * the portal aiming at a plate's class fails it too, and that is the thing this is for: that is
 * how the circle was taken off the main standing at every width with the gate green.
 */
const REACHED_FROM = [
  /* THE HEADER OF A SIGNED IN MEMBER, since 27.09.2026, and it is two mentions because the
     hover is a second selector. It drew a 1,7rem disc of its own called `account__monogram`
     until then, which is why the picture the owner approved on QA never arrived there
     although he had named that very place: „gornjem desnom zaglavlju ulogovanog korisnika"
     (PDL P28f). An account that is NOT a member keeps its own mark and is not here.
     `components/oneFace.test.ts` is what holds the move, by the import graph. The third is the
     header of a telephone (16.11.2026), where the circle is the last cell of the row of symbols and
     is kept to the width of its cell, so that with the text at 200% it does not grow past it. */
  'app/Shell.css: portrait x3',
  'components/ColumnChart.css: portrait x9',
  /* AND THE ONE ENTRY HERE THAT IS NOT A WIDGET DRESSING A CIRCLE: `Crop.css` DEFINES
     `crop-fitted`, which joined `PLATE_CLASSES` on 27.09.2026 because the plate's circle now
     has a second form, a photograph, and that form wears it (`components/Portrait.tsx`).
     Two mentions, the box and the picture inside it.

     It is listed rather than pulled into the plate's own sheets, and the reason is that what
     those two rules SAY is already held twice: `styles/circle.test.ts` asks the browser's own
     parser for `object-fit: cover` on the picture and `overflow: hidden` on the box, and
     `components/cropStyle.test.ts` holds the rest of that sheet. A third home for the same
     text would be the very thing this file's own note warns about. */
  'components/Crop.css: crop-fitted x2',
  /* THE CARD OF A COMPETITOR, since 27.09.2026 and for the same reason as the header: it drew
     a 7,5rem disc of its own called `card__face`, with its own copy of the six declarations
     `.face-circle` was extracted to hold. One mention, the size and the ring. */
  'pages/Competitors.css: portrait x1',
  /* THE PAGE OF AN EVENT, since 26.12.2026: one size, the gold ring of the reader's own, and the same two rings on the line of
     the finish and in the box of an only run; four more draw the reader's ring inside of his circle in the two lists of a box,
     so that it stands on the line of the heading and over his photograph. */
  'pages/event/AfterRace.css: portrait x9',
  /* THE TOP TEN OF THE FRONT PAGE, six mentions since 20.11.2026 (it was two): the size of a circle on the
     podium, the larger size of the first, the ring of gold that goes round the first only when the place
     was won, the hover, the small circle of the list from the fourth place, and the empty one of the list
     in a narrow board. All six are SIZE or RING, none of them hides or moves the circle. */
  /* THE PAGE OF AN EVENT, since 26.12.2026: one size for a face wherever it stands on the page, the gold of the reader's
     own, the ring over a lane, the circle that is dragged with its ring under focus, and the smaller pale one of who ran it
     before. SIZE, COLOUR and RING. */
  'pages/event/EventPage.css: portrait x6',
  'pages/Home.css: portrait x6',
  /* Three since 26.12.2026: the size of the face in the head of a profile stands in a rule it shares with the logo
     of a team, and its type in a rule of its own. */
  'pages/Profile.css: portrait x3',
  'pages/Rankings.css: plate__faces x1',
]

/** A sheet with its prose and its empty lines gone: what is left is what acts. `trimEnd` also takes
 *  the carriage return this repo checks out with on Windows, so the text is the same on either. */
function acting(css: string): string {
  return unremarked(css)
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line !== '')
    .join('\n')
}

/** Every stylesheet the portal has, found rather than listed. */
function everySheet(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      return everySheet(join(dir, entry.name))
    }

    return entry.name.endsWith('.css') ? [join(dir, entry.name)] : []
  })
}

/** Where a file sits under `src`, written the same way on either platform. */
function named(path: string): string {
  return relative(SRC, path).split(sep).join('/')
}

/** The sheets the plate brings, asked of the import graph and not of a search. */
function brought(): string[] {
  const screen = join(SRC, 'components/NamePlate.tsx')

  return [...sheetsOf(screen, readFileSync(screen, 'utf-8'))].map(named).sort()
}

/** How often one sheet names a class of the plate's, counted as a whole class and not as a prefix,
 *  so `.portrait--empty` is not a mention of `.portrait`. */
function mentions(css: string): string[] {
  return PLATE_CLASSES.flatMap((one) => {
    const found = css.match(new RegExp(`\\.${one}(?![\\w-])`, 'g'))

    return found ? [`${one} x${found.length}`] : []
  })
}

describe('the grid of a competition', () => {
  it('lets each cell paint its own edge, so the frozen columns are opaque', () => {
    /* Owner, 07.09.2026: „a ne … da se ostatak podvlači ispod Člana i Bodova."
     *
     * With `collapse`, which is what every other table on the portal uses and what this one
     * inherited, the table paints the collapsed grid itself, in its own layer, and that layer does
     * not move with a sticky cell. Every horizontal rule of the scrolling half was therefore drawn
     * straight through the two columns that are supposed to be over them.
     *
     * Read through the browser's own parser rather than off the text, because the question is
     * whether the rule applies and not whether it is written down: wrapped in `@media print` it is
     * still there to be found and no longer draws anything on a screen. */
    const rule = ruleFor(readFileSync(LEAGUE, 'utf-8'), '.table.league__grid', 'League.css')

    expect(rule.getPropertyValue('border-collapse')).toBe('separate')
    /* Nought, or `separate` puts a gutter between every pair of cells and the table stops looking
       like one table. */
    expect(rule.getPropertyValue('border-spacing')).toBe('0px')
  })
})

describe('the name of a competitor beside their circle', () => {
  /* Owner, 07.09.2026: „Imena i prezimena ne treba da budu sva velikim slovima, nego kružni logo
   * sa slikom ili inicijalima, i pored u dva reda Ime i Prezime."
   *
   * The capitals are not written by the standing; they come from `.table th`, which dresses every
   * heading on the portal, and the name of a competitor in the standing of a competition is a `th`
   * so that a screen reader can say whose row a number belongs to. Undone on the plate rather than
   * on that one cell, so the sixth screen that draws a name is right without being told.
   *
   * jsdom applies no stylesheet, so nothing that draws a screen can see any of this (ADL A33). It
   * was measured in a browser at 360, at 1280 and at 200 per cent text; what the cases below hold
   * is that each rule is in the sheet and says what it was measured saying, and what the golden
   * text holds is that the sheets say nothing else. */
  it('is written the way a name is written, and not the way a column heading is', () => {
    const rule = ruleFor(readFileSync(PLATE, 'utf-8'), '.plate', 'NamePlate.css')

    expect(rule.getPropertyValue('text-transform')).toBe('none')
    expect(rule.getPropertyValue('letter-spacing')).toBe('normal')
    expect(rule.getPropertyValue('font-weight')).toBe('400')
    /* And it reads from the left, in a cell the shared table rule would align right. */
    expect(rule.getPropertyValue('text-align')).toBe('start')
  })

  it('lays the two halves one under the other where a screen writes them', () => {
    /* The breaking is the sheet's, and four screens write the two halves
       (`components/NamePlate.tsx`, `OverTwoLines`): the standing of a competition, „Najviše
       kilometara", „Najduže na stazi", and each half of a pair. Both halves are named in one rule,
       because a
       rule that laid out one of them would leave the other on the line it was on; the selector is
       spelt the way the browser's own parser gives it back. */
    const laid = unconditionalRules(readFileSync(PLATE, 'utf-8'), 'NamePlate.css').filter(
      (rule) =>
        rule.selectorText.includes('.plate__given') &&
        rule.selectorText.includes('.plate__family'),
    )

    expect(laid.length, 'the two halves are not laid out together').toBe(1)
    expect(must(first(laid), 'the rule').style.getPropertyValue('display')).toBe('block')
  })

  it('lays the words beside the circle in a line, and only a pair in rows', () => {
    /* **Measured by a review on 07.09.2026, and it was a high finding.** `.plate__words` was a
       grid, and a grid makes every child its own row. Two of the six screens handed over three
       children then – the given name, the surname, and the initial a narrow card swapped in – so
       „Strahinja" and „Vukićević" stood one under the other on „Najviše kilometara" and „Najduže
       na stazi" at every width, which was the opposite of what the owner had asked for that
       morning. (Those two boards write the name over two lines from 07.09.2026, on his word, and
       the initial is gone; the fault this rule prevents is now the pair, whose four lines would
       become eight.)

       Nothing drawn could see it: the fault is a height, and jsdom lays nothing out (ADL A33).
       Measured in a browser afterwards: at 1280 not one of the thirty names on those boards is on
       two lines. */
    /* **What puts the words beside the circle is the plate itself**, and that was the half this
       case was missing (review, 07.09.2026): with `display: inline-flex` gone from `.plate`, the
       circle stands **above** the name on all six screens and the name takes the whole column,
       and nothing said a word. Measured in a browser at 1280: the circle at `top 148,8 left 8` and
       the name at `top 146,4 left 51,6` becomes the circle at `top 204,4` and the name at
       `top 238 left 8`, 200px wide. */
    expect(
      ruleFor(readFileSync(PLATE, 'utf-8'), '.plate', 'NamePlate.css').getPropertyValue('display'),
      'the circle and the name no longer stand side by side',
    ).toBe('inline-flex')

    const words = unconditionalRules(readFileSync(PLATE, 'utf-8'), 'NamePlate.css').filter(
      (rule) => rule.selectorText === '.plate__words',
    )

    expect(words.length, 'the words beside the circle have no rule at all').toBe(1)
    expect(
      must(first(words), 'the rule').style.getPropertyValue('display'),
      'the words beside the circle are laid out in rows again',
    ).toBe('')

    /* And a pair is the one thing that is: two circles above one another, and a name beside each
       (owner, 07.09.2026). */
    const pair = unconditionalRules(readFileSync(PLATE, 'utf-8'), 'NamePlate.css').filter(
      (rule) => rule.selectorText === '.plate--pair .plate__words',
    )

    expect(pair.length, 'a pair lays its two names nowhere').toBe(1)
    expect(must(first(pair), 'the rule').style.getPropertyValue('display')).toBe('grid')
  })

  it('gives the circle up on a telephone, so the name keeps its letters', () => {
    /* In the standing of a competition the first column is frozen and capped at 7,5rem
       (`pages/league/League.css`), and the circle stands inside that cap. Measured in a browser at
       360 with the circle at its full size: the given name fitted and every long surname was cut,
       „Milovanović" and „Stanojlović" both ending in an ellipsis. At 1,7rem none of the six is
       cut. Nine pixels of circle are worth about a letter and a half of surname, and the circle
       says nothing the name does not.

       The width is the one the whole portal narrows its tables at, and it is written in pixels for
       the reason `styles/scale.test.ts` records beside it: it has to fire at the same window width
       as the cap it stands inside. */
    const rule = ruleInMedia(
      readFileSync(PLATE, 'utf-8'),
      '(max-width: 699.98px)',
      '.plate .portrait',
      'NamePlate.css',
    )

    expect(rule.getPropertyValue('inline-size')).toBe('1.7rem')
    expect(rule.getPropertyValue('block-size')).toBe('1.7rem')
  })

  it('is not drawn at all in the main standing where the table has no room for the names, which the owner chose', () => {
    /* **The owner's answer, with the measurement in front of him** (07.09.2026): „Krug se ne crta
       ispod 700px." The circle takes about thirty four pixels of a column that is 167 wide at 360,
       and a long name then wraps of its own accord: nine of seventeen names ran to two lines where
       one did before, and the row grew from 75 to 100 pixels. This screen is one of the four he
       expects to be easiest on a telephone (PDL P24), so the circle is the half that gives way.
     *
       **Raised from 700 to 745px on 02.10.2026** (`PDL.md`, „Odluke iz ciscenja nalaza", stavka
       260), so that the circle does not stand beside a name on two lines. Measured in a browser over
       `/sr/tabela?sezona=2019`, seventeen rows, with the circle drawn and nine columns: names on two
       lines were 9 at 700px, 3 at 720, 1 at 744 and none at 745, 768 or 1280 of a window with no
       scrollbar. Only the circle moved. The nine columns go on dropping to four at 700 with every
       other table on the portal (`styles/table.css`), which `pages/Rankings.css` says in its own
       words, and which `pages/rankingsLayout.test.tsx` holds against every rule of the portal.
     *
       **And asked of the table's box and not of the window after PR 461** (review, 02.10.2026): the
       edge is 727px of table, a window of 759px with no scrollbar and one of 774px with a scrollbar
       of 15, and it is the narrowest table in which every name of every season is on one line
       (`pages/Rankings.css` has the seasons and the boundary). This case reads the rule where it is
       written; that the box it
       asks is a real one, that it is the only rule that takes a circle away and where the edge falls
       are asked of the rendered tree in `pages/rankingsLayout.test.tsx`.
     *
       **The answer has two halves and both are asked, but not both here.** „Below the width, and
       above it drawn" is this rule. „**And only in the main standing**" is undone from two other sides,
       and each has its own floor: written into the plate's own sheets it changes the golden text,
       and written into any other sheet in the portal it changes the sweep two cases below. Both
       were measured undoing it with the gate green.
     *
       Measured in a browser after the change: at 360 the main standing draws no circle, one of
       seventeen names is on two lines as before, and the row is 75 pixels again; the top boards on
       the same width still draw all thirty of theirs; at 1280 the circle is back. */
    expect(
      ruleInContainer(
        readFileSync(RANKINGS, 'utf-8'),
        'standing (max-width: 726.98px)',
        '.rankings__table .plate__faces',
        'Rankings.css',
      ).getPropertyValue('display'),
    ).toBe('none')
  })

  it('is dressed by the sheets its own component brings, and by the text measured in a browser', () => {
    /* **The floor under every case above.** The cases say what each decision is; this says the
       sheets are the text those measurements were taken from. Two questions, both handed to
       something that answers them rather than to a pattern: which sheets, to the import graph;
       what they say, to the whole of their text.

       `sheetsOf` follows `@import`, so the shared sheet of the circle is in here whether or not
       anybody remembers that the circle is not called `plate`. A review took it away from all six
       screens by changing `display: grid` to `display: none` in it, and the first draft of this
       case, scoped by searching sheets for the word `plate`, stayed green.

       When this fails, the diff is the answer: read the change against the six sentences listed
       beside `PLATE_SHEETS` and, if it keeps them, write the new text there. */
    const found = brought().map((one) => `=== ${one} ===\n${acting(readFileSync(join(SRC, one), 'utf-8'))}`)

    expect(found.join('\n\n')).toBe(PLATE_SHEETS)
  })

  it('is reached into from these sheets and no others', () => {
    /* Every stylesheet of the portal except the two above, asked which of the plate's classes it
       names and how often. Found rather than listed on both sides: the sheets from the file
       system, the classes from the DOM (`test/plate.ts`, floored in
       `components/namePlate.test.tsx`).

       This is the half a golden text cannot hold, because a sheet that reaches in is not one of
       the plate's own. It is also the half that was missing when a review wrote
       `.rankings__table .portrait { display: none }` into `pages/Rankings.css`: the main standing
       drew no circle at any width, and the whole gate stayed green. */
    const own = new Set(brought())

    const found = everySheet(SRC)
      .filter((path) => !own.has(named(path)))
      .flatMap((path) => {
        const said = mentions(acting(readFileSync(path, 'utf-8')))

        return said.length > 0 ? [`${named(path)}: ${said.join(', ')}`] : []
      })
      .sort((one, two) => one.localeCompare(two))

    expect(found, 'a sheet outside the plate has begun to dress it').toEqual(REACHED_FROM)
  }, SLOW)

  it('reaches the sheet that makes the circle a circle', () => {
    /* `NamePlate` draws `.portrait` and does not define it: the circle is one decision in one
       place (ADL A7, `components/Portrait.css`). A class whose sheet nobody asks for is a class
       the bundle may leave out, and the portal has been bitten by exactly that. This is also what
       the two cases above stand on: drop the import and the plate is dressed by one sheet, which
       is a different golden text and a different sweep. */
    const screen = join(SRC, 'components/NamePlate.tsx')
    const sheets = sheetsOf(screen, readFileSync(screen, 'utf-8'))

    expect([...sheets].some((one) => one.endsWith(join('components', 'Portrait.css')))).toBe(true)
  })
})

describe('the list of competitions', () => {
  it('lays the cards three to a row on a computer, two on a tablet and one on a telephone', () => {
    /* Owner, 21.11.2026 (PDL „Strana „Lige” se radi po predlogu B”), chosen between the ones offered:
     * „Kartica lige je trećina širine na računaru, polovina na tabletu, cela širina na telefonu; list
     * izabrane lige je preko cele širine (obara odluku od 07.09.2026 o boksu preko cele širine).”
     * Until that day this case held the opposite, that the sheet laid no track of columns at all.
     *
     * **This is the half that reads text.** What the sentence says about the page is asked of Chrome
     * in `geometry/leagueList.geometry.ts`: how many cards stand in one row at 360, 768 and 1280, and
     * that the sheet stands under them across the whole list. */
    const css = readFileSync(LEAGUES, 'utf-8')

    expect(ruleFor(css, '.leagues__showcase', 'Leagues.css').getPropertyValue('grid-template-columns')).toBe(
      'minmax(0, 1fr)',
    )
    expect(
      ruleInMedia(css, '(min-width: 35em)', '.leagues__showcase', 'Leagues.css').getPropertyValue(
        'grid-template-columns',
      ),
    ).toBe('repeat(2, minmax(0, 1fr))')
    expect(
      ruleInMedia(css, '(min-width: 62.5em)', '.leagues__showcase', 'Leagues.css').getPropertyValue(
        'grid-template-columns',
      ),
    ).toBe('repeat(3, minmax(0, 1fr))')
  })

  it('lays the sheet of the chosen competition across the whole page, and no track of sheets', () => {
    /* The other half of the same sentence: „list izabrane lige je preko cele širine”. One sheet is
       drawn, so what is held is that nothing lays the sheet itself, or what holds it, into columns. */
    const css = readFileSync(LEAGUES, 'utf-8')

    for (const selector of ['.leagues__sheet', '.leagues__item']) {
      const said = everyRule(css, 'Leagues.css').filter((rule) => rule.selectorText === selector)

      expect(said.length, `${selector} is not dressed in Leagues.css, so this asks nothing`).toBeGreaterThan(0)

      for (const rule of said) {
        for (const property of COLUMNS) {
          expect(rule.style.cssText, `${selector} is laid out in columns`).not.toContain(property.replace(':', ''))
        }

        expect(rule.style.getPropertyValue('max-width'), `${selector} is capped`).toBe('')
        expect(rule.style.getPropertyValue('max-inline-size'), `${selector} is capped`).toBe('')
      }
    }
  })

  it('reaches the sheet that puts its control beside the heading', () => {
    /* The row of a heading and a control is defined in `Rankings.css`, and this screen wears its
       classes. A class whose sheet no screen asks for is a class the bundle may leave out, and the
       portal has been bitten by exactly that (`styles/outsideHost.test.ts`). */
    const screen = join(SRC, 'pages/Leagues.tsx')
    const sheets = sheetsOf(screen, readFileSync(screen, 'utf-8'))

    expect([...sheets].some((one) => one.endsWith(join('pages', 'Rankings.css')))).toBe(true)
  })

  it('breaks a word of what an organiser wrote that would not fit, and caps no line of it', () => {
    /* The terms and the prizes may now carry an address (owner, 03.10.2026, PDL P15), and an address
       is one long word, which is the single input that pushes a page sideways. Measured in a browser
       on 03.10.2026, before the declaration was written: a text with one unbroken word scrolled the
       whole list sideways at 360 and at 768, and the same with a long `http://` address, which is
       drawn as words and not as a link, so the rule is on the paragraph and not on the link. Measured
       after: nought, at the three widths and on both palettes (`Leagues.css` has the figures).

       Two declarations and the absence of a third, as for the description of an event
       (`pages/eventTableStyle.test.ts`). A measure stood there for an afternoon and came off: the
       owner asked on 12.08.2026 for prose to run the full width of the page, and what sets the length
       of a line here is the card. */
    const said = ruleFor(readFileSync(LEAGUES, 'utf-8'), '.leagues__item .profile__text', 'Leagues.css')

    expect(said.getPropertyValue('overflow-wrap')).toBe('anywhere')
    expect(
      said.getPropertyValue('max-inline-size'),
      'the words of an organiser are capped, and the portal caps no prose',
    ).toBe('')
    expect(
      said.getPropertyValue('max-width'),
      'the words of an organiser are capped, and the portal caps no prose',
    ).toBe('')
  })

  it('reaches the sheet that holds that rule', () => {
    /* A rule in a sheet no screen asks for is a rule the bundle may leave out, and the portal has
       been bitten by exactly that (`styles/outsideHost.test.ts`): with the import taken out of the
       screen the declaration above stays in the file and leaves the page. */
    const screen = join(SRC, 'pages/Leagues.tsx')

    expect([...sheetsOf(screen, readFileSync(screen, 'utf-8'))]).toContain(LEAGUES)
  })
})
