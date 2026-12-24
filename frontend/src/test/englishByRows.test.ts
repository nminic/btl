import { describe, expect, it } from 'vitest'
import type { EnglishRead, Section } from '../pages/admin/pageAnswers'
import { savedByTheServer } from './englishByRows'
import examples from './englishRead.json'

type Pair = readonly [string, string]
type Save = { over: string; sr: Pair; en: Pair; by: 'person' | 'machine'; read: EnglishRead; then: { reviewed: boolean; by: string } }
type Example = { says: string; version: { sr: Pair; en: Pair; reviewed: boolean } | null; saves: Save[] }

/* The list as it is read off the file, where a pair is a list of any length. */
const EXAMPLES: Example[] = JSON.parse(JSON.stringify(examples))
const words = ([heading, body]: Pair) => ({ heading, body })
const sectionOf = (sr: Pair, en: Pair, englishReviewed: boolean): Section => ({
  key: 'cene',
  gallery: null,
  sr: words(sr),
  en: words(en),
  englishReviewed,
  englishOrigin: 'person',
})

/**
 * THE SERVER THE CASES OF THE SCREEN TALK TO SAYS OF AN ENGLISH WHAT THE REAL ONE SAYS: the same examples are asked of both
 * (`englishRead.json`), as `writtenLinks.json` is. When the rule of the server is changed on purpose, an example is changed
 * with it, and the other side says what has to follow.
 */
describe('which English is read, save by save', () => {
  it.each(EXAMPLES)('$says', ({ version, saves }) => {
    const published = version === null ? [] : [sectionOf(version.sr, version.en, version.reviewed)]
    let draft = published

    const said = saves.map(({ over, sr, en, by, read }) => {
      const now = { key: 'cene', gallery: null, sr: words(sr), en: words(en), englishOrigin: by, englishRead: read }

      /* „version”: the draft was thrown away meanwhile, and what was known of its rows with it. */
      draft = savedByTheServer(over === 'version' ? published : draft, published, [now])

      return draft.map((one) => ({ reviewed: one.englishReviewed, by: one.englishOrigin }))
    })

    expect(said).toEqual(saves.map((one) => [one.then]))
  })

  /* The class of the server answers these the same way (measured over PR 982 at 6f42f91e8). */
  it.each<[string, readonly [Pair, Pair] | null, readonly [Pair, Pair, EnglishRead][], boolean[]]>([
    ['typed in the English of a new section that has no Serbian yet: for review', null, [[['', ''], ['', ''], 'written'], [['', ''], ['Fees', ''], 'written']], [true, false]],
    ['a new section saved empty by another hand, then its Serbian and then its English: read', null, [[['', ''], ['', ''], 'no'], [['', 'Prvi red.'], ['', ''], 'no'], [['', 'Prvi red.'], ['', 'The first line.'], 'written']], [false, false, true]],
    ['a new section with its Serbian and its English in the save that brings it: for review', null, [[['Cena', ''], ['Price', ''], 'written']], [false]],
    ['read, over a new Serbian and no English: taken when it is said again', null, [[['Cena', ''], ['', ''], 'said'], [['Cena', ''], ['', ''], 'said']], [false, true]],
    [
      'the English of the version typed back in over another Serbian: for review',
      [['3. Članarina', 'Prvi red.'], ['3. The fee', 'The first line.']],
      [
        [['3. Cena', 'Prvi red.'], ['3. The price', 'The first line.'], 'no'],
        [['3. Cena', 'Prvi red.'], ['3. The fee', 'The first line.'], 'no'],
        [['3. Cena', 'Prvi red.'], ['3. The fee', 'The first line!'], 'written'],
      ],
      [false, false, false],
    ],
    [
      'a line of the version typed back in: it says what it said there',
      [['3. Članarina', 'Prvi red.'], ['3. The fee', 'The first line.']],
      [
        [['3. Članarina', 'Prvi red.'], ['3. The fee', 'Another.'], 'no'],
        [['3. Cena', 'Prvi red.'], ['3. The fee', 'The first line.'], 'no'],
        [['3. Cena', 'Prvi red.'], ['3. The price', 'The first line.'], 'written'],
      ],
      [false, false, true],
    ],
  ])('%s', (_named, version, saves, reviewed) => {
    const published = version === null ? [] : [sectionOf(version[0], version[1], true)]
    let draft = published

    expect(
      saves.map(([sr, en, englishRead]) => {
        draft = savedByTheServer(draft, published, [{ key: 'cene', gallery: null, sr: words(sr), en: words(en), englishOrigin: 'person', englishRead }])

        return draft[0]?.englishReviewed
      }),
    ).toEqual(reviewed)
  })

  it('takes his word also for a line the Serbian has nothing beside, in the very save that brings it', () => {
    const published = [sectionOf(['3. Članarina', 'Prvi red.'], ['3. The fee', 'The first line.'], true)]
    const sent = { key: 'cene', gallery: null, sr: words(['3. Članarina', 'Prvi red.']), en: words(['3. The fee', 'The first line.\n\nOne more.']), englishOrigin: 'person' as const }

    expect(savedByTheServer(published, published, [{ ...sent, englishRead: 'said' }])[0]?.englishReviewed).toBe(true)
    expect(savedByTheServer(published, published, [{ ...sent, englishRead: 'written' }])[0]?.englishReviewed).toBe(false)
  })
})
