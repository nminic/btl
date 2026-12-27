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
  ['/sr/nema-ovoga?fb=261227', '/sr/nema-ovoga', 'notFound', '261227'],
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

    await settle(page, 'main h1')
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

test('no way back leads to the mark, and no step is added to the history', async ({ page, portal }) => {
  const fell: string[] = []

  page.on('pageerror', (error) => fell.push(error.message))
  await page.route('**/api/**', (route) => route.fulfill({ status: 404, json: {} }))
  await page.goto(`${portal}/sr/kalendar?fb=261227`)
  await settle(page, 'main h1')

  const steps = await page.evaluate(() => history.length)

  await page.locator('header .brand').click()
  await page.waitForURL(`${portal}/sr`)
  await page.goBack()
  await page.waitForURL(`${portal}/sr/kalendar`)
  await settle(page, 'main h1')
  await page.goForward()
  await page.waitForURL(`${portal}/sr`)

  expect(await page.evaluate(() => history.length)).toBe(steps + 1)
  expect(fell).toEqual([])
})
