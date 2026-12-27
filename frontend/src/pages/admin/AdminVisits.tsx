import { useId, useRef, useState, type ReactNode } from 'react'
import { SYMBOL } from '../../app/actionSymbol'
import { useToday } from '../../clock/useClock'
import { ActionButton } from '../../components/ActionButton'
import { Loader } from '../../components/Loader'
import { Resource } from '../../components/Resource'
import { Segmented } from '../../components/Segmented'
import { Toast } from '../../components/Toast'
import { useToast } from '../../components/useToast'
import type { Locale } from '../../i18n/config'
import {
  formatDayOfTheYearInSentence,
  formatDayAndShortMonth,
  formatDayInSentence,
  formatNumber,
  formatWeekday,
} from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { PostName } from './PostName'
import { VisitsChart, type Bar } from './VisitsChart'
import { useVisits, type VisitPost, type Visits } from './visitsRead'
import {
  averageOf,
  averagesByPost,
  BLOCKS,
  blocksOf,
  bucketsOf,
  countedFrom,
  HOURS_IN_A_BLOCK,
  movedBy,
  pageRows,
  periodOf,
  placeInItsDay,
  seasonNamed,
  shareOf,
  SPANS,
  wholeDaysOf,
  type Bucket,
  type Span,
} from './visitsReckoned'
import '../../styles/table.css'
import './Visits.css'

/** How many posts stand before „Prikaži svih”. */
const FIRST_POSTS = 7

/** What stands where there is nothing to divide by, or nothing to say. */
const NOTHING = '–'

/**
 * THE SCREEN „POSETE” OF THE ADMINISTRATION, the superadmin's alone (owner, 27.12.2026: „pokreni izrade i Admin panela i
 * Poseta”), laid out as the accepted draft `predlozi/posete/posete.html`.
 *
 * <p>TWO NUMBERS ARE NOT IN THE DRAFT, and the owner asked for both the same day („Pratimo li bounce rate i globalno posete
 * ulogovanih clanova u odnosu na posetioce?”): the share of the visits of one page, over the whole and by where they came
 * from, and the visits of who is signed in against the others, by day. They stand in its tiles, in its table of the
 * sources and in a second chart of the same drawing.
 *
 * <p>THE PERIOD BEFORE STAYS ON THE SCREEN WHILE THE NEXT ONE IS READ, so a press on „Sezona” does not empty the page, and
 * the same holds while the numbers are read again after a name was written.
 */
export function AdminVisits() {
  const { t } = useI18n()
  const today = useToday()
  const [span, setSpan] = useState<Span>('month')
  const [version, setVersion] = useState(0)
  const [said, say] = useToast()
  const [naming, setNaming] = useState<VisitPost | null>(null)
  const state = useVisits(periodOf(span, today), version)
  const before = useRef<{ span: Span; visits: Visits } | null>(null)

  if (state.status === 'ready') {
    before.current = { span, visits: state.data }
  }

  const standing = state.status === 'loading' ? before.current : null
  const drawn = (of: Span, visits: Visits) => <Counted span={of} visits={visits} onName={setNaming} />

  return (
    <div className="member visit-count">
      <h1 className="visually-hidden">{t('visits.title')}</h1>
      <div className="visit-count__span">
        <Segmented
          fit
          label={t('visits.span.label')}
          options={SPANS.map((key) => ({ key, content: t(`visits.span.${key}`) }))}
          value={span}
          onChange={setSpan}
        />
      </div>

      {standing !== null ? (
        <div className="visit-count__waiting" aria-busy={true}>
          {drawn(standing.span, standing.visits)}
        </div>
      ) : state.status === 'loading' ? (
        <Loader inline label={t('visits.title')} />
      ) : (
        <Resource state={state} inline label={t('visits.title')}>
          {(visits) => drawn(span, visits)}
        </Resource>
      )}

      {naming !== null && (
        <PostName
          post={naming}
          onSaved={(words) => {
            setNaming(null)
            setVersion((one) => one + 1)
            say(words)
          }}
          onClose={() => setNaming(null)}
        />
      )}

      <Toast said={said} />
    </div>
  )
}

function Counted({ span, visits, onName }: { span: Span; visits: Visits; onName: (post: VisitPost) => void }) {
  const { t } = useI18n()

  if (visits.since === null) {
    return <p className="member__note">{t(visits.counting ? 'visits.nothing' : 'visits.neverOn')}</p>
  }

  return (
    <>
      <Lead span={span} visits={visits} />
      {!visits.counting && <p className="visit-count__off">{t('visits.off')}</p>}
      {visits.totals.visits === 0 ? (
        <p className="member__note">{t('visits.nothingInThePeriod')}</p>
      ) : (
        <>
          <div className="visit-count__grid">
            <Tiles span={span} visits={visits} />
            <Charts byWeek={span === 'season'} visits={visits} />
            <div className="visit-count__stack visit-count__stack--wide">
              <Posts posts={visits.posts} onName={onName} />
              <Pages visits={visits} />
            </div>
            <div className="visit-count__stack">
              <Sources visits={visits} />
              <Registering of={visits.registration} />
              <Hours visits={visits} />
            </div>
          </div>
          <div className="visit-count__foot">
            <p>{t('visits.foot.visit')}</p>
            <p>{t('visits.foot.notCounted')}</p>
          </div>
        </>
      )}
    </>
  )
}

/** The days the numbers are of, and today so far. The year of the first day is said only where it is another one. */
function Lead({ span, visits }: { span: Span; visits: Visits }) {
  const { t, locale } = useI18n()
  const from = countedFrom(visits)
  const season = seasonNamed(span, visits.to)
  const first = from.slice(0, 4) === visits.to.slice(0, 4) ? formatDayOfTheYearInSentence(from, locale) : formatDayInSentence(from, locale)

  return (
    <p className="visit-count__lead">
      <b>
        {season === null
          ? t('visits.lead', { from: first, to: formatDayInSentence(visits.to, locale) })
          : t('visits.leadSeason', { season, from: first, to: formatDayOfTheYearInSentence(visits.to, locale) })}
      </b>{' '}
      {t('visits.todaySoFar', { count: visits.today, number: formatNumber(visits.today, locale) })}
    </p>
  )
}

/** A share in whole percent, or a dash. */
function percent(part: number, whole: number, locale: Locale, digits = 0): string {
  const share = shareOf(part, whole)

  return share === null ? NOTHING : `${formatNumber(share, locale, digits)}%`
}

function Tiles({ span, visits }: { span: Span; visits: Visits }) {
  const { t, locale } = useI18n()
  const { totals, compared, signedIn, signedOut } = visits
  const number = (value: number, digits = 0) => formatNumber(value, locale, digits)
  const perHundred = shareOf(totals.registrationsFromAKnownVisit, signedOut.visits)

  /* Under a number that holds today, so each says that it does not: against as many days before, or else the average, or
     that there is no whole day yet to say either of. A season has none before it. */
  function said(): string {
    const moved = compared === null || span === 'season' ? null : movedBy(compared.visits, compared.before)

    if (compared !== null && moved !== null) {
      return t(`visits.tiles.${moved === 0 ? 'same' : moved > 0 ? 'more' : 'less'}`, { share: number(Math.abs(moved)), days: compared.days })
    }

    const whole = wholeDaysOf(visits)

    return whole.length === 0 ? t('visits.noWholeDay') : t('visits.tiles.perDay', { number: number(averageOf(whole)) })
  }

  return (
    <div className="visit-count__tiles">
      <Tile title={t('visits.tiles.visits')} value={number(totals.visits)}>
        {said()}
      </Tile>
      <Tile title={t('visits.tiles.opened')} value={number(totals.opened)}>
        {t('visits.tiles.perVisit', { number: number(totals.opened / totals.visits, 1) })}
      </Tile>
      <Tile title={t('visits.tiles.onePage')} value={percent(totals.onePage, totals.visits, locale)}>
        {t('visits.tiles.onePageOf', { count: totals.visits, number: number(totals.onePage), visits: number(totals.visits) })}
      </Tile>
      <Tile title={t('visits.tiles.phone')} value={percent(totals.onPhone, totals.visits, locale)}>
        {t('visits.tiles.phoneOrNot', { phone: number(totals.onPhone), other: number(totals.visits - totals.onPhone) })}
      </Tile>
      <Tile title={t('visits.tiles.signedIn')} value={percent(signedIn.visits, totals.visits, locale)}>
        {t('visits.tiles.signedInOf', { count: totals.visits, number: number(signedIn.visits), visits: number(totals.visits) })}
      </Tile>
      <Tile title={t('visits.tiles.registrations')} value={number(totals.registrations)}>
        {t('visits.tiles.perHundred', { number: perHundred === null ? NOTHING : number(perHundred, 1) })}
      </Tile>
    </div>
  )
}

function Tile({ title, value, children }: { title: string; value: string; children: ReactNode }) {
  return (
    <section className="visit-count__card visit-count__tile">
      <h2>{title}</h2>
      <strong>{value}</strong>
      <p>{children}</p>
    </section>
  )
}

function Card({
  title,
  sub,
  whole = false,
  children,
}: {
  title: string
  sub?: string
  whole?: boolean
  children: (titled: string) => ReactNode
}) {
  const id = useId()

  return (
    <section className={whole ? 'visit-count__card visit-count__card--whole' : 'visit-count__card'} aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {sub !== undefined && <p className="visit-count__sub">{sub}</p>}
      {children(id)}
    </section>
  )
}

function useNameOf(): (post: VisitPost) => string {
  const { t, locale } = useI18n()

  return (post) => {
    const day = formatDayOfTheYearInSentence(post.day, locale)
    const place = placeInItsDay(post.post)

    return post.name ?? (place === 1 ? t('visits.posts.unnamed', { day }) : t('visits.posts.unnamedNext', { day, number: place }))
  }
}

function Charts({ byWeek, visits }: { byWeek: boolean; visits: Visits }) {
  const { t, locale } = useI18n()
  const nameOf = useNameOf()
  const buckets = bucketsOf(visits.days, visits.posts, byWeek)
  const averages = averagesByPost(wholeDaysOf(visits), visits.posts)
  const each = byWeek ? 'weeks' : 'days'
  const titleOf = (one: Bucket) =>
    byWeek
      ? t('visits.chart.range', { from: formatDayOfTheYearInSentence(one.from, locale), to: formatDayOfTheYearInSentence(one.to, locale) })
      : `${formatWeekday(one.from, locale)}, ${formatDayOfTheYearInSentence(one.from, locale)}`
  const barOf = (one: Bucket, quiet: number, marked: number, note: string): Bar => ({
    key: one.from,
    title: titleOf(one),
    tick: formatDayAndShortMonth(one.from, locale),
    quiet,
    marked,
    note,
  })
  const postsOf = (one: Bucket) => one.posts.map(nameOf).join(', ')
  const named = (name: string) => t(byWeek ? 'visits.chart.plotWeeks' : 'visits.chart.plot', { name })
  const first = { all: t('visits.chart.all'), marked: t('visits.chart.facebook'), quiet: t('visits.chart.others') }
  const posted = t(byWeek ? 'visits.chart.postWeek' : 'visits.chart.postDay')
  const second = { all: t('visits.chart.all'), marked: t('visits.signed.in'), quiet: t('visits.signed.out'), note: '' }
  const when = t(byWeek ? 'visits.chart.week' : 'visits.chart.day')
  const number = (value: number) => formatNumber(value, locale)

  return (
    <>
      <Card
        whole
        title={t(`visits.chart.${each}`)}
        sub={
          averages === null
            ? undefined
            : t('visits.chart.posted', { count: averages.posted, number: number(averages.posted), others: number(averages.others) })
        }
      >
        {(titled) => (
          <>
            <Legend marked={first.marked} quiet={first.quiet} note={posted} />
            <VisitsChart
              label={named(t(`visits.chart.${each}`))}
              words={{ ...first, note: posted }}
              bars={buckets.map((one) => barOf(one, one.visits - one.facebook, one.facebook, postsOf(one)))}
            />
            <SameInATable
              titled={titled}
              heads={[when, first.all, first.marked, t('visits.chart.post')]}
              rows={buckets.map((one) => ({ key: one.from, name: titleOf(one), numbers: [number(one.visits), number(one.facebook), postsOf(one) || NOTHING] }))}
            />
          </>
        )}
      </Card>
      <Card whole title={t(`visits.signed.${each}`)} sub={t('visits.signed.sub')}>
        {(titled) => (
          <>
            <Legend marked={second.marked} quiet={second.quiet} />
            <VisitsChart
              label={named(t(`visits.signed.${each}`))}
              words={second}
              bars={buckets.map((one) => barOf(one, one.signedOut, one.signedIn, ''))}
            />
            <SameInATable
              titled={titled}
              heads={[when, second.all, second.marked, second.quiet]}
              rows={buckets.map((one) => ({ key: one.from, name: titleOf(one), numbers: [number(one.visits), number(one.signedIn), number(one.signedOut)] }))}
            />
          </>
        )}
      </Card>
    </>
  )
}

function Legend({ marked, quiet, note }: { marked: string; quiet: string; note?: string }) {
  return (
    <ul className="visit-count__legend">
      <li>
        <i className="visit-count__swatch visit-count__swatch--marked" />
        {marked}
      </li>
      <li>
        <i className="visit-count__swatch" />
        {quiet}
      </li>
      {note !== undefined && (
        <li>
          <svg viewBox="0 0 9 8" aria-hidden="true">
            <path d="M4.5 0l4.5 8h-9z" />
          </svg>
          {note}
        </li>
      )}
    </ul>
  )
}

/** The numbers of a chart as a table, folded under it. */
function SameInATable({ titled, heads, rows }: { titled: string; heads: string[]; rows: Row[] }) {
  const { t } = useI18n()

  return (
    <details className="visit-count__same">
      <summary>{t('visits.chart.table')}</summary>
      <Table titled={titled} heads={heads} rows={rows} long />
    </details>
  )
}

type Row = { key: string; name: ReactNode; numbers: ReactNode[] }

/** One table of the screen: a row is its name and its numbers. A long one scrolls in its box, so its box can be stood on from the
 *  keyboard. */
function Table({ titled, heads, rows, of, long = false }: { titled: string; heads: string[]; rows: Row[]; of?: string; long?: boolean }) {
  return (
    <div className="table-scroll" {...(long ? { role: 'group', 'aria-labelledby': titled, tabIndex: 0 } : {})}>
      <table className={of === undefined ? 'visit-count__table' : `visit-count__table visit-count__table--${of}`} aria-labelledby={titled}>
        <thead>
          <tr>
            {heads.map((head) => (
              <th key={head} scope="col">
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.name}</th>
              {row.numbers.map((number, at) => (
                <td key={heads[at + 1]}>{number}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const strong = (number: string) => <b>{number}</b>

/** How much of the largest of its column a row has, drawn under its name. The number beside it says the same. */
function Measure({ part, whole, marked = false }: { part: number; whole: number; marked?: boolean }) {
  return (
    <i
      className={marked ? 'visit-count__measure visit-count__measure--marked' : 'visit-count__measure'}
      style={{ inlineSize: `${shareOf(part, whole) ?? 0}%` }}
    />
  )
}

function Posts({ posts, onName }: { posts: readonly VisitPost[]; onName: (post: VisitPost) => void }) {
  const { t, locale } = useI18n()
  const nameOf = useNameOf()
  const [all, setAll] = useState(false)
  const most = Math.max(...posts.map((one) => one.visits))

  return (
    <Card title={t('visits.posts.title')} sub={t(posts.length === 0 ? 'visits.posts.none' : 'visits.posts.sub')}>
      {(titled) =>
        posts.length > 0 && (
          <>
            <Table
              titled={titled}
              of="posts"
              heads={['post', 'day', 'visits', 'registrations'].map((one) => t(`visits.posts.${one}`))}
              rows={posts.slice(0, all ? undefined : FIRST_POSTS).map((one) => ({
                key: one.post,
                name: (
                  <>
                    <span className="visit-count__named">
                      <span className="visit-count__name">{nameOf(one)}</span>
                      <ActionButton
                        symbol={SYMBOL.pencil}
                        word={t('visits.posts.rename')}
                        className="visit-count__rename"
                        name={t('visits.posts.renameOf', { post: nameOf(one) })}
                        onClick={() => onName(one)}
                      />
                    </span>
                    <Measure part={one.visits} whole={most} marked />
                  </>
                ),
                numbers: [
                  formatDayAndShortMonth(one.day, locale),
                  strong(formatNumber(one.visits, locale)),
                  formatNumber(one.registrations, locale),
                ],
              }))}
            />
            {posts.length > FIRST_POSTS && (
              <button type="button" className="visit-count__more" onClick={() => setAll(!all)}>
                {all ? t('visits.posts.last', { number: FIRST_POSTS }) : t('visits.posts.all', { number: posts.length })}
              </button>
            )}
          </>
        )
      }
    </Card>
  )
}

function Pages({ visits }: { visits: Visits }) {
  const { t, locale } = useI18n()
  const rows = pageRows(visits.pages)
  const most = Math.max(...rows.map((one) => one.opened))

  return (
    <Card title={t('visits.pages.title')} sub={t('visits.pages.sub')}>
      {(titled) => (
        <Table
          titled={titled}
          heads={['page', 'opened', 'started', 'left'].map((one) => t(`visits.pages.${one}`))}
          rows={rows.map((one) => ({
            key: one.page,
            name: (
              <>
                {t(`visits.pages.of.${one.page}`)}
                <Measure part={one.opened} whole={most} />
              </>
            ),
            numbers: [
              strong(formatNumber(one.opened, locale)),
              formatNumber(one.started, locale),
              percent(one.left, one.opened, locale),
            ],
          }))}
        />
      )}
    </Card>
  )
}

/** The two sources whose name does not say what is in them. */
const EXPLAINED: readonly string[] = ['direct', 'site']

function Sources({ visits }: { visits: Visits }) {
  const { t, locale } = useI18n()
  const rows = visits.sources.toSorted((one, other) => other.visits - one.visits)
  const most = Math.max(...rows.map((one) => one.visits))
  const elsewhere = visits.registrationsFromElsewhere

  return (
    <Card title={t('visits.sources.title')} sub={t('visits.sources.sub')}>
      {(titled) => (
        <>
          <Table
            titled={titled}
            of="sources"
            heads={['source', 'visits', 'share', 'onePage', 'registrations'].map((one) => t(`visits.sources.${one}`))}
            rows={rows.map((one) => ({
              key: one.source,
              name: (
                <>
                  {t(`visits.sources.of.${one.source}`)}
                  {EXPLAINED.includes(one.source) && <small>{t(`visits.sources.means.${one.source}`)}</small>}
                  <Measure part={one.visits} whole={most} marked={one.source === 'facebook'} />
                </>
              ),
              numbers: [
                strong(formatNumber(one.visits, locale)),
                percent(one.visits, visits.totals.visits, locale),
                percent(one.onePage, one.visits, locale),
                formatNumber(one.registrations, locale),
              ],
            }))}
          />
          {elsewhere > 0 && (
            <p className="visit-count__after">
              {t('visits.sources.elsewhere', { count: elsewhere, number: formatNumber(elsewhere, locale) })}
            </p>
          )}
        </>
      )}
    </Card>
  )
}

function Registering({ of }: { of: Visits['registration'] }) {
  const { t, locale } = useI18n()
  const steps = [
    { step: 'visits', count: of.visits },
    { step: 'opened', count: of.openedTheForm },
    { step: 'sent', count: of.sent },
  ]

  return (
    <Card title={t('visits.registration.title')} sub={t('visits.registration.sub')}>
      {() => (
        <ol className="visit-count__steps">
          {steps.map(({ step, count }) => (
            <li key={step}>
              <span>
                {t(`visits.registration.${step}`)}{' '}
                {step !== 'visits' && <span className="visit-count__quietly">{percent(count, of.visits, locale, 1)}</span>}
              </span>
              <b>{formatNumber(count, locale)}</b>
              <Measure part={count} whole={Math.max(of.visits, count)} />
            </li>
          ))}
        </ol>
      )}
    </Card>
  )
}

/** A Monday, for the names of the seven days. */
const A_MONDAY = Date.UTC(1970, 0, 5)

const weekdayOf = (at: number) => new Date(A_MONDAY + at * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

function Hours({ visits }: { visits: Visits }) {
  const { t, locale } = useI18n()
  const week = blocksOf(visits)
  const most = Math.max(...week.flat().map((average) => average ?? 0))
  /* A quiet portal has less than one visit in most of the squares, and in whole numbers every one of them would be nought. */
  const digits = most < 10 ? 1 : 0
  const whole = visits.daysOfTheWeek.some((days) => days > 0)

  return (
    <Card title={t('visits.hours.title')} sub={t(whole ? 'visits.hours.sub' : 'visits.noWholeDay')}>
      {(titled) => whole && (
        <div className="table-scroll">
          <table className="visit-count__heat" aria-labelledby={titled}>
            <thead>
              <tr>
                <th scope="col">
                  <span className="visually-hidden">{t('visits.hours.day')}</span>
                </th>
                {BLOCKS.map((block) => (
                  <th key={block} scope="col">
                    {t('visits.hours.from', { from: block * HOURS_IN_A_BLOCK, to: (block + 1) * HOURS_IN_A_BLOCK })}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {week.map((blocks, day) => (
                <tr key={weekdayOf(day)}>
                  <th scope="row" aria-label={formatWeekday(weekdayOf(day), locale)}>
                    {formatWeekday(weekdayOf(day), locale).slice(0, 3)}
                  </th>
                  {blocks.map((average, block) => (
                    <td key={BLOCKS[block]} style={{ '--heat': `${shareOf(average ?? 0, most) ?? 0}%` }}>
                      {average === null ? NOTHING : average === 0 ? '0' : formatNumber(average, locale, digits)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
