/**
 * WHAT A ROUTE ANSWERED, FOR THE MESSAGE OF AN ASSERTION: read within five seconds, and never a thing a case waits on
 * until its own time runs out (PENDING, PR 899: after a 404 the process hung on `Get response body`, and a mutation
 * that should have been caught ended by TIMEOUT, which is NOT MEASURED, and not on its assertion). Held once for every
 * case that quotes an answer; `support/answers.test.ts` holds that no `expect` of the suite reads a body in its message
 * by itself.
 */
export async function whatItSaid(response: { text: () => Promise<string> }): Promise<string> {
  return Promise.race([response.text().catch(() => '(no body)'), new Promise<string>((resolve) => setTimeout(() => resolve('(no body read in 5 s)'), 5_000))])
}

/**
 * WHETHER A WRITE WAS REFUSED BY THE COOKIE RACE, which the portal answers by sending the write once more
 * (`frontend/src/pages/account/askTheServer.ts`), so a case waiting on the route's answer waits on the next one.
 *
 * <p>Read from the traces of CI runs 48811128472 and 49081130911: a browser holding no cookie sent `GET /api/me` and
 * `GET /api/countries` together, each was answered with another fresh `XSRF-TOKEN`, and the write left with the header of
 * one and the cookie of the other. So the mark is exactly that: a 403 whose request carried a cookie token, and a header
 * that is a token an EARLIER ANSWER of this browser really issued, and is not the cookie (PENDING, PR 928, low 2: the
 * mark was "a header that is not the cookie", which a header written wrong also is: a token decoded on the way out
 * (`a%2Bb` against `a+b`) or no header at all, and a case that skipped the only 403 of a real fault ended by its sixty
 * seconds, which reads as infrastructure and is not). A 403 whose header matches its cookie, that carried no cookie at
 * all, or whose header no answer issued, is a refusal the case must see, and is not this.
 *
 * <p><b>What it does not call a race, named:</b> a write that left with no header at all because no read had yet
 * produced a token. The portal sends that one again too (`askTheServer.ts`), but in a browser the read it waits on has
 * handed out the cookie before it returns, so the case is not one a stack produces; if it ever is, the case ends on
 * that 403 and says so, which is the measurement and not a timeout.
 */
export type Answered = {
  status: () => number
  request: () => { allHeaders: () => Promise<Record<string, string>> }
}

/** What the browser hands over of an answer that may have issued a token: its headers, which carry `set-cookie` joined by a line break. */
export type Issuing = { allHeaders: () => Promise<Record<string, string>> }

const TOKEN_COOKIE = 'XSRF-TOKEN='

export async function theCookieRace(response: Answered, issued: ReadonlySet<string>): Promise<boolean> {
  if (response.status() !== 403) {
    return false
  }

  const headers = await response.request().allHeaders()
  const carried = (headers.cookie ?? '')
    .split(';')
    .map((one) => one.trim())
    .find((one) => one.startsWith(TOKEN_COOKIE))
    ?.slice(TOKEN_COOKIE.length)
  const echoed = headers['x-xsrf-token']

  return carried !== undefined && echoed !== undefined && echoed !== carried && issued.has(echoed)
}

/**
 * THE TOKENS A BROWSER WAS HANDED, kept as the answers arrive, so that `theCookieRace` can ask whether a header is one of them.
 * `saw` is given every answer of a context (the ears of `listening.ts` give it theirs, and a case without ears hangs it on the
 * context with `watchTheTokensIssued`); `theCookieRace` waits for the reading of every answer seen so far before it judges, so an
 * answer that was still being read when the write's 403 came is not missed.
 */
export type TokensIssued = {
  saw: (response: Issuing) => void
  theCookieRace: (response: Answered) => Promise<boolean>
}

export function theTokensIssued(): TokensIssued {
  const issued = new Set<string>()
  const reading = new Set<Promise<void>>()

  return {
    saw: (response) => {
      const one: Promise<void> = response
        .allHeaders()
        .then((headers) => {
          for (const cookie of (headers['set-cookie'] ?? '').split('\n')) {
            if (cookie.startsWith(TOKEN_COOKIE)) {
              issued.add(cookie.slice(TOKEN_COOKIE.length).split(';')[0] ?? '')
            }
          }
        })
        .catch(() => undefined)
        .finally(() => reading.delete(one))

      reading.add(one)
    },
    theCookieRace: async (response) => {
      await Promise.all([...reading])

      return theCookieRace(response, issued)
    },
  }
}

/** The same, hung on a context that has no ears: every answer the context gets is seen. */
export function watchTheTokensIssued(context: { on: (event: 'response', handler: (response: Issuing) => void) => unknown }): TokensIssued {
  const tokens = theTokensIssued()

  context.on('response', tokens.saw)

  return tokens
}
