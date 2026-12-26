import { blocksOf, ROW } from '../../components/markdownText'
import { LANGUAGES, type Box, type Change, type Language, type PageWords, type Words } from './pageAnswers'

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

/** What a piece says up to its last word, and the blanks behind it. Nothing matches where there are blanks alone. */
const ENDED = /^([\s\S]*\S)(\s*)$/

/**
 * A BLANK LINE THAT WENT, OR CAME, BESIDE A WORD THAT CHANGED (the review of PR 1008, N3): the end of the line both texts
 * have is kept as theirs, and only the blank is gone or new. Left as two different pieces of blanks, the changed word was
 * read as standing on a line of its own, and the untouched items or lines above it were then said as gone and come. Asked
 * only of the last two pieces of a changed part, and only where the line after it begins a part of both texts by itself:
 * elsewhere the blank is what divides them, and saying so is the step below's.
 */
function withTheLineEndKept(pieces: Piece[]): Piece[] {
  const [removed, added] = pieces.slice(-2)

  if (removed?.what !== 'removed' || added?.what !== 'added') {
    return pieces
  }

  const [, wasWords = '', wasEnd = ''] = ENDED.exec(removed.words) ?? []
  const [, nowWords = '', nowEnd = ''] = ENDED.exec(added.words) ?? []
  const [shorter, longer] = wasEnd.length < nowEnd.length ? [wasEnd, nowEnd] : [nowEnd, wasEnd]

  if (shorter === longer || !shorter.includes('\n') || !longer.startsWith(shorter)) {
    return pieces
  }

  return [
    ...pieces.slice(0, -2),
    { what: 'removed', words: wasWords },
    { what: 'added', words: nowWords },
    { what: 'same', words: shorter },
    { what: wasEnd === longer ? 'removed' : 'added', words: longer.slice(shorter.length) },
  ]
}

export function differences(before: string, after: string): Piece[] {
  const lines = joined(laidOver(linesOf(before), linesOf(after)))
  const then = readingOf(before)
  const now = readingOf(after)
  /* How many lines with words of each text stand before the piece at hand. */
  let were = 0
  let are = 0
  const count = (words: string) => words.split('\n').filter((one) => !isEmpty(one)).length

  return joined(
    lines.flatMap((piece, at) => {
      const next = lines[at + 1]
      const last = lines[at - 1]

      were += piece.what === 'added' ? 0 : count(piece.words)
      are += piece.what === 'removed' ? 0 : count(piece.words)

      if (piece.what === 'removed' && next?.what === 'added') {
        const words = joined(laidOver(wordsOf(piece.words), wordsOf(next.words)))
        /* The line after this changed part is the next of each text, once its new lines are counted too. */
        const after = are + count(next.words)

        return then[were] === now[after] ? withTheLineEndKept(words) : words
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
  /** Whether it is an item of a list. Its words begin with a point or its number, as they are read; one whose own mark is
   *  what changed keeps the mark it is written by. */
  item: boolean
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
    pieces: first === undefined || item === null ? pieces : [{ ...first, words: `${item[1] ?? '•'} ${first.words.slice(item[0].length)}` }, ...rest],
    heading: marked.some((one) => whole || one.what !== 'removed'),
    marks: whole || kept ? [] : marked.filter((one) => one.what !== 'same'),
    item: item !== null,
    changed: line.some((one) => one.what !== 'same'),
  }
}

const isEmpty = (words: string): boolean => words.trim() === ''

/** Of every line with words in it, what `said` says of the part of the text it stands in and of its place there. */
const perLine = (text: string, said: (kind: string, at: number) => string): string[] =>
  blocksOf(text).flatMap((block) => {
    const lines = 'lines' in block ? block.lines : 'items' in block ? block.items : 'rows' in block ? block.source : [block]

    return lines.map((_, at) => said(block.kind, at))
  })

/** Whether a line begins a part of the text (a paragraph, a list, a table) or goes on in one. */
const readingOf = (text: string): string[] => perLine(text, (_, at) => (at === 0 ? 'begins' : 'goes on'))

/** Which part it is: an item drawn as words of a paragraph goes on in both texts, and is still drawn otherwise. */
const kindsOf = (text: string): string[] => perLine(text, (kind) => kind)

/** Goes through one of the two texts piece by piece, and says of each piece how the line it stands in is read there. */
function reader(pieces: readonly Piece[], without: Piece['what'], of = readingOf): (piece: Piece) => string | undefined {
  const reading = of(pieces.flatMap((one) => (one.what === without ? [] : [one.words])).join(''))
  let line = -1
  let within = false

  return ({ what, words }) => {
    if (what === without) {
      return undefined
    }

    const how = within ? 'the same line' : reading[line + 1]

    if (!within && !isEmpty(words)) {
      line += 1
    }

    within = !words.endsWith('\n') && (within || !isEmpty(words))

    return how
  }
}

/** A line as it is shown, and the first and the last line of the compared ones it was made of. */
type Shown = { pieces: Piece[]; from: number; to: number }

/** The lines as they are shown, where the ones named in `again` are said as the lines that were and the lines that are. */
function shownAs(lines: readonly Piece[][], again: ReadonlySet<number>, idle: ReadonlySet<Piece>): Shown[] {
  return lines.flatMap((line, at): Shown[] => {
    if (!again.has(at)) {
      const pieces = line.flatMap((one): Piece[] => (!idle.has(one) ? [one] : one.what === 'added' ? [{ ...one, what: 'same' }] : []))

      return [{ pieces, from: at, to: at }]
    }

    if (again.has(at - 1)) {
      return []
    }

    let to = at

    while (again.has(to + 1)) {
      to += 1
    }

    const pieces = lines.slice(at, to + 1).flat()
    const whole = (what: 'removed' | 'added', other: 'removed' | 'added', end: string): Shown[] => {
      const words = pieces.flatMap((one) => (one.what === other ? [] : [one.words])).join('')

      return linesOf(words.endsWith('\n') ? words : words + end).map((one) => ({ pieces: [{ what, words: one }], from: at, to }))
    }

    return [...whole('removed', 'added', '\n'), ...whole('added', 'removed', '')]
  })
}

/** Of every word of a text, how the line it stands in is read there. */
function wordsRead(text: string): string[] {
  const reading = readingOf(text)

  return text
    .split('\n')
    .filter((one) => !isEmpty(one))
    .flatMap((one, line) => Array.from(one.matchAll(/\S+/g), (_, at) => (at === 0 ? String(reading[line]) : 'the same line')))
}

/**
 * WHAT IS LEFT OF THE SHOWN LINES TO SOMEBODY WHO READS ONE OF THE TWO TEXTS OFF THEM. A line whose every word is of the
 * other text is passed over, and so is a blank one of it that stands between two such. Any other break of a line is read,
 * whosoever it is: one struck out or added looks like every other.
 */
function seenIn(shown: readonly Shown[], other: Piece['what']): { text: string; owners: Shown[] } {
  const ofTheOther = shown.map(({ pieces }) => {
    const words = pieces.filter((one) => !isEmpty(one.words))

    return words.length === 0 ? undefined : words.every((one) => one.what === other)
  })
  /* For every line, whether the nearest line with words above it, and below it, is wholly of the other text. */
  const near = (order: readonly (boolean | undefined)[]) => {
    let last = false

    return order.map((one) => (last = one ?? last))
  }
  const above = near(ofTheOther)
  const below = near(ofTheOther.toReversed()).toReversed()
  /* The line each word of what is read stands in, one for every word. */
  const owners: Shown[] = []
  let text = ''

  shown.forEach((line, at) => {
    const passed =
      ofTheOther[at] ?? (above[at] === true && below[at] === true && line.pieces.every((one) => one.what === other))

    if (!passed) {
      const left = line.pieces.map((one) => (one.what !== other ? one.words : one.words.endsWith('\n') ? '\n' : '')).join('')

      owners.push(...Array.from(left.matchAll(/\S+/g), () => line))
      text += left
    }
  })

  return { text, owners }
}

/**
 * AND BESIDE WORDS THAT DID CHANGE (the review of PR 1002, second round): the step above asks only of blanks between two
 * words that stayed, so a join next to a new or a gone word was not seen. Each of the two texts is therefore read off the
 * lines as they are shown, and where a word is read there otherwise than in the text itself (where its line begins a
 * paragraph, goes on in one, or is the line of the word before), the lines from that word before it are said as the lines that were and the lines that are, until both read true.
 */
function readTrue(lines: readonly Piece[][], again: Set<number>, idle: ReadonlySet<Piece>): Piece[][] {
  const pieces = lines.flat()
  const texts = (['added', 'removed'] as const).map((other) => ({
    other,
    text: pieces.flatMap((one) => (one.what === other ? [] : [one.words])).join(''),
  }))

  for (;;) {
    const shown = shownAs(lines, again, idle)
    const known = again.size

    for (const { other, text } of texts) {
      const { text: seenText, owners } = seenIn(shown, other)

      const read = wordsRead(text)
      const seen = wordsRead(seenText)

      owners.forEach((here, at) => {
        const before = owners[at - 1]

        if (before !== undefined && seen[at] !== read[at]) {
          for (let one = before.from; one <= here.to; one += 1) {
            again.add(one)
          }
        }
      })
    }

    if (again.size === known) {
      return shown.map((one) => one.pieces)
    }
  }
}

/**
 * WHERE ONLY THE BLANKS BETWEEN TWO LINES CHANGED: two paragraphs made one, or one made two, is another text for a visitor
 * and has no word in it that is new or gone (the review of PR 1002, Z1). Said as the lines that were and the lines that are.
 * A blank line that changes nothing of what is read, as the one under a heading, is no change.
 */
function withBlanksSaid(lines: readonly Piece[][]): Piece[][] {
  const then = reader(lines.flat(), 'added')
  const now = reader(lines.flat(), 'removed')
  const again = new Set<number>()
  const idle = new Set<Piece>()
  let last: { what: Piece['what']; at: number } = { what: 'added', at: 0 }
  let between: Piece[] = []

  lines.forEach((line, at) => {
    for (const piece of line) {
      const was = then(piece)
      const is = now(piece)

      if (isEmpty(piece.words)) {
        between.push(piece)
        continue
      }

      const changed = between.filter((one) => one.what !== 'same')

      if (piece.what === 'same' && last.what === 'same' && changed.some((one) => one.words.includes('\n'))) {
        changed.forEach((one) => idle.add(one))

        for (let one = last.at; one <= at && was !== is; one += 1) {
          again.add(one)
        }
      }

      last = { what: piece.what, at }
      between = []
    }
  })

  /* A line that was broken in two ends where its last part does. */
  let open = false

  lines.forEach((line, at) => {
    open = line.reduce((was, { what, words }) => (what === 'added' ? was : !words.endsWith('\n')), open)

    if (open && again.has(at)) {
      again.add(at + 1)
    }
  })

  return readTrue(lines, again, idle)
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

  const shown = withBlanksSaid(lines).filter((one) => one.length > 0)
  const then = reader(shown.flat(), 'added')
  const now = reader(shown.flat(), 'removed')
  const wasIn = reader(shown.flat(), 'added', kindsOf)
  const isIn = reader(shown.flat(), 'removed', kindsOf)

  return shown.map((line) => {
    /* A word that stayed and begins a paragraph in one text and goes on in one in the other: its line stands beside a
       join or a division, so it is not folded away (the review of PR 1002, second round). Nor is one that stands in
       another kind of part, as an item under one that lost its mark (the review of PR 1008, Z1). Every piece is read,
       as all four readers count the lines they pass. */
    const apart = line.map((piece) => {
      const begins = then(piece) !== now(piece)
      const kind = wasIn(piece) !== isIn(piece)

      return (begins || kind) && piece.what === 'same' && !isEmpty(piece.words)
    })
    const drawn = withoutMarks(line)

    return { ...drawn, changed: drawn.changed || apart.includes(true) }
  })
}

/** Lines that stand together: read, or folded because nothing in them changed. */
export type Stretch = { folded: boolean; lines: Line[] }

/** So many lines without a change, one after another, are folded. */
const LONG = 2

const wordsIn = (line: Line): string => line.pieces.map((one) => one.words).join('').trim()
const isRow = (line: Line | undefined): boolean => line !== undefined && ROW.test(wordsIn(line))

/** How many of the lines are paragraphs or items of a list: not a heading, a row of a table or the place of a drawing. */
export const paragraphsIn = (lines: readonly Line[]): number =>
  lines.filter((one) => !one.heading && blocksOf(wordsIn(one)).some(({ kind }) => kind === 'paragraph' || kind === 'list')).length

/**
 * WHERE THE CHANGES OF A TEXT BEGIN AND END: a section of the rulebook is five articles long, and the two paragraphs that
 * changed stood at the bottom of all of it (the review of PR 985, N2). What did not change is folded where it is long, but
 * for the heading a change stands under and the head of the table it stands in. A line with a change in it is never folded.
 */
export function stretchesOf(lines: readonly Line[]): Stretch[] {
  const calm = (some: readonly Line[]): Stretch[] => (some.length === 0 ? [] : [{ folded: some.filter((one) => wordsIn(one) !== '').length >= LONG, lines: [...some] }])
  const out: Stretch[] = []
  let from = 0

  const settle = (to: number, change: boolean) => {
    const run = lines.slice(from, to)
    /* The first row of the table that the change stands in, where that row is in this run and not above an earlier change. */
    const row = run.findLastIndex((one) => !isRow(one)) + 1
    const heads = change ? [run.findLastIndex((one) => one.heading), isRow(lines[to]) && !(row === 0 && isRow(lines[from - 1])) ? row : -1] : []
    let at = 0

    for (const [head, one] of run.entries()) {
      if (heads.includes(head)) {
        out.push(...calm(run.slice(at, head)), { folded: false, lines: [one] })
        at = head + 1
      }
    }

    out.push(...calm(run.slice(at)))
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

const same = (one: Words, other: Words): boolean =>
  one.heading === other.heading && one.body === other.body

/**
 * THE BOXES SOMEBODY MOVED, as the server says it of a draft (`PageBoxesChecks.movedFrom`): one in another section, or one
 * outside of the longest row of its neighbours that still stand in the order they did. An article put in before the others
 * moves none of them; only their numbers are others, which is said by itself.
 */
export function movedBetween(before: readonly Box[], after: readonly Box[]): Set<string> {
  const then = sectionOfEach(before)
  const places = new Map([...then.keys()].map((key, at) => [key, at]))
  const stayed = new Map<string, string[]>()
  const moved = new Set<string>()

  for (const [key, section] of sectionOfEach(after)) {
    if (!then.has(key)) {
      continue
    }

    if (section === then.get(key)) {
      stayed.set(section, [...(stayed.get(section) ?? []), key])
    } else {
      moved.add(key)
    }
  }

  for (const keys of stayed.values()) {
    const stay = longestInOrder(keys.map((key) => Number(places.get(key))))

    keys.forEach((key, at) => {
      if (!stay.has(at)) {
        moved.add(key)
      }
    })
  }

  return moved
}

/** The section each article is in; a section is in the page, which is said with no words. */
function sectionOfEach(boxes: readonly Box[]): Map<string, string> {
  let section = ''

  return new Map(
    boxes.map(({ key, level }) => {
      section = level === 'section' ? key : section

      return [key, level === 'section' ? '' : section]
    }),
  )
}

/** Which of these stand in the longest row that only grows; of two as long, the one that begins first. */
function longestInOrder(all: readonly number[]): Set<number> {
  const rows: number[][] = []

  for (let at = all.length - 1; at >= 0; at -= 1) {
    const best = all.reduce<number[]>((so, one, next) => {
      const row = rows[next]

      return next > at && row !== undefined && one > Number(all[at]) && row.length > so.length ? row : so
    }, [])

    rows[at] = [at, ...best]
  }

  return new Set(rows.reduce<number[]>((so, row) => (row.length > so.length ? row : so), []))
}

/**
 * WHAT ONE VERSION CHANGED IN ANOTHER, row by row as the server says it of a draft (`PageText.changesFrom`): the title
 * first, then the boxes in the order of the new text, then the ones that are gone. What a text refers to is compared as the
 * box it means, so a number the portal writes otherwise by itself is no change of anything (`renumberedBetween`).
 */
export function changesBetween(before: PageWords, after: PageWords): Change[] {
  const was = new Map(before.boxes.map((one) => [one.key, one]))
  const now = new Set(after.boxes.map((one) => one.key))
  const moved = movedBetween(before.boxes, after.boxes)
  const where = (differs: (language: Language) => boolean): Language[] => LANGUAGES.filter(differs)
  const titles = where((language) => before.title[language] !== after.title[language])
  const rows: Change[] = titles.length === 0 ? [] : [{ section: null, heading: after.title.sr, what: 'title', languages: titles }]

  for (const box of after.boxes) {
    const old = was.get(box.key)
    const row = { section: box.key, heading: box.sr.heading }

    if (old === undefined) {
      rows.push({ ...row, what: 'new', languages: [...LANGUAGES] })
      continue
    }

    const languages = where((language) => !same(old[language], box[language]))

    if (languages.length > 0) {
      rows.push({ ...row, what: 'changed', languages })
    } else if (moved.has(box.key)) {
      rows.push({ ...row, what: 'moved', languages: [] })
    }

    if (old.gallery !== box.gallery) {
      rows.push({ ...row, what: 'drawing', languages: [] })
    }
  }

  return [
    ...rows,
    ...before.boxes
      .filter((one) => !now.has(one.key))
      .map((one): Change => ({ section: one.key, heading: one.sr.heading, what: 'deleted', languages: [...LANGUAGES] })),
  ]
}
