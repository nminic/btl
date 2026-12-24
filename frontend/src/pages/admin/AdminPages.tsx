import { useEffect, useRef, useState, type ReactNode } from 'react'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionSymbolIcon, LinkIcon } from '../../app/icons'
import { useTip } from '../../components/ActionButton'
import { Resource } from '../../components/Resource'
import { Toast } from '../../components/Toast'
import { Datum, TwoLinesCell, TwoLinesRow, TwoLinesTable, type TwoLinesColumn } from '../../components/TwoLines'
import { useToast } from '../../components/useToast'
import { PRESIDENT_PAGE } from '../../data/pages'
import type { PageInBrief } from '../../data/types'
import { usePagesInBrief } from '../../data/useResource'
import { formatShortDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { WITH_EARLIER_VERSIONS } from '../earlierVersionsApi'
import type { Language } from './pageAnswers'
import { PageVersions } from './PageVersions'
import { PageWork } from './PageWork'
import { THE_RULEBOOK } from './pageWrites'
import './Pages.css'

/** The window a row has open: the versions of a page, or the work on its draft, which may begin at the comparison (a
 *  version just restored) or in one language (the English that waits to be read). */
type Opened =
  | { act: 'versions'; slug: string }
  | { act: 'work'; slug: string; language: Language; reviewing: boolean }

/** The columns and what each takes of the table (the plan of 23.12.2026, „Tabela”). */
const COLUMNS = [
  { key: 'page', width: 27 },
  { key: 'inForce', width: 18 },
  { key: 'draft', width: 15 },
  { key: 'english', width: 17 },
  { key: 'content', width: 12 },
  { key: 'actions', width: 11 },
] as const

/** The order of the rows (the plan of 23.12.2026): the three pages of rules and then the word of the president. The server
 *  answers in the order the pages were written down. One that is none of these stands last. */
const ORDER: readonly string[] = [...WITH_EARLIER_VERSIONS, PRESIDENT_PAGE]
const placeOf = (page: PageInBrief): number => (ORDER.includes(page.slug) ? ORDER.indexOf(page.slug) : ORDER.length)

/** How many rows there are, which is how many grey ones stand while they are read: the pages are not added or removed. */
const PAGES = 4

function useColumns(): TwoLinesColumn[] {
  const { t } = useI18n()

  return COLUMNS.map((one) => ({ ...one, head: t(`pageTable.columns.${one.key}`) }))
}

/**
 * THE SCREEN „STATIČNE STRANE” OF THE ADMINISTRATION (owner, 23.12.2026: „Zelim da i staticne strane mogu da se uređuju i
 * online”, and „Prihvatam sve” over the plan `strane-plan-v1.html`).
 *
 * <p>The shape of the other screens of the administration: one table of rows of two lines, a card where it does not fit,
 * every action a window over the table, its outcome in the bubble. Four rows and no more, so there is no search, no
 * number in the navigation and no button that adds a page.
 */
export function AdminPages() {
  const { t } = useI18n()
  const state = usePagesInBrief()
  const [said, say] = useToast()
  /* The first read is drawn as the empty table, as on the other screens (`AdminSponsors.tsx`). */
  const first = useRef(true)
  /* THE LAST LIST THAT WAS READ, for the windows over it. Every save and every refusal asks for the list again, and a
     window that lived by it was gone with the outcome, the note and the unsaved words the moment that read failed. */
  const known = useRef<PageInBrief[]>([])
  const [opened, setOpened] = useState<Opened | null>(null)
  /* WHERE THE READER WAS WHEN THE FIRST WINDOW OPENED. A window puts the focus back on what opened it, and one opened out
     of another was opened by a button that is gone; the button of the English goes with the work it asks for. */
  const from = useRef('')
  /* Whether one was open, because the first pass of the effect below can come after the press that opens the first of
     them: read off `from` alone it took that press for a window that has closed, and the real closing found nothing. */
  const wasOpen = useRef(false)

  if (state.status !== 'loading') {
    first.current = false
  }

  if (state.status === 'ready') {
    known.current = state.data
  }

  useEffect(() => {
    /* The row is gone where the list could not be read again, and it may go after the focus came back to it. */
    if (opened === null && (wasOpen.current || (from.current !== '' && document.activeElement === document.body))) {
      const at = document.getElementById(from.current) ?? document.querySelector<HTMLElement>('main')

      at?.focus({ preventScroll: true })
    }

    wasOpen.current = opened !== null
  }, [opened, state.status])

  const open = (what: Opened, at: string) => {
    from.current = at
    setOpened(what)
  }
  const close = () => setOpened(null)
  const done = (words: string) => {
    close()
    say(words)
  }
  const page = known.current.find((one) => one.slug === opened?.slug)

  return (
    <div className="member">
      <h1 className="visually-hidden">{t('admin.pages')}</h1>

      {state.status === 'loading' && first.current ? (
        <Waiting />
      ) : (
        <Resource state={state}>{(pages) => <Pages pages={pages} onOpen={open} />}</Resource>
      )}

      {page !== undefined && opened?.act === 'versions' && (
        <PageVersions
          page={page}
          onRestored={() => setOpened({ act: 'work', slug: page.slug, language: 'sr', reviewing: true })}
          say={say}
          onClose={close}
        />
      )}

      {page !== undefined && opened?.act === 'work' && (
        <PageWork page={page} language={opened.language} reviewing={opened.reviewing} onDone={done} onClose={close} />
      )}

      <Toast said={said} />
    </div>
  )
}

function Waiting() {
  const { t } = useI18n()
  const columns = useColumns()

  return (
    <div aria-busy={true}>
      <TwoLinesTable label={t('admin.pages')} columns={columns}>
        {Array.from({ length: PAGES }, (_, one) => (
          <TwoLinesRow key={one} attention={false}>
            <td className="two-lines__cell page-table__waiting" colSpan={columns.length}>
              <span className="page-table__bar-of-a-row" />
            </td>
          </TwoLinesRow>
        ))}
      </TwoLinesTable>
    </div>
  )
}

function Pages({ pages, onOpen }: { pages: PageInBrief[]; onOpen: (opened: Opened, from: string) => void }) {
  const { t } = useI18n()

  return (
    <TwoLinesTable label={t('admin.pages')} columns={useColumns()}>
      {pages.toSorted((one, other) => placeOf(one) - placeOf(other)).map((one) => (
        <PageRow key={one.slug} page={one} onOpen={onOpen} />
      ))}
    </TwoLinesTable>
  )
}

/** One page: a row of two lines on a computer, a card under about 1040 px of content. */
function PageRow({ page, onOpen }: { page: PageInBrief; onOpen: (opened: Opened, from: string) => void }) {
  const { locale, t } = useI18n()
  const { slug, title, inForce, scheduled, draft } = page
  const head = (column: (typeof COLUMNS)[number]['key']) => t(`pageTable.columns.${column}`)
  const at = (where: string) => `page-${slug}-${where}`
  const work = (language: Language, from: string) => onOpen({ act: 'work', slug, language, reviewing: false }, from)
  const toReview = draft?.englishToReview ?? 0
  const behind = draft?.behind === true
  /* The word of the president has no address: it stands on the front page. */
  const address = slug === PRESIDENT_PAGE ? `/${locale}` : `/${locale}/${slug}`

  return (
    <TwoLinesRow attention={behind || toReview > 0}>
      <TwoLinesCell
        head={head('page')}
        first={
          <button type="button" id={at('name')} className="page-table__link two-lines__datum" lang="sr" title={title} onClick={() => work('sr', at('name'))}>
            {title}
          </button>
        }
        second={
          slug === PRESIDENT_PAGE ? (
            <span className="page-table__muted">{t('pageTable.noAddress')}</span>
          ) : (
            <Datum whole={address}>{address}</Datum>
          )
        }
      />
      <TwoLinesCell
        head={head('inForce')}
        first={
          <button
            type="button"
            className="page-table__action"
            aria-label={t('pageTable.versionNamed', { number: inForce.number, page: title })}
            id={at('version')}
            onClick={() => onOpen({ act: 'versions', slug }, at('version'))}
          >
            {t('pageText.version', { number: inForce.number })}
          </button>
        }
        second={
          scheduled !== null && scheduled.validFrom !== null ? (
            t('pageTable.next', { number: scheduled.number, day: formatShortDate(scheduled.validFrom, locale) })
          ) : (
            <span className="page-table__muted">
              {inForce.validFrom === null
                ? t('pageTable.carried')
                : t('pageTable.since', { day: formatShortDate(inForce.validFrom, locale) })}
            </span>
          )
        }
      />
      <TwoLinesCell
        head={head('draft')}
        first={
          <button
            type="button"
            className="page-table__action"
            aria-label={t(draft === null ? 'pageTable.startNamed' : 'pageTable.goOnNamed', { page: title })}
            id={at('draft')}
            onClick={() => work('sr', at('draft'))}
          >
            {t(draft === null ? 'pageTable.start' : 'pageTable.goOn')}
          </button>
        }
        second={
          draft === null ? null : behind ? (
            <span className="page-table__attention">{t('pageTable.behind')}</span>
          ) : (
            t('pageTable.changes', { count: draft.changed })
          )
        }
      />
      <TwoLinesCell
        head={head('english')}
        first={
          toReview > 0 ? (
            <button
              type="button"
              className="page-table__action page-table__action--attention"
              aria-label={`${t('pageTable.toReviewNamed', { page: title })}. ${t('pageTable.toReview', { count: toReview })}`}
              onClick={() => work('en', at('name'))}
            >
              {t('pageTable.toReview', { count: toReview })}
            </button>
          ) : (
            <span className="page-table__agrees">{t('pageTable.agrees')}</span>
          )
        }
        second={toReview > 0 ? <span className="page-table__muted">{t('pageTable.inTheDraft')}</span> : null}
      />
      <TwoLinesCell
        head={head('content')}
        first={t('pageTable.sections', { count: page.sections })}
        second={slug === THE_RULEBOOK ? t('pageTable.articles', { count: page.articles }) : null}
      />
      <TwoLinesCell
        head={head('actions')}
        first={
          <span className="page-table__actions">
            <IconAction
              icon={<LinkIcon className="page-table__symbol" />}
              word={t('pageTable.open')}
              name={t('pageTable.openNamed', { page: title })}
              to={address}
            />
            <IconAction
              icon={<ActionSymbolIcon of={SYMBOL.versions} className="page-table__symbol" />}
              word={t('pageTable.versions')}
              name={t('pageTable.versionsNamed', { page: title })}
              id={at('versions')}
              onClick={() => onOpen({ act: 'versions', slug }, at('versions'))}
            />
          </span>
        }
      />
    </TwoLinesRow>
  )
}

/**
 * AN ACTION DRAWN AS A SYMBOL, or a way out of the administration drawn the same: on a computer the drawing alone, its
 * words in the bubble and in the name a reader hears; in a card the words beside it. The shape of `IconAction` of the
 * screen „Lige” (`AdminLeagues.tsx`), copied and not shared, as every one of these screens has it.
 */
function IconAction({
  icon,
  word,
  name,
  id,
  to,
  onClick,
}: {
  icon: ReactNode
  word: string
  name: string
  id?: string
  /** Where it leads, in a new tab; without it the action is a button. */
  to?: string
  onClick?: () => void
}) {
  const { held, tip } = useTip(word)
  const face = (
    <>
      {icon}
      <span className="page-table__icon-word" aria-hidden="true">
        {word}
      </span>
    </>
  )

  return (
    <>
      {to === undefined ? (
        <button type="button" id={id} className="page-table__icon" aria-label={name} onClick={onClick} {...held}>
          {face}
        </button>
      ) : (
        <a className="page-table__icon" href={to} target="_blank" rel="noopener noreferrer" aria-label={name} {...held}>
          {face}
        </a>
      )}
      {tip}
    </>
  )
}
