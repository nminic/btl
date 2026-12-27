import { memo, useMemo, useRef, type ReactNode } from 'react'
import type { CourseLine, MapFrames, MapPlace } from '../../../data/courses'
import { formatDistance, formatElevation } from '../../../i18n/format'
import { intlTag } from '../../../i18n/intlTag'
import { useI18n } from '../../../i18n/useI18n'
import { useWidth } from '../useWidth'
import { sideBySide } from './beside'
import { arrowsAlong, evenly, frameRound, heightOf, movedApart, numberedOf, oneOf, onto, pathOf, placeAt, round, spotFor, type Frame, type Taken, type XY } from './geometry'
import { MapCredit } from './MapCredit'
import { placesOn } from './mapWords'
import { DotMark, FinishMark, HereMark, PointMark, StartMark, Words } from './marks'
import { pillsOn } from './pills'
import { isALoop } from './routes'

/** How large a map is drawn where the server has no picture for it yet: as large as the picture will be. */
const WIDE = { width: 700, height: 470 }
const NARROW = { width: 326, height: 300 }

/** How long the line at the foot of a map may be that says how far a kilometre is. */
const SCALES_M = [20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50]

function frameOf(maps: MapFrames | null, lines: readonly CourseLine[], narrow: boolean): Frame {
  if (maps !== null) {
    return narrow ? maps.narrow : maps.wide
  }

  const { width, height } = narrow ? NARROW : WIDE

  return frameRound(
    lines.map((one) => one.line),
    width,
    height,
  )
}

/**
 * THE GROUND A COURSE IS DRAWN ON: the picture of the map where the server has one, for the race that is looked at and for
 * the width of this screen alone, and an empty ground of the same size where it has not, so that nothing moves when the
 * picture comes. Everything that is not the picture is drawn over it by whoever asks for it.
 */
function Ground({
  frame,
  label,
  width,
  children,
}: {
  frame: Frame
  label: string
  width: number
  children: ReactNode
}) {
  return (
    <>
      <div className="route-map__ground" style={{ '--ratio': `${frame.width} / ${frame.height}` }}>
        {frame.url !== null && <img src={frame.url} width={frame.width} height={frame.height} alt="" />}
        <svg viewBox={`0 0 ${width} ${heightOf(frame, width)}`} role="img" aria-label={label}>
          {children}
        </svg>
      </div>
      {frame.url !== null && <MapCredit />}
    </>
  )
}

function Scale({ frame, width, narrow }: { frame: Frame; width: number; narrow: boolean }) {
  const { locale } = useI18n()
  const metres = (frame.metersPerPixel * frame.width) / width
  const long = SCALES_M.find((one) => one / metres <= (narrow ? 80 : 120)) ?? oneOf(SCALES_M, -1)
  const foot = heightOf(frame, width) - 14
  const path = `M14 ${foot - 5}V${foot}H${14 + long / metres}V${foot - 5}`

  return (
    <g>
      <path className="route-map__scale route-map__scale--under" d={path} />
      <path className="route-map__scale" d={path} />
      <Words x={14 + long / metres / 2} y={foot - 6} size={11.5}>
        {long < 1000 ? formatElevation(long, locale) : formatDistance(long / 1000, locale, 0)}
      </Words>
    </g>
  )
}

function Places({
  places,
  frame,
  width,
  taken,
  narrow,
}: {
  places: readonly MapPlace[]
  frame: Frame
  width: number
  taken: readonly Taken[]
  narrow: boolean
}) {
  const metres = (frame.metersPerPixel * frame.width) / width
  /* Room for the scale at the foot. */
  const scale: Taken = [0, heightOf(frame, width) - 42, 150, heightOf(frame, width)]
  const written = placesOn(places, onto(frame, width), [...taken, scale], [width, heightOf(frame, width)], metres, narrow)

  return written.map(({ name, kind, x, y, size }) => (
    <g key={`${name}${x}`}>
      <Words x={x} y={kind === 'peak' ? y - 6 : y} size={size} kind={kind}>
        {name}
      </Words>
      {kind === 'peak' && <path className="route-map__peak" d={`M${x - 3.5} ${y}L${x} ${y - 5.5}L${x + 3.5} ${y}Z`} />}
    </g>
  ))
}

/** Every so many places of a line, the box round it. */
const boxesAlong = (line: readonly XY[], every: number, across: number): Taken[] =>
  line.filter((_, at) => at % every === 0).map((one) => round(one, across))

/**
 * ONE COURSE ON THE MAP: its line in the colour its lane has, which way it is run, its points by number, the start and the
 * finish by name, the other courses of the event as dotted lines, and where the reader is.
 */
export function RouteMap({
  line,
  others,
  places,
  colour,
  label,
  km,
  timed,
  narrow,
}: {
  line: CourseLine
  others: readonly CourseLine[]
  places: readonly MapPlace[]
  colour: string
  label: string
  /** How far from the start the reader stands. */
  km: number
  /** Whether the race is run to a limit, so that where the course ends is not where he will. */
  timed: boolean
  narrow: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const frame = useMemo(() => frameOf(line.maps, [line], narrow), [line, narrow])
  const width = useWidth(box, frame.width)

  return (
    <div className="route-map" ref={box}>
      <Ground frame={frame} label={label} width={width}>
        <TheCourse line={line} others={others} places={places} colour={colour} timed={timed} narrow={narrow} frame={frame} width={width} />
        {/* Where there is no way along the course (`heights`), he stands nowhere until he goes to a place from the list. */}
        {(line.heights || km > 0) && <HereMark at={onto(frame, width)(placeAt(line.line, km))} />}
      </Ground>
    </div>
  )
}

/** Drawn once for a course and a width, and not at every step of the reader along it. */
const TheCourse = memo(function TheCourse({
  line,
  others,
  places,
  colour,
  timed,
  narrow,
  frame,
  width,
}: {
  line: CourseLine
  others: readonly CourseLine[]
  places: readonly MapPlace[]
  colour: string
  timed: boolean
  narrow: boolean
  frame: Frame
  width: number
}) {
  const { t } = useI18n()
  const on = onto(frame, width)
  const height = heightOf(frame, width)
  const drawn = line.line.map(on)
  const way = pathOf(drawn)
  const [start, finish] = [on(placeAt(line.line, 0)), on(placeAt(line.line, line.lengthKm))]
  const r = narrow ? 9 : 10
  const loop = isALoop(line)
  const drawnBy = numberedOf(line.points, (count) => count <= (narrow ? 26 : 48))
  const numbered = movedApart(drawnBy.numbered.map(({ point }) => on(point)), 2 * r + 1, [start, finish])
  const under = boxesAlong(evenly(drawn, 5), 1, 5)
  const marks = [...[...numbered, start, finish].map((one) => round(one, r + 4)), ...drawnBy.dots.map((one) => round(on(one), 4))]
  const last = timed ? t('event.route.end') : t('event.route.finish')
  const ends: { at: XY; words: string }[] = loop
    ? [{ at: finish, words: timed ? t('event.route.start') : t('event.route.startAndFinish') }]
    : [
        { at: start, words: t('event.route.start') },
        { at: finish, words: last },
      ]
  const spots = ends.reduce<ReturnType<typeof spotFor>[]>(
    (so, { at, words }) => [...so, spotFor(at, words, 13, under, [...marks, ...so.map((one) => one.taken)], [width, height])],
    [],
  )

  return (
    <g>
      {others.map((one) => (
        <path key={one.raceId} className="route-map__other" d={pathOf(one.line.map(on))} />
      ))}
      <path className="route-map__line route-map__line--under" d={way} />
      <path className="route-map__line" d={way} style={{ '--lane': colour }} />
      {arrowsAlong(drawn, narrow ? 84 : 120).map(({ at: [x, y], turn }) => (
        <path
          key={`${x} ${y}`}
          className="route-map__arrow"
          d="M-4.2 -5.4L6 0L-4.2 5.4L-2 0Z"
          transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn})`}
        />
      ))}
      <Places places={places} frame={frame} width={width} taken={[...under, ...marks, ...spots.map((one) => one.taken)]} narrow={narrow} />
      {!loop && <StartMark at={start} r={r} />}
      <FinishMark at={finish} r={r} />
      {drawnBy.dots.map((one) => (
        <DotMark key={one.id} kind={one.kind} at={on(one)} />
      ))}
      {drawnBy.numbered.map(({ point: { id, kind }, number }, at) => (
        <PointMark key={id} kind={kind} number={number} at={oneOf(numbered, at)} r={r} />
      ))}
      {ends.map(({ words }, at) => {
        const spot = oneOf(spots, at)

        return (
          <Words key={words} x={spot.x} y={spot.y} size={13} anchor={spot.anchor} kind="end">
            {words}
          </Words>
        )
      })}
      <Scale frame={frame} width={width} narrow={narrow} />
    </g>
  )
})

/** One of the courses drawn together: its line, its colour here and what its label says. */
export type Shown = { line: CourseLine; colour: string; short: string }

/** Starts and finishes that stand on one another are one mark. */
const TOGETHER = 14

/**
 * EVERY COURSE OF THE EVENT ON ONE MAP, side by side where they share a road (`beside.ts`), each with a label in its own
 * colour where it runs alone.
 */
export const AllRoutesMap = memo(function AllRoutesMap({
  shown,
  maps,
  places,
  label,
  narrow,
}: {
  shown: readonly Shown[]
  maps: MapFrames | null
  places: readonly MapPlace[]
  label: string
  narrow: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const { locale, t } = useI18n()
  const lines = shown.map((one) => one.line)
  const frame = frameOf(maps, lines, narrow)
  const width = useWidth(box, frame.width)
  const height = heightOf(frame, width)
  const on = onto(frame, width)
  const gap = narrow ? 3.6 : 4.6
  const drawn = sideBySide(
    lines.map((one) => one.line.map(on)),
    gap,
  )
  const under = drawn.flatMap((one) => boxesAlong(one, 6, 7))
  const ends: { at: XY; starts: string[]; finish: boolean }[] = []
  const endAt = (at: XY) => {
    const found = ends.find((one) => Math.hypot(one.at[0] - at[0], one.at[1] - at[1]) < TOGETHER)
    const end = found ?? { at, starts: [], finish: false }

    if (found === undefined) {
      ends.push(end)
    }

    return end
  }

  for (const { line, short } of shown) {
    endAt(on(placeAt(line.line, line.lengthKm))).finish = true
    endAt(on(placeAt(line.line, 0))).starts.push(short)
  }

  const marks = ends.map((one) => round(one.at, 11))
  const list = new Intl.ListFormat(intlTag(locale))
  const named = ends.flatMap((end) => {
    const words = end.finish
      ? end.starts.length === 0
        ? t('event.route.finish')
        : t('event.route.startAndFinish')
      : t('event.route.startOf', { which: list.format(end.starts) })

    return narrow && !end.finish ? [] : [{ ...spotFor(end.at, words, 13, under, marks, [width, height]), words }]
  })
  const pills = pillsOn(
    drawn,
    shown.map((one) => one.short),
    [...marks, ...named.map((one) => one.taken)],
    [width, height],
  )

  return (
    <div className="route-map" ref={box}>
      <Ground frame={frame} label={label} width={width}>
        {drawn.map((one, at) => (
          <path key={oneOf(lines, at).raceId} className="route-map__together route-map__together--under" d={pathOf(one)} style={{ '--gap': gap }} />
        ))}
        {drawn.map((one, at) => (
          <path key={oneOf(lines, at).raceId} className="route-map__together" d={pathOf(one)} style={{ '--gap': gap, '--lane': oneOf(shown, at).colour }} />
        ))}
        <Places
          places={places}
          frame={frame}
          width={width}
          taken={[...under, ...marks, ...named.map((one) => one.taken), ...pills.map((one) => one.taken)]}
          narrow={narrow}
        />
        {pills.map(({ at: [x, y], across, words }, index) => (
          <g key={oneOf(lines, index).raceId} className="route-pill" style={{ '--lane': oneOf(shown, index).colour }}>
            <rect x={x - across} y={y - 10} width={2 * across} height={20} rx={10} />
            <text x={x} y={y + 4.3} fontSize={12}>
              {words}
            </text>
          </g>
        ))}
        {ends.map(({ at, finish }) => (finish ? <FinishMark key={at.join()} at={at} r={9} /> : <StartMark key={at.join()} at={at} r={8} />))}
        {named.map(({ x, y, anchor, words }) => (
          <Words key={words} x={x} y={y} size={13} anchor={anchor} kind="end">
            {words}
          </Words>
        ))}
        <Scale frame={frame} width={width} narrow={narrow} />
      </Ground>
    </div>
  )
})
