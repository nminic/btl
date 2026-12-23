/**
 * WHAT AN ANSWER OF THE SERVER HAS TO BE BEFORE A SCREEN MAY DRAW IT, written once per answer and read off the value.
 *
 * <p>The answers of the names in `data/client.ts` are believed as they come, which is one named assertion for all of
 * them. An address with a value in it (a page, a version, the history of one price) is none of those names, and what it answers is
 * narrowed here instead: an answer that is not what the screen draws from is no answer, and the screen says it cannot
 * load. Each guard asks one question, so a shape is a list of them and never a chain of conditions.
 */
export type Is<T> = (said: unknown) => said is T

/** What a guard lets through. */
export type Of<G> = G extends Is<infer T> ? T : never

export const isText: Is<string> = (said) => typeof said === 'string'

export const isNumber: Is<number> = (said) => typeof said === 'number'

export const isFlag: Is<boolean> = (said) => typeof said === 'boolean'

export function isNullOr<T>(is: Is<T>): Is<T | null> {
  return (said): said is T | null => said === null || is(said)
}

export function isListOf<T>(is: Is<T>): Is<T[]> {
  return (said): said is T[] => Array.isArray(said) && said.every((one) => is(one))
}

export function isOneOf<const T extends readonly string[]>(words: T): Is<T[number]> {
  return (said): said is T[number] => words.some((word) => word === said)
}

export function isRecordOf<F extends Record<string, Is<unknown>>>(fields: F): Is<{ [K in keyof F]: Of<F[K]> }> {
  return (said): said is { [K in keyof F]: Of<F[K]> } =>
    typeof said === 'object' &&
    said !== null &&
    Object.entries(fields).every(([name, is]) => is(Reflect.get(said, name)))
}

/** One read of an address that may name nothing: what stands there, `found: null` where the server says that nothing does,
 *  and null for a read that did not come through. Told apart because the one is a page that does not exist and the other a
 *  page to be asked for again. */
export async function lookedUp<T>(address: string, is: Is<T>): Promise<{ found: T | null } | null> {
  try {
    const answer = await fetch(address)

    if (answer.status === 404) {
      return { found: null }
    }

    const said: unknown = answer.ok ? await answer.json() : null

    return is(said) ? { found: said } : null
  } catch {
    return null
  }
}

/** One read of an address, or null for everything that is not an answer of that shape: no connection, a refusal, a body
 *  that is not JSON or is another record. */
export async function readAs<T>(address: string, is: Is<T>): Promise<T | null> {
  try {
    const answer = await fetch(address)
    const said: unknown = answer.ok ? await answer.json() : null

    return is(said) ? said : null
  } catch {
    return null
  }
}
