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

/** What the names do until the picture comes to rest: the first ones there and those beyond them, and the second until which
 *  a name may stand otherwise than it will at the end. */
export type Plan = { first: Map<Place, Stands>; beyond: Map<Place, Stands>; loose: number }

/** The side a name has at rest, and the second from which it stands there to the end. */
type Stands = { side: number; from: number }

type Put = { spot: Spot; label: Label; box: Box }

/** To the right of the light, to the left, under it and over it, in the order they are tried. */
const SIDES = [0, 1, 2, 3]
/** And after those aslant: over the light and then under it, where the name begins at the light, or ends at it. */
const ASLANT = [4, 5, 6, 7]
/** How far into the room about another a name may come on the way, in pixels, so that it does not blink where the frames go
 *  a little otherwise than was reckoned. Letters do not touch by it: that room is wider. */
const APART = -2

/** How many names stand with only the large lights kept clear. */
const firstOf = ({ width }: Size) => (width < 500 ? 9 : width < 800 ? 16 : 26)

function put(spot: Spot, side: number, { letter, wide }: Letters): Put {
  const said = spot.place.name
  const long = wide(said)
  /* Aslant it begins beside the light, and beside the middle of a large one, not at its far end. */
  const aside = Math.min(spot.reach, 8)
  const aslant = side % 2 === 0 ? spot.x + aside : spot.x - aside - long
  const x =
    side === 0 ? spot.x + spot.reach + 7 : side === 1 ? spot.x - spot.reach - 7 - long : side < 4 ? spot.x - long / 2 : aslant
  const y =
    side < 2 ? spot.y : side === 2 || side > 5 ? spot.y + spot.reach + 13 * letter : spot.y - spot.reach - 12 * letter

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

  return apartFromOthers(clear.length === names.length ? names : fill(clear, picture.buttons), SIDES, picture, letters)
}

/** The names with this one instead of that. */
const instead = (names: Put[], one: Put, that: Put) => names.map((name) => (name === that ? one : name))

/** These names, with every one that is by the light of another place on such a side where it is not. One that has moved is by
 *  no light any more, so it moves once; it may leave room for another, hence again from the first. */
function apartFromOthers(names: Put[], sides: number[], picture: Picture, letters: Letters): Put[] {
  for (const one of names.filter((name) => isBy(name, picture.spots, fromItsOwn(name)))) {
    const others = names.filter((name) => name !== one)
    const free = onItsOwn(sides.map((side) => put(one.spot, side, letters)), picture, boxesOf(others, picture.buttons))

    if (free !== undefined) {
      return apartFromOthers(instead(names, free, one), sides, picture, letters)
    }
  }

  return names
}

/** The names with one more, of this place, where a single name stands in its way and has another side to go to; the same
 *  names where there is none such. */
function withRoomMade(names: Put[], spot: Spot, picture: Picture, letters: Letters): Put[] {
  const boxes = [...picture.buttons, ...picture.over]

  for (const side of [...SIDES, ...ASLANT]) {
    const one = put(spot, side, letters)
    const [inTheWay, second] = names.filter((name) => meet(name.box, one.box))

    if (inTheWay !== undefined && second === undefined && onItsOwn([one], picture, boxes) !== undefined) {
      const others = names.filter((name) => name !== inTheWay)
      const tried = [...SIDES, ...ASLANT].map((other) => put(inTheWay.spot, other, letters))
      const free = onItsOwn(tried, picture, boxesOf([...others, one], boxes))

      if (free !== undefined) {
        return [...instead(names, free, inTheWay), one]
      }
    }
  }

  return names
}

/**
 * The names of a picture at rest: the first ones, and beyond them every other that is by no light but its own. The places
 * aslant are asked about when nothing more has room on the four sides, and a name is moved for another one last of all, so
 * that both add names and take none away.
 */
function atRest(picture: Picture, letters: Letters): Plan {
  let names = firstNames(picture, letters)
  const first = new Set(names.map((one) => one.spot))
  const nameless = () => {
    const written = new Set(names.map((one) => one.spot))

    return namedOf(picture).filter((one) => !written.has(one))
  }
  const fill = (sides: number[]) => {
    for (const spot of nameless()) {
      const taken = boxesOf(names, [...picture.buttons, ...picture.over])
      const free = onItsOwn(sides.map((side) => put(spot, side, letters)), picture, taken)

      names = free === undefined ? names : [...names, free]
    }
  }

  fill(SIDES)
  names = apartFromOthers(names, ASLANT, picture, letters)

  for (const one of names.filter((name) => isBy(name, picture.spots, fromItsOwn(name)))) {
    const others = names.filter((name) => name !== one)
    const made = withRoomMade(others, one.spot, picture, letters)

    names = made === others ? names : made
  }

  /* A name that is moved leaves room behind it, so all of it is asked again until nothing comes. */
  for (let before = 0; before < names.length; ) {
    before = names.length
    fill([...SIDES, ...ASLANT])

    for (const spot of nameless()) {
      names = withRoomMade(names, spot, picture, letters)
    }
  }

  const [there, beyond] = [names.filter((one) => first.has(one.spot)), names.filter((one) => !first.has(one.spot))]

  return {
    first: new Map(there.map(({ label }) => [label.place, { side: label.side, from: -Infinity }])),
    beyond: new Map(beyond.map(({ label }) => [label.place, { side: label.side, from: -Infinity }])),
    loose: 0,
  }
}

/** The side each name stood on in the picture before; none where the picture is at rest. */
type Before = Map<Place, number> | null

const sidesFrom = (...wished: (number | undefined)[]) => [
  ...new Set([...wished.flatMap((one) => (one === undefined ? [] : [one])), ...SIDES]),
]

/** These names on the sides they have at rest, the first ones before those beyond them, where each has its room there. The
 *  ones that stand already have theirs. */
function standing(picture: Picture, letters: Letters, { first, beyond }: Pick<Plan, 'first' | 'beyond'>, loose: Put[], apart: number): Put[] {
  const large = largeOf(picture)
  const named = namedOf(picture)
  const names: Put[] = []

  for (const spot of named) {
    const known = first.get(spot.place)
    const one = known && put(spot, known.side, letters)

    if (one !== undefined && isClear(one, picture.size, boxesOf(names, picture.buttons), large, apart)) {
      names.push(one)
    }
  }

  for (const spot of named) {
    const known = beyond.get(spot.place)
    const taken = boxesOf([...names, ...loose], [...picture.buttons, ...picture.over])
    const one = known && onItsOwn([put(spot, known.side, letters)], picture, taken, apart)

    if (one !== undefined) {
      names.push(one)
    }
  }

  return names
}

/** What is named at the end of the way, as it stands in the picture at rest. A first name goes to another side where the page
 *  has put something over its own since the plan was made. */
function atTheEnd(picture: Picture, letters: Letters, { first, beyond }: Plan): Put[] {
  const large = largeOf(picture)
  const names: Put[] = []

  for (const spot of namedOf(picture)) {
    const known = first.get(spot.place)
    const taken = boxesOf(names, picture.buttons)
    const tried = known === undefined ? [] : sidesFrom(known.side).map((side) => put(spot, side, letters))
    const free = tried.find((one) => isClear(one, picture.size, taken, large))

    if (free !== undefined) {
      names.push(free)
    }
  }

  return [...names, ...standing(picture, letters, { first: new Map(), beyond }, names, 0)]
}

/** The same letters, with every name measured once: the whole way asks about each of them many times. */
function measuredOnce({ letter, wide }: Letters): Letters {
  const known = new Map<string, number>()

  return {
    letter,
    wide: (said) => {
      const long = known.get(said) ?? wide(said)

      known.set(said, long)

      return long
    },
  }
}

/** The first names that have no room on their own side in this picture, each on the first other one where it has. */
function onOtherSides(picture: Picture, letters: Letters, staying: Plan['first'], all: Plan['first']): Put[] {
  const large = largeOf(picture)
  const own = standing(picture, letters, { first: staying, beyond: new Map() }, [], 0)
  const there = new Set(own.map((one) => one.spot))
  const names: Put[] = []

  for (const spot of namedOf(picture).filter((one) => all.has(one.place) && !there.has(one))) {
    const taken = boxesOf([...own, ...names], picture.buttons)
    const free = SIDES.map((side) => put(spot, side, letters)).find((one) => isClear(one, picture.size, taken, large))

    if (free !== undefined) {
      names.push(free)
    }
  }

  return names
}

/**
 * WHAT THE NAMES DO ON THE WAY TO A PICTURE AT REST (owner, 28.12.2026: „zašto se u ovoj animaciji ne ispiše veći broj
 * mesta? Npr, za Sarajevo baš ima prostora da bude lepo ispisano”).
 *
 * At rest every name stands that has room, however many they are. On the way there a name COMES ONCE AND STAYS, on the side
 * it has at rest: it is shown there from the moment after which nothing on the rest of the way takes its room. So no name
 * goes over to another side as the picture stops.
 *
 * @param way   the pictures on the way, in the order they come
 * @param rest  the one at rest, where the way ends
 * @param loose until which second the first names may stand elsewhere, which is while the years play
 */
export function planOf(way: Coming[], rest: Coming, asked: Letters, loose = 0): Plan {
  const letters = measuredOnce(asked)
  const plan = { ...atRest(rest.picture, letters), loose }
  const [first, beyond] = [new Map(plan.first), new Map(plan.beyond)]
  let later = rest.at

  for (const { at, picture } of [...way].reverse()) {
    const placesOf = (names: Put[]) => new Set(names.map((one) => one.spot.place))
    /* While they may stand elsewhere the first names have their room before any beyond them. */
    const elsewhere = at < loose ? onOtherSides(picture, letters, first, plan.first) : []
    const there = placesOf(standing(picture, letters, { first, beyond }, elsewhere, 0))

    for (const names of [first, beyond]) {
      for (const [place, one] of [...names].filter(([place]) => !there.has(place))) {
        one.from = later
        names.delete(place)
      }
    }

    later = at
  }

  return plan
}

/**
 * The names of this picture, so many seconds after the plan was made: what is named at the end of the way, on the side it
 * has there. In the room that is left the first names of this moment, as many as there always were, while the years play;
 * and otherwise what stood in the picture before and will stand nowhere else. Those keep their side while they have the
 * room, so that names do not take turns.
 */
export function namesOn(picture: Picture, letters: Letters, plan: Plan, since: number, before: Before): Label[] {
  const large = largeOf(picture)

  if (before === null) {
    return atTheEnd(picture, letters, plan).map((one) => one.label)
  }

  const come = (names: Plan['first']) => new Map([...names].filter(([, one]) => one.from <= since))
  const names = standing(picture, letters, { first: come(plan.first), beyond: come(plan.beyond) }, [], APART)
  const written = new Set(names.map((one) => one.spot.place))
  const now = new Set(firstNames(picture, letters).map((one) => one.spot.place))
  const others = namedOf(picture).filter(({ place }) => !written.has(place))
  const most = firstOf(picture.size) + names.filter((one) => !plan.first.has(one.spot.place)).length
  const sideOf = (place: Place) => (plan.first.get(place) ?? plan.beyond.get(place))?.side
  const isLoose = since < plan.loose

  for (const spot of [
    ...others.filter(({ place }) => before.has(place)),
    ...others.filter(({ place }) => isLoose && !before.has(place) && now.has(place)),
  ]) {
    const [was, will] = [before.get(spot.place), sideOf(spot.place)]
    const taken = boxesOf(names, picture.buttons)
    const sides = isLoose || will === undefined ? sidesFrom(was, will) : was === will ? [will] : []
    const tried = sides.map((side) => put(spot, side, letters))
    const own = was === undefined ? onItsOwn(tried, picture, taken) : undefined
    const free = own ?? tried.find((one) => isClear(one, picture.size, taken, large))

    if (free !== undefined && names.length < most) {
      names.push(free)
    }
  }

  return names.map((one) => one.label)
}
