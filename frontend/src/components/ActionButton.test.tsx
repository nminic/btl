import { createRef } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SYMBOL } from '../app/actionSymbol'
import { must } from '../test/at'
import { contrast } from '../test/contrast'
import { bodyOf, ruleFor, unremarked } from '../test/stylesheet'
import { ActionButton, ActionLink } from './ActionButton'

/**
 * A button that acts on one thing, drawn as a symbol (owner, 20.10.2026).
 *
 * The box with the word is found by its class and not by a role, because it has
 * none on purpose: it is hidden from the tree, since the button's name already
 * says the same word (ActionButton.tsx).
 */

const sheet = (path: string) => readFileSync(join(process.cwd(), 'src', path), 'utf-8')

function tip(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.action-tip')
}

function shown(): HTMLElement {
  return must(tip(), 'box with the word')
}

/** The word a box shows, which the sheet draws out of an attribute rather than
 *  holding as text (ActionButton.tsx). */
function wordIn(box: Element): string | null {
  return must(box.querySelector('.action-tip__words'), 'the words of the box').getAttribute('data-word')
}

afterEach(() => {
  vi.restoreAllMocks()
})

/**
 * A focus the reader sees, whatever came before it in this file.
 *
 * jsdom does answer `:focus-visible` (the selector engine under it,
 * `@asamuzakjp/dom-selector`), and the first case of the keyboard below measures
 * it for real: Tab opens the box and a press of the pointer does not. But its
 * answer leans on the last focus it judged visible, which it keeps for the whole
 * document, so a later Tab in the same file can come back false after an earlier
 * case pressed something. Measured 20.10.2026: the same Tab gave true or false
 * depending only on the order of the cases. Where the kind of focus is not what a
 * case is about, it is said outright here instead of being left to that history.
 */
function aFocusTheReaderSees(element: HTMLElement) {
  const asked = Element.prototype.matches

  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
    return selector === ':focus-visible' ? this === document.activeElement : asked.call(this, selector)
  })
  act(() => {
    element.focus()
  })
}

describe('what a button that acts on one thing says', () => {
  it('is the word, carried as text beside a drawing a reader never meets', () => {
    render(<ActionButton symbol={SYMBOL.cross} word="Obriši" />)

    const button = screen.getByRole('button', { name: 'Obriši' })
    const drawing = must(button.querySelector('svg'), 'the drawing')

    /* The text of the button is the word it carried until now, so whatever found
       the button by its text finds it still. */
    expect(button.textContent).toBe('Obriši')
    expect(drawing.getAttribute('data-symbol')).toBe('cross')
    expect(drawing.getAttribute('aria-hidden')).toBe('true')
    expect(must(button.querySelector('span'), 'the word').className).toBe('visually-hidden')
    expect(button.getAttribute('type')).toBe('button')
  })

  it('is the whole name where the screen gives one, and the text is still the word', () => {
    render(<ActionButton symbol={SYMBOL.cross} word="Obriši" name="Obriši: Trka 1" />)

    const button = screen.getByRole('button', { name: 'Obriši: Trka 1' })

    expect(button.textContent).toBe('Obriši')
  })

  it('draws every symbol of the set, each under its own name', () => {
    const symbols = Object.values(SYMBOL)

    render(
      <>
        {symbols.map((one) => (
          <ActionButton key={one} symbol={one} word={one} />
        ))}
      </>,
    )

    /* Ten since 22.10.2026: the banknote took the place of the plus, and the shield went with the
       button that granted the exemption, which is a box of the member's list of seasons now. Eleven since
       25.10.2026, with the envelope of „Pošalji novu pozivnicu" on the member's row. Thirteen since 22.11.2026, with
       the two invitations at the end of the row of the name on a profile. Fourteen since 20.12.2026, with the plus of
       „Nova trka" on the table of events. Fifteen since 21.12.2026, with „Pogledaj na naslovnoj" on the table of the
       sponsors. Thirteen since phase 5d of „Takmičari” (21.12.2026): the arrow of „Storniraj” and the banknote went
       with the row of the old screen „Članovi”. Fourteen since 23.12.2026, with the clock of what was before, on the table of
       the prices and on the one of the written pages. Fifteen since 27.12.2026, with the sheet of „Beleške” in the row
       of a competitor. */
    expect(symbols).toHaveLength(15)

    for (const one of symbols) {
      const drawing = must(screen.getByRole('button', { name: one }).querySelector('svg'), one)

      expect(drawing.getAttribute('data-symbol')).toBe(one)
      expect(drawing.children.length, `${one} is drawn with something`).toBeGreaterThan(0)
    }

    /* And no two are drawn the same. */
    const drawings = symbols.map(
      (one) => must(screen.getByRole('button', { name: one }).querySelector('svg'), one).innerHTML,
    )

    expect(new Set(drawings).size).toBe(symbols.length)
  })
})

describe('how it is laid out', () => {
  it('wears the classes of the portal button and the square, and the filled look on asking', () => {
    render(
      <>
        <ActionButton symbol={SYMBOL.pencil} word="Izmeni" />
        <ActionButton symbol={SYMBOL.check} word="Odobri" className="button button--primary" />
      </>,
    )

    expect(screen.getByRole('button', { name: 'Izmeni' }).className).toBe(
      'button button--secondary action',
    )
    expect(screen.getByRole('button', { name: 'Odobri' }).className).toBe(
      'button button--primary action',
    )
    /* THE JOIN with the sheet below: the size is written for `.action.action`, and
       the button is held to match that selector, so a class swept off one side
       fails here rather than leaving the rule painting nothing. */
    expect(screen.getByRole('button', { name: 'Izmeni' }).matches('.action.action')).toBe(true)
  })

  it('passes on what the screen hands it', async () => {
    const user = userEvent.setup()
    const pressed = vi.fn()
    const held = createRef<HTMLButtonElement>()

    render(
      <>
        <p id="why">Ne može dok čeka.</p>
        <ActionButton
          ref={held}
          symbol={SYMBOL.check}
          word="Odobri"
          aria-disabled="true"
          aria-describedby="why"
          onClick={pressed}
        />
      </>,
    )

    const button = screen.getByRole('button', { name: 'Odobri' })

    await user.click(button)

    expect(pressed).toHaveBeenCalledTimes(1)
    expect(held.current).toBe(button)
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(button).toHaveAccessibleDescription('Ne može dok čeka.')
  })

  it('is a square of two rem, never under the 24 pixels a finger is owed', () => {
    /* jsdom lays nothing out, so the size is held where it is written, as the
       stars are (styles/goldBand.test.ts, `.stars__pick`). */
    const rule = ruleFor(sheet('components/ActionButton.css'), '.action.action', 'ActionButton.css')

    /* Through the token of a control in a row (owner, 28.11.2026, plan of administration: „Kontrole u
       redu: 32 px (2rem)"), which is read here where it is set, so the square is two rem by the token. */
    const row = /--row-control:\s*([^;]+);/.exec(sheet('styles/tokens.css'))?.[1]?.trim()

    expect(rule.getPropertyValue('inline-size')).toBe('var(--row-control)')
    expect(rule.getPropertyValue('block-size')).toBe('var(--row-control)')
    expect(row).toBe('2rem')
    expect(rule.getPropertyValue('padding')).toBe('0px')
  })

  it('leaves to the screen whether it is drawn, and puts the symbol in the middle whatever the padding', () => {
    /* Review of PR 593, both measured in Chrome. A `display` on the square at two classes beat the
       queues' own `display: none` for „Prikaži" on a wide screen; and a screen's padding at two classes
       (Member.css) moved a symbol laid out in the flow 6px off the centre. So the square names no
       `display` of any weight (the fallback is inside `:where()`), and the symbol is placed in the
       middle of the padding box, which no padding moves. Where it lands on every screen is asked of
       Chrome (geometry/actionTip.geometry.ts). */
    const css = sheet('components/ActionButton.css')
    const square = ruleFor(css, '.action.action', 'ActionButton.css')
    const drawing = ruleFor(css, '.action__symbol', 'ActionButton.css')

    expect(square.getPropertyValue('display')).toBe('')
    expect(square.getPropertyValue('position')).toBe('relative')
    expect(ruleFor(css, ':where(.action)', 'ActionButton.css').getPropertyValue('display')).toBe('inline-block')
    expect(drawing.getPropertyValue('position')).toBe('absolute')
    expect(drawing.getPropertyValue('inset')).toBe('0px')
    expect(drawing.getPropertyValue('margin')).toBe('auto')
  })

  it('has a baseline of its own, a line of nothing centred in the square', () => {
    /* Review of PR 593, round 3, measured in Chrome: with the symbol out of the flow the square had no
       baseline, and a container lining up baselines (`.submissions__head`) put the chevron ten pixels
       above its heading. Read as text, since jsdom drops `content`; where it lands is asked of Chrome
       on every screen (geometry/actionTip.geometry.ts). The empty alternative after the slash keeps the
       character out of the name a screen reader hears. */
    const strut = bodyOf(sheet('components/ActionButton.css'), '.action.action::before')

    expect(strut).toMatch(/content:\s*'\\200b'\s*\/\s*'';/)
    expect(strut).toMatch(/display:\s*inline-block;/)
    expect(strut).toMatch(/block-size:\s*100%;/)
    expect(strut).toMatch(/align-content:\s*center;/)
  })

  it('stands the box over the page, against the window', () => {
    const rule = ruleFor(sheet('components/ActionButton.css'), '.action-tip', 'ActionButton.css')

    expect(rule.getPropertyValue('position')).toBe('fixed')
  })

  it('draws the word out of the very attribute the component writes it in', () => {
    /* THE JOIN: the component writes the word into `data-word` and the sheet draws
       that attribute. Renamed on one side only, the box opens empty and every case
       above, which reads the attribute, goes on passing. */
    /* Read as text: jsdom's parser drops `content` (measured 20.10.2026, it
       answers an empty value), which is the exception `test/stylesheet.ts` allows. */
    expect(bodyOf(sheet('components/ActionButton.css'), '.action-tip__words::before')).toMatch(
      /content:\s*attr\(data-word\);/,
    )
  })

  it('lets every press through the box to what is under it, and nothing else', () => {
    /* Owner, 20.10.2026: the box must not get in the way. A box that took presses stood over the
       neighbouring button and swallowed its first press, three times in six (review of PR 593,
       measured in Chrome). jsdom does not apply it, so it is held here, and where it lands is asked
       of Chrome (geometry/actionTip.geometry.ts). Only the box: the button itself takes the pointer. */
    const css = sheet('components/ActionButton.css')

    expect(ruleFor(css, '.action-tip', 'ActionButton.css').getPropertyValue('pointer-events')).toBe('none')
    expect([...unremarked(css).matchAll(/pointer-events/g)]).toHaveLength(1)
  })
})

describe('the colours it is drawn in', () => {
  const tokens = sheet('styles/tokens.css')
  const root = ruleFor(tokens, ':root', 'tokens.css')
  /* The portal's one palette (PDL „Portal ima samo tamnu temu; svetla se izbacuje", 24.11.2026). */
  const themes = [{ where: 'the palette', style: root }]

  /** A value down to its colour, through every token it names. */
  function colour(value: string, theme: CSSStyleDeclaration): string {
    const named = /^var\((--[\w-]+)\)$/.exec(value.trim())

    if (named === null) {
      expect(value, 'a colour written as #rrggbb').toMatch(/^#[0-9a-f]{6}$/i)

      return value.trim()
    }

    const name = must(named[1], 'the name of the property')
    const own = theme.getPropertyValue(name)

    expect(own, `${name} has no value in the palette`).not.toBe('')

    return colour(own, theme)
  }

  /** What a rule of a sheet paints with, read from the sheet that paints it. */
  function painted(path: string, selector: string, property: string): string {
    return ruleFor(sheet(path), selector, path).getPropertyValue(property)
  }

  it('puts the drawing at 3:1 against everything it stands on', () => {
    const ink = painted('pages/Home.css', '.button--secondary', 'color')
    const filledInk = painted('pages/Home.css', '.button--primary', 'color')
    const filled = painted('pages/Home.css', '.button--primary', 'background')
    const filledHover = painted('pages/Home.css', '.button--primary:hover', 'background')

    for (const { where, style } of themes) {
      /* The square is see-through, so it stands on the page, on a card, or on
         its own hover. */
      for (const ground of ['var(--bg)', 'var(--surface)', 'var(--surface-hover)']) {
        expect(contrast(colour(ink, style), colour(ground, style)), `${ground} in ${where}`).toBeGreaterThanOrEqual(3)
      }

      for (const ground of [filled, filledHover]) {
        expect(
          contrast(colour(filledInk, style), colour(ground, style)),
          `filled on ${ground} in ${where}`,
        ).toBeGreaterThanOrEqual(3)
      }
    }
  })

  it('puts the word in the box at 4.5:1', () => {
    const ink = painted('components/ActionButton.css', '.action-tip__words', 'color')
    const ground = painted('components/ActionButton.css', '.action-tip__words', 'background')

    for (const { where, style } of themes) {
      expect(contrast(colour(ink, style), colour(ground, style)), where).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('the box with the word', () => {
  it('opens under the pointer, with the word and not the whole name, drawn into the body', () => {
    render(<ActionButton symbol={SYMBOL.cross} word="Obriši" name="Obriši: Trka 1" />)

    const button = screen.getByRole('button', { name: 'Obriši: Trka 1' })

    expect(tip()).toBeNull()

    fireEvent.pointerOver(button, { pointerType: 'mouse' })

    expect(wordIn(shown())).toBe('Obriši')
    expect(shown().getAttribute('aria-hidden')).toBe('true')
    /* And it holds no text: a search by text finds the button and only the
       button while the pointer rests on it. */
    expect(shown().textContent).toBe('')
    expect(screen.getAllByText('Obriši')).toHaveLength(1)
    /* Into the body and not into the row: a box drawn inside a cell of a table
       that scrolls sideways is cut off by it. */
    expect(shown().parentElement).toBe(document.body)

    fireEvent.pointerOut(button, { pointerType: 'mouse', relatedTarget: document.body })

    expect(tip()).toBeNull()
  })

  it('opens on a keyboard reaching it, and not on a pointer pressing it', async () => {
    const user = userEvent.setup()

    render(
      <>
        <button type="button">Pre</button>
        <ActionButton symbol={SYMBOL.pencil} word="Izmeni" />
      </>,
    )

    const button = screen.getByRole('button', { name: 'Izmeni' })

    await user.tab()
    expect(tip()).toBeNull()

    await user.tab()
    expect(button).toHaveFocus()
    expect(wordIn(shown())).toBe('Izmeni')

    await user.tab({ shift: true })
    expect(tip()).toBeNull()

    /* Pressed with the pointer it takes the focus as well, and that focus is not
       one a reader sees: with the pointer gone, nothing holds the box. */
    await user.click(button)
    expect(button).toHaveFocus()
    fireEvent.pointerOut(button, { pointerType: 'mouse', relatedTarget: document.body })
    expect(tip()).toBeNull()
  })

  it('opens on a button that says it cannot act, on the pointer and on the keyboard', () => {
    /* The owner's answer of 20.10.2026: a control that cannot act still shows
       its word on the pointer and on the keyboard. */
    render(<ActionButton symbol={SYMBOL.check} word="Odobri" aria-disabled="true" />)

    const button = screen.getByRole('button', { name: 'Odobri' })

    fireEvent.pointerOver(button, { pointerType: 'mouse' })
    expect(wordIn(shown())).toBe('Odobri')

    fireEvent.pointerOut(button, { pointerType: 'mouse', relatedTarget: document.body })
    expect(tip()).toBeNull()

    aFocusTheReaderSees(button)
    expect(wordIn(shown())).toBe('Odobri')
  })

  it('does not open for a finger', () => {
    render(<ActionButton symbol={SYMBOL.cross} word="Obriši" />)

    fireEvent.pointerOver(screen.getByRole('button', { name: 'Obriši' }), { pointerType: 'touch' })

    expect(tip()).toBeNull()
  })

  it('is put away by Escape, which goes on to everything else that waits for it', async () => {
    const user = userEvent.setup()
    const heardAfter = vi.fn()

    document.addEventListener('keydown', heardAfter)

    try {
      render(<ActionButton symbol={SYMBOL.cross} word="Obriši" />)

      const button = screen.getByRole('button', { name: 'Obriši' })
      const drawing = must(button.querySelector('svg'), 'the drawing')

      aFocusTheReaderSees(button)
      expect(tip()).not.toBeNull()

      await user.keyboard('{Escape}')

      expect(tip()).toBeNull()
      expect(button).toHaveFocus()
      /* Not stopped: the calendar, the menus and the list of towns wait for the
         same Escape further along (forms/FieldHint.tsx). */
      expect(heardAfter).toHaveBeenCalledWith(expect.objectContaining({ key: 'Escape' }))

      /* A pointer moving inside the button, over its drawing, is not a new
         arrival and does not bring back what Escape put away. */
      fireEvent.pointerOver(drawing, { pointerType: 'mouse', relatedTarget: button })
      expect(tip()).toBeNull()

      /* Leaving with nothing drawn, and coming back, does. */
      fireEvent.pointerOut(button, { pointerType: 'mouse', relatedTarget: document.body })
      fireEvent.pointerOver(button, { pointerType: 'mouse', relatedTarget: document.body })
      expect(tip()).not.toBeNull()

      /* Any other key leaves it. */
      await user.keyboard('a')
      expect(tip()).not.toBeNull()
    } finally {
      document.removeEventListener('keydown', heardAfter)
    }
  })

  it('is put away by a press anywhere but the button, the box itself included', () => {
    render(
      <>
        <p>Strana</p>
        <ActionButton symbol={SYMBOL.cross} word="Obriši" />
      </>,
    )

    const button = screen.getByRole('button', { name: 'Obriši' })

    fireEvent.pointerOver(button, { pointerType: 'mouse' })
    fireEvent.pointerDown(must(button.querySelector('svg'), 'the drawing'))
    expect(tip(), 'a press on the button is not a press elsewhere').not.toBeNull()

    fireEvent.pointerDown(screen.getByText('Strana'))
    expect(tip()).toBeNull()

    fireEvent.pointerOut(button, { pointerType: 'mouse', relatedTarget: document.body })
    fireEvent.pointerOver(button, { pointerType: 'mouse', relatedTarget: document.body })
    fireEvent.pointerDown(shown())
    expect(tip()).toBeNull()
  })

  /**
   * The box takes no pointer, so whether the pointer is over it is its rectangle's to say; jsdom lays
   * nothing out, so the rectangle is said here. Over the button, at 100 to 132 across and 200 to 232
   * down, the box stands from 80 to 152 across and 170 to 200 down.
   */
  function theBoxAt(rect: { left: number; top: number; right: number; bottom: number }) {
    const real = HTMLElement.prototype.getBoundingClientRect

    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('action-tip')
        ? { ...rect, width: rect.right - rect.left, height: rect.bottom - rect.top, x: rect.left, y: rect.top, toJSON: () => ({}) }
        : real.call(this)
    })
  }

  const OVER_THE_BOX = { clientX: 120, clientY: 180 }
  const ELSEWHERE = { clientX: 400, clientY: 500 }

  it('holds open while the pointer is over its words, where they cover bare page', () => {
    render(
      <>
        <p>Strana</p>
        <ActionButton symbol={SYMBOL.pencil} word="Izmeni" />
      </>,
    )
    theBoxAt({ left: 80, top: 170, right: 152, bottom: 200 })

    const edit = screen.getByRole('button', { name: 'Izmeni' })
    const page = screen.getByText('Strana')

    fireEvent.pointerOver(edit, { pointerType: 'mouse' })
    const box = shown()

    /* Off the button and onto the words, which stand over the page: the event names the page,
       since the box takes no pointer, and the point is inside the box. */
    fireEvent.pointerOut(edit, { pointerType: 'mouse', relatedTarget: page, ...OVER_THE_BOX })
    fireEvent.pointerMove(page, { pointerType: 'mouse', ...OVER_THE_BOX })
    expect(tip()).toBe(box)

    /* A finger moving somewhere else says nothing about where a pointer rests. */
    fireEvent.pointerMove(page, { pointerType: 'touch', ...ELSEWHERE })
    expect(tip()).toBe(box)

    /* And off the words, onto the page: it goes. */
    fireEvent.pointerMove(page, { pointerType: 'mouse', ...ELSEWHERE })
    expect(tip()).toBeNull()
  })

  it('lets go where its words stand over a control, which opens its own box', () => {
    /* The neighbour under the words is what the pointer is with: kept open there, the box stood
       over the button a press was meant for (review of PR 593). */
    render(
      <>
        <ActionButton symbol={SYMBOL.cross} word="Obriši" />
        <ActionButton symbol={SYMBOL.back} word="Storniraj" />
      </>,
    )
    theBoxAt({ left: 80, top: 170, right: 152, bottom: 200 })

    const drop = screen.getByRole('button', { name: 'Obriši' })
    const undo = screen.getByRole('button', { name: 'Storniraj' })

    fireEvent.pointerOver(drop, { pointerType: 'mouse' })
    fireEvent.pointerOut(drop, { pointerType: 'mouse', relatedTarget: undo, ...OVER_THE_BOX })
    fireEvent.pointerOver(undo, { pointerType: 'mouse', relatedTarget: drop, ...OVER_THE_BOX })

    expect([...document.querySelectorAll('.action-tip')].map((one) => wordIn(one))).toEqual(['Storniraj'])
  })

  it('is held only by its own box, not by the box of another button', () => {
    /* Two boxes can be open at once, one on the keyboard and one on the pointer. Asked about boxes
       in general, the pointer leaving the second button over the first one's box was still "here",
       and the second box stayed with nothing holding it. */
    render(
      <>
        <p>Strana</p>
        <ActionButton symbol={SYMBOL.pencil} word="Izmeni" />
        <ActionButton symbol={SYMBOL.cross} word="Obriši" />
      </>,
    )

    const real = HTMLElement.prototype.getBoundingClientRect

    /* The first box over the page where the pointer goes, the second one nowhere near it. */
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const word = this.querySelector('.action-tip__words')?.getAttribute('data-word')
      const at = word === 'Izmeni' ? 80 : word === 'Obriši' ? 1000 : undefined

      return at === undefined
        ? real.call(this)
        : { left: at, right: at + 72, top: 170, bottom: 200, width: 72, height: 30, x: at, y: 170, toJSON: () => ({}) }
    })

    aFocusTheReaderSees(screen.getByRole('button', { name: 'Izmeni' }))
    const drop = screen.getByRole('button', { name: 'Obriši' })

    fireEvent.pointerOver(drop, { pointerType: 'mouse' })
    expect(document.querySelectorAll('.action-tip')).toHaveLength(2)

    fireEvent.pointerOut(drop, { pointerType: 'mouse', relatedTarget: screen.getByText('Strana'), ...OVER_THE_BOX })

    expect([...document.querySelectorAll('.action-tip')].map((one) => wordIn(one))).toEqual(['Izmeni'])
  })

  it('lets go when the pointer leaves the window', () => {
    render(<ActionButton symbol={SYMBOL.pencil} word="Izmeni" />)

    const edit = screen.getByRole('button', { name: 'Izmeni' })

    fireEvent.pointerOver(edit, { pointerType: 'mouse' })
    fireEvent.pointerOut(edit, { pointerType: 'mouse', relatedTarget: null, ...ELSEWHERE })

    expect(tip()).toBeNull()
  })

  it('works the same on a link', () => {
    render(
      <MemoryRouter>
        <ActionLink symbol={SYMBOL.pencil} word="Izmeni" name="Izmeni: Tim 1" to="/sr/timovi/1" />
        <ActionLink symbol={SYMBOL.pencil} word="Izmeni" to="/sr/timovi/2" className="entity-open" />
      </MemoryRouter>,
    )

    const link = screen.getByRole('link', { name: 'Izmeni: Tim 1' })

    expect(link.getAttribute('href')).toBe('/sr/timovi/1')
    expect(link.textContent).toBe('Izmeni')
    expect(screen.getByRole('link', { name: 'Izmeni' }).className).toBe(
      'entity-open action',
    )

    fireEvent.pointerOver(link, { pointerType: 'mouse' })
    expect(wordIn(shown())).toBe('Izmeni')
  })
})

describe('where the box stands', () => {
  /** A window, a button and a box of the given sizes, as a browser would lay
   *  them out; jsdom lays out nothing. */
  function laidOut({
    room,
    button,
    box = { width: 60, height: 24 },
  }: {
    room: { across: number; down: number }
    button: { left: number; top: number }
    box?: { width: number; height: number }
  }) {
    const at = { ...button }

    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(room.across)
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(room.down)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const isBox = this.classList.contains('action-tip')
      const [left, top, width, height] = isBox
        ? [0, 0, box.width, box.height]
        : [at.left, at.top, 32, 32]

      return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }
    })

    render(<ActionButton symbol={SYMBOL.cross} word="Obriši" />)
    fireEvent.pointerOver(screen.getByRole('button', { name: 'Obriši' }), { pointerType: 'mouse' })

    return {
      at,
      where: () => ({ top: shown().style.top, left: shown().style.left }),
    }
  }

  it('stands over the button, centred on it, where there is room above', () => {
    const { where } = laidOut({ room: { across: 360, down: 640 }, button: { left: 100, top: 200 } })

    expect(where()).toEqual({ top: '176px', left: '86px' })
    /* Never wider than the window, and written before it is measured. */
    expect(shown().style.maxInlineSize).toBe('344px')
  })

  it('stands under it where there is not', () => {
    const { where } = laidOut({ room: { across: 360, down: 640 }, button: { left: 100, top: 20 } })

    expect(where()).toEqual({ top: '52px', left: '86px' })
  })

  it.each([
    { edge: 'the right', room: { across: 360, down: 640 }, button: { left: 340, top: 200 }, left: '292px', top: '176px' },
    { edge: 'the left', room: { across: 360, down: 640 }, button: { left: 0, top: 200 }, left: '8px', top: '176px' },
    /* A window too short for either side: held inside it all the same. */
    { edge: 'the bottom', room: { across: 360, down: 40 }, button: { left: 100, top: 20 }, left: '86px', top: '8px' },
  ])('is held eight pixels inside the window at $edge edge', ({ room, button, left, top }) => {
    const { where } = laidOut({ room, button })

    expect(where()).toEqual({ top, left })
  })

  it('follows the button when the page scrolls or the window changes', () => {
    const { at, where } = laidOut({ room: { across: 360, down: 640 }, button: { left: 100, top: 200 } })

    at.top = 300
    fireEvent.scroll(document)
    expect(where().top).toBe('276px')

    at.left = 200
    fireEvent(window, new Event('resize'))
    expect(where().left).toBe('186px')
  })
})
