import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Prompt } from '../../components/Prompt'
import { FIRST_SEASON } from '../../data/season'
import { limitOf } from '../../forms/records'
import type { FormDef } from '../../forms/types'
import type { DeactivationReason, MembershipBasis, MembershipDue, RosterChange, RosterPaid, RosterRow, RosterTask } from '../../data/types'
import { formatNumericDate, money } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import {
  MEMBERSHIPS,
  sending,
  typedIn,
  WHEN_ACTIVATING,
  WHEN_BOOKING_A_PAYMENT,
  type Question,
  type Sending,
} from './activation'
import {
  actsOn,
  asksAboutThePayment,
  basisWordOf,
  cancelling,
  granting,
  membershipOnTheRow,
  offeredFor,
  reactivating,
  readThePaymentOfTheSeason,
  reasonsFor,
  TO_THE_EXEMPTION,
  WHEN_CANCELLING,
  WHEN_CHANGING_TO_THE_EXEMPTION,
  WHEN_GRANTING_AN_EXEMPTION,
  type PaymentOfTheSeason,
} from './memberMembership'
import { Asking } from './Payments'
import { PendingQueue } from './PendingQueue'
import { QUEUE } from './queues'
import { heldIn, seasonsOffered, standingIn } from './rosterList'
import './Activation.css'

/**
 * THE WINDOWS OF THE SCREEN „TAKMIČARI”, PHASES 1 AND 2: every action a row offers, through the routes the old
 * screens already call and the rules they already keep (the plan of phases the owner approved, 19.12.2026:
 * „postojeće radnje iz novih prozora preko postojećih ruta”). Nothing here decides anything about money or
 * a membership that `activation.ts` and `memberMembership.ts` do not already decide.
 */

/** A refusal and the words it is said in, which are those of the request that met it. */
type Refused = { answer: Exclude<Answer, { got: 'done' }>; refusals: Record<string, string> }

/**
 * ONE REQUEST AT A TIME FROM A WINDOW, and the shape is the rows' own (`MemberRow.send`, `Payments.Row`): a
 * ref set before the request goes out and read before another is sent, so a second press while the first
 * is in the air sends nothing, and the window is told a request is out so it cannot be put away.
 */
function useOneAtATime(): {
  working: boolean
  refused: Refused | null
  send: (request: () => Promise<Answer>, refusals: Record<string, string>, done: (body: unknown) => void) => void
} {
  const outstanding = useRef(false)
  const [working, setWorking] = useState(false)
  const [refused, setRefused] = useState<Refused | null>(null)

  function send(request: () => Promise<Answer>, refusals: Record<string, string>, done: (body: unknown) => void) {
    if (outstanding.current) {
      return
    }

    outstanding.current = true
    setWorking(true)

    void request()
      .then((answer) => {
        if (answer.got === 'done') {
          setRefused(null)
          done(answer.body)

          return
        }

        setRefused({ answer, refusals })
      })
      .finally(() => {
        outstanding.current = false
        setWorking(false)
      })
  }

  return { working, refused, send }
}

function Said({ refused }: { refused: Refused | null }) {
  return (
    <div className="activate__said" role="status">
      {refused === null ? null : <ServerSaid answer={refused.answer} refusals={refused.refusals} />}
    </div>
  )
}

/**
 * „AKTIVIRANJE ČLANSTVA” FOR THE SEASON ON SALE: the amount, the balance and the grid of the six cases of
 * the screen Uplate (`activation.ts#sending`), over `POST /api/payments` and `POST /api/memberships`. Opened
 * from a line of a bank statement („2027 · Potvrdi uplatu”), the amount that arrived is written in and the
 * booking names the line, as „Potvrdi” on the screen Uplate does (owner, 25.10.2026).
 */
export function RosterActivation({
  due,
  season,
  line,
  onDone,
  onClose,
}: {
  due: MembershipDue
  season: number
  line: RosterTask | undefined
  onDone: () => void
  onClose: () => void
}) {
  const { locale, t } = useI18n()
  const [typed, setTyped] = useState(() => (line?.amount === undefined ? '' : String(Math.floor(line.amount))))
  const [including, setIncluding] = useState(true)
  const [asking, setAsking] = useState<Question | null>(null)
  const { working, refused, send } = useOneAtATime()
  const fieldId = useId()
  const whose = `${due.firstName} ${due.lastName}`
  const currency = due.currency
  const inHisCurrency = (amount: number): string => `${money(amount, locale)} ${currency}`
  const read = typedIn(typed)
  const press = sending(due, read, including, line?.line ?? null)
  const workingSays = working ? t('results.sending') : undefined

  function activate(what: Sending) {
    send(
      () => askTheServer(what.to, what.body),
      what.to === MEMBERSHIPS ? WHEN_ACTIVATING : WHEN_BOOKING_A_PAYMENT,
      () => onDone(),
    )
  }

  if (asking !== null) {
    return (
      <Asking
        one={due}
        season={season}
        what={asking}
        inHisCurrency={inHisCurrency}
        onChoose={activate}
        onDecline={() => setAsking(null)}
        working={working}
      />
    )
  }

  return (
    <Prompt
      title={t('rosterScreen.activateTitle', { season })}
      choices={[
        {
          label: t('verification.activate'),
          onChoose: () => {
            if (press.press === 'sends') {
              activate(press.sending)
            } else if (press.press !== 'nothing') {
              setAsking(press)
            }
          },
        },
      ]}
      decline={t('admin.form.keep')}
      onDecline={onClose}
      working={workingSays}
    >
      <p>{t('verification.askExemptionWhose', { whose, season })}</p>
      <p>{t('verification.askGroundExpected', { amount: inHisCurrency(due.expected) })}</p>
      <div className="rankings__field">
        <label htmlFor={fieldId}>{t('verification.paidIn', { currency })}</label>
        <span className="activate__amount">
          <input
            id={fieldId}
            className="activate__field"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={typed}
            aria-invalid={read.got === 'refused' ? true : undefined}
            onChange={(event) => setTyped(event.target.value)}
          />
          <span className="activate__mark" aria-hidden="true">
            {currency}
          </span>
        </span>
      </div>
      {read.got === 'refused' ? <p className="activate__wrong">{t('verification.amountNotRead')}</p> : null}
      <label className="activate__balance">
        <input
          type="checkbox"
          checked={including}
          onChange={(event) => setIncluding(event.target.checked)}
        />
        <span>{t('verification.includeBalance', { amount: inHisCurrency(due.balance) })}</span>
      </label>
      <Said refused={refused} />
    </Prompt>
  )
}

/** A question with one way of saying yes, sent through one guard. */
function YesOrNo({
  title,
  children,
  request,
  refusals,
  onDone,
  onClose,
}: {
  title: string
  children: ReactNode
  request: () => Promise<Answer>
  refusals: Record<string, string>
  onDone: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const { working, refused, send } = useOneAtATime()

  return (
    <Prompt
      title={title}
      choices={[{ label: t('admin.yes'), onChoose: () => send(request, refusals, onDone) }]}
      decline={t('admin.no')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      {children}
      <Said refused={refused} />
    </Prompt>
  )
}

/**
 * How long a note of a deactivation may be, `MemberMembershipApi.A_NOTE_AT_MOST` on the server. Its own definition,
 * the shape of `WriteToMember.tsx`: one box in a window is not a form, and a number typed into the markup is a number
 * nothing holds (`forms/definitions.test.ts`).
 */
const A_NOTE: FormDef = {
  id: 'deaktiviranje-clanstva',
  titleKey: 'rosterScreen.deactivateTitle',
  submitKey: 'rosterScreen.deactivate',
  fields: [{ name: 'note', type: 'textarea', labelKey: 'rosterScreen.note', required: false, maxLength: 500 }],
}

/**
 * „DEAKTIVIRANJE ČLANSTVA”, WITH ITS FOUR REASONS (owner, 19.12.2026): „Stornirana uplata i Greška u evidenciji
 * poništavaju uplatu (zapis ostaje, označen); Odustajanje: članstvo prestaje, uplata ostaje zabeležena, bez
 * povraćaja; Drugi razlog: obavezno obrazloženje. Uz svaki napomena po želji.” Each reason with the words the draft
 * v3 gives it, and only the reasons the basis takes (`reasonsFor`). The money is the server's: this window sends the
 * reason and the note, nothing else.
 *
 * <p>„Drugi razlog” of a payment asks one more thing, whether the payment is undone: „Uz „Drugi razlog”
 * administrator pri deaktiviranju bira i da li se uplata poništava” (owner, 19.12.2026). Nothing is chosen ahead
 * there either. A season on a balance offers its two reasons (`reasonsFor`), each saying the balance comes back,
 * in the owner's words of that evening („i oba vraćaju balans”).
 *
 * <p>One window for both screens: the screen „Takmičari” titles it „Deaktiviranje članstva, {season}”, and the old
 * screen „Članovi” keeps its own question as the title, so the old screen gets the same shared logic of the storno
 * and not a copy of it (owner, 19.12.2026, „Tranzicija: ... stari ekrani je odmah koriste”). Its question keeps its
 * answers too, „Da” and „Ne” (the words of 18.10.2026, PDL 23.11.2026 „„Storniraj” ... prvo pita „Sigurno?””),
 * because a question is answered yes or no and the title of the new screen is not a question. No reason is chosen
 * ahead: a press without one asks for one and sends nothing, so a slip of the finger cannot reverse money.
 */
export function RosterDeactivate({
  memberNumber,
  whose,
  season,
  basis,
  title,
  sending,
  onDone,
  onClose,
}: {
  memberNumber: string
  whose: string
  season: number
  basis: MembershipBasis
  title?: string
  /**
   * The guard of the old screen „Članovi” (`MemberRow.send`), which closes the sheet on the answer and says a
   * refusal beside the row, as that screen always did; without it the window keeps its own guard and says a
   * refusal inside itself, as every window of the screen „Takmičari” does.
   */
  sending?: {
    send: (request: () => Promise<Answer>, refusals: Record<string, string>, done: () => void) => void
    working: string | undefined
  }
  onDone: () => void
  onClose: () => void
}) {
  const { locale, t } = useI18n()
  const [reason, setReason] = useState<DeactivationReason | null>(null)
  const [undoes, setUndoes] = useState<boolean | null>(null)
  const [note, setNote] = useState('')
  const [unchosen, setUnchosen] = useState(false)
  const [undoUnchosen, setUndoUnchosen] = useState(false)
  const own = useOneAtATime()
  const send = sending?.send ?? own.send
  const working = sending === undefined ? (own.working ? t('results.sending') : undefined) : sending.working
  const refused = sending === undefined ? own.refused : null
  const legend = useId()
  const undoLegend = useId()
  const noteId = useId()
  const asking = reason !== null && asksAboutThePayment(basis, reason)
  const [split, setSplit] = useState<PaymentOfTheSeason | null>(null)

  /* THE PAYMENT OF THE SEASON, SPLIT, read once the window opens over a season on a payment: „Prozor pre potvrde
     pokazuje oba iznosa” (owner, 20.12.2026). Nothing is read for an exemption or a balance, which hold no payment. */
  useEffect(() => {
    if (basis === 'payment') {
      void readThePaymentOfTheSeason(memberNumber, season).then(setSplit)
    }
  }, [basis, memberNumber, season])

  /* „STORNO PLAĆENE ČLANARINE STORNIRA SAMO IZNOS KNJIŽEN KAO ČLANARINA; VIŠAK KNJIŽEN U BALANS OSTAJE” (owner,
     20.12.2026), said with both amounts once „Stornirana uplata” is chosen and the payment credited a surplus, and
     once „Drugi razlog” undoes the payment: „„Drugi razlog” uz „Da, poništava se”: višak ostaje, kao kod „Stornirane
     uplate”” (owner, the same day). Not beside „Greška u evidenciji”, which takes the surplus back. */
  const leavesTheCredit = reason === 'paymentReversed' || (asking && undoes === true)
  const theCreditStays = leavesTheCredit && split !== null && split.credit > 0 ? split : null

  /* WHAT EACH REASON DOES, beside it. „Greška u evidenciji” says what it does with the real amounts and not „isto kao
     storno”: „Uplata i članstvo za 2027. se poništavaju, kao da ih nije bilo. Kredit od 1.200 RSD se skida sa
     balansa.” (owner, 20.12.2026), „rečenica o kreditu samo kad ga ima”. An exemption has no payment to undo, so it
     is said of the membership alone. */
  const says = (one: DeactivationReason): string => {
    if (basis === 'balance') {
      return t(`rosterScreen.reasonSaysBalance.${one}`)
    }

    if (one !== 'recordingError') {
      return t(`rosterScreen.reasonSays.${one}`)
    }

    const undone = t(
      basis === 'payment' ? 'rosterScreen.recordingErrorSays.payment' : 'rosterScreen.recordingErrorSays.feeExempt',
      { season },
    )

    return split !== null && split.credit > 0 ? `${undone} ${creditSays(split)}` : undone
  }

  /* THE CREDIT AND WHAT REALLY COMES OFF THE BALANCE, which is never more than the balance holds (19.10.2026): „Kredit
     od 1.200 RSD se poništava; sa balansa se skida 700 RSD, koliko je od njega ostalo.” When all of it is spent:
     „Kredit od 1.200 RSD je već potrošen, pa se sa balansa ništa ne skida.” When none of it is: „Kredit od 1.200 RSD
     se skida sa balansa.” (owner, 20.12.2026). The amount taken is the server's, from the function that takes it. */
  const creditSays = (one: PaymentOfTheSeason): string => {
    if (one.takenBack === 0) {
      return t('rosterScreen.creditAlreadySpent', { credit: `${money(one.credit, locale)} ${one.currency}` })
    }

    return one.takenBack === one.credit
      ? t('rosterScreen.creditTakenBack', { credit: `${money(one.credit, locale)} ${one.currency}` })
      : t('rosterScreen.creditCancelledPartly', {
          credit: `${money(one.credit, locale)} ${one.currency}`,
          takenBack: `${money(one.takenBack, locale)} ${one.takenBackCurrency}`,
        })
  }

  return (
    <Prompt
      title={title ?? t('rosterScreen.deactivateTitle', { season })}
      choices={[
        {
          label: title === undefined ? t('rosterScreen.deactivate') : t('admin.yes'),
          onChoose: () => {
            if (reason === null) {
              setUnchosen(true)

              return
            }

            if (asking && undoes === null) {
              setUndoUnchosen(true)

              return
            }

            send(
              () =>
                askTheServer(
                  membershipOnTheRow(memberNumber),
                  cancelling(basis, season, reason, note, undoes ?? undefined),
                  'DELETE',
                ),
              WHEN_CANCELLING,
              onDone,
            )
          },
        },
      ]}
      decline={title === undefined ? t('admin.form.keep') : t('admin.no')}
      onDecline={onClose}
      working={working}
    >
      <p>{t('verification.askExemptionWhose', { whose, season })}</p>
      <fieldset className="roster__reasons" aria-labelledby={legend}>
        <legend id={legend}>{t('rosterScreen.reasonLegend')}</legend>
        {reasonsFor(basis).map((one) => (
          <label key={one} className="roster__reason">
            <input
              type="radio"
              name={legend}
              value={one}
              checked={reason === one}
              onChange={() => {
                setReason(one)
                setUnchosen(false)
              }}
            />
            <span>{t(`rosterScreen.reason.${one}`)}</span>
            <span className="roster__reason-says">
              {says(one)}
            </span>
          </label>
        ))}
      </fieldset>
      {theCreditStays !== null && (
        <p>
          {t('rosterScreen.creditStays', {
            season,
            received: `${money(theCreditStays.received, locale)} ${theCreditStays.currency}`,
            asMembership: `${money(theCreditStays.asMembership, locale)} ${theCreditStays.currency}`,
            credit: `${money(theCreditStays.credit, locale)} ${theCreditStays.currency}`,
          })}
        </p>
      )}
      {unchosen && <p className="activate__wrong">{t('rosterScreen.chooseReason')}</p>}
      {asking && (
        <fieldset className="roster__reasons" aria-labelledby={undoLegend}>
          <legend id={undoLegend}>{t('rosterScreen.undoLegend')}</legend>
          {([true, false] as const).map((one) => (
            <label key={String(one)} className="roster__reason">
              <input
                type="radio"
                name={undoLegend}
                value={String(one)}
                checked={undoes === one}
                onChange={() => {
                  setUndoes(one)
                  setUndoUnchosen(false)
                }}
              />
              <span>{t(one ? 'rosterScreen.undo.yes' : 'rosterScreen.undo.no')}</span>
            </label>
          ))}
        </fieldset>
      )}
      {asking && undoUnchosen && <p className="activate__wrong">{t('rosterScreen.chooseUndo')}</p>}
      <div className="rankings__field">
        <label htmlFor={noteId}>{t(reason === 'other' ? 'rosterScreen.explanation' : 'rosterScreen.note')}</label>
        <textarea
          id={noteId}
          className="roster__note"
          rows={2}
          maxLength={limitOf(A_NOTE, 'note')}
          value={note}
          required={reason === 'other'}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
      <Said refused={refused} />
    </Prompt>
  )
}

/**
 * „PONOVNO AKTIVIRANJE POSLE ODUSTAJANJA KORISTI POSTOJEĆU UPLATU ISTE SEZONE KAO OSNOV, BEZ NOVE FINANSIJSKE
 * TRANSAKCIJE” (owner, 19.12.2026): the window says which payment, and sends the season and nothing of money.
 */
export function RosterReactivate({
  row,
  season,
  standing,
  onDone,
  onClose,
}: {
  row: RosterRow & { memberNumber: string }
  season: number
  standing: RosterPaid
  onDone: () => void
  onClose: () => void
}) {
  const { locale, t } = useI18n()
  const { working, refused, send } = useOneAtATime()

  return (
    <Prompt
      title={t('rosterScreen.activateTitle', { season })}
      choices={[
        {
          label: t('verification.activate'),
          onChoose: () =>
            send(
              () => askTheServer(membershipOnTheRow(row.memberNumber), reactivating(season), 'POST'),
              WHEN_GRANTING_AN_EXEMPTION,
              onDone,
            ),
        },
      ]}
      decline={t('admin.form.keep')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p>{t('verification.askExemptionWhose', { whose: `${row.firstName} ${row.lastName}`, season })}</p>
      <p>
        {t('rosterScreen.reactivateSays', {
          amount: `${money(standing.amount, locale)} ${standing.currency}`,
          day: formatNumericDate(standing.recordedOn),
        })}
      </p>
      <Said refused={refused} />
    </Prompt>
  )
}

/**
 * THE WINDOW OF MODERATION OVER THE TABLE (owner, 19.12.2026: „Odobri biografiju” and „Odobri fotografiju” open a
 * window „sa današnjim radnjama moderacije (ispravka teksta i kruga, zaključavanje, prečice)”). It is the queue of the
 * profiles itself (`PendingQueue`, the precedent the brief names), with the cards of this member alone: the
 * correction of the text, the circle of the picture, the reason of a refusal, the lock while another moderator looks
 * and the keys are all that queue's, so the old screen „Trkački profil” and this window are one code.
 */
export function RosterModeration({
  row,
  onClose,
}: {
  row: RosterRow & { memberNumber: string }
  onClose: () => void
}) {
  const { t } = useI18n()

  return (
    <Prompt
      title={t('rosterScreen.moderationTitle', { name: `${row.firstName} ${row.lastName}` })}
      choices={[]}
      decline={t('rosterScreen.close')}
      onDecline={onClose}
    >
      <PendingQueue queue={QUEUE.profiles} only={row.memberNumber} />
    </Prompt>
  )
}

/** The words of one act on a season, as „Sve sezone” lists it. */
function changeSaid(change: RosterChange, gender: RosterRow['gender'], t: ReturnType<typeof useI18n>['t']): string {
  const day = formatNumericDate(change.decidedOn)

  switch (change.action) {
    case 'cancelled':
      return t('rosterScreen.historyCancelled', {
        day,
        reason: change.reason === undefined ? t('rosterScreen.historyNoReason') : t(`rosterScreen.reason.${change.reason}`),
        who: change.decidedBy,
      })
    case 'basisChanged':
      return t('rosterScreen.historyBasisChanged', {
        day,
        before: t(basisWordOf(change.basisBefore, gender)),
        after: t(basisWordOf(change.basisAfter, gender)),
        who: change.decidedBy,
      })
    case 'reactivated':
      return t('rosterScreen.historyReactivated', { day, who: change.decidedBy })
  }
}

/** An exemption granted for a season before the one on sale, as the list of seasons of „Članovi” grants it. */
export function RosterGrant({
  row,
  season,
  onDone,
  onClose,
}: {
  row: RosterRow & { memberNumber: string }
  season: number
  onDone: () => void
  onClose: () => void
}) {
  const { t } = useI18n()

  return (
    <YesOrNo
      title={t('admin.askGrantExemption', { season })}
      request={() => askTheServer(membershipOnTheRow(row.memberNumber), granting(season), 'POST')}
      refusals={WHEN_GRANTING_AN_EXEMPTION}
      onDone={onDone}
      onClose={onClose}
    >
      <p>{t('verification.askExemptionWhose', { whose: `${row.firstName} ${row.lastName}`, season })}</p>
    </YesOrNo>
  )
}

/** The change of the basis of the season on sale from a payment to an exemption, as „Članovi” offers it. */
export function RosterToTheExemption({
  row,
  season,
  onDone,
  onClose,
}: {
  row: RosterRow & { memberNumber: string }
  season: number
  onDone: () => void
  onClose: () => void
}) {
  const { t } = useI18n()

  return (
    <YesOrNo
      title={t('admin.askChangeToExemption', { season })}
      request={() => askTheServer(membershipOnTheRow(row.memberNumber), TO_THE_EXEMPTION, 'PUT')}
      refusals={WHEN_CHANGING_TO_THE_EXEMPTION}
      onDone={onDone}
      onClose={onClose}
    >
      <p>{t('verification.askExemptionWhose', { whose: `${row.firstName} ${row.lastName}`, season })}</p>
    </YesOrNo>
  )
}

/**
 * „SVE SEZONE” (owner, 19.12.2026: „cela istorija se vidi u „Sve sezone””, and „Sve sezone pokazuje članstva od
 * 2027. nadalje”): each season from 2027 to the season on sale with its box, „bez prava rangiranja” beside it where
 * it applies, „Promeni u oslobođenje” on the season on sale, and under it every payment of the season, the cancelled
 * ones marked („zapis ostaje”), and every act on it with who, when, the reason and the note. A frozen season's box is
 * switched off where the freeze cannot be read (owner, 24.11.2026). Ticking a season left on a payment that stands
 * activates it again on that payment, and clearing a held one opens the four reasons.
 */
export function RosterSeasons({
  row,
  seasonOnSale,
  frozen,
  onAsk,
  onClose,
}: {
  row: RosterRow & { memberNumber: string }
  seasonOnSale: number
  frozen: readonly number[] | null
  onAsk: (
    ask:
      | { act: 'cancel'; season: number; basis: MembershipBasis }
      | { act: 'grant' | 'toTheExemption'; season: number }
      | { act: 'reactivate'; season: number; standing: RosterPaid },
  ) => void
  onClose: () => void
}) {
  const { locale, t } = useI18n()
  const onSale = heldIn(row, seasonOnSale)

  return (
    <Prompt title={t('rosterScreen.seasonsTitle', { name: `${row.firstName} ${row.lastName}` })} choices={[]} decline={t('rosterScreen.close')} onDecline={onClose}>
      <ul className="members-seasons__list">
        {seasonsOffered(FIRST_SEASON, seasonOnSale).map((season) => {
          const held = heldIn(row, season)
          const standing = standingIn(row, season)
          const paid = (row.payments ?? []).filter((one) => one.season === season)
          const acts = (row.changes ?? []).filter((one) => one.season === season)

          return (
            <li key={season}>
              <label className="members-seasons__season">
                <input
                  type="checkbox"
                  checked={held !== undefined}
                  disabled={frozen === null ? season !== seasonOnSale : !actsOn(seasonOnSale, season, frozen)}
                  onChange={() =>
                    onAsk(
                      held !== undefined
                        ? { act: 'cancel', season, basis: held.basis }
                        : standing !== undefined
                          ? { act: 'reactivate', season, standing }
                          : { act: 'grant', season },
                    )
                  }
                />
                {season}
              </label>
              {held !== undefined && !held.ranked && (
                <span className="members-seasons__unranked"> · {t('admin.withoutTheRightToRank')}</span>
              )}
              {season === seasonOnSale && offeredFor(onSale?.basis).toTheExemption && (
                <button type="button" className="entity-open" onClick={() => onAsk({ act: 'toTheExemption', season })}>
                  {t('admin.changeToExemption')}
                </button>
              )}
              <ul className="roster__history">
                {paid.map((one, at) => (
                  <li key={`p${String(at)}`}>
                    {t(one.cancelled ? 'rosterScreen.historyPaidCancelled' : 'rosterScreen.historyPaid', {
                      amount: `${money(one.amount, locale)} ${one.currency}`,
                      day: formatNumericDate(one.recordedOn),
                      who: one.recordedBy,
                    })}
                  </li>
                ))}
                {acts.map((one, at) => (
                  <li key={`c${String(at)}`}>
                    {changeSaid(one, row.gender, t)}
                    {one.action !== 'cancelled' || one.note === undefined ? null : (
                      <span className="roster__history-note"> · {t('rosterScreen.historyNote', { note: one.note })}</span>
                    )}
                  </li>
                ))}
                {paid.length === 0 && acts.length === 0 && held === undefined && (
                  <li className="roster__history-none">{t('rosterScreen.historyNone')}</li>
                )}
              </ul>
            </li>
          )
        })}
      </ul>
      {frozen === null && <p className="members-seasons__unreadable">{t('admin.pastSeasonsCannotBeChanged')}</p>}
    </Prompt>
  )
}

/** „Obriši prijavu”, with the sheet the screen Uplate asks it in, over the same route. */
export function RosterDeleteRegistration({
  row,
  onDone,
  onClose,
}: {
  row: RosterRow
  onDone: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const { working, refused, send } = useOneAtATime()

  return (
    <Prompt
      title={t('admin.registrationDeleteAsk')}
      choices={[
        {
          label: t('admin.form.delete'),
          onChoose: () =>
            send(() => askTheServer(`/api/members/unnumbered/${row.competitorId}`, {}, 'DELETE'), {}, onDone),
        },
      ]}
      decline={t('admin.form.keep')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p>
        {row.firstName} {row.lastName}
      </p>
      <p>{t('admin.registrationDeleteFinal')}</p>
      <Said refused={refused} />
    </Prompt>
  )
}
