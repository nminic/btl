import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useI18n } from '../../../i18n/useI18n'
import { KINDS, type Country, type Place } from './atlas'
import type { Stage } from './stage'
import { useStage } from './useStage'

/** Where the list stands under the map it shows this many, unless only one more would be hidden (`RaceMap.css`). */
const COUNTRIES_AT_FIRST = 5
const PLACES_AT_FIRST = 8

/**
 * THE COUNTRIES HE RAN IN, most races first, each opening into its places: everything the map says, in words. A country
 * pressed is also the picture of it, and a place pressed is that place with its races.
 */
export function CountryList({
  stage,
  onPlace,
}: {
  stage: Stage
  onPlace: (place: Place, pressed: HTMLElement) => void
}) {
  const { t } = useI18n()
  const { countries } = useStage(stage, (now) => now.atlas)
  const chosen = useStage(stage, (now) => now.chosen)
  const most = Math.max(...countries.map((one) => one.runs.length))

  return (
    <div className="racemap__list">
      <Folding
        label={t('profile.map.list')}
        items={countries}
        atFirst={COUNTRIES_AT_FIRST}
        from={COUNTRIES_AT_FIRST + 2}
        more={{
          ran: (count) => t('profile.map.moreCountries', { count }),
          planned: (count) => t('profile.map.plannedCountries', { count }),
          plannedAlone: (count) => t('profile.map.morePlannedCountries', { count }),
        }}
        keyOf={(country) => country.code}
      >
        {(country) => (
          <>
            <CountryRow
              country={country}
              most={most}
              open={chosen === country.code}
              onPress={() => stage.chooseCountry(country)}
            />
            {chosen === country.code && <Places country={country} onPlace={onPlace} />}
          </>
        )}
      </Folding>
    </div>
  )
}

function CountryRow({
  country: { name, runs, places, planned },
  most,
  open,
  onPress,
}: {
  country: Country
  most: number
  open: boolean
  onPress: () => void
}) {
  const { t } = useI18n()
  const ranIn = places.filter((one) => one.runs.length > 0).length

  return (
    <button type="button" className="racemap__country" aria-expanded={open} onClick={onPress}>
      <span>
        <b>{name}</b> {ranIn > 1 && <small>{t('profile.map.places', { count: ranIn })}</small>}
        {runs.length === 0 && <small>{t('profile.map.planned')}</small>}
      </span>
      {runs.length > 0 ? (
        <>
          <span className="racemap__count">{runs.length}</span>
          {/* By the root of the number, so that a country of one race is still seen beside one of two hundred. */}
          <span
            className="racemap__bar"
            aria-hidden="true"
            style={{ '--long': `${Math.max(3, Math.sqrt(runs.length / most) * 100)}%` }}
          >
            {KINDS.map((kind) => ({ kind, count: runs.filter((run) => run.kind === kind).length }))
              .filter(({ count }) => count > 0)
              .map(({ kind, count }) => (
                <i key={kind} className={`racemap__part racemap__part--${kind}`} style={{ flexGrow: count }} />
              ))}
          </span>
        </>
      ) : (
        <span className="racemap__count">
          <span className="racemap__ring" aria-hidden="true" />
          <span className="visually-hidden">{planned.length}</span>
        </span>
      )}
    </button>
  )
}

function Places({
  country: { places, runs },
  onPlace,
}: {
  country: Country
  onPlace: (place: Place, pressed: HTMLElement) => void
}) {
  const { t } = useI18n()
  const nowhere = runs.filter((run) => run.place === null).length

  return (
    <div className="racemap__places">
      {places.length > 0 && (
        <Folding
          items={places}
          atFirst={PLACES_AT_FIRST}
          from={PLACES_AT_FIRST + 3}
          more={{
            ran: (count) => t('profile.map.morePlaces', { count }),
            planned: (count) => t('profile.map.plannedPlaces', { count }),
            plannedAlone: (count) => t('profile.map.morePlannedPlaces', { count }),
          }}
          keyOf={(place) => place.id}
        >
          {(place) => (
            <button type="button" className="racemap__place" onClick={(event) => onPlace(place, event.currentTarget)}>
              <span>{place.name}</span>
              <span>{place.runs.length > 0 ? place.runs.length : t('profile.map.planned')}</span>
            </button>
          )}
        </Folding>
      )}
      {nowhere > 0 && <p>{t('profile.map.noPlace', { races: t('profile.map.races', { count: nowhere }) })}</p>}
    </div>
  )
}

/** How the button names what is not shown. The countries and places he ran in are counted apart from the ones he only
 *  plans to, so that they add up to the number over the map. */
type More = Record<'ran' | 'planned' | 'plannedAlone', (count: number) => string>

function moreOf(rest: { runs: unknown[] }[], { ran, planned, plannedAlone }: More): string {
  const ranIn = rest.filter((one) => one.runs.length > 0).length
  const ahead = rest.length - ranIn

  return ranIn === 0 ? plannedAlone(ahead) : ahead === 0 ? ran(ranIn) : `${ran(ranIn)}, ${planned(ahead)}`
}

/** A list of which only the first are shown where it stands under the map, and all of it beside the map. The focus goes to
 *  the first of the ones just shown, since the button that showed them is gone. */
function Folding<T extends { runs: unknown[] }>({
  label,
  items,
  atFirst,
  from,
  more,
  keyOf,
  children,
}: {
  label?: string
  items: T[]
  atFirst: number
  /** The length from which it is folded at all. */
  from: number
  more: More
  keyOf: (item: T) => string | number
  children: (item: T) => ReactNode
}) {
  const [opened, setOpened] = useState(false)
  /* By how many there are now, because the planned ones come later. */
  const unfolded = opened || items.length < from
  const pressed = useRef(false)
  const list = useRef<HTMLUListElement>(null)

  useEffect(() => {
    if (unfolded && pressed.current) {
      list.current?.children[atFirst]?.querySelector('button')?.focus()
    }
  }, [unfolded, atFirst])

  return (
    <>
      <ul ref={list} aria-label={label} className={unfolded ? undefined : `racemap__folded racemap__folded--${atFirst}`}>
        {items.map((item, at) => (
          /* Whoever stands on one past the first keeps it when the list grows long enough to be folded. */
          <li key={keyOf(item)} onFocus={at < atFirst ? undefined : () => setOpened(true)}>
            {children(item)}
          </li>
        ))}
      </ul>
      {!unfolded && (
        <button
          type="button"
          className="racemap__unfold"
          onClick={() => {
            pressed.current = true
            setOpened(true)
          }}
        >
          {moreOf(items.slice(atFirst), more)}
        </button>
      )}
    </>
  )
}
