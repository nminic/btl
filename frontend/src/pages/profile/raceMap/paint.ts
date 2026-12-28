import type { Atlas, Kind } from './atlas'
import type { Camera, Size } from './camera'
import { lighter, withAlpha, type Colour, type Rgb } from './colours'
import type { Label } from './names'
import type { Outline, Outlines } from './outlines'
import { lightAt, lightSize, litBy, type Moment, type Spot } from './scene'

/** Everything one picture is drawn from. */
export type View = {
  atlas: Atlas
  outlines: Outlines
  /** How many borders a country is away from the nearest he ran in; none for one farther than three. */
  hops: Map<string, number>
  camera: Camera
  size: Size
  /** How much larger than usual the reader has his letters. */
  letter: number
  moment: Moment
  /** The country chosen in the list; the lights of the others are dimmed. */
  chosen: string | null
  spots: Spot[]
  labels: Label[]
}

export type Painter = {
  /** How wide a name is drawn. */
  wide: (said: string, letter: number) => number
  resize: (size: Size, density: number) => void
  draw: (view: View) => void
}

/** How strongly the land is drawn, by how many borders away it is. */
const LAND = [0.95, 0.8, 0.55, 0.4]
const FAR_LAND = 0.3
/** How long a light flashes as it is lit, and its ring runs out, in seconds. */
const FLASH = 0.6
const RING = 0.9
const FONT = 'system-ui, "Segoe UI", sans-serif'
const ROUND = Math.PI * 2

/**
 * THE MAP DRAWN ON A CANVAS, over the approved drawing „Svetla" (owner, 28.12.2026): the countries, brighter the nearer
 * they are to the ones he ran in and the more he ran there; a glow around every place; a light for every run in the colour
 * of its length, turning like the seeds of a sunflower so that many of them stay countable; and rings for what is planned.
 *
 * The glows are added together on a canvas of their own and laid over at once, so that many places beside each other do
 * not burn into white.
 *
 * @returns nothing where the browser gives no drawing, and the list beside the map says all of it
 */
export function painterOn(canvas: HTMLCanvasElement | null, colour: (name: Colour) => Rgb): Painter | null {
  const pen = canvas?.getContext('2d') ?? null
  const halo = document.createElement('canvas')
  const haloPen = halo.getContext('2d')

  if (pen === null || haloPen === null) {
    return null
  }

  const paths = new Map<Outline, Path2D>()
  const widths = new Map<string, number>()
  const sprites = new Map<string, HTMLCanvasElement>()
  let density = 1

  function pathOf(outline: Outline): Path2D {
    const made = paths.get(outline) ?? new Path2D()

    if (!paths.has(outline)) {
      for (const ring of outline.rings) {
        ring.forEach(([x, y], at) => made[at === 0 ? 'moveTo' : 'lineTo'](x, y))

        made.closePath()
      }

      paths.set(outline, made)
    }

    return made
  }

  /** A soft round spot, drawn once for each colour. */
  function sprite(name: string, stops: [number, string][]): HTMLCanvasElement {
    const made = sprites.get(name) ?? document.createElement('canvas')

    if (!sprites.has(name)) {
      made.width = 64
      made.height = 64

      const own = made.getContext('2d')

      /* A browser that has given all the canvases it will draws the map without this glow. */
      if (own !== null) {
        fill(own, [32, 32, 0, 32, 32, 32], 64, 64, stops)
      }

      sprites.set(name, made)
    }

    return made
  }

  const flash = (kind: Kind) =>
    sprite(`flash ${kind}`, [
      [0, '#fff'],
      [0.13, withAlpha(lighter(colour(kind), 0.67), 0.95)],
      [0.26, withAlpha(colour(kind), 0.55)],
      [0.55, withAlpha(colour(kind), 0.13)],
      [1, withAlpha(colour(kind), 0)],
    ])

  const glow = (name: Kind | 'town') =>
    sprite(`glow ${name}`, [
      [0, withAlpha(colour(name), 1)],
      [0.35, withAlpha(colour(name), 0.42)],
      [1, withAlpha(colour(name), 0)],
    ])

  function sea(pen: CanvasRenderingContext2D, { width, height }: Size) {
    pen.setTransform(density, 0, 0, density, 0, 0)
    fill(pen, [width / 2, height / 2, 0, width / 2, height / 2, Math.max(width, height) * 0.7], width, height, [
      [0, withAlpha(colour('sea'), 1)],
      [1, withAlpha(colour('depth'), 1)],
    ])
  }

  function darkEdges(pen: CanvasRenderingContext2D, { width, height }: Size) {
    fill(
      pen,
      [width / 2, height / 2, Math.min(width, height) * 0.42, width / 2, height / 2, Math.hypot(width, height) * 0.56],
      width,
      height,
      [
        [0, withAlpha(colour('depth'), 0)],
        [1, withAlpha(colour('depth'), 0.92)],
      ],
    )
  }

  return {
    /* Kept, because every name is asked about with every frame. */
    wide(said, letter) {
      const key = `${letter} ${said}`
      const known = widths.get(key)

      if (known !== undefined) {
        return known
      }

      pen.font = fontOf(letter)

      const { width } = pen.measureText(said)

      widths.set(key, width)

      return width
    },

    resize(size, dots) {
      density = dots
      pen.canvas.width = Math.round(size.width * dots)
      pen.canvas.height = Math.round(size.height * dots)
      halo.width = Math.ceil(size.width / 2)
      halo.height = Math.ceil(size.height / 2)
    },

    draw(view) {
      sea(pen, view.size)
      land(pen, view, density, pathOf, colour)
      darkEdges(pen, view.size)
      glows(pen, haloPen, view, glow)

      for (const spot of view.spots.filter((one) => one.lit > 0 && isNear(one, view.size))) {
        lights(pen, spot, view, flash, colour)
      }

      planned(pen, view, colour)
      names(pen, view, colour)
    },
  }
}

type Circles = [number, number, number, number, number, number]

function shade(pen: CanvasRenderingContext2D, circles: Circles, stops: [number, string][]): CanvasGradient {
  const made = pen.createRadialGradient(...circles)

  stops.forEach(([at, colour]) => made.addColorStop(at, colour))

  return made
}

function fill(pen: CanvasRenderingContext2D, circles: Circles, width: number, height: number, stops: [number, string][]) {
  pen.fillStyle = shade(pen, circles, stops)
  pen.fillRect(0, 0, width, height)
}

const isNear = ({ x, y }: Spot, { width, height }: Size) => x > -60 && y > -60 && x < width + 60 && y < height + 60

const strength = (view: View, country: string, dimmed: number) =>
  view.chosen === null || view.chosen === country ? 1 : dimmed

function land(
  pen: CanvasRenderingContext2D,
  view: View,
  density: number,
  pathOf: (outline: Outline) => Path2D,
  colour: (name: Colour) => Rgb,
) {
  const { camera, size, moment } = view
  const [across, down] = [size.width / 2 / camera.scale, size.height / 2 / camera.scale]
  const scale = camera.scale * density
  const hopsOf = (code: string) => view.hops.get(code) ?? 9
  const seen = [...view.outlines]
    .filter(
      ([, { whole }]) =>
        whole[0] < camera.x + across &&
        whole[2] > camera.x - across &&
        whole[1] < camera.y + down &&
        whole[3] > camera.y - down,
    )
    /* The bright ones last, so that a dark neighbour does not draw over their border. */
    .sort(([left], [right]) => hopsOf(right) - hopsOf(left))

  pen.setTransform(
    scale,
    0,
    0,
    scale,
    (size.width / 2 - camera.x * camera.scale) * density,
    (size.height / 2 - camera.y * camera.scale) * density,
  )
  pen.lineJoin = 'round'

  for (const [code, outline] of seen) {
    const path = pathOf(outline)
    const lit = litIn(view.atlas, code, moment)

    pen.globalAlpha = LAND[hopsOf(code)] ?? FAR_LAND
    pen.fillStyle = withAlpha(colour('land'), 1)
    pen.fill(path)
    pen.lineWidth = 0.8 / camera.scale
    pen.strokeStyle = withAlpha(colour('coast'), 1)
    pen.stroke(path)

    if (lit > 0) {
      const bright = strength(view, code, 0.45)

      pen.globalAlpha = (0.22 + 0.3 * lit) * bright
      pen.fillStyle = withAlpha(colour('litLand'), 1)
      pen.fill(path)
      pen.globalAlpha = (0.3 + 0.45 * lit) * bright
      pen.lineWidth = (view.chosen === code ? 2 : 1.1) / camera.scale
      pen.strokeStyle = withAlpha(colour('litCoast'), 1)
      pen.stroke(path)
    }
  }

  pen.setTransform(density, 0, 0, density, 0, 0)
  pen.globalAlpha = 1
}

/** How bright a country he ran in is: by the number of runs there, coming up softly as the first of them is lit. */
export function litIn(atlas: Atlas, code: string, moment: Moment): number {
  const runs = atlas.countries.find((one) => one.code === code)?.runs ?? []
  const lit = litBy(runs, moment)

  if (lit === 0) {
    return 0
  }

  const coming = moment.playing ? Math.min(1, (moment.second - Math.min(...runs.map((run) => run.at))) / 0.7) : 1

  return coming * (0.45 + 0.55 * Math.min(1, Math.log(1 + lit) / Math.log(60)))
}

function glows(
  pen: CanvasRenderingContext2D,
  halo: CanvasRenderingContext2D,
  view: View,
  glow: (name: Kind | 'town') => HTMLCanvasElement,
) {
  halo.setTransform(1, 0, 0, 1, 0, 0)
  halo.clearRect(0, 0, halo.canvas.width, halo.canvas.height)
  halo.scale(0.5, 0.5)
  halo.globalCompositeOperation = 'lighter'

  for (const { place, x, y, reach, lit } of view.spots.filter((one) => one.lit > 0)) {
    const [first] = place.runs
    const alone = lit === 1 && first !== undefined
    const wide = alone ? Math.max(20, reach * 9) : (reach + 8) * 5.4

    halo.globalAlpha = (alone ? 1 : Math.min(0.8, 0.3 + lit / 70)) * strength(view, place.country, 0.3)
    halo.drawImage(glow(alone ? first.kind : 'town'), x - wide / 2, y - wide / 2, wide, wide)
  }

  pen.globalCompositeOperation = 'lighter'
  pen.globalAlpha = 0.6
  pen.drawImage(halo.canvas, 0, 0, view.size.width, view.size.height)
  pen.globalCompositeOperation = 'source-over'
  pen.globalAlpha = 1
}

function lights(
  pen: CanvasRenderingContext2D,
  spot: Spot,
  view: View,
  flash: (kind: Kind) => HTMLCanvasElement,
  colour: (name: Colour) => Rgb,
) {
  const { moment } = view
  const bright = strength(view, spot.place.country, 0.3)
  const large = lightSize(spot)

  spot.place.runs.slice(0, spot.lit).forEach((run, at) => {
    const [x, y] = lightAt(spot, at)
    const since = moment.playing ? moment.second - run.at : RING

    if (since < FLASH) {
      const wide = spot.lit === 1 ? (1 + 2 * (1 - since / FLASH)) * Math.max(20, large * 9) : 26

      pen.globalCompositeOperation = 'lighter'
      pen.globalAlpha = (1 - since / FLASH) * bright
      pen.drawImage(flash(run.kind), x - wide / 2, y - wide / 2, wide, wide)
      pen.globalCompositeOperation = 'source-over'
    }

    pen.globalAlpha = bright
    pen.fillStyle = withAlpha(lighter(colour(run.kind), 0.22), 1)
    pen.beginPath()
    pen.arc(x, y, large, 0, ROUND)
    pen.fill()

    if (at === spot.lit - 1 && since < RING) {
      pen.globalAlpha = (1 - since / RING) * 0.9
      pen.strokeStyle = withAlpha(colour(run.kind), 1)
      pen.lineWidth = 1.6
      pen.beginPath()
      pen.arc(spot.x, spot.y, spot.reach + 4 + since * 30, 0, ROUND)
      pen.stroke()
    }
  })

  pen.globalAlpha = 1
}

/** A ring where he plans to run: whole at a place he has not run in, dashed around the lights of one he has. */
function planned(pen: CanvasRenderingContext2D, view: View, colour: (name: Colour) => Rgb) {
  if (!view.moment.end) {
    return
  }

  pen.strokeStyle = withAlpha(colour('name'), 1)

  for (const { place, x, y, reach, lit } of view.spots.filter((one) => one.place.planned.length > 0)) {
    pen.globalAlpha = (lit > 0 ? 0.65 : 0.95) * strength(view, place.country, 0.3)
    pen.lineWidth = lit > 0 ? 1.2 : 1.6
    pen.setLineDash(lit > 0 ? [3, 3] : [])
    pen.beginPath()
    pen.arc(x, y, lit > 0 ? Math.max(6.5, reach + 4) : 4.5, 0, ROUND)
    pen.stroke()
  }

  pen.setLineDash([])
  pen.globalAlpha = 1
}

const fontOf = (letter: number) => `600 ${12.5 * letter}px ${FONT}`

function names(pen: CanvasRenderingContext2D, { labels, letter }: View, colour: (name: Colour) => Rgb) {
  pen.font = fontOf(letter)
  pen.textBaseline = 'middle'
  pen.lineJoin = 'round'
  pen.strokeStyle = withAlpha(colour('depth'), 0.88)
  pen.lineWidth = 4

  for (const { said, x, y, lit } of labels) {
    pen.strokeText(said, x, y)
    pen.fillStyle = withAlpha(colour(lit ? 'name' : 'plannedName'), 1)
    pen.fillText(said, x, y)
  }
}
