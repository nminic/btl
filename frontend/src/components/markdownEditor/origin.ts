import type { Node } from 'prosemirror-model'

/*
 * WHAT A TEXT WAS WRITTEN AS, KEPT BESIDE WHAT THE EDITOR HOLDS OF IT.
 *
 * The editor holds a text as blocks and writes it out again, and two different writings can say the
 * same thing (one star or two blanks more, a table padded into columns). So a text that only passed
 * through the editor used to come back with every paragraph written anew, and a legal page would show
 * a difference in a section nobody touched. Since 23.12.2026 each block is written the way it was
 * written for as long as it still says what it said: the writer changes one place, and one place of
 * the text changes.
 *
 * Asked by what a block HOLDS (`Node.eq`) and not by which object it is, so a word typed and taken
 * back, by hand or by an undo, leaves the text exactly as it was.
 */

/** One block of the text as it was handed in: what the editor holds of it, the characters it was
 *  written with, and what stood between it and the next one (or the end of the text). */
export type Written = { node: Node; source: string; after: string }

/** The whole text as it was handed in: what stood before its first block, and its blocks. */
export type Origin = { lead: string; blocks: readonly Written[] }

/** Which of the old pieces a piece stands for, and whether it still says exactly what that one said. */
export type Place = { at: number; same: boolean }

/**
 * For each of the pieces that are there now, the one of the pieces that were there it stands for, or
 * nothing where it is new.
 *
 * Read from both ends first, because a change is nearly always in one place and everything before it
 * and after it is where it was; then the others that say what one of them said, wherever they are; and
 * last the ones that changed, each paired with the piece that followed the one before it, if that
 * piece is still free and is of the same kind. Asked of the blocks of a text, of the rows of a table
 * and of the cells of a row alike.
 *
 * Two pieces may say the same and be written in two ways, so of the ones in the middle those that can
 * be only one are found first, and then the rest, each as the one nearest to where it is expected: as
 * far from the piece before it as it is now. Taken as the first of the equal ones, a table that nobody
 * touched was given the writing of the same table above it, and the one above, in which a letter had
 * been typed, lost its own.
 */
export function placed(now: readonly Node[], then: readonly Node[]): (Place | null)[] {
  const places: (Place | null)[] = now.map(() => null)
  const free = new Set(then.keys())
  const put = (index: number, at: number, same: boolean) => {
    places[index] = { at, same }
    free.delete(at)
  }

  for (const [index, node] of now.entries()) {
    const other = then[index]

    if (other === undefined || !node.eq(other)) {
      break
    }

    put(index, index, true)
  }

  for (const [back, node] of now.toReversed().entries()) {
    const at = then.length - 1 - back
    const other = then[at]

    if (other === undefined || !free.has(at) || !node.eq(other)) {
      break
    }

    put(now.length - 1 - back, at, true)
  }

  for (const alone of [true, false]) {
    for (const [index, node] of now.entries()) {
      const equal = places[index] === null ? [...free].filter((at) => then[at]?.eq(node)) : []

      if (alone && equal.length !== 1) {
        continue
      }

      const before = places.findLastIndex((place, other) => other < index && place !== null)
      const expected = index - before + (places[before]?.at ?? before)
      const [at] = equal.toSorted((left, right) => Math.abs(left - expected) - Math.abs(right - expected))

      if (at !== undefined) {
        put(index, at, true)
      }
    }
  }

  let last = -1

  for (const [index, node] of now.entries()) {
    const next = last + 1

    if (places[index] === null && free.has(next) && then[next]?.type === node.type) {
      put(index, next, false)
    }

    last = places[index]?.at ?? last
  }

  return places
}

/**
 * The characters each block of a text was written with, given how many lines each of them took.
 *
 * Every line that is not blank belongs to a block and every blank one stands between two
 * (`blocksOf` in `markdownText.ts`), so the lines are dealt out in order. Worked out here and not in
 * that reading, because the reading is downloaded by every visitor and only the editor asks this.
 */
export function sourcesOf(text: string, takes: readonly number[]): { lead: string; pieces: Omit<Written, 'node'>[] } {
  const full: { from: number; to: number }[] = []
  let offset = 0

  for (const line of text.split('\n')) {
    if (line.trim() !== '') {
      full.push({ from: offset, to: offset + line.length })
    }

    offset += line.length + 1
  }

  let used = 0
  const spans = takes.map((lines) => {
    const own = full.slice(used, used + lines)

    used += lines

    return { from: Math.min(...own.map((line) => line.from)), to: Math.max(...own.map((line) => line.to)) }
  })

  return {
    lead: text.slice(0, spans[0]?.from ?? text.length),
    pieces: spans.map(({ from, to }, index) => ({
      source: text.slice(from, to),
      after: text.slice(to, spans[index + 1]?.from ?? text.length),
    })),
  }
}
