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
 * one and the cookie of the other. So the mark is exactly that: a 403 whose request carried a cookie token and a header
 * that is not it. A 403 whose header matches its cookie, or that carried no cookie at all, is a refusal the case must
 * see, and is not this.
 */
export async function theCookieRace(response: {
  status: () => number
  request: () => { allHeaders: () => Promise<Record<string, string>> }
}): Promise<boolean> {
  if (response.status() !== 403) {
    return false
  }

  const headers = await response.request().allHeaders()
  const carried = (headers.cookie ?? '')
    .split(';')
    .map((one) => one.trim())
    .find((one) => one.startsWith('XSRF-TOKEN='))
    ?.slice('XSRF-TOKEN='.length)

  return carried !== undefined && carried !== headers['x-xsrf-token']
}
