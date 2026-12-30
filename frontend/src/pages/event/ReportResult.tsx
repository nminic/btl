import { useCallback, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useToday } from '../../clock/useClock'
import { Resource } from '../../components/Resource'
import { useFilterParams } from '../../app/useFilterParams'
import { combinePair, useEvents, useRaces } from '../../data/useResource'
import { FormRenderer } from '../../forms/FormRenderer'
import { noTime } from '../../forms/clock'
import { aboutTheTime, kmInTheBox } from './TimeSaid'
import { RaceLine } from './RaceLine'
import { reportForm } from './reportForm'
import { reportedResult } from './reportedResult'
import { raceKind } from '../../data/raceKind'
import type { FieldError, FormValues } from '../../forms/types'
import { useI18n } from '../../i18n/useI18n'
import { useSend, useSent } from '../sent'
import { NotRunYet } from './NotRunYet'
import { useActiveMemberScreen } from '../member/memberScreen'
import { WhileAReportIsOpen } from '../member/WhileAReportIsOpen'
import type { Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { ChangeWhatWasSent, proofIn, whatIsSent, WhatWasSent } from '../member/WhatWasSent'
import { thePictureTheFormHolds, theRunWasSentIn, WHEN_A_RESULT_IS_WRITTEN } from '../member/resultWrites'
import '../member/Member.css'


/**
 * A result reported from the event it was run at.
 *
 * The portal already had a form for this and it began by asking which event,
 * then the date, then the distance, the climb and the descent, all of which the
 * portal knows: they are on the race. Somebody who has just run reads the event,
 * presses one thing and types a time (owner, 03.08.2026).
 *
 * So the race is a choice out of that event's races and nothing else is asked
 * for except the time, a note, and a photograph if they have one. The note is
 * where the link to the official results goes, and it is deliberately free text
 * rather than a field called "link": a member has a screenshot, a start number,
 * an official list, or a sentence about a watch that stopped, and a form that
 * takes only a URL takes none of the other four.
 *
 * The distance, the climb and the descent come off the race, which is what makes
 * this shorter and also what makes it right: those are official data, announced
 * in the terms rather than argued case by case, and a moderator corrects them on
 * the race rather than on one member's entry.
 */
export function ReportResult() {
  const { locale, t } = useI18n()
  const { slug } = useParams()
  /* Through the shared hook and not through the router's own, which is the
     rule the whole application keeps (app/filterParams.test.ts). Reading is
     all this does; the address is written by the row that leads here. */
  const [params] = useFilterParams()
  const today = useToday()
  const who = useActiveMemberScreen()
  const state = combinePair(useEvents(), useRaces())
  /* THAT there has been an entry, and what was sent. Held by the address rather than
     by the screen, because the way back from this confirmation is the member's own list of
     results and not the form they have already sent (PDL, 05.09.2026).
   *
     **What was sent travels with it since 30.12.2026** (`WhatWasSent.tsx`), and never what it is
     worth: the points were printed here until 28.09.2026, when the owner ended that („Ne vidim
     razlog da se ispisuju bilo kome prilikom unosa parametara prijave rezultata"). */
  const sent = useSent()
  const confirm = useSend()
  /* What the server answered, where it answered anything but „done". A run that went
     through leaves this screen altogether (`confirm` below), so the only answer this ever
     holds is one the reader is owed a sentence about - `RateEvent.tsx`'s own shape, on the
     screen next door and for the identical reason. */
  const [refusal, setRefusal] = useState<Exclude<Answer, { got: 'done' }> | null>(null)
  const [sending, setSending] = useState(false)
  /* A second press while the first is still out would file the same run twice, and a race
     may be reported only once (PDL, 09.09.2026: „član ne može da ima dva rezultata na istoj
     trci"). Guarded with a ref rather than the state beside it, because a ref is read and
     written in the same tick and a redraw cannot land between two presses that arrive before
     one - which is what `RateEvent.tsx`, `ProposeTeam.tsx` and `Registration.tsx` all do. */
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

  if (who.memberNumber === null) {
    return who.instead
  }

  if (sent !== undefined) {
    return (
      <div className="member" role="status">
        <h1>{t('newResult.doneTitle')}</h1>
        {/* What happens next, and not what the run is worth. Until 28.09.2026 this
            said the number the browser had worked out and then took it back in the
            next breath, „Račun nije konačan". Owner, 28.09.2026: „bodovi ni na
            dužinskoj ni na vremenskoj trci ne ulaze u obračun pre verifikacije. Ne
            vidim razlog da se ispisuju bilo kome prilikom unosa parametara prijave
            rezultata. Ako ga zanima koliko će bodova dobiti, neka se igra
            kalkulatorom na naslovnoj strani portala." The caveat went with it, there
            being no number left for it to stand beside. */}
        <p>{t('newResult.doneWaiting')}</p>
        <WhatWasSent sent={sent} />
        <p className="member__actions">
          <Link className="button button--primary" to={`/${locale}/moji-rezultati`}>
            {t('newResult.toMine')}
          </Link>{' '}
          <ChangeWhatWasSent sent={sent} />
        </p>
      </div>
    )
  }

  /* Not drawn while the server names no season open for his report (PDL P9, 24.11.2026,
     `member/reportingOpen.tsx`), and here at the screen for the reason `NotRunYet` gives. */
  return (
    <div className="member">
      <WhileAReportIsOpen asked={who.memberNumber}>
        <Resource state={state}>
          {([events, races]) => {
            const found = events.find((one) => one.slug === slug)

            if (found === undefined) {
              return <h1>{t('event.notFound')}</h1>
            }

            /* Narrowed once, because the handler below is written inside a
               callback the compiler cannot see runs after the check. */
            const event = found

            /* The same rule the rating keeps, and for the same reason: PDL P9
               refuses a date in the future, and a form that is merely not offered
               still answers when the address is typed. */
            if (event.date > today) {
              return <NotRunYet />
            }

            /* The races of this event that have been run, which is not the same as
               the races of an event that has begun (owner, 11.08.2026): a race
               carries its own day, and an event may run over two mornings. On the
               Saturday of a weekend the two Saturday races can be reported; on the
               Sunday all three.

               A race has no time of day, so the day it is on counts from its own
               morning: „rezultat na trku moguće uneti na kalendarski dan te trke
               ili kasnije". */
            const here = races.filter((race) => race.eventId === event.id)
            const mineHere = here.filter((race) => race.date <= today)
            /* Which of them, decided by the row the reader pressed rather than by a
               field at the top of this form (owner, 23.08.2026: „ne treba onda ni
               dropdown na vrhu za izbor trke nego to zavisi od reda iz kog je
               kliknuto"). The address carries it, so the form opens knowing.

               Nothing is guessed where the address names none or names one this
               event has not run. The one way in writes it (EventDetail.tsx), so an
               address without it was typed by hand, and a form that quietly picked
               a race would file somebody's time against a distance they never ran. */
            const chosen = mineHere.find((race) => String(race.id) === params.get('trka'))

            if (chosen === undefined) {
              return (
                <>
                  <h1>{event.name}</h1>
                  <p className="profile__empty">
                    {t(mineHere.length === 0 ? 'report.noRaces' : 'report.noRace')}
                  </p>
                </>
              )
            }

            /* Narrowed once, for the same reason the event is: the handler below
               runs after the check above and the compiler cannot see that. */
            const race = chosen
            /* Read through the one function that knows the three words, and not off
               the record. The type says `RaceKind`, but the record comes out of a
               file nothing checks, and both of the things chosen by it below are
               written one per kind: a word that is not one of the three gives
               `undefined` from either, and `undefined` handed to the translator or to
               the renderer takes this screen down to the error boundary. Measured
               30.08.2026, and the same reading is what the table of races in the
               administration does (`admin/AdminEvents.tsx`). */
            const kind = raceKind(race.kind)

            /**
             * SENDS THE RUN, AND DECIDES WHAT THE READER SEES BY WHAT CAME BACK.
             *
             * <p><b>THE CONFIRMATION IS DRAWN ONLY AFTER 201.</b> Until 28.09.2026 this
             * screen wrote the run into the browser's own overlay and confirmed it on the
             * spot, so a member was told his result was in the queue when nothing had left
             * the machine. `POST /api/results` is what really puts it there, together with
             * the row a moderator reads and the line in his inbox; the letter waits for the
             * approval (since 09.10.2026, `ResultWriteApi`).
             *
             * <p><b>Refused, nothing moves.</b> Every box stays exactly as it was and the
             * sentence appears beneath the form, so a member who mistyped a link corrects
             * that one field rather than typing the whole race again.
             *
             * <p><b>Nothing is written into the browser after it went through</b>, since R2 of
             * the results flows. Until then the run was written into the session's own list,
             * because no route served a member his own runs and „Poslato" on `MyResults` drew
             * that copy; `GET /api/me/result-submissions` serves them now, and
             * `resultWrites.ts` drops it after the server agreed, so the list reads the row the
             * server holds.
             */
            async function send(run: ReturnType<typeof reportedResult>, values: FormValues) {
              outstanding.current = true
              setSending(true)
              /* And the last refusal goes while this one is out, so a reader who presses
                 again is not left reading the old sentence over a request in flight. */
              setRefusal(null)

              const answer = await theRunWasSentIn({
                /* THE RACE AND NOTHING ELSE ABOUT IT. This road always starts from a row of
                   the calendar, so it is always the first of the two bodies:
                   `ResultWriteApi.fromTheCalendar` refuses `theRaceIsNamedTwice` if a name, a
                   kind or a town arrives beside the id, and the race answers for all three. */
                raceId: race.id,
                /* What was run, and which of these the race fixes rather than the member is
                   `reportedResult.ts`'s answer here and `figuresOf`'s answer there. Both are
                   sent; the server decides, which is the one home for that question. */
                distanceKm: run.distanceKm,
                ascentM: run.ascentM,
                descentM: run.descentM,
                seconds: run.seconds,
                link: String(values.link),
                comment: String(values.comment),
              }, thePictureTheFormHolds(values, picture.current))

              outstanding.current = false
              setSending(false)

              if (answer.got !== 'done') {
                setRefusal(answer)

                return
              }

              /* That it went, and nothing about what it was worth. `true` rather than a
                 figure since 28.09.2026, which is the shape `RateEvent.tsx` has always
                 used for the same question. */
              confirm(
                `/${locale}/moji-rezultati`,
                whatIsSent({ ...race, distanceKm: run.distanceKm }, run.seconds, proofIn(values), answer.body),
              )
            }

            function onSubmit(values: FormValues) {
              const run = reportedResult(race, values)

              /* Silently, the same way the rating next door refuses a second press: the first
                 one is still out and the reader has already been told so. */
              if (outstanding.current) {
                return
              }

              void send(run, values)
            }

            return (
              <>
                <FormRenderer
                  form={reportForm(kind, event.kind !== 'unscored')}
                  /* WHICH RACE THIS IS, on one line and with no sentence (owner, 30.12.2026, chosen between the
                     outcomes offered). Until that day nothing stood above the fields: the sentence that did was
                     taken off on 16.10.2026 („Ceo disclaimer sa vrha strane obriši"), and it stays off. */
                  above={<RaceLine race={race} />}
                  aboutTheTime={aboutTheTime(
                    kind === 'length' ? () => race.distanceKm : kmInTheBox,
                    () => race.cutoffSeconds,
                  )}
                  /* The third road a time reaches a submission by, and the one that
                     was left out when the rule was written: a race run in no time is
                     not a result (owner, 31.08.2026), and no single box can refuse
                     it because each of the three is right to take nought on its own.
                     Measured in review: 0 / 0 / 0 went through here and reached the
                     queue while the form away from the calendar and the panel in it
                     both turned it away.
                   *
                     **On a timed race there is nothing to ask, because there are no
                     boxes.** This form drops the three of them for that kind
                     (`reportForm.ts`), since the race answers for the time itself, so
                     `fromBoxes` reads nothing at all and `noTime` is true of every
                     such report. Without this half, no result from a timed race
                     could be sent at all. The locking of filled boxes is the other
                     form, the one away from the calendar (`racesToOffer.ts`); it is
                     named here because an earlier note put it on this screen, where
                     it does not happen. */
                  check={(values): Record<string, FieldError> =>
                    kind === 'time' || !noTime(values) ? {} : { minutes: { key: 'newResult.needsTime' } }
                  }
                  onPicture={keepThePicture}
                  onSubmit={onSubmit}
                />

                {/* Said out loud rather than left to a button that looks unpressed, the same
                    reasoning `RateEvent.tsx` keeps beside its own `role="status"`
                    (WCAG 2.2, 4.1.3). */}
                {sending && <p role="status">{t('results.sending')}</p>}

                {refusal !== null && (
                  <ServerSaid answer={refusal} refusals={WHEN_A_RESULT_IS_WRITTEN} />
                )}
              </>
            )
          }}
        </Resource>
      </WhileAReportIsOpen>
    </div>
  )
}
