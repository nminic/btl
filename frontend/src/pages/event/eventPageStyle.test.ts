import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { contrast } from '../../test/contrast'
import { first, must } from '../../test/at'
import { ruleFor, rulesInMedia, unconditionalRules } from '../../test/stylesheet'

/**
 * WHAT THE SHEET OF THE PAGE OF AN EVENT DECLARES THAT NO RENDERED CASE SEES (jsdom paints nothing, ADL A18): the colours
 * words are read on, and the two measures every box of the page takes its first column from. Where they put things is
 * measured in a browser (`geometry/eventPage.geometry.ts`).
 */
const at = (path: string) => readFileSync(join(process.cwd(), path), 'utf-8')
const SHEET = at('src/pages/event/EventPage.css')
const TOKENS = at('src/styles/tokens.css')

const rule = (selector: string) => ruleFor(SHEET, selector, 'EventPage.css')
const token = (name: string) =>
  must(new RegExp(`${name}: (#[0-9a-f]{6});`).exec(TOKENS)?.[1], `the token ${name}`)
/** The parser answers a colour as „rgb(34, 114, 198)", and the measure is taken of „#2272c6". */
const colours = (value: string) =>
  [...value.matchAll(/rgb\((\d+), (\d+), (\d+)\)/g)].map(
    ([, ...parts]) => `#${parts.map((one) => Number(one).toString(16).padStart(2, '0')).join('')}`,
  )

const READABLE = 4.5

describe('the two boxes of the courses while who is going is on its way', () => {
  it('keep their place and are neither seen nor heard', () => {
    const hidden = unconditionalRules(SHEET, 'EventPage.css')
      .filter((one) => one.style.getPropertyValue('visibility') === 'hidden')
      .flatMap((one) => one.selectorText.split(',').map((part) => part.trim()))

    for (const box of ['.event-course', '.event-plan']) {
      expect(hidden).toContain(`.event-page__pair--waiting > ${box}`)
    }

    /* And what a head that is waited for only keeps the room of (`EventHead.tsx`, `held`). */
    for (const part of ['.event-count', '.event__actions']) {
      expect(hidden).toContain(`.event-head--held ${part}`)
    }

    /* And each thing the head marks as not read yet, or as not there, by the class it marks it with. */
    for (const marked of [
      '.event-head--awaiting .event__actions',
      '.event-head--refused .event__actions',
      '.event-count--awaited',
      '.event-count--nobody',
      '.event-count--room',
      '.event-head__awaited',
      '.event-leaf--awaited > span',
    ]) {
      expect(hidden).toContain(marked)
    }
  })
})

describe('the words of the leaf', () => {
  it('are white on a blue dark enough for them, at both ends of the band', () => {
    const band = rule('.event-leaf b')

    expect(band.getPropertyValue('color')).toBe('var(--white)')

    const ends = colours(band.getPropertyValue('background'))

    expect(ends).toHaveLength(2)
    for (const end of ends) {
      expect(contrast(token('--white'), end), `white on ${end}`).toBeGreaterThanOrEqual(READABLE)
    }
  })

  it('and dark on its paper for the day', () => {
    const leaf = rule('.event-leaf')

    expect(
      contrast(first(colours(leaf.getPropertyValue('color'))), first(colours(leaf.getPropertyValue('background')))),
    ).toBeGreaterThanOrEqual(READABLE)
  })
})

describe("the reader's own circle", () => {
  it('is gold with the ink that is read on gold', () => {
    const mine = rule('.event-face--me .portrait')

    expect(mine.getPropertyValue('background')).toBe('var(--gold-button)')
    expect(mine.getPropertyValue('color')).toBe('var(--gold-button-ink)')
  })
})

describe('the one line every name on the page begins on', () => {
  it('is the leaf and the space beside it, less what a box puts before its own first column', () => {
    /* „Alignment mora da bude pod konac" (owner, 26.12.2026). The two sums are right for a box with exactly this padding
       and this hairline, so the box is asked too: it belongs to another sheet, and a change of it there moves every name
       in a box off the name of the event here. */
    const page = rule('.event-page')
    const card = ruleFor(at('src/pages/Profile.css'), '.profile .profile__card', 'Profile.css')

    expect(page.getPropertyValue('--face-column')).toBe('calc(var(--leaf) - var(--space-16))')
    expect(page.getPropertyValue('--face-gap')).toBe('calc(var(--head-gap) - 1px)')
    expect(card.getPropertyValue('padding')).toBe('var(--space-16)')
    expect(card.getPropertyValue('border')).toMatch(/^1px solid /)

    /* And the head is laid out by the same two and not by numbers of its own. */
    expect(rule('.event-leaf').getPropertyValue('inline-size')).toBe('var(--leaf)')
    expect(rule('.event-head').getPropertyValue('gap')).toBe('var(--space-8) var(--head-gap)')
  })
})

describe('the faces coming to the start', () => {
  it('move only for a reader who has not asked for less motion', () => {
    const moving = '.event-lane__track li'
    const written = rulesInMedia(SHEET, '(prefers-reduced-motion: no-preference)', 'EventPage.css')

    expect(written.map((one) => one.selectorText)).toEqual([moving])
    expect(
      unconditionalRules(SHEET, 'EventPage.css').filter((one) => one.style.getPropertyValue('animation') !== ''),
    ).toEqual([])
  })
})

describe('the names the screens write and the sheet answers', () => {
  /* The screens of the page, and the sheets that dress them: a class of the page written in one and answered in none is
     a rule that was renamed, and nothing drawn by a case says so. */
  const FOLDER = 'src/pages/event'
  const OURS = /\bevent-(?:page|head|leaf|count|lanes?|course|plan|face)(?:__?[a-z]+(?:-[a-z]+)*)?(?:--[a-z]+(?:-[a-z]+)*)?/g
  const written = new Set(
    readdirSync(join(process.cwd(), FOLDER))
      .filter((name) => name.endsWith('.tsx') && !name.includes('.test.'))
      .map((name) => at(`${FOLDER}/${name}`))
      .concat(at('src/pages/EventDetail.tsx'))
      .flatMap((source) => [...source.matchAll(/className=(?:"([^"]*)"|\{([^}]*)\})/g)])
      .flatMap(([, plain = '', worked = '']) => `${plain} ${worked}`.match(OURS) ?? []),
  )
  const answered = new Set(
    [...`${SHEET}${at('src/pages/event/AfterRace.css')}`.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.([a-z][\w-]*)/g)]
      .map(([, name = '']) => name)
      .filter((name) => new RegExp(`^${OURS.source}$`).test(name)),
  )

  it('are the same names, both ways', () => {
    expect(written.size).toBeGreaterThan(20)
    expect([...written].filter((name) => !answered.has(name)).toSorted()).toEqual([])
    expect([...answered].filter((name) => !written.has(name)).toSorted()).toEqual([])
  })
})

describe('the columns of the years', () => {
  const AFTER = at('src/pages/event/AfterRace.css')

  it('take their width from the room of their year, and are never walls', () => {
    const width = ruleFor(AFTER, '.visits__column', 'AfterRace.css').getPropertyValue('inline-size')

    expect(width).toBe('clamp(min(100%, 24px), 45%, 5rem)')
  })

  it('go darker under a pointer in their own colour, and only where there is one', () => {
    const lit = '.visits__year:hover .visits__column i'
    const [under] = rulesInMedia(AFTER, '(hover: hover)', 'AfterRace.css').filter((one) => one.selectorText === lit)

    const said = must(under, lit).style.getPropertyValue('background')
    const share = Number(must(/^color-mix\(in srgb, var\(--tone\) (\d+)%, black\)$/.exec(said)?.[1], said)) / 100
    const card = ruleFor(at('src/pages/Profile.css'), '.profile .profile__card', 'Profile.css')

    expect(card.getPropertyValue('background')).toBe('var(--surface)')

    /* Every colour a length is told by, darkened, is still seen on the box (3 : 1) and still told from itself. */
    for (const length of ['short', 'half', 'long', 'marathon', 'ultra', 'unmeasured']) {
      const own = token(`--length-${length}`)
      const darker = `#${[1, 3, 5].map((from) => Math.round(Number.parseInt(own.slice(from, from + 2), 16) * share).toString(16).padStart(2, '0')).join('')}`

      expect(contrast(darker, token('--surface')), `${length} darkened`).toBeGreaterThanOrEqual(3)
      expect(contrast(own, darker), `${length} against itself`).toBeGreaterThanOrEqual(1.5)
    }
    expect(unconditionalRules(AFTER, 'AfterRace.css').map((one) => one.selectorText)).not.toContain(lit)
  })
})
