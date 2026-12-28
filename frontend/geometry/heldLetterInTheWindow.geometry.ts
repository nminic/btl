import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { notMeasured, settle, test } from './support/harness.ts'
import type { At } from './support/harness.ts'
import { inItsMoment } from './support/moment.ts'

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
const PATH = '/sr/administracija/dogadjaji?prikaz=akcija'
const READY = '.event-table__table tbody tr'

const SCREENS: At[] = [
  { width: 360, text: 100 },
  { width: 1280, text: 100 },
]

/** Every decision the page sent, as it was sent; each is answered with 200 and the list is read again as it was. */
async function decisionsOf(page: Page, answersAfter = 0): Promise<string[]> {
  const sent: string[] = []

  await page.route('**/api/verification/*/decision', async (route) => {
    sent.push(new URL(route.request().url()).pathname)

    if (answersAfter > 0) {
      await new Promise((done) => setTimeout(done, answersAfter))
    }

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

    /* After it was drawn and the half second of (e) has gone by, the same letter decides the new task. */
    await settle(page, '.event-work__who')
    await page.waitForTimeout(540)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(2)
    expect(new Set(sent).size).toBe(2)
  })
}

/**
 * AN O PRESSED AT THE NEXT CARD OF THE COMMENTS, BEFORE A FRAME HAS SHOWN IT, DECIDES NOTHING (the reviewer of PR 951, 21.12.2026:
 * the queue gives the focus to the next card from an effect that may run before the frame, and an O pressed in that moment
 * approved the second comment in 5 of 20 tries), and one pressed from the first frame asked for once the next report stands
 * is not heard either: the second frame of the window is what the gate waits for, and a gate of one frame lets it through
 * (asked of the gate of the work list's window; the comments of an event have a gate of their own, `useTheLettersOfAQueue`,
 * whose one frame is held by `halfASecondFromANewItem.geometry.ts`, „an O asked for in the frame after the next comment
 * stands is not heard”).
 */
/** The event of the first race that has a result, as the work list of the reviewer's probe took it. */
const COMMENT_EVENT = (() => {
  const races = sample<{ id: number; eventId: number }[]>('races')
  const results = sample<{ raceId: number }[]>('results')
  const race = races.find((one) => results.some((result) => result.raceId === one.id))
  return sample<{ id: number; name: string }[]>('events').find((one) => one.id === race?.eventId)
})()

const COMMENTS = Array.from({ length: 4 }, (_, at) => ({
  ...sample<Record<string, unknown>[]>('verification').find((one) => one.queue === 'comments'),
  id: String(9301 + at),
  queue: 'comments',
  kind: '',
  subjectId: String(COMMENT_EVENT?.id),
  subject: COMMENT_EVENT?.name,
  body: `Komentar broj ${String(at + 1)} koji čeka.`,
  who: `Autor ${String(at + 1)}`,
  date: `2026-07-0${String(at + 1)}`,
}))

test('an O pressed when the focus reaches the next comment, before a frame, decides nothing of it, at 1280px', async ({ open }) => {
  await inItsMoment(async () => {
    const { page } = await open(SCREENS[1] ?? { width: 1280, text: 100 }, PATH, READY, { ...ANSWERS, '/api/verification': COMMENTS })
    const sent = await decisionsOf(page)

    await page.getByRole('button', { name: /^Komentari na čekanju: / }).filter({ visible: true }).first().click()

    const dialog = page.getByRole('dialog', { name: /^Komentari na čekanju: / })

    await dialog.waitFor({ state: 'visible' })
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
    await dialog.locator('li[tabindex]').first().focus()
    /* The focus put on the first card is a card reached, so the gate is shut for two frames, as for the first of any. */
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))

    /* The first comment leaves the page and the focus reaches a card: an O is pressed at that very moment, from a microtask of
       the task that moves the focus, before any frame, and the number of frames since the first card went is kept. */
    await page.evaluate(() => {
      const seen = { removedAt: -1, pressed: false, framesAtPress: -1 }
      let frames = 0

      Reflect.set(window, 'atTheNextCard', seen)

      const tick = () => {
        frames += 1
        requestAnimationFrame(tick)
      }

      requestAnimationFrame(tick)

      new MutationObserver((records) => {
        const gone = records.some((one) =>
          [...one.removedNodes].some((node) => node instanceof HTMLElement && (node.textContent ?? '').includes('Komentar broj 1')),
        )

        if (seen.removedAt < 0 && gone) {
          seen.removedAt = frames
        }
      }).observe(document.body, { subtree: true, childList: true })

      document.addEventListener(
        'focusin',
        (focused) => {
          const card = focused.target

          if (seen.removedAt >= 0 && !seen.pressed && card instanceof HTMLElement && card.matches('li[tabindex]')) {
            seen.pressed = true

            /* A microtask of the task that moved the focus, and not a task of its own: it runs after the handlers of this very focus (the
               box has marked the card by then) and before any frame, whatever the load, where a message to be heard in a later task could
               arrive two frames on and measure a gate that had already opened. */
            queueMicrotask(() => {
              seen.framesAtPress = frames - seen.removedAt
              ;(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true }))
            })
          }
        },
        true,
      )
    })

    /* The first comment is approved with the pointer and not the letter, so that the O sent at the next card is no quick second press of
       the letter before it (that half second is measured below) and what this case asks is the gate of the card alone. */
    await dialog.getByRole('button', { name: /^Odobri/ }).first().click()
    await page.waitForTimeout(600)

    const seen: { pressed: boolean; framesAtPress: number } = await page.evaluate(() => {
      const read = Reflect.get(window, 'atTheNextCard')

      return { pressed: Reflect.get(read, 'pressed') === true, framesAtPress: Number(Reflect.get(read, 'framesAtPress')) }
    })

    if (!seen.pressed) {
      return 'the focus never reached a next comment, so no letter was pressed at it'
    }

    /* The gate is two frames: a focus that came later than that would make this a case about another moment. */
    if (seen.framesAtPress >= 2) {
      return `the focus reached the next comment ${String(seen.framesAtPress)} frames after the first had gone`
    }

    /* Only the O of the keyboard decided: the one sent at the focus, before two frames, did not. */
    expect(sent).toHaveLength(1)

    /* And once it is drawn and the half second of (e) has gone by, the same letter decides the next comment. */
    await page.waitForTimeout(540)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(2)

    return null
  })
})

test('an O pressed in the first frame asked for once the next report stands is not heard, at 1280px', async ({ open }) => {
  const { page } = await open(SCREENS[1] ?? { width: 1280, text: 100 }, PATH, READY, ANSWERS)
  const sent = await decisionsOf(page)

  await openedAndDrawn(page)

  /* The observer asks for a frame when the next report stands, in the same task as the window itself, so this runs after
     the first of the two the window asked for and before its second. */
  await page.evaluate(() => {
    const seen = { asked: false }

    Reflect.set(window, 'inTheFirstFrame', seen)

    new MutationObserver(() => {
      if (!seen.asked && (document.querySelector('.event-work__who')?.textContent ?? '').startsWith('Član 2')) {
        seen.asked = true
        requestAnimationFrame(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true })))
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true })
  })

  /* With the pointer, so that the letter in the first frame is no quick second press of the one before it, which (e) would not count whatever the gate. */
  await page.getByRole('dialog', { name: /^Prijava rezultata: / }).getByRole('button', { name: /^Odobri/ }).first().click()
  await page.waitForTimeout(500)

  const asked: boolean = await page.evaluate(() => Reflect.get(Reflect.get(window, 'inTheFirstFrame'), 'asked') === true)

  if (!asked) {
    throw notMeasured('the observer never saw the second report arrive, so no letter was pressed in its first frame')
  }

  expect(sent).toHaveLength(1)
})

/**
 * A QUICK SECOND O IN THE HALF SECOND AFTER THE NEXT TASK IS SHOWN IS NOT COUNTED, IN ALL FOUR WINDOWS, AND ONE AFTER IT IS
 * (owner, 21.12.2026, PDL „Događaji faza 2 (radna lista)”, (e)): the O is sent from the page 60 ms after the second frame
 * that follows the arrival of the next task, as a hand that did not stop would send it. With an answer of the server that
 * takes 600 ms the first press is more than half a second behind when the task is shown, and the second is still not
 * counted: the half second runs from the moment of showing, never from the first press.
 */
function waiting(at: number, kind: 'report' | 'correction' | 'newRace') {
  return {
    ...REPORTS[0],
    id: String(9401 + at),
    kind: kind === 'correction' ? 'correction' : '',
    who: `Član ${String(at + 1)}`,
    subject: kind === 'newRace' ? `Nova trka ${String(at + 1)}` : REPORTS[0]?.subject,
    raceId: kind === 'newRace' ? null : REPORTS[0]?.raceId,
    eventName: kind === 'newRace' ? `Nova trka ${String(at + 1)}` : null,
    city: 'Beograd',
    country: 'RS',
  }
}

const WINDOWS = [
  { name: 'report', opener: /^Odobri prijavu: /, dialog: /^Prijava rezultata: /, queue: [0, 1, 2].map((at) => waiting(at, 'report')) },
  { name: 'correction', opener: /^Odobri ispravku: /, dialog: /^Ispravka uračunatog rezultata: /, queue: [0, 1, 2].map((at) => waiting(at, 'correction')) },
  { name: 'new race', opener: /^Upiši trku: /, dialog: /^Upiši trku: /, queue: [0, 1, 2].map((at) => waiting(at, 'newRace')) },
]

for (const answer of [0, 600]) {
  for (const one of WINDOWS) {
    test(`a second O 60 ms after the next ${one.name} is shown is not counted, and one after half a second is, the answer taking ${String(answer)} ms`, async ({ open }) => {
      await inItsMoment(async () => {
        const { page } = await open(SCREENS[1] ?? { width: 1280, text: 100 }, PATH, READY, { ...ANSWERS, '/api/verification': one.queue })
        const sent = await decisionsOf(page, answer)

        await page.getByRole('button', { name: one.opener }).filter({ visible: true }).first().click()
        await page.getByRole('dialog', { name: one.dialog }).waitFor({ state: 'visible' })
        await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
        await page.evaluate(() => {
          const who = () => document.querySelector('.event-work__who')?.textContent ?? ''
          const first = who()
          const seen = { pressed: false, after: Number.NaN }

          Reflect.set(window, 'quickSecond', seen)

          new MutationObserver(() => {
            if (who() !== first && !seen.pressed) {
              seen.pressed = true
              const arrived = performance.now()

              requestAnimationFrame(() =>
                requestAnimationFrame(() =>
                  setTimeout(() => {
                    seen.after = performance.now() - arrived
                    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true }))
                  }, 60),
                ),
              )
            }
          }).observe(document.body, { subtree: true, childList: true, characterData: true })
        })

        await page.keyboard.press('o')
        /* Until it has been sent, which a loaded machine does late, and then time for a decision it made to leave. */
        await page.waitForFunction((name) => Number.isFinite(Reflect.get(Reflect.get(window, name), 'after')), 'quickSecond', { timeout: 5_000 }).catch(() => undefined)
        await page.waitForTimeout(answer + 500)

        const after: number = await page.evaluate(() => Number(Reflect.get(Reflect.get(window, 'quickSecond'), 'after')))

        if (!(after < 500)) {
          return `the second O was not sent inside the half second of the next task (${String(Math.round(after))} ms)`
        }

        expect(sent).toHaveLength(1)

        await page.waitForTimeout(540)
        await page.keyboard.press('o')
        await expect.poll(() => sent.length).toBe(2)

        return null
      })
    })
  }
}

test('a second O 60 ms after the next comment is shown is not counted, and one after half a second is', async ({ open }) => {
  await inItsMoment(async () => {
    const { page } = await open(SCREENS[1] ?? { width: 1280, text: 100 }, PATH, READY, { ...ANSWERS, '/api/verification': COMMENTS })
    const sent = await decisionsOf(page)

    await page.getByRole('button', { name: /^Komentari na čekanju: / }).filter({ visible: true }).first().click()

    const dialog = page.getByRole('dialog', { name: /^Komentari na čekanju: / })

    await dialog.waitFor({ state: 'visible' })
    await dialog.locator('li[tabindex]').first().focus()
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
    await page.evaluate(() => {
      const seen = { pressed: false, after: Number.NaN }

      Reflect.set(window, 'quickSecondComment', seen)

      document.addEventListener(
        'focusin',
        (focused) => {
          const card = focused.target

          if (!seen.pressed && card instanceof HTMLElement && card.matches('li[tabindex]') && !(card.textContent ?? '').includes('Komentar broj 1')) {
            seen.pressed = true
            const arrived = performance.now()

            requestAnimationFrame(() =>
              requestAnimationFrame(() =>
                setTimeout(() => {
                  seen.after = performance.now() - arrived
                  ;(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true }))
                }, 60),
              ),
            )
          }
        },
        true,
      )
    })

    await page.keyboard.press('o')
    /* Until it has been sent, which a loaded machine does late, and then time for a decision it made to leave. */
    await page.waitForFunction((name) => Number.isFinite(Reflect.get(Reflect.get(window, name), 'after')), 'quickSecondComment', { timeout: 5_000 }).catch(() => undefined)
    await page.waitForTimeout(500)

    const after: number = await page.evaluate(() => Number(Reflect.get(Reflect.get(window, 'quickSecondComment'), 'after')))

    if (!(after < 500)) {
      return `the second O was not sent inside the half second of the next comment (${String(Math.round(after))} ms)`
    }

    expect(sent).toHaveLength(1)

    await page.waitForTimeout(540)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(2)

    return null
  })
})

/**
 * A RUN ITS MEMBER CHANGED UNDER THE OPEN WINDOW IS SILENT UNTIL THE HAND RESTS FOR HALF A SECOND, TO ENTER, THE SPACE BAR, A
 * CLICK AND THE LETTERS ALIKE (review of PR 1113). The first decision is refused as the server refuses one about a run that
 * has changed, and the list read after it carries the changed run.
 */
async function changedUnderTheWindow(page: Page): Promise<string[]> {
  const sent: string[] = []

  await page.route(
    (url) => url.pathname === '/api/verification',
    (route) => route.fulfill({ json: REPORTS.map((one, at) => (at === 0 ? { ...one, runSentAt: sent.length === 0 ? '2026-07-08T07:00:00Z' : '2026-07-09T07:00:00Z' } : one)) }),
  )
  await page.route('**/api/verification/*/decision', async (route) => {
    sent.push(String(route.request().postData()))

    return sent.length === 1 ? route.fulfill({ status: 409, json: { reason: 'Prijava je izmenjena.' } }) : route.fulfill({ status: 200, json: {} })
  })

  await openedAndDrawn(page)
  await page.getByRole('button', { name: 'Odobri (O)' }).click()
  await expect(page.getByRole('dialog').getByText('Prijava je izmenjena.')).toBeVisible()
  await expect.poll(() => page.getByRole('button', { name: 'Odobri (O)' }).getAttribute('aria-disabled')).toBe('false')
  /* Drawn: two frames, after which the half second of silence begins. */
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))

  return sent
}

for (const at of SCREENS) {
  const where = `${String(at.width)}px, text ${String(at.text)}%`

  test(`a changed run is decided by nothing while the hand does not rest, and by Enter once it has, at ${where}`, async ({ open }) => {
    await inItsMoment(async () => {
      const { page } = await open(at, PATH, READY, ANSWERS)
      const sent = await changedUnderTheWindow(page)
      const approve = page.getByRole('button', { name: 'Odobri (O)' })
      const started = Date.now()
      let last = started
      let longest = 0
      const pressed = async (press: () => Promise<void>) => {
        longest = Math.max(longest, Date.now() - last)
        await press()
        last = Date.now()
        await page.waitForTimeout(150)
      }

      const why = page.getByRole('dialog').getByText('Prijava je promenjena, pogledaj je ponovo.')

      await expect(why).toHaveCount(0)
      await approve.focus()
      await pressed(() => page.keyboard.press('Enter'))
      /* The swallowed Enter is answered on the screen (review of PR 1115), before any letter has been pressed. */
      await expect(why).toBeInViewport()
      await pressed(() => page.keyboard.press('Space'))
      await pressed(() => approve.click())

      for (const letter of ['z', 'i', 'm', 'o', 'v', 'o']) {
        await pressed(() => page.keyboard.press(letter))
      }

      await pressed(() => page.keyboard.press('Enter'))

      if (longest >= 450) {
        return `the hand rested for ${String(longest)} ms between two presses`
      }

      expect(sent).toHaveLength(1)
      await expect(approve).toBeFocused()
      expect(Date.now() - started).toBeGreaterThan(1000)

      await page.waitForTimeout(600)
      await page.keyboard.press('Enter')
      await expect.poll(() => sent.length).toBe(2)
      expect(sent[1]).toContain('2026-07-09')

      return null
    })
  })

  test(`five reports take five presses of Enter, each made as the next is drawn, at ${where}`, async ({ open }) => {
    const { page } = await open(at, PATH, READY, ANSWERS)
    const sent = await decisionsOf(page)

    await openedAndDrawn(page)

    for (let report = 1; report <= 5; report += 1) {
      await expect(page.locator('.event-work__who')).toContainText(`Član ${String(report)} `)
      await page.getByRole('button', { name: 'Odobri (O)' }).focus()
      await page.keyboard.press('Enter')
      await expect.poll(() => sent.length).toBe(report)
    }

    expect(new Set(sent).size).toBe(5)
  })

  test(`five reports take five clicks and five letters, each made half a second after the next is drawn, at ${where}`, async ({ open }) => {
    for (const how of ['click', 'letter']) {
      const { page } = await open(at, PATH, READY, ANSWERS)
      const sent = await decisionsOf(page)

      await openedAndDrawn(page)

      for (let report = 1; report <= 5; report += 1) {
        await expect(page.locator('.event-work__who')).toContainText(`Član ${String(report)} `)
        await page.waitForTimeout(600)

        if (how === 'click') {
          await page.getByRole('button', { name: 'Odobri (O)' }).click()
        } else {
          await page.keyboard.press('o')
        }

        await expect.poll(() => sent.length).toBe(report)
      }
    }
  })
}
