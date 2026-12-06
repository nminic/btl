/**
 * THE LETTERS THE PORTAL SENT, read off the mail catcher in the stack (Mailpit, its HTTP API).
 *
 * <p><b>A letter is picked by the one address it was sent to, never as „the latest"</b>: the seed sends
 * letters of its own into the same box in the same minutes, so the newest letter is somebody else's as
 * often as not, and a case that read it would be satisfied by another person's mail. Every case writes to
 * an address nobody else is given (`aFreshAddress`), and the letter must name exactly that address.
 */
import { randomUUID } from 'node:crypto'
import { notMeasured } from './stack.ts'

export type Letter = { to: string; subject: string; text: string }

/** An address on the suite's own domain that no other person of this run is given. */
export const aFreshAddress = (who: string) => `${who}-${randomUUID().slice(0, 8)}@btl-e2e.test`

/** How long the portal is given to hand a letter to the catcher. */
const A_LETTER_ARRIVES = 20_000

type Summary = { ID: string; To: { Address: string }[]; Subject?: string }

function summaries(read: unknown): Summary[] {
  if (typeof read !== 'object' || read === null || !('messages' in read) || !Array.isArray(read.messages)) {
    return []
  }

  return read.messages.filter(
    (one: unknown): one is Summary =>
      typeof one === 'object' && one !== null && 'ID' in one && 'To' in one && Array.isArray(one.To),
  )
}

/** The address the backend is told to write into its letters (compose.e2e.yml), outside the league's domain. */
export const THE_PORTAL_IN_A_LETTER = 'https://btl-e2e.test'

/**
 * The one letter sent to `address`, waited for; more than one is refused, since then it is not one.
 *
 * <p>`alreadyRead` is how many letters the address has had and a case has already taken (a member who
 * registered has had his confirmation letter), and the letter returned is then the newest one, the
 * (alreadyRead + 1)th. A count that is higher than that is refused, as it is for the first letter.
 */
export async function theLetterTo(mailbox: string, address: string, alreadyRead = 0): Promise<Letter> {
  const until = performance.now() + A_LETTER_ARRIVES
  const query = encodeURIComponent(`to:"${address}"`)

  while (performance.now() < until) {
    const found = summaries(await (await fetch(`${mailbox}/api/v1/search?query=${query}`)).json()).filter((one) =>
      one.To.some((to) => to.Address.toLowerCase() === address.toLowerCase()),
    )

    if (found.length > alreadyRead + 1) {
      throw new Error(`${found.length} letters were sent to ${address}, which was given to one person for ${alreadyRead + 1} letter(s): ${found.map((one) => one.Subject ?? one.ID).join(' | ')}`)
    }

    /* The newest of them: Mailpit lists the newest first. */
    const one = found.length === alreadyRead + 1 ? found[0] : undefined

    if (one !== undefined) {
      const read: unknown = await (await fetch(`${mailbox}/api/v1/message/${one.ID}`)).json()

      if (typeof read !== 'object' || read === null || !('Text' in read) || typeof read.Text !== 'string') {
        throw notMeasured(`the mail catcher answered letter ${one.ID} without its text`)
      }

      const subject = 'Subject' in read && typeof read.Subject === 'string' ? read.Subject : ''

      return { to: address, subject, text: read.Text }
    }

    await new Promise((resolve) => setTimeout(resolve, 250))
  }

  throw notMeasured(`no letter to ${address} reached the mail catcher in ${A_LETTER_ARRIVES / 1000} s`)
}

/** Every link a letter carries, in the order it carries them. */
export const linksIn = (letter: Letter) => [...letter.text.matchAll(/https?:\/\/[^\s<>"]+/g)].map((one) => one[0])
