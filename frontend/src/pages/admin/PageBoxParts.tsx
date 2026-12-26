import { memo } from 'react'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionSymbolIcon } from '../../app/icons'
import { PageSectionBody } from '../../components/PageSectionBody'
import type { Target } from '../../components/references'
import { useI18n } from '../../i18n/useI18n'
import type { Box, Language } from './pageAnswers'
import { groupOf, isNumbered, rangeOf, THE_SIGNATURE, type Group, type Level, type Numbers } from './pageBoxes'
import { headingOf } from './PageReading'

/** Where the writing of an opened box begins: what is said of its English, or its heading where nothing is. */
export const PROPOSAL = 'page-proposal'
export const HEADING = 'page-heading'
/** The box that is open, which is brought into sight when another one is. */
export const OPEN_BOX = 'page-box-open'
export const TEXT_LABEL = 'page-text-label'

/**
 * THE NAMES AND THE NUMBERS OF THE BOXES, in the language that is written: held for as long as none of them is another one, so
 * that a letter typed in one text draws no other box again.
 */
export type Outline = { slug: string; language: Language; numbers: Numbers; targets: readonly Target[]; names: ReadonlyMap<string, string> }

export function outlineOf(slug: string, boxes: readonly Box[], groups: readonly Group[], numbers: Numbers, language: Language, empty: string): Outline {
  return {
    slug,
    language,
    numbers,
    names: new Map(boxes.map((one) => [one.key, headingOf(one, language, numbers, empty)])),
    targets: boxes.flatMap((one) => {
      const number = numbers.get(one.key)
      const section = one.level === 'article' ? groupOf(groups, one.key)?.section : undefined

      return number === undefined
        ? []
        : [
            {
              key: one.key,
              number,
              kind: one.level,
              title: one[language].heading.trim(),
              within: section === undefined ? '' : headingOf(section, language, numbers, empty),
            },
          ]
    }),
  }
}

/** What a box is called to who listens to the page: „Član 12. Povraćaj”. */
export const nameIn = (outline: Outline, key: string): string => String(outline.names.get(key))

/* ---------------------------------------------------------- one of the boxes */

/**
 * A BOX THAT IS ONLY READ, with what it refers to as buttons that lead there. Memoised, because every section of a page is
 * drawn at once on two of the pages and a letter typed into one of them is no reason to read the others again.
 */
export const ClosedBox = memo(function ClosedBox({
  box,
  title,
  marks,
  outline,
  onOpen,
}: {
  box: Box
  title: string
  marks: string
  outline: Outline
  onOpen: (key: string) => void
}) {
  const { t } = useI18n()
  const { language, names, numbers } = outline
  const words = box[language]
  const said = words.body.trim() !== '' || box.gallery !== null

  return (
    <article className="page-box">
      <div className="page-box__head">
        <h3 className="page-box__name">
          <span lang={language}>{title}</span>
          {marks !== '' && <span className="page-editor__mark"> · {marks}</span>}
        </h3>
        <button type="button" className="page-table__action" aria-label={t('pageEditor.editNamed', { name: title })} onClick={() => onOpen(box.key)}>
          {t('pageEditor.edit')}
        </button>
      </div>
      {said && (
        <div className="page-box__text">
          <PageSectionBody
            section={{ heading: words.heading, body: words.body, gallery: box.gallery }}
            language={language}
            instead={<p className="page-window__quiet">{t(box.gallery === 'prices' ? 'editor.pricesHere' : 'editor.ducatsHere')}</p>}
            reference={(to) => {
              const number = numbers.get(to)

              return number === undefined ? (
                <button type="button" className="page-reference page-reference--gone" onClick={() => onOpen(box.key)}>
                  {t(box.level === 'article' ? 'editor.goneArticle' : 'editor.goneSection')}
                </button>
              ) : (
                <button
                  type="button"
                  className="page-reference"
                  aria-label={names.get(to)}
                  title={names.get(to)}
                  onClick={() => onOpen(to)}
                >
                  {number}
                </button>
              )
            }}
          />
        </div>
      )}
    </article>
  )
})

/** „+ Dodaj član ovde”: before the first, between every two and after the last. */
export function Adder({ level, after, onAdd }: { level: Level; after: string | null; onAdd: () => void }) {
  const { t } = useI18n()
  const words = t(level === 'article' ? 'pageEditor.addArticleHere' : 'pageEditor.addSectionHere')

  return (
    <div className="page-adder">
      <button
        type="button"
        className="page-adder__button"
        aria-label={after === null ? t('pageEditor.addAtStart', { add: words }) : t('pageEditor.addAfter', { add: words, name: after })}
        onClick={onAdd}
      >
        + {words}
      </button>
    </div>
  )
}

/** What the portal writes under the last box, which nobody can type, move or delete here. */
export function Signature({ slug, language }: { slug: string; language: Language }) {
  const { t } = useI18n()

  return (
    isNumbered(slug) && (
      <div className="page-signature">
        <hr className="page-signature__line" />
        <p lang={language}>{THE_SIGNATURE[language]}</p>
        <p className="page-window__quiet">{t('pageEditor.signatureSays')}</p>
      </div>
    )
  )
}

export type Way = 'up' | 'down'

export const arrowAt = (of: 'section' | 'box', way: Way): string => `page-${of}-${way}`

/** The two steps of a box among the others of its kind; at an edge the button does nothing and says so. */
export function Arrows({
  of,
  name,
  steps,
  onMove,
}: {
  of: 'section' | 'box'
  name: string
  /** Where each of the two leads, or null at the edge. */
  steps: Record<Way, number | null>
  onMove: (way: Way, to: number) => void
}) {
  const { t } = useI18n()

  return (
    <span className="page-editor__arrows">
      {(['up', 'down'] as const).map((way) => {
        const to = steps[way]

        return (
          <button
            key={way}
            type="button"
            id={arrowAt(of, way)}
            className="page-table__icon page-editor__arrow"
            aria-label={t(`pageEditor.${way}`, { section: name })}
            aria-disabled={to === null}
            onClick={() => {
              if (to !== null) {
                onMove(way, to)
              }
            }}
          >
            <ActionSymbolIcon of={SYMBOL[way]} className="page-table__symbol" />
          </button>
        )
      })}
    </span>
  )
}

/* ------------------------------------------------------- the list of the page */

/**
 * THE WHOLE PAGE BESIDE THE ONE THAT IS OPEN: the sections with the numbers of their articles, and the articles of the open
 * one. Sixty-eight of them are two presses away and none of them a scroll.
 */
export function PageList({
  groups,
  outline,
  group,
  open,
  marksOf,
  onOpen,
}: {
  groups: readonly Group[]
  outline: Outline
  group: Group
  /** The key of the open box. */
  open: string
  marksOf: (these: readonly Box[]) => string[]
  onOpen: (key: string) => void
}) {
  const { t } = useI18n()
  const { language, numbers } = outline
  const withArticles = groups.some((one) => one.articles.length > 0)
  const nameOf = (box: Box): string => {
    const number = numbers.get(box.key)
    const heading = box[language].heading.trim() || t('pageEditor.noHeading')

    return number === undefined ? heading : `${number}. ${heading}`
  }

  return (
    <section className="page-editor__list" aria-label={t(withArticles ? 'pageEditor.sectionsAndArticles' : 'pageEditor.listOfSections')}>
      <ol className="page-editor__sections">
        {groups.map((one) => {
          const { section, articles } = one
          const isOpen = one === group
          const range = rangeOf(one, numbers)
          /* A closed section answers for what is in it, an open one shows it. */
          const marks = marksOf(isOpen ? [section] : [section, ...articles])

          return (
            <li key={section.key}>
              <button
                type="button"
                className={section.key === open ? 'page-editor__one page-editor__one--open' : 'page-editor__one'}
                aria-current={section.key === open ? true : undefined}
                aria-expanded={withArticles ? isOpen && articles.length > 0 : undefined}
                onClick={() => onOpen(entryOf(one))}
              >
                {withArticles && (
                  <span className="page-editor__turn" aria-hidden="true">
                    {isOpen ? '▾' : '▸'}
                  </span>
                )}
                <span className={isOpen ? 'page-editor__name page-editor__name--open' : 'page-editor__name'}>
                  <span lang={language}>{nameOf(section)}</span>
                  <Marks marks={marks} />
                </span>
                {range !== '' && (
                  <span className="page-editor__range">
                    <span className="visually-hidden">{t(articles.length === 1 ? 'pageEditor.rangeSaysOne' : 'pageEditor.rangeSays')} </span>
                    {range}
                  </span>
                )}
              </button>
              {isOpen && articles.length > 0 && (
                <ol className="page-editor__articles">
                  {articles.map((article) => (
                    <li key={article.key}>
                      <button
                        type="button"
                        className={article.key === open ? 'page-editor__one page-editor__one--open' : 'page-editor__one'}
                        aria-current={article.key === open ? true : undefined}
                        onClick={() => onOpen(article.key)}
                      >
                        <span className="page-editor__name">
                          <span lang={language}>{nameOf(article)}</span>
                          <Marks marks={marksOf([article])} />
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </li>
          )
        })}
      </ol>
      {withArticles && <p className="page-window__quiet page-editor__hint">{t('pageEditor.rangeHint')}</p>}
    </section>
  )
}

function Marks({ marks }: { marks: readonly string[] }) {
  return marks.map((mark) => (
    <span key={mark} className="page-editor__mark">
      {' '}
      · {mark}
    </span>
  ))
}

/** What opens when a section is asked for: what it says before its articles, or the first of them where it says nothing. */
export function entryOf({ section, articles: [first] }: Group): string {
  const says = section.gallery !== null || section.sr.body.trim() !== '' || section.en.body.trim() !== ''

  return says || first === undefined ? section.key : first.key
}

/**
 * ON A TELEPHONE THE LIST IS ONE ROW: the open section, the ones before and after it, and in its choice every article of the
 * page, so any of them is one choice away. What is written there is the section, because all of it stands under the row.
 */
export function PagePicker({
  groups,
  outline,
  group,
  marksOf,
  onOpen,
}: {
  groups: readonly Group[]
  outline: Outline
  group: Group
  marksOf: (these: readonly Box[]) => string[]
  onOpen: (key: string) => void
}) {
  const { t } = useI18n()
  const { language, numbers } = outline
  const at = groups.indexOf(group)
  const step = (by: number) => {
    const next = groups[at + by]

    if (next !== undefined) {
      onOpen(entryOf(next))
    }
  }

  return (
    <div className="page-editor__pick">
      <button type="button" className="page-editor__step" aria-label={t('pageEditor.previous')} aria-disabled={at === 0} onClick={() => step(-1)}>
        <ActionSymbolIcon of={SYMBOL.up} className="page-table__symbol page-editor__side" />
      </button>
      <select
        className="field__control"
        aria-label={t('pageEditor.open')}
        lang={language}
        value={group.section.key}
        onChange={({ target: { value } }) => {
          const whole = groups.find(({ section }) => section.key === value)

          onOpen(whole === undefined ? value : entryOf(whole))
        }}
      >
        {groups.flatMap((one) => [
          <option key={one.section.key} value={one.section.key}>
            {[nameIn(outline, one.section.key), rangeOf(one, numbers), ...marksOf([one.section, ...one.articles])]
              .filter((said) => said !== '')
              .join(' · ')}
          </option>,
          ...one.articles.map((article) => (
            <option key={article.key} value={article.key}>
              {`\u00A0\u00A0\u00A0${[nameIn(outline, article.key), ...marksOf([article])].join(' · ')}`}
            </option>
          )),
        ])}
      </select>
      <button
        type="button"
        className="page-editor__step"
        aria-label={t('pageEditor.next')}
        aria-disabled={at === groups.length - 1}
        onClick={() => step(1)}
      >
        <ActionSymbolIcon of={SYMBOL.down} className="page-table__symbol page-editor__side" />
      </button>
    </div>
  )
}
