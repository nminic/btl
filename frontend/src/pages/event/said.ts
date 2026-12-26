import { formatDuration, formatNumber, formatYear } from '../../i18n/format'
import type { Locale } from '../../i18n/config'
import type { Translate } from '../../i18n/context'
import type { Milestone } from './milestones'

const TIMES = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth']

/** A difference in time, „9:40" and not „09:40": it is said inside a sentence and not under other times. */
const difference = (seconds: number) => formatDuration(seconds).replace(/^0/, '')

/** The sentence of a milestone. */
export function sayMilestone(milestone: Milestone, t: Translate, locale: Locale): string {
  const under = 'event.after.worth.'

  switch (milestone.what) {
    case 'record':
      return t(`${under}record`, { faster: difference(milestone.faster) })
    case 'fasterHere':
      return t(`${under}fasterHere`, {
        faster: difference(milestone.faster),
        year: formatYear(milestone.year, locale),
      })
    case 'fartherHere':
      return t(`${under}fartherHere`, {
        farther: `${formatNumber(milestone.farther, locale, 2)} km`,
        year: formatYear(milestone.year, locale),
      })
    case 'mostPointsOfYear':
      return t(`${under}mostPointsOfYear`, { year: formatYear(milestone.year, locale) })
    case 'visit':
      return t(`${under}visit.${TIMES[milestone.nth - 1] ?? 'later'}`, { number: milestone.nth })
    case 'firstMarathon':
    case 'firstHalf':
    case 'mostPoints':
      return t(under + milestone.what)
  }
}
