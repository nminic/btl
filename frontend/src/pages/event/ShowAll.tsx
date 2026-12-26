import { useI18n } from '../../i18n/useI18n'

/** The one way every card shortens a list: „Prikaži svih N" and back. One button that says the other thing once it is
 *  pressed, so whoever pressed it from the keyboard still stands on it. */
export function ShowAll({ count, all, onChange }: { count: number; all: boolean; onChange: (all: boolean) => void }) {
  const { t } = useI18n()

  return (
    <button type="button" className="event-more" aria-expanded={all} onClick={() => onChange(!all)}>
      {all ? t('event.after.showLess') : t('event.after.showAll', { count })}
    </button>
  )
}
