import { act, renderHook } from '@testing-library/react'
import { useTheQuiet } from './useTheQuiet'

/**
 * WHAT THE SILENCE REMEMBERS (`useTheQuiet`), asked of the hook itself where no screen can put the question: a thing that
 * leaves the screen for a moment and comes back changed, and the number one silence keeps.
 */

const drawn = () => act(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))

const marks = (entries: [string, string][]) => new Map(entries)

const asked = (first: [string, string][]) =>
  renderHook((now: [string, string][]) => useTheQuiet(marks(now)), { initialProps: first })

describe('a thing the screen no longer holds for a moment', () => {
  it('is not forgotten: back with another mark it is a changed one, and back with the same it is not', () => {
    const { result, rerender } = asked([['a', 'old'], ['b', 'old']])

    rerender([])
    rerender([['a', 'new'], ['b', 'old']])

    expect(result.current('a')).not.toBe(false)
    expect(result.current('b')).toBe(false)
  })
})

describe('the number of a silence', () => {
  it('is the same for every press of one silence and another for the next change', async () => {
    const { result, rerender } = asked([['a', 'first'], ['b', 'first']])

    rerender([['a', 'second'], ['b', 'first']])
    await drawn()

    const one = result.current('a')

    expect(result.current('a')).toBe(one)
    expect(one).toBe(1)

    rerender([['a', 'second'], ['b', 'second']])

    expect(result.current('b')).toBe(2)
    expect(result.current('a')).toBe(1)

    rerender([['a', 'third'], ['b', 'second']])

    expect(result.current('a')).toBe(3)
  })
})
