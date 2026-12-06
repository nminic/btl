import { useId } from 'react'
import { useI18n } from '../../i18n/useI18n'
import type { Answer } from './askTheServer'
import { wordsFor } from './serverWords'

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
export function SignedOutWhileSaving({ answer }: { answer: Exclude<Answer, { got: 'done' }> }) {
  const { locale, t } = useI18n()
  const sentence = useId()

  return (
    <>
      <p id={sentence} className="field__error" role="alert">
        {wordsFor(answer, {}, t)}
      </p>
      <p>
        <a
          className="button button--secondary"
          href={`/${locale}/prijava`}
          target="_blank"
          rel="noopener"
          aria-describedby={sentence}
        >
          {t('server.signedOutOpen')}
        </a>
      </p>
    </>
  )
}
