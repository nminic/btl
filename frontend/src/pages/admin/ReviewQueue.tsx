import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { Prompt } from '../../components/Prompt'
import { Resource } from '../../components/Resource'
import { TableBar } from '../../components/TableBar'
import { clearResourceCache } from '../../data/client'
import { raceKind } from '../../data/raceKind'
import type { WaitingRun } from '../../data/types'
import { AskedLabel } from '../../forms/AskedLabel'
import { formatDuration, formatNumber, formatShortDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { useSession } from '../../session/useSession'
import { askTheServer } from '../account/askTheServer'
import { useWaitingRuns, waitingIn } from './pending'
import { useQueueCounts } from './useQueueCounts'
import { QueueMeta } from './QueueMeta'
import { QUEUE, refusalTo } from './queues'
import { RaceForTheRun } from './RaceForTheRun'
import type { Placing } from './placingTheRace'
import { Swept } from './Swept'
import { aRefusal, anApproval, anApprovalWith, decisionPath, namingTheProof, type Answered } from './verificationWrites'
import { cardPictureOf, mayApprove, mayRefuse } from './cardPicture'
import {
  countedOf,
  KEY,
  onARaceNotInTheCalendar,
  raceInWords,
  saysTheListIsStale,
  useRunDecisions,
  writtenFrom,
  type Fixing,
  type ServerRefusal,
} from './runDecision'
import { AmendPanel, ProofPicture, RaceLine } from './RunPanels'
import { WhatTheServerSaid } from './WhatTheServerSaid'
import '../member/Member.css'
/* For `.pending__bar`, the row that carries the heading and the one decision
   for the whole queue. Every sheet is bundled into one and the class would work
   without the import; the import is what says where the class comes from, so
   deleting the sheet breaks the build rather than the screen (ADL A7). */
import './Verification.css'
import './ReviewQueue.css'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionButton } from '../../components/ActionButton'

/* Every result that has been sent in and not yet decided, as one table, READ FROM THE
 * SERVER AND DECIDED ON IT (R1 of the results flows).
 *
 * A table because the work is comparison: the same columns, in the same places,
 * down a list of thirty. Cards read well one at a time and were useless in bulk.
 *
 * A result enters the standings only once it is approved, so until then it does
 * not exist for anybody but its author (PDL P9).
 *
 * **Until R1 this screen read and wrote the browser's session**: a result waited there,
 * was approved there, and a race the calendar did not hold was made there. So a decision
 * taken in one browser was a decision nobody else ever heard of, and the standings never
 * moved. The route that does the work, `POST /api/verification/{id}/decision`, is what
 * every press here asks now, in the order the queue of cards already asks it in
 * (`PendingQueue.tsx`): the server decides, and only the answer that says it did is
 * written down in the session (`settle`), which is what takes the row off this table and
 * the count off the navigation at once.
 *
 * **What the server answers is what an approval would count** (`VerificationApi`): the race
 * as it is named and measured today, the day it was run beside the day it was sent, and
 * the four figures with those the race fixes taken off the race. So the moderator decides on
 * the numbers his approval writes.
 */

/** The letters that press a control of the row in focus, each the control that carries it as `data-key`. */
const KEYED = new Set([KEY.approve, KEY.refuse, KEY.amend, KEY.picture].map((one) => one.toLowerCase()))

/** Everything in a row that takes the focus of its own accord, or was given it. */
const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]'

export function ReviewQueue() {
  const { locale, t } = useI18n()
  const { decisions, settle } = useSession()
  /** How many times the list has been read again because a refusal said it was stale
   *  (`saysTheListIsStale`); bumping it is what reads it again while the screen stays. */
  const [revision, setRevision] = useState(0)
  const state = useWaitingRuns(revision)
  /* Which result the reason box is open on: the id the decision is written under, and the
     member the refusal will reach, both taken when the box is opened from the row. */
  const [open, setOpen] = useState<{ id: string; memberNumber: string } | null>(null)
  const [note, setNote] = useState('')
  /**
   * The panel that sets the runner's figures, and the boxes as they stand.
   *
   * <p>Its own state and not the one above, because the two answer different questions and
   * both may be reached from the same row: the reason box refuses, this one approves at
   * figures of the moderator's own. **What it holds lives here and nowhere else until it is
   * sent**, inside the approval itself (`anApprovalWith`): one request, so no other moderator
   * can meet a run half changed, and nothing is left to undo when the approval is refused.
   * The cost, accepted with the plan of R1: a correction typed here does not survive the page
   * being reloaded before it is approved.
   */
  const [fixing, setFixing] = useState<Fixing | null>(null)
  /**
   * THE PANEL THAT NAMES THE RACE OF A RUN THE CALENDAR DOES NOT HOLD, and its boxes as they stand
   * (`RaceForTheRun.tsx`): the only way such a run is approved (the owner's answer of 10.10.2026,
   * „red NOVO se odobrava samo kroz panel u kom se upisuje ili bira trka").
   *
   * <p>A state of its own beside the two above for the reason the second gives: each answers its
   * own question, one row opens one of them at a time, and what it holds travels inside the
   * approval itself, so nothing is half written when the route refuses it.
   */
  const [placing, setPlacing] = useState<Placing | null>(null)
  /**
   * WHICH OPENING OF THAT PANEL IS DRAWN, counted on every press of „Postavi trku”, and the panel's key.
   *
   * <p>The panel's boxes are the panel's state above, but the place field under them holds some of its
   * own: the town picked off its list, whether it has been typed in, and the country it wrote
   * (`forms/PlaceField.tsx`). Drawn with no key, a press over another run while the panel stood open
   * kept the field of the first, and the country the server sent with the second run was overwritten
   * or emptied (review of PR 610, round 2, PENDING). A press over the SAME run opens the panel on what
   * the run says again, so it is a new opening too, and the run's id alone would not tell the two
   * apart. Typing in the panel never moves this, so the panel is drawn again only when it is opened.
   */
  const [opening, setOpening] = useState(0)
  /** How many the last sweep settled, and null until there has been one. */
  const [swept, setSwept] = useState<number | null>(null)
  /**
   * THE DECISIONS THEMSELVES, in the module both screens of results share (`runDecision.ts`): the guard against a second
   * press, the picture of a proof that must have been seen, the run whose single decision is out (`outFor`, which the
   * boxes below read so that „Odustani” is told off only over their own run, owner, 02.10.2026), and the sentence of the
   * last refusal. A refusal that says the list is stale bumps the revision, so the list is read again while this screen
   * stays.
   */
  const {
    deciding,
    outFor,
    said,
    setSaid,
    proofs,
    reportTheProof,
    whileNothingElseIsOut,
    readTheListAgain,
    decide: decideOne,
  } = useRunDecisions(() => {
    setRevision((was) => was + 1)
  })

  /**
   * THE BUTTON THAT OPENED EACH BOX, so the focus goes back to it when the box is put away (PDL 06.11.2026,
   * owner: „Posle zatvaranja kutije u redu za proveru rezultata fokus se vraća na dugme koje je kutiju
   * otvorilo", as the other screen of the queue does it, `PendingQueue.tsx`). Until then it fell to the
   * top of the page and a keyboard reader began again from the header.
   *
   * <p><b>Held by ref and not by `autoFocus`</b>, which is what `PendingQueue.tsx` uses: there the button is
   * drawn again as the box goes. Here the buttons of a row stay where they are while the box stands under
   * the table, so nothing mounts and `autoFocus` would never fire.
   */
  const openers = useRef(new Map<string, HTMLElement>())
  /** Which button opened the box that is open now, for the one box there is at a time. */
  const openedBy = useRef<string | null>(null)
  const [focusBackTo, setFocusBackTo] = useState<string | null>(null)

  const buttonFor = (id: string, box: 'reason' | 'figures' | 'race') => (button: HTMLElement | null): void => {
    if (button === null) {
      openers.current.delete(`${id}:${box}`)
    } else {
      openers.current.set(`${id}:${box}`, button)
    }
  }

  /** A box is open now, and this is the button that opened it. */
  const openedFrom = (id: string, box: 'reason' | 'figures' | 'race'): void => {
    openedBy.current = `${id}:${box}`
  }

  /** The box over these rows is put away: the focus goes back to the button that opened it, and only if it
   *  was one of these rows' that did (a box open on another row is the moderator's next piece of work). */
  const giveTheFocusBack = (ids: ReadonlySet<string>): void => {
    const by = openedBy.current

    if (by !== null && ids.has(by.slice(0, by.lastIndexOf(':')))) {
      /* THE BOX IS PUT AWAY, SO THE OPENER IS SPENT: left standing, the next answer for this row - to a plain
         "Odobri" that nobody opened a box for - would take the focus from the button pressed and give it to
         the one that opened a box long ago (review of PR 694). */
      openedBy.current = null
      setFocusBackTo(by)
    }
  }

  useEffect(() => {
    if (focusBackTo !== null) {
      openers.current.get(focusBackTo)?.focus()
      setFocusBackTo(null)
    }
  }, [focusBackTo])

  /** The numbers beside the queues, for the queue to go to when nothing waits here. */
  const { counted } = useQueueCounts()
  /** The one row of a telephone whose race is open under it, and nothing while none is. */
  const [unfolded, setUnfolded] = useState<string | null>(null)
  /** The row the focus was last in, which is the one Tab stops at. */
  const [current, setCurrent] = useState<string | null>(null)
  /** Whether the box that lists the keys is open. */
  const [keysShown, setKeysShown] = useState(false)
  /** Every row drawn, by its run, so the arrows and a decision can give one the focus. */
  const rowElements = useRef(new Map<string, HTMLTableRowElement>())
  /** The runs of the list in the order they are drawn, as the last render drew them. */
  const listed = useRef<string[]>([])
  /** The run of the row Tab stops at, as the last render chose it. */
  const tabStop = useRef<string | null>(null)
  /** The row to give the focus to once it is drawn: the next one, after a decision took this one away. */
  const [focusRow, setFocusRow] = useState<string | null>(null)

  const rowFor = (id: string) => (row: HTMLTableRowElement | null): void => {
    if (row === null) {
      rowElements.current.delete(id)
    } else {
      rowElements.current.set(id, row)
    }
  }

  /* EVERY CONTROL OF EVERY ROW BUT ONE OUT OF THE ORDER OF TAB, after every drawing, because what a row holds
     changes with the run (a link, the member's words with their addresses, a picture): asked of the page and not
     listed, so a control added to the row tomorrow is taken out with the rest. The row Tab stops at gets its
     controls back. */
  useLayoutEffect(() => {
    for (const [id, row] of rowElements.current) {
      for (const one of row.querySelectorAll<HTMLElement>(FOCUSABLE)) {
        if (id === tabStop.current) {
          one.removeAttribute('tabindex')
        } else {
          one.setAttribute('tabindex', '-1')
        }
      }
    }
  })

  /* AFTER A DECISION THE FOCUS GOES TO THE NEXT ROW (plan of administration 14.4, approved with the drafts): the
     row decided is gone, and without this the focus fell to the top of the page.

     ONLY WHERE THE FOCUS WENT WITH THE ROW, which is the page's body once the element that held it has left the
     document: on the decided row itself, on one of its controls, or in a box over it that closed with the answer. A
     decision is out for as long as the server takes, and meanwhile the moderator may have gone on: typing a reason
     in the box of another row, or moving down the list with the arrows. Taken from there, the next letter he typed
     was a key of the row it landed on, and in the review of PR 858 a reason typed for one run sent a decision about
     another. */
  useEffect(() => {
    if (focusRow !== null) {
      if (document.activeElement === document.body) {
        rowElements.current.get(focusRow)?.focus()
      }

      setFocusRow(null)
    }
  }, [focusRow])

  /** Both panels close over a row once its answer is in, whichever answer it was: the owner's
   *  choice of 02.10.2026 among the outcomes offered, in the record's wording (PDL „Odbijanje
   *  zatvara pitanje kao i uspeh"): „na svaki odgovor servera pitanje se zatvara, a razlog
   *  odbijanja stoji uz dugme". Only that row's: a box open on another row is the moderator's
   *  next piece of work. */
  const closeOver = (ids: ReadonlySet<string>): void => {
    giveTheFocusBack(ids)
    setOpen((now) => (now !== null && ids.has(now.id) ? null : now))
    setFixing((now) => (now !== null && ids.has(now.id) ? null : now))
    setPlacing((now) => (now !== null && ids.has(now.id) ? null : now))
  }

  /** A single row's decision (`runDecision.ts`), and around it what this screen does with the answer: the focus goes
   *  to the row after it where the route took it, and the boxes over it close on any answer. */
  const decide = async (one: WaitingRun, answered: Answered): Promise<void> => {
    /* The row after this one, or the one before where this is the last: read before the request goes, while this row
       is still in the list. */
    const at = listed.current.indexOf(one.id)
    const after = listed.current[at + 1] ?? listed.current[at - 1] ?? null

    await decideOne(one, answered, (done) => {
      if (done) {
        setFocusRow(after)
      }

      closeOver(new Set([one.id]))
    })
  }

  /**
   * THE SWEEP: every run on a race the calendar holds, approved as it stands, one after
   * another.
   *
   * <p><b>A run on a race the calendar does not hold is stepped over</b> (owner, 31.08.2026,
   * choosing this over making them in a sweep), and so is a row that names no run. The first is
   * approved one at a time and only through the panel that names its race (the owner's answer of
   * 10.10.2026, „red NOVO se odobrava samo kroz panel u kom se upisuje ili bira trka"), and the
   * route refuses a plain yes on it; the second has no run to count.
   *
   * <p><b>One after another and never at once</b>, for the reason the queue of cards gives:
   * the route takes one decision per row, and forty requests released together are forty
   * answers arriving in no order over one table.
   */
  const sweep = async (rows: WaitingRun[]): Promise<void> => {
    await whileNothingElseIsOut(async () => {
      const refusals: ServerRefusal[] = []
      const settled = new Set<string>()

      for (const one of rows) {
        const answer = await askTheServer(decisionPath(one.id), namingTheProof(anApproval(), one.photoId, one.crop))

        if (answer.got !== 'done') {
          refusals.push({ id: one.id, answer })

          continue
        }

        settle(one.id, { status: 'approved', note: '', basis: '', memberNumber: '' })
        settled.add(one.id)
      }

      if (settled.size > 0) {
        clearResourceCache('verification')
        clearResourceCache('results')
        clearResourceCache('attendance')
      }

      /* And read again where a refusal said the list is stale, once for the whole walk. */
      if (refusals.some((one) => saysTheListIsStale(one.answer))) {
        readTheListAgain()
      }

      /* The first refusal, on the row it is about, or nothing where every one went through. */
      setSaid(refusals[0] ?? null)
      closeOver(settled)
      setSwept(settled.size)
    })
  }

  /* Whether the decision that is out is about the run each box is open over, which is all that
     „working" means to the three of them (`outFor` says why it is the run and not `deciding`). */
  const reasonIsWorking = open !== null && open.id === outFor
  const panelIsWorking = fixing !== null && fixing.id === outFor
  const placingIsWorking = placing !== null && placing.id === outFor

  /**
   * ONE KEY PRESSED WHILE THE FOCUS IS IN A ROW OF THE LIST (owner, 28.11.2026, O11: „rade samo dok je fokus u
   * spisku"), and so heard on the row and nowhere else: a letter typed in the reason box or anywhere else on the
   * page reaches no row, which is what WCAG 2.2 SC 2.1.4 asks of a shortcut of one letter.
   *
   * <p>The arrows (and J and K) move to the row above and below, Enter opens and folds the row in focus where a
   * row folds, „?" opens the list of keys, and the four letters press the row's OWN control, the one that says the
   * letter in its box: O the approval (or, on a race the calendar does not hold, the panel that is the only road
   * to one), V the refusal, I the correction and S the picture of the proof. So a key is never a second door with
   * rules of its own: whatever that control refuses (a picture not yet seen, a decision already out), the key
   * refuses with it. X is gone with the choice of rows (owner, 28.11.2026, O13), and „/" with the search.
   */
  const onRowKey = (pressed: KeyboardEvent<HTMLTableRowElement>, id: string): void => {
    if (pressed.altKey || pressed.ctrlKey || pressed.metaKey) {
      return
    }

    const key = pressed.key.toLowerCase()
    const step = key === 'arrowdown' || key === 'j' ? 1 : key === 'arrowup' || key === 'k' ? -1 : 0

    if (step !== 0) {
      pressed.preventDefault()
      rowElements.current.get(listed.current[listed.current.indexOf(id) + step] ?? '')?.focus()

      return
    }

    /* Enter on the row itself; on a button in it, Enter is that button's own press. */
    if (key === 'enter' && pressed.target === pressed.currentTarget) {
      pressed.preventDefault()
      setUnfolded((was) => (was === id ? null : id))

      return
    }

    if (key === '?') {
      pressed.preventDefault()
      setKeysShown(true)

      return
    }

    const control = KEYED.has(key) ? pressed.currentTarget.querySelector<HTMLElement>(`[data-key="${key}"]`) : null

    if (control !== null) {
      pressed.preventDefault()
      control.click()
    }
  }

  return (
    <div className="member">
      <QueueMeta queue={QUEUE.results} />

      {/* As on the other queues: the name is in the navigation and in the tab, and what
          stood above the work is gone (owner, 30.07.2026). */}
      <h1 className="visually-hidden">{t('review.title')}</h1>

      <Resource state={state}>
        {(runs) => {
          const waiting = waitingIn(runs, decisions, QUEUE.results.id)
          /* What the sweep may approve: a run on a race the calendar holds. Asked once, so
             whether the sweep is offered, the number it asks about and the rows it walks
             are one list. */
          /* And whose picture, where it was sent one, has been seen: the sweep is a door to the same
             approval as a row's own Odobri, so it does not approve what that button may not (owner,
             28.11.2026, O13: „Odobri sve" „preskače red čiji sadržaj nije viđen"). */
          const sweepable = waiting.filter((one) => one.raceId !== null && mayApprove(cardPictureOf(one, proofs)))
          const leftOver = waiting.filter(onARaceNotInTheCalendar).length
          const fixingRow = waiting.find((one) => one.id === fixing?.id)
          const placingRow = waiting.find((one) => one.id === placing?.id)
          /* A sentence about a row the list no longer holds, which is what a refusal that said the
             list was stale leaves once it is read again (`saysTheListIsStale`): a run decided by
             somebody else is gone, and without this the moderator would watch it go with no word
             about why. Said over the table, where the row stood is no longer anywhere. */
          const saidOfNoRow = said !== null && !waiting.some((one) => one.id === said.id) ? said : null
          /* THE ONE ROW THE TAB KEY STOPS AT: the row last in focus while it is still in the list, and the first
             row otherwise. Held for the keys and for the effect that takes every other row out of the order of
             Tab, and the order of the rows for the arrows and for the row the focus goes to after a decision. */
          const stop = waiting.some((one) => one.id === current) ? current : (waiting[0]?.id ?? null)

          tabStop.current = stop
          listed.current = waiting.map((one) => one.id)

          /* WHERE TO GO WHEN NOTHING WAITS HERE (plan of administration 7.7, approved with the drafts on
             28.11.2026): the next queue with something in it, by its name and without its number, and only among
             the queues this reader may open (`useQueueCounts`). Where none has, the sentence alone. */
          const next = counted.find(({ queue, count }) => queue.id !== QUEUE.results.id && count > 0)

          return (
            <>
              <TableBar
                action={
                  /* One decision for the whole queue (owner, 01.08.2026), offered only
                     where there is something for it to do: asked of everything waiting it
                     stood over a queue it would step over whole, and asked „Odobriti 0
                     stavki?" (review, 31.08.2026). It asks first, because an approval puts a
                     result into the standings and nothing undoes it. NO CHOICE OF ROWS beside
                     it (owner, 28.11.2026, O13: „ne treba da postoji opcija Odobri izabrane ...
                     A odobri sve treba da postoji"). */
                  sweepable.length > 0 ? (
                    <button
                      type="button"
                      className="button button--secondary"
                      aria-disabled={deciding}
                      onClick={() => {
                        if (deciding || !window.confirm(t('verification.approveAllAsk', { count: sweepable.length }))) {
                          return
                        }

                        void sweep(sweepable)
                      }}
                    >
                      {t('verification.approveAll')}
                    </button>
                  ) : undefined
                }
              >
                <h2 className="profile__section review-bar__title">
                  {t('review.waiting')} <span className="profile__count">{waiting.length}</span>
                </h2>
              </TableBar>

              <Swept count={swept} />

              {/* And how many the sweep stepped over, said where it says what it did:
                  without it the queue simply does not empty and nothing says why (owner,
                  31.08.2026). Only after a sweep, since before one there is nothing to
                  explain. */}
              {swept !== null && leftOver > 0 && <p className="profile__empty">{t('review.sweptLeft', { count: leftOver })}</p>}

              {saidOfNoRow !== null && <WhatTheServerSaid answer={saidOfNoRow.answer} />}

              {waiting.length === 0 ? (
                <p className="profile__empty">
                  <span>{t('review.empty')}</span>
                  {next !== undefined && (
                    <>
                      {' '}
                      {t('review.next')} <Link to={`/${locale}/${next.queue.path}`}>{t(next.queue.labelKey)}</Link>
                    </>
                  )}
                </p>
              ) : (
                <>
                  <div className="table-scroll">
                    <table className="table table--compact review-table">
                      <caption className="visually-hidden">{t('review.waiting')}</caption>
                      <thead>
                        <tr>
                          <th scope="col">{t('newResult.date')}</th>
                          <th scope="col">{t('competitors.columns.member')}</th>
                          {/* „Trka" and not „Događaj": what stands in this column is the race
                              (owner, 23.08.2026). */}
                          <th scope="col">{t('profile.columns.race')}</th>
                          <th scope="col">{t('profile.columns.distance')}</th>
                          <th scope="col">{t('rankings.columns.ascent')}</th>
                          <th scope="col">{t('rankings.columns.descent')}</th>
                          <th scope="col">{t('profile.columns.time')}</th>
                          {/* The day it was sent, in a column of its own and never in place of
                              the day it was run (owner, 18.09.2026: „Odnosno verifikator vidi kad
                              je rezultat poslat"): two days in one column would be read as one.
                              After the time, as the approved draft has it (28.11.2026): this table
                              aligns its own columns (`ReviewQueue.css`), so the place of a column
                              no longer decides which side it reads from. */}
                          <th scope="col">{t('review.sentOn')}</th>
                          {/* NO POINTS, at any width: the owner's answer of 10.10.2026 (question 22),
                              „Bodovi izlaze iz reda za proveru", because points before an approval
                              count for nothing and the moderator decides the figures, not the points
                              (his decision of 28.09.2026 keeps them from being written „bilo kome
                              prilikom unosa parametara"). */}
                          <th scope="col">{t('review.decision')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {waiting.map((one) => {
                          const counted = countedOf(one)
                          const opened = unfolded === one.id
                          const proof = cardPictureOf(one, proofs)
                          const day = one.raceDate === null ? '' : formatShortDate(one.raceDate, locale)
                          const named = one.who === '' ? one.memberNumber : one.who

                          return (
                            <tr
                              key={one.id}
                              ref={rowFor(one.id)}
                              data-run={one.id}
                              className={opened ? 'review-table__row review-table__row--open' : 'review-table__row'}
                              /* THE LIST IS ONE STOP FOR TAB (plan of administration 14.4, derived from WCAG 2.2
                                 and approved with the drafts): the row in focus is reached by Tab and the others
                                 by the arrows, and the controls of every other row are taken out of the order of
                                 Tab by the effect above, so Tab from the row walks its own controls and then
                                 leaves the list. */
                              tabIndex={one.id === stop ? 0 : -1}
                              onFocus={() => {
                                setCurrent(one.id)
                              }}
                              onKeyDown={(pressed) => {
                                onRowKey(pressed, one.id)
                              }}
                            >
                              <td className="review-table__day">{day}</td>
                              <td className="review__member review-table__member">
                                {/* THE NAME AND THE NUMBER (owner, 28.11.2026, O6 of the plan of the
                                    administration: „kolona Član nosi ime i broj; ime se ne skraćuje"). The
                                    name is the one the server already serves on every row of every queue
                                    (`VerificationApi.Waiting.who`, off the member's own record and never
                                    behind the choice to hide a profile: the administration reads a hidden
                                    profile, PDL P23), whole and on one line beside the number at the width of
                                    a desktop, as the approved draft draws it. A row naming nobody has the
                                    number only. */}
                                {one.who !== '' && (
                                  <>
                                    <span className="review__who">{one.who}</span>{' '}
                                  </>
                                )}
                                <span className="table__member-number">{one.memberNumber}</span>
                                {/* THE ROW OF A TELEPHONE, under the name, and drawn only below the width of the
                                    table (`ReviewQueue.css`): the time, the distance, the day and the race, in that
                                    order so the dots cut the race and never the day (plan of administration,
                                    remark of 28.11.2026: „drugi red ide redom vreme · km · datum · trka").
                                    And the climb, the fall and the day it was sent on a line of their own
                                    under it, because a telephone shows the figures without a press (the owner's
                                    answer of 10.10.2026: „Red za proveru na telefonu pokazuje brojke (dužina,
                                    uspon, spust i „Poslato") ispod naziva trke"). Words only, no link: the
                                    links of the row are in its race, which the arrow opens. */}
                                <span className="review-table__line">
                                  {counted !== null && (
                                    <>
                                      <span className="review-table__time">{formatDuration(counted.seconds)}</span>
                                      {' · '}
                                      {t('units.kilometers', { value: formatNumber(counted.distanceKm, locale, 2) })}
                                      {' · '}
                                    </>
                                  )}
                                  {day !== '' && (
                                    <>
                                      {day}
                                      {' · '}
                                    </>
                                  )}
                                  {one.subject}
                                </span>
                                <span className="review-table__line">
                                  {counted !== null && (
                                    <>
                                      {t('review.ascentLine', { value: formatNumber(counted.ascentM, locale) })}
                                      {' · '}
                                      {t('review.descentLine', { value: formatNumber(counted.descentM, locale) })}
                                      {' · '}
                                    </>
                                  )}
                                  {t('review.sentLine', { day: formatShortDate(one.date, locale) })}
                                </span>
                              </td>
                              <td
                                id={`review-${one.id}-race`}
                                className={
                                  one.photoId === null ? 'review-table__race' : 'review-table__race review-table__race--proof'
                                }
                                /* THE WHOLE OF WHAT THE CELL CUTS, for the pointer: the row is one line at the width
                                   of a desktop and the dots take the town first, then the address or the note, then
                                   the race's name (plan of administration, 28.11.2026). A reader is read the cell's
                                   own words, which the dots never take out of the page. */
                                title={raceInWords(one, t)}
                              >
                                <RaceLine one={one} />
                                {/* THE PICTURE SENT AS PROOF, beside the run it proves (owner, 28.09.2026:
                                    „moderator ih vidi uz rezultat u redu za proveru"), drawn small in the row
                                    and opened whole by a press, because a proof is never cut (PDL P11). Drawn at
                                    every width, a telephone's included, and never folded away: a picture that is
                                    not on the screen still loads, and would open „Odobri" for a picture nobody
                                    saw (PDL, 27.09.2026: „Moderator mora da vidi sliku koju odobrava"). */}
                                <ProofPicture one={one} broken={proof === 'failed'} onOutcome={reportTheProof} />
                              </td>
                              <td>{counted === null ? '' : formatNumber(counted.distanceKm, locale, 2)}</td>
                              <td>{counted === null ? '' : formatNumber(counted.ascentM, locale)}</td>
                              <td>{counted === null ? '' : formatNumber(counted.descentM, locale)}</td>
                              <td>{counted === null ? '' : formatDuration(counted.seconds)}</td>
                              <td>{formatShortDate(one.date, locale)}</td>
                              <td className="review-table__act">
                                {/* The buttons in a box inside the cell, never on the cell itself:
                                    a `td` laid out as a flex container leaves the table and stops
                                    lining up with the row (Member.css). On a telephone they stay in the
                                    row, beside the words where they fit and under them where they do not
                                    (owner, 28.11.2026, O3: „radnje ostaju vidljive u redu"). */}
                                <div className="review__decide">
                                  {/* A run on a race the calendar does not hold is approved through
                                      the panel that names its race and in no other way (the owner's
                                      answer of 10.10.2026, „red NOVO se odobrava samo kroz panel u kom
                                      se upisuje ili bira trka"): a plain „Odobri" on it is not drawn,
                                      and the route refuses one anyway. Opening the panel decides
                                      nothing, so, like every button that opens a box, it is never
                                      told off. */}
                                  {onARaceNotInTheCalendar(one) && counted !== null ? (
                                    <button
                                      type="button"
                                      ref={buttonFor(one.id, 'race')}
                                      data-key={KEY.approve.toLowerCase()}
                                      aria-keyshortcuts={KEY.approve}
                                      /* `review__place` lets its four words wrap where the other buttons
                                         of the cell keep to one line (ReviewQueue.css says why). */
                                      className="button button--primary review__place"
                                      onClick={() => {
                                        openedFrom(one.id, 'race')
                                        setOpen(null)
                                        setFixing(null)
                                        setOpening((was) => was + 1)
                                        setPlacing({
                                          id: one.id,
                                          day: one.raceDate,
                                          raceName: one.subject,
                                          chosen: null,
                                          /* THE EVENT THE MEMBER NAMED (V66): the one he chose, linked by
                                             its key, or the name he typed; a run sent before V66 named
                                             none, and its race's name stands in, as it did. */
                                          eventName: one.eventName ?? one.subject,
                                          /* A run that names its event by its key names it by its name as
                                             well, the name it has now (`VerificationApi.Waiting`). */
                                          event:
                                            one.eventId === null ? null : { eventId: one.eventId, said: String(one.eventName) },
                                          /* The run's own town, to start a new event's place from
                                             (approved 19.10.2026: „popunjeno mestom prijave”). */
                                          city: one.city,
                                          country: one.country,
                                          /* What came with the run was written by nobody here. */
                                          countryWrote: null,
                                          kind: raceKind(one.raceKind),
                                          scored: one.eventKind !== 'unscored',
                                          written: writtenFrom(counted),
                                        })
                                      }}
                                    >
                                      {t('review.placeRace')}
                                    </button>
                                  ) : (
                                    <ActionButton
                                      symbol={SYMBOL.check}
                                      word={t('review.approve')}
                                      tipped={t('review.keyed', { word: t('review.approve'), key: KEY.approve })}
                                      data-key={KEY.approve.toLowerCase()}
                                      aria-keyshortcuts={KEY.approve}
                                      className="button button--primary"
                                      aria-disabled={deciding || !mayApprove(proof)}
                                      onClick={() => {
                                        void decide(one, anApproval())
                                      }}
                                    />
                                  )}
                                  {/* Opening a box decides nothing, so it is never told off; what
                                      the box sends is, while a decision is out (`decide`). */}
                                  <ActionButton
                                    symbol={SYMBOL.back}
                                    word={t('review.sendBack')}
                                    tipped={t('review.keyed', { word: t('review.sendBack'), key: KEY.refuse })}
                                    data-key={KEY.refuse.toLowerCase()}
                                    aria-keyshortcuts={KEY.refuse}
                                    className="button button--secondary"
                                    aria-disabled={!mayRefuse(proof)}
                                    ref={buttonFor(one.id, 'reason')}
                                    onClick={() => {
                                      if (!mayRefuse(cardPictureOf(one, proofs))) {
                                        return
                                      }

                                      openedFrom(one.id, 'reason')
                                      setFixing(null)
                                      setPlacing(null)
                                      setOpen({ id: one.id, memberNumber: one.memberNumber })
                                      setNote('')
                                    }}
                                  />
                                  {/* The figures alone are set only on a race the calendar holds: there
                                      the race answers which of them it fixes, and the route counts
                                      the rest at the moderator's numbers. On a race it does not hold
                                      they are set in the panel that names the race, and a row naming
                                      no run has no figures to set. */}
                                  {one.raceId !== null && counted !== null && (
                                    <ActionButton
                                      symbol={SYMBOL.pencil}
                                      word={t('review.amend')}
                                      tipped={t('review.keyed', { word: t('review.amend'), key: KEY.amend })}
                                      data-key={KEY.amend.toLowerCase()}
                                      aria-keyshortcuts={KEY.amend}
                                      className="button button--secondary"
                                      ref={buttonFor(one.id, 'figures')}
                                      onClick={() => {
                                        openedFrom(one.id, 'figures')
                                        setOpen(null)
                                        setPlacing(null)
                                        setFixing({
                                          id: one.id,
                                          kind: raceKind(one.raceKind),
                                          scored: one.eventKind !== 'unscored',
                                          written: writtenFrom(counted),
                                        })
                                      }}
                                    />
                                  )}
                                  {/* THE ARROW AT THE END OF THE ROW OF A TELEPHONE (owner, 28.11.2026, O3 and the
                                      approved draft): it opens what the two lines under the name do not carry,
                                      the race with its address or the member's words and the town, and the
                                      number. Named by the row, so a reader's list of controls tells them apart;
                                      not drawn from the width of the table up, where the row carries all of it. */}
                                  <ActionButton
                                    symbol={opened ? SYMBOL.up : SYMBOL.down}
                                    word={t(opened ? 'verification.foldCard' : 'verification.openCard')}
                                    name={t(opened ? 'verification.foldCardNamed' : 'verification.openCardNamed', { name: named })}
                                    className="button button--secondary review-table__toggle"
                                    aria-expanded={opened}
                                    aria-controls={`review-${one.id}-race`}
                                    onClick={() => {
                                      setUnfolded(opened ? null : one.id)
                                    }}
                                  />
                                </div>
                                {said?.id === one.id && <WhatTheServerSaid answer={said.answer} />}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* THE KEYS, SAID UNDER THE LIST where there is a keyboard to press them (O11), and every one of
                      them in the box that opens on „?" or on the press of the last of these words. */}
                  <p className="review-keys">
                    <kbd>{KEY.up}</kbd>
                    <kbd>{KEY.down}</kbd> {t('review.keys.lineRow')}
                    {' · '}
                    <kbd>{KEY.approve}</kbd> {t('review.keys.lineApprove')}
                    {' · '}
                    <kbd>{KEY.refuse}</kbd> {t('review.keys.lineRefuse')}
                    {' · '}
                    <kbd>{KEY.amend}</kbd> {t('review.keys.lineAmend')}
                    {' · '}
                    <kbd>{KEY.enter}</kbd> {t('review.keys.lineOpen')}
                    {' · '}
                    <button
                      type="button"
                      className="review-keys__all"
                      onClick={() => {
                        setKeysShown(true)
                      }}
                    >
                      <kbd>{KEY.list}</kbd> {t('review.keys.lineAll')}
                    </button>
                  </p>
                </>
              )}

              {keysShown && (
                <Prompt
                  title={t('review.keys.title')}
                  choices={[]}
                  decline={t('review.keys.close')}
                  onDecline={() => {
                    setKeysShown(false)
                  }}
                >
                  <dl className="review-keys__list">
                    <dt>
                      <kbd>{KEY.up}</kbd> <kbd>{KEY.down}</kbd> {t('review.keys.or')} <kbd>{KEY.upToo}</kbd>{' '}
                      <kbd>{KEY.downToo}</kbd>
                    </dt>
                    <dd>{t('review.keys.rows')}</dd>
                    <dt>
                      <kbd>{KEY.enter}</kbd>
                    </dt>
                    <dd>{t('review.keys.open')}</dd>
                    <dt>
                      <kbd>{KEY.approve}</kbd>
                    </dt>
                    <dd>{t('review.keys.approve')}</dd>
                    <dt>
                      <kbd>{KEY.refuse}</kbd>
                    </dt>
                    <dd>{t('review.keys.refuse')}</dd>
                    <dt>
                      <kbd>{KEY.amend}</kbd>
                    </dt>
                    <dd>{t('review.keys.amend')}</dd>
                    <dt>
                      <kbd>{KEY.picture}</kbd>
                    </dt>
                    <dd>{t('review.keys.picture')}</dd>
                    <dt>
                      <kbd>{KEY.list}</kbd>
                    </dt>
                    <dd>{t('review.keys.list')}</dd>
                  </dl>
                  <p className="review-keys__note">{t('review.keys.note')}</p>
                </Prompt>
              )}

              {fixing !== null && fixingRow !== undefined && (
                <AmendPanel
                  fixing={fixing}
                  deciding={deciding}
                  working={panelIsWorking}
                  onChange={setFixing}
                  onApprove={(amended) => {
                    void decide(fixingRow, anApprovalWith(amended))
                  }}
                  onCancel={() => {
                    giveTheFocusBack(new Set([fixing.id]))
                    setFixing(null)
                  }}
                />
              )}

              {/* Found again by the identity it was opened on, as the panel above is, and gone with
                  its row: a run another moderator decided leaves no panel open over nothing. */}
              {placing !== null && placingRow !== undefined && (
                <RaceForTheRun
                  key={opening}
                  placing={placing}
                  deciding={deciding}
                  working={placingIsWorking}
                  onChange={setPlacing}
                  onApprove={(answered) => {
                    void decide(placingRow, answered)
                  }}
                  onCancel={() => {
                    giveTheFocusBack(new Set([placing.id]))
                    setPlacing(null)
                  }}
                />
              )}

              {open !== null && (
                <div className="review__reason" role="group" aria-label={t('review.sendBack')}>
                  {/* Obligatory, and it says so both ways: the star for the eye and
                      `aria-required` for a reader (owner, 12.08.2026, „na svim formama za
                      unos i verifikaciju"). */}
                  <div className="rankings__field rankings__field--wide">
                    <AskedLabel id="review-reason">{t('review.reason')}</AskedLabel>
                    <input
                      id="review-reason"
                      type="text"
                      value={note}
                      aria-required="true"
                      /* What the box promises is what this item will do, asked of the one
                         rule that decides it (queues.ts) rather than written out here. */
                      placeholder={t(
                        refusalTo(QUEUE.results, { kind: '', memberNumber: open.memberNumber }) === null
                          ? 'review.reasonKeptPlaceholder'
                          : 'review.reasonPlaceholder',
                      )}
                      onChange={(event) => setNote(event.target.value)}
                    />
                  </div>
                  <div className="member__links">
                    <button
                      type="button"
                      className="button button--primary"
                      /* Written means written, spaces taken off, exactly as the forms decide
                         it (src/forms/validate.ts). Told off rather than switched off:
                         `disabled` takes the button out of the tab order and the line below
                         that says why with it. */
                      aria-disabled={note.trim() === '' || deciding}
                      aria-describedby={note.trim() === '' ? 'review-reason-waits' : undefined}
                      onClick={() => {
                        const row = waiting.find((each) => each.id === open.id)

                        /* Reachable means pressable, so the refusal lives here too. The row is
                           asked for again because a sweep may have settled it while the box
                           stood open, and then there is nothing left to refuse. */
                        if (note.trim() === '' || row === undefined) {
                          return
                        }

                        void decide(row, aRefusal(note.trim()))
                      }}
                    >
                      {t('review.confirmSendBack')}
                    </button>
                    {/* Told off, not switched off, and refused in its own handler as well, exactly
                        as `SendBack.tsx` has it: while the refusal this box sent is out, putting the
                        box away would close it over a request that goes on and take the reason with
                        it (owner, 02.10.2026: „Ne", „Odustani" i Escape dok zahtev još putuje ka
                        serveru su onemogućeni). Nothing here handles Escape, so there is no key to
                        refuse (`components/Prompt.tsx` says the same of itself). */}
                    <button
                      type="button"
                      className="button button--secondary"
                      aria-disabled={reasonIsWorking ? true : undefined}
                      onClick={() => {
                        if (reasonIsWorking) {
                          return
                        }

                        giveTheFocusBack(new Set([open.id]))
                        setOpen(null)
                      }}
                    >
                      {t('review.cancel')}
                    </button>
                  </div>

                  {/* SAID IN WORDS, ONLY WHILE IT IS TRUE (WCAG 2.2 AA, 4.1.3), in the portal's own
                      sentence for a request that is out (`results.sending`, as `SendBack.tsx` draws
                      it). It stands beside the line under it only if the moderator empties the field
                      while the request is out, which changes nothing about a request already sent:
                      the field is not locked, as it is not in `SendBack.tsx`. */}
                  {reasonIsWorking && (
                    <p className="rate__hint" role="status">
                      {t('results.sending')}
                    </p>
                  )}

                  {/* Why it will not go yet, said where it can be read rather than left to a
                      button that is simply dead. */}
                  {note.trim() === '' && (
                    <p id="review-reason-waits" className="rate__hint" role="status">
                      {t('review.reasonNeeded')}
                    </p>
                  )}
                </div>
              )}
            </>
          )
        }}
      </Resource>
    </div>
  )
}
