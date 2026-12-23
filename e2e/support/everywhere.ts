/**
 * EVERY PUBLIC SCREEN, READ AS ONE READER SEES IT: what the page draws and what the server handed the page to draw it
 * with, for N12, D8 and E5 (predlog e2e: „posledica mora da stigne na svaki javni ekran").
 *
 * <p><b>Not a list of screens.</b> The addresses are the router's own (`readTheRouter`, `routes.ts` run as it is) that a
 * visitor opens (`THE_VISITOR_OPENS`, whose floor in both directions is `addresses.test.ts`), so a public screen added to
 * the router is read here on the day it is added. Each `:value` of an address is filled from the `Filling` the case hands
 * over: the member's number, the event and its date are the CASE's records, and `liga/:slug` and `tim/:slug` are the
 * SEED's league and team (`state.facts`), which no case of N12, D8 or E5 deletes (PENDING, PR 904: this sentence said
 * „never of the seed"). A `:value` this file does not know stops the case with its name (`NOT MEASURED`): a new kind of
 * public address asks somebody which record it should be opened for, instead of being skipped.
 *
 * <p><b>What a screen „says" is two things</b>, because a name can stand on a page in either: the text the page draws
 * (its body, links' addresses included, since a link to a profile carries the member's number and nothing in the text
 * may), and the body of every answer of `/api` the page asked for while it was opened. A name the server still serves
 * and the screen happens not to draw is still served to whoever asks. <b>The drawn part is also kept apart</b>
 * (`Read.drawn`), because the menu of the account asks for the whole `/api/competitors` on every screen of a reader who
 * is signed in, so every name of the league „stands" on every screen through that body: what a screen must DRAW is asked
 * of `drawn` alone (PENDING, PR 904, medium 2).
 *
 * <p><b>One boundary, named:</b> `tim/:slug` is read only where the seed made a team, which is only on a day the window
 * a team may be made (`A_TEAM_MAY_BE_MADE_ON`); elsewhere it is left out and the case says so in `unread`.
 */
import type { Browser, Response } from '@playwright/test'
import { A_VERSION, THE_VISITOR_OPENS, readTheRouter } from './addresses.ts'
import { aVisitorWith, open, type Visit } from './opening.ts'
import { notMeasured, type State } from './stack.ts'

/** The records of a case each `:value` of a public address is opened with. */
export type Filling = { memberNumber: string; event: string; date: string; league: string; team?: string }

/** One public screen, read: its address as the router writes it, the address opened, everything it said, and the part of it the page drew. */
export type Read = { path: string; address: string; landed: string; said: string; drawn: string }

/** What one reader read on every public screen, and the screens that could not be opened for this case, with why. */
export type Everywhere = { read: Read[]; unread: string[] }

/** The value of one `:value` of an address, from the case's records, or why it has none. */
function valueOf(part: string, first: string, filling: Filling): string | undefined {
  if (part === ':memberNumber') {
    return filling.memberNumber
  }

  if (part === ':date') {
    return filling.date
  }

  if (part === ':code') {
    return 'e2ecode'
  }

  if (part === ':slug' && first === 'kalendar') {
    return filling.event
  }

  if (part === ':slug' && first === 'liga') {
    return filling.league
  }

  if (part === ':slug' && first === 'tim') {
    return filling.team
  }

  if (first === 'ranije-verzije') {
    return A_VERSION[part]
  }

  throw notMeasured(`the public address with ${part} after /${first} is one this reader does not know which record of a case to open with`)
}

/** The public addresses of the router, each filled with the case's records, and those that cannot be. */
export function thePublicAddresses(state: State, filling: Filling): { at: { path: string; address: string }[]; unread: string[] } {
  const router = readTheRouter()
  const at: { path: string; address: string }[] = []
  const unread: string[] = []

  for (const path of router.all.filter((one) => THE_VISITOR_OPENS.includes(one))) {
    const parts = path.split('/')
    const filled = parts.map((part) => (part.startsWith(':') ? valueOf(part, parts[0] ?? '', filling) : part))

    if (filled.some((one) => one === undefined)) {
      unread.push(`/sr/${path}: the case has no record for it on ${state.day}`)
      continue
    }

    at.push({ path, address: `${state.portal}/sr${path === '' ? '' : `/${filled.join('/')}`}` })
  }

  return { at, unread }
}

/** The answers of `/api` a page asked for, each one's body read within five seconds and never waited on longer. */
function theAnswersOf(visit: Visit): { taken: () => Promise<string[]>; forget: () => void } {
  let pending: Promise<string>[] = []

  visit.page.on('response', (response: Response) => {
    if (new URL(response.url()).pathname.startsWith('/api/')) {
      pending.push(
        Promise.race([
          response.text().catch(() => ''),
          new Promise<string>((resolve) => setTimeout(() => resolve(''), 5_000)),
        ]),
      )
    }
  })

  return {
    taken: async () => Promise.all(pending),
    forget: () => {
      pending = []
    },
  }
}

/**
 * EVERY PUBLIC SCREEN, AS THE READER OF `session` READS IT (nobody when it is undefined), opened for the records of
 * the case, and `also` beside them: addresses of the same screens opened for another record (a third member's profile).
 */
export async function whatEveryPublicScreenSays(browser: Browser, state: State, session: string | undefined, filling: Filling, also: { path: string; address: string }[] = []): Promise<Everywhere> {
  const { at, unread } = thePublicAddresses(state, filling)
  const visit = await aVisitorWith(browser, state, session)
  const answers = theAnswersOf(visit)
  const read: Read[] = []

  try {
    for (const one of [...at, ...also]) {
      answers.forget()
      await open(visit, one.address)

      const drawn = await visit.page.evaluate(() => {
        const links = [...document.querySelectorAll('a')].map((link) => link.getAttribute('href') ?? '')

        return `${document.body.innerText}\n${links.join('\n')}`
      })

      read.push({ ...one, landed: new URL(visit.page.url()).pathname, said: `${drawn}\n${(await answers.taken()).join('\n')}`, drawn })
    }
  } finally {
    await visit.context.close()
  }

  return { read, unread }
}

/** Whether a text holds a member number on its own, and not as a part of a longer run of digits. */
export const holdsTheNumber = (said: string, memberNumber: string) => new RegExp(`(?<![0-9])${memberNumber}(?![0-9])`).test(said)

/** The addresses, of those read, on which a text stands. */
export const whereItStands = (everywhere: Everywhere, holds: (said: string) => boolean) => everywhere.read.filter((one) => holds(one.said)).map((one) => one.address)

/** The addresses, of those read, whose page DRAWS a text, the bodies of the answers left aside. */
export const whereItIsDrawn = (everywhere: Everywhere, holds: (drawn: string) => boolean) => everywhere.read.filter((one) => holds(one.drawn)).map((one) => one.address)
