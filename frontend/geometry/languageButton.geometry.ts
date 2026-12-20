import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import { label, SLACK, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

function everyAnswer(dir = MOCK, prefix = ''): Record<string, unknown> {
  return Object.fromEntries(
    readdirSync(dir, { withFileTypes: true }).flatMap((entry): [string, unknown][] => {
      const at = join(dir, entry.name)

      if (entry.isDirectory()) {
        return Object.entries(everyAnswer(at, `${prefix}${entry.name}/`))
      }

      return entry.name.endsWith('.json')
        ? [[`/api/${prefix}${entry.name.slice(0, -'.json'.length)}`, JSON.parse(readFileSync(at, 'utf-8'))]]
        : []
    }),
  )
}

const ANSWERS: Answers = everyAnswer()

const WIDTHS: At[] = [
  { width: 360, text: 100 },
  { width: 768, text: 100 },
  { width: 1280, text: 100 },
]

for (const language of ['sr', 'en'] as const) {
  for (const at of WIDTHS) {
    test(`MEASURE the language button ${language} at ${label(at)}`, async ({ open }) => {
      const { page } = await open(at, `/${language}/kalendar`, 'header .brand', ANSWERS)
      const m = await page.evaluate(() => {
        const r = (s: string) => document.querySelector(s)?.getBoundingClientRect()
        const btn = r('.lang__btn')
        const flag = r('.lang__btnflag')
        const caret = r('.lang__caret')
        const code = r('.lang__code')
        return JSON.stringify({ btn, flag, caret, code, codeShown: code ? code.width > 1 : false })
      })
      console.log(`M ${language} ${label(at)} ${m}`)
      expect(SLACK).toBeGreaterThan(0)
    })
  }
}
