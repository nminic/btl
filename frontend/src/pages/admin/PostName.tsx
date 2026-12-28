import { useEffect, useId, useRef, useState } from 'react'
import { Prompt } from '../../components/Prompt'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { LONGEST_NAME, theNameOf, WHEN_NAMING_A_POST, type VisitPost } from './visitsRead'

/**
 * THE NAME OF A POST, written by the administrator (the contract of 27.12.2026: the link of a post carries its date and no
 * name, so the name is somebody's word). Left empty, the name is taken away and the date stands.
 *
 * <p>Too long is said here and by the route as well: the two count characters and not what a computer keeps them in, so a
 * name both sides take is one name.
 */
export function PostName({ post, onSaved, onClose }: { post: VisitPost; onSaved: (words: string) => void; onClose: () => void }) {
  const { t } = useI18n()
  const [name, setName] = useState(post.name ?? '')
  const [working, setWorking] = useState(false)
  const [refused, setRefused] = useState<Exclude<Answer, { got: 'done' }> | null>(null)
  const box = useRef<HTMLInputElement>(null)
  const id = useId()
  const asked = name.trim()
  const tooLong = [...asked].length > LONGEST_NAME

  /* After the sheet, which puts the focus on its question: there is one box in it and nothing to read first. */
  useEffect(() => {
    box.current?.focus()
  }, [])

  async function save(): Promise<void> {
    setRefused(null)

    if (tooLong) {
      box.current?.focus()

      return
    }

    setWorking(true)

    const answer = await askTheServer(theNameOf(post.post), { name: asked }, 'PUT')

    setWorking(false)

    if (answer.got === 'done') {
      onSaved(t(asked === '' ? 'visits.posts.removed' : 'visits.posts.saved'))
    } else {
      setRefused(answer)
    }
  }

  return (
    <Prompt
      title={t('visits.posts.window')}
      choices={[{ label: t('visits.posts.save'), onChoose: () => void save() }]}
      decline={t('visits.posts.cancel')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <form
        className="field"
        onSubmit={(event) => {
          event.preventDefault()

          if (!working) {
            void save()
          }
        }}
      >
        <label className="field__label" htmlFor={id}>
          {t('visits.posts.name')}
        </label>
        <input
          ref={box}
          id={id}
          className="field__control"
          type="text"
          autoComplete="off"
          value={name}
          aria-invalid={tooLong}
          aria-describedby={`${id}-hint`}
          onChange={(event) => setName(event.target.value)}
        />
        <p id={`${id}-hint`} className={tooLong ? 'field__error' : 'member__note'}>
          {tooLong && `${t('visits.posts.refused.tooLong')} `}
          {t('visits.posts.hint', { number: LONGEST_NAME })}
        </p>
      </form>
      {refused !== null && <ServerSaid answer={refused} refusals={WHEN_NAMING_A_POST} numbers={{ 404: 'visits.posts.refused.gone' }} />}
    </Prompt>
  )
}
