import { at, must } from '../../test/at'
import { ARTICLES, aBox, anArticle, POLICY, PRESIDENT, RULEBOOK, SECTIONS, TERMS } from '../../test/pagesOnTheServer'
import type { Box } from './pageAnswers'
import {
  consequenceOf,
  groupOf,
  groupsOf,
  hasArticles,
  isEmpty,
  isNumbered,
  isWithin,
  leadNowhere,
  leftWithout,
  levelsOf,
  movedTo,
  newBox,
  numbersOf,
  placeOf,
  placesThatReferTo,
  putIn,
  rangeOf,
  runsBetween,
  stepsOf,
  isReferredTo,
  tied,
  typedIn,
  wasTyped,
  withNumbers,
} from './pageBoxes'

/**
 * WHAT FOLLOWS FROM THE ORDER OF THE BOXES (owner, 25.12.2026). The page is the one with articles (`ARTICLES`): sections uvod
 * 1, clanarina 2, kraj 3; articles c1 and c2 in the first, c3, c4 and c5 in the second, c6 in the third.
 */
const keys = (boxes: readonly Box[]) => boxes.map((one) => one.key)
const boxOf = (key: string) => must(ARTICLES.find((one) => one.key === key), key)
const numbers = numbersOf(RULEBOOK, ARTICLES)

describe('the numbers', () => {
  it('go through the page, the sections by themselves and the articles by themselves', () => {
    expect([...numbers]).toEqual([
      ['uvod', 1],
      ['c1', 1],
      ['c2', 2],
      ['clanarina', 2],
      ['c3', 3],
      ['c4', 4],
      ['c5', 5],
      ['kraj', 3],
      ['c6', 6],
    ])
  })

  it.each([
    [RULEBOOK, true, true],
    [TERMS, true, false],
    [POLICY, true, false],
    [PRESIDENT, false, false],
  ])('of %s: sections %s, articles %s', (slug, sections, articles) => {
    expect(isNumbered(slug)).toBe(sections)
    expect(hasArticles(slug)).toBe(articles)
    expect(numbersOf(slug, SECTIONS).get('kraj')).toBe(sections ? 5 : undefined)
  })

  it('of a section are said by its first and last article, by one where it has one, and by nothing where it has none', () => {
    const groups = groupsOf([...ARTICLES, aBox('prazna', ['Prazna', ''], ['Empty', ''])])

    expect(groups.map((one) => rangeOf(one, numbers))).toEqual(['1–2', '3–5', '6', ''])
  })
})

describe('the sections and what is in them', () => {
  it('are read off the order', () => {
    expect(groupsOf(ARTICLES).map(({ section, articles }) => [section.key, ...keys(articles)])).toEqual([
      ['uvod', 'c1', 'c2'],
      ['clanarina', 'c3', 'c4', 'c5'],
      ['kraj', 'c6'],
    ])
    expect(groupOf(groupsOf(ARTICLES), 'c4')?.section.key).toBe('clanarina')
    expect(groupOf(groupsOf(ARTICLES), 'kraj')?.section.key).toBe('kraj')
    expect(groupOf(groupsOf(ARTICLES), null)).toBeUndefined()
    /* The server takes no such page, and a draft that is one is still opened. */
    expect(groupsOf([boxOf('c1')])).toEqual([])
  })

  it('go together, and an article goes alone', () => {
    expect(ARTICLES.filter(isWithin(ARTICLES, 'clanarina')).map((one) => one.key)).toEqual(['clanarina', 'c3', 'c4', 'c5'])
    expect(ARTICLES.filter(isWithin(ARTICLES, 'c4')).map((one) => one.key)).toEqual(['c4'])
    expect(keys(leftWithout(ARTICLES, 'clanarina'))).toEqual(['uvod', 'c1', 'c2', 'kraj', 'c6'])
    expect(keys(leftWithout(ARTICLES, 'c4'))).toEqual(['uvod', 'c1', 'c2', 'clanarina', 'c3', 'c5', 'kraj', 'c6'])
  })

  it('are put in where it is said, and moved to a place among the others', () => {
    expect(keys(putIn(ARTICLES, [newBox('nov', 'article')], 2))).toEqual(['uvod', 'c1', 'nov', 'c2', 'clanarina', 'c3', 'c4', 'c5', 'kraj', 'c6'])
    expect(keys(movedTo(ARTICLES, 'c4', 1))).toEqual(['uvod', 'c4', 'c1', 'c2', 'clanarina', 'c3', 'c5', 'kraj', 'c6'])
    expect(keys(movedTo(ARTICLES, 'clanarina', 0))).toEqual(['clanarina', 'c3', 'c4', 'c5', 'uvod', 'c1', 'c2', 'kraj', 'c6'])
  })

  it('go back to where they were from wherever they went', () => {
    for (const { key, level } of ARTICLES) {
      const others = leftWithout(ARTICLES, key)
      /* A section stands before another one or at the end, never among the articles of one; an article anywhere. */
      const places = [...others.keys(), others.length].filter((place) => level === 'article' || others[place]?.level !== 'article')

      expect(places.length).toBeGreaterThan(1)

      for (const place of places) {
        expect(keys(movedTo(movedTo(ARTICLES, key, place), key, placeOf(ARTICLES, key))), `${key} from ${String(place)}`).toEqual(keys(ARTICLES))
      }
    }
  })
})

describe('one step', () => {
  it('of an article stays among the articles of its section', () => {
    expect(stepsOf(ARTICLES, 'c1')).toEqual({ up: null, down: 2 })
    expect(stepsOf(ARTICLES, 'c2')).toEqual({ up: 1, down: null })
    expect(stepsOf(ARTICLES, 'c4')).toEqual({ up: 4, down: 6 })
    expect(stepsOf(ARTICLES, 'c6')).toEqual({ up: null, down: null })
    expect(keys(movedTo(ARTICLES, 'c4', 4))).toEqual(['uvod', 'c1', 'c2', 'clanarina', 'c4', 'c3', 'c5', 'kraj', 'c6'])
    expect(keys(movedTo(ARTICLES, 'c4', 6))).toEqual(['uvod', 'c1', 'c2', 'clanarina', 'c3', 'c5', 'c4', 'kraj', 'c6'])
  })

  it('of a section goes over a whole section', () => {
    const step = (key: string, way: 'up' | 'down') => {
      const to = stepsOf(ARTICLES, key)[way]

      return to === null ? null : keys(movedTo(ARTICLES, key, to))
    }

    expect(step('uvod', 'up')).toBeNull()
    expect(step('uvod', 'down')).toEqual(['clanarina', 'c3', 'c4', 'c5', 'uvod', 'c1', 'c2', 'kraj', 'c6'])
    expect(step('clanarina', 'up')).toEqual(['clanarina', 'c3', 'c4', 'c5', 'uvod', 'c1', 'c2', 'kraj', 'c6'])
    expect(step('clanarina', 'down')).toEqual(['uvod', 'c1', 'c2', 'kraj', 'c6', 'clanarina', 'c3', 'c4', 'c5'])
    expect(step('kraj', 'down')).toBeNull()
  })
})

describe('an empty box', () => {
  it('is one nobody wrote in, in either language, and that draws nothing', () => {
    const one = newBox('nov', 'article')

    expect(isEmpty(one)).toBe(true)
    expect(isEmpty({ ...one, sr: { heading: ' ', body: '\n' } })).toBe(true)

    for (const written of [{ sr: { heading: 'A', body: '' } }, { sr: { heading: '', body: 'A' } }, { en: { heading: 'A', body: '' } }, { en: { heading: '', body: 'A' } }, { gallery: 'prices' as const }]) {
      expect(isEmpty({ ...one, ...written })).toBe(false)
    }
  })
})

describe('what refers to what', () => {
  it('is said by number, and by a question where the box is gone', () => {
    expect(withNumbers('Članom [[#c2]] i sekcijom [[#clanarina]], a ne [[#nema]].', numbers)).toBe('Članom 2 i sekcijom 2, a ne ?.')
  })

  it('is found in one language, from outside of what is asked about, with its words', () => {
    const places = (key: string, language: 'sr' | 'en') => placesThatReferTo(ARTICLES, isWithin(ARTICLES, key), language, numbers).map(({ box, quote }) => [box.key, quote])

    expect(places('c2', 'sr')).toEqual([
      ['c3', 'Rok je po Članu 2.'],
      ['c5', 'Pravo rangiranja po Članu 2 i majica.'],
    ])
    expect(places('c4', 'sr')).toEqual([])
    /* Its own section refers to c4 in English, and the section goes with it. */
    expect(places('c4', 'en')).toEqual([['c5', 'Ranking under Article 2, and Article 4.']])
    expect(places('clanarina', 'en')).toEqual([['c6', 'The board reads it, see section 2.']])
  })

  it('is quoted by the words nearest to it in its own row, without the marks of the text', () => {
    const long = 'Odluka koju donosi Upravni odbor na sednici sazvanoj najmanje sedam dana ranije važi po [[#c2]] i svima se javlja istog dana kad je doneta.'
    const quoteOf = (body: string) => at(placesThatReferTo([boxOf('c2'), anArticle('x', ['X', body], ['X', ''])], (one) => one.key === 'c2', 'sr', numbers), 0).quote

    expect(quoteOf(`Prvi red.\n${long}\nPoslednji red.`)).toBe('…sazvanoj najmanje sedam dana ranije važi po 2 i svima se javlja…')
    expect(quoteOf('| **Rok** | po [[#c2]] |')).toBe('Rok po 2')
  })

  it('leads nowhere where the box is gone, in either language', () => {
    expect(leadNowhere(ARTICLES)).toEqual([])
    expect(keys(leadNowhere(leftWithout(ARTICLES, 'c2')))).toEqual(['c3', 'c5'])
    expect(keys(leadNowhere(leftWithout(ARTICLES, 'c4')))).toEqual(['c5'])
  })
})

describe('a box somebody refers to', () => {
  const with_ = (language: 'sr' | 'en', body: string) => [boxOf('c1'), { ...boxOf('c2'), [language]: { heading: '', body } }]

  it.each(['sr', 'en'] as const)('is one the text in either language names (%s)', (language) => {
    expect(isReferredTo(with_(language, 'vidi [[#c1]]'), 'c1')).toBe(true)
    expect(isReferredTo(with_(language, 'vidi [[#c1]]'), 'c2')).toBe(false)
  })
})

describe('what another order does', () => {
  it('says the numbers that moved together as one row, and counts the places in each language', () => {
    const after = putIn(ARTICLES, [newBox('nov', 'article')], placeOf(ARTICLES, 'c2'))

    /* The new one is no number that moved: it had none. c2 is referred to twice in each language, c4 in English alone. */
    expect(consequenceOf(RULEBOOK, ARTICLES, after)).toEqual({ runs: [{ level: 'article', was: [2, 6], is: [3, 7] }], references: { sr: 2, en: 3 } })
  })

  it('says nothing of the ones that stay', () => {
    expect(consequenceOf(RULEBOOK, ARTICLES, leftWithout(ARTICLES, 'c6'))).toEqual({ runs: [], references: { sr: 0, en: 0 } })
  })

  it('says a row for each stretch that moved by another number, the sections first', () => {
    expect(consequenceOf(RULEBOOK, ARTICLES, movedTo(ARTICLES, 'clanarina', 0))).toEqual({
      runs: [
        { level: 'section', was: [1, 1], is: [2, 2] },
        { level: 'section', was: [2, 2], is: [1, 1] },
        { level: 'article', was: [1, 2], is: [4, 5] },
        { level: 'article', was: [3, 5], is: [1, 3] },
      ],
      references: { sr: 3, en: 4 },
    })
  })

  it('counts no place that refers to one that is gone', () => {
    expect(consequenceOf(RULEBOOK, ARTICLES, leftWithout(ARTICLES, 'c1')).references).toEqual({ sr: 2, en: 3 })
    expect(consequenceOf(RULEBOOK, ARTICLES, leftWithout(ARTICLES, 'c2')).references).toEqual({ sr: 0, en: 1 })
  })

  it('counts no place that refers to one that had no number before', () => {
    expect(consequenceOf(RULEBOOK, leftWithout(ARTICLES, 'c2'), ARTICLES)).toEqual({ runs: [{ level: 'article', was: [2, 5], is: [3, 6] }], references: { sr: 0, en: 1 } })
  })

  it('knows nothing of a box it was not told the level of', () => {
    expect(runsBetween(new Map([['a', 1]]), new Map([['a', 2]]), levelsOf([]))).toEqual([])
  })

  it('does nothing on a page without numbers', () => {
    expect(consequenceOf(PRESIDENT, SECTIONS, movedTo(SECTIONS, 'kraj', 0))).toEqual({ runs: [], references: { sr: 0, en: 0 } })
  })
})

describe('a number typed by hand', () => {
  const typed = (body: string, slug = RULEBOOK, boxes: readonly Box[] = ARTICLES) => typedIn(slug, body, boxes, numbersOf(slug, boxes)).map(({ said, box }) => [said, box])

  it.each([
    ['Vidi član 4.', [['član 4', 'c4']]],
    ['Po Članu  5, a i članom 2 stav 1', [['Članu 5', 'c5'], ['članom 2', 'c2']]],
    ['Under Article 3 and articles 4', [['Article 3', 'c3'], ['articles 4', 'c4']]],
    ['iz sekcije 2 i odeljka 3', [['sekcije 2', 'clanarina'], ['odeljka 3', 'kraj']]],
    /* The order is the one of the text and not of the kinds. */
    ['sekcija 1, član 1', [['sekcija 1', 'uvod'], ['član 1', 'c1']]],
    /* No box has that number; it is no number of its own; it is another word. */
    ['član 40 drugog zakona', []],
    ['član 4.2, član 4a', []],
    ['učlan 4, članarina 4', []],
    ['Član [[#c4]]', []],
  ])('is found where a box has it: %s', (body, found) => {
    expect(typed(body)).toEqual(found)
  })

  it('is of a section alone on a page without articles, and of nothing on one without numbers', () => {
    expect(typed('član 2 i sekcija 2', TERMS, SECTIONS)).toEqual([['sekcija 2', 'uzrast']])
    expect(typed('član 2 i sekcija 2', PRESIDENT, SECTIONS)).toEqual([])
  })

  it('is made to follow its box with nothing else of the text touched', () => {
    const body = 'Po članu 4 i članu 5, kako je rečeno.'

    expect(tied(body, at(typedIn(RULEBOOK, body, ARTICLES, numbers), 1))).toBe('Po članu 4 i članu [[#c5]], kako je rečeno.')
  })

  it.each([
    ['po {član 5} kraj', 'po član [[#c5]] kraj'],
    ['po { članom 5 } kraj', 'po članom [[#c5]] kraj'],
    /* Not the word and the number alone in the brackets, or only one of the two brackets: the number alone is tied. */
    ['po {vidi član 5} kraj', 'po {vidi član [[#c5]]} kraj'],
    ['po {član 5 i dalje} kraj', 'po {član [[#c5]] i dalje} kraj'],
    ['po (član 5} kraj', 'po (član [[#c5]]} kraj'],
  ])('takes the brackets of a field of a table with it (%s)', (body, after) => {
    expect(tied(body, at(typedIn(RULEBOOK, body, ARTICLES, numbers), 0))).toBe(after)
  })

  it('stood in the version already only where the very same words did', () => {
    const one = at(typedIn(RULEBOOK, 'po članu 4', ARTICLES, numbers), 0)

    expect(wasTyped(one, 'To stoji po članu\n4 zakona.')).toBe(true)
    expect(wasTyped(one, 'To stoji po članu 40 zakona.')).toBe(false)
    expect(wasTyped(one, 'po članu [[#c4]]')).toBe(false)
  })
})
