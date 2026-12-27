/**
 * WHEN THE REGISTRATION FORM WAS OPENED, in the server's own words (`RegistrationFormApi`, owner,
 * 27.12.2026, „Uradi korak 1"). The screen asks when it draws the form and sends the answer back with
 * what was typed; the server measures the time from it, so nothing here reads the reader's clock.
 */
const ASKED_AT = '/api/registration/form'

/** How long the server is given to say it. A request left unanswered must not hold a press for ever. */
const WAITED_FOR = 10_000

/**
 * How long a stamp just fetched is held before anything is sent with it: the server takes nothing sooner
 * than three seconds after it handed the stamp out (`FormStamp.SHORTEST`, held to this number by
 * `formOpened.test.ts`), and the tenth over is for a timer that fires early.
 */
export const OLD_ENOUGH = 3_100

/**
 * The stamp, or an empty one where it could not be had, which includes a server that has not answered in
 * time. The WAITING is bounded and the request is left alone (the shape of `session/useTheServersSession.ts`):
 * a read is asked with its address and nothing else, since a `fetch` with settings belongs to
 * `askTheServer` alone (`theLockIsSaid.test.ts`).
 */
export function whenTheFormWasOpened(): Promise<string> {
  return new Promise((said) => {
    const bound = setTimeout(said, WAITED_FOR, '')

    void theServersWord().then((stamp) => {
      clearTimeout(bound)
      said(stamp)
    })
  })
}

/**
 * <p><b>Every asking has an address of its own</b> (review of PR 1075, 27.12.2026). A request left
 * unanswered is not called off above, and Chrome holds a second request for the SAME address behind
 * the first one until that is answered, so every later press ran out of time without its question
 * ever leaving the browser. The number says nothing about anybody and the server does not read it;
 * it is drawn and not counted so that two tabs do not count alike.
 */
async function theServersWord(): Promise<string> {
  try {
    const answer = await fetch(`${ASKED_AT}?${Math.random().toString(36).slice(2)}`)
    const body: unknown = await answer.json()
    const said: unknown = Reflect.get(Object(body), 'formOpened')

    return typeof said === 'string' ? said : ''
  } catch {
    return ''
  }
}

/** Waits for as long as a stamp has to be held before anything is sent with it. */
export function untilOldEnough(): Promise<void> {
  return new Promise((passed) => setTimeout(passed, OLD_ENOUGH))
}

/** A new stamp, handed back only once the server will take it; an empty one at once. */
export async function aStampOldEnough(): Promise<string> {
  const stamp = await whenTheFormWasOpened()

  if (stamp !== '') {
    await untilOldEnough()
  }

  return stamp
}
