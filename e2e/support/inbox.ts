/**
 * WHAT A MEMBER'S INBOX HOLDS, AS THE SERVER ANSWERS HIM AND AS HIS HEADER COUNTS IT (M1, `inbox.e2e.ts`, and the
 * notices of T1 and T2, `teams.e2e.ts`).
 *
 * <p>Every line is read from `GET /api/inbox` asked with the member's own session, so a case asserts what THIS member
 * is served and never what the table holds: a notice the server addresses to the whole league is served to every
 * member, and a case about one member's notice reads a third member's inbox to tell the two apart.
 */
import { expect, type Page } from '@playwright/test'
import type { Person } from './portal.ts'
import { literally } from './reading.ts'
import { notMeasured } from './stack.ts'
import { counted, words } from './words.ts'

/** One message as `GET /api/inbox` serves it, the fields these cases read. */
export type Line = { id: number; from: string; subject: string; body: string; read: boolean }

function isLine(one: unknown): one is Line {
  return (
    typeof one === 'object' &&
    one !== null &&
    'id' in one &&
    typeof one.id === 'number' &&
    'subject' in one &&
    typeof one.subject === 'string' &&
    'read' in one &&
    typeof one.read === 'boolean'
  )
}

/** Every message the member is served, in the order the route serves them, newest first. */
export async function hisInbox(person: Person): Promise<Line[]> {
  const answer = await person.send('GET', '/api/inbox')

  if (answer.status !== 200) {
    throw notMeasured(`GET /api/inbox answered ${answer.status}: ${answer.text.slice(0, 200)}`)
  }

  const read: unknown = answer.json()

  return (Array.isArray(read) ? read : []).filter(isLine).map((one) => ({ ...one, from: String(one.from ?? ''), body: String(one.body ?? '') }))
}

/** How many of the member's messages are unread, by the route. */
export const unreadOf = async (person: Person) => (await hisInbox(person)).filter((one) => !one.read).length

/** The messages of the member whose subject or body holds a text a case wrote, which is the case's own record. */
export const holding = (lines: Line[], text: string) => lines.filter((one) => one.subject.includes(text) || one.body.includes(text))

/** The button of the header that opens the inbox, which carries the count of unread messages in its name. */
export const theEnvelope = (page: Page) => page.getByRole('button', { name: new RegExp(`^${literally(words('shell.openMessages'))}`) })

/** That the envelope of the header says exactly `count` unread, in the words the portal says it with. */
export async function theEnvelopeSays(page: Page, count: number, why: string) {
  await expect(theEnvelope(page), why).toHaveAccessibleName(`${words('shell.openMessages')}, ${counted('shell.unread', count)}`, { timeout: 15_000 })
}
