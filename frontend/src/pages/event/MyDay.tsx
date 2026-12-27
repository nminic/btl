import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { raceKind } from '../../data/raceKind'
import { raceMeasure } from '../../data/raceLabel'
import { formatPoints, formatYear, pointsSaid } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { EventCard } from './EventCard'
import { limitInWords } from './limitInWords'
import type { Milestone } from './milestones'
import { figureOfRun } from './runFigure'
import { nameOf, RunnerFace, RunnerName, type Readers } from './RunnerFace'
import { groupOf, lengthColour, sameMeasure, type Run } from './runs'
import { sayMilestone } from './said'

/**
 * WHAT IS SAID UNDER THE FIGURE OF A RUN. A record is a record; otherwise somebody who has been here before and never on
 * this length is told that first („Prvi polumaraton ovde.", and on a race to a limit „Prvi put na 24 sata ovde.",
 * owner, 26.12.2026), and everybody else his milestone.
 *
 * @param here every run of his on this race, over all its runnings
 */
export function useSaidOfARun(run: Run, here: readonly Run[], milestone: Milestone | null): string | null {
  const { locale, t } = useI18n()
  const again = here.some((one) => one.result.id !== run.result.id && sameMeasure(one.race, run.race))
  const beenHere = here.some((one) => one.edition.id !== run.edition.id)

  if (milestone?.what !== 'record' && beenHere && !again && raceKind(run.race.kind) !== 'free') {
    const group = groupOf(run.race)

    if (group === 'timed') {
      return t('event.after.worth.timeHere', { limit: limitInWords(run.race.limitSeconds, t) })
    }

    return t(
      `event.after.worth.${group === 'marathon' ? 'marathonHere' : group === 'half' ? 'halfHere' : 'lengthHere'}`,
    )
  }

  return milestone === null ? null : sayMilestone(milestone, t, locale)
}

/** The way to rate the event and say something about it, for whoever ran it (owner, 11.08.2026 and 26.12.2026). */
export function RateIt({ slug }: { slug: string }) {
  const { locale, t } = useI18n()

  return (
    <Link className="button button--cta" to={`/${locale}/kalendar/${slug}/ocena`}>
      {t('event.addComment')}
    </Link>
  )
}

/**
 * „TVOJ DAN" (owner, 26.12.2026): what the reader ran today, what that was, and every run of his on this race with the
 * length each was, so that no time stands against a time of another length.
 */
export function MyDay({
  run,
  here,
  milestone,
  scored,
  action,
}: {
  run: Run
  here: readonly Run[]
  milestone: Milestone | null
  scored: boolean
  action: ReactNode
}) {
  const { locale, t } = useI18n()
  const said = useSaidOfARun(run, here, milestone)

  return (
    <EventCard title={t('event.after.day.title')} className="my-day">
      <p className="my-day__figures">
        <b>{figureOfRun(run, locale)}</b>{' '}
        <span className="my-day__points">
          <Points run={run} scored={scored} />
          {scored && <small> {t('units.pointsWord', pointsSaid(run.result.points, locale))}</small>}
        </span>
      </p>
      <p className="my-day__what">
        {run.race.name}
        {said !== null && (
          <>
            {'. '}
            <span className="my-day__said">{said}</span>
          </>
        )}
      </p>

      {here.length > 1 && (
        <ul className="my-day__years" aria-label={t('event.after.day.years')}>
          {here.map((one) => {
            const group = groupOf(one.race)

            return (
              <li key={one.result.id} className={one.edition.id === run.edition.id ? 'my-day__now' : undefined}>
                <span>{formatYear(one.edition.date, locale)}</span>
                <span>
                  <i className="event-dot" style={{ '--tone': lengthColour(group) }} aria-hidden="true" />
                  {group === 'marathon' || group === 'half'
                    ? t(`category.${group}`)
                    : raceMeasure(one.race, locale, 2, 0) || t('event.after.free')}
                </span>
                <span>{figureOfRun(one, locale)}</span>
                <span>
                  <Points run={one} scored={one.edition.kind !== 'unscored'} />
                </span>
              </li>
            )
          })}
        </ul>
      )}

      <div className="event-acts">{action}</div>
    </EventCard>
  )
}

/** „–" and not 0,00 for a run the league did not score, and in words to a screen reader (PDL, 14.11.2026). */
export function Points({ run, scored }: { run: Pick<Run, 'result'>; scored: boolean }) {
  const { locale, t } = useI18n()

  return scored ? (
    formatPoints(run.result.points, locale)
  ) : (
    <>
      <span aria-hidden="true">–</span>
      <span className="visually-hidden">{t('profile.noPoints')}</span>
    </>
  )
}

/**
 * THE ONLY RUN OF OURS ON THE EVENT, in a box of its own over the whole page: whose it is, what it was, and the total of
 * the day, which is that run. Where it is the reader's it is his day, with the way to rate the event.
 */
export function OnlyRun({
  run,
  here,
  milestone,
  readers,
  tools,
  action,
  children,
}: {
  run: Run
  here: readonly Run[]
  milestone: Milestone | null
  readers: Readers
  tools: ReactNode
  action: ReactNode
  /** The total of the day. */
  children: ReactNode
}) {
  const { t } = useI18n()
  const said = useSaidOfARun(run, here, milestone)
  const { memberNumber, runner } = run.result
  const mine = memberNumber !== null && memberNumber === readers.me

  return (
    <section className="profile__card only-run" aria-labelledby="only-run">
      <div className="only-run__who">
        <RunnerFace runner={runner} memberNumber={memberNumber} readers={readers} />
        <div className="only-run__words">
          <h2 id="only-run">
            {mine ? (
              t('event.after.day.title')
            ) : (
              <RunnerName memberNumber={memberNumber} readers={readers}>
                {runner === null ? t('event.someMember') : nameOf(runner)}
              </RunnerName>
            )}
          </h2>
          <p className="my-day__what">
            {run.race.name}
            {said !== null && (
              <>
                {'. '}
                <span className="my-day__said">{said}</span>
              </>
            )}
          </p>
        </div>
        <div className="only-run__acts">
          {action}
          {tools}
        </div>
      </div>
      {children}
    </section>
  )
}
