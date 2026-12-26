import { blocksOf } from '../../components/markdownText'
import { aBox, anArticle, ARTICLES } from '../../test/pagesOnTheServer'
import { at, must } from '../../test/at'
import type { Box } from './pageAnswers'
import { changesBetween, differences, linesOfPieces, paragraphsIn, stretchesOf, type Piece } from './pageDiff'

const said = (pieces: Piece[]) => pieces.map(({ what, words }) => `${{ same: '', added: '+', removed: '-' }[what]}${words}`)
const before = (pieces: Piece[]) => pieces.filter((one) => one.what !== 'added').map((one) => one.words).join('')
const after = (pieces: Piece[]) => pieces.filter((one) => one.what !== 'removed').map((one) => one.words).join('')

describe('two texts laid over each other', () => {
  it('say one word that changed, with what is gone before what came', () => {
    expect(said(differences('Prvi red.\nBodovi se sabiraju.\nKraj.', 'Prvi red.\nBodovi se množe.\nKraj.'))).toEqual([
      'Prvi red.\nBodovi se ',
      '-sabiraju.',
      '+množe.',
      '\nKraj.',
    ])
  })

  it('say a line that came and a line that went whole', () => {
    expect(said(differences('A\nB\n', 'A\nX\nB\n'))).toEqual(['A\n', '+X\n', 'B\n'])
    expect(said(differences('A\nX\nB\n', 'A\nB\n'))).toEqual(['A\n', '-X\n', 'B\n'])
    expect(said(differences('A\n', 'A\nB'))).toEqual(['A\n', '+B'])
  })

  it('say nothing of two that are the same, and everything of one that was empty', () => {
    expect(said(differences('A\nB', 'A\nB'))).toEqual(['A\nB'])
    expect(said(differences('', 'A'))).toEqual(['+A'])
    expect(said(differences('A', ''))).toEqual(['-A'])
  })

  /* Whatever the comparison decides, the two texts have to come out of it as they went in. */
  it.each([
    ['a b c a b', 'b c a'],
    ['a\nb\nc\nd', 'd\nc\nb\na'],
    ['jedan dva\ntri  četiri\n\n', '\njedan tri\n četiri pet\n'],
    /* The end of a line kept beside a changed word (PR 1008, N3): a blank added, and blanks that are not a part of one another. */
    ['a b\n### H', 'a x\n\n### H'],
    ['a b \n\n### H', 'a x\n### H'],
  ])('hold both texts whole: %j and %j', (one, other) => {
    const pieces = differences(one, other)

    expect(before(pieces)).toBe(one)
    expect(after(pieces)).toBe(other)
  })

  it('keep the end of a line as theirs only where both texts have one', () => {
    expect(said(differences('a f\n', 'a x'))).toEqual(['a ', '-f\n', '+x'])
  })

  it('of two too long to be laid over, one is replaced whole by the other, and at once', () => {
    const one = Array.from({ length: 2_100 }, (_, at) => `a${String(at)}`).join(' ')
    const other = Array.from({ length: 2_100 }, (_, at) => `b${String(at)}`).join(' ')

    expect(said(differences(one, other))).toEqual([`-${one}`, `+${other}`])
  })
})

describe('the lines of a compared text', () => {
  const lines = (was: string, now: string) => linesOfPieces(differences(was, now)).map(({ pieces, heading, marks }) => ({ says: said(pieces), heading, marks }))

  it('show a heading as one and not its marks, where the mark is the same and where the whole line is new or gone', () => {
    expect(lines('### Član 1. Cena\nReči.', '### Član 1. Rok\nReči.')).toEqual([
      { says: ['Član 1. ', '-Cena', '+Rok', '\n'], heading: true, marks: [] },
      { says: ['Reči.'], heading: false, marks: [] },
    ])
    expect(lines('A\n', 'A\n## Nov\n')).toEqual([
      { says: ['A\n'], heading: false, marks: [] },
      { says: ['+Nov\n'], heading: true, marks: [] },
    ])
    expect(lines('A\n## Star\n', 'A\n')[1]).toEqual({ says: ['-Star\n'], heading: true, marks: [] })
  })

  it('name the mark where it is what changed: a paragraph made a heading, a heading made a paragraph, another rank', () => {
    expect(lines('Član 1.', '### Član 1.')).toEqual([{ says: ['Član 1.'], heading: true, marks: [{ what: 'added', level: 3 }] }])
    expect(lines('### Član 1.', 'Član 1.')).toEqual([{ says: ['Član 1.'], heading: false, marks: [{ what: 'removed', level: 3 }] }])
    expect(lines('### Član 1.', '## Član 1.')).toEqual([
      { says: ['Član 1.'], heading: true, marks: [{ what: 'removed', level: 3 }, { what: 'added', level: 2 }] },
    ])
  })

  it('say a mark that changed on what was the last line, though a line came after it', () => {
    expect(lines('### Kraj', '## Kraj\nDodato')[0]).toEqual({ says: ['Kraj\n'], heading: true, marks: [{ what: 'removed', level: 3 }, { what: 'added', level: 2 }] })
  })

  it('keep the mark of each line its own, also where the lines around it changed', () => {
    expect(lines('Prvi\n### Drugi\nKraj', '### Prvi\nDrugi\nKraj')).toEqual([
      { says: ['Prvi\n'], heading: true, marks: [{ what: 'added', level: 3 }] },
      { says: ['Drugi\n'], heading: false, marks: [{ what: 'removed', level: 3 }] },
      { says: ['Kraj'], heading: false, marks: [] },
    ])
    expect(lines('### Cena 1', '### Rok 1')).toEqual([{ says: ['-Cena', '+Rok', ' 1'], heading: true, marks: [] }])
  })

  it('leave alone what only looks like a mark', () => {
    expect(lines('#oznaka i # znak', '#oznaka i # znak')).toEqual([{ says: ['#oznaka i # znak'], heading: false, marks: [] }])
    expect(lines('##', '##')).toEqual([{ says: [], heading: true, marks: [] }])
  })
})

describe('what is folded of a compared text', () => {
  const shown = (was: string, now: string) =>
    stretchesOf(linesOfPieces(differences(was, now))).map((one) => (one.folded ? paragraphsIn(one.lines) : said(one.lines.flatMap((line) => line.pieces)).join('').trim()))

  it('is what did not change where it is long, but for the heading the change stands under', () => {
    expect(shown('### A\n\nPrvi.\n\nDrugi.\n\n### B\n\nTreći.\n\nStaro.\n\nPeti.\n\nŠesti.', '### A\n\nPrvi.\n\nDrugi.\n\n### B\n\nTreći.\n\nNovo.\n\nPeti.\n\nŠesti.')).toEqual([2, 'B', 'Treći.', '-Staro.+Novo.', 2])
  })

  it('is nothing of a short one, and the whole of one where nothing changed', () => {
    expect(shown('Prvi.\nStaro.\nTreći.', 'Prvi.\nNovo.\nTreći.')).toEqual(['Prvi.', '-Staro.+Novo.', 'Treći.'])
    expect(shown('Prvi.\nDrugi.', 'Prvi.\nDrugi.')).toEqual([2])
    /* No heading stands over a change that is not there. */
    expect(shown('Staro.\n### B\nDrugi.', 'Novo.\n### B\nDrugi.')).toEqual(['-Staro.+Novo.', 1])
  })

  it('leaves the head of the table over the row that changed, once, and counts neither rows nor headings nor drawings', () => {
    const table = (first: string, last: string) => `Uvod.\n\n| Podatak | Rok |\n|---|---|\n| Ime | ${first} |\n| Adresa | 2 |\n| Broj | 3 |\n| Slika | ${last} |\n\n### B\n\n[[gallery]]`

    expect(shown(table('1', '30'), table('1', '60'))).toEqual(['Uvod.', '| Podatak | Rok |', 0, '| Slika | -30+60 |', 0])
    /* The second row stands in the table whose head is there already. */
    expect(shown(table('1', '30'), table('9', '60'))).toEqual(['Uvod.', '| Podatak | Rok |', '|---|---|', '| Ime | -1+9 |', 0, '| Slika | -30+60 |', 0])
    expect(shown('- a\n- b\n3. c\nStaro.', '- a\n- b\n3. c\nNovo.')).toEqual([3, '-Staro.+Novo.'])
    /* A change under a table is not in it. */
    expect(shown('| A |\n|---|\n| 1 |\nStaro.', '| A |\n|---|\n| 1 |\nNovo.')).toEqual([0, '-Staro.+Novo.'])
  })

  /* THE GUARD OF THE WHOLE COMPARISON (the review of PR 1002): the texts of the reviewer's own series, with paragraphs joined
     and divided among the changes. What a visitor reads is asked of the reader that draws the page, `blocksOf`. */
  it('is never anything that changed, and no paragraph is lost, whatever was typed, joined, divided or moved', () => {
    const LINES = ['### Glava', '## Glava', 'Glava', 'Prvi pasus. Drugi deo.', 'Drugi pasus.', '- stavka', '* stavka', '1. stavka', '2027. godina', '', '', ' ', '| a | b |', '|---|---|', '[[gallery]]']
    let seed = 7
    const next = (under: number) => (seed = (seed * 48271) % 2147483647) % under
    const some = () => Array.from({ length: next(14) }, () => at(LINES, next(LINES.length)))
    const other = (line: string): string[] => at([[], [line, line], [at(LINES, next(LINES.length)), line], ['', line], line.split(/(?<=\.) /), [line.replace('pasus', 'red')], [`- ${line}`]], next(7))
    const blanks = (line: string): string[] => (line.trim() === '' ? [] : next(3) === 0 ? ['', line] : [line])
    const drawn = (text: string) => JSON.stringify(blocksOf(text))
    /* The lines with words of one of the two texts, without the marks of headings, and every point of a list written alike. */
    const read = (text: string) => text.split('\n').map((one) => one.trim().replace(/^#+ /, '').replace(/(?<=^|\s)[-*•](?=\s|$)/g, '•')).filter((one) => one !== '')
    const count = { folded: 0, blanksOnly: 0 }

    for (let time = 0; time < 1500; time += 1) {
      const was = some()
      const kind = next(5)
      const now = kind === 0 ? some() : was.flatMap((one) => (kind === 1 ? blanks(one) : next(5) > 0 ? [one] : other(one)))
      const [before, after] = [was.join('\n'), now.join('\n')]
      const lines = linesOfPieces(differences(before, after))
      const stretches = stretchesOf(lines)
      const hidden = stretches.filter((one) => one.folded).flatMap((one) => one.lines)
      const seen = stretches.filter((one) => !one.folded).flatMap((one) => one.lines)
      const textOf = (gone: Piece['what']) => read(lines.flatMap((one) => one.pieces).filter((one) => one.what !== gone).map((one) => one.words).join(''))
      const pair = `${JSON.stringify(before)} and ${JSON.stringify(after)}`

      expect(stretches.flatMap((one) => one.lines), pair).toEqual(lines)
      expect(hidden.filter((one) => one.changed || one.marks.length > 0 || one.pieces.some((piece) => piece.what !== 'same')), pair).toEqual([])
      expect([textOf('added'), textOf('removed')], pair).toEqual([read(before), read(after)])
      expect(seen.some((one) => one.marks.length > 0 || one.pieces.some((piece) => piece.what !== 'same' && piece.words.trim() !== '')) || drawn(before) === drawn(after), pair).toBe(true)

      count.folded += hidden.length
      count.blanksOnly += drawn(before) !== drawn(after) && was.join('') === now.join('') ? 1 : 0
    }

    expect(count.folded).toBeGreaterThan(500)
    expect(count.blanksOnly).toBeGreaterThan(30)
  })
})

describe('blanks that changed and no word with them', () => {
  const lines = (was: string, now: string) => linesOfPieces(differences(was, now)).map(({ pieces }) => said(pieces).join('').replace('\n', '¶'))

  it('are said as the paragraphs that were and the ones that are, where two were made one or one two', () => {
    expect(lines('Uvod.\n\nPrvi.\n\nDrugi.\n\nKraj.', 'Uvod.\n\nPrvi.\nDrugi.\n\nKraj.')).toEqual(['Uvod.¶', '¶', '-Prvi.¶', '-¶', '-Drugi.¶', '+Prvi.¶', '+Drugi.¶', '¶', 'Kraj.'])
    expect(lines('Prvi.\nDrugi.', 'Prvi.\n\nDrugi.')).toEqual(['-Prvi.¶', '-Drugi.¶', '+Prvi.¶', '+¶', '+Drugi.'])
    /* A line broken in its middle, with words after the break, and three made one. */
    expect(lines('Prvi. Drugi  deo.\nKraj.', 'Prvi.\nDrugi deo.\nKraj.')).toEqual(['-Prvi. Drugi  deo.¶', '+Prvi.¶', '+Drugi deo.¶', 'Kraj.'])
    expect(lines('A.\n\nB.\n\nC.', 'A.\nB.\nC.')).toEqual(['-A.¶', '-¶', '-B.¶', '-¶', '-C.¶', '+A.¶', '+B.¶', '+C.'])
    /* The line that was ends where its last word does, though something was put before that word. */
    expect(lines('Prvi. Drugi kraj.', 'Prvi.\nDrugi\nUmetak\nkraj.')).toEqual(['-Prvi. Drugi kraj.¶', '+Prvi.¶', '+Drugi¶', '+Umetak¶', '+kraj.'])
  })

  /* The review of PR 1002, second round: the join was not seen where a word next to it had changed. */
  it('are said so beside a word that is new or gone as well', () => {
    expect(lines('Prvi kraj.\n\nDrugi.', 'Prvi svrsetak.\nDrugi.')).toEqual(['-Prvi kraj.¶', '-¶', '+Prvi svrsetak.¶', 'Drugi.'])
    expect(lines('Prvi.\n\nStaro pocinje.', 'Prvi.\nNovo pocinje.')).toEqual(['-Prvi.¶', '-¶', '-Staro pocinje.¶', '+Prvi.¶', '+Novo pocinje.'])
    expect(lines('Prvi.\nX.\n\nDrugi.', 'Prvi.\nDrugi.')).toEqual(['-Prvi.¶', '-X.¶', '-¶', '-Drugi.¶', '+Prvi.¶', '+Drugi.'])
    /* And one divided beside a new word. */
    expect(lines('Prvi. Drugi kraj.', 'Prvi.\n\nNovi Drugi kraj.')).toEqual(['-Prvi. Drugi kraj.¶', '+Prvi.¶', '+¶', '+Novi Drugi kraj.'])
  })

  /* The blank line between two struck lines goes with them, so what stands before the lines said again is not struck too. */
  it('leave the line before the ones said again as it is', () => {
    expect(lines('Uvod.\nStaro jedan.\n\nStaro dva.', 'Uvod.\nNovo jedan.\nNovo dva.')).toEqual([
      'Uvod.¶',
      '-Staro jedan.¶',
      '-¶',
      '-Staro dva.¶',
      '+Novo jedan.¶',
      '+Novo dva.',
    ])
  })

  /* A paragraph that came or went as a whole, between others, takes its blank lines with it and nothing else is said. */
  it('are left as they are beside a whole paragraph that is new or gone, and inside of a line', () => {
    expect(lines('A.\n\nX.\n\nB.', 'A.\n\nB.')).toEqual(['A.¶', '¶', '-X.¶', '-¶', 'B.'])
    expect(lines('A.\n\nB.', 'A.\n\nX.\n\nB.')).toEqual(['A.¶', '¶', '+X.¶', '+¶', 'B.'])
    expect(lines('A.\n\nX.\n\nY.\n\nB.', 'A.\n\nB.')).toEqual(['A.¶', '¶', '-X.¶', '-¶', '-Y.¶', '-¶', 'B.'])
    expect(lines('A.\nX.\nB.', 'A.\nB.')).toEqual(['A.¶', '-X.¶', 'B.'])
    expect(lines('Prvi  pasus.', 'Prvi pasus.')).toEqual(['Prvi-  + pasus.'])
  })

  it('are no change where the page is drawn the same with them and without them', () => {
    expect(lines('### A\nPrvi.\n\n\nDrugi.', '### A\n\nPrvi.\n\n\nDrugi.')).toEqual(['A¶', '¶', 'Prvi.¶', '¶', '¶', 'Drugi.'])
    expect(lines('### A\n\nPrvi.\n\n\nDrugi.', '### A\nPrvi.\n\nDrugi.')).toEqual(['A¶', 'Prvi.¶', '¶', 'Drugi.'])
    expect(linesOfPieces(differences('Prvi.\n\n\nDrugi.', 'Prvi.\n\nDrugi.')).some((one) => one.changed)).toBe(false)
  })
})

/* THE GUARD OF WHAT IS SEEN (the review of PR 1002, second round): whatever was done to the paragraphs, both texts have to
   be read off the lines as they are shown, their words and where every line and every paragraph of them ends. A reader
   passes over a line that is wholly of the other text, with the blank lines that stand between two such, and reads every
   other break, because a break struck out or added looks like any other. */
describe('what is read off a compared text', () => {
  const paragraphs = (text: string) =>
    text
      .split(/\n[^\S\n]*(?:\n[^\S\n]*)+/)
      .map((paragraph) => paragraph.split('\n').map((line) => line.split(/\s+/).filter((one) => one !== '')).filter((line) => line.length > 0))
      .filter((paragraph) => paragraph.length > 0)

  function readOff(was: string, now: string, other: Piece['what']) {
    const lines = linesOfPieces(differences(was, now))
    const gone = lines.map(({ pieces }) => {
      const words = pieces.filter((one) => one.words.trim() !== '')

      return words.length === 0 ? undefined : words.every((one) => one.what === other)
    })

    return lines
      .flatMap(({ pieces }, at) => {
        const passed =
          gone[at] ??
          (gone.slice(0, at).findLast((one) => one !== undefined) === true &&
            gone.slice(at + 1).find((one) => one !== undefined) === true &&
            pieces.every((one) => one.what === other))

        return passed ? [] : pieces.map((one) => (one.what !== other ? one.words : one.words.endsWith('\n') ? '\n' : ''))
      })
      .join('')
  }

  /* What is folded is read as it stands in both texts, so no folded line may begin a paragraph in the one and go on in
     one in the other: the preview is what an administrator reads before publishing. */
  it('folds no line that was joined to the one before it, or divided from it', () => {
    const tail = '\n\nTreći ostaje.\n\nČetvrti ostaje.'
    const shown = (was: string, now: string) =>
      stretchesOf(linesOfPieces(differences(was + tail, now + tail)))
        .filter((one) => !one.folded)
        .flatMap((one) => one.lines.map((line) => said(line.pieces).join('').trim()))

    expect(shown('Prvi do kraja meseca.\n\nDrugi ostaje.', 'Prvi do petka.\nDrugi ostaje.')).toContain('Drugi ostaje.')
    expect(shown('Prvi do petka.\nDrugi ostaje.', 'Prvi do kraja meseca.\n\nDrugi ostaje.')).toContain('+Drugi ostaje.')
    /* And where neither happened the line is folded with the rest. */
    expect(shown('Prvi stari.\n\nDrugi ostaje.', 'Prvi novi.\n\nDrugi ostaje.')).not.toContain('Drugi ostaje.')
  })

  it('is both texts with their lines and paragraphs, whatever was joined, divided, changed, added or taken out', () => {
    const WORDS = ['Prvi', 'drugi', 'kraj.', 'rok.', '30', '60', 'dana']
    let seed = 11
    const next = (under: number) => (seed = (seed * 48271) % 2147483647) % under
    const line = () => Array.from({ length: 1 + next(4) }, () => at(WORDS, next(WORDS.length))).join(' ')
    const some = () => Array.from({ length: 1 + next(8) }, () => (next(3) === 0 ? '' : line()))
    const changed = (one: string): string[] => {
      const words = one.split(' ')
      const where = at([0, words.length - 1, next(words.length)], next(3))

      return at(
        [
          [words.toSpliced(where, 1, 'novo').join(' ')],
          [words.toSpliced(where, 0, 'novo').join(' ')],
          [words.toSpliced(where, 1).join(' ')],
          [words.slice(0, where).join(' '), words.slice(where).join(' ')],
          [words.slice(0, where).join(' '), '', words.slice(where).join(' ')],
          [],
          [one, line()],
          [one, '', line(), ''],
        ],
        next(8),
      )
    }
    let joined = 0

    for (let time = 0; time < 3000; time += 1) {
      const was = some()
      /* Some breaks of lines are lost, and some lines beside them changed. */
      const now = was
        .flatMap((one) => (one === '' ? (next(2) === 0 ? [] : [one]) : next(4) > 0 ? [one] : changed(one)))
        .join('\n')
      const before = was.join('\n')
      const pair = `${JSON.stringify(before)} and ${JSON.stringify(now)}`

      expect(paragraphs(readOff(before, now, 'added')), pair).toEqual(paragraphs(before))
      expect(paragraphs(readOff(before, now, 'removed')), pair).toEqual(paragraphs(now))
      joined += paragraphs(now).length < paragraphs(before).length && now !== before ? 1 : 0
    }

    expect(joined).toBeGreaterThan(300)
  })
})

describe('an item of a list in a compared text', () => {
  const items = (was: string, now: string) => linesOfPieces(differences(was, now)).map(({ item, pieces }) => [item, ...said(pieces)])

  it('is read with a point or its number and not with the mark it is written by', () => {
    expect(items('- Staro ime\n* Drugo\n3. Treće', '- Novo ime\n* Drugo\n3. Treće')).toEqual([[true, '• ', '-Staro', '+Novo', ' ime\n'], [true, '• Drugo\n'], [true, '3. Treće']])
    expect(items('A', 'A\n- Dodata')).toEqual([[false, 'A', '+\n'], [true, '+• Dodata']])
    /* A date begins a paragraph in the same way, and one without a word is still an item that is new or gone. */
    expect(items('A\n31. decembra.', 'A')).toEqual([[false, 'A', '-\n'], [true, '-31. decembra.']])
    expect(items('A\n', 'A\n- ')).toEqual([[false, 'A\n'], [true, '+• ']])
  })

  it('keeps the mark among its words where the mark is what changed, and is none where it only looks like one', () => {
    expect(items('1. Stavka', '2. Stavka')).toEqual([[false, '-1.', '+2.', ' Stavka']])
    expect(items('Stavka', '- Stavka')).toEqual([[false, '+- ', 'Stavka']])
    expect(items('-5 stepeni', '-5 stepeni')).toEqual([[false, '-5 stepeni']])
    expect(items('2027. godina\n**Važno**', '2027. godina\n**Važno**')).toEqual([[true, '2027. godina\n'], [false, '**Važno**']])
  })
})

describe('what one version changed in another', () => {
  const words = (boxes: ReturnType<typeof aBox>[], title = { sr: 'Strana', en: 'Page' }) => ({ title, boxes })
  const one = (key: string) => aBox(key, [`Naslov ${key}`, `Tekst ${key}.`], [`Heading ${key}`, `Text ${key}.`])
  const [a, b, c] = [one('a'), one('b'), one('c')]

  it('is nothing between two that are the same', () => {
    expect(changesBetween(words([a, b, c]), words([a, b, c]))).toEqual([])
  })

  it('names a title, by the language it changed in', () => {
    expect(changesBetween(words([a]), words([a], { sr: 'Strana', en: 'The page' }))).toEqual([
      { section: null, heading: 'Strana', what: 'title', languages: ['en'] },
    ])
  })

  it('names a section whose words changed, once, by its languages', () => {
    const changed = { ...b, sr: { ...b.sr, body: `${b.sr.body} Još.` } }
    const heading = { ...b, en: { ...b.en, heading: 'Another' } }

    expect(changesBetween(words([a, b]), words([a, changed]))).toEqual([{ section: 'b', heading: b.sr.heading, what: 'changed', languages: ['sr'] }])
    expect(changesBetween(words([a, b]), words([a, heading]))).toEqual([{ section: 'b', heading: b.sr.heading, what: 'changed', languages: ['en'] }])
  })

  it('names what is new, what is gone, what moved and what lost its drawing', () => {
    expect(changesBetween(words([a, b]), words([c, a, b]))).toEqual([{ section: 'c', heading: c.sr.heading, what: 'new', languages: ['sr', 'en'] }])
    expect(changesBetween(words([a, b, c]), words([b, c]))).toEqual([{ section: 'a', heading: a.sr.heading, what: 'deleted', languages: ['sr', 'en'] }])
    /* The fewest that had to be taken elsewhere, and not every one that stands at another place now. */
    expect(changesBetween(words([a, b, c]), words([b, c, a])).map((one) => [one.section, one.what])).toEqual([['a', 'moved']])
    expect(changesBetween(words([{ ...a, gallery: 'prices' }]), words([{ ...a, gallery: null }])).map((one) => one.what)).toEqual(['drawing'])
  })
})

/* AN ARTICLE WHOSE NUMBER MOVED IS NO CHANGE OF THAT ARTICLE (the plan of 25.12.2026): what is told apart is the box, its
   section, and its order among the ones that stayed. */
describe('what is different in the articles of the rulebook', () => {
  const page = (boxes: readonly Box[]) => ({ title: { sr: 'Pravilnik', en: 'Rulebook' }, boxes: [...boxes] })
  const box = (key: string) => must(ARTICLES.find((one) => one.key === key), key)
  const its = (...keys: string[]) => page(keys.map(box))
  const rows = (one: ReturnType<typeof page>) => changesBetween(page(ARTICLES), one).map(({ section, what }) => [section, what])

  it('says only the one that was added, though every one after it has another number', () => {
    const [first, ...rest] = ARTICLES

    expect(rows(page([must(first, 'a section'), anArticle('nov', ['Novi', 'Tekst.'], ['New', 'Text.']), ...rest]))).toEqual([['nov', 'new']])
  })

  it('says only the one that went, and only the one that was taken to another section', () => {
    expect(rows(its('uvod', 'c1', 'c2', 'clanarina', 'c4', 'c5', 'kraj', 'c6'))).toEqual([['c3', 'deleted']])
    expect(rows(its('uvod', 'c1', 'clanarina', 'c3', 'c4', 'c5', 'kraj', 'c2', 'c6'))).toEqual([['c2', 'moved']])
    /* In the same section, past one of its neighbours. */
    expect(rows(its('uvod', 'c1', 'c2', 'clanarina', 'c4', 'c5', 'c3', 'kraj', 'c6'))).toEqual([['c3', 'moved']])
  })

  it('says of a section that moved that it did, and nothing of the articles that went with it', () => {
    expect(rows(its('uvod', 'c1', 'c2', 'kraj', 'c6', 'clanarina', 'c3', 'c4', 'c5'))).toHaveLength(1)
  })
})

/* PR 1008, the review's Z1 and N3. */
describe('an item that reads otherwise, and a blank line that went beside a changed word', () => {
  const shown = (was: string, now: string) => linesOfPieces(differences(was, now))
  const read = (was: string, now: string) => shown(was, now).map((line) => `${line.changed ? '*' : ' '}${said(line.pieces).join('|').replaceAll('\n', '')}`)

  it('folds no item that is drawn as words of a paragraph, because the item above it lost its mark', () => {
    const lines = shown('1. a\n2. b\n3. c\n4. d', '1. a\n20 b\n3. c\n4. d')

    expect(lines.map((one) => one.changed)).toEqual([false, true, true, true])
    expect(stretchesOf(lines).filter((one) => one.folded)).toEqual([])
    /* And the other way round, where the words become items again. */
    expect(shown('1. a\n20 b\n3. c\n4. d', '1. a\n2. b\n3. c\n4. d').map((one) => one.changed)).toEqual([false, true, true, true])
  })

  it.each([
    ['1. a b\n2. c d\n3. e f\n\n### H', '1. a b\n2. c d\n3. e x\n### H', ['1. a b', '2. c d']],
    ['a b\nc d\ne f\n\n### H', 'a b\nc d\ne x\n### H', ['a b', 'c d']],
    ['a b\nc d\ne f\n### H', 'a b\nc d\ne x\n\n### H', ['a b', 'c d']],
  ])('says nothing gone and come of what nobody touched: %j to %j', (was, now, untouched) => {
    expect(read(was, now).slice(0, 2)).toEqual(untouched.map((one) => ` ${one}`))
  })
})
