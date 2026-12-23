import { useCallback } from 'react'
import { Prompt } from '../../components/Prompt'
import { Resource } from '../../components/Resource'
import { readAs } from '../../data/shape'
import type { PriceChange, PriceStandingRow } from '../../data/types'
import { formatMoment, money } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { useHeldRead } from '../member/useHeldRead'
import { isListOfChanges } from './priceAnswers'
import { theChangesOf } from './priceWrites'
import './Pricing.css'

/**
 * „ISTORIJA IZMENA” OF ONE ROW (the plan of 23.12.2026): who changed it, when, and from what to what. It is only read; an
 * old price is brought back by a new change.
 *
 * <p>Its last line is what stood before the first change there is a record of. Nobody is named beside it and no day is
 * said: the history begins on the day it was introduced, and what happened to the row before that was never written down.
 */
export function PriceHistory({ row, onClose }: { row: PriceStandingRow; onClose: () => void }) {
  const { t } = useI18n()
  const { key } = row
  const read = useCallback(() => readAs(theChangesOf(key), isListOfChanges), [key])
  const state = useHeldRead(read, key, 'The changes of a price could not be read')

  return (
    <Prompt title={t('priceTable.historyNamed', { row: row.label })} choices={[]} decline={t('form.close')} onDecline={onClose}>
      <div className="price-window">
        <Resource state={state} inline label={t('priceTable.history')}>
          {(changes) => <Changes changes={changes} dinars={row.rsd !== null} />}
        </Resource>
      </div>
    </Prompt>
  )
}

function Changes({ changes, dinars }: { changes: PriceChange[]; dinars: boolean }) {
  const { locale, t } = useI18n()
  const first = changes.at(-1)

  if (first === undefined) {
    return <p>{t('priceHistory.none')}</p>
  }

  const heads = { when: t('priceHistory.when'), who: t('priceHistory.who') }
  /* An amount that moved, as „4.800 → 5.000”, the arrow said in a word to who does not see it; the one that stayed, once. */
  const amount = (before: number, after: number) =>
    before === after ? (
      money(after, locale)
    ) : (
      <>
        {money(before, locale)} <span aria-hidden="true">→</span>
        <span className="visually-hidden">{t('priceHistory.became')}</span> {money(after, locale)}
      </>
    )

  return (
    <>
      <div className="table-scroll">
        <table className="price-history">
          <thead>
            <tr>
              <th scope="col">{heads.when}</th>
              {dinars && <th scope="col">RSD</th>}
              <th scope="col">EUR</th>
              <th scope="col">{heads.who}</th>
            </tr>
          </thead>
          <tbody>
            {changes.map(({ changedAt, changedBy, before, after }, at) => (
              <tr key={changes.length - at} className="price-history__row">
                <th scope="row">
                  {formatMoment(changedAt)}
                  {before.label !== after.label && (
                    <span className="price-history__name">
                      {t('priceHistory.name', { before: before.label, after: after.label })}
                    </span>
                  )}
                </th>
                {dinars && (
                  <td className="price-history__amount">
                    <Head>RSD</Head>
                    {before.rsd !== null && after.rsd !== null && amount(before.rsd, after.rsd)}
                  </td>
                )}
                <td className="price-history__amount">
                  <Head>EUR</Head>
                  {amount(before.eur, after.eur)}
                </td>
                <td>
                  <Head>{heads.who}</Head>
                  {changedBy}
                </td>
              </tr>
            ))}
            <tr className="price-history__row price-history__row--before">
              <th scope="row">{t('priceHistory.until')}</th>
              {dinars && (
                <td className="price-history__amount">
                  <Head>RSD</Head>
                  {first.before.rsd !== null && money(first.before.rsd, locale)}
                </td>
              )}
              <td className="price-history__amount">
                <Head>EUR</Head>
                {money(first.before.eur, locale)}
              </td>
              <td>
                <Head>{heads.who}</Head>
                {t('priceHistory.atTheStart')}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="price-window__quiet">{t('priceHistory.note')}</p>
    </>
  )
}

/** The head of a column beside its datum, which a card draws and a table does not. */
function Head({ children }: { children: string }) {
  return (
    <span className="price-history__label" aria-hidden="true">
      {children}
    </span>
  )
}
