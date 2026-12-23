import { useEffect, useRef, useState, type ReactNode } from 'react'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionSymbolIcon } from '../../app/icons'
import { belgradeDay } from '../../clock/context'
import { useToday } from '../../clock/useClock'
import { useTip } from '../../components/ActionButton'
import { Resource } from '../../components/Resource'
import { Toast } from '../../components/Toast'
import { TwoLinesCell, TwoLinesRow, TwoLinesTable, type TwoLinesColumn } from '../../components/TwoLines'
import { useToast } from '../../components/useToast'
import { clearResourceCache } from '../../data/client'
import { A_FEE, A_LEVEL, A_PERIOD, A_REFERRAL, ofKind, windowOf } from '../../data/priceList'
import type { Price, PriceStanding, PriceStandingRow } from '../../data/types'
import { usePriceStanding, usePricing } from '../../data/useResource'
import { formatShortDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { amountsOf } from './priceChange'
import { PriceHistory } from './PriceHistory'
import { PriceWindow } from './PriceWindow'
import { useDrawnAsCards } from './useDrawnAsCards'
import './Pricing.css'

/** The window a row has open, and the row as it was drawn when it was opened. */
type Asked = { act: 'change' | 'history'; row: PriceStandingRow }
type Opened = Asked & { season: number }

/** The columns of the prices a season is sold by, and what each takes of the table (the plan of 23.12.2026). */
const PRICES = [
  { key: 'period', head: 'priceTable.columns.period', width: 27 },
  { key: 'price', head: 'priceTable.columns.price', width: 16 },
  { key: 'ranking', head: 'pricing.ranking', width: 18 },
  { key: 'today', head: 'priceTable.columns.today', width: 16 },
  { key: 'lastChange', head: 'priceTable.columns.lastChange', width: 15 },
  { key: 'actions', head: 'pageTable.columns.actions', width: 8 },
] as const

/** The columns of the two amounts that are no price of a season. */
const EXTRAS = [
  { key: 'item', head: 'priceTable.columns.item', width: 27 },
  { key: 'amount', head: 'priceTable.columns.amount', width: 16 },
  { key: 'whom', head: 'priceTable.columns.whom', width: 18 },
  { key: 'when', head: 'priceTable.columns.when', width: 16 },
  { key: 'lastChange', head: 'priceTable.columns.lastChange', width: 15 },
  { key: 'actions', head: 'pageTable.columns.actions', width: 8 },
] as const

/** How many grey rows stand while the list is read: rows are not added and not removed (owner, 30.07.2026). */
const ROWS = 5

/** The rows of some kinds, in the order the kinds are named: the referral stands over the charge, as its heading says. */
const ofKinds = <T extends Price>(rows: T[], kinds: string[]): T[] => kinds.flatMap((kind) => ofKind(rows, kind))

/** The order the cards stand in (the plan of 23.12.2026, „Telefon (360 px)”: „Red koji važi danas je prva kartica, ostali idu
 *  redom kroz godinu.”): the year from the period in sale on, and the price of a junior after the periods. */
function fromTheOneOnSale(periods: PriceStandingRow[]): PriceStandingRow[] {
  const at = Math.max(0, periods.findIndex((one) => one.inSaleNow))

  return [...periods.slice(at), ...periods.slice(0, at)]
}

function useColumns(columns: readonly { key: string; head: string; width: number }[]): TwoLinesColumn[] {
  const { t } = useI18n()

  return columns.map((one) => ({ ...one, head: t(one.head) }))
}

/**
 * THE SCREEN „CENOVNIK” OF THE ADMINISTRATION (owner, 23.12.2026: „Napravi i plan za staticne strane i cenovnik, tako da
 * bude u istom fazonu kao sve ostalo”, and „Prihvatam sve” over the plan `cenovnik-plan-v1.html`).
 *
 * <p>The shape of the other screens of the administration: rows of two lines, a card where they do not fit, every action a
 * window over the table. Seven rows and no more, so there is no search, no number in the navigation and no button that
 * adds one: „Periodi su stalni: redovi se ne dodaju i ne brišu, menjaju se samo cene i nazivi perioda.” (30.07.2026).
 *
 * <p><b>WHAT IS IN FORCE TODAY IS THE SERVER'S WORD</b> (`inSaleNow`, `locked`, the days), read here and never worked out
 * from a date: it is the same clock that decides what a member is billed and what a save is refused for. So the turn of
 * the day only asks him again: the table stays drawn while he answers, and the window stands beside the table and not in
 * it, so neither a new reading nor a failed one takes away what is typed.
 */
export function AdminPricing() {
  const { t } = useI18n()
  const state = usePriceStanding()
  const [said, say] = useToast()
  const [opened, setOpened] = useState<Opened | null>(null)
  const close = () => setOpened(null)
  const today = useToday()
  const countedOn = state.status === 'ready' ? belgradeDay(new Date(state.data.countedAt)) : today
  /* Once for a day: a server whose own day has not turned yet is not asked without end. */
  const askedFor = useRef('')

  useEffect(() => {
    if (countedOn !== today && askedFor.current !== today) {
      askedFor.current = today
      clearResourceCache('pricing/standing')
    }
  }, [countedOn, today])

  /* The first read is drawn as the empty table, as on the other screens. */
  const first = useRef(true)

  if (state.status !== 'loading') {
    first.current = false
  }

  return (
    <div className="member">
      <h1 className="visually-hidden">{t('admin.pricing')}</h1>

      {state.status === 'loading' && first.current ? (
        <Waiting />
      ) : (
        <Resource state={state}>{(standing) => <ThePriceList standing={standing} onOpen={setOpened} />}</Resource>
      )}
      {state.status === 'error' && <ThePricesAlone />}

      {opened?.act === 'change' && (
        <PriceWindow
          inTheTable={opened.row}
          season={opened.season}
          onDone={(words) => {
            close()
            say(words)
          }}
          onClose={close}
        />
      )}
      {opened?.act === 'history' && <PriceHistory row={opened.row} onClose={close} />}

      <Toast said={said} />
    </div>
  )
}

function Waiting() {
  const { t } = useI18n()
  const columns = useColumns(PRICES)

  return (
    <div aria-busy={true}>
      <TwoLinesTable label={t('admin.pricing')} columns={columns}>
        {Array.from({ length: ROWS }, (_, one) => (
          <TwoLinesRow key={one} attention={false}>
            <td className="two-lines__cell price-table__waiting" colSpan={columns.length}>
              <span className="price-table__bar-of-a-row" />
            </td>
          </TwoLinesRow>
        ))}
      </TwoLinesTable>
    </div>
  )
}

/**
 * THE PRICES WHERE WHOM A CHANGE TOUCHES COULD NOT BE COUNTED. The amounts are read by another route, so one member the
 * server cannot count does not hide what everybody pays. Nothing opens from here: a price is changed only by somebody who
 * has read whom it touches, and the button that asks again stands over the sentence.
 */
function ThePricesAlone() {
  const { t } = useI18n()
  const prices = usePricing()
  const columns = useColumns(PRICES.slice(0, 3))
  const extras = useColumns(EXTRAS.slice(0, 2))

  /* A failure of this list as well is said once, over it. */
  if (prices.status !== 'ready') {
    return null
  }

  return (
    <>
      <p className="price-table__selling">{t('priceTable.notCounted')}</p>

      <TwoLinesTable label={t('admin.pricing')} columns={columns}>
        {ofKinds(prices.data, [A_PERIOD, A_LEVEL]).map((one) => (
          <PriceAlone key={one.key} row={one} heads={columns} />
        ))}
      </TwoLinesTable>

      <h2 className="price-table__heading">{t('priceTable.extras')}</h2>

      <TwoLinesTable label={t('priceTable.extras')} columns={extras}>
        {ofKinds(prices.data, [A_REFERRAL, A_FEE]).map((one) => (
          <PriceAlone key={one.key} row={one} heads={extras} />
        ))}
      </TwoLinesTable>
    </>
  )
}

function PriceAlone({ row, heads }: { row: Price; heads: TwoLinesColumn[] }) {
  const { locale, t } = useI18n()
  const [name = '', amount = '', ranking] = heads.map((one) => one.head)
  const [first, second = null] = amountsOf(row, t, locale)

  return (
    <TwoLinesRow attention={false}>
      <TwoLinesCell head={name} first={<span lang="sr">{row.label}</span>} />
      <TwoLinesCell head={amount} first={first} second={second} />
      {ranking !== undefined && (
        <TwoLinesCell
          head={ranking}
          first={row.ranking === null ? t('pricing.rankingByPeriod') : t(row.ranking ? 'pricing.yes' : 'pricing.no')}
        />
      )}
    </TwoLinesRow>
  )
}

function ThePriceList({ standing, onOpen }: { standing: PriceStanding; onOpen: (opened: Opened) => void }) {
  const { locale, t } = useI18n()
  const { rows, seasonOnSale, nextPeriod } = standing
  const open = (what: Asked) => onOpen({ ...what, season: seasonOnSale })
  const table = useRef<HTMLDivElement>(null)
  const cards = useDrawnAsCards(table)
  const periods = ofKind(rows, A_PERIOD)
  const onSale = periods.find((one) => one.inSaleNow)
  /* Written in the order it is seen in, for the keyboard and a reader as for the eye; no sheet moves a card. */
  const prices = [...(cards ? fromTheOneOnSale(periods) : periods), ...ofKind(rows, A_LEVEL)]
  const extras = ofKinds(rows, [A_REFERRAL, A_FEE])

  return (
    <>
      <p className="price-table__selling">
        {onSale !== undefined && (
          <>
            {t('priceTable.selling', { season: seasonOnSale })} <strong lang="sr">{onSale.label}</strong>.{' '}
          </>
        )}
        {t('priceTable.next', { day: formatShortDate(nextPeriod.startsOn, locale) })}
      </p>

      <div ref={table}>
        <TwoLinesTable label={t('admin.pricing')} columns={useColumns(PRICES)}>
          {prices.map((one) => (
            <PriceRow key={one.key} row={one} onOpen={open} />
          ))}
        </TwoLinesTable>
      </div>

      <h2 className="price-table__heading">{t('priceTable.extras')}</h2>

      <TwoLinesTable label={t('priceTable.extras')} columns={useColumns(EXTRAS)}>
        {extras.map((one) => (
          <ExtraRow key={one.key} row={one} onOpen={open} />
        ))}
      </TwoLinesTable>
    </>
  )
}

type RowProps = { row: PriceStandingRow; onOpen: (asked: Asked) => void }

/** A period or the price of a junior: a row of two lines on a computer, a card under about 1040 px of content. */
function PriceRow({ row, onOpen }: RowProps) {
  const { t } = useI18n()
  const days = windowOf(row)
  const owing = row.inDinars.owing + row.inEuro.owing

  return (
    <TwoLinesRow attention={false}>
      <TwoLinesCell
        head={t('priceTable.columns.period')}
        first={<Name row={row} onOpen={onOpen} />}
        second={
          <span className="price-table__muted">
            {days === null ? t('priceTable.wholeSeason') : t('priceTable.everyYear', { window: days })}
          </span>
        }
      />
      <TwoLinesCell head={t('priceTable.columns.price')} {...useAmounts(row, onOpen)} />
      <TwoLinesCell
        head={t('pricing.ranking')}
        first={row.ranking === null ? t('pricing.rankingByPeriod') : t(row.ranking ? 'pricing.yes' : 'pricing.no')}
      />
      <TwoLinesCell
        head={t('priceTable.columns.today')}
        first={row.inSaleNow ? <span className={days === null ? 'price-table__in-force' : 'price-table__in-force price-table__on-sale'}>{t('pageText.today')}</span> : null}
        second={row.inSaleNow && owing > 0 ? t('priceTable.owing', { count: owing }) : null}
      />
      <LastChange head={t('priceTable.columns.lastChange')} row={row} onOpen={onOpen} />
      <History head={t('pageTable.columns.actions')} row={row} onOpen={onOpen} />
    </TwoLinesRow>
  )
}

/** The referral or the processing charge: what it is, whose it is and when it may be changed. */
function ExtraRow({ row, onOpen }: RowProps) {
  const { locale, t } = useI18n()
  const isFee = row.kind === A_FEE
  const turns = row.lockMovesOn === null ? null : formatShortDate(row.lockMovesOn, locale)

  return (
    <TwoLinesRow attention={false}>
      <TwoLinesCell
        head={t('priceTable.columns.item')}
        first={<Name row={row} onOpen={onOpen} />}
        second={
          <span className="price-table__muted">{t(isFee ? 'priceTable.withTheFee' : 'priceTable.toBalance')}</span>
        }
      />
      <TwoLinesCell head={t('priceTable.columns.amount')} {...useAmounts(row, onOpen)} />
      <TwoLinesCell head={t('priceTable.columns.whom')} first={t(isFee ? 'priceTable.fromAbroad' : 'priceTable.whoReferred')} />
      <TwoLinesCell
        head={t('priceTable.columns.when')}
        first={t(isFee ? 'priceTable.always' : row.locked ? 'priceTable.locked' : 'priceTable.open')}
        second={turns === null ? null : t(row.locked ? 'priceTable.opensOn' : 'priceTable.locksOn', { day: turns })}
      />
      <LastChange head={t('priceTable.columns.lastChange')} row={row} onOpen={onOpen} />
      <History head={t('pageTable.columns.actions')} row={row} onOpen={onOpen} />
    </TwoLinesRow>
  )
}

/** The name of a row, which opens its window. It is Serbian in every language of the administration, as it was written. */
function Name({ row, onOpen }: RowProps) {
  const id = `price-${row.key}-name`

  return (
    <button
      type="button"
      id={id}
      className="price-table__link two-lines__datum"
      lang="sr"
      title={row.label}
      onClick={() => onOpen({ act: 'change', row })}
    >
      {row.label}
    </button>
  )
}

/** The amounts of a row in the two lines of its cell; the first opens the window too, unless nothing may be changed in it. */
function useAmounts(row: PriceStandingRow, onOpen: RowProps['onOpen']): { first: ReactNode; second: ReactNode } {
  const { locale, t } = useI18n()
  const id = `price-${row.key}-amount`
  const [first = '', second = null] = amountsOf(row, t, locale)

  return {
    first: row.locked ? (
      first
    ) : (
      <button
        type="button"
        id={id}
        className="price-table__action"
        aria-label={`${first}. ${t('priceWindow.title', { row: row.label })}`}
        onClick={() => onOpen({ act: 'change', row })}
      >
        {first}
      </button>
    ),
    second: row.kind === A_FEE ? <span className="price-table__muted">{t('priceTable.noDinars')}</span> : second,
  }
}

/** The day of the last change there is a record of, and what it changed; a press opens the whole history. */
function LastChange({ head, row, onOpen }: RowProps & { head: string }) {
  const { locale, t } = useI18n()
  const { lastChange } = row
  const id = `price-${row.key}-last`

  if (lastChange === null) {
    return <TwoLinesCell head={head} first={<span className="price-table__muted">{t('priceTable.notRecorded')}</span>} />
  }

  const { before, after } = lastChange
  const day = formatShortDate(belgradeDay(new Date(lastChange.changedAt)), locale)
  /* One line for one amount: the dinars where they moved, the euros where only they did. */
  const [was] = amountsOf(before.rsd === after.rsd ? { eur: before.eur, rsd: null } : before, t, locale)

  return (
    <TwoLinesCell
      head={head}
      first={
        <button
          type="button"
          id={id}
          className="price-table__action"
          aria-label={`${day} ${t('priceTable.historyNamed', { row: row.label })}`}
          onClick={() => onOpen({ act: 'history', row })}
        >
          {day}
        </button>
      }
      second={
        before.eur === after.eur && before.rsd === after.rsd ? t('priceTable.renamed') : t('priceTable.was', { amount: String(was) })
      }
    />
  )
}

/** The action of a row: on a computer the symbol alone, its words in the bubble and in the name; in a card the words too. */
function History({ head, row, onOpen }: RowProps & { head: string }) {
  const { t } = useI18n()
  const id = `price-${row.key}-history`
  const word = t('priceTable.history')
  const { held, tip } = useTip(word)

  return (
    <TwoLinesCell
      head={head}
      first={
        <>
          <button
            type="button"
            id={id}
            className="price-table__icon"
            aria-label={t('priceTable.historyNamed', { row: row.label })}
            onClick={() => onOpen({ act: 'history', row })}
            {...held}
          >
            <ActionSymbolIcon of={SYMBOL.versions} className="price-table__symbol" />
            <span className="price-table__icon-word" aria-hidden="true">
              {word}
            </span>
          </button>
          {tip}
        </>
      }
    />
  )
}
