import { useCallback, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { DucatFamily } from './ducatRule'
import type { FrozenSeason } from './frozen'
import { useSession } from '../session/useSession'
import type { Message } from '../session/context'
import {
  addressOf,
  arrivedResource,
  clearResourceCache,
  isTheReadHeld,
  loadResource,
  timesDropped,
  watchTheDrops,
  type ReadableName,
  type ResourceName,
} from './client'
import { useI18n } from '../i18n/useI18n'
import type {
  Attending,
  BtlEvent,
  Competitor,
  EventComment,
  FrontPageSponsors,
  InboxLine,
  League,
  Moderator,
  PanelNotes,
  PanelSeason,
  PageDays,
  PageInBrief,
  PanelMail,
  PriceStanding,
  Price,
  Race,
  RacingPair,
  Result,
  Roster,
  RosterNotesCounts,
  Runner,
  SentRun,
  ServedMessage,
  ShownText,
  SponsorEntered,
  SystemHealth,
  StaticPage,
  Team,
  WhatIsWaiting,
} from './types'

/**
 * A READ THAT FAILED, AND THE WAY TO ASK AGAIN FOR IT.
 *
 * <p>Decision of 02.10.2026 (`btl-produkt/PDL.md`, PENDING stavka 368), in the words of the PDL's
 * record of it and not the owner's: „Spisak koji ne moze da se ucita KAZE to, umesto da izgleda
 * prazan, uz dugme „Pokusaj ponovo". Vazi za sve ekrane sa spiskom." The first half of it was
 * written for the two screens that drew a failure as an empty list; this is the second, and it is
 * carried by the state itself because every screen that goes through `Resource` reads this state:
 * a button on the component with nothing to call would have been a button on every screen that
 * each had to be handed what to ask.
 *
 * <p><b>Both fields are REQUIRED, and that is the point of putting them here.</b> A state built by
 * hand somewhere that does not know how to ask again is a compile error and not a screen with a
 * button that does nothing. Three test files built one by hand
 * (`components/Resource.test.tsx`, `data/data.test.tsx`, `pages/event/eventWaiting.test.tsx`), and
 * in production only `useResource` below does.
 */
export type FailedRead = {
  status: 'error'
  error: Error
  /**
   * Asks again for what failed, for EVERY reader of the same address that is showing the failure
   * and not only for the one whose button was pressed.
   *
   * <p>The portal reads one address in several places at once (the panel under the envelope and the
   * screen of messages, the header and any screen that lists members), and a retry that reached
   * only the pressed one would leave its neighbour saying „cannot be read" beside a screen that
   * had just read it - a sentence that lies, which is what the decision above is about. A reader
   * that already holds an answer is not asked: it has nothing to say again.
   */
  readAgain: () => void
  /** Whether an asking again is out. The first read of a screen is not one: nothing was pressed. */
  reading: boolean
}

export type ResourceState<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | FailedRead

/** A read that has ended, either way. */
export type Settled<T> = Exclude<ResourceState<T>, { status: 'loading' }>

/**
 * A READ A PAGE WAITS FOR AND DOES NOT DEPEND ON: its failure is handed on as an answer, so the page is drawn and
 * says so in the one place that needed it, where the reads combined beside it take the whole page with them.
 *
 * <p>One page asks for it, the profile, for the standing and the records (`pages/profile/Progress.tsx`): waited
 * for, so that the cards over the table of races are there at the first paint and the table is not pushed down
 * under a reader who has begun to read it.
 */
export function settled<T>(state: ResourceState<T>): ResourceState<Settled<T>> {
  return state.status === 'loading' ? state : { status: 'ready', data: state }
}

/**
 * A resource, ready from the first render once this visit has already read it.
 *
 * The wait is real only the first time. Everything after it was a wait for
 * nothing: the value was in hand, and the screen still drew a loading box for a
 * render because the only way to reach the value was through a promise. What
 * that cost was not a flash but the scroll: the router puts a reader back where
 * they were as soon as the screen commits, and a screen that is one loading box
 * tall at that moment has nowhere to be put back to (owner, 04.08.2026).
 *
 * @param how the three things a caller can say about HOW to read, all optional and all
 * absent on the fourteen that say nothing. Gathered into one record on 28.09.2026, when the
 * third arrived: a fourth positional argument would have made the one caller that wants only
 * the third pass two `undefined`s to reach it, which is the shape that later reads as a
 * mystery. See {@link HowToRead}.
 *
 * @param owner **Written the day a caller needed it, which is `useInbox` and no other**
 * (review of PR 406). Fifteen callers never pass this and are exactly as they were: every
 * one of them reads a resource whose answer is the same for anybody asking, so there is
 * nobody it could be owned by - `usePages`, the one that asks in a LANGUAGE, included, and
 * that is the distinction the two fields keep apart: a language changes the ADDRESS and so
 * is answered by the cache, while an owner is the same address answered differently per
 * caller and so has to be dropped. `useInbox` is the one resource whose answer differs per
 * caller (its own doc says so), and the owner it passes is the member asking - except on
 * `member/MessageDetail.tsx`, which asks `useInbox` for `{ reactive: false }` and so never
 * changes this hook's owner at all; its own doc has the measurement of why.
 *
 * **Read by the effect below, not adjusted here during the render.** A version that also
 * reset `state` the moment `owner` changed - during the render itself, before the effect
 * even runs - was written first, on the theory that a render showing the previous owner's
 * answer for one frame was worth closing on its own. Measured against every case this
 * change has (`inboxFromTheServer.test.tsx`): none of them can tell the two apart, because
 * `act` already carries a click through the effect and the fetch it starts before handing
 * control back, so by the time a case reads anything the effect has already run either way.
 * A guard that cannot be told from its own absence is not a guard (ADL A2), so the simpler
 * form is what stayed; naming the one-frame case this does not independently cover is more
 * honest than a `useState` nothing here exercises.
 *
 * **Two forms that DID fail on `teamInvite.test.tsx` with `MessageDetail.tsx` reacting,
 * kept apart from what this file actually runs so the next reader does not reach for a
 * mechanism already measured against the wrong one.** A `key` on the caller was tried first
 * (review of PR 406, second round): it forces a fresh read by tearing the whole subtree
 * down, `MessageDetail.tsx`'s `useCompetitors`/`useTeams`/`usePairs`/`useOverlay` included.
 * The render-time state adjustment described two paragraphs up - an earlier draft of this
 * very hook - was tried next. Both reached `TheMessage` finding no message, both correctly
 * returned `<NotFound />`, and both lost to it: `NotFound`'s own `<Navigate replace>` fired
 * from an effect that can land after a DIFFERENT navigation the caller already started
 * (`router.navigate` to the team page, in that file), and the router heard the redirect
 * last - three cases, same twenty second timeout, `TeamDetail` never called, both times.
 *
 * **What ships today - `owner` read only through this effect's `[name, owner]`, nothing
 * adjusted during render at all - is neither of those two, and a later review of this fix
 * measured it separately rather than carrying the verdict over: with `MessageDetail.tsx`
 * reacting, `teamInvite.test.tsx` ran twice at 34 passed, 0 failed, and the whole frontend
 * package once at 3396 passed, 1 failed - the one case built to require the narrower
 * behaviour `member/MessageDetail.tsx` still chooses.** An earlier draft of this doc
 * attached the first two mechanisms' failure to this one; that was wrong about which
 * mechanism it was describing, and is corrected here rather than left for the next reader
 * to disprove again.
 *
 * **That green run is not the same claim as a closed race, and is not why
 * `member/MessageDetail.tsx` still opts out.** `NotFound.tsx` is still `<Navigate replace>`
 * fired from an effect nothing here controls; a package that does not happen to hit this
 * timing on one machine says something about that machine's scheduling, not about whether
 * the window can still open under a slower fetch or a busier event loop. The doc on
 * `TheMessageAsked` has the full measurement and names what closing that gap for good
 * would need.
 *
 * @param revision **Written the day the portal gained a write that changes what a resource
 * ALREADY MOUNTED would answer, which is `POST /api/inbox/{id}/read` and no other** (PDL 27a,
 * 27.09.2026). `clearResourceCache` on its own drops the promise and says nothing to anybody
 * holding a state that came out of it: the panel in the header never unmounts while somebody
 * is signed in (`app/Shell.tsx` keeps it beside the outlet), so the envelope would have gone
 * on drawing the count it read at mount until the next sign in. Bumping this is what asks
 * again.
 *
 * **Optional, and the fifteen callers that do not pass it are byte-for-byte as they were**:
 * `undefined` on every render is one dependency that never changes, which is the same
 * nothing they had before this parameter existed. That is deliberate - the alternative
 * considered was making `clearResourceCache` itself notify every mounted reader, and it was
 * refused for its blast radius: one deletion of a member clears nine names in one
 * breath, and turning each of those into a re-read of a mounted screen is a change to every
 * administrative flow on the portal in a branch about an envelope.
 */
export type HowToRead = {
  owner?: string
  revision?: number
  /**
   * The language to ask this resource for, absent on the fourteen that have no language.
   *
   * <p>It reaches the address through `client.ts`'s `addressOf` and reaches the effect below
   * through that same address, so the language that is FETCHED and the language the effect
   * re-runs FOR are one value read once. Written as one field rather than as a language here
   * and an owner there for exactly that reason: those were the two halves the review of
   * 28.09.2026 named as the shape that tells each half and never tells the join.
   */
  language?: string
  /**
   * The one member whose answer of this name is asked for, absent everywhere but the profile
   * (`useHisResults`). Only the names of `client.ts`'s `ONE_MEMBERS_DOORS` answer one; like a
   * language it changes the ADDRESS and nothing else, so it reaches the fetch, the cache and the
   * effect through the one `addressOf`.
   */
  member?: string
  /** The one event whose answer is asked for, by its address (`client.ts`, `ONE_EVENTS_DOOR`; `useEditions`). */
  event?: string
  /**
   * Whether this reader asks the server at all, true when absent. **False is for a reader that knows
   * the server would answer it 404**: a moderator who holds no right to the resource (ADL A8), whose
   * header and navigation count what waits and would otherwise knock on a door the screen itself has
   * not offered him (owner, PDL 06.12.2026: „Moderator koji se prijavi radi na ekranu po svojim
   * pravima"; the shape is that of `CompetitorProfile`, which does not ask for the mark of a card that
   * is not public). Not asking is read as still loading and never as an answer, so a screen that waits
   * for it must not wait for ever (`admin/useQueueCounts.ts` says which are asked). Derived by the
   * coordinator on 07.12.2026 from those two decisions, not an option the owner chose.
   */
  asked?: boolean
}

/**
 * EVERY READER THAT IS SHOWING THE FAILURE OF AN ADDRESS, by address, each as the one thing that can
 * be done to it: tell it to read again.
 *
 * <p><b>Module scope and not a ref</b>, for the reason `inboxAnsweredFor` gives and in the shape
 * `whoIsDrawingTheInbox` has: several components read one address at once, so a retry has to be
 * something they can all be reached through, and one home means one decision. It is the inbox's
 * own arrangement made general - there, `theInboxHasChanged` reaches every mounted reader of one
 * name; here, `readAgain` reaches every mounted reader of one address that is showing a failure.
 *
 * <p><b>Only readers that FAILED are in it</b>, which is the whole difference from that
 * arrangement and is on purpose: a reader that holds an answer has nothing to say again, and
 * asking it would redraw a screen that is already right (and, where something had dropped the cache
 * in between, would ask the server for a list nobody is waiting for). A reader joins when its state
 * becomes a failure and leaves when it stops being one or when it goes.
 */
const showingTheFailureOf = new Map<string, Set<AFailureShown>>()

/**
 * WHAT CAN BE DONE TO A READER THAT IS SHOWING A FAILURE, and there are exactly two things.
 *
 * <p>`again` is the press on a button: ask the server once more. `answered` is the other half
 * (decision of 20.10.2026, `btl-produkt/ADL.md`, „Kad jedno mesto uspešno pročita istu adresu,
 * greška nestaje svuda gde se ta adresa čita"): somebody else read this very address and it
 * arrived, so the failure this reader is showing is no longer true and it takes the answer the
 * visit now holds. **`answered` asks the server NOTHING**, which is what keeps a success from
 * being able to start a loop: it moves a reader from a failure to the answer already in hand, and
 * a reader that holds an answer is not in this registry any more, so there is nobody left for a
 * second success to tell.
 */
type AFailureShown = {
  again: () => void
  answered: () => void
}

/** The readers showing the failure of one address, made on first use so that every caller can
 *  take it for granted (and so that no caller has a branch for „nobody has failed on this yet"
 *  that nothing could take). */
function whoShowsTheFailureOf(address: string): Set<AFailureShown> {
  let readers = showingTheFailureOf.get(address)

  if (readers === undefined) {
    readers = new Set()
    showingTheFailureOf.set(address, readers)
  }

  return readers
}

/**
 * Tells every reader that is showing the failure of this address to read it again.
 *
 * <p>Copied before it is walked, because each of them answers by changing its own state and that
 * is how it leaves the set once the answer lands: a set walked while it is emptied skips whoever
 * was behind the one that left.
 */
function askEveryoneAgain(address: string): void {
  for (const reader of [...whoShowsTheFailureOf(address)]) {
    reader.again()
  }
}

/**
 * Tells every reader that is showing the failure of this address that the address has arrived.
 *
 * <p><b>Said only by a SUCCESS and only to the readers of THE SAME ADDRESS</b>: a failure says
 * nothing to anybody (a reader that fails must never be the reason another one asks the server),
 * and a success on `/api/moderators` leaves the failure of `/api/leagues` where it is, because the
 * two are two facts. It is called from the answer of a read, which is a promise's callback and so
 * never inside a render, which is the one thing `clearResourceCache` could not promise when it
 * was made to notify (PR 609).
 *
 * <p>Copied before it is walked, for the reason written over {@link askEveryoneAgain}.
 */
function tellEveryoneItArrived(address: string): void {
  for (const reader of [...whoShowsTheFailureOf(address)]) {
    reader.answered()
  }
}

export function useResource<T>(name: ReadableName, how: HowToRead = {}): ResourceState<T> {
  const { owner, revision, language, event, member = event, asked = true } = how

  /* THE ADDRESS, WHICH IS WHAT THIS HOOK IS REALLY ABOUT, and the effect's dependency
     instead of `name`. For the fourteen names that pass no language it IS the name, one for
     one (`/api/<name>`), so nothing about them moves; for `pages` it is what makes a reader
     who switches language ask again, because the address he is on is not the address he had.
     Read from `client.ts` rather than built here, so there is no second place that decides
     what a language does to an address. */
  const address = addressOf(name, language, member)
  /* Read once, as this mounts, and never again while it is mounted - UNLESS `owner` or
   * `revision` changes, which the effect below now also answers to.
   *
   * Once is all that is wanted: what the first render of a screen holds is what
   * decides whether the router has a page to put a scroll position back into.
   * Reading it on every render would be reading a value nothing here is
   * subscribed to. */
  const [state, setState] = useState<ResourceState<T>>(() => atHand<T>(name, language, member))
  /* How many times this reader has been told to read again, and nothing else: a number that
     changes is a reason for the effect below to run once more. Two tellings that arrive before a
     redraw are one run, because both land in the same render. */
  const [attempt, setAttempt] = useState(0)

  /* Tells THIS reader, and only this one, to read again: it is marked as asking, which is what the
     screen draws while the request is out, and the effect below is made to run once more. Two
     tellings that arrive before a redraw are one run, because both land in the same render. Stable,
     because it calls two setters and reads nothing that moves. */
  const wake = useCallback((failure: FailedRead) => {
    setState({ ...failure, reading: true })
    setAttempt((were) => were + 1)
  }, [])

  useEffect(() => {
    /* Asked for even when the value is already in hand, and that is what closes
       the window: a value landing between the render and this effect is seen by
       neither, and a version of this that returned early here left the screen
       waiting for ever with nothing scheduled to take it off (there is a test for
       that, in useResource.test.tsx). `loadResource` answers from the promise it
       is already holding, so what it costs is a render nobody sees. */
    if (!asked) {
      return
    }

    let active = true

    const read = loadResource<T>(name, language, member)

    read.then(
      (data) => {
        if (active) {
          setState({ status: 'ready', data })
        }

        /* **Said even when THIS reader has gone, but only while THIS read is still the one the visit
           holds for the address** (review of PR 618, round 1, measured). What it says is about the
           address and not about the reader: the answer is in the visit's hands and every other reader
           that is still showing the failure of it is showing a sentence that stopped being true. But
           a read that `clearResourceCache` has thrown away since it was started - the caller changed,
           a write went through - is an answer to a question nobody is asking any more, and `atHand`
           would give the readers either nothing or, worse, the answer of whoever asked before. A
           caller who signed in as somebody else, whose own read failed, was handed the previous
           caller's inbox that way. Told to nobody when nobody failed, which is the whole of the cost
           to the names that never do. */
        if (isTheReadHeld(read, name, language, member)) {
          tellEveryoneItArrived(address)
        }
      },
      (error: Error) => {
        if (active) {
          /* `reading` false, and always a NEW state: the answer to an asking again that is a
             failure again is a state of its own, which is what lets a screen draw it as news. */
          const failure: FailedRead = {
            status: 'error',
            error,
            reading: false,
            /* **THIS READER FIRST, AND THEN EVERYBODY ELSE SHOWING THE SAME FAILURE**, and the order
               is the point. A reader joins the set below only after the commit that drew its button,
               and a press that came before that would have asked nobody - not even the reader it
               was pressed on. Measured on 02.10.2026, on the version that had only the set: in four
               of twenty-four runs of the cases that press the moment the sentence is in the
               document, one press did nothing at all and asked the server nothing. So the reader
               that owns the button never depends on being in the set; the set is only how the
               OTHERS are reached.
               Made here, per run of this effect, so it is bound to the address THIS run reads: made
               once per reader it would go on asking for the address the reader first had, and
               `pages` is the name whose address changes under a reader that stays (a reader who
               switches language). */
            readAgain: () => {
              wake(failure)
              askEveryoneAgain(address)
            },
          }

          setState(failure)
        }
      },
    )

    return () => {
      active = false
    }
    /* `address` AND NOT `name`: it carries the name and the language together, and for the
       fifteen callers that pass no language the two are the same value in a different sort
       (`/api/<name>`), so nothing about them moves. `language` is read inside this effect and
       is deliberately not listed beside it: it cannot change without `address` changing,
       because `address` is built from it, so listing it would be a second dependency saying
       the same thing. `attempt` is what a retry changes. */
  }, [address, owner, revision, attempt, wake, asked])

  /* A LAYOUT EFFECT AND NOT AN ORDINARY ONE, so that a reader is among the ones that can be told
     before the browser can hand a click to the button the same commit drew. An ordinary effect runs
     after the paint, and a press fast enough to come first (a case that presses the moment the
     sentence is in the document) found the set empty. The reader that was pressed does not need
     this (`readAgain` above asks it directly); the others do. */
  useLayoutEffect(() => {
    if (state.status !== 'error') {
      return
    }

    /* Told to read again by whoever asks for this address: the button that was pressed is on one
       reader and the failure it asks again for is on every reader of the address. It is the failure
       this very reader is showing, so nothing here reads state that could have moved since. */
    const failure = state
    const reader: AFailureShown = {
      again: () => {
        wake(failure)
      },
      /* Takes what the visit holds for the address, and only while this reader is still showing a
         failure: one that has been answered in the meantime (its own asking again came first) is
         left alone, so it is not handed a second state with the same words. Reads the cache and
         asks nobody. */
      answered: () => {
        setState((were) => (were.status === 'error' ? atHand<T>(name, language, member) : were))
      },
    }
    const alongside = whoShowsTheFailureOf(address)

    alongside.add(reader)

    return () => {
      /* **NO CASE HOLDS THIS LINE, and that is measured and not forgotten** (02.10.2026): the line
         taken out, every case stays green, because React drops an update for a reader that has gone
         and so a reader left in the set is told and answers nothing. What it keeps is MEMORY, a
         closure per failure that ended in a screen being left, and a case that pretended to hold it
         would be measuring itself. The mutation that proves the absence is in the description of
         the change. */
      alongside.delete(reader)
    }
  }, [state, address, name, language, member, wake])

  /* What was read while it was still asked for is not an answer once it is not: a role that changed
     under a mounted reader must not leave its counts behind. */
  return asked ? state : STILL_LOADING
}

const STILL_LOADING: ResourceState<never> = { status: 'loading' }

/**
 * HOW MANY TIMES THIS NAME HAS BEEN DROPPED FROM THE CACHE, as a number that re-draws the component
 * it is read in when it changes (PENDING 29561).
 *
 * <p>Meant to be put into a reader's `revision`, which is what makes a reader that is MOUNTED ask
 * again once something dropped its name: dropping the cache alone throws the promise away and tells
 * nobody who holds an answer from it (`HowToRead.revision`). It is asked of ONE name on purpose, so
 * a screen that reads `verification` does not read again because `places` was dropped; the
 * readers that follow a name this way are named where they do (`admin/pending.ts`), and the rest
 * are as they were.
 */
export function useHowManyTimesDropped(name: ResourceName): number {
  return useSyncExternalStore(watchTheDrops, () => timesDropped(name))
}

/** What this visit already holds for a resource, as a state a screen can draw. */
function atHand<T>(name: ReadableName, language?: string, member?: string): ResourceState<T> {
  const known = arrivedResource<T>(name, language, member)

  return known === undefined ? { status: 'loading' } : { status: 'ready', data: known }
}

/**
 * What a resource holds, or a stand-in until it does.
 *
 * For the places that must not wait and must not turn into an error message: the
 * count beside Verification in the header sits above every screen on the portal,
 * and the list of queues has seven rows of which any one file feeds two at most.
 * A number one short is better than a header that holds up the page, or a whole
 * screen refusing to draw over a file none of its rows come from. Everywhere
 * else <Resource> is the answer, because a screen showing half its data as if it
 * were all of it is worse than a screen saying it is broken.
 */
export function dataOr<T>(state: ResourceState<T>, fallback: T): T {
  return state.status === 'ready' ? state.data : fallback
}

/** Whether a resource failed, for the screens that carry on without it and have
 *  to say so rather than quietly counting it as empty. */
export function failed(...states: ResourceState<unknown>[]): boolean {
  return states.some((state) => state.status === 'error')
}

/**
 * The failure of what was read, as a state of its own.
 *
 * Written to give back the error state rather than the state that carries it,
 * because an error state says nothing about the shape of the data that never
 * arrived: this one fits the combined type without anything being asserted
 * about it, and `find` would have handed back a state of one resource's type
 * for all three to be called (ADL A14).
 *
 * <p><b>One failure is handed back as it is, and two or more are ONE failure that asks for all of
 * them.</b> With a single failure the state is the very object the reader holds, so nothing about
 * it is copied and a screen can tell it is the same one. With several (a server that is down fails
 * every file at once) a button that asked again for only the first would answer one press with
 * the second still saying it could not be read, and the reader would press twice for one fault.
 * The error shown is the first one's, as it always was; the asking is out while ANY of them is
 * asking, so the button is told off for as long as there is something it is waiting for.
 */
function theFailure(states: ResourceState<unknown>[]): FailedRead | undefined {
  const failures = states.filter((one): one is FailedRead => one.status === 'error')
  const [first, second] = failures

  if (first === undefined || second === undefined) {
    return first
  }

  return {
    status: 'error',
    error: first.error,
    readAgain: () => {
      for (const one of failures) {
        one.readAgain()
      }
    },
    reading: failures.some((one) => one.reading),
  }
}

/* One screen usually needs several resources at once, and it has to show one
 * loading state and one error, not three. Error wins over loading, because a
 * screen that is partly broken is broken. */
export function combineResources<A, B, C>(
  first: ResourceState<A>,
  second: ResourceState<B>,
  third: ResourceState<C>,
): ResourceState<[A, B, C]> {
  const failure = theFailure([first, second, third])

  if (failure !== undefined) {
    return failure
  }

  if (first.status !== 'ready' || second.status !== 'ready' || third.status !== 'ready') {
    return { status: 'loading' }
  }

  return { status: 'ready', data: [first.data, second.data, third.data] }
}

/** Four of them, for the front page, which reads competitors, events, results
 *  and races. */
export function combineFour<A, B, C, D>(
  first: ResourceState<A>,
  second: ResourceState<B>,
  third: ResourceState<C>,
  fourth: ResourceState<D>,
): ResourceState<[A, B, C, D]> {
  const failure = theFailure([first, second, third, fourth])

  if (failure !== undefined) {
    return failure
  }

  if (
    first.status !== 'ready' ||
    second.status !== 'ready' ||
    third.status !== 'ready' ||
    fourth.status !== 'ready'
  ) {
    return { status: 'loading' }
  }

  return { status: 'ready', data: [first.data, second.data, third.data, fourth.data] }
}

/** The same idea for the common case of exactly two resources. */
export function combinePair<A, B>(
  first: ResourceState<A>,
  second: ResourceState<B>,
): ResourceState<[A, B]> {
  const failure = theFailure([first, second])

  if (failure !== undefined) {
    return failure
  }

  if (first.status !== 'ready' || second.status !== 'ready') {
    return { status: 'loading' }
  }

  return { status: 'ready', data: [first.data, second.data] }
}

/**
 * A list read from the disc with what this visit deleted taken out of it.
 *
 * The prototype has no database, so a deletion is remembered in the session and
 * every screen has to read past it. The administration's own lists always did,
 * through `recordsOf`; the public screens read the file straight and did not,
 * which nobody noticed while deleting was something only the administration
 * could do to a record only the administration showed.
 *
 * Deleting an event is not that. The owner asked for a button on the event's own
 * page that removes the event and its races (03.08.2026), and the first thing
 * anybody does after pressing it is look at the calendar. An event that is still
 * there reads as a portal that did not do what it said.
 *
 * Three of them are read this way today: the events, their races, and the
 * results, because deleting an event takes all three. Teams, leagues and the
 * rest still read the file straight on their public screens, which is the same
 * hole and is older than this; closing it properly means the whole of
 * `recordsOf` moving down here, together with what an entity is, and that is a
 * change of its own rather than a line in this one.
 */
export function useLive<T>(state: ResourceState<T[]>, entity: string, idField: keyof T): ResourceState<T[]> {
  const { deletions } = useSession()
  const gone = deletions[entity]

  return useMemo(() => {
    if (state.status !== 'ready' || gone === undefined || gone.length === 0) {
      return state
    }

    return {
      status: 'ready',
      data: state.data.filter((one) => !gone.includes(String(one[idField]))),
    }
  }, [state, gone, idField])
}

/**
 * THE DUCATS, IN THE LANGUAGE OF THE ADDRESS THE READER IS ON, with each of the five words a coin is made of (the
 * name, the two legends, the woman's legend and what a run is counted in) replaced by what that reader is shown of it
 * (`DucatApi.Ducat.nameShown` and the four beside it; owner, PDL P18, 25.11.2026, „Ja ih prevedem ručno").
 *
 * <p><b>Replaced here and not at every screen that draws a coin</b>, because the ducat is a value the rule reads
 * (`ducatRule.ts`: its legends and its counted unit go into a sentence, a coin and a label) and every one of those
 * would otherwise have to ask the same question. Nothing writes a ducat, so there is no form that edits the Serbian
 * and could be handed an English one. The `lang` of the words is not needed: a hand translation is in the language
 * of the address, and the Serbian is in the language of the address when the address is Serbian.
 */
export const useDucats = (): ResourceState<DucatFamily[]> => {
  const { locale } = useI18n()
  const state = useResource<ServedDucat[]>(THE_DUCATS, { language: locale })

  return useMemo((): ResourceState<DucatFamily[]> => {
    if (state.status !== 'ready') {
      return state
    }

    return {
      status: 'ready',
      data: state.data.map((one) => ({
        ...one,
        name: one.nameShown?.text ?? one.name,
        top: one.topShown?.text ?? one.top,
        topFemale: one.topFemaleShown?.text ?? one.topFemale,
        bottom: one.bottomShown?.text ?? one.bottom,
        counted: one.countedShown?.text ?? one.counted,
      })),
    }
  }, [state])
}

/** What `GET /api/ducats?lang=` answers: the family, and what the reader is shown of its five words. */
type ServedDucat = DucatFamily & {
  nameShown?: ShownText
  topShown?: ShownText
  topFemaleShown?: ShownText
  bottomShown?: ShownText
  countedShown?: ShownText
}
/**
 * What is published under an event: what the server holds, and nothing laid beside it.
 *
 * **There is no overlay here, and that is a decision and not an omission.** Until 20.10.2026
 * this merged what the server held with a copy of every comment a moderator had let out during
 * the visit (`publish`, `SessionProvider`), drawn from the queue card: the card's number, the
 * card's day. It was written when approving a comment wrote to the browser alone (owner,
 * 06.08.2026: „approved a comment and nothing appeared anywhere"), and it stopped being true
 * when `VerificationWriteApi.decide` began publishing it. From then the server held the comment
 * under a number of its own, and held ONE rating per member per event: his older one is deleted
 * when the new one is published (PDL, 19.10.2026, „Jedna ocena po članu po događaju; nova zamenjuje
 * staru"). A copy kept here was a second comment by the same member, dated by the card, and the
 * overall mark counted both. The owner met it on QA.
 *
 * The reason the overlay existed is met the way `RateEvent.tsx` meets it for a rating published
 * at once: whoever changes what is published drops the cache (`PendingQueue.tsx`, after the
 * walk), so the next read of the event page is the server's answer.
 *
 * What it reads is the server and not the queue, for the reason this had from the start: the
 * event page is public, so every visitor's browser would fetch the whole moderation queue, which
 * carries pending members' addresses and the bodies of comments nobody has approved.
 */
/**
 * THE COMMENTS, READ AGAIN BY EVERY READER ON THE PAGE WHEN THEY CHANGE ON THE SERVER DURING A VISIT
 * (`theCommentsHaveChanged`). Two parts of one event page read them, the list under the event and the
 * mark beside its name, and the mark is worked out of the list, so it „deli sudbinu" (PDL P6,
 * 11.08.2026): a member who deletes his own rating (20.10.2026) is shown both without it, at once.
 */
export const useComments = () =>
  useResource<EventComment[]>('comments', {
    revision: useSyncExternalStore(whileDrawingTheComments, theCommentsRevisionNow),
  })

/**
 * THE COMMENTS IN THE LANGUAGE OF THE ADDRESS THE READER IS ON (`EventComment.bodyShown`; owner, PDL P18,
 * 25.11.2026), read again on the same occasions as `useComments` and read by the list under an event and nothing else:
 * the mark beside the name and the form that edits a member's own comment keep the comments as they were written.
 */
export const useCommentsInTheReadersLanguage = () => {
  const { locale } = useI18n()

  return useResource<EventComment[]>('comments', {
    language: locale,
    revision: useSyncExternalStore(whileDrawingTheComments, theCommentsRevisionNow),
  })
}

/** How many times the comments have changed on the server during this visit; see `theCommentsHaveChanged`. */
let commentsRevision = 0

const whoIsDrawingTheComments = new Set<() => void>()

/**
 * THE COMMENTS HAVE CHANGED ON THE SERVER, SAID BY WHOEVER CHANGED THEM, once the route has answered:
 * `theInboxHasChanged`'s shape, and for its reason - the cache is dropped and the number bumped in one
 * breath, because dropped without the bump nothing mounted reads again, and bumped without the drop
 * everything reads again and is handed the answer that is no longer true.
 */
export function theCommentsHaveChanged(): void {
  clearResourceCache('comments')
  commentsRevision += 1

  for (const listener of whoIsDrawingTheComments) {
    listener()
  }
}

/** `useSyncExternalStore`'s two halves, module-level so they stay the same across renders. */
function whileDrawingTheComments(listener: () => void): () => void {
  whoIsDrawingTheComments.add(listener)

  return () => {
    whoIsDrawingTheComments.delete(listener)
  }
}

function theCommentsRevisionNow(): number {
  return commentsRevision
}

/**
 * @param revision bumped by a screen of the administration that must ask again after its own writes
 *   (`admin/TeamTable.tsx`, `admin/PendingQueue.tsx`), beside dropping the cache. Every other caller passes none.
 */
export const useCompetitors = (revision?: number) =>
  useResource<Competitor[]>('competitors', { revision })
/**
 * THE MEMBERS IN THE LANGUAGE OF THE ADDRESS THE READER IS ON, so that each says what that reader is shown of his
 * biography (`Competitor.bioShown`; owner, PDL P18, 25.11.2026). **Read by the page of one member and by nothing
 * else**: it is the one screen that draws a biography of somebody else, and every other screen keeps the answer
 * with no language and the cache entry it always had.
 */
export const useCompetitorsInTheReadersLanguage = () => {
  const { locale } = useI18n()

  return useResource<Competitor[]>('competitors', { language: locale })
}
/**
 * Everybody a moderator who checks results may pick on the event page, for the rows of a save
 * (`ResultsByTheLeagueApi.runners`). Read only on that screen; nothing else draws it.
 */
export const useRunners = () => useResource<Runner[]>('results/runners')
export const useEvents = () => useLive(useResource<BtlEvent[]>('events'), 'events', 'id')
/**
 * THE EVENTS, IN THE LANGUAGE OF THE ADDRESS THE READER IS ON, so that each says what that reader is shown of its
 * description (`BtlEvent.descriptionShown`; owner, PDL P18, 25.11.2026, „Automatski prevod sadržaja koji posetilac
 * vidi”). The locale of the ADDRESS and not the dictionary's, for the reason `usePages` gives below.
 *
 * <p><b>Read by the page of an event and by nothing else</b>, because that page is the one screen that draws a
 * description. Every other screen keeps `useEvents`, the answer with no language, and with it the address and the
 * cache entry it always had; the one price is that the page of an event asks for the calendar once more per
 * language in a visit. A write that drops `events` drops this answer too (`clearResourceCache`, which drops every
 * language of a name it is given without one).
 */
export const useEventsInTheReadersLanguage = () => {
  const { locale } = useI18n()

  return useLive(useResource<BtlEvent[]>('events', { language: locale }), 'events', 'id')
}
/**
 * Who has said they are going, as the server keeps it.
 *
 * @param revision bumped by the one screen that writes it (`event/GoingToEvent.tsx`) once the
 *   server has said yes, beside dropping the cache, so the list it is drawing asks again: the
 *   shape `HowToRead.revision` was written for, and `theInboxHasChanged` keeps for the inbox.
 */
export const useAttendance = (revision?: number) =>
  useResource<Attending[]>('attendance', { revision })
export const useLeagues = (revision?: number) => useResource<League[]>(THE_LEAGUES, { revision })
/**
 * THE LEAGUES, IN THE LANGUAGE OF THE ADDRESS THE READER IS ON, so that each says what that reader is shown of its
 * rules and its prizes (`League.rulesShown`, `prizesShown`; owner, PDL P18, 25.11.2026). **Read by the screen that
 * draws those two texts and by nothing else**, the shape `useEventsInTheReadersLanguage` has and for its reason:
 * every other screen keeps `useLeagues`, the answer with no language, and the form of a league edits the texts as
 * they were written.
 */
export const useLeaguesInTheReadersLanguage = () => {
  const { locale } = useI18n()

  return useResource<League[]>(THE_LEAGUES, { language: locale })
}
/** The block „Sezona” of the panel of the administration, asked again whenever the list it is counted over is dropped. */
export const usePanelSeason = () =>
  useResource<PanelSeason>('panel/season', { revision: useHowManyTimesDropped('panel/season') })
/** The block „Poslednje beleške” of the panel, asked again whenever a note is written or a competitor goes. */
export const usePanelNotes = () =>
  useResource<PanelNotes>('panel/notes', { revision: useHowManyTimesDropped('panel/notes') })
/** Who of „Takmičari” has a note, asked for only where the administrator reads: a moderator is answered 404. */
export const useRosterNotes = (asked: boolean) =>
  useResource<RosterNotesCounts>('roster/notes', { revision: useHowManyTimesDropped('roster/notes'), asked })
export const useModerators = () => useResource<Moderator[]>('moderators')
export const useSystemHealth = () => useResource<SystemHealth>('panel/health')
/**
 * THE WRITTEN PAGES, IN THE LANGUAGE OF THE ADDRESS THE READER IS ON.
 *
 * <p><b>The only one of the seventeen that asks for a language, and the day it started is
 * 28.09.2026.</b> `GET /api/pages?lang=en` has answered in English since V43 put the words in
 * the tables, and this portal sent no parameter at all, so every reader on `/en` was served
 * the SERBIAN rulebook, terms of use and privacy policy. Measured before the change on
 * `/en/uslovi-koriscenja`: `/api/pages` asked for with no parameter, „Uslovi korišćenja"
 * drawn, and `document.documentElement.lang` saying `en` over every word of it - which
 * `i18n/config.ts` names as the one thing that must not happen, „`lang="en"` over Serbian
 * text makes a screen reader read it with English phonetics, which is unintelligible".
 *
 * <p><b>Why the locale of the ADDRESS and not `dictionaryLocale(locale)`.</b> Those two
 * answer different questions and `PageApi` says so in as many words: that table knows „the
 * language of a SWITCH", and what is wanted here is the language the reader ASKED FOR. The
 * server decides what it can answer with and says which language each page really came back
 * in, per page; asking in the dictionary's language instead would hand the server an answer
 * it had already worked out, and would ask in Serbian for a locale that has a translation of
 * the pages but not of the interface.
 *
 * <p><b>What happens to a page that has no translation is the owner's decision and not this
 * hook's</b> (ADL, 18.09.2026, his own choice among outcomes he was priced: „Kad prevoda nema,
 * vraca se na srpski, BEZ napomene. Citalac uvek dobije tekst i portal nema rupu"). So nothing
 * here checks, nothing falls back and nothing apologises: the route serves the original whole
 * (`PageApi.pagesIn`, „whole or nothing") and the screen draws what came. The one thing the
 * screens do add is the `lang` attribute of the element the words are drawn in, read off the
 * page's own `language` field - which is not a notice to anybody, and is what keeps that
 * decision from being read aloud in the wrong phonetics.
 */
export function usePages(): ResourceState<StaticPage[]> {
  const { locale } = useI18n()

  return useResource<StaticPage[]>('pages', { language: locale })
}
/**
 * THE SPONSOR OF THE DAY AND THE STRIP, IN THE LANGUAGE OF THE ADDRESS THE READER IS ON (PDL
 * 24.11.2026, „Opis ima srpsku i englesku verziju; ako engleska nije upisana, engleska naslovna
 * pokazuje srpsku").
 *
 * <p>The locale of the ADDRESS and not the dictionary's, for the reason `usePages` gives above, which
 * is the same question asked of a second table: the server decides what it can answer with and says on
 * every sponsor which language its description really came back in (`SponsorShown.language`), so
 * nothing here falls back and nothing checks.
 */
export function useSponsors(): ResourceState<FrontPageSponsors> {
  const { locale } = useI18n()

  return useResource<FrontPageSponsors>('sponsors', { language: locale })
}
/**
 * Every sponsor, as the administration's list draws them (`SponsorWriteApi.all`).
 *
 * @param revision bumped by the screen that writes them (`admin/AdminSponsors.tsx`,
 *   `useHowManyTimesDropped('sponsors/all')`) once the server has said yes, so the list it is still
 *   showing asks again. Asked again rather than laid over with what was typed, because one write moves
 *   more than its own row: marking a new main sponsor takes the mark off the old one, and an arrow
 *   moves two places at once. Only the server knows both halves.
 */
export const useEnteredSponsors = (revision?: number) =>
  useResource<SponsorEntered[]>('sponsors/all', { revision })

/** The four written pages as the administration reads them, asked again after every write (`admin/pageWrites.ts`). */
export const usePagesInBrief = () =>
  useResource<PageInBrief[]>('pages/standing', { revision: useHowManyTimesDropped('pages/standing') })

/** The day each written page last changed and the day it changes next. */
export const usePageDays = () => useResource<PageDays[]>('page-days')

/** The letters of the portal day by day, for the block „Mejlovi” of the panel of the administration. */
export const usePanelMail = () => useResource<PanelMail>('panel/mail')

/** The price list as the administration reads it, asked again after every write (`admin/priceWrites.ts`). */
export const usePriceStanding = () =>
  useResource<PriceStanding>('pricing/standing', { revision: useHowManyTimesDropped('pricing/standing') })

/**
 * The price list, in the order the server gave it.
 *
 * **Read through no `useLive` and through no session overlay, which is what tells it
 * from the other fourteen.** Nothing on this portal deletes a row of the price list -
 * „Periodi su stalni: redovi se ne dodaju i ne brisu" (owner, 30.07.2026, PDL:827), and
 * `PricingWriteApi` has no `POST` and no `DELETE` to answer with - so there is no
 * deletion to read past. What an administrator CHANGES is held by the screen that changed
 * it and cleared out of the cache in the same breath (`admin/priceWrites.ts`,
 * `thePriceListHasChanged`), rather than laid over this as an overlay; the overlay
 * was how the price list worked until 26.09.2026, and it never reached the server at all.
 *
 * @param revision bumped by a screen that has to read the list again while it stands (`member/Membership.tsx`)
 */
export const usePricing = (revision?: number) => useResource<Price[]>(THE_PRICING, { revision })
/** THE PRICE LIST IN THE READER'S LANGUAGE (`Price.labelShown`), read by the table that publishes it and nothing else. */
export const usePricingInTheReadersLanguage = () => {
  const { locale } = useI18n()

  return useResource<Price[]>(THE_PRICING, { language: locale })
}
/**
 * THE SCREEN „TAKMIČARI” OF THE ADMINISTRATION (`RosterApi`, owner, 19.12.2026), the whole list in one
 * answer: „Bez serverske paginacije.” The screen filters, sorts and counts over all of it.
 *
 * @param revision bumped by the screen once an action on a row has gone through, so the list is read again
 */
export const useRoster = (revision?: number) => useResource<Roster>('roster', { revision })

/**
 * THE SAME ANSWER FOR THE NUMBER BESIDE „TAKMIČARI” IN THE NAVIGATION AND FOR THE HEADER, which stand beside
 * the outlet and are never remounted, so they read again whenever anybody drops `roster`: without it the number
 * went down only after a reload (the owner on the old „Uplate”, 26.11.2026), the shape `usePendingForTheCount`
 * (`admin/pending.ts`) has for the queue of verification.
 */
export const useRosterForTheCount = (asked: boolean) =>
  useResource<Roster>('roster', { revision: useHowManyTimesDropped('roster'), asked })
export const useRaces = () => useLive(useResource<Race[]>('races'), 'races', 'id')
/** What a deletion of results is filed under. Named here, where the results
 *  are read, rather than spelled out at the screen that deletes them. */
export const RESULTS = 'results'

/**
 * The counted results, as they stand at this moment of this visit: the server's answer, with
 * what this visit has taken back read past it (`useLive`).
 *
 * <p><b>One layer and not two since R2 of the results flows.</b> The second was what a moderator
 * had agreed to change during the visit, written by the session's own `decide`. The moderator's
 * queue decides on the server since R1, and the member's own list reads the server since R2, so
 * nothing wrote that layer any more and it left with the rest of the session's results
 * (`session/context.ts`). What it carried out is the server's to keep now: the owner chose on
 * 28.08.2026 that the old result stays in the standing while its correction waits and changes
 * when somebody agrees, and `ResultWriteApi.change` writes a submission and leaves `result` as
 * it found it.
 *
 * <p>Here rather than on the screen that draws it, for the reason `useLive` gives about
 * deletions: the standing, the profile, the boards and the league all read this one function.
 *
 * @param revision bumped by a screen that has just learnt from a refusal that this answer is out
 *   of date - a counted result taken back or corrected that the server answers 404 for
 *   (`member/resultWrites.ts` drops the cache first, and `member/MyResults.tsx` and
 *   `member/NewResult.tsx` bump this) - which is the pair `HowToRead.revision` was written for.
 *   The callers that pass nothing read exactly as they did.
 */
export const useResults = (revision?: number): ResourceState<Result[]> =>
  useLive(useResource<Result[]>('results', { revision }), RESULTS, 'id')
export const usePairs = () => useResource<RacingPair[]>('pairs')
/** The seasons the freeze has written down: the record, never the clock (`data/frozen.ts`). */
export const useFrozenSeasons = () => useResource<FrozenSeason[]>('frozen-seasons')
/**
 * @param revision bumped by the administration's screen of teams once a team it wrote is on the
 *   server (`admin/AdminTeams.tsx`, `useHowManyTimesDropped`), so the list it is still showing asks
 *   again and draws the team the server holds, with its organizer counted. Every other caller
 *   passes none.
 */
export const useTeams = (revision?: number) => useResource<Team[]>(THE_TEAMS, { revision })

/**
 * THE SAME LIST FOR THE NUMBER BESIDE „TIMOVI” IN THE NAVIGATION, which stands beside the outlet and is never
 * remounted, so it reads again whenever anybody drops `teams`; asked for only by whoever may open the screen
 * (`useRosterForTheCount` is the shape).
 */
export const useTeamsForTheCount = (asked: boolean) =>
  useResource<Team[]>(THE_TEAMS, { revision: useHowManyTimesDropped(THE_TEAMS), asked })
/** THE TEAMS IN THE READER'S LANGUAGE (`Team.bioShown`), read by the page of one team and nothing else. */
export const useTeamsInTheReadersLanguage = () => {
  const { locale } = useI18n()

  return useResource<Team[]>(THE_TEAMS, { language: locale })
}

/* The name held apart from the call, because `teams` is also a namespace of `sr.json` and a call
   whose first word is a key of the dictionary followed by an object is read as a sentence being
   made (`i18n/valueInSentence.test.ts`). It is the resource's name and nothing more. */
const THE_TEAMS: ResourceName = 'teams'
/* And the three that join it since 25.11.2026, for the same reason: `ducats`, `leagues` and `pricing` are namespaces of
   `sr.json` too, and each is read in a language by a call that would otherwise have been read as a sentence. */
const THE_DUCATS: ResourceName = 'ducats'
const THE_LEAGUES: ResourceName = 'leagues'
const THE_PRICING: ResourceName = 'pricing'

/**
 * WHOEVER THE INBOX IN THE CACHE WAS FETCHED FOR, kept beside the cache rather than
 * inside any one component.
 *
 * **This is the one resource whose answer differs per caller, and the cache above is keyed
 * by name with nobody in the key** (`data/client.ts` says so in its own words). What makes
 * that a fault rather than a note is measured: signing out and in again happens IN PLACE.
 * `AccountMenu` calls `signOutOfTheServer()` and `signOut()`, `SignIn` calls `signInWith`
 * and `navigate`, and not one of the four reloads the page - so one visit can hold two
 * different people, and a cache keyed by name alone would hand the second one the first
 * one's mail.
 *
 * Module scope and not a ref, because two components read this list at once - the panel in
 * the header and the screen behind it - and a ref each would mean two of them deciding to
 * drop the same cache, which throws away the request the other one had already started.
 * One home, one decision, one request.
 *
 * **AND THE LIMIT, because this closes one of the two things it could have closed.** The same
 * member signing out and back in within one visit is served what the visit already fetched:
 * nothing calls this while nobody is signed in, so the name it holds does not change and the
 * answer is not dropped. That is the portal's own rule for all seventeen names („One request
 * per resource per visit", `data/client.ts`) rather than anything about this one, and what is
 * closed here is the half that is not a staleness but a LEAK: one caller's mail reaching the
 * next. `pages/member/inboxFromTheServer.test.tsx` says which of the two each of its cases
 * measures.
 */
let inboxAnsweredFor: string | undefined

/**
 * Drops the answer the moment it stops being this caller's.
 *
 * Called while rendering rather than from an effect, and that is the whole point: an effect
 * runs AFTER the render that read the cache, so the first paint after signing in as
 * somebody else would draw their predecessor's subjects and then correct itself. There is
 * nothing to correct if the answer is gone before it is read.
 */
function theInboxNowBelongsTo(whose: string): void {
  if (inboxAnsweredFor !== whose) {
    inboxAnsweredFor = whose
    clearResourceCache('inbox')
  }
}

/**
 * THE SAME FACT FOR THE SECOND RESOURCE THAT DIFFERS PER CALLER, and it is a name of its own
 * rather than a second use of the one above.
 *
 * <p><b>Not folded into `inboxAnsweredFor`, which was the first shape and is wrong in a way
 * that is easy to miss.</b> One variable for both would drop BOTH caches whenever either
 * question was asked by somebody new, and the two are not asked in the same breath: the panel
 * in the header asks for the inbox on every screen of the portal, while this is asked only by
 * a message that carries an invitation. Shared, opening any screen at all would throw away an
 * answer nothing had said was stale.
 *
 * <p>Everything else about it is `theInboxNowBelongsTo`'s, including the limit written over
 * {@link inboxAnsweredFor}: the same member signing out and back in inside one visit is
 * served what the visit already fetched, because nothing calls this while nobody is signed
 * in. What is closed is the leak, one caller's answer reaching the next.
 */
let waitingAnsweredFor: string | undefined

/** Drops the answer the moment it stops being this caller's, during the render rather than
 *  from an effect, for the reason written over {@link theInboxNowBelongsTo}. */
function theWaitingNowBelongsTo(whose: string): void {
  if (waitingAnsweredFor !== whose) {
    waitingAnsweredFor = whose
    clearResourceCache('me/applications')
  }
}

/**
 * THE SAME FACT FOR THE THIRD RESOURCE THAT DIFFERS PER CALLER, the asker's own runs that nobody
 * has counted, and a name of its own for the reason written over {@link waitingAnsweredFor}: it
 * is asked by „Moji rezultati" and by the form a run is sent again from, and by nothing else, so
 * sharing a variable with either of the other two would throw away an answer nothing had said
 * was stale. The limit written over {@link inboxAnsweredFor} holds here as well.
 */
let submissionsAnsweredFor: string | undefined

/** Drops the answer the moment it stops being this caller's, during the render rather than
 *  from an effect, for the reason written over {@link theInboxNowBelongsTo}. */
function theSubmissionsNowBelongTo(whose: string): void {
  if (submissionsAnsweredFor !== whose) {
    submissionsAnsweredFor = whose
    clearResourceCache('me/result-submissions')
  }
}

/**
 * HOW MANY TIMES THE SERVER'S OWN ANSWER ABOUT THIS INBOX HAS STOPPED BEING TRUE.
 *
 * <p><b>Module scope and beside {@link inboxAnsweredFor}, for the reason written over it</b> -
 * two components read this list at once and one home means one decision. The difference
 * between the two is which question they answer: that one says „this answer is somebody
 * else's", this one says „this answer is his and is out of date".
 *
 * <p><b>Why a number rather than dropping the cache alone.</b> `clearResourceCache('inbox')`
 * throws the promise away, and a component that already put the old answer into its own
 * `useState` never hears about it. The panel in the header is exactly that component: it
 * stands beside the outlet in `app/Shell.tsx` and does not come down while somebody is signed
 * in, which is the very thing `MessagesMenu.tsx` says about itself in its own words. So the
 * count would have fallen on the next sign in and not on the reading.
 */
let inboxRevision = 0

/** Everybody currently drawing this inbox. A `Set`, so the same listener subscribing twice
 *  is one listener, and so unsubscribing is by identity rather than by index. */
const whoIsDrawingTheInbox = new Set<() => void>()

/**
 * THE INBOX HAS CHANGED ON THE SERVER, SAID BY WHOEVER CHANGED IT.
 *
 * <p>Called by `pages/member/inboxRead.ts` once the route has answered, and deliberately not
 * before it: a count that fell on the asking rather than on the answering would be the portal
 * telling the member something the server had not agreed to, and the one axis this increment
 * cannot get wrong is „the route failed, and then the counter must not lie".
 *
 * <p><b>The cache is dropped and the number bumped in one breath</b>, because either alone is
 * a half: dropped without the bump, nothing re-reads; bumped without the drop, everything
 * re-reads and `loadResource` hands back the very promise that held the stale answer.
 */
export function theInboxHasChanged(): void {
  clearResourceCache('inbox')
  inboxRevision += 1

  for (const listener of whoIsDrawingTheInbox) {
    listener()
  }
}

/** `useSyncExternalStore`'s two halves. Returned as stable module-level functions rather than
 *  built per render, because a new `subscribe` on every render makes React tear the
 *  subscription down and set it up again after each one. */
function whileDrawingTheInbox(listener: () => void): () => void {
  whoIsDrawingTheInbox.add(listener)

  return () => {
    whoIsDrawingTheInbox.delete(listener)
  }
}

function theInboxRevisionNow(): number {
  return inboxRevision
}

/*
 * AND NEITHER OF THE TWO FACTS ABOVE IS RESET BETWEEN TESTS, which was written first and
 * measured to be both impossible and unnecessary (27.09.2026).
 *
 * **Impossible from where it belonged.** `test/setup.ts` runs before every test MODULE, so
 * importing this file there loads `data/client.ts` for real and caches it; a test whose
 * `vi.mock('./client')` comes afterwards registers a mock this module never sees.
 * `data/useResource.test.tsx` is that test - its mock answers three names and stages an answer
 * that arrives between a render and its effect - and it hung for twenty seconds on a real
 * `fetch` nothing in it had asked for.
 *
 * **And unnecessary.** `clearResourceCache()` there drops the answer, so a stale
 * `inboxAnsweredFor` can only cause one more drop of a cache that is already empty; and
 * `inboxRevision` is read as a `useResource` dependency, where what matters is that it CHANGES
 * during a case, never what it started at. The listeners need no help either:
 * `useSyncExternalStore` removes each one as its component unmounts.
 */

/**
 * THE INBOX: WHAT THE SERVER HAS KEPT, AND THEN WHAT HAS BEEN SAID DURING THIS VISIT.
 *
 * **The shape was `event/GoingToEvent.tsx`'s, word for word - „what the file says, and then
 * what has been said during this visit" - and it is here rather than there because three
 * screens read it.** That screen gave its own half up on 03.10.2026, when the switch it drew
 * went to the server whole (`AttendanceWriteApi`), so the shape is named after a screen that
 * no longer has it. The server is the source: seven places in six classes under
 * `backend/src/main` write into `message`, and until today not one of their rows was ever
 * drawn. The eight screens that call `notify` still write nowhere but the browser, so leaving
 * them out would take a team's invitation, a pair's invitation and a moderator's reason off
 * the one screen a member can answer them on - and no screen sends any of the three.
 *
 * **Why two sources cannot show one message twice, measured rather than hoped.** The one
 * pair that could collide is a moderator's decision: `PendingQueue` posts it to
 * `/api/verification/{id}/decision`, which writes the row, AND calls `notify` beside it.
 * Nothing clears this resource after that write, so the served list a visit holds is the
 * one it fetched when the panel first mounted and the new row is not in it; on the next
 * visit the browser's copy is gone and only the served row is left. So the member sees it
 * once either way, and the day something does clear this name after a decision, that is
 * the day the `notify` beside it goes.
 *
 * **Newest first, and the served half's own order is not touched.** `InboxApi` orders by
 * `sent_at desc, m.id desc`, and what leaves the server is the calendar DAY - the time is
 * gone - so sorting the two halves together on the day would shuffle everything the server
 * sent on one day into an order it did not choose. Sorted on the day alone with a STABLE
 * sort, two messages of one day keep the order they arrived in, which for the served half
 * is the server's.
 *
 * @param reactive Defaults to true: `useResource` is given `mine` as its owner, so an
 * already-mounted caller reads fresh the moment it changes rather than going on drawing
 * whoever it answered for at mount (review of PR 406). `member/MessageDetail.tsx` is the one
 * caller that passes `false`, and its own doc on `TheMessageAsked` has the full measurement
 * of why: on that one screen, reacting to the switch correctly reaches `NotFound`, and
 * `NotFound`'s own redirect then races a navigation the caller may already have started,
 * which cost `teamInvite.test.tsx` three cases before this parameter existed.
 */
export function useInbox(
  mine: string,
  { reactive = true }: { reactive?: boolean } = {},
): ResourceState<InboxLine[]> {
  const { inbox: held } = useSession()

  /* **WHOSE MAIL IS AN ARGUMENT AND NOT SOMETHING THIS HOOK WORKS OUT, and that is a
     measurement rather than a preference.** Written as „read `signedIn` and answer nothing
     where it names no member", the second half was a branch NOTHING COULD REACH: all three
     callers gate on the same fact before they draw the part that asks (`Messages.tsx` says
     why), so the hook is only ever called for somebody the league has given a number. A
     branch nothing reaches is a branch that hides what it would have done, and the coverage
     floor of 100 per cent on branches is what says so out loud.

     So the caller hands over the number it already holds - `who.memberNumber` on the two
     screens, `signedIn.memberNumber` in the panel - and the signature is what keeps the
     question from being asked twice and answered two ways.

     Called unconditionally, whatever `reactive` is: this clears the one shared cache all
     three callers read, and `member/MessageDetail.tsx` not reacting itself does not mean
     the answer it eventually reads on its own next mount should still be whoever asked
     before. */
  theInboxNowBelongsTo(mine)

  /* **AND HOW MANY TIMES IT HAS GONE OUT OF DATE, read by every caller whatever `reactive` is.**
     What re-reading buys the detail screen is the mark it has just written, which is what stops
     its own effect asking a second time.

     **This is not the same question `reactive` answers and is not gated by it, and what that
     costs is written here rather than left to be found.** An earlier draft of this paragraph gave
     a reason - „this one cannot reach that race at all, the owner does not change" - and that
     reason was measured on 28.09.2026 and does NOT hold. `reactive` is about WHOSE mail this is,
     and a caller that changes has already had `theInboxNowBelongsTo` above drop the one shared
     cache; so the NEXT bump of this number sends the instance back to the server, and the server
     answers whoever is asking NOW. On `member/MessageDetail.tsx` that is an inbox holding no
     message at this address, so `TheMessage` finds none, returns `<NotFound />`, and its
     `<Navigate replace>` fires - which is the race `{ reactive: false }` is held for.

     **What `{ reactive: false }` DOES hold is exactly what it names, and that half was measured on
     its own.** Served a row that arrives already read, so that nothing is ever written and this
     number never moves, the detail screen did not move either while the caller was switched under
     it. The way back in is the other half, and it is this screen's own: `member/inboxRead.ts`
     bumps this number once the route has answered, so the window is open between the switch and
     the moment that receipt settles. Measured with the receipt held until after the switch: a
     further `GET /api/inbox` answers the new caller's mail, the message goes, and the router lands
     on the front page.

     **NO PRODUCTION ROAD INTO THAT WINDOW WAS FOUND, and „not found" is the claim rather than
     „cannot happen".** What moves the caller of the session is written by TWO doors, and both were
     searched over `frontend/src` outside the tests (`git grep`, 06.11.2026). `theServerSignedMeIn`
     (`session/SessionProvider.tsx`) has four production callers: `member/SignIn.tsx`,
     `member/Membership.tsx` (its own exit press), `member/useLetMeIn.ts` (the hook of that same
     screen) and `session/useTheServersSession.ts`. The first three run only on the screens of sign-in
     and of membership, reached by walking to them, and a walk unmounts this one because every screen
     shares the one `<Outlet />` `app/Shell.tsx` holds. The last is run by `Shell` once a visit and cannot move a caller that is
     already mounted: `app/App.tsx` builds `SessionProvider` with no `initialMemberNumber`, so
     `signedIn` is null until `GET /api/me` answers and `TheMessageAsked` first mounts already
     knowing `mine`. The SECOND door is the `signIn` setter beside the type (`session/context.ts`,
     „a second door"), which has NO production caller at all; the cases that call it do so on purpose.
     So this is a boundary that has been looked for and not found, not one that has
     been ruled out, and the two cases in `pages/member/inboxFromTheServer.test.tsx` that switch a
     caller in place are where it would be seen moving. */
  const revision = useSyncExternalStore(whileDrawingTheInbox, theInboxRevisionNow)

  /* `mine` again, as `useResource`'s owner - UNLESS this caller asked not to, in which case
     `undefined` is what every other one of `useResource`'s fifteen callers already passes,
     and this instance goes back to reading the cache once, at mount, same as they do. */
  const served = useResource<ServedMessage[]>('inbox', {
    owner: reactive ? mine : undefined,
    revision,
  })

  return useMemo(() => {
    if (served.status !== 'ready') {
      return served
    }

    return { status: 'ready', data: newestFirst([...held.map(asALine), ...served.data.map(asServed)]) }
  }, [served, held])
}

/**
 * WHAT THE ONE ASKING IS WAITING TO HEAR BACK ABOUT, straight off the route.
 *
 * <p><b>No second half to fold in, which is the whole difference from {@link useInbox}.</b>
 * That hook has two sources because eight screens still `notify` into the browser's own state
 * and the server knows nothing of those; this question has never had a browser-side half at
 * all. `session/context.ts` carries `invitations` for the prototype, and those are the
 * PROTOTYPE'S invitations answered by `member/InvitationAnswer.tsx` - a different store, a
 * different screen, and text where this is a number.
 *
 * <p><b>Whose it is is an argument rather than something this hook works out</b>, which is
 * {@link useInbox}'s own measurement carried over: both callers gate on the same fact before
 * they draw anything that asks (`member/MessageDetail.tsx` reaches this only through
 * `who.memberNumber`, and `pages/AskingThisTeam.tsx` only for a member the list of members
 * carries), so a branch for „nobody" would be a branch nothing could reach, and the coverage
 * floor of 100 per cent on branches is what says so out loud.
 *
 * <p><b>No `reactive`, and since T5 (10.10.2026) a `revision`.</b> The inbox's caller needs
 * none: answering an invitation drops this name outright (`member/teamWrites.ts`) and the
 * component that drew the buttons goes with it, because the line comes back with no
 * `teamInvitationId`. <b>The team's page is the reader that stays</b>: „Prijavi se u tim" and
 * „Povuci prijavu" are drawn from this answer and the press leaves the page where it is, so
 * after the server agreed the cache is dropped (`pages/joiningThisTeam.ts`) and the caller bumps
 * this number to ask again - the pair `event/GoingToEvent.tsx` uses for `useAttendance`, for the
 * reason `HowToRead.revision` gives. Left out, the button pressed would stay drawn until the next
 * visit, over an application the server already holds.
 */
export function useWhatIsWaiting(mine: string, revision?: number): ResourceState<WhatIsWaiting> {
  theWaitingNowBelongsTo(mine)

  return useResource<WhatIsWaiting>('me/applications', { owner: mine, revision })
}

/**
 * THE ASKER'S OWN RUNS THAT NOBODY HAS COUNTED, straight off the route (R2 of the results flows):
 * what waits on a moderator and what a moderator sent back, newest first by the moment it was
 * sent.
 *
 * <p><b>No browser-side half to fold in.</b> The session held these until 10.10.2026, written
 * by the screens that send a run once the server had agreed; the server serves them now, so the
 * session's copy left rather than staying as a second answer to one question.
 *
 * <p><b>Whose they are is an argument</b>, as for {@link useWhatIsWaiting}: both callers reach
 * this only through `who.memberNumber`, so a branch for „nobody" would be one nothing could take.
 *
 * <p><b>A `revision`, for the screen that stays.</b> „Moji rezultati" takes a counted result back
 * and stays where it is, and a correction of that result that was waiting or sent back goes with
 * it on the server (`result_submission_amends_fk` cascades); a refusal that says a counted result
 * is no longer there says the same about this list. In both cases `member/resultWrites.ts` drops
 * the cache and the screen bumps this number to ask again, the pair `HowToRead.revision` was
 * written for.
 */
export function useMyResultSubmissions(mine: string, revision?: number): ResourceState<SentRun[]> {
  theSubmissionsNowBelongTo(mine)

  return useResource<SentRun[]>('me/result-submissions', { owner: mine, revision })
}

/** A record the browser is holding, as a line. Its read mark is the portal's own, because
 *  for it the portal IS the store - there is no row on the server this key names, so opening
 *  it writes into `session/SessionProvider.tsx` and nowhere else. */
function asALine(one: Message): InboxLine {
  return {
    id: one.id,
    from: one.from,
    subject: one.subject,
    body: one.body,
    date: one.date,
    read: one.read,
    invitation: one.invitation,
    pairInvite: one.pairInvite,
    readMarkIsTheServers: false,
  }
}

/**
 * A row the server answered, as a line.
 *
 * `String(...)` on the key and not the other way about, because the address of one message
 * is text and a number put through `Number(id)` would answer `NaN` for every key the
 * browser's own half holds.
 *
 * **ONE OF THE TWO QUESTION KEYS COMES ACROSS AND THE OTHER STILL DOES NOT, and the difference
 * is measured rather than chosen.** `GET /api/inbox` answers `teamInvitationId` and
 * `pairInviteId`, and the routes that answer such a question exist too -
 * `PUT /api/teams/{id}/invitations/{invitation}` and `PUT /api/pairs/{id}`. PDL 27b has the
 * owner asking „Pod 1 ako to podrazumeva da clan moze klikom na dugme da prihvati ili odbije
 * poziv?" and the answer being yes, so both are owed a screen. The pair half is that screen
 * (`member/ServedPairInvite.tsx`); the team half is not, and this is why.
 *
 * **THE PAIR KEY IS ALL ITS ROUTE ASKS FOR.** `PUT /api/pairs/{id}` takes a `pair_invite.id`,
 * which is exactly what `pairInviteId` is, so it travels as `pairInviteOnTheServer` and a
 * screen of its own sends it. **It is NOT handed to `member/PairInviteAnswer.tsx`**, and that
 * is the whole point of carrying it under a second name: that screen looks a pair invite up in
 * the session's own `pairInvites` and treats one it cannot find as one that is OVER
 * („pair.inviteClosed"), so a served key given to it would tell a member his question was
 * closed while `pair_invite` on the server still held it open. The two screens answer the two
 * stores and neither can be given the other's key by accident, because one key is text and the
 * other is a number (`data/types.ts`, `pairInviteOnTheServer`).
 *
 * **AND THE TEAM KEY TRAVELS TOO SINCE 28.09.2026, WHICH CLOSES THE BOUNDARY THIS PARAGRAPH
 * USED TO NAME.** It said the key could not travel because
 * `PUT /api/teams/{id}/invitations/{invitation}` needs the TEAM as well and no field here
 * carries one. Both halves of that were true and neither was a reason to withhold the key:
 * the missing half is answered by `GET /api/me/applications`, whose
 * `TeamInvitation(id, teamId, date)` is read by `useWhatIsWaiting` above, and
 * `member/ServedTeamInvite.tsx` is the screen that puts the two together. So the key travels
 * as `teamInvitationOnTheServer` and that screen sends it.
 *
 * **It is NOT handed to `member/InvitationAnswer.tsx`**, and that is the whole point of
 * carrying it under a second name: that screen looks an invitation up in the session's own
 * `invitations` and treats one it cannot find as one that is OVER, so a served key given to
 * it would tell a member his question was closed while `team_invitation` on the server still
 * held it open. The two screens answer the two stores and neither can be given the other's
 * key by accident, because one key is text and the other is a number (`data/types.ts`).
 *
 * **What KEEPS the two served keys apart is a case and not the compiler**, and that is where
 * the fault would live: both are `number | null` on the wire, so this function is the one place
 * on the portal where one could be put where the other belongs and nothing would fail to
 * compile. `member/pairInviteAnswered.test.tsx` and `member/teamInviteAnswered.test.tsx` are
 * the two that hold it.
 *
 * **Neither does it by serving one message with two numbers, because that row does not exist:**
 * V13 holds `check (team_invitation_id is null or pair_invite_id is null)`. Each serves a
 * message carrying ONE of the two and `null` in the other, so a swap here hands its screen
 * nothing at all and the buttons never appear. Measured on 28.09.2026: swapping the line below
 * fails fifteen of that file's sixteen cases.
 */
function asServed(one: ServedMessage): InboxLine {
  return {
    id: String(one.id),
    from: one.from,
    subject: one.subject,
    body: one.body,
    date: one.date,
    read: one.read,
    /* `?? undefined`, because the wire says `null` for a message that only tells and this type
       says absent - which is what lets the screen ask about a VALUE rather than about a
       property (`member/MessageDetail.tsx` gives that reason for its own two reads). */
    pairInviteOnTheServer: one.pairInviteId ?? undefined,
    teamInvitationOnTheServer: one.teamInvitationId ?? undefined,
    /* AND THE MARK ON IT IS THE SERVER'S TO WRITE, since `POST /api/inbox/{id}/read`
       (`InboxReadApi`, PDL 27a). This key names a row in `message`, so opening it writes
       `message_read` there and the answer survives signing out - which is the whole of what
       27a is for. See `InboxLine` for what the one screen that opens a message does with
       this. */
    readMarkIsTheServers: true,
  }
}

/** Sorted on the day, stably, so that whatever order each half arrived in survives inside
 *  a day. `localeCompare` is not needed and would be wrong: these are ISO days, where
 *  plain string order IS date order. */
function newestFirst(lines: InboxLine[]): InboxLine[] {
  return [...lines].sort((left, right) => (left.date < right.date ? 1 : left.date > right.date ? -1 : 0))
}
