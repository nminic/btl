import { blocksOf } from '../../components/markdownText'
import { at } from '../../test/at'
import { differences, linesOfPieces, stretchesOf, type Line } from './pageDiff'
import { SLOW } from '../../test/slow'
import { vi } from 'vitest'

/* Several cases here read the whole portal or every page of it: up to 2,8 of the five seconds a case has by default,
   on the runner of 26.12.2026 (`test/slow.ts`). */
vi.setConfig({ testTimeout: SLOW })

/*
 * THE GENERATOR OF THE REVIEW OF PR 1008 (PR 1008, rec-1008), as a property of the package. Its reader is its own, not
 * the comparison's: it says of every word of a text the kind of part it is drawn in and whether it begins that part or a
 * line, and it asks that both texts be read off the shown lines and that no folded line be drawn otherwise in the two.
 */

let seed = 5
const next = (under: number): number => {
  seed = (seed * 48271) % 2147483647

  return Math.floor((seed / 2147483647) * under)
}
const pick = <T>(some: readonly T[]): T => at(some, next(some.length))

const WORDS = ['Rok', 'rok', 'član', 'clan', 'Član', 'je', 'do', '30', '60', 'dana.', 'dana', 'trke', '**trke**', '[pravila](https://a.rs)', '[pravila](https://b.rs)', 'i', 'u', 'ligi.', '*ligi.*']
const phrase = (): string => Array.from({ length: 1 + next(5) }, () => pick(WORDS)).join(' ')
const several = (line: (index: number) => string, most: number): string => Array.from({ length: 1 + next(most) }, (_, index) => line(index)).join('\n')

function part(): string {
  switch (next(12)) {
    case 0:
      return `### ${phrase()}`
    case 1:
      return several(() => `- ${phrase()}`, 4)
    case 2:
      return several((index) => `${String(index + 1)}. ${phrase()}`, 4)
    case 3:
      return `| a | b |\n|---|---|\n${several(() => `| ${phrase()} | ${phrase()} |`, 3)}`
    case 4:
      return '---'
    case 5:
    case 6:
      return `${phrase()}\n${phrase()}`
    default:
      return phrase()
  }
}

const text = (): string => Array.from({ length: 1 + next(6) }, part).join('\n\n')

/** One thing done to a text, as somebody at an editor or a keyboard does it. */
function changed(one: string): string {
  const words = [...one.matchAll(/\S+/g)]
  const parts = one.split('\n\n')
  const lines = one.split('\n')
  const word = words.length === 0 ? undefined : pick(words)
  const cut = (from: number, length: number, put: string) => one.slice(0, from) + put + one.slice(from + length)
  const somewhere = (found: RegExp, put: () => string): string => {
    const all = [...one.matchAll(found)]

    if (all.length === 0) {
      return one
    }

    const here = pick(all)

    return cut(here.index, here[0].length, put())
  }

  switch (next(11)) {
    case 0:
      return word === undefined ? one : cut(word.index, word[0].length, pick(WORDS))
    case 1:
      return word === undefined ? one : cut(word.index, 0, `${pick(WORDS)} `)
    case 2:
      return somewhere(/\S+[^\S\n]*/g, () => '')
    case 3:
      return somewhere(/\n\n+/g, () => pick(['\n', ' ', '\n\n\n', '\n \n']))
    case 4:
      return somewhere(/(?<=\S)[ \n](?=\S)/g, () => pick(['\n', '\n\n']))
    case 5:
      return parts.toSpliced(next(parts.length), 1).join('\n\n')
    case 6:
      return parts.toSpliced(next(parts.length + 1), 0, part()).join('\n\n')
    case 7:
      return lines.toSpliced(next(lines.length), 1).join('\n')
    case 8:
      return lines.toSpliced(next(lines.length + 1), 0, pick([phrase(), `- ${phrase()}`, `2. ${phrase()}`, ''])).join('\n')
    case 9: {
      const index = next(lines.length)
      const line = at(lines, index)

      return lines.toSpliced(index, 1, /^(- |\d+\. )/.test(line) ? pick([line.replace(/^(- |\d+\. )/, ''), line.replace(/^(- |\d+\. )/, '7. ')]) : `- ${line}`).join('\n')
    }
    default: {
      const index = next(lines.length)
      const line = at(lines, index)

      return lines.toSpliced(index, 1, /^#/.test(line) ? line.replace(/^#+ /, '') : `### ${line}`).join('\n')
    }
  }
}

type Drawn = { word: string; kind: string; part: boolean; line: boolean }

function drawn(of: string): Drawn[] {
  const full = of.split('\n').filter((one) => one.trim() !== '')
  const roles = blocksOf(of).flatMap((block) => {
    const lines = 'lines' in block ? block.lines : 'items' in block ? block.items : 'rows' in block ? block.source : [block]
    const kind = block.kind === 'list' ? (block.ordered ? 'numbered' : 'bulleted') : block.kind

    return lines.map((_, index) => ({ kind, first: index === 0 }))
  })

  return full.flatMap((line, index) => {
    const role = at(roles, index)

    return line
      .trim()
      .split(/\s+/)
      .map((word, place) => ({ word, kind: role.kind, part: place === 0 && role.first, line: place === 0 }))
  })
}

/** What somebody reads of one text off the shown lines: lines wholly of the other are passed, and a blank of it between two such. */
function readOff(lines: readonly Line[], other: 'added' | 'removed'): { written: string; shape: string } {
  const gone = lines.map(({ pieces }) => {
    const words = pieces.filter((one) => one.words.trim() !== '')

    return words.length === 0 ? undefined : words.every((one) => one.what === other)
  })
  let plain = ''
  let marked = ''

  lines.forEach((line, index) => {
    const passed =
      gone[index] ??
      (gone.slice(0, index).findLast((one) => one !== undefined) === true &&
        gone.slice(index + 1).find((one) => one !== undefined) === true &&
        line.pieces.every((one) => one.what === other))

    if (passed) {
      return
    }

    const source = line.pieces.map((one) => (one.what !== other ? one.words : one.words.endsWith('\n') ? '\n' : '')).join('')
    const own = line.marks.some((one) => one.what !== other)
    const head = own || (line.heading && !line.marks.some((one) => one.what === other))

    plain += source
    marked += (head && source.trim() !== '' ? '### ' : '') + source.replace(/^• /, '- ')
  })

  return { written: written(plain), shape: shape(marked) }
}

/** The lines with words of a text, as they are read: where a paragraph ends is asked by `shape`, of what is drawn. */
const written = (of: string): string =>
  JSON.stringify(
    of
      .split('\n')
      .map((line) =>
        line
          .replace(/^\s*#{1,6}(\s+|$)/, '')
          .replace(/^\s*(?:[-*•]|(\d{1,9}\.))[^\S\n]+(?=\S|$)/, (_mark, number: string | undefined) => `${number ?? '•'} `)
          .trim()
          .split(/\s+/)
          .join(' '),
      )
      .filter((line) => line !== ''),
  )

/** Of every word, whether it begins a part, a line, or neither; a mark alone is passed on to the word behind it. */
function shape(of: string): string {
  let carried = ''

  return drawn(of)
    .map((one) => {
      const role = carried !== '' ? carried : one.part ? 'B' : one.line ? 'L' : '.'
      const mark = one.line && /^(#{1,6}|[-*•])$/.test(one.word)

      carried = mark ? role : ''

      return mark ? '' : role
    })
    .join('')
}

/** The folded lines whose words are drawn otherwise in the two texts: other words, another kind, another beginning. */
function hidden(was: string, now: string, lines: readonly Line[]): string[] {
  const then = drawn(was)
  const is = drawn(now)
  const folded = new Set(
    stretchesOf(lines)
      .filter((one) => one.folded)
      .flatMap((one) => one.lines),
  )
  const past = (words: Drawn[], index: number): number => {
    let here = index

    while (words[here]?.kind === 'heading' && /^#{1,6}$/.test(at(words, here).word)) {
      here += 1
    }

    return here
  }
  let one = 0
  let other = 0

  return lines.flatMap((line) => {
    const words = (without: 'added' | 'removed') =>
      line.pieces
        .filter((piece) => piece.what !== without)
        .map((piece) => piece.words)
        .join('')
        .split(/\s+/)
        .filter((word) => word !== '')
    const olds = words('added')
    const news = words('removed')

    one = olds.length > 0 ? past(then, one) : one
    other = news.length > 0 ? past(is, other) : other

    const a = then.slice(one, one + olds.length)
    const b = is.slice(other, other + news.length)

    one += olds.length
    other += news.length

    return folded.has(line) && olds.length > 0 && JSON.stringify(a) !== JSON.stringify(b) ? [olds.join(' ')] : []
  })
}

/* A mark with no words behind it is another thing than a text (Z2 of the review of PR 1002), and is left out. */
const wordless = (of: string): boolean => /^\s*(#{1,6}|-|\*|\d+\.)\s*$/m.test(of)

describe('a compared text, over the generator of the review of PR 1008', () => {
  it('reads as both texts off its lines, and folds none that is drawn otherwise in the two', () => {
    const wrong: string[] = []
    let measured = 0

    for (let time = 0; time < 4000; time += 1) {
      const was = text()
      let now = was

      for (let step = 0, steps = 1 + next(4); step < steps; step += 1) {
        now = changed(now)
      }

      if (was === now || wordless(was) || wordless(now)) {
        continue
      }

      const lines = linesOfPieces(differences(was, now))
      const then = readOff(lines, 'added')
      const is = readOff(lines, 'removed')
      const read =
        then.written === written(was) && is.written === written(now) && then.shape === shape(was) && is.shape === shape(now)
      const unseen = hidden(was, now, lines)

      measured += 1

      if (!read || unseen.length > 0) {
        wrong.push(`${JSON.stringify(was)} -> ${JSON.stringify(now)} ${read ? `folds ${unseen.join(', ')}` : 'reads wrong'}`)
      }
    }

    expect(wrong.slice(0, 3)).toEqual([])
    expect(measured).toBeGreaterThan(3000)
  })
})
