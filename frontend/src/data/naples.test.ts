import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { placeName, placesLike, type Place } from './places'
import { townShown } from './townShown'

/** Naples of Italy is „Napulj” in Serbian and „Naples” in English (owner, 28.12.2026, V157). */
const towns: Place[] = JSON.parse(readFileSync(join(process.cwd(), 'src', 'test', 'mock', 'places.json'), 'utf-8'))

describe('Naples of Italy', () => {
  it('has the name of each language, and the Naples of America keeps its own', () => {
    const written = (mark: number) =>
      towns.filter((town) => town[0] === mark).map((town) => [town[2], placeName(town, 'sr'), placeName(town, 'en')])

    expect(written(3172394)).toEqual([['IT', 'Napulj', 'Naples']])
    expect(written(4165565)).toEqual([['US', 'Naples', 'Naples']])
  })

  it.each(['napulj', 'naples'])('is found by „%s”', (typed) => {
    expect(placesLike(towns, typed).map((town) => town[0])).toContain(3172394)
  })

  it('is written by its country, whichever name a typed town arrived under', () => {
    expect(townShown('Naples', 'IT', 'sr')).toBe('Napulj')
    expect(townShown('Napulj', 'IT', 'en')).toBe('Naples')
  })
})
