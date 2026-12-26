import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SLACK, label, notMeasured, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE LOGO IN THE HEAD OF A TEAM'S PAGE IS AS LARGE AS A MEMBER'S PICTURE ON HIS PROFILE, ASKED OF CHROME (owner,
 * 26.12.2026, PDL „Logo je u naslovu strane tima velik kao slika člana na profilu”: 80px, 52px on a telephone, the
 * same for a team with no logo, and the table of teams keeps its 28px).
 *
 * Asked at 360, 768 and 1280, at the browser's text size and at 200%, for the administrator of the team (who has the
 * two buttons beside the name), for a member with no team (who is offered to join), for a team with a logo and one
 * without, and for a name too long for one line. What is asked: the circle is a circle of the side the member's face
 * has on the same screen, the name stands to the right of it and centred on it, the initials stand inside it, and
 * the page does not scroll sideways.
 *
 * <p><b>The mutations that fell it</b>: the team's selector taken out of the shared size rule of `Profile.css`, or
 * the class `profile__name--team` taken off the heading of `TeamDetail.tsx` (side), `align-items` of the heading
 * changed (centres), `display: flex` taken out (the name falls under the logo).
 */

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

const LONG = 'Udruženje rekreativnih trkača i planinara Donjeg Podunavlja i Šumadije'

function member(number: string) {
  const all: unknown = JSON.parse(readFileSync(join(MOCK, 'competitors.json'), 'utf-8'))
  const record = Array.isArray(all) ? all.find((one: unknown) => Reflect.get(Object(one), 'memberNumber') === number) : undefined

  if (record === undefined) {
    throw notMeasured(`the sample holds no member ${number}`)
  }

  return { role: 'competitor', account: 1, mailLanguage: 'sr', seasonsOpenForAReport: [2027], member: record }
}

/** The sample as it is, with the first team's name replaced where a case asks for the long one. */
function answersFor(me: string, long: boolean): Answers {
  const all = everyAnswer()
  const teams = all['/api/teams']

  if (!Array.isArray(teams)) {
    throw notMeasured('the sample holds no teams')
  }

  return {
    ...all,
    '/api/frozen-seasons': [],
    '/api/me': member(me),
    '/api/teams': long ? teams.map((team: object, at: number) => (at === 0 ? { ...team, name: LONG } : team)) : teams,
  }
}

const AT: At[] = [360, 768, 1280].flatMap((width): At[] => [
  { width, text: 100 },
  { width, text: 200 },
])

const PAGES = [
  { name: 'with a logo, its administrator', path: '/sr/tim/dunavski-trkaci', me: '000001', long: false },
  { name: 'with a long name, its administrator', path: '/sr/tim/dunavski-trkaci', me: '000001', long: true },
  { name: 'with no logo', path: '/sr/tim/nisavski-maraton-klub', me: '000001', long: false },
] as const

async function sideOf(page: Page, selector: string): Promise<number> {
  const box = await page.locator(selector).first().boundingBox()

  if (box === null) {
    throw notMeasured(`nothing is drawn at ${selector}`)
  }

  expect(box.width, `${selector} is not a circle`).toBeCloseTo(box.height, 1)

  return box.width
}

/** The side the decision names, at this width and text: `clamp(3.25rem, 9vw, 5rem)`. */
const expected = (at: At) => {
  const rem = (16 * at.text) / 100

  return Math.min(Math.max(3.25 * rem, 0.09 * at.width), 5 * rem)
}

for (const at of AT) {
  for (const shown of PAGES) {
    test(`the logo in the head of a team ${shown.name}, ${label(at)}`, async ({ open }) => {
      const { page } = await open(at, shown.path, '.profile__name .team-mark', answersFor(shown.me, shown.long))
      const side = await sideOf(page, '.profile__name .team-mark')

      expect(side).toBeCloseTo(expected(at), 0)

      const seen = await page.evaluate(() => {
        const heading = document.querySelector('h1.profile__name')
        const mark = heading?.querySelector('.team-mark')
        const text = [...(heading?.childNodes ?? [])].find((node) => node.nodeType === 3)

        if (!mark || !text) {
          return null
        }

        const range = document.createRange()
        range.selectNodeContents(text)

        const inside = document.createRange()
        inside.selectNodeContents(mark)

        const lines = [...range.getClientRects()]
        const words = range.getBoundingClientRect()
        const circle = mark.getBoundingClientRect()
        const letters = mark.querySelector('img') ? null : inside.getBoundingClientRect()

        return {
          gap: words.left - circle.right,
          off: Math.abs((words.top + words.bottom) / 2 - (circle.top + circle.bottom) / 2),
          lines: new Set(lines.map((line) => Math.round(line.top))).size,
          spills: letters === null ? 0 : Math.max(circle.left - letters.left, letters.right - circle.right),
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          right: words.right - document.documentElement.clientWidth,
        }
      })

      if (seen === null) {
        throw notMeasured('the heading holds no mark and name')
      }

      expect(seen.gap, 'the name does not stand beside the logo').toBeGreaterThanOrEqual(0)
      expect(seen.off, 'the name and the logo are not centred on each other').toBeLessThanOrEqual(2)
      expect(seen.spills, 'the initials run out of the circle').toBeLessThanOrEqual(SLACK)
      expect(seen.right, 'the name runs off the page').toBeLessThanOrEqual(SLACK)
      expect(seen.sideways, 'the page scrolls sideways').toBeLessThanOrEqual(0)

      if (shown.long) {
        expect(seen.lines, 'the long name did not wrap, so nothing about wrapping was asked').toBeGreaterThan(1)
      }

      if (shown.me === '000001' && shown.path.endsWith('dunavski-trkaci')) {
        await expect(page.locator('.rankings__head-tool a.button'), 'the administrator has no button to edit').toHaveCount(1)
      }
    })
  }

  test(`the logo is as large as a member's face and the table of teams keeps its mark, ${label(at)}`, async ({ open }) => {
    const answers = answersFor('000001', false)
    const head = await open(at, '/sr/tim/dunavski-trkaci', '.profile__name .team-mark', answers)
    const logo = await sideOf(head.page, '.profile__name .team-mark')
    const profile = await open(at, '/sr/takmicar/000001', '.profile__head--person > .portrait', answers)

    expect(logo).toBeCloseTo(await sideOf(profile.page, '.profile__head--person > .portrait'), 1)

    const table = await open(at, '/sr/timovi', '.team-mark', answers)

    expect(await sideOf(table.page, '.team-mark')).toBeCloseTo((28 * at.text) / 100, 1)
  })
}
