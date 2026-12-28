import { meet, oneOf, type Taken, type XY } from './geometry'

/** The label of a course on the map of them all: its middle, half of its width, and what it takes. */
export type Pill = { at: XY; across: number; words: string; taken: Taken }

/** How far from every other course is far enough to be alone. */
const ALONE = 36

/** On the line itself, or just over or under it where the line has no room for it, which is a short course between its two
 *  marks. */
const BESIDE = [0, -18, 18, -28, 28]

/**
 * WHERE EACH COURSE OF THE MAP OF THEM ALL CARRIES ITS LABEL: where it runs farthest from the others, so that nobody asks
 * whose it is, and off the marks and the labels already there. A course that never runs alone carries it where the least of
 * those is covered, in its own colour.
 */
export function pillsOn(lines: readonly (readonly XY[])[], words: readonly string[], taken: readonly Taken[], [width, height]: XY): Pill[] {
  const pills: Pill[] = []

  lines.forEach((line, index) => {
    const said = oneOf(words, index)
    const across = (said.length * 7 + 14) / 2
    const others = lines.filter((one) => one !== line).flatMap((one) => one.filter((_, at) => at % 3 === 0))
    const best = line
      .filter((_, at) => at % 6 === 0)
      .flatMap((one, at, all) => BESIDE.map((off) => ({ one, off, at, all })))
      .map(({ one: [x, y], off, at, all }) => {
        const place: XY = [Math.min(width - across - 4, Math.max(across + 4, x)), Math.min(height - 26, Math.max(14, y + off))]
        const box: Taken = [place[0] - across - 1, place[1] - 11, place[0] + across + 1, place[1] + 11]
        const alone = others.reduce((least, one) => Math.min(least, Math.hypot(one[0] - place[0], one[1] - place[1])), ALONE)
        const covered = [...taken, ...pills.map((one) => one.taken)].filter((one) => meet(one, box)).length
        /* Of places as good as each other, the one nearest the middle of the course. */
        const fromTheMiddle = Math.abs(at / all.length - 0.5)

        return { at: place, taken: box, worth: alone - covered * 1000 - fromTheMiddle - Math.abs(off) * 2 }
      })
      .reduce((so, one) => (one.worth > so.worth ? one : so))

    pills.push({ at: best.at, across, words: said, taken: best.taken })
  })

  return pills
}
