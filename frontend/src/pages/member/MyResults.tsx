import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { Resource } from '../../components/Resource'
import { resultsOf } from '../../data/derive'
import { raceKind } from '../../data/raceKind'
import { pointsOf } from '../../data/scoring'
import type { SentRun } from '../../data/types'
import {
  combineResources,
  RESULTS,
  useMyResultSubmissions,
  useResults,
} from '../../data/useResource'
import { UNSCORED_RESULTS, useUnscoredResults } from '../../data/unscoredResults'
import { formatDuration, formatNumber, formatPoints, formatShortDate, pointsSaid } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { DeleteSheet } from '../admin/DeleteSheet'
import { DeletionSaid } from '../admin/DeletionSaid'
import type { SubmissionStatus } from '../../session/context'
import { useSession } from '../../session/useSession'
import { useActiveMemberScreen } from './memberScreen'
import { useAReportIsOpen } from './reportingOpen'
import type { Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { aCorrectionWaitsOn } from './correctionWaits'
import {
  saysTheResultIsGone,
  saysTheRunIsDecided,
  theResultWasTakenBack,
  theWaitingRunWasTakenBack,
  WHEN_A_RESULT_IS_WRITTEN,
} from './resultWrites'
import './Member.css'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionLink } from '../../components/ActionButton'

/* Everything a member has sent in, in one place: what is still waiting, what
 * was sent back and why, and what has been counted. A result does not appear
 * in any table until it is approved (PDL P9), so this screen is the only place
 * where a pending one is visible at all. */
export function MyResults() {
  const who = useActiveMemberScreen()

  if (who.memberNumber === null) {
    return who.instead
  }

  /* A screen of its own below, because the list of what was sent is asked for BY WHOM
     (`useMyResultSubmissions` takes the member), and a hook cannot wait for the check above. */
  return <Mine me={who.memberNumber} />
}

/**
 * THE WORD A RUN'S STATE IS DRAWN WITH, which is the portal's word for it and not the server's.
 *
 * <p>The route answers V9's `waiting` and `rejected`, and the screen has said „Na čekanju" („Čeka proveru" until 10.11.2026) and
 * „Odbijeno" under `status.pending` and `status.rejected` since the list was the browser's own.
 * One place turns the one into the other, so the pill, the class it is styled by and the words a
 * reader hears cannot each read the state their own way.
 */
function drawnAs(run: SentRun): SubmissionStatus {
  return run.state === 'rejected' ? 'rejected' : 'pending'
}

function Mine({ me }: { me: string }) {
  const { locale, t } = useI18n()
  const { remove } = useSession()
  /* A new result and a run sent again are offered only while the server names a season open for
     his report (PDL P9, 24.11.2026, `reportingOpen.tsx`). „Izmeni" on a counted result is not asked
     this: the owner chose the same day that a correction stays as it was. */
  const reports = useAReportIsOpen(me)
  /* HOW MANY TIMES EACH LIST HAS BEEN SAID TO BE OUT OF DATE WHILE THIS SCREEN STOOD, which is
     what makes a list that is already drawn ask again (`HowToRead.revision`). Two numbers and not
     one, because the two go stale apart: taking a counted result back leaves the counted list to
     the overlay below and makes only the list of what was sent stale (a correction of that result
     goes with it on the server), while a refusal that says the result is not there, or that the run
     is already decided, makes both stale. One number would send the largest file the portal serves to be read again after every
     deletion for nothing. */
  const [countedRevision, setCountedRevision] = useState(0)
  const [sentRevision, setSentRevision] = useState(0)
  const counted = useResults(countedRevision)
  const sent = useMyResultSubmissions(me, sentRevision)
  /* The races the league does not score, a list of their own (`data/unscoredResults.ts`): drawn
     below the counted ones and never mixed into them, since nothing here may be changed or taken
     back through the routes of a counted result. */
  const unscored = useUnscoredResults()
  /* What the server said about taking a counted result back, where it said anything but
     „done". One at a time, because the reader presses one button and waits for it: a second
     press while the first is out is refused below. */
  const [refusal, setRefusal] = useState<Exclude<Answer, { got: 'done' }> | null>(null)
  const [going, setGoing] = useState(false)
  /* WHAT THE LAST DELETION SAID, drawn over the table (PDL, 24.10.2026, „Rezultat je obrisan."). */
  const [said, setSaid] = useState('')
  /* Read and written in the same tick, so a redraw cannot land between two presses that
     arrive before one answer does. Deleting twice would answer 404 the second time, which
     would tell the member his result is gone in the words of „that is not yours". */
  const outstanding = useRef(false)
  /* WHICH OF THE TWO LISTS THE LAST DELETION WAS ABOUT, so its sentences are drawn over that one: a word about a
     run that waits, said above the table of counted results, would stand below everything he sent. */
  const [about, setAbout] = useState<'sent' | 'counted'>('counted')

  /** What a run he sent is called on its own controls. */
  const named = (one: SentRun): string =>
    one.amendsResultId === null ? one.raceName : t('myResults.correctionOf', { name: one.raceName })

  /** Starts one deletion, or says that another is still out. */
  function starts(which: 'sent' | 'counted'): boolean {
    if (outstanding.current) {
      return false
    }

    outstanding.current = true
    setAbout(which)
    setGoing(true)
    setRefusal(null)
    setSaid('')

    return true
  }

  function ends(): void {
    outstanding.current = false
    setGoing(false)
  }

  /**
   * TAKES BACK A RUN THAT WAITS (owner, 27.12.2026: „Zasto to ne bi odmah radio?"), of a correction the correction alone:
   * the counted result stands as it was. The row goes when the list is read again, since the server is the only one who
   * holds it. A refusal that says a moderator answered first, or that the run is not there, reads both lists again, so the
   * row is drawn with its decision beside the sentence.
   */
  function takeBackWhatWaits(run: number): Promise<void> | undefined {
    if (!starts('sent')) {
      return undefined
    }

    return theWaitingRunWasTakenBack(run).then((answer) => {
      ends()

      if (answer.got === 'done') {
        setSaid(t('myResults.sentDeleted'))
        setSentRevision((were) => were + 1)

        return
      }

      setRefusal(answer)

      if (saysTheRunIsDecided(answer) || saysTheResultIsGone(answer)) {
        setCountedRevision((were) => were + 1)
        setSentRevision((were) => were + 1)
      }
    })
  }

  /* The three sentences of a deletion, drawn once, over the list it was about. */
  const whatIsSaid = (which: 'sent' | 'counted') =>
    about === which && (
      <>
        {going && <p role="status">{t('results.withdrawing')}</p>}

        <DeletionSaid said={said} clear={setSaid} />

        {refusal !== null && <ServerSaid answer={refusal} refusals={WHEN_A_RESULT_IS_WRITTEN} />}
      </>
    )

  /**
   * TAKES ONE COUNTED RESULT BACK, AND THE BROWSER FOLLOWS THE SERVER RATHER THAN LEADING
   * IT.
   *
   * <p>Owner, 27.08.2026: „član ga ili briše (ima pravo na to, iako je verifikovan)", and
   * 25.09.2026: „Čovek ima pravo da obriše svoj rezultat bez javljanja i time se i tabele i
   * obračuni automatski ažuriraju." Until 28.09.2026 this screen only wrote the removal into
   * the browser's own overlay, so the row came back the next time anybody signed in.
   *
   * <p><b>The overlay is written after the route answered, never before.</b> Refused, the
   * row stays exactly where it is and a sentence appears above the table - which is the
   * honest thing, because the points really are still counted.
   *
   * <p><b>Unless the refusal is the server saying the result is not there</b>
   * (`saysTheResultIsGone`): then the row the reader pressed on is one the visit has not caught
   * up with, taken back in another tab or by another hand, and both lists are read again rather
   * than left drawing it. The class the review of T5 named on 10.10.2026: a list read once per
   * visit is read again when a refusal says it is stale, not only after the screen's own
   * success. Accepted for R2 by the coordinator's scope of the same day, with a 403, a 5xx and
   * an answer that never came moving nothing.
   */
  function takeBack(result: number, from: typeof RESULTS | typeof UNSCORED_RESULTS = RESULTS): Promise<void> | undefined {
    if (!starts('counted')) {
      return undefined
    }

    /* RETURNED, which `DeleteSheet` waits on: its „Odustani" is told off, and „Šalje se" said
       beside it, for as long as this promise is pending (owner, 02.10.2026). The page-level line
       above the table stays: it is the one that explains a press on ANOTHER row being refused. */
    return theResultWasTakenBack(result).then((answer) => {
      ends()

      if (answer.got !== 'done') {
        setRefusal(answer)

        if (saysTheResultIsGone(answer)) {
          setCountedRevision((were) => were + 1)
          setSentRevision((were) => were + 1)
        }

        return
      }

      /* And the overlay follows, so the row goes at once rather than on the next read. The
         served list really has lost it - `resultWrites.ts` drops that cache - and this is
         what covers the moment between the answer and the re-read. */
      remove(from, String(result))
      setSaid(t('results.deleted'))
      /* And the list of what was sent is read again, because a correction of this result that
         was waiting or was sent back is gone with it on the server, and nothing here would
         otherwise know. */
      setSentRevision((were) => were + 1)
    })
  }

  return (
    <div className="member">
      <div className="member__head">
        <h1>{t('myResults.title')}</h1>
        {reports && (
          <Link className="button button--primary" to={`/${locale}/rezultat/novi`}>
            {t('myResults.add')}
          </Link>
        )}
      </div>

      {/* BOTH LISTS AS ONE READ, because one of them decides what the other may offer: „Izmeni"
          on a counted result is drawn only where no correction of it is waiting (below), and
          that is a fact about the list of what was sent. Drawn before that list had arrived,
          the link would be offered on exactly the result whose correction the reader cannot
          see yet; drawn after it failed, the same. So a failure of either says so here with the
          one button that asks again for whichever failed (`combinePair`), and neither list is
          drawn as though it were the whole of what there is. */}
      <Resource state={combineResources(counted, sent, unscored)}>
        {([results, mine, unscoredResults]) => {
          const own = resultsOf(results, me)
          const ownUnscored = resultsOf(unscoredResults, me)

          return (
            <>
              <section aria-labelledby="my-pending">
                <h2 className="profile__section" id="my-pending">
                  {t('myResults.sentIn')} <span className="profile__count">{mine.length}</span>
                </h2>

                {whatIsSaid('sent')}

                {mine.length === 0 ? (
                  <p className="profile__empty">{t('myResults.noneSent')}</p>
                ) : (
                  /* IN THE ORDER THE SERVER ANSWERS, which is newest first by the moment each was
                     sent, and the screen does not sort again. Derived on 10.10.2026 alongside the
                     owner's answers, said to him in one sentence: „Najnovije prvo" in „Moji
                     rezultati" is by the moment of sending, so a run sent back keeps the place it
                     was sent in when its decision is fresh. */
                  <ul className="submissions">
                    {mine.map((one) => (
                      <li key={one.id} className={`submissions__item submissions__item--${drawnAs(one)}`}>
                        <div className="submissions__head">
                          <strong>{one.raceName}</strong>
                          <span className={`tag tag--${drawnAs(one)}`}>{t(`status.${drawnAs(one)}`)}</span>
                        </div>
                        <p className="submissions__meta">
                          {formatShortDate(one.raceDate, locale)}
                          {' · '}
                          {formatNumber(one.distanceKm, locale, 2)} km
                          {' · '}
                          {formatDuration(one.seconds)}
                          {/* NO NUMBER FOR A RUN OF AN UNSCORED RACE, which the league does not score
                              (PDL, 14.11.2026, „rezultat nebodovane trke čuva 0 bodova i prikazuje
                              „–”"; the plan's step 3, „bez prikaza bodova"), and so no caveat beside it. */}
                          {one.eventKind !== 'unscored' && ' · '}
                          {/* Worked out from the figures the server answers, which are what an
                              approval would count today (`WhatARaceCarries.figuresOf`), and not
                              from what the member typed: on a race to a limit those two were 48
                              per cent apart (`resultWrites.ts`). Whether a number belongs here at
                              all before a moderator decides is a question still before the owner
                              (PENDING, 29.09.2026), so the list keeps it as it was. */}
                          {one.eventKind !== 'unscored' &&
                            t(
                              'units.btlPoints',
                              pointsSaid(
                                pointsOf(
                                  one.distanceKm,
                                  one.ascentM,
                                  one.descentM,
                                  one.seconds,
                                  raceKind(one.raceKind),
                                ),
                                locale,
                              ),
                            )}
                        </p>
                        {/* And the caveat beside it: the count is settled at verification, and
                            until then it is what the figures as they stand work out to (PDL,
                            30.08.2026, point 8). Only while it waits: a run sent back is not
                            going to be counted as it is.

                            **This is the last screen that says it, since 28.09.2026.** The two
                            forms that send a result said it too, each beside a number of its
                            own; the owner took the number off those („Ne vidim razlog da se
                            ispisuju bilo kome prilikom unosa parametara prijave rezultata"), and
                            the caveat went with it there because nothing was left for it to
                            qualify. Here a number still stands, so it stays. */}
                        {one.state === 'waiting' && one.eventKind !== 'unscored' && (
                          <p className="submissions__note">{t('newResult.pointsNotFinal')}</p>
                        )}
                        {/* Why it was sent back, in the moderator's own words, and nothing while
                            it waits: the route answers no reason for a run nobody has decided. */}
                        {one.reason !== null && <p className="submissions__note">{one.reason}</p>}

                        {/* WHAT A MEMBER MAY DO WITH A RUN THAT IS STILL HIS TO ACT ON, which since
                            R2 of the results flows is one thing on one kind of run.

                            Sent back, it is sent again: a refusal is not the end of a result, the
                            member is told why, corrects it and sends the same race again (owner,
                            06.08.2026). It goes through the routes that already exist, and it
                            stands on the list as a new run beside the one that was sent back. The
                            owner's choice of 10.10.2026 among the outcomes offered, in the
                            record's wording: „sada ponovno slanje odbijene prijave preko postojećih
                            ruta" and „posle ponovnog slanja na spisku stoje oba reda".

                            Still waiting, it is changed or taken back on the row it waits on (below).

                            And a run sent back is not deleted from here either: derived on
                            10.10.2026 and said to the owner in one sentence, because a refused row
                            stays with its state and its reason (his choice of 06.09.2026) and a
                            row in verification stays for good (ADL).

                            **Except a correction sent back while a correction of the same result
                            waits.** Sent again it would be a second correction of one result in
                            front of a moderator, which no way in sends (`aCorrectionWaitsOn`), so
                            the control is not drawn, and it comes back by itself the moment nothing
                            of that result waits (PDL, 04.09.2026: „Član sme da traži ispravku
                            koliko puta hoće, i posle odbijanja."). A run sent back that corrected
                            nothing is a fresh run and is not touched by it.

                            The name of the race is in the accessible name of the control, because
                            a list of six runs sent back is six links a screen reader cannot
                            otherwise tell apart. */}
                        {reports && one.state === 'rejected' && !aCorrectionWaitsOn(mine, one.amendsResultId) && (
                          <p className="submissions__again">
                            <ActionLink
                              symbol={SYMBOL.again}
                              word={t('myResults.sendAgain')}
                              className="button button--secondary"
                              name={t('myResults.sendAgainNamed', { name: one.raceName })}
                              to={`/${locale}/rezultat/novi?ponovo=${String(one.id)}`}
                            />
                          </p>
                        )}

                        {/* A RUN THAT WAITS IS CHANGED AND TAKEN BACK HERE, until a moderator answers it.

                            „Izmeni" of a fresh run stands on the season open for a report, as sending it does
                            (PDL P9, 24.11.2026), and of a correction it does not, as „Izmeni" on the counted
                            result does not. „Obriši" is asked nothing of the season: a run may always be taken
                            back. A correction is named as one, because the counted result under it has the same
                            name and an „Obriši" of its own. */}
                        {one.state === 'waiting' && (
                          <div className="my-results__own">
                            {(reports || one.amendsResultId !== null) && (
                              <ActionLink
                                symbol={SYMBOL.pencil}
                                word={t('myResults.change')}
                                className="button button--secondary"
                                name={t('myResults.changeNamed', { name: named(one) })}
                                to={`/${locale}/rezultat/novi?izmena=${String(one.id)}`}
                              />
                            )}
                            <DeleteSheet
                              name={named(one)}
                              asks={t('myResults.sentDeleteAsk')}
                              look="button button--secondary"
                              onDelete={() => takeBackWhatWaits(one.id)}
                              onKeep={() => setRefusal(null)}
                            >
                              {one.amendsResultId !== null && <p>{t('myResults.correctionDelete')}</p>}
                            </DeleteSheet>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <h2 className="profile__section">{t('myResults.counted')}</h2>

              {/* Above the table rather than inside the cell the button sits in, so nothing about
                  the row's own geometry moves: a `td` that grows a paragraph is a row whose rule
                  breaks off short of the rest, which is what this screen already paid for once at
                  360px (see the note on `my-results__own` below). Both sentences name no race,
                  because only one deletion can be out at a time - the press is refused while one
                  is. */}
              {whatIsSaid('counted')}

              {own.length === 0 ? (
                <p className="profile__empty">{t('profile.noResults')}</p>
              ) : (
                <div className="table-scroll">
                  <table className="table">
                    <caption className="visually-hidden">{t('myResults.counted')}</caption>
                    <thead>
                      <tr>
                        <th scope="col">{t('profile.columns.date')}</th>
                        {/* „Trka" and not „Događaj": what stands in this column is the name of
                            the race (owner, 23.08.2026), and a heading that says otherwise
                            is read out with every cell under it. */}
                        <th scope="col">{t('profile.columns.race')}</th>
                        {/* Away on a phone, so that what a member came here to do
                            fits on the screen they are holding. Chosen rather than
                            dropped at random: the category is worked out from the
                            distance and nothing else (`categoryOf`), it is named in
                            full on the profile and in every ranking, and the race in
                            the cell beside it already says which race this was. The
                            two controls are the only thing on this screen that
                            exists nowhere else, so they are the last thing to go.
                            The moderator's queue makes the same trade with four of
                            its columns (`admin/ReviewQueue.tsx`). */}
                        <th scope="col" className="table__hide-phone">
                          {t('myResults.distance')}
                        </th>
                        <th scope="col" className="table__hide-phone">
                          {t('profile.columns.time')}
                        </th>
                        <th scope="col">{t('profile.columns.points')}</th>
                        {/* Named, because two controls in a cell with no heading are
                            two buttons a screen reader meets with nothing saying what
                            column they are in. */}
                        <th scope="col">{t('myResults.own')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {own.map((result) => (
                        <tr key={result.id}>
                          <td>{formatShortDate(result.date, locale)}</td>
                          <td>
                            {/* The race and not the event it belonged to (owner,
                                23.08.2026): „u listi rezultata treba da se prikazuju
                                nazivi trka na kojima je čovek učestvovao, a ne
                                događaja." */}
                            {result.raceName}
                          </td>
                          <td className="table__hide-phone">{t(`category.${result.category}`)}</td>
                          <td className="table__hide-phone">{formatDuration(result.seconds)}</td>
                          <td className="table__points">{formatPoints(result.points, locale)}</td>
                          {/* What a member may still do with a result that has been
                              counted. Owner, 27.08.2026: „član ga ili briše (ima
                              pravo na to, iako je verifikovan) ili menja i dostavlja
                              dokaz za tu izmenu (ponovo)."

                              That overturned an older decision, which said a member
                              may delete their own result only while it is waiting.
                              Verification is a check of what is true, not a transfer
                              of ownership: the result is the member's own record and
                              the right to withdraw it does not end because a
                              moderator agreed with it.

                              Changing it is not an edit in place. It goes back to the
                              queue carrying new proof and stays in the standing until
                              somebody has agreed with it again (owner, 28.08.2026);
                              anything else would let a member move their own points
                              after they were counted. */}
                          <td>
                            {/* The controls in a box inside the cell, never on the
                                cell itself: a `td` laid out as a flex container
                                leaves the table and stops lining up with the row.
                                That is what the moderator's queue says where it does
                                the same thing (`admin/ReviewQueue.tsx`), and this was
                                written with the class on the `td` while claiming to
                                follow it. Measured by a review on 28.08.2026 at
                                360px: 36 of 180 rows, every one whose race name wraps
                                to more lines than the controls do, drew this cell
                                5,05 pixels shorter than its row, so the rule under
                                the row broke off short of the rest of it. */}
                            <div className="my-results__own">
                              {/* And only where no correction of this result is WAITING on
                                  somebody.
                               *
                                  The result stays in the standing while a correction waits
                                  (owner, 28.08.2026), so the row goes on looking exactly as it
                                  did. Measured by a review the same day: one counted result then
                                  took as many corrections as somebody cared to send, the queue
                                  grew a row for each, and one press of „Odobri sve" walked them
                                  newest first, so what ended up counted was the **oldest** of
                                  them. That is the fault the portal already refuses for a
                                  waiting result: „two rows for one race, and the moderator
                                  reading the same morning twice" (owner, 06.08.2026).
                               *
                                  **Waiting and not sent back**, the owner's decision of 11.10.2026
                                  among the outcomes offered, in the record's wording: „Pred
                                  moderatorom je najviše jedna ispravka po rezultatu." A correction a
                                  moderator sent back is in nobody's queue, so it does not stand in
                                  the way of this link. That does not make it harmless, because sent
                                  again it is a correction of this very result, and the control on
                                  its own row in the list above asks the same question of the same
                                  function and is gone while one of this result waits
                                  (`aCorrectionWaitsOn`). Measured by the review of PR 521 on
                                  10.10.2026: with only this link asking, the row of a correction
                                  sent back went on offering a second one beside the one that
                                  waited, and the address behind it sent.
                               *
                                  The way on is not lost while one waits: the correction is in the
                                  list above, and the moderator is the one deciding it. */}
                              {!aCorrectionWaitsOn(mine, result.id) && (
                                <ActionLink
                                  symbol={SYMBOL.pencil}
                                  word={t('myResults.change')}
                                  className="button button--secondary"
                                  name={t('myResults.changeNamed', { name: result.raceName })}
                                  to={`/${locale}/rezultat/novi?ispravka=${String(result.id)}`}
                                />
                              )}
                              <DeleteSheet
                                name={result.raceName}
                                asks={t('results.deleteAsk')}
                                look="button button--secondary"
                                /* HANDED BACK, so the question can wait for the answer: the
                                   promise of the deletion, or nothing where another one is
                                   already out and this press is refused (`takeBack`). */
                                onDelete={() => takeBack(result.id)}
                                /* THE SENTENCE OF AN EARLIER REFUSAL GOES WHEN THE READER PUTS THE
                                   QUESTION AWAY (registry item 311, `TeamDetail`): it is drawn once
                                   above the table, and it was said about a deletion he has just taken
                                   back. Not told when an answer closes the sheet. */
                                onKeep={() => setRefusal(null)}
                              />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* THE RACES THE LEAGUE DOES NOT SCORE (PDL, 14.11.2026, „Ostale discipline kao lična
                  evidencija"): a member's own record of a swim, a ride or a triathlon. A section of
                  its own and only where there is one, so a member who has none sees no empty
                  heading. „Izmeni" and „Obriši" as on a counted result, through the same routes and
                  under the same question about a correction that waits (the plan's step 3, „Unos
                  rezultata na svim vratima: … ispravka"). The points are „–" and not 0,00, because
                  the league did not score them. */}
              {ownUnscored.length > 0 && (
                <section aria-labelledby="my-unscored">
                  <h2 className="profile__section" id="my-unscored">
                    {t('myResults.unscored')}{' '}
                    <span className="profile__count">{ownUnscored.length}</span>
                  </h2>
                  <div className="table-scroll">
                    <table className="table">
                      <caption className="visually-hidden">{t('myResults.unscored')}</caption>
                      <thead>
                        <tr>
                          <th scope="col">{t('profile.columns.date')}</th>
                          <th scope="col">{t('profile.columns.race')}</th>
                          <th scope="col" className="table__hide-phone">
                            {t('profile.columns.length')}
                          </th>
                          <th scope="col" className="table__hide-phone">
                            {t('profile.columns.time')}
                          </th>
                          <th scope="col">{t('profile.columns.points')}</th>
                          <th scope="col">{t('myResults.own')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ownUnscored.map((result) => (
                          <tr key={result.id}>
                            <td>{formatShortDate(result.date, locale)}</td>
                            <td>{result.raceName}</td>
                            <td className="table__hide-phone">
                              {formatNumber(result.distanceKm, locale, 2)}
                            </td>
                            <td className="table__hide-phone">{formatDuration(result.seconds)}</td>
                            <td className="table__points">
                              <span aria-hidden="true">–</span>
                              <span className="visually-hidden">{t('profile.noPoints')}</span>
                            </td>
                            <td>
                              <div className="my-results__own">
                                {!aCorrectionWaitsOn(mine, result.id) && (
                                  <ActionLink
                                    symbol={SYMBOL.pencil}
                                    word={t('myResults.change')}
                                    className="button button--secondary"
                                    name={t('myResults.changeNamed', { name: result.raceName })}
                                    to={`/${locale}/rezultat/novi?ispravka=${String(result.id)}`}
                                  />
                                )}
                                <DeleteSheet
                                  name={result.raceName}
                                  asks={t('results.deleteAsk')}
                                  look="button button--secondary"
                                  onDelete={() => takeBack(result.id, UNSCORED_RESULTS)}
                                  onKeep={() => setRefusal(null)}
                                />
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </>
          )
        }}
      </Resource>
    </div>
  )
}
