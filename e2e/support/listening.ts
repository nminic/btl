/**
 * WHAT A PAGE SAYS WHILE IT IS OPENED, HEARD BY FOUR EARS OF ITS OWN, each of which a case of
 * `ears.e2e.ts` makes hear a fault that is only its own.
 *
 * <ul>
 *   <li><b>console</b>: an error in the console, which is also where Chrome writes an exception nobody caught
 *       (a separate ear for those was taken off: the mutation that silenced it changed nothing any case sees);</li>
 *   <li><b>csp</b>: a `securitypolicyviolation` of the document, heard in the page through a binding that
 *       survives a navigation, and not read from the console, where Chrome writes the same fault again;</li>
 *   <li><b>server</b>: a response of 500 or more, of ANY request the context makes, the ones after the first
 *       drawing included, because the ear is on the context and not on the page and is never taken off;</li>
 *   <li><b>failed</b>: a request that did not come back at all.</li>
 * </ul>
 *
 * <p><b>The one thing a visitor's page says every time, and is therefore let through, once per loading, by
 * name:</b> the portal asks `GET /api/me` who is reading, and the server answers a visitor 401 (ADL A8), which
 * Chrome writes to the console as „Failed to load resource ... 401". It is let through only when it is that
 * very address, that very status, and a response of that status was heard for it; a second one in a loading,
 * or a 401 of any other address, is heard as anything else would be.
 *
 * <p><b>And the other thing a page writes by itself when it recovers (PENDING, PR 928, medium 1):</b> a write that left with
 * the header of one fresh `XSRF-TOKEN` and the cookie of another is answered 403 and sent once more by the portal
 * (`askTheServer.ts`), and Chrome writes that refusal to the console, „Failed to load resource: the server responded with a status
 * of 403". It is let through as many times as an answer of that address was judged the cookie race (`theCookieRace`,
 * `support/answers.ts`: a header that an earlier answer issued, against another cookie), and a 403 that is not that, or the
 * same address refused again, is heard.
 */
import type { BrowserContext, ConsoleMessage } from '@playwright/test'
import { theTokensIssued, type TokensIssued } from './answers.ts'

export type Heard = { console: string[]; csp: string[]; server: string[]; failed: string[] }

export type Ears = {
  /** Everything heard so far, the visitor's own 401 taken off. */
  heard: () => Heard
  /** One more loading of a page is about to happen, which is one more time the portal asks who is reading. */
  aLoadingBegins: () => void
  /** A count that only grows while the page is still talking to the server. */
  requestsSoFar: () => number
  /** Whether an answer of this context was a 403 of the cookie race, judged against the tokens this context was handed. */
  theCookieRace: TokensIssued['theCookieRace']
}

const ASKING_WHO_IS_READING = '/api/me'

/**
 * THE ONE FAULT THAT IS THE RUNNER'S AND NOT THE PAGE'S (PENDING, „Nestabilan e2e na runneru"): the machine changed its network while the stack
 * of a stage was coming up, and Chrome failed a request of the page with `net::ERR_NETWORK_CHANGED` (twice on 10.12.2026, `/assets/…` on the
 * journey and `/favicon-32.png` on the release), which Chrome also writes to the console as „Failed to load resource: net::ERR_NETWORK_CHANGED".
 * It is let through by its WHOLE text and by no pattern: any other code, `net::ERR_FAILED` or `net::ERR_CONNECTION_RESET` among them, and the
 * same words with anything added, are heard as before. It is let through and not made NOT MEASURED because the case that heard it measured
 * what it measures, and the request that failed is the machine's, not the portal's.
 */
export const theRunnersOwnNetwork = (text: string): boolean => text === 'net::ERR_NETWORK_CHANGED' || text === 'Failed to load resource: net::ERR_NETWORK_CHANGED'

export async function listen(context: BrowserContext): Promise<Ears> {
  const heard: Heard = { console: [], csp: [], server: [], failed: [] }
  const answered401 = new Map<string, number>()
  const written401: ConsoleMessage[] = []
  const written403: ConsoleMessage[] = []
  const answeredByTheRace = new Map<string, number>()
  const tokens = theTokensIssued()
  let loadings = 0
  let requests = 0

  context.on('request', () => {
    requests += 1
  })
  context.on('console', (message) => {
    if (message.type() === 'error') {
      const at = new URL(message.location().url || 'about:blank', 'http://unknown')

      if (at.pathname === ASKING_WHO_IS_READING && message.text().includes('401')) {
        written401.push(message)

        return
      }

      if (/ 403\b/.test(message.text())) {
        written403.push(message)

        return
      }

      if (theRunnersOwnNetwork(message.text())) {
        return
      }

      heard.console.push(`${message.text()} (${message.location().url})`)
    }
  })
  context.on('response', (response) => {
    const url = new URL(response.url())

    tokens.saw(response)

    if (response.status() === 403) {
      void tokens.theCookieRace(response).then((race) => {
        if (race) {
          answeredByTheRace.set(response.url(), (answeredByTheRace.get(response.url()) ?? 0) + 1)
        }
      })
    }

    if (response.status() >= 500) {
      heard.server.push(`${response.status()} ${response.request().method()} ${response.url()}`)
    }

    if (url.pathname === ASKING_WHO_IS_READING && response.status() === 401) {
      answered401.set(url.pathname, (answered401.get(url.pathname) ?? 0) + 1)
    }
  })
  context.on('requestfailed', (request) => {
    if (theRunnersOwnNetwork(request.failure()?.errorText ?? '')) {
      return
    }

    heard.failed.push(`${request.failure()?.errorText ?? 'failed'} ${request.method()} ${request.url()}`)
  })

  await context.exposeBinding('__heardAViolation', (_source, detail: string) => {
    heard.csp.push(detail)
  })
  await context.addInitScript(() => {
    document.addEventListener(
      'securitypolicyviolation',
      (event) => {
        const note = `${event.violatedDirective} blocked ${event.blockedURI || 'inline'} at ${event.sourceFile || document.location.href}`

        // @ts-expect-error the binding is put on the window by the context, and is not in the page's types
        void window.__heardAViolation(note)
      },
      true,
    )
  })

  return {
    aLoadingBegins: () => {
      loadings += 1
    },
    requestsSoFar: () => requests,
    theCookieRace: tokens.theCookieRace,
    heard: () => {
      /* THE VISITOR'S OWN 401 is let through as many times as pages were loaded, and only those that were
         answered with that very status; the rest are heard as the console errors they are. */
      const allowed = Math.min(loadings, answered401.get(ASKING_WHO_IS_READING) ?? 0)
      const left = written401.slice(allowed).map((message) => `${message.text()} (${message.location().url})`)
      const raced = new Map(answeredByTheRace)
      const refused = written403
        .filter((message) => {
          const unspent = raced.get(message.location().url) ?? 0

          if (unspent === 0) {
            return true
          }

          raced.set(message.location().url, unspent - 1)

          return false
        })
        .map((message) => `${message.text()} (${message.location().url})`)

      return { ...heard, console: [...heard.console, ...left, ...refused] }
    },
  }
}

/** The four ears said in one sentence each, or nothing when nothing was heard. */
export function whatWasHeard(heard: Heard): string[] {
  return [
    ...heard.console.map((one) => `console: ${one}`),
    ...heard.csp.map((one) => `csp: ${one}`),
    ...heard.server.map((one) => `server: ${one}`),
    ...heard.failed.map((one) => `failed: ${one}`),
  ]
}
