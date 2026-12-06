/**
 * WHAT ONE RUN OF THE SUITE MEASURED, read off Playwright's JSON report and nothing else.
 *
 * <p>The exit code of `playwright test` is not the verdict, and never through a pipe: the job writes it to a
 * file and hands it here as one more witness. A run is MEASURED only when every one of these holds:
 * <ul>
 *   <li>nothing failed, and no error stopped the run before a case (a global setup that threw);</li>
 *   <li>no case is marked `test.fail()`: Playwright counts a case that is marked so and whose assertion
 *       breaks as `expected`, so it would read as a pass, and a mark that stays on a case is a case that
 *       measures nothing;</li>
 *   <li>no case was skipped and none passed only on a second try;</li>
 *   <li>more than nothing passed;</li>
 *   <li>as many cases passed as `playwright test --list` named before the run, so a filter that missed a
 *       name, or a project that was never reached, shows as a count and not as green (btl/CLAUDE.md, 16a);</li>
 *   <li>and Playwright itself ended with 0.</li>
 * </ul>
 *
 * <p><b>A failure whose message begins `NOT MEASURED` is its own verdict</b> (`support/stack.ts`): the stack
 * was not there, the day was not pinned, a letter did not arrive. It is red, because nothing was measured,
 * and it is never counted as a fault of the portal the suite caught.
 *
 * <p>Run as `node support/verdict.ts <report.json> <list.json> <exit-code-file>`; it prints the verdict and
 * ends with 0 only for `measured`. `verdict.test.ts` holds that recorded reports of real runs, one for each
 * verdict, give each its own.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export type Verdict = 'measured' | 'failed' | 'not measured' | 'skipped' | 'flaky' | 'nothing ran' | 'count mismatch'

export type Reading = { verdict: Verdict; passed: number; listed: number; why: string }

type Test = {
  projectName?: string
  status?: string
  annotations?: { type?: string }[]
  results?: { error?: { message?: string } }[]
}

type Suite = { title?: string; specs?: { title?: string; tests?: Test[] }[]; suites?: Suite[] }

const isObject = (read: unknown): read is Record<string, unknown> => typeof read === 'object' && read !== null

const suitesOf = (read: unknown): Suite[] => (isObject(read) && Array.isArray(read.suites) ? read.suites : [])

/** Every test of every spec of every suite, each project's run of a spec being a test of its own. */
function testsOf(suites: Suite[]): { title: string; test: Test }[] {
  return suites.flatMap((suite) => [
    ...(suite.specs ?? []).flatMap((spec) => (spec.tests ?? []).map((test) => ({ title: spec.title ?? '', test }))),
    ...testsOf(suite.suites ?? []),
  ])
}

const NOT_MEASURED = /^(Error: )?NOT MEASURED: /

/** A message as Playwright wrote it, without the colours its terminal reporters put into it. */
const ESCAPE = String.fromCharCode(27)
const plain = (message: string) =>
  message
    .split(ESCAPE)
    .map((part, at) => (at === 0 ? part : part.replace(/^\[[0-9;]*m/, '')))
    .join('')
    .trim()

const lastMessage = (test: Test) => plain(test.results?.at(-1)?.error?.message ?? '')

export function verdictOf(report: unknown, listing: unknown, exitCode: number): Reading {
  const stats = isObject(report) && isObject(report.stats) ? report.stats : {}
  const count = (key: string) => (typeof stats[key] === 'number' ? stats[key] : 0)
  const passed = count('expected')
  const listed = testsOf(suitesOf(listing)).length
  const reading = (verdict: Verdict, why: string): Reading => ({ verdict, passed, listed, why })

  /* „No tests found" is Playwright's way of saying a filter matched nothing, which is the verdict below
     that more than nothing passed, and not a fault: every other error stopped the run before a case. */
  const errors = (isObject(report) && Array.isArray(report.errors) ? report.errors : [])
    .map((one: unknown) => plain(isObject(one) && typeof one.message === 'string' ? one.message : String(one)))
    .filter((message) => !/^(Error: )?No tests found/.test(message))
  const failedTests = testsOf(suitesOf(report)).filter(({ test }) => test.status === 'unexpected')
  const failures = [...errors, ...failedTests.map(({ test }) => lastMessage(test))]

  const markedToFail = testsOf(suitesOf(report)).filter(({ test }) => test.annotations?.some((one) => one.type === 'fail'))

  if (markedToFail.length > 0) {
    const named = markedToFail.map(({ title, test }) => `${test.projectName ?? ''} › ${title}`).join('; ')

    return reading('failed', `${markedToFail.length} marked test.fail(), which Playwright counts as passed: ${named}`)
  }

  if (failures.length > 0 || count('unexpected') > 0) {
    const named = failedTests.map(({ title, test }) => `${test.projectName ?? ''} › ${title}`).join('; ')

    return failures.length > 0 && failures.every((message) => NOT_MEASURED.test(message))
      ? reading('not measured', `${failures.length} not measured: ${named || errors.join('; ')}`)
      : reading('failed', `${failures.length} failed: ${named || errors.join('; ')}`)
  }

  if (count('flaky') > 0) {
    return reading('flaky', `${count('flaky')} passed only on a second try`)
  }

  if (count('skipped') > 0) {
    return reading('skipped', `${count('skipped')} skipped`)
  }

  if (passed === 0) {
    return reading('nothing ran', 'no case passed')
  }

  if (passed !== listed) {
    return reading('count mismatch', `${passed} passed and --list named ${listed}`)
  }

  if (exitCode !== 0) {
    return reading('failed', `every case passed and Playwright ended with ${exitCode}`)
  }

  return reading('measured', `${passed} passed of ${listed} listed`)
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [report, listing, exitCode] = process.argv.slice(2)

  if (report === undefined || listing === undefined || exitCode === undefined) {
    console.error('usage: node support/verdict.ts <report.json> <list.json> <exit-code-file>')
    process.exit(2)
  }

  const read = (file: string): unknown => {
    try {
      return JSON.parse(readFileSync(file, 'utf-8'))
    } catch (unread) {
      console.error(`${file} could not be read as JSON: ${String(unread)}`)
      return null
    }
  }

  const code = Number.parseInt(readFileSync(exitCode, 'utf-8').trim(), 10)
  const reading = verdictOf(read(report), read(listing), Number.isNaN(code) ? -1 : code)

  console.log(`e2e verdict: ${reading.verdict.toUpperCase()} (${reading.why})`)
  process.exit(reading.verdict === 'measured' ? 0 : 1)
}
