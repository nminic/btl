import type { PointKind } from '../../../data/courses'
import type { XY } from './geometry'

/**
 * THE MARKS OF A COURSE, the same on the map, over the profile and in the list, so that one is found by the other: food and
 * drink is a white disc, a control a dark square and anything else a dark diamond, each with its number, the start an
 * arrow and the finish a chequered flag. Told apart by shape and number, never by colour alone.
 */
export function PointMark({ kind, number, at: [x, y], r }: { kind: PointKind; number: number; at: XY; r: number }) {
  return (
    <g className={kind === 'aid' ? 'route-mark route-mark--aid' : 'route-mark'}>
      {kind === 'aid' ? (
        <circle cx={x} cy={y} r={r} />
      ) : (
        <rect
          x={x - r + 1}
          y={y - r + 1}
          width={2 * r - 2}
          height={2 * r - 2}
          rx={3}
          transform={kind === 'other' ? `rotate(45 ${x} ${y})` : undefined}
        />
      )}
      {/* Three figures are as wide as two. */}
      <text x={x} y={y + r * (number > 99 ? 0.3 : 0.4)} fontSize={r * (number > 99 ? 0.88 : 1.2)}>
        {number}
      </text>
    </g>
  )
}

/** A point there is no room to number (`numberedOf`). */
export function DotMark({ kind, at: [x, y] }: { kind: PointKind; at: XY }) {
  return <circle className={kind === 'aid' ? 'route-dot route-dot--aid' : 'route-dot'} cx={x} cy={y} r={3} />
}

export function StartMark({ at: [x, y], r }: { at: XY; r: number }) {
  const s = r / 9

  return (
    <g className="route-mark">
      <circle cx={x} cy={y} r={r} />
      <path d={`M${x - 2.8 * s} ${y - 4.4 * s}L${x + 4.6 * s} ${y}L${x - 2.8 * s} ${y + 4.4 * s}Z`} />
    </g>
  )
}

const FIELDS = [0, 1, 2, 3].flatMap((across) => [0, 1, 2, 3].flatMap((down) => ((across + down) % 2 ? [[across, down] as const] : [])))

export function FinishMark({ at: [x, y], r }: { at: XY; r: number }) {
  const field = (2 * r - 3) / 4

  return (
    <g className="route-mark route-mark--finish">
      <rect x={x - r} y={y - r} width={2 * r} height={2 * r} rx={3} />
      {FIELDS.map(([across, down]) => (
        <rect
          key={`${across}${down}`}
          className="route-mark__field"
          x={x - r + 1.5 + across * field}
          y={y - r + 1.5 + down * field}
          width={field}
          height={field}
        />
      ))}
    </g>
  )
}

/** Where the reader is: the same golden dot on the map and on the profile. */
export function HereMark({ at: [x, y] }: { at: XY }) {
  return (
    <g className="route-here">
      <circle className="route-here__glow" cx={x} cy={y} r={13} />
      <circle cx={x} cy={y} r={7} />
    </g>
  )
}

/** Words written on a drawing, with an edge round every letter that keeps them read over anything. */
export function Words({
  x,
  y,
  size,
  anchor = 'middle',
  kind,
  children,
}: {
  x: number
  y: number
  size: number
  anchor?: 'start' | 'middle' | 'end'
  kind?: string
  children: string
}) {
  return (
    <text className={kind === undefined ? 'route-words' : `route-words route-words--${kind}`} x={x} y={y} textAnchor={anchor} fontSize={size}>
      {children}
    </text>
  )
}
