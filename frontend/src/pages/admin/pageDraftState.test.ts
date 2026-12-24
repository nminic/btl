import { describe, expect, it } from 'vitest'
import { must } from '../../test/at'
import { aDraft, withOne } from '../../test/pagesOnTheServer'
import type { Proposal, Section } from './pageAnswers'
import { after, begun, type DraftEvent, type DraftState } from './pageDraftState'

/**
 * THE TWO GUARDS OF A PROPOSAL THAT STAND BEHIND ANOTHER ONE: the box of the English is locked while one is on its way, and
 * a draft that is loaded has other words as a rule. The windows cannot show either of them missing, so they are held here,
 * over the state itself.
 */

const STALE = withOne('nagrade', (was) => ({ ...was, sr: { ...was.sr, body: 'Nagrade se dodeljuju u februaru.' }, englishReviewed: false }))
const PROPOSAL: Proposal = {
  section: 'nagrade',
  en: { heading: '4. Awards', body: 'Awards are given in February.' },
  englishOrigin: 'machine',
  headingChanged: null,
  changed: [{ line: 1, from: 'translated', was: 'Awards are given in January.' }],
  dropped: [],
}
const ASKED: DraftEvent[] = [
  { what: 'asked', key: 'nagrade', id: 1 },
  { what: 'askedOver', key: 'nagrade', id: 1 },
]
const COMES: DraftEvent = { what: 'proposed', key: 'nagrade', id: 1, proposal: PROPOSAL }
const through = (...events: DraftEvent[]): DraftState => events.reduce(after, begun(aDraft({ sections: STALE })))
const english = ({ words }: DraftState): Section['en'] => must(words.sections.find((one) => one.key === 'nagrade'), 'the section').en

describe('the draft of another', () => {
  it('is loaded once: a second press that comes back late takes nothing he typed since', () => {
    const his = aDraft({ revision: 12, sections: STALE })
    const now = through(
      { what: 'overtaken' },
      { what: 'otherRead', by: null },
      { what: 'reading', id: 1 },
      { what: 'loaded', id: 1, by: his },
      { what: 'typed', key: 'nagrade', language: 'en', words: { body: 'By hand.' } },
      { what: 'loaded', id: 1, by: his },
    )

    expect(english(now).body).toBe('By hand.')
  })
})

describe('a proposal', () => {
  it('takes the place of the very English it was made of', () => {
    expect(english(through(...ASKED, COMES))).toEqual(PROPOSAL.en)
  })

  it('takes the place of no other English, whoever wrote it meanwhile', () => {
    const now = through(...ASKED, { what: 'typed', key: 'nagrade', language: 'en', words: { body: 'By hand.' } }, COMES)

    expect(english(now).body).toBe('By hand.')
    expect(now.proposing.nagrade).toEqual({ asking: null, said: { at: 'late' }, taken: null })
  })

  it('is not taken into the draft of another, also where the section says the same there', () => {
    const now = through(
      ...ASKED,
      { what: 'overtaken' },
      { what: 'otherRead', by: aDraft({ revision: 12, sections: STALE }) },
      { what: 'reading', id: 1 },
      { what: 'loaded', id: 1, by: aDraft({ revision: 12, sections: STALE }) },
      COMES,
    )

    expect(english(now).body).toBe('Awards are given in January.')
    expect(now.proposing.nagrade).toEqual({ asking: null, said: { at: 'late' }, taken: null })
  })
})
