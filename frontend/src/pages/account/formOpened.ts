/**
 * WHEN THE REGISTRATION FORM WAS OPENED, in the server's own words (`RegistrationFormApi`, owner,
 * 27.12.2026, „Uradi korak 1"). The screen asks when it draws the form and sends the answer back with
 * what was typed; the server measures the time from it, so nothing here reads the reader's clock.
 */
const ASKED_AT = '/api/registration/form'

/**
 * The stamp, or an empty one where it could not be had. Empty is not a fault of its own: the server
 * answers it by asking for the form to be opened again, and the screen then asks here once more.
 */
export async function whenTheFormWasOpened(): Promise<string> {
  try {
    const answer = await fetch(ASKED_AT)
    const body: unknown = await answer.json()
    const said: unknown = Reflect.get(Object(body), 'formOpened')

    return typeof said === 'string' ? said : ''
  } catch {
    return ''
  }
}
