import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { FORMS as EXPORTED, formDef } from './definitions'
import { AGE_BANDS } from '../data/categories'
import { must } from '../test/at'
import sr from '../i18n/sr.json'
import { translate } from '../i18n/translate'
import { SLOW } from '../test/slow'

/* What every form definition has to be true of, checked over all of them at
 * once rather than one form at a time.
 *
 * A form is data (PDL P30), so the rules a form obeys cannot live in the
 * component that draws it: the owner edits a JSON file and the component never
 * hears about it. This file is where a rule about the data itself goes.
 */

const HERE = join(process.cwd(), 'src', 'forms', 'definitions')

/* Read off the disk rather than out of `./definitions`, so a definition added as
   a file is swept whether or not anybody remembered to read it there. Through
   `formDef` on the way, which is what says the field types are ones the portal
   can draw; the rule below holds the two lists to each other. */
const FORMS = readdirSync(HERE)
  .filter((name) => name.endsWith('.form.json'))
  .map((name) => ({
    name,
    form: formDef(JSON.parse(readFileSync(join(HERE, name), 'utf-8'))),
  }))

describe('the description of an event', () => {
  it('takes up to 5000 characters', () => {
    /* Owner, 01.12.2026: „Skini mi granicu od 600 karaktera na opisu događaja - to svakako ja radim.
       Neka bude 5000 simbola na primer". One pass of the translator takes 15000
       (`btl.translator.characters-per-pass`), so 5000 still goes in one request. */
    const field = must(
      must(
        FORMS.find(({ name }) => name === 'admin-dogadjaj.form.json'),
        'the form an event is written on',
      ).form.fields.find((one) => one.name === 'description'),
      'the field that holds what the organiser says the event is',
    )

    expect(field.maxLength).toBe(5000)
  })
})

describe('every form definition in the portal', () => {
  it('is there to be checked at all', () => {
    /* So the file cannot pass by finding nothing: not the forms, and not the
       long boxes the rule below is about, which are five today. Delete them all
       and that rule goes green over an empty list. */
    expect(FORMS.length).toBeGreaterThan(5)
    expect(FORMS.flatMap(({ form }) => form.fields.filter((one) => one.type === 'textarea')).length)
      .toBeGreaterThan(4)
  })

  it('is read by the module the screens import it from', () => {
    /* The folder and `./definitions` have to name the same set. A definition
       written as a file and not read there is a form no screen can draw, and a
       name read there for a file that is gone is an import that fails at
       build. Nothing else notices either, because both halves keep working for
       every form that is in both. */
    expect(Object.keys(EXPORTED).sort()).toEqual(FORMS.map(({ name }) => name).sort())
  })

  it('refuses a field type the portal cannot draw', () => {
    /* What `formDef` is for. Before it, `as FormDef` at each screen said the
       written type was one of the twelve without looking, so a typo in a
       definition reached the renderer, which has no branch for it: the field
       was drawn as nothing at all and the form asked for one thing less. */
    expect(() =>
      formDef({
        id: 'proba',
        titleKey: 'proba.title',
        submitKey: 'proba.submit',
        fields: [{ name: 'ime', type: 'tekst', labelKey: 'proba.ime' }],
      }),
    ).toThrow('Form proba, field ime: tekst is not a field type')
  })

  it('refuses a width the stylesheet does not know, and reads the two it does', () => {
    /* JSON reads `"span": 2` as a number, so `formDef` looks at it the way it looks at a type: a
       width of four would otherwise be a class nobody styled and a row that counts a column more
       than it draws. */
    const written = (span: number) => ({
      id: 'proba',
      titleKey: 'proba.title',
      submitKey: 'proba.submit',
      fields: [{ name: 'ime', type: 'text', labelKey: 'proba.ime', span }],
    })

    expect(() => formDef(written(4))).toThrow('Form proba, field ime: 4 is not a width')
    expect(formDef(written(2)).fields[0]?.span).toBe(2)
    expect(formDef(written(3)).fields[0]?.span).toBe(3)
  })

  it('writes with the editor exactly the four texts the owner chose, and no other box', () => {
    /* Owner, 16.10.2026, chosen among the options offered (PDL, „Ispravke sa
       ekrana 16.10.2026"): the editor is for the texts of the administration,
       „opis događaja, Propozicije i Nagrade lige, pisane strane", and the
       biography of a member, the comments on an event and the notes to a
       moderator stay plain text. Both halves are held: a fifth `formatted` box
       is a decision nobody took, and one of the four left plain is the decision
       half done. And only ever on a box for many words, because that is the one
       the renderer swaps for the editor. */
    const formatted = FORMS.flatMap(({ name, form }) =>
      form.fields.filter((one) => one.formatted === true).map((one) => `${name}:${one.name}`),
    )

    expect(formatted.sort()).toEqual([
      'admin-dogadjaj.form.json:description',
      'admin-liga.form.json:prizes',
      'admin-liga.form.json:rules',
    ])

    for (const { form } of FORMS) {
      for (const field of form.fields.filter((one) => one.formatted === true)) {
        expect(field.type, field.name).toBe('textarea')
      }
    }
  })

  it('gives every long box a limit', () => {
    /* A box with no limit is a box somebody can paste a novel into, and the
       column underneath it is not that wide. It is also the one field on the
       form that says nothing about how much room is left, because there is
       nothing to count down from: the renderer draws no counter without a limit
       and refuses nothing at the door.

       This reaches the definitions and nothing else. A box edited outside a
       form takes whatever is pasted unless it carries a limit of its own, so a
       value can come back longer than the form that made it accepts and the next
       person to open that form is told their own text is too long. The boxes
       that are written by hand and still name a field of a definition read their
       limit off it through `limitOf` (`PendingQueue`, the name and the city of a
       team), which is what makes this rule cover them: take the limit out of the
       JSON and `limitOf` throws. */
    const missing = FORMS.flatMap(({ name, form }) =>
      form.fields
        .filter((field) => field.type === 'textarea' && field.maxLength === undefined)
        .map((field) => `${name}: ${field.name}`),
    )

    expect(missing).toEqual([])
  })

  it('gives every long box written by hand a limit, from a definition', () => {
    /* The rule above reaches the definitions, and a box written by hand reaches
       nothing. The comment beside a rating was written in the same week as this
       test with no limit at all, and every test on the portal passed.

       It draws `LongBox` now, which is the box that knows what a limit is: the
       room counted down, what a paste lost, and a word when the box is full. A
       box that is not drawn through it (an uncontrolled one that saves on blur)
       carries the number and not the counting; what it must not do is take
       whatever is pasted, because the value goes back into the form that made it
       and the next person to open that form is told their own words are too
       long.

       Read off the source, because there is no other way to see a box that no
       definition knows about. The tag is bounded by its own first `>`: bounded
       by `/>` instead, a box written as a pair ran on to the next self-closing
       tag in the file and borrowed its `maxLength`. */
    /* And the editor of a written text, which is a box for many words that is not
       a `textarea` (since 17.10.2026): the terms of a competition rewritten in
       place are written with it, and so is every `formatted` field of a form. */
    const BOXES = /<textarea|<TextEditor/
    const drawn = sourceFiles().filter(({ code }) => BOXES.test(code))
    const loose = drawn
      .filter(({ code }) =>
        code
          .split(BOXES)
          .slice(1)
          .some((one) => !one.slice(0, one.indexOf('>')).includes('maxLength=')),
      )
      .map(({ path }) => path)

    /* The three, so the sweep is known to have found the boxes rather than an
       empty list, and so a fourth has to be looked at rather than merely
       counted. There were four until 15.08.2026: a moderator used to rewrite a
       biography in place on the verification queue and publish what they left,
       and the owner withdrew that on 06.08.2026 (PDL P22). What a member wrote
       about themselves is now approved as written or refused with a reason, so
       there is no box to limit. And the box that rewrote the terms and the prizes of a
       competition in place on the list of competitions went on 21.11.2026: the owner sent that
       to the form in the administration („male veze „Izmeni” kod Propozicija i Nagrada
       nestaju”), and the form is `FormRenderer`. And a fourth again since 23.11.2026, which is NOT
       the biography coming back: the description of a TEAM on the queue of teams, which the
       moderator may correct before approving (PDL P13, owner 03.08.2026 „sme da ispravi podatke"
       and 11.08.2026 „odobriti, editovati i odobriti ili odbiti"; the description is on the card
       since „[ODLUKE 23.11.2026 ...]"), limited by `admin-tim.form.json` through `limitOf`. */
    expect(drawn.map(({ path }) => path).sort()).toEqual([
      /* The fields of the window a table of a text is written in, each limited by what the whole text may hold,
         which the editor is handed by the field of the form (23.12.2026). */
      'components/markdownEditor/TableDialog.tsx',
      'forms/FormRenderer.tsx',
      'forms/LongBox.tsx',
      /* The text of a box of a written page (23.12.2026, a box since 25.12.2026): no form, and the limit is the server's own,
         held to it by `pageWrites.test.ts`. */
      'pages/admin/PageBoxFields.tsx',
      'pages/admin/PendingQueue.tsx',
      /* A note of the administration about a competitor (27.12.2026), one box for writing and changing, limited by its own
         definition as the note below. */
      'pages/admin/RosterNotesWindow.tsx',
      /* The note of a deactivation of a membership (owner, 19.12.2026, „Uz svaki napomena po želji”), limited by its
         own definition through `limitOf`, the shape of the note to a member below. */
      'pages/admin/RosterWindows.tsx',
      /* The note to a member, on his profile since 28.11.2026 (it was `event/GoingToEvent.tsx`). */
      'pages/profile/WriteToMember.tsx',
      /* The page Chrome measures a table and a drawing on (23.12.2026). */
      'test/editorPage.tsx',
    ])
    expect(loose).toEqual([])

    /* And each takes the number from a definition rather than typing one: the
       renderer from the field it draws, the others through `limitOf`, and what no
       definition holds from the one list of the limits of a draft. */
    for (const { path, code } of drawn) {
      expect(code, path).toMatch(/maxLength=\{(limitOf\(|maxLength\}|field\.maxLength\}|SECTION_AT_MOST\})/)
    }
  }, SLOW)

  it('says where a link goes wherever its words carry one, and the other way', () => {
    /* Three things have to agree: the words carry `{link}`, the field says what
       the link reads (`linkKey`) and where it leads (`linkTo`). Two of the three
       and the sentence goes wrong in one direction or the other: without the
       pair, „{link}" itself is drawn on the screen; without the mark, the link
       is dropped and nobody is told. The dictionary guard sees only that the key
       resolves (i18n/keys.test.ts), so this is where the three meet. */
    const wrong = FORMS.flatMap(({ name, form }) =>
      form.fields
        .filter((field) => {
          const marked = translate(sr, 'sr', field.labelKey).includes('{link}')
          const led = field.linkKey !== undefined && field.linkTo !== undefined

          return marked !== led
        })
        .map((field) => `${name}: ${field.name}`),
    )

    expect(wrong).toEqual([])
  })

  it('gives every field a name of its own', () => {
    /* Two fields under one name are one field as far as the values are
       concerned: the second overwrites the first, and the form quietly asks for
       something it then throws away. */
    const clashes = FORMS.flatMap(({ name, form }) => {
      const seen = new Set<string>()

      return form.fields
        .filter((field) => {
          const twice = seen.has(field.name)
          seen.add(field.name)

          return twice
        })
        .map((field) => `${name}: ${field.name}`)
    })

    expect(clashes).toEqual([])
  })

  it('never asks for a town and for its country as two fields, because the town writes its own', () => {
    /* A `place` field writes two values, its own and `country` (`forms/types.ts`), and the
       country is no longer a field of the form when one is on it. One that stays is a second
       control for a value the first already writes: the renderer draws both, `emptyValues`
       holds one, and whichever was touched last decides what is sent. The team proposal asked
       for exactly that until 03.10.2026, a town in a box and a country in a list, and nothing
       stood against putting the list back beside the picker.

       Derived from the files rather than from a list of forms: the forms that ask for a town
       are found by their type, so a fifth one is swept on the day it is written. */
    const withATown = FORMS.filter(({ form }) => form.fields.some((one) => one.type === 'place'))

    /* So the sweep cannot pass over nothing: the registration, the result, the event and the
       proposal of a team ask for a town today, and four is what is held rather than "some". */
    expect(withATown.length).toBeGreaterThan(3)

    const doubled = withATown.flatMap(({ name, form }) =>
      form.fields.filter((one) => one.name === 'country').map((one) => `${name}: ${one.name}`),
    )

    expect(doubled).toEqual([])
  })

  it('asks for the town of a proposed team the way the registration, the result and the event ask for theirs', () => {
    /* Owner, 03.10.2026: „Na strani Predlog tima, potrebno je da se Država automatski
       popunjava kucanjem u mestu, kao što radi na drugim mestima." What „kao što radi na
       drugim mestima" is, in a definition, is the type of the field: a town typed into a box
       of type `text` fills in nothing, whatever stands beside it. */
    const field = must(
      must(
        FORMS.find(({ name }) => name === 'predlog-tima.form.json'),
        'the form a team is proposed on',
      ).form.fields.find((one) => one.name === 'city'),
      'the field that asks for its town',
    )

    expect(field.type).toBe('place')
  })

  it('asks a competitor for a result the same way on both roads to one', () => {
    /* Two forms reach the same queue: the one on a member's own profile and the
       one on the page of an event. The owner asked for a picture and a comment,
       both optional, and asked in the same breath that the way of reporting be
       the same wherever it is done (03.08.2026, PDL P9). One of the two had no
       comment at all, so what a member could say about a result depended on
       which door they came through.

       **The two doors are no longer identical, and that is a decision** (owner,
       22.08.2026, PDL P9). On the profile a picture makes the link optional and
       the comment required; on the page of an event there is no link to make
       optional, the race is chosen from the calendar, and the owner asked that
       the rule stay off that form. What this guard holds is the part that did
       not change: the same fields are asked on both, written as `required` the
       same way. What one answer does to another is held where it lives, on the
       result form (writtenPages.test.tsx) and in `validate.test.ts`. */
    const roads = ['unos-rezultata.form.json', 'prijava-sa-trke.form.json'].map((name) => {
      const found = FORMS.find((one) => one.name === name)

      if (found === undefined) {
        throw new Error(`nema forme ${name}`)
      }

      return found
    })

    for (const { name, form } of roads) {
      for (const wanted of ['comment', 'photo']) {
        const field = form.fields.find((one) => one.name === wanted)

        expect(field, `${name} nema polje ${wanted}`).toBeDefined()
        /* Optional on both, and optional means the flag is absent or false
           rather than merely falsy: `required: true` would make a member who has
           nothing to add unable to send anything at all. */
        expect(field?.required ?? false, `${name}: ${wanted} je obavezno`).toBe(false)
      }
    }
  })

  it('never asks for less than it will accept', () => {
    /* A field that wants at least fifty characters and takes at most forty can
       be filled in no way at all.

       Nothing in the portal has both a floor and a ceiling today, so this
       sweeps an empty list and says so rather than pretending to have checked
       something. It is here for the field that gets both, which is the moment
       the two can disagree. */
    const impossible = FORMS.flatMap(({ name, form }) =>
      form.fields
        .filter(
          (field) =>
            field.minLength !== undefined &&
            field.maxLength !== undefined &&
            field.minLength > field.maxLength,
        )
        .map((field) => `${name}: ${field.name}`),
    )

    expect(impossible).toEqual([])
  })
})

describe('the age bands a form offers', () => {
  /**
   * THE SECOND HOME OF THE BANDS, HELD TO THE FIRST.
   *
   * <p>The member form asks an administrator which age band somebody is in, and it asks
   * it as a list of four written into JSON (`admin-clan.form.json`). `AGE_BANDS` in
   * `data/categories.ts` is the same four, and it is the one the rulebook fixes (PDL P7).
   * Two copies of one list is exactly the thing that goes quietly apart.
   *
   * **Measured, not feared** (review, 13.09.2026): `55+` deleted from the form and `65+`
   * invented in its place left all 2783 cases green. What that would have done is not
   * cosmetic. `categoryLabel` hands an age band back unchanged, so `M65+` would have been
   * drawn on the public tables as if it were a category, and administration would have
   * had no way at all to file anybody over fifty five.
   *
   * **Both directions, and that is the whole point of it.** A band in the rulebook that
   * the form cannot offer is somebody who cannot be entered; a band the form offers that
   * the rulebook does not have is a category the league never agreed to.
   */
  const ageBand = must(
    must(
      FORMS.find(({ name }) => name === 'admin-clan.form.json'),
      'the member form',
    ).form.fields.find((field) => field.name === 'ageBand'),
    'the field that asks which age band a member is in',
  )

  it('offers exactly the bands the rulebook fixes', () => {
    expect((ageBand.options ?? []).map((one) => one.value)).toEqual([...AGE_BANDS])
  })

  it('asks it as a choice, so nothing outside those four can be typed in', () => {
    /* The field was a number until 13.09.2026, the year of birth, and a number field
       accepts whatever is typed. A band is one of four or it is nothing, and `select` is
       what says so to the browser as well as to this case. */
    expect(ageBand.type).toBe('select')
    expect(ageBand.required).toBe(true)
  })
})

/** Every `.tsx` under `src`, with its path relative to it. The only way to see a
 *  box that no definition knows about. */
function sourceFiles(dir = join(process.cwd(), 'src'), prefix = ''): { path: string; code: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const at = join(dir, entry.name)
    const name = prefix === '' ? entry.name : `${prefix}/${entry.name}`

    if (entry.isDirectory()) {
      return sourceFiles(at, name)
    }

    return entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx')
      ? [{ path: name, code: readFileSync(at, 'utf-8') }]
      : []
  })
}
