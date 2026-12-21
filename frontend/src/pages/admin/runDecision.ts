import { useRef, useState } from 'react'
import { clearResourceCache } from '../../data/client'
import type { WaitingRun } from '../../data/types'
import { inBoxes } from '../../forms/clock'
import type { RaceKind } from '../../data/types'
import { useSession } from '../../session/useSession'
import { askTheServer, type Answer } from '../account/askTheServer'
import { cardPictureOf, mayApprove, pictureKey, type Outcome, type Outcomes } from './cardPicture'
import { decisionPath, namingTheProof, type Answered } from './verificationWrites'
import type { Figure } from './amendFields'
import { countryName } from '../../data/countryName'
import { outsideHost, outsideLink } from '../../data/outsideLink'
import type { Translate } from '../../i18n/context'

/*
 * ONE DECISION ABOUT A WAITING RUN, IN ONE HOME FOR BOTH SCREENS THAT TAKE IT: the old queue of results
 * (`ReviewQueue.tsx`) and the windows of the screen „Događaji” (`EventTableWork.tsx`). Owner, 21.12.2026 (PDL „Događaji
 * faza 2 (radna lista)”, derived and his to object to): „logika odluke se izdvaja iz `ReviewQueue.tsx` u zajednički
 * modul koji koriste i stari i novi ekran”.
 *
 * <p>What is here is what a decision IS, whichever screen asks it: the guard against a second press while one is out,
 * the picture of a proof that must have been seen before an approval goes, the answer written down only once the server
 * says it did it, the caches an answer moves, and the list read again when a refusal says it is stale. What a screen
 * does around it (which row takes the focus, which panel closes) stays with the screen, and it is told inside the same
 * turn as the answer, so nothing is drawn between the two.
 */

/** A row the route would not settle, and what it said about it. Carried with the row's identity because the sentence
 *  belongs on the row it is about. */
export type ServerRefusal = { id: string; answer: Exclude<Answer, { got: 'done' }> }

/**
 * Whether this is a run on a race the calendar does not hold: a run, because it carries the day it was run, and on no
 * race of the calendar. A row naming no run carries neither and is not one. Asked in one place, because the mark in the
 * corner of the row, the buttons it offers and the work list of „Događaji” are about the same rows.
 */
export function onARaceNotInTheCalendar(one: WaitingRun): one is WaitingRun & { raceDate: string } {
  return one.raceId === null && one.raceDate !== null
}

/**
 * WHETHER THE ROUTE'S REFUSAL SAYS THE LIST ON THE SCREEN IS NO LONGER THE QUEUE, so the list is read again rather
 * than left standing (the review of T5, PENDING, „Odbijanje koje dokazuje da je ekran zastareo ostavlja zastareo
 * crtež"). A refusal in the route's own words, and an empty 404, are both about the row or the race as the screen drew
 * them; a fault of the server, a token refused and an answer that never came say nothing about the list.
 */
export function saysTheListIsStale(answer: Exclude<Answer, { got: 'done' }>): boolean {
  return answer.got === 'refused' || (answer.got === 'wrong' && answer.status === 404)
}

/** The four figures a run is counted on, all of them there. */
export type Counted = { distanceKm: number; ascentM: number; descentM: number; seconds: number }

/**
 * THE FIGURES A RUN WOULD BE COUNTED AT, or nothing where the row carries none: a results row naming no submission,
 * which V10 permits and nothing writes today. Asked once, here, so the table, the panels and the windows cannot each
 * decide it their own way.
 */
export function countedOf(one: WaitingRun): Counted | null {
  if (one.distanceKm === null || one.ascentM === null || one.descentM === null || one.seconds === null) {
    return null
  }

  return { distanceKm: one.distanceKm, ascentM: one.ascentM, descentM: one.descentM, seconds: one.seconds }
}

/** The boxes of the panel as they are written; all six are always held, and a race of each kind draws its own few. */
export type Written = Record<Figure, string>

/** The panel over one run of the calendar: its race's kind, whether that race is scored, and the boxes as written. */
export type Fixing = { id: string; kind: RaceKind; scored: boolean; written: Written }

/** The boxes seeded with the figures the row shows, so the moderator corrects a number rather than typing every one. */
export function writtenFrom(counted: Counted): Written {
  return {
    distanceKm: String(counted.distanceKm),
    ascentM: String(counted.ascentM),
    descentM: String(counted.descentM),
    ...inBoxes(counted.seconds),
  }
}

/**
 * THE CACHES A DECISION MOVES, dropped only after the answer that says the server took it.
 *
 * <p>Both answers move `attendance`: an approval counts the run, and a refusal stops a run that waited from being one the
 * profile counts (PDL P6, 07.12.2026). An approval moves the results. An approval that names a race to make writes an
 * event and a race into the calendar, so the calendar's two files go too, for the next panel that offers them
 * (`RaceForTheRun.tsx`, `racesToOffer`).
 */
export function dropWhatADecisionMoves(answered: Answered): void {
  clearResourceCache('verification')
  clearResourceCache('attendance')

  if (answered.approved) {
    clearResourceCache('results')
  }

  if (answered.newRace !== undefined) {
    clearResourceCache('events')
    clearResourceCache('races')
  }
}

/** The list read again after a refusal that says it is stale, with what the panel's list of races is read from. */
export function dropTheStaleList(): void {
  clearResourceCache('verification')
  clearResourceCache('races')
  clearResourceCache('events')
  clearResourceCache('attendance')
}

/**
 * THE DECISIONS OF ONE SCREEN ABOUT WAITING RUNS.
 *
 * @param onStale called after the stale list is dropped, so a screen that holds the list through a revision reads it
 *                again (`ReviewQueue`); a screen that follows every drop needs nothing here
 */
export function useRunDecisions(onStale: () => void = () => undefined) {
  const { settle } = useSession()
  /**
   * Whether a decision is out with the route, so a second press before the first has answered cannot send a second
   * one: a ref and a state, because a second click fired before the render the state would cause reads the ref, and
   * the buttons read the state to say they are inert while one is out.
   */
  const outstanding = useRef(false)
  const [deciding, setDeciding] = useState(false)
  /** The run whose single decision is out, which `deciding` cannot say: a box over another run has nothing out. */
  const [outFor, setOutFor] = useState<string | null>(null)
  /** The one row the route last refused, and what it said. */
  const [said, setSaid] = useState<ServerRefusal | null>(null)
  /** What became of each picture sent as proof, as its own element reported it (`cardPicture.ts`). */
  const [proofs, setProofs] = useState<Outcomes>(new Map())

  const reportTheProof = (id: string, photoId: number, outcome: Outcome): void => {
    setProofs((were) => new Map(were).set(pictureKey(id, photoId), outcome))
  }

  const readTheListAgain = (): void => {
    dropTheStaleList()
    onStale()
  }

  /** Work that must not run beside another decision: nothing where one is out, the flags held while it runs. */
  const whileNothingElseIsOut = async (work: () => Promise<void>): Promise<void> => {
    if (outstanding.current) {
      return
    }

    outstanding.current = true
    setDeciding(true)

    try {
      await work()
    } finally {
      outstanding.current = false
      setDeciding(false)
      setOutFor(null)
    }
  }

  /**
   * ONE ROW TO THE ROUTE, and what is written down here only once it says it did it. `settle` takes the row off every
   * list and the number off every count at once. No message is written to the member from here: the route writes it.
   *
   * @return whether the route recorded it
   */
  const sendOne = async (one: WaitingRun, answered: Answered): Promise<boolean> => {
    const answer = await askTheServer(decisionPath(one.id), namingTheProof(answered, one.photoId, one.crop))

    if (answer.got !== 'done') {
      setSaid({ id: one.id, answer })

      if (saysTheListIsStale(answer)) {
        readTheListAgain()
      }

      return false
    }

    settle(one.id, { status: answered.approved ? 'approved' : 'rejected', note: answered.reason, basis: '', memberNumber: '' })

    return true
  }

  /**
   * A SINGLE ROW'S DECISION, guarded against a second press while one is out, and never an approval of a picture nobody
   * has seen, whichever door it comes by.
   *
   * @param onAnswered told whether the route recorded it, inside the same turn as the answer and before the flags are
   *                   let go, so the screen closes its boxes and moves its focus with nothing drawn in between; never
   *                   told where nothing was sent
   */
  const decide = async (one: WaitingRun, answered: Answered, onAnswered: (done: boolean) => void): Promise<void> => {
    if (answered.approved && !mayApprove(cardPictureOf(one, proofs))) {
      return
    }

    await whileNothingElseIsOut(async () => {
      setOutFor(one.id)

      const done = await sendOne(one, answered)

      if (done) {
        setSaid(null)
        dropWhatADecisionMoves(answered)
      }

      onAnswered(done)
    })
  }

  return { deciding, outFor, said, setSaid, proofs, reportTheProof, readTheListAgain, whileNothingElseIsOut, decide }
}

/**
 * THE KEYS OF THE LIST (owner, 28.11.2026, O11), each said once: in the box of its control, in the line under the
 * list and in the box of keys, and heard on the row (`onRowKey`). The same letters in both languages, since a
 * moderator's hand learns the key and not the word.
 */
export const KEY = {
  approve: 'O',
  refuse: 'V',
  amend: 'I',
  picture: 'S',
  up: '↑',
  down: '↓',
  upToo: 'K',
  downToo: 'J',
  enter: 'Enter',
  list: '?',
} as const

/** The words of the race's cell, whole, in the order it draws them: what the pointer is shown over a cut line. */
export function raceInWords(one: WaitingRun, t: Translate): string {
  const link = outsideLink(one.link)

  return [
    onARaceNotInTheCalendar(one) ? t('review.newRace') : '',
    link === undefined ? one.subject : `${one.subject} ${outsideHost(one.link)}`,
    one.kind === 'correction' ? t('admin.corrected') : '',
    one.eventKind === 'unscored' ? t('event.kind.unscored') : '',
    link === undefined && one.link !== '' ? t('review.unusableLink') : '',
    one.body,
    one.city === '' ? '' : `${t('newResult.city')}: ${one.city}${one.country === '' ? '' : ` (${countryName(one.country)})`}`,
  ]
    .filter((part) => part !== '')
    .join(' · ')
}
