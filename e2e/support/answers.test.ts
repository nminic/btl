/**
 * NO ASSERTION OF THE SUITE READS THE BODY OF AN ANSWER IN ITS OWN MESSAGE (PENDING, PR 899, medium: a route that
 * answers with an error pretends a caught mutation was a timeout). The message of an `expect` is built before the
 * assertion runs, so `${await answered.text()}` in it waits on the browser's body of a response that may never come,
 * and the case ends by its clock, which is NOT MEASURED, and not on its assertion. The way to quote an answer is
 * `whatItSaid` (`support/answers.ts`), which gives up after five seconds.
 *
 * <p>Asked of the parser of TypeScript and not of the text: what is asked is whether a CALL of `.text()`, `.json()` or
 * `.body()` stands inside the second argument of a call of `expect`, whatever the quotes and the spacing around it.
 * Runs in the e2e job, before the suite (`npm run guards`), and needs no stack.
 */
import { strict as assert } from 'node:assert'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import ts from 'typescript'
import { E2E } from './stack.ts'

/** The places in a source where the message of an `expect` calls a method that reads the body of a response. */
export function bodiesReadByAMessage(source: string): string[] {
  const file = ts.createSourceFile('probe.ts', source, ts.ScriptTarget.Latest, true)
  const found: string[] = []
  const reads = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && ['text', 'json', 'body'].includes(node.expression.name.text)) {
      found.push(node.getText(file))
    }

    ts.forEachChild(node, reads)
  }
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'expect') {
      const message = node.arguments[1]

      if (message !== undefined) {
        reads(message)
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(file)

  return found
}

/**
 * The cases written after PR 899 that have not been moved yet: here only so that the guard is green on the commit
 * that introduces it, and emptied in the same PR (the last of them waits on a file another change holds).
 */
const NOT_YET_MOVED: string[] = ['privacy.e2e.ts']

test('no case of the suite quotes the body of an answer in the message of an expect', () => {
  const files = readdirSync(E2E).filter((one) => one.endsWith('.e2e.ts') && !NOT_YET_MOVED.includes(one))

  assert.ok(files.length > 10, `the suite was read as ${String(files.length)} files`)

  for (const file of files) {
    assert.deepEqual(bodiesReadByAMessage(readFileSync(join(E2E, file), 'utf-8')), [], `${file} reads the body of an answer in the message of an expect: use whatItSaid`)
  }
})

test('and the question measures: every way of writing the read is found, and the safe ways are not', () => {
  assert.deepEqual(bodiesReadByAMessage('expect(a.status(), `x ${await a.text()}`).toBe(1)'), ['a.text()'])
  assert.deepEqual(bodiesReadByAMessage("expect(a.status(), 'x ' + (await a.json())).toBe(1)"), ['a.json()'])
  assert.deepEqual(bodiesReadByAMessage("expect(a.status(), 'x ' + JSON.stringify(await a.json())).toBe(1)"), ['a.json()'])
  assert.deepEqual(bodiesReadByAMessage('expect(a.status(), `x ${await whatItSaid(a)}`).toBe(1)'), [])
  assert.deepEqual(bodiesReadByAMessage("expect(await a.text(), 'the body is what is measured').toContain('y')"), [])
})
