import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { plainly } from '../../data/places'
import { useI18n } from '../../i18n/useI18n'
import type { References, Target } from '../references'
import '../Prompt.css'

/** What is found by a number, from its first digit on, or by the words of the title and of the section it is in: „clanarina”
 *  finds „Članarina”. */
function found(targets: readonly Target[], typed: string): Target[] {
  const asked = plainly(typed).trim()

  return /^\d+$/.test(asked)
    ? targets.filter(({ number }) => String(number).startsWith(asked))
    : targets.filter(({ title, within }) => plainly(`${title} ${within}`).includes(asked))
}

/**
 * „POZOVI SE NA ČLAN” (the plan of 25.12.2026): the article is chosen and its number is never typed, so the text follows it
 * wherever it goes. The sheet of the box for a link (`LinkDialog.tsx`), with its guards and for its reasons: Escape closes it
 * and is stopped there, Tab does not leave it, and a press outside does nothing.
 *
 * Found by typing, because the rulebook has sixty-eight articles: Enter takes the only one that is left, and where there are
 * more it goes to the first of them, from where the arrows go up and down.
 */
export function ReferenceDialog({
  references,
  chosen,
  full,
  onChoose,
  onClose,
}: {
  references: References
  /** The box the reference being changed is to. */
  chosen: string | undefined
  /** Why the chosen one was not put in the text, or nothing. */
  full: string | null
  onChoose: (key: string) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const id = useId()
  const [typed, setTyped] = useState('')
  const [kind, setKind] = useState(references.kind)
  const list = useRef<HTMLUListElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const targets = found(
    references.targets.filter((one) => one.kind === kind),
    typed,
  )
  /* On a page of sections there is nothing else to choose from. */
  const other = references.kind === 'article'

  const onSearchKey = (pressed: KeyboardEvent) => {
    if (pressed.key !== 'Enter' && pressed.key !== 'ArrowDown') {
      return
    }

    pressed.preventDefault()

    const [only, another] = targets

    if (pressed.key === 'Enter' && only !== undefined && another === undefined) {
      onChoose(only.key)
    } else {
      list.current?.querySelector('button')?.focus()
    }
  }

  const onListKey = (pressed: KeyboardEvent<HTMLUListElement>) => {
    const by = pressed.key === 'ArrowDown' ? 1 : pressed.key === 'ArrowUp' ? -1 : 0

    if (by !== 0) {
      const all = [...pressed.currentTarget.querySelectorAll('button')]
      const at = all.findIndex((one) => one === document.activeElement) + by

      pressed.preventDefault()
      ;(at < 0 ? search.current : all[at])?.focus()
    }
  }

  const onSheetKey = (pressed: KeyboardEvent<HTMLDivElement>) => {
    if (pressed.key === 'Escape') {
      pressed.preventDefault()
      pressed.stopPropagation()
      onClose()
      return
    }

    const ring = Array.from(pressed.currentTarget.querySelectorAll<HTMLElement>('input, button'))
    const [edge, wrapTo] = pressed.shiftKey ? [ring.at(0), ring.at(-1)] : [ring.at(-1), ring.at(0)]

    if (pressed.key === 'Tab' && document.activeElement === edge) {
      pressed.preventDefault()
      wrapTo?.focus()
    }
  }

  return (
    <div className="prompt">
      <div className="prompt__sheet" role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} onKeyDown={onSheetKey}>
        <h2 className="prompt__title" id={`${id}-title`}>
          {t(kind === 'article' ? 'editor.refer' : 'editor.referToSection')}
        </h2>

        <div className="prompt__body md-editor__fields">
          <div className="field">
            <label className="field__label" htmlFor={`${id}-search`}>
              {t('editor.referSearch')}
            </label>
            <input
              id={`${id}-search`}
              ref={search}
              className="field__control"
              type="text"
              autoComplete="off"
              autoFocus
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={onSearchKey}
            />
          </div>

          <ul ref={list} className="md-editor__targets" onKeyDown={onListKey}>
            {targets.map(({ key, number, title, within }) => (
              <li key={key}>
                <button type="button" className="md-editor__target" aria-current={key === chosen ? true : undefined} onClick={() => onChoose(key)}>
                  <span>
                    <strong>{number}.</strong> {title === '' ? t('pageEditor.noHeading') : title}
                  </span>{' '}
                  {within !== '' && <span className="md-editor__within">{within}</span>}
                </button>
              </li>
            ))}
          </ul>
          <p role="status" className="md-editor__none">
            {targets.length === 0 && t('editor.referNone')}
          </p>
          {/* On the sheet from the start and empty until there is something to say, so it is heard when there is. */}
          <p role="alert" className="field__error md-editor__full">
            {full}
          </p>

          {other && (
            <button
              type="button"
              className="md-editor__other"
              onClick={() => {
                setKind(kind === 'article' ? 'section' : 'article')
                search.current?.focus()
              }}
            >
              {t(kind === 'article' ? 'editor.referSectionInstead' : 'editor.referArticleInstead')}
            </button>
          )}
        </div>

        <div className="prompt__answers">
          <button type="button" className="button button--secondary" onClick={onClose}>
            {t('editor.cancel')}
          </button>
        </div>
      </div>
    </div>
  )
}
