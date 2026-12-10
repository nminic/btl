/**
 * THE STATE OF A RUN HAS ONE HOME (PENDING, PR 902, medium 2: `sessionsFolder` said it was the one home of the folder of
 * the sessions, and four writers built the same path by themselves, so the teardown could remove another folder than the
 * one they wrote and no guard would see it). Every path under `.state` is a function of `support/stack.ts`, and the name
 * `.state` is written in no other source of the suite: no list of writers, the parser of TypeScript asked of every source
 * (`support/sources.ts`, whose floor is git's list). Runs in the e2e job, before the suite (`npm run guards`), and needs no
 * stack.
 */
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import ts from 'typescript'
import { everySourceOfTheSuite } from './sources.ts'

/** The one source that may name the folder, and this guard, whose probes below name it to be found. */
const THE_HOME = 'support/stack.ts'
const THIS_GUARD = 'support/oneHome.test.ts'

/** The places in a source where `.state` is written as a string, a template or a part of one, comments left aside. */
export function namesTheStateFolder(source: string): string[] {
  const file = ts.createSourceFile('probe.ts', source, ts.ScriptTarget.Latest, true)
  const found: string[] = []
  const visit = (node: ts.Node): void => {
    if ((ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) && /(^|[\\/])\.state([\\/]|$)/.test(node.text)) {
      found.push(node.getText(file))
    }

    ts.forEachChild(node, visit)
  }

  visit(file)

  return found
}

test('no source but support/stack.ts names the folder of the state of a run', () => {
  const sources = everySourceOfTheSuite()

  assert.ok(sources.some((one) => one.file === THE_HOME), `${THE_HOME} is not among the sources read`)
  assert.ok(namesTheStateFolder(sources.find((one) => one.file === THE_HOME)?.text ?? '').length > 0, `${THE_HOME} does not name the folder, so this guard asks of nothing`)

  assert.ok(sources.some((one) => one.file === THIS_GUARD), `${THIS_GUARD} is not among the sources read, so it may not be left out by name`)

  for (const { file, text } of sources.filter((one) => one.file !== THE_HOME && one.file !== THIS_GUARD)) {
    assert.deepEqual(namesTheStateFolder(text), [], `${file} builds a path under .state by itself: take it from support/stack.ts`)
  }
})

test('and the question measures: every way of writing the folder is found, and a comment or a longer name is not', () => {
  assert.deepEqual(namesTheStateFolder("join(E2E, '.state', `${thisRun()}-${day}`)"), ["'.state'"])
  assert.deepEqual(namesTheStateFolder('join(E2E, ".state")'), ['".state"'])
  assert.deepEqual(namesTheStateFolder('join(E2E, `.state/${thisRun()}`)'), ['`.state/${'])
  assert.deepEqual(namesTheStateFolder('join(E2E, `${E2E}/.state`)'), ['}/.state`'])
  assert.deepEqual(namesTheStateFolder("const at = 'e2e/.state/release-context'"), ["'e2e/.state/release-context'"])
  assert.deepEqual(namesTheStateFolder('/* the state of a run lives in `.state/<run>-<day>.json` */ const a = 1'), [])
  assert.deepEqual(namesTheStateFolder("expect(a.state).toBe('x'); const b = '.stateful'"), [])
})
