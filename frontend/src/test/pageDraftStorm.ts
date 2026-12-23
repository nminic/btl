import type { Draft, PageWords, Section } from '../pages/admin/pageAnswers'
import { changesBetween } from '../pages/admin/pageDiff'
import { withoutItsDay } from '../data/lastChange'
import { must } from './at'
import { aDraft, noDraft, reviewedByTheServer, saidBy, SECTIONS, sentIn, TITLE } from './pagesOnTheServer'
import { answeredWith, did, refused, serverThat } from './serverAnswers'

/**
 * ANY ORDER OF WHAT CAN HAPPEN WHILE A PAGE IS WRITTEN (the review of PR 985): typing in either language, another section and
 * another language, a proposal asked for, come, late or failed, a save out, taken, refused or with its answer lost, another
 * person's draft met and chosen over or loaded, a section taken back, the page looked at, the window closed.
 *
 * <p>Nothing here knows how the window keeps its draft. It presses and types through a `Hand`, reads what the window says, and
 * holds what it says to its own account of what the writer did (`Told`): so one storm runs over the module alone, over the
 * windows, and over the shape they had before.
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
}

/** The writer's hands. Each answers whether there was anything to press. */
export type Hand = {
  see: () => Seen
  /** Brings a section into sight in one of its languages. */
  open: (key: string, language: Language) => boolean
  type: (key: string, language: Language, field: Field, token: string) => boolean
  title: (language: Language, token: string) => boolean
  add: () => boolean
  remove: (key: string) => boolean
  move: (key: string) => boolean
  takeBack: (key: string) => boolean
  ask: (key: string) => boolean
  read: (key: string) => boolean
  keepOld: (key: string) => boolean
  look: () => boolean
  back: () => boolean
  compare: () => boolean
  overwrite: () => boolean
  load: () => boolean
  /** „Zatvori”, and „Nastavi uređivanje” where it asks: whether the window is gone. */
  close: () => Promise<boolean>
  /** Lets the time go by, with whatever comes in it. */
  wait: (ms: number) => Promise<void>
  /** Takes the window off the page. */
  end: () => Promise<void>
}

/** The version a draft is measured against, as a draft goes back to it: without the day at its end. */
export const PUBLISHED = SECTIONS.map((one) => ({
  ...one,
  sr: { ...one.sr, body: withoutItsDay(one.sr.body) },
  en: { ...one.en, body: withoutItsDay(one.en.body) },
}))
const pairOf = ({ sr, en }: { sr: Section['sr']; en: Section['en'] }): string => JSON.stringify([sr.heading, sr.body, en.heading, en.body])
const wordsIn = ({ title, sections }: PageWords): string =>
  JSON.stringify([title.sr, title.en, sections.map(({ key, sr, en }) => [key, sr.heading, sr.body, en.heading, en.body])])

/** What can happen, and how often in each kind of storm: one writer and the machine, two people over one draft, a draft that is
 *  behind the latest version. Rolled evenly, the storm was all typing and another person, and in three hundred of them the
 *  machine answered twenty three times. */
const KINDS = [
  { type: 24, title: 3, add: 1, remove: 1, move: 2, takeBack: 5, ask: 20, read: 8, keepOld: 7, look: 4, back: 6, compare: 1, other: 2, overwrite: 3, load: 3, close: 1, wait: 18 },
  { type: 22, title: 4, add: 2, remove: 2, move: 2, takeBack: 3, ask: 7, read: 5, keepOld: 3, look: 4, back: 6, compare: 2, other: 7, overwrite: 6, load: 6, close: 1, wait: 22 },
  { type: 18, title: 3, add: 1, remove: 1, move: 1, takeBack: 3, ask: 6, read: 4, keepOld: 3, look: 14, back: 13, compare: 14, other: 5, overwrite: 3, load: 3, close: 1, wait: 20 },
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

/** A proposal the server made: of what, what it gives, and every pair of words that stood in the window since. */
type Asking = { key: string; sr: Section['sr']; en: Section['en']; gives: Section['en']; stood: Set<string> }

/** THE SERVER OF A STORM: one draft behind a revision, the server's own rule of the English, and answers that are late, lost
 *  on the way there or on the way back. */
function serverOfAStorm({ chance, roll }: ReturnType<typeof dice>, said: (what: string) => void, basedOn: number) {
  const begins: Draft = chance(70) ? aDraft({ basedOn }) : noDraft({ basedOn })
  const asking: Asking[] = []
  const state = {
    draft: begins,
    /** Every draft another person saved and the writer has not chosen over or loaded. */
    others: new Set<number>(),
    /** The last draft the window was given. */
    given: begins,
    asking,
    calm: false,
    puts: 0,
    onSending: (_sent: Draft): void => undefined,
    onTaken: (): void => undefined,
    onProposed: (): void => undefined,
  }
  const withTheChanges = (one: Draft): Draft => ({ ...one, changes: changesBetween({ title: TITLE, sections: PUBLISHED }, one) })
  const later = () => new Promise<void>((come) => setTimeout(come, state.calm ? 1 : roll(4) === 0 ? 1 + roll(3000) : 1 + roll(300)))
  const give = (one: Draft): Response => {
    state.given = one

    return saidBy(one)
  }

  const server = serverThat((path, init) => {
    const found = /^\/api\/pages\/pravilnik\/(draft|versions)(?:\/(\w+))?$/.exec(path)

    if (found === null) {
      return path === '/api/pages/standing' ? saidBy([]) : null
    }

    const method = init?.method ?? 'GET'

    /* Read as it leaves the window, and not as it lands. */
    if (method === 'PUT') {
      state.onSending(JSON.parse(String(init?.body)))
    }

    return (async () => {
      const lost = !state.calm && chance(12) ? (chance(50) ? 'there' : 'back') : null

      await later()

      if (found[1] === 'versions') {
        return saidBy({ version: { number: 2, standing: 'inForce', publishedAt: 'x', publishedBy: 'N', validFrom: null, note: null, withdrawnAt: null }, title: TITLE, sections: PUBLISHED })
      }

      if (method === 'GET') {
        if (lost !== null) {
          return answeredWith(502)
        }

        return give(state.draft)
      }

      if (lost === 'there') {
        said('lost on the way there')

        return answeredWith(502)
      }

      const sent = sentIn(init)

      if (found[2] === 'translated') {
        if (sent.revision !== state.draft.revision) {
          return refused('theDraftHasMovedOn', 409)
        }

        const section = must(state.draft.sections.find((one) => one.key === sent.section), 'a section')
        const gives = { heading: section.en.heading, body: `machine of <${section.sr.heading} ${section.sr.body}>` }

        await later()

        if (lost === 'back' || (!state.calm && chance(15))) {
          return refused('theTranslatorDidNotAnswer', 503)
        }

        state.asking.push({ key: section.key, sr: section.sr, en: section.en, gives, stood: new Set() })
        state.onProposed()

        return saidBy({
          section: section.key,
          en: gives,
          englishOrigin: 'machine',
          headingChanged: null,
          changed: gives.body === section.en.body ? [] : [{ line: 1, from: 'translated', was: section.en.body }],
          dropped: [],
        })
      }

      if (method !== 'PUT') {
        return did()
      }

      const words: Draft = JSON.parse(String(init?.body))

      if (words.revision !== state.draft.revision) {
        return refused('theDraftHasMovedOn', 409)
      }

      const made = withTheChanges({
        ...state.draft,
        revision: state.draft.revision + 1,
        basedOn: words.basedOn,
        savedAt: '2027-02-10T08:05:00Z',
        savedBy: 'Nikola Minić',
        title: words.title,
        sections: reviewedByTheServer(state.draft.sections, PUBLISHED, words.sections),
      })

      state.puts += 1
      state.onTaken()
      state.draft = made

      if (lost === 'back') {
        said('lost on the way back')

        return answeredWith(502)
      }

      return give(made)
    })()
  })

  return {
    state,
    stop: server.stop,
    /** Another person writes into the draft as it stands now. */
    other: (token: string) => {
      const at = roll(state.draft.sections.length)
      const language: Language = chance(50) ? 'sr' : 'en'
      const sections = state.draft.sections.map((one, index) =>
        index === at ? { ...one, [language]: { ...one[language], body: `${one[language].body}${token}` } } : one,
      )

      state.draft = withTheChanges({
        ...state.draft,
        revision: state.draft.revision + 1,
        savedAt: '2027-02-10T08:40:00Z',
        savedBy: 'Žarko Šarić',
        sections: reviewedByTheServer(state.draft.sections, PUBLISHED, sections),
      })
      state.others.add(state.draft.revision)
      said(`another person saved ${String(state.draft.revision)}:${token} in ${language} of ${String(state.draft.sections[at]?.key)}, read: ${String(state.draft.sections[at]?.englishReviewed)}`)
    },
  }
}

/**
 * One storm: `opens` draws the window over the draft the server begins with, `steps` things happen in the order of the seed,
 * and then it calms down. What does not hold is answered, with what happened before it; null where everything did.
 */
export async function aStorm(seed: number, steps: number, opens: (begins: Draft) => Promise<Hand>): Promise<string | null> {
  const rolled = dice(seed)
  const { roll, chance, pick } = rolled
  const happened: string[] = []
  const wrong: string[] = []
  const said = (what: string) => void happened.push(what)
  const kind = roll(KINDS.length)
  const often = Object.entries(must(KINDS[kind], 'a kind')).flatMap(([act, times]) => Array.from({ length: times }, () => act))
  const basedOn = kind === 2 || chance(20) ? 1 : 2
  const server = serverOfAStorm(rolled, said, basedOn)
  const { state } = server
  const miss = (what: string) => void wrong.push(what)

  /* WHAT THE WRITER DID, kept by the storm and by nobody else. */
  let words: PageWords = { title: state.draft.title, sections: state.draft.sections }
  /** The pairs of Serbian and English somebody has read: said so, or typed the English over that Serbian. */
  const read = new Set([...PUBLISHED, ...state.draft.sections].filter((one) => one.englishReviewed).map(pairOf))
  const before = new Map<string, { old: Section['en']; put: Section['en'] }>()
  /** No proposal made so far may take its place any more: the words it was made of were thrown away. */
  const letGo = (key?: string) => {
    state.asking = state.asking.filter((one) => key !== undefined && one.key !== key)
  }
  let open = true

  /** Which words have stood since each proposal was made: it may take its place only over the ones it was made of, and the
   *  storm sees that it did only once it looks. */
  const stands = () =>
    state.asking.forEach((each) => {
      const one = sectionOf(each.key)

      if (one !== undefined) {
        each.stood.add(pairOf(one))
      }
    })
  const sectionOf = (key: string) => words.sections.find((one) => one.key === key)
  const put = (key: string, how: (one: Section) => Section) => {
    words = { ...words, sections: words.sections.map((one) => (one.key === key ? how(one) : one)) }
    stands()
  }

  /** The English of a section reads otherwise than he left it: only a proposal of these very words may have done that. */
  const reads = (key: string, en: Section['en'], where: string) => {
    const one = sectionOf(key)

    if (one === undefined || (one.en.heading === en.heading && one.en.body === en.body)) {
      return
    }

    const its = state.asking.find(
      (each) => each.key === key && each.gives.heading === en.heading && each.gives.body === en.body && each.stood.has(pairOf(each)),
    )

    if (its === undefined) {
      miss(`${where}: the English of ${key} reads „${en.body}” and he left „${one.en.body}”`)
    } else {
      const last = before.get(key)

      before.set(key, { old: last !== undefined && last.put.heading === one.en.heading && last.put.body === one.en.body ? last.old : one.en, put: en })
    }

    put(key, (was) => ({ ...was, en }))
  }

  /* WHAT LEAVES THE WINDOW IS WHAT STANDS IN IT, and says that an English is read only where somebody has read it. */
  state.onSending = (sent) => {
    sent.sections.forEach((one) => reads(one.key, one.en, 'in a save'))

    if (wordsIn(sent) !== wordsIn(words)) {
      const [went, his] = [sent, words].map((of) => [of.title.sr, of.title.en, ...of.sections.map((one) => `${one.key} ${pairOf(one)}`)])

      miss(`a save went with ${JSON.stringify(went?.filter((one) => his?.includes(one) !== true))} and he left ${JSON.stringify(his?.filter((one) => went?.includes(one) !== true))}`)
    }

    sent.sections.forEach((one) => {
      if (one.englishReviewed && !read.has(pairOf(one))) {
        miss(`a save says that the English of ${one.key} reads ${pairOf(one)} as read, and nobody read it`)
      }
    })
  }
  state.onProposed = stands
  state.onTaken = () => {
    if (state.others.has(state.draft.revision)) {
      miss('a save went over the draft of another person he never chose over')
    }
  }

  const hand = await opens(state.draft)

  /** What the window says now, against what he did. */
  const holds = (when: string) => {
    const seen = hand.see()

    for (const one of seen.words) {
      const its = sectionOf(one.key)

      if (its === undefined) {
        continue
      }

      if (one.language === 'en') {
        reads(one.key, { heading: one.heading, body: one.body }, when)
      } else if (its.sr.heading !== one.heading || its.sr.body !== one.body) {
        miss(`${when}: the Serbian of ${one.key} reads „${one.heading} ${one.body}” and he left „${its.sr.heading} ${its.sr.body}”`)
      }
    }

    if (seen.title !== null && seen.title.words !== words.title[seen.title.language]) {
      miss(`${when}: the title reads „${seen.title.words}” and he left „${words.title[seen.title.language]}”`)
    }

    if (seen.toReview !== null) {
      for (const one of words.sections) {
        if (seen.toReview[one.key] === false && !read.has(pairOf(one))) {
          miss(`${when}: the English of ${one.key} is shown as read, and nobody read it over „${one.sr.heading} ${one.sr.body}”`)
        }
      }
    }

    if (seen.saved && wordsIn(state.given) !== wordsIn(words)) {
      miss(`${when}: it says „saved”, and the server never answered with what stands in the window`)
    }

    return seen
  }

  const loaded = () => {
    words = { title: state.given.title, sections: state.given.sections }
    state.given.sections.filter((one) => one.englishReviewed).forEach((one) => read.add(pairOf(one)))
    state.others.delete(state.given.revision)
    letGo()
    before.clear()
  }

  const typed = (key: string, language: Language, field: Field, token: string) => {
    const was = sectionOf(key)

    put(key, (one) => ({ ...one, [language]: { ...one[language], [field]: `${one[language][field]}${token}` } }))

    const now = sectionOf(key)

    /* English typed is read by who types it, over the Serbian that stands. */
    if (language === 'en' && was !== undefined && now !== undefined) {
      read.add(pairOf(now))
    }
  }

  let letter = 0
  /* A writer stays with a section for a while, and goes to another now and then. */
  let last = ''
  const next = () => ` ~${String((letter += 1))}`

  for (let at = 0; at < steps && wrong.length === 0 && open; at += 1) {
    const keys = words.sections.map((one) => one.key)
    const what = pick(often)
    /* What is said of an English is said mostly of one that waits for it. */
    const waiting = ['ask', 'read', 'keepOld'].includes(what) ? keys.filter((one) => hand.see().toReview?.[one] === true) : []
    const key =
      keys.length === 0 ? 'none' : waiting.length > 0 ? pick(waiting) : keys.includes(last) && chance(75) ? last : pick(keys.slice(-3))

    last = key

    if (what === 'type') {
      const [language, field, token] = [chance(60) ? ('sr' as const) : ('en' as const), chance(30) ? ('heading' as const) : ('body' as const), next()]

      hand.open(key, language)
      holds('before typing')

      if (hand.type(key, language, field, token)) {
        typed(key, language, field, token)
        said(`typed ${language} ${field} of ${key}${token}`)
      }
    } else if (what === 'title') {
      const [language, token] = [chance(50) ? ('sr' as const) : ('en' as const), next()]

      if (hand.title(language, token)) {
        words = { ...words, title: { ...words.title, [language]: `${words.title[language]}${token}` } }
        said(`typed the title ${language}${token}`)
      }
    } else if (what === 'add') {
      if (words.sections.length < 7 && hand.add()) {
        said('added a section')
        /* Its key is the window's own, and the storm takes it from there. */
        const its = must(hand.see().words.at(-1), 'the new section').key

        words = { ...words, sections: [...words.sections, { key: its, gallery: null, sr: { heading: '', body: '' }, en: { heading: '', body: '' }, englishReviewed: true, englishOrigin: 'person' }] }
        read.add(pairOf(must(words.sections.at(-1), 'the new section')))
      }
    } else if (what === 'remove') {
      if (words.sections.length > 3 && hand.remove(key)) {
        words = { ...words, sections: words.sections.filter((one) => one.key !== key) }
        said(`removed ${key}`)
      }
    } else if (what === 'move') {
      const place = words.sections.findIndex((one) => one.key === key)

      if (place > 0 && hand.move(key)) {
        const others = words.sections.filter((one) => one.key !== key)

        words = { ...words, sections: [...others.slice(0, place - 1), must(sectionOf(key), key), ...others.slice(place - 1)] }
        said(`moved ${key} up`)
      }
    } else if (what === 'takeBack') {
      if (hand.takeBack(key)) {
        const its = must(PUBLISHED.find((one) => one.key === key), key)

        put(key, () => its)
        before.delete(key)
        letGo(key)
        said(`took ${key} back to its version`)
      }
    } else if (what === 'ask') {
      if (hand.ask(key)) {
        said(`asked for the English of ${key}`)
      }
    } else if (what === 'read') {
      hand.open(key, 'en')
      holds('before „Pregledano”')

      if (hand.read(key)) {
        read.add(pairOf(must(sectionOf(key), key)))
        before.delete(key)
        said(`said that ${key} is read`)
      }
    } else if (what === 'keepOld') {
      hand.open(key, 'en')
      holds('before „Ostavi stari”')

      if (hand.keepOld(key)) {
        const last = before.get(key)

        if (last === undefined) {
          miss(`there was an old English of ${key} to keep, and no proposal took its place`)
        } else {
          put(key, (one) => ({ ...one, en: last.old }))
          read.add(pairOf(must(sectionOf(key), key)))
          before.delete(key)
        }

        said(`kept the old English of ${key}`)
      }
    } else if (what === 'look') {
      if (hand.look()) {
        said('went to look at it')
      }
    } else if (what === 'back') {
      if (hand.back()) {
        said('came back to writing')
      }
    } else if (what === 'compare') {
      if (hand.compare()) {
        said('compared it with the latest version')
      }
    } else if (what === 'other') {
      server.other(` ~${String((letter += 1))}other`)
    } else if (what === 'overwrite') {
      if (hand.see().moved) {
        const his = state.given.revision

        if (hand.overwrite()) {
          state.others.delete(his)
          said('chose his own words')
        }
      }
    } else if (what === 'load') {
      if (hand.see().moved && hand.load()) {
        said('loaded what was saved')
        await hand.wait(3100)

        if (hand.see().moved) {
          said('which could not be read')
        } else {
          loaded()
          said(`which is ${String(state.given.revision)}`)
        }
      }
    } else if (what === 'close') {
      said('pressed „Zatvori”')

      if (await hand.close()) {
        open = false
        said('and the window is gone')

        if (wordsIn(state.given) !== wordsIn(words)) {
          miss('the window closed by itself over words that are not saved')
        }
      }
    } else {
      const ms = pick([20, 200, 700, 1600, 1600, 3200, 5200])

      await hand.wait(ms)
      said(`${String(ms)} ms`)
    }

    /* No key comes before what the last press started has left. */
    await hand.wait(0)

    if (open) {
      holds('after a step')
    }
  }

  /* THE CALM: everything is answered, and what he typed is on the server or he is told that it is not. */
  if (wrong.length === 0) {
    state.calm = true
    said('the calm')

    await hand.wait(20_000)

    if (open) {
      hand.back()

      const seen = holds('in the calm')

      if (!seen.moved && !seen.saved) {
        miss('in the calm it is not saved, and nobody is told why')
      }

      if (seen.saved && state.others.size === 0 && wordsIn(state.draft) !== wordsIn(words)) {
        miss('in the calm the server does not hold what stands in the window')
      }

      if (seen.saved) {
        for (const one of state.given.sections) {
          if (one.englishReviewed && !read.has(pairOf(one))) {
            miss(`in the calm the server holds the English of ${one.key} as read, and nobody read it over „${one.sr.heading} ${one.sr.body}”`)
          }
        }
      }
    }

  }

  await hand.end()
  server.stop()

  return wrong.length === 0 ? null : `${String(wrong[0])}\n  ${happened.join('\n  ')}`
}
