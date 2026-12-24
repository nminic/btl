import { useCallback } from 'react'
import { Link, useParams } from 'react-router'
import { PageMeta } from '../app/PageMeta'
import { PageSectionBody } from '../components/PageSectionBody'
import { Resource } from '../components/Resource'
import { pageOf } from '../data/pages'
import { lookedUp, readAs } from '../data/shape'
import { dataOr, usePages } from '../data/useResource'
import { shiftDate } from '../forms/dateField'
import { dictionaryLocale } from '../i18n/config'
import { formatDayInSentence } from '../i18n/format'
import { useI18n } from '../i18n/useI18n'
import {
  isEarlierText,
  isHistory,
  theHistoryOf,
  theTextOf,
  theVersionAt,
  type EarlierText,
  WITH_EARLIER_VERSIONS,
  type InHistory,
} from './earlierVersionsApi'
import { useHeldRead } from './member/useHeldRead'
import './StaticPage.css'
import './WhenItChanges.css'

/** Only the three pages whose versions are shown have an address here; another word in it is an address of nothing. */
function useAskedFor(): { slug: string; number: string } | null {
  const { slug = '', number = '' } = useParams()

  return WITH_EARLIER_VERSIONS.includes(slug) ? { slug, number } : null
}

function NoSuchPage() {
  const { t } = useI18n()

  return <h1>{t('notFound.title')}</h1>
}

/** The versions of one page, the last one first: which one applies today, which one is coming and which ones are gone. */
export function EarlierVersions() {
  const asked = useAskedFor()

  return asked === null ? <NoSuchPage /> : <History slug={asked.slug} />
}

function History({ slug }: { slug: string }) {
  const { locale, t } = useI18n()
  const page = pageOf(dataOr(usePages(), []), slug)
  const read = useCallback(() => readAs(theHistoryOf(slug), isHistory), [slug])
  const state = useHeldRead(read, slug, 'The versions of a page could not be read')

  /** When a version applied, in the words of a sentence that has begun with its number. */
  const says = ({ standing, inForceFrom, replacedOn }: InHistory): string => {
    const from = inForceFrom === null ? '' : formatDayInSentence(inForceFrom, locale)

    if (standing === 'announced') {
      return t('pageText.startsOn', { day: from })
    }

    if (standing === 'inForce') {
      return t('pageText.today')
    }

    /* One that is past was replaced by the next one, on the day the server says, and that day is the next one's: the last
       day of this one is the day before. */
    const day = String(replacedOn)
    const last = shiftDate(day, -1)

    if (inForceFrom === null) {
      return t('pageText.replaced', { to: formatDayInSentence(day, locale) })
    }

    return inForceFrom > last
      ? t('pageText.replacedSameDay', { day: from })
      : inForceFrom === last
        ? t('pageText.replacedOneDay', { day: from })
        : t('pageText.replacedSince', { from, to: formatDayInSentence(last, locale) })
  }

  /* The title is in the language the page is written in, which need not be the one it is read in, and the words around it are
     the portal's: each is said by a reader in its own. */
  const [before, after] = t('pageText.earlierOf', { page: '\n' }).split('\n')

  return (
    <article className="page">
      <h1>
        {page.title === '' ? (
          t('pageText.earlier')
        ) : (
          <>
            {before}
            <span lang={page.language}>{page.title}</span>
            {after}
          </>
        )}
      </h1>
      <Resource state={state}>
        {(versions) => (
          <ol className="page-history">
            {versions.map((one) => (
              <li key={one.number}>
                <Link to={theVersionAt(locale, slug, one.number)}>{t('pageText.version', { number: one.number })}</Link>
                <span className="page-history__says"> · {says(one)}</span>
              </li>
            ))}
          </ol>
        )}
      </Resource>
      <p>
        <Link to={`/${locale}/${slug}`}>{t('pageText.seeToday')}</Link>
      </p>
    </article>
  )
}

/** The text of one version, with what it is to the reader today said over it. */
export function EarlierVersion() {
  const asked = useAskedFor()

  return asked === null ? <NoSuchPage /> : <OneVersion {...asked} />
}

function OneVersion({ slug, number }: { slug: string; number: string }) {
  const { locale } = useI18n()
  const address = theTextOf(slug, number, dictionaryLocale(locale))
  const read = useCallback(() => lookedUp(address, isEarlierText), [address])
  const state = useHeldRead(read, address, 'A version of a page could not be read')

  return (
    <Resource state={state}>
      {({ found }) => (found === null ? <NoSuchPage /> : <TheText slug={slug} version={found} />)}
    </Resource>
  )
}

function TheText({ slug, version }: { slug: string; version: EarlierText }) {
  const { locale, t } = useI18n()
  const today = <Link to={`/${locale}/${slug}`}>{t('pageText.seeToday')}</Link>

  return (
    <article className="page">
      <PageMeta
        title={t('pageText.versionOf', { number: version.number, page: version.title })}
        description={t('seo.earlierVersion.description')}
      />
      <h1 lang={version.language}>{version.title}</h1>
      <p className="page-announced">
        <strong>{t('pageText.version', { number: version.number })}.</strong>{' '}
        {version.standing === 'past'
          ? t('pageText.isPast')
          : version.standing === 'inForce'
            ? t('pageText.isInForce')
            : t('pageText.isAnnounced', { day: formatDayInSentence(String(version.inForceFrom), locale) })}{' '}
        {today}
      </p>

      {version.sections.map((section, at) => (
        <section key={at}>
          <h2 lang={version.language}>{section.heading}</h2>
          <PageSectionBody
            section={{ ...section, gallery: section.gallery ?? undefined }}
            language={version.language}
            /* THE PRICES AND THE DUCATS ARE DRAWN AS THEY ARE TODAY, so under a text that no longer applies they would
               say that this was so then. The one that is announced is read against today, and has them. */
            instead={
              version.standing === 'past' ? (
                <p>
                  {t('pageText.drawingNotKept')} {today}
                </p>
              ) : undefined
            }
          />
        </section>
      ))}
    </article>
  )
}
