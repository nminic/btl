import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Prompt } from '../../components/Prompt'
import { Resource } from '../../components/Resource'
import type { MembershipDue, Outstanding } from '../../data/types'
import { usePaymentsDue } from '../../data/useResource'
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
import { matching } from './paymentSearch'
import { QueueMeta } from './QueueMeta'
import {
  STATEMENTS,
  statementToSend,
  takenIn,
  whatWaits,
  setAsideAt,
  WHEN_SETTING_A_LINE_ASIDE,
  WHEN_TAKING_A_STATEMENT,
  WHY_IT_WAITS,
  type Candidate,
  type StatementLine,
  type Taken,
} from './statement'
import { QUEUE } from './queues'
import { dropWhatActiveMoves } from './whatActiveMoves'
import '../member/Member.css'
import './Activation.css'
import './Verification.css'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionButton, ActionLink } from '../../components/ActionButton'
import { OVER_THE_MEMBERS, THE_DATA } from '../profile/whoReadsTheData'
import { useMay } from './rights'
import { unnumberedDataPath } from '../../app/routes'
import { clearResourceCache } from '../../data/client'
import { DeletionSaid } from './DeletionSaid'
import { TableBar } from '../../components/TableBar'
import { MemberChoice } from '../event/MemberChoice'
import { choiceOf, choiceSaid, type ChoiceSaid } from './statementChoice'

/** Where the search box is, so its label points at it. */
const SEARCH_ID = 'payments-search'

/** The heading of the statement's box and the heading of who is not a member yet, which the two links of a
 *  telephone lead to and the two tables are named by. */
const STATEMENT_HEADING = 'statement-heading'
const DUE_HEADING = 'payments-due-heading'

/**
 * WHERE A REGISTRATION IS DELETED: by `competitor.id`, the key this row already holds and the pencil
 * beside it already leads by (`ARegistrationIsDeletedApi`, the address of the data without its last
 * segment). A key the server served, never typed, so nothing in it is anybody's to spell.
 */
function registrationAt(competitorId: number): string {
  return `/api/members/unnumbered/${competitorId}`
}

/**
 * WHAT THE STATEMENT BOX LAST SAID, held by the screen and not by the box, because a statement that
 * booked a payment remounts the list the box stands in (`Payments` below) and the sentence about what
 * it booked must outlive that.
 */
type StatementSaid =
  | { said: 'wrongKind' }
  | { said: 'taking'; name: string }
  | { said: 'taken'; taken: Taken }
  | { said: 'notUnderstood' }
  | { said: 'refused'; answer: Exclude<Answer, { got: 'done' }> }

/**
 * A ROW OPENED FROM A LINE OF A STATEMENT (owner, 25.10.2026, PDL „Učitavanje izvoda: dva odgovora od
 * 25.10.2026"): „Potvrdi" „otvara postojeći red predloženog člana na Uplatama, sa već upisanim iznosom sa
 * stavke; knjiženje ide kroz isti prozor kao i ručna uplata". So the line is carried to the member's row
 * and nothing is booked from the line itself.
 */
type Opened = { line: StatementLine; competitorId: number }

/**
 * THE BANK STATEMENT, READ BY THE SERVER (owner, 24.10.2026, PDL „Učitavanje izvoda iz banke na ekranu
 * Uplate").
 *
 * <p>„Server iz PDF izvoda (AIK banka, račun 105-0000000003284-71) čita svaku uplatu koja potražuje"; a
 * payment whose reference names the member and the season with exactly the expected amount „se
 * evidentira sama", and everything else „ide na ručnu potvrdu". So this box sends the file and says what
 * the server did with it, and the list under it shows every payment of every statement that still
 * waits, with whom it may be about. A line that waits is settled by the row of its member below, which
 * its „Potvrdi" opens (`WaitingLine`).
 *
 * <p>It refuses anything that is not a PDF by reading the first five bytes rather than by believing
 * what the operating system called the file, and sends nothing in that case. A statement saved without
 * a type is still a statement, and anything at all renamed to `.pdf` is still not one; only the file
 * itself knows. The server reads the file again in any case, and refuses what is not a statement of
 * this account in its own words.
 */
function Statement({
  said,
  onSaid,
  onBooked,
  due,
  onOpen,
}: {
  said: StatementSaid | null
  onSaid: (said: StatementSaid) => void
  /** Called when a statement booked a payment, so the list of who owes is read again. */
  onBooked: () => void
  /** Who owes this season, the rows a waiting payment can be confirmed on. */
  due: MembershipDue[]
  /** „Potvrdi": the member's row is opened with the line's amount written in. */
  onOpen: (opened: Opened) => void
}) {
  const { locale, t } = useI18n()
  /* WHAT WAITS, read as the box mounts, which is also after every statement that booked something,
     because that remounts it. Null while it is read and when it could not be. */
  const [waiting, setWaiting] = useState<StatementLine[] | null>(null)
  /* THE LINES DRAWN BY THEIR ID, so the arrows and a line set aside can give another one the focus (the arrows of the
     queue of results, `ReviewQueue.tsx`). */
  const lineElements = useRef(new Map<number, HTMLTableRowElement>())
  const listed = useRef<number[]>([])
  /** The line to give the focus to once it is drawn: the one after the line set aside, or before it for the last. */
  const [focusLine, setFocusLine] = useState<number | null>(null)

  const lineFor = (id: number) => (row: HTMLTableRowElement | null): void => {
    if (row === null) {
      lineElements.current.delete(id)
    } else {
      lineElements.current.set(id, row)
    }
  }

  useEffect(() => {
    if (focusLine !== null) {
      /* Only where the focus went with the line, which is the body once the element that held it has left. */
      if (document.activeElement === document.body) {
        lineElements.current.get(focusLine)?.focus()
      }

      setFocusLine(null)
    }
  }, [focusLine])

  /**
   * THE ARROWS BETWEEN THE LINES (owner, 29.11.2026: kretanje strelicama od reda do reda, built with the queue of
   * results; O11: on this screen NO KEY OF ONE LETTER, so neither J nor K nor any other, and no Home or End). Heard
   * from the line and from its buttons, never from the box of a member, which takes the arrows itself: the box of a member opens and
   * walks its own list with them (`MemberChoice.tsx`), and one press must not also move the line. No end wraps.
   */
  const onLineKey = (pressed: KeyboardEvent<HTMLTableRowElement>, id: number): void => {
    if (pressed.altKey || pressed.ctrlKey || pressed.metaKey || pressed.shiftKey) {
      return
    }

    const step = pressed.key === 'ArrowDown' ? 1 : pressed.key === 'ArrowUp' ? -1 : 0

    if (step === 0 || pressed.target instanceof HTMLInputElement) {
      return
    }

    pressed.preventDefault()
    lineElements.current.get(listed.current[listed.current.indexOf(id) + step] ?? -1)?.focus()
  }

  /** After a line is set aside: read the list again, and hand the focus to the line after it, or before it. */
  const afterSettingAside = (id: number): void => {
    const at = listed.current.indexOf(id)
    const heir = listed.current[at + 1] ?? listed.current[at - 1] ?? null

    void whatWaits().then((lines) => {
      setWaiting(lines)
      setFocusLine(heir)
    })
  }

  useEffect(() => {
    let active = true

    void whatWaits().then((lines) => {
      if (active) {
        setWaiting(lines)
      }
    })

    return () => {
      active = false
    }
  }, [])

  async function look(file: File | undefined) {
    if (file === undefined) {
      return
    }

    const opening = await file.slice(0, 5).text()

    if (opening !== '%PDF-') {
      onSaid({ said: 'wrongKind' })

      return
    }

    onSaid({ said: 'taking', name: file.name })

    const answer = await askTheServer(STATEMENTS, statementToSend(file))

    if (answer.got !== 'done') {
      onSaid({ said: 'refused', answer })

      return
    }

    const taken = takenIn(answer.body)

    if (taken === null) {
      onSaid({ said: 'notUnderstood' })

      return
    }

    onSaid({ said: 'taken', taken })

    /* A STATEMENT THAT BOOKED SOMETHING CHANGES WHO OWES, so the list is read again the way an
       activation reads it again (`onActivated`), and that remount reads what waits as well. One that
       booked nothing only adds to what waits. */
    if (taken.bookedNow > 0) {
      onBooked()
    } else {
      setWaiting(await whatWaits())
    }
  }

  /** A member as the list under the box writes one: the name, the number when he has one, the town. */
  const whose = (one: Candidate): string =>
    one.memberNumber === ''
      ? t('review.statement.candidateWithoutNumber', {
          whose: `${one.firstName} ${one.lastName}`,
          city: one.city,
        })
      : t('review.statement.candidate', {
          whose: `${one.firstName} ${one.lastName}`,
          number: one.memberNumber,
          city: one.city,
        })

  listed.current = waiting === null ? [] : waiting.map((one) => one.id)

  return (
    <section className="statement" aria-labelledby={STATEMENT_HEADING}>
      {/* ONE HEADING AND THE BUTTON AT THE END OF ITS ROW (the plan of administration, 8.2, approved with the
          drafts on 28.11.2026: „dugme „Izaberi PDF izvoda” prelazi u traku, desno od naslova celine”). The heading
          is the list that waits, with its count, once the list has been read; until then, and where it could not
          be read, it is the box's own name, so the button never stands under no heading at all. */}
      <TableBar
        action={
          <label className="statement__pick">
            <span className="button button--secondary">{t('review.statement.choose')}</span>
            <input
              type="file"
              accept="application/pdf"
              className="visually-hidden"
              onChange={(event) => void look(event.target.files?.[0])}
            />
          </label>
        }
      >
        <h2 className="profile__section statement__heading" id={STATEMENT_HEADING} tabIndex={-1}>
          {waiting === null ? (
            t('review.statement.title')
          ) : (
            <>
              {t('review.statement.waitingTitle')} <span className="profile__count">{waiting.length}</span>
            </>
          )}
        </h2>
      </TableBar>

      {/* One region, always on the page, and only its text changes. A region that is added to the
          page together with its text is one that a screen reader often misses, because there was
          nothing there to be watching. */}
      <p
        className={said?.said === 'wrongKind' ? 'member__note statement__refused' : 'member__note'}
        role="status"
      >
        {said === null ? '' : statementSentence(said, t)}
      </p>

      {said?.said === 'refused' ? (
        <ServerSaid answer={said.answer} refusals={WHEN_TAKING_A_STATEMENT} />
      ) : null}

      {said?.said === 'taken' ? (
        <ul className="statement__settled">
          {said.taken.lines.flatMap((one) =>
            one.member === null || one.state === 'waiting'
              ? []
              : [
                  <li key={one.id}>
                    {one.state === 'booked'
                      ? t('review.statement.bookedLine', {
                          whose: whose(one.member),
                          amount: `${money(one.amount, locale)} ${one.currency}`,
                        })
                      : t('review.statement.alreadyLine', {
                          whose: whose(one.member),
                          season: one.season,
                        })}
                  </li>,
                ],
          )}
        </ul>
      ) : null}

      {waiting === null ? null : (
        <>
          {waiting.length === 0 ? (
            <p className="profile__empty">{t('review.statement.waitingNone')}</p>
          ) : (
            <div className="table-scroll">
              <table
                className="table table--compact statement__lines"
                aria-labelledby={STATEMENT_HEADING}
                /* THE LONGEST MEMBER WRITTEN INTO A BOX BEFORE ANYBODY TOUCHES IT, IN LETTERS, so the box of a
                   member on a desktop is wide enough to show him whole (the review of the drafts, 28.11.2026:
                   „Predložen član je unapred upisan i ime mu se ne skraćuje"), counted the way the box of a team
                   counts its longest name (`.member-choice--fitted`, `MemberChoice.css`). Asked of the same
                   function the boxes are filled by (`statementChoice.ts`, `first`), so the count and what stands
                   in the boxes cannot part; two namesakes write in nobody. */
                style={{
                  '--statement-widest': Math.max(
                    0,
                    ...waiting.map((one) => {
                      const first = choiceOf(one, due, whose).first

                      return first === null ? 0 : whose(first).length
                    }),
                  ),
                }}
              >
                <thead>
                  <tr>
                    <th scope="col">{t('review.statement.columns.payer')}</th>
                    <th scope="col">{t('review.statement.columns.purpose')}</th>
                    <th scope="col">{t('review.statement.columns.amount')}</th>
                    <th scope="col">{t('review.statement.columns.why')}</th>
                    <th scope="col">{t('review.statement.columns.suggestion')}</th>
                    <th scope="col">{t('review.statement.columns.act')}</th>
                  </tr>
                </thead>
                <tbody>
                  {waiting.map((one) => (
                    <WaitingLine
                      key={one.id}
                      one={one}
                      whose={whose}
                      due={due}
                      onOpen={onOpen}
                      onSetAside={() => afterSettingAside(one.id)}
                      rowRef={lineFor(one.id)}
                      onLineKey={(pressed) => onLineKey(pressed, one.id)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  )
}

/** The one sentence the box says about the last thing it did, for every state but a refusal. */
function statementSentence(
  said: StatementSaid,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  switch (said.said) {
    case 'wrongKind':
      return t('review.statement.wrongKind')
    case 'taking':
      return t('review.statement.taking', { name: said.name })
    case 'notUnderstood':
      return t('review.statement.notUnderstood')
    case 'refused':
      /* SAID BY `ServerSaid` BESIDE THIS REGION, in the route's own words. */
      return ''
    case 'taken':
      return t('review.statement.taken', {
        number: said.taken.number,
        dated: formatNumericDate(said.taken.dated),
        booked: said.taken.bookedNow,
        waiting: said.taken.lines.filter((one) => one.state === 'waiting').length,
        already: said.taken.lines.filter((one) => one.state === 'alreadyRecorded').length,
      })
  }
}

/**
 * ONE PAYMENT OF A STATEMENT THAT WAITS, with everything the statement printed about it, whom it may be
 * about, and the two things the owner can do with it (owner, 25.10.2026, PDL „Učitavanje izvoda: dva
 * odgovora od 25.10.2026"):
 *
 * <p><b>„Potvrdi"</b> opens the member's row with the line's amount written in, and the booking goes
 * through that row's own question (manjak, balans, višak), never from here. It stands on every line that
 * waits, with a reference or without (coordinator, 25.10.2026). Since 28.11.2026 it is ONE tick beside ONE
 * box of a member (O9: „predlog po imenu i „Drugi član” postaju jedan izbor člana sa jednom kvačicom
 * „Potvrdi”"): the suggested member who owes is in the box to begin with, anybody else who owes can be chosen
 * in it, and the words under it say which of the two it holds (`statementChoice.ts`). A member who pays in
 * euro is not offered: the line is dinars, and the route refuses it anyway (`theMemberDoesNotPayInDinars`).
 *
 * <p><b>„Nije članarina"</b> closes the line without a booking, and the server keeps who and when.
 */
function WaitingLine({
  one,
  whose,
  due,
  onOpen,
  onSetAside,
  rowRef,
  onLineKey,
}: {
  one: StatementLine
  whose: (one: Candidate) => string
  due: MembershipDue[]
  onOpen: (opened: Opened) => void
  onSetAside: () => void
  /** The line's own element, so the arrows can reach it. */
  rowRef: (row: HTMLTableRowElement | null) => void
  onLineKey: (pressed: KeyboardEvent<HTMLTableRowElement>) => void
}) {
  const { locale, t } = useI18n()
  /* THE ONE LIST AND WHO IS IN IT BEFORE ANYBODY TOUCHES THE LINE (`statementChoice.ts`). Read off THIS line's
     own suggestion, so a member suggested for one line is never the first choice of another. */
  const choice = choiceOf(one, due, whose)
  const [typed, setTyped] = useState(() => (choice.first === null ? '' : whose(choice.first)))
  /* WHOM THE BOX HOLDS: the suggested member to begin with, and nobody from the moment a name is typed until one
     is chosen from the list, as on the panel of a team (`TeamMembers.tsx`), so a half typed name opens nobody. */
  const [chosen, setChosen] = useState<number | null>(() => choice.first?.competitorId ?? null)
  /* THE LINE'S OWN DETAILS, OPEN OR SHUT, on a telephone only (the draft approved on 28.11.2026: „Strelica na kraju
     otvara samo podatke koji ne staju u dva reda”). Each line its own: opening one opens no other. */
  const [open, setOpen] = useState(false)
  const [refused, setRefused] = useState<Exclude<Answer, { got: 'done' }> | null>(null)
  /* ONE REQUEST AT A TIME FROM THIS LINE, the ref `Row` keeps and for its reason: a second press fired
     before the render the first would cause must find the first still out. */
  const outstanding = useRef(false)
  const [settingAside, setSettingAside] = useState(false)

  /* ALREADY RECORDED, AND STILL HERE (owner, 26.10.2026): „ostaje na spisku sa oznakom „Već evidentirano"
     i dugmetom „Nije članarina"". Nothing to book, so no choice of a member and no „Potvrdi"; only the closing. */
  const recorded = one.state === 'alreadyRecorded' ? one.member : null
  const boxId = `line-member-${one.id}`
  const saidId = `line-member-said-${one.id}`
  const detailsId = `line-details-${one.id}`
  /* WHOM „POTVRDI" OPENS, read off the same list the box offers, so it can only ever be somebody the box shows. */
  const opens = choice.offered.find((offered) => offered.id === String(chosen))
  const said = choiceSaid(one, choice, chosen)
  const onTheStatement = t('review.statement.onTheStatement', {
    number: one.statement,
    dated: formatNumericDate(one.dated),
  })

  async function setAside() {
    if (outstanding.current) {
      return
    }

    outstanding.current = true
    setSettingAside(true)

    try {
      const answer = await askTheServer(setAsideAt(one.id), {})

      if (answer.got === 'done') {
        setRefused(null)
        onSetAside()

        return
      }

      setRefused(answer)
    } finally {
      outstanding.current = false
      setSettingAside(false)
    }
  }

  return (
    <tr
      ref={rowRef}
      className={open ? 'statement__line statement__line--open' : 'statement__line'}
      /* TAB STAYS AS IT WAS, IN BOTH DIRECTIONS (owner, 04.12.2026: „Tab ostaje kakav je"): the line is no stop of Tab,
         only the target of an arrow, which `-1` makes it, and every control of every line stays in the order of Tab.
         A line that took `0` once a control in it was focused made Shift+Tab stop on the line itself (review of PR 870). */
      tabIndex={-1}
      onKeyDown={onLineKey}
    >
      {/* THE PAYER WHOLE, on two lines where one does not hold him, because he is how a moderator knows who
          paid (the review of the drafts, 28.11.2026: „uplatilac se ne skraćuje"). */}
      <td className="statement__payer">{one.payer}</td>

      {/* THE PURPOSE CUT TO AN ELLIPSIS ON A DESKTOP, and the number of the statement in its title (the same
          review: „Tri tačke dobija svrha, a broj izvoda prelazi u title"). Every word of it is still in the cell,
          so a screen reader reads it whole, and on a telephone the arrow of the line shows it whole. */}
      <td className="statement__purpose" id={detailsId} title={`${one.purpose}\n${onTheStatement}`}>
        <span className="statement__clip">{one.purpose}</span>
        <span className="statement__clip statement__under">
          {one.reference === '' ? null : (
            <span className="statement__part">{t('review.statement.reference', { reference: one.reference })}</span>
          )}
          {one.paymentCode === '' ? null : (
            <span className="statement__part">{t('review.statement.paymentCode', { code: one.paymentCode })}</span>
          )}
          {one.payerAccount === '' ? null : (
            <span className="statement__part">
              {t('review.statement.payerAccount', { account: one.payerAccount })}
            </span>
          )}
        </span>
        <span className="statement__onthe">{onTheStatement}</span>
      </td>

      <td className="statement__amount">{`${money(one.amount, locale)} ${one.currency}`}</td>

      <td className="statement__why">
        {recorded === null
          ? t(WHY_IT_WAITS[one.waitsBecause] ?? 'review.statement.why.notBooked')
          : t('review.statement.alreadyLine', { whose: whose(recorded), season: one.season })}
      </td>

      <td className="statement__choice">
        {recorded !== null ? (
          whose(recorded)
        ) : (
          <>
            {/* THE ONE CHOICE (O9), a box that takes typing because the list is everybody who owes, and the
                portal's box of a member that takes typing is this one (`event/MemberChoice.tsx`). The label is
                not seen: the column says what the box is for, over every line. */}
            <label htmlFor={boxId} className="visually-hidden">
              {t('review.statement.member')}
            </label>
            <MemberChoice
              id={boxId}
              name={boxId}
              value={typed}
              suggestions={choice.offered}
              invalid={false}
              describedBy={saidId}
              onType={(next) => {
                setTyped(next)
                setChosen(null)
              }}
              onChoose={(picked) => {
                setTyped(picked.value)
                setChosen(Number(picked.id))
              }}
            />
            {/* WHERE THE MEMBER IN THE BOX CAME FROM (O9: „ispod „predlog po imenu uplatioca” ili „drugi
                član”"), read off whom the box holds (`statementChoice.ts#choiceSaid`). */}
            <div className="statement__said" id={saidId}>
              {said.said === 'onlyUnoffered' ? null : <p>{choiceSentence(said, t)}</p>}
              {/* AND WHOM THE LINE SUGGESTS WHO CANNOT BE CHOSEN, by name, as the column „Predlog" named every
                  suggested member until 28.11.2026: a member who holds the season already, or pays in euro. */}
              {choice.unoffered.map((candidate) => (
                <p key={candidate.competitorId}>
                  {t('review.statement.choice.unoffered', { whose: whose(candidate) })}
                </p>
              ))}
            </div>
          </>
        )}
      </td>

      <td className="statement__decide">
        <div className="statement__act">
          {recorded !== null ? null : (
            /* THE ONE TICK „POTVRDI" (O9), which OPENS the member's row with the line's amount written in and
               books nothing (owner, 26.11.2026: „otvara članov red sa upisanim iznosom"), and its tip says so
               (the review of the drafts, 28.11.2026: „oblačić to mora reći"). Named for the member it opens, so
               the word and the man are both in the name; off while nobody is chosen (owner, 26.11.2026:
               „neaktivno dok član nije izabran"). No key of its own on the keyboard: on this screen nothing is
               pressed by one key (O11). */
            <ActionButton
              symbol={SYMBOL.check}
              word={t('review.statement.confirmTip')}
              name={opens === undefined ? undefined : t('review.statement.confirmFor', { whose: opens.said })}
              className="button"
              disabled={opens === undefined}
              onClick={opens === undefined ? undefined : () => onOpen({ line: one, competitorId: Number(opens.id) })}
            />
          )}

          <ActionButton
            symbol={SYMBOL.cross}
            word={t('review.statement.setAside')}
            className="button button--secondary"
            aria-disabled={settingAside ? true : undefined}
            onClick={() => void setAside()}
          />

          {/* THE ARROW OF THE LINE, drawn on a telephone only, where the purpose, the code, the account and the
              statement do not stand in a column of their own. */}
          <ActionButton
            symbol={open ? SYMBOL.up : SYMBOL.down}
            word={open ? t('review.statement.detailsHide') : t('review.statement.detailsShow')}
            className="button button--secondary statement__more"
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={() => setOpen((was) => !was)}
          />
        </div>

        <div className="activate__said" role="status">
          {refused === null ? null : <ServerSaid answer={refused} refusals={WHEN_SETTING_A_LINE_ASIDE} />}
        </div>
      </td>
    </tr>
  )
}

/** The words under the box of a member, for every state `choiceSaid` names that has words of its own. */
function choiceSentence(
  said: Exclude<ChoiceSaid, { said: 'onlyUnoffered' }>,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  switch (said.said) {
    case 'byName':
      return t('review.statement.choice.byName')
    case 'byReference':
      return t('review.statement.choice.byReference')
    case 'another':
      return t('review.statement.choice.another')
    case 'none':
      return t('review.statement.choice.none')
    case 'notChosen':
      return said.source === 'byName'
        ? t('review.statement.choice.byNameNotChosen')
        : t('review.statement.choice.byReferenceNotChosen')
    case 'severalNotChosen':
      return t('review.statement.choice.severalNotChosen', { count: said.count })
  }
}

/**
 * ONE ROW OF THE OWNER'S SPECIFICATION, AND ITS OWN STATE.
 *
 * <p><b>A component per row rather than one table holding a record of what is typed where, and
 * that is the axis „one row's typing must not be another row's" answered by construction.</b>
 * A `Record` keyed by competitor would answer it too and would answer it by remembering to; a
 * component cannot share what it does not have. Six rows on the screen and a moderator working
 * down a bank statement is exactly the case where one number appearing under the wrong name
 * books one man's money to another.
 *
 * <p><b>WHAT THE ROW CARRIES IS THE OWNER'S OWN LIST</b> (PDL section 19, dictated 27.09.2026),
 * beside the competitor's data and the „Aktiviraj" button: the label „Ocekivan iznos: IZNOS",
 * an empty field with the currency marked beside it, and a tick box „ukljuci balans (iznos
 * balansa)" which is ticked to begin with and carries the amount in its own label.
 */
function Row({
  one,
  season,
  onActivated,
  onDeleted,
  onNotDeleted,
  fromTheLine = null,
}: {
  one: MembershipDue
  /** For the prompt's own heading, so a question names the year it is about rather than leaving
   *  the moderator to look for it behind the sheet. Off the answer, never off a clock. */
  season: number
  onActivated: () => void
  /** The registration on this row was deleted; the screen says so and reads the list again. */
  onDeleted: () => void
  /** The server refused the deletion of this row (owner, 24.11.2026): the list is read again at once, and
   *  says nothing of a deletion, because none happened. */
  onNotDeleted: () => void
  /** The line of a bank statement this row was opened from by „Potvrdi" (owner, 25.10.2026): its
   *  amount is written into the field and the booking names it. Null for a row nobody opened. */
  fromTheLine?: StatementLine | null
}) {
  const { locale, t } = useI18n()
  const may = useMay()
  const mayCorrect = may(OVER_THE_MEMBERS)
  /* EMPTY, OR WHAT ARRIVED ON THE LINE THE ROW WAS OPENED FROM: „sa već upisanim iznosom sa stavke". */
  /* IN WHOLE DINARS, ROUNDED DOWN, which is the owner's of 26.10.2026: „Stavka izvoda sa parama (npr.
     4.200,50) knjiži se kroz „Potvrdi" zaokruženo nadole na cele dinare (4.200); pare se ne prate." */
  const [typed, setTyped] = useState(() =>
    fromTheLine === null ? '' : String(Math.floor(fromTheLine.amount)),
  )
  /* TICKED TO BEGIN WITH, which is the owner's own word: „podrazumevano stiklirana". Held as its
     own state rather than derived from the balance, because a moderator clearing it over a
     member who HAS money is exactly cases 3b and 6. */
  const [including, setIncluding] = useState(true)
  const [asking, setAsking] = useState<Question | null>(null)
  /**
   * WHAT THE SERVER SAID AND WHICH DOOR SAID IT, held together as one value.
   *
   * <p><b>The map has to come with the answer rather than be chosen where it is drawn, because
   * this row now knocks on TWO doors and they name different reasons.</b> `POST /api/payments`
   * names nine and `POST /api/memberships` seven, and only four of the sixteen are spelt the
   * same. Picking the map at the point of drawing would mean asking again which door had been
   * used, from state that has since moved on; carried with the answer, the pair cannot come
   * apart. The one this would get wrong is exactly the four that overlap - they would look right
   * under either map - so the mistake would hide in the half that agrees.
   */
  const [refused, setRefused] = useState<{
    answer: Exclude<Answer, { got: 'done' }>
    refusals: Record<string, string>
  } | null>(null)
  /**
   * WHETHER A REQUEST THIS ROW STARTED IS STILL OUT WITH THE SERVER, so a second press before
   * the first has answered cannot send a second identical body.
   *
   * <p><b>A ref rather than the state beside it, `PendingQueue.tsx`'s own `outstanding` and
   * `ProposeTeam.tsx`'s guard both taken as the precedent</b> - both give the same reason: a
   * value `activate` sets is not visible to a second click fired before the render it would
   * cause, and two clicks fired without waiting are exactly what a double press is. Checked at
   * both doors that can start a request from this row - the button below and the prompt's own
   * choice - the same way `PendingQueue.tsx` checks it at its two doors.
   *
   * <p><b>Why this one outstanding matters more than either precedent's.</b> Neither guards
   * against resending a form or a decision the server can be asked about again; this guards a
   * member number, and `nextval('member_number_seq')` never gives one back. Two requests in the
   * air at once both pass „is there a membership already", both draw a number, and the loser
   * fails on `membership_one_a_season` - so the number it drew is spent for nothing (PDL section 19,
   * „Aktivacija trosi clanski broj nepovratno").
   */
  const outstanding = useRef(false)
  /** The same fact as a render can see, so the row's own button can say out loud that it
   *  cannot act while ITS OWN request is out (`aria-disabled` below, told off rather than
   *  switched off - `PendingQueue.tsx`'s „Odobri" keeps the same shape for the same reason: a
   *  control that leaves the row takes the keyboard with it). */
  const [activating, setActivating] = useState(false)
  /** Whether the sheet „Obriši prijavu?" is open over this row. */
  const [deleting, setDeleting] = useState(false)

  const read = typedIn(typed)
  /* DECIDED ONCE, HERE, and the button's disabling, its press and the question all read this one
     answer. It carries the body of every request this row could send, so nothing below assembles
     one: `activation.ts#sending` is where „which number goes into which field" is decided, and a
     test can ask it without mounting a row. */
  const press = sending(one, read, including, fromTheLine === null ? null : fromTheLine.id)
  /**
   * THE TWO THINGS A PRESS CAN DO, NARROWED HERE IN THE RENDER AND NEVER IN THE HANDLER.
   *
   * <p><b>That is not a matter of taste, and the 100 per cent threshold is what decides it.</b> A
   * native `disabled` button fires no click, so any test of `'nothing'` written INSIDE the handler
   * is a branch nothing can reach - which is what the comment on the button below records as
   * having been found once already. Here it is reachable in every direction, because every state
   * of a row really is rendered: a field that cannot be read renders `'nothing'`, his case 1
   * renders `'sends'`, his case 6 renders a question.
   *
   * <p>Exactly one of the two is ever set, which is what makes the handler a pair of lines rather
   * than a second reading of the row.
   */
  const sendsAtOnce: Sending | null = press.press === 'sends' ? press.sending : null
  const question: Question | null =
    press.press === 'nothing' || press.press === 'sends' ? null : press

  const amountId = `paid-${one.competitorId}`
  const balanceId = `balance-${one.competitorId}`
  const wrongId = `wrong-${one.competitorId}`

  /** The amount and the currency together, which is how both of the numbers on this row are
   *  written: „4.800 RSD". The precedent is `pages/member/Membership.tsx`, which writes the
   *  same pair for the member's own side of this. */
  const inHisCurrency = (amount: number): string => `${money(amount, locale)} ${one.currency}`

  /**
   * @param what the whole request, address and body together, as `activation.ts#sending` built it.
   *             <b>Taken whole rather than as a ground</b>, which is what it used to take: there
   *             is more than one door now, and a function taking the pieces is a function that can
   *             send one door's body to the other.
   */
  async function activate(what: Sending) {
    /* SET BEFORE ANYTHING BELOW AWAITS ANYTHING, the same order `PendingQueue.tsx#approveAll`
       keeps and for the same reason: a second call reading this after the first has already set
       it is what makes the guard at both doors below mean anything. Reset in `finally`, so a
       route that rejects outright still lets the next press in (VISOK 1, review of PR 411). */
    outstanding.current = true
    setActivating(true)

    try {
      const answer = await askTheServer(what.to, what.body)

      /* CLOSED HERE, ONCE THE SERVER HAS ANSWERED, AND NOT BEFORE. This used to be the first
         line of the function, closing the sheet before anything was asked - which is what a
         sonde holding the answer unresolved found: the row's own button was not disabled either,
         so a second "Aktiviraj" reopened this same question while the first was still in the
         air, and a second „Da" sent a second, identical body. Moved here, the sheet stays up for
         exactly as long as `activating` keeps the button below from reopening it - and, since
         02.10.2026, as long as `activating` keeps the sheet's OWN buttons and Escape from putting
         it away: it is handed to `Prompt` as `working`, and the sheet closes here and nowhere
         else once a request is out. */
      setAsking(null)

      if (answer.got === 'done') {
        setRefused(null)
        onActivated()

        return
      }

      /* AND THE ROW STAYS EXACTLY WHERE IT WAS, which is the owner's rule over the whole of his
         specification: „Odluka NE ni ovde niti u ostatku opisa funkcionalnosti ne brise red iz
         tabele za aktivaciju, samo odlaze odluku dok se stvari ne rese van portala." A refusal is
         the same shape - nothing was written, so nothing about the row has changed - and the one
         refusal this screen cannot see coming is `nothingWouldComeOffTheBalance`, for the reason
         `activation.ts` sets out.

         AND THE MAP COMES OFF THE ADDRESS THAT WAS ACTUALLY CALLED, never off the state of the
         row. The field and the box can both be changed while a request is out, so a map worked
         out from them once the answer lands could belong to the other door - and the four reasons
         the two doors spell the same way would still read correctly, so the mistake would hide in
         the half that agrees. */
      setRefused({
        answer,
        refusals: what.to === MEMBERSHIPS ? WHEN_ACTIVATING : WHEN_BOOKING_A_PAYMENT,
      })
    } finally {
      /* Read at both doors before either starts a request (below, and `onChoose` where this is
         handed to `Asking`), so the next press is let through the moment this one has actually
         finished, whether it returned an answer or the route rejected it outright. */
      outstanding.current = false
      setActivating(false)
    }
  }

  /**
   * „OBRIŠI" ON THE SHEET: THE REGISTRATION GOES, AND WITH IT EVERYTHING OF HIS ON THE PORTAL (owner,
   * 23.11.2026, „Tom akcijom svi njegovi podaci nestaju sa portala").
   *
   * <p><b>THE SAME GUARD AS AN ACTIVATION, AND ON PURPOSE THE SAME REF</b>: a request this row started is
   * out, whichever of the two it was, and a second one may not follow it. Two presses of „Obriši" fired
   * before the render the first would cause are what a double press is, and the sheet's own refusal
   * (`Prompt`'s `working`) is state, which the second press does not see yet. The precedent is
   * `MemberRow.tsx#send`, the deletion of a member on the screen of the members.
   *
   * <p><b>A REFUSAL READS THE LIST AGAIN</b> (owner, 24.11.2026; it used to be said beside the row, in the
   * region the activation's refusals use). The route names no reason (every refusal is one 404,
   * `ARegistrationIsDeletedApi`), so there was no sentence to say that helped: the button is drawn only
   * where the server would let it through, and the one way to be refused from here is that something
   * changed in between, which a list read again shows by itself, with the button gone.
   */
  async function remove() {
    if (outstanding.current) {
      return
    }

    outstanding.current = true
    setActivating(true)

    try {
      const answer = await askTheServer(registrationAt(one.competitorId), {}, 'DELETE')

      setDeleting(false)

      /* THE ROW GOES WITH THE LIST, which the screen reads again, so nothing of this row is set. */
      if (answer.got === 'done') {
        onDeleted()

        return
      }

      /* AND THE LIST IS READ AGAIN AT ONCE (owner, 24.11.2026, PDL „Sitnice iz recenzije PR-a 815 i 811 i
         panela tima": „posle greške (prijava već obrisana ili postala član) lista uplata se odmah osvežava i
         dugme nestaje"). Every refusal of this route is one 404 and none names a reason, so the row on the
         screen is the one thing that is certainly out of date: the registration was deleted by somebody
         else, or the person became a member, and either way the list the server serves now no longer offers
         „Obriši" on it. The row remounts with the list, so nothing is set on it first.

         ONLY FOR THAT 404 (owner, 24.11.2026, second decision): any other failure (a 500, a connection that was
         cut, a 401) says nothing about the row, so the list is not read again for it and the old sentence
         stands beside the row, „Ništa nije sačuvano (greška …)". */
      if (answer.got === 'wrong' && answer.status === 404) {
        onNotDeleted()

        return
      }

      setRefused({ answer, refusals: {} })
    } finally {
      outstanding.current = false
      setActivating(false)
    }
  }

  return (
    <tr className="activate__row">
      <td className="activate__who">
        {one.firstName} {one.lastName}
        {/* Under the name because the owner named it as one of the three things he searches by,
            so a hit has to be confirmable by eye. Blank for most of this list, which since V16
            is the ordinary state of somebody who has registered and never paid. */}
        <span className="table__member-number">{one.memberNumber}</span>
      </td>
      {/* NO TOWN, by the owner's own words of 10.11.2026 (PDL, „Ekran Uplate: izmena podataka pre
          knjiženja i čišćenje reda"): „Obriši kolonu Mesto iz tabele". It stood here to tell two
          people of one name apart, and that reason is the owner's to weigh, not this row's: the
          pencil beside „Aktiviraj" now opens the man's data, where the town is. The server still
          serves it, because the list a bank statement offers names a man with his town
          (`Statement` above). */}

      {/* „Ocekivan iznos: IZNOS", the first thing on the owner's list. The currency is his
          country's and is never chosen. */}
      <td className="activate__expected">
        {/* THE COLUMN'S HEADING BESIDE THE FIGURE ON A TELEPHONE, where the head of the table is not drawn and the
            row is a block (the shape of `.table--races`, `Profile.css`); not drawn where the heading is. */}
        <span className="activate__label">{t('verification.expected')}</span>{' '}
        <span className="activate__figure">{inHisCurrency(one.expected)}</span>
      </td>

      <td className="activate__paid">
        {/* THE LABEL IS A SIBLING OF THE FIELD AND NOT ITS PARENT, AND THE CURRENCY IS IN THE
            LABEL'S OWN WORDS. Measured, not preferred: with the currency mark standing INSIDE the
            label, the label's text became „Uplaćeno EUR" whatever `aria-hidden` said about the
            mark, so the field had no name anybody could ask for by name - and a test querying it
            by label could not find it, which is the same thing a screen reader would report.

            AND THE CURRENCY BELONGS IN THE NAME rather than only beside the box. „Uplaćeno" alone
            leaves a reader who cannot see the mark typing an amount into a field whose currency he
            has not been told, on a screen where the other five rows may be in the other one. The
            mark stays as well, `aria-hidden`, because it is the same fact drawn for the eye where
            the eye is looking (WCAG 2.2 AA, 3.3.2). */}
        {/* AND THE LABEL IS NO LONGER SEEN, by the owner's words of 10.11.2026: „Obriši [...]
            besmislenu labelu Uplaćeno (RSD) iz svakog reda". The column's own heading says
            „Uplaćeno" once, over every row. The field keeps its name all the same (ADL A7, WCAG 2.2
            AA 4.1.2), derived on 10.11.2026 and written in the same PDL entry: a reader who cannot see
            the heading over the column is told what the field is and in which money, which is why
            the label is hidden rather than taken out. */}
        <div className="rankings__field">
          <label htmlFor={amountId} className="visually-hidden">
            {t('verification.paidIn', { currency: one.currency })}
          </label>
          <span className="activate__amount">
            <input
              id={amountId}
              className="activate__field"
              type="text"
              /* A NUMERIC KEYBOARD AND NOT `type="number"`, and the reason is measured rather
                 than stylistic: a number field silently reports an empty value for anything it
                 dislikes - so „nije unet" and „unet pogresno" would arrive here as one state, and
                 the owner's grid sends them to opposite places. (It also refused the comma this
                 portal writes amounts with in Serbian, which was the first reason until
                 10.10.2026.)

                 `numeric` AND NOT `decimal` since 10.10.2026: an amount is typed as a whole number,
                 without a dot or a comma (PDL, ODLUKA 02.10.2026, „Iznosi se unose kao celi
                 brojevi"), so the keyboard offers digits and no separator, which is what
                 `forms/FormRenderer.tsx` does for a number field the server keeps whole. */
              inputMode="numeric"
              autoComplete="off"
              /* WHERE THE KEYBOARD GOES WHEN „POTVRDI" OPENED THIS ROW (WCAG 2.2 AA, 2.4.3): the
                 button pressed has left with the list it stood in, and this field is what the next
                 look is for. */
              autoFocus={fromTheLine !== null}
              value={typed}
              aria-describedby={read.got === 'refused' ? wrongId : undefined}
              aria-invalid={read.got === 'refused' ? true : undefined}
              onChange={(event) => setTyped(event.target.value)}
            />
            {/* The currency beside the field, which is the owner's „Prazno polje sa oznakom
                valute pored njega". `aria-hidden` because the label already carries the same word,
                so read out it would be said twice about one field. */}
            <span className="activate__mark" aria-hidden="true">
              {one.currency}
            </span>
          </span>
        </div>

        {read.got === 'refused' ? (
          <p className="activate__wrong" id={wrongId}>
            {t('verification.amountNotRead')}
          </p>
        ) : null}
      </td>

      <td className="activate__balance-cell">
        {/* „Kucica „ukljuci balans (iznos balansa)"", with the amount in the label itself, which
            is the owner's own shape. Ticked to begin with. It is a real checkbox with a real
            label, so the space bar works and the words are the hit area. */}
        <label className="activate__balance" htmlFor={balanceId}>
          <input
            id={balanceId}
            type="checkbox"
            checked={including}
            /* THE BOX KEEPS THE WHOLE SENTENCE AS ITS NAME (ADL A7, the same derivation as the field
               above), and the amount that is seen beside it is part of that name, so a reader who
               says what he sees finds it (WCAG 2.2 AA 2.5.3). On the box itself rather than in the
               label, so the label holds nothing but what is seen. */
            aria-label={t('verification.includeBalance', { amount: inHisCurrency(one.balance) })}
            onChange={(event) => setIncluding(event.target.checked)}
          />
          {/* THE AMOUNT ALONE IS SEEN, by the owner's words of 10.11.2026: „reči "uključi balans" [ne]
              nego samo da piše koliki je balans i da ima checkbox pored". */}
          <span>{inHisCurrency(one.balance)}</span>
        </label>
      </td>

      {/* ONE CELL AND NEVER A CONDITIONAL ONE, which is why the refusal and the sheet stand in
          here beside the button. A row that grows a seventh cell when the server refuses is a
          row of a different width from the five above it, and a table whose rows disagree about
          that stops being navigable by a screen reader's own table commands. The sheet is
          `position: fixed`, so where it sits in the markup decides nothing about where it is
          drawn. */}
      <td className="activate__act">
        <span className="activate__actions">
          {/* THE PENCIL, BEFORE THE TICK: owner, 10.11.2026, „Dodaj ikonicu olovkice kao na redu
              članova, na poziciji pre štikle na kraju", and, chosen with the recommendation, it opens
              „istu formu kao na redu člana". So it is the `ActionLink` of the members' row, with its
              symbol, its word and its name, and it leads where that one leads for a member it has a
              number for (`MemberRow.tsx`, by the number alone, `CompetitorData.tsx` sends him on to his
              profile's address where there is one). Somebody with no number has no such address, and
              is led to the same form by his key (`UnnumberedMemberData.tsx`).

              DRAWN ONLY FOR WHOEVER MAY CORRECT THE DATA, which the owner chose to be the same people
              as today: „admin i moderator sa pravom nad članovima". A moderator holding only the
              payments works on this screen and is shown no pencil, rather than a link to a page that
              would turn him away (ADL A8: he is not to learn that the action is there). */}
          {mayCorrect ? (
            <ActionLink
              symbol={SYMBOL.pencil}
              word={t('admin.editMember')}
              name={t('admin.editMemberNamed', { name: `${one.firstName} ${one.lastName}` })}
              className="entity-open"
              to={
                one.memberNumber === ''
                  ? unnumberedDataPath(locale, one.competitorId)
                  : `/${locale}/takmicar/${one.memberNumber}${THE_DATA}`
              }
            />
          ) : null}
          <ActionButton
            symbol={SYMBOL.check}
            word={t('verification.activate')}
            className="button"
            /* DISABLED FOR THE ONE CASE THAT SENDS NOTHING, which since 28.09.2026 is no longer
               four of the owner's seven but the eighth that is not his: a field that cannot be read
               (`activation.ts#Press`, `'nothing'`). It carries a sentence of its own beside the
               field, so the row says why.

               `'nothing'` is also what a currency the portal cannot name a way to pay for gives,
               and THAT one says nothing at all. It is named as a boundary on `Press` rather than
               guarded: `Currency` holds two and `paymentQr.test.ts` reads that enum, so a third
               cannot arrive without somebody deciding how it is paid.

               Asked ONCE, above, and both the disabling and the press read the one answer. Asked
               again inside the press it would be a branch nothing can reach - the button is
               disabled in exactly the case that would make it false - and the 100 per cent
               threshold is what found that, which is the one tool that sees such a branch. */
            disabled={press.press === 'nothing'}
            /* TOLD OFF WHILE ITS OWN REQUEST IS OUT, NOT SWITCHED OFF: `activating` never changes
               `press`, so the native `disabled` above stays reserved for the one case that can send
               nothing at all (`activation.ts#Press`, `'nothing'`) and this is the second,
               independent reason the row can give (`PendingQueue.tsx`'s own „Odobri" keeps the same
               two apart). */
            aria-disabled={activating ? true : undefined}
            onClick={() => {
              /* THE SAME REF `activate` SETS, CHECKED HERE SO A PRESS ON THIS BUTTON WHILE THE
                 ROW'S OWN REQUEST IS OUT CANNOT REOPEN THE QUESTION IT IS STILL ANSWERING (VISOK
                 1, review of PR 411). `aria-disabled` does not stop a click by itself - a stray
                 press some other way must still find nothing to do. */
              if (outstanding.current) {
                return
              }

              /* THREE OF HIS SEVEN GO STRAIGHT THROUGH AND FOUR ASK FIRST, which is his table read
                 literally: cases 1, 2 and 7 say „aktivacija prolazi" with no question in the cell,
                 and the rest name a prompt. Which of the two this row is, and the body either way,
                 was decided above rather than read off the field again here. */
              if (sendsAtOnce !== null) {
                void activate(sendsAtOnce)

                return
              }

              /* And `question` is null for the one case the button above is disabled for, so a press
                 arriving some other way closes a sheet that was not open and does nothing else. */
              setAsking(question)
            }}
          />
          {/* „OBRIŠI", LAST AND HELD APART FROM THE TWO BEFORE IT (owner, 23.11.2026: „Dodaj mi dugme za
              brisanje prijavljenih članova u listi uplata"). Its symbol, its word and its name are the
              members' row's (`MemberRow.tsx`), and so is the distance that keeps a press meant for the tick
              off it (`Activation.css`). Last, so on a row without it the pencil and the tick stand where they
              stand on every other row.

              DRAWN ONLY WHERE THE SERVER SAYS THE ROUTE WOULD LET IT THROUGH (`mayBeDeleted`), and only for
              whoever may delete a member on his row of the table of members (PDL 23.11.2026, derived from
              that precedent): the right over the members, the pencil's own condition. A moderator holding
              only the payments is shown nothing rather than a control that would be turned away (ADL A8). */}
          {mayCorrect && one.mayBeDeleted ? (
            <ActionButton
              symbol={SYMBOL.cross}
              word={t('admin.form.delete')}
              name={t('admin.form.deleteNamed', { name: `${one.firstName} ${one.lastName}` })}
              className="entity-open entity-delete activate__delete"
              /* TOLD OFF WHILE A REQUEST OF THIS ROW IS OUT, the tick's own shape beside it. */
              aria-disabled={activating ? true : undefined}
              onClick={() => {
                if (outstanding.current) {
                  return
                }

                setDeleting(true)
              }}
            />
          ) : null}
        </span>

        {/* A LIVE REGION ALWAYS ON THE PAGE, with only its content changing. The shape is
            `Statement` above and the reason it gives: a region added to the page together with
            its text is one a screen reader often misses, because there was nothing there to be
            watching. */}
        <div className="activate__said" role="status">
          {refused === null ? null : (
            <ServerSaid answer={refused.answer} refusals={refused.refusals} />
          )}
        </div>

        {asking === null ? null : (
          <Asking
            one={one}
            season={season}
            what={asking}
            inHisCurrency={inHisCurrency}
            /* THE OTHER DOOR TO THE SAME REQUEST, guarded the same way as the button above: a
               second „Da" fired at this same open sheet before the first has answered - a real
               double press, not only a reopened sheet - must not start a second `activate` any
               more than a second „Aktiviraj" may (VISOK 1, review of PR 411).

               IT NOW HANDS BACK A WHOLE REQUEST RATHER THAN A GROUND, and the guard is untouched
               by that: the sheet picks which of the bodies its own question carries, and this
               still reads the one ref before anything is sent. */
            onChoose={(what) => {
              if (outstanding.current) {
                return
              }

              void activate(what)
            }}
            /* THE SHEET REFUSES THIS ITSELF WHILE ITS REQUEST IS OUT, and nothing here asks again:
               `working` is the one fact it needs, and a second guard on this line would be a reserve
               that hid the sheet's own from every case about it (`components/Prompt.test.tsx` asks the
               sheet alone for that reason). „Ne", „Odustani" and Escape put the sheet away only
               while nothing has been sent (owner, 02.10.2026). */
            working={activating}
            onDecline={() => setAsking(null)}
          />
        )}

        {/* „Obriši prijavu?", under it „Ovo ne može da se vrati.", and „Obriši" and „Odustani" (PDL
            23.11.2026, derived from „Obriši nalog" of 20.11.2026 and „Obriši člana?" of 22.10.2026). Busy in
            the portal's own words while the request is out, so „Odustani" and Escape cannot put it away
            once something has been sent. */}
        {deleting ? (
          <Prompt
            title={t('admin.registrationDeleteAsk')}
            choices={[{ label: t('admin.form.delete'), onChoose: () => void remove() }]}
            decline={t('admin.form.keep')}
            onDecline={() => setDeleting(false)}
            working={activating ? t('results.sending') : undefined}
          >
            <p>{t('admin.registrationDeleteFinal')}</p>
          </Prompt>
        ) : null}
      </td>
    </tr>
  )
}

/**
 * THE QUESTION ITSELF, in the owner's own words and with his own buttons.
 *
 * <p>Split out from the row because the row is about controls and this is about which of three
 * questions is being put. One of the three offers a choice of ground and two are a yes or no, and
 * `components/Prompt` takes both shapes.
 *
 * <p><b>IT CHOOSES BETWEEN BODIES AND NEVER BUILDS ONE, which is what changed on 28.09.2026.</b>
 * Every request its question could send arrives already made, on the {@link Question} it is
 * handed; this file decides which button carries which of them and what the words on it are. So
 * „which number out of the row goes into which field of the request" is not a question that can be
 * answered wrongly here, because it is not answered here at all.
 *
 * <p><b>The word „pocasno" appears nowhere, and that is a decision rather than a choice of
 * phrasing.</b> The owner used it three times while dictating, and the Statute of 17.08.2026
 * forbade it outright; the portal's name for the thing is „oslobodjenje od clanarine". All
 * three of his prompts are written with that word.
 */
export function Asking({
  one,
  season,
  what,
  inHisCurrency,
  onChoose,
  onDecline,
  working,
}: {
  one: MembershipDue
  season: number
  /** One of the three presses that put a question, with the request each answer sends already on
   *  it. See `activation.ts#Question` for why that is a type and not a comment. */
  what: Question
  inHisCurrency: (amount: number) => string
  onChoose: (what: Sending) => void
  onDecline: () => void
  /** Whether the request one of the answers started is still out with the server. */
  working: boolean
}) {
  const { t } = useI18n()

  const whose = `${one.firstName} ${one.lastName}`
  /* THE PORTAL'S OWN SENTENCE FOR A REQUEST THAT IS OUT, and not a new one: `results.sending` is
     read by the two forms that send a result, and four other keys carry the same words. Handed to
     the sheet as text because the sheet draws none of its own. */
  const workingSays = working ? t('results.sending') : undefined

  if (what.press === 'asksAboutTheGround') {
    return (
      <Prompt
        title={t('verification.askGround', { whose, season })}
        choices={[
          {
            label: t('verification.grantExemption'),
            onChoose: () => onChoose(what.freeOfTheFee),
          },
          {
            /* ONE GROUND AND TWO LABELS, which is the owner's grid and the server's own word for
               it: cases 4 and 5 both send `balance` and differ in what the button says. The
               server works out how much comes off the book, so the screen never sends an
               amount. */
            label: what.covers
              ? t('verification.grantFromBalance')
              : t('verification.grantReducedFromBalance'),
            onChoose: () => onChoose(what.onTheBalance),
          },
        ]}
        decline={t('review.cancel')}
        onDecline={onDecline}
        working={workingSays}
      >
        {/* THE FEE AND NOT THE EXPECTED AMOUNT, which is the owner's choice of 10.10.2026 among the
            outcomes put to him (PDL, the entry „Odgovori na pitanja skupljena dok je bio odsutan",
            item „Članstvo i uplate": „prompt „Odobri iz balansa" pokazuje članarinu umesto
            očekivanog iznosa"). Nothing is being sent when this question is put, a balance pays the
            fee and never the processing charge, and the sentence beside „Balans" names the number the
            balance is measured against: „Članarina: 40 EUR" over „Balans: 41 EUR" says why the second
            button reads „Odobri iz balansa" where „Očekivan iznos: 43 EUR" over the same balance
            made it look like a fault. The other prompts of this file draw the expected amount
            still: the owner's choice was about this prompt, and nothing else was put to him. */}
        <p>{t('verification.askGroundFee', { amount: inHisCurrency(one.price) })}</p>
        <p>{t('verification.askGroundBalance', { amount: inHisCurrency(one.balance) })}</p>
      </Prompt>
    )
  }

  /**
   * HIS CASES 3 AND 3b, IN HIS OWN WORDS: „Prihvatam umanjen ukupan iznos? Da / Ne".
   *
   * <p><b>Drawn since 28.09.2026, and it is the question this file was written around the absence
   * of.</b> What stood here said it „is reached only with an amount typed, and no route takes an
   * amount... so its „Da" would have nowhere to go". `POST /api/payments` takes one, so it does.
   *
   * <p><b>ONE QUESTION FOR BOTH OF HIS ROWS, which is his own table rather than an economy</b>: 3
   * and 3b share a cell („isti prompt"). 3 is the box ticked with the balance spent to the last
   * and 3b is the box cleared, and what the moderator is being asked is the same either way.
   *
   * <p><b>What is missing is NAMED, and that is the whole reason this is a question and not a
   * warning.</b> He is accepting a total short of the price, so the number he needs is how short,
   * and it is in his own money like every other number on the row.
   */
  if (what.press === 'asksAboutTheShortfall') {
    return (
      <Prompt
        title={t('verification.askShortfall')}
        choices={[{ label: t('admin.yes'), onChoose: () => onChoose(what.sending) }]}
        decline={t('admin.no')}
        onDecline={onDecline}
        working={workingSays}
      >
        <p>{t('verification.askExemptionWhose', { whose, season })}</p>
        <p>{t('verification.askGroundExpected', { amount: inHisCurrency(one.expected) })}</p>
        <p>{t('verification.askShortfallShort', { amount: inHisCurrency(what.short) })}</p>
      </Prompt>
    )
  }

  /* CASE 6, in his own words - „Odobri oslobodjenje od clanarine? Da / Ne" - and with it the
     state his grid does not name: the box ticked over an empty book. */
  return (
    <Prompt
      title={t('verification.askExemption')}
      choices={[{ label: t('admin.yes'), onChoose: () => onChoose(what.freeOfTheFee) }]}
      decline={t('admin.no')}
      onDecline={onDecline}
      working={workingSays}
    >
      <p>{t('verification.askExemptionWhose', { whose, season })}</p>
      <p>{t('verification.askGroundExpected', { amount: inHisCurrency(one.expected) })}</p>
    </Prompt>
  )
}

/**
 * WHOEVER IS NOT A MEMBER FOR THE SEASON YET, READ OFF THE SERVER, AND ACTIVATED FROM HERE.
 *
 * <p><b>IT IS A DERIVED LIST AND NOT A QUEUE.</b> Owner, 27.09.2026, choosing between three
 * outcomes: „Svidja mi se pod 1, a da li moze postojati neki search da u tom domenu brzo
 * pronadjem onog koga treba proknjiziti (po clanskom broju, imenu ili prezimenu)?" Option one
 * was: there is no queue for payments, nothing is written, nothing triggers a row, and no member
 * presses anything. Paying happens entirely outside the portal - the member pays, the bank shows
 * the owner, and the portal learns of it only when a moderator says so - so there was never an
 * event a queue could hold. The tab looked alive because tabs are named after RIGHTS rather than
 * after items.
 *
 * <p><b>THE ROW NOW ACTIVATES, WHICH IS WHAT CHANGED ON 28.09.2026, and the sentence that stood
 * here saying it deliberately did not is rewritten rather than left.</b> It said „Nothing here
 * activates a membership… the owner is settling how that works… a button here would be a guess
 * at a shape he is in the middle of deciding". He has since settled it, in full, and dictated it
 * as the definitive specification of this screen (PDL section 19): what stands in the row, seven
 * cases of what is typed, and two rules over all of them.
 *
 * <p><b>ALL SEVEN ARE CARRIED OUT SINCE 28.09.2026, AND WHAT STOOD HERE SAYING FOUR OF THEM ARE
 * NOT IS REWRITTEN RATHER THAN LEFT.</b> It said the four needing „the amount on the wire" could
 * not reach the server, on three counts: no amount on `POST /api/payments`, a balance spent by
 * what a QR code promised, and a `method` the schema did not know. All three were true when
 * written; `V42` and PR 407 overturned all three, and the sentence survived because a MERGE is
 * what brought the two halves together and neither half disagreed with itself (found by the
 * independent review of PR 413, round 2).
 *
 * <p><b>SO THE ROW KNOCKS ON TWO DOORS NOW, and which one is decided by whether money arrived.</b>
 * His 1, 2, 3, 3b and 7 - anything with an amount typed - go to `POST /api/payments`, which takes
 * `received` and `useTheBalance` and works out for itself what comes off the book and what goes
 * back onto it. His 4, 5 and 6 - nothing typed - go to `POST /api/memberships` on one of two
 * grounds, exactly as before. `activation.ts#sending` is the one place that decides which, and it
 * hands back the whole request rather than a piece of one, so no part of a body is assembled on
 * this screen.
 *
 * <p><b>AND THREE OF THE SEVEN NO LONGER ASK ANYTHING, which is his table read literally.</b>
 * Cases 1, 2 and 7 say „aktivacija prolazi" with no question in the cell, so one press books
 * them. A prompt invented for case 2 - „his balance is about to be spent, are you sure" - would be
 * a decision he did not ask for on a row he said simply goes through. The four that DO name a
 * prompt get one, „Prihvatam umanjen ukupan iznos? Da / Ne" among them.
 *
 * <p><b>The button is disabled for one case only, and it is not one of his:</b> a field that
 * cannot be read. That case carries a sentence beside the field saying so.
 *
 * <p><b>„NE" NEVER TAKES A ROW OFF THE LIST.</b> Owner, over the whole specification: „Odluka NE
 * ni ovde niti u ostatku opisa funkcionalnosti ne brise red iz tabele za aktivaciju, samo odlaze
 * odluku dok se stvari ne rese van portala." So declining sends nothing at all - no request
 * leaves the screen - and that is measured rather than merely intended. <b>It is available until a
 * request is out and not after</b> (owner, 02.10.2026): once „Da" or either ground has been
 * pressed, „Ne", „Odustani" and Escape do nothing until the answer arrives and the sheet closes
 * itself, because by then putting it away would only look like taking the answer back.
 *
 * <p><b>AND AN EXEMPTION IS FOR ONE SEASON.</b> Owner, in capitals: „BESPLATNI CLANOVI NISU
 * BESPLATNI DOZIVOTNO. Admin moze da odobri (jednu po jednu) godinu clanarine, ne postaju ljudi
 * besplatni zauvek!" The schema carries that by itself - a `membership` row stands per person
 * per SEASON and the basis belongs to the row rather than to the man - so this screen sends a
 * competitor and a ground and never a year, and the route reads the season off the day.
 *
 * <p><b>THE MASS BUTTON IS GONE AND ITS ABSENCE IS ALREADY DECIDED.</b> On the old queue a row
 * meant „somebody says the money arrived", so one press deciding all of them was one decision
 * taken many times. On a derived list a row means the OPPOSITE - „no money has arrived" - so the
 * same sweep would activate every debtor at once and hand each a member number that cannot be
 * taken back: the sequence only counts up, so a number spent in error is spent for good.
 *
 * <p><b>AND SO IS THE BOX THAT HANDED WORK BACK WITH A REASON.</b> It existed to return something
 * somebody had sent in. Nobody sends anything in here, so there is nothing to return and nobody
 * to write to: a reason written against one of these rows would reach a member as „your
 * submission was handed back" about a submission he never made.
 */
export function Payments() {
  const { t } = useI18n()
  /* WHAT MAKES THE LIST BE READ AGAIN, and it is a remount rather than a refetch because
     `useResource` reads once as it mounts and never again while it is mounted - which is the
     right shape for everything else and the one thing an activation has to get past.
     `usePaymentsDue` says what is wanted in as many words: „The screen writes to the route,
     clears this name, and reads the derived answer again." The count is the key. */
  const [readAgain, setReadAgain] = useState(0)
  /* WHAT THE STATEMENT BOX LAST SAID, held here because a statement that booked a payment remounts
     the list below, and the sentence about what it booked has to be there when it comes back. */
  const [statementSaid, setStatementSaid] = useState<StatementSaid | null>(null)
  /* „PRIJAVA JE OBRISANA.", held and drawn HERE, outside the list the key remounts: a live region that
     is remounted with its words already in it is often not read, and a deletion is exactly what
     remounts the list (`DeletionSaid.tsx`). Put away by the next activation, which is not about it. */
  const [deleted, setDeleted] = useState('')

  return (
    <>
      <DeletionSaid said={deleted} clear={setDeleted} />
      <TheList
        key={readAgain}
        statementSaid={statementSaid}
        onStatementSaid={setStatementSaid}
        /* WHETHER THIS DRAWING IS THE ONE AFTER AN ACTIVATION, and it is the count that says so:
           every remount but the first is one, because nothing else moves it. Read by the search box
           below, which is where the focus goes when a row has left the list. */
        afterAnActivation={readAgain > 0}
        onActivated={() => {
          /* EIGHT NAMES, ONE LIST (`whatActiveMoves.ts`, shared with `admin/AdminMembers.tsx`), and the
             five after the first three were left off until the class of PENDING 29656 was measured here: an
             activation books a season, so `attendance`, `comments`, `pairs`, `teams` and
             `results` (every route that asks whether a member is active) say the man is still outside the league. The
             first three are not tidiness either. An activation draws a member
             number and books a season, and the moderation of the members
             (`admin/AdminMembers.tsx`) reads that fact twice: the rows are `members`, which carry
             `active`, the seasons he holds and the basis of the one on sale, and the link to a
             profile is `competitors`, the public list that answers only the members whose fee
             stands. Leaving either cached would show the man still outside the league on the next
             screen the moderator opens - under all three values of the filter for a new member, and
             with the basis and the list of seasons as they were for a renewal. Both doors of
             this screen end here (`POST /api/payments` and `POST /api/memberships`), so one place
             clears for both. */
          dropWhatActiveMoves()
          setDeleted('')
          setReadAgain((was) => was + 1)
        }}
        onNotDeleted={() => {
          /* ONE NAME: the list, which the remount reads again. Nothing was deleted, so the queue of
             verification is as it was, and no sentence about a deletion is said (`setDeleted('')` puts
             away one a moment ago). */
          clearResourceCache('payments')
          setDeleted('')
          setReadAgain((was) => was + 1)
        }}
        onDeleted={() => {
          /* TWO NAMES AND NOT THE EIGHT OF AN ACTIVATION. He never became a member, which is the whole
             condition of the button, so nothing that lists members, results, teams, pairs, who is going or
             comments ever held him. What did: this list (`payments`), which the remount reads again, and
             the queue of verification, where a picture or words of his may wait and go with him by cascade
             (`verification.competitor_id`, V9), the same reason `AdminMembers.tsx#deleteOne` drops it. The
             focus goes to the search box, as after an activation (`afterAnActivation` below). */
          clearResourceCache('payments')
          clearResourceCache('verification')
          setDeleted(t('admin.registrationGone'))
          setReadAgain((was) => was + 1)
        }}
      />
    </>
  )
}

/**
 * The reading half, so the key above has something to remount.
 *
 * @param afterAnActivation whether this is the drawing the list gets once an activation has gone
 *                          through, which is the one time the keyboard has nowhere left to be:
 *                          the row it was on has left the list and the remount took the button
 *                          with it. See the search box below for where it goes instead.
 */
function TheList({
  onActivated,
  onDeleted,
  onNotDeleted,
  afterAnActivation,
  statementSaid,
  onStatementSaid,
}: {
  onActivated: () => void
  onDeleted: () => void
  onNotDeleted: () => void
  afterAnActivation: boolean
  statementSaid: StatementSaid | null
  onStatementSaid: (said: StatementSaid) => void
}) {
  const { locale, t } = useI18n()
  const [search, setSearch] = useState('')
  /* THE ROW „POTVRDI" OPENED, which is the only row drawn while it is open; null when none is. */
  const [opened, setOpened] = useState<Opened | null>(null)
  /* THE SEARCH BOX, so „Prikaži sve" can hand the focus to it before the button it was on leaves. */
  const searchBox = useRef<HTMLInputElement>(null)
  const state = usePaymentsDue()

  const queue = QUEUE.payments

  return (
    <div className="member">
      <QueueMeta queue={queue} />

      {/* The name of the screen is in the navigation and in the browser tab (owner,
          30.07.2026). It stays in the markup so the page has a name for anyone who cannot
          see which entry is marked. */}
      <h1 className="visually-hidden">{t(queue.labelKey)}</h1>

      <Resource state={state}>
        {(outstanding: Outstanding) => {
          const rows =
            opened === null
              ? matching(outstanding.accounts, search)
              : outstanding.accounts.filter((one) => one.competitorId === opened.competitorId)

          return (
            <>
              {/* TWO LINKS TO THE TWO PARTS OF THE SCREEN, on a telephone only (the review of the drafts,
                  28.11.2026: „iznad izvoda dve veze na skok, „Izvod” i „Nisu članovi”, da pretraga neplatiša ne
                  bude ispod prvog ekrana”). Links to the headings, so the keyboard lands where the eye does. */}
              <p className="payments__jump">
                <a href={`#${STATEMENT_HEADING}`}>{t('review.statement.jumpStatement')}</a>
                <a href={`#${DUE_HEADING}`}>{t('verification.paymentsJump')}</a>
              </p>

              <Statement
                said={statementSaid}
                onSaid={onStatementSaid}
                onBooked={onActivated}
                due={outstanding.accounts}
                onOpen={setOpened}
              />

              {/* THE HEADING AND THE SEARCH IN ONE ROW (`TableBar`), and the count only in the heading (the review
                  of the drafts, 28.11.2026: „Na Uplatama se 26 u nacrtu vidi dvaput na istom ekranu; ostaje samo u
                  naslovu celine”). The season is named because the screen is about one, and it comes off the
                  ANSWER: `data/season.ts` cannot work it out (`Outstanding` says why), so a heading that computed
                  it would name a different year from the list under it. */}
              <TableBar>
                <h2 className="profile__section payments__heading" id={DUE_HEADING} tabIndex={-1}>
                  {t('verification.paymentsSeason', { season: outstanding.season })}{' '}
                  <span className="profile__count">{rows.length}</span>
                </h2>
                    <label className="rankings__field payments__search" htmlFor={SEARCH_ID}>
                      <span>{t('verification.paymentsSearch')}</span>
                      {/* WHERE THE FOCUS GOES WHEN THE ROW IT WAS ON HAS LEFT THE LIST (WCAG 2.2
                          AA, 2.4.3). A success remounts the whole list (`key` above), so the
                          „Aktiviraj" the sheet had put the focus back on goes with its row and the
                          focus would fall to the document - for a refusal nothing is remounted and
                          the sheet's own cleanup puts it back, which is why this is asked only of
                          the drawing after a success.

                          THE PRECEDENT IS `admin/AdminMembers.tsx`, where a deleted row hands the
                          focus to this same search box, and `RowActions.deleteRow`, where it goes
                          to the one control that cannot be the row just deleted. Done HERE and at
                          mount rather than where the answer arrives, because the box that is on
                          the screen when the answer arrives is the old one and the remount destroys
                          it too: this one is the box that stays. Never on the first drawing, so
                          arriving on the screen is not taken for a row leaving it. */}
                      <input
                        id={SEARCH_ID}
                        type="search"
                        value={search}
                        ref={searchBox}
                        autoFocus={afterAnActivation}
                        onChange={(event) => setSearch(event.target.value)}
                      />
                    </label>
              </TableBar>

              {opened === null ? null : (
                <div className="member__note statement__opened">
                  <p>
                    {t('review.statement.opened', {
                      payer: opened.line.payer,
                      amount: `${money(opened.line.amount, locale)} ${opened.line.currency}`,
                    })}
                  </p>
                  <ActionButton
                    symbol={SYMBOL.back}
                    word={t('review.statement.showEverybody')}
                    className="button button--secondary"
                    onClick={() => {
                      /* WHERE THE FOCUS GOES WHEN „Prikaži sve" CLOSES WHAT „Potvrdi" OPENED (owner,
                         04.12.2026, PDL „Fokus posle „Prikaži sve""): the same box the focus goes to
                         after an activation (`afterAnActivation`). Moved here, before the state is
                         set, because the button leaves with the note and a focus left on it falls to
                         the document. The box is never inside the note, so it stays mounted. */
                      searchBox.current?.focus()
                      setOpened(null)
                    }}
                  />
                </div>
              )}

              {/* THREE STATES AND NOT TWO, and the middle one is the reason this is not an
                  `||`. „Everybody is a member" is the ordinary state of a working portal on
                  the first day (owner: „NIKO SE NE DOVODI U PORTAL DOK SE SAM NE PRIJAVI");
                  „nothing matches what you typed" is a moderator who mistyped a name off a
                  bank statement. Told with one sentence, he would read „everybody is a
                  member" and stop looking for the man whose money is sitting in the
                  account. */}
              {rows.length === 0 ? (
                <p className="profile__empty">
                  {outstanding.accounts.length === 0
                    ? t('verification.paymentsNobodyDue')
                    : t('verification.paymentsNoSearchHit')}
                </p>
              ) : (
                <div className="table-scroll">
                  <table className="table table--compact activate">
                    <caption className="visually-hidden">{t(queue.labelKey)}</caption>
                    <thead>
                      <tr>
                        <th scope="col">{t('competitors.columns.member')}</th>
                        <th scope="col">{t('verification.expected')}</th>
                        <th scope="col">{t('verification.paid')}</th>
                        <th scope="col">{t('verification.balanceColumn')}</th>
                        <th scope="col">
                          <span className="visually-hidden">{t('verification.activate')}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((one) => (
                        <Row
                          /* THE LINE IS PART OF THE KEY, so a row opened from a line starts with that
                             line's amount and a row opened from another line starts again. */
                          key={`${one.competitorId}-${opened === null ? '' : opened.line.id}`}
                          one={one}
                          season={outstanding.season}
                          onActivated={onActivated}
                          onDeleted={onDeleted}
                          onNotDeleted={onNotDeleted}
                          fromTheLine={opened === null ? null : opened.line}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )
        }}
      </Resource>
    </div>
  )
}
