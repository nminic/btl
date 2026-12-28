import { Resource } from '../../../components/Resource'
import { ROSTER_TASKS, type PanelPeriod, type PanelSeason } from '../../../data/types'
import { RosterLink } from './RosterLink'
import { usePanelSeason } from '../../../data/useResource'
import { formatDayInSentence, formatDayOfTheYearInSentence, formatMonth, formatMonthAlone, money } from '../../../i18n/format'
import { Sentence } from '../../../i18n/Sentence'
import { useI18n } from '../../../i18n/useI18n'
import { addressWithFilters, NO_FILTERS, SEASON_PARAM, type Filters } from '../rosterFilters'
import { addressWithChoice, ROSTER_PATH } from '../rosterList'
import { PanelCard } from './PanelCard'
import '../../../styles/table.css'
import './SeasonBlock.css'

/**
 * „SEZONA”: how many of the competitors hold the season on sale and on what, and what the months since it went on sale
 * brought (`PanelSeasonApi`). Every number of competitors leads to „Takmičari” with those competitors chosen.
 *
 * <p>The heading names the season once it is known. While it is not, and where the read failed, the block stands under the
 * word alone and says so, and the rest of the panel works.
 */
export function SeasonBlock() {
  const { t } = useI18n()
  const state = usePanelSeason()
  const title =
    state.status === 'ready' ? t('panel.season.title', { season: state.data.season }) : t('panel.season.unknown')

  return (
    <PanelCard title={title}>
      <Resource inline label={t('panel.season.unknown')} state={state}>
        {(season) => (
          <>
            <Membership season={season} />
            <Recent season={season} />
            <Months season={season} />
          </>
        )}
      </Resource>
    </PanelCard>
  )
}

/** „Takmičari”, everybody, in this season, with what the filters say. */
function useCompetitorsAt(season: number): (filters?: Partial<Filters>) => string {
  const { locale } = useI18n()

  return (filters = {}) => {
    const params = addressWithFilters(addressWithChoice(new URLSearchParams(), 'all', new Set(ROSTER_TASKS)), {
      ...NO_FILTERS,
      ...filters,
    })

    params.set(SEASON_PARAM, String(season))

    return `/${locale}/${ROSTER_PATH}?${params.toString()}`
  }
}

function Membership({ season }: { season: PanelSeason }) {
  const { t } = useI18n()
  const at = useCompetitorsAt(season.season)
  const held = season.payment + season.feeExempt + season.balance
  const basis = (value: string) => at({ values: { ...NO_FILTERS.values, basis: [value] } })
  const parts = [
    { key: 'payment', count: season.payment, to: basis('payment') },
    { key: 'feeExempt', count: season.feeExempt, to: basis('feeExempt') },
    { key: 'balance', count: season.balance, to: basis('balance') },
    {
      key: 'notPaid',
      count: season.competitors - held,
      to: at({ values: { ...NO_FILTERS.values, membership: ['inactive'] } }),
    },
  ].filter((part) => part.count > 0)

  return (
    <>
      <p className="panel-season__held">
        <Sentence text={t('panel.season.held', { count: season.competitors })} slot="held">
          <strong>{held}</strong>
        </Sentence>
      </p>
      {/* The picture of the four numbers under it, which say it all in words. */}
      <div className="panel-season__bar" aria-hidden="true">
        {parts.map(({ key, count }) => (
          <span className={`panel-season__part panel-season__part--${key}`} key={key} style={{ flexGrow: count }} />
        ))}
      </div>
      <ul className="panel-season__legend">
        {parts.map(({ key, count, to }) => (
          <li key={key}>
            <RosterLink to={to}>
              <span className={`panel-season__key panel-season__part--${key}`} aria-hidden="true" />
              {/* One run of text: apart, the number and the words are two items of the link, a gap between them and a line under each (owner, 27.12.2026). */}
              <span>
                <strong>{count}</strong> {t(`panel.season.${key}`)}
              </span>
            </RosterLink>
          </li>
        ))}
      </ul>
    </>
  )
}

function Recent({ season: { season, recent } }: { season: PanelSeason }) {
  const { t } = useI18n()
  const at = useCompetitorsAt(season)
  const newcomers = t('panel.season.newcomers', { count: recent.newcomers })

  return (
    <p className="panel-season__recent">
      <Sentence
        text={t('panel.season.recent', {
          count: recent.newcomers,
          payments: t('panel.season.payments', { count: recent.payments }),
        })}
        slot="newcomers"
      >
        {recent.newcomers === 0 ? newcomers : <RosterLink to={at({ from: recent.from })}>{newcomers}</RosterLink>}
      </Sentence>
    </p>
  )
}

function Months({ season }: { season: PanelSeason }) {
  const { locale, t } = useI18n()
  const at = useCompetitorsAt(season.season)
  const sum = (of: (one: PanelPeriod) => number) => season.periods.reduce((all, one) => all + of(one), 0)
  const payments = sum((one) => one.payments)
  /* The year is written only where the months are of two of them. */
  const ofTwoYears = new Set(season.periods.flatMap(({ from }) => (from === undefined ? [] : [from.slice(0, 4)]))).size > 1
  const nameOf = ofTwoYears ? formatMonth : formatMonthAlone
  const before = ofTwoYears ? formatDayInSentence : formatDayOfTheYearInSentence

  return (
    <>
      <h3 className="panel-season__by-month" id="panel-season-by-month">
        {t('panel.season.byMonth')}
      </h3>
      <div className="table-scroll">
        <table className="panel-season__months" aria-labelledby="panel-season-by-month">
          <thead>
            <tr>
              <th scope="col">{t('panel.season.month')}</th>
              <th scope="col">{t('panel.season.new')}</th>
              <th scope="col">{t('panel.season.paid')}</th>
              <th scope="col">RSD</th>
              <th scope="col">EUR</th>
            </tr>
          </thead>
          <tbody>
            {season.periods.map((one) => (
              <tr key={one.to}>
                <th scope="row">
                  {one.from === undefined
                    ? t('panel.season.before', { day: before(one.to, locale) })
                    : nameOf(one.to.slice(0, 7), locale)}
                </th>
                <td>
                  {/* The row of everything before leads nowhere: those with no day of registration are in it, and no two days
                      of the filter find them. */}
                  {one.from === undefined || one.newcomers === 0 ? (
                    one.newcomers
                  ) : (
                    <RosterLink to={at({ from: one.from, to: one.to })}>{one.newcomers}</RosterLink>
                  )}
                </td>
                <td>{one.payments}</td>
                <td>{money(one.money.RSD, locale)}</td>
                <td>{money(one.money.EUR, locale)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{t('panel.season.total')}</th>
              <td>
                <RosterLink to={at()}>{season.competitors}</RosterLink>
              </td>
              <td>
                {/* The payment of a deleted member is counted and he is on no list, so the two can part, and a link that
                    opens fewer than it says is not drawn. */}
                {payments > 0 && payments === season.payment ? (
                  <RosterLink to={at({ values: { ...NO_FILTERS.values, basis: ['payment'] } })}>{payments}</RosterLink>
                ) : (
                  payments
                )}
              </td>
              <td>{money(sum((one) => one.money.RSD), locale)}</td>
              <td>{money(sum((one) => one.money.EUR), locale)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  )
}
