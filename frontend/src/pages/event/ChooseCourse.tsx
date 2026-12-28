import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../i18n/useI18n'
import { EVERY_COURSE, type Course } from './courseChoice'

/** The choice of a course in the head of a box, each with a name of its own, so that two of them on a page are told apart by
 *  whoever hears them. Nothing where there is one course and so nothing to choose. */
export function ChooseCourse({
  label,
  courses,
  value,
  onChange,
  every = false,
}: {
  label: string
  courses: readonly Course[]
  value: string
  onChange: (key: string) => void
  /** Whether all of them can be looked at together (`route/EveryRoute.tsx`). */
  every?: boolean
}) {
  const { t } = useI18n()

  if (courses.length < 2) {
    return null
  }

  const options = courses.map((one) => ({
    key: one.key,
    content: (
      <>
        <span aria-hidden="true">{one.short}</span>
        <span className="visually-hidden">{one.label}</span>
      </>
    ),
  }))

  return (
    <Segmented
      fit
      even
      label={label}
      value={value}
      onChange={onChange}
      options={every ? [...options, { key: EVERY_COURSE, content: <>{t('event.route.all')}</> }] : options}
    />
  )
}
