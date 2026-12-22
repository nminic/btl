import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CutPicture } from './CutPicture'

/** What a circle reports of its picture, for a screen that may not go on before it was seen (`GroupReviewOfTeams.tsx`). */
describe('the circle a picture is cut to', () => {
  function drawn(small: string | null): string[] {
    const said: string[] = []

    render(
      <CutPicture
        className="face-circle"
        original="/whole"
        crop={null}
        small={small}
        alt="Logo"
        lazy={false}
        onLoaded={() => said.push('loaded')}
        onFailed={() => said.push('failed')}
      />,
    )

    return said
  }

  it('says that the original arrived, and that it failed', () => {
    const said = drawn(null)

    fireEvent.load(screen.getByRole('img', { name: 'Logo' }))
    expect(said).toEqual(['loaded'])
    fireEvent.error(screen.getByRole('img', { name: 'Logo' }))
    expect(said).toEqual(['loaded', 'failed'])
  })

  it('does not say failed of a small one, which is replaced by the original, and says it when the original fails too', () => {
    const said = drawn('/small')

    fireEvent.error(screen.getByRole('img', { name: 'Logo' }))
    expect(said).toEqual([])
    expect(screen.getByRole('img', { name: 'Logo' })).toHaveAttribute('src', '/whole')
    fireEvent.error(screen.getByRole('img', { name: 'Logo' }))
    expect(said).toEqual(['failed'])
  })
})
