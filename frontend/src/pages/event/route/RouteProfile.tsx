import { memo, useId, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { CourseLine } from '../../../data/courses'
import { formatDistance, formatElevation, formatNumber } from '../../../i18n/format'
import { useI18n } from '../../../i18n/useI18n'
import { useWidth } from '../useWidth'
import { numberedOf, oneOf, pathOf, placeAt, spaced, stepFor, wide, type XY } from './geometry'
import { DotMark, HereMark, PointMark, Words } from './marks'

/** Under the ground of the profile: the room for the kilometres. */
const FOOT = 24

/** The least heights a profile shows, so that a flat course is drawn flat and not as mountains. */
const LEAST_RISE = 120

/** How far a finger goes along the profile before it moves the reader and not the page. */
const ALONG = 6

/** What a profile is drawn by: where each kilometre and each height comes to. */
type Scales = { height: number; right: number; low: number; high: number; x: (km: number) => number; y: (ele: number) => number }

function scalesOf(line: CourseLine, width: number, narrow: boolean): Scales {
  const heights = line.line.map((one) => one.ele)
  const height = narrow ? 150 : 190
  const top = narrow ? 32 : 34
  const low = Math.floor((Math.min(...heights) - 8) / 50) * 50
  const high = Math.max(Math.max(...heights) + 6, low + LEAST_RISE)

  return {
    height,
    right: width,
    low,
    high,
    x: (km) => (km / line.lengthKm) * width,
    y: (ele) => height - FOOT - ((ele - low) / (high - low)) * (height - FOOT - top),
  }
}

/**
 * THE HEIGHTS OF A COURSE, AND THE WAY ALONG IT: the reader moves over it with a mouse, a finger or the arrows of a
 * keyboard and is told the kilometre, the height and what is next, and the same golden dot goes along the map.
 *
 * What is moved is a slider of the browser's own, which nobody sees and a screen reader reads: it says where he is in words
 * (`aria-valuetext`). The pointer is answered by the box round it and not by the slider, because a finger that goes down
 * the page over a profile must go on moving the page (`touch-action: pan-y`), and one that only passes must move nothing.
 */
export function RouteProfile({
  line,
  colour,
  name,
  km,
  said,
  narrow,
  onMove,
}: {
  line: CourseLine
  colour: string
  /** The race, which the slider is named by. */
  name: string
  km: number
  /** Where the reader is, in words. */
  said: string
  narrow: boolean
  onMove: (km: number) => void
}) {
  const { t } = useI18n()
  const box = useRef<HTMLDivElement>(null)
  const slider = useRef<HTMLInputElement>(null)
  const width = useWidth(box, 900)
  const scales = useMemo(() => scalesOf(line, width, narrow), [line, width, narrow])
  const [finger, setFinger] = useState<{ from: XY; along: boolean } | null>(null)
  const here = placeAt(line.line, km)
  const [x, y] = [scales.x(km), scales.y(here.ele)]

  const moveTo = ({ clientX }: PointerEvent, over: HTMLElement) => {
    const { left, width: across } = over.getBoundingClientRect()

    onMove(Math.min(1, Math.max(0, (clientX - left) / across)) * line.lengthKm)
  }

  return (
    <div
      className="route-profile"
      ref={box}
      onPointerDown={(event) => {
        if (event.pointerType === 'touch') {
          setFinger({ from: [event.clientX, event.clientY], along: false })
        } else {
          moveTo(event, event.currentTarget)
          event.preventDefault()
          slider.current?.focus({ preventScroll: true })
        }
      }}
      onPointerMove={(event) => {
        if (event.pointerType !== 'touch') {
          moveTo(event, event.currentTarget)
        } else if (finger !== null) {
          const [across, down] = [Math.abs(event.clientX - finger.from[0]), Math.abs(event.clientY - finger.from[1])]
          const along = finger.along || (across > ALONG && across > down)

          if (along) {
            setFinger({ ...finger, along })
            moveTo(event, event.currentTarget)
          }
        }
      }}
      onPointerUp={(event) => {
        /* A tap goes to the place tapped. One that became a move of the page was taken over by the browser before this. */
        if (finger !== null) {
          moveTo(event, event.currentTarget)
          setFinger(null)
        }
      }}
      onPointerCancel={() => setFinger(null)}
    >
      <svg viewBox={`0 0 ${width} ${scales.height}`} style={{ '--ratio': `${width} / ${scales.height}` }} aria-hidden="true">
        <TheHeights line={line} colour={colour} scales={scales} narrow={narrow} />
        <path className="route-profile__here" d={`M${x} 0V${scales.height - FOOT}`} />
        <HereMark at={[x, y]} />
      </svg>
      <input
        ref={slider}
        type="range"
        min={0}
        /* Tenths of a kilometre, and the finish wherever between two of them it is. */
        max={Math.ceil(line.lengthKm * 10)}
        step={1}
        value={Math.min(Math.ceil(line.lengthKm * 10), Math.round(km * 10))}
        aria-label={t('event.route.place', { race: name })}
        aria-valuetext={said}
        onChange={(event) => onMove(Math.min(line.lengthKm, Number(event.target.value) / 10))}
      />
    </div>
  )
}

const TheHeights = memo(function TheHeights({
  line,
  colour,
  scales: { height, right, low, high, x, y },
  narrow,
}: {
  line: CourseLine
  colour: string
  scales: Scales
  narrow: boolean
}) {
  const { locale } = useI18n()
  const shade = useId()
  const foot = height - FOOT
  const ground = line.line.map(({ km, ele }): XY => [x(km), y(ele)])
  const lines = stepFor([50, 100, 200, 500, 1000], (y(low) - y(high)) / (high - low), 30)
  const heights = Array.from({ length: Math.ceil((high - 4) / lines) - Math.floor(low / lines) - 1 }, (_, at) => (Math.floor(low / lines) + 1 + at) * lines).filter(
    (one) => y(one) <= foot - (narrow ? 30 : 16),
  )
  const every = stepFor(
    [1, 2, 5, 10, 20, 50, 100],
    right / line.lengthKm,
    narrow ? 44 : 60,
  )
  const last = formatDistance(line.lengthKm, locale, 1)
  const kilometres = Array.from({ length: Math.ceil(line.lengthKm / every) }, (_, at) => at * every).filter(
    (km) => km === 0 || x(km) + 12 < right - wide(last, 12),
  )
  const r = narrow ? 8 : 9
  /* On a telephone they are smaller before they are left out: there is room for so many as a course has. */
  const small = narrow ? 6 : 7
  const room = (count: number, radius: number, between: number) => (count - 1) * (2 * radius + between) <= right - 2 * radius - 2
  const { numbered, dots } = numberedOf(line.points, (count) => room(count, small, 1))
  const [radius, between] = room(numbered.length, r, 3) ? [r, 3] : [small, 1]
  const across = spaced(
    numbered.map(({ point }) => x(point.km)),
    2 * radius + between,
    radius + 1,
    right - radius - 1,
  )

  return (
    <g style={{ '--lane': colour }}>
      <defs>
        <linearGradient id={shade} x1="0" y1="0" x2="0" y2="1">
          <stop className="route-profile__shade" offset="0" />
          <stop className="route-profile__shade route-profile__shade--low" offset="1" />
        </linearGradient>
      </defs>
      <path d={`${pathOf([[0, foot], ...ground, [right, foot]])}Z`} fill={`url(#${shade})`} />
      {line.climb !== null && <Climb line={line} climb={line.climb} foot={foot} right={right} x={x} y={y} under />}
      <path className="route-profile__line" d={pathOf(ground)} />
      {line.climb !== null && <Climb line={line} climb={line.climb} foot={foot} right={right} x={x} y={y} />}
      {heights.map((one) => (
        <g key={one}>
          <path className="route-profile__height" d={`M0 ${y(one)}H${right}`} />
          <Words x={right - 2} y={y(one) - 4} size={11.5} anchor="end" kind="height">
            {formatElevation(one, locale)}
          </Words>
        </g>
      ))}
      {kilometres.map((km) => (
        <g key={km}>
          <path className="route-profile__tick" d={`M${x(km)} ${foot}v4`} />
          <text className="route-profile__km" x={x(km)} y={height - 5} fontSize={12} textAnchor={km === 0 ? 'start' : 'middle'}>
            {formatNumber(km, locale)}
          </text>
        </g>
      ))}
      <path className="route-profile__tick" d={`M${right - 0.5} ${foot}v4`} />
      <text className="route-profile__km route-profile__km--last" x={right} y={height - 5} fontSize={12} textAnchor="end">
        {last}
      </text>
      <path className="route-profile__foot" d={`M0 ${foot}H${right}`} />
      {dots.map(({ id, kind, km }) => (
        <DotMark key={id} kind={kind} at={[x(km), y(placeAt(line.line, km).ele)]} />
      ))}
      {numbered.map(({ point: { id, kind, km }, number }, at) => {
        const place = placeAt(line.line, km)
        const [mark, down] = [oneOf(across, at), radius + 2]

        return (
          <g key={id}>
            {/* From its mark, moved off the next one where it had to be, to the very place on the course. */}
            <path className="route-profile__point" d={`M${mark} ${down + radius}L${x(km)} ${down + radius + 9}V${y(place.ele)}`} />
            <PointMark kind={kind} number={number} at={[mark, down]} r={radius} />
          </g>
        )
      })}
    </g>
  )
})

/** The longest climb: the ground under it, and over the line of the course its own, with how much of it there is. */
function Climb({
  line,
  climb: { gainM, fromKm, toKm },
  foot,
  right,
  x,
  y,
  under = false,
}: {
  line: CourseLine
  climb: NonNullable<CourseLine['climb']>
  foot: number
  right: number
  x: Scales['x']
  y: Scales['y']
  under?: boolean
}) {
  const { locale } = useI18n()
  const up = [
    placeAt(line.line, fromKm),
    ...line.line.filter((one) => one.km > fromKm && one.km < toKm),
    placeAt(line.line, toKm),
  ].map(({ km, ele }): XY => [x(km), y(ele)])

  if (under) {
    return <path className="route-profile__climb-ground" d={`${pathOf([[x(fromKm), foot], ...up, [x(toKm), foot]])}Z`} />
  }

  return (
    <>
      <path className="route-profile__climb" d={pathOf(up)} />
      <Words x={Math.max(28, Math.min(right - 32, (x(fromKm) + x(toKm)) / 2))} y={foot - 8} size={12.5} kind="end">
        {`+${formatElevation(gainM, locale)}`}
      </Words>
    </>
  )
}
