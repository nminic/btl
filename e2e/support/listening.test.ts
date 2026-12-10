/**
 * THE EAR THAT LETS THE RUNNER'S OWN NETWORK THROUGH, AND NOTHING ELSE (PENDING, „Nestabilan e2e na runneru: `net::ERR_NETWORK_CHANGED`"):
 * `listen` is given a context that is only the places it hangs its listeners on, and is told what Chrome told it. A request failed with
 * `net::ERR_NETWORK_CHANGED`, or the console line that says so, is not heard; the same kind of fault with any other code is. Runs in the e2e
 * job, before the suite (`npm run guards`), and needs no stack and no browser.
 */
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import type { BrowserContext, ConsoleMessage, Request } from '@playwright/test'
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
