/**
 * A WRITTEN PAGE OUT OF ITS BOXES, as the server keeps it since 25.12.2026 (`PageBoxes.java`): a heading has no number in it,
 * an article of the rulebook is a box of its own, and what the text says of another article is that article's key. Made here
 * from the page as a visitor is given it, which is the only form the sample and the public route carry.
 *
 * <p>Text and nothing of a browser, so a screen can be looked at over the rulebook of today and not over the sample alone.
 */
type Words = { heading: string; body: string }
type Section = Words & { gallery?: string | null }
export type Page = { slug: string; title: string; sections: Section[] }
export type Box = {
  key: string
  level: 'section' | 'article'
  number: number
  gallery: string | null
  sr: Words
  en: Words
  englishReviewed: boolean
  englishOrigin: string
}

const HEADING = /^### (?:Član|Article) \d+\. (.*)$/m
/** The signature and the day the last change took effect, which the portal writes under every page. */
const FOOT = /\n+---\n+(?:Sportsko udruženje|Sports association) BTL[\s\S]*$/

const bare = (heading: string) => heading.replace(/^\d+\. /, '')

/** What an article says of another one by its number, in the first words of its own language. */
const tied = (body: string) => body.replace(/((?:Č|č)lan(?:a|u|om)? |[Aa]rticle )(\d+)/g, '$1[[#c$2]]')

/** The boxes of a page: its sections, and in the rulebook the articles of each after it. */
export function inBoxes(sr: Page, en: Page = sr): Box[] {
  const articles = sr.slug === 'pravilnik'
  const reached = { section: 0, article: 0 }
  const cut = (body: string) => (articles ? body.replace(FOOT, '').split(HEADING) : [body.replace(FOOT, '')])
  const boxes: Box[] = []

  sr.sections.forEach((one, at) => {
    const other = en.sections[at] ?? one
    const [ours = [''], theirs = ['']] = [cut(one.body), cut(other.body)]

    for (let part = 0; part < ours.length; part += part === 0 ? 1 : 2) {
      const level = part === 0 ? 'section' : 'article'
      const words = (parts: string[], heading: string): Words =>
        part === 0 ? { heading: bare(heading), body: tied(parts[0]?.trim() ?? '') } : { heading: parts[part] ?? '', body: tied(parts[part + 1]?.trim() ?? '') }
      const written = words(ours, one.heading)

      reached[level] += 1
      boxes.push({
        key: `${level === 'section' ? 's' : 'c'}${String(reached[level])}`,
        level,
        number: reached[level],
        gallery: written.body.includes('[[gallery]]') ? (one.gallery ?? null) : null,
        sr: written,
        en: words(theirs, other.heading),
        englishReviewed: true,
        englishOrigin: 'person',
      })
    }
  })

  return boxes
}
