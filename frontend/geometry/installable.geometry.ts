/**
 * THE PORTAL CAN BE INSTALLED ON A TELEPHONE (owner, PDL P24: „Sajt je responsivno PWA rešenje i može da se
 * instalira na telefon”), asked of Chrome itself over the built bundle.
 *
 * <p>Not a question of where something stands, and here for the other reason the folder exists: only a browser
 * says whether it would install a page. Vitest holds the text of the manifest and of `nginx.conf`
 * (`src/test/webAppManifest.test.ts`, `src/test/serverConfig.test.ts`); this asks Chrome to read the manifest
 * under the policy of `nginx.conf`, which the server of `support/harness.ts` does not send.
 *
 * <p>A context that keeps a profile on disk, because Chrome answers `in-incognito` for every other one and
 * installs nothing from it.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect, test } from '@playwright/test'
import { DIST, notMeasured } from './support/harness.ts'

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
}

/** The policy production sends, read off the file that sends it. */
function thePolicy(): string {
  const conf = readFileSync(fileURLToPath(new URL('../nginx.conf', import.meta.url)), 'utf8')
  const declared = /^map \$host \$btl_content_security_policy \{\s*default "([^"]+)";/m.exec(conf)?.[1]

  if (declared === undefined) {
    throw notMeasured('nginx.conf declares no policy to serve the page under')
  }

  return declared
}

test('Chrome reads the manifest under the policy and finds nothing against installing', async () => {
  if (!existsSync(join(DIST, 'index.html'))) {
    throw notMeasured(`nothing is built in ${DIST}`)
  }

  const policy = thePolicy()
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://portal').pathname

    if (path.startsWith('/api/')) {
      response.writeHead(path === '/api/me' ? 401 : 404, { 'content-type': 'application/json' })
      response.end('{}')

      return
    }

    let file = join(DIST, decodeURIComponent(path))

    if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) {
      file = join(DIST, 'index.html')
    }

    response.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'content-security-policy': policy,
    })
    response.end(readFileSync(file))
  })

  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))

  const address = server.address()

  if (address === null || typeof address === 'string') {
    server.close()
    throw notMeasured('the server for the built portal took no port')
  }

  const portal = `http://127.0.0.1:${address.port}`
  const profile = mkdtempSync(join(tmpdir(), 'btl-installable-'))
  const context = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: true })

  try {
    const page = await context.newPage()
    const refused: string[] = []

    page.on('console', (said) => {
      if (/Content Security Policy|manifest/i.test(said.text())) {
        refused.push(said.text())
      }
    })
    await page.goto(`${portal}/`)
    await page.locator('#root > *').first().waitFor()

    const chrome = await context.newCDPSession(page)
    const manifest = await chrome.send('Page.getAppManifest')

    expect(manifest.url, 'the page names no manifest').toBe(`${portal}/manifest.webmanifest`)
    expect(manifest.errors).toEqual([])
    expect(JSON.parse(manifest.data ?? 'null')).toMatchObject({ short_name: 'BTL', display: 'standalone' })
    expect((await chrome.send('Page.getInstallabilityErrors')).installabilityErrors).toEqual([])

    /* EVERY ICON IS THE PICTURE IT SAYS IT IS. Chrome asks only for one that is large enough, so a second one
       that is broken or missing would pass the two questions above. And a maskable one is cut to any shape
       inside the outer tenth, so nothing of the mark may stand beyond 40% of the width from the middle, and
       no corner may be left open. */
    const icons = await page.evaluate(async () => {
      const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
      const named: { icons: { src: string; sizes: string; purpose: string }[] } =
        await (await fetch(link?.href ?? '')).json()

      return Promise.all(named.icons.map(async (icon) => {
        const picture = new Image()

        picture.src = icon.src
        await picture.decode().catch(() => undefined)

        const width = picture.naturalWidth
        const height = picture.naturalHeight
        let beyond = 0
        let open = 0

        if (icon.purpose === 'maskable' && width > 0) {
          const canvas = new OffscreenCanvas(width, height)
          const paint = canvas.getContext('2d')

          paint?.drawImage(picture, 0, 0)

          const pixels = paint?.getImageData(0, 0, width, height).data ?? new Uint8ClampedArray()
          const ground = pixels.slice(0, 3)

          for (let y = 0; y < height; y += 1) {
            for (let x = 0; x < width; x += 1) {
              const at = (y * width + x) * 4

              if (pixels[at + 3] !== 255) {
                open += 1
              }
              if (Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2) > width * 0.4
                && [0, 1, 2].some((one) => Math.abs((pixels[at + one] ?? 0) - (ground[one] ?? 0)) > 2)) {
                beyond += 1
              }
            }
          }
        }

        return { src: icon.src, said: icon.sizes, is: `${width}x${height}`, beyond, open }
      }))
    })

    expect(icons).toHaveLength(3)
    for (const icon of icons) {
      expect(icon.is, icon.src).toBe(icon.said)
      expect(icon.beyond, `${icon.src} draws outside the safe zone`).toBe(0)
      expect(icon.open, `${icon.src} has see through pixels`).toBe(0)
    }

    expect(refused).toEqual([])
  } finally {
    await context.close()
    await new Promise<void>((done) => {
      server.closeAllConnections()
      server.close(() => done())
    })
    rmSync(profile, { recursive: true, force: true })
  }
})
