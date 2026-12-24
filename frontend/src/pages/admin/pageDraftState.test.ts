import { describe, expect, it } from 'vitest'
import { must } from '../../test/at'
import { aDraft, withOne } from '../../test/pagesOnTheServer'
import type { Proposal, Section } from './pageAnswers'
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

/** The section with an English of a person's that nobody has read. */
const UNREAD = must(STALE.find((one) => one.key === 'nagrade'), 'the section')
const typed = (language: 'sr' | 'en', body: string): DraftEvent => ({ what: 'typed', key: 'nagrade', language, words: { body } })
/** The section as the next save carries it. */
const sent = (now: DraftState) => toSend(now).sections.find((one) => one.key === 'nagrade')
const ANOTHER: DraftEvent[] = [{ what: 'overtaken' }, { what: 'otherRead', by: aDraft({ revision: 12 }) }, { what: 'overwritten' }]
/** That state once the server has answered its save, with what it says of the section. */
const answered = (now: DraftState, its: Partial<Section> = {}, of = toSend(now)): DraftState =>
  after(now, { what: 'saved', sent: of, said: aDraft({ revision: 8, sections: now.words.sections.map((one) => (one.key === 'nagrade' ? { ...one, ...its } : one)) }) })

describe('his words over the draft of another', () => {
  it.each(['machine', 'person'] as const)('say whose the English is as the server knew it last: a %s', (englishOrigin) => {
    const corrected = answered(through(...ASKED, COMES, typed('en', 'By hand.')), { englishOrigin })

    const correctedAgain = after(corrected, typed('en', 'By hand!'))

    expect(sent(ANOTHER.reduce(after, corrected))).toMatchObject({ en: { body: 'By hand.' }, englishOrigin, englishRead: 'no' })
    /* And one letter more before the other draft came to light. */
    expect(sent(ANOTHER.reduce(after, correctedAgain))).toMatchObject({ en: { body: 'By hand!' }, englishOrigin, englishRead: 'no' })
  })

  it('say a machine’s of what stood in the draft he opened, until he has read it', () => {
    const opened = begun(aDraft({ sections: STALE.map((one) => (one.key === 'nagrade' ? { ...one, englishOrigin: 'machine' } : one)) }))
    const over = (...before: DraftEvent[]) => sent([...before, ...ANOTHER, typed('en', 'By hand!')].reduce(after, opened))

    expect(over(typed('en', 'By hand.'))?.englishOrigin).toBe('machine')
    expect(over({ what: 'reviewed', key: 'nagrade' }, typed('sr', 'U martu.'))?.englishOrigin).toBe('person')
  })

  it.each<[string, DraftEvent[]]>([
    ['the version', [{ what: 'takenBack', key: 'nagrade', section: UNREAD }]],
    ['the old English', [{ what: 'keptTheOld', key: 'nagrade', old: UNREAD }, typed('sr', 'U martu.')]],
    ['a proposal of what people wrote', [...ASKED, { what: 'proposed', key: 'nagrade', id: 1, proposal: { ...PROPOSAL, englishOrigin: 'person' } }]],
  ])('say no longer that it is a machine’s where %s took its place', (_named, instead) => {
    const opened = begun(aDraft({ sections: STALE.map((one) => (one.key === 'nagrade' ? { ...one, englishOrigin: 'machine' } : one)) }))

    expect(sent([...instead, ...ANOTHER].reduce(after, opened))).toMatchObject({ englishOrigin: 'person', englishRead: 'no' })
  })

  it('say that an English is read which the server knew as read, and not one he typed since', () => {
    const read = answered(through(typed('en', 'Awards are given in February.')), { englishReviewed: true })
    const over = ANOTHER.reduce(after, read)
    const typedSince = ANOTHER.reduce(after, after(read, typed('en', 'Awards are given in February!')))

    expect(sent(over)?.englishRead).toBe('said')
    expect(sent(typedSince)?.englishRead).toBe('no')
    expect(typedSince.words.sections.find((one) => one.key === 'nagrade')?.englishReviewed).toBe(false)
  })
})

describe('what goes over the draft of another', () => {
  it('stays a machine’s where a proposal was taken and not saved yet, whatever he puts right in it then', () => {
    expect(sent([...ANOTHER, typed('en', 'By hand.')].reduce(after, through(...ASKED, COMES)))?.englishOrigin).toBe('machine')
  })

  it('is said to be read once more where the other had changed the Serbian alone', () => {
    const his = aDraft({ sections: withOne('nagrade', (was) => ({ ...was, englishReviewed: true })) })
    const over = (theirs: Section[]) =>
      answered(
        ([{ what: 'typed', key: 'kraj', language: 'sr', words: { body: 'Nova.' } }, { what: 'overtaken' }, { what: 'otherRead', by: aDraft({ revision: 12, sections: theirs }) }, { what: 'overwritten' }] satisfies DraftEvent[]).reduce(after, begun(his)),
        { englishReviewed: false },
      ).saving.at

    expect(over(STALE)).toBe('saving')
    expect(over(his.sections)).toBe('saved')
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

describe('„Pregledano” that the server did not take', () => {
  const READ: DraftEvent = { what: 'reviewed', key: 'nagrade' }

  it('goes once more where its Serbian went with it, and no more than that otherwise: the window shows what was answered', () => {
    const withItsSerbian = answered(through(typed('sr', 'U martu.'), READ), { englishReviewed: false })
    const byItself = answered(through(READ), { englishReviewed: false })

    expect(withItsSerbian.saving.at).toBe('saving')
    expect(sent(withItsSerbian)?.englishRead).toBe('said')
    expect(byItself.saving.at).toBe('saved')

    /* A section that was not there before went with its Serbian too. */
    const added = through({ what: 'added', key: 'nova' }, { what: 'typed', key: 'nova', language: 'sr', words: { body: 'Nova.' } }, { what: 'reviewed', key: 'nova' })
    const save = toSend(added)
    const said = aDraft({ revision: 8, sections: added.words.sections.map((one) => (one.key === 'nova' ? { ...one, englishReviewed: false } : one)) })

    expect(after(added, { what: 'saved', sent: save, said }).saving.at).toBe('saving')
    expect(byItself.words.sections.find((one) => one.key === 'nagrade')?.englishReviewed).toBe(false)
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

describe('an English is said to be written for its Serbian', () => {
  const PUT_BACK = [typed('sr', 'Nagrade se dodeljuju u martu.'), typed('en', 'March.'), typed('sr', 'Nagrade se dodeljuju u februaru.'), typed('en', 'March. Two.')]

  it('where all of it that the save brings was typed after the last letter of the Serbian', () => {
    expect(sent(through(typed('sr', 'U martu.'), typed('en', 'In March.')))?.englishRead).toBe('written')
    expect(sent(through(...PUT_BACK))?.englishRead).toBe('no')
  })

  it('of a new section too, and „pregledano” is not taken back by what he puts right after it', () => {
    const added = through({ what: 'added', key: 'nova' })

    expect(toSend(added).sections.at(-1)).toMatchObject({ key: 'nova', englishRead: 'written' })
    expect(sent(through({ what: 'reviewed', key: 'nagrade' }, typed('en', 'By hand.')))?.englishRead).toBe('said')
  })

  it('and by what the server has: an answer that was lost brought nothing there, and one that came did', () => {
    const first = through(...PUT_BACK.slice(0, 2))
    const save = toSend(first)
    const rest = PUT_BACK.slice(2)
    const lost = after(first, { what: 'failed', sent: save, saving: { at: 'notSaved' }, mayStand: true })

    expect(sent(rest.reduce(after, lost))?.englishRead).toBe('no')
    expect(sent(rest.reduce(after, answered(first)))?.englishRead).toBe('written')
    /* It was out while he went on. */
    expect(sent(answered(rest.reduce(after, first), {}, save))?.englishRead).toBe('written')
    /* And what he put right while it was out is not in it. */
    expect(sent(answered([typed('en', 'March!'), ...rest].reduce(after, first), {}, save))?.englishRead).toBe('no')
  })

  it('whatever was put right over an older Serbian of another section', () => {
    const elsewhere: DraftEvent[] = PUT_BACK.map((one) => ({ ...one, key: 'kraj' }))

    expect(sent(through(...elsewhere, typed('en', 'By hand.')))?.englishRead).toBe('written')
    expect(sent(through(...elsewhere, typed('sr', 'U martu.'), typed('en', 'In March.')))?.englishRead).toBe('written')
  })

  it.each<[string, DraftEvent[]]>([
    ['a section put back to its version', [{ what: 'takenBack', key: 'nagrade', section: must(STALE.find((one) => one.key === 'nagrade'), 'the section') }]],
    ['his words over the draft of another', ANOTHER],
    ['a proposal, and a Serbian changed after it', [...ASKED, COMES, typed('sr', 'U martu.')]],
    ['the old English kept, and a Serbian changed after it', [{ what: 'keptTheOld', key: 'nagrade', old: must(STALE.find((one) => one.key === 'nagrade'), 'the section') }, typed('sr', 'U martu.')]],
  ])('and not where he puts something right over %s, before that is saved', (_named, before) => {
    const now = after(through(...before), typed('en', 'In March.'))

    expect(sent(now)?.englishRead).toBe('no')
    expect(sent(after(answered(now), typed('en', 'In March!')))?.englishRead).toBe('written')
  })
})

describe('a proposal', () => {
  it('takes the place of the very English it was made of', () => {
    expect(english(through(...ASKED, COMES))).toEqual(PROPOSAL.en)
  })

  it('is read by nobody, whatever was said of the English it takes the place of', () => {
    expect(sent(through({ what: 'reviewed', key: 'nagrade' }, ...ASKED, COMES))).toMatchObject({ englishOrigin: 'machine', englishRead: 'no' })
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
