/**
 * SIGNING IN AND OUT THROUGH THE SCREENS, THE WAY A PERSON DOES, AND ASKING THE SERVER WHO THE SESSION IS.
 *
 * <p><b>Through nginx, and spaced.</b> The form's request goes through the stack's nginx, whose limit on
 * signing in is ten a minute with a burst of five and whose key is the address of the client, which for every
 * case of the suite is the one machine (`frontend/nginx.conf`, zone `signin`). The seed signs its people in
 * straight on the backend, past that limit, so it never spends it; the cases that sign in through the form
 * spend it, and {@link theFormSignsIn} lets two of them be no closer than 6.5 seconds, which is under the
 * rate. A 429 from nginx is `NOT MEASURED`, never a fault the portal was caught in.
 */
import type { Page } from '@playwright/test'
import { open, untilItStopsTalking, type Visit } from './opening.ts'
import { Person } from './portal.ts'
import { notMeasured, type State } from './stack.ts'
import { words } from './words.ts'

/** A little over the six seconds a minute of ten signings in allows between two of them. */
const THE_GAP_NGINX_ALLOWS = 6_500

let lastThroughTheForm = 0

/** Waits until a sign in through the form is far enough from the last one for nginx to let it through. */
export async function untilTheDoorIsOpen(): Promise<void> {
  const wait = lastThroughTheForm + THE_GAP_NGINX_ALLOWS - Date.now()

  if (wait > 0) {
    await new Promise((resolve) => setTimeout(resolve, wait))
  }

  lastThroughTheForm = Date.now()
}

/** The button behind the account picture, for a member and for an account that is none. */
export const theAccountMenu = (page: Page) =>
  page.getByRole('button', { name: new RegExp(`^(${words('shell.openAccount')}|${words('shell.openMyMenu')})$`) })

export type TheSigningIn = { status: number; origin: string; setCookie: string }

/** Opens the sign-in screen, types the address and the password, presses the button and waits for the answer and for the page to stop talking. */
export async function theFormSignsIn(
  visit: Visit,
  state: State,
  email: string,
  password: string,
  /** Reached by pressing the link of the header, so the page is not loaded again and what it holds in memory is still there. */
  inPlace = false,
): Promise<TheSigningIn> {
  if (inPlace) {
    await visit.page.getByRole('link', { name: words('shell.signIn'), exact: true }).first().click()
    await visit.page.getByRole('heading', { level: 1, name: words('signIn.title') }).waitFor({ state: 'visible', timeout: 30_000 })
  } else {
    await open(visit, `${state.portal}/sr/prijava`)
  }

  await untilTheDoorIsOpen()
  await visit.page.getByLabel(words('signIn.email')).fill(email)
  await visit.page.getByLabel(words('signIn.password'), { exact: true }).fill(password)

  const [answered] = await Promise.all([
    visit.page.waitForResponse((one) => new URL(one.url()).pathname === '/api/sign-in' && one.request().method() === 'POST'),
    visit.page.getByRole('button', { name: words('signIn.submit') }).click(),
  ])

  if (answered.status() === 429) {
    throw notMeasured('nginx refused the sign-in with 429: the cases signed in faster than its limit allows')
  }

  await theAccountMenu(visit.page).waitFor({ state: 'visible', timeout: 30_000 })
  await untilItStopsTalking(visit)

  return {
    status: answered.status(),
    origin: new URL(answered.url()).origin,
    setCookie: (await answered.allHeaders())['set-cookie'] ?? '',
  }
}

/** The sentence under the account picture that says who is signed in, read with the menu open. */
export async function whoTheMenuSays(page: Page): Promise<string> {
  await theAccountMenu(page).click()

  /* textContent and not innerText: the line is drawn in capitals by the stylesheet, which is not what it says. */
  const who = (await page.locator('.account__who').first().textContent()) ?? ''

  await page.keyboard.press('Escape')

  return who.trim()
}

/** Presses „Odjavi se" in the menu and waits for the server to have been told. */
export async function signsOutThroughTheMenu(page: Page): Promise<void> {
  await theAccountMenu(page).click()

  await Promise.all([
    page.waitForResponse((one) => new URL(one.url()).pathname === '/api/sign-out' && one.request().method() === 'POST'),
    page.getByRole('button', { name: words('myProfile.signOut') }).click(),
  ])
  await theAccountMenu(page).waitFor({ state: 'detached', timeout: 30_000 })
}

/** A GET asked of the server by the page itself, with the cookies the browser holds: what the SERVER thinks of the browser's session. */
export async function askTheServerAsThePage(page: Page, path: string): Promise<{ status: number; text: string }> {
  return page.evaluate(async (asked) => {
    const answer = await fetch(asked)

    return { status: answer.status, text: await answer.text() }
  }, path)
}

/** What `GET /api/me` says to the person whose session the seed kept for a role. */
export type WhatTheServerSaysOfHim = { account: number; role: string; memberNumber: string | null; active: boolean | null }

export async function theServerSaysOf(state: State, role: string): Promise<WhatTheServerSaysOfHim> {
  const file = state.roles[role]

  if (file === undefined) {
    throw notMeasured(`the seed made no ${role} on ${state.day}: ${JSON.stringify(state.refused)}`)
  }

  const answer = await Person.fromTheSessionIn(state.backend, file).send('GET', '/api/me')
  const read: unknown = answer.status === 200 ? answer.json() : null

  if (typeof read !== 'object' || read === null || !('account' in read) || typeof read.account !== 'number' || !('role' in read) || typeof read.role !== 'string') {
    throw notMeasured(`GET /api/me answered ${answer.status} to the session kept for ${role}: ${answer.text.slice(0, 200)}`)
  }

  const member: unknown = 'member' in read ? read.member : undefined
  const number = typeof member === 'object' && member !== null && 'memberNumber' in member && typeof member.memberNumber === 'string' ? member.memberNumber : null
  const active = typeof member === 'object' && member !== null && 'active' in member && typeof member.active === 'boolean' ? member.active : null

  return { account: read.account, role: read.role, memberNumber: number, active }
}

/**
 * WHAT THE MENU SHOULD CALL A ROLE, made out of what the server says of him and of the name his record was
 * made with: the number of the account for somebody who has no record, the member number for one whose fee has
 * lapsed (he is on no row of the list), and his name for the rest.
 */
export async function whatTheMenuShouldSayOf(state: State, role: string): Promise<string> {
  const said = await theServerSaysOf(state, role)
  const name = state.people[role]?.name ?? ''

  if (said.memberNumber === null && name === '') {
    return words('shell.accountNumber', { number: said.account })
  }

  return said.active === false && said.memberNumber !== null ? said.memberNumber : name
}
