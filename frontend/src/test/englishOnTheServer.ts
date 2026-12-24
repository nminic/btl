import type { Section, SentSection, Words } from '../pages/admin/pageAnswers'

type Pair = { sr: Words; en: Words }

const same = (one: Words, other: Words): boolean => one.heading === other.heading && one.body === other.body
const samePair = (one: Pair, other: Pair): boolean => same(one.sr, other.sr) && same(one.en, other.en)

/**
 * WHICH ENGLISH THE SERVER TAKES FOR READ (PR 982; PDL, 24.12.2026), over the sections saved before and the ones of the
 * version the draft is based on: the very pair of Serbian and English somebody pressed that he has read, the pair that was
 * published as read, or the pair that was read already and nothing changed in. Every other pair waits to be read, whoever
 * wrote it. The server is asked about the same examples (`englishRead.json`), so the two cannot part unseen.
 *
 * <p>What a machine wrote stays a machine's until it is read. The server knows it line by line and forgets it once no line
 * of the machine is left; here it is the whole section, which is told of the origin alone and never of the mark.
 */
export function savedByTheServer(saved: readonly Section[], published: readonly Section[], sent: readonly SentSection[]): Section[] {
  return sent.map(({ englishRead, ...now }) => ({
    ...now,
    englishOrigin:
      englishRead === 'no' && saved.some((one) => one.key === now.key && !one.englishReviewed && one.englishOrigin === 'machine')
        ? 'machine'
        : now.englishOrigin,
    englishReviewed:
      englishRead === 'said' || [...saved, ...published].some((one) => one.key === now.key && one.englishReviewed && samePair(one, now)),
  }))
}
