/**
 * WHOSE REQUESTS ARE WHOSE, AND WHERE THE DOOR OF A SCREEN AND THE ANSWER OF THE SERVER PART (A1, `doors.e2e.ts`).
 *
 * <p>Pure, so the guard (`attribution.test.ts`) measures it without a stack.
 *
 * <p><b>A request belongs to the address the page ENDED on, and not to the address it was opened at.</b> The hub
 * of the administration (`/sr/administracija`) has no content: it sends on to the first queue that has
 * something waiting, which for the superadmin is the payments, and the payments screen asks for
 * `/api/statements/lines`. A moderator with another right is sent to a record of his own, never to the
 * payments, so that request is not his screen's. Pinned to the hub, the same request was asked of him with the
 * hub's door open, and the server answered 404 as it owes (ADL A8), which read as a part between the door
 * and the server and was none (PR 885, run of 07.12.2026).
 */

/** What the superadmin's page asked for while it was on an address, and the address it ended on. */
export type Visit = { address: string; endedAt: string; own: string[] }

export type Entry = { address: string; own: string[] }

/** The administrative address a pathname of the portal stands for, `administracija/uplate` for `/sr/administracija/uplate/`. */
export const addressOf = (pathname: string): string => pathname.replace(/^\/sr\//, '').replace(/\/$/, '')

/**
 * The entries to measure: one for every address visited, with the requests of the pages that ENDED on it.
 * An address a page was sent to that nobody opened on its own gets an entry, so what it asked for is still measured.
 */
export function attribute(visits: Visit[]): Entry[] {
  const entries = new Map<string, Set<string>>()

  for (const { address, endedAt, own } of visits) {
    if (!entries.has(address)) {
      entries.set(address, new Set())
    }

    const kept = entries.get(endedAt) ?? new Set<string>()

    for (const request of own) {
      kept.add(request)
    }

    entries.set(endedAt, kept)
  }

  return [...entries].map(([address, own]) => ({ address, own: [...own] }))
}

/** What the requests of a page came to once each was asked of a visitor: the screen's own, and the ones that hide themselves. */
export type Sorted = { own: string[]; hiding: { request: string; status: number }[] }

/**
 * Which of the requests a page made are gated, by what a VISITOR is answered when he asks the same.
 *
 * <p><b>A 401 is the only answer that says „this is not public" in the way the portal owes it</b> (ADL A8:
 * somebody not signed in is refused with 401, and a signed-in person who lacks the right with 404). A request
 * the superadmin's page made and a visitor is answered 404 or 403 is a route that hides itself from a visitor,
 * which A8 forbids, and it used to leave the measurement without a word: only the 401s were kept, so a gated
 * route that answered the visitor with another number was dropped for every role (PR 885, review). It is
 * reported as `hiding`, and the case that holds the whole of A1 expects none. A 200 is public, and says
 * nothing of any door.
 *
 * <p>What the page asked for before the address was opened (`baseline`) is not the address's own.
 */
export async function sortTheRequests(
  asked: Iterable<string>,
  baseline: ReadonlySet<string>,
  answerToAVisitor: (request: string) => Promise<number>,
): Promise<Sorted> {
  const sorted: Sorted = { own: [], hiding: [] }

  for (const request of asked) {
    if (baseline.has(request)) {
      continue
    }

    const status = await answerToAVisitor(request)

    if (status === 401) {
      sorted.own.push(request)
    } else if (status === 403 || status === 404) {
      sorted.hiding.push({ request, status })
    }
  }

  return sorted
}

/** The status the server owes a role at a request the screen makes, given whether the door of the screen is open to him. */
export function whatTheServerOwes(signedIn: boolean, doorIsOpen: boolean): number {
  return doorIsOpen ? 200 : signedIn ? 404 : 401
}

/**
 * Where the door of an address and the answer of the server to what the address asks for part, for one role.
 * `doorIsOpen` opens the address as the role, `answer` asks the server for a request as the role.
 */
export async function wherePart(
  role: string,
  signedIn: boolean,
  entries: Entry[],
  doorIsOpen: (address: string) => Promise<boolean>,
  answer: (request: string) => Promise<number>,
): Promise<string[]> {
  const parted: string[] = []

  for (const { address, own } of entries) {
    const open = await doorIsOpen(address)

    if ((role === 'visitor' || role === 'standing') && open) {
      parted.push(`/sr/${address} is open to ${role}, and needs.ts shuts every address of administration to anybody who is not staff`)
    }

    if (role === 'superadmin' && !open) {
      parted.push(`/sr/${address} is shut to the superadmin`)
    }

    for (const request of own) {
      const answered = await answer(request)
      const owed = whatTheServerOwes(signedIn, open)

      if (answered !== owed) {
        parted.push(`/sr/${address} is ${open ? 'open' : 'shut'} to ${role}, and ${request} answers ${answered} instead of ${owed}`)
      }
    }
  }

  return parted
}
