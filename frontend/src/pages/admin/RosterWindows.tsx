import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Prompt } from '../../components/Prompt'
import { Unreadable } from '../../components/Unreadable'
import { takingThePlaces } from '../../data/places'
import { FIRST_SEASON } from '../../data/season'
import { limitOf } from '../../forms/records'
import type { FormDef } from '../../forms/types'
import type {
  DeactivationReason,
  MembershipBasis,
  MembershipDue,
  RosterChange,
  RosterLetterKind,
  RosterPaid,
  RosterRow,
  RosterTask,
} from '../../data/types'
import { clearResourceCache } from '../../data/client'
import { formatMoment, formatNumericDate, money } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import {
  MEMBERSHIPS,
  sending,
  typedIn,
  whoseOf,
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
  overTheExemption,
  reactivating,
  readThePaymentOfTheSeason,
  reasonsFor,
  recording,
  TO_THE_EXEMPTION,
  WHEN_CANCELLING,
  WHEN_CHANGING_TO_THE_EXEMPTION,
  WHEN_GRANTING_AN_EXEMPTION,
  WHEN_PAYING_OVER_THE_EXEMPTION,
  type PaymentOfTheSeason,
  type Press,
} from './memberMembership'
import { addressIn, invitationOnTheRow, WHEN_SENDING_AN_INVITATION } from './memberInvitation'
import { DELETE_THE_ACCOUNT, WHEN_DELETING_A_MEMBER } from './memberWrites'
import { WHAT_THE_NUMBER_SAYS_OF_A_LETTER, WHEN_SENDING_A_LETTER } from './rosterLetter'
import { Asking } from './Asking'
import { PendingQueue } from './PendingQueue'
import { QUEUE } from './queues'
import { shiftDate } from '../../forms/dateField'
import { daysBetween, dueOf, heldIn, seasonsOffered, standingIn, type PairedPayment } from './rosterList'
import {
  CONFIRM_RELIABLE,
  groupOf,
  outcomesIn,
  setAsideAt,
  STATEMENTS,
  statementToSend,
  takenIn,
  toTheBalanceAt,
  unbindAt,
  whatWaits,
  lineToFocusAfter,
  originOf,
  WHEN_CONFIRMING_THE_GROUP,
  WHEN_CREDITING,
  WHEN_SETTING_A_LINE_ASIDE,
  WHEN_TAKING_A_STATEMENT,
  WHEN_UNBINDING,
  WHY_IT_WAITS,
  whomItIsAbout,
  type Candidate,
  type LineGroup,
  type StatementLine,
} from './statement'
import { useTheLettersOfAQueue } from './useTheLettersOfAQueue'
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
 * ONE REQUEST AT A TIME FROM A WINDOW, the guard `Registration.tsx` has: a
 * ref set before the request goes out and read before another is sent, so a second press while the first
 * is in the air sends nothing, and the window is told a request is out so it cannot be put away.
 */
export function useOneAtATime(): {
  working: boolean
  refused: Refused | null
  send: (
    request: () => Promise<Answer>,
    refusals: Record<string, string>,
    done: (body: unknown) => void,
    /** What a 404 does where the thing asked about is gone already, and says nothing; a refusal elsewhere. */
    goneAlready?: () => void,
  ) => void
} {
  const outstanding = useRef(false)
  const [working, setWorking] = useState(false)
  const [refused, setRefused] = useState<Refused | null>(null)

  function send(
    request: () => Promise<Answer>,
    refusals: Record<string, string>,
    done: (body: unknown) => void,
    goneAlready?: () => void,
  ) {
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

        if (goneAlready !== undefined && answer.got === 'wrong' && answer.status === 404) {
          goneAlready()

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

export function Said({ refused }: { refused: Refused | null }) {
  return (
    <div className="activate__said" role="status">
      {refused === null ? null : <ServerSaid answer={refused.answer} refusals={refused.refusals} />}
    </div>
  )
}

/**
 * „AKTIVIRANJE ČLANSTVA” FOR THE SEASON ON SALE: the amount, the balance and the grid of the six cases of
 * the owner (`activation.ts#sending`), over `POST /api/payments` and `POST /api/memberships`. Opened
 * from a line of a bank statement („2027 · Potvrdi uplatu”), the amount that arrived is written in and the
 * booking names the line („Potvrdi”, owner, 25.10.2026).
 */
export function RosterActivation({
  due,
  season,
  line,
  onDone,
  onClose,
  onUnbound,
}: {
  due: MembershipDue
  season: number
  /** The line it books, as a task of his row or as the window of a statement read it (with the payer then). */
  line: (RosterTask & { payer?: string }) | undefined
  onDone: () => void
  onClose: () => void
  /**
   * „Odveži stavku” (owner, 20.12.2026): offered only where the line is paired with this man, which is a task of his
   * row; a line chosen for him through „Ispravi” in the window of a statement is not his to unbind from.
   */
  onUnbound?: () => void
}) {
  const { locale, t } = useI18n()
  const [typed, setTyped] = useState(() => (line?.amount === undefined ? '' : String(Math.floor(line.amount))))
  const [including, setIncluding] = useState(true)
  const [asking, setAsking] = useState<Question | null>(null)
  const { working, refused, send } = useOneAtATime()
  const fieldId = useId()
  const wrongId = useId()
  const whose = whoseOf(due)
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

  const lineToUnbind = line?.line
  const unbinding =
    onUnbound === undefined || lineToUnbind === undefined
      ? []
      : [
          {
            label: t('rosterScreen.unbind'),
            onChoose: () =>
              send(
                () => askTheServer(unbindAt(lineToUnbind), { competitorId: due.competitorId }),
                WHEN_UNBINDING,
                () => onUnbound(),
              ),
          },
        ]

  return (
    <Prompt
      title={t('rosterScreen.activateTitle', { season })}
      choices={[
        ...unbinding,
        {
          label: t('verification.activate'),
          onChoose: () => {
            if (press.press === 'sends') {
              activate(press.sending)
            } else if (press.press !== 'nothing') {
              setAsking(press)
            } else {
              /* The field is what is wrong, and standing on it reads out why (review of PR 966, N2). */
              document.getElementById(fieldId)?.focus()
            }
          },
        },
      ]}
      decline={t('admin.form.keep')}
      onDecline={onClose}
      working={workingSays}
    >
      <p>{t('verification.askExemptionWhose', { whose, season })}</p>
      {line?.line === undefined || line.amount === undefined ? null : (
        <p>
          {t('rosterScreen.lineInWindow', {
            dated: formatNumericDate(line.since),
            payer: line.payer ?? '',
            amount: `${money(line.amount, locale)} RSD`,
          })}
          {line.season === season ? null : ` ${t('rosterScreen.buysSeason', { season })}`}
        </p>
      )}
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
            aria-describedby={read.got === 'refused' ? wrongId : undefined}
            aria-invalid={read.got === 'refused' ? true : undefined}
            onChange={(event) => setTyped(event.target.value)}
          />
          <span className="activate__mark" aria-hidden="true">
            {currency}
          </span>
        </span>
      </div>
      {read.got === 'refused' ? (
        <p className="activate__wrong" id={wrongId}>
          {t('verification.amountNotRead')}
        </p>
      ) : null}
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
 * <p>No reason is chosen ahead: a press without one asks for one and sends nothing, so a slip of the finger cannot
 * reverse money.
 */
export function RosterDeactivate({
  memberNumber,
  whose,
  season,
  basis,
  onDone,
  onClose,
}: {
  memberNumber: string
  whose: string
  season: number
  basis: MembershipBasis
  onDone: () => void
  onClose: () => void
}) {
  const { locale, t } = useI18n()
  const [reason, setReason] = useState<DeactivationReason | null>(null)
  const [undoes, setUndoes] = useState<boolean | null>(null)
  const [note, setNote] = useState('')
  const [unchosen, setUnchosen] = useState(false)
  const [undoUnchosen, setUndoUnchosen] = useState(false)
  const { working, refused, send } = useOneAtATime()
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
     se skida sa balansa.” (owner, 20.12.2026). The amount taken is the server's, from the function that takes it, and
     whether it is all of the credit is asked of the credit in the same money. When all of it comes off in another money
     than it was paid in, both are said: „Kredit od 1.200 RSD (10,00 EUR) se skida sa balansa.” (owner, 26.12.2026). */
  const creditSays = (one: PaymentOfTheSeason): string => {
    if (one.takenBack === 0) {
      return t('rosterScreen.creditAlreadySpent', { credit: `${money(one.credit, locale)} ${one.currency}` })
    }

    /* Compared in the money he is billed in today: a member who changed country paid in the other one. */
    if (one.takenBack !== one.creditToday) {
      return t('rosterScreen.creditCancelledPartly', {
        credit: `${money(one.credit, locale)} ${one.currency}`,
        takenBack: `${money(one.takenBack, locale)} ${one.takenBackCurrency}`,
      })
    }

    /* The second amount only where the money differs, and it is the one the server writes down, never converted
       here. */
    const today =
      one.currency === one.takenBackCurrency ? '' : ` (${money(one.takenBack, locale)} ${one.takenBackCurrency})`

    return t('rosterScreen.creditTakenBack', { credit: `${money(one.credit, locale)} ${one.currency}${today}` })
  }

  return (
    <Prompt
      title={t('rosterScreen.deactivateTitle', { season })}
      choices={[
        {
          label: t('rosterScreen.deactivate'),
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
      decline={t('admin.form.keep')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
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
 * and the keys are all that queue's.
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
    <ModerationWindow
      title={t('rosterScreen.moderationTitle', { name: `${row.firstName} ${row.lastName}` })}
      only={row.memberNumber}
      onClose={onClose}
    />
  )
}

/**
 * The window itself, over the queue of the profiles. Its own component so that the cases of the cards draw the same
 * window the screen draws, over cards of more than one member (`test/theWindowOfModeration.tsx`): the screen always
 * names one (`only`), and a case that passes none sees every card that waits.
 */
export function ModerationWindow({
  title,
  only,
  onClose,
}: {
  title: string
  only?: string
  onClose: () => void
}) {
  const { t } = useI18n()
  const letters = useTheLettersOfAQueue()

  return (
    <Prompt title={title} choices={[]} decline={t('rosterScreen.close')} onDecline={onClose}>
      <div {...letters}>
        <PendingQueue queue={QUEUE.profiles} only={only} />
      </div>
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

/** An exemption granted for a season before the one on sale, off the list of seasons („da dodam ili oduzmem neku štikliranu unazad”, owner, 22.10.2026). */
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
      | { act: 'payOverTheExemption'; season: number; due: MembershipDue }
      | { act: 'reactivate'; season: number; standing: RosterPaid },
  ) => void
  onClose: () => void
}) {
  const { locale, t } = useI18n()
  const onSale = heldIn(row, seasonOnSale)
  /* His money for the season on sale, which the server answers to whoever may book it (`dueOf`). */
  const due = dueOf(row)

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
              {season === seasonOnSale && offeredFor(onSale?.basis).paymentOverTheExemption && due !== null && (
                <button
                  type="button"
                  className="entity-open"
                  onClick={() => onAsk({ act: 'payOverTheExemption', season, due })}
                >
                  {t('admin.recordPayment')}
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

/**
 * „UPIŠI UPLATU” OVER THE EXEMPTION OF THE SEASON ON SALE, over `PUT /api/members/{number}/membership` (owner,
 * 22.12.2026, „Dugme u prozor Članstvo”): the sheet the old screen „Članovi” opened, carried over. One field in his own
 * money, the rest off his balance, and „Prihvatam umanjen ukupan iznos?” before anything is sent when even the balance
 * cannot cover it; „Ne” there comes back to the field, as in the window of an activation.
 */
export function RosterPaymentOverTheExemption({
  row,
  due,
  season,
  onDone,
  onClose,
}: {
  row: RosterRow & { memberNumber: string }
  due: MembershipDue
  season: number
  onDone: () => void
  onClose: () => void
}) {
  const { locale, t } = useI18n()
  const [typed, setTyped] = useState('')
  const [asking, setAsking] = useState<Extract<Press, { press: 'asksAboutTheShortfall' }> | null>(null)
  /* A press with nothing in the field: an empty field and a nought are one state (PDL 19, point 5), and it is said. */
  const [pressedEmpty, setPressedEmpty] = useState(false)
  const { working, refused, send } = useOneAtATime()
  const fieldId = useId()
  const wrongId = useId()
  const whose = `${due.firstName} ${due.lastName}`
  const inHisCurrency = (amount: number): string => `${money(amount, locale)} ${due.currency}`
  const read = typedIn(typed)
  const wrong =
    read.got === 'refused'
      ? t('verification.amountNotRead')
      : read.got === 'nothing' && (typed.trim() !== '' || pressedEmpty)
        ? t('verification.activationRefused.theAmountIsNotMoney')
        : null
  const workingSays = working ? t('results.sending') : undefined

  function pay(body: Parameters<typeof overTheExemption>[0]) {
    send(
      () => askTheServer(membershipOnTheRow(row.memberNumber), overTheExemption(body), 'PUT'),
      WHEN_PAYING_OVER_THE_EXEMPTION,
      onDone,
    )
  }

  if (asking !== null) {
    return (
      <Prompt
        key="shortfall"
        title={t('verification.askShortfall')}
        choices={[{ label: t('admin.yes'), onChoose: () => pay(asking.body) }]}
        decline={t('admin.no')}
        onDecline={() => setAsking(null)}
        working={workingSays}
      >
        <p>{t('verification.askExemptionWhose', { whose, season })}</p>
        <p>{t('verification.askGroundExpected', { amount: inHisCurrency(due.expected) })}</p>
        <p>{t('verification.askShortfallShort', { amount: inHisCurrency(asking.short) })}</p>
        <Said refused={refused} />
      </Prompt>
    )
  }

  return (
    <Prompt
      key="amount"
      title={t('admin.recordPayment')}
      choices={[
        {
          label: t('admin.recordPayment'),
          onChoose: () => {
            const press = recording(due, read)

            if (press.press === 'sends') {
              pay(press.body)
            } else if (press.press === 'asksAboutTheShortfall') {
              setAsking(press)
            } else {
              setPressedEmpty(true)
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
      <p>{t('verification.askGroundBalance', { amount: inHisCurrency(due.balance) })}</p>
      <div className="rankings__field">
        <label htmlFor={fieldId}>{t('verification.paidIn', { currency: due.currency })}</label>
        <span className="activate__amount">
          <input
            id={fieldId}
            className="activate__field"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={typed}
            aria-describedby={wrong === null ? undefined : wrongId}
            aria-invalid={wrong === null ? undefined : true}
            onChange={(event) => {
              setTyped(event.target.value)
              setPressedEmpty(false)
            }}
          />
          <span className="activate__mark" aria-hidden="true">
            {due.currency}
          </span>
        </span>
      </div>
      {wrong === null ? null : (
        <p className="activate__wrong" id={wrongId}>
          {wrong}
        </p>
      )}
      <Said refused={refused} />
    </Prompt>
  )
}

/** „Obriši prijavu”, over `DELETE /api/members/unnumbered/{competitorId}`. */
export function RosterDeleteRegistration({
  row,
  onDone,
  onGoneAlready,
  onClose,
}: {
  row: RosterRow
  onDone: () => void
  /** Deleted already, or a member by now: „lista se osveži i dugme nestane bez rečenice” (owner, 24.11.2026). */
  onGoneAlready: () => void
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
            send(
              () => askTheServer(`/api/members/unnumbered/${row.competitorId}`, {}, 'DELETE'),
              {},
              onDone,
              onGoneAlready,
            ),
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

/** Days from the registration to the first reminder of the work list (`RosterApi.DAYS_BEFORE_A_REMINDER`, owner 19.12.2026). */
const DAYS_BEFORE_A_REMINDER = 7

/**
 * THE WINDOW BEFORE EVERY LETTER OF THE COLUMN AKCIJE (the plan of 20.12.2026, „Podsetnik za uplatu”: „Isti oblik, sa
 * vremenom poslednjeg slanja pre slanja, imaju „Nova potvrda maila” (uz starost prijave), „Reset lozinke” i „Pošalji
 * pozivnicu””; owner, 19.12.2026, „Vreme poslednjeg slanja stoji u prozoru pre slanja”).
 *
 * <p>It says whom, what goes, when that letter last went („nikad” where it never did), for a reminder when the man
 * comes back to the work list, and for a new link the age of the registration. „Pošalji” sends the key of the last
 * sending it showed, and the server refuses it if a newer one went since (owner, 21.12.2026, (e)); the button is
 * locked while the answer is out, and nothing says „poslato” before the server does.
 */
export function RosterLetterWindow({
  row,
  kind,
  seasonOnSale,
  today,
  onDone,
  onClose,
}: {
  row: RosterRow
  kind: RosterLetterKind
  seasonOnSale: number
  today: string
  onDone: (to: string | null) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const { working, refused, send } = useOneAtATime()
  const last = row.lastSent?.[kind]
  const whose = `${row.firstName} ${row.lastName}`
  const who = [
    whose,
    row.memberNumber ?? t('rosterScreen.withoutNumber'),
    row.registeredOn === undefined ? null : t('rosterScreen.registeredLine', { date: formatNumericDate(row.registeredOn) }),
  ]
    .filter((one) => one !== null)
    .join(' · ')
  const age =
    kind === 'confirmation' && row.registeredOn !== undefined
      ? t('rosterScreen.unconfirmedFor', { count: Math.max(daysBetween(row.registeredOn, today), 0) })
      : null

  /* WHEN THE WORK LIST TAKES HIM NEXT (owner, 21.12.2026, tačka k: „prvi podsetnik u radnoj listi dolazi 7 dana posle
     registracije ... a pismo posle potvrde adrese se ne računa za rok radne liste ... Sledeći podsetnici idu 14 dana
     posle prethodnog podsetnika”). The last sending the window shows is the letter after the address when the server
     says so, and then the next time is the seventh day of the registration, not fourteen days from that letter. */
  const afterTheLetter = last?.afterTheAddress === true && row.registeredOn !== undefined
  const firstDue = row.registeredOn === undefined ? '' : shiftDate(row.registeredOn, DAYS_BEFORE_A_REMINDER)
  const nextReminder = !afterTheLetter
    ? t('rosterScreen.nextReminder')
    : firstDue > today
      ? t('rosterScreen.nextReminderOn', { date: formatNumericDate(firstDue) })
      : t('rosterScreen.nextReminderDue')

  function sending(): Promise<Answer> {
    const lastSent = last === undefined ? null : last.id

    /* THE INVITATION HAS ITS OWN ROUTE (`MemberInvitationApi`), and it is told what this window showed. */
    return kind === 'invitation' && row.memberNumber !== undefined
      ? askTheServer(invitationOnTheRow(row.memberNumber), { seen: true, lastSent }, 'POST')
      : askTheServer(`/api/roster/${row.competitorId}/letter`, { kind, lastSent }, 'POST')
  }

  return (
    <Prompt
      title={t(`rosterScreen.letter.${kind}`)}
      choices={[
        {
          label: t('rosterScreen.send'),
          onChoose: () =>
            send(
              sending,
              kind === 'invitation' ? { ...WHEN_SENDING_AN_INVITATION, ...WHEN_SENDING_A_LETTER } : WHEN_SENDING_A_LETTER,
              (body) => onDone(addressIn(body)),
            ),
        },
      ]}
      decline={t('admin.form.keep')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p>{who}</p>
      <dl className="roster-letter">
        <dt>{t('rosterScreen.whatGoes')}</dt>
        <dd>{t(`rosterScreen.whatGoesOf.${kind}`, { season: seasonOnSale })}</dd>
        <dt>{t('rosterScreen.lastSent')}</dt>
        <dd>{last === undefined ? t('rosterScreen.never') : formatMoment(last.at)}</dd>
        {/* THE WORK LIST HOLDS ONLY A MAN WHO WAS NEVER A MEMBER (`RosterApi.tasks`), so for a man with a number, who is
            reminded from his row and from nowhere else (owner, 21.12.2026, tačka g), there is no „next time in the list”. */}
        {kind === 'reminder' && row.memberNumber === undefined && (
          <>
            <dt>{t('rosterScreen.nextInTheList')}</dt>
            <dd>{nextReminder}</dd>
          </>
        )}
        {age !== null && (
          <>
            <dt>{t('rosterScreen.columns.registered')}</dt>
            <dd>{age}</dd>
          </>
        )}
      </dl>
      {/* A RELAY THAT DID NOT TAKE THE LETTER IS A BARE 503 to the portal's reading, and it is said in the window's words. */}
      <div className="activate__said" role="status">
        {refused === null ? null : (
          <ServerSaid answer={refused.answer} refusals={refused.refusals} numbers={WHAT_THE_NUMBER_SAYS_OF_A_LETTER} />
        )}
      </div>
    </Prompt>
  )
}

/**
 * „OBRIŠI PROFIL” OF A MEMBER WITH A NUMBER, from the column Akcije and from the foot of his page: the route and the
 * refusals the deletion always had (the plan: „po postojećim pravilima brisanja i anonimizacije”), asked under
 * the icon's own name since phase 5c (owner, 21.12.2026, N7). The account goes with him, the one word the route accepts
 * (`DELETE_THE_ACCOUNT`), and every list the visit keeps that named him is read again.
 */
export function RosterDeleteProfile({
  row,
  onDone,
  onClose,
}: {
  row: RosterRow & { memberNumber: string }
  onDone: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const { working, refused, send } = useOneAtATime()

  return (
    <Prompt
      title={t('rosterScreen.deleteProfileAsk')}
      choices={[
        {
          label: t('admin.form.delete'),
          onChoose: () =>
            send(
              () => askTheServer(`/api/competitors/${row.memberNumber}?account=${DELETE_THE_ACCOUNT}`, {}, 'DELETE'),
              WHEN_DELETING_A_MEMBER,
              () => {
                /* EVERY RESOURCE A DELETED MEMBER STOOD IN, beside the list itself, which every act of a row drops. */
                for (const resource of ['competitors', 'teams', 'results', 'pairs', 'attendance', 'comments'] as const) {
                  clearResourceCache(resource)
                }

                onDone()
              },
            ),
        },
      ]}
      decline={t('admin.form.keep')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p>
        {row.firstName} {row.lastName}, {row.memberNumber}
      </p>
      {/* WHAT GOES, AND THAT IT CANNOT COME BACK, in one sentence (owner, 21.12.2026, N7: „prozor brisanja se zove „Obriši
          profil?” kao ikonica i jednom rečenicom kaže šta odlazi i da se ne može vratiti”). */}
      <p>{t('rosterScreen.deleteProfileSays')}</p>
      {/* AND WHAT IT DOES TO OTHERS, measured in `CompetitorWriteApi.takeAway` (owner, 21.12.2026, N11): the pair rows go and the
          other half of every pair is told (`partnersOf`, `THE_PAIR_IS_BROKEN`), a team he was the last of goes
          (`emptyTeams.goIfEmpty`), and the payments, memberships and book lines lose the pointer at him and stay (V79). */}
      <p>{t('rosterScreen.deleteProfileOthers')}</p>
      <Said refused={refused} />
    </Prompt>
  )
}

/** The order the four groups of a statement are drawn in, the order of the draft the owner approved. */
const GROUPS: readonly LineGroup[] = ['reliable', 'manual', 'notAFee', 'already']

/**
 * „IMPORT IZVODA”, THE WINDOW OF A STATEMENT (owner, 19.12.2026 and 20.12.2026; phase 3).
 *
 * <p>Nothing is booked by itself: a statement taken adds its lines, and the window shows every line that waits, of
 * this statement and of the earlier ones (an unbound line goes back here), in four groups read off the server's own
 * words (`groupOf`). Each line has „Potvrdi”, „Ispravi” and „Nije članarina”, and over them „Potvrdi sve pouzdane
 * (N)”, which sends the lines the window shows as reliable and no other. „Potvrdi” on a reliable line is the same
 * group of one; on any other it opens the window of the decision (`onDecide`), and a line naming nobody or several
 * has it greyed until „Ispravi” has chosen the man.
 *
 * <p>Whether anything changed is told on the way out (`onClose`), so the list of competitors is read again then and
 * not under the window.
 */
export function RosterStatement({
  rows,
  seasonOnSale,
  onDecide,
  onClose,
}: {
  rows: readonly RosterRow[]
  seasonOnSale: number
  onDecide: (line: StatementLine, competitorId: number) => void
  onClose: (changed: boolean) => void
}) {
  const { locale, t } = useI18n()
  const [lines, setLines] = useState<StatementLine[] | null>(null)
  /* The lines that wait could not be read, which is not the same as none waiting (review of PR 966, N3). */
  const [unread, setUnread] = useState(false)
  const [reading, setReading] = useState(false)
  const [said, setSaid] = useState('')
  const [correcting, setCorrecting] = useState<number | null>(null)
  const [term, setTerm] = useState('')
  const changed = useRef(false)
  const { working, refused, send } = useOneAtATime()
  const searchId = useId()
  /* THE LINES DRAWN BY THEIR ID, so the arrows and a line that leaves can give another one the focus. */
  const lineElements = useRef(new Map<number, HTMLLIElement>())
  /* The line of the window itself that stays whatever leaves, so the focus can stay inside and Escape works. */
  const status = useRef<HTMLParagraphElement>(null)
  /* Where the focus goes once the list is read again, or nothing: the line after the one that left, or before it. */
  const [handOn, setHandOn] = useState<{ to: number | null } | null>(null)
  /* The lines as drawn: none until the list arrives. */
  const shown = lines ?? []

  const lineFor = (id: number) => (line: HTMLLIElement | null): void => {
    if (line === null) {
      lineElements.current.delete(id)
    } else {
      lineElements.current.set(id, line)
    }
  }

  function read(then?: () => void) {
    setReading(true)
    void whatWaits().then((waiting) => {
      setReading(false)
      setUnread(waiting === null)
      setLines(waiting)
      then?.()
    })
  }

  useEffect(() => read(), [])

  useEffect(() => {
    if (handOn !== null) {
      const at = document.activeElement

      /* Only where the focus went with what left, which is the body by then. */
      if (at === document.body) {
        ;(lineElements.current.get(handOn.to ?? -1) ?? status.current)?.focus()
      } else if (at?.matches('button:disabled')) {
        /* The line stayed and its „Potvrdi”, still under the focus, is now greyed: the browser is about to drop the focus
           out of the window, where Escape no longer closes it (review of PR 966, K2-N1). It goes on the line. */
        at.closest('li')?.focus()
      }

      setHandOn(null)
    }
  }, [handOn])

  function settledHere(words: string, left: readonly number[]) {
    const to = lineToFocusAfter(shown.map((one) => one.id), left)

    changed.current = true
    setSaid(words)
    read(() => setHandOn({ to }))
  }

  /**
   * THE ARROWS BETWEEN THE LINES (owner, 04.12.2026, „Strelice na Uplatama”: only the lines of statements, and „Tab
   * ostaje kakav je”, so a line is no stop of Tab): heard from a line and its buttons, never from a box that takes
   * typing, which keeps the arrows. No end wraps, and no letter or Home or End is a key.
   */
  function onLineKey(pressed: KeyboardEvent<HTMLLIElement>, id: number) {
    const step = pressed.key === 'ArrowDown' ? 1 : pressed.key === 'ArrowUp' ? -1 : 0

    if (
      step === 0 ||
      pressed.altKey ||
      pressed.ctrlKey ||
      pressed.metaKey ||
      pressed.shiftKey ||
      pressed.target instanceof HTMLInputElement
    ) {
      return
    }

    const ids = shown.map((one) => one.id)

    pressed.preventDefault()
    lineElements.current.get(ids[ids.indexOf(id) + step] ?? -1)?.focus()
  }

  function take(file: File | undefined) {
    if (file === undefined) {
      return
    }

    send(() => askTheServer(STATEMENTS, statementToSend(file)), WHEN_TAKING_A_STATEMENT, (body) => {
      const taken = takenIn(body)

      setSaid(
        taken === null
          ? t('review.statement.notUnderstood')
          : t('review.statement.taken', {
              number: taken.number,
              dated: formatNumericDate(taken.dated),
              reliable: taken.lines.filter((one) => one.waitsBecause === 'reliable').length,
              waiting: taken.lines.filter((one) => one.state === 'waiting').length,
              already: taken.lines.filter((one) => one.state === 'alreadyRecorded').length,
            }),
      )
      read()
    })
  }

  function confirm(ids: number[]) {
    send(() => askTheServer(CONFIRM_RELIABLE, { lines: ids }), WHEN_CONFIRMING_THE_GROUP, (body) => {
      const outcomes = outcomesIn(body) ?? []
      const booked = outcomes.filter((one) => one.outcome === 'booked').length

      settledHere(t('rosterScreen.groupOutcome', { booked, other: outcomes.length - booked }), ids)
    })
  }

  /* A man as every place of this window names him: the name, the number or that he has none, and the town, which is what
     tells two of one name apart (PDL, 25.10.2026, „nude se oba, sa gradom i brojem”). */
  const whose = (one: Omit<Candidate, 'competitorId'>): string =>
    [
      `${one.firstName} ${one.lastName}`,
      one.memberNumber === '' ? t('rosterScreen.withoutNumber') : one.memberNumber,
      one.city,
    ]
      .filter((part) => part !== '')
      .join(' · ')
  /* WHO OWES THE LINE: on the list, paying in its money, and holding no season on sale. */
  const owes = (currency: string) => (one: Candidate): boolean => {
    const row = rows.find((listed) => listed.competitorId === one.competitorId)

    return row !== undefined && dueOf(row)?.currency === currency && heldIn(row, seasonOnSale) === undefined
  }
  /* Eight men, those the letters as typed name taking places first, all in the order of the list. */
  const taken =
    term.trim() === ''
      ? new Set<RosterRow>()
      : takingThePlaces(rows, 8, (row) => `${row.firstName} ${row.lastName} ${row.memberNumber ?? ''}`, term.trim())
  const found = rows.filter((row) => taken.has(row))
  const reliable = shown.filter((one) => groupOf(one) === 'reliable')

  return (
    <Prompt
      title={t('rosterScreen.statementTitle')}
      choices={
        reliable.length === 0
          ? []
          : [
              {
                label: t('rosterScreen.confirmReliable', { count: reliable.length }),
                onChoose: () => confirm(reliable.map((one) => one.id)),
              },
            ]
      }
      decline={t('rosterScreen.close')}
      onDecline={() => onClose(changed.current)}
      working={working ? t('results.sending') : undefined}
    >
      <label className="statement__pick">
        <span className="button button--secondary">{t('review.statement.choose')}</span>
        <input
          type="file"
          accept="application/pdf"
          className="visually-hidden"
          onChange={(event) => take(event.target.files?.[0])}
        />
      </label>
      <p className="member__note" role="status" ref={status} tabIndex={-1}>
        {said}
      </p>
      <Said refused={refused} />
      {unread ? (
        <Unreadable
          said={t('data.error')}
          reading={reading}
          onRetry={() => read()}
          onLeaveWithFocus={() => status.current?.focus()}
        />
      ) : lines === null ? null : lines.length === 0 ? (
        <p className="profile__empty">{t('rosterScreen.linesNone')}</p>
      ) : (
        <>
          <p className="roster__groups">
            {GROUPS.map((group) =>
              t(`rosterScreen.statementGroups.${group}`) +
              ' ' +
              String(lines.filter((one) => groupOf(one) === group).length),
            ).join(' · ')}
          </p>
          <ul className="roster__lines">
            {lines.map((one) => {
              const group = groupOf(one)
              const him = whomItIsAbout(one, owes(one.currency))
              const origin = originOf(one, him, owes(one.currency))
              const why: string | undefined = WHY_IT_WAITS[one.waitsBecause]
              /* „Potvrdi” on a reliable line is the group of one; on any other it opens the decision; on a line about
                 nobody or several it is greyed until „Ispravi” chose the man. */
              const act =
                him === null
                  ? undefined
                  : group === 'reliable'
                    ? () => confirm([one.id])
                    : () => onDecide(one, him.competitorId)

              return (
                <li
                  key={one.id}
                  className="roster__line"
                  ref={lineFor(one.id)}
                  /* No stop of Tab, only where an arrow and a line that left put the focus. */
                  tabIndex={-1}
                  onKeyDown={(pressed) => onLineKey(pressed, one.id)}
                >
                  <p className="roster__line-what">
                    {formatNumericDate(one.dated)} · {one.payer} · {money(one.amount, locale)} {one.currency}
                  </p>
                  {/* EVERYTHING ELSE THE STATEMENT PRINTED, which is how a payment from somebody else's account says
                      whom it is for (Takmičari, point 11, „Podatke o uplatiocu”). */}
                  <p className="roster__line-printed">
                    {[
                      one.purpose === '' ? '' : `${t('review.statement.columns.purpose')}: ${one.purpose}`,
                      one.reference === '' ? '' : t('review.statement.reference', { reference: one.reference }),
                      one.paymentCode === '' ? '' : t('review.statement.paymentCode', { code: one.paymentCode }),
                      one.payerAccount === '' ? '' : t('review.statement.payerAccount', { account: one.payerAccount }),
                      t('review.statement.onTheStatement', {
                        number: one.statement,
                        dated: formatNumericDate(one.dated),
                      }),
                    ]
                      .filter((part) => part !== '')
                      .join(' · ')}
                  </p>
                  <p>
                    {him === null
                      ? one.candidates.length === 0
                        ? t('rosterScreen.lineNobody')
                        : one.candidates.map(whose).join('; ')
                      : whose(him)}
                    {' · '}
                    {t('rosterScreen.lineSeason', { season: one.season })}
                  </p>
                  {/* WHERE THE SUGGESTION CAME FROM, and whom the line names beside the man chosen (owner,
                      29.11.2026, PR 856). */}
                  {origin === null ? null : (
                    <p className="roster__line-origin">
                      {origin.said === 'severalNotChosen'
                        ? t('review.statement.choice.severalNotChosen', { count: origin.count })
                        : t(`review.statement.choice.${origin.said}`)}
                      {him === null
                        ? null
                        : one.candidates
                            .filter((other) => other.competitorId !== him.competitorId)
                            .map((other) => (
                              <span key={other.competitorId}>
                                {' · '}
                                {t('review.statement.choice.unoffered', { whose: whose(other) })}
                              </span>
                            ))}
                    </p>
                  )}
                  <p className={group === 'reliable' ? 'roster__settled' : 'roster__attention'}>
                    {t(`rosterScreen.statementGroups.${group}`)}
                    {why === undefined ? null : ` · ${t(why)}`}
                  </p>
                  <p className="roster__line-acts">
                    <button type="button" className="button button--secondary" disabled={act === undefined} onClick={act}>
                      {t('rosterScreen.lineConfirm')}
                    </button>
                    <button
                      type="button"
                      className="button button--secondary"
                      aria-expanded={correcting === one.id}
                      onClick={() => {
                        setCorrecting(correcting === one.id ? null : one.id)
                        setTerm('')
                      }}
                    >
                      {t('rosterScreen.lineCorrect')}
                    </button>
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() =>
                        send(() => askTheServer(setAsideAt(one.id), {}), WHEN_SETTING_A_LINE_ASIDE, () =>
                          settledHere(t('review.statement.setAside'), [one.id]),
                        )
                      }
                    >
                      {t('rosterScreen.lineNotAFee')}
                    </button>
                  </p>
                  {correcting === one.id && (
                    <div className="roster__correct">
                      <label htmlFor={`${searchId}-${String(one.id)}`} className="visually-hidden">
                        {t('rosterScreen.correctSearch')}
                      </label>
                      <input
                        id={`${searchId}-${String(one.id)}`}
                        type="search"
                        value={term}
                        placeholder={t('rosterScreen.correctSearch')}
                        onChange={(event) => setTerm(event.target.value)}
                      />
                      <ul>
                        {found.map((row) => (
                          <li key={row.competitorId}>
                            <button
                              type="button"
                              className="roster__action"
                              onClick={() => onDecide(one, row.competitorId)}
                            >
                              {t('rosterScreen.correctPick', {
                                name: whose({
                                  firstName: row.firstName,
                                  lastName: row.lastName,
                                  memberNumber: row.memberNumber ?? '',
                                  city: row.city ?? '',
                                }),
                              })}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </Prompt>
  )
}

/**
 * THE PAYMENT OF A MEMBER EXEMPT FROM THE FEE GOES WHOLE ONTO HIS BALANCE, AND THE EXEMPTION STAYS (owner,
 * 20.12.2026): the window of the decision for a man who holds the season on sale on an exemption.
 */
export function RosterCredit({
  row,
  line,
  season,
  onDone,
  onClose,
}: {
  row: RosterRow
  line: StatementLine
  season: number
  onDone: () => void
  onClose: () => void
}) {
  const { locale, t } = useI18n()
  const { working, refused, send } = useOneAtATime()
  const amount = `${money(Math.floor(line.amount), locale)} ${line.currency}`

  return (
    <Prompt
      title={t('rosterScreen.creditTitle', { name: `${row.firstName} ${row.lastName}` })}
      choices={[
        {
          label: t('rosterScreen.lineConfirm'),
          onChoose: () =>
            send(() => askTheServer(toTheBalanceAt(line.id), { competitorId: row.competitorId }), WHEN_CREDITING, onDone),
        },
      ]}
      decline={t('admin.form.keep')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p>
        {t('rosterScreen.lineInWindow', { dated: formatNumericDate(line.dated), payer: line.payer, amount })}
      </p>
      <p>{t('rosterScreen.creditNow', { season })}</p>
      <p>{t('rosterScreen.creditProposal', { amount })}</p>
      <Said refused={refused} />
    </Prompt>
  )
}

/**
 * „OBRIŠI PRIJAVU: NIJE DOSTUPNO” (owner, 20.12.2026, R2: „uparena nepotvrđena uplata blokira „Obriši prijavu” dok se
 * ne razreši ili odveže”). It says why and which payment, and „Pregledaj uplatu” opens that payment's window.
 */
export function RosterDeleteHeld({
  row,
  payments,
  onReview,
  onClose,
}: {
  row: RosterRow
  payments: readonly PairedPayment[]
  onReview: () => void
  onClose: () => void
}) {
  const { locale, t } = useI18n()

  return (
    <Prompt
      title={t('rosterScreen.deleteHeldTitle')}
      choices={[{ label: t('rosterScreen.reviewPayment'), onChoose: onReview }]}
      decline={t('rosterScreen.close')}
      onDecline={onClose}
    >
      <p>
        {row.firstName} {row.lastName}
      </p>
      <p>{t('rosterScreen.deleteHeldSays')}</p>
      {payments.map((one) => (
        <p key={one.line}>
          {t('rosterScreen.deleteHeldPayment', {
            dated: formatNumericDate(one.since),
            amount: `${money(one.amount, locale)} RSD`,
            season: one.season,
          })}
        </p>
      ))}
    </Prompt>
  )
}
