import { readFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'
import { readdirSync, statSync, readFileSync as rf } from 'node:fs'
import { join } from 'node:path'

const CUTS = 'C:/Users/nmini/OneDrive/Desktop/Claude Playground/BTL/btl-produkt/predlozi/sponzori-logoi/izgled-2/isecci/'
const OUT = process.env.VEZA_OUT ?? 'C:/Users/nmini/AppData/Local/Temp/veza-out'
const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))
const uri = (f: string) => `data:image/png;base64,${readFileSync(CUTS + f).toString('base64')}`

function everyAnswer(dir = MOCK, prefix = ''): Record<string, unknown> {
  return Object.fromEntries(
    readdirSync(dir, { withFileTypes: true }).flatMap((entry): [string, unknown][] => {
      const at = join(dir, entry.name)
      if (entry.isDirectory()) return Object.entries(everyAnswer(at, `${prefix}${entry.name}/`))
      return entry.name.endsWith('.json') ? [[`/api/${prefix}${entry.name.slice(0, -5)}`, JSON.parse(rf(at, 'utf-8'))]] : []
    }),
  )
}
void statSync

const GB3 = 'Dresovi i trenerke po meri, od dizajna i kroja do sublimacione štampe, od 2003. Preko 150 dizajnera, krojača, šivača i štampara opremaju klubove i reprezentacije širom regiona.'
const SP190 = 'Originalni McDavid steznici, ortoze i kompresione čarape za trkače. Oprema koja telo čuva u pokretu, i najveći izbor McDavid proizvoda u Srbiji. Pravi izbor za svakog trkača, od prve trke do maratona.'

const sp = (id: number, name: string, logo: string, description: string) => ({ id, name, url: `https://primer.test/${String(id)}`, logo, description, language: 'sr' })

function ahead(day: string) {
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(`${day}T12:00:00Z`)
    date.setUTCDate(date.getUTCDate() + 7 * (index + 1))
    return { id: 900 + index, slug: `trka-${String(index)}`, name: `Trka ${String(index + 1)}`, date: date.toISOString().slice(0, 10), city: 'Beograd', country: 'RS', kind: 'race', featured: false, highlighted: false, description: '', link: '', copiedFrom: null }
  })
}

const scenarios = [
  { key: 'gb3', box: 'gb3-box.png', name: 'GB3', text: GB3 },
  { key: 'sportska190', box: 'sportska-prodavnica-box.png', name: 'Sportska prodavnica', text: SP190 },
]

for (const width of [360, 768, 1280, 1366]) {
  for (const s of scenarios) {
    test(`measure ${s.key} at ${String(width)}`, async ({ open, theDay }) => {
      const at: At = { width, text: 100 }
      const answers: Answers = {
        ...everyAnswer(),
        '/api/events': ahead(theDay),
        '/api/sponsors': {
          ofTheDay: sp(1, s.name, uri(s.box), s.text),
          strip: [sp(1, 'GB3', uri('gb3-strip.png'), ''), sp(2, 'Sportska prodavnica', uri('sportska-prodavnica-strip.png'), '')],
        },
      }
      const { page, probe } = await open(at, '/sr', '.sponsor-strip__logo', answers)
      await page.evaluate(() => Promise.all([...document.querySelectorAll<HTMLImageElement>('img')].map((i) => i.decode().catch(() => undefined))))
      const m = await page.evaluate(() => {
        const r = (q: string) => document.querySelector(q)?.getBoundingClientRect()
        return {
          rows: document.querySelectorAll('.home__next .extract__row').length,
          room: r('.home__next .extract')?.height,
          row: r('.home__next .extract__row')?.height,
          sponsorH: r('.sponsor-day')?.height,
          colL: r('.home__colL')?.height,
          colR: r('.home__colR')?.height,
          addrBottom: r('.home__address')?.bottom,
          calcBottom: r('.home__calc')?.bottom,
        }
      })
      console.log('MEASURE', JSON.stringify({ s: s.key, width, sideways: probe.sideways, ...m }))
      if (s.key === 'gb3' && (width === 1280 || width === 360)) {
        mkdirSync(OUT, { recursive: true })
        await page.screenshot({ path: `${OUT}/${String(width)}.png`, fullPage: true })
      }
    })
  }
}
