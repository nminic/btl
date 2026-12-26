import { useState } from 'react'
import { Prompt } from '../../components/Prompt'
import { Resource } from '../../components/Resource'
import { Segmented } from '../../components/Segmented'
import type { PageInBrief } from '../../data/types'
import type { ResourceState } from '../../data/useResource'
import { useI18n } from '../../i18n/useI18n'
import type { Draft, Finding, Language, WholeVersion } from './pageAnswers'
import { hasArticles, isNumbered, numbersOf } from './pageBoxes'
import { headingOf, LanguageSwitch, PageAsRead, PageDifferences, RenumberedCard } from './PageReading'

/** The line that says what the draft is measured against, where the focus goes when the button that had it is gone. */
export const WHAT_IT_IS_READ_AGAINST = 'page-read-against'

/**
 * „PREGLED I RAZLIKE” (the plan of 23.12.2026): the page as it will be read, or what is different and what the portal
 * found in it. All of it is read off the draft as the server holds it, because that is the draft that is published.
 */
export function PageReview({
  page,
  draft,
  base,
  language,
  onLanguage,
  onCompare,
  onOpen,
  onNext,
  onBack,
}: {
  page: PageInBrief
  draft: Draft
  base: ResourceState<WholeVersion>
  language: Language
  onLanguage: (language: Language) => void
  onCompare: () => void
  /** Opens the box a finding is about, in the language it is about. */
  onOpen: (section: string, language: Language) => void
  onNext: () => void
  onBack: () => void
}) {
  const { t } = useI18n()
  const [view, setView] = useState<'look' | 'changes'>('changes')
  const { changes, basedOn, latest } = draft
  const behind = basedOn !== latest
  const touched = new Set(changes.map((one) => one.section))
  const { slug } = page
  const articles = draft.boxes.some((one) => one.level === 'article')
  /* On the rulebook the articles are what is counted, as on its row in the list of the pages. */
  const unchanged = draft.boxes.filter((one) => !touched.has(one.key) && (one.level === 'article' || !articles)).length
  const ready = changes.length > 0 && !behind && draft.refusalsInAll === 0

  return (
    <Prompt
      title={t('pageReview.title', { page: page.title })}
      choices={ready ? [{ label: t('pageReview.next'), onChoose: onNext }] : []}
      decline={t('pageReview.toEditing')}
      onDecline={onBack}
    >
      <div className="page-window page-window--wide">
        <div className="page-window__bar">
          <Segmented
            fit
            label={t('pageReview.view')}
            options={[
              { key: 'look', content: t('pageReview.look') },
              { key: 'changes', content: t('pageReview.changes', { count: changes.length }) },
            ]}
            value={view}
            onChange={setView}
          />
          <LanguageSwitch language={language} onChange={onLanguage} />
        </div>

        {behind && (
          <div className="page-window__notice">
            <p id={WHAT_IT_IS_READ_AGAINST} tabIndex={-1}>
              {t('pageReview.behind', { number: latest })}
            </p>
            <button type="button" className="button button--secondary" onClick={onCompare}>
              {t('pageReview.compare', { number: latest })}
            </button>
          </div>
        )}

        {!behind && (
          <p id={WHAT_IT_IS_READ_AGAINST} tabIndex={-1} className={changes.length === 0 ? undefined : 'page-window__quiet'}>
            {changes.length === 0 ? t('pageReview.same', { number: basedOn }) : t('pageVersions.comparedWith', { before: basedOn })}
          </p>
        )}

        {changes.length > 0 && (
          <>
            <Findings
              title={t('pageReview.stops')}
              findings={draft.refusals}
              inAll={draft.refusalsInAll}
              draft={draft}
              stops
              onOpen={onOpen}
            />
            <Findings
              title={t('pageReview.warns')}
              findings={draft.warnings}
              inAll={draft.warningsInAll}
              draft={draft}
              onOpen={onOpen}
            />
            <Checked slug={slug} refusals={draft.refusals} />
            {draft.refusalsInAll === 0 && <p className="page-window__quiet">{t('pageReview.allClear')}</p>}
          </>
        )}

        {view === 'look' ? (
          <PageAsRead words={draft} language={language} />
        ) : (
          changes.length > 0 && (
            <>
              <Resource state={base} inline label={t('pageVersions.compare')}>
                {(before) => <PageDifferences slug={slug} before={before} after={draft} changes={changes} language={language} />}
              </Resource>
              <RenumberedCard slug={slug} before={null} after={draft} renumbered={draft.renumbered} language={language} />
              {unchanged > 0 && (
                <p className="page-window__quiet">{t(articles ? 'pageReview.unchangedArticles' : 'pageReview.unchanged', { count: unchanged })}</p>
              )}
            </>
          )
        )}
      </div>
    </Prompt>
  )
}

/** Which drawing a finding is about: the one it names, or the place in the text where one of them would stand. */
const DRAWINGS: Record<string, string> = { prices: 'pageFinding.prices', ducats: 'pageFinding.ducats' }

/** The findings that say that something the portal draws is not where it belongs, once. */
const OF_A_DRAWING = ['theDrawingIsMissing', 'theDrawingIsThereTwice', 'theDrawingIsNotOfThisPage', 'theSectionHasTwoDrawings']

/** What the portal looked at and found in order, so that a writer need not count the articles again after he moved one. */
function Checked({ slug, refusals }: { slug: string; refusals: Finding[] }) {
  const { t } = useI18n()
  const found = (what: string): boolean => refusals.some((one) => one.what === what)
  const lines = [
    ...(isNumbered(slug) && !found('theReferenceLeadsNowhere')
      ? [t(hasArticles(slug) ? 'pageReview.everyReference' : 'pageReview.everyReferenceSection')]
      : []),
    ...(hasArticles(slug) && !OF_A_DRAWING.some(found) ? [t('pageReview.drawingsOnce')] : []),
  ]

  return (
    lines.length > 0 && (
      <ul className="page-checked">
        {lines.map((one) => (
          <li key={one}>
            <span className="page-checked__mark" aria-hidden="true">
              ✓
            </span>{' '}
            {one}
          </li>
        ))}
      </ul>
    )
  )
}

/** What the portal found, and under it how many more there are than are shown (the server names the first of each kind). */
function Findings({
  title,
  findings,
  inAll,
  draft,
  stops = false,
  onOpen,
}: {
  title: string
  findings: Finding[]
  inAll: number
  draft: Draft
  stops?: boolean
  onOpen: (section: string, language: Language) => void
}) {
  const { t } = useI18n()

  if (inAll === 0) {
    return null
  }

  const numbers = numbersOf(draft.slug, draft.boxes)

  const words = ({ what, detail }: Finding): string =>
    t(`pageFinding.${what}`, { detail: detail ?? '', drawing: t(DRAWINGS[detail ?? ''] ?? 'pageFinding.anyDrawing') })

  return (
    <section className={stops ? 'page-findings page-findings--stop' : 'page-findings'}>
      <h3 className="page-findings__title">{title}</h3>
      <ul className="page-findings__list">
        {findings.map((one, at) => {
          const box = draft.boxes.find(({ key }) => key === one.section)
          const language: Language = one.language === 'en' ? 'en' : 'sr'
          const heading = box === undefined ? '' : headingOf(box, language, numbers, t('pageEditor.noHeading'))

          return (
            <li key={at}>
              {box !== undefined && (
                <span className="page-findings__place">
                  {one.language === null
                    ? heading
                    : t('pageReview.place', {
                        section: heading,
                        language: t(language === 'en' ? 'pageReview.inEnglish' : 'pageReview.inSerbian'),
                      })}
                </span>
              )}{' '}
              {words(one)}{' '}
              {box !== undefined && (
                <button
                  type="button"
                  className="page-table__action"
                  aria-label={t(box.level === 'article' ? 'pageFinding.openArticleNamed' : 'pageFinding.openNamed', { section: heading })}
                  onClick={() => onOpen(box.key, language)}
                >
                  {t(box.level === 'article' ? 'pageReview.openArticle' : 'pageReview.openSection')}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {inAll > findings.length && <p>{t('pageReview.more', { count: inAll - findings.length })}</p>}
    </section>
  )
}
