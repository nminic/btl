import type { Draft, PageWords, Section, SentSection, Words } from '../pages/admin/pageAnswers'
import { changesBetween } from '../pages/admin/pageDiff'
import { must } from './at'
import { besideEachRow, rowsIn, savedByTheServer } from './englishByRows'
import { aDraft, aSection, aVersion, noDraft, saidBy, sentIn, TITLE } from './pagesOnTheServer'
import { answeredWith, did, refused, serverThat } from './serverAnswers'

/**
 * ANY ORDER OF WHAT CAN HAPPEN WHILE A PAGE IS WRITTEN (the review of PR 985): typing in either language and in any row,
 * another section and another language, a proposal asked for, come, late or failed, a save out, taken, refused or with its
 * answer lost, a section taken back, the page looked at, the window closed and opened again. And everybody else over the same
 * draft: a second window, a person who saves into it, throws it away or publishes it, all of it also while „Učitaj sačuvano”
 * is still reading, with every button of the window pressed under it.
 *
 * <p>Nothing here knows how the window keeps its draft. It presses and types through a `Hand`, reads what the window says, and
 * holds what it says to its own account of what each writer did: so one storm runs over the module alone, over the windows,
 * and over the shapes they had before. In the first round this asked for one window, one other person and proposals of one
 * row, over a server that knew nothing of rows, and three high faults went through it (second round, S1).
 */

export type Language = 'sr' | 'en'
type Field = 'heading' | 'body'

/** What can be seen of the window: null where that part of it is not drawn. */
export type Seen = {
  /** The words that are drawn, by the section and the language. */
  words: { key: string; language: Language; heading: string; body: string }[]
  title: { language: Language; words: string } | null
  /** The sections, and whether the window says that their English waits to be read; null where the list is not drawn. */
  toReview: Record<string, boolean> | null
  /** It says that everything is saved, and nothing beside that. */
  saved: boolean
  /** It says that another person's draft is in the way. */
  moved: boolean
  /** The version it says that his words are without, null where it says there is none; left out where that is not drawn. */
  without?: number | null
}

/** The writer's hands. Each answers whether there was anything to press. */
export type Hand = {
  see: () => Seen
  /** Brings a section into sight in one of its languages. */
  open: (key: string, language: Language) => boolean
  /** The same as something he does by itself: whether there was a language or a section to press. */
  turn: (key: string, language: Language) => boolean
  /** Types the token at the end of a row of the text, or of the heading. */
  type: (key: string, language: Language, field: Field, row: number, token: string) => boolean
  title: (language: Language, token: string) => boolean
  add: () => boolean
  remove: (key: string) => boolean
  move: (key: string) => boolean
  /** The number of the version the section went back to, or null where there was nothing to press. */
  takeBack: (key: string) => number | null
  ask: (key: string) => boolean
  read: (key: string) => boolean
  keepOld: (key: string) => boolean
  look: () => boolean
  back: () => boolean
  /** The number of the version it was compared with, or null where there was nothing to press. */
  compare: () => number | null
  overwrite: () => boolean
  load: () => boolean
  /** „Zatvori”; where it asks, „Nastavi uređivanje”, or „Zatvori bez čuvanja”: whether the window is gone, or null where
   *  there was nothing to press. */
  close: (withoutSaving: boolean) => Promise<boolean | null>
  /** Lets the time go by, with whatever comes in it. */
  wait: (ms: number) => Promise<void>
  /** Takes the window off the page. */
  end: () => Promise<void>
}

/** Draws a window over the page of that address, which begins with the draft as the server has it; `inVersion` are the sections
 *  of a version, for a hand with no window that reads them. */
export type Opens = (slug: string, begins: Draft, inVersion: (number: number) => readonly Section[]) => Promise<Hand>

/** What happened in the storms, and how often: a storm that never got there proves nothing of it. */
export type Tally = Record<string, number>

/** THREE SECTIONS OF SEVERAL ROWS, in two versions: a proposal is of rows, and so is what the server knows. */
const inVersion = (number: number): Section[] =>
  ['uvod', 'cene', 'kraj'].map((key) =>
    aSection(
      key,
      [`${key} sr`, `${key} prvi red.\n\n${key} drugi red, verzija ${String(number)}.\n\n${key} treći red.`],
      [`${key} en`, `${key} first row.\n\n${key} second row, version ${String(number)}.\n\n${key} third row.`],
    ),
  )

const pairOf = ({ sr, en }: { sr: Words; en: Words }): string => JSON.stringify([sr.heading, sr.body, en.heading, en.body])
const wordsIn = ({ title, sections }: { title: PageWords['title']; sections: readonly { key: string; sr: Words; en: Words }[] }): string =>
  JSON.stringify([title.sr, title.en, sections.map((one) => [one.key, pairOf(one)])])
const sameWords = (one: Words, other: Words): boolean => one.heading === other.heading && one.body === other.body

/** What takes a token out again, wherever in the text it stands. */
const GONE = '-'

/** A text with the token at the end of one of its rows that are not blank; or without one, where that is what is typed. */
export function typedInto(text: string, row: number, token: string): string {
  if (token.startsWith(GONE)) {
    return text.replace(new RegExp(`${token.slice(1)}(?!\\d)`), '')
  }

  const rows = text.split('\n')
  const written = rows.flatMap((one, at) => (one.trim() === '' ? [] : [at]))
  const at = written[Math.min(row, written.length - 1)] ?? rows.length - 1

  return rows.map((one, index) => (index === at ? `${one}${token}` : one)).join('\n')
}

/** What can happen, and how often in each kind of storm: one writer and the machine, two over one draft, a draft that is behind
 *  the latest version. Rolled evenly, the storm was all typing and another person, and in three hundred of them the machine
 *  answered twenty three times. */
const KINDS = [
  { type: 26, turn: 3, undo: 5, title: 2, add: 1, remove: 1, move: 2, takeBack: 4, ask: 20, read: 8, keepOld: 6, look: 4, back: 6, compare: 1, other: 2, discards: 2, publishes: 1, overwrite: 6, load: 5, close: 2, wait: 18 },
  { type: 24, turn: 3, undo: 5, title: 4, add: 2, remove: 2, move: 2, takeBack: 3, ask: 8, read: 5, keepOld: 3, look: 4, back: 6, compare: 2, other: 5, discards: 3, publishes: 1, overwrite: 9, load: 9, close: 2, wait: 20 },
  { type: 18, turn: 3, undo: 5, title: 3, add: 1, remove: 1, move: 1, takeBack: 3, ask: 6, read: 4, keepOld: 3, look: 14, back: 13, compare: 14, other: 4, discards: 2, publishes: 3, overwrite: 5, load: 5, close: 2, wait: 20 },
] as const

/** The same numbers for the same seed, on every machine. */
export function dice(seed: number) {
  let at = seed * 7919 + 17
  const roll = (below: number): number => {
    at = (at * 1103515245 + 12345) & 0x7fffffff

    return (at >> 8) % below
  }

  return { roll, chance: (percent: number) => roll(100) < percent, pick: <T,>(of: readonly T[]): T => must(of[roll(of.length)], 'one of them') }
}

type Pair = { sr: Words; en: Words }

/** A proposal the server made: of what, what it gives, and every pair of words that stood in the window since. */
type Asking = { key: string; sr: Words; en: Words; gives: Words; stood: Set<string> }

/** One writer at one window: what he did, kept by the storm and by nobody else. */
type Writer = {
  slug: string
  hand: Hand
  words: PageWords
  asking: Asking[]
  before: Map<string, { old: Words; put: Words }>
  /** The sections whose English he typed after the last letter of the Serbian. */
  typedLast: Set<string>
  /** The last draft the window was given. */
  given: Draft
  /** Every one it was given since a save of his was taken. */
  heard: Draft[]
  /** The one its words come from: of his last save, or loaded. */
  holds: Draft
  /** The revisions he may write over: the ones he began from, made, loaded or chose over. */
  may: Set<number>
  /** The versions his words have met: what he began or loaded is based on, and what he compared them with. */
  met: Set<number>
  /** The texts that left the window, for telling his own draft from another's. */
  sent: Set<string>
  /** „Učitaj sačuvano” is pressed, and nothing was typed or chosen since. */
  loading: boolean
  key: string
  puts: number
}

/** What a save carries. */
type Sending = Pick<Draft, 'revision' | 'basedOn' | 'title'> & { sections: SentSection[] }

/** A text of the page that was published. */
type Version = { title: PageWords['title']; sections: Section[] }

/** What the storms of a case have to come to, every one of these. */
export const HAPPENS = [
  'a proposal taken', 'kept the old', 'another saved', 'another threw it away', 'another published it', 'two windows', 'compared',
  'chose his own words', 'chose them over a new version', 'loaded', 'went on while it was read', 'pressed another button while it was read',
  'opened again', 'took his Serbian back',
] as const

/**
 * One storm: `opens` draws a window over the draft the server begins with, `steps` things happen in the order of the seed, and
 * then it calms down. What does not hold is answered, with what happened before it; null where everything did.
 */
export async function aStorm(seed: number, steps: number, opens: Opens, tally: Tally = {}): Promise<string | null> {
  const { roll, chance, pick } = dice(seed)
  const happened: string[] = []
  const wrong: string[] = []
  const said = (what: string) => void happened.push(what)
  const miss = (what: string) => void wrong.push(what)
  const count = (what: string) => {
    tally[what] = (tally[what] ?? 0) + 1
  }
  const kind = roll(KINDS.length)
  const often = Object.entries(must(KINDS[kind], 'a kind')).flatMap(([act, times]) => Array.from({ length: times }, () => act))
  const writers = new Map<string, Writer>()
  let letter = 0
  /* WHAT A PERSON DOES NEXT, and dice alone hardly ever do: waits for the proposal he asked for and types in it, meets the
     draft of another and chooses. Four in ten times something else happens all the same. */
  const soon: string[] = []
  const next = () => ` ~${String((letter += 1))}`

  /* THE SERVER: versions, and one draft behind a revision, whatever window it is written from. */
  const versions: Version[] = [1, 2].map((number) => ({ title: TITLE, sections: inVersion(number) }))
  const latest = () => versions.length
  const version = (number: number): Version => must(versions[number - 1], `version ${String(number)}`)
  let calm = false
  let revision = 10
  let proposals = 0
  let saved: Draft | null = null
  const without = (): Draft => noDraft({ basedOn: latest(), latest: latest(), title: version(latest()).title, sections: version(latest()).sections })
  const stands = (): Draft => (saved === null ? without() : { ...saved, latest: latest() })
  const keep = (what: { basedOn: number; title: PageWords['title']; sections: readonly SentSection[] }, savedBy: string) => {
    /* Where there is no draft, one begins with the version it says that it is based on, and not with the latest one. */
    const published = version(what.basedOn).sections
    const made = savedByTheServer(saved?.sections ?? published, published, what.sections)

    revision += 1
    saved = aDraft({
      revision,
      basedOn: what.basedOn,
      latest: latest(),
      savedBy,
      title: what.title,
      sections: made,
      changes: changesBetween(version(what.basedOn), { title: what.title, sections: made }),
    })

    /* THE ONE THING A READER COULD PAY FOR: the server lets out what it holds as read, and somebody must have read it. */
    made.forEach((one) => {
      if (one.englishReviewed && !isRead(one)) {
        miss(`the server holds the English of ${one.key} as read, and nobody read ${pairOf(one)}${rowsIn(one.en).some((row) => unread.has(row)) ? ' (a machine’s)' : ''}`)
      }
    })
  }

  /** The pairs of Serbian and English somebody has read: said so of the whole, or typed that row of English over that row. */
  const read = new Set<string>()
  const rowOf = (one: Pair, at: number) => JSON.stringify([rowsIn(one.sr)[at], rowsIn(one.en)[at]])
  const isRead = (one: Pair) =>
    read.has(pairOf(one)) || (rowsIn(one.sr).length === rowsIn(one.en).length && rowsIn(one.en).every((_row, at) => read.has(rowOf(one, at))))
  /** The rows a machine wrote that nobody has read. Typing in one makes it his, and says nothing of the others. */
  const unread = new Set<string>()
  const wasRead = (one: Pair) => {
    read.add(pairOf(one))
    rowsIn(one.en).forEach((row, at) => {
      unread.delete(row)
      read.add(rowOf(one, at))
    })
  }
  /** Of the rows of a section he has read the one he typed in, over the Serbian that stood beside it. */
  const wasTyped = (one: Pair, before: Words) => {
    rowsIn(one.en).forEach((row, at) => {
      if (row !== rowsIn(before)[at]) {
        read.add(rowOf(one, at))
      }
    })
  }

  versions.flatMap((one) => one.sections).forEach(wasRead)

  const later = () => new Promise<void>((come) => setTimeout(come, calm ? 1 : roll(4) === 0 ? 1 + roll(5000) : 1 + roll(300)))
  const sectionOf = (writer: Writer, key: string) => writer.words.sections.find((one) => one.key === key)
  /** Which words have stood since each proposal was made: it may take its place only over the ones it was made of, and the
   *  storm sees that it did only once it looks. */
  const stood = (writer: Writer) =>
    writer.asking.forEach((each) => {
      const one = sectionOf(writer, each.key)

      if (one !== undefined) {
        each.stood.add(pairOf(one))
      }
    })
  const put = (writer: Writer, key: string, how: (one: Section) => Section) => {
    writer.words = { ...writer.words, sections: writer.words.sections.map((one) => (one.key === key ? how(one) : one)) }
    stood(writer)
  }

  /** The English of a section reads otherwise than he left it: only a proposal of these very words may have done that. */
  const reads = (writer: Writer, key: string, en: Words, where: string) => {
    const one = sectionOf(writer, key)

    if (one === undefined || sameWords(one.en, en)) {
      return
    }

    const its = writer.asking.find((each) => each.key === key && sameWords(each.gives, en) && each.stood.has(pairOf(each)))

    if (its === undefined) {
      miss(`${where}: the English of ${key} reads „${en.body}” and he left „${one.en.body}”`)
    } else {
      const last = writer.before.get(key)

      count('a proposal taken')
      writer.before.set(key, { old: last !== undefined && sameWords(last.put, one.en) ? last.old : one.en, put: en })
      writer.typedLast.delete(key)
    }

    put(writer, key, (was) => ({ ...was, en }))
  }

  /** WHAT LEAVES THE WINDOW IS WHAT STANDS IN IT, and says of every English no more than is so. */
  const sending = (writer: Writer, body: Sending) => {
    writer.puts += 1
    writer.sent.add(wordsIn(body))
    body.sections.forEach((one) => reads(writer, one.key, one.en, 'in a save'))

    if (wordsIn(body) !== wordsIn(writer.words)) {
      miss(`a save went with ${wordsIn(body)} and he left ${wordsIn(writer.words)}`)
    }

    /* What another published while he wrote is not in his words: the draft may not say that it begins there.
       Where what was published is his own save, whose answer was lost, his words do come from it. */
    if (!writer.met.has(body.basedOn) && !writer.sent.has(wordsIn(version(body.basedOn)))) {
      miss(`a save says that it begins with Version ${String(body.basedOn)}, and his words never met it`)
    }

    if (writer.puts > 300) {
      miss('it saves without end')
    }

    body.sections.forEach((one) => {
      if (one.englishRead === 'said' && !isRead(one)) {
        miss(`a save says that he has read the English of ${one.key}, and he has not: ${pairOf(one)}`)
      }

      if (one.englishRead === 'written' && !writer.typedLast.has(one.key)) {
        miss(`a save says that the English of ${one.key} was typed after its Serbian, and it was not`)
      }
    })
  }

  const translated = (section: Section, basedOn: number) => {
    const id = (proposals += 1)
    const rows = besideEachRow(section, version(basedOn).sections.find((one) => one.key === section.key)).map(({ serbian, english, by }) => {
      const row = english ?? `${serbian.startsWith('## ') ? '## ' : ''}M${String(id)}(${serbian.replace('## ', '')})`

      return { row, from: english === null ? ('translated' as const) : by, was: english }
    })

    rows.filter((one) => one.from === 'translated').forEach((one) => unread.add(one.row))

    const [heading, ...body] = rows
    const old = rowsIn(section.en)

    return {
      gives: { heading: must(heading, 'the heading').row.slice(3), body: body.map((one) => one.row).join('\n') },
      englishOrigin: rows.some((one) => unread.has(one.row)) ? 'machine' : 'person',
      headingChanged: must(heading, 'the heading').from === 'translated' ? { from: 'translated', was: section.en.heading } : null,
      changed: body.flatMap((one, at) => (one.row === old[at + 1] ? [] : [{ line: at + 1, from: one.from, was: old[at + 1] ?? null }])),
      dropped: old.slice(rows.length),
    }
  }

  const server = serverThat((path, init) => {
    if (path === '/api/pages/standing') {
      return saidBy([])
    }

    const found = /^\/api\/pages\/([a-z-]+)\/(draft|versions)(?:\/(\w+))?$/.exec(path)
    const writer = writers.get(String(found?.[1]))

    if (found === null) {
      return null
    }

    const method = init?.method ?? 'GET'

    /* Read as it leaves the window, and not as it lands. */
    if (method === 'PUT' && writer !== undefined) {
      sending(writer, asSent(init))
    }

    const give = (one: Draft): Response => {
      begins.set(String(found[1]), one)

      if (writer !== undefined) {
        writer.given = one

        if (method === 'PUT') {
          writer.heard = [one]
          writer.holds = one
        } else {
          writer.heard.push(one)
        }
      }

      return saidBy(one)
    }

    return (async () => {
      const lost = !calm && chance(18) ? (chance(50) ? 'there' : 'back') : null

      await later()

      if (found[2] === 'versions') {
        const number = Number(found[3])

        return saidBy({ version: aVersion(number), ...version(number) })
      }

      if (method === 'GET') {
        return lost === null ? give(stands()) : answeredWith(502)
      }

      if (lost === 'there') {
        said('lost on the way there')

        return answeredWith(502)
      }

      if (found[3] === 'translated') {
        const asked = sentIn(init)
        const section = stands().sections.find((one) => one.key === asked.section)

        if (saved === null || asked.revision !== saved.revision || section === undefined) {
          return refused('theDraftHasMovedOn', 409)
        }

        const { gives, ...rest } = translated(section, saved.basedOn)

        await later()

        if (lost === 'back' || (!calm && chance(10))) {
          return refused('theTranslatorDidNotAnswer', 503)
        }

        if (writer !== undefined) {
          writer.asking.push({ key: section.key, sr: section.sr, en: section.en, gives, stood: new Set() })
          stood(writer)
        }

        return saidBy({ section: section.key, en: gives, ...rest })
      }

      if (method !== 'PUT') {
        return did()
      }

      const words = asSent(init)

      if (words.revision !== stands().revision) {
        return refused('theDraftHasMovedOn', 409)
      }

      if (writer !== undefined && saved !== null && !writer.may.has(saved.revision) && !writer.sent.has(wordsIn(saved))) {
        miss('a save went over the draft of another person he never chose over')
      }

      keep(words, 'Nikola Minić')
      writer?.may.add(revision)

      if (lost === 'back') {
        said('lost on the way back')

        return answeredWith(502)
      }

      return give(stands())
    })()
  })
  const begins = new Map<string, Draft>()

  /** Another person, straight at the server. */
  const another = {
    saves: (token: string) => {
      const { sections, basedOn, title } = stands()
      const at = roll(Math.max(1, sections.length))
      const language: Language = chance(50) ? 'sr' : 'en'
      const row = roll(3)
      const sent = sections.map((one, index): SentSection => {
        const { englishReviewed: _mark, ...its } = one

        return index === at
          ? { ...its, [language]: { ...one[language], body: typedInto(one[language].body, row, token) }, englishOrigin: 'person', englishRead: language === 'en' ? 'written' : 'no' }
          : { ...its, englishRead: 'no' }
      })
      const changed = sent[at]

      if (changed !== undefined && language === 'en') {
        wasTyped(changed, must(sections[at], 'the section').en)
      }

      keep({ basedOn, title, sections: sent }, 'Žarko Šarić')
      said(`another person saved ${String(revision)}:${token} in ${language} of ${String(changed?.key)}`)
      count('another saved')
    },
    discards: () => {
      if (saved !== null) {
        saved = null
        said('another person threw the draft away')
        count('another threw it away')
        soon.push('type', 'rest', chance(60) ? 'overwrite' : 'load')
      }
    },
    publishes: () => {
      if (saved !== null && saved.sections.every((one) => one.englishOrigin === 'person')) {
        versions.push({ title: saved.title, sections: saved.sections.map((one) => ({ ...one })) })
        saved = null
        said(`another person published Version ${String(latest())}`)
        count('another published it')
      }
    },
  }

  /** Opens a window over the page, and begins the account of whoever sits at it. */
  const sits = async (slug: string) => {
    begins.set(slug, stands())

    const hand = await opens(slug, stands(), (number) => version(number).sections)
    const given = must(begins.get(slug), 'the draft it begins with')

    writers.set(slug, {
      slug,
      hand,
      words: { title: given.title, sections: given.sections },
      asking: [],
      before: new Map(),
      typedLast: new Set(),
      given,
      heard: [given],
      holds: given,
      may: new Set([given.revision]),
      met: new Set([given.basedOn]),
      sent: new Set(),
      loading: false,
      key: '',
      puts: 0,
    })
  }

  /** What the window says now, against what he did. */
  const holds = (writer: Writer, when: string) => {
    const seen = writer.hand.see()

    /* What he asked for is there, and nothing he did came between. */
    if (writer.loading && !seen.moved) {
      /* Two readings may be out, the one he went on over and the one he pressed after it, and either may come last. */
      const its =
        writer.heard.findLast((said) =>
          seen.words.every((one) => said.sections.some((other) => other.key === one.key && sameWords(other[one.language], one))),
        ) ?? writer.given

      writer.holds = its
      writer.words = { title: its.title, sections: its.sections }
      writer.may.add(its.revision)
      writer.met = new Set([its.basedOn])
      writer.asking = []
      writer.before.clear()
      writer.typedLast.clear()
      writer.loading = false
      said(`loaded ${String(its.revision)}`)
      count('loaded')
    }

    for (const one of seen.words) {
      const its = sectionOf(writer, one.key)

      if (its === undefined) {
        continue
      }

      if (one.language === 'en') {
        reads(writer, one.key, { heading: one.heading, body: one.body }, when)
      } else if (!sameWords(its.sr, one)) {
        miss(`${when}: the Serbian of ${one.key} reads „${one.heading} ${one.body}” and he left „${its.sr.heading} ${its.sr.body}”`)
      }
    }

    if (seen.title !== null && seen.title.words !== writer.words.title[seen.title.language]) {
      miss(`${when}: the title reads „${seen.title.words}” and he left „${writer.words.title[seen.title.language]}”`)
    }

    if (seen.toReview !== null) {
      for (const one of writer.words.sections) {
        /* What he typed last is for the server to say, and it has not been asked yet. */
        if (seen.toReview[one.key] === false && !isRead(one) && !(writer.typedLast.has(one.key) && !seen.saved)) {
          miss(`${when}: the English of ${one.key} is shown as read, and nobody read ${pairOf(one)}`)
        }
      }
    }

    if (seen.moved && seen.without !== undefined) {
      const { latest: newest } = writer.given
      /* A comparison he asked for that was refused, or whose answer was lost, is one or the other: both are true to him. */
      const may = [...(newest > writer.holds.basedOn ? [newest] : []), ...(newest <= Math.max(...writer.met) ? [null] : [])]

      if (!may.includes(seen.without)) {
        miss(`${when}: it says that his words are without Version ${String(seen.without)}, and it is one of ${JSON.stringify(may)}`)
      }
    }

    if (seen.saved && ![writer.given, writer.holds].some((said) => wordsIn(said) === wordsIn(writer.words))) {
      miss(`${when}: it says „saved”, and the server never answered with what stands in the window`)
    }

    return seen
  }

  /** He typed or chose something: what „Učitaj sačuvano” still reads is not to come over it. */
  const goesOn = (writer: Writer) => {
    if (writer.loading) {
      writer.loading = false
      count('went on while it was read')
    }
  }

  /** The same of a button that has nothing to do with the choice: any of them, says the window. */
  const pressed = (writer: Writer) => {
    if (writer.loading) {
      count('pressed another button while it was read')
    }

    goesOn(writer)
  }

  const acts: Record<string, (writer: Writer, key: string) => void | Promise<void>> = {
    turn: (writer, key) => {
      const language = pick(['sr', 'en'] as const)

      if (writer.hand.turn(key, language)) {
        pressed(writer)
        said(`${writer.slug}: turned to the ${language} of ${key}`)
      }
    },
    type: (writer, key) => {
      /* In the English of a proposal more than in its Serbian. */
      const [language, field, row, token] = [chance(writer.before.has(key) ? 25 : 60) ? ('sr' as const) : ('en' as const), chance(25) ? ('heading' as const) : ('body' as const), roll(3), next()]

      writer.hand.open(key, language)
      holds(writer, 'before typing')

      if (writer.hand.type(key, language, field, row, token)) {
        const before = must(sectionOf(writer, key), key).en

        goesOn(writer)
        put(writer, key, (one) => ({ ...one, [language]: { ...one[language], [field]: typedInto(one[language][field], row, token) } }))
        said(`${writer.slug}: typed ${language} ${field} of ${key}${token}`)

        if (language === 'en') {
          const now = must(sectionOf(writer, key), key)

          /* What he puts right in an English he has just read is read with it, a row with no Serbian too. */
          if (read.has(pairOf({ ...now, en: before }))) {
            wasRead(now)
          } else {
            wasTyped(now, before)
          }

          writer.typedLast.add(key)
        } else {
          writer.typedLast.delete(key)
        }
      }
    },
    /* TAKES A LETTER OF HIS SERBIAN BACK, and with it the Serbian some of his English was typed for. */
    undo: (writer, key) => {
      const last = [...(sectionOf(writer, key)?.sr.body ?? '').matchAll(/ ~\d+/g)].at(-1)?.[0]

      if (last !== undefined && writer.hand.type(key, 'sr', 'body', 0, `${GONE}${last}`)) {
        goesOn(writer)
        put(writer, key, (one) => ({ ...one, sr: { ...one.sr, body: typedInto(one.sr.body, 0, `${GONE}${last}`) } }))
        writer.typedLast.delete(key)
        said(`${writer.slug}: took${last} of the Serbian of ${key} back`)
        count('took his Serbian back')
        soon.push('type')
      }
    },
    title: (writer) => {
      const [language, token] = [chance(50) ? ('sr' as const) : ('en' as const), next()]

      if (writer.hand.title(language, token)) {
        goesOn(writer)
        writer.words = { ...writer.words, title: { ...writer.words.title, [language]: `${writer.words.title[language]}${token}` } }
        said(`${writer.slug}: typed the title ${language}${token}`)
      }
    },
    add: (writer) => {
      if (writer.words.sections.length < 5 && writer.hand.add()) {
        goesOn(writer)

        /* Its key is the window's own, and the storm takes it from there. */
        const its = must(writer.hand.see().words.at(-1), 'the new section').key
        const made: Section = { key: its, gallery: null, sr: { heading: '', body: '' }, en: { heading: '', body: '' }, englishReviewed: true, englishOrigin: 'person' }

        writer.words = { ...writer.words, sections: [...writer.words.sections, made] }
        writer.typedLast.add(its)
        wasRead(made)
        said(`${writer.slug}: added a section`)
      }
    },
    remove: (writer, key) => {
      if (writer.words.sections.length > 1 && writer.hand.remove(key)) {
        goesOn(writer)
        writer.words = { ...writer.words, sections: writer.words.sections.filter((one) => one.key !== key) }
        said(`${writer.slug}: removed ${key}`)
      }
    },
    move: (writer, key) => {
      const place = writer.words.sections.findIndex((one) => one.key === key)

      if (place > 0 && writer.hand.move(key)) {
        goesOn(writer)

        const others = writer.words.sections.filter((one) => one.key !== key)

        writer.words = { ...writer.words, sections: [...others.slice(0, place - 1), must(sectionOf(writer, key), key), ...others.slice(place - 1)] }
        said(`${writer.slug}: moved ${key} up`)
      }
    },
    takeBack: (writer, key) => {
      const basedOn = writer.hand.takeBack(key)

      if (basedOn !== null) {
        goesOn(writer)
        put(writer, key, () => must(version(basedOn).sections.find((one) => one.key === key), key))
        writer.before.delete(key)
        writer.typedLast.delete(key)
        writer.asking = writer.asking.filter((one) => one.key !== key)
        said(`${writer.slug}: took ${key} back to its version`)
      }
    },
    ask: (writer, key) => {
      if (writer.hand.ask(key)) {
        pressed(writer)
        said(`${writer.slug}: asked for the English of ${key}`)
        soon.push('rest', 'rest', 'type', 'rest')
      }
    },
    read: (writer, key) => {
      writer.hand.open(key, 'en')
      holds(writer, 'before „Pregledano”')

      if (writer.hand.read(key)) {
        goesOn(writer)
        wasRead(must(sectionOf(writer, key), key))
        writer.before.delete(key)
        said(`${writer.slug}: said that ${key} is read`)
      }
    },
    keepOld: (writer, key) => {
      writer.hand.open(key, 'en')
      holds(writer, 'before „Ostavi stari”')

      if (writer.hand.keepOld(key)) {
        const last = writer.before.get(key)

        goesOn(writer)

        if (last === undefined) {
          miss(`there was an old English of ${key} to keep, and no proposal took its place`)
        } else {
          put(writer, key, (one) => ({ ...one, en: last.old }))
          wasRead(must(sectionOf(writer, key), key))
          writer.before.delete(key)
          writer.typedLast.delete(key)
        }

        said(`${writer.slug}: kept the old English of ${key}`)
        count('kept the old')
      }
    },
    look: (writer) => {
      if (writer.hand.look()) {
        pressed(writer)
        said(`${writer.slug}: went to look at it`)
      }
    },
    back: (writer) => {
      if (writer.hand.back()) {
        said(`${writer.slug}: came back to writing`)
      }
    },
    compare: (writer) => {
      const number = writer.hand.compare()

      if (number !== null) {
        writer.met.add(number)
        said(`${writer.slug}: compared it with the latest version`)
        count('compared')
      }
    },
    other: () => another.saves(`${next()}other`),
    discards: another.discards,
    publishes: another.publishes,
    overwrite: (writer) => {
      if (writer.hand.see().moved) {
        const his = writer.given.revision
        const over = writer.given.latest > Math.max(...writer.met)

        if (writer.hand.overwrite()) {
          goesOn(writer)
          writer.may.add(his)
          said(`${writer.slug}: chose his own words`)
          count('chose his own words')

          if (over) {
            count('chose them over a new version')
          }
        }
      }
    },
    load: (writer) => {
      if (writer.hand.see().moved && writer.hand.load()) {
        writer.loading = true
        said(`${writer.slug}: pressed „Učitaj sačuvano”`)
        soon.unshift(pick(['turn', 'ask', 'look', 'close', 'type', 'rest']))
      }
    },
    close: async (writer) => {
      const withoutSaving = chance(50)

      said(`${writer.slug}: pressed „Zatvori”`)

      const gone = await writer.hand.close(withoutSaving)

      if (gone !== null) {
        pressed(writer)
      }

      if (gone === true) {
        writers.delete(writer.slug)
        said('and the window is gone')

        if (!withoutSaving && ![writer.given, writer.holds].some((said) => wordsIn(said) === wordsIn(writer.words))) {
          miss('the window closed by itself over words that are not saved')
        }

        await sits(writer.slug)
        count('opened again')
      }
    },
    rest: async (writer) => {
      await writer.hand.wait(6000)
      said('6000 ms')
    },
    wait: async (writer) => {
      const ms = pick([20, 200, 700, 1600, 1600, 3200, 6000])

      await writer.hand.wait(ms)
      said(`${String(ms)} ms`)
    },
  }

  if (chance(70)) {
    another.saves(`${next()}first`)
  }

  await sits('pravilnik')

  if (chance(kind === 1 ? 70 : 25)) {
    await sits('uslovi-koriscenja')
    count('two windows')
  }

  if (kind === 2 || chance(20)) {
    /* Somebody published while the draft was written: it is behind the latest version from its first letter. */
    versions.push({ title: TITLE, sections: inVersion(3) })
    version(3).sections.forEach(wasRead)
  }

  for (let at = 0; at < steps && wrong.length === 0; at += 1) {
    const writer = pick([...writers.values()])
    const keys = writer.words.sections.map((one) => one.key)
    const what = soon.length > 0 && chance(70) ? must(soon.shift(), 'what comes next') : pick(often)
    /* What is said of an English is said mostly of one that waits for it, and a writer stays with a section for a while. */
    const waiting = ['ask', 'read', 'keepOld'].includes(what) ? keys.filter((one) => writer.hand.see().toReview?.[one] === true) : []
    const key = keys.length === 0 ? 'none' : waiting.length > 0 ? pick(waiting) : keys.includes(writer.key) && chance(75) ? writer.key : pick(keys)

    writer.key = key
    await must(acts[what], what)(writer, key)

    /* No key comes before what the last press started has left. */
    await writer.hand.wait(0)
    writers.forEach((one) => holds(one, `${one.slug}, after a step`))
  }

  /* THE CALM: everything is answered, and what he typed is on the server or he is told that it is not. */
  if (wrong.length === 0) {
    calm = true
    said('the calm')

    for (const writer of writers.values()) {
      await writer.hand.wait(20_000)
      writer.hand.back()

      const seen = holds(writer, `${writer.slug}, in the calm`)

      if (!seen.moved && !seen.saved) {
        miss('in the calm it is not saved, and nobody is told why')
      }

      if (seen.saved && writer.may.has(stands().revision) && stands().revision > 0 && wordsIn(stands()) !== wordsIn(writer.words)) {
        miss('in the calm the server does not hold what stands in the window')
      }
    }
  }

  for (const writer of writers.values()) {
    await writer.hand.end()
  }

  server.stop()

  return wrong.length === 0 ? null : `${String(wrong[0])}\n  ${happened.join('\n  ')}`
}

/** What a save carries, as the server reads it off the wire. */
const asSent = (init: RequestInit | undefined): Sending => JSON.parse(String(init?.body))
