import type { ReactNode } from 'react'
import { clearResourceCache } from '../../data/client'
import { theInboxHasChanged } from '../../data/useResource'
import type {
  MembershipBasis,
  MembershipDue,
  Roster,
  RosterLetterKind,
  RosterPaid,
  RosterRow,
  RosterTask,
} from '../../data/types'
import { money } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { actsOn, basisWordOf } from './memberMembership'
import { RosterBalanceHistoryWindow, RosterReferralsWindow } from './RosterBookWindows'
import { dueOf, heldIn, leftIn, pairedPaymentsOf, standingIn, type PairedPayment } from './rosterList'
import {
  RosterActivation,
  RosterCredit,
  RosterDeactivate,
  RosterDeleteHeld,
  RosterDeleteProfile,
  RosterDeleteRegistration,
  RosterGrant,
  RosterLetterWindow,
  RosterModeration,
  RosterPaymentOverTheExemption,
  RosterReactivate,
  RosterSeasons,
  RosterStatement,
  RosterToTheExemption,
} from './RosterWindows'
import { RosterShirtsWindow } from './RosterShirtParts'
import { RosterNotesWindow } from './RosterNotesWindow'
import { type StatementLine } from './statement'
import { dropWhatActiveMoves } from './whatActiveMoves'

/**
 * THE PARTS OF A ROW OF THE SCREEN „TAKMIČARI” THAT THE PAGE OF A COMPETITOR DRAWS AS WELL, AND THE WINDOWS THEY OPEN
 * (phase 5c). Master specification 5.4, which the plan of phase 5 cites: „Isti modal / servis koji koristi red …, ne drugi
 * nezavisni editor”. So the box of a membership, „Sve sezone”, the number of referrals, the balance, the letters and the
 * deletion are decided here once, and the row of the table (`Roster.tsx`) and the page (`RosterOnThePage.tsx`) both draw
 * what this module answers; neither keeps a copy.
 */

/** Every window a row can open, one at a time. */
export type Opened =
  | {
      act: 'activate'
      row: RosterRow
      due: MembershipDue
      task?: RosterTask & { payer?: string }
      /** Opened from the window of a statement, to which it goes back. */
      fromStatement?: boolean
    }
  | { act: 'statement' }
  | { act: 'credit'; row: RosterRow; line: StatementLine }
  | { act: 'deleteHeld'; row: RosterRow; payments: PairedPayment[] }
  | { act: 'cancel'; row: RosterRow & { memberNumber: string }; season: number; basis: MembershipBasis }
  | { act: 'grant' | 'toTheExemption'; row: RosterRow & { memberNumber: string }; season: number }
  | { act: 'payOverTheExemption'; row: RosterRow & { memberNumber: string }; season: number; due: MembershipDue }
  | { act: 'seasons'; row: RosterRow & { memberNumber: string } }
  | { act: 'reactivate'; row: RosterRow & { memberNumber: string }; season: number; standing: RosterPaid }
  | { act: 'moderate'; row: RosterRow & { memberNumber: string } }
  | { act: 'delete'; row: RosterRow }
  | { act: 'deleteProfile'; row: RosterRow & { memberNumber: string } }
  | { act: 'letter'; row: RosterRow; kind: RosterLetterKind }
  | { act: 'referrals'; row: RosterRow; season: number }
  | { act: 'history'; row: RosterRow }
  | { act: 'shirts'; season: number }
  | { act: 'notes'; row: RosterRow }

/** Who went, as the page tells the list after a deletion: a member with a number, or a registration without one. */
export type Gone = 'member' | 'registration'

/** The sentence of the bubble after a deletion. */
export const GONE_WORDS: Record<Gone, string> = {
  member: 'admin.memberGone',
  registration: 'admin.registrationGone',
}

export function numbered(row: RosterRow): (RosterRow & { memberNumber: string }) | null {
  return row.memberNumber === undefined ? null : { ...row, memberNumber: row.memberNumber }
}

/**
 * WHAT EVERY ACTION OF A ROW LEAVES BEHIND, wherever it was taken: the list is read again, and so is everything an active
 * flag moves. One function for the table and the page, so the page cannot act and leave the table showing the row as it
 * stood (the plan of phase 5c, C3).
 */
export function afterARosterAction() {
  dropWhatActiveMoves()
  clearResourceCache('roster')
  clearResourceCache('verification')
  /* His own envelope as well: a payment that reaches the price sends a message, and an administrator who books it for
     himself would not see it until the page was loaded again (review of PR 966, N1). */
  theInboxHasChanged()
}

/** The letter the column Akcije offers him, if any: an invitation is the members' route, so only to a man with a number. */
export function letterOf(row: RosterRow): RosterLetterKind | null {
  const letter = row.letter

  return letter === undefined || (letter === 'invitation' && row.memberNumber === undefined) ? null : letter
}

/**
 * × „OBRIŠI PRIJAVU” FOR WHOEVER NEVER BECAME A MEMBER, confirmed or not (owner, 19.12.2026, „„Obriši prijavu” ostaje
 * za svakoga ko nikad nije postao član”; since 20.12.2026 in the column Akcije), only where the route would let it
 * through (`mayBeDeleted`), and dimmed while a paired payment holds it (owner, 20.12.2026, R2). „OBRIŠI PROFIL” for a
 * member with a number, through the route the deletion always had (the plan: „Kod člana sa brojem ista ikonica znači
 * „Obriši profil” i otvara svoj prozor, po postojećim pravilima brisanja i anonimizacije”).
 */
export function deletionOf(row: RosterRow): { opened: Opened; look: 'danger' | 'held'; word: string } | null {
  const hisNumber = numbered(row)

  if (hisNumber !== null) {
    return { opened: { act: 'deleteProfile', row: hisNumber }, look: 'danger', word: 'rosterScreen.deleteProfile' }
  }

  if (row.aPaymentHoldsTheDeletion === true) {
    /* EVERY PAYMENT PAIRED WITH HIM is named in the window, so no one of them has to be chosen here. */
    return {
      opened: { act: 'deleteHeld', row, payments: pairedPaymentsOf(row) },
      look: 'held',
      word: 'rosterScreen.deleteRegistration',
    }
  }

  return row.mayBeDeleted === true
    ? { opened: { act: 'delete', row }, look: 'danger', word: 'rosterScreen.deleteRegistration' }
    : null
}

/** The first line of the column Članstvo: the box of the season, the season, and what it says or the payment it waits for. */
export function RosterMembership({
  row,
  season,
  seasonOnSale,
  frozen,
  onOpen,
}: {
  row: RosterRow
  season: number
  seasonOnSale: number
  frozen: readonly number[] | null
  onOpen: (opened: Opened) => void
}) {
  const { locale, t } = useI18n()
  const whose = `${row.firstName} ${row.lastName}`
  const hisNumber = numbered(row)
  const due = dueOf(row)
  /* THE LINES OF A STATEMENT PAIRED WITH HIM, by the season each was taken for: the one of the chosen season is
     „2027 · Potvrdi uplatu” in the first line of the column (owner, 20.12.2026, „Sezone”). */
  const paymentHere = pairedPaymentsOf(row).find((task) => task.season === season)
  const held = heldIn(row, season)
  const onSale = season === seasonOnSale
  /* THE ACTIVATION OF THE SEASON ON SALE goes through `POST /api/payments` and needs what the server answers
     about his money (`dueOf`). */
  const activation = onSale ? due : null
  /* A SEASON LEFT ON A PAYMENT THAT STANDS is activated again on that payment and never paid twice (owner,
     19.12.2026, „Ponovno aktiviranje posle odustajanja koristi postojeću uplatu iste sezone kao osnov”). */
  const standing = standingIn(row, season)
  const left = leftIn(row, season)
  const actsHere = onSale || (frozen !== null && actsOn(seasonOnSale, season, frozen))
  /* WHICH WINDOW THE BOX OPENS, and whether it opens one: a held season is deactivated with a reason, a season
     left on a payment that stands is activated again on it, the season on sale is otherwise activated
     (`POST /api/payments`), and a season before it is granted an exemption where the freeze allows it. */
  const act: Opened | null =
    held !== undefined
      ? hisNumber !== null && actsHere
        ? { act: 'cancel', row: hisNumber, season, basis: held.basis }
        : null
      : standing !== undefined && hisNumber !== null && actsHere
        ? { act: 'reactivate', row: hisNumber, season, standing }
        : onSale
          ? activation === null
            ? null
            : { act: 'activate', row, due: activation }
          : hisNumber !== null && frozen !== null && actsOn(seasonOnSale, season, frozen)
            ? { act: 'grant', row: hisNumber, season }
            : null
  /* AN INACTIVE SEASON SAYS WHY (the draft v3: „Stornirano”, „Odustao”, „Deaktiviran”), and the reason itself
     stands in „Sve sezone”. */
  const leftWords =
    left === null
      ? null
      : t(
          left === 'withdrawal' || left === 'other'
            ? `rosterScreen.left.${left}${row.gender}`
            : `rosterScreen.left.${left}`,
        )
  const words =
    held === undefined
      ? leftWords !== null
        ? leftWords
        : onSale && due !== null
          ? `${money(due.expected, locale)} ${due.currency}`
          : null
      : held.paid === undefined
        ? t(basisWordOf(held.basis, row.gender))
        : `${money(held.paid, locale)} ${held.paidCurrency}`

  return (
    <>
      <input
        type="checkbox"
        className="roster__check"
        checked={held !== undefined}
        disabled={act === null}
        aria-label={t('rosterScreen.membershipOf', { season, name: whose })}
        {...(act === null ? { readOnly: true } : { onChange: () => onOpen(act) })}
      />
      <span>{season}</span>
      {due !== null && paymentHere !== undefined ? (
        <>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            className="roster__action roster__action--attention"
            onClick={() => onOpen({ act: 'activate', row, due, task: paymentHere })}
          >
            {t('rosterScreen.confirmPayment')}
          </button>
        </>
      ) : (
        words !== null && (
          <>
            <span aria-hidden="true">·</span>
            <span className={held?.basis === 'feeExempt' ? 'roster__settled' : undefined}>{words}</span>
          </>
        )
      )}
    </>
  )
}

/** The second line of the column Članstvo: „Sve sezone”, and the payments of a statement paired for another season. */
export function RosterAllSeasons({
  row,
  season,
  onOpen,
}: {
  row: RosterRow
  season: number
  onOpen: (opened: Opened) => void
}): ReactNode {
  const { t } = useI18n()
  const hisNumber = numbered(row)
  const due = dueOf(row)
  /* The others go in the second line, „Uplata 2028” or „Uplate (N)”, „svaka uplata u prikazu nosi svoju godinu” (owner,
     20.12.2026, „Sezone”). */
  const paymentsElsewhere = pairedPaymentsOf(row).filter((task) => task.season !== season)
  const seasons =
    hisNumber !== null ? (
      <button type="button" className="roster__action" onClick={() => onOpen({ act: 'seasons', row: hisNumber })}>
        {t('rosterScreen.allSeasons')}
      </button>
    ) : null
  /* ONE LINE OF ANOTHER SEASON IS „Uplata 2028”, opening his activation with it; MORE ARE „Uplate (N)”, opening the
     window of a statement, where each carries its year. */
  const elsewhere =
    due === null
      ? null
      : paymentsElsewhere.length > 1
        ? (
            <button type="button" className="roster__action roster__action--attention" onClick={() => onOpen({ act: 'statement' })}>
              {t('rosterScreen.paymentsOf', { count: paymentsElsewhere.length })}
            </button>
          )
        : paymentsElsewhere.map((one) => (
            <button
              key={one.line}
              type="button"
              className="roster__action roster__action--attention"
              onClick={() => onOpen({ act: 'activate', row, due, task: one })}
            >
              {t('rosterScreen.paymentOf', { season: one.season })}
            </button>
          ))
  const anyElsewhere = paymentsElsewhere.length > 0 && elsewhere !== null

  return seasons === null && !anyElsewhere ? null : (
    <>
      {seasons}
      {seasons !== null && anyElsewhere && <span aria-hidden="true"> · </span>}
      {elsewhere}
    </>
  )
}

/* THE NUMBER AND THE BALANCE OPEN THEIR WINDOWS ONLY WHERE THE WINDOW HAS SOMETHING TO SHOW (the draft of phase 5,
   accepted 21.12.2026): „„0 preporuka” je običan tekst, a balans je veza čim knjiga ima bar jednu stavku”, so a balance
   of nought earned and spent opens its history and one that never moved does not. */

/** „N preporuka”, opening the window Preporuke in `season`. */
export function RosterReferrals({
  row,
  season,
  onOpen,
}: {
  row: RosterRow
  season: number
  onOpen: (opened: Opened) => void
}): ReactNode {
  const { t } = useI18n()

  if (row.referrals === undefined) {
    return null
  }

  const words = t('rosterScreen.referrals', { count: row.referrals })

  return row.referrals === 0 ? (
    words
  ) : (
    <button
      type="button"
      className="roster__action"
      aria-label={`${words}, ${t('rosterScreen.openReferralsOf', { name: `${row.firstName} ${row.lastName}` })}`}
      onClick={() => onOpen({ act: 'referrals', row, season })}
    >
      {words}
    </button>
  )
}

/** The balance in his currency, opening „Istorija balansa” where the book has a line. */
export function RosterBalance({ row, onOpen }: { row: RosterRow; onOpen: (opened: Opened) => void }): ReactNode {
  const { locale, t } = useI18n()
  const due = dueOf(row)

  if (due === null) {
    return null
  }

  const words = `${money(due.balance, locale)} ${due.currency}`

  return row.balanceHistory !== true ? (
    words
  ) : (
    <button
      type="button"
      className="roster__action"
      aria-label={`${words}, ${t('rosterScreen.openHistoryOf', { name: `${row.firstName} ${row.lastName}` })}`}
      onClick={() => onOpen({ act: 'history', row })}
    >
      {words}
    </button>
  )
}

/**
 * THE WINDOW A ROW HAS OPENED, wherever the row is drawn. `onSettled` is told an action went through and what to say of
 * it, `onGone` that a deletion did, and the screen decides what follows (the table reads its list again, the page leads
 * back to the list).
 */
export function RosterWindow({
  opened,
  roster,
  frozen,
  today,
  onOpen,
  onClose,
  onSettled,
  onChanged,
  onGone,
}: {
  opened: Opened
  roster: Roster
  frozen: readonly number[] | null
  today: string
  onOpen: (opened: Opened) => void
  onClose: () => void
  onSettled: (words: ReactNode) => void
  /** Something was written and the window stays open: the list is read again under it. */
  onChanged: () => void
  /** Who went, or nothing where a deletion found him gone already, which is said by nothing. */
  onGone: (gone: Gone | null) => void
}): ReactNode {
  const { t } = useI18n()
  /* Back to the window of a statement after a decision it opened, with the list read again. */
  const back = (words: ReactNode) => {
    onSettled(words)
    onOpen({ act: 'statement' })
  }

  switch (opened.act) {
    case 'activate':
      /* OPENED FROM A ROW, its line is his, and „Odveži stavku” stands; opened from the window of a statement through
         „Potvrdi” or „Ispravi”, the line is not necessarily his, so it does not, and both ways lead back there. */
      return (
        <RosterActivation
          due={opened.due}
          season={roster.seasonOnSale}
          line={opened.task}
          onDone={() => (opened.fromStatement === true ? back(t('admin.paymentRecorded')) : onSettled(t('admin.paymentRecorded')))}
          onClose={opened.fromStatement === true ? () => onOpen({ act: 'statement' }) : onClose}
          onUnbound={opened.fromStatement === true ? undefined : () => onSettled(t('rosterScreen.unbound'))}
        />
      )
    case 'statement':
      return (
        <RosterStatement
          rows={roster.competitors}
          seasonOnSale={roster.seasonOnSale}
          onDecide={(line, competitorId) => {
            /* THE WINDOW OF THE DECISION: an exempt man's payment goes whole onto his balance (owner, 20.12.2026), any
               other's is the activation of the season on sale with the line written in. A man who is not on the list
               (the history of races) is nobody a payment can be booked to, and nothing opens. */
            const row = roster.competitors.find((one) => one.competitorId === competitorId)
            const due = row === undefined ? null : dueOf(row)

            if (row !== undefined && heldIn(row, roster.seasonOnSale)?.basis === 'feeExempt') {
              onOpen({ act: 'credit', row, line })
            } else if (row !== undefined && due !== null) {
              onOpen({
                act: 'activate',
                row,
                due,
                task: { kind: 'payment', since: line.dated, line: line.id, amount: line.amount, season: line.season, payer: line.payer },
                fromStatement: true,
              })
            }
          }}
          onClose={(changed) => (changed ? onSettled(null) : onClose())}
        />
      )
    case 'credit':
      return (
        <RosterCredit
          row={opened.row}
          line={opened.line}
          season={roster.seasonOnSale}
          onDone={() => back(t('rosterScreen.credited'))}
          onClose={() => onOpen({ act: 'statement' })}
        />
      )
    case 'deleteHeld':
      /* „Pregledaj uplatu” opens the window of a statement, where the paired line stands with „Potvrdi”, „Ispravi” and
         „Nije članarina”; „Odveži stavku” stands on the row's own „Potvrdi uplatu”. */
      return (
        <RosterDeleteHeld
          row={opened.row}
          payments={opened.payments}
          onReview={() => onOpen({ act: 'statement' })}
          onClose={onClose}
        />
      )
    case 'cancel':
      return (
        <RosterDeactivate
          memberNumber={opened.row.memberNumber}
          whose={`${opened.row.firstName} ${opened.row.lastName}`}
          season={opened.season}
          basis={opened.basis}
          onDone={() => onSettled(t('rosterScreen.deactivated'))}
          onClose={onClose}
        />
      )
    case 'reactivate':
      return (
        <RosterReactivate
          row={opened.row}
          season={opened.season}
          standing={opened.standing}
          onDone={() => onSettled(t('rosterScreen.reactivated'))}
          onClose={onClose}
        />
      )
    case 'moderate':
      /* The list is read again on the way out: what the window decided moves the work list. */
      return <RosterModeration row={opened.row} onClose={() => onSettled(null)} />
    case 'grant':
      return (
        <RosterGrant row={opened.row} season={opened.season} onDone={() => onSettled(t('admin.exemptionGranted'))} onClose={onClose} />
      )
    case 'toTheExemption':
      return (
        <RosterToTheExemption
          row={opened.row}
          season={opened.season}
          onDone={() => onSettled(t('admin.basisChanged'))}
          onClose={onClose}
        />
      )
    case 'payOverTheExemption':
      return (
        <RosterPaymentOverTheExemption
          row={opened.row}
          due={opened.due}
          season={opened.season}
          onDone={() => onSettled(t('admin.basisChanged'))}
          onClose={onClose}
        />
      )
    case 'seasons':
      return (
        <RosterSeasons
          row={opened.row}
          seasonOnSale={roster.seasonOnSale}
          frozen={frozen}
          onAsk={(ask) => onOpen({ ...ask, row: opened.row })}
          onClose={onClose}
        />
      )
    case 'delete':
      return (
        <RosterDeleteRegistration
          row={opened.row}
          onDone={() => onGone('registration')}
          onGoneAlready={() => onGone(null)}
          onClose={onClose}
        />
      )
    case 'deleteProfile':
      return <RosterDeleteProfile row={opened.row} onDone={() => onGone('member')} onClose={onClose} />
    case 'referrals':
      /* „PREPORUKE” AND, FROM IT, „ISTORIJA BALANSA” (phase 5b): two readings, nothing written, so nothing is read again
         on the way out. */
      return (
        <RosterReferralsWindow
          row={opened.row}
          season={opened.season}
          onHistory={opened.row.balanceHistory === true ? () => onOpen({ act: 'history', row: opened.row }) : null}
          onClose={onClose}
        />
      )
    case 'history':
      return <RosterBalanceHistoryWindow row={opened.row} onClose={onClose} />
    case 'shirts':
      return (
        <RosterShirtsWindow
          rows={roster.competitors}
          season={opened.season}
          file={roster.shirtFiles?.find((one) => one.season === opened.season)}
          onChanged={onChanged}
          onClose={onClose}
        />
      )
    case 'notes':
      /* What it writes says itself to whoever draws a note (`rosterNotes.ts`), so the list is not read again on the way out. */
      return <RosterNotesWindow row={opened.row} onClose={onClose} />
    case 'letter':
      return (
        <RosterLetterWindow
          row={opened.row}
          kind={opened.kind}
          seasonOnSale={roster.seasonOnSale}
          today={today}
          onDone={(to) =>
            onSettled(
              /* THE INVITATION SAYS ITS OWN SENTENCE (owner, 25.10.2026), and every other
                 letter where it went. */
              opened.kind === 'invitation'
                ? to === null
                  ? t('admin.invitationSentSomewhere')
                  : t('admin.invitationSent', { email: to })
                : to === null
                  ? t('rosterScreen.letterSentSomewhere')
                  : t('rosterScreen.letterSent', { email: to }),
            )
          }
          onClose={onClose}
        />
      )
  }
}
