import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useTheFocusAfterTheReview } from './useTheFocusAfterTheReview'

/** The screen as the hook finds it after the review closes: with or without its views, and the button gone or not. */
function Screen({ gone, views }: { gone: boolean; views: boolean }) {
  const closed = useTheFocusAfterTheReview(gone, 'Prikazi')

  return (
    <main tabIndex={-1}>
      {views && (
        <div role="group" aria-label="Prikazi">
          <button type="button" aria-pressed="false">
            Svi
          </button>
          <button type="button" aria-pressed="true">
            Zahteva akciju
          </button>
        </div>
      )}
      <input aria-label="Pretraga" />
      <button type="button" onClick={closed}>
        Zatvori
      </button>
    </main>
  )
}

const close = () => fireEvent.click(screen.getByRole('button', { name: 'Zatvori' }))

describe('the focus after the group review closes', () => {
  it('goes to the view that is pressed where nothing holds the focus and the button is gone', () => {
    render(<Screen gone views />)
    close()
    expect(screen.getByRole('button', { name: 'Zahteva akciju' })).toHaveFocus()
  })

  /* WCAG 2.2 AA, 2.4.3: a focus somebody holds is never taken (review of PR 963, round 2, N1). */
  it('is left where it is when something holds it', () => {
    render(<Screen gone views />)
    screen.getByRole('textbox', { name: 'Pretraga' }).focus()
    close()
    expect(screen.getByRole('textbox', { name: 'Pretraga' })).toHaveFocus()
  })

  it('is left to the sheet where the button stays', () => {
    render(<Screen gone={false} views />)
    close()
    expect(document.body).toHaveFocus()
  })

  /* The list could not be read after the sending, and its views went with it (review of PR 973, N2). */
  it('goes to `main` where the views are not drawn', () => {
    render(<Screen gone views={false} />)
    close()
    expect(screen.getByRole('main')).toHaveFocus()
  })
})
