/*
 * THE GROUND OF THE RUNNING PASSPORT: everything on it that is the same for every member.
 *
 *   node backend/tools/passport_ground.mjs <folder with node_modules/playwright>
 *
 * writes three pictures into backend/src/main/resources/passport:
 *
 *   ground-feed.jpg   1080 x 1350, the cover, the two pages, the thread, the mark, the blue bar
 *   ground-story.jpg  1080 x 1920, the same in the other measure
 *   no-portrait.jpg   what stands behind the initials of a member who has no picture
 *
 * The passport is drawn by RunningPassport.java over one of the first two. They are drawn here, once,
 * by a browser and not by the server on every request, because the paper, the leather and the light are
 * SVG filters over the whole picture: the server would spend a second and a half of its two cores on
 * what never changes. The drawing is the one the owner accepted on 26.12.2026, in
 * btl-produkt/predlozi/pasos/ui (PDL, "26.12.2026, vlasnik, trkački pasoš, izgled"), less every word
 * and everything that belongs to one member. NOT ONE WORD STANDS HERE, so one ground serves both
 * languages. Every coordinate shared with the server is named in RunningPassport.Layout.
 */
import { createRequire } from 'module'
import { fileURLToPath } from 'url'
import fs from 'fs'
import path from 'path'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.join(here, '../src/main/resources/passport')
const logo = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(here, '../../frontend/public/btl-logo-640.jpg')).toString('base64')

const GOLD = '#f3cb5c'
const one = (x) => (+x).toFixed(1)

/** A guilloche rosette: three bands of eighteen closed curves each. */
function rosette(cx, cy, radius, opacity, colour = 'url(#iris)') {
  let s = ''
  ;[1, 0.72, 0.45].forEach((band, m) => {
    const waves = [24, 18, 12][m]
    for (let i = 0; i < 18; i++) {
      let d = ''
      for (let t = 0; t <= 360; t += 1.5) {
        const a = (t * Math.PI) / 180
        const r = radius * band * (0.88 + 0.12 * (0.35 + 0.65 * Math.abs(Math.cos((waves / 4) * a))) * Math.sin((waves / 2) * a + (i * 2 * Math.PI) / 18))
        d += (t ? 'L' : 'M') + one(cx + r * Math.cos(a)) + ' ' + one(cy + r * Math.sin(a))
      }
      s += `<path d="${d}Z"/>`
    }
  })
  return `<g fill="none" stroke="${colour}" stroke-width=".8" opacity="${opacity}">${s}</g>`
}

/** The fine wavy net under a page. */
function net(from, to, opacity) {
  let s = ''
  for (const way of [1, -1])
    for (let y = from - 30; y < to + 30; y += 11) {
      let d = ''
      for (let x = 20; x <= 1060; x += 10) d += (x > 20 ? 'L' : 'M') + x + ' ' + one(y + way * (13 * Math.sin(x / 61 + y / 90) + 7 * Math.sin(x / 23)))
      s += `<path d="${d}"/>`
    }
  return `<g fill="none" stroke="url(#iris)" stroke-width=".9" opacity="${opacity}">${s}</g>`
}

function ground(story) {
  const H = story ? 1920 : 1350
  const F = story ? 938 : 622
  const L = story ? 120 : 64
  const R = story ? 960 : 1016
  const W = R - L
  const moved = story ? -396 : 0
  const photo = { x: L, y: story ? 788 : 762, side: story ? 282 : 330 }
  const code = 41 * (story ? 6 : 7)
  const bottom = H - 28
  const upper = `M30 ${F - 5}V54a26 26 0 0 1 26 -26H1024a26 26 0 0 1 26 26V${F - 5}q-3 5 -9 5H39q-6 0 -9 -5Z`
  const lower = `M30 ${F + 5}q3 -5 9 -5H1041q6 0 9 5V${bottom - 26}a26 26 0 0 1 -26 26H56a26 26 0 0 1 -26 -26Z`
  const grain = (y, h) => `<rect x="30" y="${y}" width="1020" height="${h}" filter="url(#grain)" opacity=".5"/>`
  const gleam = (y, h) => `<rect x="30" y="${y}" width="1020" height="${h}" fill="url(#gleam)"/>`
  let leaves = ''
  for (let i = 4; i > 0; i--) leaves += `<rect x="${30 - i * 1.4}" y="${28 - i * 1.7}" width="${1020 + i * 2.8}" height="${H - 56 + i * 3.4}" rx="${26 + i}" fill="${['', '#cfd9e6', '#eef2f7', '#c3cfde', '#e6ebf2'][i]}"/>`
  let thread = ''
  for (let x = 92; x < 1000; x += 69) thread += `<path d="M${x} ${F + 1.5}h40" stroke="#0a1c3d" stroke-opacity=".35" stroke-width="5"/><path d="M${x} ${F}h40" stroke="#fbf6e6" stroke-width="3.6"/>`
  /* The first 240 pixels of a story are covered by the application, so there is a pattern and no fact. */
  const head = `<g clip-path="url(#top)"><rect x="30" y="28" width="1020" height="200" fill="url(#blue)"/>${rosette(540, 128, 330, 0.32, GOLD)}${rosette(40, 128, 250, 0.3, GOLD)}${rosette(1040, 128, 250, 0.3, GOLD)}</g><path d="M30 220H1050" stroke="${GOLD}" stroke-width="2"/>`
  const stop = (at, colour, opacity = 1) => `<stop offset="${at}" stop-color="${colour}" stop-opacity="${opacity}"/>`
  const bar = `<g clip-path="url(#bar)"><rect x="${L}" y="1122" width="${W}" height="132" fill="url(#blue)"/>${rosette(L + W / 2, 1188, 300, 0.2, GOLD)}${rosette(R + 10, 1188, 210, 0.2, GOLD)}${rosette(L - 10, 1188, 210, 0.2, GOLD)}</g><rect x="${L + 5}" y="1127" width="${W - 10}" height="122" rx="9" fill="none" stroke="${GOLD}" stroke-width="1.6" opacity=".75"/>${[1, 2].map((i) => `<path d="M${L + (W / 3) * i} 1150V1226" stroke="${GOLD}" stroke-width="1.6" opacity=".5"/>`).join('')}`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${H}" viewBox="0 0 1080 ${H}"><defs>
 <filter id="leather" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".22" numOctaves="3" seed="3" result="t"/><feDiffuseLighting in="t" surfaceScale="1.5" lighting-color="#fff"><feDistantLight azimuth="235" elevation="55"/></feDiffuseLighting></filter>
 <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="2" seed="12"/><feColorMatrix values="0 0 0 0 .2 0 0 0 0 .28 0 0 0 0 .42 0 0 0 .55 -.2"/></filter>
 <filter id="shade" x="-5%" y="-5%" width="110%" height="110%"><feDropShadow dx="0" dy="5" stdDeviation="7" flood-color="#020a1c" flood-opacity=".7"/></filter>
 <filter id="photo" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#0b2450" flood-opacity=".35"/></filter>
 <linearGradient id="cover" x1="0" y1="0" x2="1" y2="1">${stop(0, '#1a4f9f')}${stop(0.5, '#0d387e')}${stop(1, '#082452')}</linearGradient>
 <linearGradient id="iris" gradientUnits="userSpaceOnUse" x1="30" y1="0" x2="1050" y2="300">${stop(0, '#4f8bd8')}${stop(0.38, '#6fa3e0')}${stop(0.56, '#d0a540')}${stop(0.74, '#6fa3e0')}${stop(1, '#3f7cce')}</linearGradient>
 <linearGradient id="paper" x1="0" y1="0" x2="1" y2=".25">${stop(0, '#e6eef9')}${stop(0.55, '#f9f9f4')}${stop(1, '#e6eef9')}</linearGradient>
 <linearGradient id="foldUp" gradientUnits="userSpaceOnUse" x1="0" y1="${F - 150}" x2="0" y2="${F}">${stop(0, '#0b2450', 0)}${stop(0.45, '#0b2450', 0.045)}${stop(0.8, '#0b2450', 0.16)}${stop(1, '#0b2450', 0.42)}</linearGradient>
 <linearGradient id="foldDown" gradientUnits="userSpaceOnUse" x1="0" y1="${F}" x2="0" y2="${F + 90}">${stop(0, '#0b2450', 0.36)}${stop(0.12, '#0b2450', 0.12)}${stop(0.3, '#fff', 0.55)}${stop(1, '#fff', 0)}</linearGradient>
 <linearGradient id="edge" x1="0" x2="1" y1="0" y2="0">${stop(0, '#0b2450', 0.12)}${stop(0.025, '#0b2450', 0)}${stop(0.97, '#0b2450', 0)}${stop(1, '#0b2450', 0.16)}</linearGradient>
 <linearGradient id="gleam" gradientUnits="userSpaceOnUse" x1="120" y1="${story ? F : 1322}" x2="900" y2="${story ? 238 : 622}">${stop(0.3, '#fff', 0)}${stop(0.42, '#fff', 0.5)}${stop(0.47, '#fff', 0.12)}${stop(0.52, '#fff', 0.42)}${stop(0.64, '#fff', 0)}</linearGradient>
 <linearGradient id="blue" x1="0" y1="0" x2="1" y2=".3">${stop(0, '#0a2c66')}${stop(0.5, '#12499a')}${stop(1, '#0a2c66')}</linearGradient>
 <linearGradient id="line" x1="0" y1="0" x2="1" y2="1">${stop(0, '#f6dc85')}${stop(0.3, '#c9931a')}${stop(0.55, '#fbe9a8')}${stop(0.8, '#c48c14')}${stop(1, '#f0cf6c')}</linearGradient>
 <clipPath id="mark"><circle cx="${L + 42}" cy="693" r="42"/></clipPath><clipPath id="bar"><rect x="${L}" y="1122" width="${W}" height="132" rx="13"/></clipPath>
 <clipPath id="top"><rect x="30" y="28" width="1020" height="200"/></clipPath><clipPath id="up"><path d="${upper}"/></clipPath><clipPath id="down"><path d="${lower}"/></clipPath></defs>
 <rect width="1080" height="${H}" fill="url(#cover)"/><rect width="1080" height="${H}" filter="url(#leather)" opacity=".5" style="mix-blend-mode:soft-light"/>
 <rect x="10" y="9" width="1060" height="${H - 18}" rx="40" fill="none" stroke="url(#line)" stroke-width="2.6"/>
 <g filter="url(#shade)">${leaves}</g>
 <g clip-path="url(#up)"><path d="${upper}" fill="url(#paper)"/>${net(28, F, story ? 0.26 : 0.3)}${story ? '' : rosette(540, 350, 300, 0.42)}${grain(28, F - 28)}${story ? gleam(28, F - 28) + head : ''}<rect x="30" y="${F - 150}" width="1020" height="150" fill="url(#foldUp)"/><rect x="30" y="28" width="1020" height="${F - 28}" fill="url(#edge)"/></g>
 <g clip-path="url(#down)"><path d="${lower}" fill="url(#paper)"/>${net(F, bottom, story ? 0.3 : 0.26)}${story ? rosette(540, F + 500, 430, 0.42) : ''}${grain(F, bottom - F)}${story ? '' : gleam(F, bottom - F)}<rect x="30" y="${F}" width="1020" height="90" fill="url(#foldDown)"/><rect x="30" y="${F}" width="1020" height="${bottom - F}" fill="url(#edge)"/></g>
 <path d="M34 ${F}H1046" stroke="#0a1c3d" stroke-opacity=".6" stroke-width="2"/><g stroke-linecap="round">${thread}</g>
 <g transform="translate(0 ${moved})"><image href="${logo}" x="${L - 1}" y="650" width="86" height="86" clip-path="url(#mark)"/>
 <rect x="${photo.x}" y="${photo.y}" width="${photo.side}" height="${photo.side}" rx="10" fill="#fff" filter="url(#photo)"/>
 <rect x="${R - code}" y="${photo.y}" width="${code}" height="${code}" rx="10" fill="#fff" stroke="#b9cbe6" stroke-width="1.5"/>${bar}</g></svg>`
}

const behindTheInitials = `<svg xmlns="http://www.w3.org/2000/svg" width="316" height="316" viewBox="7 7 316 316"><rect width="330" height="330" fill="#dbe5f2"/>${rosette(165, 165, 205, 0.5, '#5d8fd0')}</svg>`

const { chromium } = createRequire(path.resolve(process.argv[2], 'package.json'))('playwright')
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
for (const [name, svg, width, height] of [
  ['ground-feed', ground(false), 1080, 1350],
  ['ground-story', ground(true), 1080, 1920],
  ['no-portrait', behindTheInitials, 316, 316],
]) {
  await page.setViewportSize({ width, height })
  await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg}`)
  await page.waitForTimeout(500)
  await page.screenshot({ path: path.join(out, name + '.jpg'), type: 'jpeg', quality: 95 })
}
await browser.close()
