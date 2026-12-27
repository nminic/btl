/**
 * WHOSE REQUESTS ARE WHOSE, AND WHERE THE DOOR OF A SCREEN AND THE ANSWER OF THE SERVER PART (A1, `doors.e2e.ts`).
 *
 * <p>Pure, so the guard (`attribution.test.ts`) measures it without a stack.
 *
 * <p><b>A request belongs to the address the page ENDED on, and not to the address it was opened at.</b> The hub
 * of the administration (`/sr/administracija`) had no content until 27.12.2026: it sent everybody on to the first queue
 * that had something waiting, which for the superadmin was the payments, and the payments screen asked for
 * `/api/statements/lines`. (He is opened the panel there since then, and a moderator is still sent on.) A moderator with another right is sent to a record of his own, never to the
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
 * AN ANSWER THE OWNER ALLOWED TO PART FROM THE DOOR OF ONE SCREEN, for one request of that screen, and for nobody else.
 *
 * <p>It is narrow on purpose: one address, one request, and only the one way the owner decided, which is a signed-in
 * person with the door shut who is answered 200 where 404 is owed, or, where `door` says so, a moderator with the door
 * open who is answered 404 where 200 is owed. A request of the same screen that is not this one,
 * this request at another screen, and a visitor who is answered 200 where 401 is owed, are still parts.
 */
export type Allowed = { address: string; request: string; reason: string; door: 'shut' | 'open' }

/**
 * THE EXCEPTIONS OF A1, for two reasons. The first, from the owner's decision of 20.12.2026 on the screen „Događaji” (PDL, block
 * „ODLUKE 20.12.2026, vlasnik, Događaji faza 1, PR 941”, (i)): „Ekran broji komentare preko iste rute `/api/comments`
 * koju čita strana događaja svakog člana, bez posebne rute; savetodavni e2e test koji traži 404 za rute zatvorenog
 * ekrana dobija izuzetak sa tim razlogom”. The route is read by the page of an event of every member and of every
 * moderator, so it answers them 200 whether or not the door of this screen is shut to them.
 *
 * <p>The second, from the decision of 27.12.2026 (PDL, „Početni panel administracije se pravi po nacrtu”): one address leads
 * two people to two places. The administrator is drawn the panel there, whose routes answer him alone, and a moderator is let
 * through the same door only to be sent on to his own work, so his page never asks for them and the server owes him 404.
 *
 * <p>The third, from the same decision and from PDL P21 („interne beleške o članu vidljive samo administraciji”): the screen
 * „Takmičari” is a moderator's as well, and the notes about a competitor are the administrator's alone, so his screen draws no
 * mark of them and never asks (`Roster.tsx`), and the server owes him 404.
 */
export const ALLOWED: readonly Allowed[] = [
  {
    address: 'administracija/dogadjaji',
    request: '/api/comments',
    door: 'shut',
    reason: 'the count of the comments is read over the route the page of an event reads for every member (owner, 20.12.2026, PR 941, (i))',
  },
  {
    address: 'administracija',
    request: '/api/panel/season',
    door: 'open',
    reason: 'the panel is drawn to the administrator alone, and a moderator who opens the same address is sent on to his own work (owner, 27.12.2026)',
  },
  {
    address: 'administracija',
    request: '/api/panel/notes',
    door: 'open',
    reason: 'a block of the same panel: the notes about a competitor are read by the administrator alone (owner, 27.12.2026)',
  },
  {
    address: 'administracija/takmicari',
    request: '/api/roster/notes',
    door: 'open',
    reason: 'the notes about a competitor are read by the administrator alone, on a screen a moderator with the right opens without them (PDL P21)',
  },
  {
    address: 'administracija',
    request: '/api/panel/mail',
    door: 'open',
    reason: 'the panel is drawn to the administrator alone, and a moderator who opens the same address is sent on to his own work (owner, 27.12.2026)',
  },
  {
    address: 'administracija',
    request: '/api/panel/health',
    door: 'open',
    reason: 'the health of the system is a block of the same panel, drawn to the administrator alone (owner, 27.12.2026)',
  },
]

function isAllowed(allowed: readonly Allowed[], role: string, address: string, request: string, signedIn: boolean, doorIsOpen: boolean, answered: number): boolean {
  const door = doorIsOpen ? 'open' : 'shut'

  return (
    signedIn &&
    (doorIsOpen ? role === 'moderator' && answered === 404 : answered === 200) &&
    allowed.some((one) => one.door === door && one.address === address && (request === one.request || request.startsWith(`${one.request}?`)))
  )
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
  allowed: readonly Allowed[] = [],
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

      if (answered !== owed && !isAllowed(allowed, role, address, request, signedIn, open, answered)) {
        parted.push(`/sr/${address} is ${open ? 'open' : 'shut'} to ${role}, and ${request} answers ${answered} instead of ${owed}`)
      }
    }
  }

  return parted
}
