import type { PageInBrief } from '../data/types'
import { isOneOf, isRecordOf, isText } from '../data/shape'
import type { Box, Draft, SentBox, Version, WholeVersion, Words } from '../pages/admin/pageAnswers'
import { must } from './at'
import { savedByTheServer } from './englishOnTheServer'
import { did, refused, serverThat, type Asked } from './serverAnswers'

/**
 * THE WRITTEN PAGES AS `PageWriteApi` KEEPS THEM, for the cases of the screen „Statične strane” (23.12.2026): the pages in
 * brief, one draft per page behind a revision, and the versions. A save is taken over the revision the server knows and
 * over no other, which is the rule the window is built around.
 *
 * <p><b>WHAT THE SERVER WORKS OUT IS WRITTEN BY THE CASE AND NEVER WORKED OUT HERE</b>: which sections changed and what is
 * found in them (`saysOf`). A stub that worked it out by the screen's own rule would agree with the screen whatever the rule
 * said. The one thing worked out is which English waits to be read, by THE SERVER'S rule and not the screen's
 * (`englishOnTheServer.ts`, held to the same examples as the server): without it a window that sent a word nobody said was
 * believed. A save that does not say what became of every English is refused, as the server refuses it.
 */

/** The day the cases read the portal on: after the text in force began and before the one that is announced. */
export const THE_DAY = '2027-02-10'

export const RULEBOOK = 'pravilnik'
export const POLICY = 'politika-privatnosti'
export const TERMS = 'uslovi-koriscenja'
export const PRESIDENT = 'rec-predsednika'

/** A box at the level of a section, which is all that the pages without articles have. Its number is not written in its words:
 *  the portal writes it (owner, 25.12.2026). */
export function aBox(key: string, sr: [string, string], en: [string, string], more: Partial<Box> = {}): Box {
  return {
    key,
    level: 'section',
    number: null,
    gallery: null,
    sr: { heading: sr[0], body: sr[1] },
    en: { heading: en[0], body: en[1] },
    englishReviewed: true,
    englishOrigin: 'person',
    ...more,
  }
}

/**
 * FIVE SECTIONS, and what a case is about is never the first of them: the prices are drawn in the third, and every heading
 * and every text is another one in each language, so a window that read the wrong section or the wrong language says so.
 */
export const SECTIONS: readonly Box[] = [
  aBox('uvod', ['Opšte odredbe', 'Pravilnik uređuje takmičenje.'], ['General', 'The rulebook governs the competition.']),
  aBox('uzrast', ['Kategorije', 'Član bira jednu kategoriju.'], ['Categories', 'A member picks one category.']),
  aBox('cene', ['Članarina', 'Cene su ovde.\n\n[[gallery]]'], ['The fee', 'The prices are here.\n\n[[gallery]]'], { gallery: 'prices' }),
  aBox('nagrade', ['Nagrade', 'Nagrade se dodeljuju u januaru.'], ['Awards', 'Awards are given in January.']),
  aBox('kraj', ['Završne odredbe', 'Pravilnik važi od objave.'], ['Final', 'The rulebook is in force once published.']),
]

export const TITLE = { sr: 'Pravilnik lige', en: 'The rulebook' }

/**
 * THE SAME PAGE WITH ARTICLES, as only the rulebook has them: a section that says something before its articles, one whose
 * second article is referred to from another section in both languages and from a third in English alone, and a last one with
 * a single article. A reference is the key of a box and never its number.
 */
export const anArticle = (key: string, sr: [string, string], en: [string, string], more: Partial<Box> = {}): Box =>
  aBox(key, sr, en, { level: 'article', ...more })

export const ARTICLES: readonly Box[] = [
  aBox('uvod', ['Opšte odredbe', 'Pravilnik uređuje takmičenje.'], ['General', 'The rulebook governs the competition.']),
  anArticle('c1', ['Liga', 'Liga je takmičenje.'], ['The league', 'The league is a competition.']),
  anArticle('c2', ['Sezona', 'Sezona traje godinu dana.'], ['The season', 'A season lasts a year.']),
  aBox('clanarina', ['Članarina', ''], ['The fee', '']),
  anArticle('c3', ['Cena i rokovi', 'Cena je ovde.\n\n[[gallery]]\n\nRok je po Članu [[#c2]].'], ['Price and deadlines', 'The price is here.\n\n[[gallery]]\n\nThe deadline is in Article [[#c2]].'], {
    gallery: 'prices',
  }),
  anArticle('c4', ['Povraćaj', 'Članarina se ne vraća.'], ['Refunds', 'The fee is not refunded.']),
  anArticle('c5', ['Šta članstvo donosi', 'Pravo rangiranja po Članu [[#c2]] i majica.'], ['What it brings', 'Ranking under Article [[#c2]], and Article [[#c4]].']),
  aBox('kraj', ['Završne odredbe', ''], ['Final', '']),
  anArticle('c6', ['Tumačenje', 'Pravilnik tumači Upravni odbor, vidi sekciju [[#clanarina]].'], ['Reading', 'The board reads it, see section [[#clanarina]].']),
]

/** The sections with one of them changed. */
export const withOne = (key: string, how: (was: Box) => Box): Box[] =>
  SECTIONS.map((one) => (one.key === key ? how(one) : one))

export function aDraft(more: Partial<Draft> = {}): Draft {
  return {
    slug: RULEBOOK,
    revision: 7,
    basedOn: 2,
    latest: 2,
    suggestedFrom: THE_DAY,
    savedAt: '2027-02-09T18:30:00Z',
    savedBy: 'Mila Petrović',
    title: TITLE,
    boxes: [...SECTIONS],
    sections: [],
    renumbered: { boxes: [], references: [] },
    changes: [],
    refusals: [],
    refusalsInAll: 0,
    warnings: [],
    warningsInAll: 0,
    ...more,
  }
}

/** A page with no draft yet, as `GET …/draft` answers it: the text of the latest version, at revision nought. */
export const noDraft = (more: Partial<Draft> = {}): Draft => aDraft({ revision: 0, savedAt: null, savedBy: null, ...more })

export function aVersion(number: number, more: Partial<Version> = {}): Version {
  return {
    number,
    standing: 'past',
    publishedAt: '2027-01-04T10:00:00Z',
    publishedBy: 'Nikola Minić',
    validFrom: '2027-01-05',
    note: null,
    withdrawnAt: null,
    ...more,
  }
}

/** The text the portal had before there were versions: nobody published it and it has no day of its own. */
export const VERSION_1 = aVersion(1, { publishedAt: '2026-12-23T05:58:12Z', publishedBy: null, validFrom: null })
export const VERSION_2 = aVersion(2, { standing: 'inForce', note: 'Odluka Skupštine 3/2027.' })

export function aPage(slug: string, more: Partial<PageInBrief> = {}): PageInBrief {
  return {
    slug,
    title: TITLE.sr,
    sections: 5,
    articles: 0,
    inForce: { number: 2, publishedAt: VERSION_2.publishedAt, publishedBy: VERSION_2.publishedBy, validFrom: VERSION_2.validFrom },
    scheduled: null,
    draft: null,
    ...more,
  }
}

type Kept = {
  pages: PageInBrief[]
  drafts: Record<string, Draft>
  versions: Record<string, Version[]>
  /** The texts of the versions that are not `SECTIONS`, by number, and their titles that are not `TITLE`. */
  texts: Record<number, Box[]>
  titles: Record<number, typeof TITLE>
}

export type Pages = Kept & {
  asked: Asked[]
  /** What a case wants answered instead, asked first; null lets the server above answer. */
  answering: (path: string, init: RequestInit | undefined) => Response | Promise<Response> | null
  /** What the server works out about a draft it has just been sent. */
  saysOf: (saved: Draft) => Draft
  stop: () => void
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** What was sent, as a record of whatever it carries. */
export function sentIn(init: RequestInit | undefined): Record<string, unknown> {
  const body: unknown = JSON.parse(String(init?.body ?? '{}'))

  return typeof body === 'object' && body !== null ? Object.fromEntries(Object.entries(body)) : {}
}

const isTitle = isRecordOf({ sr: isText, en: isText })
const isRead = isOneOf(['said', 'no'])

/** The boxes as they were sent: written by the window from the ones it was given, so they are of that shape. None
 *  where one of them does not say whether its English was read. */
function boxesIn(sent: unknown): SentBox[] | null {
  const list: unknown[] = Array.isArray(sent) ? sent : []
  const boxes = list.flatMap((one): SentBox[] => {
    const field = (name: string): unknown => Reflect.get(Object(one), name)
    const words = (language: 'sr' | 'en') => ({
      heading: String(Reflect.get(Object(field(language)), 'heading')),
      body: String(Reflect.get(Object(field(language)), 'body')),
    })
    const gallery = field('gallery')
    const englishRead = field('englishRead')

    return !isRead(englishRead) ? [] : [{
      key: String(field('key')),
      level: field('level') === 'article' ? 'article' : 'section',
      gallery: gallery === 'prices' || gallery === 'ducats' ? gallery : null,
      sr: words('sr'),
      en: words('en'),
      englishOrigin: field('englishOrigin') === 'machine' ? 'machine' : 'person',
      englishRead,
    }]
  })

  return boxes.length === list.length ? boxes : null
}

/** A text as it is published: the portal has put the numbers in, and an article is a heading in the text of its section. */
function published(boxes: readonly Box[]) {
  const reached = { section: 0, article: 0 }
  const numbers = new Map(boxes.map(({ key, level }) => [key, (reached[level] += 1)]))
  const said = (body: string) => body.replace(/\[\[#([\w-]+)\]\]/g, (_, key: string) => String(numbers.get(key)))
  const sections: { key: string; gallery: Box['gallery']; sr: Words; en: Words }[] = []

  for (const { key, level, gallery, sr, en } of boxes) {
    const last = sections.at(-1)

    if (level === 'section' || last === undefined) {
      const heading = (one: Words) => ({ heading: `${numbers.get(key)}. ${one.heading}`, body: said(one.body) })

      sections.push({ key, gallery, sr: heading(sr), en: heading(en) })
    } else {
      last.gallery ??= gallery
      last.sr.body += `\n\n### Član ${numbers.get(key)}. ${sr.heading}\n\n${said(sr.body)}`
      last.en.body += `\n\n### Article ${numbers.get(key)}. ${en.heading}\n\n${said(en.body)}`
    }
  }

  return sections
}

/** A draft as the server answers with it: its boxes numbered, and beside them the page as a visitor will read it. */
const answered = (draft: Draft): Draft => {
  const reached = { section: 0, article: 0 }

  return { ...draft, boxes: draft.boxes.map((one) => ({ ...one, number: (reached[one.level] += 1) })), sections: published(draft.boxes) }
}

export function pagesOnTheServer(more: Partial<Kept> = {}): Pages {
  const kept: Pages = {
    pages: more.pages ?? [aPage(RULEBOOK)],
    /* Of its own: what one case does to the server is not there for the next. */
    drafts: { ...more.drafts },
    versions: { ...more.versions },
    texts: { ...more.texts },
    titles: { ...more.titles },
    asked: [],
    answering: () => null,
    saysOf: (saved) => saved,
    stop: () => undefined,
  }
  const versionsOf = (slug: string) => kept.versions[slug] ?? [VERSION_2, VERSION_1]
  const textOf = (number: number) => kept.texts[number] ?? [...SECTIONS]
  /** The page with no draft of its own: it begins at the version that is the last one now. */
  const without = (slug: string): Draft => {
    const latest = must(versionsOf(slug).find((one) => one.standing !== 'withdrawn'), 'a version').number

    return noDraft({ basedOn: latest, latest, title: kept.titles[latest] ?? TITLE, boxes: textOf(latest), slug })
  }

  const answer = (path: string, init: RequestInit | undefined): Response | null => {
    const method = init?.method ?? 'GET'

    if (path === '/api/pages/standing') {
      return json(kept.pages)
    }

    const found = /^\/api\/pages\/([a-z-]+)\/(draft|versions)(?:\/(\w+))?(?:\?.*)?$/.exec(path)

    if (found === null) {
      return null
    }

    const slug = must(found[1], 'a page')
    const last = found[3]
    const draft = kept.drafts[slug] ?? without(slug)
    const inBoxes = /[?&]as=boxes(?:&|$)/.test(path)

    /* EVERY WAY TO A DRAFT IS THE ONE OF THE BOXES, but the two that carry no text: one left on the old form would read a
       rulebook whose articles are not there. */
    if (!inBoxes && (found[2] === 'draft' ? method !== 'DELETE' : method === 'POST')) {
      throw new Error(`asked in the old form: ${method} ${path}`)
    }

    if (found[2] === 'versions') {
      const versions = versionsOf(slug)

      if (method === 'POST') {
        const number = Math.max(...versions.map((one) => one.number)) + 1
        const validFrom = String(sentIn(init).validFrom ?? THE_DAY)
        const now = validFrom <= THE_DAY

        kept.versions[slug] = [
          aVersion(number, { standing: now ? 'inForce' : 'scheduled', validFrom }),
          ...versions.map((one): Version => (now && one.standing === 'inForce' ? { ...one, standing: 'past' } : one)),
        ]
        kept.texts[number] = draft.boxes
        kept.titles[number] = draft.title
        delete kept.drafts[slug]

        return json({ number, validFrom, warnings: [], warningsInAll: 0 }, 201)
      }

      if (last === undefined) {
        return json(versions)
      }

      if (method === 'DELETE') {
        kept.versions[slug] = versions.map((one) =>
          String(one.number) === last ? { ...one, standing: 'withdrawn', withdrawnAt: '2027-02-10T09:15:00Z' } : one,
        )

        return did()
      }

      const version = must(versions.find((one) => String(one.number) === last), 'a version')
      const title = kept.titles[version.number] ?? TITLE

      /* To be looked at it is asked for as it was published; to be compared, in its boxes. */
      if (!inBoxes) {
        return json({ version, title, sections: published(textOf(version.number)) })
      }

      const whole: WholeVersion = { version, title, boxes: textOf(version.number) }

      return json(whole)
    }

    if (method === 'GET') {
      return json(answered(draft))
    }

    const sent = sentIn(init)

    if (method === 'DELETE') {
      if (last !== String(draft.revision)) {
        return refused('theDraftHasMovedOn', 409)
      }

      delete kept.drafts[slug]

      return did()
    }

    if (sent.revision !== draft.revision) {
      return refused('theDraftHasMovedOn', 409)
    }

    if (last === 'restored') {
      const from = Number(sent.number)
      const made = { ...draft, revision: draft.revision + 1, title: kept.titles[from] ?? TITLE, boxes: textOf(from) }

      kept.drafts[slug] = made

      return json(answered(made))
    }

    const boxes = boxesIn(sent.boxes)

    if (boxes === null) {
      return refused('theFormIsNotComplete')
    }

    const saved = kept.saysOf({
      ...draft,
      revision: draft.revision + 1,
      basedOn: Number(sent.basedOn),
      savedAt: '2027-02-10T08:05:00Z',
      savedBy: 'Nikola Minić',
      title: isTitle(sent.title) ? sent.title : draft.title,
      boxes: savedByTheServer(draft.boxes, textOf(Number(sent.basedOn)), boxes),
    })

    kept.drafts[slug] = saved

    return json(answered(saved))
  }

  const server = serverThat((path, init) => kept.answering(path, init) ?? answer(path, init))

  kept.asked = server.asked
  kept.stop = server.stop

  return kept
}

/** Every write of that verb, with what it carried. */
export const writesOf = (asked: Asked[], method: string) =>
  asked.filter((one) => one.init?.method === method).map((one) => ({ path: one.path, sent: sentIn(one.init) }))

export { json as saidBy }
