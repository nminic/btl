import { useRef, useState, type ReactNode } from 'react'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionButton, ActionLink } from '../../components/ActionButton'
import { Prompt } from '../../components/Prompt'
import { categoryCodeFor, categoryLabel } from '../../data/categories'
import { countryName } from '../../data/countryName'
import type { Competitor, Member } from '../../data/types'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { profilePath } from '../profileAddress'
import { ProfileLink } from '../profile/ProfileLink'
import { THE_DATA } from '../profile/whoReadsTheData'
import { MemberPaymentSheet } from './MemberPaymentSheet'
import { MemberSeasons } from './MemberSeasons'
import { RosterDeactivate } from './RosterWindows'
import {
  askingToCancel,
  basisWordOf,
  granting,
  membershipOnTheRow,
  offeredFor,
  overTheExemption,
  TO_THE_EXEMPTION,
  WHEN_CHANGING_TO_THE_EXEMPTION,
  WHEN_GRANTING_AN_EXEMPTION,
  WHEN_PAYING_OVER_THE_EXEMPTION,
  type SeasonAsk,
} from './memberMembership'
import { paymentOnTheRow, WHEN_RECORDING_ON_THE_ROW, type RowBooking } from './memberPayment'
import {
  addressIn,
  invitationOnTheRow,
  WHAT_THE_NUMBER_SAYS_WHEN_INVITING,
  WHEN_SENDING_AN_INVITATION,
} from './memberInvitation'
import { WHEN_DELETING_A_MEMBER } from './memberWrites'
import { useRowRefusal } from './useRowRefusal'
import '../member/Member.css'
import './Activation.css'
import './AdminMembers.css'

/** Every question a row can put, one at a time. */
type Asking = SeasonAsk | { act: 'pay' } | { act: 'delete' }

/** A refusal and the words it is said in, which are those of the request that met it, and the bare numbers
 *  that request gives a meaning to, where it gives any (`memberInvitation.ts`). */
type Refused = {
  answer: Exclude<Answer, { got: 'done' }>
  refusals: Record<string, string>
  numbers?: Record<number, string>
}

/**
 * ONE ROW OF THE MODERATION OF THE MEMBERS, IN FIVE COLUMNS (owner, 22.10.2026, PDL „Red na ekranu
 * članova ima pet kolona"):
 *
 * 1. **Ime i prezime**, and under it in small type the member number, „ - " and the category.
 * 2. **Mesto**, and under it in the same small type the country.
 * 3. **Osnov**, one word for the season on sale (`basisWordOf`), and a dash where he holds none of it:
 *    „Osnov je osnov sezone prikazane u koloni Sezone".
 * 4. **Sezone**, the list of seasons (`MemberSeasons.tsx`).
 * 5. **Opcije**, symbols in places that never move: „Izmeni podatke" with a pencil, which leads to the
 *    card „Podaci" of his profile (PDL 22.10.2026: „Dugme Edit otvara popunjenu formu sa svim podacima
 *    kao registracionu, samo bez lozinke", and the assistant's derivation told to the owner the same day,
 *    „Edit vodi na karticu Podaci profila tog člana („ista strana"), pa forma ima jedan dom"), „Upiši uplatu" with a banknote (owner, 22.10.2026: „Može li simbol za
 *    to umesto znaka plus da bude kao novčanice"), „Storniraj", and, held apart from them, „Obriši",
 *    which asks in a sheet over the page (PDL „Potvrda brisanja više nije rečenica u redu tabele nego
 *    iskačući prozor"). An action the row cannot take today stays in its place (the coordinator's answer
 *    of 22.10.2026, P3), so every symbol stands at the same place on every row. „Storniraj" is told off
 *    and stays in the order of focus (PDL 20.10.2026, „I privremeno neaktivno dugme pokazuje oblačić sa
 *    rečju"). **„Upiši uplatu" is switched off for real**, by the owner's own decision of the same day,
 *    chosen against the recommendation: „„Aktiviraj" i „Upiši uplatu" ostaju pravo neaktivni (bez
 *    fokusa); oblačić im se vidi samo mišem." The shape is the payments screen's „Aktiviraj"
 *    (`Payments.tsx`, `disabled` on the `ActionButton`). What it costs, written down: a payment that
 *    switches the symbol off takes it out of the order of focus, so the focus the sheet hands back after
 *    a payment does not stay on it once the row is read again.
 *
 * **ONE ROW IN TWO SHAPES** (owner, 28.11.2026: „Odobravam ekrane", the approved draft `04-clanovi`, and O3 and
 * O7 of the plan of administration), laid out by `AdminMembers.css`:
 *
 * - **From 1000px the five columns, in a row of about 52px** (O7: „broj i kategorija ostaju ispod imena (red 52
 *   px)"). Under the name the number, „ - " and the category, and the mark Viber with his telephone where he
 *   asked for it (plan of administration 8.3, approved with the drafts: „Viber se ne crta kao treći red ispod
 *   imena"; the draft draws it in the line of the number).
 * - **Below it, the row of a telephone** (O3: „radnje ostaju vidljive u redu, red oko 96 px"): the name, and
 *   under it the number - the category · the basis · the season · the town, in that order so the dots cut the
 *   town (the remark of 28.11.2026 on the draft); the symbols beside the words where they fit and under them
 *   where they do not; and the arrow, which opens what the two lines do not carry: the country, the mark Viber
 *   and the list of seasons („otvoren red ne ponavlja mesto, osnov i sezonu koje zatvoren red već nosi").
 *   One row is open at a time (plan 7.3), which the screen holds (`AdminMembers.tsx`).
 *
 * **ONE QUESTION AT A TIME, AND ONE GUARD FOR ALL OF THEM.** The row holds which question is open, and
 * every request it sends goes through `send`: a ref set before the request goes out and read before any
 * other is sent, so a second „Da" cannot send a second body while the first is in the air, and the sheet
 * is told a request is out (`Prompt`'s `working`) so it cannot be put away until the answer comes. This
 * was the shape of `RowPayment.tsx` and `RowMembership.tsx`, two components on one row, until
 * 22.10.2026; one row now holds it once.
 *
 * **A refusal stays beside the row** in the words of the request that met it, until the next action on
 * this row goes through (`useRowRefusal`).
 */
export function MemberRow({
  one,
  listed,
  settled,
  opened,
  onFold,
  onPaid,
  onChanged,
  onInvited,
  onDelete,
}: {
  one: Member
  /** The member as the public list has him, or nothing where it does not: the name links to a profile
   *  only where there is one to open. */
  listed: Competitor | undefined
  /** Whether this row is the one opened by its arrow, which matters below the width of the table only. */
  opened: boolean
  /** The arrow was pressed: open this row, or close it where it is the open one. */
  onFold: () => void
  /** How many actions on this row have succeeded this visit (`useRowRefusal`). */
  settled: number
  /** A payment was booked on a season that held nothing. */
  onPaid: () => void
  /** A season was granted, cancelled, or its basis changed, which a payment over the exemption is; the
   *  words are what the screen says of it. */
  onChanged: (said: string) => void
  /** A new invitation went out; the words are what the screen says of it, which name the address. */
  onInvited: (said: string) => void
  /** The deletion, sent by the screen, which knows what the visit must forget with him. */
  onDelete: () => Promise<Answer>
}) {
  const { locale, t } = useI18n()
  const [asking, setAsking] = useState<Asking | null>(null)
  const [refused, setRefused] = useRowRefusal<Refused>(settled)
  const outstanding = useRef(false)
  const [working, setWorking] = useState(false)

  const whose = `${one.firstName} ${one.lastName}`
  const season = one.seasonOnSale
  const basis = one.membershipBasis
  /* Over the exemption a payment is a change of basis (PDL P8, 18.10.2026, „preko njega se može upisati
     uplata"); over a payment or a balance it is not offered („storno ..., pa nova radnja"). */
  const payOver = offeredFor(basis).paymentOverTheExemption
  const mayPay = basis === undefined || payOver
  const workingSays = working ? t('results.sending') : undefined

  async function send(
    request: () => Promise<Answer>,
    refusals: Record<string, string>,
    done: (body: unknown) => void,
    numbers?: Record<number, string>,
  ) {
    if (outstanding.current) {
      return
    }

    outstanding.current = true
    setWorking(true)

    try {
      const answer = await request()

      setAsking(null)

      if (answer.got === 'done') {
        done(answer.body)

        return
      }

      setRefused({ answer, refusals, numbers })
    } finally {
      outstanding.current = false
      setWorking(false)
    }
  }

  function pay(body: RowBooking) {
    if (payOver) {
      void send(
        () => askTheServer(membershipOnTheRow(one.memberNumber), overTheExemption(body), 'PUT'),
        WHEN_PAYING_OVER_THE_EXEMPTION,
        () => onChanged(t('admin.basisChanged')),
      )

      return
    }

    void send(() => askTheServer(paymentOnTheRow(one.memberNumber), body), WHEN_RECORDING_ON_THE_ROW, onPaid)
  }

  /** A question with one way of saying yes, „Da", and „Ne". */
  function yesOrNo(title: string, yes: () => void, said: ReactNode) {
    return (
      <Prompt
        title={title}
        choices={[{ label: t('admin.yes'), onChoose: yes }]}
        decline={t('admin.no')}
        onDecline={() => setAsking(null)}
        working={workingSays}
      >
        {said}
      </Prompt>
    )
  }

  /* The member and the season the question is about: the box's for a grant and a cancellation, which may
     be a frozen season (`MemberSeasons.tsx`), and the season on sale for the change of basis. */
  const forThe = (said: number) => <p>{t('verification.askExemptionWhose', { whose, season: said })}</p>

  function question(open: Asking): ReactNode {
    switch (open.act) {
      case 'grant':
        return yesOrNo(
          t('admin.askGrantExemption', { season: open.season }),
          () =>
            void send(
              () => askTheServer(membershipOnTheRow(one.memberNumber), granting(open.season), 'POST'),
              WHEN_GRANTING_AN_EXEMPTION,
              () => onChanged(t('admin.exemptionGranted')),
            ),
          forThe(open.season),
        )
      case 'cancel':
        /* THE FOUR REASONS ON THE OLD SCREEN TOO, through the one window and the one route (owner, 19.12.2026,
           „Tranzicija: ... stari ekrani je odmah koriste”): the question it always asked stays its title. */
        return (
          <RosterDeactivate
            memberNumber={one.memberNumber}
            whose={whose}
            season={open.season}
            basis={open.basis}
            title={t(askingToCancel(open.basis), { season: open.season })}
            sending={{
              send: (request, refusals, done) => void send(request, refusals, done),
              working: workingSays,
            }}
            onDone={() => onChanged(t('admin.membershipCancelled'))}
            onClose={() => setAsking(null)}
          />
        )
      case 'toTheExemption':
        return yesOrNo(
          t('admin.askChangeToExemption', { season }),
          () =>
            void send(
              () => askTheServer(membershipOnTheRow(one.memberNumber), TO_THE_EXEMPTION, 'PUT'),
              WHEN_CHANGING_TO_THE_EXEMPTION,
              () => onChanged(t('admin.basisChanged')),
            ),
          forThe(season),
        )
      case 'pay':
        return (
          <MemberPaymentSheet one={one} working={workingSays} onSend={pay} onClose={() => setAsking(null)} />
        )
      case 'delete':
        /* „Obriši člana?" [Obriši] [Odustani] (PDL, 22.10.2026); the member is named under the question,
           so the sheet says whom it is about. After a deletion the screen says „Član je obrisan." and
           takes the focus to its search, the row being gone (`AdminMembers.tsx`). */
        return (
          <Prompt
            title={t('admin.memberDeleteAsk')}
            choices={[
              {
                label: t('admin.form.delete'),
                onChoose: () => void send(onDelete, WHEN_DELETING_A_MEMBER, () => undefined),
              },
            ]}
            decline={t('admin.form.keep')}
            onDecline={() => setAsking(null)}
            working={workingSays}
          >
            <p>
              {whose}, {one.memberNumber}
            </p>
          </Prompt>
        )
    }
  }

  const word = basis === undefined ? null : t(basisWordOf(basis, one.gender))
  /* A dash where he holds no membership of the season on sale (owner, 22.10.2026), with the words
     behind it for a reader who does not see it. */
  const basisCell =
    word === null ? (
      <>
        <span aria-hidden="true">–</span>
        <span className="visually-hidden">{t('admin.basisNone')}</span>
      </>
    ) : (
      <span className={`tag tag--${basis}`}>{word}</span>
    )
  /**
   * „POŠALJI NOVU POZIVNICU", AT ONCE AND WITH NO SHEET (owner, 25.10.2026, PDL „Nova pozivnica od
   * administracije i rečenica o trkama: odgovori od 25.10.2026"), through the row's one guard (`send`), so a
   * second press while the first is out sends nothing. The sentence after it names the address the server
   * says it went to; it is DRAWN on the screen, as the deletion's is, because no sheet stood between the
   * press and the letter and nothing else on the row changes to say that anything happened.
   */
  function invite() {
    void send(
      () => askTheServer(invitationOnTheRow(one.memberNumber), {}, 'POST'),
      WHEN_SENDING_AN_INVITATION,
      (body) => {
        const to = addressIn(body)

        onInvited(to === null ? t('admin.invitationSentSomewhere') : t('admin.invitationSent', { email: to }))
      },
      WHAT_THE_NUMBER_SAYS_WHEN_INVITING,
    )
  }

  const invitable = one.invitation === 'due'
  const unreachable = one.invitation === 'noAccount'
  const country = countryName(one.country)
  const category = categoryLabel(categoryCodeFor(one.gender, one.ageBand, one.beginner), t)
  /* Where the parts the arrow opens are, by the row's own number, so the arrow names this row's and no other's. */
  const own = `member-${one.memberNumber}`
  /* THE MARK VIBER BESIDE HIS TELEPHONE, for a member who asked to join the league's community on Viber and for
     nobody else (owner, PDL P36, 20.11.2026: „Ko je štiklirao, vidi se na ekranu Moderacija članova, oznakom Viber
     uz broj telefona, a vlasnik ga ručno dodaje u zajednicu"). The server sends the number only for him
     (`MembersApi.viberPhone`). Drawn in one of two places by the width (`AdminMembers.css`): in the line of the
     number on a desktop, and in what the arrow opens on a telephone, never as a third line under the name (plan
     of administration 8.3, approved with the drafts). */
  const viber =
    one.viberPhone === undefined ? null : (
      <>
        <span className="members-table__viber-mark">{t('admin.memberColumns.viber')}</span> {one.viberPhone}
      </>
    )
  /* The basis and the season it is the basis of, as the second line of a telephone says them: one word each,
     and a dash where he holds nothing of the season on sale (owner, 22.10.2026: „a bez članstva te sezone
     crtica"). The season is the one HE holds, never the season the screen is read in, so a member with nothing of
     it is a dash and not „2027". Said once for a reader, by the basis; the second dash is drawn only. */
  const dash = <span aria-hidden="true">–</span>

  return (
    <tr className={opened ? 'members-row members-row--open' : 'members-row'}>
      <td className="members-row__who">
        <span className="members-row__name">
          {listed === undefined ? <span>{whose}</span> : <ProfileLink competitor={listed}>{whose}</ProfileLink>}
        </span>
        {/* THE LINE UNDER THE NAME (owner, 22.10.2026: „ispod malim fontom (kao trenutnim) članski broj, pa " - ",
            pa kategorija"), cut at its end where it does not fit and never setting how wide the column is. The
            number and the category in elements of their own, so each can be found by itself. */}
        <span className="members-row__line">
          <span>{one.memberNumber}</span> - <span className="table__category">{category}</span>
          {viber !== null && (
            <span className="members-row__wide">
              <span aria-hidden="true"> · </span>
              <span className="members-row__viber">{viber}</span>
            </span>
          )}
          <span className="members-row__narrow">
            {' · '}
            {word === null ? (
              <>
                {dash}
                <span className="visually-hidden">{t('admin.basisNone')}</span>
              </>
            ) : (
              word
            )}
            {' · '}
            {basis === undefined ? dash : season}
            {' · '}
            {one.city}
          </span>
        </span>
      </td>
      {/* THE TOWN AND UNDER IT THE COUNTRY (owner, 22.10.2026: „Druga kolona Mesto, a ispod malim fontom kao ovo sa
          leve strane Država"). On a telephone the town is in the line under the name and this cell is what the
          arrow opens: the country, named, and the mark Viber. */}
      <td className="members-row__town" id={`${own}-town`} title={`${one.city}, ${country}`}>
        <span className="members-row__city">{one.city}</span>
        <dl className="members-row__facts">
          <div>
            <dt>{t('admin.field.country')}</dt> <dd>{country}</dd>
          </div>
          {one.viberPhone !== undefined && (
            <div className="members-row__viber-fact">
              <dt>{t('admin.memberColumns.viber')}</dt> <dd>{one.viberPhone}</dd>
            </div>
          )}
        </dl>
      </td>
      <td className="members-row__basis">{basisCell}</td>
      <td className="members-row__seasons" id={`${own}-seasons`}>
        {/* On a telephone the open row names the list, as the draft draws it; a desktop has the column's head. */}
        <span className="members-row__label">{t('admin.memberColumns.seasons')}</span>
        <MemberSeasons one={one} onAsk={setAsking} />
      </td>
      <td className="members-table__options">
        <span className="members-actions">
          {/* „IZMENI PODATKE", A LINK AND NOT A BUTTON: it goes to a page, the card „Podaci" of his profile,
              at the address the profile has where the public list carries him, and by the number alone
              where it does not (a member whose fee has lapsed, whose card the administration still opens,
              `CompetitorData.tsx`). */}
          <ActionLink
            symbol={SYMBOL.pencil}
            word={t('admin.editMember')}
            name={t('admin.editMemberNamed', { name: whose })}
            className="entity-open"
            to={
              listed === undefined
                ? `/${locale}/takmicar/${one.memberNumber}${THE_DATA}`
                : `${profilePath(listed, locale)}${THE_DATA}`
            }
          />
          <ActionButton
            symbol={SYMBOL.banknote}
            word={t('admin.recordPayment')}
            className="entity-open"
            disabled={!mayPay}
            onClick={() => setAsking({ act: 'pay' })}
          />
          <ActionButton
            symbol={SYMBOL.undo}
            word={t('admin.cancelMembership')}
            className="entity-open"
            aria-disabled={basis === undefined ? true : undefined}
            onClick={() => {
              if (basis !== undefined) {
                setAsking({ act: 'cancel', basis, season })
              }
            }}
          />
          {/* THE ENVELOPE STANDS ON EVERY ROW, so the symbols keep their places (owner, 25.10.2026), and is
              switched off for real where no invitation is due, the shape of „Upiši uplatu" beside it: out of
              the order of focus, its box seen by the pointer only. Its name stays „Pošalji novu pozivnicu"
              either way; what the box says where it cannot act is why not („Član je već postavio lozinku.").

              The symbol is written as the same choice as the word, three times the envelope, and that is
              `components/actionSymbols.test.ts` and not style: it reads a word and its symbol only where the
              two are the same shape, and holds every word to the symbol the owner's map gives it. */}
          <ActionButton
            symbol={invitable ? SYMBOL.envelope : unreachable ? SYMBOL.envelope : SYMBOL.envelope}
            word={t(invitable ? 'admin.sendNewInvitation' : unreachable ? 'admin.invitationNoAccount' : 'admin.invitationNotNeeded')}
            name={t('admin.sendNewInvitation')}
            className="entity-open"
            disabled={!invitable}
            onClick={invite}
          />
          <ActionButton
            symbol={SYMBOL.cross}
            word={t('admin.form.delete')}
            name={t('admin.form.deleteNamed', { name: whose })}
            className="entity-open entity-delete members-actions__delete"
            onClick={() => setAsking({ act: 'delete' })}
          />
          {/* THE ARROW AT THE END OF THE ROW OF A TELEPHONE (owner, 28.11.2026, O3 and the approved draft), the shape
              of the queue of results (`ReviewQueue.tsx`): it opens the country, the mark Viber and the list of
              seasons, named by the row so a reader's list of controls tells the rows apart. Not drawn from the
              width of the table up, where the row carries all of it (`AdminMembers.css`). */}
          <ActionButton
            symbol={opened ? SYMBOL.up : SYMBOL.down}
            word={t(opened ? 'verification.foldCard' : 'verification.openCard')}
            name={t(opened ? 'verification.foldCardNamed' : 'verification.openCardNamed', { name: whose })}
            className="button button--secondary members-row__toggle"
            aria-expanded={opened}
            aria-controls={`${own}-town ${own}-seasons`}
            onClick={onFold}
          />
        </span>
        <div className="activate__said" role="status">
          {refused === null ? null : <ServerSaid answer={refused.answer} refusals={refused.refusals} numbers={refused.numbers} />}
        </div>
        {asking === null ? null : question(asking)}
      </td>
    </tr>
  )
}
