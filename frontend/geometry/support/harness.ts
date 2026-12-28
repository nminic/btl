/**
 * WHAT EVERY GUARD THAT ASKS CHROME WHERE SOMETHING STANDS IS GIVEN (ADL A63, 22.09.2026).
 *
 * Owner: „U frontend paket se uvodi pregledač za testove (Playwright), i to usko: samo za tvrdnje
 * o tome gde nešto stvarno stoji na ekranu." So a guard here asks only what jsdom cannot answer: a
 * box, what stands at a point, where a press lands, whether the page moves sideways, and how all of
 * that behaves at 200% text. Roles, names, text, order in the document and the behaviour of a form
 * stay with vitest and are not asked again here.
 *
 * **The shape is the one `scripts/header-panels-geometry.mjs` measured by hand**, taken over with
 * the checks that kept it honest, so that a run which did not measure what it claims stops and says
 * so instead of passing:
 *
 * - **The real bundle and the real stylesheet.** The built `dist` is served by a server of this
 *   worker's own, on a port the system picks (port 0), so no run can find another run's server and
 *   no fixed number is shared with anything. Chrome is driven over a pipe (Playwright's own
 *   `--remote-debugging-pipe`), so it takes no port either.
 * - **`/api` is answered inside the browser** (`route`), by each guard with exactly the records it
 *   is about. `GET /api/me` answers 401, a visitor, unless a guard says otherwise; anything nobody
 *   answered is a 404, and the server says the same if a request ever gets past the browser.
 * - **Phones and tablets are emulated as such** (`isMobile` under 1000px), so the scrollbar is drawn
 *   over the page as on a telephone and `innerWidth` is the width asked for (PDL P24); from 1000px
 *   the screen is a desktop and keeps its scrollbar. **That needs saying, because Playwright takes
 *   the scrollbar away by default** (`--hide-scrollbars` with every headless browser): measured
 *   09.10.2026, a desktop page 1280px wide under `scrollbar-gutter: stable` (`src/index.css`) is
 *   1280px wide inside with it and 1265px without it. The portal reserves that gutter on purpose
 *   (ADL A26), so a desktop is measured with it (`playwright.config.ts`).
 * - **200% text is the reader's default font size**, set through the browser and never on the root
 *   (ADL A34, 05.09.2026: doubling the root doubles every `rem` and leaves a media query in `em`
 *   where it was, which no reader can produce). Measured 09.10.2026: `Page.setFontSizes` at 32px
 *   draws the root at 32px and moves a query in `em` with it, and keeps doing so across a
 *   navigation. Each page is checked before a number is read off it.
 * - **The clock is pinned** to the day the vitest suite is read as (`src/test/theDay.ts`), one
 *   project per day (`playwright.config.ts`). `clock/oneClock.test.ts` sweeps `src` and cannot see
 *   this folder, so the pinning is checked on the page itself and not assumed (ADL A33,
 *   21.09.2026: „Nijedan test portala ne čita mašinski sat").
 * - **The pointer is parked in the corner of the page** before anything is read, and the page is
 *   waited on until it stops moving (`getAnimations`), as the hand-run script does.
 *
 * **A check that fails throws `NOT MEASURED`** and never reaches an assertion: a width the browser
 * did not take, a text size that did not move the queries, a day that is not the pinned one, a
 * desktop with no scrollbar. That outcome is not a pass and not a caught fault either, and the
 * message says which.
 *
 * **Always run through `npm run geometry`, which builds first.** Measured against a `dist` that
 * was built before an edit, a change to a stylesheet is never seen, and a mutation reads as one
 * nothing guards: the same false green as `Nothing to compile` over an untranslated class
 * (`btl/CLAUDE.md`). The gate is `.github/workflows/verify.yml`, which builds in the step before.
 * On a machine shared with other agents pass Playwright's own `--workers=4` rather than a number
 * kept here, for the reason `vite.config.ts` gives about Vitest's.
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test as base } from '@playwright/test'
import type { BrowserContext, Locator, Page } from '@playwright/test'
import { THE_DAY_THE_SUITE_IS_READ_AS } from '../../src/test/theDay.ts'
import { editionsFrom } from '../../src/test/editionsFrom.ts'

/** Where `npm run build` puts the portal, which is what is measured. */
export const DIST = fileURLToPath(new URL('../../dist/', import.meta.url))

/** Half a pixel, because a box is measured in fractions of one (the hand-run script's slack). */
export const SLACK = 0.5

/** The text size a guard is read at: the browser's own, the reader's 200%, or a step between, which a
 *  guard asks for where a width turns over with the text (`tableCards.geometry.ts`). */
export type Text = 100 | 125 | 150 | 175 | 200

/** One screen to measure: how wide, at what text size, and for a reader who asks for what movement.
 *
 *  **No theme.** The portal has one, the dark one (PDL „Portal ima samo tamnu temu; svetla se izbacuje",
 *  24.11.2026), and asks the system nothing about the scheme it prefers (`app/oneTheme.test.ts`), so every
 *  screen is opened with the system in its light scheme and draws dark all the same. Until that day a case
 *  could say `theme: 'dark'`, and what it set was the system's scheme: the page was dark in both, because
 *  the portal opened dark for everybody who had not chosen otherwise and no case ever chose.
 *
 *  **`motion` is `'reduce'` unless a case says otherwise** (20.11.2026, review of PR 760). `settle` waits for
 *  every animation on the page to end, and the dot that runs the route on every screen from 560px up takes five
 *  seconds, so the suite, which opens a page for each case, went from about 32 minutes to 1,6 hours with the
 *  dot on the page (the suite of `tableCards.geometry.ts`: 15 s on `main`, 2,4 min on the branch). A reader who
 *  asks for less movement gets no dot (`app/RaceInMotion.css`), so no case waits for it. What a case measures is
 *  where things stand, which does not depend on movement; a case that measures the dot itself says
 *  `motion: 'no-preference'` and pays the five seconds. */
export type At = {
  width: number
  text: Text
  motion?: 'reduce' | 'no-preference'
  /** The window's height, 900 unless a case says otherwise: a screen shorter than the window draws no scrollbar
   *  and the harness refuses to measure a desktop without one, so a short screen (the sign in form) asks for a
   *  window short enough to scroll in. */
  height?: number
  /** A finger and not a mouse: the page is given a touch screen, so a tap is what the browser makes of a finger
   *  (the pointer events first, the mouse events it imitates after them). */
  touch?: boolean
  /** The screen is the browser's own and not an emulated one, so a guard that launches Chrome with
   *  `--force-device-scale-factor` is drawn at that ratio. Emulated ratios do not snap a border to device pixels
   *  (measured 25.12.2026: at an emulated 1,5 a `1px` border stays 1px, at a forced one it is 0,667px). */
  ownScale?: boolean
}

/** What `/api` answers with 200, by path; a promise is an answer that comes when it is kept. Everything else is a 404, and
 *  `/api/me` a 401. */
export type Answers = Readonly<Record<string, unknown>>

/** What every page was checked for before a guard read it, kept for the guards that hold it. */
export type Probe = {
  /** How much wider than asked the page became: a phone makes the layout viewport as wide as
   *  whatever runs off its right edge, so a page pushed sideways grows instead of scrolling. */
  widened: number
  /** How far the page scrolls sideways. */
  sideways: number
}

export type Geometry = {
  /** The day the page is read as, set per project (`playwright.config.ts`). */
  theDay: string
  /** Opens `path` on a screen of its own and waits for `ready`, something only that screen has. */
  open: (at: At, path: string, ready: string, answers: Answers) => Promise<{ page: Page; probe: Probe }>
}

type Worker = {
  /** Where this worker's server for the built portal listens. */
  portal: string
}

/** What a run that measured nothing says, so it can never be read as a pass or as a catch. */
export const notMeasured = (why: string) => new Error(`NOT MEASURED: ${why}`)

/** A name for a screen, in the title of every case read on it. */
export const label = (at: At) => `${at.width}px, text ${at.text}%`

/**
 * MORE THAN THE HALF SECOND A SHEET GIVES A SECOND PRESS, in milliseconds (`SECOND_PRESS_WITHIN`,
 * `components/Prompt.tsx`, which cannot be imported here: it brings React and a stylesheet with it).
 */
export const LATER_THAN_THE_SECOND_PRESS = 650

/**
 * PRESSES A BUTTON OF AN OPEN SHEET AS SOMEBODY ANSWERING IT: more than half a second after the sheet opened.
 *
 * <p>A press made at once, inside a finger's slop of what opened the sheet, is the hand that opened it pressing
 * again and answers nothing (owner, 30.11.2026, PDL „Ekrani Moderatori i Članovi (PR 860 i 861)", item 4).
 * Whether a press of a case falls inside that box is geometry, and geometry moves with the fonts: measured on
 * the members' screen at 360px and 200% text (PR 861), the cross that opened the sheet stood at y 410 to 490 and
 * the sheet's „Obriši" was pressed at y 395, 57 ms after the opening, in Chrome on Linux, whose fonts wrap the
 * heading and the name onto two lines each; on Windows the same „Obriši" stood at y 308 to 384, outside the box.
 * So a case that means an answer waits first, and is no longer an answer only on the machine whose fonts happen to
 * push the button away. The wait starts once the button is visible, which is after the sheet opened, so it is
 * counted from no earlier than the opening, also on a sheet that opens after a server's answer.
 */
export async function answer(button: Locator): Promise<void> {
  await button.waitFor({ state: 'visible' })
  await button.page().waitForTimeout(LATER_THAN_THE_SECOND_PRESS)
  await button.click()
}

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.webmanifest': 'application/manifest+json',
}

/** Waits for `ready`, something only the screen being measured has, then for the page to stop
 *  moving, and parks the pointer. Asked again after every navigation back to a screen. */
export async function settle(page: Page, ready: string): Promise<void> {
  await page.locator(ready).first().waitFor({ state: 'visible', timeout: 15_000 })
  await page.waitForFunction(
    () => document.readyState === 'complete' && document.getAnimations().length === 0,
    undefined,
    { timeout: 15_000 },
  )
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  /* A pointer left over a control lifts or repaints it, which is read as a pixel that is not the
     page's (`scripts/header-panels-geometry.mjs`). */
  await page.mouse.move(1, 1)
}

const LETTERS = process.env.BTL_GEOMETRY_FONT

export const test = base.extend<Geometry, Worker>({
  theDay: [THE_DAY_THE_SUITE_IS_READ_AS, { option: true }],

  portal: [
    /* The second parameter is Playwright's `use`, named otherwise because the React rules this
       repository lints with read any call of `use` as React's own hook. */
    async ({ browserName }, provide) => {
      /* Chrome is the browser the owner decided on, and the only one this measures in. */
      if (browserName !== 'chromium') {
        throw notMeasured(`the geometry is measured in Chrome and this run drives ${browserName}`)
      }

      if (!existsSync(join(DIST, 'index.html'))) {
        throw notMeasured(`nothing is built in ${DIST}; \`npm run geometry\` builds before it measures`)
      }

      const server = createServer((request, response) => {
        const url = new URL(request.url ?? '/', 'http://portal')

        if (url.pathname.startsWith('/api/')) {
          response.writeHead(404, { 'content-type': 'application/json', 'cache-control': 'no-store' })
          response.end('{}')

          return
        }

        let file = join(DIST, decodeURIComponent(url.pathname))

        if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) {
          file = join(DIST, 'index.html')
        }

        response.writeHead(200, {
          'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
          'cache-control': 'no-store',
        })
        response.end(readFileSync(file))
      })

      await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))

      const address = server.address()

      if (address === null || typeof address === 'string') {
        server.close()
        throw notMeasured('the server for the built portal took no port')
      }

      await provide(`http://127.0.0.1:${address.port}`)

      server.closeAllConnections()
      await new Promise<void>((done) => server.close(() => done()))
    },
    { scope: 'worker' },
  ],

  open: async ({ browser, portal, theDay }, provide) => {
    const contexts: BrowserContext[] = []

    await provide(async (at, path, ready, answers) => {
      const screen = { width: at.width, height: at.height ?? 900 }
      const context = await browser.newContext({
        ...(at.ownScale === true
          ? { viewport: null }
          : { viewport: screen, deviceScaleFactor: 1, isMobile: at.width < 1000 }),
        hasTouch: at.touch === true,
        colorScheme: 'light',
        reducedMotion: at.motion ?? 'reduce',
      })

      contexts.push(context)

      await context.route('**/api/**', (route) => {
        const asked = new URL(route.request().url()).pathname
        /* ONE MEMBER'S RUNS (`/api/competitors/{broj}/results` and `.../unscored-results`, inkrement
           „Poboljšanje performansi”): the profile reads them there since 22.11.2026, and the server answers
           them as the rows of the league's door that carry his number. So a case that answers the league's
           door answers his too, out of the one list, and no case has to write the two out. */
        const his = /^\/api\/competitors\/([^/]+)\/(results|unscored-results)$/.exec(asked)
        const league = his === null ? undefined : answers[`/api/${his[2] ?? ''}`]

        if (his !== null && !Object.hasOwn(answers, asked) && Array.isArray(league)) {
          return route.fulfill({
            status: 200,
            json: league.filter((one: unknown) => Reflect.get(Object(one), 'memberNumber') === decodeURIComponent(his[1] ?? '')),
          })
        }

        /* WHERE HE STANDS AND WHICH RUNS ARE HIS RECORDS (`CompetitorStandingApi`): a case that does not say is
           answered as the server answers of a member who has neither. */
        if (/^\/api\/competitors\/[^/]+\/standing$/.test(asked) && !Object.hasOwn(answers, asked)) {
          return route.fulfill({ status: 200, json: { records: [], seasons: [] } })
        }

        /* WHERE HE RAN AND WHERE HE PLANS TO: a case that does not say is answered as of a member the server may say
           nothing of, whose profile has no map. */
        if (/^\/api\/competitors\/[^/]+\/map$/.test(asked) && !Object.hasOwn(answers, asked)) {
          return route.fulfill({ status: 200, json: { places: [], races: [], planned: [] } })
        }

        /* EVERY RUNNING OF ONE RACE, put together out of the doors the case answers, as the suite does it. */
        const editions = /^\/api\/events\/([^/]+)\/editions$/.exec(asked)

        if (editions !== null && !Object.hasOwn(answers, asked)) {
          const list = (door: string) => {
            const known = answers[door]

            return Array.isArray(known) ? known : []
          }
          const answer = editionsFrom(
            decodeURIComponent(editions[1] ?? ''),
            list('/api/events'),
            list('/api/races'),
            list('/api/results'),
            list('/api/unscored-results'),
          )

          return route.fulfill(answer === null ? { status: 404, json: {} } : { status: 200, json: answer })
        }

        /* WHERE HE STANDS AND WHICH RUNS ARE HIS RECORDS (`CompetitorStandingApi`): a case that does not say is
           answered as the server answers of a member who has neither. */
        if (/^\/api\/competitors\/[^/]+\/standing$/.test(asked) && !Object.hasOwn(answers, asked)) {
          return route.fulfill({ status: 200, json: { records: [], seasons: [] } })
        }

        return Object.hasOwn(answers, asked)
          ? Promise.resolve(answers[asked]).then((json) => route.fulfill({ status: 200, json }))
          : route.fulfill({ status: asked === '/api/me' ? 401 : 404, json: {} })
      })

      const page = await context.newPage()

      if (at.ownScale === true) {
        const devtools = await context.newCDPSession(page)

        /* A factor of 0 overrides nothing, so the size is set and the ratio stays the one Chrome was launched with. */
        await devtools.send('Emulation.setDeviceMetricsOverride', { ...screen, deviceScaleFactor: 0, mobile: at.width < 1000 })
      }

      if (at.text !== 100) {
        const devtools = await context.newCDPSession(page)

        await devtools.send('Page.setFontSizes', {
          /* Whole pixels, which is all the protocol takes: 13 at 125, 150 or 175 per cent is not one,
             and nothing on the portal is drawn in the monospace this sets. */
          fontSizes: { standard: (16 * at.text) / 100, fixed: Math.round((13 * at.text) / 100) },
        })
      }

      /* THE LETTERS OF ANOTHER MACHINE (28.12.2026). CI draws the portal in Liberation Sans, whose widths are Arial's and are
         wider than Segoe UI's, so a table that fits here can be cut there. `BTL_GEOMETRY_FONT=Arial` measures any case here
         in the letters it is measured in there; without it nothing is changed. */
      if (LETTERS !== undefined) {
        await page.addInitScript((letters) => {
          addEventListener('DOMContentLoaded', () => {
            document.documentElement.style.setProperty('--sans', letters)
          })
        }, LETTERS)
      }

      await page.clock.setFixedTime(new Date(`${theDay}T12:00:00Z`))
      await page.goto(`${portal}${path}`)
      await settle(page, ready)

      const seen = await page.evaluate(({ width, text }) => {
        const root = document.documentElement
        const em = (16 * text) / 100

        return {
          innerWidth,
          clientWidth: root.clientWidth,
          scrollWidth: root.scrollWidth,
          rootFont: Number.parseFloat(getComputedStyle(root).fontSize),
          /* A query in `em` a third of the way under this width at 16px and a third of the way
             over it at 32px, so one text size cannot be read as the other at any width (the
             hand-run script's `probeAt`). */
          emQuery: matchMedia(`(min-width: ${width / 24}em)`).matches,
          /* And the same question for any text size, since the guards read 125, 150 and 175 too: a
             query a tenth under this width at this text size answers yes and one a tenth over answers
             no, which no neighbour a quarter away can do. */
          emUnder: matchMedia(`(min-width: ${width / (em * 1.1)}em)`).matches,
          emOver: matchMedia(`(min-width: ${width / (em * 0.9)}em)`).matches,
          day: new Date().toISOString().slice(0, 10),
        }
      }, { width: at.width, text: at.text })

      if (seen.innerWidth < at.width) {
        throw notMeasured(`the browser was asked for ${at.width}px and gave ${seen.innerWidth}px`)
      }

      if (
        seen.rootFont !== (16 * at.text) / 100 ||
        ((at.text === 100 || at.text === 200) && seen.emQuery !== (at.text === 100)) ||
        !seen.emUnder ||
        seen.emOver
      ) {
        throw notMeasured(
          `asked for text at ${at.text}%, the page draws its root at ${seen.rootFont}px and queries in em answer ${String(seen.emQuery)}, ${String(seen.emUnder)} and ${String(seen.emOver)}; a text size that did not take is not a measurement`,
        )
      }

      if (seen.day !== theDay) {
        throw notMeasured(`the page reads the day as ${seen.day} and not as ${theDay}: the clock is not pinned`)
      }

      if (at.width >= 1000 && seen.innerWidth - seen.clientWidth <= 0) {
        throw notMeasured(
          `a desktop ${at.width}px wide drew no scrollbar, so its boxes are as wide as no reader's: Playwright's --hide-scrollbars is back on`,
        )
      }

      return {
        page,
        probe: {
          widened: seen.innerWidth - at.width,
          sideways: Math.max(0, seen.scrollWidth - seen.clientWidth),
        },
      }
    })

    for (const context of contexts) {
      await context.close()
    }
  },
})
