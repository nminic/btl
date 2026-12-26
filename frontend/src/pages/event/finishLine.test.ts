import { describe, expect, it } from 'vitest'
import { finishLineOf } from './finishLine'

const many = (count: number, from = 3000, step = 60) => Array.from({ length: count }, (_, at) => from + at * step)

describe('the way to the line', () => {
  it('stands the best at the tape and the slower to the left of him, by how far behind they were', () => {
    const { places } = finishLineOf([6000, 7200, 8400], false, 800, 'desk')

    expect(places.map((one) => Math.round(one.left))).toEqual([738, 392, 46])
  })

  it('leaves the left edge to forty per cent at least, so a small difference is a small one', () => {
    const [best, next] = finishLineOf([6000, 6060], false, 1000, 'desk').places

    expect((best?.left ?? 0) - (next?.left ?? 0)).toBeCloseTo(0.01 / 0.4 * (1000 - 46 - 62), 5)
  })

  it('goes by the kilometres on a race against the clock, the most of them at the tape', () => {
    const { places, ticks } = finishLineOf([200, 150, 100], true, 800, 'desk')

    expect(places.map((one) => Math.round(one.left))).toEqual([738, 392, 46])
    expect(ticks).toEqual([])
  })

  it('stands nobody on anybody: whoever does not fit goes into the row above', () => {
    const { places, ways, height } = finishLineOf([6000, 6010, 6020, 9000], false, 800, 'desk')

    expect(places.map((one) => one.bottom)).toEqual([6, 86, 166, 6])
    expect(ways.map((one) => one.left)).toEqual([places[3]?.left, places[1]?.left, places[2]?.left])
    expect(ways.map((one) => one.bottom)).toEqual([53, 133, 213])
    expect(height).toBe(248)
  })

  it.each([
    ['desk', 14],
    ['tablet', 8],
    ['phone', 5],
  ] as const)('writes the names on a %s up to %i, and an axis over it', (band, last) => {
    const named = finishLineOf(many(last), false, 700, band)
    const bare = finishLineOf(many(last + 1), false, 700, band)

    expect([named.named, named.ticks.length]).toEqual([true, 0])
    expect([bare.named, bare.ticks.length]).toEqual([false, band === 'phone' ? 3 : 5])
  })

  it('writes fewer figures where the line has no room for them, two at the least', () => {
    const at = (width: number, band: 'phone' | 'desk') => finishLineOf(many(15), false, width, band).ticks.length

    expect([at(150, 'phone'), at(200, 'phone'), at(230, 'desk'), at(330, 'desk'), at(100, 'desk')]).toEqual([2, 3, 3, 5, 2])
  })

  it('draws the axis from the best to the left edge, in the figure itself', () => {
    const seconds = finishLineOf(many(15, 6000, 1), false, 1000, 'desk').ticks
    const kilometres = finishLineOf(Array.from({ length: 15 }, (_, at) => 100 - at), true, 1000, 'desk').ticks

    expect(seconds.map((one) => one.figure)).toEqual([6000, 6600, 7200, 7800, 8400].map((one) => expect.closeTo(one, 5)))
    expect(seconds.map((one) => Math.round(one.left))).toEqual([956, 723, 490, 257, 24])
    expect(kilometres.map((one) => one.figure)).toEqual([100, 90, 80, 70, 60].map((one) => expect.closeTo(one, 5)))
  })

  it('draws smaller circles only where many of them stand on a narrow line', () => {
    expect(finishLineOf(many(13), false, 300, 'phone').small).toBe(true)
    expect(finishLineOf(many(12), false, 300, 'phone').small).toBe(false)
    expect(finishLineOf(many(13), false, 420, 'phone').small).toBe(false)
    expect(finishLineOf(many(13), false, 300, 'phone').height % 38).toBe(12)
  })

  it('stands everybody at the tape where the best has no figure, and draws nothing for nobody', () => {
    expect(finishLineOf([0, 0], true, 800, 'desk').places.map((one) => one.left)).toEqual([738, 738])
    expect(finishLineOf([], false, 800, 'desk')).toMatchObject({ places: [], height: 8 })
  })
})
