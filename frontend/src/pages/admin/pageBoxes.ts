import { ARTICLE_WORDS, referencesOf, referenceTo, SECTION_WORDS, withReferences } from '../../components/references'
import type { Box, Language } from './pageAnswers'
import { THE_RULEBOOK } from './pageWrites'

/**
 * WHAT FOLLOWS FROM THE ORDER OF THE BOXES OF A PAGE (owner, 25.12.2026: „Članovi treba da se podrazumevaju po naslovima i
 * numerišu redom zavisno od toga gde je šta dodato”): their numbers, what refers to what, and what another order does to
 * both. A flat list, as the server keeps it: an article belongs to the last section before it.
 *
 * <p>Nothing here draws and nothing asks. The numbers are worked out here as well as on the server because a writer sees them
 * move the moment he adds or moves a box, before anything of it is saved.
 */

/** The pages whose sections have a number, and under which the portal signs. */
export const isNumbered = (slug: string): boolean => [THE_RULEBOOK, 'uslovi-koriscenja', 'politika-privatnosti'].includes(slug)

/** Only the rulebook has articles; on the other pages a box is a numbered section (owner, 25.12.2026). */
export const hasArticles = (slug: string): boolean => slug === THE_RULEBOOK

/** What the portal writes before the heading of an article, in the language of the page and not of whoever writes it. */
export const AN_ARTICLE: Record<Language, string> = { sr: 'Član', en: 'Article' }

/** What the portal writes under the last box, as it stands in what is published. */
export const THE_SIGNATURE: Record<Language, string> = { sr: 'Sportsko udruženje BTL', en: 'BTL sports association' }

export type Numbers = ReadonlyMap<string, number>
export type Level = Box['level']

/** The number of every box: the sections through the page, and the articles through the page whatever section they are in. */
export function numbersOf(slug: string, boxes: readonly Box[]): Numbers {
  const reached = { section: 0, article: 0 }

  return new Map(isNumbered(slug) ? boxes.map(({ key, level }) => [key, (reached[level] += 1)]) : [])
}

export type Group = { section: Box; articles: Box[] }

/** The sections with the articles that are in each. */
export function groupsOf(boxes: readonly Box[]): Group[] {
  const groups: Group[] = []

  for (const box of boxes) {
    if (box.level === 'section') {
      groups.push({ section: box, articles: [] })
    } else {
      groups.at(-1)?.articles.push(box)
    }
  }

  return groups
}

/** The section a box is, or is in. */
export const groupOf = (groups: readonly Group[], key: string | null): Group | undefined =>
  groups.find(({ section, articles }) => section.key === key || articles.some((one) => one.key === key))

/** The numbers of the articles of a section, „11–13”, or nothing where it has none. */
export function rangeOf({ articles }: Group, numbers: Numbers): string {
  const [first, last] = [articles.at(0), articles.at(-1)].map((one) => (one === undefined ? undefined : numbers.get(one.key)))

  return first === undefined ? '' : first === last ? String(first) : `${first}–${last}`
}

/** A box together with what goes where it goes: a section with its articles. */
const withItsOwn = (boxes: readonly Box[], key: string): Box[] => {
  const its = groupsOf(boxes).find(({ section }) => section.key === key)

  return its === undefined ? boxes.filter((one) => one.key === key) : [its.section, ...its.articles]
}

export const isWithin = (boxes: readonly Box[], key: string): ((one: Box) => boolean) => {
  const its = new Set(withItsOwn(boxes, key).map((one) => one.key))

  return (one) => its.has(one.key)
}

/** These boxes put in at that place of the list. */
export const putIn = (boxes: readonly Box[], these: readonly Box[], place: number): Box[] => [
  ...boxes.slice(0, place),
  ...these,
  ...boxes.slice(place),
]

export function leftWithout(boxes: readonly Box[], key: string): Box[] {
  const goes = isWithin(boxes, key)

  return boxes.filter((one) => !goes(one))
}

/** The box, with what goes with it, at that place of the list the others make. */
export const movedTo = (boxes: readonly Box[], key: string, place: number): Box[] =>
  putIn(leftWithout(boxes, key), withItsOwn(boxes, key), place)

/** Where a box stands, as a place `movedTo` takes it back to. */
export const placeOf = (boxes: readonly Box[], key: string): number => boxes.findIndex((one) => one.key === key)

/**
 * WHERE ONE STEP UP AND ONE DOWN LEAD, or null at the edge. An article steps among the articles of its section and never
 * into another one, which has its own window (the plan of 25.12.2026); a section steps over a whole section.
 */
export function stepsOf(boxes: readonly Box[], key: string): { up: number | null; down: number | null } {
  const groups = groupsOf(boxes)
  const at = placeOf(boxes, key)
  const inOrder = groups.map(({ section }) => section.key)
  const its = inOrder.indexOf(key)

  if (its >= 0) {
    const above = groups[its - 1]
    const below = groups[its + 1]

    return {
      up: above === undefined ? null : at - 1 - above.articles.length,
      down: below === undefined ? null : at + 1 + below.articles.length,
    }
  }

  return {
    up: boxes[at - 1]?.level === 'article' ? at - 1 : null,
    down: boxes[at + 1]?.level === 'article' ? at + 1 : null,
  }
}

const NO_WORDS = { heading: '', body: '' }

/** A box nobody has written anything in. Its number is worked out of where it stands (`numbersOf`); the server says it of what
 *  is saved. */
export const newBox = (key: string, level: Level): Box => ({
  key,
  level,
  number: null,
  gallery: null,
  sr: NO_WORDS,
  en: NO_WORDS,
  englishReviewed: false,
  englishOrigin: 'person',
})

/** A box that somebody has only just added, or one whose words he has taken out: nothing would be lost with it. */
export const isEmpty = ({ gallery, sr, en }: Box): boolean => gallery === null && [sr.heading, sr.body, en.heading, en.body].every((text) => text.trim() === '')

/* ---------------------------------------------------------------- references */

/** Every box this text refers to, as often as it does. */
export const referencesIn = (body: string): string[] => referencesOf(body).map(({ to }) => to)

/** The text as it is read, with the number where a reference stands, and „?” where that box is no more. */
export const withNumbers = (body: string, numbers: Numbers): string => withReferences(body, (key) => String(numbers.get(key) ?? '?'))

/** One place of the text that refers to a box, with the words around it. */
export type Place = { box: Box; language: Language; quote: string }

/** How much of the line is said before and after the number. */
const BEFORE = 48
const AFTER = 24

/** The words around that place of the body, as they are read. */
function quoteAt(body: string, at: number, numbers: Numbers): string {
  const plain = (text: string): string => withNumbers(text, numbers).replace(/[*_#|\\]+/g, '').replace(/\s+/g, ' ')
  const from = body.lastIndexOf('\n', at) + 1
  const end = body.indexOf('\n', at)
  const before = plain(body.slice(from, at)).trimStart()
  const rest = plain(body.slice(at, end < 0 ? undefined : end)).trimEnd()
  const start = before.length > BEFORE ? before.indexOf(' ', before.length - BEFORE) + 1 : 0
  const stop = rest.length > AFTER ? rest.lastIndexOf(' ', AFTER) : rest.length

  return `${start > 0 ? '…' : ''}${before.slice(start)}${rest.slice(0, stop)}${stop < rest.length ? '…' : ''}`
}

/**
 * WHERE THE TEXT REFERS TO ANY OF THESE BOXES, in one language and from outside of them: what a section refers to within
 * itself goes when it goes.
 */
export function placesThatReferTo(boxes: readonly Box[], these: (one: Box) => boolean, language: Language, numbers: Numbers): Place[] {
  const keys = new Set(boxes.filter(these).map((one) => one.key))

  return boxes
    .filter((one) => !these(one))
    .flatMap((box) => {
      const { body } = box[language]

      return referencesOf(body)
        .filter(({ to }) => keys.has(to))
        .map(({ at }) => ({ box, language, quote: quoteAt(body, at, numbers) }))
    })
}

/** The boxes that refer to one that is no more, in either language. */
export const leadNowhere = (boxes: readonly Box[]): Box[] => {
  const keys = new Set(boxes.map((one) => one.key))

  return boxes.filter(({ sr, en }) => [...referencesIn(sr.body), ...referencesIn(en.body)].some((to) => !keys.has(to)))
}

/** Whether any box refers to this one, in either language. */
export const isReferredTo = (boxes: readonly Box[], key: string): boolean =>
  boxes.some(({ sr, en }) => [...referencesIn(sr.body), ...referencesIn(en.body)].includes(key))

/* ------------------------------------------------ what another order does */

/** Boxes in a row that all moved by as much: from which number to which, and what those are now. */
export type Run = { level: Level; was: [number, number]; is: [number, number] }

export type Consequence = {
  runs: Run[]
  /** In how many places the text of each language says another number by itself. */
  references: Record<Language, number>
}

/** What is numbered otherwise once the boxes stand so. A box that is only now there had no number, so it is in no row. */
export function runsBetween(was: Numbers, is: Numbers, levels: ReadonlyMap<string, Level>): Run[] {
  const runs: Run[] = []
  const moved = [...was].flatMap(([key, before]) => {
    const now = is.get(key)
    const level = levels.get(key)

    return now === undefined || level === undefined || now === before ? [] : [{ level, before, now }]
  })

  for (const level of ['section', 'article'] as const) {
    let last: Run | undefined

    for (const { before, now } of moved.filter((one) => one.level === level).sort((one, other) => one.before - other.before)) {
      if (last !== undefined && last.was[1] === before - 1 && last.is[1] === now - 1) {
        last.was[1] = before
        last.is[1] = now
      } else {
        last = { level, was: [before, before], is: [now, now] }
        runs.push(last)
      }
    }
  }

  return runs
}

export const levelsOf = (boxes: readonly Box[]): ReadonlyMap<string, Level> => new Map(boxes.map(({ key, level }) => [key, level]))

export function consequenceOf(slug: string, before: readonly Box[], after: readonly Box[]): Consequence {
  const was = numbersOf(slug, before)
  const is = numbersOf(slug, after)
  const said = (language: Language): number =>
    after.flatMap((one) => referencesIn(one[language].body)).filter((key) => was.has(key) && is.has(key) && was.get(key) !== is.get(key)).length

  return { runs: runsBetween(was, is, levelsOf(after)), references: { sr: said('sr'), en: said('en') } }
}

/* ------------------------------------------------ a number that was typed */

/** What a number typed by hand looks like, as the server reads it (`PageOutline.TO_AN_ARTICLE`, `TO_A_SECTION`). */
const A_NUMBER = '\\s+([0-9]{1,4})(?![\\p{L}\\p{N}]|\\.[0-9])'
const TYPED: Record<Level, RegExp> = {
  article: new RegExp(`(?<![\\p{L}\\p{N}_])(?:${ARTICLE_WORDS})${A_NUMBER}`, 'giu'),
  section: new RegExp(`(?<![\\p{L}\\p{N}_])(?:${SECTION_WORDS})${A_NUMBER}`, 'giu'),
}

/** A number typed in a text: what it says, where its digits stand, and the box that has that number. */
export type Typed = { said: string; from: number; to: number; box: string }

/** Every „član 12” of this text with a number of its own, in the order it stands, where a box has that number. */
export function typedIn(slug: string, body: string, boxes: readonly Box[], numbers: Numbers): Typed[] {
  const kinds: Level[] = hasArticles(slug) ? ['article', 'section'] : isNumbered(slug) ? ['section'] : []

  return kinds
    .flatMap((level) =>
      [...body.matchAll(TYPED[level])].flatMap(({ 0: said, 1: digits, index }) => {
        const box = boxes.find((one) => one.level === level && numbers.get(one.key) === Number(digits))
        const to = index + said.length

        return box === undefined ? [] : [{ said: said.replace(/\s+/g, ' '), from: to - String(digits).length, to, box: box.key }]
      }),
    )
    .sort((one, other) => one.from - other.from)
}

/**
 * The same text with that typed number made to follow its box. Where the word and the number stand alone in brackets, as
 * somebody writes them in a field of a table, the brackets go with it: a visitor would otherwise read them.
 */
export function tied(body: string, { from, to, box }: Typed): string {
  const open = /\{\s*(\p{L}+\s+)$/u.exec(body.slice(0, from))
  const close = /^\s*\}/u.exec(body.slice(to))

  return open === null || close === null
    ? `${body.slice(0, from)}${referenceTo(box)}${body.slice(to)}`
    : `${body.slice(0, open.index)}${String(open[1])}${referenceTo(box)}${body.slice(to + close[0].length)}`
}

/** Whether that number stood typed in the version already: what is published there refers to a document of its own. */
export const wasTyped = ({ said }: Typed, before: string): boolean => new RegExp(`${said}(?![0-9])`).test(before.replace(/\s+/g, ' '))
