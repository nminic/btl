import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Prompt } from '../../components/Prompt'
import { Resource } from '../../components/Resource'
import { readAs } from '../../data/shape'
import type { PageInBrief } from '../../data/types'
import { formatMoment, formatShortDate } from '../../i18n/format'
import { dictionaryLocale } from '../../i18n/config'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { useHeldRead } from '../member/useHeldRead'
import { isVersions, isWholeVersion, type Language, type Version, type WholeVersion } from './pageAnswers'
import { changesBetween } from './pageDiff'
import { LanguageSwitch, PageAsRead, PageDifferences } from './PageReading'
import {
  theDraftsHaveChanged,
  theRestoredOf,
  theVersion,
  theVersionsHaveChanged,
  theVersionsOf,
  WHEN_IT_IS_GONE,
  WHEN_REPLACING_A_DRAFT,
  WHEN_WITHDRAWING,
} from './pageWrites'
import './Pages.css'

/** What stands over the list of the versions. */
type Over =
  | { act: 'look'; version: Version }
  | { act: 'compare'; version: Version; before: Version }
  | { act: 'withdraw'; version: Version }
  | { act: 'restore'; version: Version }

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
  const [withdrawn, setWithdrawn] = useState<number | null>(null)
  const versions = state.status === 'ready' ? state.data : null
  const back = () => setOver(null)

  /* THE BUTTON THAT WITHDREW LEAVES WITH THE NEW LIST, and the focus with it: it goes to the first action of the row. */
  useEffect(() => {
    if (withdrawn !== null && versions?.find((one) => one.number === withdrawn)?.standing === 'withdrawn') {
      document.getElementById(lookAt(withdrawn))?.focus()
      setWithdrawn(null)
    }
  }, [versions, withdrawn])

  return (
    <>
      <Prompt title={t('pageTable.versionsNamed', { page: title })} choices={[]} decline={t('form.close')} onDecline={onClose}>
        <div className="page-window page-window--wide">
          <Resource state={state} inline label={t('pageTable.versions')}>
            {(all) => (
              <>
                <VersionsTable versions={all} onOpen={setOver} />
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
            setWithdrawn(over.version.number)
            setTurn((was) => was + 1)
            theVersionsHaveChanged()
            say(t('pageVersions.withdrawnSaid', { page: title, number: over.version.number }))
          }}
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

/** One version, read whole the moment it is asked for: a list of twenty does not carry twenty texts. */
function useWholeVersion(slug: string, number: number) {
  const read = useCallback(() => readAs(theVersion(slug, number), isWholeVersion), [slug, number])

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
  const state = useWholeVersion(page.slug, version.number)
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
      readAs(theVersion(slug, before.number), isWholeVersion),
      readAs(theVersion(slug, version.number), isWholeVersion),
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
          <PageDifferences before={was} after={now} changes={changesBetween(was, now)} language={language} />
        )}
      </Resource>
    </OverTheList>
  )
}

/** A question that sends one write and stays until it is answered, saying in the window what the server refused. */
function useOneWrite(send: () => Promise<Answer>, onDone: () => void) {
  const [working, setWorking] = useState(false)
  const [refused, setRefused] = useState<Exclude<Answer, { got: 'done' }> | null>(null)

  async function yes(): Promise<void> {
    setWorking(true)
    setRefused(null)

    const answer = await send()

    setWorking(false)

    if (answer.got === 'done') {
      onDone()
    } else {
      setRefused(answer)
    }
  }

  return { working, refused, yes: () => void yes() }
}

function WithdrawAVersion({
  slug,
  version,
  onDone,
  onClose,
}: {
  slug: string
  version: Version
  onDone: () => void
  onClose: () => void
}) {
  const { locale, t } = useI18n()
  const { number } = version
  const { working, refused, yes } = useOneWrite(() => askTheServer(theVersion(slug, number), {}, 'DELETE'), onDone)

  return (
    <Prompt
      title={t('pageVersions.withdrawTitle', { number })}
      choices={[{ label: t('pageVersions.withdraw'), onChoose: yes }]}
      decline={t('admin.form.keep')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p>{t('pageVersions.withdrawSays', { number, day: formatShortDate(String(version.validFrom), locale) })}</p>
      <div role="status">
        {refused !== null && <ServerSaid answer={refused} refusals={WHEN_WITHDRAWING} numbers={WHEN_IT_IS_GONE} />}
      </div>
    </Prompt>
  )
}

function RestoreAVersion({
  page,
  version,
  onDone,
  onClose,
}: {
  page: PageInBrief
  version: Version
  onDone: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const { number } = version
  const { slug, draft } = page
  const { working, refused, yes } = useOneWrite(
    () => askTheServer(theRestoredOf(slug), { revision: draft?.revision ?? 0, number }),
    onDone,
  )

  return (
    <Prompt
      title={t('pageVersions.restoreTitle', { number })}
      choices={[{ label: t('pageVersions.restoreYes', { number }), onChoose: yes }]}
      decline={t('admin.form.keep')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p>{t('pageVersions.restoreSays', { number })}</p>
      {draft !== null && <p>{t('pageVersions.restoreReplaces', { when: formatMoment(draft.savedAt) })}</p>}
      <div role="status">
        {refused !== null && <ServerSaid answer={refused} refusals={WHEN_REPLACING_A_DRAFT} numbers={WHEN_IT_IS_GONE} />}
      </div>
    </Prompt>
  )
}
