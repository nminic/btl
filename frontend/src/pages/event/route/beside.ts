import { evenly, heading, oneOf, type XY } from './geometry'

/** How far one place of a line is from the next, in the drawing. */
const STEP = 2

/** How near a line of another course has to run to be run beside, and how much of its direction it has to share. */
const NEAR = 4
const ALIKE = 0.7

/** What a list of numbers is when each is the average of itself and `reach` of them on both sides. */
function smoothed(of: readonly number[], reach: number): number[] {
  const sums = [0]

  for (const one of of) {
    sums.push(oneOf(sums, -1) + one)
  }

  return of.map((_, at) => {
    const from = Math.max(0, at - reach)
    const to = Math.min(of.length, at + reach + 1)

    return (oneOf(sums, to) - oneOf(sums, from)) / (to - from)
  })
}

const smoothedLine = (of: readonly XY[], reach: number): XY[] => {
  const xs = smoothed(of.map(([x]) => x), reach)
  const ys = smoothed(of.map(([, y]) => y), reach)

  return xs.map((x, at) => [x, oneOf(ys, at)])
}

/**
 * THE COURSES OF ONE EVENT DRAWN TOGETHER, SIDE BY SIDE WHERE THEY SHARE A ROAD, so that each can be followed by its own
 * colour from its start to the finish.
 *
 * Where lines run together each is moved across the road by its place among them. The first of them says which side is
 * which, so a course that runs the same road the other way keeps to its own side. How far a line is moved, and which way
 * across is, change slowly along it: read off one place at a time they turned over at every bend, and near the finish,
 * where all of them meet, the lines tied themselves into a knot. At the two ends nothing is moved, so all of them come to
 * the one start and the one finish.
 *
 * @param gap from the middle of one line to the middle of the next
 */
export function sideBySide(lines: readonly (readonly XY[])[], gap: number): XY[][] {
  const fine = lines.map((line) => smoothedLine(evenly(line, STEP), 3))
  const ways = fine.map((line) => line.map((_, at) => heading(line, at, 5)))
  const cells = fine.map((line) => {
    const found = new Map<string, number[]>()

    line.forEach(([x, y], at) => {
      const cell = `${Math.floor(x / NEAR)},${Math.floor(y / NEAR)}`

      found.set(cell, [...(found.get(cell) ?? []), at])
    })

    return found
  })

  /* Which way the course `other` goes where `at` stands beside it: 1 the same way, -1 the other way, 0 not beside it. */
  const besides = (other: number, [x, y]: XY, way: XY): -1 | 0 | 1 => {
    const [column, row] = [Math.floor(x / NEAR), Math.floor(y / NEAR)]

    for (let across = -1; across <= 1; across += 1) {
      for (let down = -1; down <= 1; down += 1) {
        for (const at of oneOf(cells, other).get(`${column + across},${row + down}`) ?? []) {
          const place = oneOf(oneOf(fine, other), at)
          const its = oneOf(oneOf(ways, other), at)
          const alike = its[0] * way[0] + its[1] * way[1]

          if (Math.hypot(place[0] - x, place[1] - y) < NEAR && Math.abs(alike) > ALIKE) {
            return alike > 0 ? 1 : -1
          }
        }
      }
    }

    return 0
  }

  return fine.map((line, one) => {
    const moves = line.map((place, at) => {
      const way = oneOf(oneOf(ways, one), at)
      const together = fine.map((_, other) => (other === one ? 1 : besides(other, place, way)))
      const count = together.filter((which) => which !== 0).length
      const before = together.slice(0, one).filter((which) => which !== 0).length
      const side = oneOf(together.filter((which) => which !== 0), 0)

      return side * (before - (count - 1) / 2) * gap
    })
    const calm = smoothed(smoothed(moves, 9), 9)

    return smoothedLine(
      line.map(([x, y], at): XY => {
        const [across, down] = heading(line, at, 8)
        const nearAnEnd = Math.min(1, at / 8, (line.length - 1 - at) / 8)
        const move = oneOf(calm, at) * nearAnEnd

        return [x - down * move, y + across * move]
      }),
      2,
    )
  })
}
