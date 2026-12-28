import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { placeName, placesLike, type Place } from './places'

/**
 * The nine Croatian towns whose English names carried the Icelandic Eth (owner, 28.12.2026, V156): both portals
 * write the Croatian name, with the letter D with stroke, and the search finds each by it, typed with that letter or
 * as „dj".
 */
const towns: Place[] = JSON.parse(readFileSync(join(process.cwd(), 'src', 'test', 'mock', 'places.json'), 'utf-8'))

const NINE: [number, string][] = [
  [3202109, 'Đelekovec'],
  [3195069, 'Đulovac'],
  [3200963, 'Đurđekovec'],
  [3200962, 'Đurđenovac'],
  [3200943, 'Đurmanec'],
  [3191249, 'Satnica Đakovačka'],
  [3191126, 'Selci Đakovački'],
  [3189351, 'Sveti Đurađ'],
  [3189350, 'Sveti Đurđ'],
]

describe.each(NINE)('the town %i, %s', (mark, name) => {
  it('is written the same on both portals', () => {
    const written = towns
      .filter((one) => one[0] === mark)
      .map((town) => [placeName(town, 'sr'), placeName(town, 'en')])

    expect(written).toEqual([[name, name]])
  })

  it.each([name.toLowerCase(), name.toLowerCase().replaceAll('\u0111', 'dj')])('is found by „%s"', (typed) => {
    expect(placesLike(towns, typed).map((town) => town[0])).toContain(mark)
  })
})
