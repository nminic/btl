/**
 * A PART OF A SHARDED GEOMETRY RUN THAT HOLDS NO CASE FAILS (review of PR 878, SREDNJI 1).
 *
 * <p>Playwright 1.63 fails a run with no case only when `--shard` is absent, so a wrong `testMatch`, a wrong
 * `testDir` or an emptied `geometry/` left the job of a part green over a geometry that never ran. The reporter
 * `geometry/support/aShardThatRanSomething.ts` ends such a run as failed.
 *
 * <p>Two questions, one of each kind. The reporter is driven with what Playwright hands it, with and without a
 * case. And Playwright itself is asked, as the job asks it: a call whose filter matches nothing, with `--shard`,
 * must end with a code other than 0, which is the property and holds only if `playwright.config.ts` names the
 * reporter. Nothing here starts a browser: a run that holds no case never opens one.
 */
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { describe, expect, it, vi } from 'vitest'
import AShardThatRanSomething from '../../geometry/support/aShardThatRanSomething'

const SLOW = 60_000

describe('a run of the geometry that holds no case', () => {
  it('ends as failed when the run holds nothing, and says so, and not when it holds a case', () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    try {
      const empty = new AShardThatRanSomething()

      empty.onBegin({}, { allTests: () => [] })
      expect(empty.onEnd()).toEqual({ status: 'failed' })
      expect(said).toHaveBeenCalledWith(expect.stringContaining('NOT MEASURED'))

      said.mockClear()

      const holding = new AShardThatRanSomething()

      holding.onBegin({}, { allTests: () => [{}] })
      expect(holding.onEnd()).toBeUndefined()
      expect(said).not.toHaveBeenCalled()
    } finally {
      said.mockRestore()
    }
  })

  it('is not a pass for a reporter that was never told what the run held', () => {
    expect(new AShardThatRanSomething().onEnd()).toBeUndefined()
  })

  it('makes Playwright end with a code other than 0 for a part of a sharded run that holds nothing', () => {
    const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')
    const ran = spawnSync(process.execPath, [cli, 'test', '--grep', 'zzzNoCaseHasThisNamezzz', '--shard=1/2'], {
      cwd: process.cwd(),
      encoding: 'utf-8',
      timeout: SLOW,
    })

    /* Not a run that never started: a run that started and found its cases says how many it listed. */
    expect(ran.error).toBeUndefined()
    expect(`${ran.stdout}${ran.stderr}`).toContain('NOT MEASURED')
    expect(ran.status).not.toBe(0)
  }, SLOW)
})
