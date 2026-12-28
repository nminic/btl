import { useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useToday } from '../../clock/useClock'
import { ALL_SEASONS } from '../../components/season'
import { Segmented } from '../../components/Segmented'
import { Unreadable } from '../../components/Unreadable'
import { categoryLabel } from '../../data/categories'
import { categoryIn, seasonsWithResults } from '../../data/derive'
import type { HisStanding, SeasonStanding } from '../../data/hisStanding'
import { FIRST_SEASON, seasonShown } from '../../data/season'
import type { Competitor, Result } from '../../data/types'
import type { Settled } from '../../data/useResource'
import { formatDistance, formatDuration, formatNumber, formatShortDate, formatYear } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { linesOf, MONTHS_IN_A_YEAR, monthsOf, RECORD_LENGTHS, yearsOf, type Bar } from './barsAndLines'
import './Progress.css'

/**
 * HIS PERSONAL RECORDS, WHERE HE STANDS, AND WHAT HE RAN BY MONTH OR BY YEAR: the three cards between the
 * first row of the profile and the planned races.
 *
 * Owner, 25.12.2026 (PDL, „profil takmičara"), over the approved drawing: the records in a card of their own,
 * each in one row; the standing as two lines, with only the two names in the legend; and the order, „samo
 * stavi lične rekorde između gornja tri i nova dva widgeta".
 *
 * WHICH SEASON THE STANDING IS OF follows the one choice of the page. „Sve" is the season the tables of the
 * portal open on (`seasonShown`), so the profile and the tables show one season on every day of the year; a
 * chosen year is that season; and a year before the first season has no standing, so it has no card either.
 * The card stands where the server gives him a place, or empty where the season is the one the tables show and
 * he stands in it without a run yet. Nothing is drawn, and no reason is said, of a season he does not stand in:
 * why a member is not in the tables is on nobody's page.
 *
 * SCORED RUNS ONLY, in all three (owner, 14.11.2026: an unscored run „ne ulazi ni u šta što liga računa").
 *
 * A READ OF THE STANDING THAT FAILED IS SAID, with the way to ask again (the decision of 02.10.2026), and the
 * bars, which are worked out from his own runs, are drawn beside it.
 */
export function Progress({
  competitor,
  runs,
  season,
  standing,
  own,
  neverRan,
  map,
}: {
  competitor: Competitor
  /** His scored runs, of every year. */
  runs: Result[]
  /** The year chosen at the top of the page, or `ALL_SEASONS`. */
  season: string
  standing: Settled<HisStanding>
  /** The reader is the member himself. */
  own: boolean
  /** He has no run of any kind, the unscored ones included. */
  neverRan: boolean
  /** The map of all his races, which is drawn for a member with unscored runs alone as well. */
  map: ReactNode
}) {
  const { t } = useI18n()
  const today = useToday()

  if (runs.length === 0) {
    /* Written to the member himself, so nobody else is shown it. */
    return own && neverRan ? <NothingYet /> : map
  }

  const years = seasonsWithResults(runs)
  const all = season === ALL_SEASONS
  const shown = seasonShown(today)
  const ofSeason = all ? shown : Number(season)
  const answered = standing.status === 'ready' ? standing.data : { records: [], seasons: [] }
  const his = answered.seasons.find((one) => one.season === ofSeason)
  /* The category he waits in for his first run of the season the tables show, or none where he does not stand in it. */
  const waitsIn = standing.status === 'ready' && ofSeason === shown ? categoryIn(competitor, ofSeason) : null
  const chart = <Bars runs={runs} years={years} season={season} seasons={answered.seasons} />
  const place =
    his !== undefined ? (
      <Card title={t(his.frozen ? 'profile.progress.finalStanding' : 'profile.progress.standing', { season: ofSeason })} legend={<Legend season={his} category={his.category} />}>
        <LinesOfPlaces season={his} />
      </Card>
    ) : waitsIn !== null ? (
      <Card title={t('profile.progress.standing', { season: ofSeason })} legend={<Legend category={waitsIn} />}>
        <NoLinesYet season={ofSeason} />
      </Card>
    ) : null
  /* With this many years beside each other half a page is too narrow for them. */
  const long = all && Math.max(...years, Number(today.slice(0, 4))) - Math.min(...years) > 11

  return (
    <>
      {standing.status === 'error' ? (
        <Card title={t('profile.progress.recordsAndStanding')}>
          <Unreadable said={t('profile.progress.unreadable')} reading={standing.reading} onRetry={standing.readAgain} />
        </Card>
      ) : (
        <Records runs={runs} records={answered.records} />
      )}
      {map}
      <div className={place === null || long ? 'progress progress--one' : 'progress'}>
        {place}
        {chart}
      </div>
    </>
  )
}

function Card({ title, legend, children }: { title: string; legend?: ReactNode; children: ReactNode }) {
  const id = useId()
  const heading = (
    <h2 className="profile__card-title" id={id}>
      {title}
    </h2>
  )

  return (
    <section className="profile__card progress__card" aria-labelledby={id}>
      {legend === undefined ? (
        heading
      ) : (
        <div className="progress__top">
          {heading}
          {legend}
        </div>
      )}
      {children}
    </section>
  )
}

function NothingYet() {
  const { t } = useI18n()

  return (
    <Card title={t('profile.progress.nothingTitle')}>
      <p className="progress__hint">{t('profile.progress.nothingYet')}</p>
    </Card>
  )
}

function Records({ runs, records }: { runs: Result[]; records: HisStanding['records'] }) {
  const { locale, t } = useI18n()

  return (
    <Card title={t('profile.progress.records')}>
      <ul className="records">
        {RECORD_LENGTHS.map(({ km, category }) => {
          const run = recordAt(km, runs, records)

          return (
            <li key={km}>
              <span className="records__length">
                <span className={`profile__dot profile__dot--${category}`} aria-hidden="true" />
                {formatDistance(km, locale, 1, 0)}
              </span>
              {run === undefined ? (
                <>
                  <span className="records__time" aria-hidden="true">
                    –
                  </span>
                  <span className="records__race records__race--none">{t('profile.progress.noRecord')}</span>
                </>
              ) : (
                <>
                  <span className="records__time">{formatDuration(run.seconds)}</span>
                  <span className="records__race">
                    <Link to={`/${locale}/kalendar/${run.eventSlug}`}>{run.raceName}</Link>
                  </span>
                  {/* The whole day where there is room for it and the year alone where there is not. */}
                  <span className="records__day">
                    <span className="records__whole-day">{formatShortDate(run.date, locale)}</span>
                    <span className="records__year">{formatYear(run.date, locale)}</span>
                  </span>
                </>
              )}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

/** The run the server calls his record at a length, off his own results; none where it is not among them. */
function recordAt(km: number, runs: Result[], records: HisStanding['records']): Result | undefined {
  const record = records.find((one) => one.distanceKm === km)

  return runs.find((run) => run.id === record?.result)
}

/** The two names in the colours of the two lines, and where he stands said for a reader who does not see them. */
function Legend({ season, category }: { season?: SeasonStanding; category: string }) {
  const { t } = useI18n()
  const last = season?.months.at(-1)
  const place = (at: number | undefined, of: number | undefined) =>
    at === undefined || of === undefined
      ? t('profile.progress.noPlace')
      : t('profile.progress.place', { place: at, total: of })

  return (
    <dl className="progress__key">
      <div>
        <dt>
          <i className="progress__colour progress__colour--overall" aria-hidden="true" />
          {t('profile.progress.overall')}
        </dt>
        <dd className="visually-hidden">{place(last?.overall, season?.overallOf)}</dd>
      </div>
      <div>
        <dt>
          <i className="progress__colour progress__colour--category" aria-hidden="true" />
          <span className="visually-hidden">{t('profile.progress.category')} </span>
          {categoryLabel(category, t)}
        </dt>
        <dd className="visually-hidden">{place(last?.category, season?.categoryOf)}</dd>
      </div>
    </dl>
  )
}

/** The short names of the twelve months, as the year of a league already writes them. */
function useMonths(): string[] {
  const { t } = useI18n()

  return t('leagues.months').split(' ')
}

function MonthsUnderTheLines({ reached }: { reached: number }) {
  return (
    <div className="places__months" aria-hidden="true">
      {useMonths().map((month, at) => (
        <span key={month} className={at < reached ? undefined : 'places__ahead'}>
          {month}
        </span>
      ))}
    </div>
  )
}

function LinesOfPlaces({ season }: { season: SeasonStanding }) {
  const { t } = useI18n()
  const months = useMonths()
  const lines = linesOf(season)
  const rank = (place: number) => t('profile.progress.rank', { place })

  return (
    <>
      <div className={lines.hundreds ? 'places places--hundreds' : 'places'} aria-hidden="true">
        <div className="places__box">
          {lines.ticks.map((tick) => (
            <span className="places__across" key={tick.place} style={{ top: `${tick.y}%` }}>
              <em>{rank(tick.place)}</em>
            </span>
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">
            <path className="places__line places__line--overall" d={lines.overall} />
            <path className="places__line places__line--category" d={lines.category} />
          </svg>
          {lines.dots.map((dot) => (
            <span
              className={[
                'places__dot',
                `places__dot--${dot.line}`,
                dot.shared && 'places__dot--shared',
                dot.last ? 'places__dot--last' : dot.other && 'places__dot--other',
              ]
                .filter(Boolean)
                .join(' ')}
              key={`${dot.line}-${dot.month}`}
              style={{ left: `${dot.x}%`, top: `${dot.y}%`, '--aside': `${dot.aside}px` }}
            >
              <i />
              <b>{rank(dot.place)}</b>
            </span>
          ))}
        </div>
        <MonthsUnderTheLines reached={Math.max(...season.months.map((one) => one.month))} />
      </div>
      <div className="progress__heard">
        <table className="visually-hidden">
          <caption>{t('profile.progress.placesByMonth', { season: season.season })}</caption>
          <thead>
            <tr>
              <th scope="col">{t('profile.progress.month')}</th>
              <th scope="col">{t('profile.progress.overallPlace')}</th>
              <th scope="col">{t('profile.progress.categoryPlace')}</th>
            </tr>
          </thead>
          <tbody>
            {season.months.map((one) => (
              <tr key={one.month}>
                <th scope="row">{months[one.month - 1]}</th>
                <td>{rank(one.overall)}</td>
                <td>{rank(one.category)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

function NoLinesYet({ season }: { season: number }) {
  const { t } = useI18n()

  return (
    <div className="places places--empty">
      <div className="places__box">
        <span className="places__across" aria-hidden="true">
          <em>{t('profile.progress.rank', { place: 1 })}</em>
        </span>
        <p>{t('profile.progress.linesStart', { season })}</p>
      </div>
      <MonthsUnderTheLines reached={0} />
    </div>
  )
}

const MEASURES = ['points', 'kilometers'] as const

type Measure = (typeof MEASURES)[number]

/** A bar with a value of three digits before the point has no room for a decimal as well. */
const NO_DECIMAL_FROM = 100

/**
 * WHAT HE RAN, IN BARS: by year where all of his years are shown and there is more than one, otherwise by the
 * months of the one year. Under the years stand his places as well, once a season has ended in which he had one.
 */
function Bars({
  runs,
  years,
  season,
  seasons,
}: {
  runs: Result[]
  years: number[]
  season: string
  seasons: SeasonStanding[]
}) {
  const { locale, t } = useI18n()
  const today = useToday()
  const months = useMonths()
  const [measure, setMeasure] = useState<Measure>('points')

  const running = Number(today.slice(0, 4))
  const byYear = season === ALL_SEASONS && years.length > 1
  const year = season === ALL_SEASONS ? Math.max(...years) : Number(season)
  const bars = byYear ? yearsOf(runs, years, today) : monthsOf(runs, year, today)
  const highest = Math.max(1, ...bars.map((bar) => bar[measure]))
  const places = byYear && seasons.some((one) => one.season < running)
  const placed = (of: number) => seasons.find((one) => one.season === of)?.months.at(-1)
  const unit = t(`profile.progress.${measure}`)
  const yearName = formatYear(`${year}-01-01`, locale)
  const rank = (place: number | undefined) =>
    place === undefined ? '–' : t('profile.progress.rank', { place })
  const said = (place: number | undefined) =>
    place === undefined ? t('profile.progress.none') : t('profile.progress.rank', { place })
  const nameOf = (bar: Bar) => (byYear ? String(bar.of) : months[bar.of - 1])
  const hint = places
    ? placed(running) === undefined
      ? t('profile.progress.placesSince', { season: FIRST_SEASON })
      : t('profile.progress.placesSinceAndNow', { season: FIRST_SEASON, running })
    : !byYear && year < FIRST_SEASON
      ? t('profile.progress.noPlacesBefore', { season: FIRST_SEASON })
      : null

  return (
    <Card
      title={byYear ? t('profile.progress.byYear') : t('profile.progress.byMonth', { year: yearName })}
      legend={
        <Segmented
          label={t('profile.progress.whatBarsShow')}
          options={MEASURES.map((key) => ({ key, content: t(`profile.progress.${key}`) }))}
          value={measure}
          onChange={setMeasure}
        />
      }
    >
      <ul className={['bars', places && 'bars--places', bars.length > MONTHS_IN_A_YEAR && 'bars--many'].filter(Boolean).join(' ')} aria-hidden="true">
        <li className="bars__one bars__one--head">
          <span className="bars__name">{t(byYear ? 'profile.progress.yearShort' : 'profile.progress.month')}</span>
          <span className="bars__track">{unit}</span>
          <span className="bars__races">{t('profile.progress.races')}</span>
          {places && (
            <>
              <InTwoLengths short={t('profile.progress.overallShort')} long={t('profile.progress.overall')} />
              <InTwoLengths short={t('profile.progress.categoryShort')} long={t('profile.progress.category')} />
            </>
          )}
        </li>
        {bars.map((bar) => (
          <li
            className={[
              'bars__one',
              bar.races === 0 && 'bars__one--none',
              bar.ahead && 'bars__one--ahead',
            ]
              .filter(Boolean)
              .join(' ')}
            key={bar.of}
            style={{ '--share': bar[measure] / highest }}
          >
            <span className="bars__name">{nameOf(bar)}</span>
            <span className="bars__track">
              <span className="bars__bar" />
              <span className="bars__value">
                {bar.ahead
                  ? null
                  : bar.races === 0
                    ? '–'
                    : formatNumber(bar[measure], locale, bar[measure] >= NO_DECIMAL_FROM ? 0 : 1)}
              </span>
            </span>
            <span className="bars__races">{bar.ahead ? '\u00a0' : bar.races === 0 ? '–' : bar.races}</span>
            {places && (
              <>
                <span className="bars__place">{rank(placed(bar.of)?.overall)}</span>
                <span className="bars__place">{rank(placed(bar.of)?.category)}</span>
              </>
            )}
          </li>
        ))}
      </ul>
      <div className="progress__heard">
        <table className="visually-hidden">
          <caption>
            {byYear
              ? t(measure === 'points' ? 'profile.progress.pointsByYear' : 'profile.progress.kilometersByYear')
              : measure === 'points'
                ? t('profile.progress.pointsByMonth', { year: yearName })
                : t('profile.progress.kilometersByMonth', { year: yearName })}
          </caption>
          <thead>
            <tr>
              <th scope="col">{t(byYear ? 'profile.progress.year' : 'profile.progress.month')}</th>
              <th scope="col">{unit}</th>
              <th scope="col">{t('profile.progress.races')}</th>
              {places && (
                <>
                  <th scope="col">{t('profile.progress.overallPlace')}</th>
                  <th scope="col">{t('profile.progress.categoryPlace')}</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {bars
              .filter((bar) => !bar.ahead)
              .map((bar) => (
                <tr key={bar.of}>
                  <th scope="row">{nameOf(bar)}</th>
                  <td>{formatNumber(bar[measure], locale, 1)}</td>
                  <td>{bar.races}</td>
                  {places && (
                    <>
                      <td>{said(placed(bar.of)?.overall)}</td>
                      <td>{said(placed(bar.of)?.category)}</td>
                    </>
                  )}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {hint !== null && <p className="progress__hint">{hint}</p>}
    </Card>
  )
}

/** The head of a row of places: cut short where the row is a narrow column, whole where there is room. */
function InTwoLengths({ short, long }: { short: string; long: string }) {
  return (
    <span className="bars__place">
      <span className="bars__short">{short}</span>
      <span className="bars__long">{long}</span>
    </span>
  )
}
