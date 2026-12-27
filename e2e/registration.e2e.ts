/**
 * N1 AND N6, THE TWO WAYS A PERSON GETS A SESSION THROUGH A LETTER: REGISTERING, AND FORGETTING THE PASSWORD.
 *
 * <p>Each is one walk through every layer at once: the form, the CSRF token, nginx and its limits, the mail
 * the server writes with an address of its own, and the screen that reads the link. The letter is picked by the
 * one address the case wrote to, never as „the latest" (`support/mailbox.ts`), and the link in it is opened
 * only after the letter has been held to name the address the backend was given (compose.e2e.yml).
 *
 * <p><b>What is spent at the door of nginx:</b> N1 sends ONE registration through it (the suite's other case
 * that does, in `stack.e2e.ts`, sends one more: two of the four the zone lets in), and each of the two walks
 * signs in ONCE through the form, spaced by `support/signingIn.ts`. Everything else the two need (the member
 * N6 forgets the password of, and the decoy) is made straight on the backend, the way the seed does.
 */
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { aFreshAddress, linksIn, theLetterTo, THE_PORTAL_IN_A_LETTER } from './support/mailbox.ts'
import { whatWasHeard } from './support/listening.ts'
import { aVisitor, open } from './support/opening.ts'
import { Person } from './support/portal.ts'
import { AS_LONG_AS_A_PERSON_NEEDS, aConfirmedMember, signIn } from './support/seed.ts'
import { theAccountMenu, theFormSignsIn, whoTheMenuSays } from './support/signingIn.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { words } from './support/words.ts'

const day = theDay()

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

/** A password for one case only, which no list of leaked ones is likely to hold. */
const aPasswordOfMyOwn = () => `E2e-${randomBytes(12).toString('hex')}`

/** Thirty years before the day of the run, typed the way the date box takes it (`ddmmyyyy`). */
const bornThirtyYearsBefore = (on: string) => `${on.slice(8, 10)}${on.slice(5, 7)}${Number(on.slice(0, 4)) - 30}`

/** What a member has been written to by the time he is confirmed: the letter that confirms the address and the one with the data to pay the membership (measured: its subject is the one of the payment letter). */
const AFTER_CONFIRMING = 2

const where = () => ({ day: state.day, backend: state.backend, mailbox: state.mailbox })

/** The one link of a letter, held to name the stack's own address first and only then pointed at the stack. */
function theLinkOf(letter: Parameters<typeof linksIn>[0]): URL {
  const [link, ...more] = linksIn(letter)

  expect(more, 'the letter carries more than one link').toEqual([])

  if (link === undefined) {
    throw notMeasured('the letter carries no link')
  }

  const written = new URL(link)

  expect(written.origin, 'the letter does not carry the address the backend was given').toBe(THE_PORTAL_IN_A_LETTER)

  return written
}

test('N1: a visitor registers through the form and nginx, the letter comes, the link confirms the address, and the first sign-in draws him', async ({ browser }) => {
  const visit = await aVisitor(browser, state)
  const email = aFreshAddress('registered')
  const password = aPasswordOfMyOwn()
  const first = 'E2eRegistered'
  const last = 'Prijavljenović'

  try {
    await open(visit, `${state.portal}/sr/registracija`)

    const page = visit.page

    await page.getByLabel(words('registration.firstName'), { exact: true }).fill(first)
    await page.getByLabel(words('registration.lastName'), { exact: true }).fill(last)
    await page.getByLabel(words('registration.fatherName'), { exact: true }).fill('Seed')
    await page.getByLabel(words('registration.idNumber'), { exact: true }).fill('AB1234567')
    await page.getByLabel(new RegExp(words('registration.email'))).fill(email)
    await page.getByLabel(words('registration.password'), { exact: true }).fill(password)
    await page.getByLabel(new RegExp(words('registration.passwordRepeat'))).fill(password)
    await page.getByLabel(new RegExp(words('registration.birthDate'))).pressSequentially(bornThirtyYearsBefore(state.day))
    await page.getByRole('radio', { name: words('registration.genderMale') }).click()
    await page.getByLabel(words('registration.address'), { exact: true }).fill('Ulica probe 1')
    await page.getByLabel(new RegExp(`^${words('registration.phone')}`)).fill('+381 64 765 4321')
    await page.getByLabel(words('registration.city'), { exact: true }).fill('Beograd')
    await page.getByRole('listbox', { name: words('form.places') }).getByRole('option').first().click()
    await page.getByLabel(new RegExp(words('registration.shirtSize'))).selectOption('L')
    await page.getByLabel(new RegExp('zdravstveno stanje')).check()

    /* A person takes longer than this to fill the form in; a browser driven by a case does not, and would be taken for a machine. */
    await page.waitForTimeout(AS_LONG_AS_A_PERSON_NEEDS)

    const [sent] = await Promise.all([
      page.waitForResponse((one) => new URL(one.url()).pathname === '/api/registration' && one.request().method() === 'POST'),
      page.getByRole('button', { name: words('registration.submit') }).click(),
    ])

    expect(sent.status(), 'what POST /api/registration answered through nginx').toBe(204)
    expect(new URL(sent.url()).origin, 'the registration did not go through nginx').toBe(new URL(state.portal).origin)
    await expect(page.getByRole('heading', { name: words('registration.doneTitle') })).toBeVisible()
    await expect(page.getByText(email), 'the screen does not say which address the letter went to').toBeVisible()

    /* NOBODY CAN SIGN IN WITH AN ADDRESS NOBODY CONFIRMED, so confirming it is what changes that. */
    /* WITH THE PASSWORD HE REGISTERED WITH, not the run's (`signIn` of the seed sends the run's, which no one here
       registered with, so it would be refused for the password whatever the address). The route answers 401 for all its
       refusals alike (SignInApi), so what tells this one from a wrong password is that the SAME password signs him in
       with 204 after the link, below, through the form. */
    expect(
      (await new Person(state.backend).send('POST', '/api/sign-in', { email, password })).status,
      'an address nobody confirmed could sign in, or was refused for some other reason than the confirmation',
    ).toBe(401)

    const link = theLinkOf(await theLetterTo(state.mailbox, email))

    visit.ears.aLoadingBegins()
    await page.goto(`${state.portal}${link.pathname}${link.search}${link.hash}`)
    await expect(page.getByRole('heading', { level: 1, name: words('confirmAddress.title') })).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: words('confirmAddress.done') })).toBeVisible()
    await expect(page.getByText(words('confirmAddress.linkIsNotValid'))).toHaveCount(0)

    /* THE FIRST SIGN-IN, THROUGH THE FORM: he is drawn, and he is the one who registered. */
    const signed = await theFormSignsIn(visit, state, email, password)

    expect(signed.status, 'what POST /api/sign-in answered').toBe(204)
    await expect(theAccountMenu(page)).toBeVisible()
    expect(await whoTheMenuSays(page), 'the menu names somebody other than the person who registered').toBe(`${first} ${last}`)

    expect(whatWasHeard(visit.ears.heard()), 'what the page said while he registered and signed in').toEqual([])
  } finally {
    await visit.context.close()
  }
})

test('N6: a member who forgot his password asks for a letter, sets a new one through its link, and signs in with it and with nothing else', async ({ browser }) => {
  /* A MEMBER OF HIS OWN, NEVER A ROLE OF THE SEED: setting a password ends the sessions of the one whose it is. */
  const { email } = await aConfirmedMember(where(), 'Forgetful')
  const decoy = await aConfirmedMember(where(), 'Decoy')
  const newPassword = aPasswordOfMyOwn()
  const visit = await aVisitor(browser, state)

  try {
    await open(visit, `${state.portal}/sr/zaboravljena-lozinka`)

    const page = visit.page

    await page.getByLabel(words('forgottenPassword.email')).fill(email)

    const [asked] = await Promise.all([
      page.waitForResponse((one) => new URL(one.url()).pathname === '/api/password-reset/request' && one.request().method() === 'POST'),
      page.getByRole('button', { name: words('forgottenPassword.submit') }).click(),
    ])

    expect(asked.status(), 'what POST /api/password-reset/request answered').toBe(204)
    expect(new URL(asked.url()).origin, 'the request did not go through nginx').toBe(new URL(state.portal).origin)
    await expect(page.getByText(words('forgottenPassword.done'))).toBeVisible()

    /* A SECOND PERSON'S LETTER, LATER THAN HIS: the letter is picked by the address it was sent to. */
    expect((await new Person(state.backend).send('POST', '/api/password-reset/request', { email: decoy.email })).status).toBe(204)
    await theLetterTo(state.mailbox, decoy.email, AFTER_CONFIRMING)

    const link = theLinkOf(await theLetterTo(state.mailbox, email, AFTER_CONFIRMING))

    visit.ears.aLoadingBegins()
    await page.goto(`${state.portal}${link.pathname}${link.search}${link.hash}`)
    await expect(page.getByRole('heading', { level: 1, name: words('newPassword.title') })).toBeVisible()
    await page.getByLabel(words('newPassword.password'), { exact: true }).fill(newPassword)
    await page.getByLabel(words('newPassword.passwordRepeat'), { exact: true }).fill(newPassword)

    const [set] = await Promise.all([
      page.waitForResponse((one) => new URL(one.url()).pathname === '/api/password-reset' && one.request().method() === 'POST'),
      page.getByRole('button', { name: words('newPassword.submit') }).click(),
    ])

    expect(set.status(), 'what POST /api/password-reset answered').toBe(204)
    await expect(page.getByText(words('newPassword.done'))).toBeVisible()

    /* THE OLD PASSWORD IS GONE (it is the one this process registered him with), and the new one is the way in. */
    expect((await signIn(new Person(state.backend), email)).status, 'the old password still signs him in').not.toBe(204)

    const signed = await theFormSignsIn(visit, state, email, newPassword)

    expect(signed.status, 'what POST /api/sign-in answered with the new password').toBe(204)
    expect(await whoTheMenuSays(page), 'the menu names somebody other than the member who forgot').toBe('E2eForgetful Etoetović')

    expect(whatWasHeard(visit.ears.heard()), 'what the page said while he set a new password and signed in').toEqual([])
  } finally {
    await visit.context.close()
  }
})
