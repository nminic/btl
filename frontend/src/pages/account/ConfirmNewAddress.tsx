import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useFilterParams } from '../../app/useFilterParams'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from './askTheServer'
import { WHEN_MOVING_TO_A_NEW_ADDRESS } from './refusals'
import { ServerSaid } from './ServerSaid'
import '../member/Member.css'

/**
 * WHERE THE LINK SENT TO A NEW ADDRESS IS SPENT, and the address of the account moves (owner, 24.09.2026, PDL P28b:
 * „adresu elektronske pošte član menja sam, ali mora da potvrdi novu").
 *
 * <p><b>Nothing is sent until the button is pressed</b>, unlike `ConfirmAddress.tsx` (finding S1 of the security
 * review of PR 1015, the owner told on 26.12.2026 that the button would stand): a mail scanner that opens links in a
 * real browser would otherwise move the account to whoever reads that mailbox, with nobody having agreed. It is a
 * screen of its own because the link is another one, kept in another table and opened by another route
 * (`EmailChangeApi`), and because the address it names may have been taken by somebody while it waited, which the
 * other link cannot meet.
 *
 * <p><b>The button goes only when pressing it again could not help</b> (finding N3 of the review of PR 1022): the link
 * is spent or has run out, or the address is taken. After anything else (no network, a server that is not there, too
 * many tries) the link still stands, so the button stays for another press.
 */
export function ConfirmNewAddress() {
  const { locale, t } = useI18n()
  const [params] = useFilterParams()
  const token = params.get('token') ?? ''
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [asking, setAsking] = useState(false)
  const said = useRef<HTMLParagraphElement>(null)
  const wrong = useRef<HTMLDivElement>(null)
  const done = answer !== null && answer.got === 'done'
  const over =
    answer !== null &&
    answer.got === 'refused' &&
    (answer.reason === 'theLinkIsNotValid' || answer.reason === 'theAddressIsTaken')

  /* The button goes with the answer, so the focus is put on what took its place (WCAG 2.2 SC 2.4.3). */
  useEffect(() => {
    if (done || over) {
      ;(done ? said.current : wrong.current)?.focus()
    }
  }, [done, over])

  async function confirm(): Promise<void> {
    setAsking(true)
    /* The sentence of the last try goes, so that the same one said again is announced again. */
    setAnswer(null)
    setAnswer(await askTheServer('/api/email-change', { token }))
    setAsking(false)
  }

  if (token === '') {
    return (
      <div className="member">
        <h1>{t('confirmNewAddress.title')}</h1>
        <p className="member__note">{t('confirmNewAddress.noToken')}</p>
      </div>
    )
  }

  if (over && answer !== null && answer.got === 'refused') {
    return (
      <div className="member">
        <h1>{t('confirmNewAddress.title')}</h1>
        <div ref={wrong} tabIndex={-1}>
          <ServerSaid answer={answer} refusals={WHEN_MOVING_TO_A_NEW_ADDRESS} />
        </div>
      </div>
    )
  }

  return (
    <div className="member">
      <h1>{t('confirmNewAddress.title')}</h1>
      <p className="member__note" ref={said} tabIndex={-1} role="status">
        {done ? t('confirmNewAddress.done') : asking ? t('confirmNewAddress.working') : t('confirmNewAddress.ask')}
      </p>
      {!done && (
        <p className="member__actions">
          <button
            type="button"
            className="button button--primary"
            aria-disabled={asking}
            onClick={() => {
              if (!asking) {
                void confirm()
              }
            }}
          >
            {t('confirmNewAddress.submit')}
          </button>
        </p>
      )}
      {answer !== null && answer.got !== 'done' && (
        <ServerSaid answer={answer} refusals={WHEN_MOVING_TO_A_NEW_ADDRESS} />
      )}
      {done && (
        <p>
          <Link to={`/${locale}/prijava`}>{t('server.signIn')}</Link>
        </p>
      )}
    </div>
  )
}
