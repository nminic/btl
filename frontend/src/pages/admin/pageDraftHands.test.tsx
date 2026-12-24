import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearResourceCache } from '../../data/client'
import type { EditorProps } from '../../components/markdownEditor/props'
import { handsOver } from '../../test/pageDraftHands'
import { aStorm } from '../../test/pageDraftStorm'
import { PageWork } from './PageWork'

vi.mock('../../components/TextEditor', () => ({
  TextEditor: ({ id, value, locked, onChange }: EditorProps) => (
    <textarea id={id} value={value} readOnly={locked} onChange={(typed) => onChange(typed.target.value)} />
  ),
}))

/** Fewer than over the module (`pageDraftRun.test.ts`), because every step draws the windows. */
const STORMS = 40
const STEPS = 45

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  cleanup()
  clearResourceCache()
})

describe('any order of what can happen, over the windows themselves', () => {
  it('holds what the module holds', async () => {
    const wrong: string[] = []

    for (let seed = 1; seed <= STORMS && wrong.length === 0; seed += 1) {
      const said = await aStorm(seed, STEPS, handsOver(PageWork))

      if (said !== null) {
        wrong.push(`storm ${String(seed)}: ${said}`)
      }
    }

    expect(wrong).toEqual([])
  }, 120_000)
})
