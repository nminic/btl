import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Prompt } from '../../components/Prompt'
import { Resource } from '../../components/Resource'
import { readAs } from '../../data/shape'
import type { PageInBrief } from '../../data/types'
import { formatMoment, formatShortDate } from '../../i18n/format'
import { dictionaryLocale } from '../../i18n/config'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer } from '../account/askTheServer'
import { useHeldRead } from '../member/useHeldRead'
import { isDraft, isVersionAsRead, isVersions, isWholeVersion, type Language, type Version, type WholeVersion } from './pageAnswers'
import { changesBetween } from './pageDiff'
import { LanguageSwitch, PageAsRead, PageDifferences, renumberedBetween, RenumberedCard } from './PageReading'
import {
  theDraftOf,
  theDraftsHaveChanged,
  theRestoredOf,
  theVersion,
  theVersionInBoxes,
  theVersionsHaveChanged,
  theVersionsOf,
  WHEN_REPLACING_A_DRAFT,
  WHEN_WITHDRAWING,
} from './pageWrites'
import { useKnownWrite } from './useKnownWrite'
import { WriteSaid } from './WriteSaid'
import './Pages.css'

/** What stands over the list of the versions. */
type Over =
  | { act: 'look'; version: Version }
  | { act: 'compare'; version: Version; before: Version }
  | { act: 'withdraw'; version: Version }
  | { act: 'restore'; version: Version }

const WINDOW = 'page-versions'
const lookAt = (number: number): string => `page-version-${String(number)}`

/**
 * „VERZIJE” (the plan of 23.12.2026, accepted whole): every version of a page, the last one first, each to be read, each
 * laid over the one before it, one that has not come into force withdrawn, and an earlier one made into a draft.
 *
 * <p>What is opened from the list stands over it, so closing it brings the reader back to the row he was on.
 */
export function PageVersions({
  page,
  onRestored,
  say,
  onClose,
}: {
  page: PageInBrief
  onRestored: () => void
  say: (words: ReactNode) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const { slug, title } = page
  /* Read again after a version is withdrawn, with the list that stood staying until the new one is here. */
  const [turn, setTurn] = useState(0)
  const read = useCallback(() => {
    void turn

    return readAs(theVersionsOf(slug), isVersions)
  }, [slug, turn])
  const state = useHeldRead(read, slug, 'The versions of a page could not be read')
  const [over, setOver] = useState<Over | null>(null)
  const versions = state.status === 'ready' ? state.data : null
  const back = () => setOver(null)
  /* The row the last window was opened from. */
  const row = useRef('')
  const open = (what: Over) => {
    row.current = lookAt(what.version.number)
    setOver(what)
  }
  /* What was asked for may have changed the list, or found it changed. */
  const again = () => {
    setTurn((was) => was + 1)
    theVersionsHaveChanged()
  }

  /* THE BUTTON THAT OPENED A WINDOW MAY BE GONE WHEN IT CLOSES, and the focus with it: „Povuci” leaves with the new list, and
     a list that could not be read again takes every row. It goes to the first action of the row, or to the window. */
  useEffect(() => {
    if (over === null && document.activeElement === document.body) {
      document.getElementById(document.getElementById(row.current) === null ? WINDOW : row.current)?.focus()
    }
  }, [over, state.status, versions])

  return (
    <>
      <Prompt title={t('pageTable.versionsNamed', { page: title })} choices={[]} decline={t('form.close')} onDecline={onClose}>
        <div id={WINDOW} tabIndex={-1} className="page-window page-window--wide">
          <Resource state={state} inline label={t('pageTable.versions')}>
            {(all) => (
              <>
                <VersionsTable versions={all} onOpen={open} />
                <p className="page-window__quiet">{t('pageVersions.onlyAhead')}</p>
              </>
            )}
          </Resource>
        </div>
      </Prompt>

      {over?.act === 'look' && <LookAtAVersion page={page} version={over.version} onClose={back} />}
      {over?.act === 'compare' && (
        <CompareVersions page={page} version={over.version} before={over.before} onClose={back} />
      )}
      {over?.act === 'withdraw' && (
        <WithdrawAVersion
          slug={slug}
          version={over.version}
          onDone={() => {
            back()
            again()
            say(t('pageVersions.withdrawnSaid', { page: title, number: over.version.number }))
          }}
          onNotDone={again}
          onClose={back}
        />
      )}
      {over?.act === 'restore' && (
        <RestoreAVersion
          page={page}
          version={over.version}
          onDone={() => {
            theDraftsHaveChanged()
            onRestored()
          }}
          onNotDone={again}
          onClose={back}
        />
      )}
    </>
  )
}

/** The versions, as a table where the sheet has room for its columns and as cards where it has not. */
function VersionsTable({ versions, onOpen }: { versions: Version[]; onOpen: (over: Over) => void }) {
  const { t } = useI18n()

  return (
    <div className="table-scroll">
      <table className="page-versions__table">
        <thead>
          <tr>
            <th scope="col">{t('pageVersions.version')}</th>
            <th scope="col">{t('pageVersions.published')}</th>
            <th scope="col">{t('pageVersions.applies')}</th>
            <th scope="col">{t('pageVersions.note')}</th>
            <th scope="col">{t('pageTable.columns.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {versions.map((version, at) => (
            <VersionRow
              key={version.number}
              version={version}
              /* The version its words were written over: the last one before it that was not withdrawn. */
              before={versions.slice(at + 1).find((one) => one.standing !== 'withdrawn')}
              onOpen={onOpen}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function VersionRow({
  version,
  before,
  onOpen,
}: {
  version: Version
  before: Version | undefined
  onOpen: (over: Over) => void
}) {
  const { t } = useI18n()
  const applies = useStanding(version)
  const { number, standing } = version
  /* The text the portal had before there were versions was not published by anybody on a day this portal wrote down. */
  const carried = version.publishedBy === null

  return (
    <tr className="page-versions__row">
      <th scope="row">{t('pageText.version', { number })}</th>
      <td>
        <span className="page-versions__label" aria-hidden="true">
          {t('pageVersions.published')}
        </span>
        {carried ? (
          t('pageVersions.carried')
        ) : (
          <>
            {formatMoment(version.publishedAt)}{' '}
            <span className="page-versions__who">{version.publishedBy}</span>
          </>
        )}
      </td>
      <td>
        <span className="page-versions__label" aria-hidden="true">
          {t('pageVersions.applies')}
        </span>
        <span className={standing === 'inForce' ? 'page-versions__when page-versions__in-force' : 'page-versions__when'}>{applies}</span>
      </td>
      <td className={version.note === null ? 'page-versions__none' : 'page-versions__note'}>
        <span className="page-versions__label" aria-hidden="true">
          {t('pageVersions.note')}
        </span>
        {version.note}
      </td>
      <td>
        <span className="page-versions__actions">
          <RowAction
            id={lookAt(number)}
            word={t('pageVersions.look')}
            name={t('pageVersions.lookNamed', { number })}
            onClick={() => onOpen({ act: 'look', version })}
          />
          {before !== undefined && (
            <RowAction
              word={t('pageVersions.compare')}
              name={t('pageVersions.compareNamed', { number, before: before.number })}
              onClick={() => onOpen({ act: 'compare', version, before })}
            />
          )}
          {standing === 'scheduled' && (
            <RowAction
              danger
              word={t('pageVersions.withdraw')}
              name={t('pageVersions.withdrawNamed', { number })}
              onClick={() => onOpen({ act: 'withdraw', version })}
            />
          )}
          {(standing === 'past' || standing === 'withdrawn') && (
            <RowAction
              word={t('groupReview.unskip')}
              name={t('pageVersions.restoreNamed', { number })}
              onClick={() => onOpen({ act: 'restore', version })}
            />
          )}
        </span>
      </td>
    </tr>
  )
}

function RowAction({
  id,
  word,
  name,
  danger = false,
  onClick,
}: {
  id?: string
  word: string
  name: string
  danger?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      id={id}
      className={danger ? 'page-table__action page-table__action--danger' : 'page-table__action'}
      aria-label={name}
      onClick={onClick}
    >
      {word}
    </button>
  )
}

/** What the column „Važi” says of a version. Version 1 has no day: its day stands in its text. */
function useStanding(version: Version): string {
  const { locale, t } = useI18n()
  const day = version.validFrom === null ? null : formatShortDate(version.validFrom, locale)

  switch (version.standing) {
    case 'inForce':
      return day === null ? t('pageVersions.today') : t('pageVersions.todaySince', { day })
    case 'scheduled':
      return t('rosterScreen.panel.from', { day: formatShortDate(String(version.validFrom), locale) })
    case 'past':
      return day === null ? t('pageVersions.earlier') : t('pageVersions.earlierFrom', { day })
    case 'withdrawn':
      return t('pageVersions.withdrawn', { when: formatMoment(String(version.withdrawnAt)) })
  }
}

/** One version as it was published, read the moment it is asked for: a list of twenty does not carry twenty texts. */
function useVersionAsRead(slug: string, number: number) {
  const read = useCallback(() => readAs(theVersion(slug, number), isVersionAsRead), [slug, number])

  return useHeldRead(read, `${slug} ${String(number)}`, 'A version of a page could not be read')
}

function useFirstLanguage(): Language {
  return dictionaryLocale(useI18n().locale) === 'sr' ? 'sr' : 'en'
}

/** A window that reads what it draws, over the list of the versions. */
function OverTheList({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const { t } = useI18n()

  return (
    <Prompt title={title} choices={[]} decline={t('groupReview.back')} onDecline={onClose}>
      <div className="page-window">{children}</div>
    </Prompt>
  )
}

function LookAtAVersion({ page, version, onClose }: { page: PageInBrief; version: Version; onClose: () => void }) {
  const { locale, t } = useI18n()
  const state = useVersionAsRead(page.slug, version.number)
  const [language, setLanguage] = useState(useFirstLanguage())
  const applies = useStanding(version)
  /* The prices and the ducats are drawn as they are today, which is true of the text in force and of one still to come. */
  const earlier = version.standing === 'past' || version.standing === 'withdrawn'

  return (
    <OverTheList title={t('pageText.versionOf', { number: version.number, page: page.title })} onClose={onClose}>
      <div className="page-window__bar">
        <LanguageSwitch language={language} onChange={setLanguage} />
        <p className="page-window__quiet">
          {t('pageVersions.applies')}: {applies}
        </p>
      </div>
      <Resource state={state} inline label={t('pageText.version', { number: version.number })}>
        {(whole) => (
          <PageAsRead
            words={whole}
            language={language}
            instead={
              earlier ? (
                <p className="page-window__quiet">
                  {t('pageText.drawingNotKept')}{' '}
                  <a href={`/${locale}/${page.slug}`} target="_blank" rel="noopener noreferrer">
                    {t('pageText.seeToday')}
                  </a>
                </p>
              ) : undefined
            }
          />
        )}
      </Resource>
    </OverTheList>
  )
}

function CompareVersions({
  page,
  version,
  before,
  onClose,
}: {
  page: PageInBrief
  version: Version
  before: Version
  onClose: () => void
}) {
  const { t } = useI18n()
  const [language, setLanguage] = useState(useFirstLanguage())
  const { slug } = page
  const read = useCallback(async (): Promise<{ was: WholeVersion; now: WholeVersion } | null> => {
    const [was, now] = await Promise.all([
      readAs(theVersionInBoxes(slug, before.number), isWholeVersion),
      readAs(theVersionInBoxes(slug, version.number), isWholeVersion),
    ])

    return was === null || now === null ? null : { was, now }
  }, [slug, before.number, version.number])
  const state = useHeldRead(read, `${slug} ${String(before.number)} ${String(version.number)}`, 'Two versions of a page could not be read')

  return (
    <OverTheList title={t('pageVersions.compareTitle', { number: version.number, page: page.title })} onClose={onClose}>
      <div className="page-window__bar">
        <LanguageSwitch language={language} onChange={setLanguage} />
        <p className="page-window__quiet">{t('pageVersions.comparedWith', { before: before.number })}</p>
      </div>
      <Resource state={state} inline label={t('pageVersions.compare')}>
        {({ was, now }) => (
          <>
            <PageDifferences slug={slug} before={was} after={now} changes={changesBetween(was, now)} language={language} />
            <RenumberedCard slug={slug} before={was} after={now} renumbered={renumberedBetween(slug, was, now)} language={language} />
          </>
        )}
      </Resource>
    </OverTheList>
  )
}

function WithdrawAVersion({
  slug,
  version,
  onDone,
  onNotDone,
  onClose,
}: {
  slug: string
  version: Version
  onDone: () => void
  onNotDone: () => void
  onClose: () => void
}) {
  const { locale, t } = useI18n()
  const { number } = version
  const { working, told, press } = useKnownWrite<true>({
    send: () => askTheServer(theVersion(slug, number), {}, 'DELETE'),
    read: () => true,
    stands: async () => {
      const versions = await readAs(theVersionsOf(slug), isVersions)

      return versions === null ? null : versions.some((one) => one.number === number && one.standing === 'withdrawn')
    },
    onDone,
    onNotDone,
  })

  return (
    <Prompt
      title={t('pageVersions.withdrawTitle', { number })}
      choices={[{ id: 'press', label: told?.at === 'unknown' ? t('pageOutcome.check') : t('pageVersions.withdraw'), onChoose: press }]}
      decline={t('admin.form.keep')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p>{t('pageVersions.withdrawSays', { number, day: formatShortDate(String(version.validFrom), locale) })}</p>
      <WriteSaid told={told} refusals={WHEN_WITHDRAWING} />
    </Prompt>
  )
}

function RestoreAVersion({
  page,
  version,
  onDone,
  onNotDone,
  onClose,
}: {
  page: PageInBrief
  version: Version
  onDone: () => void
  onNotDone: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const { number } = version
  const { slug } = page
  /* THE DRAFT HE WAS TOLD ABOUT WHEN THE WINDOW OPENED, and no other: the list under it may be read again meanwhile, and a
     press must not replace a draft this window never named. */
  const [draft] = useState(page.draft)
  const revision = draft?.revision ?? 0
  const { working, told, press } = useKnownWrite<true>({
    send: () => askTheServer(theRestoredOf(slug), { revision, number }),
    read: (body) => (isDraft(body) ? true : null),
    /* Another draft than the one he was told about, with the words of that version. */
    stands: async () => {
      const [said, whole] = await Promise.all([
        readAs(theDraftOf(slug), isDraft),
        readAs(theVersionInBoxes(slug, number), isWholeVersion),
      ])

      return said === null || whole === null ? null : said.revision !== revision && changesBetween(whole, said).length === 0
    },
    onDone,
    onNotDone,
  })

  return (
    <Prompt
      title={t('pageVersions.restoreTitle', { number })}
      choices={[
        {
          id: 'press',
          label: told?.at === 'unknown' ? t('pageOutcome.check') : t('pageVersions.restoreYes', { number }),
          onChoose: press,
        },
      ]}
      decline={t('admin.form.keep')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p>{t('pageVersions.restoreSays', { number })}</p>
      {draft !== null && <p>{t('pageVersions.restoreReplaces', { when: formatMoment(draft.savedAt) })}</p>}
      <WriteSaid told={told} refusals={WHEN_REPLACING_A_DRAFT} />
    </Prompt>
  )
}
