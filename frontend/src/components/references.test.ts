import { heldApart, inFields, partsOf, referencesOf, referenceTo, targetOf, withReferences, type References } from './references'

/**
 * A REFERENCE IS THE KEY OF A BOX AND NEVER ITS NUMBER (owner, 25.12.2026). The numbers of the targets differ from the order
 * they stand in here and from the digits in their keys, so that nothing read off either of those passes for the number.
 */
const RULEBOOK: References = {
  kind: 'article',
  targets: [
    { key: 's9', number: 4, kind: 'section', title: 'Članarina', within: '' },
    { key: 'c7', number: 11, kind: 'article', title: 'Cena i rokovi', within: '4. Članarina' },
    { key: 'c2', number: 12, kind: 'article', title: 'Povraćaj', within: '4. Članarina' },
    /* The number of a section too, so the two are told apart by what they are. */
    { key: 'c5', number: 4, kind: 'article', title: 'Merodavna verzija', within: '1. Uvodne odredbe' },
  ],
}
const POLICY: References = { kind: 'section', targets: [{ key: 's9', number: 5, kind: 'section', title: 'Koliko čuvamo', within: '' }] }

describe('a reference in a text', () => {
  it('is written as the key, and read with where it stands, as often as it does', () => {
    expect(referenceTo('c7')).toBe('[[#c7]]')
    expect(referencesOf('po [[#c7]] i [[#c2]], pa [[#c7]]')).toEqual([
      { to: 'c7', at: 3 },
      { to: 'c2', at: 13 },
      { to: 'c7', at: 25 },
    ])
  })

  it('is neither the place of a drawing nor a link', () => {
    expect(referencesOf('[[gallery]] [veza](/pravilnik#8-kategorije) [[#Velika]]')).toEqual([])
  })

  it('is said by whatever the reader is to see in its place', () => {
    expect(withReferences('Član [[#c7]] i [[#c2]].', (key) => `<${key}>`)).toBe('Član <c7> i <c2>.')
  })

  it('stands apart from the words around it, in order, with no empty words between two', () => {
    expect(partsOf(heldApart('Član [[#c7]] i [[#c2]]'))).toEqual([{ words: 'Član ' }, { to: 'c7' }, { words: ' i ' }, { to: 'c2' }])
    expect(partsOf(heldApart('Bez pozivanja'))).toEqual([{ words: 'Bez pozivanja' }])
  })

  it('leads to the box with that key, or to nothing', () => {
    expect(targetOf(RULEBOOK, 'c2')?.title).toBe('Povraćaj')
    expect(targetOf(RULEBOOK, 'c1')).toBeUndefined()
  })
})

describe('a reference in the field of a table', () => {
  const lines = '| Član [[#c7]] | sekcija [[#s9]] | [[#gone]] | [[#lost]] i [[#gone]] |'
  const fields = inFields(RULEBOOK, 'sekcija', lines)

  it('is the number of an article, of a section with that word, and says which of the ones that are gone it is', () => {
    expect(fields.shown(lines)).toBe('| Član {11} | sekcija {sekcija 4} | {?} | {?2} i {?} |')
  })

  it('goes back to the same key, the ones that are gone too', () => {
    expect(fields.kept(fields.shown(lines))).toEqual({ source: lines })
  })

  it('is taken from a number typed by hand, however it is spaced', () => {
    expect(fields.kept('{ 12 } { Sekcija  4 } {4}')).toEqual({ source: '[[#c2]] [[#s9]] [[#c5]]' })
  })

  it.each([
    ['{99}', '{99}'],
    ['{sekcija 12}', '{sekcija 12}'],
    ['{?3}', '{?3}'],
    ['{98} {99}', '{98}'],
  ])('says which number nothing has (%s)', (typed, unknown) => {
    expect(fields.kept(typed)).toEqual({ unknown })
  })

  /* The numbers are of boxes that are there, so what refuses each is the word and not the number. */
  it.each(['{član 11}', '{članom 11}', '{Članu 4}', '{član11}', '{sekciju 4}', '{odeljak 4}', '{section 4}', '{article 11}', '{Articles 99}'])(
    'refuses a box called otherwise than the field reads it, which a visitor would read in its brackets (%s)',
    (typed) => {
      expect(fields.kept(`po ${typed} kraj`)).toMatchObject({ unknown: typed, instead: expect.any(String) })
    },
  )

  it('reads the word of the language it is written in, and refuses the other one', () => {
    const english = inFields(RULEBOOK, 'section', '')

    expect(english.kept('{section 4} {11}')).toEqual({ source: '[[#s9]] [[#c7]]' })
    expect(english.kept('{sekcija 4}')).toEqual({ unknown: '{sekcija 4}', instead: '{section 4}', ofSection: true })
    expect(english.kept('{section 4.}')).toEqual({ unknown: '{section 4.}', instead: '{section 4}', ofSection: true })
  })

  it('says the first of what is wrong, a number or a word', () => {
    expect(fields.kept('{član 4} {99}')).toEqual({ unknown: '{član 4}', instead: '{4}' })
    expect(fields.kept('{99} {član 4}')).toEqual({ unknown: '{99}' })
  })

  it('leaves in peace what is in braces and is no number of this page', () => {
    expect(fields.kept('{iznos 5} {a} {}')).toEqual({ source: '{iznos 5} {a} {}' })
  })

  it('is the number of a section by itself where the page has no articles', () => {
    const policy = inFields(POLICY, 'sekcija', '')

    expect(policy.shown('| [[#s9]] |')).toBe('| {5} |')
    expect(policy.kept('| {5} |')).toEqual({ source: '| [[#s9]] |' })
    expect(policy.kept('| {sekcija 5} |')).toEqual({ source: '| [[#s9]] |' })
  })
})

/* What clearly means a box and is written otherwise than the field reads it is refused, in a field of either language, and
   never read as a reference; words that mean something else stay words (review of PR 1042). */
describe('a box meant and not written as a field keeps it', () => {
  const both = [inFields(RULEBOOK, 'sekcija', ''), inFields(RULEBOOK, 'section', '')]

  it.each([
    '{clan 11}', '{clanu 11}', '{čl. 11}', '{čl 11}', '{cl. 11}', '{art. 11}', '{članak 11}', '{člane 11}', '{član: 11}',
    '{član br. 11}', '{član broj 11}', '{član 11.}', '{11.}', '{sekcija 4.}', '{sekcija br. 4}', '{član 11 i 12}', '{11, 12}',
    '{11-12}', '{11–12}', '{ Čl.  11 }', '{član ?}', '{član ?2}',
  ])('refuses %s', (typed) => {
    for (const fields of both) {
      expect(fields.kept(`po ${typed} kraj`)).toMatchObject({ unknown: typed, instead: expect.any(String) })
    }
  })

  /* „{član 5} ne može tako da se upiše. Upiši samo broj, na primer {5}." (owner, 26.12.2026): what is offered is the number
     that was typed only where a box of the kind of the page has it. */
  it.each([
    ['{član 11}', '{11}'],
    ['{Članu  12.}', '{12}'],
    ['{11.}', '{11}'],
    ['{čl. 011}', '{11}'],
    /* No article has it, and no article is number 5 either, so the first one there is. */
    ['{član 99}', '{11}'],
    /* More than one number, and a box that is gone. */
    ['{član 12 i 11}', '{11}'],
    ['{12-11}', '{11}'],
    /* The digit behind the question mark counts the boxes that are gone, and is no number of a box. */
    ['{član ?12}', '{11}'],
    ['{član ?}', '{11}'],
  ])('offers in the place of %s the reference %s', (typed, instead) => {
    expect(inFields(RULEBOOK, 'sekcija', '').kept(typed)).toEqual({ unknown: typed, instead })
  })

  /* `{4}` there is article 4, so a section has to be offered with its word (review of PR 1051). */
  it.each(['{sekciju 4}', '{sekciji 4}', '{odeljak 4}', '{section 4}', '{sekcija 4.}', '{sekcija br. 4}'])(
    'offers on a page of articles the form of a section in the place of %s',
    (typed) => {
      expect(inFields(RULEBOOK, 'sekcija', '').kept(typed)).toEqual({ unknown: typed, instead: '{sekcija 4}', ofSection: true })
    },
  )

  it('offers a section that is there: the typed one, then 5, then the first', () => {
    const of = (...numbers: number[]) =>
      inFields(
        {
          kind: 'article',
          targets: [
            { key: 'c1', number: 9, kind: 'article', title: '', within: '' },
            ...numbers.map((number) => ({ key: `s${number}`, number, kind: 'section' as const, title: '', within: '' })),
          ],
        },
        'sekcija',
        '',
      )

    expect(of(3, 5, 7).kept('{sekciju 7}')).toMatchObject({ instead: '{sekcija 7}' })
    expect(of(3, 5, 7).kept('{sekciju 9}')).toMatchObject({ instead: '{sekcija 5}' })
    expect(of(3, 7).kept('{sekciju 9}')).toMatchObject({ instead: '{sekcija 3}' })
    expect(of(3, 7).kept('{sekcija 3 i 7}')).toMatchObject({ instead: '{sekcija 3}' })
    /* No section at all: there is nothing to type in its place. */
    expect(of().kept('{sekciju 9}')).toEqual({ unknown: '{sekciju 9}' })
  })

  it('takes 5 for the example where an article has it, wherever it stands', () => {
    const fields = inFields(
      {
        kind: 'article',
        targets: [
          { key: 'c1', number: 2, kind: 'article', title: '', within: '' },
          { key: 'c2', number: 5, kind: 'article', title: '', within: '' },
        ],
      },
      'sekcija',
      '',
    )

    expect(fields.kept('{član 99}')).toEqual({ unknown: '{član 99}', instead: '{5}' })
    expect(fields.kept('{član 2}')).toEqual({ unknown: '{član 2}', instead: '{2}' })
  })

  it.each([
    '{član 7}', '{articles 7}', '{clan 7}', '{clanu 7}', '{članak 7}', '{člane 7}', '{čl. 7}', '{cl 7}', '{cl. 7}', '{art. 7}',
  ])('does not offer on a page without articles the number typed in %s, which is a word for an article', (typed) => {
    const page = (...numbers: number[]) =>
      inFields(
        { kind: 'section', targets: numbers.map((number) => ({ key: `s${number}`, number, kind: 'section' as const, title: '', within: '' })) },
        'sekcija',
        '',
      )

    expect(page(3, 7).kept(typed)).toEqual({ unknown: typed, instead: '{3}' })
    expect(page(7).kept(typed)).toEqual({ unknown: typed })
  })

  it('offers on a page without articles the number of a section, and never for a word of an article', () => {
    const policy = inFields({ kind: 'section', targets: [{ key: 's9', number: 7, kind: 'section', title: '', within: '' }] }, 'sekcija', '')

    expect(policy.kept('{sekciju 7}')).toEqual({ unknown: '{sekciju 7}', instead: '{7}' })
    expect(policy.kept('{sekcija 99.}')).toEqual({ unknown: '{sekcija 99.}', instead: '{7}' })
    expect(policy.kept('{7}')).toEqual({ source: '[[#s9]]' })
  })

  it('does not offer on a page of articles a number only a section has', () => {
    const fields = inFields(RULEBOOK, 'sekcija', '')
    const sectionOnly = inFields(
      { kind: 'article', targets: [{ key: 's9', number: 7, kind: 'section', title: '', within: '' }] },
      'sekcija',
      '',
    )

    expect(sectionOnly.kept('{7.}')).toEqual({ unknown: '{7.}' })
    expect(fields.kept('{4.}')).toEqual({ unknown: '{4.}', instead: '{4}' })
  })

  it.each(['{iznos 5}', '{stav 2}', '{tačka 2}', '{a}', '{}', '{2 dana}', '{cena 2.}', '{stav 2 i 3}', '{claim 2}'])(
    'leaves %s as it is',
    (typed) => {
      for (const fields of both) {
        expect(fields.kept(`po ${typed} kraj`)).toEqual({ source: `po ${typed} kraj` })
      }
    },
  )
})
