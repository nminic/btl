/**
 * A RUN THAT RAN NOTHING IS A FAILED RUN, AND THAT HOLDS FOR EVERY PART OF A SHARDED RUN TOO.
 *
 * <p>Playwright 1.63 throws „No tests found" only when `--shard` is not given
 * (`playwright/lib/runner/index.js`, the condition `!testRun.config.config.shard`). A part of a sharded run
 * that holds no case, because a `testMatch` or a `testDir` is wrong or `geometry/` was emptied, ends with exit
 * code 0 and prints nothing, so the job of that part is green over a geometry that never ran (review of PR 878,
 * SREDNJI 1; measured on `main`: `--grep zzzNOPEzzz` exits 1, the same call with `--shard=1/2` exits 0).
 *
 * <p>This reporter is handed what the run is about to run, after the sharding has been applied (`onBegin`),
 * and ends the run as failed when that is nothing. So the question is answered by the tool that decides which
 * cases a part holds, and not by a count of the cases in a list of files, and it holds for a run made by hand
 * as much as for the job. It is deliberately written against what Playwright hands it and imports nothing
 * from it, so a test of the vitest suite (`src/test/aShardThatRanSomething.test.ts`) can drive it without a
 * browser.
 */
export default class AShardThatRanSomething {
  private held = -1

  onBegin(_config: unknown, suite: { allTests: () => unknown[] }): void {
    this.held = suite.allTests().length
  }

  onEnd(): { status: 'failed' } | undefined {
    if (this.held === 0) {
      console.error('NOT MEASURED: this run (or this part of a sharded run) holds no geometry case, so nothing was asked of Chrome')

      return { status: 'failed' }
    }

    return undefined
  }

  printsToStdio(): boolean {
    return false
  }
}
