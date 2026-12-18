/**
 * THE EAR THAT LETS THE RUNNER'S OWN NETWORK THROUGH, AND NOTHING ELSE (PENDING, „Nestabilan e2e na runneru: `net::ERR_NETWORK_CHANGED`"):
 * `listen` is given a context that is only the places it hangs its listeners on, and is told what Chrome told it. A request failed with
 * `net::ERR_NETWORK_CHANGED`, or the console line that says so, is not heard; the same kind of fault with any other code is. Runs in the e2e
 * job, before the suite (`npm run guards`), and needs no stack and no browser.
 */
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import type { BrowserContext, ConsoleMessage, Request, Response } from '@playwright/test'
import { listen } from './listening.ts'

type Handler = (thing: unknown) => void

/** What the fake stands in for: the test hands over only the few members `listen` touches, so the type is taken on its word by a predicate and not by an assertion. */
function standsIn<T>(fake: unknown): fake is T {
  return typeof fake === 'object' && fake !== null
}

function made<T>(fake: unknown): T {
  if (!standsIn<T>(fake)) {
    throw new Error('the fake is not an object')
  }

  return fake
}

async function anEarOnAFakeContext() {
  const handlers = new Map<string, Handler>()
  const context = made<BrowserContext>({
    on: (event: string, handler: Handler) => handlers.set(event, handler),
    exposeBinding: () => Promise.resolve(),
    addInitScript: () => Promise.resolve(),
  })
  const ears = await listen(context)
  const tell = (event: string, thing: unknown) => handlers.get(event)?.(thing)

  return {
    ears,
    failed: (errorText: string | undefined) =>
      tell('requestfailed', made<Request>({ failure: () => (errorText === undefined ? null : { errorText }), method: () => 'GET', url: () => 'http://portal.test/assets/x.js' })),
    wrote: (text: string) => tell('console', made<ConsoleMessage>({ type: () => 'error', text: () => text, location: () => ({ url: 'http://portal.test/assets/x.js' }) })),
    wroteAt: (url: string, text: string) => tell('console', made<ConsoleMessage>({ type: () => 'error', text: () => text, location: () => ({ url }) })),
    /** An answer of the context: its number, the address, what its request carried, and the `set-cookie` lines it set. */
    answered: (status: number, url: string, request: Record<string, string>, cookies: string[] = []) =>
      tell(
        'response',
        made<Response>({
          status: () => status,
          url: () => url,
          request: () => ({ method: () => 'POST', allHeaders: async () => request }),
          allHeaders: async () => (cookies.length === 0 ? {} : { 'set-cookie': cookies.join('\n') }),
        }),
      ),
  }
}

test('a request failed with net::ERR_NETWORK_CHANGED is the runner\'s, and a request failed with any other code is heard', async () => {
  const one = await anEarOnAFakeContext()

  one.failed('net::ERR_NETWORK_CHANGED')
  assert.deepEqual(one.ears.heard().failed, [], 'the runner\'s own network was heard as the page\'s')

  one.failed('net::ERR_FAILED')
  one.failed('net::ERR_CONNECTION_RESET')
  one.failed('net::ERR_NETWORK_CHANGED (twice)')
  one.failed(undefined)
  assert.deepEqual(one.ears.heard().failed, [
    'net::ERR_FAILED GET http://portal.test/assets/x.js',
    'net::ERR_CONNECTION_RESET GET http://portal.test/assets/x.js',
    'net::ERR_NETWORK_CHANGED (twice) GET http://portal.test/assets/x.js',
    'failed GET http://portal.test/assets/x.js',
  ])
})

test('the console line Chrome writes for it is the runner\'s too, and the same line with another code is heard', async () => {
  const one = await anEarOnAFakeContext()

  one.wrote('Failed to load resource: net::ERR_NETWORK_CHANGED')
  assert.deepEqual(one.ears.heard().console, [], 'the runner\'s own network was heard as a console error')

  one.wrote('Failed to load resource: net::ERR_FAILED')
  one.wrote('something else said net::ERR_NETWORK_CHANGED')
  assert.deepEqual(one.ears.heard().console, [
    'Failed to load resource: net::ERR_FAILED (http://portal.test/assets/x.js)',
    'something else said net::ERR_NETWORK_CHANGED (http://portal.test/assets/x.js)',
  ])
})

/** Names of the codes Chrome gives a failed request (`net::ERR_*`, those `route.abort` and a real network can produce), none of which is the one the runner's own network gives (PENDING, PR 917, low 1). */
const OTHER_CODES_OF_CHROME = [
  'FAILED', 'ABORTED', 'CONNECTION_RESET', 'CONNECTION_REFUSED', 'CONNECTION_CLOSED', 'CONNECTION_TIMED_OUT', 'CONNECTION_FAILED',
  'INTERNET_DISCONNECTED', 'ADDRESS_UNREACHABLE', 'NAME_NOT_RESOLVED', 'TIMED_OUT', 'BLOCKED_BY_CLIENT', 'BLOCKED_BY_RESPONSE', 'ACCESS_DENIED',
  'SSL_PROTOCOL_ERROR', 'CERT_AUTHORITY_INVALID', 'EMPTY_RESPONSE', 'TOO_MANY_REDIRECTS', 'NETWORK_ACCESS_DENIED', 'NETWORK_IO_SUSPENDED',
].map((one) => `net::ERR_${one}`)

test('and no other code of Chrome is let through, on either ear: the ear lets through that one code and does not widen to its neighbours', async () => {
  assert.ok(OTHER_CODES_OF_CHROME.length >= 10 && !OTHER_CODES_OF_CHROME.includes('net::ERR_NETWORK_CHANGED'))

  const one = await anEarOnAFakeContext()

  for (const code of OTHER_CODES_OF_CHROME) {
    one.failed(code)
    one.wrote(`Failed to load resource: ${code}`)
  }

  assert.deepEqual(
    one.ears.heard().failed,
    OTHER_CODES_OF_CHROME.map((code) => `${code} GET http://portal.test/assets/x.js`),
    'a code that is not the runner\'s own network was let through on the request ear',
  )
  assert.deepEqual(
    one.ears.heard().console,
    OTHER_CODES_OF_CHROME.map((code) => `Failed to load resource: ${code} (http://portal.test/assets/x.js)`),
    'a code that is not the runner\'s own network was let through on the console ear',
  )
})

const WRITE = 'http://portal.test/api/email-confirmation'
const THE_403 = 'Failed to load resource: the server responded with a status of 403 ()'
const aMomentToJudge = () => new Promise((resolve) => setTimeout(resolve, 20))

test('the 403 Chrome writes for the cookie race is let through once for each answer judged the race, and any other 403 is heard (PENDING, PR 928, medium 1)', async () => {
  const one = await anEarOnAFakeContext()

  /* Two fresh tokens issued to this browser, and a write that left with the header of one and the cookie of the other. */
  one.answered(200, 'http://portal.test/api/me', {}, ['XSRF-TOKEN=od-citanja; Path=/'])
  one.answered(403, WRITE, { cookie: 'XSRF-TOKEN=od-drugog', 'x-xsrf-token': 'od-citanja' })
  one.wroteAt(WRITE, THE_403)
  await aMomentToJudge()
  assert.deepEqual(one.ears.heard().console, [], 'the 403 of the cookie race was heard as a fault of the page')

  /* The same address refused again, which no answer judged the race: heard. */
  one.wroteAt(WRITE, THE_403)
  assert.deepEqual(one.ears.heard().console, [`${THE_403} (${WRITE})`])
})

test('and a 403 that was not judged the race is heard whatever its words: a header no answer issued, a header that matches, another address', async () => {
  const one = await anEarOnAFakeContext()

  one.answered(403, WRITE, { cookie: 'XSRF-TOKEN=od-drugog', 'x-xsrf-token': 'izmisljen' })
  one.wroteAt(WRITE, THE_403)
  one.answered(200, 'http://portal.test/api/me', {}, ['XSRF-TOKEN=isti; Path=/'])
  one.answered(403, 'http://portal.test/api/other', { cookie: 'XSRF-TOKEN=isti', 'x-xsrf-token': 'isti' })
  one.wroteAt('http://portal.test/api/other', THE_403)
  /* A race judged for the write, and the 403 written for ANOTHER address: not spent on it. */
  one.answered(200, 'http://portal.test/api/countries', {}, ['XSRF-TOKEN=od-citanja; Path=/'])
  one.answered(403, 'http://portal.test/api/third', { cookie: 'XSRF-TOKEN=od-drugog', 'x-xsrf-token': 'od-citanja' })
  one.wroteAt('http://portal.test/api/fourth', THE_403)
  await aMomentToJudge()
  assert.deepEqual(one.ears.heard().console, [
    `${THE_403} (${WRITE})`,
    `${THE_403} (http://portal.test/api/other)`,
    `${THE_403} (http://portal.test/api/fourth)`,
  ])
})

test('and two answers judged the race for one address let two lines through, and the third is heard', async () => {
  const one = await anEarOnAFakeContext()

  one.answered(200, 'http://portal.test/api/me', {}, ['XSRF-TOKEN=od-citanja; Path=/'])
  one.answered(403, WRITE, { cookie: 'XSRF-TOKEN=od-drugog', 'x-xsrf-token': 'od-citanja' })
  one.answered(403, WRITE, { cookie: 'XSRF-TOKEN=od-drugog', 'x-xsrf-token': 'od-citanja' })
  await aMomentToJudge()
  one.wroteAt(WRITE, THE_403)
  one.wroteAt(WRITE, THE_403)
  assert.deepEqual(one.ears.heard().console, [])
  one.wroteAt(WRITE, THE_403)
  assert.deepEqual(one.ears.heard().console, [`${THE_403} (${WRITE})`])
})

test('and a console line that only mentions 403 in other words is a console error like any other', async () => {
  const one = await anEarOnAFakeContext()

  one.wroteAt(WRITE, 'Failed to load resource: the server responded with a status of 4030 ()')
  assert.deepEqual(one.ears.heard().console, [`Failed to load resource: the server responded with a status of 4030 () (${WRITE})`])
})
