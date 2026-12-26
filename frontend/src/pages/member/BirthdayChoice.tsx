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
 * <p><b>NOTHING IS SENT UNTIL „SAČUVAJ" IS PRESSED</b> (owner, 26.12.2026, asked whether the choice should
 * only take effect after a button: „Dodaj „Sačuvaj”"). An arrow key on a radio group marks as it moves, so
 * a keyboard reader going from „Ništa" published the whole date on the way. Marking sends nothing; the
 * button sends what is marked. After a refusal the unsaved mark stays where he put it, and the sentence
 * stands under the button until he marks something else or presses again.
 *
 * <p><b>Everything else about the order is `ProfileVisibility.tsx`'s</b>, which writes out why: the request
 * goes first, and what the row holds is what the ANSWER says. The group is `disabled` while the request is
 * out, and the confirmation takes the focus (WCAG 2.2 SC 4.1.3). The button is told off with
 * `aria-disabled` and not switched off, so it keeps the focus of the one who pressed it
 * (`ChangeAddress.tsx`), and a second press while one is out is turned away by a ref, which a second click
 * of the same tick can see (`Membership.tsx`, leaving the team).
 * What the overlay is given is the choice alone. The date is never worked out here: the list is asked
 * for again, and what the profile draws is what the server answers for the new choice (`birthday`).
 */
export function BirthdayChoice({ me }: { me: Competitor }) {
  const { t } = useI18n()
  const { editRecord } = useSession()
  const [saving, setSaving] = useState(false)
  const outstanding = useRef(false)
  /* What he has marked and the row does not yet hold; null while he has marked nothing. */
  const [marked, setMarked] = useState<BirthdayShown | null>(null)
  const chosen = marked ?? me.birthdayShown
  const [answer, setAnswer] = useState<Answer | null>(null)
  const said = useRef<HTMLParagraphElement>(null)

  const saved = answer !== null && answer.got === 'done'
  const refusal = answer !== null && answer.got !== 'done' ? answer : null

  useEffect(() => {
    if (saved) {
      said.current?.focus()
    }
  }, [saved])

  async function save(): Promise<void> {
    outstanding.current = true
    setSaving(true)
    setAnswer(null)

    const answered = await askTheServer(THE_ACCOUNT_GOES_TO, { birthdayShown: chosen }, 'PUT')

    outstanding.current = false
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
    setMarked(null)
    setAnswer(answered)
  }

  return (
    <form
      className="member__in-panel"
      onSubmit={(event) => {
        event.preventDefault()

        if (!outstanding.current) {
          void save()
        }
      }}
    >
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
              checked={chosen === one}
              disabled={saving}
              onChange={() => {
                /* What was said about the last press goes with the mark it was about. */
                setAnswer(null)
                setMarked(one)
              }}
            />
            <label className="field__label" htmlFor={`birthday-shown-${one}`}>
              {t(`settings.birthdayShown.${one}`)}
            </label>
          </div>
        ))}
      </fieldset>

      <p className="member__actions">
        <button type="submit" className="button button--primary" aria-disabled={saving}>
          {t('account.save')}
        </button>
      </p>

      {saved && (
        <p className="member__note" ref={said} tabIndex={-1} role="status">
          {t('account.saved')}
        </p>
      )}

      {refusal !== null && <ServerSaid answer={refusal} refusals={WHEN_CHANGING_MY_DATA} />}
    </form>
  )
}

/** In the order the owner says them: „ceo datum rođenja, samo godinu ili ništa". */
const WIDEST_FIRST = [...BIRTHDAY_SHOWN].reverse()
