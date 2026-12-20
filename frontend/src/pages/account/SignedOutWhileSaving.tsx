import { useId } from 'react'
import { useI18n } from '../../i18n/useI18n'
import type { Answer } from './askTheServer'
import { wordsFor } from './serverWords'

/**
 * THE WAY TO SIGN IN AGAIN, as a link to a new tab and nothing else: the twin of `NewTabForTheAccess`.
 * Drawn by every screen that draws the lock's link in a place of its own (`EventRaces`), which
 * `theSessionIsSaid.test.ts` holds, because such a screen keeps this one there too.
 *
 * @param describedBy the id of the sentence this stands under, so the link is read with what it is for
 */
export function NewTabToSignIn({ describedBy }: { describedBy?: string }) {
  const { locale, t } = useI18n()

  return (
    <p>
      <a
        className="button button--secondary"
        href={`/${locale}/prijava`}
        target="_blank"
        rel="noopener"
        aria-describedby={describedBy}
      >
        {t('server.signedOutOpen')}
      </a>
    </p>
  )
}

/**
 * WHAT A SESSION THAT ENDED UNDER A WRITE IS DRAWN AS: the sentence as an alert, and the way to the
 * sign-in page in a NEW TAB under it (owner, 06.12.2026, `btl-produkt/PDL.md`, „Kad sesija istekne
 * usred upisa": the reader is told he was signed out in the meantime, nothing was saved, and what he
 * typed stays in the form).
 *
 * <p><b>A new tab and not the same one, and not a link that carries `cameFrom`.</b> The same tab
 * would unmount the form and lose what was typed, which is exactly what the decision says must not
 * happen; the sign-in made in the other tab is the session of this one too, since the cookie is
 * shared and the token is read afresh on every write (`askTheServer`). The shape is the one
 * `TheSiteIsLocked` has, for the same reason. `rel="noopener"` so the new tab has no handle on this one.
 *
 * <p>The sentence itself is asked of `wordsFor`, where every sentence an answer gets is chosen.
 *
 * @param answer the answer that is a bare 401, as `isTheSessionEnded` decided
 */
export function SignedOutWhileSaving({
  answer,
  announce = true,
}: {
  answer: Exclude<Answer, { got: 'done' }>
  /** False inside the bubble of `Toast`, which is a live region already (see `ServerSaid`). */
  announce?: boolean
}) {
  const { t } = useI18n()
  const sentence = useId()

  return (
    <>
      <p id={sentence} className="field__error" role={announce ? 'alert' : undefined}>
        {wordsFor(answer, {}, t)}
      </p>
      <NewTabToSignIn describedBy={sentence} />
    </>
  )
}
