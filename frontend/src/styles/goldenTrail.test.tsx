import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { screen, within } from '@testing-library/react'
import { at, must } from '../test/at'
import { contrast } from '../test/contrast'
import { matchingMedia } from '../test/media'
import { renderAt } from '../test/render'
import { everyRule, ruleFor, rulesInMedia, unremarked } from '../test/stylesheet'
import { PHONE_HEADER } from '../app/phoneHeader'

/**
 * THE GOLDEN TRAIL UNDER THE CHOSEN ITEM OF THE NAVIGATION (owner, 27.12.2026: „Prihvatam Zlatni trag, kreni sa izradom”), and what
 * the stylesheets say of it. Where the line stands is Chrome's to answer (`geometry/goldenTrail.geometry.ts`); held here are the
 * colours it and the words are drawn in, that nothing else marks an item, and THE JOIN: that the selector the sheet draws the trail
 * by picks out of the drawn navigation exactly the item of the screen in view, and nothing else.
 */

const TEXT = 4.5
const MARK = 3

const SRC = join(process.cwd(), 'src')
const read = (path: string) => readFileSync(join(SRC, path), 'utf-8').replaceAll('\r\n', '\n')

const TRAIL = 'styles/goldenTrail.css'
const trail = read(TRAIL)
const tokens = read('styles/tokens.css')
const decoration = read('app/RaceInMotion.css')
const notice = read('app/NoticeBar.css')

/** What a sheet gives a custom property, which it gives once, followed through `var()`. */
function given(css: string, name: string): string {
  const values = [...unremarked(css).matchAll(new RegExp(`\\s${name}: ([^;]+);`, 'g'))].map((one) => at(one, 1).trim())

  expect(values, `${name} is given once`).toHaveLength(1)

  const value = must(values[0], name)
  const named = /^var\((--[a-z0-9-]+)\)$/.exec(value)

  return named === null ? value : given(css, at(named, 1))
}

/** Every ground an item of the navigation stands on: both ends of the header, the page, and the strip of the notice. */
const GROUNDS: [string, string][] = [
  ['the top of the header', given(decoration, '--race-header-top')],
  ['the bottom of the header', given(decoration, '--race-header-bottom')],
  ['the page', given(tokens, '--bg')],
]

describe('the colours of the navigation', () => {
  it.each(GROUNDS)('keep 4,5:1 for the words, at rest, under the pointer and chosen, on %s', (_where, ground) => {
    const [rest, over, chosen] = ['--text-muted', '--nav-hover-ink', '--nav-current-ink'].map((name) => contrast(given(tokens, name), ground))

    expect(rest).toBeGreaterThanOrEqual(TEXT)
    /* And three steps, so an item under the pointer is not read as the one that is chosen. */
    expect(must(over, 'over') - must(rest, 'rest')).toBeGreaterThan(2)
    expect(must(chosen, 'chosen') - must(over, 'over')).toBeGreaterThan(2)
  })

  it('keep 3:1 for the line on every ground it lies on, from the middle of it to its bright end', () => {
    const [from, middle, end] = given(tokens, '--trail').split(', ')
    const golds = [middle, end].map((stop) => {
      const [, name] = must(/^var\((--gold-[0-9]+)\) [0-9]+%$/.exec(must(stop, 'a stop')), `${String(stop)} is a gold of the scale and a place`)

      return given(tokens, must(name, 'the name of a gold'))
    })

    /* The beginning is the same gold at nothing, so the line fades in and does not turn another colour on the way. */
    expect(from).toBe(`${must(golds[0], 'the gold in the middle')}00`)

    for (const [where, ground] of [...GROUNDS, ['the strip of the notice', given(notice, '--notice-face')]]) {
      for (const gold of golds) {
        expect(contrast(gold, must(ground, 'a ground')), `${gold} on ${String(where)}`).toBeGreaterThanOrEqual(MARK)
      }
    }
  })
})

/** Every rule of every stylesheet of the portal that speaks of an item of the navigation or of what it draws. */
const RULES = readdirSync(SRC, { recursive: true, encoding: 'utf-8' })
  .map((path) => path.replaceAll('\\', '/'))
  .filter((path) => path.endsWith('.css'))
  .flatMap((path) => everyRule(read(path), path).map((rule) => ({ path, selector: rule.selectorText, style: rule.style })))
  .filter((rule) => /\.(shell|adminsection)__link(?![-\w])/.test(rule.selector))

describe('an item of the navigation', () => {
  it('has no ground, no frame and no line of its own in any state: the trail is all that marks it', () => {
    const items = RULES.filter((rule) => !rule.selector.includes('::after'))

    expect(items.length, 'NOT MEASURED: no rule was read').toBeGreaterThan(6)

    for (const { path, selector, style } of items) {
      for (const property of ['background', 'background-color', 'box-shadow', 'border', 'border-bottom', 'text-shadow', 'transform']) {
        expect(style.getPropertyValue(property), `${path}, ${selector}, ${property}`).toBe('')
      }
    }
  })

  it('changes its ink under the pointer and nothing else', () => {
    const over = RULES.filter((rule) => rule.selector.includes(':hover'))

    expect(over.map((rule) => [rule.path, [...rule.style]])).toEqual([[TRAIL, ['color']]])
    expect(at(over, 0).style.getPropertyValue('color')).toBe('var(--nav-hover-ink)')
  })

  it('draws every trail in the one gold, along a row and up a column', () => {
    const painted = RULES.map((rule) => rule.style.getPropertyValue('background')).filter((one) => one !== '')

    expect(painted.sort()).toEqual(['highlight', 'linear-gradient(0deg, var(--trail))', 'linear-gradient(90deg, var(--trail))'])
  })

  it('draws it in a colour of the system for a reader who has asked for the colours of the system', () => {
    const [forced, ...more] = rulesInMedia(trail, '(forced-colors: active)', TRAIL)

    expect(more).toEqual([])
    expect(must(forced, 'the rule').style.getPropertyValue('forced-color-adjust')).toBe('none')
    /* By the mark and not by the item, so it is heavier than the rule that paints the column its own way. */
    expect(must(forced, 'the rule').selectorText).toContain(".adminsection__link[aria-current='page']::after")
  })

  it('moves nothing but the length of the line and the ink, shortly, and nothing at all under reduced motion', () => {
    const moving = RULES.flatMap((rule) => (rule.style.getPropertyValue('transition') === '' ? [] : [rule.style.getPropertyValue('transition')]))

    expect(moving).toEqual(['color var(--fast)', 'transform 220ms cubic-bezier(0.2, 0.7, 0.3, 1)'])
    /* The rule of `index.css` turns every one of them off, and only an important declaration could outweigh it. */
    expect(unremarked(trail)).not.toContain('!important')
  })
})

describe('the trail and the item it is drawn under', () => {
  /** The selectors the sheet draws a whole line by, without what they draw. */
  const drawn = everyRule(trail, TRAIL)
    .filter((rule) => rule.style.getPropertyValue('transform') === 'none')
    .flatMap((rule) => rule.selectorText.split(','))
    .map((one) => one.trim().replace(/::after$/, ''))

  it('are joined by the mark a reader by ear is given', () => {
    expect(drawn).toEqual([".shell__link[aria-current='page']", ".adminsection__link[aria-current='page']"])
    expect(ruleFor(trail, ".shell__link::after,\n.adminsection__link::after", TRAIL).getPropertyValue('transform')).toBe('scaleX(0)')
  })

  /* „BTL tabele" on the teams is the one mark the portal writes itself (`MarkedAlsoOn`), and the screen with the notice. */
  it.each([
    ['/sr/kalendar', 'Glavna navigacija', ['Kalendar'], undefined],
    ['/sr/timovi', 'Glavna navigacija', ['BTL tabele'], undefined],
    ['/sr/pravilnik', 'Uslovi i pravila', ['Pravilnik'], undefined],
    ['/sr/administracija/lige', 'Odeljak Podaci', ['Administracija', 'Lige'], 'superadmin'],
  ] as const)('are one and the same on %s, on a desktop and on a telephone', async (address, navigation, chosen, role) => {
    for (const phone of [false, true]) {
      const real = window.matchMedia

      window.matchMedia = matchingMedia((query) => query === PHONE_HEADER && phone)

      const { unmount } = renderAt(address, role)

      await within(await screen.findByRole('navigation', { name: navigation })).findAllByRole('link')
      await screen.findByRole('heading', { level: 1 })

      const under = [...document.querySelectorAll(drawn.join(', '))]

      expect(under.map((one) => one.textContent?.replaceAll(/[0-9+]/g, ''))).toEqual(chosen)
      unmount()
      window.matchMedia = real
    }
  })
})
