import { useCallback, useMemo, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { useSend, useSent } from '../sent'
import { useFilterParams } from '../../app/useFilterParams'
import { Link } from 'react-router'
import { FormRenderer } from '../../forms/FormRenderer'
import { unosRezultata } from '../../forms/definitions'

import type { FieldError, FormValues } from '../../forms/types'
import { fieldDate } from '../../forms/dateField'
import { raceKind } from '../../data/raceKind'
import type { Race, RaceKind, Result, SentRun } from '../../data/types'
import { useUnscoredResults } from '../../data/unscoredResults'
import {
  combinePair,
  combineResources,
  useEvents,
  useMyResultSubmissions,
  useRaces,
  useResults,
  type ResourceState,
} from '../../data/useResource'
import { Resource } from '../../components/Resource'
import { useToday } from '../../clock/useClock'
import { fromBoxes, inWrittenBoxes, noTime } from '../../forms/clock'
import { RaceLine, type NamedRace } from '../event/RaceLine'
import { aboutTheTime, kmInTheBox } from '../event/TimeSaid'
import { ChangeWhatWasSent, proofIn, whatIsSent, WhatWasSent } from './WhatWasSent'
import { eventsToOffer, racesOfTheChosenEvent } from './eventsToOffer'
import { aReportIsOpen } from './reportingOpen'
import { useSeasonsOpenForAReport } from './useSeasonsOpenForAReport'
import { WhileAReportIsOpen } from './WhileAReportIsOpen'
import { figuresAsked } from '../admin/amendFields'
import { useI18n } from '../../i18n/useI18n'
import { useActiveMemberScreen } from './memberScreen'
import type { Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { aCorrectionWaitsOn } from './correctionWaits'
import {
  saysTheResultIsGone,
  theCorrectionWasSentIn,
  thePictureTheFormHolds,
  theRunWasSentIn,
  theWaitingRunWasChanged,
  WHEN_A_RESULT_IS_WRITTEN,
} from './resultWrites'
import './Member.css'

/* The same form without the two questions a counted result does not ask.
 *
 * Correcting a result that has already been counted does not touch the kind of
 * race (owner, 30.08.2026: „član može da traži izmenu nezaključanih polja; ako
 * hoće više od toga, mora da se obrati mailom"), and by then the result has a
 * race behind it, whose event answers for the place. Asking either would be
 * asking the member to restate something the portal already knows, and leaving
 * them empty and required would refuse the correction outright.
 *
 * Built once at module load rather than per render, the way the report form is
 * built per kind (`pages/event/reportForm.ts`): this is handed to `FormRenderer`
 * as a prop, and a fresh object every render is a changed prop every render. */
const ISPRAVKA_PREBROJANOG = {
  ...unosRezultata,
  /* The owner chose this sentence for a correction (28.11.2026), so it stays where the new form has one of its own. */
  proofMissingKey: 'newResult.needsProof',
  /* And not the kind of its event either, which is the race's (V101): a correction is the same run at the
     same race („Menja se sve osim trke"). */
  fields: unosRezultata.fields.filter(
    (one) => one.name !== 'raceKind' && one.name !== 'city' && one.name !== 'eventKind',
  ),
}

/**
 * THE SAME FORM WHERE THE CLIMB AND THE FALL MAY BE LEFT OUT, for a run of an unscored race. PDL, 14.11.2026:
 * „Uspon i spust na netrkačkoj trci su neobavezni (prazno znači 0)”: a box left empty travels as nothing and
 * the server writes nought (`ResultWriteApi`). Built once per form, as the two forms above are, so the prop
 * is not a new object at every drawing.
 */
function withTheClimbOptional(form: typeof unosRezultata): typeof unosRezultata {
  return {
    ...form,
    fields: form.fields.map((one) =>
      one.name === 'ascentM' || one.name === 'descentM' ? { ...one, required: false } : one,
    ),
  }
}

const UNOS_NEBODOVANE = withTheClimbOptional(unosRezultata)

const ISPRAVKA_NEBODOVANE = withTheClimbOptional(ISPRAVKA_PREBROJANOG)

/** A box of a figure the form may leave empty, read as nothing rather than as nought. */
function aFigureOrNothing(box: unknown): number | null {
  return box === undefined || String(box).trim() === '' ? null : Number(box)
}

/** What the form waits for on a road that names nothing: nothing, so the one place that draws
 *  waiting draws the form at once. */
const NOTHING_TO_WAIT_FOR: ResourceState<unknown> = { status: 'ready', data: null }

/** The race of a run already sent, as the run carries it, for as long as the calendar has not been read. */
function asARace(one: SentRun): NamedRace {
  return {
    name: one.raceName,
    date: one.raceDate,
    kind: raceKind(one.raceKind),
    distanceKm: one.distanceKm,
    limitSeconds: one.seconds,
  }
}

/**
 * A result that has already been counted, put back into the form.
 *
 * The two proofs are deliberately left empty. A counted result carries none: the
 * picture is deleted once the decision is made (ADL A12) and the link was the
 * moderator's to read at the time. And the whole point of changing one is that
 * new proof comes with it (owner, 27.08.2026: „menja i dostavlja dokaz za tu
 * izmenu"), so seeding the boxes with anything would be seeding them with
 * something that proves nothing.
 */
function filledFromCounted(one: Result): FormValues {
  return {
    /* The event the counted result is on, which a correction does not change: it is the race's. */
    eventName: one.eventName,
    raceName: one.raceName,
    date: fieldDate(one.date),
    distanceKm: String(one.distanceKm),
    ascentM: String(one.ascentM),
    descentM: String(one.descentM),
    ...inWrittenBoxes(one.seconds),
    /* No box draws it: it says which race the limit is read off. */
    raceId: String(one.raceId),
    link: '',
    photo: '',
    comment: '',
  }
}

/**
 * A run a moderator sent back, or one that still waits, written back into the fields it was entered in.
 *
 * The other way round from `fromBoxes` (`forms/clock.ts`): the form asks for hours, minutes and
 * seconds and the record keeps one number, and a member correcting a link is not to be made to
 * type the whole race again (owner, 06.08.2026).
 *
 * <p><b>Read off the server's own answer since R2 of the results flows</b>
 * (`GET /api/me/result-submissions`), and not off a copy this browser kept when it was sent: a
 * copy kept here was gone the moment the page was reloaded, and a run sent back never reached it
 * at all once the moderator's queue had moved onto the server. The figures are what an approval
 * would count today (`SentRun`), so on a race of the calendar the ones the race fixes are the
 * race's own, which is also what they will be locked to below.
 */
function filledFrom(one: SentRun): FormValues {
  return {
    /* The event the run named (V66): the name the server answers, and the key where he chose an
       event of the calendar, so the run goes again on the same event and, where it holds no race of
       the calendar, carries no town of its own (V67). A run sent before V66 names none, so he names
       one now. */
    eventName: one.eventName ?? '',
    eventId: one.eventName !== null && one.eventId !== null ? String(one.eventId) : '',
    /* And which race of the calendar it was, which no box draws (`racesToOffer.ts`, `fills`): the form
       opens as if the race had just been chosen from the list (`linksAtTheStart`), so the member may
       leave it or choose another. */
    raceId: one.raceId === null ? '' : String(one.raceId),
    raceName: one.raceName,
    date: fieldDate(one.raceDate),
    /* The kind and the place come back with everything else. Left out, they are
       empty and required when the form reopens, and the member cannot send the
       correction at all: measured 30.08.2026, the form answered „Prijava nije
       poslata. Popravi ova polja: Vrsta trke, Mesto" on a correction that changed
       nothing. The route serves both on every run, the race's kind and its event's
       town where the race is in the calendar (`MyResultSubmissionsApi`).
       `filledFromCounted` deliberately does not carry them: that form does not ask
       either question. */
    raceKind: one.raceKind,
    /* And the kind of its event he sent it under (V101): on an event he typed it is his to keep or
       change; on an event he chose the box is not drawn (`showWhenEmpty`), the kind being the event's. */
    eventKind: one.eventKind,
    /* And the same kind where the event is one he chose, which is where the form reads it from
       (`kindInTheBoxes`, `eventsToOffer.ts`): choosing from the list fills it and nothing else does, so
       a run sent again on a chosen event opened with none and the first keystroke turned an unscored race
       into one that asks the climb. It travels with the key, as it does there: no key, no kind. */
    kindOfTheChosenEvent: one.eventName !== null && one.eventId !== null ? one.eventKind : '',
    city: one.city,
    country: one.country,
    distanceKm: String(one.distanceKm),
    ascentM: String(one.ascentM),
    descentM: String(one.descentM),
    ...inWrittenBoxes(one.seconds),
    link: one.link,
    /* No picture: the route answers none, because a picture is deleted once it has been
       decided (ADL A12), and none can be sent to the server yet (`tellTheServer` below says
       why). */
    photo: '',
    /* And what they said about the race. PDL P9 binds it to the picture as a pair, „dva
       neobavezna polja, ista na oba puta prijave: slika i komentar", and a run sent back is
       the one where those words matter most: the refusal is usually about the link, and the
       comment is what explains it. Left out, the member would reopen the form, find his
       sentence gone, and send the run again without it. */
    comment: one.comment,
  }
}

/**
 * A run a moderator sent back WITH the reason he gave, which is the only kind `?ponovo=` opens.
 *
 * <p>A run that waits is not sent again, it is changed where it waits, by its own word in the
 * address (`?izmena=`, below). A run sent back carries its reason by the route's own answer (a refusal
 * names one), and asking for it here is what lets the note below say it without a fallback.
 */
type SentBack = SentRun & { state: 'rejected'; reason: string }

function isSentBack(one: SentRun): one is SentBack {
  return one.state === 'rejected' && one.reason !== null
}

/**
 * THE BOXES A RACE OF THE CALENDAR ANSWERS FOR ON A RUN SENT AGAIN, which the form locks there
 * exactly as it locks them when the same race is chosen from the list (`racesToOffer.ts`).
 *
 * <p><b>Read off the one place that says what each kind leaves to the runner</b>
 * (`admin/amendFields.ts`, `figuresAsked`, which takes the member's own form): what a race of
 * this kind asks is the runner's, and every figure a free race asks that this kind does not is
 * the race's. A free race asks all of them, by the owner's decision of 29.08.2026 that on a free
 * race the member gives all four, so nothing is locked there.
 *
 * <p><b>Why locked at all</b>, which is derived and was said to the coordinator before it was
 * written (10.10.2026): `POST /api/results` with a `raceId` takes the figures the race fixes off
 * the race and ignores what came with the request (`WhatARaceCarries.figuresOf`), so a box left
 * open here would take a number the server then throws away while telling the member it went in.
 * ADL A32's rule for every lock: it says what the reader may not change.
 */
/**
 * WHETHER THE DAY IN THE BOX IS IN NO SEASON OPEN FOR A REPORT, as the server holds it
 * (`ResultWriteApi.THE_RACE_IS_OUTSIDE_THE_SEASON`, PDL P9, 19.10.2026). A day that is not one yet is
 * not refused here: an empty or half typed day is the box's own question (`validateForm`).
 */
function outsideTheSeasons(day: unknown, seasons: number[]): boolean {
  const year = /\b(\d{4})\b/.exec(String(day))?.[1]

  return year !== undefined && !seasons.includes(Number(year))
}

/**
 * THE LINKS A RUN SENT BACK OPENS WITH, which is what choosing its event and its race from the lists
 * would have made (`FormRenderer`, `startsLinked`).
 *
 * <p>Owner, 10.10.2026 (PDL, „Odbijena prijava nije „verifikovana""): sent again, a run sent back may
 * have its event and its race changed, by the rules the form already has: chosen from those that
 * exist, or a new one typed. So it opens as a run whose names were just chosen: the day and the
 * figures the race fixes stay held while the race is the one it was, and typing over a name empties
 * what that name filled, which is what stops a changed name from standing over the old race's
 * identity.
 *
 * <p>An event is linked only where the run names one that is the calendar's, and a race only where
 * the calendar holds it. A run that typed its event, or whose race the calendar does not hold, opens
 * with nothing to hold.
 */
function linksAtTheStart(one: SentRun): Record<string, { filled: string[]; held: string[] }> {
  const raceFixes = ['raceId', 'date', ...heldByTheRace(raceKind(one.raceKind))]

  return {
    ...(one.eventName !== null && one.eventId !== null
      ? { eventName: { filled: ['eventId', 'date'], held: ['eventId'] } }
      : {}),
    ...(one.raceId === null ? {} : { raceName: { filled: raceFixes, held: raceFixes } }),
  }
}

function heldByTheRace(kind: RaceKind): string[] {
  const asked = new Set(figuresAsked(kind).map((one) => one.name))

  return figuresAsked('free')
    .map((one) => one.name)
    .filter((name) => !asked.has(name))
}

export function NewResult() {
  const who = useActiveMemberScreen()

  if (who.memberNumber === null) {
    return who.instead
  }

  /* A screen of its own below, because the runs sent back are asked for BY WHOM
     (`useMyResultSubmissions` takes the member), and a hook cannot wait for the check above. */
  return <TheForm me={who.memberNumber} />
}

function TheForm({ me }: { me: string }) {
  const { locale, t } = useI18n()
  /**
   * THAT there has been an entry, and whether it was a correction or a run sent again, once
   * there has been one.
   *
   * The second cannot be worked out afterwards: a run sent again is a new row on the list
   * beside the one that was sent back, so the screen would say the ordinary thing about it. So
   * it travels.
   *
   * **What no longer travels is the number of points.** It did until 28.09.2026,
   * and only because the confirmation printed it; the owner ended that („Ne vidim
   * razlog da se ispisuju bilo kome prilikom unosa parametara prijave rezultata"),
   * so what is left is the presence of an entry, read the way `RateEvent.tsx` and
   * `ReportResult.tsx` read theirs.
   */
  /* **Held by the address, not by the screen.** Drawn in place, the entry under the
     confirmation was this form, filled in and already sent, so the browser's own way back
     offered the member the chance to send the same result a second time. That is exactly
     the case the owner named on 05.09.2026: „Nazad sa potvrde poslatog rezultata treba da
     vodi na formu Moji rezultati, a ne na formu za slanje rezultata."

     Read without asserting a type over a value this screen did not make (ADL A14), the
     same way `pages/sent.ts` reads it. */
  const confirmed = useSent()
  const done =
    confirmed === undefined
      ? null
      : {
          again: Reflect.get(Object(confirmed), 'again') === true,
          changed: Reflect.get(Object(confirmed), 'changed') === true,
        }
  const confirm = useSend()
  /* What the server answered, where it answered anything but „done". A result that went
     through leaves this screen for the confirmation, so the only answer this ever holds is
     one the reader is owed a sentence about (`RateEvent.tsx`'s own shape). */
  const [refusal, setRefusal] = useState<Exclude<Answer, { got: 'done' }> | null>(null)
  const [sending, setSending] = useState(false)
  /* A second press while the first is still out would file the same run twice, and a member
     may have only one result on one race (PDL, 09.09.2026). A ref rather than the state
     beside it: a ref is read and written in the same tick, so a redraw cannot land between
     two presses that arrive before one answer does. */
  const outstanding = useRef(false)
  /* THE PICTURE THE PHOTO FIELD HOLDS, as the file and not as its name (owner, 28.11.2026: „Odradi i sliku
     kao dokaz uz rezultat"; `FormRenderer`, `onPicture`). A ref, because nothing is drawn from it: it is
     read once, when the run is sent, and only while the field still names a file
     (`thePictureTheFormHolds`), so a form drawn again with the box empty never sends a picture it no
     longer shows. */
  const picture = useRef<File | null>(null)
  const keepThePicture = useCallback((file: File | null) => {
    picture.current = file
  }, [])
  /* HOW MANY TIMES A REFUSAL HAS SAID THAT WHAT THIS FORM WAS OPENED ON IS NOT THERE, which is
     what makes the two lists it reads ask again (`HowToRead.revision`). Bumped on the one answer
     that says so, an empty 404 from `PUT /api/results/{id}` (`resultWrites.ts`,
     `saysTheResultIsGone`), after that module has dropped both caches: the counted result the
     form corrects, or the one a run sent back was a correction of, has been taken back in another
     tab or by another hand. */
  const [revision, setRevision] = useState(0)
  /**
   * The run this is sent again, or the counted result this corrects, where the address names
   * one.
   *
   * Carried in the address because a screen cannot be told anything else, the same way the
   * administration opens an event by address. Both lists are the asker's own and nobody
   * else's - the server answers only his runs, and a counted result is read against the member
   * signed in - so a number typed into the address bar opens nobody else's.
   */
  const [params] = useFilterParams()
  const today = useToday()
  const events = useEvents()
  const results = useResults(revision)
  /* And the results of the races the league does not score, which a member corrects by the same road
     (`?ispravka=`, PDL, 14.11.2026: „Unos rezultata na svim vratima: … ispravka"). Their own list, never
     merged into the one above for anything but finding the run the address names. */
  const unscored = useUnscoredResults()
  const races = useRaces()
  /* THE EVENT AND ITS KIND IN THE FORM AS THEY STAND, which decide whether the climb may be left out on a
     new run or one sent again: the kind of the event chosen from the calendar, or the box's where he
     typed one (the box is drawn only then, `showWhenEmpty`). Nothing until the form has said anything. */
  const [inTheBoxes, setInTheBoxes] = useState<{ eventId: string; eventKind: string; chosen: string } | null>(null)
  const sent = useMyResultSubmissions(me, revision)
  /* THE SEASONS HE MAY SEND A RUN OF, which the server says (`/api/me`): the lists offer nothing of
     any other, and the day is held to them (PDL P9, 19.10.2026). Not waited for: the form is drawn
     without them, the box for the event says it when they could not be read (`offeringEvents`), and
     the day is held to them only once they are known - the server holds it either way
     (`theRaceIsOutsideTheSeason`). */
  const open = useSeasonsOpenForAReport(me)
  const seasons = open.status === 'ready' ? open.data : null
  /* The two reads the list of events is made from, as one: a failure of either says so. */
  const offeringEvents = combinePair(events, open)
  /* Built once for the data rather than on every letter typed: the list is the
     whole calendar read through one date, and it does not change while somebody
     is typing into the box above it. Empty until both reads are here, which is
     what the form shows for the first moment it is on screen, and empty for good
     when one of them could not be read: that case is SAID (`offeringEvents` above)
     and not left to look like a calendar with no event in it. */
  const offeredEvents = useMemo(
    () =>
      events.status === 'ready' && seasons !== null ? eventsToOffer(events.data, seasons, today, locale) : [],
    [events, seasons, today, locale],
  )
  /* **THE RACES ARE SAID UNREADABLE BY THEIR OWN BOX, AND THE EVENTS BY THEIRS.** Since the event is
     asked first (PDL P9, 19.10.2026), the list of races is the races of the event chosen, and no event
     can be chosen out of a calendar that could not be read: the box for the event says that, with its
     button, and the box for the race has nothing to offer either way. So each box says the read it is
     made of, and one press asks again for what that box needs. Until 19.10.2026 the box for the race
     said both files, as one read, because it was the only box with a list. */
  const again = params.get('ponovo')
  /* The other way in: a result that has already been counted, which a member may
     change by sending it back through the queue with new proof (owner,
     27.08.2026). A different word in the address because it is a different thing:
     `ponovo` names a run a moderator sent back, this names a result that has been
     counted. */
  const fixing = params.get('ispravka')
  /* And the third: a run of his that still waits, changed on the row it waits on (owner, 27.12.2026: „Zasto to ne
     bi odmah radio?"). */
  const changing = params.get('izmena')
  /* The asker's runs that nobody has counted, once they are here. The form is not drawn on
     either road that names one until they are (`Resource` below), so nothing here decides
     anything off a list that has not arrived. */
  const mine = sent.status === 'ready' ? sent.data : undefined
  /* A run that was sent back, and only that: a run still waiting is not changed from here
     (`SentBack` above says whose choice that is). And not a correction of a result that has
     another correction WAITING: that road is shut like the others (`aCorrectionWaitsOn`), so an
     address that names such a run opens the form for a new one, exactly as it does for a run
     that is not on the list at all. Measured by the review of PR 521 on 10.10.2026: this road
     asked nothing, the list offered it from the row of a correction sent back, and it sent. */
  const correcting = mine
    ?.filter(isSentBack)
    .find((one) => String(one.id) === again && !aCorrectionWaitsOn(mine, one.amendsResultId))
  /* The run that waits and is being changed. One that is not on his list, or that a moderator has answered, opens
     nothing, as on the two other roads. */
  const waitingOne = mine?.find((one) => one.state === 'waiting' && String(one.id) === changing)
  /* A run of his own the form opens filled with, whichever of the two it is. */
  const reopened = correcting ?? waitingOne
  /* And the counted one this is a correction of, read against the member signed in: an
     identity out of the address opens nobody else's result. Read through the overlay, so a
     result taken back a moment ago is not offered for changing. */
  const counted = [
    ...(results.status === 'ready' ? results.data : []),
    ...(unscored.status === 'ready' ? unscored.data : []),
  ]
  /* And not one that already has a correction WAITING on somebody, which is the question
     `aCorrectionWaitsOn` answers for every way in. The list offers no way in then, on either of
     its two links (`MyResults`), so the only way to try is to type the address, which is exactly
     why the form and not only the list has to say no. A correction that was sent back is in
     nobody's queue and does not stand in the way of this road; it has a road of its own, above,
     and that one asks the same question. */
  const waiting = aCorrectionWaitsOn(mine, fixing === null ? null : Number(fixing))
  const fixingOne = waiting
    ? undefined
    : counted.find((one) => String(one.id) === fixing && one.memberNumber === me)
  /* Whichever of the two this is, when it is either: whether the form was opened on a record at
     all, which is what the confirmation asks. */
  const named = reopened ?? fixingOne
  /* Whether this form corrects a result that is already COUNTED, on either road in: the counted
     result itself (`?ispravka=`), a correction of it that a moderator sent back and the member
     sends again (`?ponovo=`), or one that still waits (`?izmena=`). One fact that decides three things - which form is drawn, which of
     its boxes are held, and which route takes it - and written once so the three cannot drift
     apart. */
  const corrects = fixingOne?.id ?? reopened?.amendsResultId ?? null
  const correctsACountedResult = corrects !== null

  /* What this form has to wait for before it can be drawn, which is only what the road in names:
     the counted results and the runs sent (a correction must know whether one already waits),
     the runs sent alone, or nothing. */
  const waitFor: ResourceState<unknown> =
    fixing !== null ? combineResources(results, unscored, sent) : again !== null || changing !== null ? sent : NOTHING_TO_WAIT_FOR
  /* WHETHER THE RUN THIS FORM SENDS IS ONE OF A SCORED RACE: the counted result's own list, the kind a
     run sent back was sent under, or the kind in the box. */
  /* **ON AN EVENT OF THE CALENDAR THE KIND IS THE EVENT'S KIND AS IT STANDS NOW**, which is what the server
     judges the run by (`ResultWriteApi.described`: the chosen event's own kind, read at the moment of the
     save). The kind a run carried when it was sent is a snapshot, and an event whose kind was changed while the
     run waited or was sent back (allowed, a run is no result) would have the form ask the climb the server does
     not, or leave it out where the server asks for it, and be answered `theFormIsNotComplete` with no box named
     (review of PR 734, 15.11.2026). The snapshot stays the answer only where the calendar has not been read or
     does not hold the event, which is the form's old reading. The owner decided this on 16.11.2026, chosen among
     the outcomes offered, on the coordinator's recommendation. */
  const kindNow = (eventId: string, fallback: string) =>
    (events.status === 'ready' ? events.data.find((one) => String(one.id) === eventId)?.kind : undefined) ?? fallback
  const kindInTheBoxes =
    inTheBoxes === null
      ? null
      : inTheBoxes.eventId === ''
        ? inTheBoxes.eventKind
        : kindNow(inTheBoxes.eventId, inTheBoxes.chosen)
  const scored =
    fixingOne !== undefined
      ? !(unscored.status === 'ready' && unscored.data.some((one) => one.id === fixingOne.id))
      : kindInTheBoxes === null && reopened !== undefined
        ? reopened.eventKind !== 'unscored'
        : kindInTheBoxes !== 'unscored'

  /**
   * WHICH ROUTE TAKES IT, decided by the road in and never by what is in a box.
   *
   * <ul>
   * <li><b>A correction of a counted result</b>, on either road, is the numbers and the proof
   * and nothing else: „Menja se sve osim trke" (owner, 27.08.2026). It goes to the address of
   * the RESULT, which is what `?ispravka=` carries and what a correction sent back names as
   * `amendsResultId`, and what `ResultWriteApi.his` reads `result` by.
   * <li><b>A run sent back that corrected nothing</b> is a run, sent again through the route
   * every run takes (the owner's choice of 10.10.2026, in the record's wording: „sada ponovno
   * slanje odbijene prijave preko postojećih ruta"). <b>Its event and its race are read off the
   * boxes, like a new run's</b>, because the owner let the member change both when a run is sent
   * back (PDL 10.10.2026, „Odbijena prijava nije „verifikovana""): the form opens with the race the
   * run named already chosen (`linksAtTheStart`), so a race in the calendar goes by its id and
   * nothing else about it, and a race the calendar does not hold goes by the name in the box.
   * <li><b>A new run</b> goes by whether the member picked a race out of the list, which is the
   * one thing that puts an id in the values (`racesToOffer.ts`).
   * <li><b>A run that still waits</b> carries the body of the kind it is, a fresh run's or a correction's, to
   * its own address, and is written over where it waits.
   * </ul>
   *
   * <p><b>Built by road rather than by sending one record everywhere, and that is the whole of a
   * refusal measured on 28.09.2026</b>: `ResultWriteApi.fromTheCalendar` answers
   * `theRaceIsNamedTwice` when a kind, a town or a country arrives beside a `raceId`, so a body
   * that carried them on every road would have been turned away on every race of the calendar.
   */
  /** The race of the calendar the form is about, once the calendar has been read. */
  function raceOf(values: FormValues): Race | undefined {
    return races.status === 'ready' ? races.data.find((one) => String(one.id) === values.raceId) : undefined
  }

  function whereItGoes(values: FormValues): Promise<Answer> {
    const figures = {
      distanceKm: Number(values.distanceKm),
      /* Left empty only where the form let it be, at an unscored race, and then it travels as nothing
         (`aFigureOrNothing`); the server writes nought. */
      ascentM: aFigureOrNothing(values.ascentM),
      descentM: aFigureOrNothing(values.descentM),
      seconds: fromBoxes(values),
    }
    const proof = { link: String(values.link), comment: String(values.comment) }
    /* AND THE PICTURE, ON ALL THREE ROADS (owner, 03.10.2026: „Ovo treba da vazi na svim slanjima
       rezultata"): a new run, a run sent back and sent again, and the correction of a counted result. */
    const proofPicture = thePictureTheFormHolds(values, picture.current)

    if (corrects !== null) {
      return waitingOne === undefined
        ? theCorrectionWasSentIn(corrects, { ...figures, ...proof }, proofPicture)
        : theWaitingRunWasChanged(waitingOne.id, { ...figures, ...proof }, proofPicture)
    }

    /* The race is the one the member chose from the list, which is the one thing that puts an id in
       the values, and a run sent back opens with its own race chosen (`linksAtTheStart`). It is read
       off the box on this road too since 10.10.2026, when the owner let the member change the names
       of a run that was sent back; the rule „sve osim trke" (owner, 27.08.2026) is a rule for a
       counted result, which goes above and never reaches here. */
    const raceId =
      values.raceId === undefined || values.raceId === '' ? null : Number(values.raceId)

    /* THE EVENT, ONE OF TWO WAYS (V66, `ResultWriteApi.Ran`): the key of an event of the calendar he
       chose, which brings its own town, or the name he typed, which goes with the town he gave. Read
       off the boxes on every road, a run sent again included (since 10.10.2026 its event is his to
       change; review of PR 581 found the other reading dropping a choice made now). */
    const chosenEvent =
      values.eventId === undefined || values.eventId === '' ? null : Number(values.eventId)
    const theEvent =
      chosenEvent !== null
        ? { eventId: chosenEvent }
        : {
            /* Off the box, sent again as well: what he types is the name, or the name of the run
               that was sent back where he left it. */
            eventName: String(values.eventName),
            /* AND ITS KIND, Bodovana or Nebodovana trka (PDL, 14.11.2026, (4)), only beside a name
               typed: an event he chose has its own, and the server refuses a second answer. */
            eventKind: String(values.eventKind),
            /* The town by name and country, never a `placeId`: `PlaceField` writes those two
               and has no GeoNames mark to give, which is `Registration.tsx`'s own decision
               against the same rule. */
            city: String(values.city),
            country: String(values.country),
          }

    const run =
      raceId === null
        ? {
            raceName: String(values.raceName),
            /* `day` and not `date`, which is what the record on the server calls it. As it is
               handed: the form has already put the day in the shape a record keeps it in
               (`forms/records.ts`, `storedDates`), and converted here as well it would be
               converted twice. */
            day: String(values.date),
            raceKind: String(values.raceKind),
            ...theEvent,
            ...figures,
            ...proof,
          }
        : { raceId, ...figures, ...proof }

    return waitingOne === undefined
      ? theRunWasSentIn(run, proofPicture)
      : theWaitingRunWasChanged(waitingOne.id, run, proofPicture)
  }

  /**
   * SENDS IT, AND DECIDES WHAT THE READER SEES BY WHAT CAME BACK.
   *
   * <p><b>THE CONFIRMATION IS DRAWN ONLY AFTER THE SERVER AGREED.</b> Until 28.09.2026
   * this screen wrote into the browser's own overlay and confirmed on the spot, so a
   * member was told his result was in the queue when nothing had left the machine.
   *
   * <p><b>Refused, nothing moves.</b> Every box keeps what was typed into it, so somebody
   * whose link was turned away corrects that one field rather than entering the whole
   * race again. <b>Unless the refusal says the counted result is not there</b>
   * (`saysTheResultIsGone`): then both lists are read again, because what the form was opened
   * on is gone, and a correction of it with it (`result_submission_amends_fk` cascades).
   *
   * <p><b>Nothing is written into the browser after it went through</b>, which is new with R2
   * of the results flows: until then the run was written into the session's own list, because
   * no route served a member his own runs. `GET /api/me/result-submissions` does now, and
   * `resultWrites.ts` drops it after every write the server agreed to, so „Moji rezultati" reads
   * the row the server holds.
   *
   * <p><b>THE PICTURE GOES WITH IT since 28.11.2026</b> (owner: „Odradi i sliku kao dokaz uz rezultat",
   * which carries out his choice of 28.09.2026, „polje šalje bajtove, server ih prima i čuva"): the form
   * keeps the file's name, which is what its rules read, and hands the file to this screen
   * (`onPicture`), which sends it beside the run (`resultWrites.ts`, `withItsPicture`). The decision of
   * 22.08.2026 that a picture stands in for the link and asks a comment beside it is the server's to
   * hold as well (`ProofThatTheRunHappened`).
   */
  async function tellTheServer(values: FormValues): Promise<void> {
    outstanding.current = true
    setSending(true)
    /* And the last refusal goes while this one is out, so a reader who presses again is
       not left reading the old sentence over a request still in flight. */
    setRefusal(null)

    const answer = await whereItGoes(values)

    outstanding.current = false
    setSending(false)

    if (answer.got !== 'done') {
      setRefusal(answer)

      /* Not on the road of a run that waits: read again, the form would no longer know which run it changes, and
         the next press would send what is in the boxes as a new one. */
      if (waitingOne === undefined && saysTheResultIsGone(answer)) {
        setRevision((were) => were + 1)
      }

      return
    }

    /* Where the member is taken once it has really gone, and it carries the one thing the
       comment on `done` above says cannot be worked out afterwards. Not what the run is worth:
       nothing prints that any more (owner, 28.09.2026). */
    confirm(`/${locale}/moji-rezultati`, {
      ...whatIsSent(
        {
          name: String(values.raceName),
          date: String(values.date),
          /* The race's own where it is one of the calendar: the box of the kind is not drawn there and still holds what the form
             started with. */
          kind: raceKind(String(raceOf(values)?.kind ?? values.raceKind)),
          distanceKm: Number(values.distanceKm),
        },
        fromBoxes(values),
        /* The picture sent before stays with a run that waits, unless a new one takes its place. */
        waitingOne?.hasPicture === true ? [...proofIn(values), 'photo'] : proofIn(values),
        answer.body,
      ),
      again: named !== undefined && waitingOne === undefined,
      changed: waitingOne !== undefined,
    })
  }

  function onSubmit(values: FormValues) {
    /* Silently, the same way the rating next door refuses a second press: the first is
       still out and the reader has already been told so. */
    if (outstanding.current) {
      return
    }

    void tellTheServer(values)
  }

  if (done !== null) {
    return (
      <div className="member" role="status">
        <h1>{t(done.changed ? 'newResult.changedTitle' : 'newResult.doneTitle')}</h1>
        {/* What happens next, and not what the run is worth. This said the number
            the browser had worked out, and then took it back in the next breath,
            „Račun nije konačan" - because the administration settles the kind and
            the time at verification, and on a timed race the time is the race's own
            limit, so a result sent as 1:52:10 could be counted as 3:00:00 and be
            worth a third of what the line said.

            Owner, 28.09.2026, asked about the timed race alone and answering over
            both kinds: „bodovi ni na dužinskoj ni na vremenskoj trci ne ulaze u
            obračun pre verifikacije. Ne vidim razlog da se ispisuju bilo kome
            prilikom unosa parametara prijave rezultata. Ako ga zanima koliko će
            bodova dobiti, neka se igra kalkulatorom na naslovnoj strani portala."
            The caveat went with the number, there being nothing left for it to
            stand beside. */}
        <p>
          {done.changed
            ? t('newResult.changedWaiting')
            : done.again
              ? t('newResult.againDone')
              : t('newResult.doneWaiting')}
        </p>
        <WhatWasSent sent={confirmed} />
        <p className="member__actions">
          <Link className="button button--primary" to={`/${locale}/moji-rezultati`}>
            {t('newResult.toMine')}
          </Link>{' '}
          <ChangeWhatWasSent sent={confirmed} />{' '}
          {/* „UNESI JOŠ JEDAN" LEADS TO THE FORM FOR A NEW RESULT, so it stands on the same condition as the three
              other ways to it (PDL P9, 24.11.2026; independent review of PR 828, 24.11.2026): after the correction
              of a counted result, which stays open to a member while no season is, the link would lead him to
              „Prijava rezultata još nije otvorena". Not drawn until the server has said a season is open. */}
          {seasons !== null && aReportIsOpen(seasons) && (
            <Link className="button button--secondary" to={`/${locale}/rezultat/novi`}>
              {t('newResult.another')}
            </Link>
          )}
        </p>
      </div>
    )
  }

  /* THE FORM IS NOT DRAWN WHILE THE SERVER NAMES NO SEASON OPEN FOR HIS REPORT (PDL P9, owner,
     24.11.2026, „Sakrij i formu članovima"; `reportingOpen.tsx`), on every road but one: the
     correction of a counted result of his own, which the owner chose the same day to leave as it was
     („Izmeni" and `?ispravka=` stay), and of which the server asks no season (`ResultWriteApi.change`).
     A change of a correction that waits is that same correction, so it stands as well, while a fresh run that
     waits is changed only while one may be sent (`ResultWriteApi.changeWhatWaits` holds both).
     Asked of `fixingOne` and not of the word in the address, and only once what the address names is
     known (inside `Resource` below): `?ispravka=` naming nothing of his opens the form for a NEW
     result, so the word alone would be a way in. */
  const onlyWhereItIsOpen = (form: ReactElement) =>
    fixingOne === undefined && (waitingOne?.amendsResultId ?? null) === null ? <WhileAReportIsOpen asked={me}>{form}</WhileAReportIsOpen> : form

  return (
    <div className="member">
      {/* NOT DRAWN UNTIL IT IS KNOWN WHAT THE ADDRESS NAMES, on the two roads that name something.
          `FormRenderer` takes what its fields start with once, when it is mounted, and which run or
          counted result the address names is known only when the server answers. From the list
          that answer is already in hand; opened by the address, the form mounted first, as the
          form for a NEW result, and stayed empty, so a press complained about every box the record
          already held (measured 28.09.2026, PENDING stavka 332). It waits the way `EditTeam.tsx`
          waits for its team, through the one place loading and failure look the same everywhere. A
          new result has nothing to be filled from, and the file of counted results is the largest
          the portal serves, so that road does not wait at all. */}
      <Resource state={waitFor}>
        {() => onlyWhereItIsOpen(
          <FormRenderer
            /* Above the fields and under the heading, so the heading is the first
               thing on the page. Drawn before the form, these notes stood ahead of
               it and the page began without a heading at all (owner, 01.09.2026;
               same shape as the proposal of a team). */
            above={
              waitingOne !== undefined ? (
                /* What this road does: the run goes on waiting, at the end of the queue, and a picture he sent stays
                   where he sends no other, which the empty box for one would otherwise say the opposite of. */
                <p className="member__note">
                  {t('newResult.changing')}
                  {waitingOne.hasPicture && ` ${t('newResult.changingKeepsPicture')}`}
                </p>
              ) : correcting === undefined && fixingOne === undefined ? (
                /* NOTHING ABOVE THE FIELDS OF A NEW RESULT since 17.10.2026. The sentence that stood
                   here said the result enters the boards only once an administrator approves it;
                   the owner took it off the page (PDL „Odgovori vlasnika 17.10.2026 na pitanja
                   posle izvođenja", the sentence at the top of the form for a result away from the
                   calendar). The two roads that follow still say what they do that the plain one
                   does not. */
                undefined
              ) : correcting === undefined ? (
                /* The third state, and it says the two things this road does that the
                   others do not: the OLD result stays in the standing until somebody
                   agrees, and a refusal changes nothing (owner, 28.08.2026, PDL „Stari
                   rezultat ostaje u poretku dok ispravka čeka": it „menja se tek kad je
                   moderator odobri"), and the change will not be taken without new proof. */
                <p className="member__note">{t('newResult.fixingCounted')}</p>
              ) : (
                /* Why the form is full, and of what. A member who pressed „Pošalji
                   ponovo" is looking at their own words back, and the reason they are
                   looking at them is the sentence the moderator wrote. */
                <p className="member__note">{t('newResult.again', { reason: correcting.reason })}</p>
              )
            }
            /* And the short form is the short form on both roads back to it. A
               correction of a counted result is not asked its kind or its place, whether
               it is opened from the counted result or sent again after a moderator sent it
               back. One click on the second road drew the full form until 30.08.2026, and the
               kind the member was never asked for was theirs to set (measured in review that
               day). What decides is what the run is, not which address opened it. */
            form={
              correctsACountedResult
                ? scored
                  ? ISPRAVKA_PREBROJANOG
                  : ISPRAVKA_NEBODOVANE
                : scored
                  ? unosRezultata
                  : UNOS_NEBODOVANE
            }
            /* The kind in its box, as it is typed or filled, so the climb is asked for or not as it
               changes. */
            onChange={(values) =>
              setInTheBoxes({
                eventId: String(values.eventId ?? ''),
                eventKind: String(values.eventKind ?? ''),
                /* Filled with the key by the list of events (`eventsToOffer.ts`), and nothing where no event
                   was chosen. */
                chosen: String(values.kindOfTheChosenEvent ?? ''),
              })
            }
            /* A fresh form starts on „Dužinska" (owner, 30.08.2026), and that is done
               here rather than in the definition because a field has no notion of a
               value it starts from: `emptyValues` gives every field the empty string
               and this prop is what the form already takes to start from something
               else. A kind left empty would be a required select nobody filled, and
               the member would be refused for not answering a question they were
               never asked. */
            initial={
              reopened !== undefined
                ? filledFrom(reopened)
                : fixingOne === undefined
                  ? /* And on „Bodovana trka" (PDL, 14.11.2026, (4): „podrazumevano Bodovana"). */
                    { raceKind: 'length', eventKind: 'race' }
                  : filledFromCounted(fixingOne)
            }
            /* A COUNTED RESULT HOLDS ITS NAMES AND ITS DAY, and a run sent back holds nothing of the
               sort. „Naziv događaja i naziv trke se ne menjaju kad je rezultat verifikovan" (owner,
               04.09.2026), and a run sent back is not verified: „Odbijena prijava nije
               „verifikovana"" (owner, 10.10.2026, PDL), so the member who chose the wrong race may
               send it again with another, chosen from those that exist or typed as a new one. What
               the race fixes stays held through the link the form opens with (`startsLinked`), as
               it is on a new run.

               **A correction of a counted result sent back is a correction of a verified one**
               (`corrects`), so it is held like the correction it is: the six fields it changes are
               the numbers and the proof (PDL 04.09.2026), and the route that takes it
               (`PUT /api/results/{id}`) has no event and no race in it.

               **And the day, on a correction of a COUNTED result, which is the
               coordinator's reasoning of 02.10.2026 and not the owner's word.** The route that
               takes it (`ResultWriteApi.Correction`) reads the three measures, the time, a link
               and a comment and has no day in it, so a day changed here was dropped in silence
               while the member was told the change went in. A box the server will not take must
               not look like one it will. The owner's decision names the six fields a correction
               changes (PDL 04.09.2026) and the day is not among them. */
            fixed={correctsACountedResult ? ['eventName', 'raceName', 'date'] : undefined}
            startsLinked={reopened === undefined || correctsACountedResult ? undefined : linksAtTheStart(reopened)}
            /* THE DAY IS HELD TO THE SEASONS OPEN FOR A REPORT, on the screen as the server holds it
               (`theRaceIsOutsideTheSeason`), in the owner's approved words (PDL P9, 19.10.2026,
               „Reči forme člana i moderatorovog ekrana": „Datum mora da bude u tekućoj sezoni.").
               Only a new run or a run sent again: a correction of a counted result keeps the day it
               was counted on, which is not his to change. */
            check={(values): Record<string, FieldError> =>
              ({
                ...(correctsACountedResult || seasons === null || !outsideTheSeasons(values.date, seasons)
                  ? {}
                  : { date: { key: 'newResult.outsideTheSeason' } }),
                ...(noTime(values) ? { minutes: { key: 'newResult.needsTime' } } : {}),
              })
            }
            /* The rule that a time is a time (owner, 31.08.2026: „Ne sme da se popuni 0:0:0!") stands with
               it since 30.12.2026, said under the boxes it is about. That a counted result does not go back
               into the queue on somebody's word alone („menja i dostavlja dokaz za tu izmenu", owner,
               27.08.2026) is asked by the definition, on every road the same, and said in the owner's own
               sentence on this one (`proofMissingKey` above). */
            aboutTheTime={aboutTheTime(kmInTheBox, (values) => raceOf(values)?.cutoffSeconds ?? 0)}
            /* THE CHOSEN RACE IS ONE LINE AND „PROMENI" (owner, 30.12.2026, chosen between the outcomes
               offered), in place of the four fields it held from 23.08.2026. What the race does not say is
               still asked for under it: the length of a timed race, all of it on a free one. */
            chosen={{
              field: 'raceName',
              hides: ['eventName', 'raceKind'],
              draw: (values, change) =>
                [raceOf(values) ?? (reopened && asARace(reopened))]
                  .filter((one) => one !== undefined)
                  .map((one) => (
                    <RaceLine key="race" race={one}>
                      <button type="button" className="button button--secondary" onClick={change}>
                        {t('newResult.changeTheRace')}
                      </button>
                    </RaceLine>
                  )),
            }}
            /* THE LIST OF RACES, OR THE WAY IT FAILED TO COME. A list that could not be read says so,
               beside the box it is typed against, with the button that asks again (decision of
               03.10.2026, chosen between the outcomes offered, in the words of the PDL's record of it
               and not the owner's: „Kad spisak trka na formi za rezultat ne može da se učita, uz
               polje stoji da ne može, uz „Pokušaj ponovo"."). The box stays a box that takes a name
               typed into it, and the result then goes as a race the calendar does not hold; what a
               reader must not be left with is an empty list that looks like a calendar without the
               race he is typing.

               **The words are the portal's one sentence for a read that failed and the name of the
               list it is about, and nothing new**: `data.error` is what `Resource` says for every
               screen and every part that goes through it, and `event.races` is what the page of an
               event names its races by when they could not be read (`pages/EventDetail.tsx`). That
               is the coordinator's reading of "stoji da ne može": the record fixes that it stands
               beside the field and has the button, not its words. A sentence of its own would be
               one key in each dictionary.

               **Only where the name can be typed into.** The same form is opened to send a run
               again and to correct a counted one, and both hold the name (`fixed` above), so the
               renderer says nothing there: a list is of no use to a box nothing is typed into. */
            suggests={{
              /* THE EVENTS FIRST (owner, 19.10.2026: „Prvo ima naziv događaja koji je autocomplete iz
                 baze, ali mogu da unesem novu vrednost"), or the way the calendar failed to come. */
              eventName:
                offeringEvents.status === 'error'
                  ? { said: t('data.error'), named: t('admin.events'), read: offeringEvents }
                  : offeredEvents,
              /* AND THE RACES OF THE EVENT CHOSEN, which is why this one is a function of what the
                 form holds: „ako je postojeća vrednost, polje trka postaje autocomplete u koji se
                 ukucava postojeća ili nova trka". */
              raceName:
                races.status === 'error'
                  ? { said: t('data.error'), named: t('event.races'), read: races }
                  : (values) =>
                      events.status === 'ready' && races.status === 'ready'
                        ? racesOfTheChosenEvent(
                            events.data,
                            races.data,
                            String(values.eventId ?? ''),
                            today,
                            locale,
                          )
                        : [],
            }}
            /* „Ukoliko je nova vrednost, polje trka dobija identičan taj naziv i može da se menja"
               (owner, 19.10.2026): the race follows the event (`FormRenderer`, `follows`). */
            follows={{ raceName: 'eventName' }}
            /* „Tačno otkucan naziv postojećeg događaja vezuje taj događaj i bez klika” (owner, 19.10.2026). */
            linksWhenTyped={['eventName']}
            onPicture={keepThePicture}
            onSubmit={onSubmit}
          />
        )}
      </Resource>

      {/* Said out loud rather than left to a button that looks unpressed, the same
          reasoning `RateEvent.tsx` keeps beside its own `role="status"`
          (WCAG 2.2, 4.1.3). */}
      {sending && <p role="status">{t('results.sending')}</p>}

      {refusal !== null && <ServerSaid answer={refusal} refusals={WHEN_A_RESULT_IS_WRITTEN} />}
    </div>
  )
}
