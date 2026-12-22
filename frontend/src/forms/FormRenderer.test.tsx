import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import sr from '../i18n/sr.json'
import { translate } from '../i18n/translate'
import { must } from '../test/at'
import { useState, type ReactNode } from 'react'
import { fireEvent, screen, within } from '@testing-library/react'
import { renderWithI18n } from '../test/render'
import { everyRule } from '../test/stylesheet'
import { setupUser } from '../test/user'
import { FORMS, registracija } from './definitions'
import { FormRenderer } from './FormRenderer'
import { plainWords, worded } from './worded'
import type { FieldDef, FormDef, FormValues } from './types'

/* A caller may hand the renderer a different definition without remounting it.
 * No screen does today, and every one of the seven admin screens passes a
 * module-level constant, and the races inside an event hold theirs across
 * renders (EventRaces), so this is a contract of the component rather than a
 * path anybody walks. It is held anyway, because the fault it guards is not the
 * empty box: a field the state is not holding used to be saved as the string
 * "undefined", since `textFrom` in records.ts is `String(value)`. Blank on
 * screen and a word in the record is worse than the fault it replaced. */
const grown: FormDef = {
  id: 'proba',
  titleKey: 'proba.naslov',
  submitKey: 'form.submit',
  fields: [
    { name: 'ime', type: 'text', labelKey: 'proba.ime', required: true },
    { name: 'dopisano', type: 'text', labelKey: 'proba.dopisano' },
  ],
}

const everyType: FormDef = {
  id: 'proba',
  titleKey: 'proba.naslov',
  submitKey: 'form.submit',
  fields: [
    { name: 'ime', type: 'text', labelKey: 'proba.ime', required: true },
    { name: 'mejl', type: 'email', labelKey: 'proba.mejl', hintKey: 'proba.mejlPravilo' },
    { name: 'datum', type: 'date', labelKey: 'proba.datum' },
    { name: 'lozinka', type: 'password', labelKey: 'proba.lozinka' },
    { name: 'broj', type: 'number', labelKey: 'proba.broj', min: 1 },
    {
      name: 'pol',
      type: 'select',
      labelKey: 'proba.pol',
      options: [{ value: 'M', labelKey: 'proba.muski' }],
    },
    // A select whose options were left out of the definition: it must render
    // as an empty list, not crash the screen.
    { name: 'prazan', type: 'select', labelKey: 'proba.prazan' },
    { name: 'beleska', type: 'textarea', labelKey: 'proba.beleska' },
    /* A field of another kind carrying a link in its words. The one the portal
       has today is a confirmation, so without this the other branch that draws
       words was never asked to draw a link, and losing it there would have gone
       unsaid (forms/worded.tsx). */
    {
      name: 'saVezom',
      type: 'text',
      /* A key the dictionary really has, and one that carries the mark: an
         unknown key falls back to itself, and „proba.saVezom" holds no mark, so
         nothing would ever have been drawn and the guard below would have held
         nothing. */
      labelKey: 'registration.healthStatement',
      linkKey: 'registration.healthStatementLink',
      linkTo: 'pravilnik',
    },
    /* The whole world in one select, which three forms ask for and none of them
       is the registration: it opens unanswered, so „Izaberi" has to be there
       once and only once. */
    { name: 'drzava', type: 'country', labelKey: 'proba.drzava' },
    /* A town, with no rule written beside it. The one place field the portal
       has does carry a rule, so without this the field is only ever drawn the
       one way and the case where it describes itself by nothing is never
       walked. */
    { name: 'mesto', type: 'place', labelKey: 'proba.mesto' },
    { name: 'saglasnost', type: 'checkbox', labelKey: 'proba.saglasnost', required: true },
    /* Buttons with no rule beside them. The two the portal has both carry one,
       so without this the case where a choice describes itself by nothing is
       never walked. */
    {
      name: 'izbor',
      type: 'choice',
      labelKey: 'proba.izbor',
      options: [
        { value: 'da', labelKey: 'proba.da' },
        { value: 'ne', labelKey: 'proba.ne' },
      ],
    },
  ],
}

describe('the words of a field with a link in them', () => {
  /* Read on their own, because the one sentence the portal has carries a single
     mark and the shapes that go wrong carry none or two. */
  const veza = { name: 'saglasnost', type: 'checkbox', labelKey: 'proba.saglasnost' } as const
  const withLink = { ...veza, linkKey: 'proba.veza', linkTo: 'pravilnik' }
  const words = (one: ReactNode) =>
    renderToStaticMarkup(<>{one}</>)

  it('leaves them alone when the field carries no link', () => {
    expect(words(worded('Pročitao sam pravila.', veza, 'sr', (key) => key)))
      .toBe('Pročitao sam pravila.')
  })

  it('puts the link where the mark is', () => {
    expect(words(worded('Upoznat sam sa {link} i pristajem.', withLink, 'sr', (key) => key)))
      .toBe('Upoznat sam sa <a href="/sr/pravilnik" target="_blank" rel="noreferrer">proba.veza</a> i pristajem.')
  })

  it('keeps the sentence whole when a translation drops the mark', () => {
    expect(words(worded('Upoznat sam sa pravilima.', withLink, 'sr', (key) => key)))
      .toBe('Upoznat sam sa pravilima.')
  })

  it('draws nothing at all when a field says what a link reads but not where it goes', () => {
    /* Both halves are needed and both functions ask for both: asked for one of
       them, one would draw the words of a link and the other would leave
       „{link}" standing on the screen. A definition like this is refused before
       it gets here (forms/definitions.test.ts), and these two are what makes the
       refusal safe rather than necessary. */
    const half = { ...veza, linkKey: 'proba.veza' }

    expect(words(worded('Upoznat sam sa {link} i pristajem.', half, 'sr', (key) => key)))
      .toBe('Upoznat sam sa {link} i pristajem.')
    expect(plainWords('Upoznat sam sa {link} i pristajem.', half, (key) => key))
      .toBe('Upoznat sam sa {link} i pristajem.')
  })

  it('keeps everything after a second mark, rather than losing it', () => {
    /* Taken as two halves, a sentence carrying the mark twice lost everything
       past the second one without a word. The link is drawn once, where it is
       first asked for, and the rest is the sentence as it was written. */
    expect(words(worded('Prvo {link} pa {link} i kraj.', withLink, 'sr', (key) => key)))
      .toBe('Prvo <a href="/sr/pravilnik" target="_blank" rel="noreferrer">proba.veza</a> pa {link} i kraj.')
  })
})

/* The star beside the name of a field that has to be answered (owner,
   12.08.2026: „Obavezna polja treba da imaju zvezdicu pored").
 *
 * A fixture of its own, because what is being held is a pair at each of the
 * three places a name is drawn: with the star and without it. `everyType` has
 * one obligatory confirmation and one optional group of buttons, so on its own
 * it would walk one half of each pair and leave the other unsaid. */
const bothWays: FormDef = {
  id: 'proba',
  titleKey: 'proba.naslov',
  submitKey: 'form.submit',
  fields: [
    { name: 'ime', type: 'text', labelKey: 'proba.ime', required: true },
    { name: 'dopisano', type: 'text', labelKey: 'proba.dopisano' },
    { name: 'saglasnost', type: 'checkbox', labelKey: 'proba.saglasnost', required: true },
    { name: 'beleska', type: 'checkbox', labelKey: 'proba.beleska' },
    {
      name: 'izbor',
      type: 'choice',
      labelKey: 'proba.izbor',
      required: true,
      options: [
        { value: 'da', labelKey: 'proba.da' },
        { value: 'ne', labelKey: 'proba.ne' },
      ],
    },
    {
      name: 'pol',
      type: 'choice',
      labelKey: 'proba.pol',
      options: [{ value: 'M', labelKey: 'proba.muski' }],
    },
    /* The two controls the renderer does not build itself. Both take the word
       through a prop of their own, so both can lose it without any of the
       fields above noticing. */
    { name: 'datum', type: 'date', labelKey: 'proba.datum', required: true },
    { name: 'mesto', type: 'place', labelKey: 'proba.mesto', required: true },
  ],
}

/* Found through the words rather than through the control, because the three
   places draw three different controls and one of them, the group of buttons,
   has no control the name belongs to at all.

   At the top of the file rather than inside one `describe`, because a second copy grew
   in another one and the name of the class then had two homes in a single file. */
const starOn = (key: string) => {
  const field = must(screen.getByText(key).closest<HTMLElement>('.field'), `the field named ${key}`)

  return field.querySelector('.field__required')
}

describe('the star of an obligatory field', () => {

  it('stands beside the name of every field that has to be answered', () => {
    renderWithI18n(<FormRenderer form={bothWays} onSubmit={vi.fn()} />)

    expect(starOn('proba.ime')).not.toBeNull()
    expect(starOn('proba.saglasnost')).not.toBeNull()
    expect(starOn('proba.izbor')).not.toBeNull()
  })

  it('is drawn for the eye alone, and never read out', () => {
    /* A reader says „obavezno" from `aria-required` on the control, so read out
       as well the star is the same thing said twice, and said as a loose
       „zvezdica" standing between a name and a box. The test below holds the
       other half: hidden here and said nowhere else, the whole thing would be
       silent. */
    renderWithI18n(<FormRenderer form={bothWays} onSubmit={vi.fn()} />)

    expect(starOn('proba.ime')).toHaveAttribute('aria-hidden', 'true')
    expect(starOn('proba.saglasnost')).toHaveAttribute('aria-hidden', 'true')
    expect(starOn('proba.izbor')).toHaveAttribute('aria-hidden', 'true')
  })

  it('stands beside no field that may be left empty', () => {
    renderWithI18n(<FormRenderer form={bothWays} onSubmit={vi.fn()} />)

    expect(starOn('proba.dopisano')).toBeNull()
    expect(starOn('proba.beleska')).toBeNull()
    expect(starOn('proba.pol')).toBeNull()
  })

  it('says of every field that may be left empty that it may, whatever kind it is', () => {
    /* Both halves of the rule reach all three kinds. The confirmation was given
       the star and not the word, so an optional confirmation was the one field
       on the portal that said nothing either way: no star, and no „(neobavezno)"
       beside it either. */
    renderWithI18n(<FormRenderer form={bothWays} onSubmit={vi.fn()} />)

    for (const key of ['proba.dopisano', 'proba.beleska', 'proba.pol']) {
      const words = screen.getByText(key).textContent ?? ''

      expect(words, `${key} does not say it may be left empty`).toContain('(neobavezno)')
    }
  })

  it('is said to a screen reader by the control, since the star is not', () => {
    /* The other half of the decision above, and the half that was missing: the
       star is hidden and nothing else said a word, so a reader met a legend
       about a mark it could not find and fourteen fields that never said they
       had to be answered.

       Held on all four kinds of control, because they carry it four different
       ways: the plain ones through the shared props, the group of buttons on
       the group itself (a radio is not obligatory, the choice between them is),
       and the date and the town each through a prop of their own. */
    renderWithI18n(<FormRenderer form={bothWays} onSubmit={vi.fn()} />)

    expect(screen.getByLabelText('proba.ime')).toHaveAttribute('aria-required', 'true')
    expect(screen.getByLabelText('proba.saglasnost')).toHaveAttribute('aria-required', 'true')
    expect(screen.getByRole('radiogroup', { name: 'proba.izbor' })).toHaveAttribute(
      'aria-required',
      'true',
    )
    expect(screen.getByLabelText('proba.datum')).toHaveAttribute('aria-required', 'true')
    /* The town and the country beside it: half an answer is not an answer. */
    expect(screen.getByLabelText('proba.mesto')).toHaveAttribute('aria-required', 'true')
    expect(screen.getByLabelText(/^Država/)).toHaveAttribute('aria-required', 'true')
  })

  it('is said by no control that may be left empty', () => {
    renderWithI18n(<FormRenderer form={bothWays} onSubmit={vi.fn()} />)

    expect(screen.getByLabelText(/proba.dopisano/)).not.toHaveAttribute('aria-required')
    /* Matched on the opening of the name and not the whole of it: a group that
       may be left empty carries „(neobavezno)" after its name. */
    expect(screen.getByRole('radiogroup', { name: /^proba\.pol/ })).not.toHaveAttribute(
      'aria-required',
    )
  })

  /**
   * EVERY CLASS `PlaceField.css` LAYS THE FIELD OUT WITH IS A CLASS THE FIELD REALLY
   * WEARS.
   *
   * <p><b>The join between the sheet and the markup, and it was missing.</b> Measured
   * by an independent round on 29.09.2026: the renderer's own
   * `field.type === 'place' ? 'field field--place' : 'field'` replaced by a bare
   * `'field'` left 51 cases green narrowly and 298 over the whole of `src/forms`. On
   * the screen at 1280 the field came out 309,33px instead of 634,66 and the two names
   * fell onto two different lines - „Mesto" at `y=792,58` and „Država" at `y=873,38`,
   * which is literally what the owner complained about. Dropping `place` from the
   * wrapper survived the same way, and with it went the `display: contents` the grid
   * needs to place anything inside it at all.
   *
   * <p><b>Derived rather than listed.</b> The classes are read out of the rules that
   * carry the layout - anything setting a `grid-area`, a track list or `display` - so a
   * new one arrives here on the day it is written rather than on the day somebody
   * remembers. `styles/cellSpecificity.test.ts` reads a sheet the same way.
   *
   * <p><b>What this deliberately does NOT ask.</b> Whether the class does what the sheet
   * says, which is jsdom's blind spot (ADL A18) and what `forms/formStyle.test.ts`
   * covers by reading the rules, and what a browser measured for this branch at three
   * widths. This is the other half: that there is something for those rules to be about.
   */
  it('wears every class the sheet lays it out with', () => {
    const sheet = readFileSync(join(process.cwd(), 'src/forms/PlaceField.css'), 'utf-8')
    const laidOutBy = everyRule(sheet, 'PlaceField.css').filter((rule) =>
      ['grid-area', 'grid-template-areas', 'grid-template-columns', 'display'].some(
        (property) => rule.style.getPropertyValue(property) !== '',
      ),
    )
    const wanted = [
      ...new Set(
        laidOutBy.flatMap((rule) =>
          [...rule.selectorText.matchAll(/\.([\w-]+)/g)].map((found) => found[1] ?? ''),
        ),
      ),
    ].sort((left, right) => left.localeCompare(right))

    renderWithI18n(<FormRenderer form={bothWays} onSubmit={vi.fn()} />)

    /* That the walk walked something, and over the shape this branch is about: fewer
       than the six the sheet has today would mean the reading above stopped matching
       and the loop below asks nothing. */
    expect(wanted.length, 'no class carries the layout, so this measures nothing').toBeGreaterThan(5)
    expect(
      wanted.filter((named) => document.querySelector(`.${named}`) === null),
      'the sheet lays the field out through classes nothing on the screen wears',
    ).toEqual([])
  })

  it('marks the country beside a town, which is a field of its own', () => {
    /* The town carries its country in a second control with its own id, its own
       error and its own line in the summary, so it is a field and says what
       every field says. It said neither of the two things: a bare „Država"
       under a legend promising that starred fields are obligatory, while an
       empty country really did stop the form.

       Its own state, too: obligatory where the town is, and free where the town
       is (forms/PlaceField.tsx). */
    renderWithI18n(<FormRenderer form={bothWays} onSubmit={vi.fn()} />)

    const asked = screen.getByLabelText(/^Država/)

    expect(asked).toHaveAttribute('aria-required', 'true')
    expect(
      must(asked.closest('.place__country-pick'), 'the country field').querySelector(
        '.field__required',
      ),
    ).not.toBeNull()

    /* And the star is outside the words, as everywhere: „Država" is the name. */
    expect(must(asked.closest('.place__country-pick'), 'the country field')
      .querySelector('label')?.textContent).toBe('Država')
  })

  it('is not part of the name the field is found by', () => {
    /* Which is why it is drawn outside the label and not inside it. Inside, the
       name of every obligatory field gained a star: „Ime" became „Ime *" for a
       screen reader and for everything that goes looking for a field by name,
       and thirty seven tests said so at once. Held exactly, since a match on
       part of the words would pass either way. */
    renderWithI18n(<FormRenderer form={bothWays} onSubmit={vi.fn()} />)

    expect(screen.getByLabelText('proba.ime')).toBeInTheDocument()
    expect(screen.getByRole('radiogroup', { name: 'proba.izbor' })).toBeInTheDocument()
  })

  it('is not explained in words anywhere, and a reader is still told the field is obligatory', () => {
    /* Owner, 16.10.2026: „ovo za obavezna polja sa zvezdicom pobriši svuda sa
       sajta". The sentence that stood over every form is gone and the star stays
       (12.08.2026). Both halves, since one without the other is the fault: a star
       with nothing behind it for a reader who cannot see it. */
    renderWithI18n(<FormRenderer form={bothWays} onSubmit={vi.fn()} />)

    expect(screen.queryByText('Polja sa zvezdicom su obavezna.')).not.toBeInTheDocument()
    expect(screen.getByLabelText('proba.ime')).toHaveAttribute('aria-required', 'true')
    expect(
      must(screen.getByLabelText('proba.ime').closest('.field'), 'the field it stands in')
        .querySelector('.field__required'),
    ).not.toBeNull()
  })
})

describe('FormRenderer', () => {
  it('renders every supported field type', () => {
    renderWithI18n(<FormRenderer form={everyType} onSubmit={vi.fn()} />)

    // Unknown keys fall back to the key itself, which is exactly what makes a
    // missing translation visible instead of silent.
    expect(screen.getByLabelText(/proba.ime/)).toHaveAttribute('type', 'text')
    expect(screen.getByLabelText(/proba.mejl/)).toHaveAttribute('type', 'email')
    // A date is a text field on purpose: the native one follows the browser
    // locale, so it would show mm/dd/yyyy to an English browser.
    expect(screen.getByLabelText(/proba.datum/)).toHaveAttribute('placeholder', 'dd/mm/gggg')
    /* A number is a text box with a numeric keyboard, and on purpose for the same kind of
       reason the date is: a `type="number"` box in a Serbian browser refuses the comma
       Serbian writes a decimal with, and reports what it refuses as an empty value
       (owner, 02.10.2026: „Polje za broj prima i zarez i tacku"). The screen of
       payments drew its amount this way first, for the same measured reason. */
    expect(screen.getByLabelText(/proba.broj/)).toHaveAttribute('type', 'text')
    expect(screen.getByLabelText(/proba.broj/)).toHaveAttribute('inputmode', 'decimal')
    expect(screen.getByLabelText(/proba.pol/).tagName).toBe('SELECT')
    expect(screen.getByLabelText(/proba.prazan/).children).toHaveLength(1)
    /* Four of them: the two selects with nothing chosen, the country beside the
       town, and the country asked for on its own. All four open unanswered on a
       form that does not say which country it starts in
       (forms/CountryOptions.tsx). */
    expect(screen.getAllByRole('option', { name: 'Izaberi' })).toHaveLength(4)
    expect(screen.getByLabelText(/proba.beleska/).tagName).toBe('TEXTAREA')
    expect(screen.getByLabelText(/proba.saglasnost/)).toHaveAttribute('type', 'checkbox')
    expect(screen.getByLabelText(/proba.lozinka/)).toHaveAttribute('type', 'password')
    expect(screen.getByLabelText(/proba.mesto/)).toHaveAttribute('role', 'combobox')
    /* And it says it describes itself by nothing, rather than by the empty
       string: `aria-describedby=""` points a screen reader at an element with
       no id, which is not the same as pointing it nowhere. */
    expect(screen.getByLabelText(/proba.mesto/)).not.toHaveAttribute('aria-describedby')
  })

  it('puts the rule next to the field it belongs to', () => {
    renderWithI18n(<FormRenderer form={everyType} onSubmit={vi.fn()} />)

    const input = screen.getByLabelText(/proba.mejl/)
    const hintId = input.getAttribute('aria-describedby')

    expect(hintId).toBe('field-mejl-hint')
    expect(
      document.getElementById(must(hintId, 'an id joining the field to its hint')),
    ).toHaveTextContent('proba.mejlPravilo')
  })

  it('draws a link in the words of a field that is not a confirmation', () => {
    /* `worded` is called from both branches that write a label, and only one of
       them had a field to prove it: the words of an ordinary field carrying a
       link went through the same function and nothing said so. */
    renderWithI18n(<FormRenderer form={everyType} onSubmit={vi.fn()} />)

    const field = must(
      screen.getByText(/zdravstveno stanje/).closest<HTMLElement>('.field'),
      'the field whose words carry a link',
    )

    expect(within(field).getByRole('link', { name: 'pravilnik' })).toHaveAttribute(
      'href',
      '/sr/pravilnik',
    )
    /* And the mark itself never reaches the screen. */
    expect(within(field).queryByText(/\{link\}/)).toBeNull()
  })

  it("hands a derived value every field of the form, and the town country", () => {
    /* What a derived value is worked out of, which is the whole of what a save
       will write down and not only what somebody typed.
     *
       This holds the contract and not the choice behind it: the form reads
       `filled` rather than the bare state everywhere, and the two are the same
       set of keys until a caller hands the form another definition without
       remounting it. No caller does, so nothing here can tell the two apart, and
       saying so is more useful than a test that pretends to. */
    const seen: string[] = []

    renderWithI18n(
      <FormRenderer
        form={everyType}
        onSubmit={vi.fn()}
        derived={(values) => {
          seen.push(Object.keys(values).sort().join(','))

          return []
        }}
      />,
    )

    /* Every field of the definition, and the country the town carries. */
    expect(seen[0]).toContain('country')
    expect(seen[0]).toContain('mesto')
  })

  it('writes the words of a link, and not the mark, wherever a link cannot go', () => {
    /* A summary of errors is a list of links to fields, and a link inside a link
       is not a thing; a definition list of what was saved is not a place to
       follow anything either. Both write the name of the field on its own, and
       the mark itself reached the screen the day the first sentence carried one
       (forms/worded.tsx, `plainWords`). */
    const field: FieldDef = {
      name: 'saglasnost',
      type: 'checkbox',
      labelKey: 'registration.healthStatement',
      linkKey: 'registration.healthStatementLink',
      linkTo: 'pravilnik',
    }
    const said = plainWords(
      translate(sr, 'sr', field.labelKey),
      field,
      (key) => translate(sr, 'sr', key),
    )

    expect(said).toBe(
      'Potvrđujem da poznajem pravilnik i da mi zdravstveno stanje dozvoljava bavljenje rekreativnim sportom.',
    )
    expect(said).not.toContain('{link}')
  })

  it('offers one way of saying nothing at all in a list of countries', () => {
    /* „Izaberi" comes with the list, since the list is the one that knows
       whether the code it was handed is one it can name. Written in the renderer
       as well, every country select that opened unanswered began with the same
       word twice, and three forms open one that way. */
    renderWithI18n(<FormRenderer form={everyType} onSubmit={vi.fn()} />)

    const land = screen.getByLabelText(/proba.drzava/)

    expect(within(land).getAllByRole('option', { name: 'Izaberi' })).toHaveLength(1)
  })

  it('marks the fields that are not obligatory', () => {
    renderWithI18n(<FormRenderer form={everyType} onSubmit={vi.fn()} />)

    expect(screen.getByLabelText(/proba.datum \(neobavezno\)/)).toBeInTheDocument()
    expect(screen.queryByLabelText(/proba.ime \(neobavezno\)/)).not.toBeInTheDocument()
  })

  it('refuses to submit a broken form and describes each error', async () => {
    const user = setupUser()
    const onSubmit = vi.fn()
    renderWithI18n(<FormRenderer form={everyType} onSubmit={onSubmit} />)

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getAllByText('Ovo polje je obavezno.')).toHaveLength(2)

    const broken = screen.getByLabelText(/proba.ime/)
    expect(broken).toHaveAttribute('aria-invalid', 'true')
    expect(broken.getAttribute('aria-describedby')).toBe('field-ime-error')
  })

  it('puts the cursor on the field that is wrong, since there is no longer a list to follow', async () => {
    /* ~~A summary above the form, announcing the failure and linking to every broken
       field.~~ It went on 28.09.2026 (owner: „zbirne greske kao u prilogu ne treba da
       se pojavljuju. Dovoljna je validacija na nivou polja").

       WHAT IT WAS DOING STILL HAS TO BE DONE, and the decision that kept it said
       which half mattered: „veza iz sazetka ka polju ostaje, jer je to ono sto
       tastaturu vraca na gresku (WCAG 2.2 SC 3.3.1)" (PDL, „[ODLUKA 12.08.2026,
       vlasnik] Forme se dele na trecine"). Measured in a browser before the change:
       after a refused press `document.activeElement` was `body`, with fourteen
       messages on the registration and no keyboard road to any of them. So the
       cursor goes to the field instead, where the reader hears its name and, through
       `aria-describedby`, what is wrong with it. */
    const user = setupUser()
    renderWithI18n(<FormRenderer form={everyType} onSubmit={vi.fn()} />)

    expect(screen.queryByRole('alert'), 'nothing is announced before a press')
      .not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    /* AND NOTHING WAS PUT ABOVE THE FORM, which is the owner's half of this. Two
       obligatory fields are wrong here, so the old box would certainly be drawn; that
       it is not is what „zbirne greske ne treba da se pojavljuju" comes to. Asserted
       over `alert` rather than over a class name, because what he objected to is the
       thing that announces itself and hits the eye first, and a summary rebuilt under
       another name would be the same thing. */
    expect(screen.queryByRole('alert'), 'a summary of broken fields came back')
      .not.toBeInTheDocument()

    const first = screen.getByLabelText(/proba.ime/)

    expect(first, 'the cursor was left where the press put it').toHaveFocus()
    /* And it arrives carrying what is wrong with it, which is the other half of what
       the summary used to say out loud. Asserted here beside the focus and not only
       where `aria-describedby` is built: a cursor put on a field that describes
       itself by nothing announces a name and a silence. */
    expect(first.getAttribute('aria-describedby')).toBe('field-ime-error')
    /* And what it points at is the sentence, not an empty box. Found by the address
       the field gives rather than by the words on the screen: those same words stand
       under the confirmation as well, so looking for them would find either one and
       say nothing about which field the cursor is on. */
    expect(must(document.getElementById('field-ime-error'), 'what the field points at'))
      .toHaveTextContent('Ovo polje je obavezno.')
  })

  it('passes over the fields that are answered and lands on the first that is not', async () => {
    /* The case that separates „the first field that is wrong" from „the first field".
       With everything empty the two are the same control, so this one answers `ime`
       first and leaves the obligatory confirmation near the foot of the form: the
       cursor has to walk past eleven boxes to reach it. */
    const user = setupUser()
    renderWithI18n(<FormRenderer form={everyType} onSubmit={vi.fn()} />)

    await user.type(screen.getByLabelText(/proba.ime/), 'Vladan')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(screen.getByLabelText(/proba.saglasnost/), 'the cursor stopped at the first field')
      .toHaveFocus()
    expect(screen.getByLabelText(/proba.ime/)).not.toHaveFocus()
  })

  it('lands on the country when the country is the half that is wrong', async () => {
    /* A town carries the country beside it, and the country is a control of its own
       with an address of its own (`PlaceField.tsx`, `field-<name>-country`). The list
       of links had to know that - written as one address per field it said „Mesto"
       and led to a box already filled in, while the one marked wrong could not be
       reached at all - and whatever replaced the list has to know it too.

       It is not known here twice over. The cursor asks the document for the first
       control carrying `aria-invalid="true"`, and in this case the document already
       says the town is valid and the country is not (`invalid` against
       `countryInvalid`). Live, the refusal comes from `validate.ts` over a required
       place whose town is filled and whose country is empty; handed in through
       `check`, which is the renderer's own way of being told a field is wrong, the
       key is the same and so is everything the screen does with it. */
    const user = setupUser()
    renderWithI18n(
      <FormRenderer
        form={everyType}
        check={() => ({ mesto: { key: 'form.errors.countryMissing' } })}
        onSubmit={vi.fn()}
      />,
    )

    await user.type(screen.getByLabelText(/proba.ime/), 'Vladan')
    await user.click(screen.getByLabelText(/proba.saglasnost/))
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(screen.getByLabelText(/^Država/), 'the cursor went to the town beside it')
      .toHaveFocus()
    expect(screen.getByLabelText(/proba.mesto/)).not.toHaveFocus()
  })

  it('leaves the cursor alone when the form is refused over something that is not a field', async () => {
    /* `alsoRefuses` answers for the form as a whole, and what it names is the table
       under it rather than any box on it (`pages/admin/AdminEvents.tsx`), so there is
       nothing to put the cursor on. The sentence announces itself where it is drawn
       instead, which is why it keeps `role="alert"`; moving the cursor here would
       take the reader off whatever he was working on and put him nowhere in
       particular. */
    const user = setupUser()
    renderWithI18n(
      <FormRenderer
        form={everyType}
        alsoRefuses={() => 'proba.naslov'}
        onSubmit={vi.fn()}
      />,
    )

    await user.type(screen.getByLabelText(/proba.ime/), 'Vladan')
    await user.click(screen.getByLabelText(/proba.saglasnost/))

    const button = screen.getByRole('button', { name: 'Sačuvaj' })

    await user.click(button)

    expect(screen.getByRole('alert'), 'the refusal was not said out loud').toBeVisible()
    expect(button, 'the cursor was taken off the button it was on').toHaveFocus()
  })

  it('clears a field error as soon as the field is touched', async () => {
    const user = setupUser()
    renderWithI18n(<FormRenderer form={everyType} onSubmit={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    expect(screen.getByLabelText(/proba.ime/)).toHaveAttribute('aria-invalid', 'true')

    await user.type(screen.getByLabelText(/proba.ime/), 'V')

    expect(screen.getByLabelText(/proba.ime/)).toHaveAttribute('aria-invalid', 'false')
    expect(screen.getAllByText('Ovo polje je obavezno.')).toHaveLength(1)
  })

  it('submits the values once the form is correct', async () => {
    const user = setupUser()
    const onSubmit = vi.fn()
    renderWithI18n(<FormRenderer form={everyType} onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText(/proba.ime/), 'Vladan')
    await user.click(screen.getByLabelText(/proba.saglasnost/))
    await user.selectOptions(screen.getByLabelText(/proba.pol/), 'M')
    await user.type(screen.getByLabelText(/proba.beleska/), 'beleška')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    /* The empty object beside it is the second argument every form is handed since
       21.09.2026: the fields that only agree with another one, of which this form has
       none. Written out rather than left off, because `toHaveBeenCalledWith` compares the
       WHOLE list of arguments - so a case that left it off would go red the day the
       component started handing something over, which is the day it should not. */
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ ime: 'Vladan', saglasnost: true, pol: 'M', beleska: 'beleška' }),
      {},
    )
  })

  it('submits trimmed values', async () => {
    const user = setupUser()
    const onSubmit = vi.fn()
    renderWithI18n(<FormRenderer form={everyType} onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText(/proba.ime/), '  Vladan  ')
    await user.click(screen.getByLabelText(/proba.saglasnost/))
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ ime: 'Vladan' }), {})
  })

  /**
   * WHAT LEAVES THE FORM IS THE SHAPE THE SERVER READS, AND IT IS MADE AT ONE DOOR.
   *
   * <p>Owner, 02.10.2026 (`btl-produkt/PDL.md`, „Odluke iz ciscenja nalaza"), two decisions
   * this one case holds together because they are kept in one place: the conversion of a
   * date has ONE place for every form, and a number box takes a comma as well as a dot while
   * the portal sends the dot. Until then every screen converted its own date, and a number
   * typed the way Serbian writes it never reached a screen at all: a `type="number"` box
   * reports „10,55" as empty, so the member read „10,55" in the box and „Ovo polje je
   * obavezno." under it.
   *
   * <p><b>THE DAY AND THE MONTH ARE DIFFERENT NUMBERS</b>, 16 and 01, so a door that read the
   * pieces the wrong way round answers `2027-16-01` rather than the right string by accident.
   */
  it('hands over a day as the server reads it and a number with a dot, whatever was typed', async () => {
    const user = setupUser()
    const onSubmit = vi.fn()
    renderWithI18n(<FormRenderer form={everyType} onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText(/proba.ime/), 'Vladan')
    await user.click(screen.getByLabelText(/proba.saglasnost/))
    await user.type(screen.getByLabelText(/proba.datum/), '16012027')
    await user.type(screen.getByLabelText(/proba.broj/), '10,55')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(screen.queryByText('Unesi broj.')).not.toBeInTheDocument()
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ datum: '2027-01-16', broj: '10.55' }),
      {},
    )
  })

  it('hands over a dot that was typed as a dot, and an empty optional day as nothing', async () => {
    const user = setupUser()
    const onSubmit = vi.fn()
    renderWithI18n(<FormRenderer form={everyType} onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText(/proba.ime/), 'Vladan')
    await user.click(screen.getByLabelText(/proba.saglasnost/))
    await user.type(screen.getByLabelText(/proba.broj/), '10.55')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ datum: '', broj: '10.55' }),
      {},
    )
  })

  /**
   * AND EVERYTHING THAT ANSWERS THE FORM BEFORE IT IS SENT STILL READS WHAT WAS TYPED.
   *
   * <p>The other half of the door, and the half a screen leans on without saying so. The rule
   * a screen hands in, what it refuses over the whole form, what it draws under the fields and
   * what it reads off them are all asked while the reader is still typing, in the shape on the
   * screen. `admin/AdminEvents.tsx`'s `alsoFolds` is handed THIS shape through `check` and the
   * converted one through `onSubmit`, and it is written to take both because of exactly this.
   * Moved in front of them, the door would hand a half typed day to a rule as nothing at all.
   */
  it('lets the rules of the screen read the day and the number the way they were typed', async () => {
    const user = setupUser()
    const seen: Record<string, unknown> = {}
    renderWithI18n(
      <FormRenderer
        form={everyType}
        onSubmit={vi.fn()}
        check={(values) => {
          seen.check = [values.datum, values.broj]
          return {}
        }}
        alsoRefuses={(values) => {
          seen.alsoRefuses = [values.datum, values.broj]
          return undefined
        }}
        derived={(values) => {
          seen.derived = [values.datum, values.broj]
          return []
        }}
        beneath={(values) => {
          seen.beneath = [values.datum, values.broj]
          return null
        }}
      />,
    )

    await user.type(screen.getByLabelText(/proba.ime/), 'Vladan')
    await user.click(screen.getByLabelText(/proba.saglasnost/))
    await user.type(screen.getByLabelText(/proba.datum/), '16012027')
    await user.type(screen.getByLabelText(/proba.broj/), '10,55')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    for (const reader of ['check', 'alsoRefuses', 'derived', 'beneath']) {
      expect(seen[reader], reader).toEqual(['16/01/2027', '10,55'])
    }
  })

  /**
   * THE HALF THAT ONLY AGREES WITH ANOTHER FIELD GOES THROUGH THE SAME DOOR.
   *
   * <p>`onSubmit` is handed two things since 21.09.2026 (`FormRenderer.tsx`, `Props`), and both
   * have been trimmed by one function with one definition so that two boxes holding the same
   * thing arrive holding the same thing. The door is the same promise one step further: a
   * repeated number left with its comma while the first one lost it would make the comparison
   * on the other side refuse a form that was filled in correctly. No route asks for a repeated
   * number today, so this is held on a definition made for it.
   */
  it('converts the agreeing half the way it converts the rest', async () => {
    const user = setupUser()
    const onSubmit = vi.fn()
    const twice: FormDef = {
      id: 'proba',
      titleKey: 'proba.naslov',
      submitKey: 'form.submit',
      fields: [
        { name: 'prvi', type: 'number', labelKey: 'proba.prvi' },
        { name: 'drugi', type: 'number', labelKey: 'proba.drugi', matches: 'prvi' },
      ],
    }
    renderWithI18n(<FormRenderer form={twice} onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText(/proba.prvi/), '21,1')
    await user.type(screen.getByLabelText(/proba.drugi/), '21,1')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(onSubmit).toHaveBeenCalledWith({ prvi: '21.1' }, { drugi: '21.1' })
  })

  /**
   * A NUMBER THE SERVER KEEPS WHOLE IS OFFERED DIGITS ALONE, AND REFUSES A SEPARATOR.
   *
   * <p>The coordinator's reasoning, not the owner's words: once a box took a comma, „30,5"
   * seconds would have travelled to a route that reads an `Integer` (`types.ts`, `integer`,
   * and `wholeNumbers.test.ts`, which holds the definitions to the server). The keyboard is
   * the first half of the refusal and the sentence is the second; a telephone that offered a
   * separator would be inviting the very thing the field refuses.
   */
  it('offers a whole number digits alone and refuses a separator in it', async () => {
    const user = setupUser()
    const onSubmit = vi.fn()
    const time: FormDef = {
      id: 'proba',
      titleKey: 'proba.naslov',
      submitKey: 'form.submit',
      fields: [
        { name: 'sekunde', type: 'number', labelKey: 'proba.sekunde', integer: true },
        { name: 'duzina', type: 'number', labelKey: 'proba.duzina' },
      ],
    }
    renderWithI18n(<FormRenderer form={time} onSubmit={onSubmit} />)

    expect(screen.getByLabelText(/proba.sekunde/)).toHaveAttribute('inputmode', 'numeric')
    expect(screen.getByLabelText(/proba.duzina/)).toHaveAttribute('inputmode', 'decimal')

    await user.type(screen.getByLabelText(/proba.sekunde/), '30,5')
    await user.type(screen.getByLabelText(/proba.duzina/), '21,1')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(screen.getByText('Unesi ceo broj.')).toBeVisible()
    expect(screen.getByLabelText(/proba.sekunde/)).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText(/proba.duzina/)).toHaveAttribute('aria-invalid', 'false')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  /* A form keeps all its values in one place, so unless a field is left alone
     when nothing about it changed, every letter typed redraws every field. On the
     race form, whose one select offers all twelve hundred events, that meant
     rebuilding twelve hundred options per letter, and it is what put that screen
     over the time limit on CI (GitHub run 30528720474).
   *
   * Counted here as how often a field is asked for its words, which is what a
   * redraw of it costs. Three things have to hold for the count to stay put: the
   * memo around a field, one change handler made once for the whole form, and one
   * shared empty list for a field with no choices. Undo any of the three and this
   * fails, which is the point: none of them shows up on screen. */
  it('redraws the field that was typed into and no other', async () => {
    const user = setupUser()
    let asked = 0
    const counted: FormDef = {
      ...everyType,
      fields: everyType.fields.map((field) =>
        field.name === 'ime'
          ? field
          : {
              ...field,
              get labelKey() {
                asked += 1
                return `proba.${field.name}`
              },
            },
      ),
    }

    renderWithI18n(<FormRenderer form={counted} onSubmit={vi.fn()} />)

    const once = asked
    expect(once).toBe(everyType.fields.length - 1)

    await user.type(screen.getByLabelText(/proba.ime/), 'Vladan')

    // Six letters and eight other fields: it was forty eight more than this.
    expect(asked).toBe(once)
  })

  /* The four texts the owner chose on 16.10.2026 are written with the editor and kept as Markdown
     (PDL, „Ispravke sa ekrana 16.10.2026"); `formatted` is how a definition says which. */
  it('draws a formatted box for many words as the editor, named by the field and kept as Markdown', async () => {
    const user = setupUser()
    const onSubmit = vi.fn()
    const form: FormDef = {
      id: 'proba',
      titleKey: 'proba.naslov',
      submitKey: 'form.submit',
      fields: [
        { name: 'opis', type: 'textarea', formatted: true, labelKey: 'proba.opis', hintKey: 'proba.opisPravilo', maxLength: 50, required: true },
        { name: 'beleska', type: 'textarea', labelKey: 'proba.beleska', maxLength: 50 },
      ],
    }

    renderWithI18n(<FormRenderer form={form} onSubmit={onSubmit} />)

    const editor = screen.getByRole('textbox', { name: /^proba\.opis/ })

    /* The editor, and not the plain box beside it: a box typed into that is not a `textarea`. */
    expect(editor).toHaveAttribute('contenteditable', 'true')
    expect(screen.getByRole('textbox', { name: /^proba\.beleska/ }).tagName).toBe('TEXTAREA')
    expect(editor).toHaveAttribute('aria-required', 'true')
    expect(editor).toHaveAccessibleDescription('proba.opisPravilo Još 50 znakova')
    /* Named by a span and not by a label: a label names only what a browser can label. */
    expect(screen.getByText('proba.opis').closest('label')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(editor).toHaveAttribute('aria-invalid', 'true')

    await user.type(editor, 'Reči')
    await user.click(within(screen.getByRole('group', { name: 'Oblikovanje teksta' })).getByRole('button', { name: 'Naslov' }))
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ opis: '## Reči' }), {})
  })

  it('describes a formatted box by nothing where it has no rule and no limit, and counts nothing', () => {
    /* Every definition on the portal gives its boxes a limit (`definitions.test.ts`); the renderer
       is handed a definition and is in no position to insist, so the editor has to stand without
       one as the plain box does. */
    const form: FormDef = {
      id: 'proba',
      titleKey: 'proba.naslov',
      submitKey: 'form.submit',
      fields: [{ name: 'opis', type: 'textarea', formatted: true, labelKey: 'proba.opis' }],
    }

    renderWithI18n(<FormRenderer form={form} onSubmit={vi.fn()} />)

    const editor = screen.getByRole('textbox', { name: /^proba\.opis/ })

    expect(editor).not.toHaveAttribute('aria-describedby')
    expect(screen.queryByText(/^Još \d+ znak/)).toBeNull()
  })

  it('renders the registration definition straight from JSON', () => {
    renderWithI18n(<FormRenderer form={registracija} onSubmit={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Registracija' })).toBeVisible()
    expect(screen.getByLabelText(/Veličina majice/)).toBeInTheDocument()
    /* The town, which carries the country beside it: the form used to ask for
       the two separately (owner, 11.08.2026). */
    expect(screen.getByRole('combobox', { name: /Država/i })).toBeInTheDocument()
    /* The address carries no rule since 31.08.2026: the owner kept seven of the
       sixty one and this is not one of them. What a rule looks like where one
       remains is measured in `forms/fieldHint.test.tsx`, on „Ime oca". */
    expect(screen.getByRole('button', { name: 'Pošalji prijavu' })).toBeInTheDocument()
  })
})

describe('a long box with no limit on it', () => {
  /* Nothing in the portal has one and a guard keeps it that way
     (definitions.test.ts), but the renderer is handed a definition and is in no
     position to insist. With no limit there is no room to run out of, so it
     counts nothing down and loses nothing to a paste. */
  it('counts nothing down and says nothing about a paste', async () => {
    const user = setupUser()
    renderWithI18n(<FormRenderer form={everyType} onSubmit={vi.fn()} />)

    const box = screen.getByLabelText(/proba.beleska/)

    expect(box).not.toHaveAttribute('maxlength')
    expect(box).not.toHaveAttribute('aria-describedby')

    await user.click(box)
    await user.paste('x'.repeat(5000))

    expect(box).toHaveValue('x'.repeat(5000))
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe('a value longer than the limit that was later put on its field', () => {
  /* Which happens: a record is written where nothing capped it and then opened
     on a form that caps it. The paste arithmetic has to hold there too, and it
     is the one place where a paste can change the box while taking nothing in. */
  const capped: FormDef = {
    id: 'kratko',
    titleKey: 'proba.naslov',
    submitKey: 'form.submit',
    fields: [{ name: 'beleska', type: 'textarea', labelKey: 'proba.beleska', maxLength: 10 }],
  }

  it('keeps the message about what a paste lost, though the paste took nothing in', async () => {
    const user = setupUser()
    renderWithI18n(
      <FormRenderer form={capped} onSubmit={vi.fn()} initial={{ beleska: 'x'.repeat(20) }} />,
    )

    const box = screen.getByLabelText<HTMLTextAreaElement>(/proba.beleska/)
    await user.click(box)

    /* Five characters selected in a box already twice its limit: there is no
       room, so nothing is taken in, but the selection goes all the same and a
       change follows. That change is the paste's own and must not be read as
       the writer moving on, or the message about what they just lost is put up
       and taken down inside one event. */
    box.setSelectionRange(0, 5)
    fireEvent.paste(box, { clipboardData: { getData: () => 'yyy' } })
    fireEvent.change(box, { target: { value: 'x'.repeat(15) } })

    /* And the number it says, which is what the clamp on the room is for: the
       box is ten characters over its limit, so an unclamped room is minus five,
       and the three characters brought would be reported as eight lost. Held on
       the figure, because the sentence is the same either way. */
    expect(screen.getByRole('status')).toHaveTextContent(/Nalepljeni tekst je skraćen za 3 znaka/)
  })

  it('keeps the message through a paste that fits only in part', async () => {
    /* Room for three and five brought: the box takes three, drops two, and a
       change follows carrying the three. That change is the paste's own, so the
       message about the two must survive it; read as the writer moving on, it
       goes up and comes down inside one event and nobody sees it. */
    const user = setupUser()
    renderWithI18n(
      <FormRenderer form={capped} onSubmit={vi.fn()} initial={{ beleska: 'x'.repeat(7) }} />,
    )

    const box = screen.getByLabelText<HTMLTextAreaElement>(/proba.beleska/)
    await user.click(box)

    box.setSelectionRange(7, 7)
    fireEvent.paste(box, { clipboardData: { getData: () => 'yyyyy' } })
    fireEvent.change(box, { target: { value: `${'x'.repeat(7)}yyy` } })

    expect(screen.getByRole('status')).toHaveTextContent(/Nalepljeni tekst je skraćen za 2 znaka/)
  })

  it('clears the message on the next keystroke after a refused paste', async () => {
    /* A paste into a box with no room and nothing selected is refused whole: no
       change follows it, so the flag that lets one change through must not be
       raised. Raised anyway, it would eat the writer's next keystroke and the
       message about what was lost would linger past the moment it was true. */
    const user = setupUser()
    renderWithI18n(
      <FormRenderer form={capped} onSubmit={vi.fn()} initial={{ beleska: 'x'.repeat(10) }} />,
    )

    const box = screen.getByLabelText<HTMLTextAreaElement>(/proba.beleska/)
    await user.click(box)

    /* The caret at the end and nothing selected: the box is full, so the paste
       brings three characters and takes none. */
    box.setSelectionRange(10, 10)
    fireEvent.paste(box, { clipboardData: { getData: () => 'yyy' } })

    expect(screen.getByRole('status')).toHaveTextContent(/Nalepljeni tekst je skraćen za 3 znaka/)

    /* The writer's own next change, which is the first thing that happens after
       a refused paste. */
    fireEvent.change(box, { target: { value: 'x'.repeat(9) } })

    expect(screen.getByRole('status')).not.toHaveTextContent(/Nalepljeni tekst/)
  })

  it('lets the next thing the writer does clear it', async () => {
    const user = setupUser()
    renderWithI18n(
      <FormRenderer form={capped} onSubmit={vi.fn()} initial={{ beleska: 'x'.repeat(20) }} />,
    )

    const box = screen.getByLabelText<HTMLTextAreaElement>(/proba.beleska/)
    await user.click(box)
    box.setSelectionRange(0, 5)
    fireEvent.paste(box, { clipboardData: { getData: () => 'yyy' } })
    fireEvent.change(box, { target: { value: 'x'.repeat(15) } })
    fireEvent.change(box, { target: { value: 'x'.repeat(14) } })

    /* Not empty: the box is still over its limit, so the region falls back to
       saying that, which is the other thing it is for. What has gone is the
       message about the paste. */
    expect(screen.getByRole('status')).not.toHaveTextContent(/Nalepljeni tekst/)
    expect(screen.getByRole('status')).toHaveTextContent(/granica je 10/)
  })
})

describe('a definition swapped under a form that is already on screen', () => {
  it('draws a field it is holding nothing for as empty, and does not save the word undefined', async () => {
    const smaller: FormDef = { ...grown, fields: grown.fields.slice(0, 1) }
    const sent: FormValues[] = []

    function Swapping() {
      const [form, setForm] = useState(smaller)

      return (
        <>
          <button type="button" onClick={() => setForm(grown)}>
            zameni
          </button>
          <FormRenderer form={form} onSubmit={(values) => sent.push(values)} />
        </>
      )
    }

    const user = setupUser()
    renderWithI18n(<Swapping />)

    expect(screen.queryByLabelText(/proba.dopisano/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'zameni' }))

    expect(screen.getByLabelText(/proba.dopisano/)).toHaveValue('')

    await user.type(screen.getByLabelText(/proba.ime/), 'Vladan')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    /* The half that mattered. The box looked blank either way; what is saved is
       what somebody reads back out of the record a year later. */
    expect(sent).toHaveLength(1)
    expect(sent[0]?.dopisano).toBe('')
  })
})

describe('a field the form has taken back off the screen', () => {
  const askingParent: FormDef = {
    id: 'proba',
    titleKey: 'proba.naslov',
    submitKey: 'form.submit',
    fields: [
      { name: 'datum', type: 'date', labelKey: 'proba.datum', required: true },
      {
        name: 'staratelj',
        type: 'text',
        labelKey: 'proba.dopisano',
        showWhenYoungerThan: { field: 'datum', years: 16 },
      },
    ],
  }

  it('is not sent with the rest of the form', async () => {
    /* The registration form asks for a parent's name and their relationship the
       moment a date of birth says the applicant is under sixteen, and takes both
       away again when the date is corrected. Taking a field off the screen used
       to leave its value in what was sent: enter 2015, name the parent, correct
       the year to 1990, submit, and a third party was still named in the record.
     *
       PDL P23 collects nothing that is not needed and the signature exists only
       as the legal basis for a member under sixteen, so with the basis gone the
       name has no ground to stand on. Nothing keeps it today because there is no
       database yet, which is exactly why it had to be caught now: this object is
       the contract the backend will be written against.
     *
       The test that existed watched the field leave the screen, which it always
       did. What is sent is the half nobody was looking at. */
    const sent: FormValues[] = []
    const user = setupUser()

    renderWithI18n(
      <FormRenderer
        form={askingParent}
        onSubmit={(values) => {
          sent.push(values)
        }}
      />,
    )

    const birth = screen.getByLabelText(/proba.datum/)

    await user.type(birth, '01012015')
    await user.type(screen.getByLabelText(/proba.dopisano/), 'Milena Đurišić')

    await user.clear(birth)
    await user.type(birth, '01011990')

    expect(screen.queryByLabelText(/proba.dopisano/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(sent).toHaveLength(1)
    expect(sent[0]).not.toHaveProperty('staratelj')
  })

  it('takes a field that only agrees with another one out of what is sent', async () => {
    /* A repeated password carries nothing of its own: whether the two match is a
       rule of the form, answered here, and not a fact a backend is owed. It was
       going out in the body beside the first one, so the secret travelled twice
       and had a second place to end up in a proxy log or a crash report. */
    const sent: FormValues[] = []
    const user = setupUser()
    const twice: FormDef = {
      id: 'proba',
      titleKey: 'proba.naslov',
      submitKey: 'form.submit',
      fields: [
        { name: 'lozinka', type: 'password', labelKey: 'proba.lozinka', required: true },
        {
          name: 'lozinkaOpet',
          type: 'password',
          labelKey: 'proba.dopisano',
          required: true,
          matches: 'lozinka',
        },
      ],
    }

    renderWithI18n(
      <FormRenderer
        form={twice}
        onSubmit={(values) => {
          sent.push(values)
        }}
      />,
    )

    await user.type(screen.getByLabelText(/proba.lozinka/), 'trkacka2027')
    await user.type(screen.getByLabelText(/proba.dopisano/), 'trkacka2027')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(sent).toHaveLength(1)
    expect(sent[0]?.lozinka).toBe('trkacka2027')
    expect(sent[0]).not.toHaveProperty('lozinkaOpet')
  })

  it('is still sent while it is on the screen', async () => {
    /* The other half, so the fix cannot be „send nothing conditional". A parent
       named by somebody who really is under sixteen is the whole point of the
       field. */
    const sent: FormValues[] = []
    const user = setupUser()

    renderWithI18n(
      <FormRenderer
        form={askingParent}
        onSubmit={(values) => {
          sent.push(values)
        }}
      />,
    )

    await user.type(screen.getByLabelText(/proba.datum/), '01012015')
    await user.type(screen.getByLabelText(/proba.dopisano/), 'Milena Đurišić')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(sent).toHaveLength(1)
    expect(sent[0]?.staratelj).toBe('Milena Đurišić')
  })

  it('takes with it the value it was writing beside itself', async () => {
    /* A place field writes two values: the town into its own name and the
       country the town came with into another, which has no field of its own to
       be found under. Leaving out only what the definition names therefore left
       the country standing after its town had gone.
     *
       Nothing on the portal draws that arrangement today, since the one form
       with a conditional field has no place field in it. The fault was built the
       moment the country was let through by name, which is why it is closed
       while it is still cheap. */
    const sent: FormValues[] = []
    const user = setupUser()
    const conditionalPlace: FormDef = {
      id: 'proba',
      titleKey: 'proba.naslov',
      submitKey: 'form.submit',
      fields: [
        { name: 'datum', type: 'date', labelKey: 'proba.datum', required: true },
        {
          name: 'mesto',
          type: 'place',
          labelKey: 'proba.mesto',
          showWhenYoungerThan: { field: 'datum', years: 16 },
        },
      ],
    }

    renderWithI18n(
      <FormRenderer
        form={conditionalPlace}
        onSubmit={(values) => {
          sent.push(values)
        }}
      />,
    )

    const birth = screen.getByLabelText(/proba.datum/)

    await user.type(birth, '01012015')
    await user.type(screen.getByLabelText(/proba.mesto/), 'Beograd')

    await user.clear(birth)
    await user.type(birth, '01011990')

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(sent).toHaveLength(1)
    expect(sent[0]).not.toHaveProperty('mesto')
    expect(sent[0]).not.toHaveProperty('country')
  })
})

describe('a field asked of everybody and demanded of some', () => {
  const asking: FormDef = {
    id: 'proba',
    titleKey: 'proba.naslov',
    submitKey: 'form.submit',
    fields: [
      { name: 'datum', type: 'date', labelKey: 'proba.datum', required: true },
      {
        name: 'dokument',
        type: 'text',
        labelKey: 'proba.dopisano',
        required: true,
        optionalWhenYoungerThan: { field: 'datum', years: 16 },
      },
    ],
  }

  it('takes the star off the field it will not demand, and puts it back', async () => {
    /* The screen half of the rule, which nothing measured: removing `asAsked` from the
       renderer left the whole suite green while a fifteen year old saw a star and
       `aria-required` on a document they cannot have. The star is precisely what makes a
       parent type their own number, which is the harm the rule exists to prevent, so the
       screen and the validation saying different things is not a cosmetic difference. */
    const user = setupUser()

    renderWithI18n(<FormRenderer form={asking} onSubmit={() => {}} />)

    const birth = screen.getByLabelText(/proba.datum/)
    const document_ = () => screen.getByLabelText(/proba.dopisano/)
    /* And the star itself, not only what a screen reader is told. The first version of
       this test asked for `aria-required` alone, under a name about the star and a
       comment saying the star is what makes a parent type their own number: a review
       drew the star from the written definition instead of from `asAsked`, and the test
       stayed green while a fifteen year old saw it. */
    const star = () => starOn('proba.dopisano')

    expect(document_(), 'demanded while the date says nothing').toHaveAttribute(
      'aria-required',
      'true',
    )
    expect(star(), 'no star while the date says nothing').not.toBeNull()

    await user.type(birth, '01012015')

    expect(document_(), 'still demanded of a child').not.toHaveAttribute('aria-required')
    expect(star(), 'a child is still shown the star').toBeNull()

    await user.clear(birth)
    await user.type(birth, '01011990')

    expect(document_(), 'no longer demanded of an adult').toHaveAttribute('aria-required', 'true')
    expect(star(), 'an adult is no longer shown the star').not.toBeNull()
  })
})

/* A form whose list fills a group of buttons and a town, which no list on the
 * portal does today. It is here because the lock was written on `shared`, and the
 * two kinds of control that do not use `shared` were locked in name only: the form
 * said the value cannot be changed and it could. */
const fillsEverything: FormDef = {
  id: 'proba',
  titleKey: 'proba.naslov',
  submitKey: 'form.submit',
  fields: [
    { name: 'trka', type: 'text', labelKey: 'proba.trka' },
    {
      name: 'izbor',
      type: 'choice',
      labelKey: 'proba.izbor',
      options: [
        { value: 'da', labelKey: 'proba.da' },
        { value: 'ne', labelKey: 'proba.ne' },
      ],
    },
    { name: 'mesto', type: 'place', labelKey: 'proba.mesto' },
  ],
}

/* The same shape, with an ordinary box among the filled fields: `fillsEverything`
 * above holds the two kinds of control that do **not** come from the renderer's
 * shared set, and this one holds the kind that does. */
const fillsABox: FormDef = {
  id: 'proba',
  titleKey: 'proba.naslov',
  submitKey: 'form.submit',
  fields: [
    { name: 'trka', type: 'text', labelKey: 'proba.trka' },
    { name: 'dopisano', type: 'text', labelKey: 'proba.dopisano' },
    /* The other kind that is handed the shared object across a component boundary
       rather than spread onto an element here. No form on the portal locks a long
       box today, and that is the point: what holds a branch is a case, not the
       absence of a caller. */
    { name: 'prica', type: 'textarea', labelKey: 'proba.prica' },
  ],
}

describe('a box the portal filled in from a list', () => {
  it('looks held as well as being held, and only once it is', async () => {
    /* On `unos-rezultata` a chosen race locks four boxes: the day, the length, the
       climb and the fall. Three of them come from here, out of one shared set of
       properties, and those three have worn the portal's dress for a held control
       since 28.08.2026. The fourth, the day, is drawn by `DatePicker.tsx` from its
       own class and wore nothing until 29.08.2026, which is the fault that made
       this whole change: measured in Chrome over the built stylesheet, the locked
       date differed from a live date in nothing while the locked number beside it
       differed in its ground and its cursor.

       Written here and not only over the class name, because a sweep that says
       „nobody writes this class by hand" cannot say „this control asks for it": a
       control drawn with a bare `field__control` passes such a sweep in silence,
       which is exactly what `DatePicker.tsx` did. Found by a review on 29.08.2026,
       which pointed out that deleting the old guard had left these three boxes with
       none at all in either direction.

       Both directions, in one case, because they are the same fault told two ways:
       a dress that never arrives leaves a held box looking live, and a dress that
       is always there makes every live box on the portal look held. */
    const user = setupUser()

    renderWithI18n(
      <FormRenderer
        form={fillsABox}
        suggests={{
          trka: [
            {
              id: 'jedna',
              value: 'Probna trka',
              said: 'Probna trka – 19.04.2026. – 42,2 km',
              fills: { dopisano: '42,2' },
            },
          ],
        }}
        onSubmit={() => undefined}
      />,
    )

    const box = () => screen.getByLabelText(/proba.dopisano/)
    /* Every kind this form draws, because the dress reaches each of them by a
       different road: `trka` through `Suggesting` and `prica` through `LongBox`,
       which carry the shared object across a component boundary, and `dopisano`
       spread onto its element here.

       Three of the ten roads the dress travels. The other seven are asked in
       `held.test.tsx`, over a form that draws every one of them at once: the select,
       the country, the picture and the confirmation, which take the shared object
       where it is spread here, and the date, the town and the country beside the
       town, which are drawn by components of their own that write the class
       themselves. `choice` travels none of them, which is why it is not there
       either: a group of radio buttons wears no `field__control` at all and is held
       by `aria-disabled` alone, and that is asked over `fillsEverything` below. */
    const all = () => [
      screen.getByLabelText(/proba.trka/),
      box(),
      screen.getByLabelText(/proba.prica/),
    ]

    for (const one of all()) {
      expect(one, `${one.tagName} nobody has filled in is dressed as a held one`).not.toHaveClass(
        'field__control--held',
      )
    }

    await user.type(screen.getByLabelText(/proba.trka/), 'pr')
    await user.click(screen.getByRole('button', { name: /Probna trka/ }))

    expect(box(), 'the box the portal filled in still looks live').toHaveClass(
      'field__control',
      'field__control--held',
    )
    /* And held rather than switched off, which is the reason the dress has to exist
       at all: `disabled` would have said this by taking the box out of the
       keyboard's path. */
    expect(box()).toHaveAttribute('aria-disabled', 'true')
    expect(box()).not.toBeDisabled()
  })
})

describe('a field filled from a list', () => {
  it('dresses a held box that is drawn through its own list of suggestions', async () => {
    /* `shared` reaches seven kinds of control, and a case that asks one of them
       says nothing about the other six. Found by a review on 29.08.2026: with
       `Suggesting` handed a bare `field__control` instead of the shared set, the
       whole suite stayed green, and this is not a shape nobody draws — on
       `unos-rezultata` a member correcting a result has `raceName` held (owner,
       27.08.2026: „sve osim trke"), and `raceName` is the one field on the portal
       with a list, so it is drawn here and nowhere else.

       Two branches hand the object across a component boundary rather than
       spreading it onto an element, and both are asked here: `Suggesting` for the
       race, `LongBox` for the long one. A review on 29.08.2026 found the second, and
       found the sentence that had claimed there was only one.

       The branches that spread the object themselves are **not** held by that: a
       review the same day wrote `className` after the spread on the select and
       watched the whole suite stay green. There are **five** of them, and all five
       are asked in `held.test.tsx` — the select, the country, the confirmation, the
       picture, and the plain `<input {...boxFor(field)}>` that draws `text`, `email`,
       `password` and `number` alike. The picture was left out until 29.08.2026, when
       a review wrote `className="field__control"` after the spread on it and the
       whole suite stayed green; the plain box was miscounted as four branches
       instead of five in this very sentence, and was measured held for the first
       time later the same day. So are the three drawn by components of their own,
       which never see the object at all: the date, the town and the country beside
       the town. */
    renderWithI18n(
      <FormRenderer
        form={fillsABox}
        fixed={['trka', 'prica']}
        suggests={{
          trka: [
            {
              id: 'jedna',
              value: 'Probna trka',
              said: 'Probna trka – 19.04.2026. – 42,2 km',
              fills: { dopisano: '42,2' },
            },
          ],
        }}
        onSubmit={() => undefined}
      />,
    )

    for (const one of [screen.getByLabelText(/proba.trka/), screen.getByLabelText(/proba.prica/)]) {
      expect(one, `a held ${one.tagName} is dressed as a live one`).toHaveClass(
        'field__control',
        'field__control--held',
      )
      expect(one).toHaveAttribute('aria-disabled', 'true')
      expect(one).not.toBeDisabled()
    }

    /* And the box beside them, which nothing locked, is not wearing it. Both ways in
       one case, because a dress that is always there is the same fault backwards:
       every live box on the portal would read as an answer somebody else wrote.
       Found by a review on 29.08.2026, which mutated one of these branches to dress
       everything and watched all 2291 cases stay green. */
    expect(
      screen.getByLabelText(/proba.dopisano/),
      'a box nothing locked is dressed as a held one',
    ).not.toHaveClass('field__control--held')
  })

  it('is locked whatever kind of control it is drawn as', async () => {
    const user = setupUser()

    renderWithI18n(
      <FormRenderer
        form={fillsEverything}
        suggests={{
          trka: [
            {
              id: 'jedna',
              value: 'Probna trka',
              said: 'Probna trka – 19.04.2026. – 42,2 km',
              fills: { izbor: 'da', mesto: 'Beograd' },
            },
          ],
        }}
        onSubmit={() => undefined}
      />,
    )

    await user.type(screen.getByLabelText(/proba.trka/), 'pr')
    await user.click(screen.getByRole('button', { name: /Probna trka/ }))

    /* Every button of the group, not the group: being held is a property of a
       control and a group of radio buttons is not one. */
    for (const one of screen.getAllByRole('radio')) {
      expect(one, 'a button of the group is not said to be held').toHaveAttribute(
        'aria-disabled',
        'true',
      )
      expect(one, 'a button of the group is out of the keyboard\'s path').not.toBeDisabled()
    }

    /* A radio has no `readOnly`, so what refuses it is the change itself. */
    await user.click(must(screen.getAllByRole('radio')[1], 'the other answer'))

    expect(
      must(screen.getAllByRole('radio')[1], 'the other answer'),
      'a held group took an answer it was not given',
    ).not.toBeChecked()

    const town = screen.getByLabelText(/proba.mesto/)

    expect(town, 'the town is not said to be held').toHaveAttribute('aria-disabled', 'true')
    expect(town, 'the town still takes typing').toHaveAttribute('readonly')
    expect(town, "the town is out of the keyboard's path").not.toBeDisabled()
  })
})

/* Two obligatory fields, one of them typed against a list. What it is for is the
 * difference between „this field is answered" and „the form is answered". */
const askedAndAsked: FormDef = {
  id: 'proba',
  titleKey: 'proba.naslov',
  submitKey: 'form.submit',
  fields: [
    { name: 'trka', type: 'text', labelKey: 'proba.trka', required: true },
    { name: 'drugo', type: 'text', labelKey: 'proba.drugo', required: true },
  ],
}

describe('a list to type against, on a form that opens already filled in', () => {
  /** The same form the lock test uses, with a value in the box from the start. */
  function opened(initial: FormValues) {
    renderWithI18n(
      <FormRenderer
        form={fillsEverything}
        initial={initial}
        suggests={{
          trka: [
            {
              id: 'jedna',
              value: 'Probna trka',
              said: 'Probna trka – 19.04.2026. – 42,2 km',
              fills: { izbor: 'da', mesto: 'Beograd' },
            },
          ],
        }}
        onSubmit={() => undefined}
      />,
    )
  }

  it('says nothing until somebody types', async () => {
    /* Measured 23.08.2026: derived from the value alone, the list opened by itself
       on the form a member reaches by pressing „Ispravi i pošalji ponovo" on a
       refused result. Eight rows stood over the fields under the box and the live
       region said „8 trka iz kalendara odgovara" to somebody who had typed
       nothing. */
    opened({ trka: 'Probna trka' })

    expect(screen.queryByRole('button', { name: /Probna trka/ })).toBeNull()
    expect(screen.getAllByRole('status').map((one) => one.textContent)).not.toContain(
      '1 trka iz kalendara odgovara',
    )
  })

  it('opens on the first letter typed into it, and closes on the way out', async () => {
    /* The other half: shut is where it starts and not where it stays. And it
       closes when the cursor leaves, because it stands over the fields under the
       box: a list left open while the cursor walks past it hides the box it lands
       on (WCAG 2.2 SC 2.4.11). */
    const user = setupUser()

    opened({})

    await user.type(screen.getByLabelText(/proba.trka/), 'pr')

    expect(screen.getByRole('button', { name: /Probna trka/ })).toBeVisible()

    await user.tab()
    await user.tab()

    expect(screen.queryByRole('button', { name: /Probna trka/ })).toBeNull()
  })
})

describe('the errors a form is holding while somebody types', () => {
  it('lose only the fields that were touched, and not the whole form', async () => {
    /* Measured 23.08.2026: one letter typed into a field with a list took away
       nine messages and the summary over them, while the same letter typed into
       any other field took away one. A reader walking the summary lost it on
       touching the first field and had to send the form unfinished again to get it
       back (WCAG 2.2 SC 3.3.1). */
    const user = setupUser()

    renderWithI18n(
      <FormRenderer
        form={askedAndAsked}
        suggests={{ trka: [{ id: 'a', value: 'Probna', said: 'Probna', fills: {} }] }}
        onSubmit={() => undefined}
      />,
    )

    await user.click(screen.getByRole('button', { name: sr.form.submit }))

    expect(screen.getAllByText(sr.form.errors.required)).toHaveLength(2)

    await user.type(screen.getByLabelText(/proba.trka/), 'p')

    expect(screen.getAllByText(sr.form.errors.required), 'the other field lost its error too')
      .toHaveLength(1)
    /* ~~And the summary above the form went with it.~~ There is no summary since
       28.09.2026. What has to survive instead is the mark the cursor is found by: the
       field nobody touched is still `aria-invalid`, so the next refused press still
       has somewhere to go. Without this the case would say only that a sentence is on
       the screen, and a sentence with nothing marked behind it is a form the keyboard
       cannot get back into. */
    expect(screen.getByLabelText(/proba.drugo/), 'the field nobody touched lost its mark')
      .toHaveAttribute('aria-invalid', 'true')
  })
})

/* A form on which nothing is obligatory as it is written, and one field becomes
 * obligatory once another is answered. Nothing on the portal is built this way
 * today, which is why the second of the two faults below could not be reached
 * through the content and is measured here instead.
 *
 * The first one can be, and is, on the real content: `unos-rezultata` and
 * `prijava-sa-trke` both ask for a link that a picture frees (the rulebook's article „Dokazi"), and
 * `pages/member/newResult.test.tsx` measures both directions of it there, while
 * `pages/Registration.test.tsx` measures the third rule, `optionalWhenYoungerThan`,
 * on the real registration. Those are the guards that hold the arrangement; what is
 * held here is the case the content cannot reach, and the first is kept beside it so
 * the pair reads as a pair rather than as one fault with a stray half.
 *
 * Said plainly after a round on 23.08.2026: the reason written here for a while, that
 * a fix „kept out of the PR that found it" made a made-up form the only road, was not
 * true of the fix that landed, and the `PENDING.md` entry it quoted was closed the
 * same day. */
const askedByAnswer: FormDef = {
  id: 'proba',
  titleKey: 'proba.naslov',
  submitKey: 'form.submit',
  fields: [
    { name: 'slika', type: 'photo', labelKey: 'proba.slika' },
    {
      name: 'rec',
      type: 'text',
      labelKey: 'proba.rec',
      requiredWhenFilled: { field: 'slika' },
    },
  ],
}

/* And the other way round: obligatory as written, and let go once a picture
 * arrives, which is what the rulebook's article „Dokazi" says about the link to the official results. */
const freedByPicture: FormDef = {
  id: 'proba',
  titleKey: 'proba.naslov',
  submitKey: 'form.submit',
  fields: [
    {
      name: 'veza',
      type: 'text',
      labelKey: 'proba.veza',
      required: true,
      /* A shape as well as a demand, because the two are what the filter has to
         tell apart: one goes with the demand and the other does not. */
      pattern: '^https?://.+',
      optionalWhenFilled: { field: 'slika' },
    },
    { name: 'slika', type: 'photo', labelKey: 'proba.slika' },
  ],
}

/** A picture chosen in the box of that name. */
async function attach(user: ReturnType<typeof setupUser>) {
  await user.upload(
    screen.getByLabelText(/proba.slika/),
    new File(['proba'], 'dokaz.jpg', { type: 'image/jpeg' }),
  )
}

describe('the star that only another answer brings', () => {
  it('is drawn, and told to a reader, once the other answer is given', async () => {
    /* Recorded 22.08.2026: a form whose only star arrives from another answer.
       The sentence that explained the star went on 16.10.2026, so what is held
       here is the star itself and `aria-required` beside it, both arriving with
       the picture. */
    const user = setupUser()

    renderWithI18n(<FormRenderer form={askedByAnswer} onSubmit={() => undefined} />)

    expect(screen.getByLabelText(/proba.rec/)).not.toHaveAttribute('aria-required')
    expect(document.querySelectorAll('.field__required')).toHaveLength(0)

    await attach(user)

    expect(screen.getByLabelText(/proba.rec/)).toHaveAttribute('aria-required', 'true')
    expect(document.querySelectorAll('.field__required')).toHaveLength(1)
  })
})

describe('an error that says a field is obligatory', () => {
  it('goes when the form stops asking for that field', async () => {
    /* Recorded 22.08.2026: a member sends the form without the link, is told the
       link is obligatory, and then attaches a picture, which by the rulebook's article „Dokazi" lets the
       link go. The star and `aria-required` went; the red line under the box and
       the entry in the summary stayed, so the screen said in one breath that the
       field need not be answered and that it is wrong to have left it. */
    const user = setupUser()

    renderWithI18n(<FormRenderer form={freedByPicture} onSubmit={() => undefined} />)

    await user.click(screen.getByRole('button', { name: sr.form.submit }))

    expect(screen.getByText(sr.form.errors.required)).toBeVisible()
    /* ~~And an entry for it in the summary above the form.~~ The summary went on
       28.09.2026; the mark it was drawn from is what the case reads now, and it is
       also what the cursor is found by. */
    expect(screen.getByLabelText(/proba.veza/)).toHaveAttribute('aria-invalid', 'true')

    await attach(user)

    expect(screen.getByLabelText(/proba.veza/), 'the field is still said to be obligatory')
      .not.toHaveAttribute('aria-required')
    expect(screen.queryByText(sr.form.errors.required), 'the message stayed').toBeNull()
    expect(screen.getByLabelText(/proba.veza/), 'the mark stayed under a freed field')
      .toHaveAttribute('aria-invalid', 'false')
  })

  it('stays where the field is still obligatory', async () => {
    /* The other direction, and the half that would be lost by simply emptying the
       errors: a field nothing has freed is still refused, and still says so. */
    const user = setupUser()

    renderWithI18n(<FormRenderer form={freedByPicture} onSubmit={() => undefined} />)

    await user.click(screen.getByRole('button', { name: sr.form.submit }))
    await user.type(screen.getByLabelText(/proba.veza/), 'a')
    await user.clear(screen.getByLabelText(/proba.veza/))
    await user.click(screen.getByRole('button', { name: sr.form.submit }))

    expect(screen.getByText(sr.form.errors.required)).toBeVisible()
  })
})

describe('an error that is not about a field being obligatory', () => {
  it('stays after the form stops asking for that field', async () => {
    /* The half the comment over `shown` promises and nothing measured until
     23.08.2026: „a badly written address is still a badly written address". Read
     through a filter that dropped every error of a field the form no longer
     asks for, a member who typed `trka.rs/rezultati` and then attached a picture
     would press Pošalji and see nothing happen at all: the form refuses, because
     the shape is still wrong, and says so nowhere. */
    const user = setupUser()
    const sent: FormValues[] = []

    renderWithI18n(<FormRenderer form={freedByPicture} onSubmit={(one) => sent.push(one)} />)

    await user.type(screen.getByLabelText(/proba.veza/), 'trka.rs/rezultati')
    await user.click(screen.getByRole('button', { name: sr.form.submit }))

    expect(screen.getByText(sr.form.errors.pattern)).toBeVisible()

    await attach(user)

    /* No longer obligatory: the star is gone. Still wrong: the message is not. */
    expect(screen.getByLabelText(/proba.veza/)).not.toHaveAttribute('aria-required')
    expect(screen.getByText(sr.form.errors.pattern), 'the shape stopped being wrong')
      .toBeVisible()

    await user.click(screen.getByRole('button', { name: sr.form.submit }))

    expect(sent, 'the form was sent with an address it refuses').toEqual([])
  })
})

describe('the star, once the last field that asked for it is freed', () => {
  it('goes with it', async () => {
    /* The other direction of the same reading. `freedByPicture` has exactly one
       obligatory field and a picture lets it go, so attaching one takes the last
       star off the form, and `aria-required` with it. */
    const user = setupUser()

    renderWithI18n(<FormRenderer form={freedByPicture} onSubmit={() => undefined} />)

    expect(document.querySelectorAll('.field__required')).toHaveLength(1)
    expect(screen.getByLabelText(/proba.veza/)).toHaveAttribute('aria-required', 'true')

    await attach(user)

    expect(document.querySelectorAll('.field__required')).toHaveLength(0)
    expect(screen.getByLabelText(/proba.veza/)).not.toHaveAttribute('aria-required')
  })
})

/**
 * THE SECOND ARGUMENT `onSubmit` IS HANDED, AND THE FLOOR THAT KEEPS IT FROM REACHING
 * ANY FORM THAT DID NOT ASK FOR IT.
 *
 * <p><b>Why the argument exists.</b> `onScreen` drops every field carrying `matches`,
 * because a secret sent twice is a second home for it. `/api/registration` nevertheless
 * asks for `passwordRepeat` by name, so with one argument this component could not build
 * a body that route accepts. Copying the first password into the second was weighed and
 * refused: the server's comparison would become theatre, and `NewPassword.tsx` calls
 * that very move a mistake in as many words.
 *
 * <p><b>Why a floor, when the argument is additive.</b> Additive is an argument about
 * the type, and the question somebody will ask in a year is about behaviour: does any
 * form this portal draws now send something it did not send before. That is asked here
 * of `FORMS` - every definition the folder holds, which is itself held to the folder by
 * `definitions.test.ts` - rather than of a list written out by hand.
 */
describe('what a form hands over beside what it sends', () => {
  const agreeingForm: FormDef = {
    id: 'proba',
    titleKey: 'proba.naslov',
    submitKey: 'form.submit',
    fields: [
      { name: 'lozinka', type: 'password', labelKey: 'proba.lozinka', required: true },
      {
        name: 'ponovo',
        type: 'password',
        labelKey: 'proba.ponovo',
        matches: 'lozinka',
        required: true,
      },
    ],
  }

  const plainForm: FormDef = {
    id: 'proba',
    titleKey: 'proba.naslov',
    submitKey: 'form.submit',
    fields: [{ name: 'ime', type: 'text', labelKey: 'proba.ime', required: true }],
  }

  it('hands over the field that only agrees, under its own name and with its own value', async () => {
    /* WHAT IS MEASURED HERE IS THE SPLIT ITSELF: the agreeing field is NOT in the first
       argument and IS in the second. Asked of the registration screen instead, it could
       not be: a form refuses to submit until the two agree, so there the two values are
       one value and a body built from either source looks the same. That is a real
       boundary and it is written down in the pull request rather than papered over; what
       can be measured is measured, and it is measured here, where the two arguments are
       two objects and the difference between them is visible. */
    const onSubmit = vi.fn()
    const user = setupUser()
    renderWithI18n(<FormRenderer form={agreeingForm} onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText('proba.lozinka'), 'ista-lozinka')
    await user.type(screen.getByLabelText('proba.ponovo'), 'ista-lozinka')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0]?.[0]).toEqual({ lozinka: 'ista-lozinka' })
    expect(onSubmit.mock.calls[0]?.[1]).toEqual({ ponovo: 'ista-lozinka' })
  })

  it('hands over nothing at all for a form with no such field', async () => {
    /* The default, and the reason no other screen on the portal is moved by this: eleven
       of the twelve definitions are this shape, so their second argument is an empty
       object and a handler that never reads it sees exactly what it saw before. */
    const onSubmit = vi.fn()
    const user = setupUser()
    renderWithI18n(<FormRenderer form={plainForm} onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText('proba.ime'), 'Vladan')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0]?.[1]).toEqual({})
  })

  it('is the registration alone, out of every form this portal draws, that has one', () => {
    /* THE FLOOR, AND IT IS A QUERY OVER THE SOURCE OF TRUTH RATHER THAN A LIST. `FORMS`
       is every definition the folder holds - a file added and not read there is a form
       nothing can draw, which `definitions.test.ts` already holds - so a thirteenth form
       that grows a field of this kind turns this red on the day it is written, instead of
       quietly starting to send a repeated secret to whatever route it posts to.
     *
       Written as the whole map and not as „registracija has one", so the answer says
       which forms have such a field rather than only whether one of them does. */
    const withAgreeing = Object.fromEntries(
      Object.entries(FORMS).map(([file, form]) => [
        file,
        form.fields.filter((field) => field.matches !== undefined).map((field) => field.name),
      ]),
    )

    expect(withAgreeing).toEqual({
      'admin-cena.form.json': [],
      'admin-clan.form.json': [],
      'admin-dogadjaj.form.json': [],
      'admin-liga.form.json': [],
      'admin-moderator.form.json': [],
      'admin-sponzor.form.json': [],
      'admin-strana.form.json': [],
      'admin-tim.form.json': [],
      'admin-trka.form.json': [],
      'predlog-tima.form.json': [],
      'prijava-sa-trke.form.json': [],
      'profil.form.json': [],
      'registracija.form.json': ['passwordRepeat'],
      'unos-rezultata.form.json': [],
    })
  })

  it('leaves out a field that only agrees and was never shown', async () => {
    /* A field nobody was shown is a field nobody typed, so handing its empty value over
       would let a screen send an agreement that was never made. The visibility question
       `onScreen` asks of every other field is asked of these too. */
    const hidden: FormDef = {
      id: 'proba',
      titleKey: 'proba.naslov',
      submitKey: 'form.submit',
      fields: [
        { name: 'rodjen', type: 'date', labelKey: 'proba.datum', required: true },
        { name: 'lozinka', type: 'password', labelKey: 'proba.lozinka' },
        {
          name: 'ponovo',
          type: 'password',
          labelKey: 'proba.ponovo',
          matches: 'lozinka',
          showWhenYoungerThan: { field: 'rodjen', years: 16 },
        },
      ],
    }
    const onSubmit = vi.fn()
    const user = setupUser()
    renderWithI18n(<FormRenderer form={hidden} onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText('proba.datum'), '12041985')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0]?.[1]).toEqual({})
  })
})

/**
 * THE BUTTON THAT SENDS, WHILE THE SCREEN SAYS A SEND OF ITS OWN IS OUT (`sendIsHeld` and `sendIsOut`;
 * owner, 05.10.2026, chosen between offered outcomes; PDL, P6, „Dok čuvanje događaja traje", the last
 * decision of the block; the wording was offered to him and the choice is his).
 *
 * <p>What the events do with it, from the press to the last answer, is asked of the real screen
 * (`pages/admin/saveWhileSaving.test.tsx`). What is asked HERE is what only the renderer can be asked,
 * with the two facts handed in by hand: the attribute, the refusal, and which of the two facts each of
 * them reads.
 *
 * <p><b>The press is refused off the ref and the word is drawn off the state, and a case for each
 * direction is what tells the two apart.</b> A ref already true with a render that does not know it yet
 * is the tick the send began in; a render that still says „held" with the ref already let go of is the
 * tick after the last answer. A refusal that read the render would pass the first of them through and
 * hold the second back, and nothing a reader sees tells a press in either tick from a press after it,
 * which is why this cannot be asked of the screen.
 */
describe('the button that sends, while the screen says its send is out', () => {
  const asked: FormDef = {
    id: 'proba',
    titleKey: 'proba.naslov',
    submitKey: 'form.submit',
    fields: [{ name: 'ime', type: 'text', labelKey: 'proba.ime', required: true }],
  }

  /** The ref a screen sets in the tick its send begins in, as the plain object it is. */
  const refOf = (out: boolean): { current: boolean } => ({ current: out })

  it('is told off and not switched off while it is held, and the dress of a held control reaches it', () => {
    renderWithI18n(<FormRenderer form={asked} onSubmit={vi.fn()} sendIsHeld />)

    const held = screen.getByRole('button', { name: 'Sačuvaj' })

    expect(held).toHaveAttribute('aria-disabled', 'true')
    /* Told off and not switched off: the focus the press gave it stays on it. A button that is
       `disabled` cannot take the focus at all. */
    held.focus()
    expect(document.activeElement).toBe(held)
    /* The rule the sheet dresses it by is the rule this button matches, and it carries no style of its
       own that a sheet could not outweigh (`formStyle.test.ts` holds what the rule says). */
    expect(held.matches(".form__submit[aria-disabled='true']")).toBe(true)
    expect(held.getAttribute('style')).toBeNull()
  })

  it('carries no such word at all when it is not held', () => {
    renderWithI18n(<FormRenderer form={asked} onSubmit={vi.fn()} />)

    const live = screen.getByRole('button', { name: 'Sačuvaj' })

    /* `undefined` and not `false`: a control that waits for nothing carries no `aria-disabled`, and the
       dress is written against `[aria-disabled='true']`, so `"false"` would be a word with no meaning
       on a button that is not held. */
    expect(live).not.toHaveAttribute('aria-disabled')
    expect(live.matches(".form__submit[aria-disabled='true']")).toBe(false)
  })

  it('is not asked anything when the ref says a send is out, though the render does not know it yet', async () => {
    const user = setupUser()
    const onSubmit = vi.fn()
    const check = vi.fn(() => ({}))
    const alsoRefuses = vi.fn(() => undefined)

    renderWithI18n(
      <FormRenderer
        form={asked}
        onSubmit={onSubmit}
        check={check}
        alsoRefuses={alsoRefuses}
        sendIsHeld={false}
        sendIsOut={refOf(true)}
      />,
    )

    /* A form that is complete, so only the refusal can be what stops it. */
    await user.type(screen.getByLabelText(/proba.ime/), 'Vladan')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(check, 'the screen\'s own rule was asked').not.toHaveBeenCalled()
    expect(alsoRefuses, 'the screen\'s refusal over the whole form was asked').not.toHaveBeenCalled()

    /* And the rules of the definition are above it too: the field is emptied and the press says
       nothing about it, not a sentence and not a mark, and the cursor stays where the press left it. */
    await user.clear(screen.getByLabelText(/proba.ime/))
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(screen.queryByText('Ovo polje je obavezno.')).toBeNull()
    expect(document.querySelector('[aria-invalid="true"]')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Sačuvaj' }))
  })

  it('keeps the browser from sending the form itself when it refuses a press', () => {
    renderWithI18n(
      <FormRenderer form={asked} onSubmit={vi.fn()} sendIsOut={refOf(true)} />,
    )

    /* `fireEvent` answers whether the event was left alone: false is a default action that was
       prevented. A refusal that returned before that line would let the browser submit the form to its
       own address and load the page again, in the middle of a send. */
    expect(fireEvent.submit(screen.getByRole('form'))).toBe(false)
  })

  it('is asked everything once the ref is let go of, though the render still says it is held', async () => {
    const user = setupUser()
    const onSubmit = vi.fn()
    const check = vi.fn(() => ({}))

    renderWithI18n(
      <FormRenderer
        form={asked}
        onSubmit={onSubmit}
        check={check}
        sendIsHeld
        sendIsOut={refOf(false)}
      />,
    )

    await user.type(screen.getByLabelText(/proba.ime/), 'Vladan')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(check).toHaveBeenCalledTimes(1)
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('is asked everything by a form that was handed neither', async () => {
    const user = setupUser()
    const onSubmit = vi.fn()
    const check = vi.fn(() => ({}))

    renderWithI18n(<FormRenderer form={asked} onSubmit={onSubmit} check={check} />)

    await user.type(screen.getByLabelText(/proba.ime/), 'Vladan')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(check).toHaveBeenCalledTimes(1)
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })
})

/**
 * A FIELD THAT NAMES A WIDTH IS AS MANY COLUMNS AS IT NAMES (owner, 17.10.2026, of the event form:
 * „Naziv zauzima dve trećine reda, a Vrsta jednu").
 *
 * <p>Asked of a form that declares NO columns of its own, because `columns` is a floor and a form
 * that declares three hides whether the row was counted: the name (two) and the kind (one) are three
 * either way. Here the row is as wide as the fields on it, so counting a `span` as one is a row of
 * two, and a stylesheet that gives the field two columns of a grid with two is a grid that invents
 * a third.
 */
describe('a field that is two columns wide', () => {
  const kindWords = [{ value: 'race', labelKey: 'proba.trka' }]
  const wide: FormDef = {
    id: 'proba',
    titleKey: 'proba.naslov',
    submitKey: 'form.submit',
    fields: [
      { name: 'ime', type: 'text', labelKey: 'proba.ime', row: 1, span: 2 },
      { name: 'vrsta', type: 'select', labelKey: 'proba.vrsta', row: 1, options: kindWords },
      { name: 'bez', type: 'text', labelKey: 'proba.bez', row: 2 },
      { name: 'uzan', type: 'text', labelKey: 'proba.uzan', row: 2 },
      /* A town is two columns by being a town, and three where the definition says the whole row
         (owner, 17.10.2026: the town two thirds of the line and the country the third). */
      { name: 'grad', type: 'place', labelKey: 'proba.grad', row: 3, span: 3 },
      { name: 'selo', type: 'place', labelKey: 'proba.selo', row: 4 },
    ],
  }

  const drawn = () => {
    renderWithI18n(<FormRenderer form={wide} onSubmit={vi.fn()} />)

    return [...document.querySelectorAll<HTMLElement>('.form__row')]
  }

  it('makes its row three columns, and a row without one stays at the fields on it', () => {
    const [first, second, third, fourth] = drawn()

    expect(must(first, 'the first row')).toHaveStyle({ '--columns': '3' })
    expect(must(second, 'the second row')).toHaveStyle({ '--columns': '2' })
    expect(must(third, 'the third row')).toHaveStyle({ '--columns': '3' })
    expect(must(fourth, 'the fourth row')).toHaveStyle({ '--columns': '2' })
  })

  it('wears the class the stylesheet gives two columns to, and nothing else does', () => {
    drawn()

    expect(must(screen.getByLabelText(/proba.ime/).closest('.field'), 'the name')).toHaveClass(
      'field--wide',
    )
    for (const narrow of [/proba.vrsta/, /proba.bez/, /proba.uzan/]) {
      expect(
        must(screen.getByLabelText(narrow).closest('.field'), 'a field'),
        `${String(narrow)} was widened`,
      ).not.toHaveClass('field--wide')
    }
  })

  it('wears the class of the whole row on a town that names three, and on no other', () => {
    drawn()

    const towns = [...document.querySelectorAll<HTMLElement>('.field--place')]

    expect(towns.map((one) => one.classList.contains('field--full'))).toEqual([true, false])
    expect(document.querySelectorAll('.field--full').length).toBe(1)
  })
})

/* An event and its race, the block the member's form and the moderator's screens share (PDL P9,
   19.10.2026). `kljuc` is the event's key, which rides in the values beside the boxes the way
   `eventId` does on `unos-rezultata`, and `dan` is the day an event fills. */
const anEventAndItsRace: FormDef = {
  id: 'proba',
  titleKey: 'proba.naslov',
  submitKey: 'form.submit',
  fields: [
    { name: 'dogadjaj', type: 'text', labelKey: 'proba.dogadjaj' },
    { name: 'trka', type: 'text', labelKey: 'proba.trka' },
    { name: 'dan', type: 'text', labelKey: 'proba.dan' },
  ],
}

function anEvent(id: string, name: string, day: string) {
  return { id, value: name, said: `${name} – ${day}`, fills: { kljuc: id, dan: day }, holds: ['kljuc'] }
}

function drawnWith(
  events: ReturnType<typeof anEvent>[],
  sent: FormValues[],
  more: { linksWhenTyped?: string[]; fixed?: string[]; initial?: FormValues } = {},
) {
  renderWithI18n(
    <FormRenderer
      form={anEventAndItsRace}
      suggests={{ dogadjaj: events }}
      follows={{ trka: 'dogadjaj' }}
      linksWhenTyped={more.linksWhenTyped ?? ['dogadjaj']}
      {...(more.fixed === undefined ? {} : { fixed: more.fixed })}
      {...(more.initial === undefined ? {} : { initial: more.initial })}
      onSubmit={(values) => {
        sent.push(values)
      }}
    />,
  )
}

describe('a name typed exactly, in a field whose list links it', () => {
  /* „Tačno otkucan naziv postojećeg događaja vezuje taj događaj i bez klika, bez obzira na velika i
     mala slova, kao da je izabran predlog" (PDL P9, owner, 19.10.2026). */
  const event = () => screen.getByLabelText(/proba.dogadjaj/)
  const day = () => screen.getByLabelText(/proba.dan/)

  it('links the entry it names in any case, and keeps what was typed', async () => {
    const sent: FormValues[] = []
    const user = setupUser()

    drawnWith([anEvent('9001', 'Gradska liga', '10.01.2027.'), anEvent('9002', 'Gradska jesen', '10.10.2027.')], sent)
    await user.type(event(), 'gRADSKA LIGA')

    expect(day()).toHaveValue('10.01.2027.')
    expect(event()).toHaveValue('gRADSKA LIGA')

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(must(sent[0], 'what was sent').kljuc).toBe('9001')
  })

  it('links nothing on a name that only begins an entry, and lets go when a letter follows', async () => {
    const sent: FormValues[] = []
    const user = setupUser()

    drawnWith([anEvent('9001', 'Gradska liga', '10.01.2027.')], sent)
    await user.type(event(), 'Gradska lig')

    expect(day(), 'the beginning of a name linked its entry').toHaveValue('')

    await user.type(event(), 'a')

    expect(day()).toHaveValue('10.01.2027.')

    await user.type(event(), 's')

    expect(day(), 'a letter more kept the link').toHaveValue('')

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(must(sent[0], 'what was sent').kljuc ?? '').toBe('')
  })

  it('links neither of two entries of one name', async () => {
    /* Between midnight and ten on 1 January two seasons are open and a name may stand in both
       (the coordinator's derivation, PDL „[IZVEDENO 19.10.2026, moje, PR za 7b]”): the reader chooses, the form does not guess. */
    const sent: FormValues[] = []
    const user = setupUser()

    drawnWith([anEvent('9001', 'Gradska liga', '10.01.2027.'), anEvent('9301', 'Gradska liga', '01.01.2028.')], sent)
    await user.type(event(), 'Gradska liga')

    expect(day()).toHaveValue('')
  })

  it('links nothing in a field whose list is not told to', async () => {
    const sent: FormValues[] = []
    const user = setupUser()

    drawnWith([anEvent('9001', 'Gradska liga', '10.01.2027.')], sent, { linksWhenTyped: [] })
    await user.type(event(), 'Gradska liga')

    expect(day()).toHaveValue('')
  })

  it('empties the follower as a choice from the list does', async () => {
    const sent: FormValues[] = []
    const user = setupUser()

    drawnWith([anEvent('9001', 'Gradska liga', '10.01.2027.')], sent)
    await user.type(event(), 'Gradska lig')

    expect(screen.getByLabelText(/proba.trka/), 'the race did not follow the name typed').toHaveValue('Gradska lig')

    await user.type(event(), 'a')

    expect(screen.getByLabelText(/proba.trka/)).toHaveValue('')
  })
})

describe('a follower the form holds', () => {
  /* A run sent again before V66 holds its race and named no event, and choosing an event for it
     emptied the race nobody could type into again (review of PR 581). A held follower follows
     nothing: neither a choice nor a name typed empties it or writes over it. */
  const race = () => screen.getByLabelText(/proba.trka/)

  it('keeps what it holds when an entry is chosen, and when a name is typed', async () => {
    const sent: FormValues[] = []
    const user = setupUser()

    drawnWith([anEvent('9001', 'Gradska liga', '10.01.2027.')], sent, {
      fixed: ['trka'],
      initial: { trka: 'Stara staza' },
    })
    await user.type(screen.getByLabelText(/proba.dogadjaj/), 'Grad')
    await user.click(screen.getByRole('button', { name: /Gradska liga – / }))

    expect(race()).toHaveValue('Stara staza')

    await user.clear(screen.getByLabelText(/proba.dogadjaj/))
    await user.type(screen.getByLabelText(/proba.dogadjaj/), 'Seoska')

    expect(race()).toHaveValue('Stara staza')

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(must(sent[0], 'what was sent').trka).toBe('Stara staza')
  })
})
