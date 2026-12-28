import { useLayoutEffect, useRef } from 'react'
import { useI18n } from '../../i18n/useI18n'
import type { Answer } from '../account/askTheServer'
import { SignedOutWhileSaving } from '../account/SignedOutWhileSaving'
import { isTheSessionEnded, whatABareNumberSays } from '../account/serverWords'
import { TheSiteIsLocked } from '../account/TheSiteIsLocked'

/** A press the silence swallowed, and the number of that silence (`useTheQuiet`). A new object for every press. */
export type Swallowed = { silence: number }

/**
 * WHAT THE SERVER SAID WHEN IT WOULD NOT RECORD THE DECISION.
 *
 * <p><b>Its own module since R1 of the results flows</b>, because two screens draw it: the queue
 * of cards and the table of results (`ReviewQueue.tsx`) speak to the same route, and one of them
 * keeping a copy would be a second home for every sentence below.
 *
 * <p><b>A refusal is drawn WORD FOR WORD as it came back, and never looked up.</b>
 * `VerificationWriteApi` refuses with a Serbian sentence rather than with a code: its
 * `no(HttpStatus, String)` puts the constant into the body, and those constants are „O
 * stavci je već odlučeno.", „Stavku trenutno drži drugi moderator.", „Odluka o ovom redu
 * još nije uvedena." and the rest beside them. There is nothing to map, so nothing is mapped; the
 * reason is the answer (`admin/verificationWrites.ts` says the whole of why, and why
 * `pages/account/ServerSaid.tsx` is neither reused nor touched for it).
 *
 * <p><b>The other three shapes have no words of their own on the wire, so they take the
 * portal's.</b> Those sentences are not copied here: `server.rejected` and `server.nothing` are
 * the same two keys every other screen that speaks to the server draws, and which of
 * `server.wrong` and `server.malformed` a bare number gets is chosen where every other screen
 * has it chosen, `whatABareNumberSays` (`pages/account/serverWords.ts`), so the dictionary stays
 * the one home for the words and that function the one home for the choice. `server.wrong` is
 * what carries 401 and 404 - a moderator who is not signed in any more, and one whose local table
 * of rights says he may decide this queue while the route says the address is not there (ADL A8:
 * „neprijavljen dobija 401, a prijavljen kome pravo nedostaje dobija 404", never 403). And
 * `server.malformed` is a 400 that named no reason: every explicit 400 `VerificationWriteApi`
 * answers carries a sentence (`THE_FORM_IS_NOT_COMPLETE`, `A_REFUSAL_NEEDS_A_REASON`,
 * `AN_AMENDMENT_GOES_WITH_AN_APPROVED_RUN` and, since R3 of the results flows, the ones about the
 * race an answer names), so a bare one came from Spring before the route ran, and what it could
 * not read is what the portal sent.
 *
 * <p>`role="alert"` rather than the `role="status"` of `Refused` beside it on the queue of
 * cards (`PendingQueue.tsx`), and the difference is the difference between the two: that line
 * explains a button before it is pressed and changes while a name is typed, this one answers
 * a press that has already happened. An answer nobody is told about is a moderator watching a card stay where it
 * was with no idea why (WCAG 2.2 SC 4.1.3).
 *
 * <p><b>THE ANSWER TO A PRESS THE SILENCE SWALLOWED IS BROUGHT INTO SIGHT</b> (`swallowed`, MY reading, from the review of
 * PR 1116): the sentence may stand far above or below the button that was pressed, and a press that changes nothing on the
 * screen looks like one that did nothing. `nearest`, so a reader who already sees it is not moved; nothing is animated
 * (`scroll-behavior` is not set where these screens are), and the focus stays on the button. The callers also draw the
 * line under the number of the silence as its `key`, so a sentence that already stood there is put on the page anew once
 * per silence and a screen reader says it again (WCAG 2.2 SC 4.1.3), not at every press of it.
 */
export function WhatTheServerSaid({
  answer,
  swallowed,
  quiet = false,
}: {
  answer: Exclude<Answer, { got: 'done' }>
  swallowed?: Swallowed
  /** True where the reader has already heard this sentence elsewhere on the screen, so it stands without being read
   *  out a second time. */
  quiet?: boolean
}) {
  const { t } = useI18n()
  const line = useRef<HTMLParagraphElement>(null)

  useLayoutEffect(() => {
    if (swallowed !== undefined) {
      line.current?.scrollIntoView?.({ block: 'nearest' })
    }
  }, [swallowed])

  /* THE SITE IS LOCKED: the proxy in front of the portal answered, not the route (owner, 22.10.2026).
     Said as everywhere else on the portal, with the way to a new tab beside it, and not as the bare
     number or as „nothing came back" - which is what this switch would otherwise have made of an
     answer it has no branch for. */
  if (answer.got === 'locked') {
    return <TheSiteIsLocked />
  }

  /* THE SESSION ENDED UNDER THE DECISION (owner, 06.12.2026): a moderator signed out in the meantime
     is told so, with the way to the sign-in page in a new tab. */
  if (isTheSessionEnded(answer)) {
    return <SignedOutWhileSaving answer={answer} />
  }

  const said = (): string => {
    if (answer.got === 'refused') {
      return answer.reason
    }

    if (answer.got === 'rejected') {
      return t('server.rejected')
    }

    if (answer.got === 'wrong') {
      return t(whatABareNumberSays(answer.status), { status: answer.status })
    }

    return t('server.nothing')
  }

  return (
    <p ref={line} className="field__error" role={quiet ? undefined : 'alert'}>
      {said()}
    </p>
  )
}
