import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TOWNS } from '../../../test/aMap'
import { must } from '../../../test/at'
import { SQUARES } from '../../../test/aMap'
import { mercator } from './mercator'
import { hopsFrom, outlinesOf, type Outlines, type Written } from './outlines'

const FILE = 'src/pages/profile/raceMap/outlines.json'
const written: Written = JSON.parse(readFileSync(FILE, 'utf-8'))
const DRAWN = outlinesOf(written)

/** Whether a point is inside a country, by how many of its borders a line to the east crosses. */
function holds(outlines: Outlines, code: string, longitude: number, latitude: number): boolean {
  const y = mercator(latitude)
  let inside = false

  for (const ring of outlines.get(code)?.rings ?? []) {
    for (let at = 0; at < ring.length; at += 2) {
      const [x1, y1] = [must(ring[at], 'ring at'), must(ring[at + 1], 'ring at 1')]
      const [x2, y2] = [must(ring[(at + 2) % ring.length], 'ring at 2 ring.length'), must(ring[(at + 3) % ring.length], 'ring at 3 ring.length')]

      if (y1 > y !== y2 > y && longitude < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) {
        inside = !inside
      }
    }
  }

  return inside
}

describe('the outlines the generator wrote', () => {
  it('put every town of the cases into its own country and into no other', () => {
    for (const { name, country, longitude, latitude } of Object.values(TOWNS)) {
      const found = [...DRAWN.keys()].filter((code) => holds(DRAWN, code, longitude, latitude))

      expect(found, name).toEqual([country])
    }
  })

  it('draw Kosovo as a part of Serbia, with no border inside it and no country of its own', () => {
    const cities: [string, number, number][] = [
      ['Priština', 21.17, 42.66],
      ['Prizren', 20.74, 42.21],
      ['Kosovska Mitrovica', 20.87, 42.89],
    ]

    for (const [city, longitude, latitude] of cities) {
      expect([...DRAWN.keys()].filter((code) => holds(DRAWN, code, longitude, latitude)), city).toEqual(['RS'])
    }

    expect(must(written.RS, 'written.RS')).toHaveLength(2)
    expect(must(written.RS, 'written.RS')[0].split(' ').sort()).toEqual(['AL', 'BA', 'BG', 'HR', 'HU', 'ME', 'MK', 'RO'])
    expect(Object.keys(written).filter((code) => !/^[A-Z]{2}$/.test(code))).toEqual([])
    expect(Object.keys(written)).not.toContain('XK')
  })

  it('name a neighbour in both directions, and only a country that is drawn', () => {
    for (const [code, { touches }] of DRAWN) {
      for (const other of touches) {
        expect(DRAWN.get(other)?.touches, `${code} and ${other}`).toContain(code)
      }
    }
  })
})

describe('one country made ready to be drawn', () => {
  const squares = outlinesOf(SQUARES)

  it('walks the steps into points, the latitude as the map draws it', () => {
    expect(squares.get('HR')?.rings).toEqual([
      [14, mercator(43), 18, mercator(43), 18, mercator(46.5), 14, mercator(46.5)],
    ])
    expect(squares.get('HR')?.touches).toEqual(['RS', 'AT'])
    expect(squares.get('US')?.touches).toEqual([])
  })

  it('takes an island close to the mainland into the picture of the country and leaves a far one out', () => {
    const { main, whole } = must(squares.get('RS'), 'squares.get RS')

    expect(main).toEqual([18.8, mercator(46.2), 24.5, mercator(41.8)])
    expect(whole).toEqual([18.8, mercator(46.2), 50.5, mercator(10)])
  })

  it('counts the borders to the nearest country he ran in, up to three', () => {
    expect([...hopsFrom(['HR'], squares)]).toEqual([
      ['HR', 0],
      ['RS', 1],
      ['AT', 1],
      ['DE', 2],
      ['FR', 3],
    ])
    expect(hopsFrom(['HR', 'FR'], squares).get('DE')).toBe(1)
    expect([...hopsFrom(['XX'], squares)]).toEqual([['XX', 0]])
  })
})

describe('the asking for the file', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('happens once in a visit, and once more after a failure', async () => {
    const answers = [new Response('', { status: 503 }), Response.json(SQUARES)]
    const asked = vi.fn(async (_: string) => must(answers.shift(), 'answers.shift'))

    vi.stubGlobal('fetch', asked)

    const { loadOutlines } = await import('./outlines')

    await expect(loadOutlines()).rejects.toThrow('503')

    const [first, second] = await Promise.all([loadOutlines(), loadOutlines()])

    expect(first.size).toBe(Object.keys(SQUARES).length)
    expect(second).toBe(first)
    expect(asked).toHaveBeenCalledTimes(2)
    expect(asked.mock.calls[0]?.[0]).toMatch(/outlines.*json/)
  })
})
