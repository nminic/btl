import type { CSSProperties, ReactNode } from 'react'
import { categoryOf } from '../../data/raceCategory'
import { raceMeasure } from '../../data/raceLabel'
import type { Race } from '../../data/types'
import { formatShortDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { colourOf } from './courseChoice'
import './RaceLine.css'

/** What a race is named by on its line: a race of the calendar, or one a member described himself. */
export type NamedRace = Pick<Race, 'name' | 'date' | 'kind' | 'distanceKm' | 'limitSeconds'>

/**
 * ONE RACE ON ONE LINE: its name, its day and its length, and on a timed race how long it lasts (owner, 30.12.2026, chosen
 * between outcomes offered: one line and no sentence, over „Prijava rezultata" and in place of the four locked fields of
 * „Unos rezultata"). A free race has neither, so there it is the name and the day.
 *
 * <p>The day and the measure are written the way the lists of results and the page of the event write them.
 */
export function RaceLine({
  race,
  figure,
  below,
  children,
}: {
  race: NamedRace
  /** What was run, where the line says what was sent. */
  figure?: string
  below?: string
  /** What can be done with it, at the end of the line. */
  children?: ReactNode
}) {
  const { locale } = useI18n()
  const measure = raceMeasure(race, locale, 2, 0)
  const colour: CSSProperties = Object.assign({}, { '--course': colourOf({ kind: race.kind, category: categoryOf(race.distanceKm) }) })

  return (
    <div className="race-line" style={colour}>
      <p className="race-line__words">
        <strong className="race-line__name">{race.name}</strong>
        <span className="race-line__when">
          {[formatShortDate(race.date, locale), measure].filter((one) => one !== '').join(' · ')}
        </span>
        {figure !== undefined && <span className="race-line__figure">{figure}</span>}
        {below !== undefined && <span className="race-line__when">{below}</span>}
      </p>
      {children}
    </div>
  )
}
