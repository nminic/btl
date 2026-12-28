import { useRef } from 'react'
import { useI18n } from '../../../i18n/useI18n'
import { useWidth } from '../../event/useWidth'
import type { Year } from './atlas'
import type { Stage } from './stage'
import { useStage } from './useStage'

/** How many countries, places and races, counting up as the years are played. */
export function Figures({ stage }: { stage: Stage }) {
  const { countries, places, runs } = useStage(stage, (now) => now.counted)

  return <FiguresLine countries={countries} places={places} runs={runs} />
}

export function FiguresLine({
  countries,
  places,
  runs,
  awaited = false,
}: {
  countries: number
  places: number
  runs: number
  /** Only its room is taken: the numbers are not known yet. */
  awaited?: boolean
}) {
  const { t } = useI18n()

  return (
    <p className={awaited ? 'racemap__figures racemap__figures--awaited' : 'racemap__figures'}>
      <span>
        <b>{countries}</b> {t('profile.map.countryWord', { count: countries })}
      </span>{' '}
      <span>
        <b>{places}</b> {t('profile.map.placeWord', { count: places })}
      </span>{' '}
      <span>
        <b>{runs}</b> {t('profile.racesWord', { count: runs })}
      </span>
    </p>
  )
}

/** The slider in a thousand parts, fine enough to be drawn by the mouse without a step. */
const PARTS = 1000

/** „Pusti godine" and the slider under it. The arrows of the keyboard go by whole years. */
export function Years({ stage }: { stage: Stage }) {
  const { t } = useI18n()
  const playing = useStage(stage, (now) => now.playing)
  const at = useStage(stage, (now) => Math.round(now.part * PARTS))
  const year = useStage(stage, (now) => now.year)
  const races = t('profile.map.races', { count: useStage(stage, (now) => now.counted.runs) })

  return (
    <div className="racemap__years">
      <button
        type="button"
        className="racemap__play"
        aria-label={t(playing ? 'profile.map.stop' : 'profile.map.play')}
        onClick={() => stage.toggle()}
      >
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <path d={playing ? 'M4 3h3.5v12H4zM10.5 3H14v12h-3.5z' : 'M5 2.5v13l11-6.5z'} fill="currentColor" />
        </svg>
      </button>
      <div className="racemap__track">
        <input
          type="range"
          min={0}
          max={PARTS}
          value={at}
          style={{ '--lit': `${at / 10}%` }}
          aria-label={t('profile.map.untilYear')}
          aria-valuetext={year === null ? t('profile.map.allYears', { races }) : t('profile.map.upTo', { year, races })}
          onChange={(event) => stage.seek(Number(event.target.value) / PARTS)}
          onKeyDown={(event) => {
            const by = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 0

            if (by !== 0) {
              event.preventDefault()
              stage.stepAYear(by)
            }
          }}
        />
        <Scale years={stage.atlas.years} takes={stage.atlas.takes} />
      </div>
    </div>
  )
}

/** Half of the round handle: the slider begins and ends that far inside its own box. */
const HANDLE = 8
/** The least room between the beginnings of two years, in sixteenths of the reader's letter. */
const APART = 40

/** The years under the slider, each where it begins, as many as fit. The slider says the year to whoever hears it. */
function Scale({ years, takes }: { years: Year[]; takes: number }) {
  const box = useRef<HTMLDivElement>(null)
  const width = useWidth(box, 320)
  const begins = (one: Year) =>
    HANDLE + ((width - 2 * HANDLE) * (one.from + (years.length === 1 ? one.takes / 2 : 0))) / takes
  const shown = years.reduce<Year[]>((kept, one) => {
    const last = kept.at(-1)

    return (last === undefined || begins(one) - begins(last) >= APART) && begins(one) <= width - 14 ? [...kept, one] : kept
  }, [])

  return (
    <div className="racemap__scale" ref={box} aria-hidden="true">
      {shown.map((one) => (
        <span key={one.year} style={{ '--at': `${Math.max(14, begins(one)) / 16}rem` }}>
          {one.year}
        </span>
      ))}
    </div>
  )
}
