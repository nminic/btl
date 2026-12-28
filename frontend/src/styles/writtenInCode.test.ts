import ts from 'typescript'
import { sources } from '../test/sources'
import { SLOW } from '../test/slow'
import { vi } from 'vitest'

/* Several cases here read the whole portal or every page of it: up to 3,8 of the five seconds a case has by default,
   on the runner of 26.12.2026 (`test/slow.ts`). */
vi.setConfig({ testTimeout: SLOW })

/**
 * No screen says a word in its own voice: every word a reader sees comes from the
 * dictionary.
 *
 * **Why this exists.** A sentence written straight into a component reaches the
 * portal and cannot be corrected by whoever the words belong to: not by the owner,
 * who dictates them, and not by an administrator, who maintains the written pages.
 * It is also invisible to every guard the portal has over its words — the snapshot of
 * the dictionary holds keys, the snapshot of the drawn screens holds the seats it
 * happens to take, and the sweep of the words a competition is written with reads only
 * the components named after one. Measured: a sentence appended to the branch
 * `components/Resource.tsx` draws when a file does not arrive passed the whole gate,
 * all 2448 tests green (review, 03.09.2026).
 *
 * **Read with the parser, not with a pattern.** The first draft looked for text
 * between `>` and `<` on one line, and this repository writes a text child on its own
 * line — `Resource.tsx` itself does. A sentence written the way the code around it is
 * written was therefore invisible to it (review, 05.09.2026). The parser answers where
 * a text node is regardless of how it is broken across lines, and it tells a comment
 * from a string without blanking anything.
 *
 * **Three rules, and the first two need no guess about language.**
 *
 * 1. **No words standing in the markup.** A text node that is not whitespace is a
 *    word a screen says. Everything the portal draws comes through `{t(…)}`, so there
 *    is nothing for such a node to be.
 * 2. **No words handed to an attribute a reader meets.** `title`, `alt`,
 *    `aria-label`, `aria-description` and `placeholder` are read out or shown, and a
 *    literal there is the same fault wearing another shape.
 * 3. **And no Serbian letters anywhere else in a literal**, which catches a sentence
 *    on its way to a screen through some third road. This half is a guess and its
 *    limit is written down: a sentence with none of č, ć, ž, š, đ passes it, and the
 *    portal has plenty — „Ovo polje je obavezno." is one. It is the weakest of the
 *    three and it is here because it costs nothing, not because it is complete
 *    (review, 05.09.2026).
 *
 * **What it does not read**, said plainly: `.ts` files, which draw nothing on their
 * own.
 *
 * **It used to name a second exemption and there is nothing left to exempt.** „The
 * records that stand in for a database (`data/seedMessages.ts`, `public/mock`)" stood
 * here until 28.09.2026; `public/mock` emptied on the 26th and `data/seedMessages.ts`
 * went with PDL 34 („NECU MOCK PODATKE NIGDE", owner), so the portal ships no record
 * pretending to be a row and this rule has no corner it is asked to look away from.
 */
const DRAWN = sources().filter(({ path }) => path.endsWith('.tsx'))

/** The corner of the portal a file lives in: the first folder under `src`. */
function cornerOf(path: string): string {
  const parts = path.split(/[/\\]/)

  return parts[parts.indexOf('src') + 1] ?? ''
}

/**
 * Two words standing beside each other, which is what a sentence is made of and a
 * unit is not.
 *
 * **Counted, not adjacent.** The first draft asked for two words with only whitespace
 * between them, and „Ime i prezime" walked past it, because every pair there has a
 * one-letter word or a comma in between (review, 05.09.2026). Two words of two letters
 * anywhere in the node is the rule.
 *
 * Measured before it was written: the markup of this portal carries thirteen text
 * nodes today and twelve of them are a bracket, a comma, a colon, a middle dot, a
 * slash, `%`, `km`, `EUR` or `RSD` — symbols and units, which are the same in every
 * language and are deliberately not in the dictionary. The thirteenth was „BTL
 * points", two English words on a Serbian screen, and it went into the dictionary
 * with this rule (05.09.2026). So the limit is one word: a single word written into
 * the markup passes, and that is the price of a rule that does not argue about units.
 */
const WORDS = (text: string) => (text.match(/\p{L}{2,}/gu) ?? []).length > 1

/** The five letters no other language on this portal writes. */
const SERBIAN = /[čćžšđČĆŽŠĐ]/

/**
 * Attributes a reader meets, by the name they are written under.
 *
 * **Written by hand, and held against every attribute that carries a value.** It
 * holds the six this portal reads out or shows. A seventh invented tomorrow
 * (`aria-placeholder`, `aria-roledescription`, or a prop of a component that ends up
 * as text) is outside it, and that is why the case below refuses any attribute name
 * the portal has not been asked about: a name arriving with a value written out is a
 * decision somebody has to make once, not a hole that waits to be found.
 *
 * Said out loud rather than left to be found: `aria-valuetext` was live on the
 * chooser of a picture and outside this list until 05.09.2026 (review), and it is
 * that finding, not this list, that the case below is here to stop repeating.
 */
const SPOKEN = ['title', 'alt', 'aria-label', 'aria-description', 'aria-valuetext', 'placeholder']

/**
 * The value an attribute is written with, when it is written out and not computed.
 *
 * **Both spellings, and the second has no living example.** JSX writes a value as
 * alt="a" or as alt={'a'}, and counted with this same parser the portal writes the
 * first for every one of them (sixteen hundred and eighty five on that day), the second
 * for none. So the reading of `{'a'}` and of a template literal cannot be held by the
 * floor below, which would freeze the same names with either one removed; it is held by the three
 * cases at the bottom of this file and by nothing else (review, 05.09.2026).
 *
 * It is read all the same, because the fault it stops is a live one: `alt={'Znak tima'}`
 * is a Serbian sentence with none of the five letters the third rule looks for, so with
 * this half gone it would reach a reader through the whole guard.
 *
 * An empty value is the right way to say a picture is decoration (WCAG 2.2 SC 1.1.1)
 * and the portal writes three of those, so an empty value is not a value here.
 *
 * One home, because the two readings below have to agree about what a written value
 * is: the one that refuses them on the attributes a reader meets, and the one that
 * holds the list of those attributes against every attribute that carries one.
 */
function literalOf(attr: ts.JsxAttribute): string | undefined {
  const inside =
    attr.initializer !== undefined &&
    ts.isJsxExpression(attr.initializer) &&
    attr.initializer.expression !== undefined
      ? attr.initializer.expression
      : attr.initializer

  return inside !== undefined &&
    (ts.isStringLiteral(inside) || ts.isNoSubstitutionTemplateLiteral(inside)) &&
    inside.text.trim() !== ''
    ? inside.text
    : undefined
}

/** Every word a screen would say out of its own source, with the shape it takes. */
export function saidIn(path: string, code: string): string[] {
  const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const found: string[] = []

  const walk = (node: ts.Node): void => {
    if (ts.isJsxText(node) && WORDS(node.text)) {
      found.push(`markup: ${node.text.trim()}`)
    }

    if (ts.isJsxAttribute(node) && SPOKEN.includes(node.name.getText(source))) {
      const written = literalOf(node)

      if (written !== undefined) {
        found.push(`${node.name.getText(source)}: ${written}`)
      }
    }

    if (
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
      SERBIAN.test(node.text)
    ) {
      found.push(`said: ${node.text}`)
    }

    if (
      (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) &&
      SERBIAN.test(node.text)
    ) {
      found.push(`said: ${node.text}`)
    }

    ts.forEachChild(node, walk)
  }

  walk(source)

  return found
}

/**
 * Every attribute name the components write a value out under, computed rather than
 * listed.
 *
 * This is the floor under `SPOKEN`. A written list is safe exactly when it is held
 * against the thing it claims to cover, which is how the sweep of the public
 * addresses is written (`pages/publicData.test.tsx`): the table is written by hand
 * and it fails the day an address exists that has no row in it.
 */
export function namesIn(path: string, code: string): string[] {
  const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const found: string[] = []

  const walk = (node: ts.Node): void => {
    if (ts.isJsxAttribute(node) && literalOf(node) !== undefined) {
      found.push(node.name.getText(source))
    }

    ts.forEachChild(node, walk)
  }

  walk(source)

  return found
}

describe('what a screen says in its own voice', () => {
  it('is nothing at all, in every component the portal ships', () => {
    const said = DRAWN.flatMap(({ path, code }) =>
      saidIn(path, code).map((one) => `${path}: ${one.slice(0, 60)}`),
    )

    expect(said).toEqual([])
  })

  it('is asked of every corner a component lives in, and of the whole of each', () => {
    /* **The floor has to bound what is really read.** The first draft asked half the
       portal and one folder cleared it alone; the second asked the whole sweep while
       the reading ran over the components inside it, so narrowing the components
       changed nothing it could see (review, 05.09.2026). What is bounded here is the
       list the case above walks.

       **The corners are written out and held against the sweep.** A hand-written list
       is safe exactly when it is compared with the source of truth: drop `forms` from
       the reading and a corner goes missing here. What this list does **not** catch is
       a narrowing inside a corner: `pages/admin` is not a corner of its own, and with
       the whole of it dropped the corners are unchanged while the count below falls to
       99 and the names below fall to 59. Both measured, the second by a review on
       05.09.2026, which is why the count and the names are not decoration. */
    const corners = [...new Set(DRAWN.map(({ path }) => cornerOf(path)))].sort()

    expect(corners).toEqual([
      /* The root of the application itself, which is one file and no folder. */
      'app',
      'clock',
      'components',
      'forms',
      'i18n',
      /* The root of the application itself, which is one file and no folder. */
      'main.tsx',
      'pages',
      'roles',
      'session',
    ])

    /* And the count, which is what a narrowing inside a corner moves. A hundred and
       twenty one components on the day this was written; the floor is set below that
       and above anything a narrowing would leave, and it is a number that will be
       raised by whoever adds enough screens to pass it. */
    expect(DRAWN.length).toBeGreaterThan(110)
  })

  it('meets no attribute the portal has not already been asked about', () => {
    /* **The list above is written by hand; this is what makes that safe.** Every
       finding this guard has taken has had one shape: the reading knew about less
       than the portal writes, and a round of review found the next name. Three of
       them in one day, on one file (05.09.2026). A list cannot be made complete by
       thinking harder about it, so it is not the list that is held here but the
       whole of what it is a list of.

       Sixty one names carry a value written out today (sixty until 08.11.2026,
       when `reader` came, and fifty nine from 02.10.2026 to 17.10.2026, when
       `addresses` came), over nineteen hundred and ninety
       values (1997 on 02.10.2026, a number that moves with every screen), and
       none of them is one a reader meets. The list was sixty
       names until 02.10.2026: `min`, `max` and `step` were written nowhere but
       on the boxes of the calculator, and left the portal with their type when
       the owner decided that a number box takes a comma and the boxes became
       text. A name that is
       not among them arriving with a written value fails here, and whoever adds it
       answers one question: does a reader hear it? Yes puts it in `SPOKEN` above,
       no puts it in the list here. Either way it is decided once, by somebody, and
       not left for a round of review to find.

       Which of the two lists a name belongs in is the whole of the judgement, and
       it is a judgement about a name, not about a sentence: `aria-hidden` and `d`
       and `viewBox` are machinery, `alt` and `placeholder` are speech. */
    const carrying = [...new Set(DRAWN.flatMap(({ path, code }) => namesIn(path, code)))].sort()

    expect(carrying).toEqual([
      'accept',
      /* WHICH BARE ADDRESSES A TEXT MAKES LINKS OF, 17.10.2026, and it is machinery rather than
         speech. It carries the word „mail" and a reader never meets it: what he meets is a link to
         write to a mailbox typed into the description of an event, which `pages/EventDetail.tsx`
         asks `components/Markdown.tsx` for (PDL „Ispravke sa ekrana 17.10.2026"). The only thing
         that writes it. Same kind of name as `dir` below. */
      'addresses',
      /* Which end of a word stands at its place on the map of a course (27.12.2026, `event/route/marks.tsx`). Machinery. */
      'anchor',
      'aria-autocomplete',
      'aria-controls',
      /* THE GROUP REVIEW OF „DOGAĐAJI”, 22.12.2026, and machinery rather than speech. It carries the word „step” and a
         reader never meets that word: what he meets is that this is the current step, which the browser tells him in his
         own language. Same kind of name as `aria-modal` below. `pages/admin/GroupReview.tsx` is the only thing that
         writes it. */
      'aria-current',
      'aria-describedby',
      'aria-haspopup',
      'aria-hidden',
      'aria-labelledby',
      'aria-live',
      /* THE PORTAL'S FIRST ONE, 28.09.2026, and it is machinery rather than speech. It carries
         the word „true" and a reader never meets that word: what he meets is that the sheet is a
         dialogue and the page behind it is not listening, which the browser tells him in his own
         language. Same kind of name as `aria-hidden` two lines up. `components/Prompt.tsx` is the
         only thing that writes it, and the note there says why the portal had none until now. */
      'aria-modal',
      'aria-required',
      'autoComplete',
      'className',
      'counted',
      /* WHICH CARD OF THE TABLES IS BEING READ, 16.11.2026, and it is machinery rather than speech. It
         carries the word „teams" and a reader never meets it: what he meets is the card „Timovi" marked
         as the page he is on, which the browser tells him in his own language. `pages/Teams.tsx` is the
         only thing that writes it (`pages/TableCards.tsx`). */
      'current',
      'cx',
      'cy',
      'd',
      /* What asks a password manager to leave the field nobody sees alone (`pages/Registration.tsx`, 27.12.2026):
         machinery, read by the managers and by no reader. */
      'data-1p-ignore',
      'data-bwignore',
      'data-lpignore',
      'decoding',
      'describedBy',
      /* A DIRECTION, 03.10.2026, and it is machinery rather than speech. It carries the word
         "ltr", which a reader never meets: what he meets is an address drawn in the order it was
         typed. The portal's first one, written on the link drawn for an address in the terms or
         the prizes of a competition and in the words a member sent beside a result
         (`components/Markdown.tsx`, `components/AddressesAsLinks.tsx`;
         `pages/league/linkDirection.test.tsx` holds that every such link carries it). Same kind
         of name as `aria-modal` above and `role` below. */
      'dir',
      'fill',
      /* THE ID OF THE SENTENCE OVER THE HELD BOXES, 06.11.2026, and it is machinery rather than speech.
         It carries „account-held-note", which a reader never meets: what he meets is the sentence it
         names, read out as the description of each box he does not change (PDL 24.10.2026). Written by
         `pages/member/PersonalData.tsx`, the only form that hands one to `forms/FormRenderer.tsx`.
         Since then that panel is the registration's form and writes no `aria-disabled` of its own:
         the renderer writes it, from a variable, so the name went off this list. */
      'fixedSaidBy',
      'focusable',
      'gender',
      'height',
      'href',
      'htmlFor',
      'id',
      'inputMode',
      /* REACT'S OWN, 02.10.2026, and it is machinery: it never reaches the document, so there is
         nothing a reader could meet. The portal's first literal one: the two sentences of
         `components/Unreadable.tsx` each carry the name of the state they stand for, so that React
         draws the second failure as a new element and not as the first one with its role turned
         back. A key built out of the data of a row is not a value written out and is not counted. */
      'key',
      /* WHICH COLOUR A FADE OF THE HEADER IS DRAWN IN, 15.11.2026, and it is machinery: a prop of the
         fades in `app/RaceInMotion.tsx` that becomes a class and never a word. It carries „gold" or
         „lane", which a reader never meets: the drawing is hidden from him as a whole. Same kind of
         name as `look` below. */
      'kind',
      /* THE ID OF THE WORD THAT NAMES A SEGMENTED CONTROL, 21.11.2026, and it is machinery: a prop of
         `components/Segmented.tsx` that becomes `aria-labelledby`, which is already above. It carries the id
         „rankings-categories", which nobody hears; what is heard is the word it points at. */
      'labelledBy',
      /* THE LANGUAGE OF THE WORDS INSIDE, 23.12.2026: the windows of a written page and the screen „Cenovnik” write „sr" over
         words that are Serbian whatever the language of the administration is. It tells a screen reader how to pronounce and is
         never read out, so machinery, as `aria-modal` is. */
      'lang',
      'leftId',
      /* WHICH KIND OF BOX a place in a written page takes, an article or a section, 26.12.2026: the props of `PageBoxParts.tsx`
         choose the words by it, out of the dictionary, and it is itself never drawn. Machinery. */
      'level',
      'look',
      /* WHICH SIGN STANDS BEFORE A LINE of the block „Zdravlje sistema”, 27.12.2026: „good”, „attention” or „unknown”, which
         becomes a class and a drawing hidden from the reader. What he hears is the sentence beside it. Machinery. */
      'mark',
      'name',
      /* WHAT A CROSS IN THE WINDOW OF A TABLE DELETES, 23.12.2026, and it is machinery rather than speech. It carries
         „row" or „column", which becomes a class and never a word: what a reader hears is the name of the button,
         which says which row or column goes. `components/markdownEditor/TableDialog.tsx` is the only thing that
         writes it. Same kind of name as `look` above. */
      'of',
      /* Where a shade begins and ends under the heights of a course: `offset`, and the four below it. Machinery. */
      'offset',
      /* WHERE TWO BOXES OF THE PAGE OF AN EVENT STAND, 26.12.2026, and it is machinery: a prop of `EarlierRunnings`
         (`pages/event/EarlierRunnings.tsx`), „pair" beside the others or „under" them over the whole page, which decides
         whether they are drawn there and never reaches the document. Same kind of name as `look` above. */
      'place',
      /* HOW A DRAWING MEETS ITS BOX, 15.11.2026, and it is machinery rather than speech. It carries
         „none", which a reader never meets: the drawing is hidden from him as a whole. Written by
         `app/RaceInMotion.tsx` alone, on the lanes of the header, which are narrowed across to the
         width of the portal's column and not down. Same kind of name as `viewBox` below. */
      'preserveAspectRatio',
      'r',
      /* WHICH OF THE THREE READERS A MENU IS DRAWN FOR, 08.11.2026, and it is machinery: a prop of
         `app/AccountMenu.tsx` that never reaches the document. It carries „neverPaid", which a reader never
         meets: what he meets is the entries that reader is drawn (`app/routes.ts`, `accountMenuFor`). Same
         kind of name as `look` above. */
      'reader',
      'rel',
      'role',
      'rx',
      'ry',
      'scope',
      'shapeRendering',
      'slot',
      'slug',
      'src',
      'startOffset',
      'stroke',
      'strokeLinecap',
      'strokeLinejoin',
      'strokeWidth',
      /* HOW TALL A PICTURE WITH ITS CIRCLE MAY BE DRAWN, 22.12.2026: a length of the sheet handed to `CropWindow` by the
         group review of the profiles, machinery that nobody hears. */
      'tallest',
      'target',
      'textAnchor',
      /* THE KEY OF THE TITLE OF A FORM, 21.12.2026, and it is machinery rather than speech: it names a sentence of the
         dictionary, and the reader hears that sentence („Podaci”), never the key. The window „Izmena lige” calls the
         form of a league by the name of its part (`pages/admin/LeagueWindows.tsx`, the plan of 21.12.2026). */
      'titleKey',
      'transform',
      'type',
      'unit',
      /* WHICH SENTENCE OF THE DICTIONARY A DELETION SAYS OF WHAT ELSE GOES WITH IT, 21.12.2026, and it is machinery
         rather than speech: the key of the sentence where the number is known (`words`) and where it is not
         (`unknown`). A reader meets the sentence the key names, never the key. `admin/EventTableWindows.tsx`
         (`GoesToo`) is the only thing that writes them. */
      'unknown',
      /* The identity of a choice and never its words: a reader hears what stands between
         the tags of an `<option>`, which is a sentence of the dictionary in all four the
         portal writes. Three of those four carry an empty one, which this reading does
         not count as a value at all; the fourth is the choice the role switch offers for
         a moderator the server named (roles/RoleSwitch.tsx), and „moderator" there is the
         word `become` is called with. */
      'value',
      'viewBox',
      /* WHICH WAY AN ARROW OF THE SPONSORS' MANUAL ORDER MOVES, 24.11.2026, and it is machinery rather
         than speech. It carries the word „up" or „down" and a reader never meets it: what he meets is the
         name of the button, „Pomeri gore: Volt", out of the dictionary. `admin/AdminSponsors.tsx` is the
         only thing that writes it. */
      'way',
      /* WHICH OF THE TWO, the copy or its proof, a line of „Zdravlje sistema” is about, 27.12.2026: it chooses the words out of
         the dictionary and is never drawn. Machinery. */
      'which',
      'why',
      'width',
      /* The other half of `unknown` above: the key of the sentence where the number is known. */
      'words',
      'x',
      'x1',
      'x2',
      'y',
      'y1',
      'y2',
    ])

    /* And the two lists do not overlap, which is the whole claim: not one of the six
       a reader meets is among the names that carry a value written out. */
    expect(carrying.filter((one) => SPOKEN.includes(one))).toEqual([])
  })

  it('reads a word wherever it stands, and says what it cannot read', () => {
    /* The reading itself, asked of text rather than of the portal. The first two
       rules are exact; the third is a guess and both halves of it are named. */
    const read = (code: string) => saidIn('proba.tsx', code)

    /* Markup, on one line and broken over three, which is how this repository writes
       a text child and what the first draft could not see. */
    expect(read('const a = <p>Nema podataka za ovaj period.</p>')).toHaveLength(1)
    expect(read('const a = (\n  <p>\n    Nema podataka za ovaj period.\n  </p>\n)')).toHaveLength(1)
    /* And a sentence with none of the five letters, which the third rule would miss
       and the first one catches all the same. */
    expect(read('const a = <p>Ovo polje je obavezno.</p>')).toHaveLength(1)
    /* And two words that do not stand beside each other, which is the whole of why
       `WORDS` counts rather than pairs: every word here but two is one letter long, and
       a rule asking for two long words in a row walked straight past it. */
    expect(read('const a = <p>Ime i prezime</p>')).toHaveLength(1)
    /* And what one word in the markup costs, which is what the rule is priced at:
       units and symbols pass, because they are the same in every language. */
    expect(read('const a = <p>{n} km</p>')).toEqual([])
    expect(read('const a = <p>{n} EUR</p>')).toEqual([])
    /* An attribute a reader meets. */
    expect(read('const a = <img alt="Znak tima" />')).toHaveLength(1)
    /* And an empty one is how a decorative picture says it has nothing to say. */
    expect(read('const a = <img alt="" />')).toEqual([])
    /* And the other two spellings of a written value, which nothing in the portal uses
       today and which therefore have no other place to be measured. Both carry the
       fault whole: a Serbian sentence with none of the five letters, on an attribute a
       reader hears. */
    expect(read("const a = <img alt={'Znak tima'} />")).toHaveLength(1)
    expect(read('const a = <img alt={`Znak tima`} />')).toHaveLength(1)
    /* And what an unknown name gets: nothing, which is exactly the hole the case above
       closes. This reading is blind to `aria-roledescription`, and the moment a component
       writes one out it is the list of names that stops matching, not this. */
    expect(read('const a = <b aria-roledescription="Traka" />')).toEqual([])
    expect(namesIn('proba.tsx', 'const a = <b aria-roledescription="Traka" />')).toEqual([
      'aria-roledescription',
    ])
    /* And a value that is computed is not a value written out, on either reading. */
    expect(namesIn('proba.tsx', "const a = <b aria-roledescription={t('a.b')} />")).toEqual([])
    /* And a literal anywhere else, by its letters. */
    expect(read("const a = 'Predlog tima je vraćen'")).toHaveLength(1)
    expect(read('const a = `Tim „${name}“ čeka odluku`')).toHaveLength(1)

    /* What it lets through, written down rather than found later: whitespace between
       elements, a word the two alphabets share, an attribute nobody reads out, and
       anything a comment says. */
    expect(read("const a = (\n  <p>\n    {t('data.error')}\n  </p>\n)")).toEqual([])
    expect(read("const a = 'Dunav Novi Sad'")).toEqual([])
    expect(read('const a = <p className="resource-state" />')).toEqual([])
    expect(read('/* Član 44 kaže ovako */ const a = 1')).toEqual([])
  })
})
