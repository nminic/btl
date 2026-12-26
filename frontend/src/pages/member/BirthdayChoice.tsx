import { useEffect, useRef, useState } from 'react'
import { clearResourceCache } from '../../data/client'
import { BIRTHDAY_SHOWN, type BirthdayShown, type Competitor } from '../../data/types'
import { useI18n } from '../../i18n/useI18n'
import { recordKey } from '../../session/context'
import { useSession } from '../../session/useSession'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { MEMBERS } from '../admin/entityForms'
import { THE_ACCOUNT_GOES_TO, WHEN_CHANGING_MY_DATA, birthdayShownIn } from './myAccount'

/**
 * WHAT HIS PROFILE SHOWS OF HIS BIRTHDAY: the whole date, the year, or nothing.
 *
 * <p>Owner, 06.09.2026, confirmed 03.10.2026 and 25.12.2026: „Izbor privatnosti da li član želi da
 * prikaže ceo datum rođenja, samo godinu ili ništa služi za to šta će biti vidljivo na njegovom /
 * njenom profilu, i ni za šta više." One question with three answers, so a group of radios rather than
 * two switches, and „ništa" is what everybody has until he chooses (the published privacy policy,
 * section 3).
 *
 * <p><b>It stands in the panel „Privatnost", under the box that hides the whole profile</b>, because
 * the two answer one question, who sees what of me, and the wider one is read first. It has a request
 * and an answer of its own: pressing one does not lock the other, and „Sačuvano." stands under what
 * was saved.
 *
 * <p><b>Everything about the order is `ProfileVisibility.tsx`'s</b>, which writes out why: the request
 * goes first, the choice on the screen moves only by what the ANSWER says the row holds, the group is
 * `disabled` while the request is out, and the confirmation takes the focus the disabled radio lost.
 * What the overlay is given is the choice alone. The date is never worked out here: the list is asked
 * for again, and what the profile draws is what the server answers for the new choice (`birthday`).
 */
export function BirthdayChoice({ me }: { me: Competitor }) {
  const { t } = useI18n()
  const { editRecord } = useSession()
  const [saving, setSaving] = useState(false)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const said = useRef<HTMLParagraphElement>(null)

  const saved = answer !== null && answer.got === 'done'
  const refusal = answer !== null && answer.got !== 'done' ? answer : null

  useEffect(() => {
    if (saved) {
      said.current?.focus()
    }
  }, [saved])

  async function choose(wanted: BirthdayShown): Promise<void> {
    setSaving(true)
    setAnswer(null)

    const answered = await askTheServer(THE_ACCOUNT_GOES_TO, { birthdayShown: wanted }, 'PUT')

    setSaving(false)

    if (answered.got !== 'done') {
      setAnswer(answered)

      return
    }

    const confirmed = birthdayShownIn(answered.body)

    /* A 200 this screen cannot read: nothing moves and the reader is told, as on the box above. */
    if (confirmed === null) {
      setAnswer({ got: 'wrong', status: 200 })

      return
    }

    editRecord(recordKey(MEMBERS.id, me.memberNumber), { birthdayShown: confirmed })
    clearResourceCache('competitors')
    setAnswer(answered)
  }

  return (
    <>
      <fieldset className="field field--radio">
        <legend className="field__label">{t('settings.birthdayLegend')}</legend>
        {WIDEST_FIRST.map((one) => (
          <div key={one} className="field__confirm">
            <input
              className="field__control"
              type="radio"
              name="birthday-shown"
              id={`birthday-shown-${one}`}
              value={one}
              checked={me.birthdayShown === one}
              disabled={saving}
              onChange={() => {
                void choose(one)
              }}
            />
            <label className="field__label" htmlFor={`birthday-shown-${one}`}>
              {t(`settings.birthdayShown.${one}`)}
            </label>
          </div>
        ))}
      </fieldset>

      {saved && (
        <p className="member__note" ref={said} tabIndex={-1} role="status">
          {t('account.saved')}
        </p>
      )}

      {refusal !== null && <ServerSaid answer={refusal} refusals={WHEN_CHANGING_MY_DATA} />}
    </>
  )
}

/** In the order the owner says them: „ceo datum rođenja, samo godinu ili ništa". */
const WIDEST_FIRST = [...BIRTHDAY_SHOWN].reverse()
