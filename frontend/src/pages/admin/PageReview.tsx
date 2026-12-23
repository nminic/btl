import { useState } from 'react'
import { Prompt } from '../../components/Prompt'
import { Resource } from '../../components/Resource'
import { Segmented } from '../../components/Segmented'
import type { PageInBrief } from '../../data/types'
import type { ResourceState } from '../../data/useResource'
import { useI18n } from '../../i18n/useI18n'
import type { Draft, Finding, Language, WholeVersion } from './pageAnswers'
import { LanguageSwitch, PageAsRead, PageDifferences } from './PageReading'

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
  /** Opens the section a finding is about, in the language it is about. */
  onOpen: (section: string, language: Language) => void
  onNext: () => void
  onBack: () => void
}) {
  const { t } = useI18n()
  const [view, setView] = useState<'look' | 'changes'>('changes')
  const { changes, basedOn, latest } = draft
  const behind = basedOn !== latest
  const touched = new Set(changes.map((one) => one.section))
  const unchanged = draft.sections.filter((one) => !touched.has(one.key)).length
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
            {draft.refusalsInAll === 0 && <p className="page-window__quiet">{t('pageReview.allClear')}</p>}
          </>
        )}

        {view === 'look' ? (
          <PageAsRead words={draft} language={language} />
        ) : (
          changes.length > 0 && (
            <>
              <Resource state={base} inline label={t('pageVersions.compare')}>
                {(before) => <PageDifferences before={before} after={draft} changes={changes} language={language} />}
              </Resource>
              {unchanged > 0 && <p className="page-window__quiet">{t('pageReview.unchanged', { count: unchanged })}</p>}
            </>
          )
        )}
      </div>
    </Prompt>
  )
}

/** Which drawing a finding is about: the one it names, or the place in the text where one of them would stand. */
const DRAWINGS: Record<string, string> = { prices: 'pageFinding.prices', ducats: 'pageFinding.ducats' }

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

  const words = ({ what, section, detail }: Finding): string => {
    /* The title of the page has no section, and it is not read but translated by hand. */
    const key = what === 'theEnglishWasNotReviewed' && section === null ? 'theEnglishTitleWasNotReviewed' : what

    return t(`pageFinding.${key}`, {
      detail: detail ?? '',
      drawing: t(DRAWINGS[detail ?? ''] ?? 'pageFinding.anyDrawing'),
    })
  }

  return (
    <section className={stops ? 'page-findings page-findings--stop' : 'page-findings'}>
      <h3 className="page-findings__title">{title}</h3>
      <ul className="page-findings__list">
        {findings.map((one, at) => {
          const section = draft.sections.find(({ key }) => key === one.section)
          const language: Language = one.language === 'en' ? 'en' : 'sr'
          const heading = section?.[language].heading || t('pageEditor.noHeading')

          return (
            <li key={at}>
              {section !== undefined && (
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
              {section !== undefined && (
                <button
                  type="button"
                  className="page-table__action"
                  aria-label={t('pageFinding.openNamed', { section: heading })}
                  onClick={() => onOpen(section.key, language)}
                >
                  {t('pageReview.openSection')}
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
