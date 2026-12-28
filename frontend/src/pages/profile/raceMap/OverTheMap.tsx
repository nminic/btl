import { useEffect, useId, useRef, type MouseEvent, type RefObject } from 'react'
import { Link } from 'react-router'
import { formatShortDate } from '../../../i18n/format'
import { useI18n } from '../../../i18n/useI18n'
import type { Named, Place, Run } from './atlas'
import type { Stage, Tip } from './stage'
import { useStage } from './useStage'

/** The year being lit, large over the map. The slider says it to whoever hears it. */
export function YearShown({ stage }: { stage: Stage }) {
  const year = useStage(stage, (now) => now.year)

  return (
    <p className="racemap__year" aria-hidden="true">
      {year}
    </p>
  )
}

/** These buttons go once they are pressed, and the focus with them, so it is handed to the map they stand on. */
function toTheMap({ currentTarget }: MouseEvent<HTMLElement>, press: () => void) {
  currentTarget.closest('.racemap__map')?.querySelector('canvas')?.focus({ preventScroll: true })
  press()
}

export function BackButton({ stage }: { stage: Stage }) {
  const { t } = useI18n()

  return useStage(stage, (now) => now.away) ? (
    <button type="button" className="racemap__over racemap__back" onClick={(event) => toTheMap(event, () => stage.back())}>
      {t('profile.map.back')}
    </button>
  ) : null
}

/** A journey far from everything else stands on the edge of the picture, on its own side, and pressed it shows all of
 *  them in one picture. */
export function FarJourneys({ stage }: { stage: Stage }) {
  const { atlas } = stage
  const far = [...atlas.far]
  /* One sign for each of them, because what is read off the stage has to be a word (`useStage.ts`). */
  const lit = useStage(stage, (now) => far.map((place) => (!now.away && now.isLit(place) ? 'l' : '-')).join(''))
  const shown = far.filter((_, at) => lit[at] === 'l')
  const west = Math.min(...atlas.lit.filter((one) => !atlas.far.has(one)).map((one) => one.x))

  return (
    /* One row for both sides, so that a short name on one edge leaves its room to a long one on the other. */
    <div className="racemap__journeys">
      {['left', 'right'].map((side) => (
        <div key={side} className={`racemap__far racemap__far--${side}`}>
          {shown
            .filter((place) => place.x < west === (side === 'left'))
            .map((place) => (
              <button key={place.id} type="button" className="racemap__over" onClick={(event) => toTheMap(event, () => stage.showAll())}>
                <span className={`profile__dot profile__dot--${place.runs.at(-1)?.kind}`} aria-hidden="true" />
                {side === 'left' && <Arrow d="M10 4 5 8l5 4M5 8h8" />}
                {/* Cut short where there is no room for it (`RaceMap.css`); whoever hears it is told all of it. */}
                <span className="racemap__far-name">{place.name}</span>
                {side === 'right' && <Arrow d="M6 4l5 4-5 4M11 8H3" />}
              </button>
            ))}
        </div>
      ))}
    </div>
  )
}

const Arrow = ({ d }: { d: string }) => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
    <path d={d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/** How many races are named under the mouse; the rest are counted. */
const UNDER_THE_MOUSE = 3

/** The races of a place: the last three under the mouse, or all of them with their links once it is pressed. */
export function TipBox({ stage, opener }: { stage: Stage; opener: RefObject<HTMLElement | null> }) {
  const tip = useStage(stage, (now) => now.tip)

  if (tip === null) {
    return null
  }

  return tip.pinned ? (
    <Pinned key={tip.place.id} tip={tip} stage={stage} opener={opener} />
  ) : (
    <Passing tip={tip} />
  )
}

function Passing({ tip: { place } }: { tip: Tip }) {
  const { t } = useI18n()
  const latest = [...place.runs].reverse()

  return (
    <div className="racemap__tip">
      <Heading place={place} />
      <ul>
        {latest.slice(0, UNDER_THE_MOUSE).map((one) => (
          <Row key={one.key} race={one} />
        ))}
        {latest.length === 0 && place.planned.map((one) => <Row key={one.key} race={one} />)}
      </ul>
      {latest.length > UNDER_THE_MOUSE && (
        <p className="racemap__more">{t('profile.map.andMore', { count: latest.length - UNDER_THE_MOUSE })}</p>
      )}
    </div>
  )
}

function shut(stage: Stage, opener: RefObject<HTMLElement | null>) {
  stage.closeTip()
  opener.current?.focus({ preventScroll: opener.current instanceof HTMLCanvasElement })
  opener.current = null
}

/** Opened from the list it takes the focus, and closed it gives it back to what opened it, the list or the map. */
function Pinned({ tip: { place }, stage, opener }: { tip: Tip; stage: Stage; opener: RefObject<HTMLElement | null> }) {
  const { t } = useI18n()
  const heading = useId()
  const close = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!(opener.current instanceof HTMLCanvasElement)) {
      close.current?.focus({ preventScroll: true })
    }

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        shut(stage, opener)
      }
    }

    document.addEventListener('keydown', onKey)

    return () => {
      document.removeEventListener('keydown', onKey)
    }
  }, [stage, opener])

  return (
    <div className="racemap__tip racemap__tip--pinned" role="group" aria-labelledby={heading}>
      <Heading id={heading} place={place} />
      <button
        ref={close}
        type="button"
        className="racemap__close"
        aria-label={t('form.close')}
        onClick={() => shut(stage, opener)}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M2 2l10 10M12 2 2 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      <ul>
        {[...place.runs].reverse().map((one) => (
          <Row key={one.key} race={one} linked />
        ))}
        {place.planned.map((one) => (
          <Row key={one.key} race={one} linked />
        ))}
      </ul>
    </div>
  )
}

function Heading({ id, place }: { id?: string; place: Place }) {
  const { t } = useI18n()

  return (
    <h3 id={id}>
      {place.name}{' '}
      {place.runs.length > 0 && <span>{t('profile.map.races', { count: place.runs.length })}</span>}
    </h3>
  )
}

/** A race with the dot of its length, or with the ring of a planned one, and the word of either for whoever hears it. */
function Row({ race, linked = false }: { race: Run | Named; linked?: boolean }) {
  const { locale, t } = useI18n()
  const kind = 'kind' in race ? race.kind : null

  return (
    <li>
      <span className={kind === null ? 'racemap__ring' : `profile__dot profile__dot--${kind}`} aria-hidden="true" />
      <span>
        <span className="visually-hidden">
          {kind === null
            ? t('profile.map.planned')
            : kind === 'unscored'
              ? t('profile.unscoredWord', { count: 1 })
              : t(`category.${kind}`)}
          {': '}
        </span>
        {linked ? <Link to={`/${locale}/kalendar/${race.slug}`}>{race.name}</Link> : race.name}
      </span>
      <time dateTime={race.date}>{formatShortDate(race.date, locale)}</time>
    </li>
  )
}
