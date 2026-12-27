import type { Kind } from './atlas'

/** Every colour the map is painted in and the property it is read from: the lengths and the unscored race from the home of
 *  the ring and of the dots (`styles/tokens.css`), the sea and the land from `RaceMap.css`. */
export const COLOUR_OF = {
  short: '--length-short',
  half: '--length-half',
  long: '--length-long',
  marathon: '--length-marathon',
  ultra: '--length-ultra',
  unscored: '--text-muted',
  sea: '--map-sea',
  depth: '--map-depth',
  land: '--map-land',
  coast: '--map-coast',
  litLand: '--map-lit-land',
  litCoast: '--map-lit-coast',
  town: '--map-town',
  name: '--text',
  plannedName: '--map-planned-name',
} as const satisfies Record<Kind, string> & Record<string, string>

export type Colour = keyof typeof COLOUR_OF

/** Red, green and blue. */
export type Rgb = [number, number, number]

/** A colour written as six digits; white for anything else, so a race is always seen. */
export function rgbOf(written: string): Rgb {
  const digits = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(written.trim())
  const [, red = 'ff', green = 'ff', blue = 'ff'] = digits ?? []

  return [parseInt(red, 16), parseInt(green, 16), parseInt(blue, 16)]
}

export const withAlpha = ([red, green, blue]: Rgb, alpha: number): string => `rgba(${red},${green},${blue},${alpha})`

/** Drawn towards white by a part. */
export const lighter = (colour: Rgb, part: number): Rgb => {
  const [red, green, blue] = colour.map((one) => Math.round(one + (255 - one) * part))

  return [red ?? 255, green ?? 255, blue ?? 255]
}

/** The colours as they stand on this element now. */
export function coloursOn(element: Element): (colour: Colour) => Rgb {
  const style = getComputedStyle(element)

  return (colour) => rgbOf(style.getPropertyValue(COLOUR_OF[colour]))
}
