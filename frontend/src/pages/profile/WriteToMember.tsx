import { useEffect, useRef, useState } from 'react'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionButton } from '../../components/ActionButton'
import type { Competitor } from '../../data/types'
import { AskedLabel } from '../../forms/AskedLabel'
import { limitOf } from '../../forms/records'
import type { FormDef } from '../../forms/types'
import { useI18n } from '../../i18n/useI18n'
import { isActiveMember } from '../../roles/activeMemberOrAdministration'
import { useSession } from '../../session/useSession'
import { askTheServer, type Answer } from '../account/askTheServer'
import { WHEN_WRITING_TO_A_MEMBER } from '../account/refusals'
import { ServerSaid } from '../account/ServerSaid'
import './WriteToMember.css'

/**
 * A NOTE TO ONE MEMBER, WRITTEN FROM HIS PROFILE, into the portal's own inbox and never to his email (owner,
 * 11.08.2026: „To ne stiže na mail nego njemu u portalski inbox").
 *
 * **Here since 28.11.2026, and not beside his name on the page of an event.** The owner chose that day that
 * a circle of somebody going to a race leads to his profile, and recorded with it that the envelope beside
 * the name „otpada, piše se sa profila" (PDL P6, „Najavljeni su kružići u redu trke"). Until that day the
 * envelope on the event page was the one way in the portal to write to another member (measured: it was the
 * only caller of `POST /api/inbox` in `frontend/src`), so the same form moved here rather than went, with its
 * guards: the box takes the focus when it opens, an empty box is told off rather than switched off, a second
 * press while the first is out is not sent, the confirmation is drawn only after 201, and a refusal leaves
 * every word in the box.
 *
 * **Who is offered it: a member whose fee is standing, on the profile of somebody else.** The writer is read
 * off the session by the server (`InboxWriteApi.nameTheLeagueKnowsHimBy`), which answers anybody else; the
 * screen offers it to whoever the event page offered the envelope to, a member with a number of his own, and
 * since 03.10.2026 one in good standing.
 */
export function WriteToMember({ competitor }: { competitor: Competitor }) {
  const { t } = useI18n()
  const { memberNumber, signedIn } = useSession()
  const [open, setOpen] = useState(false)

  if (!isActiveMember(signedIn) || memberNumber === null || memberNumber === competitor.memberNumber) {
    return null
  }

  const name = `${competitor.firstName} ${competitor.lastName}`

  return (
    <>
      <ActionButton
        symbol={SYMBOL.envelope}
        word={t('profile.write')}
        name={t('event.writeTo', { name })}
        className="entity-open profile__act profile__act--icon"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      />
      {open && (
        /* Keyed by whom it is to, so the note to one member is never the next profile's confirmation: the
           profile is one component across every member's address. */
        <WriteTo key={competitor.memberNumber} them={competitor} onDone={() => setOpen(false)} />
      )}
    </>
  )
}

/**
 * How long a note may be. Its own definition, because there is no form for it: one box and one button is
 * not a form, and a number typed into the markup is a number nothing holds.
 */
const WRITE_TO: FormDef = {
  id: 'poruka-clanu',
  titleKey: 'event.writeTo',
  submitKey: 'event.writeSend',
  fields: [
    {
      name: 'words',
      type: 'textarea',
      labelKey: 'event.writeTo',
      required: true,
      maxLength: 600,
    },
  ],
}

function WriteTo({ them, onDone }: { them: Competitor; onDone: () => void }) {
  const { t } = useI18n()
  const [words, setWords] = useState('')
  /** Nothing to send: worked out once, since the button, the reason beside it and the refusal on submit all
   *  have to agree about it. Written means written, spaces taken off (`forms/validate.ts`). */
  const empty = words.trim() === ''
  const [sent, setSent] = useState(false)
  const [sending, setSending] = useState(false)
  const [refusal, setRefusal] = useState<Exclude<Answer, { got: 'done' }> | null>(null)
  /** A second press while the first is out would write the same note twice, and a message cannot be taken
   *  back (PDL, 06.09.2026: „brisanje poruke iz tudjeg sanduceta je brisanje istorije"). A ref, because a ref
   *  is read and written in the same tick. */
  const outstanding = useRef(false)
  const said = useRef<HTMLParagraphElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const name = `${them.firstName} ${them.lastName}`

  useEffect(() => {
    /* The box takes the focus when it opens, because it is what the envelope opened. */
    box.current?.focus()
  }, [])

  useEffect(() => {
    /* The confirmation takes the focus the submit button was holding: it is what the button was replaced
       by, and without it a keyboard reader is put back at the top of the document. */
    if (sent) {
      said.current?.focus()
    }
  }, [sent])

  /**
   * Sends the note: three fields, and the server owns the rest (`InboxWriteApi.Written`: the sender, the
   * moment and whether it is read are never the caller's to choose).
   */
  async function submit(): Promise<void> {
    outstanding.current = true
    setSending(true)
    setRefusal(null)

    const answer = await askTheServer('/api/inbox', {
      to: them.memberNumber,
      subject: t('event.writeSubject'),
      body: words,
    })

    outstanding.current = false
    setSending(false)

    if (answer.got === 'done') {
      setSent(true)

      return
    }

    setRefusal(answer)
  }

  if (sent) {
    return (
      <p className="write-to__sent" role="status" tabIndex={-1} ref={said}>
        {t('event.written', { name })}{' '}
        <button type="button" className="write-to__done" onClick={onDone}>
          {t('form.close')}
        </button>
      </p>
    )
  }

  return (
    <form
      className="write-to"
      /* The portal answers for its own rules, in its own words (`forms/FormRenderer.tsx`). */
      noValidate
      onSubmit={(pressed) => {
        pressed.preventDefault()

        /* Told off and not switched off: a control that is reachable can be pressed, so the refusal lives
           here too. And a second press while the first is out is refused the same silent way. */
        if (empty || outstanding.current) {
          return
        }

        void submit()
      }}
    >
      <div className="field">
        <AskedLabel className="field__label" id="write-to-member">
          {t('event.writeTo', { name })}
        </AskedLabel>
        <textarea
          id="write-to-member"
          className="field__control"
          ref={box}
          aria-required="true"
          maxLength={limitOf(WRITE_TO, 'words')}
          value={words}
          onChange={(typed) => setWords(typed.target.value)}
        />
      </div>

      <p className="member__actions">
        {/* Not switched off, told off: `disabled` takes the control out of the tab order, and a reader moving
            by keyboard would never reach the reason (the shape of RateEvent.tsx, PendingQueue.tsx, Pager.tsx). */}
        <button
          type="submit"
          className="button button--primary"
          aria-disabled={empty}
          aria-describedby={empty ? 'write-to-waits' : undefined}
        >
          {t('event.writeSend')}
        </button>
        <button type="button" className="button button--secondary" onClick={onDone}>
          {t('form.close')}
        </button>
      </p>

      {empty && (
        <p id="write-to-waits" className="rate__hint" role="status">
          {t('event.writeNeedsWords')}
        </p>
      )}

      {sending && <p role="status">{t('event.commentSending')}</p>}

      {refusal !== null && <ServerSaid answer={refusal} refusals={WHEN_WRITING_TO_A_MEMBER} />}
    </form>
  )
}
