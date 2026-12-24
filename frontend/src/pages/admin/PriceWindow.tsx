import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Prompt } from '../../components/Prompt'
import { Resource } from '../../components/Resource'
import { A_FEE, A_REFERRAL, windowOf } from '../../data/priceList'
import { clearResourceCache } from '../../data/client'
import type { PriceStandingRow } from '../../data/types'
import { cena } from '../../forms/definitions'
import { heldControl } from '../../forms/held'
import { limitOf } from '../../forms/records'
import { formatShortDate, money } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { PAGES } from './entityForms'
import { amountIn, amountsOf, asTyped, BOXES, isTheSame, movedIn, namesOtherDays, wrongWith, type Box, type Typed } from './priceChange'
import { WHEN_THE_PRICE_IS_GONE, WHEN_WRITING_A_PRICE, thePriceListHasChanged, thePriceOf, type TheForm } from './priceWrites'
import { theRowNow, usePriceNow } from './usePriceNow'

const UNDERSTOOD = 'price-understood'
const ACCOUNT = 'price-account'
const SAID = 'price-said'
const idOf = (box: Box) => `price-${box}`

/** The dinars one euro is written at in the line under the amounts: how the list was first worked out, and nothing keeps it
 *  (owner, 25.09.2026). */
const DINARS_TO_A_EURO = 120

/** What is asked for before anything is sent. */
type Missing = Partial<Record<Box | 'understood', boolean>>

/**
 * „IZMENA CENE” (the plan of 23.12.2026, which the owner accepted whole: „Prihvatam sve”): the name and the two amounts of
 * a row, and before they are saved the account of whom that touches today, counted by the server as the window opens.
 *
 * <p><b>THE ACCOUNT SAYS NUMBERS AND NEVER NAMES, and never that anybody SAW a price</b>: what is kept is that a payment
 * code was prepared. A row somebody may pay by today asks for „Razumem” first, unless it is only the name that changes,
 * which changes no amount.
 *
 * <p><b>WHAT IS TYPED STAYS.</b> The boxes hold what was typed and nothing else; a box nobody touched follows the row, so a
 * row that moved while the window was open shows its new price there and beside what was typed.
 */
export function PriceWindow({
  inTheTable,
  season: seasonOfTheTable,
  onDone,
  onClose,
}: {
  inTheTable: PriceStandingRow
  season: number
  onDone: (words: string) => void
  onClose: () => void
}) {
  const { locale, t } = useI18n()
  const { row, season, counted, asked, askAgain } = usePriceNow(inTheTable, seasonOfTheTable)
  const [typed, setTyped] = useState<Partial<Typed>>({})
  /* The row he began to type over, or pressed over last: another one under his words is said, and pressed again. */
  const [over, setOver] = useState(inTheTable)
  /* „Razumem”: over which asking he said it, and whether every amount is still the one it was said over. It is taken back
     and never compared, so an amount changed and typed back is another change to be confirmed. */
  const [given, setGiven] = useState<{ asked: string; stands: boolean } | null>(null)
  const [missing, setMissing] = useState<Missing>({})
  const [working, setWorking] = useState(false)
  const [refused, setRefused] = useState<Exclude<Answer, { got: 'done' }> | null>(null)
  const [nothing, setNothing] = useState(false)
  /* A save that ended with no answer that decides it: the server may have kept it. */
  const [mayBeKept, setMayBeKept] = useState(false)
  const sheet = useRef<HTMLDivElement>(null)
  const point = (id: string) => sheet.current?.querySelector<HTMLElement>(`[id="${id}"]`)?.focus()

  const leave = () => {
    if (mayBeKept) {
      thePriceListHasChanged()
    } else if (JSON.stringify(row) !== JSON.stringify(inTheTable)) {
      /* The table under the window is older than what the window has just read. */
      clearResourceCache('pricing/standing')
    }

    onClose()
  }

  const words: Typed = { ...asTyped(row), ...typed }
  const moved = movedIn(words, row)
  const amounts = moved.eur || moved.rsd
  const onlyTheName = moved.label && !amounts
  const asksForIt = row.inSaleNow && !onlyTheName
  const canSay = counted.status === 'ready'
  const understood = given !== null && given.stands && given.asked === asked
  /* Why the box takes no tick yet, or why the one it had is gone. */
  const aboutTheBox = !canSay ? 'priceWindow.understoodLater' : given !== null && !understood ? 'priceWindow.understoodAgain' : null
  const unsaidShown = missing.understood === true && !understood && aboutTheBox === null
  const isExtra = row.kind === A_FEE || row.kind === A_REFERRAL
  const elsewhere = !isTheSame(over, row) && Object.keys(typed).length > 0
  const wasRefused = refused?.got === 'refused' && refused.reason === 'thePriceListHasMoved'

  /* THE BOX THAT LEAVES AT MIDNIGHT TAKES THE FOCUS WITH IT (review of PR 984, N2): the row is no longer in sale, the
     box is not drawn, and a reader who stood on it is on the body, where neither Escape nor Tab reaches the window. */
  const theBoxStood = useRef(false)

  useLayoutEffect(() => {
    const stands = !row.locked && asksForIt

    if (theBoxStood.current && !stands && document.activeElement === document.body) {
      point(row.locked ? SAID : ACCOUNT)
    }

    theBoxStood.current = stands
  })

  const type = (box: Box, said: string) => {
    if (Object.keys(typed).length === 0) {
      setOver(row)
    }

    setTyped((were) => ({ ...were, [box]: said }))
    setMissing((were) => ({ ...were, [box]: false }))
    setNothing(false)

    if (box !== 'label') {
      setGiven((was) => was && { ...was, stands: false })
    }
  }

  async function save(): Promise<void> {
    setRefused(null)
    setNothing(false)

    const lacks = BOXES.filter((box) => wrongWith(box, words, row) !== null)
    const unsaid = asksForIt && !understood

    setMissing({ ...Object.fromEntries(lacks.map((box) => [box, true])), understood: unsaid })

    if (lacks[0] !== undefined) {
      point(idOf(lacks[0]))

      return
    }

    if (!moved.label && !amounts) {
      setNothing(true)

      return
    }

    /* Whom it touches has to be there to be read before it is confirmed. */
    if (counted.status !== 'ready') {
      point(ACCOUNT)

      return
    }

    if (unsaid) {
      point(UNDERSTOOD)

      return
    }

    /* A ROW THAT CAME ON SALE SINCE IT WAS COUNTED IS NOT SAVED UNCONFIRMED (review of PR 984, N1). The window counts when
       it is opened and when the day of this browser turns, which it looks at once a minute and which may run ahead of the
       server's; so whether the row is in sale is asked once more at the press, where the box was never offered. */
    if (amounts && !row.inSaleNow) {
      setWorking(true)

      const now = await theRowNow(row.key)

      if (now === null || now.row.inSaleNow) {
        setWorking(false)
        askAgain()
        point(ACCOUNT)

        return
      }
    }

    const body: TheForm = {
      label: words.label.trim(),
      eur: Number(words.eur),
      rsd: row.rsd === null ? null : Number(words.rsd),
      seen: { label: row.label, eur: row.eur, rsd: row.rsd },
    }

    setOver(row)
    setWorking(true)

    const answer = await askTheServer(thePriceOf(row.key), body, 'PUT')

    setWorking(false)

    if (answer.got === 'done') {
      thePriceListHasChanged()
      onDone(t(onlyTheName ? 'priceWindow.nameSaved' : 'admin.priceSaved'))

      return
    }

    setRefused(answer)
    setMayBeKept((were) => were || answer.got === 'nothing' || answer.got === 'wrong')

    /* Refused by name, the row may be another one than the window shows: moved, or locked since. */
    if (answer.got === 'refused') {
      askAgain()

      /* What it says stands at the top of the window, out of sight of who pressed at the bottom of it on a telephone. */
      if (answer.reason === 'thePriceListHasMoved') {
        point(SAID)
      }
    }
  }

  const wrong = (box: Box) => (missing[box] === true ? wrongWith(box, words, row) : null)
  const amountBox = (box: 'eur' | 'rsd') => {
    const said = wrong(box)
    const was = box === 'rsd' ? row.rsd : row.eur

    return (
      <div className="field price-window__amount">
        <label className="field__label" htmlFor={idOf(box)}>
          {t(`admin.field.${box}`)}
        </label>
        <input
          id={idOf(box)}
          className={heldControl(row.locked)}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          readOnly={row.locked}
          value={words[box]}
          aria-required={!row.locked}
          aria-invalid={said !== null}
          aria-describedby={said === null ? undefined : `${idOf(box)}-error`}
          onChange={(changed) => type(box, changed.target.value)}
        />
        {said !== null && (
          <p id={`${idOf(box)}-error`} className="field__error">
            {t(said.key, limitsOf(said.params))}
          </p>
        )}
        {moved[box] && was !== null && (
          <p className="price-window__quiet">{t('priceTable.was', { amount: `${money(was, locale)} ${box.toUpperCase()}` })}</p>
        )}
      </div>
    )
  }

  /* A limit is an amount, and written as one: „200.000”. */
  const limitsOf = (params: Record<string, string | number> = {}) =>
    Object.fromEntries(Object.entries(params).map(([name, limit]) => [name, money(Number(limit), locale)]))
  const days = windowOf(row)
  const named = wrong('label')
  const euros = amountIn(words.eur)

  return (
    <Prompt
      title={t(isExtra ? 'priceWindow.extraTitle' : 'priceWindow.title', { row: row.label })}
      choices={row.locked ? [] : [{ label: t('form.submit'), onChoose: () => void save() }]}
      decline={t(row.locked ? 'form.close' : 'admin.form.keep')}
      onDecline={leave}
      working={working ? t('results.sending') : undefined}
    >
      <div className="price-window" ref={sheet}>
        <div id={SAID} tabIndex={-1} role="status" className="price-window__said">
          {(elsewhere || wasRefused) && (
            <div className="price-window__notice">
              <p>{t('priceWindow.moved')}</p>
              {counted.status === 'ready' && (
                <p>
                  <span lang="sr">{row.label}</span>.{' '}
                  {t('priceWindow.movedNow', { amounts: amountsOf(row, t, locale).join(', ') })}
                </p>
              )}
            </div>
          )}
          {row.locked && (
            <div className="price-window__notice">
              <p>{t('admin.referralSettled', { season })}</p>
              {row.lockMovesOn !== null && (
                <p>{t('priceWindow.referralOpens', { day: formatShortDate(row.lockMovesOn, locale) })}</p>
              )}
            </div>
          )}
        </div>

        <div className="field">
          <label className="field__label" htmlFor={idOf('label')}>
            {t('admin.field.rowLabel')}
          </label>
          <input
            id={idOf('label')}
            className={heldControl(row.locked)}
            type="text"
            lang="sr"
            autoComplete="off"
            maxLength={limitOf(cena, 'label')}
            readOnly={row.locked}
            value={words.label}
            aria-required={!row.locked}
            aria-invalid={named !== null}
            aria-describedby={named === null ? undefined : 'price-label-error'}
            onChange={(changed) => type('label', changed.target.value)}
          />
          {named !== null && (
            <p id="price-label-error" className="field__error">
              {t(named.key, limitsOf(named.params))}
            </p>
          )}
        </div>

        {days !== null && <p className="price-window__quiet">{t('priceWindow.fixed', { days })}</p>}
        <div role="status">
          {days !== null && namesOtherDays(words.label, row) && (
            <div className="price-window__notice">
              <p>{t('priceWindow.nameSaysOtherDays', { days })}</p>
            </div>
          )}
        </div>

        <div className="price-window__amounts">
          {row.rsd !== null && amountBox('rsd')}
          {amountBox('eur')}
        </div>
        {row.rsd !== null && euros !== null && (
          <p className="price-window__quiet">
            {t('priceWindow.rate', { eur: money(euros, locale), rsd: money(euros * DINARS_TO_A_EURO, locale) })}
          </p>
        )}

        {!row.locked && (
          <Account
            row={row}
            day={asked.slice(0, 10)}
            words={words}
            moved={moved}
            onlyTheName={onlyTheName}
            counted={counted}
          />
        )}

        {!row.locked && asksForIt && (
          <div className="field">
            <label className={canSay ? 'price-window__choice' : 'price-window__choice price-window__choice--later'}>
              <input
                id={UNDERSTOOD}
                type="checkbox"
                checked={understood}
                /* It stays where it is and says why it takes no tick, rather than leaving the order of the keyboard. */
                aria-disabled={canSay ? undefined : true}
                aria-invalid={missing.understood === true && !understood}
                aria-describedby={aboutTheBox !== null ? 'price-understood-why' : unsaidShown ? 'price-understood-error' : undefined}
                onChange={(ticked) => {
                  if (canSay) {
                    setGiven(ticked.target.checked ? { asked, stands: true } : null)
                  }
                }}
              />
              {t('priceWindow.understood')}
            </label>
            <p id="price-understood-why" role="status" className="price-window__quiet">
              {aboutTheBox !== null && t(aboutTheBox)}
            </p>
            {unsaidShown && (
              <p id="price-understood-error" className="field__error">
                {t('priceWindow.understoodNeeded')}
              </p>
            )}
          </div>
        )}

        {!row.locked && !onlyTheName && <p className="price-window__quiet">{t('priceWindow.noLetter')}</p>}

        <div role="status">
          {nothing && <p>{t('memberData.nothingChanged')}</p>}
          {refused !== null && !wasRefused && (
            <ServerSaid answer={refused} refusals={WHEN_WRITING_A_PRICE} numbers={WHEN_THE_PRICE_IS_GONE} />
          )}
        </div>
      </div>
    </Prompt>
  )
}

/**
 * WHAT THE CHANGE DOES, read before it is saved. Each sentence is about one thing the server answered, and a sentence about
 * a currency is said only where that currency moves (or nothing has been typed yet, and both still may).
 */
function Account({
  row,
  day,
  words,
  moved,
  onlyTheName,
  counted,
}: {
  row: PriceStandingRow
  day: string
  words: Typed
  moved: Record<Box, boolean>
  onlyTheName: boolean
  counted: ReturnType<typeof usePriceNow>['counted']
}) {
  const { locale, t } = useI18n()
  const isFee = row.kind === A_FEE
  const isReferral = row.kind === A_REFERRAL
  const untouched = !moved.eur && !moved.rsd
  const inDinars = (untouched || moved.rsd) && !isFee
  const inEuro = untouched || moved.eur
  const owing = (inDinars ? row.inDinars.owing : 0) + (inEuro ? row.inEuro.owing : 0)
  /* Nobody at all, and not only nobody in the currency that moves. */
  const nobody = row.inSaleNow && !isFee && row.inDinars.owing + row.inEuro.owing === 0
  const covered = (inDinars ? row.inDinars.nothingToTransfer : 0) + (inEuro ? row.inEuro.nothingToTransfer : 0)
  /* The charge is added to a transfer and never to a balance, so raising it asks nothing of whom the balance covers. */
  const rises =
    !isFee && ((moved.eur && Number(words.eur) > row.eur) || (moved.rsd && row.rsd !== null && Number(words.rsd) > row.rsd))
  const title = row.inSaleNow
    ? isFee || row.from === null
      ? t('priceWindow.does')
      : t('priceWindow.doesToday', { day: formatShortDate(day, locale) })
    : t(isReferral ? 'priceWindow.does' : 'priceWindow.notToday')

  return (
    <div
      id={ACCOUNT}
      tabIndex={-1}
      role="group"
      aria-labelledby="price-account-title"
      className={row.inSaleNow && !onlyTheName ? 'price-window__notice' : 'price-window__account'}
    >
      <h3 id="price-account-title" className="price-window__title">
        {title}
      </h3>
      {counted.status === 'error' && <p>{t('priceWindow.notCounted')}</p>}
      <Resource state={counted} inline label={t('priceWindow.whom')}>
        {() =>
          onlyTheName ? (
            <>
              <p>{t('priceWindow.onlyTheName')}</p>
              {!isFee && !isReferral && <p>{t('priceWindow.table')}</p>}
            </>
          ) : isReferral ? (
            <>
              {row.alsoMovesSeason !== null && <p>{t('priceWindow.referralNow', { season: row.alsoMovesSeason })}</p>}
              {row.lockMovesOn !== null && (
                <p>{t('priceWindow.referralLocks', { day: formatShortDate(row.lockMovesOn, locale) })}</p>
              )}
              <p>{t('priceWindow.keptRewards', { count: row.recorded })}</p>
            </>
          ) : (
            <>
              {row.startsOn !== null && row.startsForSeason !== null && (
                <p>
                  {t('priceWindow.startsOn', { day: formatShortDate(row.startsOn, locale), season: row.startsForSeason })}
                </p>
              )}
              {inDinars && row.inDinars.owing > 0 && <p>{t('priceWindow.owingDinars', { count: row.inDinars.owing })}</p>}
              {inDinars && row.inDinars.codePrepared > 0 && (
                <p>{t('priceWindow.prepared', { count: row.inDinars.codePrepared })}</p>
              )}
              {inEuro && row.inEuro.owing > 0 && (
                <p>{t(isFee ? 'priceWindow.owingFee' : 'priceWindow.owingEuro', { count: row.inEuro.owing })}</p>
              )}
              {owing === 0 && <p>{t(nobody ? 'priceWindow.nobodyOwes' : 'priceWindow.nobodyToday')}</p>}
              {covered > 0 && (
                <p>
                  {t('priceWindow.covered', { count: covered })}
                  {rises && ` ${t('priceWindow.coveredRises')}`}
                </p>
              )}
              {isFee ? (
                <p>
                  {t('priceWindow.feeInTheRulebook')}{' '}
                  <Link to={`/${locale}/${PAGES.path}`} target="_blank" rel="noopener noreferrer">
                    {t('priceWindow.toThePages')}
                  </Link>
                </p>
              ) : (
                <p>
                  {t('priceWindow.table')}
                  {row.inSaleNow && inDinars && ` ${t('priceWindow.dinarsAreFixed')}`}
                </p>
              )}
              <p className="price-window__quiet">
                {t(isFee ? 'priceWindow.keptFees' : 'priceWindow.keptPayments', { count: row.recorded })}
              </p>
            </>
          )
        }
      </Resource>
    </div>
  )
}
