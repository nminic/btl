import type { Section, SentSection, Words } from '../pages/admin/pageAnswers'

/**
 * WHAT THE SERVER KNOWS OF THE ENGLISH OF A DRAFT, ROW BY ROW (`EnglishBeside.java` and `PageText.java`, PR 982): which
 * Serbian each English row was written for, and by whom. The server never believes a save that an English is read; it works
 * that out of this, and of what the writer said (`englishRead`):
 *
 * <ul>
 * <li>`said`: he said that he has read it. Not taken in the save that changes the Serbian under an English that stays;
 * <li>`written`: he typed in the English after the last letter of the Serbian. It is read then where the mark stood over the
 *     same Serbian, or where every row is known to be of its own Serbian; a row changed in both languages at once is not, and
 *     neither is one typed in the English alone, with no Serbian beside it;
 * <li>`no`: nobody has. It never raises the mark, and takes none from a section nothing changed in. What an English row that
 *     came with it was written for, nobody knows.
 * </ul>
 *
 * <p><b>IT WAS MILDER THAN THE SERVER, and that hid three faults</b> (the review of PR 985, second round): it knew nothing of
 * rows, so one corrected letter called a machine's whole proposal read. Both are now asked about the same examples
 * (`englishRead.json`), as they are about the links of a text (`writtenLinks.json`). One thing is simpler here on purpose:
 * a row is found by its words and then by its place, and the server also follows one that was moved and reworded at once.
 * Over what the screen sends in 6,000 storms (60,263 saves) the class of the server said the same of all but five.
 */

type Row = {
  english: string
  /** The Serbian it was written for, or null where nobody knows. */
  of: string | null
  by: 'version' | 'person' | 'machine'
}

/** By the section as the server answered it: a draft thrown away takes what was known of it along. */
const known = new WeakMap<Section, Row[]>()

/** The heading is the first row, also where it is empty; a blank row of the text is none. */
export const rowsIn = ({ heading, body }: Words): string[] => [`## ${heading}`, ...body.split('\n').filter((row) => row.trim() !== '')]

const isBlank = (row: string): boolean => row.replace('## ', '').trim() === ''

const NOTHING = { sr: { heading: '', body: '' }, en: { heading: '', body: '' } }

const same = (one: Words, other: Words): boolean => one.heading === other.heading && one.body === other.body

/** What is known of a section nobody saved here: one of a version, or one a case put into the draft by hand. */
function begun(section: Section, version: Section | undefined): Row[] {
  const serbian = rowsIn(section.sr)
  const then = version === undefined ? [] : rowsIn(version.en)
  const itsSerbian = version === undefined ? [] : rowsIn(version.sr)

  return rowsIn(section.en).map((english, at) => {
    const stood = then[at] === english

    return {
      english,
      of: section.englishReviewed ? (serbian[at] ?? null) : stood && version?.englishReviewed === true ? (itsSerbian[at] ?? null) : null,
      by: section.englishOrigin === 'machine' && !stood ? 'machine' : 'version',
    }
  })
}

const knownOf = (section: Section, version: Section | undefined): Row[] => known.get(section) ?? begun(section, version)

/** What a translator is asked: every row of the Serbian, with its English where there is one that was written for it. */
export function besideEachRow(section: Section, version: Section | undefined): { serbian: string; english: string | null; by: Row['by'] }[] {
  const rows = knownOf(section, version)

  return rowsIn(section.sr).map((serbian, at) => {
    const its = rows[at]

    return { serbian, english: its?.of === serbian ? its.english : null, by: its?.by ?? 'person' }
  })
}

/** The sections of a draft after a save, over the ones saved before it and the ones of the version it is based on. */
export function savedByTheServer(saved: readonly Section[], published: readonly Section[], sent: readonly SentSection[]): Section[] {
  return sent.map(({ englishRead, ...now }) => {
    const was = saved.find((one) => one.key === now.key)
    const version = published.find((one) => one.key === now.key)
    const serbian = rowsIn(now.sr)
    /* A new section is one that was empty until now. */
    const { sr, en } = was ?? version ?? NOTHING
    const before = rowsIn(sr)
    const rows = was === undefined ? [] : knownOf(was, version)
    const sameSerbian = was !== undefined && same(was.sr, now.sr)
    const sameEnglish = was !== undefined && same(was.en, now.en)
    const inVersion = version === undefined ? [] : begun(version, version)
    const said = englishRead === 'said' && (same(sr, now.sr) || !same(en, now.en))
    const followed = rowsIn(now.en).map((english, at): Row => {
      if (said) {
        return { english, of: serbian[at] ?? null, by: 'person' }
      }

      const stood = rows[at]?.english === english ? rows[at] : rows.find((one) => one.english === english)
      /* Typed together with its Serbian, or before a Serbian that was put back, it may be of another one. */
      const together = englishRead === 'no' || before[at] !== serbian[at]
      /* The English the version has beside this very Serbian is of it, however it came back. */
      const itsOwn = !together || inVersion.some((one) => one.english === english && one.of === serbian[at])

      return stood ?? { english, of: itsOwn ? (serbian[at] ?? null) : null, by: now.englishOrigin }
    })
    const ofAMachine = followed.some((one) => one.by === 'machine')
    const everyRow = followed.length === serbian.length && followed.every((one, at) => (isBlank(one.english) ? isBlank(serbian[at] ?? '') : one.of === serbian[at] && !isBlank(serbian[at] ?? '')))
    const stands = sameSerbian && was.englishReviewed
    const isNew = followed.map((one) => !rows.some((row) => row.english === one.english))
    /* Typed in the English alone: a row past the last one of the Serbian, or one more than there were. */
    const alone = isNew.some((itIs, at) => itIs && !isBlank(followed[at]?.english ?? '') && isBlank(serbian[at] ?? '')) || (isNew.includes(true) && followed.length > Math.max(serbian.length, rows.length))
    const made: Section = {
      ...now,
      englishOrigin: ofAMachine ? 'machine' : now.englishOrigin,
      englishReviewed:
        version !== undefined && same(version.sr, now.sr) && same(version.en, now.en)
          ? version.englishReviewed || said || (stands && sameEnglish)
          : said || (sameEnglish ? stands : !ofAMachine && englishRead === 'written' && !alone && (stands || everyRow)),
    }

    known.set(made, followed)

    return made
  })
}
