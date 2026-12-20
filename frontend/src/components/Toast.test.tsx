import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

  it('does not count while the pointer is on it, and goes on with what was left when it leaves', () => {
    render(<Harness first="Sačuvano." second="Odbijeno." />)

    press('Reci prvo')
    wait(3000)
    fireEvent.pointerEnter(screen.getByText('Sačuvano.'))
    wait(60_000)
    expect(screen.getByText('Sačuvano.')).toBeInTheDocument()

    fireEvent.pointerLeave(screen.getByText('Sačuvano.'))
    wait(999)
    expect(screen.getByText('Sačuvano.')).toBeInTheDocument()

    wait(1)
    expect(screen.queryByText('Sačuvano.')).not.toBeInTheDocument()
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
  })
})
