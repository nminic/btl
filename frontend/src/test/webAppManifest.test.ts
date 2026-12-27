import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * WHAT THE PORTAL IS INSTALLED AS ON A TELEPHONE (owner, PDL P24: „Sajt je responsivno PWA rešenje i može da
 * se instalira na telefon”). The page, the manifest, the icons and the colour token are four files, and this
 * holds them together; whether Chrome installs from them is asked of Chrome
 * (`geometry/installable.geometry.ts`).
 */
const read = (...path: string[]) => readFileSync(join(process.cwd(), ...path), 'utf8')

const manifest: {
  [field: string]: unknown
  icons: { src: string; sizes: string; type: string; purpose: string }[]
} = JSON.parse(read('public', 'manifest.webmanifest'))

/** What a browser is sent on every address: the page without the blocks SSI chooses between. */
const page = read('index.html').replace(/<!--# block [\s\S]*?<!--# endblock -->/g, '')

describe('the portal as an application on a telephone', () => {
  it('is named by the page on every address, with the short name an iPhone puts under the icon', () => {
    expect(page).toContain('<link rel="manifest" href="/manifest.webmanifest" />')
    expect(page).toContain(`<meta name="apple-mobile-web-app-title" content="${String(manifest.short_name)}" />`)
  })

  it('opens from the root without the address bar, over the whole portal', () => {
    expect(manifest).toMatchObject({
      id: '/',
      name: 'Balkanska trkačka liga',
      short_name: 'BTL',
      lang: 'sr',
      start_url: '/',
      scope: '/',
      display: 'standalone',
    })
  })

  it('is painted in the ground of the portal before the portal draws', () => {
    const ground = /--bg:\s*(#[0-9a-f]{6});/.exec(read('src', 'styles', 'tokens.css'))?.[1]

    expect(ground, 'tokens.css names no --bg').toBeDefined()
    expect(manifest.background_color).toBe(ground)
    expect(manifest.theme_color).toBe(ground)
  })

  it('carries 192 and 512 as they are, and a 512 of its own for a mask, each the size it says', () => {
    expect(manifest.icons.map((icon) => [icon.src, icon.sizes, icon.purpose])).toEqual([
      ['/icon-192.png', '192x192', 'any'],
      ['/icon-512.png', '512x512', 'any'],
      ['/icon-maskable-512.png', '512x512', 'maskable'],
    ])

    for (const icon of manifest.icons) {
      const file = readFileSync(join(process.cwd(), 'public', icon.src))

      /* The width and the height stand at bytes 16 and 20 of a PNG, after its signature and `IHDR`. */
      expect(file.subarray(1, 4).toString('latin1'), icon.src).toBe('PNG')
      expect(`${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`, icon.src).toBe(icon.sizes)
      expect(icon.type).toBe('image/png')
    }
  })
})
