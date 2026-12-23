import { expect, it } from 'vitest'
import { blocksOf, inlineOf, type Inline } from './markdownText'

/* WHICH LINKS A WRITTEN PAGE DRAWS, SAID ONCE FOR THE TWO LAYERS THAT ASK.
 *
 * The page reads its links in `markdownText.ts`, and the server reads them again before a page is
 * published (`WrittenLinks.java`), so that a link nobody can open is refused and not found by a
 * reader. Neither layer can run the other, so what the page finds is written down here, text by text,
 * and `WrittenLinksTest` asks the server about the same texts. When the reading of a text is changed
 * on purpose, `npx vitest run src/components/writtenLinks.test.ts -u` writes the list again, and the
 * test on the server says what has to follow.
 *
 * A name that begins with `xn--` and says nothing in any alphabet (`xn--a`) is left out: whether it is an
 * address is the one answer here that two versions of Node give differently, and so do browsers. The
 * server refuses every name that begins so, and `PageDraftChecksTest` asks it about that one.
 *
 * The texts are the ones the reviews of PR 978 tried, and random ones made of the pieces a link is
 * made of, from a number that is always the same. */

/** What the reviews of the change tried, and what each rule of the reading turns on. */
const WRITTEN = [
  '[pravilnik](/pravilnik)',
  '[a\nb](/nepostoji)',
  '[a\nb](javascript:x)',
  '[a\n\nb](/pravilnik)',
  '[a](/x\ny)',
  '[a\\\nb](/pravilnik)',
  '\\[a](/pravilnik)',
  '\\\\[a](/pravilnik)',
  '`[a](/pravilnik)`',
  '`` [a](/pravilnik)',
  '[a `b](/pravilnik)` c',
  '`[a`](/pravilnik)',
  '[a [b](/pravilnik)',
  '[a](/x[b](/pravilnik)',
  '[a](x [b](/pravilnik)',
  '[a\\]b](/pravilnik)',
  '[](/pravilnik)',
  '[a]()',
  '[a] (/pravilnik)',
  '- [a\n- b](/pravilnik)',
  '1. [a\n2. b](/pravilnik)',
  'reč [a\n2. b](/pravilnik)',
  'reč [a\n1. b](/pravilnik)',
  '## [a\nb](/pravilnik)',
  '[a\n---\nb](/pravilnik)',
  '[a\n[[gallery]]\nb](/pravilnik)',
  '| [a | b](/pravilnik) | [c](/pravilnik) |',
  '| [a](/pravilnik) |\n|---|\n| [b](/x|y) |',
  '| [a\u2028b](/pravilnik) | [c](/pravilnik) |',
  '[a\\\u2028b](/pravilnik)',
  '|',
  '[a](https://primer.rs:0000000000080/)',
  '[a](//zlo.example)',
  '[a](/\\zlo.example)',
  '[a](https://balkan.example@zlo.example/)',
  '[a](https://primer.rs/p@zlo.example)',
  '[a](https://primer.rs\u202e@zlo.example/p)',
  '[a](https://primer.rs/\u202ep)',
  '[a](https://primer.rs/\u200bp)',
  '[a](https://primer.rs/\u{e0001}p)',
  '[a](https://primer.rs/\u{1f3c3}p)',
  '[a](https://prim\u0435r.rs/)',
  '[a](https://niš.rs/)',
  '[a](https://primer.rs/niš)',
  '[a](https://prim%65r.rs/)',
  '[a](https://primer.rs\\@zlo.example/)',
  '[a](https://primer.rs:8080/x)',
  '[a](https://primer.rs:99999/x)',
  '[a](https://primer.rs:/x)',
  '[a](https://primer.rs:1:2/x)',
  '[a](https://primer.rs?x#y)',
  '[a](https://primer.rs#a@b)',
  '[a](https://primer.rs.)',
  '[a](https://)',
  '[a](https://127.0.0.1/)',
  '[a](https://[::1/)',
  '[a](https://[::1]/)',
  '[a](https://localhost/)',
  '[a](https:///primer.rs/)',
  '[a](https://xn--ni-1xa.rs/)',
  '[a](https://a..rs/)',
  '[a](https://a_b.rs/)',
  '[a](https://a!b.rs/)',
  '[a](HTTPS://primer.rs/)',
  '[a](mailto:liga@primer.rs)',
  '[a](mailto:Ime.Prezime+liga@mail.primer.rs)',
  '[a](mailto:liga@primer)',
  '[a](mailto:liga@@primer.rs)',
  '[a](mailto:liga@-primer.rs)',
  '[a](mailto:liga@primer-.rs)',
  '[a](mailto:liga@primer.r2)',
  '[a](mailto:.liga@primer.rs)',
  '[a](mailto:www.liga@primer.rs)',
  '[a](mailto:liga@primer.rs?subject=x)',
  '[a](mailto:)',
  '<script\n>[a](/pravilnik)',
]

/** What a random text is put together from: every mark the reading turns on, and addresses of each kind. */
const PIECES = [
  '[', '[', '](', '](', ']', '(', ')', ')', '[a](', '[b](/pravilnik)', '\\', '`', '\n', '\n', '\n\n', ' ', '\u00a0', '\u2028',
  '|', '\n| ', ' |\n', '\n- ', '\n1. ', '\n2. ', '\n## ', '\n---\n', '\n[[gallery]]\n', '*', '_', '<b', '>', 'a', 'č', '.', '@', ':', '%', '-',
  '/', '/pravilnik', '/nepostoji', '//zlo.example', '/\\zlo.example', 'https://', 'https://primer.rs', 'http://primer.rs:8080/x',
  'https://a@zlo.example', 'https://primer.rs:99999', 'https://127.0.0.1', 'https://xn--ni-1xa.rs', 'https://niš.rs', 'mailto:',
  'mailto:liga@primer.rs', 'mailto:liga', 'javascript:x', '\u202e', '\u200b', '?x', '#y',
]

const HOW_MANY = Number(process.env.WRITTEN_LINKS ?? 1200)

/** The same numbers every time and on every machine (mulberry32). */
function numbers(seed: number): () => number {
  let state = seed

  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

function randomTexts(count: number): string[] {
  const next = numbers(978)
  const piece = () => String(PIECES[Math.floor(next() * PIECES.length)])
  /* One in five is the shape of a link around whatever comes, since pieces alone seldom make one. */
  const part = () => (next() < 0.2 ? `[${piece()}${piece()}](${piece()}${next() < 0.3 ? piece() : ''})` : piece())

  return Array.from({ length: count }, () => Array.from({ length: 3 + Math.floor(next() * 14) }, part).join(''))
}

function linksOf(pieces: Inline[]): string[] {
  return pieces.flatMap((piece) => {
    if (piece.kind === 'link') {
      return [piece.url]
    }

    return piece.kind === 'strong' || piece.kind === 'em' ? linksOf(piece.children) : []
  })
}

/** The addresses the page makes links to, in order: each block read the way `Markdown.tsx` reads it. */
function drawnIn(text: string): string[] {
  return blocksOf(text)
    .flatMap((block): string[] => {
      switch (block.kind) {
        case 'heading':
          return [block.text]
        case 'list':
          return block.items
        case 'table':
          return block.rows.flat()
        case 'paragraph':
          return [block.lines.join('\n')]
        default:
          return []
      }
    })
    .flatMap((line) => linksOf(inlineOf(line, false)))
}

/** One text a line, in ASCII, so what cannot be seen can be read in a diff. */
function asLines(texts: string[]): string {
  const lines = texts.map((text) => JSON.stringify([text, drawnIn(text)]))

  return `[\n${lines.join(',\n')}\n]\n`.replace(/[^\n -~]/g, (one) => `\\u${one.charCodeAt(0).toString(16).padStart(4, '0')}`)
}

it('are the ones the server is asked about, for every text the two layers read', async () => {
  const texts = [...WRITTEN, ...randomTexts(HOW_MANY)]
  const withLinks = texts.filter((text) => drawnIn(text).length > 0)

  /* Floors under the list: a fifth of it at least has a link, and a fifth has none. */
  expect(withLinks.length).toBeGreaterThan(texts.length / 5)
  expect(texts.length - withLinks.length).toBeGreaterThan(texts.length / 5)

  await expect(asLines(texts)).toMatchFileSnapshot(process.env.WRITTEN_LINKS_FILE ?? '../test/writtenLinks.json')
})
