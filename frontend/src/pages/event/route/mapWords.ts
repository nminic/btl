import type { MapPlace } from '../../../data/courses'
import { meet, wide, type Taken, type XY } from './geometry'

/** A name written on the map: where its middle is and where its foot. */
export type PlaceWords = { name: string; kind: MapPlace['kind']; x: number; y: number; size: number }

const SIZE: Record<MapPlace['kind'], number> = {
  town: 15,
  village: 13,
  peak: 11.5,
  suburb: 11.5,
  hamlet: 11.5,
  locality: 11.5,
}

/** From how many metres to a step of the drawing a map is of a whole countryside, where the names of fields and slopes
 *  would crowd out those of villages. */
const COUNTRYSIDE = 9

/**
 * WHICH OF THE PLACES ROUND A COURSE ARE NAMED ON ITS MAP, the most important first, as they are served: whichever fits
 * without standing on the course, on a mark or on another name (the approved draft).
 */
export function placesOn(
  places: readonly MapPlace[],
  on: (place: MapPlace) => XY,
  taken: readonly Taken[],
  [width, height]: XY,
  metersPerPixel: number,
  narrow: boolean,
): PlaceWords[] {
  const most = narrow ? 6 : metersPerPixel < COUNTRYSIDE ? 9 : 14
  const boxes = [...taken]
  const written: PlaceWords[] = []

  for (const place of places) {
    const [x, y] = on(place)
    const size = SIZE[place.kind]
    const name = place.ele === null ? place.name : `${place.name} ${place.ele}`
    const half = wide(name, size) / 2 + 4
    /* Under the name of a peak stands its mark. */
    const box: Taken = [x - half, y - size - (place.kind === 'peak' ? 8 : 2), x + half, y + 5]
    const small = (place.kind === 'locality' && metersPerPixel > COUNTRYSIDE) || (place.kind === 'peak' && narrow)
    const outside = box[0] < 4 || box[2] > width - 4 || box[1] < 4 || box[3] > height - 22

    if (written.length < most && !small && !outside && !boxes.some((one) => meet(one, box))) {
      boxes.push(box)
      written.push({ name, kind: place.kind, x, y, size })
    }
  }

  return written
}
