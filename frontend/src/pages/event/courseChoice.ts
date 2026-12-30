import { raceKind } from '../../data/raceKind'
import { raceLabel, raceMeasure } from '../../data/raceLabel'
import { inEventOrder } from '../../data/raceOrder'
import type { Race, RaceCategory } from '../../data/types'
import { formatNumber } from '../../i18n/format'
import { intlTag } from '../../i18n/intlTag'

/**
 * ONE COURSE OF AN EVENT THAT A READER CAN CHOOSE: a length with its climb, or a limit.
 *
 * Two races of one length and one climb are one course here, since what is said about it, and what a time on it would
 * bring, is the same for both: a half marathon beside the same half marathon in pairs and in a trio would be three
 * buttons reading „21,1 km" (`fut-a-ring-2027`). The races themselves stand apart in the lanes.
 */
export type Course = {
  /** What it is told from the others by, which is the first of its races. */
  key: string
  race: Race
  /** Every race run over it. */
  races: Race[]
  /** Its measure: „42,2 km" or „24 h". */
  measure: string
  /** What its button says: its measure, unit and all (owner, 26.12.2026: „treba da stoji i merna jedinica pored, npr 10 km ili
   *  12 h"), and the climb after it where two lengths are the same. A figure and its unit are never on two lines. */
  short: string
  /** What it is called: the one race run over it, and nothing where there is more than one. */
  name: string
  /** What it is called out loud, told from every other. */
  label: string
}

/** What „Sve staze" is chosen by, beside the courses themselves, whose keys are the numbers of races. */
export const EVERY_COURSE = 'all'

/** The courses somebody still has ahead of him, in the order of the races. A race with no measure has nothing to say about
 *  its course and nothing to plan, so it is not one of them. */
export const coursesAhead = (races: readonly Race[], today: string, locale: string): Course[] =>
  coursesOf(races, (race) => isAhead(race, today), locale)

/** What the box „Staza" shows: the courses still ahead, and every other one that has a map (owner, 27.12.2026), whether its
 *  race was run already or has no measure at all. Races of one measure are one course here only where their maps are the
 *  same way, or none of them has one: two legs of a relay are two ways of one length. Without a single map the two are the
 *  same.
 *
 *  @param wayOf what tells the way a race goes from every other, and nothing where it has no map (`route/routes.ts`) */
export const coursesToShow = (
  races: readonly Race[],
  today: string,
  locale: string,
  wayOf: (race: Race) => string | undefined,
): Course[] => coursesOf(races, (race) => isAhead(race, today) || wayOf(race) !== undefined, locale, wayOf)

const isAhead = (race: Race, today: string): boolean => raceKind(race.kind) !== 'free' && race.date >= today

function coursesOf(
  races: readonly Race[],
  keep: (race: Race) => boolean,
  locale: string,
  wayOf: (race: Race) => string | undefined = () => undefined,
): Course[] {
  const ahead = inEventOrder(races.filter(keep))
  const groups = new Map<string, Race[]>()

  for (const race of ahead) {
    /* Two races of no measure have nothing to be one course by. */
    const extent = raceKind(race.kind) === 'free' ? race.id : extentOf(race)
    const same = [raceKind(race.kind), extent, race.ascentM, race.descentM, wayOf(race) ?? ''].join('|')

    groups.set(same, [...(groups.get(same) ?? []), race])
  }

  const measureOf = (race: Race) => raceMeasure(race, locale, 2, 0)
  const first = [...groups.values()].flatMap((of) => of.slice(0, 1))

  return [...groups.values()].flatMap((of) =>
    of.slice(0, 1).map((race) => {
      const measure = measureOf(race)
      const alone = first.filter((one) => measureOf(one) === measure).length === 1
      const climbs = (one: Race) => `${measureOf(one)}|${climbOf(one, locale)}`
      /* Courses that the measure and the climb do not tell apart, which only their maps part: they go by their names, and
         by their places among those of one name. */
      const twins = measure === '' ? [] : first.filter((one) => climbs(one) === climbs(race))
      const named = twins.filter((one) => one.name === race.name)
      const told = named.length > 1 ? `${race.name} ${String(named.indexOf(race) + 1)}` : race.name
      const twin = twins.length > 1
      /* Every race the course covers, so that one of its own is not passed over in silence (review of PR 1112): as the
         map names the races that start at one place (`route/RouteMap.tsx`). */
      const covered = new Intl.ListFormat(intlTag(locale)).format([
        told,
        ...new Set(of.map((one) => one.name).filter((name) => name !== race.name)),
      ])

      return {
        key: String(race.id),
        race,
        races: of,
        measure,
        short:
          measure === ''
            ? race.name
            : alone
              ? together(measure)
              : `${together(measure)} · ${twin ? covered : together(climbOf(race, locale))}`,
        name: twin ? covered : of.length === 1 ? race.name : '',
        label: twin ? `${measure}, ${covered}` : of.length === 1 ? raceLabel(race, ahead, locale) : measure,
      }
    }),
  )
}

const together = (words: string) => words.replaceAll(' ', '\u00a0')

const climbOf = ({ ascentM, descentM }: Race, locale: string) =>
  `+${formatNumber(ascentM, locale)}/−${formatNumber(descentM, locale)} m`

/** The colour of a race on this page: of its length, as everywhere on the portal (`styles/tokens.css`), and of the
 *  unmeasured where no length is fixed. */
const COLOURS: Record<RaceCategory, string> = {
  short: 'var(--length-short)',
  half: 'var(--length-half)',
  long: 'var(--length-long)',
  marathon: 'var(--length-marathon)',
  ultra: 'var(--length-ultra)',
}

export function colourOf(race: Pick<Race, 'kind' | 'category'>): string {
  return raceKind(race.kind) === 'length' ? COLOURS[race.category] : 'var(--length-unmeasured)'
}

function extentOf(race: Race): number {
  return raceKind(race.kind) === 'time' ? race.limitSeconds : race.distanceKm
}

/**
 * THE COURSE BOTH CHOICES OF THE PAGE OPEN ON: the one this reader said he is going to, or one he ran at an earlier
 * running, or the half marathon, or the first (the approved draft; owner, 26.12.2026: „to sto je izabrao je default u donja
 * dva").
 *
 * Of several he is going to it is the one of the earliest day still ahead, and among those of one day the longest, which is
 * the first in the order of the races (`raceOrder.ts`: lengths before limits).
 */
export function openingCourse(
  courses: readonly Course[],
  goingTo: (race: Race) => boolean,
  ranBefore: (race: Race) => boolean,
): Course | undefined {
  /* A stable sort, so among races of one day the order of the courses stands. */
  const soonest = courses
    .flatMap((one) => one.races.filter(goingTo).map((race) => ({ course: one, date: race.date })))
    .sort((left, right) => left.date.localeCompare(right.date))[0]

  return (
    soonest?.course ??
    courses.find((one) => ranBefore(one.race)) ??
    courses.find((one) => raceKind(one.race.kind) === 'length' && one.race.category === 'half') ??
    courses[0]
  )
}
