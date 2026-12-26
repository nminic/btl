import { must } from '../test/at'
import { fieldDate, isoDate, storedDate } from './dateField'
import { dogadjaj, formDef, profil, registracija } from './definitions'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  applyChanges,
  KEPT_AS_A_NUMBER,
  limitOf,
  optionsFor,
  recordValue,
  shownValue,
  storedDates,
  storedNumbers,
  textFrom,
  valuesFor,
} from './records'
import type { FieldDef, FormDef } from './types'

const form: FormDef = {
  id: 'proba',
  titleKey: 'proba.naslov',
  submitKey: 'form.submit',
  fields: [
    { name: 'name', type: 'text', labelKey: 'proba.naziv' },
    { name: 'count', type: 'number', labelKey: 'proba.broj' },
    { name: 'day', type: 'date', labelKey: 'proba.datum' },
    { name: 'on', type: 'checkbox', labelKey: 'proba.kucica' },
    { name: 'land', type: 'country', labelKey: 'proba.drzava' },
    {
      name: 'pick',
      type: 'select',
      labelKey: 'proba.izbor',
      options: [{ value: 'a', labelKey: 'proba.a' }],
    },
    /* A choice whose list is data rather than a fixed set, so the definition
     * carries no options and the screen hands them in. */
    { name: 'open', type: 'select', labelKey: 'proba.otvoren' },
    /* Two buttons for a question the record keeps as a yes or a no
     * (data/types.ts, `beginner`). */
    {
      name: 'beginner',
      type: 'choice',
      labelKey: 'proba.kategorija',
      options: [
        { value: 'yes', labelKey: 'proba.prva' },
        { value: 'no', labelKey: 'proba.starosna' },
      ],
    },
    /* And one that answers with a word of its own, which must stay a word. */
    {
      name: 'sex',
      type: 'choice',
      labelKey: 'proba.pol',
      options: [
        { value: 'M', labelKey: 'proba.m' },
        { value: 'F', labelKey: 'proba.z' },
      ],
    },
  ],
}

const field = (name: string): FieldDef =>
  must(
    form.fields.find((one) => one.name === name),
    `a field called "${name}"`,
  )

describe('a date between the two shapes it has', () => {
  it('is shown the way the region reads it', () => {
    expect(fieldDate('2027-04-03')).toBe('03/04/2027')
    expect(isoDate('03/04/2027')).toBe('2027-04-03')
  })

  it('is empty rather than wrong when it is not a date', () => {
    // A half typed value must never be written down as though it were a date.
    expect(fieldDate('')).toBe('')
    expect(fieldDate('3. april 2027.')).toBe('')
    expect(isoDate('03/04')).toBe('')
    expect(isoDate('31/02/2027')).toBe('')
  })

  it('refuses rather than empties when it is going into a record', () => {
    /* The other half of the pair. Empty is right while the value is going back
       into the box it came from, and wrong when it is being written down: a
       result with no date belongs to no season and reaches the moderator
       looking like any other (ADL A14 rule 2). */
    expect(storedDate('03/04/2027')).toBe('2027-04-03')
    expect(() => storedDate('03/04')).toThrow('03/04 is not a date')
    expect(() => storedDate('31/02/2027')).toThrow('31/02/2027 is not a date')
    expect(() => storedDate('')).toThrow(' is not a date')
  })
})

describe('the values a form opens with', () => {
  it('are read off the record, in the shape each field holds', () => {
    const values = valuesFor(form, {
      name: 'Jadovnik',
      count: 42,
      day: '2027-07-04',
      on: true,
      land: 'RS',
      pick: 'a',
      open: 'evt-1',
      beginner: false,
      sex: 'M',
    })

    expect(values).toEqual({
      name: 'Jadovnik',
      count: '42',
      day: '04/07/2027',
      on: true,
      land: 'RS',
      pick: 'a',
      open: 'evt-1',
      /* A record's no read back as the word the buttons answer with, so the
         right one of the two opens taken. */
      beginner: 'no',
      sex: 'M',
    })
  })

  it('reads a yes back as the word the buttons answer with', () => {
    /* The other half of the pair above, so both ways round are walked: a record
       that says yes opens with the „Početnička" button taken. */
    expect(valuesFor(form, { beginner: true }).beginner).toBe('yes')
  })

  it('leaves a field the record has nothing for empty', () => {
    // A record with a hole in it is what a half written page looks like, and the
    // form has to open on it rather than showing the word "null".
    expect(valuesFor(form, { name: null, count: undefined })).toEqual({
      name: '',
      count: '',
      day: '',
      on: false,
      land: '',
      pick: '',
      open: '',
      beginner: '',
      sex: '',
    })
  })
})

describe('the hour a form opens with', () => {
  it('is empty for a record that keeps no start, and written the portal way for one that does', () => {
    /* A hole and a null open an empty box, as every other field does: the word "undefined" read as an hour
       would open as „NaN." and be sent back to the server on the next save. */
    expect(valuesFor(dogadjaj, {}).startTime).toBe('')
    expect(valuesFor(dogadjaj, { startTime: null }).startTime).toBe('')
    expect(valuesFor(dogadjaj, { startTime: '09:00' }).startTime).toBe('9.00')
  })
})

describe('what the session remembers', () => {
  /* THE DAY GOES IN AS THE RECORD KEEPS IT AND COMES OUT THE SAME, AND THAT SAMENESS IS
     THE ASSERTION. What this is handed has already left the form, and the form converts
     its dates at the one door it is left by (`storedDates` below, owner 02.10.2026). A
     second conversion here would be `isoDate` over yyyy-mm-dd, which is not a day in the
     shape it reads and so is nothing at all: the day would be dropped on every save. */
  it('is the record shape written as text, and converts nothing a second time', () => {
    expect(
      textFrom(form, {
        name: 'Jadovnik',
        count: '42',
        day: '2027-07-04',
        on: false,
        land: 'RS',
        pick: 'a',
        open: 'evt-1',
        beginner: 'yes',
        sex: 'F',
      }),
    ).toEqual({
      name: 'Jadovnik',
      count: '42',
      day: '2027-07-04',
      on: 'false',
      land: 'RS',
      pick: 'a',
      open: 'evt-1',
      beginner: 'yes',
      sex: 'F',
    })
  })
})

/**
 * THE ONE DOOR A FORM'S VALUES LEAVE BY.
 *
 * <p>Owner, 02.10.2026, choosing between the outcomes he was offered (`btl-produkt/PDL.md`,
 * „Odluke iz ciscenja nalaza"): the conversion of a date has ONE place for all forms, and the
 * rule of 13.08.2026 in `ADL.md` („pretvaranje ima jedna vrata") is put back and kept rather
 * than struck out. The same day: a number box takes a comma as well as a dot, and the portal
 * sends the dot. Both are driven by the TYPE of the field in the definition, never by its name
 * and never by what the value looks like, so a fifth form with a date is covered the day its
 * JSON says so and a text field holding „21,1 km" is not a number.
 */
describe('what a form hands over', () => {
  it('puts every day in the shape a record keeps and touches nothing else', () => {
    /* 04 and 07 rather than one number twice, so pieces read the wrong way round give
       another day rather than the same string. */
    expect(
      storedDates(form, { name: '04/07/2027', count: '4,5', day: '04/07/2027' }),
    ).toEqual({ name: '04/07/2027', count: '4,5', day: '2027-07-04' })
  })

  it('leaves a day nobody gave as nothing, which is what an optional day is', () => {
    expect(storedDates(form, { day: '' })).toEqual({ day: '' })
  })

  /* A field taken off the screen is taken out of what is sent before the door is reached
     (`FormRenderer.tsx`, `onScreen`), and the half that only agrees with another field holds
     nothing else at all. The door must not put a field back that the values do not hold. */
  it('puts back nothing the values do not hold', () => {
    expect(storedDates(form, { name: 'Jadovnik' })).toEqual({ name: 'Jadovnik' })
    expect(storedNumbers(form, { name: 'Jadovnik' })).toEqual({ name: 'Jadovnik' })
  })

  /* Unreachable from a screen, because the form refuses a day it cannot read before it
     sends anything (`forms/validate.ts`). Written as a throw and not as an empty string for
     the reason `storedDate` gives: an empty date written into a record is a result that
     belongs to no season, and it would travel looking ordinary (ADL A14, rule 2). */
  it('refuses to hand over a day it cannot read rather than handing over nothing', () => {
    expect(() => storedDates(form, { day: '31/02/2027' })).toThrow('31/02/2027 is not a date')
  })

  it('puts a dot where a number was written with a comma, and only in a number', () => {
    expect(
      storedNumbers(form, { name: '21,1 km', count: '21,1', day: '04/07/2027' }),
    ).toEqual({ name: '21,1 km', count: '21.1', day: '04/07/2027' })
    expect(storedNumbers(form, { count: '21.1' })).toEqual({ count: '21.1' })
    expect(storedNumbers(form, { count: '' })).toEqual({ count: '' })
  })

  /* Every date field the portal has, read off the files rather than named here: the door is
     driven by the type, and this is what says so about the definitions as they really are.
     A form that grows a date field tomorrow is in this sweep on the day it is written. */
  it('reaches every date field of every form on disk', () => {
    const folder = join(process.cwd(), 'src', 'forms', 'definitions')
    const dated = readdirSync(folder)
      .filter((name) => name.endsWith('.form.json'))
      .map((name) => formDef(JSON.parse(readFileSync(join(folder, name), 'utf-8'))))
      .flatMap((one) =>
        one.fields.filter((each) => each.type === 'date').map((each) => ({ one, each })),
      )

    expect(dated.length, 'no form on disk asks for a day any more').toBeGreaterThan(0)

    for (const { one, each } of dated) {
      expect(storedDates(one, { [each.name]: '16/01/2027' })[each.name], `${one.id}.${each.name}`)
        .toBe('2027-01-16')
    }
  })
})

describe('the overlay over a record', () => {
  it('leaves the record alone when nothing was changed', () => {
    const record = { name: 'Jadovnik', count: 42 }

    expect(applyChanges(record, undefined)).toBe(record)
  })

  it('puts every value back in the shape the record keeps it in', () => {
    // A screen that formats a number has to keep being handed a number, or the
    // change turns "42" into a string in the middle of a table of figures.
    expect(
      applyChanges(
        { name: 'Jadovnik', count: 42, on: true, off: false },
        { name: 'Jadovnik ultra', count: '46', on: 'false', off: 'true' },
      ),
    ).toEqual({ name: 'Jadovnik ultra', count: 46, on: false, off: true })
  })
})

describe('a value out of a form for a record that is being created', () => {
  it('takes its shape from the field type, there being nothing underneath', () => {
    expect(recordValue(field('count'), '42')).toBe(42)
    expect(recordValue(field('on'), 'true')).toBe(true)
    expect(recordValue(field('on'), 'false')).toBe(false)
    expect(recordValue(field('name'), 'Jadovnik')).toBe('Jadovnik')
  })

  it('turns the two words of a yes or no question into a yes or a no', () => {
    /* A pair of buttons writes „yes" or „no", and the record holding the answer
       holds a boolean (data/types.ts, `beginner`). Left as words, „no"
       was not „true" and so was false by accident, and „yes" was false as well:
       a beginner in the wrong category for a whole season, which PDL P7 says
       cannot be undone mid-season. */
    expect(recordValue(field('beginner'), 'yes')).toBe(true)
    expect(recordValue(field('beginner'), 'no')).toBe(false)
    /* And a choice whose answers are words of their own stays words. */
    expect(recordValue(field('sex'), 'M')).toBe('M')
    /* Decided by what the field offers, so a definition that offers nothing is
       not a yes or no question either: „yes" typed into it is the word „yes". */
    expect(recordValue({ name: 'prazan', type: 'choice', labelKey: 'proba.prazan' }, 'yes'))
      .toBe('yes')
  })

  it('reads the same two words back onto a record that already holds one', () => {
    expect(applyChanges({ beginner: false }, { beginner: 'yes' })).toEqual({ beginner: true })
    expect(applyChanges({ beginner: true }, { beginner: 'no' })).toEqual({ beginner: false })
  })
})

describe('the choices a select offers', () => {
  it('come from the definition, or from the screen, or nowhere', () => {
    expect(optionsFor(field('pick'), {})).toHaveLength(1)
    expect(optionsFor(field('open'), { open: [{ value: 'evt-1', labelKey: 'Jadovnik' }] })).toHaveLength(
      1,
    )
    expect(optionsFor(field('open'), {})).toEqual([])
  })
})

describe('the words the confirmation shows', () => {
  it('name a country rather than showing its code', () => {
    expect(shownValue(field('land'), 'RS', {})).toBe('Srbija')
  })

  it('fall back to the code for a country that is not on the list', () => {
    expect(shownValue(field('land'), 'ZZ', {})).toBe('ZZ')
  })

  it('say yes and no for a box rather than true and false', () => {
    expect(shownValue(field('on'), true, {})).toBe('admin.yes')
    expect(shownValue(field('on'), false, {})).toBe('admin.no')
  })

  it('name a choice through its option, wherever the option came from', () => {
    expect(shownValue(field('pick'), 'a', {})).toBe('proba.a')
    expect(
      shownValue(field('open'), 'evt-1', { open: [{ value: 'evt-1', labelKey: 'Jadovnik' }] }),
    ).toBe('Jadovnik')
  })

  it('shows plain text as it was typed', () => {
    expect(shownValue(field('name'), 'Jadovnik', {})).toBe('Jadovnik')
  })

  /* What is confirmed has already been through the door (`storedDates`), so it holds the
     day the way a record keeps it. Read straight out, a save of an event would say
     „2027-07-04" under a field the form spells dd/mm/gggg, which is the one shape the
     portal never shows a date in (PDL P8). Empty stays empty: nothing to spell. */
  it('spells a day back the way the form asks for one', () => {
    expect(shownValue(field('day'), '2027-07-04', {})).toBe('04/07/2027')
    expect(shownValue(field('day'), '', {})).toBe('')
  })
})

describe('the limit a field carries in its definition', () => {
  /* Read rather than written out beside each of the two boxes that are edited
     outside a form, so the limit is one number in one file. */
  it('is the number in the definition', () => {
    expect(limitOf(profil, 'bio')).toBe(360)
  })

  it('refuses a name that is not a field with a limit, rather than taking the cap off', () => {
    /* Returning undefined would leave the box with no `maxLength` at all, which
       is the thing the caller asked for the number to prevent. */
    expect(() => limitOf(registracija, 'nema-ovoga')).toThrow(/no field/)
    expect(() => limitOf(registracija, 'pol')).toThrow(/length limit/)
  })
})

describe('the country a form opens holding', () => {
  const withPlace: FormDef = {
    id: 'proba',
    titleKey: 'proba.naslov',
    submitKey: 'form.submit',
    fields: [{ name: 'city', type: 'place', labelKey: 'proba.mesto' }],
  }

  it('is the one on the record, so an untouched town does not blank it', () => {
    expect(valuesFor(withPlace, { city: 'Beograd', country: 'RS' })).toEqual({
      city: 'Beograd',
      country: 'RS',
    })
  })

  it('is empty where the record carries none, and not the word for nothing', () => {
    /* A record written before the field existed, or one the backend answers
       without a country. `String(undefined)` is "undefined", which is what the
       first version of this saved (entityForms.ts). */
    expect(valuesFor(withPlace, { city: 'Beograd' })).toEqual({ city: 'Beograd', country: '' })
  })
})


/**
 * THE FLOOR UNDER `KEPT_AS_A_NUMBER`, and the reason a list is allowed to stand
 * there at all.
 *
 * The names on it are hand written, because nothing in the running portal can be
 * asked „which fields does the overlay write". What CAN be asked, and is asked
 * here, is the other half: what the portal actually serves under each of those
 * names. A name that reaches this list by mistake - `memberNumber`, `slug`, a
 * member's `bio` - turns a value the record keeps as text into `NaN` the first
 * time anybody edits it, and every screen that draws it then draws nothing.
 */
describe('the fields an overlay writes that a record keeps as a number', () => {
  const MOCK = join(process.cwd(), 'src', 'test', 'mock')

  /** Every value the served files hold under that name, at any depth. */
  function servedUnder(name: string): unknown[] {
    const found: unknown[] = []

    const walk = (body: unknown): void => {
      if (Array.isArray(body)) {
        for (const one of body) {
          walk(one)
        }

        return
      }

      if (typeof body === 'object' && body !== null) {
        for (const [key, value] of Object.entries(body)) {
          if (key === name) {
            found.push(value)
          }

          walk(value)
        }
      }
    }

    for (const file of readdirSync(MOCK).filter((one) => one.endsWith('.json'))) {
      walk(JSON.parse(readFileSync(join(MOCK, file), 'utf8')))
    }

    return found
  }

  it('is held to what the portal serves under each of those names', () => {
    for (const name of KEPT_AS_A_NUMBER) {
      const values = servedUnder(name)

      /* Found at all, first: a name nothing serves is a name nobody can measure,
         and it would sit here excusing a conversion that never happens. */
      expect(values.length, `${name} is served somewhere`).toBeGreaterThan(0)
      expect(
        values.filter((one) => one !== null && typeof one !== 'number'),
        `${name} is a number or nothing in every served file`,
      ).toEqual([])
    }
  })

  it('turns the text the overlay carries into that number, and an empty box into nothing', () => {
    /* Both halves, because they are two different states: a club written over a
       member who had none, and a member taken out of the club they were in. */
    expect(applyChanges({ teamId: null }, { teamId: '3' })).toEqual({ teamId: 3 })
    expect(applyChanges({ teamId: 3 }, { teamId: '' })).toEqual({ teamId: 0 })
    expect(applyChanges({ teamId: null }, { teamId: '' })).toEqual({ teamId: null })
  })

  it('leaves every other field exactly as the overlay carries it', () => {
    /* The mutation this case exists for: a name added to the list that the record
       keeps as text. `Number('000001')` is 1, and a member number of 1 is nobody. */
    expect(applyChanges({ memberNumber: null }, { memberNumber: '000001' })).toEqual({
      memberNumber: '000001',
    })
  })
})
