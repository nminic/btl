import { useState } from 'react'
import { useI18n } from '../../i18n/useI18n'
import { EventCard } from './EventCard'
import { weightOf, type Milestone } from './milestones'
import { nameOf, RunnerFace, RunnerName, type Readers } from './RunnerFace'
import type { Run } from './runs'
import { sayMilestone } from './said'
import { ShowAll } from './ShowAll'

export type Remembered = { run: Run; milestone: Milestone }

/** One thing about each member, the rarest there is, and the rarest first. A member who ran twice stands here once. */
export function theRarest(all: readonly Remembered[]): Remembered[] {
  const sorted = all.toSorted((left, right) => weightOf(left.milestone) - weightOf(right.milestone))

  return sorted.filter(
    (one, at) => sorted.findIndex((other) => other.run.result.memberNumber === one.run.result.memberNumber) === at,
  )
}

/** „VREDI ZAPAMTITI" (owner, 26.12.2026: only after the race, where „Staza" stands before it). */
export function WorthRemembering({
  remembered,
  first,
  readers,
}: {
  remembered: readonly Remembered[]
  /** How many are drawn before the reader asks for all of them. */
  first: number
  readers: Readers
}) {
  const { locale, t } = useI18n()
  const [all, setAll] = useState(false)

  if (remembered.length === 0) {
    return null
  }

  return (
    <EventCard title={t('event.after.worth.title')} className="worth">
      <ul className="worth__list">
        {remembered.slice(0, all ? undefined : first).map(({ run, milestone }) => (
          <li key={run.result.id}>
            <RunnerFace runner={run.result.runner} memberNumber={run.result.memberNumber} readers={readers} />
            <span>
              <RunnerName memberNumber={run.result.memberNumber} readers={readers}>
                {run.result.runner === null ? t('event.someMember') : nameOf(run.result.runner)}
              </RunnerName>
              <small>{sayMilestone(milestone, t, locale)}</small>
            </span>
          </li>
        ))}
      </ul>
      {remembered.length > first && <ShowAll count={remembered.length} all={all} onChange={setAll} />}
    </EventCard>
  )
}
