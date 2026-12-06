/**
 * THE EARS OF `public.e2e.ts` ARE HELD TO HEARING: a listener that never hears anything is not a guard, so each
 * of them is made to hear a fault that is only its own, on the real stack, and a case that fails when that one
 * ear is taken off is what the mutations of the PR put the finger on.
 *
 * <p>The faults are made in the page itself and on the way to it (`page.route`), never in the portal: an
 * inline script put into the document the real nginx served, with the real policy header on it; a response of
 * 500 to a request the page makes AFTER it has been drawn; an uncaught exception; a request that is cut.
 */
import { expect, test } from '@playwright/test'
import { aVisitor, open } from './support/opening.ts'
import { readState, stackIsUp, theDay, type State } from './support/stack.ts'

const day = theDay()

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

test('the ear of the content security policy hears an inline script, and the script does not run', async ({ browser }) => {
  const visit = await aVisitor(browser, state)

  try {
    let policy = ''

    /* THE REAL DOCUMENT, with the policy header nginx wrote on it and one script written into its body. */
    await visit.page.route(`${state.portal}/sr`, async (route) => {
      const real = await route.fetch()
      const headers = real.headers()

      policy = headers['content-security-policy'] ?? ''

      await route.fulfill({
        response: real,
        headers,
        body: (await real.text()).replace('</body>', '<script>window.__aScriptOfTheFault = true</script></body>'),
      })
    })

    await open(visit, `${state.portal}/sr`)

    expect(policy, 'nginx wrote no policy on the document, so there is nothing to violate').toContain("script-src 'self'")
    expect(await visit.page.evaluate(() => '__aScriptOfTheFault' in window), 'the inline script ran, so the policy did not stop it').toBe(false)
    expect(visit.ears.heard().csp.join('\n'), 'the ear of the policy heard nothing').toContain('script-src')
  } finally {
    await visit.context.close()
  }
})

test('the ear of the console hears an error written to it and an exception nobody caught', async ({ browser }) => {
  const visit = await aVisitor(browser, state)

  try {
    await open(visit, `${state.portal}/sr`)

    expect(visit.ears.heard().console, 'a plain visit already says something').toEqual([])

    await visit.page.evaluate(() => {
      console.error('e2e: an error of the console')
      setTimeout(() => {
        throw new Error('e2e: an exception nobody caught')
      }, 0)
    })
    await visit.page.waitForTimeout(500)

    const said = visit.ears.heard().console.join('\n')

    expect(said).toContain('e2e: an error of the console')
    expect(said).toContain('e2e: an exception nobody caught')
  } finally {
    await visit.context.close()
  }
})

test('the ear of the server hears an answer of 500 or more to a request made after the page was drawn', async ({ browser }) => {
  const visit = await aVisitor(browser, state)

  try {
    await visit.page.route('**/api/e2e-late', (route) => route.fulfill({ status: 503, body: 'late' }))
    await open(visit, `${state.portal}/sr`)

    expect(visit.ears.heard().server, 'a plain visit already hears a fault of the server').toEqual([])

    await visit.page.evaluate(() => fetch('/api/e2e-late'))

    expect(visit.ears.heard().server.join('\n')).toContain('503 GET')
  } finally {
    await visit.context.close()
  }
})

test('the ear of the requests hears one that did not come back', async ({ browser }) => {
  const visit = await aVisitor(browser, state)

  try {
    await visit.page.route('**/api/e2e-cut', (route) => route.abort('connectionreset'))
    await open(visit, `${state.portal}/sr`)

    expect(visit.ears.heard().failed, 'a plain visit already has a request that failed').toEqual([])

    await visit.page.evaluate(() => fetch('/api/e2e-cut').catch(() => undefined))
    await visit.page.waitForTimeout(300)

    expect(visit.ears.heard().failed.join('\n')).toContain('/api/e2e-cut')
  } finally {
    await visit.context.close()
  }
})

test('the visitor\'s own 401 is let through once for a loading, and a second one or another address is heard', async ({ browser }) => {
  const visit = await aVisitor(browser, state)

  try {
    await open(visit, `${state.portal}/sr`)

    expect(visit.ears.heard().console, 'the one 401 of asking who is reading was not let through').toEqual([])

    await visit.page.evaluate(() => fetch('/api/me'))
    await visit.page.waitForTimeout(300)

    expect(visit.ears.heard().console.join('\n'), 'a second 401 of /api/me in one loading was let through').toContain('401')

    const before = visit.ears.heard().console.length

    await visit.page.evaluate(() => fetch('/api/payments'))
    await visit.page.waitForTimeout(300)

    expect(visit.ears.heard().console.length, 'a 401 of another address was let through').toBe(before + 1)
  } finally {
    await visit.context.close()
  }
})
