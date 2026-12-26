import { useState } from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { must } from '../test/at'
import { setupUser } from '../test/user'
import { Prompt } from './Prompt'

/**
 * THE SHEET'S OWN CONTRACT, ASKED WITHOUT THE SCREEN THAT DRAWS IT.
 *
 * <p>`pages/admin/rosterBook.test.tsx` measures what the screen „Takmičari” does with this
 * sheet, and it measures it through the window of a payment, which also refuses a second press while
 * its request is out (`outstanding`). So a guard deleted from HERE would be caught by the row's
 * and the case would stay green. What follows asks the sheet alone, with handlers that count
 * their own calls, so each of its guards is the only thing standing between a press and its
 * handler.
 *
 * <p><b>There are two states and they are the whole of it</b>: nothing is out with the server
 * and every button and Escape answer, or `working` carries the sentence that says a request is
 * out and none of them does (owner, 02.10.2026: „Ne", „Odustani" and Escape are onemoguceni
 * while the request travels; PDL, „Odluke iz ciscenja nalaza").
 */
describe('the question sheet', () => {
  /** A sheet with two ways of saying yes and one way out, and a handler behind each. */
  function aSheet(working?: string) {
    const answers = { yes: vi.fn(), balance: vi.fn(), no: vi.fn() }

    render(
      <Prompt
        title="Prihvatam umanjen ukupan iznos?"
        choices={[
          { label: 'Da', onChoose: answers.yes },
          { label: 'Odobri iz balansa', onChoose: answers.balance },
        ]}
        decline="Ne"
        onDecline={answers.no}
        working={working}
      >
        <p>Sta se pita.</p>
      </Prompt>,
    )

    return answers
  }

  it('keeps the focus on a button that is named otherwise while the sheet stands, where it says that it is the same one', () => {
    const asked = (label: string, id?: string) => (
      <Prompt title="Objavi?" choices={[{ id, label, onChoose: () => undefined }]} decline="Ne" onDecline={() => undefined}>
        <p>Sta se pita.</p>
      </Prompt>
    )
    const { rerender } = render(asked('Objavi', 'press'))

    act(() => screen.getByRole('button', { name: 'Objavi' }).focus())
    rerender(asked('Proveri', 'press'))
    expect(screen.getByRole('button', { name: 'Proveri' })).toHaveFocus()

    /* Another answer takes no focus over: without a word that it is the same one it is not. */
    rerender(asked('Obriši'))
    expect(screen.getByRole('button', { name: 'Obriši' })).not.toHaveFocus()
  })

  describe('with nothing out with the server', () => {
    it('answers each way of saying yes with its own handler and nothing else', async () => {
      const user = setupUser()
      const answers = aSheet()

      await user.click(screen.getByRole('button', { name: 'Odobri iz balansa' }))

      expect(answers.balance).toHaveBeenCalledTimes(1)
      expect(answers.yes).not.toHaveBeenCalled()
      expect(answers.no).not.toHaveBeenCalled()

      await user.click(screen.getByRole('button', { name: 'Da' }))

      expect(answers.yes).toHaveBeenCalledTimes(1)
      expect(answers.no).not.toHaveBeenCalled()
    })

    it('declines on the button that declines, and on Escape', async () => {
      const user = setupUser()
      const answers = aSheet()

      await user.click(screen.getByRole('button', { name: 'Ne' }))

      expect(answers.no).toHaveBeenCalledTimes(1)

      /* Escape is pressed with the focus inside the sheet, which is where the sheet put it. */
      await user.keyboard('{Escape}')

      expect(answers.no).toHaveBeenCalledTimes(2)
      expect(answers.yes).not.toHaveBeenCalled()
      expect(answers.balance).not.toHaveBeenCalled()
    })

    it('tells nobody that it is sending, and leaves every button live', () => {
      aSheet()

      /* A region that is always on the sheet, empty until there is something to say: one added
         together with its words is one a screen reader often misses (WCAG 2.2 AA, 4.1.3). */
      expect(screen.getByRole('status')).toBeEmptyDOMElement()

      for (const name of ['Da', 'Odobri iz balansa', 'Ne']) {
        expect(screen.getByRole('button', { name })).not.toHaveAttribute('aria-disabled')
      }
    })
  })

  describe('with a request out', () => {
    it('answers none of the ways of saying yes', async () => {
      const user = setupUser()
      const answers = aSheet('Šalje se')

      await user.click(screen.getByRole('button', { name: 'Da' }))
      await user.click(screen.getByRole('button', { name: 'Odobri iz balansa' }))

      expect(answers.yes).not.toHaveBeenCalled()
      expect(answers.balance).not.toHaveBeenCalled()
    })

    it('does not decline on the button that declines', async () => {
      const user = setupUser()
      const answers = aSheet('Šalje se')

      await user.click(screen.getByRole('button', { name: 'Ne' }))

      expect(answers.no).not.toHaveBeenCalled()
    })

    it('does not decline on Escape, and does not let the press through to the document', async () => {
      const bubbled: string[] = []
      const onBubble = (pressed: KeyboardEvent) => bubbled.push(pressed.key)

      document.addEventListener('keydown', onBubble)

      try {
        const user = setupUser()
        const answers = aSheet('Šalje se')

        /* The focus is put on a button of the sheet the way a press on one would have, so the
           Escape goes through the sheet's own handler and not past it. */
        await user.click(screen.getByRole('button', { name: 'Da' }))
        await user.keyboard('{Escape}')

        expect(answers.no).not.toHaveBeenCalled()
        expect(bubbled).toEqual([])
      } finally {
        document.removeEventListener('keydown', onBubble)
      }
    })

    it('says so in words, and tells every button off without taking one out of the tab order', () => {
      aSheet('Šalje se')

      expect(screen.getByRole('status')).toHaveTextContent('Šalje se')

      for (const name of ['Da', 'Odobri iz balansa', 'Ne']) {
        const button = screen.getByRole('button', { name })

        /* `aria-disabled` and never `disabled`: the button that was just pressed has the focus,
           and a native `disabled` would drop it to the top of the document. */
        expect(button).toHaveAttribute('aria-disabled', 'true')
        expect(button).not.toBeDisabled()
      }
    })

    it('keeps the focus on the button that was pressed', async () => {
      const user = setupUser()

      aSheet('Šalje se')

      const yes = screen.getByRole('button', { name: 'Da' })

      await user.click(yes)

      expect(yes).toHaveFocus()
    })
  })

  /**
   * THE SECOND CLICK OF A DOUBLE PRESS IS NOT AN ANSWER (22.10.2026). Measured in Chrome at 360px: the
   * sheet opens under the thumb that opened it, and the second click of a double press on an action of a
   * row landed on „Ne"; further left it would land on the first way of saying yes. A browser marks that
   * click with `detail` 2, the keyboard with 0, and a single press with 1.
   */
  describe('with a press repeated', () => {
    it('answers no button on the second click of a double press', () => {
      const answers = aSheet()

      for (const name of ['Da', 'Odobri iz balansa', 'Ne']) {
        fireEvent.click(screen.getByRole('button', { name }), { detail: 2 })
      }

      expect(answers.yes).not.toHaveBeenCalled()
      expect(answers.balance).not.toHaveBeenCalled()
      expect(answers.no).not.toHaveBeenCalled()
    })

    it('still answers a single press and the keyboard, on every button', () => {
      const answers = aSheet()

      /* `detail` 1 is a press of a pointer, 0 is Enter or the space bar on a focused button. */
      fireEvent.click(screen.getByRole('button', { name: 'Da' }), { detail: 1 })
      fireEvent.click(screen.getByRole('button', { name: 'Odobri iz balansa' }), { detail: 0 })
      fireEvent.click(screen.getByRole('button', { name: 'Ne' }), { detail: 1 })
      fireEvent.click(screen.getByRole('button', { name: 'Ne' }), { detail: 0 })

      expect(answers.yes).toHaveBeenCalledTimes(1)
      expect(answers.balance).toHaveBeenCalledTimes(1)
      expect(answers.no).toHaveBeenCalledTimes(2)
    })
  })

  /**
   * A SECOND PRESS FROM WHERE THE SHEET WAS OPENED, MADE AT ONCE, IS NOT AN ANSWER (owner, 30.11.2026, PDL
   * „Ekrani Moderatori i Članovi (PR 860 i 861)", item 4: „drugi pritisak koji stigne odmah posle otvaranja,
   * sa mesta dugmeta koje je prozor otvorilo, ne sme da aktivira dugme prozora"). Measured in Chrome at 360px
   * and 200% text: two separate presses, each of `detail` 1, put the second on „Odustani", which stood over
   * the cross that opened the sheet.
   *
   * <p>jsdom draws no boxes, so each case here gives the boxes it is about, and the clock of the page is
   * given as well: the opening and the second press are two readings of it, and a case that read them as one
   * would measure nothing. The cross stands at 100-144 across and 200-244 down; grown by a finger's slop
   * (16px) that is 84-160 and 184-260, and the half second is counted from the moment the sheet opened.
   */
  describe('with a second press from where it was opened', () => {
    const CROSS = new DOMRect(100, 200, 44, 44)
    const ELSEWHERE = new DOMRect(300, 600, 80, 44)
    /* The middle of the cross, where a thumb that pressed it presses again. */
    const ON_IT = { clientX: 122, clientY: 222 }

    let now = 0
    const boxes = new Map<Element, DOMRect>()

    beforeEach(() => {
      now = 0
      boxes.clear()
      vi.spyOn(performance, 'now').mockImplementation(() => now)
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        return boxes.get(this) ?? new DOMRect(0, 0, 0, 0)
      })
    })

    afterEach(() => {
      vi.restoreAllMocks()
    })

    /** A screen with the cross that opens the sheet, a symbol inside it, a button elsewhere and a line of words. */
    function aScreen({ wrapped = false }: { wrapped?: boolean } = {}) {
      const answers = { yes: vi.fn(), no: vi.fn() }

      function Screen() {
        const [asking, setAsking] = useState(false)

        return (
          <div tabIndex={wrapped ? -1 : undefined}>
            <p>Spisak članova.</p>
            <button type="button" onClick={() => setAsking(true)}>
              <span aria-hidden="true">x</span> Obriši: Ana Ilić
            </button>
            <button type="button">Drugo dugme</button>
            {asking && (
              <Prompt title="Obriši člana?" choices={[{ label: 'Obriši', onChoose: answers.yes }]} decline="Odustani" onDecline={answers.no}>
                <p>Ana Ilić</p>
              </Prompt>
            )}
          </div>
        )
      }

      render(<Screen />)

      const cross = screen.getByRole('button', { name: 'Obriši: Ana Ilić' })

      boxes.set(cross, CROSS)
      boxes.set(screen.getByRole('button', { name: 'Drugo dugme' }), ELSEWHERE)

      return { answers, cross, symbol: cross.querySelector('span') ?? cross }
    }

    /** The press that opens the sheet: the pointer lands on `on` at `pressedAt`, the click opens it at `openedAt`. */
    function open(
      cross: HTMLElement,
      { on = cross, pressedAt = 1000, openedAt = pressedAt }: { on?: Element; pressedAt?: number; openedAt?: number } = {},
    ) {
      now = pressedAt
      fireEvent.pointerDown(on)
      now = openedAt
      fireEvent.click(cross)

      return screen.getByRole('dialog', { name: 'Obriši člana?' })
    }

    /* A press on a button of the sheet as the browser makes it: the pointer lands on the button, then the click.
       The landing is a press of its own, which the sheet must not take for the one that opened it. */
    const press = (sheet: HTMLElement, name: string, at: { clientX: number; clientY: number }) => {
      const button = within(sheet).getByRole('button', { name })

      fireEvent.pointerDown(button, at)
      fireEvent.click(button, { detail: 1, ...at })
    }

    it('answers no control of its body pressed at once from where it was opened, nor a double press, and leaves a box its clicks (21.12.2026)', () => {
      const inTheBody = vi.fn()
      const ticked = vi.fn()

      function Screen() {
        const [asking, setAsking] = useState(false)

        return (
          <div>
            <button type="button" onClick={() => setAsking(true)}>
              Odobri prijavu: Ana Ilić
            </button>
            {asking && (
              <Prompt title="Prijava rezultata" choices={[]} decline="Zatvori" onDecline={() => undefined}>
                <button type="button" onClick={inTheBody}>
                  Odobri (O)
                </button>
                <label>
                  <input type="checkbox" onChange={ticked} /> Kućica
                </label>
              </Prompt>
            )}
          </div>
        )
      }

      render(<Screen />)

      const opener = screen.getByRole('button', { name: 'Odobri prijavu: Ana Ilić' })

      boxes.set(opener, CROSS)
      now = 1000
      fireEvent.pointerDown(opener)
      fireEvent.click(opener)

      const sheet = screen.getByRole('dialog', { name: 'Prijava rezultata' })
      const decide = within(sheet).getByRole('button', { name: 'Odobri (O)' })

      now = 1200
      fireEvent.click(decide, { detail: 1, ...ON_IT })
      fireEvent.click(decide, { detail: 2, clientX: 330, clientY: 620 })
      expect(inTheBody).not.toHaveBeenCalled()

      /* At once but elsewhere, and from the keyboard: somebody answering. */
      fireEvent.click(decide, { detail: 1, clientX: 330, clientY: 620 })
      fireEvent.click(decide, { detail: 0 })
      expect(inTheBody).toHaveBeenCalledTimes(2)

      /* A box keeps every click a hand gives it, the second of a double press included. */
      const box = within(sheet).getByRole('checkbox', { name: 'Kućica' })

      fireEvent.click(box, { detail: 1, ...ON_IT })
      fireEvent.click(box, { detail: 2, ...ON_IT })
      expect(ticked).toHaveBeenCalledTimes(2)
    })

    it('answers neither button when the press lands on the cross at once', () => {
      const { answers, cross } = aScreen()
      const sheet = open(cross)

      now = 1499
      press(sheet, 'Obriši', ON_IT)
      press(sheet, 'Odustani', ON_IT)

      expect(answers.yes).not.toHaveBeenCalled()
      expect(answers.no).not.toHaveBeenCalled()
    })

    it('answers the same press once half a second has gone since the sheet opened', () => {
      const { answers, cross } = aScreen()
      const sheet = open(cross)

      now = 1500
      press(sheet, 'Obriši', ON_IT)

      expect(answers.yes).toHaveBeenCalledTimes(1)
    })

    it('counts the half second from the sheet opening and not from the press that asked for it', () => {
      const { answers, cross } = aScreen()
      /* Pressed at 0 and opened at 400, as a sheet that opens on a server's answer does. */
      const sheet = open(cross, { pressedAt: 0, openedAt: 400 })

      now = 800
      press(sheet, 'Obriši', ON_IT)

      expect(answers.yes).not.toHaveBeenCalled()

      now = 900
      press(sheet, 'Obriši', ON_IT)

      expect(answers.yes).toHaveBeenCalledTimes(1)
    })

    it('ends the place a finger’s slop past each edge of the cross, at once', () => {
      const { answers, cross } = aScreen()
      const sheet = open(cross)

      now = 1001

      for (const at of [
        { clientX: 84, clientY: 222 },
        { clientX: 160, clientY: 222 },
        { clientX: 122, clientY: 184 },
        { clientX: 122, clientY: 260 },
      ]) {
        press(sheet, 'Obriši', at)
      }

      expect(answers.yes).not.toHaveBeenCalled()

      for (const at of [
        { clientX: 83.5, clientY: 222 },
        { clientX: 160.5, clientY: 222 },
        { clientX: 122, clientY: 183.5 },
        { clientX: 122, clientY: 260.5 },
      ]) {
        press(sheet, 'Obriši', at)
      }

      expect(answers.yes).toHaveBeenCalledTimes(4)
    })

    it('takes the place from what the pointer pressed, and not from what had the focus', () => {
      const { answers, cross } = aScreen()

      /* Safari gives a pressed button no focus: the focus stays on another button while the cross is pressed. */
      screen.getByRole('button', { name: 'Drugo dugme' }).focus()

      const sheet = open(cross)

      now = 1001
      press(sheet, 'Obriši', ON_IT)

      expect(answers.yes).not.toHaveBeenCalled()

      press(sheet, 'Obriši', { clientX: 340, clientY: 622 })

      expect(answers.yes).toHaveBeenCalledTimes(1)
    })

    it('takes the box of the button pressed, and not of the symbol inside it the finger landed on', () => {
      const { answers, cross, symbol } = aScreen()

      boxes.set(symbol, new DOMRect(110, 210, 10, 10))

      const sheet = open(cross, { on: symbol })

      now = 1001
      /* Inside the cross and 20px past the symbol, more than a slop from it. */
      press(sheet, 'Obriši', { clientX: 140, clientY: 240 })

      expect(answers.yes).not.toHaveBeenCalled()
    })

    it('takes the box of the words pressed where the press landed on no control', () => {
      const { answers, cross } = aScreen()
      const words = screen.getByText('Spisak članova.')

      boxes.set(words, new DOMRect(10, 20, 200, 24))
      now = 1000
      fireEvent.pointerDown(words)
      /* Opened from the keyboard, which leaves no box of its own. */
      fireEvent.click(cross)

      now = 1001
      press(screen.getByRole('dialog'), 'Obriši', { clientX: 50, clientY: 30 })

      expect(answers.yes).not.toHaveBeenCalled()
    })

    it('takes the box of the words and not of a wrapper that only a script focuses, as the main of the shell is', () => {
      const { answers, cross } = aScreen({ wrapped: true })
      const words = screen.getByText('Spisak članova.')

      /* The wrapper covers the whole page, the cross and the place where the sheet puts its buttons included. */
      boxes.set(words.parentElement ?? words, new DOMRect(0, 0, 1280, 900))
      boxes.set(words, new DOMRect(10, 20, 200, 24))
      now = 1000
      fireEvent.pointerDown(words)
      /* Opened from the keyboard, which leaves no box of its own. */
      fireEvent.click(cross)

      /* At once, with the mouse, on a button far from the words: nothing of the second press from where the sheet
         was opened, which was nowhere. */
      now = 1001
      press(screen.getByRole('dialog'), 'Obriši', { clientX: 340, clientY: 622 })

      expect(answers.yes).toHaveBeenCalledTimes(1)

      /* And the words still are the place a second press is refused from. */
      press(screen.getByRole('dialog'), 'Obriši', { clientX: 50, clientY: 30 })

      expect(answers.yes).toHaveBeenCalledTimes(1)
    })

    it('knows no place where the last press named no element or landed on one that draws no box', () => {
      const { answers, cross } = aScreen()

      now = 1000
      fireEvent.pointerDown(document)
      fireEvent.click(cross)
      now = 1001
      press(screen.getByRole('dialog'), 'Obriši', ON_IT)

      expect(answers.yes).toHaveBeenCalledTimes(1)

      /* And a box of no size, which is every box jsdom draws: the point 0,0 would otherwise be inside it. */
      boxes.delete(cross)
      fireEvent.click(screen.getByRole('button', { name: 'Odustani' }), { detail: 1 })
      cleanup()

      const again = aScreen()

      boxes.delete(again.cross)
      open(again.cross)
      now = 1001
      press(screen.getByRole('dialog'), 'Obriši', { clientX: 0, clientY: 0 })

      expect(again.answers.yes).toHaveBeenCalledTimes(1)
    })

    it('sees the press that opened it even where a handler of the page stopped that press', () => {
      const { answers, cross } = aScreen()

      /* A handler under the cross that stops the press before it reaches the document, as a screen that keeps a
         press to itself does. */
      cross.parentElement?.addEventListener('pointerdown', (pressed) => pressed.stopPropagation())

      const sheet = open(cross)

      now = 1001
      press(sheet, 'Obriši', ON_IT)

      expect(answers.yes).not.toHaveBeenCalled()
    })

    it('still answers the keyboard at once, whose click carries no point of its own', () => {
      const { answers, cross } = aScreen()
      const sheet = open(cross)

      now = 1001
      fireEvent.click(within(sheet).getByRole('button', { name: 'Obriši' }), { detail: 0, ...ON_IT })

      expect(answers.yes).toHaveBeenCalledTimes(1)
    })

    it('answers nothing to an Enter held on the cross that opened it, and a fresh Enter on a button at once', async () => {
      const user = setupUser()
      const { answers, cross } = aScreen()

      cross.focus()
      /* Four presses of Enter without a release: the first opens the sheet, which puts the focus on its
         question, and the other three land there. */
      await user.keyboard('{Enter>4}')

      const sheet = screen.getByRole('dialog', { name: 'Obriši člana?' })

      expect(screen.getByRole('heading', { name: 'Obriši člana?' })).toHaveFocus()
      expect(answers.yes).not.toHaveBeenCalled()
      expect(answers.no).not.toHaveBeenCalled()

      await user.keyboard('{/Enter}')
      within(sheet).getByRole('button', { name: 'Obriši' }).focus()
      await user.keyboard('{Enter}')

      expect(answers.yes).toHaveBeenCalledTimes(1)
    })

    /* user-event marks no keydown as a repeat, so the repeat is dispatched as the browser sends it, and what
       is asked is whether its default, the press of the button, was prevented. */
    it('refuses a repeat of Enter on a button only, and leaves the space bar and a field their keys', () => {
      const { cross } = aScreen()
      const sheet = open(cross)
      const yes = within(sheet).getByRole('button', { name: 'Obriši' })

      /* `false` is what dispatching answers when the default was prevented. */
      expect(fireEvent.keyDown(yes, { key: 'Enter', repeat: true })).toBe(false)
      expect(fireEvent.keyDown(yes, { key: 'Enter', repeat: false })).toBe(true)
      expect(fireEvent.keyDown(yes, { key: ' ', repeat: true })).toBe(true)
      expect(fireEvent.keyDown(within(sheet).getByText('Ana Ilić'), { key: 'Enter', repeat: true })).toBe(true)
    })
  })

  /**
   * A SHEET THAT ASKS FOR A NUMBER AS WELL (22.10.2026): the field is a stop of the ring Tab walks, in
   * both directions, and the focus cannot leave the sheet from it.
   */
  describe('with a field in it', () => {
    function aSheetWithAField() {
      render(
        <>
          <button type="button">Iza lista</button>
          <Prompt title="Upiši uplatu" choices={[{ label: 'Upiši', onChoose: vi.fn() }]} decline="Odustani" onDecline={vi.fn()}>
            <label>
              Uplaćeno (RSD)
              <input type="text" />
            </label>
          </Prompt>
        </>,
      )

      return {
        field: screen.getByRole('textbox', { name: 'Uplaćeno (RSD)' }),
        record: screen.getByRole('button', { name: 'Upiši' }),
        keep: screen.getByRole('button', { name: 'Odustani' }),
      }
    }

    it('walks from the last button back to the field, and never out to the page', async () => {
      const user = setupUser()
      const { field, record, keep } = aSheetWithAField()

      /* The sheet opens on its question; the field is the first stop after it. */
      await user.tab()
      expect(field).toHaveFocus()

      await user.tab()
      expect(record).toHaveFocus()

      await user.tab()
      expect(keep).toHaveFocus()

      await user.tab()
      expect(field).toHaveFocus()
    })

    it('walks backwards from the field to the last button, and never out to the page', async () => {
      const user = setupUser()
      const { field, keep } = aSheetWithAField()

      await user.tab()
      expect(field).toHaveFocus()

      await user.tab({ shift: true })
      expect(keep).toHaveFocus()

      await user.tab({ shift: true })
      await user.tab({ shift: true })
      expect(field).toHaveFocus()
    })
  })

  /**
   * THE RING HOLDS EVERY KIND OF FIELD (23.12.2026). It was made of `input` and `button`, so a list or a box of
   * several lines that stood first in a window was passed by Tab off the last button, and Shift+Tab off it left
   * the sheet. The windows of the portal that begin with one: the table of a text (`TableDialog.tsx`).
   */
  it.each([
    ['a list', <select key="field" aria-label="Polje"><option>Prvo</option></select>],
    ['a box of several lines', <textarea key="field" aria-label="Polje" />],
    ['a field of one line', <input key="field" aria-label="Polje" />],
  ])('walks round from %s that stands first, both ways, and stops at one in the middle', async (_, field) => {
    const user = setupUser()

    render(
      <>
        <button type="button">Pre lista</button>
        <Prompt title="Upiši" choices={[{ label: 'Upiši', onChoose: vi.fn() }]} decline="Odustani" onDecline={vi.fn()}>
          {field}
          <button type="button">Dugme</button>
          <textarea aria-label="Srednje" />
        </Prompt>
        <button type="button">Iza lista</button>
      </>,
    )

    const first = screen.getByLabelText('Polje')

    await user.tab()
    expect(first).toHaveFocus()

    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Odustani' })).toHaveFocus()

    await user.tab()
    expect(first).toHaveFocus()

    await user.tab()
    await user.tab()
    expect(screen.getByLabelText('Srednje')).toHaveFocus()

    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Dugme' })).toHaveFocus()
  })

  /**
   * A PRESS ON THE BACKDROP KEEPS THE FOCUS IN THE SHEET (22.10.2026): measured in Chrome, the second click
   * of a double press lands there, and the body took the focus, so Escape and Tab no longer reached the
   * sheet. A press inside the sheet is the reader's own and is left alone.
   */
  it('keeps the focus in the sheet when the backdrop is pressed, and answers Escape after it', async () => {
    const user = setupUser()
    /* Drawn inside an element that takes the focus, as the portal's `main` does (`tabindex`): what stands
       around the sheet is not a press on the sheet. */
    const around = document.createElement('div')

    around.tabIndex = -1
    document.body.append(around)

    const answers = { yes: vi.fn(), balance: vi.fn(), no: vi.fn() }

    render(
      <Prompt
        title="Prihvatam umanjen ukupan iznos?"
        choices={[
          { label: 'Da', onChoose: answers.yes },
          { label: 'Odobri iz balansa', onChoose: answers.balance },
        ]}
        decline="Ne"
        onDecline={answers.no}
      >
        <p>Sta se pita.</p>
      </Prompt>,
      { container: around },
    )
    const sheet = screen.getByRole('dialog')
    const backdrop = sheet.parentElement

    if (backdrop === null) {
      throw new Error('the sheet stands on no backdrop')
    }

    /* `false` is what dispatching answers when the default was prevented: on the backdrop and on the
       words of the sheet, and never on what takes the focus itself, a button or the question. */
    expect(fireEvent.mouseDown(backdrop)).toBe(false)
    expect(fireEvent.mouseDown(screen.getByText('Sta se pita.'))).toBe(false)
    expect(fireEvent.mouseDown(screen.getByRole('button', { name: 'Da' }))).toBe(true)
    expect(fireEvent.mouseDown(screen.getByRole('heading', { name: 'Prihvatam umanjen ukupan iznos?' }))).toBe(true)

    await user.click(backdrop)

    expect(sheet).toContainElement(document.activeElement instanceof HTMLElement ? document.activeElement : null)

    await user.keyboard('{Escape}')

    expect(answers.no).toHaveBeenCalledTimes(1)

    around.remove()
  })

  /**
   * EACH SHEET IS NAMED BY ITS OWN QUESTION (22.10.2026), and two may stand at once: a question about
   * the amount drawn over the sheet that asked for it. An id written out by hand is found where it
   * stands first, so the second sheet would carry the first one's name.
   */
  it('is described by its body, so that a reader hears what is asked about and not only the question', () => {
    /* The focus lands on the heading and skips the body, so without the description a reader of a sheet that deletes
       hears „Obriši događaj?" and „Obriši" and never which event or what goes with it (PR 645, review; PDL, 25.10.2026). */
    aSheet()

    expect(screen.getByRole('dialog')).toHaveAccessibleDescription('Sta se pita.')
  })

  it('names each of two sheets standing at once by its own question', () => {
    render(
      <>
        <Prompt title="Upiši uplatu" choices={[]} decline="Odustani" onDecline={vi.fn()}>
          <p>Prvi list.</p>
        </Prompt>
        <Prompt title="Prihvatam umanjen ukupan iznos?" choices={[]} decline="Ne" onDecline={vi.fn()}>
          <p>Drugi list.</p>
        </Prompt>
      </>,
    )

    expect(screen.getByRole('dialog', { name: 'Upiši uplatu' })).toHaveTextContent('Prvi list.')
    expect(screen.getByRole('dialog', { name: 'Prihvatam umanjen ukupan iznos?' })).toHaveTextContent('Drugi list.')
  })
})

/* A WINDOW THAT SHOWS SOMETHING AND ASKS NOTHING (26.12.2026, the running passport): the way out is the cross in its corner. */
describe('a window with its way out in the corner', () => {
  const Shown = ({ onDecline, working }: { onDecline: () => void; working?: string }) => (
    <Prompt title="Pasoš" choices={[]} decline="Zatvori" onDecline={onDecline} working={working} inTheCorner>
      <button type="button">Sačuvaj</button>
    </Prompt>
  )

  it('draws it once, straight after the title, and leads the focus round through it', async () => {
    const user = setupUser()
    const closed = vi.fn()

    render(<Shown onDecline={closed} />)

    const [cross, save, ...more] = screen.getAllByRole('button')

    expect(more).toEqual([])
    expect(cross).toHaveAccessibleName('Zatvori')
    expect(save).toHaveAccessibleName('Sačuvaj')
    expect(screen.getByRole('heading', { name: 'Pasoš' })).toHaveFocus()

    await user.tab()
    expect(cross).toHaveFocus()
    await user.tab()
    await user.tab()
    expect(cross).toHaveFocus()
    await user.tab({ shift: true })
    expect(save).toHaveFocus()
    expect(closed).not.toHaveBeenCalled()

    await user.click(must(cross, 'the cross'))
    expect(closed).toHaveBeenCalledTimes(1)
  })

  it('does not answer the second click of a double press, nor any while a request is out', () => {
    const closed = vi.fn()
    const { rerender } = render(<Shown onDecline={closed} />)

    fireEvent.click(screen.getByRole('button', { name: 'Zatvori' }), { detail: 2 })
    rerender(<Shown onDecline={closed} working="Šalje se..." />)
    fireEvent.click(screen.getByRole('button', { name: 'Zatvori' }))
    expect(closed).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Zatvori' })).toHaveAttribute('aria-disabled', 'true')
  })
})
