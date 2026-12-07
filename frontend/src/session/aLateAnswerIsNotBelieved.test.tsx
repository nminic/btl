import { act, configure, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRole } from '../roles/useRole'
import { renderAt } from '../test/render'
import { answeredWith, did, forgetEveryCookie, serverThat } from '../test/serverAnswers'
import { SLOW } from '../test/slow'
import { setupUser } from '../test/user'
import { useSession } from './useSession'
import { HOW_LONG_THE_DOOR_WAITS } from './useTheServersSession'

/* Every wait of this file is given half of the time a case has, so a wait that never succeeds ends the
   case with the assertion's own words and not with the case's clock (`btl/CLAUDE.md`, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })

/**
 * THE ANSWER TO THE VISIT'S ONE `GET /api/me` THAT COMES BACK AFTER SOMEBODY HAS SIGNED IN OR OUT
 * (PENDING, security review of PR 888, low: „odbaciti odgovor ako je SignIn već predao osobu").
 *
 * <p>The question is sent when the portal is first drawn and is about whoever is at the keyboard THEN.
 * A slow server, on a second sign in on the same device, answers it after `SignIn` has handed over
 * somebody else, and an answer adopted at that point gave person B the role and the rights of person A
 * on the screen. The server refused every one of them, so nothing leaked; the screen drew them all the
 * same.
 *
 * <p><b>The axes, each with both of its states.</b> What happened between the question and the answer:
 * somebody signed in (answer dropped), somebody signed out (answer dropped), nobody did (answer
 * adopted). And when the answer lands: before the portal stopped waiting, or after the bound
 * (`HOW_LONG_THE_DOOR_WAITS`), which is adopted either way where nobody has decided who this is.
 *
 * <p><b>A and B differ on every field the screen draws</b>: A is a superadmin with no member number, B
 * is a competitor who has one, so an answer adopted from the wrong one shows in the role and in the
 * arm of the session both.
 */

/** Whoever is at the keyboard when the portal is first drawn, as the held answer names them. */
const A = { role: 'superadmin', account: 3 }
/** Whoever signs in on the same device while that answer is still on its way. */
const B = { role: 'competitor', account: 7, member: { memberNumber: '000012' } }

const B_ADDRESS = 'drugi@primer.rs'
/** Obviously a test and not anybody's password. Nothing here is a real value. */
const PASSWORD = 'ovo-je-probna-lozinka-123'

let server: { stop: () => void } | null = null
/** What the server holds once a session is open, or nothing. */
let holder: typeof B | null = null
let deliverTheHeldAnswer: () => void = () => undefined

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

/**
 * A server whose FIRST `GET /api/me` is the visit's question and does not come back until a case lets
 * it, and answers A when it does. Every other `GET /api/me` is a question put by a screen and is
 * answered at once by whoever the session belongs to, which is nobody until `/api/sign-in` opens one
 * for B.
 */
function aServerWhoseFirstAnswerIsLate(): void {
  let asked = 0
  let held: (answer: Response) => void = () => undefined
  const heldAnswer = new Promise<Response>((resolve) => {
    held = resolve
  })

  deliverTheHeldAnswer = () => held(json(A))
  holder = null

  server = serverThat((path) => {
    if (path === '/api/me') {
      asked += 1

      if (asked === 1) {
        return heldAnswer
      }

      return holder === null ? answeredWith(401) : json(holder)
    }

    if (path === '/api/sign-in') {
      holder = B

      return did()
    }

    if (path === '/api/sign-out') {
      holder = null

      return did()
    }

    return path.startsWith('/api') ? answeredWith(404) : null
  })
}

/** What the portal is holding, for the facts no screen draws: the role, and who the session names. */
function Probe() {
  const { role, become } = useRole()
  const { signedIn, signOut } = useSession()
  const named =
    signedIn === null
      ? 'nobody'
      : signedIn.as === 'member'
        ? `member ${signedIn.memberNumber}`
        : 'account'

  return (
    <>
      <span data-testid="who">{`${role} / ${named}`}</span>
      {/* What the account menu does, pressed from here: the header offers nobody a menu until the
          server has said who is reading, and in these cases it has not. */}
      <button
        type="button"
        onClick={() => {
          signOut()
          become('visitor')
        }}
      >
        Probna odjava
      </button>
    </>
  )
}

const AS_A = 'superadmin / account'
const AS_B = 'competitor / member 000012'
const AS_NOBODY = 'visitor / nobody'

/** Lets a held answer be read and acted on: a real wait, because the body is read off a stream. */
async function letItLand(): Promise<void> {
  deliverTheHeldAnswer()
  await act(async () => {
    await new Promise((done) => setTimeout(done, 150))
  })
}

async function signInAsB(): Promise<void> {
  const user = setupUser()

  await user.type(await screen.findByLabelText('Adresa elektronske pošte'), B_ADDRESS)
  await user.type(screen.getByLabelText('Lozinka'), PASSWORD)
  await user.click(screen.getByRole('button', { name: 'Prijavi se' }))
}

beforeEach(() => {
  forgetEveryCookie()
  document.cookie = 'XSRF-TOKEN=imam'
})

afterEach(() => {
  server?.stop()
  server = null
  holder = null
  forgetEveryCookie()
})

describe("an answer to the visit's question that lands after somebody was handed over", () => {
  it('is dropped when somebody else signed in meanwhile, and the screen stays with him', { timeout: SLOW }, async () => {
    aServerWhoseFirstAnswerIsLate()
    renderAt('/sr/prijava', 'visitor', null, undefined, null, <Probe />)

    await signInAsB()
    await waitFor(() => expect(screen.getByTestId('who')).toHaveTextContent(AS_B))

    await letItLand()

    expect(screen.getByTestId('who')).toHaveTextContent(AS_B)
  })

  it('is dropped when the reader signed out meanwhile, and he stays signed out', { timeout: SLOW }, async () => {
    aServerWhoseFirstAnswerIsLate()
    const user = setupUser()

    renderAt('/sr/prijava', 'visitor', null, undefined, null, <Probe />)
    await signInAsB()
    await waitFor(() => expect(screen.getByTestId('who')).toHaveTextContent(AS_B))

    await user.click(screen.getByRole('button', { name: 'Probna odjava' }))
    await waitFor(() => expect(screen.getByTestId('who')).toHaveTextContent(AS_NOBODY))

    await letItLand()

    expect(screen.getByTestId('who')).toHaveTextContent(AS_NOBODY)
  })
})

describe("an answer to the visit's question that lands after the only handover was a sign out", () => {
  it('is dropped, and the reader who was there when it was asked stays signed out', { timeout: SLOW }, async () => {
    /* Nobody signs IN here: the member was at the keyboard from the first paint (the development
       switch), and the one thing that moves the count is the way out. A case that signed somebody in
       first would be moved by the sign in alone and could not tell whether the sign out counts. */
    aServerWhoseFirstAnswerIsLate()
    const user = setupUser()

    renderAt('/sr', 'competitor', '000007', undefined, null, <Probe />)
    expect(screen.getByTestId('who')).toHaveTextContent('competitor / member 000007')

    await user.click(screen.getByRole('button', { name: 'Probna odjava' }))
    expect(screen.getByTestId('who')).toHaveTextContent(AS_NOBODY)

    await letItLand()

    expect(screen.getByTestId('who')).toHaveTextContent(AS_NOBODY)
  })
})

describe("an answer to the visit's question that lands where nobody was handed over", () => {
  it('is adopted when it comes before the portal stops waiting', { timeout: SLOW }, async () => {
    aServerWhoseFirstAnswerIsLate()
    renderAt('/sr', 'visitor', null, undefined, null, <Probe />)

    await letItLand()

    await waitFor(() => expect(screen.getByTestId('who')).toHaveTextContent(AS_A))
  })

  describe('after the bound', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('is adopted all the same, because the bound ends the waiting and not the question', async () => {
      aServerWhoseFirstAnswerIsLate()
      renderAt('/sr', 'visitor', null, undefined, null, <Probe />)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(HOW_LONG_THE_DOOR_WAITS)
      })
      expect(screen.getByTestId('who')).toHaveTextContent(AS_NOBODY)

      deliverTheHeldAnswer()
      await vi.waitFor(() => expect(screen.getByTestId('who')).toHaveTextContent(AS_A))
    })
  })
})
