import { useEffect, useRef, useState } from 'react'
import { Prompt } from '../../components/Prompt'
import { outsideHost, outsideLink } from '../../data/outsideLink'
import { raceKind } from '../../data/raceKind'
import type { PendingItem, Race, Result } from '../../data/types'
import { AskedLabel } from '../../forms/AskedLabel'
import { formatDistance, formatDuration, formatNumber, formatNumericDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { cardPictureOf, mayApprove, mayRefuse } from './cardPicture'
import { authorHasAResult, figureOfARun, seasonSentenceOf, type EventTask, type RunTask } from './eventWork'
import { PendingQueue } from './PendingQueue'
import type { Placing } from './placingTheRace'
import { QUEUE, refusalTo } from './queues'
import { RaceForTheRun } from './RaceForTheRun'
import { countedOf, KEY, useRunDecisions, writtenFrom, type Fixing } from './runDecision'
import { AmendPanel, ProofPicture } from './RunPanels'
import { aRefusal, anApproval, anApprovalWith } from './verificationWrites'
import { WhatTheServerSaid } from './WhatTheServerSaid'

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

/** Whether a key pressed in the window lands in a field, where a letter is a letter and never a decision. */
function inAField(target: EventTarget): boolean {
  return target instanceof HTMLElement && (target.closest('input, textarea, select, [contenteditable="true"]') !== null)
}

/**
 * ONE KEY PRESSED IN A WINDOW: the four letters press the window's OWN control that says the letter in its box, so a key
 * is never a second door with rules of its own (the old queue's `onRowKey`, the same words). Heard on the whole window,
 * its heading included, because the window opens with the focus on its heading (`Prompt`), and never from a field.
 */
function pressTheKeyedControl(pressed: KeyboardEvent, within: HTMLElement): void {
  if (pressed.altKey || pressed.ctrlKey || pressed.metaKey || pressed.target === null || inAField(pressed.target)) {
    return
  }

  const key = pressed.key.toLowerCase()

  if (![KEY.approve, KEY.refuse, KEY.amend, KEY.picture].some((one) => one.toLowerCase() === key)) {
    return
  }

  const control = within.querySelector<HTMLElement>(`[data-key="${key}"]`)

  if (control !== null) {
    pressed.preventDefault()
    control.click()
  }
}

/** The letters of the window, heard on the dialog that holds `body` for as long as it stands. */
function useTheKeysOfTheWindow() {
  const body = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const dialog = body.current?.closest<HTMLElement>('[role="dialog"]')

    if (dialog === null || dialog === undefined) {
      return
    }

    const hear = (pressed: KeyboardEvent) => {
      if (body.current !== null) {
        pressTheKeyedControl(pressed, body.current)
      }
    }

    dialog.addEventListener('keydown', hear)

    return () => {
      dialog.removeEventListener('keydown', hear)
    }
  }, [])

  return body
}

/** What a task is called when the window says which comes next. */
function nextWords(task: EventTask, t: (key: string, params?: Record<string, string | number>) => string): string {
  return task.kind === 'comment'
    ? t('eventTable.work.nextComments', { event: task.item.subject })
    : t('eventTable.work.next', { who: task.item.who === '' ? task.item.memberNumber : task.item.who, race: task.item.subject })
}

/**
 * „PRIJAVA REZULTATA”, „ISPRAVKA URAČUNATOG REZULTATA” AND „UPIŠI TRKU”: one window for the three, because the three are
 * one decision about one waiting run and differ in what they show and which panel opens (the plan, „Prozori”).
 */
export function RunWindow({
  task,
  race,
  counted,
  at,
  count,
  next,
  frozen,
  onClose,
}: {
  task: RunTask
  /** The race of the calendar it was run at, where there is one. */
  race: Race | undefined
  /** The counted result a correction would replace, where it is among those read. */
  counted: Result | undefined
  /** Where it stands in the work list, counting from one, and how many the list holds. */
  at: number
  count: number
  /** The task the window goes on to after the decision, or nothing where this is the last. */
  next: EventTask | undefined
  /** The seasons the freeze has written down, or nothing while not known. */
  frozen: readonly number[] | null
  onClose: () => void
}) {
  const { locale, t } = useI18n()
  const one = task.item
  const { deciding, outFor, said, proofs, reportTheProof, decide } = useRunDecisions()
  const figures = countedOf(one)
  const [reason, setReason] = useState<string | null>(null)
  const [fixing, setFixing] = useState<Fixing | null>(null)
  /* THE PANEL THAT NAMES THE RACE IS OPEN FROM THE START on a new race: it is the only way such a run is approved (the
     owner's answer of 10.10.2026, „red NOVO se odobrava samo kroz panel u kom se upisuje ili bira trka”). */
  const [placing, setPlacing] = useState<Placing | null>(() =>
    task.kind !== 'newRace' || figures === null || one.raceDate === null
      ? null
      : {
          id: one.id,
          day: one.raceDate,
          raceName: one.subject,
          chosen: null,
          eventName: one.eventName ?? one.subject,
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
  const day = one.raceDate ?? race?.date ?? null
  const season = day === null ? null : seasonSentenceOf(day, frozen)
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
              who: one.who === '' ? one.memberNumber : one.who,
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
            {one.subject}
            {day === null ? null : `, ${formatNumericDate(day)}`}
          </dd>
          {task.kind === 'newRace' && one.eventName !== null && (
            <>
              <dt>{t('eventTable.work.event')}</dt>
              <dd>{one.eventName}</dd>
            </>
          )}
          {figures !== null && !timed && (
            <>
              <dt>{t('eventTable.work.length')}</dt>
              <dd>{formatDistance(figures.distanceKm, locale, 2, 0)}</dd>
              <dt>{t('eventTable.work.climb')}</dt>
              <dd>{`+${formatNumber(figures.ascentM, locale)} −${formatNumber(figures.descentM, locale)} m`}</dd>
            </>
          )}
          {figures !== null && task.kind === 'correction' && (
            <>
              <dt>{t('eventTable.work.counted')}</dt>
              <dd>{counted === undefined ? t('eventTable.work.notRead') : timed ? formatDistance(counted.distanceKm, locale, 3) : formatDuration(counted.seconds)}</dd>
              <dt>{t('eventTable.work.asked')}</dt>
              <dd>{figureOfARun(one, locale)}</dd>
            </>
          )}
          {figures !== null && task.kind !== 'correction' && (
            <>
              <dt>{t(timed ? 'eventTable.work.distanceRun' : 'eventTable.work.time')}</dt>
              <dd>{figureOfARun(one, locale)}</dd>
            </>
          )}
          {(link !== undefined || one.photoId !== null) && (
            <>
              <dt>{t('eventTable.work.proof')}</dt>
              <dd>
                {link !== undefined && (
                  <a href={link} rel="noreferrer noopener" target="_blank">
                    {outsideHost(one.link)}
                  </a>
                )}
                <ProofPicture one={one} broken={proof === 'failed'} onOutcome={reportTheProof} />
              </dd>
            </>
          )}
          {one.body !== '' && (
            <>
              <dt>{t('eventTable.work.said')}</dt>
              <dd>{one.body}</dd>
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
          {task.kind !== 'newRace' && figures !== null && race !== undefined && (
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

        {said !== null && said.id === one.id && <WhatTheServerSaid answer={said.answer} />}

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
                placeholder={t(
                  refusalTo(QUEUE.results, { kind: '', memberNumber: one.memberNumber }) === null
                    ? 'review.reasonKeptPlaceholder'
                    : 'review.reasonPlaceholder',
                )}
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
 * „KOMENTARI NA ČEKANJU” OF ONE EVENT (owner, 21.12.2026, (a): „Komentar na čekanju u radnoj listi otvara prozor sa
 * komentarima tog događaja koji čekaju, sa današnjim „Odobri” i „Obriši”, i sa upozorenjem „Autor više nema odobren
 * rezultat na ovom događaju.” kad važi (R4, 3), već u fazi 2, pre ekrana komentara iz faze 3”). The cards of the old
 * queue of comments, one event's alone, so the decisions, the keys and the checks are its own.
 */
export function CommentsWindow({
  event,
  name,
  races,
  results,
  onClose,
}: {
  event: number
  name: string
  races: readonly Race[]
  /** Every approved result, or nothing while not known: no warning is said then, since it may not be true. */
  results: readonly Result[] | null
  onClose: () => void
}) {
  const { t } = useI18n()

  return (
    <Prompt title={t('eventTable.work.commentsTitle', { event: name })} choices={[]} decline={t('eventTable.close')} onDecline={onClose}>
      <PendingQueue
        queue={QUEUE.comments}
        onlyAbout={String(event)}
        warningOf={(one: PendingItem) =>
          authorHasAResult(one, event, races, results) === false ? t('eventTable.work.authorLost') : null
        }
      />
    </Prompt>
  )
}
