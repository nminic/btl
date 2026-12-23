import { useCallback } from 'react'
import { Link } from 'react-router'
import { theDayToWrite } from '../data/lastChange'
import { readAs } from '../data/shape'
import type { PageDays, PageSection } from '../data/types'
import { dataOr, usePageDays } from '../data/useResource'
import { formatDayInSentence, formatNumericDate } from '../i18n/format'
import { useI18n } from '../i18n/useI18n'
import { isHistory, theHistoryOf, theVersionAt, theVersionsAt, WITH_EARLIER_VERSIONS } from './earlierVersionsApi'
import { useHeldRead } from './member/useHeldRead'
import './WhenItChanges.css'

/* THE DAYS OF ONE PAGE, or none where nobody has changed it yet or the read did not come through: the text is what the
   reader came for, and it does not wait for this nor go away with it. */
function useDaysOf(slug: string): PageDays | undefined {
  return dataOr(usePageDays(), []).find((one) => one.slug === slug)
}

/** „Od 1. februara 2027. važi nova verzija”, over the text in force and with a link to the one that is announced. */
export function Announced({ slug }: { slug: string }) {
  const changesOn = useDaysOf(slug)?.changesOn ?? null

  return changesOn === null ? null : <TheNext slug={slug} day={changesOn} />
}

function TheNext({ slug, day }: { slug: string; day: string }) {
  const { locale, t } = useI18n()
  const read = useCallback(() => readAs(theHistoryOf(slug), isHistory), [slug])
  const history = useHeldRead(read, slug, 'The versions of a page could not be read')
  /* The number of the version is in the list of them; until it is here the sentence stands without its link. */
  const next = dataOr(history, []).find((one) => one.standing === 'announced' && one.inForceFrom === day)

  return (
    <p className="page-announced">
      {t('pageText.announced', { day: formatDayInSentence(day, locale) })}{' '}
      {next !== undefined && <Link to={theVersionAt(locale, slug, next.number)}>{t('pageText.seeAnnounced')}</Link>}
    </p>
  )
}

/**
 * THE FOOT OF A WRITTEN PAGE: the day it last changed, where its own text does not end by saying it, and the way to its
 * earlier versions. Both only once somebody has changed the page or announced that it will change: until then the page is
 * the text and nothing else, exactly as it was before there were versions (the plan of 23.12.2026).
 */
export function LastChanged({ slug, sections }: { slug: string; sections: readonly PageSection[] }) {
  const { locale, t } = useI18n()
  const days = useDaysOf(slug)

  if (days === undefined || (days.lastChangedOn === null && days.changesOn === null)) {
    return null
  }

  const day = theDayToWrite(sections, days.lastChangedOn)

  return (
    <footer className="page-foot">
      {day !== null && <p>{t('pageText.lastChanged', { day: formatNumericDate(day) })}</p>}
      {WITH_EARLIER_VERSIONS.includes(slug) && (
        <p>
          <Link to={theVersionsAt(locale, slug)}>{t('pageText.earlier')}</Link>
        </p>
      )}
    </footer>
  )
}
