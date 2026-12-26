import { useLayoutEffect, useRef } from 'react'
import { useI18n } from '../../i18n/useI18n'

/**
 * THE DEADLINE, over both options of the choice of category: once it has passed, or where the server has just
 * refused the press for it (`useMyCategory`), which holds the box. One sentence for both boxes, the member's
 * own and the administration's.
 *
 * <p><b>Where it answers a press (`shut`) it is a status and takes the focus</b> (WCAG 2.2 SC 4.1.3 and
 * 2.4.3): the radio he pressed is disabled by the same answer, so the focus would fall to `body`. The focus is
 * taken only off the box itself or off nothing, so a reader who has moved on keeps his place.
 *
 * <p><b>A layout effect</b>, as `Membership` does after an answer: the focus is on the sentence in the very commit
 * that draws it, and not a task later.
 */
export function TheDeadlineSaid({ shut }: { shut: boolean }) {
  const { t } = useI18n()
  const said = useRef<HTMLParagraphElement>(null)

  useLayoutEffect(() => {
    const at = document.activeElement

    if (shut && (at === document.body || said.current?.closest('fieldset')?.contains(at) === true)) {
      said.current?.focus()
    }
  }, [shut])

  return (
    <p className="member__note" ref={said} tabIndex={shut ? -1 : undefined} role={shut ? 'status' : undefined}>
      {t('membership.choiceRefused')}
    </p>
  )
}
