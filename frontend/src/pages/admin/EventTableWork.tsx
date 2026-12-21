import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionButton } from '../../components/ActionButton'
import { AddressesAsLinks } from '../../components/AddressesAsLinks'
import { countryName } from '../../data/countryName'
import { Prompt } from '../../components/Prompt'
import { Stars } from '../../components/Stars'
import { outsideHost, outsideLink } from '../../data/outsideLink'
import { raceKind } from '../../data/raceKind'
import { RATING_MARKS, type BtlEvent, type PendingItem, type Race, type Result } from '../../data/types'
import { AskedLabel } from '../../forms/AskedLabel'
import { formatDistance, formatNumber, formatNumericDate, formatShortDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { saysNothing } from '../event/commentWrites'
import { overall, rated } from '../event/overall'
import { cardPictureOf, mayApprove, mayRefuse } from './cardPicture'
import { authorHasAResult, figureOf, nameOfANewRace, seasonSentenceOf, type EventTask, type RunTask } from './eventWork'
import type { CarriedComment } from './eventTableList'
import { PendingQueue } from './PendingQueue'
import { thePublishedCommentDeleted } from './publishedCommentWrites'
import type { Placing } from './placingTheRace'
import { QUEUE } from './queues'
import { RaceForTheRun } from './RaceForTheRun'
import { KEY, useRunDecisions, writtenFrom, type Fixing } from './runDecision'
import { AmendPanel, ProofPicture } from './RunPanels'
import { aRefusal, anApproval, anApprovalWith } from './verificationWrites'
import { WhatTheServerSaid } from './WhatTheServerSaid'
import { hand, isTheQuickSecondPress, theLetterThatCameBefore, windowLeft } from './lettersHand'
import '../../styles/outsideLink.css'

/*
 * THE WINDOWS OF THE WORK LIST OF „DOGAĐAJI” (the plan of 20.12.2026, „Faza 2: radna lista … prozori Prijava rezultata,
 * Ispravka i Upiši trku sa svim današnjim radnjama i prečicama”; owner, 21.12.2026, (a): the comments waiting on one
 * event, with today's „Odobri” and „Obriši”).
 *
 * <p>The decision is the old queue's own, through the module both share (`runDecision.ts`): the guard against a second
 * press, the picture that must have been seen, the list read again on a stale refusal. The panels are the old queue's
 * own (`AmendPanel`, `RaceForTheRun`, `ProofPicture`), and so are the letters: O approves, V refuses, I corrects, S opens
 * the picture, and only while the focus is in the window (the plan: „Prečice rade u prozoru moderacije kao danas”).
 *
 * <p><b>No lock is taken</b>: „Zaključavanje sa preostalim vremenom se ne radi u fazi 2” (PDL „Događaji faza 2”, derived
 * 21.12.2026 from „Moderatora nema do završetka administracije”). Two decisions about one item are still refused by the
 * server („O stavci je već odlučeno.”), whose sentence the window says.
 */

/** The fields of a window, where a letter is a letter and never a decision. */
const TYPING = 'input:focus, textarea:focus, select:focus'

/**
 * ONE KEY PRESSED WHILE A WINDOW OF THE WORK LIST STANDS: the four letters press the window's OWN control that says the
 * letter in its box, so a key is never a second door with rules of its own (the old queue's `onRowKey`, the same words),
 * and never while the focus is in one of its fields. The window is a dialog that holds the focus (`Prompt`), so a key
 * pressed while it stands is pressed in it.
 *
 * <p>**A HELD LETTER IS ONE PRESS** (owner, 21.12.2026, PDL „Događaji faza 2 (radna lista)”, (d): „Držano slovo u
 * prozoru radne liste (O, V, I, S) računa se kao jedan pritisak”, the way a held Enter is one press in `Prompt`): a
 * press that is a repeat of the one before it is no press, so a hand still on the O when the window goes on to the next
 * task decides nothing of it.
 */
function pressTheKeyedControl(pressed: KeyboardEvent, within: HTMLElement, wasQuick: (letter: string) => boolean): void {
  if (pressed.repeat || pressed.altKey || pressed.ctrlKey || pressed.metaKey || within.querySelector(TYPING) !== null) {
    return
  }

  const letter = pressed.key.toLowerCase()
  const control = within.querySelector<HTMLElement>(`[data-key="${letter}"]`)

  if (control !== null) {
    pressed.preventDefault()

    if (!wasQuick(letter)) {
      hand.letter = letter
      control.click()
    }
  }
}

/**
 * The letters of the window, heard for as long as its body stands (a ref that cleans up after itself, React 19), and
 * **only once the task it stands on has been drawn** (owner, 21.12.2026, (d): „slovo deluje tek kad se nova stavka
 * prikaže”): a window is put on the page with the task it is about, so a letter pressed in the moment between the
 * answer that went on to it and the first frame that shows it was pressed at something nobody has seen. Measured in
 * Chrome (`geometry/heldLetterInTheWindow.geometry.ts`): an O pressed 60 ms after the answer approved the next report.
 * The window is heard from the frame after the one that drew it (two frames asked for, the second of which runs after the
 * first has been painted), and a letter pressed before that is not counted.
 */
function useTheKeysOfTheWindow() {
  return useCallback((body: HTMLDivElement) => {
    let drawn = false
    let shownAt = 0
    const before = theLetterThatCameBefore()
    const hear = (pressed: KeyboardEvent) => {
      if (drawn) {
        pressTheKeyedControl(pressed, body, (letter) => isTheQuickSecondPress(letter, before, shownAt))
      }
    }
    let second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        drawn = true
        shownAt = performance.now()
      })
    })

    body.ownerDocument.addEventListener('keydown', hear)

    return () => {
      windowLeft()
      cancelAnimationFrame(first)
      cancelAnimationFrame(second)
      body.ownerDocument.removeEventListener('keydown', hear)
    }
  }, [])
}

/** The letters of a card that decide it, as the queue of comments hears them (`PendingQueue`, `KEYED`). */
const DECIDING = new Set([KEY.approve, KEY.refuse, KEY.amend].map((one) => one.toLowerCase()))

/**
 * The letters of the comments, as the box around the queue lets them through (owner, 21.12.2026, (d)). A repeat of a letter
 * that decides a card stops here, and **so does any letter between the moment the focus reaches a card and the second frame
 * after it** (the same gate as `useTheKeysOfTheWindow`, in the capture phase of this box since `PendingQueue`, which the
 * other queues share, is not touched): the queue gives the focus to the next card from an effect that may run before the
 * frame that shows it, and measured in Chrome (`geometry/heldLetterInTheWindow.geometry.ts`) an O pressed in that moment
 * approved the second comment in 5 of 20 tries. No field stands in the cards of the comments (V opens no box of a reason on
 * one, and a comment is approved or deleted and never corrected), so a letter is never typed here.
 */
function useTheLettersOfTheComments() {
  const gate = useRef({ shut: false, first: 0, second: 0, shownAt: 0, before: '' })

  useEffect(() => {
    const own = gate.current
    own.before = theLetterThatCameBefore()

    return () => {
      windowLeft()
      cancelAnimationFrame(own.first)
      cancelAnimationFrame(own.second)
    }
  }, [])

  const onFocusCapture = useCallback((focused: React.FocusEvent<HTMLElement>) => {
    if (!focused.target.matches('li[tabindex]')) {
      return
    }
    const own = gate.current
    cancelAnimationFrame(own.first)
    cancelAnimationFrame(own.second)
    own.shut = true
    own.first = requestAnimationFrame(() => {
      own.second = requestAnimationFrame(() => {
        own.shut = false
        own.shownAt = performance.now()
      })
    })
  }, [])

  const onKeyDownCapture = useCallback((pressed: React.KeyboardEvent<HTMLElement>) => {
    const own = gate.current
    const letter = pressed.key.toLowerCase()

    if (!DECIDING.has(letter)) {
      return
    }

    if (pressed.repeat || own.shut || isTheQuickSecondPress(letter, own.before, own.shownAt)) {
      pressed.preventDefault()
      pressed.stopPropagation()

      return
    }

    own.before = letter
    hand.letter = letter
  }, [])

  return { onFocusCapture, onKeyDownCapture }
}

/** What a task is called when the window says which comes next. */
function nextWords(task: EventTask, t: (key: string, params?: Record<string, string | number>) => string): string {
  return task.kind === 'comment'
    ? t('eventTable.work.nextComments', { event: task.item.subject })
    : t('eventTable.work.next', { who: task.item.who, race: task.item.subject })
}

/**
 * „PRIJAVA REZULTATA”, „ISPRAVKA URAČUNATOG REZULTATA” AND „UPIŠI TRKU”: one window for the three, because the three are
 * one decision about one waiting run and differ in what they show and which panel opens (the plan, „Prozori”).
 */
export function RunWindow({
  task,
  counted,
  at,
  count,
  next,
  frozen,
  events,
  races,
  onClose,
}: {
  task: RunTask
  /** The counted result a correction would replace, where it is among those read. */
  counted: Result | undefined
  /** Where it stands in the work list, counting from one, and how many the list holds. */
  at: number
  count: number
  /** The task the window goes on to after the decision, or nothing where this is the last. */
  next: EventTask | undefined
  /** The seasons the freeze has written down, or nothing while not known. */
  frozen: readonly number[] | null
  /** The events and the races the screen has read, which the panel that names a race offers (`RaceForTheRun`). */
  events: BtlEvent[]
  races: Race[]
  onClose: () => void
}) {
  const { locale, t } = useI18n()
  const one = task.item
  const { deciding, outFor, said, proofs, reportTheProof, decide } = useRunDecisions()
  const figures = task.counted
  const [reason, setReason] = useState<string | null>(null)
  const [fixing, setFixing] = useState<Fixing | null>(null)
  /* THE PANEL THAT NAMES THE RACE IS OPEN FROM THE START on a new race: it is the only way such a run is approved (the
     owner's answer of 10.10.2026, „red NOVO se odobrava samo kroz panel u kom se upisuje ili bira trka”). */
  const [placing, setPlacing] = useState<Placing | null>(() =>
    task.kind !== 'newRace'
      ? null
      : {
          id: one.id,
          day: task.day,
          raceName: one.subject,
          chosen: null,
          eventName: nameOfANewRace(task),
          event: one.eventId === null ? null : { eventId: one.eventId, said: String(one.eventName) },
          city: one.city,
          country: one.country,
          countryWrote: null,
          kind: raceKind(one.raceKind),
          scored: one.eventKind !== 'unscored',
          written: writtenFrom(figures),
        },
  )
  const body = useTheKeysOfTheWindow()
  const working = outFor === one.id
  const proof = cardPictureOf(one, proofs)
  const day = task.day
  const season = seasonSentenceOf(day, frozen)
  const timed = raceKind(one.raceKind) === 'time'
  const link = outsideLink(one.link)
  const title =
    task.kind === 'report'
      ? 'eventTable.work.reportTitle'
      : task.kind === 'correction'
        ? 'eventTable.work.correctionTitle'
        : 'eventTable.work.newRaceTitle'

  /** The window's own decision, and the boxes over it closed on any answer (owner, 02.10.2026). */
  const send = (answered: Parameters<typeof decide>[1]) => {
    void decide(one, answered, () => {
      setReason(null)
      setFixing(null)
    })
  }

  return (
    <Prompt
      title={t(title, { race: one.subject })}
      choices={[]}
      decline={t('eventTable.close')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <div className="event-work" ref={body}>
        <p className="event-work__who">
          {[
            t('eventTable.work.sentBy', {
              who: one.who,
              number: one.memberNumber,
              day: formatNumericDate(one.date),
            }),
            t('eventTable.work.position', { at, count }),
            ...(task.kind === 'newRace' ? [t('eventTable.work.notInCalendar')] : []),
          ].join(' · ')}
        </p>

        <dl className="event-work__facts">
          <dt>{t('eventTable.work.race')}</dt>
          <dd>
            {`${one.subject}, ${formatNumericDate(day)}`}
          </dd>
          {task.kind === 'newRace' && (
            <>
              <dt>{t('eventTable.work.event')}</dt>
              <dd>{nameOfANewRace(task)}</dd>
            </>
          )}
          {/* WHAT THE ROW OF THE OLD QUEUE SAID AND THE WINDOW DID NOT, carried over with phase 4 (the plan of 20.12.2026: „tek
              onda nestaju … stari ekrani”): the town the member wrote, in its own direction (owner, 10.10.2026: „moderator u
              redu vidi mesto koje je član upisao”), and that he sent it as a run of an unscored race, as a fact (PDL,
              15.11.2026, „moderator vrstu ne menja”). */}
          {one.city !== '' && (
            <>
              <dt>{t('newResult.city')}</dt>
              <dd>
                <bdi>{one.city}</bdi>
                {one.country !== '' && ` (${countryName(one.country)})`}
              </dd>
            </>
          )}
          {one.eventKind === 'unscored' && (
            <>
              <dt>{t('admin.field.kind')}</dt>
              <dd>{t('event.kind.unscored')}</dd>
            </>
          )}
          {!timed && (
            <>
              <dt>{t('eventTable.work.length')}</dt>
              <dd>{formatDistance(figures.distanceKm, locale, 2, 0)}</dd>
              <dt>{t('eventTable.work.climb')}</dt>
              <dd>{`+${formatNumber(figures.ascentM, locale)} −${formatNumber(figures.descentM, locale)} m`}</dd>
            </>
          )}
          {task.kind === 'correction' ? (
            <>
              <dt>{t('eventTable.work.counted')}</dt>
              <dd>{counted === undefined ? t('eventTable.work.notRead') : figureOf(one.raceKind, counted, locale)}</dd>
              <dt>{t('eventTable.work.asked')}</dt>
              <dd>{figureOf(one.raceKind, figures, locale)}</dd>
            </>
          ) : (
            <>
              <dt>{t(timed ? 'eventTable.work.distanceRun' : 'eventTable.work.time')}</dt>
              <dd>{figureOf(one.raceKind, figures, locale)}</dd>
            </>
          )}
          {(one.link !== '' || one.photoId !== null) && (
            <>
              <dt>{t('eventTable.work.proof')}</dt>
              <dd>
                {link !== undefined && (
                  <a href={link} rel="noreferrer noopener" target="_blank">
                    {outsideHost(one.link)}
                  </a>
                )}
                {/* That something was sent which the portal will not open (the old queue, review of 28.08.2026): the
                    address itself is not drawn, so nobody copies out what this screen will not hand a browser. */}
                {link === undefined && one.link !== '' && <span className="outside-host">{t('review.unusableLink')}</span>}
                <ProofPicture one={one} broken={proof === 'failed'} onOutcome={reportTheProof} />
              </dd>
            </>
          )}
          {one.body !== '' && (
            <>
              <dt>{t('eventTable.work.said')}</dt>
              {/* An address in his words is a link the moderator may press, and only one `addressesIn` accepts (owner,
                  03.10.2026, PDL P9: „prepoznavanje linka kao u opisu lige”); every other word stays as it was typed. */}
              <dd className="review__said">
                <AddressesAsLinks text={one.body} />
              </dd>
            </>
          )}
        </dl>

        {/* THE SEASON, said where it changes what the decision does and before the button is pressed (the plan:
            „Vidi se tamo gde menja ishod, u prozoru … pre nego što se pritisne dugme”). */}
        {season !== null && (
          <p className="event-work__season">
            {season.said === 'before'
              ? t('eventTable.season.before')
              : t('eventTable.season.frozen', { season: season.season })}
          </p>
        )}

        <div className="member__links">
          {task.kind !== 'newRace' && fixing === null && (
            <button
              type="button"
              className="button button--primary"
              data-key={KEY.approve.toLowerCase()}
              aria-keyshortcuts={KEY.approve}
              aria-disabled={deciding || !mayApprove(proof)}
              onClick={() => {
                send(anApproval())
              }}
            >
              {t('review.keyed', {
                word: t(task.kind === 'correction' ? 'eventTable.work.approveCorrection' : 'review.approve'),
                key: KEY.approve,
              })}
            </button>
          )}
          {task.kind !== 'newRace' && (
            <button
              type="button"
              className="button button--secondary"
              data-key={KEY.amend.toLowerCase()}
              aria-keyshortcuts={KEY.amend}
              onClick={() => {
                setReason(null)
                setFixing({ id: one.id, kind: raceKind(one.raceKind), scored: one.eventKind !== 'unscored', written: writtenFrom(figures) })
              }}
            >
              {t('review.keyed', { word: t('review.amend'), key: KEY.amend })}
            </button>
          )}
          <button
            type="button"
            className="button button--secondary"
            data-key={KEY.refuse.toLowerCase()}
            aria-keyshortcuts={KEY.refuse}
            aria-disabled={!mayRefuse(proof)}
            onClick={() => {
              if (!mayRefuse(cardPictureOf(one, proofs))) {
                return
              }

              setFixing(null)
              setReason('')
            }}
          >
            {t('review.keyed', { word: t('eventTable.work.refuse'), key: KEY.refuse })}
          </button>
        </div>

        {/* The decisions of this window are about this run alone, so what the route said is about it. */}
        {said !== null && <WhatTheServerSaid answer={said.answer} />}

        {fixing !== null && (
          <AmendPanel
            fixing={fixing}
            deciding={deciding}
            working={working}
            approveKey={KEY.approve}
            onChange={setFixing}
            onApprove={(amended) => {
              send(anApprovalWith(amended))
            }}
            onCancel={() => {
              setFixing(null)
            }}
          />
        )}

        {placing !== null && (
          <RaceForTheRun
            placing={placing}
            events={events}
            races={races}
            deciding={deciding}
            working={working}
            approveKey={KEY.approve}
            onChange={setPlacing}
            onApprove={(answered) => {
              send(answered)
            }}
            onCancel={onClose}
          />
        )}

        {reason !== null && (
          <div className="review__reason" role="group" aria-label={t('eventTable.work.refuse')}>
            <div className="rankings__field rankings__field--wide">
              <AskedLabel id="event-work-reason">{t('review.reason')}</AskedLabel>
              <input
                id="event-work-reason"
                type="text"
                value={reason}
                aria-required="true"
                /* A run is always sent by a member, so the reason always reaches him (`refusalTo`). */
                placeholder={t('review.reasonPlaceholder')}
                onChange={(typed) => {
                  setReason(typed.target.value)
                }}
              />
            </div>
            <div className="member__links">
              <button
                type="button"
                className="button button--primary"
                aria-disabled={reason.trim() === '' || deciding}
                aria-describedby={reason.trim() === '' ? 'event-work-reason-waits' : undefined}
                onClick={() => {
                  if (reason.trim() === '') {
                    return
                  }

                  send(aRefusal(reason.trim()))
                }}
              >
                {t('review.confirmSendBack')}
              </button>
              <button
                type="button"
                className="button button--secondary"
                aria-disabled={working ? true : undefined}
                onClick={() => {
                  if (working) {
                    return
                  }

                  setReason(null)
                }}
              >
                {t('review.cancel')}
              </button>
            </div>
            {reason.trim() === '' && (
              <p id="event-work-reason-waits" className="rate__hint" role="status">
                {t('review.reasonNeeded')}
              </p>
            )}
          </div>
        )}

        {next !== undefined && <p className="event-work__next">{nextWords(next, t)}</p>}
      </div>
    </Prompt>
  )
}

/**
 * „KOMENTARI” OF ONE EVENT, in two shapes (PDL „Događaji faza 3 (komentari)”, (e): „Prozor otvoren iz radne liste
 * („Zahteva akciju”) pokazuje samo komentare koji čekaju, kao u fazi 2; pun prozor (čekaju i objavljeni) otvara se sa
 * ekrana „Događaji””).
 *
 * <p><b>From the work list</b> (no `published`): the comments of the event that wait (owner, 21.12.2026, faza 2, (a):
 * „Komentar na čekanju u radnoj listi otvara prozor sa komentarima tog događaja koji čekaju, sa današnjim „Odobri” i
 * „Obriši”, i sa upozorenjem „Autor više nema odobren rezultat na ovom događaju.” kad važi (R4, 3)”). The cards of the
 * old queue of comments, one event's alone, so the decisions, the keys and the checks are its own.
 *
 * <p><b>From the screen „Događaji”</b> (`published` given): the same cards on top, and under them every published
 * comment of the event and of its earlier editions, newest first ((c): „gore stoje oni koji čekaju, ispod objavljeni,
 * najnoviji prvi”), each with „Obriši”, the marks-only rating too ((a): „„Obriši” stoji i uz ocenu samo zvezdicama”).
 * A published comment carries no warning about its author ((d)), and its deletion asks no note and leaves no trace
 * ((b)). In both shapes the words of every card are whole (owner, 19.12.2026: „Komentari se vide celi”), the cards that
 * wait included (`PendingQueue`, `wholeText`).
 */
export function CommentsWindow({
  event,
  name,
  races,
  results,
  next,
  published,
  waiting = true,
  onSaid,
  onClose,
}: {
  event: number
  name: string
  races: readonly Race[]
  /** Every approved result, or nothing while not known: no warning is said then, since it may not be true. */
  results: readonly Result[] | null
  /** The task the window goes on to when the last comment of the event is decided, said as the other windows say it. */
  next: EventTask | undefined
  /** The published comments of the event's chain, newest first, or nothing while they are not known: given by the
   *  screen „Događaji” alone, whose window holds every comment. */
  published?: readonly CarriedComment[] | null
  /** Whether a comment of the event waits, so the cards of the queue stand in the window. */
  waiting?: boolean
  /** What a deletion said, in the bubble of the screen. */
  onSaid?: (words: ReactNode) => void
  onClose: () => void
}) {
  const { locale, t } = useI18n()
  const letters = useTheLettersOfTheComments()
  const whole = published !== undefined
  const [asking, setAsking] = useState<CarriedComment | null>(null)
  const [working, setWorking] = useState(false)
  const [refused, setRefused] = useState<Exclude<Answer, { got: 'done' }> | null>(null)
  /* Nothing left to read once the last comment went: the window has nothing to hold, and closes. */
  const empty = whole && published !== null && published.length === 0 && !waiting

  useEffect(() => {
    if (empty) {
      onClose()
    }
  }, [empty, onClose])

  if (asking !== null) {
    /* „OBRIŠI KOMENTAR?” (the plan: „Komentar nestaje sa strane događaja. Ovo ne može da se vrati.”), in place of the
       window while it asks, the shape of every deletion on this screen (`EventTableWindows.tsx`). No note
       ((b): „Bez traga i bez polja za napomenu”), and Enter never confirms it: the window opens on its heading. */
    const goes = asking

    return (
      <Prompt
        title={t('eventTable.commentDeleteAsk')}
        choices={[
          {
            label: t('verification.delete'),
            onChoose: () => {
              setWorking(true)
              void thePublishedCommentDeleted(goes.comment)
                .then((answer) => {
                  /* Gone, or already gone (the member took it back or replaced it while the window stood): the
                     window goes back to the list, which is read again and draws what the server has. Only a deletion
                     that happened is said. */
                  if (answer.got === 'done' || saysNothing(answer)) {
                    setRefused(null)
                    setAsking(null)
                    if (answer.got === 'done') {
                      onSaid?.(t('eventTable.commentGone'))
                    }
                  } else {
                    setRefused(answer)
                  }
                })
                .finally(() => {
                  setWorking(false)
                })
            },
          },
        ]}
        decline={t('eventTable.cancel')}
        onDecline={() => {
          setRefused(null)
          setAsking(null)
        }}
        working={working ? t('results.sending') : undefined}
      >
        <p>{[goes.comment.who, name, formatShortDate(goes.comment.date, locale)].join(' · ')}</p>
        <p>
          {t('eventTable.commentGoes')} {t('eventTable.cannotBeUndone')}
        </p>
        <div role="status">{refused === null ? null : <ServerSaid answer={refused} refusals={{}} />}</div>
      </Prompt>
    )
  }

  return (
    <Prompt
      title={t(whole ? 'eventTable.commentsTitle' : 'eventTable.work.commentsTitle', { event: name })}
      choices={[]}
      decline={t('eventTable.close')}
      onDecline={onClose}
    >
      {waiting && (
        <>
          {whole && <h3 className="event-comments__heading">{t('eventTable.commentsWaiting')}</h3>}
          {/* A HELD LETTER IS ONE PRESS here as in the windows of the runs (owner, 21.12.2026, (d)): the card of the next
              comment takes the focus once this one is decided, and a hand still on the O would decide it too. Taken in
              the capture phase of a box that draws nothing of its own, so `PendingQueue`, which the other queues share
              and which is not touched here, never hears the repeat; the arrows are not among the letters, and walk the
              list held. */}
          <div className={whole ? 'event-work__comments event-comments__waiting' : 'event-work__comments'} {...letters}>
            <PendingQueue
              queue={QUEUE.comments}
              onlyAbout={String(event)}
              wholeText
              warningOf={(one: PendingItem) =>
                authorHasAResult(one, event, races, results) === false ? t('eventTable.work.authorLost') : null
              }
            />
          </div>
        </>
      )}
      {whole && (
        <>
          <h3 className="event-comments__heading">{t('eventTable.commentsPublished')}</h3>
          {published === null ? (
            <p className="event-comments__quiet">{t('eventTable.loading')}</p>
          ) : (
            <ul className="submissions event-comments" aria-label={t('eventTable.commentsPublished')}>
              {published.map((one) => (
                <PublishedComment key={one.comment.id} carried={one} onDelete={() => setAsking(one)} />
              ))}
            </ul>
          )}
        </>
      )}
      {next !== undefined && <p className="event-work__next">{nextWords(next, t)}</p>}
    </Prompt>
  )
}

/**
 * ONE PUBLISHED COMMENT, drawn as the card of a comment that waits is drawn above it (`PendingQueue`): who, his number
 * while there is a profile to lead to (`CommentApi`), the day, the year of an earlier edition where it is one, the three
 * marks and the whole of its words, and „Obriši”.
 */
function PublishedComment({ carried, onDelete }: { carried: CarriedComment; onDelete: () => void }) {
  const { locale, t } = useI18n()
  const { comment, from } = carried

  return (
    <li className="submissions__item pending__item">
      <div className="pending__head">
        <div className="pending__who">
          <h4 className="pending__subject">{comment.who}</h4>
          <p className="pending__meta">
            {[
              ...(comment.memberNumber === null ? [] : [comment.memberNumber]),
              formatShortDate(comment.date, locale),
              ...(from === null ? [] : [t('event.fromEdition', { year: from })]),
            ].join(' · ')}
          </p>
        </div>
        <div className="pending__acts">
          <ActionButton
            symbol={SYMBOL.cross}
            word={t('verification.delete')}
            className="button button--secondary"
            /* The visible word inside the name it is read by (WCAG 2.2 SC 2.5.3). */
            name={t('verification.deleteNamed', { name: comment.who })}
            onClick={onDelete}
          />
        </div>
      </div>
      <dl className="pending__marks">
        {RATING_MARKS.map((mark) => (
          <div key={mark}>
            <dt>{t(`event.rating.${mark}`)}</dt>
            <dd>
              <Stars label={t(`event.rating.${mark}`)} value={comment.rating[mark]} />
            </dd>
          </div>
        ))}
        <div>
          <dt>{t('event.rating.overall')}</dt>
          <dd className="pending__overall">
            {rated(comment.rating) ? formatNumber(overall(comment.rating), locale, 1) : t('event.rating.unrated')}
          </dd>
        </div>
      </dl>
      {comment.body !== '' && <p className="pending__body">{comment.body}</p>}
    </li>
  )
}
