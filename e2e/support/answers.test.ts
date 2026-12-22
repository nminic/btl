/**
 * NO MESSAGE OF THE SUITE READS THE BODY OF AN ANSWER (PENDING, PR 899, medium: a route that answers with an error
 * pretends a caught mutation was a timeout). A message is built before the assertion runs, so `${await answered.text()}`
 * in it waits on the browser's body of a response that may never come, and the case ends by its clock, which is NOT
 * MEASURED, and not on its assertion. The way to quote an answer is `whatItSaid` (`support/answers.ts`), which gives up
 * after five seconds.
 *
 * <p><b>Over every source of the suite</b> (`support/sources.ts`, whose floor is git's list), and not over the cases of
 * the root alone (PENDING, PR 902, medium 1: a read in a message of `support/feeScreens.ts` or of `shown` in
 * `inbox.e2e.ts` passed the guard). Two questions, both asked of the parser of TypeScript and not of the text:
 * <ul>
 *   <li><b>an awaited read of a body that stands inside words</b>, a template or a `+`, wherever it stands. This one has
 *       no list: whichever call a message is handed to, a variable included, the words are built from the read. A read
 *       that is not awaited is not this fault (`ConsoleMessage.text()` answers at once);</li>
 *   <li><b>any read of a body inside the message of a call that takes one</b>, words or not: the second argument of
 *       `expect` (and of `expect.soft`, `expect.poll`), of `shown` and of `quiet`, and the first one of `notMeasured`
 *       and of `new Error`, which are the calls of the suite that take a message (`support/visits.ts`, `stack.ts`).</li>
 * </ul>
 *
 * <p><b>What it does not see, named (PENDING, PR 909, low 2, and PR 915, low 1, which found the header said two forms where there are six; each is
 * pinned by a probe below; no instance lives in the suite):</b> a body read that is handed bare to a helper of the suite's own
 * (`await say(await a.text())`), `expect` under another name (`const check = expect; check(a.status(), await a.text())`), and four forms in
 * which the read does not stand in the words where it is made: the read kept in a variable first and the variable put in the words
 * (`const t = await a.text(); expect(x, `${t}`)`), the promise held and awaited inside the words (`const p = a.text(); `${await p}``), the method
 * reached by a string (`a["text"]()`) and the method taken off its object (`const { text } = a; await text()`). A read written in the words,
 * through a call or not, is found wherever it stands. Nothing else holds the six: the question is about where a read STANDS, and following a
 * value through code has no bottom, so a new instance is a reason to add the helper to the table above, not to widen the question.
 * Runs in the e2e job, before the suite (`npm run guards`), and needs no stack.
 */
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import ts from 'typescript'
import { theCookieRace, theTokensIssued, watchTheTokensIssued } from './answers.ts'
import { everySourceOfTheSuite, theSourcesGitKeeps } from './sources.ts'

const READS_A_BODY = ['text', 'json', 'body']

/** The calls of the suite that take a message, and which of their arguments it is. */
const THE_MESSAGE_OF: Record<string, number> = { expect: 1, shown: 1, quiet: 1, notMeasured: 0, Error: 0 }

const readsABody = (node: ts.Node): node is ts.CallExpression =>
  ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && READS_A_BODY.includes(node.expression.name.text)

/** Whether a node stands inside words: a template, or a `+` or a `+=`, before the expression it is part of ends. */
function standsInWords(node: ts.Node): boolean {
  for (let up = node.parent; up !== undefined && !ts.isStatement(up) && !ts.isFunctionLike(up); up = up.parent) {
    if (
      ts.isTemplateExpression(up) ||
      (ts.isBinaryExpression(up) && (up.operatorToken.kind === ts.SyntaxKind.PlusToken || up.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken))
    ) {
      return true
    }
  }

  return false
}

/** The name a call is made by: `expect` of `expect.poll(...)` too, and `Error` of `new Error(...)`. */
function theCallee(node: ts.CallExpression | ts.NewExpression): string | undefined {
  let callee: ts.Expression = node.expression

  while (ts.isPropertyAccessExpression(callee)) {
    callee = callee.expression
  }

  return ts.isIdentifier(callee) ? callee.text : undefined
}

/** The places in a source where words, or the message of a call that takes one, are built from a read of a body. */
export function bodiesReadByAMessage(source: string): string[] {
  const file = ts.createSourceFile('probe.ts', source, ts.ScriptTarget.Latest, true)
  const found = new Set<ts.Node>()
  const inside = (node: ts.Node): void => {
    if (readsABody(node)) {
      found.add(node)
    }

    ts.forEachChild(node, inside)
  }
  const visit = (node: ts.Node): void => {
    if (readsABody(node) && ts.isAwaitExpression(node.parent) && standsInWords(node.parent)) {
      found.add(node)
    }

    if (ts.isCallExpression(node) || (ts.isNewExpression(node) && theCallee(node) === 'Error')) {
      const name = theCallee(node)
      const at = name === undefined ? undefined : THE_MESSAGE_OF[name]
      /* `expect.poll` and its kind are a property of `expect`; a method of anything else, `page.text()`, is not a call of these. */
      const isTheCall = ts.isNewExpression(node) || ts.isIdentifier(node.expression) || name === 'expect'
      const message = at === undefined || !isTheCall ? undefined : node.arguments?.[at]

      if (message !== undefined) {
        inside(message)
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(file)

  return [...found].map((node) => node.getText(file))
}

test('no source of the suite builds a message from the body of an answer', () => {
  const sources = everySourceOfTheSuite()
  const read = new Set(sources.map((one) => one.file))

  /* THE FLOOR: every source git keeps is read, the helpers of `support/` among them. */
  assert.deepEqual(theSourcesGitKeeps().filter((one) => !read.has(one)), [], 'a source git keeps is not read by the guard')
  assert.ok(sources.some((one) => one.file.startsWith('support/')) && sources.some((one) => one.file.endsWith('.e2e.ts')), `the suite was read as ${JSON.stringify([...read])}`)

  for (const { file, text } of sources) {
    assert.deepEqual(bodiesReadByAMessage(text), [], `${file} builds a message from the body of an answer: use whatItSaid`)
  }
})

test('and the question measures: every way of writing the read is found, and the safe ways are not', () => {
  /* THE MESSAGES OF EXPECT, AS BEFORE. */
  assert.deepEqual(bodiesReadByAMessage('expect(a.status(), `x ${await a.text()}`).toBe(1)'), ['a.text()'])
  assert.deepEqual(bodiesReadByAMessage("expect(a.status(), 'x ' + (await a.json())).toBe(1)"), ['a.json()'])
  assert.deepEqual(bodiesReadByAMessage("expect(a.status(), 'x ' + JSON.stringify(await a.json())).toBe(1)"), ['a.json()'])
  assert.deepEqual(bodiesReadByAMessage('expect(a.status(), `x ${await whatItSaid(a)}`).toBe(1)'), [])
  assert.deepEqual(bodiesReadByAMessage("expect(await a.text(), 'the body is what is measured').toContain('y')"), [])
  assert.deepEqual(bodiesReadByAMessage('await expect.poll(() => a.status(), { message: `x ${await a.text()}` }).toBe(1)'), ['a.text()'])
  assert.deepEqual(bodiesReadByAMessage('expect.soft(a.status(), await a.text()).toBe(1)'), ['a.text()'])

  /* THE OTHER CALLS THAT TAKE ONE (PENDING, PR 902, medium 1: G3 in `shown`, and the throws). */
  assert.deepEqual(bodiesReadByAMessage('await shown(row, `x ${await marked.text()}`)'), ['marked.text()'])
  assert.deepEqual(bodiesReadByAMessage('quiet(visit, await a.text())'), ['a.text()'])
  assert.deepEqual(bodiesReadByAMessage('throw notMeasured(`x ${await a.text()}`)'), ['a.text()'])
  assert.deepEqual(bodiesReadByAMessage("throw new Error('x ' + (await a.body()))"), ['a.body()'])
  assert.deepEqual(bodiesReadByAMessage('throw notMeasured(`x ${await whatItSaid(a)}`)'), [])

  /* THE WORDS BUILT BY `+=`, which the `+` alone did not see (PENDING, PR 909, low 2). */
  assert.deepEqual(bodiesReadByAMessage("let why = 'x '\nwhy += await a.text()\nexpect(a.status(), why).toBe(1)"), ['a.text()'])
  assert.deepEqual(bodiesReadByAMessage("let why = ''\nwhy += `x ${await a.json()}`"), ['a.json()'])

  /* THE BOUNDARY, named in the header: a body handed to a helper, and `expect` under another name, are not seen. */
  assert.deepEqual(bodiesReadByAMessage('await say(await a.text())'), [])
  assert.deepEqual(bodiesReadByAMessage('const check = expect\ncheck(a.status(), await a.text()).toBe(1)'), [])
  assert.deepEqual(bodiesReadByAMessage('const t = await a.text()\nexpect(a.status(), `x ${t}`).toBe(1)'), [])
  assert.deepEqual(bodiesReadByAMessage('const p = a.text()\nexpect(a.status(), `x ${await p}`).toBe(1)'), [])
  assert.deepEqual(bodiesReadByAMessage('expect(a.status(), `x ${await a["text"]()}`).toBe(1)'), [])
  assert.deepEqual(bodiesReadByAMessage('const { text } = a\nexpect(a.status(), `x ${await text()}`).toBe(1)'), [])

  /* WORDS HANDED OVER IN A VARIABLE, which no list of calls sees. */
  assert.deepEqual(bodiesReadByAMessage('const why = `x ${await a.text()}`\nexpect(a.status(), why).toBe(1)'), ['a.text()'])

  /* AND WHAT IS NOT THIS FAULT: a read that is not awaited inside words, and a read that is the value measured. */
  assert.deepEqual(bodiesReadByAMessage('heard.push(`${message.text()} (${message.location().url})`)'), [])
  assert.deepEqual(bodiesReadByAMessage('const read: unknown = await (await fetch(x)).json()'), [])
  assert.deepEqual(bodiesReadByAMessage("expect(await page.text(), 'x').toBe('y')"), [])

  /* A COMPARISON IS NOT WORDS (PENDING, PR 915, low 2): a read that stands in a `===`, a `>` or a `??` is a value measured, and only `+`, `+=`
     and a template make words. */
  assert.deepEqual(bodiesReadByAMessage("const same = (await a.text()) === 'x'"), [])
  assert.deepEqual(bodiesReadByAMessage('const longer = (await a.text()).length > 3'), [])
  assert.deepEqual(bodiesReadByAMessage("const body = (await a.text()) ?? 'x'"), [])
})

/** An answer as the browser hands it over: its number, and what its request carried. */
const anAnswer = (status: number, headers: Record<string, string>) => ({ status: () => status, request: () => ({ allHeaders: async () => headers }) })

const ISSUED = new Set(['od-citanja', 'od-drugog', 'a%2Bb'])

test('the cookie race is a 403 whose request carried a cookie token and, in the header, another token that an earlier answer issued, and nothing else is', async () => {
  /* The two failed runs, as their traces show them: the header of one fresh token, the cookie of the other. */
  assert.equal(await theCookieRace(anAnswer(403, { cookie: 'XSRF-TOKEN=od-drugog', 'x-xsrf-token': 'od-citanja' }), ISSUED), true)
  assert.equal(await theCookieRace(anAnswer(403, { cookie: 'other=1; XSRF-TOKEN=od-drugog', 'x-xsrf-token': 'od-citanja' }), ISSUED), true)
  /* A refusal the case must see: the two match, or there was no cookie at all. */
  assert.equal(await theCookieRace(anAnswer(403, { cookie: 'XSRF-TOKEN=isti', 'x-xsrf-token': 'isti' }), new Set(['isti'])), false)
  assert.equal(await theCookieRace(anAnswer(403, { 'x-xsrf-token': 'od-citanja' }), ISSUED), false)
  /* A cookie whose name only begins like ours is not ours. */
  assert.equal(await theCookieRace(anAnswer(403, { cookie: 'XSRF-TOKEN-NESTO=tudje', 'x-xsrf-token': 'od-citanja' }), ISSUED), false)
  /* Any other number, whatever it carried. */
  assert.equal(await theCookieRace(anAnswer(204, { cookie: 'XSRF-TOKEN=od-drugog', 'x-xsrf-token': 'od-citanja' }), ISSUED), false)
})

test('and the two real faults that look like it are not the race: a header decoded on the way out, and a header never sent (PENDING, PR 928, low 2)', async () => {
  /* The header is the token DECODED (`a+b` for the `a%2Bb` the server issued): no answer issued that value. */
  assert.equal(await theCookieRace(anAnswer(403, { cookie: 'XSRF-TOKEN=a%2Bb', 'x-xsrf-token': 'a+b' }), ISSUED), false)
  /* A cookie went and the header did not: the portal sends again, but the case must see the refusal and not wait out its clock. */
  assert.equal(await theCookieRace(anAnswer(403, { cookie: 'other=1; XSRF-TOKEN=od-drugog' }), ISSUED), false)
  /* A header nobody issued, whatever it is against the cookie. */
  assert.equal(await theCookieRace(anAnswer(403, { cookie: 'XSRF-TOKEN=od-drugog', 'x-xsrf-token': 'izmisljen' }), ISSUED), false)
})

/** An answer the browser handed over, with the `set-cookie` lines it carried. */
const issuing = (...cookies: string[]) => ({ allHeaders: async (): Promise<Record<string, string>> => (cookies.length === 0 ? {} : { 'set-cookie': cookies.join('\n') }) })

test('the tokens issued are those the answers of the browser set, read from every set-cookie line, and an answer still being read is waited for', async () => {
  const tokens = theTokensIssued()
  const write = anAnswer(403, { cookie: 'XSRF-TOKEN=od-drugog', 'x-xsrf-token': 'od-citanja' })

  /* Nothing issued yet: the header is a token nobody handed out. */
  assert.equal(await tokens.theCookieRace(write), false)

  /* The token is on the MIDDLE line of three: reading only the first line of the header would miss it, and so would reading only the last. */
  tokens.saw(issuing('other=1; Path=/', 'XSRF-TOKEN=od-citanja; Path=/; SameSite=Lax', 'other=3; Path=/'))
  tokens.saw(issuing('other=2'))
  tokens.saw(issuing())
  /* The judging comes straight after the answer was seen, before its headers were read: the judging waits. */
  assert.equal(await tokens.theCookieRace(write), true)
  /* A cookie whose name only begins like ours issues nothing. */
  assert.equal(await tokens.theCookieRace(anAnswer(403, { cookie: 'XSRF-TOKEN=od-drugog', 'x-xsrf-token': 'tudje' })), false)
  tokens.saw(issuing('XSRF-TOKEN-NESTO=tudje; Path=/'))
  assert.equal(await tokens.theCookieRace(anAnswer(403, { cookie: 'XSRF-TOKEN=od-drugog', 'x-xsrf-token': 'tudje' })), false)
  /* ... nor does the rest of its name pass as a value: what follows the prefix of ours in it is not a token either. */
  assert.equal(await tokens.theCookieRace(anAnswer(403, { cookie: 'XSRF-TOKEN=od-drugog', 'x-xsrf-token': 'NESTO=tudje' })), false)
  /* An answer whose headers cannot be read issues nothing and breaks nothing. */
  tokens.saw({ allHeaders: async () => Promise.reject(new Error('gone')) })
  assert.equal(await tokens.theCookieRace(write), true)
})

test('an answer whose headers are still on their way when the write is judged is waited for, and not judged without', async () => {
  const tokens = theTokensIssued()

  tokens.saw({ allHeaders: () => new Promise((resolve) => setTimeout(() => resolve({ 'set-cookie': 'XSRF-TOKEN=od-citanja; Path=/' }), 30)) })
  assert.equal(await tokens.theCookieRace(anAnswer(403, { cookie: 'XSRF-TOKEN=od-drugog', 'x-xsrf-token': 'od-citanja' })), true)
})

test('a context without ears is watched through its own response event', async () => {
  let handler: ((response: ReturnType<typeof issuing>) => void) | undefined
  const tokens = watchTheTokensIssued({ on: (_event, one) => void (handler = one) })

  handler?.(issuing('XSRF-TOKEN=od-citanja; Path=/'))
  assert.equal(await tokens.theCookieRace(anAnswer(403, { cookie: 'XSRF-TOKEN=od-drugog', 'x-xsrf-token': 'od-citanja' })), true)
})
