import { useId, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { PageSectionBody } from '../../components/PageSectionBody'
import { Segmented } from '../../components/Segmented'
import { withoutItsDay } from '../../data/lastChange'
import { useI18n } from '../../i18n/useI18n'
import type { Change, Language, PageWords, Section } from './pageAnswers'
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
export function PageAsRead({ words, language, instead }: { words: PageWords; language: Language; instead?: ReactNode }) {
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

/** What a row says of a section beside its heading; a section whose words changed says it by showing them. */
const SAYS: Partial<Record<Change['what'], string>> = {
  new: 'pageReview.new',
  moved: 'pageReview.moved',
  drawing: 'pageReview.drawing',
  deleted: 'pageReview.deleted',
}

/**
 * WHAT IS DIFFERENT BETWEEN TWO TEXTS, section by section, in one language. Which sections and why is the caller's list
 * (the server's own for a draft, `pageDiff.ts` for two versions); the words are compared here.
 */
export function PageDifferences({
  before,
  after,
  changes,
  language,
}: {
  before: PageWords
  after: PageWords
  changes: Change[]
  language: Language
}) {
  const { t } = useI18n()
  const nothing = { heading: '', body: '' }
  const wordsIn = (from: PageWords, key: string | null): Section['sr'] =>
    from.sections.find((one) => one.key === key)?.[language] ?? nothing

  return (
    <ul className="page-diff">
      {changes.map((change) => {
        const says = SAYS[change.what]
        const was = change.section === null ? { heading: before.title[language], body: '' } : wordsIn(before, change.section)
        const now = change.section === null ? { heading: after.title[language], body: '' } : wordsIn(after, change.section)

        return (
          <li key={`${String(change.section)} ${change.what}`} className="page-diff__row">
            <h3 className="page-diff__heading">
              {change.section === null ? (
                t('admin.field.pageTitle')
              ) : (
                <span lang="sr">{change.heading === '' ? t('pageEditor.noHeading') : change.heading}</span>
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
                    pieces={differences(withoutItsDay(was.body), withoutItsDay(now.body))}
                    language={language}
                    section={change.heading === '' ? t('pageEditor.noHeading') : change.heading}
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
