import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { SYMBOL } from '../app/actionSymbol'
import { CommentIcon, LinkIcon, PictureIcon } from '../app/icons'
import { ActionButton } from '../components/ActionButton'
import { useI18n } from '../i18n/useI18n'
import { RequiredMark } from './AskedLabel'
import type { FieldDef, FieldError } from './types'
import { REQUIRED_KEY } from './validate'
import './ProofFields.css'

type Proof = 'link' | 'photo' | 'comment'

const THREE: readonly Proof[] = ['link', 'photo', 'comment']

/** One field of the proof as the form asks it right now, and what stands in it. */
export type ProofField = { field: FieldDef; value: string | boolean }

/**
 * THE PROOF OF A RESULT AS ONE CHOICE (owner, 30.12.2026, over the draft of the easier entry): three buttons, and only the
 * field that was chosen opens. More than one may be open, and the cross beside a field closes it and empties it.
 *
 * <p><b>What counts as proof is not decided here.</b> A link, or a picture with a comment, or a comment alone (owner, 03.08,
 * 22.08, 03.10 and 09.10.2026) is written in the definition of the form (`optionalWhenFilled`, `requiredWhenFilled`) and
 * asked by `validate.ts` as before. What is said here is only where each refusal stands: that nothing was given is said
 * once, on the first field that is open or under the buttons where none is.
 */
export function ProofFields({
  fields,
  errors,
  missingKey = 'form.proof.missing',
  draw,
  onWrite,
}: {
  fields: readonly ProofField[]
  errors: Record<string, FieldError>
  /** What is said where nothing was given, on a form that says it in its own words. */
  missingKey?: string
  /** Draws one field the way the form draws every other. */
  draw: (field: FieldDef, value: string | boolean, error: FieldError | undefined, saidBy: string | undefined) => ReactNode
  /** What is written into the ones named, and what was said about them goes with it. */
  onWrite: (written: Record<string, string>) => void
}) {
  const { t } = useI18n()
  const written = (name: Proof) => fields.filter((one) => one.field.name === name).map((one) => String(one.value)).join('')
  /* What arrives filled in arrives open. Asked once and not of the value as it stands, or a link would close under the reader
     who empties it to write another. */
  const [opened, setOpened] = useState<readonly Proof[]>(() => THREE.filter((name) => written(name) !== ''))
  const buttons = useRef<Partial<Record<Proof, HTMLButtonElement | null>>>({})
  /** Where the cursor goes once what was just pressed is drawn. */
  const owed = useRef<Proof | null>(null)
  const picture = written('photo')
  const hadPicture = useRef(picture)

  const missing = errors.link?.key === REQUIRED_KEY
  const isOpen = (name: Proof): boolean =>
    opened.includes(name) || (name === 'comment' && isOpen('photo'))
  const goTo = (name: Proof) => document.getElementById(`field-${name}`)?.focus()

  useLayoutEffect(() => {
    if (owed.current !== null) {
      goTo(owed.current)

      /* A picture is chosen in one press and not in two: the button that opens the field opens the choice as well. */
      if (owed.current === 'photo') {
        document.getElementById('field-photo')?.click()
      }

      owed.current = null
    }

    if (picture !== '' && hadPicture.current === '') {
      goTo('comment')
    }

    hadPicture.current = picture
  })

  /** The comment is owed for as long as a picture is open, so it closes with the picture and not before it. */
  const staysOpen = (name: Proof) => name === 'comment' && isOpen('photo')

  function press(name: Proof) {
    if (!isOpen(name)) {
      owed.current = name
      setOpened([...opened, name])

      /* That nothing was given is answered by opening one of them. What is wrong with a link stays said until it is put
         right: a picture beside it does not put it right. */
      if (missing) {
        onWrite({ link: written('link') })
      }
    } else if (written(name) !== '' || staysOpen(name)) {
      goTo(name)
    } else {
      close(name)
    }
  }

  /** A comment a picture opened stays when the picture goes, where something is written in it. */
  function close(name: Proof) {
    setOpened(THREE.filter((one) => one !== name && (opened.includes(one) || (one === 'comment' && written(one) !== ''))))
  }

  function drop(name: Proof) {
    /* A picture takes with it what was said about the comment, which only the picture asked for. */
    onWrite(name === 'photo' ? { photo: '', comment: written('comment') } : { [name]: '' })

    if (staysOpen(name)) {
      goTo(name)
    } else {
      close(name)
      buttons.current[name]?.focus()
    }
  }

  const KINDS = [
    { name: 'link', word: t('form.proof.link'), drop: t('form.proof.dropLink'), Icon: LinkIcon },
    { name: 'photo', word: t('form.proof.photo'), drop: t('form.proof.dropPhoto'), Icon: PictureIcon },
    { name: 'comment', word: t('form.proof.comment'), drop: t('form.proof.dropComment'), Icon: CommentIcon },
  ] as const
  const given = fields.some((one) => String(one.value).trim() !== '')
  const open = KINDS.filter((one) => isOpen(one.name))
  const underTheButtons = missing && open.length === 0

  return (
    <div className={underTheButtons ? 'proof proof--missing' : 'proof'} role="group" aria-labelledby="proof-name" aria-describedby="proof-rule">
      <span className="field__head">
        <span className="field__label" id="proof-name">
          {t('form.proof.name')}
        </span>
        <RequiredMark />
      </span>
      <p className="proof__rule" id="proof-rule">
        {t('form.proof.oneIsEnough')}
      </p>

      <div className="proof__choices">
        {KINDS.map(({ name, word, Icon }) => (
          <button
            key={name}
            ref={(node) => {
              buttons.current[name] = node
            }}
            type="button"
            className="proof__choice"
            aria-expanded={isOpen(name)}
            aria-controls={isOpen(name) ? `proof-${name}` : undefined}
            aria-describedby={underTheButtons ? 'proof-missing' : undefined}
            onClick={() => press(name)}
          >
            <Icon className="proof__icon" />
            {word}
          </button>
        ))}
      </div>

      {underTheButtons && (
        <p className="field__error" id="proof-missing">
          {t(missingKey)}
        </p>
      )}

      {open.flatMap(({ name, drop: word }, at) =>
        fields
          .filter((one) => one.field.name === name)
          .map(({ field, value }) => {
            /* While nothing is given, the link and the comment are each the answer that is owed; once something is, only what
               the form still asks for is marked. The picture is never asked for by itself. */
            const asked = given ? field.required === true : name !== 'photo'
            const error = missing && at === 0 ? { key: missingKey } : errors[name]

            return (
              <div className="proof__one" id={`proof-${name}`} key={name}>
                {draw({ ...field, required: asked, noOptionalWord: !asked }, value, error, name === 'comment' ? 'proof-note' : undefined)}
                <ActionButton
                  symbol={SYMBOL.cross}
                  word={word}
                  className="button button--secondary proof__drop"
                  onClick={() => drop(name)}
                />
                {name === 'comment' && (
                  <p className="proof__note" id="proof-note">
                    {t('form.proof.commentNote')}
                  </p>
                )}
              </div>
            )
          }),
      )}
    </div>
  )
}
