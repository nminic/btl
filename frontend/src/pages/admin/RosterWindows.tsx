import { useId, useRef, useState, type ReactNode } from 'react'
import { Prompt } from '../../components/Prompt'
import { FIRST_SEASON } from '../../data/season'
import type { RosterRow, RosterTask } from '../../data/types'
import { money } from '../../i18n/format'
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
  askingToCancel,
  cancelling,
  granting,
  membershipOnTheRow,
  offeredFor,
  TO_THE_EXEMPTION,
  WHEN_CANCELLING,
  WHEN_CHANGING_TO_THE_EXEMPTION,
  WHEN_GRANTING_AN_EXEMPTION,
} from './memberMembership'
import { Asking } from './Payments'
import { heldIn, seasonsOffered } from './rosterList'
import './Activation.css'

/**
 * THE WINDOWS OF THE SCREEN „TAKMIČARI”, PHASE 1: every action a row offers, through the routes the old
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
  row,
  season,
  line,
  onDone,
  onClose,
}: {
  row: RosterRow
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
  const whose = `${row.firstName} ${row.lastName}`
  const currency = row.currency ?? 'RSD'
  const inHisCurrency = (amount: number): string => `${money(amount, locale)} ${currency}`
  const whom = {
    competitorId: row.competitorId,
    currency,
    expected: row.expected ?? 0,
    price: row.price ?? 0,
    balance: row.balance ?? 0,
  }
  const read = typedIn(typed)
  const press = sending(whom, read, including, line?.line ?? null)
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
        one={{
          competitorId: row.competitorId,
          memberNumber: row.memberNumber ?? '',
          firstName: row.firstName,
          lastName: row.lastName,
          city: row.city ?? '',
          currency,
          expected: whom.expected,
          price: whom.price,
          balance: whom.balance,
          mayBeDeleted: false,
        }}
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
      <p>{t('verification.askGroundExpected', { amount: inHisCurrency(whom.expected) })}</p>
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
        <span>{t('verification.includeBalance', { amount: inHisCurrency(whom.balance) })}</span>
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
 * „DEAKTIVIRANJE ČLANSTVA” IN PHASE 1 IS TODAY'S STORNO, through today's route (the coordinator's brief: „u
 * fazi 1 deaktiviranje je današnji storno, preko današnje rute”). The four reasons and the payment that
 * stays are phase 2.
 */
export function RosterCancel({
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
  const held = heldIn(row, season)

  if (held === undefined) {
    return null
  }

  return (
    <YesOrNo
      title={t(askingToCancel(held.basis), { season })}
      request={() => askTheServer(membershipOnTheRow(row.memberNumber), cancelling(held.basis, season), 'DELETE')}
      refusals={WHEN_CANCELLING}
      onDone={onDone}
      onClose={onClose}
    >
      <p>{t('verification.askExemptionWhose', { whose: `${row.firstName} ${row.lastName}`, season })}</p>
    </YesOrNo>
  )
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
 * „SVE SEZONE” IN PHASE 1 OPENS WHAT EXISTS TODAY FOR THE SEASONS OF A MEMBER (the coordinator's brief): the
 * list of the seasons of „Članovi” (`MemberSeasons.tsx`), each season from 2027 to the season on sale with
 * its box, „bez prava rangiranja” beside it where it applies, and „Promeni u oslobođenje” on the season on
 * sale. A frozen season's box is switched off (owner, 24.11.2026). The history of the money is phase 2.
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
  onAsk: (ask: { act: 'grant' | 'cancel' | 'toTheExemption'; season: number }) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const onSale = heldIn(row, seasonOnSale)

  return (
    <Prompt title={t('rosterScreen.seasonsTitle', { name: `${row.firstName} ${row.lastName}` })} choices={[]} decline={t('rosterScreen.close')} onDecline={onClose}>
      <ul className="members-seasons__list">
        {seasonsOffered(FIRST_SEASON, seasonOnSale).map((season) => {
          const held = heldIn(row, season)

          return (
            <li key={season}>
              <label className="members-seasons__season">
                <input
                  type="checkbox"
                  checked={held !== undefined}
                  disabled={frozen === null ? season !== seasonOnSale : !actsOn(seasonOnSale, season, frozen)}
                  onChange={() => onAsk({ act: held === undefined ? 'grant' : 'cancel', season })}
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
