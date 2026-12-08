import { useSession } from '../session/useSession'

/**
 * WHAT THE SESSION HOLDS, AND A WAY OUT OF IT, drawn beside a screen (`renderAt`'s last argument).
 *
 * <p>For the cases about an answer to `GET /api/me` that lands after the reader has gone: nothing on the
 * screen under test says who the session names, and „Probna odjava" does what the account menu does to the
 * session and nothing else, so the screen under test stays mounted and the answer lands on it.
 */
export function SignOutProbe() {
  const { signedIn, signOut } = useSession()

  return (
    <>
      <span data-testid="the-session">
        {signedIn === null ? 'nobody' : signedIn.as === 'member' ? `member ${signedIn.memberNumber}` : 'account'}
      </span>
      <button type="button" onClick={signOut}>
        Probna odjava
      </button>
    </>
  )
}
