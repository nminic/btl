import type { Edition } from '../../data/servedEditions'
import { useI18n } from '../../i18n/useI18n'
import { EventCard } from './EventCard'
import { GroupKey } from './GroupKey'
import type { Band } from './loyalty'
import { yearOnTop } from './LoyaltyClub'
import { groupOf, groupsIn, lengthColour, runsOf } from './runs'

/** The years a telephone has room for under the columns; past it only every second or third is written. */
const YEARS_ON_A_TELEPHONE = 9

/** Over this many the years are written short on a wide page too. */
const YEARS_IN_FULL = 18

/**
 * „ISTORIJSKA POSETA": how many runs of ours each running has, in columns laid of the lengths they were. A picture with
 * the whole of it in words for a screen reader; the numbers over the columns are the same ones.
 */
export function PastVisits({
  shown,
  here,
  whole,
  band,
}: {
  shown: readonly Edition[]
  here: number
  whole: boolean
  band: Band
}) {
  const { locale, t } = useI18n()
  const groups = groupsIn(shown.flatMap(runsOf))
  const columns = shown.map((edition) => ({ edition, runs: runsOf(edition) }))
  const most = Math.max(...columns.map((one) => one.runs.length))
  const step = band === 'phone' ? Math.ceil(shown.length / YEARS_ON_A_TELEPHONE) : 1
  const short = band !== 'desk' || shown.length > YEARS_IN_FULL
  const look = ['visits', step > 1 && 'visits--dense', whole && 'visits--whole']

  return (
    <EventCard title={t('event.after.visits.title')} aside={<GroupKey groups={groups} />}>
      <div
        className={look.filter(Boolean).join(' ')}
        role="img"
        aria-label={t('event.after.visits.heard', {
          years: columns
            .map((one) => `${yearOnTop(one.edition, shown, false, locale).heard}: ${String(one.runs.length)}`)
            .join(', '),
        })}
      >
        {columns.map(({ edition, runs }, at) => (
          <div key={edition.id} className={edition.id === here ? 'visits__year visits__year--here' : 'visits__year'}>
            <span style={{ flexGrow: most - runs.length }} />
            <b>{runs.length === 0 ? '–' : runs.length}</b>
            <span className="visits__column" style={{ flexGrow: runs.length }}>
              {groups
                .map((group) => ({ group, count: runs.filter((run) => groupOf(run.race) === group).length }))
                .filter((one) => one.count > 0)
                .map((one) => (
                  <i key={one.group} style={{ '--tone': lengthColour(one.group), flexGrow: one.count }} />
                ))}
            </span>
            <span className="visits__when">
              {(shown.length - 1 - at) % step === 0 ? yearOnTop(edition, shown, short, locale).seen : '\u00a0'}
            </span>
          </div>
        ))}
      </div>
    </EventCard>
  )
}
