import type { PageInBrief } from '../data/types'
import { isRecordOf, isText } from '../data/shape'
import type { Draft, Section, Version, WholeVersion } from '../pages/admin/pageAnswers'
import { must } from './at'
import { did, refused, serverThat, type Asked } from './serverAnswers'

/**
 * THE WRITTEN PAGES AS `PageWriteApi` KEEPS THEM, for the cases of the screen „Statične strane” (23.12.2026): the pages in
 * brief, one draft per page behind a revision, and the versions. A save is taken over the revision the server knows and
 * over no other, which is the rule the window is built around.
 *
 * <p><b>WHAT THE SERVER WORKS OUT IS WRITTEN BY THE CASE AND NEVER WORKED OUT HERE</b>: which sections changed and what is
 * found in them (`saysOf`). A stub that worked it out by the screen's own rule would agree with the screen whatever the rule
 * said. The one thing worked out is which English waits to be read, by THE SERVER'S rule and not the screen's
 * (`reviewedByTheServer`): without it a window that sent a word nobody said was believed.
 */

/** The day the cases read the portal on: after the text in force began and before the one that is announced. */
export const THE_DAY = '2027-02-10'

export const RULEBOOK = 'pravilnik'
export const POLICY = 'politika-privatnosti'
export const TERMS = 'uslovi-koriscenja'
export const PRESIDENT = 'rec-predsednika'

export function aSection(key: string, sr: [string, string], en: [string, string], more: Partial<Section> = {}): Section {
  return {
    key,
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
export const SECTIONS: readonly Section[] = [
  aSection('uvod', ['1. Opšte odredbe', 'Pravilnik uređuje takmičenje.'], ['1. General', 'The rulebook governs the competition.']),
  aSection('uzrast', ['2. Kategorije', 'Član bira jednu kategoriju.'], ['2. Categories', 'A member picks one category.']),
  aSection('cene', ['3. Članarina', 'Cene su ovde.\n\n[[gallery]]'], ['3. The fee', 'The prices are here.\n\n[[gallery]]'], { gallery: 'prices' }),
  aSection('nagrade', ['4. Nagrade', 'Nagrade se dodeljuju u januaru.'], ['4. Awards', 'Awards are given in January.']),
  aSection('kraj', ['5. Završne odredbe', 'Pravilnik važi od objave.'], ['5. Final', 'The rulebook is in force once published.']),
]

export const TITLE = { sr: 'Pravilnik lige', en: 'The rulebook' }

/** The sections with one of them changed. */
export const withOne = (key: string, how: (was: Section) => Section): Section[] =>
  SECTIONS.map((one) => (one.key === key ? how(one) : one))

/**
 * WHICH ENGLISH IS REVIEWED, as `PageText.reviewed` works it out, line by line (PR 982): over the text saved before and the
 * version the draft is based on. No word about the English is taken in the save that changes the Serbian under it.
 */
export function reviewedByTheServer(saved: readonly Section[], published: readonly Section[], now: readonly Section[]): Section[] {
  const same = (one: Section['sr'], other: Section['sr']) => one.heading === other.heading && one.body === other.body

  return now.map((section) => {
    const was = saved.find((one) => one.key === section.key)
    const out = published.find((one) => one.key === section.key)
    const saysItNow = section.englishReviewed && was?.englishReviewed !== true
    const englishReviewed =
      out !== undefined && same(out.sr, section.sr) && same(out.en, section.en)
        ? out.englishReviewed || section.englishReviewed
        : was === undefined || !same(was.en, section.en)
          ? section.englishOrigin !== 'machine' || saysItNow
          : same(was.sr, section.sr)
            && section.englishReviewed

    return { ...section, englishReviewed }
  })
}

export function aDraft(more: Partial<Draft> = {}): Draft {
  return {
    revision: 7,
    basedOn: 2,
    latest: 2,
    suggestedFrom: THE_DAY,
    savedAt: '2027-02-09T18:30:00Z',
    savedBy: 'Mila Petrović',
    title: TITLE,
    sections: [...SECTIONS],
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
  texts: Record<number, Section[]>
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

/** The sections as they were sent: written by the window from the sections it was given, so they are of that shape. */
function sectionsIn(sent: unknown): Section[] {
  const list: unknown[] = Array.isArray(sent) ? sent : []

  return list.map((one) => {
    const field = (name: string): unknown => Reflect.get(Object(one), name)
    const words = (language: 'sr' | 'en') => ({
      heading: String(Reflect.get(Object(field(language)), 'heading')),
      body: String(Reflect.get(Object(field(language)), 'body')),
    })
    const gallery = field('gallery')

    return {
      key: String(field('key')),
      gallery: gallery === 'prices' || gallery === 'ducats' ? gallery : null,
      sr: words('sr'),
      en: words('en'),
      englishReviewed: field('englishReviewed') === true,
      englishOrigin: field('englishOrigin') === 'machine' ? 'machine' : 'person',
    }
  })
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

    return noDraft({ basedOn: latest, latest, title: kept.titles[latest] ?? TITLE, sections: textOf(latest) })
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
        kept.texts[number] = draft.sections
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
      const whole: WholeVersion = { version, title: kept.titles[version.number] ?? TITLE, sections: textOf(version.number) }

      return json(whole)
    }

    if (method === 'GET') {
      return json(draft)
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
      const made = { ...draft, revision: draft.revision + 1, title: kept.titles[from] ?? TITLE, sections: textOf(from) }

      kept.drafts[slug] = made

      return json(made)
    }

    const saved = kept.saysOf({
      ...draft,
      revision: draft.revision + 1,
      basedOn: Number(sent.basedOn),
      savedAt: '2027-02-10T08:05:00Z',
      savedBy: 'Nikola Minić',
      title: isTitle(sent.title) ? sent.title : draft.title,
      sections: reviewedByTheServer(draft.sections, textOf(Number(sent.basedOn)), sectionsIn(sent.sections)),
    })

    kept.drafts[slug] = saved

    return json(saved)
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
