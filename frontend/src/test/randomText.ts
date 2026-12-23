import type { Node } from 'prosemirror-model'
import { blocksOf, inlineOf, type Inline } from '../components/markdownText'
import { at } from './at'

/*
 * TEXTS NOBODY WOULD WRITE, AND WHAT EACH OF THEM SAYS TO WHOEVER READS THE PAGE.
 *
 * From the review of the editor of tables (PR 977, 23.12.2026), which found with them what the cases
 * written by hand did not. The words are chosen to be read wrongly: marks that open and do not close,
 * a number that begins a line, a bar, the place of a drawing inside a sentence, links the editor
 * refuses. What is here is only ever added to.
 */

/** Numbers that look random and are the same in every pass (mulberry32). */
export function seeded(seed: number): () => number {
  let state = seed

  return () => {
    state = (Math.trunc(state) + 0x6d2b79f5) | 0

    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)

    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed

    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

export function oneOf<T>(random: () => number, list: readonly T[]): T {
  return at(list, Math.floor(random() * list.length))
}

const WORDS = [
  'ab', 'Član', '**jako**', '_kos_', '*zvezda*', '__dva__', '`kod`', '`a*b`', '[veza](/pravilnik)',
  '[**x**](https://runtrace.net/a_b)', '[z](https://www.a.rs@zlo.example)', '[TREBA]', '\\*', '\\_', '\\[x\\]',
  '\\', 'C:\\Users', '\\-', '\\.', '\\#', '2026.', '1.', '-', '#', '|', 'a|b', 'pera_peric@gmail.com', '_a', 'b_',
  '**', '***x***', '<b>x</b>', '&amp;', 'x  y', '\u00a0', 'a_b_c', '`', '[[gallery]]', '**a _b_ c**',
  '_a **b** c_', '**[l](/x)**', '„n”', '😀', '1)', '+', '> cit', '![s](/a.png)', 'https://a.rs/x_y_z', '\t',
  '~~p~~',
]

/** A text of up to seven blocks of every kind, some of them the same block written twice. */
export function randomText(random: () => number): string {
  const pick = <T>(list: readonly T[]) => oneOf(random, list)
  const upTo = (most: number) => Math.floor(random() * most)
  const words = () => Array.from({ length: 1 + upTo(5) }, () => pick(WORDS)).join(random() < 0.9 ? ' ' : '')
  const pad = () => (random() < 0.2 ? pick(['  ', ' ', '\t']) : '')
  const cell = () => (random() < 0.15 ? pick(['', '  ']) : `${pad()} ${words().replaceAll('|', '/')} ${pad()}`)
  const block = (): string[] => {
    const kind = random()

    if (kind < 0.35) {
      return Array.from({ length: 1 + upTo(3) }, () => pad() + words() + pad())
    }

    if (kind < 0.5) {
      return Array.from(
        { length: 1 + upTo(4) },
        () => `${pad()}${pick(['-', '*', '-'])}${pick([' ', '   ', '\t'])}${words()}${pad()}`,
      )
    }

    if (kind < 0.62) {
      let number = pick([1, 1, 3, 2026, 0])

      return Array.from({ length: 1 + upTo(4) }, () => {
        const line = `${pad()}${number}.${pick([' ', '  '])}${words()}`

        number += pick([1, 1, 1, 2, 0])

        return line
      })
    }

    if (kind < 0.72) {
      return [`${'#'.repeat(2 + upTo(5))} ${words()}${pad()}`]
    }

    if (kind < 0.92) {
      const width = 1 + upTo(4)
      const row = () =>
        `${pad()}|${Array.from({ length: random() < 0.03 ? width + 1 : width }, cell).join('|')}|${pad()}`
      const rule = `${pad()}|${Array.from({ length: width }, () => pick(['---', ' :--- ', '--', ':-:', '-----:'])).join('|')}|`
      const rows = upTo(4)

      return [row(), ...(random() < 0.85 ? [rule] : []), ...Array.from({ length: rows }, row)]
    }

    return kind < 0.97 ? [pick(['---', '-----', ' --- '])] : ['[[gallery]]']
  }
  const end = random() < 0.2 ? '\r\n' : '\n'
  const many = 1 + upTo(7)
  const made: string[][] = []

  for (let index = 0; index < many; index += 1) {
    made.push(made.length > 0 && random() < 0.2 ? pick(made) : block())
  }

  const lead = random() < 0.15 ? pick([end, end + end, `  ${end}`]) : ''
  const body = made
    .map((lines, index) => {
      const gap = pick([end + end, end + end, end + end, end, end + end + end, `${end}  ${end}`])

      return lines.join(end) + (index < many - 1 ? gap : '')
    })
    .join('')

  return lead + body + pick(['', '', end, end + end, ' '])
}

/** A letter, and the marks it carries. */
type Letter = { letter: string; marks: string }

function lettersOf(pieces: readonly Inline[], marks: readonly string[] = []): Letter[] {
  return pieces.flatMap((piece): Letter[] => {
    if (piece.kind === 'strong' || piece.kind === 'em' || piece.kind === 'link') {
      const own = piece.kind === 'link' ? `link ${piece.url}` : piece.kind

      return lettersOf(piece.children, [...marks, own])
    }

    const own = piece.kind === 'code' ? [...marks, 'code'] : marks

    return [...piece.text].map((letter) => ({ letter, marks: [...new Set(own)].toSorted().join(', ') }))
  })
}

/** Letters as a line of words with the marks written where they change, and blanks counted as one. */
function said(letters: readonly Letter[]): string {
  let marks = ''
  let out = ''

  for (const one of letters) {
    if (/\s/.test(one.letter)) {
      out += out === '' || out.endsWith(' ') ? '' : ' '
      continue
    }

    if (one.marks !== marks) {
      out += `{${one.marks}}`
      marks = one.marks
    }

    out += one.letter
  }

  return out.trimEnd()
}

/** A table as its words, or nothing where it has none: one that is written so is kept so, and one the
 *  editor made is not written until there is a word in it. */
function saidOfTable(rows: readonly (readonly string[])[]): string[] {
  return rows.flat().every((cell) => cell === '') ? [] : [`table ${rows.map((row) => row.join(' | ')).join('\n')}`]
}

/** What a text says to whoever reads the page, block by block. */
export function meaningOfText(text: string): string[] {
  const line = (words: string) => said(lettersOf(inlineOf(words, 'mail', true)))

  return blocksOf(text).flatMap((block) => {
    if (block.kind === 'paragraph') {
      return `paragraph ${line(block.lines.join('\n'))}`
    }

    if (block.kind === 'heading') {
      return `heading ${block.hashes} ${line(block.text)}`
    }

    if (block.kind === 'list') {
      return `list ${block.ordered ? block.numbers.join() : ''} ${block.items.map(line).join('\n')}`
    }

    return block.kind === 'table'
      ? saidOfTable(block.rows.map((row) => row.map((words) => said(lettersOf(inlineOf(words, false, true))))))
      : block.kind
  })
}

const NAMES: Record<string, string> = { strong: 'strong', em: 'em', code: 'code' }

function lettersIn(block: Node): Letter[] {
  return block.children.flatMap((child): Letter[] => {
    const marks = child.marks
      .map((mark) => NAMES[mark.type.name] ?? `link ${String(mark.attrs.href)}`)
      .toSorted()
      .join(', ')

    return child.isText ? [...child.textContent].map((letter) => ({ letter, marks })) : [{ letter: ' ', marks }]
  })
}

/** The same said of what the editor holds: what its text has to say when it is written. */
export function meaningOfDoc(doc: Node): string[] {
  return doc.children.flatMap((block): string[] => {
    const kind = block.type.name
    const words = said(lettersIn(block))

    if (kind === 'drawing') {
      return ['marker']
    }

    if (kind === 'kept') {
      return meaningOfText(block.textContent)
    }

    if (kind === 'table') {
      return saidOfTable(
        block.children.map((row) => row.children.map((cell) => said(lettersIn(cell)).replaceAll('|', '%7C'))),
      )
    }

    if (block.isTextblock) {
      return words === '' ? [] : [kind === 'heading' ? `heading ${String(block.attrs.hashes)} ${words}` : `paragraph ${words}`]
    }

    const numbers: number[] = []
    const items: string[] = []
    let number = Number(block.attrs.start)

    for (const item of block.children) {
      const line = said(lettersIn(item.child(0)))

      if (line !== '') {
        number = item.attrs.number === null ? number : Number(item.attrs.number)
        numbers.push(number)
        items.push(line)
        number += 1
      }
    }

    return items.length === 0 ? [] : [`list ${kind === 'ordered_list' ? numbers.join() : ''} ${items.join('\n')}`]
  })
}
