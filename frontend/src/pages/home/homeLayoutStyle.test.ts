import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SPONSOR_ROOM, TWO_COLUMNS } from './rowsThatFit'

/**
 * THE TWO ENDS OF VARIANT A THAT MEET IN THE STYLESHEET (PDL P24, owner 18.11.2026).
 *
 * The page writes a class and asks a query, and `Home.css` answers both; jsdom reads neither, so they are
 * held to each other here as text:
 *
 * - the query `rowsThatFit.ts` asks to know whether the page stands in two columns is the one the sheet
 *   splits the page at, so the calendar counts its rows exactly where they have a bottom to run to;
 * - the class `Home.tsx` writes when there is a sponsor is the one the sheet gives a place for the box;
 * - the rule that lets the calendar fill its column weighs nothing only in two columns. Outside the query
 *   it would leave a telephone with a list of nought. Since 20.12.2026 it does so with a sponsor as well,
 *   and the box of the day is as tall as it needs, and the calendar has a floor of six rows with one.
 * - and, outside the query, the sizes the owner set on 20.12.2026 for the box of the day and its strip.
 */

const css = readFileSync(join(process.cwd(), 'src/pages/Home.css'), 'utf-8')
  .replaceAll('\r\n', '\n')
  .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))

/** The inside of the one block that opens with `@media <query> {`, counted to its own closing brace. */
function block(query: string): string {
  const opening = `@media ${query} {`
  const start = css.indexOf(opening)

  expect(start, `Home.css has no ${opening}`).toBeGreaterThan(-1)
  expect(css.indexOf(opening, start + 1), `Home.css opens ${opening} twice`).toBe(-1)

  let depth = 1
  let at = start + opening.length

  while (depth > 0) {
    depth += css[at] === '{' ? 1 : css[at] === '}' ? -1 : 0
    at += 1
  }

  return css.slice(start + opening.length, at - 1)
}

const FILLS = '.home__next .extract {'

describe('the stylesheet of the front page', () => {
  it('splits the page at the query the calendar asks, into two columns that are boxes of their own', () => {
    const split = block(TWO_COLUMNS)

    expect(split).toContain('.home__split--cols {')
    expect(split).toMatch(/\.home__colL,\s*\.home__colR \{[^}]*display: flex;[^}]*flex-direction: column;/)
  })

  /* „Boks je visok koliko mu treba (logo, naziv, tekst), a kalendar iznad njega dobija onoliko celih redova
     koliko stane" (owner, 20.12.2026). MUTATION: the box back to `flex: 1 1 auto` and `block-size: 100%`, which
     fills the column and takes the room from the calendar. */
  it('makes the box of the sponsor as tall as it needs, and no taller', () => {
    const split = block(TWO_COLUMNS)

    expect(/\.home__sponsor \{([^}]*)\}/.exec(split)?.[1] ?? '').toMatch(/flex: none;/)
    expect(split).not.toMatch(/\.home__sponsor > \.card \{[^}]*block-size: 100%/)
  })

  /* „kalendar treba da prikazuje bar 6 trka" (owner, 20.12.2026): a floor of six rows under a sponsor, each the
     two paddings, the line under it and its own line. MUTATION: 4 for 6. */
  it('gives the calendar under a sponsor a floor of six rows, and a box that does not give way under it', () => {
    const split = block(TWO_COLUMNS)
    const list = /\.home__split--sponsored \.home__next \.extract \{([^}]*)\}/.exec(split)?.[1] ?? ''
    const box = /\.home__split--sponsored \.home__next \{([^}]*)\}/.exec(split)?.[1] ?? ''

    expect(list).toContain('min-block-size: calc(6 * (2 * var(--space-12) + 1px + 1lh) - var(--sponsor-room));')
    expect(box).toContain('min-block-size: min-content;')
  })

  it('makes the address the box of the left column that takes what the right column has over', () => {
    expect(/\.home__address \{([^}]*)\}/.exec(block(TWO_COLUMNS))?.[1] ?? '').toMatch(/flex: 1 1 auto;/)
  })

  it('moves nothing with `order` and hides no column in a `display: contents`', () => {
    /* The markup is the order the page is seen in on both layouts (ADL A7, owner, 21.11.2026: „Kod prati
       ekran"; `Home.tsx`, `useTwoColumns`), so a sheet that put a box somewhere else would part the order
       of the eye from the order of the focus (WCAG 2.4.3, 1.3.2). */
    expect(css).not.toMatch(/\.home__[a-z]+ \{[^}]*\border:/)
    expect(css).not.toContain('display: contents')
  })

  it('lets the calendar fill its column only in two columns, with a sponsor or without one', () => {
    const split = block(TWO_COLUMNS)
    const rule = split.slice(split.indexOf(FILLS))

    expect(split).toContain(FILLS)
    expect(rule.slice(0, rule.indexOf('}'))).toContain('contain: size;')
    expect(css.match(/^ {2}\.home__next \.extract \{/gm)).toHaveLength(1)
    expect(css).not.toContain(':not(.home__split--sponsored)')
  })
})

/** The declarations of the one rule that has exactly this selector, wherever it stands in the sheet. */
function rule(selector: string): string {
  const found = [...css.matchAll(new RegExp(`(?:^|\\n)${selector.replaceAll('.', '\\.')} \\{([^}]*)\\}`, 'g'))]

  expect(found.length, `${selector} is written ${String(found.length)} times`).toBeGreaterThan(0)

  return found.map((one) => one[1] ?? '').join('\n')
}

describe('the box of the sponsor of the day and its strip, as the owner set them on 20.12.2026', () => {
  /* „NE BRE TAKO VECI, NEGO DUZI OBIM TEKSTA - ostaje font kakav je bio, ali vise teksta. A logo je sad
     preveliki [...] Smanji ga na 85% trenutnog." (owner, 20.12.2026): the logo is 85 percent of the 96px it
     was, 82px, and the text has no size of its own, so it is the 16px of the page. MUTATION: 64px or 96px for
     82px, and any `font-size` (3rem was the first try) on the text. */
  it('draws the logo 82px tall, and leaves the text the size of the page', () => {
    expect(rule('.sponsor-day__logo')).toContain('block-size: 82px;')
    expect(rule('.sponsor-day__text')).not.toMatch(/font-size/)
  })

  it('breaks a word that does not fit the box, and never cuts it off', () => {
    expect(rule('.sponsor-day__text')).toContain('overflow-wrap: anywhere;')
  })

  it('takes nothing of the column over inside the box: the logo and the name are not given the room that is left', () => {
    expect(rule('.sponsor-day__top')).not.toContain('flex: 1')
  })

  /* „da se rasporedi iznad i ispod logoa sponzora" (owner, 31.12.2026): half and half, of the name
     `rowsThatFit.ts` writes, and the last race over it stands without its own padding and line. */
  it('stands what the calendar has over round the logo, half over it and half under it', () => {
    expect(rule('.sponsor-day__top')).toContain(`padding-block: calc(var(${SPONSOR_ROOM}) / 2);`)
    expect(rule('.home__split--sponsored')).toContain(`${SPONSOR_ROOM}: calc(var(--space-12) + 1px);`)
    expect(rule('.home__split--sponsored .extract__row:last-child')).toMatch(/padding-block-end: 0;\s*border-block-end: 0;/)
  })

  /* „U donjim trakama ne zelim okvir nego da ide direktno na tamnu pozadinu beli logo providan." MUTATION: the
     border, the plate and the corner back on the tile. */
  /* The 1.2 written for the sponsor's text took these two with it (review of PR 937): the name and the category
     of a place in the lists of ten, in the left column, whose two-line names grew by two pixels at 860 and moved
     both columns and the foot by twelve. They were 1.15 and are. MUTATION: either one moved. */
  it('keeps the line height of the names and categories in the lists of ten, which are not the sponsor\'s', () => {
    expect(rule('.toprows .nm')).toContain('line-height: 1.15;')
    expect(rule('.toprows .kt')).toContain('line-height: 1.15;')
  })

  it('puts no frame, no plate and no corner on a logo of the strip', () => {
    const tile = rule('.sponsor-strip__tile')

    expect(tile).not.toMatch(/border|background|radius/)
    expect(tile).toContain('inline-size: 120px;')
    expect(tile).toContain('block-size: 48px;')
  })

  /* „donja crta ispod trake logoa se podiže tako da bude odaljena od logoa koliko i gornja crta": the line under
     is the line of the foot, the main's own room under its last box is taken away under a strip, and the strip
     keeps the same 16px under its logos as over them. MUTATION: either of the two taken out. */
  it('stands the line under the logos as far from them as the line over them', () => {
    expect(css).toMatch(/\.shell__main:has\(\.sponsor-strip\) \{\s*padding-block-end: 0;\s*\}/)

    const strip = rule('.sponsor-strip')

    expect(strip).toContain('padding-top: var(--space-16);')
    expect(strip).toContain('padding-bottom: var(--space-16);')
  })
})
