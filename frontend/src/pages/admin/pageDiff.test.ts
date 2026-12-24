import { aSection } from '../../test/pagesOnTheServer'
import { at } from '../../test/at'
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
  ])('hold both texts whole: %j and %j', (one, other) => {
    const pieces = differences(one, other)

    expect(before(pieces)).toBe(one)
    expect(after(pieces)).toBe(other)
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
    expect(shown('### A\n\nPrvi.\n\nDrugi.\n\n### B\n\nTreći.\n\nStaro.\n\nPeti.\n\nŠesti.', '### A\n\nPrvi.\n\nDrugi.\n\n### B\n\nTreći.\n\nNovo.\n\nPeti.\n\nŠesti.')).toEqual([3, 'B', 'Treći.', '-Staro.+Novo.', 2])
  })

  it('is nothing of a short one, and the whole of one where nothing changed', () => {
    expect(shown('Prvi.\nStaro.\nTreći.', 'Prvi.\nNovo.\nTreći.')).toEqual(['Prvi.', '-Staro.+Novo.', 'Treći.'])
    expect(shown('Prvi.\nDrugi.', 'Prvi.\nDrugi.')).toEqual([2])
    /* No heading stands over a change that is not there. */
    expect(shown('Staro.\n### B\nDrugi.', 'Novo.\n### B\nDrugi.')).toEqual(['-Staro.+Novo.', 2])
  })

  it('is never anything that changed, a mark and a blank line too, and every line is there once and in its place', () => {
    const LINES = ['### Glava', '## Glava', 'Glava', 'Prvi pasus.', 'Drugi pasus.', '- stavka', '* stavka', '1. stavka', '2. stavka', '', ' ', '| a | b |']
    let seed = 7
    const next = (under: number) => (seed = (seed * 48271) % 2147483647) % under
    const some = () => Array.from({ length: next(14) }, () => at(LINES, next(LINES.length)))
    let folded = 0

    for (let time = 0; time < 3000; time += 1) {
      const was = some()
      const now = next(4) === 0 ? some() : was.flatMap((one) => (next(5) > 0 ? [one] : next(2) > 0 ? [] : [at(LINES, next(LINES.length)), one]))
      const pieces = differences(was.join('\n'), now.join('\n'))
      const lines = linesOfPieces(pieces)
      const stretches = stretchesOf(lines)
      const hidden = stretches.filter((one) => one.folded).flatMap((one) => one.lines)

      expect(stretches.flatMap((one) => one.lines)).toEqual(lines)
      expect(hidden.filter((one) => one.changed || one.marks.length > 0 || one.pieces.some((piece) => piece.what !== 'same'))).toEqual([])
      expect(lines.filter((one) => one.changed).length > 0).toBe(pieces.some((one) => one.what !== 'same'))
      folded += hidden.length
    }

    expect(folded).toBeGreaterThan(1000)
  })
})

describe('an item of a list in a compared text', () => {
  const items = (was: string, now: string) => linesOfPieces(differences(was, now)).map(({ item, pieces }) => [item, ...said(pieces)])

  it('is read with a point or its number and not with the mark it is written by', () => {
    expect(items('- Staro ime\n* Drugo\n3. Treće', '- Novo ime\n* Drugo\n3. Treće')).toEqual([['• ', '-Staro', '+Novo', ' ime\n'], ['• ', 'Drugo\n'], ['3. ', 'Treće']])
    expect(items('A', 'A\n- Dodata')).toEqual([['', 'A', '+\n'], ['• ', '+Dodata']])
  })

  it('keeps the mark among its words where the mark is what changed, and is none where it only looks like one', () => {
    expect(items('1. Stavka', '2. Stavka')).toEqual([['', '-1.', '+2.', ' Stavka']])
    expect(items('Stavka', '- Stavka')).toEqual([['', '+- ', 'Stavka']])
    expect(items('-5 stepeni', '-5 stepeni')).toEqual([['', '-5 stepeni']])
    expect(items('2027. godina\n**Važno**', '2027. godina\n**Važno**')).toEqual([['2027. ', 'godina\n'], ['', '**Važno**']])
  })
})

describe('what one version changed in another', () => {
  const words = (sections: ReturnType<typeof aSection>[], title = { sr: 'Strana', en: 'Page' }) => ({ title, sections })
  const one = (key: string) => aSection(key, [`Naslov ${key}`, `Tekst ${key}.`], [`Heading ${key}`, `Text ${key}.`])
  const [a, b, c] = [one('a'), one('b'), one('c')]

  it('is nothing between two that are the same', () => {
    expect(changesBetween(words([a, b, c]), words([a, b, c]))).toEqual([])
  })

  it('names a title, by the language it changed in', () => {
    expect(changesBetween(words([a]), words([a], { sr: 'Strana', en: 'The page' }))).toEqual([
      { section: null, heading: 'Strana', what: 'title', languages: ['en'] },
    ])
  })

  it('names a section whose words changed, once, by its languages, and not for the day at its end', () => {
    const changed = { ...b, sr: { ...b.sr, body: `${b.sr.body} Još.` } }
    const heading = { ...b, en: { ...b.en, heading: 'Another' } }
    const dated = { ...b, sr: { ...b.sr, body: `${b.sr.body}\nPoslednja izmena: 28.11.2026.` } }

    expect(changesBetween(words([a, b]), words([a, changed]))).toEqual([{ section: 'b', heading: b.sr.heading, what: 'changed', languages: ['sr'] }])
    expect(changesBetween(words([a, b]), words([a, heading]))).toEqual([{ section: 'b', heading: b.sr.heading, what: 'changed', languages: ['en'] }])
    expect(changesBetween(words([a, dated]), words([a, b]))).toEqual([])
  })

  it('names what is new, what is gone, what moved and what lost its drawing', () => {
    expect(changesBetween(words([a, b]), words([c, a, b]))).toEqual([{ section: 'c', heading: c.sr.heading, what: 'new', languages: ['sr', 'en'] }])
    expect(changesBetween(words([a, b, c]), words([b, c]))).toEqual([{ section: 'a', heading: a.sr.heading, what: 'deleted', languages: ['sr', 'en'] }])
    expect(changesBetween(words([a, b]), words([b, a])).map((one) => [one.section, one.what])).toEqual([
      ['b', 'moved'],
      ['a', 'moved'],
    ])
    expect(changesBetween(words([{ ...a, gallery: 'prices' }]), words([{ ...a, gallery: null }])).map((one) => one.what)).toEqual(['drawing'])
  })
})
