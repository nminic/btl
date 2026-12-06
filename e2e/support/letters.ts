/**
 * A TOKEN THE SERVER ISSUED, the way a person gets one: he registers with an address of his own and the
 * portal mails him a link that carries it. The link is read out of the letter the mail catcher holds, and
 * nothing is made up (ADL A33: the data of the suite is made through the portal's own routes).
 */
import { aFreshAddress, linksIn, theLetterTo } from './mailbox.ts'
import { Person } from './portal.ts'
import { register } from './seed.ts'
import { notMeasured, type State } from './stack.ts'

export async function aTokenTheServerIssued(state: State): Promise<string> {
  const email = aFreshAddress('token')
  const where = { day: state.day, backend: state.backend, mailbox: state.mailbox }
  const registered = await register(new Person(state.backend), where, email, 'E2eToken')

  if (registered.status !== 204) {
    throw notMeasured(`the registration that asks for a letter answered ${registered.status}: ${registered.text}`)
  }

  const [link] = linksIn(await theLetterTo(state.mailbox, email))
  const token = link === undefined ? null : new URL(link).searchParams.get('token')

  if (token === null || token === '') {
    throw notMeasured(`the letter to ${email} carries no token`)
  }

  return token
}
