import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { arrivedResource, clearResourceCache, loadResource } from '../../data/client'
import { LOCALES } from '../../i18n/config'
import english from '../../i18n/en.json'
import serbian from '../../i18n/sr.json'
import {
  BOXES_AT_MOST,
  HEADING_AT_MOST,
  NOTE_AT_MOST,
  PROMISES_A_LETTER,
  SECTION_AT_MOST,
  SECTIONS_AT_MOST,
  THE_RULEBOOK,
  theDraftAt,
  theDraftFor,
  theDraftOf,
  theDraftsHaveChanged,
  theRestoredOf,
  theTranslationOf,
  thePublicationOf,
  theVersion,
  theVersionInBoxes,
  theVersionsHaveChanged,
  theVersionsOf,
} from './pageWrites'

/**
 * WHAT THE ADMINISTRATION SENDS WHEN IT WRITES A PAGE, asked of the module and not of a screen, as `sponsorWrites.test.ts`
 * asks its own.
 */
const JAVA = join(process.cwd(), '..', 'backend', 'src', 'main', 'java', 'com', 'btl', 'portal')
const theWriting = readFileSync(join(JAVA, 'web', 'PageWriteApi.java'), 'utf-8')
const theChecks = readFileSync(join(JAVA, 'domain', 'page', 'PageDraftChecks.java'), 'utf-8')

describe('the limits of a draft', () => {
  /* The two homes of one number: the box that stops a writer, and the server that refuses him. */
  it.each([
    ['A_HEADING_AT_MOST', HEADING_AT_MOST],
    ['A_SECTION_AT_MOST', SECTION_AT_MOST],
    ['SECTIONS_AT_MOST', SECTIONS_AT_MOST],
    ['BOXES_AT_MOST', BOXES_AT_MOST],
    ['A_NOTE_AT_MOST', NOTE_AT_MOST],
  ])('%s is the server’s own', (name, here) => {
    const [, there] = new RegExp(`static final int ${name} = ([\\d_]+);`).exec(theWriting) ?? []

    expect(Number(there?.replaceAll('_', ''))).toBe(here)
  })

  it('and what is said of too many of them says those very numbers, in both languages', () => {
    for (const { pageRefused } of [serbian, english]) {
      expect(pageRefused.thereAreTooManySections.match(/\d+/g)?.map(Number)).toEqual([SECTIONS_AT_MOST, BOXES_AT_MOST])
      expect(pageRefused.theHeadingIsTooLong).toContain(String(HEADING_AT_MOST))
    }
  })

  it('and the rulebook is the page the server calls by that name', () => {
    expect(theChecks).toContain(`THE_RULEBOOK = "${THE_RULEBOOK}"`)
  })
})

describe('the addresses a page is written at', () => {
  it('each name the page, and the act', () => {
    expect([
      theDraftOf('pravilnik'),
      theDraftFor('pravilnik', '2028-01-01'),
      theDraftAt('pravilnik', 7),
      theRestoredOf('pravilnik'),
      theTranslationOf('pravilnik'),
      theVersionsOf('pravilnik'),
      thePublicationOf('pravilnik'),
      theVersion('pravilnik', 4),
      theVersionInBoxes('pravilnik', 4),
    ]).toEqual([
      '/api/pages/pravilnik/draft?as=boxes',
      '/api/pages/pravilnik/draft?as=boxes&validFrom=2028-01-01',
      '/api/pages/pravilnik/draft/7',
      '/api/pages/pravilnik/draft/restored?as=boxes',
      '/api/pages/pravilnik/draft/translated?as=boxes',
      '/api/pages/pravilnik/versions',
      '/api/pages/pravilnik/versions?as=boxes',
      '/api/pages/pravilnik/versions/4',
      '/api/pages/pravilnik/versions/4?as=boxes',
    ])
  })

  it('and only the two pages that promise a letter are the ones it is said over', () => {
    expect(PROMISES_A_LETTER).toEqual(['uslovi-koriscenja', 'politika-privatnosti'])
  })
})

describe('what is out of date after a write', () => {
  const NOT_READ = 'the case did not read it'

  beforeEach(async () => {
    clearResourceCache()
    await Promise.all([loadResource('pages/standing'), loadResource('page-days'), ...LOCALES.map((one) => loadResource('pages', one))])
    expect(arrivedResource('pages/standing'), NOT_READ).toBeDefined()
    expect(arrivedResource('page-days'), NOT_READ).toBeDefined()
  })

  it('a draft puts away the list of the administration, and nothing a visitor reads', () => {
    theDraftsHaveChanged()

    expect(arrivedResource('pages/standing')).toBeUndefined()
    expect(arrivedResource('page-days')).toBeDefined()
    expect(LOCALES.map((one) => arrivedResource('pages', one))).not.toContain(undefined)
  })

  it.each(LOCALES)('a version puts away the pages as they were read in %s, their days and the list', (locale) => {
    expect(arrivedResource('pages', locale), NOT_READ).toBeDefined()

    theVersionsHaveChanged()

    expect(arrivedResource('pages', locale)).toBeUndefined()
    expect(arrivedResource('page-days')).toBeUndefined()
    expect(arrivedResource('pages/standing')).toBeUndefined()
  })
})
