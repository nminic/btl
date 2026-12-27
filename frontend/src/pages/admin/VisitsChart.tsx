import { useCallback, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { formatNumber } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { scaleOf } from './visitsReckoned'

/** One bar: the quiet part from the ground up and the marked part over it. */
export type Bar = {
  key: string
  /** The day or the week in full, the head of the box over the bar. */
  title: string
  /** The same under the bar, as short as it goes. */
  tick: string
  quiet: number
  marked: number
  /** What was published then; a bar with something gets the triangle under it. */
  note: string
}

/** The names of what is drawn: the whole bar, its two parts, and the triangle (nothing where no bar has one). */
export type Words = { all: string; quiet: string; marked: string; note: string }

/** The width a chart is drawn at where nothing is laid out (a test's page). */
const NOWHERE = 640
/** Under this it is the chart of a telephone, which is lower. */
const NARROW = 500

/**
 * A BAR FOR EVERY DAY OR WEEK, IN TWO PARTS (the accepted draft `predlozi/posete/posete.html`, 27.12.2026), drawn by hand and
 * in pixels of the room it has, so that a bar is never wider than 24 of them and its lines are never stretched.
 *
 * <p>The pointer on a column, or the arrows with the chart in focus, open a box with its numbers; the box says nothing the
 * table under the chart does not, so a reader without either misses nothing. The drawing is hidden from the tree and what
 * the arrows open is said aloud.
 *
 * <p>The words in it are as large as the reader asked for, and the room they stand in grows with them (`letters`).
 */
export function VisitsChart({ label, bars, words }: { label: string; bars: readonly Bar[]; words: Words }) {
  const { locale } = useI18n()
  const [plot, { width, letters }] = useRoom()
  /* The bar the box stands over, and whether the arrows brought it there: only then is it said. */
  const [at, setAt] = useState(NONE)
  const [aloud, setAloud] = useState(false)

  const highest = Math.max(0, ...bars.map(heightOf))
  const { step, top } = scaleOf(highest)
  const written = (value: number) => formatNumber(value, locale)

  const height = width < NARROW ? 200 : 250
  const left = Math.max(30, 10 + 7 * written(top).length) * letters
  const foot = 36 * letters
  const head = 20 * letters
  const ground = height - foot
  const y = (value: number) => head + (ground - head) * (1 - value / top)
  /* A pixel short of the edge, because the box of a letter is one wider than the letter. */
  const edge = width - 1
  /* Half the number over the tallest bar, which stands beside its bar where that is the first or the last. */
  const half = 5 * letters * written(highest).length
  const column = (width - left) / Math.max(1, bars.length)
  const thick = Math.min(24, Math.max(3, column - Math.max(2, column * 0.22)))
  const every = Math.ceil((56 * letters) / column)
  const tallest = bars.findIndex((one) => heightOf(one) === highest)
  /* The day can turn, or a name be written, while a box stands open; a bar that is no longer there closes it. */
  const open = bars[at]

  const lines = (bar: Bar): [string, string][] => [
    [words.all, written(heightOf(bar))],
    [words.marked, written(bar.marked)],
    [words.quiet, written(bar.quiet)],
  ]

  const overAColumn = (event: PointerEvent<HTMLDivElement>) => {
    const on = Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left - left) / column)

    setAt(on)
    setAloud(false)
  }

  const away = () => setAt(NONE)

  const press = (event: KeyboardEvent<HTMLDivElement>) => {
    const way = WAYS[event.key]

    if (event.key === 'Escape') {
      away()
    } else if (way !== undefined) {
      event.preventDefault()

      const last = bars.length - 1

      setAt(open === undefined ? last : Math.min(last, Math.max(0, at + way)))
      setAloud(true)
    }
  }

  return (
    <div
      className="visits-chart"
      ref={plot}
      role="group"
      aria-label={label}
      tabIndex={0}
      onPointerMove={overAColumn}
      onPointerDown={overAColumn}
      /* A finger lifted off the glass leaves the chart as well, and it would take the box with it before it is read. */
      onPointerLeave={(event) => event.pointerType !== 'touch' && away()}
      onBlur={away}
      onKeyDown={press}
    >
      <svg viewBox={`0 0 ${width} ${height}`} height={height} aria-hidden="true">
        {Array.from({ length: top / step + 1 }, (_, line) => line * step).map((value) => (
          <g key={value}>
            <path className={value === 0 ? 'visits-chart__ground' : 'visits-chart__line'} d={`M${left} ${y(value) + 0.5}H${width}`} />
            <text x={left - 6} y={y(value) + 4 * letters} textAnchor="end">
              {written(value)}
            </text>
          </g>
        ))}

        {bars.map((bar, i) => {
          const x = left + column * i + (column - thick) / 2
          const middle = x + thick / 2
          const last = i === bars.length - 1

          return (
            <g key={bar.key} className={open !== undefined && i !== at ? 'visits-chart__bar visits-chart__bar--back' : 'visits-chart__bar'}>
              {bar.quiet > 0 && <path className="visits-chart__quiet" d={columnOf(x, thick, y(0), y(bar.quiet), bar.marked === 0)} />}
              {bar.marked > 0 && (
                <path
                  className="visits-chart__marked"
                  d={columnOf(x, thick, Math.max(y(heightOf(bar)) + 1, y(bar.quiet) - (bar.quiet > 0 ? 2 : 0)), y(heightOf(bar)), true)}
                />
              )}
              {bar.note !== '' && <path className="visits-chart__note" d={`M${middle} ${ground + 5}l4.5 8h-9z`} />}
              {i === tallest && highest > 0 && (
                <text className="visits-chart__top" x={Math.min(edge - half, Math.max(middle, left + half))} y={y(highest) - 6} textAnchor="middle">
                  {written(highest)}
                </text>
              )}
              {(bars.length - 1 - i) % every === 0 && (
                <text x={last && column < 40 * letters ? edge : middle} y={height - 6} textAnchor={last && column < 40 * letters ? 'end' : 'middle'}>
                  {bar.tick}
                </text>
              )}
            </g>
          )
        })}
      </svg>

      {open !== undefined && (
        <div className="visits-chart__box" aria-hidden="true" style={beside(left + column * (at + 0.5), width)}>
          <p className="visits-chart__box-title">{open.title}</p>
          {lines(open).map(([name, value]) => (
            <p key={name}>
              {name} <b>{value}</b>
            </p>
          ))}
          {open.note !== '' && <p className="visits-chart__box-note">{noted(open, words)}</p>}
        </div>
      )}
      <span className="visually-hidden" aria-live="polite">
        {aloud &&
          open !== undefined &&
          [open.title, ...lines(open).map(([name, value]) => `${name} ${value}`), noted(open, words)]
            .filter((one) => one !== '')
            .join(', ')}
      </span>
    </div>
  )
}

/** No bar. */
const NONE = -1

const WAYS: Partial<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1 }

const heightOf = (bar: Bar) => bar.quiet + bar.marked

const noted = (bar: Bar, words: Words) => (bar.note === '' ? '' : `${words.note}: ${bar.note}`)

/** A bar from `foot` up to `head`, with its upper corners rounded where it ends in the open. */
function columnOf(x: number, thick: number, foot: number, head: number, ends: boolean): string {
  const corner = ends ? Math.max(0, Math.min(4, thick / 2, foot - head)) : 0

  return `M${x} ${foot}V${head + corner}Q${x} ${head} ${x + corner} ${head}H${x + thick - corner}Q${x + thick} ${head} ${x + thick} ${head + corner}V${foot}Z`
}

/** The box on the side of the bar that has the room, and never past the edge of the chart: it is as wide as `Visits.css`
 *  says and no wider than the chart. */
function beside(middle: number, width: number) {
  return middle < width / 2
    ? { insetInlineStart: `min(${middle + 14}px, 100% - var(--visits-box))` }
    : { insetInlineEnd: `min(${width - middle + 14}px, 100% - var(--visits-box))` }
}

/** How wide the room is, and how large the letters are against the ordinary sixteen pixels. */
function useRoom() {
  const [room, setRoom] = useState({ width: NOWHERE, letters: 1 })

  const plot = useCallback((at: HTMLDivElement) => {
    const read = () => {
      const width = at.clientWidth || NOWHERE
      const letters = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1

      setRoom((was) => (was.width === width && was.letters === letters ? was : { width, letters }))
    }

    read()

    const watching = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read)

    watching?.observe(at)

    return () => watching?.disconnect()
  }, [])

  return [plot, room] as const
}
