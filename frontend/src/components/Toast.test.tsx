import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ruleFor, ruleInMedia } from '../test/stylesheet'
import { Toast } from './Toast'
import { TOAST_MILLISECONDS, useToast } from './useToast'

/** A screen with two buttons that say something, so the bubble is asked about as a reader meets it. */
function Harness({ first, second }: { first: ReactNode; second: ReactNode }) {
  const [said, say] = useToast()

  return (
    <>
      <button type="button" onClick={() => say(first)}>
        Reci prvo
      </button>
      <button type="button" onClick={() => say(second)}>
        Reci drugo
      </button>
      <button type="button" onClick={() => say(null)}>
        Skloni
      </button>
      <Toast said={said} />
    </>
  )
}

function press(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}

function wait(milliseconds: number) {
  act(() => {
    vi.advanceTimersByTime(milliseconds)
  })
}

describe('the bubble that says how an action went', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('is a status in the document before anything is said, and holds no words', () => {
    render(<Harness first="Sačuvano." second="Odbijeno." />)

    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('shows what was said inside the status and takes it away after four seconds', () => {
    render(<Harness first="Sačuvano." second="Odbijeno." />)

    press('Reci prvo')
    expect(screen.getByRole('status')).toHaveTextContent('Sačuvano.')

    wait(TOAST_MILLISECONDS - 1)
    expect(screen.getByText('Sačuvano.')).toBeInTheDocument()

    wait(1)
    expect(screen.queryByText('Sačuvano.')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('shows a thing said after an earlier one has gone, and counts its own four seconds', () => {
    render(<Harness first="Prvo." second="Drugo." />)
    press('Reci prvo')
    wait(TOAST_MILLISECONDS)
    expect(screen.queryByText('Prvo.')).toBeNull()

    press('Reci drugo')
    expect(screen.getByText('Drugo.')).toBeInTheDocument()
    wait(TOAST_MILLISECONDS - 1)
    expect(screen.getByText('Drugo.')).toBeInTheDocument()
    wait(1)
    expect(screen.queryByText('Drugo.')).toBeNull()
  })

  it('does not move the focus to itself', () => {
    render(<Harness first="Sačuvano." second="Odbijeno." />)

    const button = screen.getByRole('button', { name: 'Reci prvo' })
    button.focus()
    fireEvent.click(button)

    expect(button).toHaveFocus()
  })

  it('replaces the old words with the new and counts the four seconds again', () => {
    render(<Harness first="Sačuvano." second="Odbijeno." />)

    press('Reci prvo')
    wait(3000)
    press('Reci drugo')

    expect(screen.queryByText('Sačuvano.')).not.toBeInTheDocument()

    wait(3999)
    expect(screen.getByText('Odbijeno.')).toBeInTheDocument()

    wait(1)
    expect(screen.queryByText('Odbijeno.')).not.toBeInTheDocument()
  })

  it('counts again when the same words are said twice', () => {
    render(<Harness first="Isto." second="Isto." />)

    press('Reci prvo')
    wait(3000)
    press('Reci drugo')
    wait(3999)

    expect(screen.getByText('Isto.')).toBeInTheDocument()
  })

  it('does not stop counting for the pointer: it goes through the bubble and the four seconds run out under it (owner, 20.12.2026)', () => {
    render(<Harness first="Sačuvano." second="Odbijeno." />)

    press('Reci prvo')
    wait(3000)
    fireEvent.pointerEnter(screen.getByText('Sačuvano.'))
    wait(999)
    expect(screen.getByText('Sačuvano.')).toBeInTheDocument()

    wait(1)
    expect(screen.queryByText('Sačuvano.')).not.toBeInTheDocument()
  })

  it('goes on with what was left after the focus leaves', () => {
    render(<Harness first={<a href="/negde">Pogledaj</a>} second="Odbijeno." />)

    press('Reci prvo')
    wait(3000)
    const link = screen.getByRole('link', { name: 'Pogledaj' })
    fireEvent.focusIn(link)
    wait(60_000)
    fireEvent.focusOut(link)
    wait(999)
    expect(screen.getByRole('link', { name: 'Pogledaj' })).toBeInTheDocument()

    wait(1)
    expect(screen.queryByRole('link', { name: 'Pogledaj' })).not.toBeInTheDocument()
  })

  it('does not count while the focus is on something in it', () => {
    render(<Harness first={<a href="/negde">Pogledaj</a>} second="Odbijeno." />)

    press('Reci prvo')
    const link = screen.getByRole('link', { name: 'Pogledaj' })
    fireEvent.focusIn(link)
    wait(60_000)
    expect(link).toBeInTheDocument()

    fireEvent.focusOut(link)
    wait(TOAST_MILLISECONDS)
    expect(screen.queryByRole('link', { name: 'Pogledaj' })).not.toBeInTheDocument()
  })

  it('takes the words away at once when nothing is said', () => {
    render(<Harness first="Sačuvano." second="Odbijeno." />)

    press('Reci prvo')
    press('Skloni')

    expect(screen.queryByText('Sačuvano.')).not.toBeInTheDocument()
    /* Not only the words: the box itself goes, or an empty bubble stands over the page (review of PR 935, S1). */
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('runs no clock while there is nothing to count down: before anything is said, after it has gone and after it was taken away', () => {
    render(<Harness first="Sačuvano." second="Odbijeno." />)
    expect(vi.getTimerCount()).toBe(0)

    press('Reci prvo')
    expect(vi.getTimerCount()).toBe(1)
    wait(TOAST_MILLISECONDS)
    expect(vi.getTimerCount()).toBe(0)

    press('Reci drugo')
    press('Skloni')
    expect(vi.getTimerCount()).toBe(0)
  })
})

/**
 * WHAT JSDOM CANNOT DRAW IS HELD AS TEXT, AND WHAT CHROME DREW IS IN THE REPORT OF THE PR (measured on 360, 768
 * and 1280): the bubble stands over the content and takes no room, so the table under it does not move.
 */
describe('the stylesheet of the bubble', () => {
  const CSS = readFileSync(join(process.cwd(), 'src', 'components', 'Toast.css'), 'utf-8')

  it('takes no room in the page: fixed, and the pointer goes through it to the control under it', () => {
    const region = ruleFor(CSS, '.toast', 'Toast.css')

    expect(region.getPropertyValue('position')).toBe('fixed')
    expect(region.getPropertyValue('pointer-events')).toBe('none')
    /* The bubble gives itself no pointer back (it inherits none), and no link in it does either. */
    expect(ruleFor(CSS, '.toast__bubble', 'Toast.css').getPropertyValue('pointer-events')).toBe('')
    expect(CSS).not.toMatch(/\.toast__bubble\s+a\b/)
    expect(CSS.match(/pointer-events:\s*auto/g) ?? []).toEqual([])
  })

  it('leaves room at the foot of the page, whether or not something is said', () => {
    const room = ruleFor(CSS, 'body:has(.toast)', 'Toast.css').getPropertyValue('padding-block-end')

    expect(room).toBe('calc(var(--space-48) * 2)')
  })

  it('is the whole width at the bottom on a telephone and a box in the corner from 35em', () => {
    const narrow = ruleFor(CSS, '.toast', 'Toast.css')

    expect(narrow.getPropertyValue('inset-inline-start')).toBe('')
    expect(narrow.getPropertyValue('inset-block-end')).not.toBe('')
    expect(ruleInMedia(CSS, '(min-width: 35em)', '.toast', 'Toast.css').getPropertyValue('inset-inline-start')).toBe('auto')
  })

  it('does not slide under reduced motion', () => {
    expect(
      ruleInMedia(CSS, '(prefers-reduced-motion: reduce)', '.toast__bubble', 'Toast.css').getPropertyValue('animation'),
    ).toBe('none')
  })
})
