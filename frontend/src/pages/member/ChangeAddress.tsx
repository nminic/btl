import { useEffect, useRef, useState } from 'react'
import { AskedLabel } from '../../forms/AskedLabel'
import { REQUIRED_KEY } from '../../forms/validate'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { WHEN_CHANGING_MY_ADDRESS } from './myAccount'

/**
 * A MEMBER ASKS TO MOVE THE ADDRESS HE SIGNS IN WITH (owner, 24.09.2026, PDL P28b: „adresu elektronske pošte član
 * menja sam, ali mora da potvrdi novu", and 10.10.2026: „promena pošte od strane člana traži trenutnu lozinku").
 *
 * <p>Nothing moves here. The link goes to the new address, and what happens until it is opened and after stands
 * BEFORE the button and is named by it, the order `ChangePassword.tsx` keeps for the same reason: he should know
 * which address he signs in with, and that his other devices will be signed out, while he can still decide.
 *
 * <p>The sentence that it went out says WHICH address it went to, because a mistyped one is seen there and nowhere
 * else, and a button beside it brings the empty form back.
 *
 * <p>Whether the address is one, is his already or is somebody's is the server's to say (`EmailChangeApi`), and each
 * has its own sentence. The form is `noValidate`, so that what is wrong is said by the portal and not by the
 * browser in a language of its own.
 */
export function ChangeAddress() {
  const { t } = useI18n()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [asking, setAsking] = useState(false)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [owed, setOwed] = useState<string[]>([])
  const said = useRef<HTMLParagraphElement>(null)

  const done = answer !== null && answer.got === 'done'

  /* Said out loud, because the form is replaced by a sentence (WCAG 2.2 SC 4.1.3, and the order of focus in 2.4.3). */
  useEffect(() => {
    if (done) {
      said.current?.focus()
    }
  }, [done])

  async function send(): Promise<void> {
    setAsking(true)

    const got = await askTheServer('/api/me/email', { email, password }, 'PUT')

    setAnswer(got)
    setAsking(false)

    /* The form can come back, and it comes back without the password: another request asks for it again. After a
       refusal everything stays as it was typed. */
    if (got.got === 'done') {
      setPassword('')
    }
  }

  if (answer !== null && answer.got === 'done') {
    return (
      <section className="member__panel" aria-labelledby="account-address">
        <h2 className="profile__section" id="account-address">
          {t('account.emailTitle')}
        </h2>
        <p className="member__note member__note--address" ref={said} tabIndex={-1} role="status">
          {t('account.emailSent', { email })}
        </p>
        <p className="member__actions">
          <button
            type="button"
            className="button button--secondary"
            onClick={() => {
              setEmail('')
              setAnswer(null)
            }}
          >
            {t('account.emailAnother')}
          </button>
        </p>
      </section>
    )
  }

  return (
    <section className="member__panel" aria-labelledby="account-address">
      <h2 className="profile__section" id="account-address">
        {t('account.emailTitle')}
      </h2>

      <form
        className="member__form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()

          if (asking) {
            return
          }

          const empty: string[] = []

          /* A box of this type gives back no spaces around what was typed, so all spaces is nothing. */
          if (email === '') empty.push('account-new-email')
          if (password === '') empty.push('account-email-password')

          const [first] = empty

          if (first !== undefined) {
            setOwed(empty)
            document.getElementById(first)?.focus()

            return
          }

          void send()
        }}
      >
        <div className="rankings__field">
          <AskedLabel id="account-new-email">{t('account.emailNew')}</AskedLabel>
          <input
            id="account-new-email"
            type="email"
            autoComplete="email"
            value={email}
            aria-required="true"
            aria-invalid={owed.includes('account-new-email')}
            aria-describedby={owed.includes('account-new-email') ? 'account-new-email-error' : undefined}
            onChange={(event) => {
              setAnswer(null)
              setOwed(owed.filter((id) => id !== 'account-new-email'))
              setEmail(event.target.value)
            }}
          />
          {owed.includes('account-new-email') && (
            <p className="field__error" id="account-new-email-error">
              {t(REQUIRED_KEY)}
            </p>
          )}
        </div>

        <div className="rankings__field">
          <AskedLabel id="account-email-password">{t('account.emailPassword')}</AskedLabel>
          <input
            id="account-email-password"
            type="password"
            autoComplete="current-password"
            value={password}
            aria-required="true"
            aria-invalid={owed.includes('account-email-password')}
            aria-describedby={
              owed.includes('account-email-password') ? 'account-email-password-error' : undefined
            }
            onChange={(event) => {
              setAnswer(null)
              setOwed(owed.filter((id) => id !== 'account-email-password'))
              setPassword(event.target.value)
            }}
          />
          {owed.includes('account-email-password') && (
            <p className="field__error" id="account-email-password-error">
              {t(REQUIRED_KEY)}
            </p>
          )}
        </div>

        <p className="member__note" id="account-email-warning">
          {t('account.emailUntilConfirmed')}
        </p>

        <p className="member__actions">
          <button
            type="submit"
            className="button button--primary"
            aria-disabled={asking}
            aria-describedby="account-email-warning"
          >
            {t('account.emailSubmit')}
          </button>
        </p>
      </form>

      {answer !== null && <ServerSaid answer={answer} refusals={WHEN_CHANGING_MY_ADDRESS} />}
    </section>
  )
}
