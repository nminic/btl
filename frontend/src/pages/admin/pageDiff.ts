import { withoutItsDay } from '../../data/lastChange'
import { LANGUAGES, type Change, type Language, type PageWords, type Section } from './pageAnswers'

/**
 * WHAT IS DIFFERENT BETWEEN TWO TEXTS, word by word.
 *
 * <p>Lines first and words second: a text of twenty thousand characters is compared by its lines, and only the lines that
 * differ are taken apart into words, so a change of one word in the longest section is worked out at once.
 */
export type Piece = { what: 'same' | 'added' | 'removed'; words: string }

/** The largest table two lists are compared in. Past it, the whole of one is said to be replaced by the whole of the
 *  other, which is true and is worked out in no time. */
const AT_MOST = 4_000_000

/** Two lists laid over each other along their longest common run: what stands in both, what only in the first (`removed`)
 *  and what only in the second (`added`). */
function laidOver(before: readonly string[], after: readonly string[]): Piece[] {
  const width = after.length + 1

  if (before.length * width > AT_MOST) {
    return [
      ...before.map((words): Piece => ({ what: 'removed', words })),
      ...after.map((words): Piece => ({ what: 'added', words })),
    ]
  }

  const longest = new Uint32Array((before.length + 1) * width)
  const run = (i: number, j: number): number => Number(longest[i * width + j])

  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      longest[i * width + j] = before[i] === after[j] ? run(i + 1, j + 1) + 1 : Math.max(run(i + 1, j), run(i, j + 1))
    }
  }

  const pieces: Piece[] = []
  let j = 0

  before.forEach((words, i) => {
    while (j < after.length && words !== after[j] && run(i, j + 1) > run(i + 1, j)) {
      pieces.push({ what: 'added', words: String(after[j]) })
      j += 1
    }

    if (j < after.length && words === after[j]) {
      pieces.push({ what: 'same', words })
      j += 1
    } else {
      pieces.push({ what: 'removed', words })
    }
  })

  return [...pieces, ...after.slice(j).map((words): Piece => ({ what: 'added', words }))]
}

/** The same pieces with neighbours of one kind joined, and what is removed standing before what is added in its place. */
function joined(pieces: readonly Piece[]): Piece[] {
  const out: Piece[] = []
  let removed = ''
  let added = ''
  const settle = () => {
    if (removed !== '') {
      out.push({ what: 'removed', words: removed })
    }

    if (added !== '') {
      out.push({ what: 'added', words: added })
    }

    removed = ''
    added = ''
  }

  for (const piece of pieces) {
    if (piece.what === 'removed') {
      removed += piece.words
    } else if (piece.what === 'added') {
      added += piece.words
    } else {
      settle()

      const last = out.at(-1)

      if (last?.what === 'same') {
        last.words += piece.words
      } else {
        out.push({ ...piece })
      }
    }
  }

  settle()

  return out
}

/** The lines of a text, each with the end of the line it stands before, so that joined together they are the text. */
const linesOf = (text: string): string[] => text.split(/(?<=\n)/)

/** Its words, and what stands between them, for the same reason. The mark of a heading is one with the first word after it:
 *  by itself it is found again in any other line, and the line that lost it would then read as one that did not change. */
const wordsOf = (text: string): string[] => Array.from(text.matchAll(/^#{1,6}[^\S\n]+\S+|\s+|\S+/gm), ([word]) => word)

export function differences(before: string, after: string): Piece[] {
  const lines = joined(laidOver(linesOf(before), linesOf(after)))

  return joined(
    lines.flatMap((piece, at) => {
      const next = lines[at + 1]
      const last = lines[at - 1]

      if (piece.what === 'removed' && next?.what === 'added') {
        return laidOver(wordsOf(piece.words), wordsOf(next.words))
      }

      return piece.what === 'added' && last?.what === 'removed' ? [] : [piece]
    }),
  )
}

/** A line of a compared text: what it says, and the marks of a heading it carries, which are no words of it. */
export type Line = {
  pieces: Piece[]
  /** Whether it reads as a heading: it is one now, or it was one and is gone. */
  heading: boolean
  /** The mark, where the line became a heading, stopped being one or changed its rank; its words may be the same. */
  marks: { what: Piece['what']; level: number }[]
  /** What stands before an item of a list as it is read, or nothing. One whose own mark changed keeps it among its words. */
  item: string
  /** Whether anything in it is another than it was, a blank too. */
  changed: boolean
}

const MARK = /^(#{1,6})(?:\s+|$)/
const ITEM = /^(?:[-*]|(\d{1,9}\.))[^\S\n]+(?=\S|$)/

/** Takes the marks of a heading off the front of a line: off what it began with, off what it begins with, or off both. */
function withoutMarks(line: Piece[]): Line {
  const heads = line.slice(0, line[0]?.what === 'removed' && line[1]?.what === 'added' ? 2 : 1)
  const levels = heads.map(({ words }) => MARK.exec(words)?.[1]?.length ?? 0)
  const bare = heads.map((one): Piece => ({ ...one, words: one.words.replace(MARK, '') }))
  const [was, now] = bare
  /* The same words under another mark did not change; the mark is said by itself. */
  const begins = was !== undefined && now !== undefined && was.words.trimEnd() === now.words.trimEnd() ? [{ ...now, what: 'same' } satisfies Piece] : bare
  const marked = heads.flatMap(({ what }, at) => (Number(levels[at]) > 0 ? [{ what, level: Number(levels[at]) }] : []))
  /* A line that is new or gone as a whole says so by its words, and its mark went with them. */
  const whole = line.every((one) => one.what === line[0]?.what)
  const kept = marked.length === 2 && levels[0] === levels[1]
  const pieces = joined([...begins, ...line.slice(heads.length)].filter((one) => one.words !== ''))
  const [first, ...rest] = pieces
  const item = first !== undefined && (whole || first.what === 'same') ? ITEM.exec(first.words) : null

  return {
    pieces: first === undefined || item === null ? pieces : [{ ...first, words: first.words.slice(item[0].length) }, ...rest].filter((one) => one.words !== ''),
    heading: marked.some((one) => whole || one.what !== 'removed'),
    marks: whole || kept ? [] : marked.filter((one) => one.what !== 'same'),
    item: item === null ? '' : `${item[1] ?? '•'} `,
    changed: line.some((one) => one.what !== 'same'),
  }
}

/** The pieces of a text line by line, each line with its end. */
export function linesOfPieces(pieces: readonly Piece[]): Line[] {
  const lines: Piece[][] = [[]]

  for (const piece of pieces) {
    for (const words of linesOf(piece.words)) {
      lines.at(-1)?.push({ ...piece, words })

      if (words.endsWith('\n')) {
        lines.push([])
      }
    }
  }

  return lines.filter((one) => one.length > 0).map(withoutMarks)
}

/** Lines that stand together: read, or folded because nothing in them changed. */
export type Stretch = { folded: boolean; lines: Line[] }

/** So many paragraphs without a change, one after another, are folded. */
const LONG = 2

const isBlank = (line: Line): boolean => line.pieces.every((one) => one.words.trim() === '')
export const paragraphsIn = (lines: readonly Line[]): number => lines.filter((one) => !isBlank(one)).length

/**
 * WHERE THE CHANGES OF A TEXT BEGIN AND END: a section of the rulebook is five articles long, and the two paragraphs that
 * changed stood at the bottom of all of it (the review of PR 985, N2). What did not change is folded where it is long, but
 * for the heading a change stands under. A line with a change in it is never folded.
 */
export function stretchesOf(lines: readonly Line[]): Stretch[] {
  const calm = (some: readonly Line[]): Stretch[] => (some.length === 0 ? [] : [{ folded: paragraphsIn(some) >= LONG, lines: [...some] }])
  const out: Stretch[] = []
  let from = 0

  const settle = (to: number, change: boolean) => {
    const run = lines.slice(from, to)
    const heading = change ? run.findLastIndex((one) => one.heading) : -1

    out.push(...(heading < 0 ? calm(run) : [...calm(run.slice(0, heading)), { folded: false, lines: run.slice(heading, heading + 1) }, ...calm(run.slice(heading + 1))]))
    from = to
  }

  lines.forEach((line, at) => {
    if (line.changed) {
      settle(at, true)
      out.push({ folded: false, lines: [line] })
      from = at + 1
    }
  })
  settle(lines.length, false)

  return out
}

const same = (one: Section['sr'], other: Section['sr']): boolean =>
  one.heading === other.heading && withoutItsDay(one.body) === withoutItsDay(other.body)

/**
 * WHAT ONE VERSION CHANGED IN ANOTHER, row by row as the server says it of a draft (`PageText.changesFrom`): the title
 * first, then the sections in the order of the new text, then the ones that are gone. A section moved when its place among
 * the sections both texts have is another one, which is the server's own question.
 */
export function changesBetween(before: PageWords, after: PageWords): Change[] {
  const was = new Map(before.sections.map((one) => [one.key, one]))
  const now = new Set(after.sections.map((one) => one.key))
  const orderThen = before.sections.map((one) => one.key).filter((key) => now.has(key))
  const orderNow = after.sections.map((one) => one.key).filter((key) => was.has(key))
  const where = (differs: (language: Language) => boolean): Language[] => LANGUAGES.filter(differs)
  const titles = where((language) => before.title[language] !== after.title[language])
  const rows: Change[] = titles.length === 0 ? [] : [{ section: null, heading: after.title.sr, what: 'title', languages: titles }]

  for (const section of after.sections) {
    const old = was.get(section.key)
    const row = { section: section.key, heading: section.sr.heading }

    if (old === undefined) {
      rows.push({ ...row, what: 'new', languages: [...LANGUAGES] })
      continue
    }

    const languages = where((language) => !same(old[language], section[language]))

    if (languages.length > 0) {
      rows.push({ ...row, what: 'changed', languages })
    } else if (orderNow.indexOf(section.key) !== orderThen.indexOf(section.key)) {
      rows.push({ ...row, what: 'moved', languages: [] })
    }

    if (old.gallery !== section.gallery) {
      rows.push({ ...row, what: 'drawing', languages: [] })
    }
  }

  return [
    ...rows,
    ...before.sections
      .filter((one) => !now.has(one.key))
      .map((one): Change => ({ section: one.key, heading: one.sr.heading, what: 'deleted', languages: [...LANGUAGES] })),
  ]
}
