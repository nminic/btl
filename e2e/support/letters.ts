/**
 * A TOKEN THE SERVER ISSUED, the way a person gets one: he registers with an address of his own and the
 * portal mails him a link that carries it. The link is read out of the letter the mail catcher holds, and
 * nothing is made up (ADL A33: the data of the suite is made through the portal's own routes).
 */
import { aFreshAddress, linksIn, theLetterTo } from './mailbox.ts'
import { Person } from './portal.ts'
import { aConfirmedMember, register, thePasswordOfThisProcess } from './seed.ts'
import { notMeasured, type State } from './stack.ts'

export async function aTokenTheServerIssued(state: State): Promise<string> {
  const email = aFreshAddress('token')
  const where = { day: state.day, backend: state.backend, mailbox: state.mailbox }
  const registered = await register(new Person(state.backend), where, email, 'E2eToken')

  if (registered.status !== 204) {
    throw notMeasured(`the registration that asks for a letter answered ${registered.status}: ${registered.text}`)
  }

  return theTokenSentTo(state, email)
}

/** And the token of the link that goes to a NEW address (PDL P28b): a member asks to move his account there. */
export async function aTokenOfANewAddress(state: State): Promise<string> {
  const { person } = await aConfirmedMember({ day: state.day, backend: state.backend, mailbox: state.mailbox }, 'moving')
  const email = aFreshAddress('moved')
  const asked = await person.send('PUT', '/api/me/email', { email, password: thePasswordOfThisProcess() })

  if (asked.status !== 204) {
    throw notMeasured(`asking to move an address answered ${asked.status}: ${asked.text}`)
  }

  return theTokenSentTo(state, email)
}

async function theTokenSentTo(state: State, email: string): Promise<string> {
  const [link] = linksIn(await theLetterTo(state.mailbox, email))
  const token = link === undefined ? null : new URL(link).searchParams.get('token')

  if (token === null || token === '') {
    throw notMeasured(`the letter to ${email} carries no token`)
  }

  return token
}
