import type { Node } from 'prosemirror-model'
import { describe, expect, it } from 'vitest'
import { stateFor } from './commands'
import { fromMarkdown } from './convert'
import { guarded, writtenOf } from './keep'
import { placed } from './origin'

/* Which of the old pieces a piece stands for. A paragraph for each letter; where a letter says the
   same as another, the two are equal and not the same one. Of two equal ones nobody can tell which
   is left; what matters is that each old one is given once. */

const paragraphs = (letters: string): readonly Node[] =>
  letters === '' ? [] : fromMarkdown([...letters].join('\n\n')).children
const pairs = (now: string, then: string) =>
  placed(paragraphs(now), paragraphs(then)).map((place) => (place === null ? '-' : `${place.at}${place.same ? '' : '?'}`)).join(' ')

describe('which of the old pieces a piece stands for', () => {
  it.each([
    ['nothing touched', 'abc', 'abc', '0 1 2'],
    ['one changed', 'aXc', 'abc', '0 1? 2'],
    ['one put in', 'abNc', 'abc', '0 1 - 2'],
    ['one taken out', 'ac', 'abc', '0 2'],
    ['one that stood once and stands twice is the old one once', 'aa', 'a', '0 -'],
    ['two that stood and one that is left', 'a', 'aa', '1'],
    ['one put elsewhere', 'bca', 'abc', '1 2 0'],
    ['one changed after one that moved is the one that followed it', 'NaXc', 'abd', '- 0 1? 2?'],
    ['one changed where the one that followed is somebody else', 'Xab', 'ab', '- 0 1'],
    ['two equal ones, the first changed and the end too', 'XpaY', 'apak', '0? 1 2 3?'],
    ['two equal ones side by side, the first changed and the end too', 'XaY', 'aak', '0? 1 2?'],
    ['two equal ones, one taken out before them', 'XapY', 'daapk', '0? 1 3 4?'],
    ['two pairs of equal ones, the first changed and the end too', 'XbabY', 'ababk', '0? 1 2 3 4?'],
    ['two equal ones far from where they were, the nearer to the one before it', 'XcaY', 'sabcae', '0? 3 4 5?'],
    ['two equal ones, with one put in before them', 'NXpaY', 'apak', '0? - 1 2 3?'],
  ])('%s', (_, now, then, expected) => {
    expect(pairs(now, then)).toBe(expected)
  })

  it('keeps the writing of each of two equal tables at the end of a text where a paragraph is put in before them', () => {
    const text = '|Ime|\n|---|\n|a|\n\n| Ime |\n|---|\n| a |'
    const state = stateFor(text, () => undefined, { tables: true, drawing: false })
    const [paragraph] = paragraphs('N')

    expect(writtenOf(state.apply(guarded(state, state.tr.insert(0, paragraph ?? []))))).toBe(`N\n\n${text}`)
  })

  it('keeps the writing of the second of two equal tables, and of the cells nobody touched in the first', () => {
    /* Written as nobody here writes a table, with a link the editor does not make: the words of it
       would be all that is left of it if the table were written anew. */
    const odd = '|Ime  |Cena|\n|---|---|\n|  a|[s](https://www.а.rs/x)|\n| b | 2 |'
    const plain = '| Ime | Cena |\n|---|---|\n| a | [s](https://www.а.rs/x) |\n| b | 2 |'

    for (const [first, second] of [[odd, odd], [odd, plain], [plain, odd]] as const) {
      const state = stateFor(`${first}\n\nIzmeđu\n\n${second}`, () => undefined, { tables: true, drawing: true })
      const next = state.apply(guarded(state, state.tr.insertText('Q', 3)))

      expect(writtenOf(next).endsWith(`\n\nIzmeđu\n\n${second}`)).toBe(true)
      expect(writtenOf(next).startsWith(first === odd ? '| QIme |Cena|\n' : '| QIme | Cena |\n')).toBe(true)
      expect(writtenOf(next)).toContain(first.split('\n').slice(1).join('\n'))
    }
  })
})
