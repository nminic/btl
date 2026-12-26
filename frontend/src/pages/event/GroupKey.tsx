import type { ReactNode } from 'react'
import { useI18n } from '../../i18n/useI18n'
import { lengthColour, type Group } from './runs'

/** The word for a group of lengths, which is the league's own word for it, and „Na vreme" for a race against the clock
 *  (owner, 26.12.2026, the approved draft). */
export function groupKey(group: Group): string {
  return group === 'timed' ? 'event.after.timed' : `category.${group === 'free' ? 'unmeasured' : group}`
}

/** What the colours of a card mean, at the end of the line of its heading. */
export function GroupKey({ groups, children }: { groups: readonly Group[]; children?: ReactNode }) {
  const { t } = useI18n()

  return (
    <ul className="event-key">
      {groups.map((group) => (
        <li key={group}>
          <i className="event-dot" style={{ '--tone': lengthColour(group) }} aria-hidden="true" />
          {t(groupKey(group))}
        </li>
      ))}
      {children}
    </ul>
  )
}
