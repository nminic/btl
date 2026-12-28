import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useToday } from '../../../clock/useClock'
import { Loader } from '../../../components/Loader'
import { Unreadable } from '../../../components/Unreadable'
import { countryNameIn } from '../../../data/countryName'
import { plannedBy } from '../../../data/going'
import type { HisMap } from '../../../data/hisMap'
import type { Result } from '../../../data/types'
import { useAttendance, useEvents, useRaces, type ResourceState } from '../../../data/useResource'
import { useI18n } from '../../../i18n/useI18n'
import { isActiveMemberOrAdministration } from '../../../roles/activeMemberOrAdministration'
import { useRole } from '../../../roles/useRole'
import { useSession } from '../../../session/useSession'
import { atlasOf, type Planned } from './atlas'
import { coloursOn } from './colours'
import { CountryList } from './CountryList'
import { loadOutlines } from './outlines'
import { BackButton, FarJourneys, TipBox, YearShown } from './OverTheMap'
import { painterOn } from './paint'
import { Stage } from './stage'
import { Figures, Years } from './Years'
import './RaceMap.css'

type His = {
  memberNumber: string
  /** Where he ran, the read of it that did not bring it, or the one still on its way: the profile does not wait for it. */
  map: ResourceState<HisMap>
  scored: Result[]
  unscored: Result[]
}

const NOTHING_PLANNED: Planned[] = []

/**
 * WHERE HE RAN, ON A MAP (owner, 28.12.2026, PDL „Mapa trka": „Kreni sa izradom mape, pravac Svetla"), over the approved
 * drawing: a light for every race in the colour of its length, the countries he ran in lit, the years played one after
 * another, and beside it the same as a list of countries and places, which is what a reader who does not see the picture
 * has instead of it.
 *
 * Of all his races, whatever season is chosen above: the map is of a whole life of running, and has years of its own.
 *
 * The planned races are read only for a reader who may see them, the readers of who is going (`PlannedRaces.tsx`), and
 * the server names their places to nobody else. They come after the map is drawn, and are added to the one that stands.
 */
export function RaceMap(his: His) {
  const { role } = useRole()
  const { signedIn } = useSession()

  if (his.scored.length + his.unscored.length === 0) {
    return null
  }

  return isActiveMemberOrAdministration(role, signedIn) ? (
    <WithPlanned {...his} />
  ) : (
    <Read {...his} planned={NOTHING_PLANNED} />
  )
}

/** A read that failed is said by the table of the planned races below, so the map is only drawn without them. */
function WithPlanned(his: His) {
  const today = useToday()
  const [attendance, races, events] = [useAttendance(), useRaces(), useEvents()]
  const planned = useMemo(() => {
    if (attendance.status !== 'ready' || races.status !== 'ready' || events.status !== 'ready') {
      return NOTHING_PLANNED
    }

    return plannedBy(attendance.data, races.data, his.memberNumber, today).flatMap((race): Planned[] => {
      const event = events.data.find((one) => one.id === race.eventId)

      return event === undefined ? [] : [{ race, event }]
    })
  }, [attendance, races, events, his.memberNumber, today])

  return <Read {...his} planned={planned} />
}

function Read({ map, scored, unscored, planned }: His & { planned: Planned[] }) {
  const { locale, t } = useI18n()
  const title = useId()
  /* By what was read and not by the state around it, so that a season chosen above does not begin the map anew. */
  const read = map.status === 'ready' ? map.data : null
  const make = useMemo(
    () => (withThese: Planned[]) =>
      read !== null
        ? atlasOf({
            map: read,
            scored,
            unscored,
            planned: withThese,
            english: locale === 'en',
            countryName: (code) => countryNameIn(code, locale),
          })
        : null,
    [read, scored, unscored, locale],
  )
  const stage = useMemo(() => {
    const atlas = make(NOTHING_PLANNED)

    return atlas === null ? null : new Stage(atlas)
  }, [make])
  const withPlanned = useMemo(() => make(planned), [make, planned])

  /* The planned ones are added to the map that stands and do not begin it anew: by the time they come the reader may have
     opened a place or be watching the years. */
  useLayoutEffect(() => {
    if (stage !== null && withPlanned !== null) {
      stage.learn(withPlanned)
    }
  }, [stage, withPlanned])

  const card = useWatched(stage, map.status)

  if (map.status === 'ready' && stage === null) {
    return null
  }

  return (
    <section ref={card} className="profile__card racemap" aria-labelledby={title} aria-busy={map.status === 'loading'}>
      <h2 className="profile__card-title" id={title}>
        {t('profile.map.title')}
      </h2>
      {stage !== null ? (
        <Drawn stage={stage} />
      ) : map.status === 'error' ? (
        <Unreadable said={t('profile.map.unreadable')} reading={map.reading} onRetry={map.readAgain} />
      ) : (
        <Awaited />
      )}
    </section>
  )
}

/** The middle line of the screen, as a margin of the root that leaves nothing of it above and below. */
const THE_MIDDLE = '-50% 0px'

/**
 * Writes on the card whether what is being watched, the thing at the middle of the screen, is its map or anything of it
 * over the list, which decides what the browser holds the page by (`RaceMap.css`): the list is what grows when the places
 * come, so what stands over it stays where it is, and from the list down it is what is under the card that stays. The map
 * is asked about by itself as well, because on a desk the list stands beside it.
 *
 * Asked again with every picture, since the one on its way and the drawn one are two elements; and taken off before the
 * browser lays out a card with no map, so that the words of a read that failed stay where the map was.
 */
function useWatched(stage: Stage | null, status: string) {
  const card = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    const whole = card.current
    const map = whole?.querySelector('.racemap__map')
    const list = whole?.querySelector('.racemap__list')

    if (!whole || !map || !list) {
      whole?.removeAttribute('data-watched')

      return
    }

    if (typeof IntersectionObserver === 'undefined') {
      return
    }

    /* Which of the three the middle of the screen is on; the browser tells only of those that changed. */
    const there = new Set<Element>()
    const sight = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (isIntersecting) {
            there.add(target)
          } else {
            there.delete(target)
          }
        }

        whole.toggleAttribute('data-watched', there.has(map) || (there.has(whole) && !there.has(list)))
      },
      { rootMargin: THE_MIDDLE },
    )

    for (const one of [whole, map, list]) {
      sight.observe(one)
    }

    return () => sight.disconnect()
  }, [stage, status])

  return card
}

/** The room of the map while its places are on their way, so that what is under it does not move when they come: the
 *  figures, the map and the years as high as they will be, and the one country everybody has. */
function Awaited() {
  const { t } = useI18n()

  return (
    <>
      <p className="racemap__figures">
        {/* A large number and a small one, which stand on one line and make its height. */}
        <span>
          <b>&nbsp;</b>
        </span>
        <span>
          <b>&nbsp;</b>
        </span>
      </p>
      <div className="racemap__body">
        <div className="racemap__map racemap__map--awaited">
          <Loader inline label={t('profile.map.title')} />
        </div>
        <div className="racemap__years racemap__years--awaited" />
        <div className="racemap__list racemap__list--awaited">
          <div className="racemap__country">
            <span>&nbsp;</span>
            <span className="racemap__bar" />
          </div>
        </div>
      </div>
    </>
  )
}

function Drawn({ stage }: { stage: Stage }) {
  const { t } = useI18n()
  const { runs, lit, countries } = stage.atlas
  /* Held as state and not as a ref, so that what stands on it is attached when it is there. */
  const [box, setBox] = useState<HTMLElement | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  /* What the races of a place were opened from, a button of the list or the canvas, so that the focus goes back to it when
     they are closed. */
  const opener = useRef<HTMLElement | null>(null)
  const touched = useRef(false)
  const coasts = useOutlines(box, stage)

  useEffect(
    () => (box === null ? undefined : stage.attach(box, () => painterOn(canvas.current, coloursOn(box)))),
    [stage, box],
  )

  return (
    <>
      <Figures stage={stage} />
      {coasts.failed && (
        <Unreadable said={t('profile.map.noCoasts')} reading={coasts.reading} onRetry={coasts.readAgain} />
      )}
      <div className="racemap__body">
        <div className="racemap__map" ref={setBox} onPointerLeave={() => stage.leave()}>
          <canvas
            ref={canvas}
            role="img"
            /* Takes the focus when the button over it that was pressed is gone. */
            tabIndex={-1}
            aria-label={t('profile.map.said', {
              countries: t('profile.map.countries', { count: countries.filter((one) => one.runs.length > 0).length }),
              places: t('profile.map.places', { count: lit.length }),
              races: t('profile.map.races', { count: runs.length }),
            })}
            onPointerDown={(event) => {
              touched.current = event.pointerType === 'touch'
            }}
            onPointerMove={(event) => {
              if (event.pointerType !== 'touch') {
                const { left, top } = event.currentTarget.getBoundingClientRect()

                event.currentTarget.style.cursor = stage.hover(event.clientX - left, event.clientY - top) ? 'pointer' : ''
              }
            }}
            onClick={(event) => {
              const { left, top } = event.currentTarget.getBoundingClientRect()

              opener.current = event.currentTarget
              stage.press(event.clientX - left, event.clientY - top, touched.current)
            }}
          />
          <YearShown stage={stage} />
          <FarJourneys stage={stage} />
          <BackButton stage={stage} />
          <TipBox stage={stage} opener={opener} />
        </div>
        <Years stage={stage} />
        <CountryList
          stage={stage}
          onPlace={(place, pressed) => {
            opener.current = pressed
            stage.openPlace(place, true)
            box?.scrollIntoView({ block: 'nearest' })
          }}
        />
      </div>
    </>
  )
}

/** The coasts, asked for as the map comes near the screen and handed to it. Without them the lights and the list stand as
 *  they are, and the failure is said with the way to ask again. */
function useOutlines(box: HTMLElement | null, stage: Stage) {
  const [state, setState] = useState<'waiting' | 'reading' | 'failed'>('waiting')
  /* How many times they were asked for, so that asking again is a new reading. */
  const [asked, setAsked] = useState(0)

  useEffect(() => {
    if (box === null || typeof IntersectionObserver === 'undefined') {
      return
    }

    const near = new IntersectionObserver(
      (entries) => {
        if (entries.some((one) => one.isIntersecting)) {
          near.disconnect()
          loadOutlines().then(
            (outlines) => {
              stage.draw(outlines)
              setState('waiting')
            },
            () => setState('failed'),
          )
        }
      },
      { rootMargin: '600px' },
    )

    near.observe(box)

    return () => near.disconnect()
  }, [box, stage, asked])

  return {
    failed: state !== 'waiting',
    reading: state === 'reading',
    readAgain: () => {
      setState('reading')
      setAsked((was) => was + 1)
    },
  }
}
