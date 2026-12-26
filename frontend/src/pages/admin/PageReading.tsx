import { useId, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { PageSectionBody } from '../../components/PageSectionBody'
import { Segmented } from '../../components/Segmented'
import { withReferences } from '../../components/references'
import { useI18n } from '../../i18n/useI18n'
import '../../styles/table.css'
import { LANGUAGES, type Box, type Change, type Language, type PageRead, type PageWords, type Renumbered } from './pageAnswers'
import {
  AN_ARTICLE,
  groupOf,
  groupsOf,
  hasArticles,
  levelsOf,
  numbersOf,
  referencesIn,
  runsBetween,
  type Consequence,
  type Numbers,
} from './pageBoxes'
import { differences, linesOfPieces, paragraphsIn, stretchesOf, type Line, type Piece } from './pageDiff'

/** The two languages of a page, one of them being looked at. The words of the two may be the caller's own. */
export function LanguageSwitch({
  language,
  onChange,
}: {
  language: Language
  onChange: (language: Language) => void
}) {
  const { t } = useI18n()

  return (
    <Segmented
      fit
      label={t('pageEditor.language')}
      options={[
        { key: 'sr', content: t('pageEditor.serbian') },
        { key: 'en', content: t('pageEditor.english') },
      ]}
      value={language}
      onChange={onChange}
    />
  )
}

/** A TEXT AS A VISITOR WILL READ IT, in one of its languages, drawn by the component every written page is drawn by. */
export function PageAsRead({ words, language, instead }: { words: PageRead; language: Language; instead?: ReactNode }) {
  return (
    <div className="page page-window__page">
      <p className="page-window__name" lang={language}>
        {words.title[language]}
      </p>

      {words.sections.map((section) => (
        <section key={section.key}>
          <h3 lang={language}>{section[language].heading}</h3>
          <PageSectionBody
            section={{ ...section[language], gallery: section.gallery }}
            language={language}
            instead={instead}
          />
        </section>
      ))}
    </div>
  )
}

/** One text laid over another, what is gone struck out and what is new marked, each said in words to who cannot see it. */
export function Compared({ pieces, language }: { pieces: Piece[]; language: Language }) {
  const { t } = useI18n()

  return pieces.map((piece, at) =>
    piece.what === 'same' ? (
      <span key={at} lang={language}>
        {piece.words}
      </span>
    ) : piece.what === 'removed' ? (
      <del key={at} className="page-diff__removed">
        <span className="visually-hidden">{t('pageReview.removedWords')} </span>
        <span lang={language}>{piece.words}</span>
      </del>
    ) : (
      <ins key={at} className="page-diff__added">
        <span className="visually-hidden">{t('pageReview.addedWords')} </span>
        <span lang={language}>{piece.words}</span>
      </ins>
    ),
  )
}

/** The same, line by line, for a text with headings in it: a heading is drawn as one and its marks are not shown, except
 *  where the mark itself is what changed, and then it is said in words. */
export function ComparedText({ pieces, language }: { pieces: Piece[]; language: Language }) {
  return <ComparedLines lines={linesOfPieces(pieces)} language={language} />
}

function ComparedLines({ lines, language }: { lines: Line[]; language: Language }) {
  const { t } = useI18n()

  return lines.map((line, at) => (
    <span key={at} className={line.heading ? 'page-diff__line-heading' : line.item ? 'page-diff__item' : undefined}>
      {line.marks.map((mark) => {
        /* Its rank only where the rank is what changed: the editor writes headings of one rank. */
        const words = `${line.marks.length === 1 ? t('pageReview.heading') : t('pageReview.headingOfRank', { level: mark.level })} `
        const key = `${mark.what} ${String(mark.level)}`

        return mark.what === 'removed' ? (
          <del key={key} className="page-diff__removed">
            <span className="visually-hidden">{t('pageReview.removedWords')} </span>
            {words}
          </del>
        ) : (
          <ins key={key} className="page-diff__added">
            <span className="visually-hidden">{t('pageReview.addedWords')} </span>
            {words}
          </ins>
        )
      })}
      <Compared pieces={line.pieces} language={language} />
    </span>
  ))
}

/** The text of a section with what changed in it, and what did not folded where it is long, until the whole is asked for. */
function ChangedText({ pieces, language, section }: { pieces: Piece[]; language: Language; section: string }) {
  const { t } = useI18n()
  const [whole, setWhole] = useState(false)
  const id = useId()
  const lines = linesOfPieces(pieces)
  const stretches = stretchesOf(lines)

  return (
    <>
      <span id={id}>
        {whole ? (
          <ComparedLines lines={lines} language={language} />
        ) : (
          stretches.map((one, at) =>
            one.folded ? (
              <span key={at} className="page-diff__calm">
                {/* Rows of a table are no paragraphs, and „0” over thirty of them would say that nothing was left out. */}
                {paragraphsIn(one.lines) === 0 ? '…' : t('pageReview.calm', { count: paragraphsIn(one.lines) })}
              </span>
            ) : (
              <ComparedLines key={at} lines={one.lines} language={language} />
            ),
          )
        )}
      </span>
      {stretches.some((one) => one.folded) && (
        <button
          type="button"
          className="page-table__action page-diff__whole"
          aria-label={t(whole ? 'pageReview.onlyChangedNamed' : 'pageReview.wholeNamed', { section })}
          aria-controls={id}
          aria-expanded={whole}
          onClick={({ currentTarget: button }) => {
            const stood = button.getBoundingClientRect().top

            flushSync(() => setWhole(!whole))

            /* The text grows above the button, so the window goes after it: the button and what stands over it stay where
               they were being looked at (the review of PR 1002, N2). */
            const sheet = button.closest('.prompt')

            if (sheet !== null) {
              sheet.scrollTop += button.getBoundingClientRect().top - stood
            }
          }}
        >
          {t(whole ? 'pageReview.onlyChanged' : 'pageReview.whole')}
        </button>
      )}
    </>
  )
}

/** What a row says of a box beside its heading; one whose words changed says it by showing them. */
const SAYS: Partial<Record<Change['what'], Record<Box['level'], string>>> = {
  new: { section: 'pageReview.new', article: 'pageReview.newArticle' },
  moved: { section: 'pageReview.moved', article: 'pageReview.movedArticle' },
  drawing: { section: 'pageReview.drawing', article: 'pageReview.drawing' },
  deleted: { section: 'pageReview.deleted', article: 'pageReview.deletedArticle' },
}

/** „Član 12. Povraćaj” or „4. Članarina”, as the page says it in that language; a page that numbers nothing says the
 *  heading alone. */
export function headingOf(box: Box, language: Language, numbers: Numbers, empty: string): string {
  const number = numbers.get(box.key)
  const heading = box[language].heading.trim() || empty

  return number === undefined ? heading : box.level === 'article' ? `${AN_ARTICLE[language]} ${number}. ${heading}` : `${number}. ${heading}`
}

/** The same with the section an article is in before it, for a list whose rows are of the whole page. */
export function placeInPage(boxes: readonly Box[], key: string, language: Language, numbers: Numbers, empty: string): string {
  const group = groupOf(groupsOf(boxes), key)

  /* In the order of the page, where a section stands before what is in it. */
  return boxes
    .filter((one) => one.key === key || one.key === group?.section.key)
    .map((one) => headingOf(one, language, numbers, empty))
    .join(' · ')
}

/**
 * THE NUMBERS THAT MOVED BY THEMSELVES, in sentences: which articles are others, and in how many places the text says it. Of
 * what is about to be done (`will`) and of what was.
 */
export function NumbersMoved({ runs, references, will = false }: Consequence & { will?: boolean }) {
  const { t } = useI18n()
  const { sr, en } = references
  const when = will ? 'will' : 'are'

  return (
    <>
      {runs.map(({ level, was, is }) => (
        <span key={`${level} ${was[0]}`}>
          {t(`pageNumbers.${level}.${was[0] === was[1] ? 'one' : 'many'}.${when}`, { from: was[0], to: was[1], nowFrom: is[0], nowTo: is[1] })}{' '}
        </span>
      ))}
      {sr + en > 0 && t(sr === en ? 'pageNumbers.referencesAlike' : 'pageNumbers.references', { sr, en })}
    </>
  )
}

/** What the portal numbers otherwise in one version than in another, as the server says it of a draft
 *  (`PageBoxesChecks.renumbered`). */
export function renumberedBetween(slug: string, before: PageWords, after: PageWords): Renumbered {
  const was = numbersOf(slug, before.boxes)
  const is = numbersOf(slug, after.boxes)
  const boxes = after.boxes.flatMap(({ key }) => {
    const [then, now] = [was.get(key), is.get(key)]

    return then === undefined || now === undefined || then === now ? [] : [{ key, was: then, is: now }]
  })
  const moved = new Map(boxes.map((one) => [one.key, one]))
  const references = after.boxes.flatMap((box) => {
    const old = before.boxes.find((one) => one.key === box.key)

    return old === undefined
      ? []
      : LANGUAGES.flatMap((language) => {
          const then = new Set(referencesIn(old[language].body))

          return [...new Set(referencesIn(box[language].body))].flatMap((to) => {
            const its = then.has(to) ? moved.get(to) : undefined

            return its === undefined ? [] : [{ section: box.key, language, to, was: its.was, is: its.is }]
          })
        })
  })

  return { boxes, references }
}

/**
 * „BROJEVI” (the plan of 25.12.2026): what has another number only because something was put in, moved or taken out before it.
 * It is no change of those articles, so none of them is among the changes and the English of none is to be read again; every
 * place that says a new number can be looked at one by one.
 */
export function RenumberedCard({
  slug,
  before,
  after,
  renumbered,
  language,
}: {
  slug: string
  before: PageWords | null
  after: PageWords
  renumbered: Renumbered
  language: Language
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const id = useId()
  const { boxes, references } = renumbered
  const empty = t('pageEditor.noHeading')
  const numbers = numbersOf(slug, after.boxes)
  const said = (one: Language): number => references.filter((row) => row.language === one).length
  /* One place in both languages is one row, and one that is in a single language says in which. */
  const rows = references.filter(
    (row, at) => references.findIndex((one) => one.section === row.section && one.to === row.to) === at,
  )
  const isIn = (row: (typeof rows)[number], one: Language) =>
    references.some((its) => its.section === row.section && its.to === row.to && its.language === one)
  const names = new Map(after.boxes.map((one) => [one.key, headingOf(one, language, numbers, empty)]))

  if (boxes.length === 0) {
    return null
  }

  /* The numbers of the boxes that stand in both, so the runs are the ones between what is compared. */
  const was = new Map(boxes.map((one) => [one.key, one.was]))
  const is = new Map(boxes.map((one) => [one.key, one.is]))

  return (
    <section className="page-numbers" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`} className="page-findings__title">
        {t('pageNumbers.title')}
      </h3>
      <p>
        <NumbersMoved runs={runsBetween(was, is, levelsOf([...(before?.boxes ?? []), ...after.boxes]))} references={{ sr: said('sr'), en: said('en') }} />{' '}
        {t(hasArticles(slug) ? 'pageNumbers.noChange' : 'pageNumbers.noChangeSections')}{' '}
        {rows.length > 0 && (
          <button type="button" className="page-table__action" aria-expanded={open} aria-controls={`${id}-rows`} onClick={() => setOpen(!open)}>
            {t(open ? 'pageNumbers.hide' : 'pageNumbers.show')}
          </button>
        )}
      </p>
      <div id={`${id}-rows`}>
        {open && (
          <div className="table-scroll">
            <table className="table page-numbers__table">
              <caption className="visually-hidden">{t('pageNumbers.rows')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('pageNumbers.where')}</th>
                  <th scope="col">{t('pageNumbers.reference')}</th>
                  <th scope="col">{t('pageNumbers.leadsTo')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`${row.section} ${row.to}`}>
                    <th scope="row">
                      <span lang={language}>{names.get(row.section)}</span>
                      {!isIn(row, 'en') && ` (${t('pageReview.inSerbian')})`}
                      {!isIn(row, 'sr') && ` (${t('pageReview.inEnglish')})`}
                    </th>
                    <td className="page-numbers__change">
                      <span aria-hidden="true">
                        {row.was} → {row.is}
                      </span>
                      <span className="visually-hidden">{t('pageNumbers.change', { was: row.was, is: row.is })}</span>
                    </td>
                    <td lang={language}>{names.get(row.to)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}

/**
 * WHICH OF THE BOXES A TEXT REFERS TO HAVE TO BE SAID BY NAME, or the comparison of the two texts would take one for another:
 * a reference turned to another box is printed with the same number where the one it led to is gone, or is a section and the
 * other an article. Nothing is named where the two refer to the same boxes in the same order.
 */
function toldApart(was: string, now: string, numbers: Numbers): Set<string> {
  const [first, second] = [referencesIn(was), referencesIn(now)]

  if (first.join() === second.join()) {
    return new Set()
  }

  const all = [...new Set([...first, ...second])]

  return new Set(all.filter((key) => all.some((other) => other !== key && numbers.get(other) === numbers.get(key))))
}

/**
 * WHAT IS DIFFERENT BETWEEN TWO TEXTS, box by box, in one language. Which boxes and why is the caller's list
 * (the server's own for a draft, `pageDiff.ts` for two versions); the words are compared here. What either of them refers to
 * is said by the number it has now, so that a number the portal moved by itself is not shown as a word somebody changed,
 * and by its heading as well where that number alone would hide that it is another box (`toldApart`).
 */
export function PageDifferences({
  slug,
  before,
  after,
  changes,
  language,
}: {
  slug: string
  before: PageWords
  after: PageWords
  changes: Change[]
  language: Language
}) {
  const { t } = useI18n()
  const empty = t('pageEditor.noHeading')
  const were = numbersOf(slug, before.boxes)
  const are = numbersOf(slug, after.boxes)
  /* One that is only in the first is said by the number it had there. */
  const known = new Map([...were, ...are])
  const wordsIn = (from: PageWords, key: string | null, numbers: Numbers, named: Set<string>) => {
    const box = from.boxes.find((one) => one.key === key)
    const said = (to: string) => {
      const target = named.has(to) ? from.boxes.find((one) => one.key === to) : undefined
      const number = String(numbers.get(to) ?? '?')

      /* The heading is put among words that are read as Markdown, so its own marks are not. */
      return target === undefined ? number : `${number} (${headingOf(target, language, numbers, empty).replace(/[*_`|[\]]/g, '\\$&')})`
    }

    return box === undefined ? { heading: '', body: '' } : { heading: box[language].heading, body: withReferences(box[language].body, said) }
  }

  return (
    <ul className="page-diff">
      {changes.map((change) => {
        const stays = after.boxes.some((one) => one.key === change.section)
        const box = (stays ? after : before).boxes.find((one) => one.key === change.section)
        const says = SAYS[change.what]?.[box?.level === 'article' ? 'article' : 'section']
        const place =
          change.section === null ? '' : placeInPage((stays ? after : before).boxes, change.section, 'sr', stays ? are : were, empty)
        const bodyIn = (from: PageWords) => from.boxes.find((one) => one.key === change.section)?.[language].body
        const [first, second] = [bodyIn(before), bodyIn(after)]
        const named = first === undefined || second === undefined ? new Set<string>() : toldApart(first, second, known)
        const was = change.section === null ? { heading: before.title[language], body: '' } : wordsIn(before, change.section, known, named)
        const now = change.section === null ? { heading: after.title[language], body: '' } : wordsIn(after, change.section, are, named)

        return (
          <li key={`${String(change.section)} ${change.what}`} className="page-diff__row">
            <h3 className="page-diff__heading">
              {change.section === null ? (
                t('admin.field.pageTitle')
              ) : (
                <span lang="sr">{place}</span>
              )}
              {says !== undefined && <span className="page-diff__what"> · {t(says)}</span>}
            </h3>
            {change.languages.length > 0 &&
              (change.languages.includes(language) ? (
                <div className="page-diff__words">
                  <p className="page-diff__title">
                    <Compared pieces={differences(was.heading, now.heading)} language={language} />
                  </p>
                  <ChangedText
                    key={language}
                    pieces={differences(was.body, now.body)}
                    language={language}
                    section={place}
                  />
                </div>
              ) : (
                <p className="page-window__quiet">{t('pageReview.otherLanguage')}</p>
              ))}
          </li>
        )
      })}
    </ul>
  )
}
