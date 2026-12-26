import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Answers } from './harness.ts'
import { inBoxes, type Page } from './inBoxes.ts'

/**
 * WHAT THE SCREEN „STATIČNE STRANE” IS MEASURED OVER: the four pages of the sample with their real texts (nineteen sections
 * and sixty-eight articles of the rulebook, whose words are the longest the portal has), one of them with a draft in every state the list can say,
 * and five versions.
 */
const MOCK = fileURLToPath(new URL('../../src/test/mock/', import.meta.url))

function everyAnswer(dir = MOCK, prefix = ''): Record<string, unknown> {
  return Object.fromEntries(
    readdirSync(dir, { withFileTypes: true }).flatMap((entry): [string, unknown][] => {
      const at = join(dir, entry.name)

      if (entry.isDirectory()) {
        return Object.entries(everyAnswer(at, `${prefix}${entry.name}/`))
      }

      return entry.name.endsWith('.json')
        ? [[`/api/${prefix}${entry.name.slice(0, -'.json'.length)}`, JSON.parse(readFileSync(at, 'utf-8'))]]
        : []
    }),
  )
}

const PAGES: Page[] = JSON.parse(readFileSync(join(MOCK, 'pages.json'), 'utf-8'))

const rulebook = PAGES.find((one) => one.slug === 'pravilnik')

if (rulebook === undefined) {
  throw new Error('the sample has no rulebook to measure')
}

/** The box every case about writing opens: an article long as they get, with the prices drawn in it and two references to others. */
export const AN_ARTICLE = 'c11'
/** Another one, whose English waits too. */
const ANOTHER = 'c34'

const boxes = inBoxes(rulebook).map((one) => ({ ...one, englishReviewed: one.key !== AN_ARTICLE && one.key !== ANOTHER }))
const headingOf = (key: string) => boxes.find((one) => one.key === key)?.sr.heading ?? ''

export const THE_BOXES = boxes
export const A_HEADING = headingOf(AN_ARTICLE)

/** The page as a visitor will read it, which the window that looks at a draft draws. */
const sections = rulebook.sections.map(({ heading, body, gallery }, at) => ({
  key: `s${String(at + 1)}`,
  gallery: gallery ?? null,
  sr: { heading, body },
  en: { heading, body },
}))
const title = { sr: rulebook.title, en: 'General rulebook of the Balkan running league' }

const changes = [
  { section: AN_ARTICLE, heading: A_HEADING, what: 'changed', languages: ['sr'] },
  { section: ANOTHER, heading: headingOf(ANOTHER), what: 'changed', languages: ['sr', 'en'] },
  { section: 's7', heading: headingOf('s7'), what: 'moved', languages: [] },
]
const LONG_LINK = `https://www.balkanskatrkackaliga.com/${'veoma-duga-adresa-bez-ijednog-razmaka-'.repeat(3)}`

const draft = {
  slug: 'pravilnik',
  revision: 7,
  basedOn: 4,
  latest: 4,
  suggestedFrom: '2027-01-01',
  savedAt: '2027-02-09T18:30:00Z',
  savedBy: 'Aleksandra Stefanović-Radosavljević',
  title,
  boxes,
  sections,
  changes,
  renumbered: {
    boxes: boxes.filter((one) => one.level === 'article' && one.number > 40).map(({ key, number }) => ({ key, was: number - 1, is: number })),
    references: [
      { section: 'c67', language: 'sr', to: 'c58', was: 57, is: 58 },
      { section: 'c67', language: 'en', to: 'c58', was: 57, is: 58 },
    ],
  },
  refusals: [],
  refusalsInAll: 0,
  warnings: [
    { what: 'thePortalComputesThisArticle', section: AN_ARTICLE, language: 'sr', detail: 'Cena i rokovi' },
    { what: 'theNumberIsTyped', section: ANOTHER, language: 'sr', detail: 'člana 58' },
  ],
  warningsInAll: 2,
}

const found = {
  ...draft,
  refusals: [
    { what: 'theLinkIsNotAllowed', section: AN_ARTICLE, language: 'sr', detail: LONG_LINK },
    { what: 'theReferenceLeadsNowhere', section: 'c67', language: 'sr', detail: 'c58' },
    { what: 'theEnglishWasNotReviewed', section: ANOTHER, language: 'en', detail: null },
    { what: 'theDrawingIsMissing', section: null, language: null, detail: 'prices' },
  ],
  refusalsInAll: 12,
}

const version = (number: number, standing: string, more: object = {}) => ({
  number,
  standing,
  publishedAt: '2027-01-04T10:00:00Z',
  publishedBy: 'Aleksandra Stefanović-Radosavljević',
  validFrom: '2027-01-05',
  note: null,
  material: false,
  withdrawnAt: null,
  withdrawnBy: null,
  ...more,
})

const versions = [
  version(5, 'scheduled', { validFrom: '2028-01-01', note: 'Odluka Skupštine Udruženja broj 17/2027 od 12. novembra 2027. godine, tačke 3, 4 i 9, sa izmenama posle rasprave.' }),
  version(4, 'inForce'),
  version(3, 'withdrawn', { withdrawnAt: '2027-01-03T09:15:00Z' }),
  version(2, 'past', { validFrom: '2026-12-28', note: 'n'.repeat(300) }),
  version(1, 'past', { publishedBy: null, validFrom: null }),
]

/** The text a version had: the words of one article were others, and there was a sentence more, so there is something to lay over. */
const whole = (number: number) => ({
  version: versions.find((one) => one.number === number),
  title,
  /* Asked for in boxes or as it was published, by the same address: the query is not what the harness answers by. */
  sections,
  boxes: boxes.map((one) => (one.key === AN_ARTICLE ? { ...one, sr: { heading: `${one.sr.heading} (pre izmene)`, body: `${one.sr.body}\n\nRečenica koje više nema.` } } : one)),
})

const inForce = { number: 4, publishedAt: '2027-01-04T10:00:00Z', publishedBy: 'Nikola Minić', validFrom: '2027-01-05' }
const draftInBrief = { revision: 7, savedAt: '2027-02-09T18:30:00Z', savedBy: 'Mila Petrović', basedOn: 4, behind: false, changed: 12, englishToReview: 0 }

const standing = PAGES.map((one, at) => ({
  slug: one.slug,
  title: one.title,
  sections: one.sections.length,
  articles: one.slug === 'pravilnik' ? 67 : 0,
  inForce,
  scheduled: at === 1 ? { ...inForce, number: 5, validFrom: '2027-12-31' } : null,
  draft: at === 0 ? null : { ...draftInBrief, englishToReview: at === 1 ? 19 : 0, behind: at === 2 },
}))

/** The suggestion for the section every case opens: one row of every sort, a row of a table and a word that cannot break. */
const suggestion = {
  section: AN_ARTICLE,
  en: {
    heading: 'League season',
    body: [
      'The season of the league runs from the first of January to the thirty first of December of one calendar year.',
      '| Half marathon | 21.1 km | 12 500 |',
      `The results are read at ${LONG_LINK}.`,
      'BTL 2027',
    ].join('\n'),
  },
  englishOrigin: 'machine',
  headingChanged: { from: 'translated', was: 'Season' },
  changed: [
    { line: 1, from: 'translated', was: 'The season runs from the first of March to the thirtieth of November of one calendar year.' },
    { line: 2, from: 'person', was: '| Half marathon | 21.1 km | 10 000 |' },
    { line: 3, from: 'version', was: 'The results are read on the portal.' },
    { line: 4, from: 'serbian', was: null },
  ],
  dropped: ['The board may move the first race of the season where the weather asks for it.'],
}

export const THE_PAGES: Answers = {
  ...everyAnswer(),
  '/api/frozen-seasons': [],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
  '/api/pages/standing': standing,
  '/api/pages/pravilnik/draft': draft,
  '/api/pages/pravilnik/draft/translated': suggestion,
  '/api/pages/pravilnik/versions': versions,
  ...Object.fromEntries(versions.map((one) => [`/api/pages/pravilnik/versions/${String(one.number)}`, whole(one.number)])),
}

/** The widest every datum can be: a long title, three-figure numbers, everything asking for attention. */
export const THE_LONGEST: Answers = {
  ...THE_PAGES,
  '/api/pages/standing': standing.map((one) => ({
    ...one,
    title: `${one.title} Udruženja građana Balkanska trkačka liga`,
    sections: 60,
    articles: one.slug === 'pravilnik' ? 168 : 0,
    inForce: { ...inForce, number: 128, validFrom: '2027-12-30' },
    scheduled: { ...inForce, number: 129, validFrom: '2027-12-31' },
    draft: { ...draftInBrief, changed: 60, englishToReview: 60, behind: one.slug === 'uslovi-koriscenja' },
  })),
}

/** The draft with findings that stop it. */
export const WITH_FINDINGS: Answers = { ...THE_PAGES, '/api/pages/pravilnik/draft': found }

/** The draft with the day the server offers for it, which depends on the day it is asked. */
export const offering = (day: string): Answers => ({ ...THE_PAGES, '/api/pages/pravilnik/draft': { ...draft, suggestedFrom: day } })

/** The rulebook published into the season that runs: the server asks for a reason. */
export const IN_SEASON: Answers = {
  ...THE_PAGES,
  '/api/pages/pravilnik/draft': { ...draft, warnings: [{ what: 'theRulebookChangesDuringItsSeason', section: null, language: null, detail: '2027' }] },
}

/** A draft another version came after. */
export const BEHIND: Answers = { ...THE_PAGES, '/api/pages/pravilnik/draft': { ...found, latest: 5 } }

const past = { number: 2, standing: 'past', inForceFrom: '2026-12-28', replacedOn: '2027-01-05' }

/** What a visitor is answered once the rulebook has been changed, and is to change again. */
export const CHANGED_PAGES: Answers = {
  ...everyAnswer(),
  '/api/page-days': PAGES.map((one) => ({ slug: one.slug, lastChangedOn: '2027-01-05', changesOn: '2028-01-01' })),
  '/api/page-history/pravilnik': [
    { number: 5, standing: 'announced', inForceFrom: '2028-01-01', replacedOn: null },
    { number: 4, standing: 'inForce', inForceFrom: '2027-01-05', replacedOn: null },
    past,
    { number: 1, standing: 'past', inForceFrom: null, replacedOn: '2026-12-28' },
  ],
  '/api/page-versions/pravilnik/2': { ...past, title: rulebook.title, language: 'sr', sections: rulebook.sections.map(({ heading, body, gallery }) => ({ heading, body, gallery: gallery ?? null })) },
}
