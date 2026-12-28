import type { Place } from './atlas'
import type { Size } from './camera'
import type { Box } from './mercator'
import type { Spot } from './scene'

/** One picture as its names see it. */
export type Picture = {
  /** The places in it, the ones with the most runs first and the planned ones last. */
  spots: Spot[]
  size: Size
  /** Whether a place is named at all: with a country chosen, only the places of it. */
  shown: (spot: Spot) => boolean
  /** The buttons that stand over the map, in its pixels. No name goes under them. */
  buttons: Box[]
  /** What only the names beyond the first ones keep clear of: the year that is large over the playing. */
  over: Box[]
}

/** A picture on the way and its second. */
export type Coming = { at: number; picture: Picture }

/** How the reader has his letters, and how wide a name is in them. */
export type Letters = { letter: number; wide: (said: string) => number }

/** A name and where it begins; `y` is the middle of its height, and `side` where it stands by its light. */
export type Label = { place: Place; said: string; side: number; x: number; y: number; lit: boolean }

/** What the names do until the picture comes to rest: the first ones there and those beyond them, each with the side it
 *  stands on, and the second from which a name beyond the first ones stands to the end. */
export type Plan = { first: Map<Place, number>; beyond: Map<Place, Beyond> }

type Beyond = { side: number; from: number }

type Put = { spot: Spot; label: Label; box: Box }

/** To the right of the light, to the left, under it and over it, in the order they are tried. */
const SIDES = [0, 1, 2, 3]
/** How near to touching a name beyond the first ones may come on the way, in pixels, so that it does not blink where the
 *  frames go a little otherwise than was reckoned. */
const APART = 3

/** How many names stand with only the large lights kept clear. */
const firstOf = ({ width }: Size) => (width < 500 ? 9 : width < 800 ? 16 : 26)

function put(spot: Spot, side: number, { letter, wide }: Letters): Put {
  const said = spot.place.name
  const long = wide(said)
  const x = side === 0 ? spot.x + spot.reach + 7 : side === 1 ? spot.x - spot.reach - 7 - long : spot.x - long / 2
  const y = side === 2 ? spot.y + spot.reach + 13 * letter : side === 3 ? spot.y - spot.reach - 12 * letter : spot.y

  return {
    spot,
    label: { place: spot.place, said, side, x, y, lit: spot.lit > 0 },
    box: [x - 4, y - 8 * letter, x + long + 4, y + 8 * letter],
  }
}

const meet = (one: Box, other: Box, apart = 0) =>
  one[0] < other[2] + apart && one[2] > other[0] - apart && one[1] < other[3] + apart && one[3] > other[1] - apart

const boxOf = ({ x, y, reach }: Spot): Box => [x - reach, y - reach, x + reach, y + reach]

/** Whether a name comes so near one of these lights, its own not counted. */
const isBy = ({ box, spot }: Put, lights: Spot[], apart: number) => lights.some((one) => one !== spot && meet(box, boxOf(one), apart))

/** How far a name stands from its own light. Nearer than that to another one, it reads as the name of that one. */
function fromItsOwn({ box, spot }: Put): number {
  const own = boxOf(spot)

  return Math.max(box[0] - own[2], own[0] - box[2], box[1] - own[3], own[1] - box[3])
}

/** Inside the picture, and clear of these boxes and of these lights but its own. */
const isClear = (one: Put, { width, height }: Size, boxes: Box[], lights: Spot[], apart = 0) =>
  one.box[0] >= 0 &&
  one.box[2] <= width &&
  one.box[1] >= 2 &&
  one.box[3] <= height - 2 &&
  !boxes.some((other) => meet(one.box, other, apart)) &&
  !isBy(one, lights, apart)

/** The places whose light is far enough inside the picture to be named. */
const namedOf = ({ spots, size, shown }: Picture) =>
  spots.filter((one) => shown(one) && one.x >= 8 && one.y >= 8 && one.x <= size.width - 8 && one.y <= size.height - 8)

/** What the first names keep clear of. */
const largeOf = ({ spots }: Picture) => spots.filter((one) => one.reach > 7 || one.lit === 0)

const boxesOf = (names: Put[], more: Box[]) => [...more, ...names.map((one) => one.box)]

/** The first of these where a name has room and is by no light but its own. */
const onItsOwn = (tried: Put[], picture: Picture, boxes: Box[], apart = 0) =>
  tried.find((one) => isClear(one, picture.size, boxes, [], apart) && !isBy(one, picture.spots, fromItsOwn(one) + apart))

/**
 * THE FIRST NAMES, of the places with the most runs, as many as there always were. The buttons are asked about after all
 * of them have their room, so that a name moved off a button takes the place of no other. The small lights are asked about
 * last and for the same reason: a name that stands by the light of another place goes to a side where it stands by none,
 * and where there is no such side it stays.
 */
function firstNames(picture: Picture, letters: Letters): Put[] {
  const large = largeOf(picture)
  const fill = (standing: Put[], buttons: Box[]) => {
    const names = [...standing]
    const written = new Set(names.map((one) => one.spot))

    for (const spot of namedOf(picture).filter((one) => !written.has(one))) {
      if (names.length === firstOf(picture.size)) {
        break
      }

      const taken = boxesOf(names, buttons)
      const free = SIDES.map((side) => put(spot, side, letters)).find((one) => isClear(one, picture.size, taken, large))

      if (free !== undefined) {
        names.push(free)
      }
    }

    return names
  }
  const names = fill([], [])
  const clear = names.filter(({ box }) => !picture.buttons.some((one) => meet(box, one)))

  return apartFromOthers(clear.length === names.length ? names : fill(clear, picture.buttons), picture, letters)
}

/** One that has moved is by no light any more, so it moves once; it may leave room for another, hence again from the first. */
function apartFromOthers(names: Put[], picture: Picture, letters: Letters): Put[] {
  for (const one of names.filter((name) => isBy(name, picture.spots, fromItsOwn(name)))) {
    const others = names.filter((name) => name !== one)
    const free = onItsOwn(SIDES.map((side) => put(one.spot, side, letters)), picture, boxesOf(others, picture.buttons))

    if (free !== undefined) {
      return apartFromOthers(names.map((name) => (name === one ? free : name)), picture, letters)
    }
  }

  return names
}

/** The names of a picture at rest: the first ones, and beyond them every other that covers no light at all. */
function atRest(picture: Picture, letters: Letters): Plan {
  const names = firstNames(picture, letters)
  const plan: Plan = { first: new Map(names.map(({ label }) => [label.place, label.side])), beyond: new Map() }

  for (const spot of namedOf(picture).filter((one) => !plan.first.has(one.place))) {
    const taken = boxesOf(names, [...picture.buttons, ...picture.over])
    const free = onItsOwn(SIDES.map((side) => put(spot, side, letters)), picture, taken)

    if (free !== undefined) {
      names.push(free)
      plan.beyond.set(spot.place, { side: free.label.side, from: -Infinity })
    }
  }

  return plan
}

/** The side each name stood on in the picture before; none where the picture is at rest. */
type Before = Map<Place, number> | null

const sidesFrom = (...wished: (number | undefined)[]) => [
  ...new Set([...wished.flatMap((one) => (one === undefined ? [] : [one])), ...SIDES]),
]

/** What is named at the end of the way, as it stands in this picture: the first names there, and these beyond them. */
function lasting(
  picture: Picture,
  letters: Letters,
  first: Plan['first'],
  beyond: Plan['beyond'],
  before: Before,
  apart = 0,
): Put[] {
  const large = largeOf(picture)
  const named = namedOf(picture)
  const names: Put[] = []

  for (const spot of named.filter((one) => first.has(one.place))) {
    const taken = boxesOf(names, picture.buttons)
    const free = sidesFrom(before?.get(spot.place), first.get(spot.place))
      .map((side) => put(spot, side, letters))
      .find((one) => isClear(one, picture.size, taken, large))

    if (free !== undefined) {
      names.push(free)
    }
  }

  for (const spot of named) {
    const known = beyond.get(spot.place)

    if (known !== undefined) {
      const free = onItsOwn([put(spot, known.side, letters)], picture, boxesOf(names, [...picture.buttons, ...picture.over]), apart)

      if (free !== undefined) {
        names.push(free)
      }
    }
  }

  return names
}

/**
 * WHAT THE NAMES DO ON THE WAY TO A PICTURE AT REST (owner, 28.12.2026: „zašto se u ovoj animaciji ne ispiše veći broj
 * mesta? Npr, za Sarajevo baš ima prostora da bude lepo ispisano”).
 *
 * At rest every name stands that has room, however many they are. On the way there a name beyond the first ones comes ONCE
 * AND STAYS: it is shown from the moment after which nothing on the rest of the way takes its room.
 *
 * @param way  the pictures on the way, in the order they come
 * @param rest the one at rest, where the way ends
 */
export function planOf(way: Coming[], rest: Coming, letters: Letters): Plan {
  const plan = atRest(rest.picture, letters)
  const still = new Map(plan.beyond)
  let later = rest.at

  for (const { at, picture } of [...way].reverse()) {
    const standing = new Set(lasting(picture, letters, plan.first, still, null, APART).map((one) => one.spot.place))

    for (const [place, one] of [...still].filter(([place]) => !standing.has(place))) {
      one.from = later
      still.delete(place)
    }

    later = at
  }

  return plan
}

/**
 * The names of this picture, so many seconds after the plan was made: what is named at the end of the way, and in the room
 * that is left the first names of this moment, as many as there always were. The ones that stood in the picture before
 * keep their place and their side while they have the room, so that names do not take turns.
 */
export function namesOn(picture: Picture, letters: Letters, plan: Plan, since: number, before: Before): Label[] {
  const { first, beyond } = plan

  if (before === null) {
    return lasting(picture, letters, first, beyond, null).map((one) => one.label)
  }

  const come = new Map([...beyond].filter(([, one]) => one.from <= since))
  const names = lasting(picture, letters, first, come, before)
  const large = largeOf(picture)
  const written = new Set(names.map((one) => one.spot.place))
  const now = new Set(firstNames(picture, letters).map((one) => one.spot.place))
  const others = namedOf(picture).filter(({ place }) => !written.has(place))
  const most = firstOf(picture.size) + names.filter((one) => !first.has(one.spot.place)).length

  for (const spot of [
    ...others.filter(({ place }) => before.has(place)),
    ...others.filter(({ place }) => !before.has(place) && now.has(place)),
  ]) {
    const taken = boxesOf(names, picture.buttons)
    const tried = sidesFrom(before.get(spot.place), beyond.get(spot.place)?.side).map((side) => put(spot, side, letters))
    const own = before.has(spot.place) ? undefined : onItsOwn(tried, picture, taken)
    const free = own ?? tried.find((one) => isClear(one, picture.size, taken, large))

    if (free !== undefined && names.length < most) {
      names.push(free)
    }
  }

  return names.map((one) => one.label)
}
