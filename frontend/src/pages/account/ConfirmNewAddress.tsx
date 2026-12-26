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
 * <p>The shape is `ConfirmAddress.tsx`'s, and its reasons are written there: nothing is typed, so nothing is
 * pressed, and the link is spent once under `StrictMode`. It is a screen of its own because the link is another
 * one, kept in another table and opened by another route (`EmailChangeApi`), and because the address it names may
 * have been taken by somebody while it waited, which the other link cannot meet.
 */
export function ConfirmNewAddress() {
  const { locale, t } = useI18n()
  const [params] = useFilterParams()
  const token = params.get('token') ?? ''
  const [answer, setAnswer] = useState<Answer | null>(null)
  const spent = useRef(false)

  useEffect(() => {
    if (token === '' || spent.current) {
      return
    }

    spent.current = true

    void askTheServer('/api/email-change', { token }).then(setAnswer)
  }, [token])

  if (token === '') {
    return (
      <div className="member">
        <h1>{t('confirmNewAddress.title')}</h1>
        <p className="member__note">{t('confirmNewAddress.noToken')}</p>
      </div>
    )
  }

  if (answer !== null && answer.got !== 'done') {
    return (
      <div className="member">
        <h1>{t('confirmNewAddress.title')}</h1>
        <ServerSaid answer={answer} refusals={WHEN_MOVING_TO_A_NEW_ADDRESS} />
      </div>
    )
  }

  return (
    <div className="member">
      <h1>{t('confirmNewAddress.title')}</h1>
      <p className="member__note" role="status">
        {answer === null ? t('confirmNewAddress.working') : t('confirmNewAddress.done')}
      </p>
      {answer !== null && (
        <p>
          <Link to={`/${locale}/prijava`}>{t('server.signIn')}</Link>
        </p>
      )}
    </div>
  )
}
