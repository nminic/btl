import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Prompt } from '../../components/Prompt'
import type { RosterBrought, RosterRow } from '../../data/types'
import { formatNumericDate, money } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { THE_DATA } from '../profile/whoReadsTheData'
import { bookAt, bookIn, lineSays, referralsAt, referralsIn, signed } from './rosterBook'
import './RosterBookWindows.css'

/** What a window read: nothing yet, the answer, or a read that failed, which is said and never drawn as an empty list. */
type Read<T> = { state: 'reading' } | { state: 'read'; answer: T } | { state: 'failed' }

/**
 * ONE READ ON OPENING, AND AGAIN ON „POKUŠAJ PONOVO”. A failed read is said in words: „Kad čitanje ne uspe, prozor to
 * kaže rečima i ne crta prazan spisak, da „0” ne bi izgledalo kao istina” (the draft of phase 5, accepted 21.12.2026).
 */
function useReadOnce<T>(at: string, narrow: (body: unknown) => T | null): { read: Read<T>; again: () => void } {
  const [read, setRead] = useState<Read<T>>({ state: 'reading' })
  const [asked, setAsked] = useState(0)

  useEffect(() => {
    let current = true

    fetch(at)
      .then(async (answer): Promise<T | null> => (answer.ok ? narrow(await answer.json()) : null))
      .catch(() => null)
      .then((answer) => {
        if (current) {
          setRead(answer === null ? { state: 'failed' } : { state: 'read', answer })
        }
      })

    return () => {
      current = false
    }
  }, [at, asked, narrow])

  return {
    read,
    again: () => {
      setRead({ state: 'reading' })
      setAsked((was) => was + 1)
    },
  }
}

/** The name in a title: „Petar Lazić · 000027”, and „· bez broja” for a registration with no number (the draft). */
function titleName(row: RosterRow, withoutNumber: string): string {
  return `${row.firstName} ${row.lastName} · ${row.memberNumber ?? withoutNumber}`
}

/**
 * „PREPORUKE” (owner, 19.12.2026, tačka 9; the draft of phase 5, accepted 21.12.2026): the members he brought in who ever
 * held a membership, the same members the number beside his row counts (owner, 21.12.2026, P1), each with his standing in
 * the season chosen above the table and the reward the book holds for him. The name leads to that member's page.
 */
export function RosterReferralsWindow({
  row,
  season,
  onHistory,
  onClose,
}: {
  row: RosterRow
  season: number
  /** Opens the history of his balance, offered only where his book has a line (`balanceHistory`). */
  onHistory: (() => void) | null
  onClose: () => void
}) {
  const { locale, t } = useI18n()
  const { read, again } = useReadOnce(referralsAt(row.competitorId), referralsIn)
  const title = t('rosterScreen.referralsTitle', { name: titleName(row, t('rosterScreen.withoutNumber')) })

  if (read.state === 'failed') {
    return <Unreadable title={title} words={t('rosterScreen.referralsUnreadable')} again={again} onClose={onClose} />
  }

  /* NO WINDOW UNTIL THE READ HAS ARRIVED. A window drawn at once with nothing in it and grown a moment later carries
     its way out down the screen with it, so a press made at once on „Zatvori” where the first frame put it lands on
     nothing (measured 22.12.2026 by `promptSecondPress.geometry.ts` at 768 and 360). Drawn once, with its content, the
     way out stands where it will stand. */
  if (read.state === 'reading') {
    return null
  }

  return (
    <Prompt title={title} choices={[]} decline={t('rosterScreen.close')} onDecline={onClose}>
      <>
        <p>
          {t(`rosterScreen.referralsLead${row.gender}`, {
            name: row.firstName,
            count: read.answer.brought.length,
            season,
          })}
        </p>
        {read.answer.brought.length > 0 && (
          <div className="roster-book table-scroll">
            <table className="roster-book__table">
              <thead>
                <tr>
                  <th scope="col">{t('rosterScreen.referredHead')}</th>
                  <th scope="col">{t('rosterScreen.standingHead', { season })}</th>
                  <th scope="col" className="roster-book__money">
                    {t('rosterScreen.rewardHead')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {read.answer.brought.map((one) => (
                  <BroughtRow key={one.competitorId} one={one} season={season} locale={locale} />
                ))}
              </tbody>
            </table>
          </div>
        )}
        {read.answer.rewardsOfTheDeleted > 0 && (
          <p>{t('rosterScreen.rewardsOfTheDeleted', { count: read.answer.rewardsOfTheDeleted })}</p>
        )}
        <p>{t('rosterScreen.onlyMembersCounted')}</p>
        <p>
          {t('rosterScreen.balanceToday', {
            amount: `${money(read.answer.balance.amount, locale)} ${read.answer.balance.currency}`,
          })}
          {onHistory !== null && (
            <>
              <span aria-hidden="true"> · </span>
              <button type="button" className="roster__action" onClick={onHistory}>
                {t('rosterScreen.balanceHistory')}
              </button>
            </>
          )}
        </p>
      </>
    </Prompt>
  )
}

function BroughtRow({ one, season, locale }: { one: RosterBrought; season: number; locale: string }) {
  const { t } = useI18n()
  const whose = [`${one.firstName} ${one.lastName}`, one.memberNumber].filter(Boolean).join(' · ')
  const at =
    one.memberNumber === undefined ? null : `/${locale}/takmicar/${one.memberNumber}${THE_DATA}`

  return (
    <tr className="roster-book__line roster-book__line--brought">
      <td className="roster-book__what">{at === null ? whose : <Link to={at}>{whose}</Link>}</td>
      <td className="roster-book__standing">
        {t(one.seasons.includes(season) ? 'rosterScreen.memberIn' : 'rosterScreen.notMemberIn', { season })}
      </td>
      <td className="roster-book__money">
        {one.reward === undefined ? (
          <>
            <span aria-hidden="true">–</span>
            <span className="visually-hidden">{t('rosterScreen.noReward')}</span>
          </>
        ) : (
          signed(one.reward.amount, one.reward.currency, locale)
        )}
      </td>
    </tr>
  )
}

/**
 * „ISTORIJA BALANSA” (owner, 13.08.2026: „knjigu promene balansa koja je vidljiva po profilu ako si ulogovan kao
 * administrator”; 21.12.2026, N4: „istorija balansa je najnovije prvo, sa kolonom „Balans posle””): every line of his
 * book as the server wrote it, with the balance after it as the server summed it. The window adds nothing up itself.
 */
export function RosterBalanceHistoryWindow({ row, onClose }: { row: RosterRow; onClose: () => void }) {
  const { locale, t } = useI18n()
  const { read, again } = useReadOnce(bookAt(row.competitorId), bookIn)
  const title = t('rosterScreen.historyTitle', { name: titleName(row, t('rosterScreen.withoutNumber')) })

  if (read.state === 'failed') {
    return <Unreadable title={title} words={t('rosterScreen.historyUnreadable')} again={again} onClose={onClose} />
  }

  /* NO WINDOW UNTIL THE READ HAS ARRIVED. A window drawn at once with nothing in it and grown a moment later carries
     its way out down the screen with it, so a press made at once on „Zatvori” where the first frame put it lands on
     nothing (measured 22.12.2026 by `promptSecondPress.geometry.ts` at 768 and 360). Drawn once, with its content, the
     way out stands where it will stand. */
  if (read.state === 'reading') {
    return null
  }

  return (
    <Prompt title={title} choices={[]} decline={t('rosterScreen.close')} onDecline={onClose}>
      <>
        <p>{t('rosterScreen.historyLead')}</p>
        <p>
          {t('rosterScreen.balanceToday', {
            amount: `${money(read.answer.balance.amount, locale)} ${read.answer.balance.currency}`,
          })}
        </p>
        {read.answer.lines.length === 0 ? (
          <p>{t('rosterScreen.historyEmpty')}</p>
        ) : (
          <div className="roster-book table-scroll">
            <table className="roster-book__table">
              <thead>
                <tr>
                  <th scope="col">{t('rosterScreen.bookHead.on')}</th>
                  <th scope="col">{t('rosterScreen.bookHead.what')}</th>
                  <th scope="col" className="roster-book__money">
                    {t('rosterScreen.bookHead.amount')}
                  </th>
                  <th scope="col" className="roster-book__money">
                    {t('rosterScreen.bookHead.after')}
                  </th>
                  <th scope="col">{t('rosterScreen.bookHead.who')}</th>
                </tr>
              </thead>
              <tbody>
                {read.answer.lines.map((line, at) => (
                  <tr key={at} className="roster-book__line">
                    <td className="roster-book__on">{formatNumericDate(line.on)}</td>
                    <td className="roster-book__what">{lineSays(line, t)}</td>
                    <td className="roster-book__money roster-book__amount">{signed(line.amount, line.currency, locale)}</td>
                    <td className="roster-book__money roster-book__after">
                      <span className="roster-book__label">{t('rosterScreen.afterShort')} </span>
                      {`${money(line.after, locale)} ${line.currency}`}
                    </td>
                    <td className="roster-book__who">{line.recordedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </>
    </Prompt>
  )
}

/** A read that failed, with „Pokušaj ponovo”. */
function Unreadable({
  title,
  words,
  again,
  onClose,
}: {
  title: string
  words: string
  again: () => void
  onClose: () => void
}) {
  const { t } = useI18n()

  return (
    <Prompt title={title} choices={[{ label: t('data.retry'), onChoose: again }]} decline={t('rosterScreen.close')} onDecline={onClose}>
      <p>{words}</p>
    </Prompt>
  )
}
