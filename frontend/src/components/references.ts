/**
 * WHERE A WRITTEN TEXT REFERS TO ANOTHER BOX OF ITS PAGE (owner, 25.12.2026: an article is numbered by where it stands), so
 * what is kept is which box it means and never the number it has today: `[[#key]]`, as `PageBoxes.A_REFERENCE` reads it. Only
 * the drafts of the administration carry one: in what is published the portal has already written the number.
 */
const WRITTEN = /\[\[#([a-z0-9-]{1,40})\]\]/g

/** The same in a text on its way to be read: two characters no text has around the key, so that nothing of it can be taken
 *  for a link or for the bracket of one. */
const HELD = /\uE000([a-z0-9-]{1,40})\uE001/

export const referenceTo = (key: string): string => `[[#${key}]]`

/** Every box a text refers to, with where in it, as often as it does. */
export const referencesOf = (text: string): { to: string; at: number }[] =>
  [...text.matchAll(WRITTEN)].map(({ 1: key, index }) => ({ to: String(key), at: index }))

export const withReferences = (text: string, say: (key: string) => string): string => text.replace(WRITTEN, (_, key: string) => say(key))

/** A text ready to be read piece by piece (`inlineOf`), with its references kept apart from its words. */
export const heldApart = (text: string): string => withReferences(text, (key) => `\uE000${key}\uE001`)

/** The words of a piece and the references among them, in order. */
export const partsOf = (text: string): ({ words: string } | { to: string })[] =>
  text
    .split(HELD)
    .map((part, at) => (at % 2 === 0 ? { words: part } : { to: part }))
    .filter((part) => !('words' in part) || part.words !== '')

/** A box a text can refer to. */
export type Target = {
  key: string
  number: number
  kind: 'article' | 'section'
  title: string
  /** The section an article is in, with its number, and nothing for a section. */
  within: string
}

/** What the screen hands the editor: what may be referred to, and what a reference is to here where nobody says otherwise. */
export type References = { kind: Target['kind']; targets: readonly Target[] }

export const targetOf = ({ targets }: References, key: string): Target | undefined => targets.find((one) => one.key === key)

/* ------------------------------------------------ in the fields of a table */

/**
 * A FIELD OF THE WINDOW OF A TABLE SHOWS A REFERENCE AS `{5}`, beside the `**bold**` it shows as it is written: twenty-two of
 * the twenty-three places that refer to section 5 of the privacy policy are in tables (the plan of 25.12.2026). A section of a
 * page that has articles is `{sekcija 5}`, and a box that is no more is `{?}`, and `{?2}` for the second one.
 */
export type InFields = {
  shown: (source: string) => string
  /** The same lines as they are kept, or the first pair of brackets that leads nowhere. `instead` is there only where the
   *  brackets are not written as a field keeps a box and there is something to type in their place, and `ofSection` says
   *  that it is the form of a section on a page of articles. */
  kept: (written: string) => { source: string } | { unknown: string; instead?: string; ofSection?: true }
}

/* The words a box is called by in a text, in all their cases, in both languages: what `pageBoxes.ts` reads as typed by
   hand, and what a field of a table does not let stand in brackets. */
export const ARTICLE_WORDS = 'član(?:a|u|om|ovi|ova|ove|ovima)?|articles?'
export const SECTION_WORDS = 'sekcij(?:a|e|i|u|o|om|ama)|odelj(?:ak|ka|ku|kom|ci|ke|aka|cima)|sections?'
const BRACED = /\{[^{}]*\}/g

/** The number of the example, where a box has it; and the reference a field is shown by in the hint under a table. */
const EXAMPLE_NUMBER = 5
export const EXAMPLE_IN_A_FIELD = `{${EXAMPLE_NUMBER}}`
const IN_A_FIELD = /^\{\s*([\p{L}]+\s*)?(\?|[0-9]{1,4})([0-9]{0,2})\s*\}$/iu

/* WHAT CLEARLY MEANS A BOX AND IS NOT WRITTEN AS A FIELD KEEPS IT, which is refused and never read into a reference: a
   word for a box without its marks or cut short, a „br.” after it, a full stop after the number, and two numbers in one
   pair of brackets (review of PR 1042). */
const ARTICLE_MEANT = `${ARTICLE_WORDS}|clan(?:a|u|om|ovi|ova|ove|ovima)?|[cč]lanak|[cč]lane|[cč]l|art`
const MEANT_WORDS = `${ARTICLE_MEANT}|${SECTION_WORDS}`
const A_NUMBER = '(?:\\?[0-9]{0,2}|[0-9]{1,6})\\.?'
const MEANS_A_BOX = new RegExp(
  `^\\{\\s*(?:(?:${MEANT_WORDS})\\s*[.:]?\\s*(?:(?:br\\.?|broj)\\s*)?)?${A_NUMBER}(?:\\s*(?:,|-|–|i|and)\\s*${A_NUMBER})*\\s*\\}$`,
  'iu',
)

/**
 * WHAT MAY BE TYPED INSTEAD OF BRACKETS THAT ARE NOT WRITTEN AS A FIELD KEEPS A BOX (owner, 26.12.2026: „{član 5} ne može
 * tako da se upiše. Upiši samo broj, na primer {5}."). On a page of articles a word for a section has a form of its own,
 * `{sekcija 4}`, and that is offered, since `{4}` would lead to article 4. What is offered always leads to a box that is
 * there: the number that was typed, where a box of the wanted kind has it, then the number of the hint, then the first one.
 * A number typed after a word for a kind the page has none of was not meant for a box of its kind, so it is not offered.
 */
function insteadOf({ kind, targets }: References, section: string, said: string): { instead?: string; ofSection?: true } {
  const [number, ...more] = said.includes('?') ? [] : [...said.matchAll(/[0-9]+/g)].map(String)
  const typed = more.length === 0 ? Number(number) : Number.NaN
  const other = kind === 'article' ? SECTION_WORDS : ARTICLE_MEANT
  const otherKind = new RegExp(`^\\{\\s*(?:${other})(?![\\p{L}])`, 'iu').test(said)
  const ofSection = otherKind && kind === 'article'
  const wanted = ofSection ? 'section' : kind
  const numbers = targets
    .filter((one) => one.kind === wanted && (ofSection || !otherKind || one.number !== typed))
    .map((one) => one.number)
  const meant = numbers.find((one) => one === typed) ?? numbers.find((one) => one === EXAMPLE_NUMBER) ?? numbers[0]

  if (meant === undefined) {
    return {}
  }

  return ofSection ? { instead: `{${section} ${meant}}`, ofSection } : { instead: `{${meant}}` }
}

export function inFields(references: References, section: string, source: string): InFields {
  const gone = [...new Set(referencesOf(source).map(({ to }) => to))].filter((to) => targetOf(references, to) === undefined)

  return {
    shown: (lines) =>
      withReferences(lines, (key) => {
        const target = targetOf(references, key)
        const at = gone.indexOf(key)

        if (target === undefined) {
          return at === 0 ? '{?}' : `{?${at + 1}}`
        }

        return target.kind === references.kind ? `{${target.number}}` : `{${section} ${target.number}}`
      }),
    kept: (written) => {
      let unknown: string | undefined
      let offer: ReturnType<typeof insteadOf> = {}
      const lines = written.replace(BRACED, (said: string) => {
        const [, word, first, rest] = IN_A_FIELD.exec(said) ?? []
        const named = word?.trim().toLocaleLowerCase()

        if (first === undefined || rest === undefined || (named !== undefined && named !== section)) {
          /* „{član 5}” leads nowhere and a visitor would read the brackets, so it is refused; „{iznos 5}” is words. */
          if (unknown === undefined && MEANS_A_BOX.test(said)) {
            unknown = said
            offer = insteadOf(references, section, said)
          }

          return said
        }

        const key =
          first === '?'
            ? gone[rest === '' ? 0 : Number(rest) - 1]
            : references.targets.find(
                (one) => one.number === Number(first + rest) && one.kind === (named === undefined ? references.kind : 'section'),
              )?.key

        if (key === undefined) {
          unknown ??= said
        }

        return key === undefined ? said : referenceTo(key)
      })

      return unknown === undefined ? { source: lines } : { unknown, ...offer }
    },
  }
}
