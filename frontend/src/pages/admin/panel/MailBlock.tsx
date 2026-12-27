import { useEffect, useState } from 'react'
import { Resource } from '../../../components/Resource'
import { Segmented } from '../../../components/Segmented'
import { clearResourceCache } from '../../../data/client'
import { MAIL_KINDS, type MailDay, type PanelMail } from '../../../data/types'
import { usePanelMail } from '../../../data/useResource'
import { formatDayMonth, formatNumber } from '../../../i18n/format'
import { useI18n } from '../../../i18n/useI18n'
import { daysOf, PERIODS, ticksFor, wentAbout, wentOn, type Period } from './mailColumns'
import { PanelCard } from './PanelCard'
import './MailBlock.css'

/**
 * THE POST OF THE PORTAL, DAY BY DAY (owner, 27.12.2026, PDL „Početni panel administracije se pravi po nacrtu”; ADL, 11.08.2026,
 * „Brojač i granica koja se vidi”).
 *
 * It says „at most” of what is left, because the account of the relay is shared with QA, which counts its own (ADL, 21.10.2026).
 */
export function MailBlock() {
  const { t } = useI18n()
  const mail = usePanelMail()
  const [period, setPeriod] = useState<Period>(14)

  /* THE NUMBERS ARE OF TODAY, so the visit does not keep them: whoever comes back to the panel asks again. */
  useEffect(
    () => () => {
      clearResourceCache('panel/mail')
    },
    [],
  )

  return (
    <PanelCard
      title={t('panelMail.title')}
      beside={
        <div className="mail-block__period">
          <Segmented
            fit
            label={t('panelMail.period')}
            options={PERIODS.map((days) => ({ key: `${days}` as const, content: t(`panelMail.days.${days}`) }))}
            value={`${period}`}
            onChange={(chosen) => {
              setPeriod(chosen === '14' ? 14 : 30)
            }}
          />
        </div>
      }
    >
      <Resource state={mail} inline label={t('panelMail.title')}>
        {(answer) => (
          <>
            <Today mail={answer} />
            <Columns days={daysOf(answer, period)} period={period} />
            <Refused mail={answer} days={daysOf(answer, period)} period={period} />
          </>
        )}
      </Resource>
    </PanelCard>
  )
}

/** How many went today, and how much of the day's limit that has taken. */
function Today({ mail }: { mail: PanelMail }) {
  const { locale, t } = useI18n()
  const today = mail.days.filter((day) => day.day === mail.today)
  const went = today.reduce((sum, day) => sum + wentOn(day), 0)
  const taken = today.reduce((sum, day) => sum + day.spent, 0)
  const spent = formatNumber(taken, locale)
  const limit = formatNumber(mail.limit, locale)
  const left = formatNumber(Math.max(0, mail.limit - taken), locale)

  return (
    <>
      <p className="mail-block__today">
        <strong>{formatNumber(went, locale)}</strong> {t('panelMail.sentToday')}
      </p>
      <div className="mail-block__meter" role="img" aria-label={t('panelMail.meter', { spent, limit })}>
        <span style={{ width: `${Math.min(100, (taken / mail.limit) * 100)}%` }} />
      </div>
      <p className="mail-block__spent">{t('panelMail.spent', { spent, limit, left })}</p>
    </>
  )
}

/**
 * THE COLUMNS, AND THE SAME NUMBERS AS A TABLE. The columns are drawn and not heard: everything they say is in the table under
 * them, which a keyboard and a screen reader open and read, so thirty stops of the keyboard are not put in their way
 * (`pages/profile/Progress.tsx` draws its lines the same way).
 *
 * A day nobody counted has no place in the row but keeps the room of one, so a column is as far from today as it was on the day.
 */
function Columns({ days, period }: { days: MailDay[]; period: Period }) {
  const { locale, t } = useI18n()
  const ticks = ticksFor(Math.max(...days.map(wentOn)))
  const top = Math.max(...ticks)
  const nameOf = (day: MailDay) => (day === days.at(-1) ? t('panelMail.today') : formatDayMonth(day.day))

  return (
    <>
      <ul className="mail-block__legend">
        {MAIL_KINDS.map((kind) => (
          <li key={kind}>
            <i className={`mail-block__colour mail-block__colour--${kind}`} aria-hidden="true" />
            {t(`panelMail.kind.${kind}`)} <b>{formatNumber(wentAbout(days, kind), locale)}</b>
          </li>
        ))}
      </ul>
      <div className="mail-block__chart" aria-hidden="true">
        <div className="mail-block__axis">
          {ticks.map((tick) => (
            <span key={tick} style={{ bottom: `${(tick / top) * 100}%` }}>
              {formatNumber(tick, locale)}
            </span>
          ))}
        </div>
        <div className={`mail-block__plot mail-block__plot--${period}`}>
          {ticks.map((tick) => (
            <span className="mail-block__line" key={tick} style={{ bottom: `${(tick / top) * 100}%` }} />
          ))}
          <ol className="mail-block__days" style={{ gridTemplateColumns: `repeat(${period}, minmax(0, 1fr))` }}>
            {days.map((day, at) => (
              <li
                key={day.day}
                className={at + period - days.length < period / 2 ? 'mail-block__day' : 'mail-block__day mail-block__day--late'}
                style={{ gridColumn: at + 1 + period - days.length }}
              >
                <span className="mail-block__column" style={{ height: `${(wentOn(day) / top) * 100}%` }}>
                  {day === days.at(-1) && <b className="mail-block__value">{formatNumber(wentOn(day), locale)}</b>}
                  <span className="mail-block__stack">
                    {MAIL_KINDS.filter((kind) => day.sent[kind] > 0).map((kind) => (
                      <i key={kind} className={`mail-block__colour--${kind}`} style={{ flexGrow: day.sent[kind] }} />
                    ))}
                  </span>
                </span>
                <span className="mail-block__name">{nameOf(day)}</span>
                <span className="mail-block__tip">
                  <b>{`${nameOf(day)} ${t('panelMail.total', { number: formatNumber(wentOn(day), locale) })}`}</b>
                  {MAIL_KINDS.map((kind) => (
                    <span key={kind}>
                      <i className={`mail-block__colour mail-block__colour--${kind}`} />
                      {`${t(`panelMail.kind.${kind}`)} ${formatNumber(day.sent[kind], locale)}`}
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <details className="mail-block__table">
        <summary>{t('panelMail.asATable')}</summary>
        <div className="table-scroll mail-block__scroll">
          <table>
            <caption className="visually-hidden">{t('panelMail.caption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('panelMail.day')}</th>
                {MAIL_KINDS.map((kind) => (
                  <th scope="col" key={kind}>
                    {t(`panelMail.short.${kind}`)}
                  </th>
                ))}
                <th scope="col">{t('panelMail.altogether')}</th>
              </tr>
            </thead>
            <tbody>
              {days.toReversed().map((day) => (
                <tr key={day.day}>
                  <th scope="row">{formatDayMonth(day.day)}</th>
                  {MAIL_KINDS.map((kind) => (
                    <td key={kind}>{formatNumber(day.sent[kind], locale)}</td>
                  ))}
                  <td>{formatNumber(wentOn(day), locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  )
}

/** Whether the relay refused any, in the period or, while the counting is younger than the period, since it began. */
function Refused({ mail, days, period }: { mail: PanelMail; days: MailDay[]; period: Period }) {
  const { locale, t } = useI18n()
  const refused = days.reduce((sum, day) => sum + day.refused, 0)
  const when = days.length < period ? 'since' : period
  const said = { count: refused, number: formatNumber(refused, locale), day: formatDayMonth(mail.since) }

  return refused === 0 ? (
    <p className="mail-block__refused">
      <svg className="mail-block__mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
      {t(`panelMail.noneRefused.${when}`, said)}
    </p>
  ) : (
    <p className="mail-block__refused">
      <svg className="mail-block__mark mail-block__mark--attention" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M12 4l9 16H3zM12 10.5v4M12 17.2v.1" />
      </svg>
      {t(`panelMail.refused.${when}`, said)}
    </p>
  )
}
