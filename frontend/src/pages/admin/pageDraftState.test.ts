import { describe, expect, it } from 'vitest'
import { must } from '../../test/at'
import { ARTICLES, aDraft, withOne } from '../../test/pagesOnTheServer'
import type { Proposal, Box } from './pageAnswers'
import { after, begun, toSend, type DraftEvent, type DraftState } from './pageDraftState'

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
const through = (...events: DraftEvent[]): DraftState => events.reduce(after, begun(aDraft({ boxes: STALE })))
const english = ({ words }: DraftState): Box['en'] => must(words.boxes.find((one) => one.key === 'nagrade'), 'the section').en

describe('the draft of another', () => {
  it('is loaded once: a second press that comes back late takes nothing he typed since', () => {
    const his = aDraft({ revision: 12, boxes: STALE })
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

const typed = (language: 'sr' | 'en', body: string, key = 'nagrade'): DraftEvent => ({ what: 'typed', key, language, words: { body } })
const READ: DraftEvent = { what: 'reviewed', key: 'nagrade' }
const READ_C4: DraftEvent = { what: 'reviewed', key: 'c4' }
/** The section as the next save carries it, and as the window shows it. */
const sent = (now: DraftState, key = 'nagrade') => toSend(now).boxes.find((one) => one.key === key)
const shown = ({ words }: DraftState, key = 'nagrade') => words.boxes.find((one) => one.key === key)
const ANOTHER: DraftEvent[] = [{ what: 'overtaken' }, { what: 'otherRead', by: aDraft({ revision: 12 }) }, { what: 'overwritten' }]
/** The section as it stands in the version the draft is based on. */
const PUBLISHED: Box = must(aDraft().boxes.find((one) => one.key === 'nagrade'), 'the section')

describe('an English is said to be read', () => {
  it('over the very words he pressed it over, and again in every save while they stand', () => {
    const pressed = through(typed('sr', 'U martu.'), typed('en', 'In March.'), READ)
    const lost = after(pressed, { what: 'failed', sent: toSend(pressed), saving: { at: 'notSaved' }, mayStand: false })
    const elsewhere = [typed('sr', 'Nova.', 'kraj'), { what: 'movedTo', key: 'nagrade', place: 0 } satisfies DraftEvent].reduce(after, lost)

    expect([pressed, lost, elsewhere].map((now) => sent(now)?.englishRead)).toEqual(['said', 'said', 'said'])
    expect(sent(elsewhere, 'kraj')?.englishRead).toBe('no')
    expect(shown(pressed)?.englishReviewed).toBe(true)
  })

  it.each<[string, DraftEvent[]]>([
    ['a letter of the Serbian', [typed('sr', 'U martu.')]],
    ['a letter of the English', [typed('en', 'By hand.')]],
    ['a letter, also where he takes it out again', [typed('en', 'By hand.'), typed('en', 'Awards are given in January.')]],
    ['a proposal in its place', [...ASKED, COMES]],
  ])('no longer after %s', (_named, then) => {
    const now = then.reduce(after, through(READ))

    expect(sent(now)?.englishRead).toBe('no')
    expect(shown(now)?.englishReviewed).toBe(false)
    expect(sent(after(now, READ))?.englishRead).toBe('said')
  })

  it('by nobody where a letter goes into a section that was published as read, or a new one is begun', () => {
    const now = through(typed('en', 'By hand.', 'kraj'), { what: 'added', key: 'nova', level: 'section', place: 5 })

    expect(['kraj', 'nova'].map((key) => [shown(now, key)?.englishReviewed, sent(now, key)?.englishRead])).toEqual([
      [false, 'no'],
      [false, 'no'],
    ])
  })

  it('where he keeps the old one beside the new Serbian, and not where he takes the whole section back', () => {
    const over = through(...ASKED, COMES)

    expect(sent(after(over, { what: 'keptTheOld', key: 'nagrade', old: PUBLISHED }))).toMatchObject({ en: PUBLISHED.en, englishOrigin: 'person', englishRead: 'said' })

    const back = after(over, { what: 'takenBack', key: 'nagrade', box: PUBLISHED })

    expect(sent(back)).toMatchObject({ sr: PUBLISHED.sr, en: PUBLISHED.en, englishRead: 'no' })
    expect(shown(back)?.englishReviewed).toBe(true)
  })

  it('over the draft of another only where he pressed it in this window, and the rest is for the server to say', () => {
    const now = ANOTHER.reduce(after, through(READ))

    expect(toSend(now).boxes.map((one) => one.englishRead)).toEqual(['no', 'no', 'no', 'said', 'no'])
    expect(now.words.boxes.map((one) => one.englishReviewed)).toEqual([false, false, false, true, false])
  })
})

describe('whose an English is', () => {
  it('is a machine’s as it was proposed, and a person’s once he types in it, whatever he does to the Serbian', () => {
    const taken = through(...ASKED, COMES)

    expect(sent(after(taken, typed('sr', 'U martu.')))?.englishOrigin).toBe('machine')
    expect(sent(after(taken, typed('en', 'By hand.')))?.englishOrigin).toBe('person')
  })
})

describe('the choice between two drafts', () => {
  it.each<[string, DraftEvent]>([
    ['his words', { what: 'overwritten' }],
    ['the other draft', { what: 'reading', id: 2 }],
  ])('is made once: %s, pressed before the window has drawn the first press, chooses nothing', (_named, second) => {
    const chosen = through(...ANOTHER)

    expect(after(chosen, second)).toBe(chosen)
  })
})

describe('the draft of another that is being read for him', () => {
  it('is not loaded into a draft he is throwing away meanwhile, also where he keeps it after all', () => {
    const reading = through({ what: 'overtaken' }, { what: 'otherRead', by: null }, { what: 'reading', id: 1 })
    const kept = ([{ what: 'paused' }, { what: 'resumed' }, { what: 'loaded', id: 1, by: aDraft({ revision: 12, savedBy: 'Žarko Šarić' }) }] satisfies DraftEvent[]).reduce(after, reading)

    expect(kept.words).toBe(reading.words)
    expect(kept.saving).toMatchObject({ at: 'moved', by: null })
  })
})

describe('a section with its articles', () => {
  const begin = begun(aDraft({ boxes: [...ARTICLES] }))
  const its = ARTICLES.slice(3, 7)
  const gone = after(begin, { what: 'removed', key: 'clanarina' })

  it('goes with them, and comes back as it was, to where it was', () => {
    expect(gone.words.boxes.map((one) => one.key)).toEqual(['uvod', 'c1', 'c2', 'kraj', 'c6'])

    const back = after(gone, { what: 'putBack', boxes: its, place: 3 })

    expect(back.words.boxes).toEqual(ARTICLES)
    expect(toSend(back).boxes.map(({ englishRead }) => englishRead)).not.toContain('said')
  })

  it('comes back with what he pressed of its English, for the words are the same', () => {
    const pressed = [READ_C4, { what: 'removed', key: 'clanarina' }, { what: 'putBack', boxes: its, place: 3 }] satisfies DraftEvent[]

    expect(sent(pressed.reduce(after, begin), 'c4')?.englishRead).toBe('said')
  })

  it('takes the proposals for any of them with it, and no other', () => {
    const asked = [
      { what: 'asked', key: 'c4', id: 1 },
      { what: 'asked', key: 'c1', id: 2 },
      { what: 'removed', key: 'clanarina' },
    ] satisfies DraftEvent[]

    expect(Object.keys(asked.reduce(after, begin).proposing)).toEqual(['c1'])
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
      { what: 'otherRead', by: aDraft({ revision: 12, boxes: STALE }) },
      { what: 'reading', id: 1 },
      { what: 'loaded', id: 1, by: aDraft({ revision: 12, boxes: STALE }) },
      COMES,
    )

    expect(english(now).body).toBe('Awards are given in January.')
    expect(now.proposing.nagrade).toEqual({ asking: null, said: { at: 'late' }, taken: null })
  })
})
