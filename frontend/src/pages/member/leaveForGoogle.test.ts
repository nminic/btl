import { afterEach, expect, it, vi } from 'vitest'
import { leaveForGoogle } from './leaveForGoogle'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('sends the whole page there, and opens no other', () => {
  const assign = vi.fn()
  const open = vi.fn()

  vi.stubGlobal('location', { assign })
  vi.stubGlobal('open', open)
  leaveForGoogle('https://accounts.google.com/o/oauth2/v2/auth')

  expect(assign.mock.calls).toEqual([['https://accounts.google.com/o/oauth2/v2/auth']])
  expect(open).not.toHaveBeenCalled()
})
