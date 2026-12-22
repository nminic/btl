import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useTheLettersOfAQueue } from './useTheLettersOfAQueue'

describe('the ref of the box of the letters', () => {
  it('has nothing to do when React lets go of the box without one (a ref with no cleanup is called with null)', () => {
    const { result } = renderHook(() => useTheLettersOfAQueue())

    expect(result.current.ref(null)).toBeUndefined()
  })
})
