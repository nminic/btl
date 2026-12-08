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
