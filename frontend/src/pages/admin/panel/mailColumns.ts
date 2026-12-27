import { MAIL_KINDS, type MailDay, type MailKind, type PanelMail } from '../../../data/types'

/** The two periods of the block. */
export const PERIODS = [14, 30] as const

export type Period = (typeof PERIODS)[number]

/** How many letters went on a day, whatever they were about. */
export function wentOn(day: MailDay): number {
  return MAIL_KINDS.reduce((sum, kind) => sum + day.sent[kind], 0)
}

/** The days of the period that were counted, the oldest first; fewer than the period while the counting is younger. */
export function daysOf(mail: PanelMail, period: Period): MailDay[] {
  return mail.days.slice(-period)
}

/** How many letters went in these days about one thing. */
export function wentAbout(days: MailDay[], kind: MailKind): number {
  return days.reduce((sum, day) => sum + day.sent[kind], 0)
}

/** The steps an axis of whole numbers goes by, each of them read at a glance. */
const ROUND = [1, 2, 5]

const MOST_STEPS = 4

/**
 * THE NUMBERS ON THE AXIS, from nought up: the smallest round step that reaches the highest column in four steps at the most.
 * Never less than one step, so a period in which nothing went still has an axis and not a line on a line.
 */
export function ticksFor(highest: number): number[] {
  let ten = 1

  for (;;) {
    for (const round of ROUND) {
      const step = round * ten
      const steps = Math.max(1, Math.ceil(highest / step))

      if (steps <= MOST_STEPS) {
        return Array.from({ length: steps + 1 }, (_, at) => at * step)
      }
    }

    ten *= 10
  }
}
