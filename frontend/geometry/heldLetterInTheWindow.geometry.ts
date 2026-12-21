import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { notMeasured, settle, test } from './support/harness.ts'
import type { At } from './support/harness.ts'

/**
 * A HELD LETTER IN A WINDOW OF THE WORK LIST OF „DOGAĐAJI” IS ONE PRESS, AND A LETTER HEARS NOTHING UNTIL THE TASK IT IS
 * PRESSED AT HAS BEEN DRAWN, ASKED OF CHROME (owner, 21.12.2026, PDL „Događaji faza 2 (radna lista)”, (d): „Držano slovo
 * u prozoru radne liste (O, V, I, S) računa se kao jedan pritisak, a slovo deluje tek kad se nova stavka prikaže (isto kao
 * držan Enter u `Prompt`)”).
 *
 * Measured by the reviewer of PR 945 in Chrome, and only there: an „o” held for about 1,3 s approved the report after the
 * one it was pressed at, and so did an „o” pressed again 60 ms after the answer, since the window of the next task is on the
 * page before its first frame. jsdom has no frames and no key that repeats of itself; Vitest asks the rule with the two
 * events it is given (`pages/admin/eventTableWork.test.tsx`), and what only Chrome answers is whether a key really held
 * down reaches the window as repeats, and whether a letter pressed in the moment a window is put on the page is heard.
 *
 * <p>**The held key is Playwright's own** (`keyboard.down` again and again without `up`, which Chrome sends as `repeat`),
 * and **the letter before the frame is pressed from inside the page**, in the callback of the observer that sees the next
 * task arrive, which runs before the frame that draws it: no pressing from outside can be that fast, and the case says it
 * measured nothing where the observer did not run first.
 */

test.use({ theDay: '2026-10-20' })

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

function sample<T>(name: string): T {
  const read: T = JSON.parse(readFileSync(join(MOCK, `${name}.json`), 'utf-8'))

  return read
}

const ADMIN = { role: 'superadmin', account: 41, membershipBasis: null }

/** Reports waiting at the first race of the sample that has a result, as `/api/verification` serves them. */
const REPORTS = Array.from({ length: 6 }, (_, at) => {
  const races = sample<{ id: number; name: string; date: string }[]>('races')
  const results = sample<{ raceId: number }[]>('results')
  const race = races.find((one) => results.some((result) => result.raceId === one.id))
  const comment = sample<Record<string, unknown>[]>('verification').find((one) => one.queue === 'comments')

  return {
    ...comment,
    id: String(9101 + at),
    queue: 'results',
    kind: '',
    subjectId: '',
    body: '',
    memberNumber: '000003',
    who: `Član ${String(at + 1)}`,
    subject: race?.name,
    raceId: race?.id,
    raceDate: race?.date,
    raceKind: 'length',
    distanceKm: 10,
    ascentM: 50,
    descentM: 50,
    seconds: 3600 + at,
    eventKind: 'race',
  }
})

const EVERY_ANSWER = Object.fromEntries(
  ['events', 'races', 'results', 'competitors', 'teams', 'pairs'].map((name) => [`/api/${name}`, sample(name)]),
)

const ANSWERS = { ...EVERY_ANSWER, '/api/me': ADMIN, '/api/frozen-seasons': [], '/api/verification': REPORTS }
const PATH = '/sr/administracija/dogadjaji-pregled?prikaz=akcija'
const READY = '.event-table__table tbody tr'

const SCREENS: At[] = [
  { width: 360, text: 100 },
  { width: 1280, text: 100 },
]

/** Every decision the page sent, as it was sent; each is answered with 200 and the list is read again as it was. */
async function decisionsOf(page: Page): Promise<string[]> {
  const sent: string[] = []

  await page.route('**/api/verification/*/decision', (route) => {
    sent.push(new URL(route.request().url()).pathname)

    return route.fulfill({ status: 200, json: {} })
  })

  return sent
}

/** The window of the first report, opened and drawn: two frames after it stands, which is when it hears a letter. */
async function openedAndDrawn(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Odobri prijavu: / }).filter({ visible: true }).first().click()
  await page.getByRole('dialog', { name: /^Prijava rezultata: / }).waitFor({ state: 'visible' })
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
}

for (const at of SCREENS) {
  const where = `${String(at.width)}px, text ${String(at.text)}%`

  test(`an O held down approves one report and no more, at ${where}`, async ({ open }) => {
    const { page } = await open(at, PATH, READY, ANSWERS)
    const sent = await decisionsOf(page)

    await openedAndDrawn(page)

    const first = (await page.locator('.event-work__who').textContent()) ?? ''

    /* Held: down again and again without up, which Chrome sends as repeats of the key. */
    for (let repeat = 0; repeat < 12; repeat += 1) {
      await page.keyboard.down('o')
      await page.waitForTimeout(100)
    }

    await page.keyboard.up('o')
    await page.waitForTimeout(300)

    expect(sent).toHaveLength(1)
    /* And the window has gone on to the next report, which nobody decided. */
    await expect(page.locator('.event-work__who')).not.toHaveText(first)
    await expect(page.locator('.event-work__who')).toContainText(/^Član \d/)
  })

  test(`an O pressed before the next task is drawn decides nothing of it, and after it does, at ${where}`, async ({ open }) => {
    const { page } = await open(at, PATH, READY, ANSWERS)
    const sent = await decisionsOf(page)

    await openedAndDrawn(page)

    /* When the next task arrives (the words that say where the window stands change), a press is made from the callback of
       the observer, which runs before the frame that draws it. */
    await page.evaluate(() => {
      const who = () => document.querySelector('.event-work__who')?.textContent ?? ''
      const first = who()
      const seen = { pressedBeforeTheFrame: false, frames: 0 }

      Reflect.set(window, 'beforeTheFrame', seen)

      const watching = new MutationObserver(() => {
        if (who() !== first && !seen.pressedBeforeTheFrame) {
          seen.pressedBeforeTheFrame = true
          seen.frames = 0
          const press = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true }))

          press()
          /* And again at the first frame asked for after the task arrived: the window asks for its own two before this one
             (it asked when it was put on the page), so this runs after its first frame and before its second, and before
             anything of the task has been drawn. Both are made: the one of the microtask lands while the first decision may still be
             out, and this one is the one that was measured to send a second decision from a window made to hear at once. */
          requestAnimationFrame(() => {
            seen.frames += 1
            press()
          })
        }
      })

      watching.observe(document.body, { subtree: true, childList: true, characterData: true })
    })

    await page.keyboard.press('o')
    await page.waitForTimeout(400)

    const seen: { pressedBeforeTheFrame: boolean } = await page.evaluate(() => ({
      pressedBeforeTheFrame: Reflect.get(Reflect.get(window, 'beforeTheFrame'), 'pressedBeforeTheFrame') === true,
    }))

    if (!seen.pressedBeforeTheFrame) {
      throw notMeasured('the observer never saw the next task arrive, so no letter was pressed before its frame')
    }

    /* The first press decided the first report; the one made before the frame of the next decided nothing. */
    expect(sent).toHaveLength(1)

    /* After it was drawn, the same letter decides the new task. */
    await settle(page, '.event-work__who')
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(2)
    expect(new Set(sent).size).toBe(2)
  })
}
