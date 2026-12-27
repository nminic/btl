/**
 * A LINK OUT OF A FACEBOOK POST DRAWS THE PAGE IT LEADS TO (review of the count of visits, 27.12.2026, K1: every one of
 * them but two was an empty page).
 *
 * <p>Not a question of where something stands, and here because only a browser that opens the built portal answers it:
 * the screens arrive as pieces of their own, and the module that counts visits is started by `main.tsx`, which no test
 * of Vitest reads. <b>Chrome is asked not to say that a program drives it</b>, because the portal counts nothing there,
 * and it was behind that very answer that the fault could not be seen.
 */
import { expect } from '@playwright/test'
import { notMeasured, settle, test } from './support/harness.ts'

test.use({
  launchOptions: {
    ignoreDefaultArgs: ['--hide-scrollbars'],
    args: ['--disable-blink-features=AutomationControlled'],
  },
})

/** The screen itself, inside the frame: its heading, or the sentence that its data did not come (the rulebook here). */
const THE_SCREEN = 'main :is(h1, [role="alert"])'

/** The address opened, the one it is drawn at, the kind of page, and the mark that is said. */
const LINKS: readonly [string, string, string, string | undefined][] = [
  ['/sr?fb=261227', '/sr', 'home', '261227'],
  ['/en?fb=261227', '/en', 'home', '261227'],
  ['/kalendar?fb=261227', '/sr/kalendar', 'calendar', '261227'],
  ['/?fb=261227', '/sr', 'home', '261227'],
  ['/sr/kalendar?fb=261227', '/sr/kalendar', 'calendar', '261227'],
  ['/en/kalendar?fb=261227', '/en/kalendar', 'calendar', '261227'],
  ['/sr/registracija?fb=261227', '/sr/registracija', 'register', '261227'],
  ['/en/registracija?fb=261227', '/en/registracija', 'register', '261227'],
  ['/sr/takmicari?fb=261227', '/sr/takmicari', 'competitors', '261227'],
  ['/en/takmicari?fb=261227', '/en/takmicari', 'competitors', '261227'],
  ['/sr/pravilnik?fb=261227', '/sr/pravilnik', 'rulebook', '261227'],
  ['/en/pravilnik?fb=261227', '/en/pravilnik', 'rulebook', '261227'],
  ['/sr/lige?mesec=1&fb=261227b#vrh', '/sr/lige?mesec=1#vrh', 'leagues', '261227b'],
  ['/en/lige?mesec=1&fb=261227b', '/en/lige?mesec=1', 'leagues', '261227b'],
  /* An address the portal does not have sends the reader to the front page (`NotFound`), and it is still one page. */
  ['/sr/nema-ovoga?fb=261227', '/sr', 'notFound', '261227'],
  ['/sr/kalendar', '/sr/kalendar', 'calendar', undefined],
  ['/sr/kalendar?fb=medalje', '/sr/kalendar?fb=medalje', 'calendar', undefined],
]

for (const [address, left, kind, post] of LINKS) {
  test(`${address} is drawn, at ${left}, and said once`, async ({ page, portal }) => {
    const fell: string[] = []
    const said: unknown[] = []

    page.on('pageerror', (error) => fell.push(error.message))
    await page.context().addCookies([{ name: 'XSRF-TOKEN', value: 'a-token', url: portal }])
    await page.route('**/api/**', (route) => {
      const asked = new URL(route.request().url()).pathname

      if (asked === '/api/visits') {
        said.push(route.request().postDataJSON())

        return route.fulfill({ status: 200, json: { day: '2026-12-27', signedIn: false, source: 'facebook' } })
      }

      return route.fulfill({ status: asked === '/api/me' ? 401 : 404, json: {} })
    })

    await page.goto(`${portal}${address}`)

    if (await page.evaluate(() => navigator.webdriver)) {
      throw notMeasured('Chrome says a program drives it, and then the portal counts nothing')
    }

    await settle(page, THE_SCREEN)
    await expect.poll(() => said.length).toBeGreaterThan(0)
    /* Longer than the half second a first word waits, so a second one would be here. */
    await page.waitForTimeout(1_200)

    expect(fell).toEqual([])
    expect(page.url().slice(portal.length)).toBe(left)
    expect(said).toEqual([
      { page: kind, source: post === undefined ? 'direct' : 'facebook', ...(post === undefined ? {} : { post }), again: false },
    ])
  })
}

/* WHAT COUNTS IS STARTED BEFORE THE PORTAL IS DRAWN, so what it reads of a browser must not be able to stop the drawing
   (review of the same day, V1: `performance.getEntriesByType` missing left the page empty). */
test('a browser that keeps no times and refuses to say where the reader came from is drawn the portal', async ({ page, portal }) => {
  const fell: string[] = []

  page.on('pageerror', (error) => fell.push(error.message))
  await page.addInitScript(() => {
    Object.defineProperty(performance, 'getEntriesByType', { value: undefined })
    Object.defineProperty(document, 'referrer', {
      get: () => {
        throw new Error('refused')
      },
    })
  })
  await page.route('**/api/**', (route) => route.fulfill({ status: 404, json: {} }))
  await page.goto(`${portal}/sr/kalendar?fb=261227`)
  await settle(page, THE_SCREEN)

  expect(fell).toEqual([])
  expect(page.url()).toBe(`${portal}/sr/kalendar`)
})

test('no way back leads to the mark, and no step is added to the history', async ({ page, portal }) => {
  const fell: string[] = []

  page.on('pageerror', (error) => fell.push(error.message))
  /* And with the counting switched off (204), which is how the portal ships. */
  await page.route('**/api/**', (route) => {
    const off = new URL(route.request().url()).pathname === '/api/visits'

    return off ? route.fulfill({ status: 204 }) : route.fulfill({ status: 404, json: {} })
  })
  await page.goto(`${portal}/sr/kalendar?fb=261227`)
  await settle(page, THE_SCREEN)

  const steps = await page.evaluate(() => history.length)

  await page.locator('header .brand').click()
  await page.waitForURL(`${portal}/sr`)
  await page.goBack()
  await page.waitForURL(`${portal}/sr/kalendar`)
  await settle(page, THE_SCREEN)
  await page.goForward()
  await page.waitForURL(`${portal}/sr`)

  expect(await page.evaluate(() => history.length)).toBe(steps + 1)
  expect(fell).toEqual([])
})
