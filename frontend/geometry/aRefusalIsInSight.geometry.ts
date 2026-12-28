import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { oneOf, seeded } from '../src/test/randomText.ts'
import { test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * A REFUSED ANSWER IS IN SIGHT WITHOUT SCROLLING, WHEREVER THE MODERATOR IS (reviews of PR 1124): on the card, in the line over
 * the cards, or in the bubble at the foot of the window where neither of the two is seen, and in the bubble only there. The
 * bubble moves nothing under the hand. Only a browser knows what is in sight.
 */

test.use({ theDay: '2026-10-20' })

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

function sample<T>(name: string): T {
  const read: T = JSON.parse(readFileSync(join(MOCK, `${name}.json`), 'utf-8'))

  return read
}

type Row = Record<string, unknown>

const VERIFICATION = sample<Row[]>('verification')
const ROSTER: { seasonOnSale: number; competitors: Row[] } = sample('roster')
const EVENT = sample<Row[]>('events').find((one) => one.id === 1)

const HELD = 'Stavku trenutno drži drugi moderator.'

const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800"><rect width="600" height="800" fill="#369"/></svg>'

const BIOGRAPHY: Row = {
  ...VERIFICATION.find((one) => one.id === 'ver-bio-1'),
  memberNumber: '000010',
  subject: 'Biografija Jovane',
  body: 'Trčim od 2010. godine i volim duge staze. '.repeat(8),
}
const PHOTOGRAPH = {
  ...BIOGRAPHY,
  id: 'ver-ph-1',
  kind: 'photo',
  subject: 'Slika Jovane',
  body: '',
  photoId: 9,
  crop: { x: 0.2, y: 0.6, size: 0.6 },
}
const COMMENTS: Row[] = Array.from({ length: 12 }, (_, at) => ({
  ...VERIFICATION.find((one) => one.queue === 'comments'),
  id: `91${String(10 + at)}`,
  date: `2026-09-${String(10 + at)}`,
  subjectId: String(EVENT?.id),
  subject: `Komentar ${String(at + 1)}`,
  who: `Član ${String(at + 1)}`,
}))

const answersFor = (list: Row[]): Answers => ({
  ...Object.fromEntries(
    ['events', 'races', 'results', 'competitors', 'teams', 'pairs', 'comments', 'leagues'].map((name) => [`/api/${name}`, sample(name)]),
  ),
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
  '/api/frozen-seasons': [],
  '/api/statements/lines': [],
  '/api/verification': list,
  '/api/roster': {
    seasonOnSale: ROSTER.seasonOnSale,
    competitors: ROSTER.competitors.map((one) => (one.competitorId === 104 ? { ...one, memberNumber: '000010' } : one)),
  },
})

const notAccepted = (name: string) => `Odgovor za "${name}" nije prihvaćen. Otvori karticu.`

/** Six frames: the two after which the screen looks where things stand, and room for what it draws then. */
const settled = (page: Page) =>
  page.evaluate(async () => {
    for (let frame = 0; frame < 6; frame += 1) {
      await new Promise((done) => requestAnimationFrame(done))
    }
  })

type Open = (at: At, path: string, ready: string, answers: Answers) => Promise<{ page: Page }>

/** A window of cards, and the answers of the route held back by the item until they are let go. */
async function aQueueOf(open: Open, at: At, list: Row[]) {
  const comments = list === COMMENTS
  const { page } = await open(
    at,
    comments
      ? `/sr/administracija/dogadjaji?prikaz=dogadjaji&godina=${String(EVENT?.date).slice(0, 4)}`
      : '/sr/administracija/takmicari?prikaz=akcija',
    comments ? '.event-table__table tbody tr' : 'table tbody tr',
    answersFor(list),
  )
  const held = new Map<string, () => void>()

  await page.route('**/api/verification/*/photo*', (route) =>
    route.fulfill({ status: 200, contentType: 'image/svg+xml', body: PICTURE }),
  )
  await page.route('**/api/verification/*/decision', async (route) => {
    const id = new URL(route.request().url()).pathname.split('/')[3] ?? ''

    await new Promise<void>((done) => {
      held.set(id, done)
    })

    return route.fulfill({ status: 409, json: { reason: HELD } })
  })
  await (comments
    ? page.locator('td.event-table__comments .event-table__link--attention')
    : page.getByRole('button', { name: 'Odobri biografiju' }).filter({ visible: true })
  )
    .first()
    .click()

  const window = page.getByRole('dialog')

  await window.waitFor({ state: 'visible' })
  await page.waitForTimeout(700)

  const cards = window.getByRole('list', { name: /^Čeka/ }).locator('li.pending__item')

  await expect(cards).toHaveCount(list.length)

  return {
    page,
    window,
    cards,
    /** The answer to the decision about an item comes, and has been drawn. */
    refuse: async (id: unknown) => {
      await expect.poll(() => held.has(String(id))).toBe(true)
      held.get(String(id))?.()
      held.delete(String(id))
      await expect(window.getByText(HELD)).toHaveCount(1)
      await settled(page)
    },
  }
}

/** What of a refusal is in sight now, and where the control the moderator has his hand on stands. */
const seen = (window: Locator) =>
  window.evaluate((dialog, held) => {
    const inSight = (one: Element | null | undefined) => {
      const drawn = one?.getBoundingClientRect()

      return drawn !== undefined && drawn.height > 0 && drawn.top >= -0.5 && drawn.bottom <= innerHeight + 0.5
    }
    const text = (one: Element | null) => (inSight(one) ? (one?.textContent ?? '') : '')
    const bubble = dialog.querySelector('.toast__bubble')
    const box = bubble?.getBoundingClientRect()

    return {
      onACard: [...dialog.querySelectorAll('.field__error')].filter((one) => one.textContent === held && inSight(one)).length,
      line: text(dialog.querySelector('.pending__elsewhere')),
      bubble: text(bubble),
      bubbleInside: box === undefined || (box.left >= 0 && box.right <= document.documentElement.clientWidth + 0.5),
      sideways: [...document.querySelectorAll('.prompt')].some((one) => one.scrollWidth > one.clientWidth),
    }
  }, HELD)

const topOf = (one: Locator) => one.evaluate((drawn) => drawn.getBoundingClientRect().top)

/** Presses where the control stands: `click()` waits for one that says it cannot act. */
async function pressAt(page: Page, button: Locator): Promise<void> {
  await button.evaluate((one) => one.scrollIntoView({ block: 'center' }))

  const box = await button.boundingBox()

  if (box === null) {
    throw new Error('the button draws no box')
  }

  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

const SCREENS = ([100, 200] as const).flatMap((text): At[] => [
  { width: 360, height: 740, text },
  { width: 768, height: 800, text },
  { width: 1280, height: 720, text },
])

const PATHS: { title: string; list: Row[]; refused: number; at: number; how: 'reads' | 'writes' }[] = [
  { title: 'the biography is refused while he reads the picture', list: [PHOTOGRAPH, BIOGRAPHY], refused: 1, at: 0, how: 'reads' },
  { title: 'the picture is refused while he reads the biography', list: [BIOGRAPHY, PHOTOGRAPH], refused: 1, at: 0, how: 'reads' },
  { title: 'the biography over it is refused while he writes on the picture', list: [BIOGRAPHY, PHOTOGRAPH], refused: 0, at: 1, how: 'writes' },
  { title: 'the picture is refused while he writes on the biography over it', list: [BIOGRAPHY, PHOTOGRAPH], refused: 1, at: 0, how: 'writes' },
  { title: 'the first comment is refused while he writes on the tenth', list: COMMENTS, refused: 0, at: 9, how: 'writes' },
  { title: 'the tenth comment is refused while he writes on the first', list: COMMENTS, refused: 9, at: 0, how: 'writes' },
  { title: 'the first comment is refused while he reads the tenth', list: COMMENTS, refused: 0, at: 9, how: 'reads' },
]

for (const at of SCREENS) {
  for (const path of PATHS) {
    test(`${path.title}, ${String(at.width)}x${String(at.height)} at ${String(at.text)}%`, async ({ open }) => {
      const { page, window, cards, refuse } = await aQueueOf(open, at, path.list)
      const his = cards.nth(path.at)
      const buttons = cards.getByRole('button', { name: 'Odobri', exact: true })

      for (const button of await buttons.all()) {
        await expect(button).toHaveAttribute('aria-disabled', 'false')
      }

      await pressAt(page, buttons.nth(path.refused))

      let hand = his.getByRole('button', { name: 'Odobri', exact: true })

      if (path.how === 'writes') {
        await his.getByRole('button', { name: /^(Odbij|Obriši)/ }).first().click()
        hand = window.getByRole('textbox').last()
        await hand.fill('Razlog koji pišem')
        await hand.evaluate((one) => one.scrollIntoView({ block: 'center' }))
      } else {
        /* He reads: the top of his card is what he is at, and nothing is pressed. */
        await his.evaluate((one) => one.scrollIntoView({ block: 'start' }))
      }

      const before = await topOf(hand)
      const { sideways } = await seen(window)

      expect(before, 'what he is at is in sight, so its place says something').toBeGreaterThan(-1)
      await refuse(path.list[path.refused]?.id)

      const now = await seen(window)
      const words = notAccepted(String(path.list[path.refused]?.subject))

      const moved = Math.abs((await topOf(hand)) - before)

      expect(now).toMatchObject({ bubbleInside: true, sideways })

      if (now.onACard > 0 || now.line !== '') {
        expect(now.bubble, 'said where it is in sight, and so not said again').toBe('')
      } else {
        expect(now.bubble).toBe(words)
        expect(moved, 'nothing moved under the hand').toBeLessThanOrEqual(1)
      }
    })
  }
}

test('a comment refused under the hand is said on its card alone, and the bubble goes once the card is scrolled to', async ({ open }) => {
  const { page, window, cards, refuse } = await aQueueOf(open, { width: 1280, height: 720, text: 100 }, COMMENTS)
  const buttons = cards.getByRole('button', { name: 'Odobri', exact: true })

  await pressAt(page, buttons.nth(5))
  await refuse(COMMENTS[5]?.id)
  expect(await seen(window)).toMatchObject({ onACard: 1, bubble: '' })

  await pressAt(page, buttons.nth(5))
  await cards.last().evaluate((one) => one.scrollIntoView({ block: 'end' }))
  await refuse(COMMENTS[5]?.id)
  await expect(window.locator('.toast__bubble')).toHaveText(notAccepted('Komentar 6'))
  await window.getByText(HELD).evaluate((one) => one.scrollIntoView({ block: 'center' }))
  await expect(window.locator('.toast__bubble')).toHaveCount(0)
})

test('what says nothing takes no room between the heading and the cards', async ({ open }) => {
  const { window } = await aQueueOf(open, { width: 1280, height: 720, text: 100 }, COMMENTS)
  const room = await window.evaluate((dialog) => {
    const bar = dialog.querySelector('.pending__bar')
    const list = dialog.querySelector('li.pending__item')?.parentElement
    const column = bar?.parentElement

    return {
      between: (list?.getBoundingClientRect().top ?? 0) - (bar?.getBoundingClientRect().bottom ?? 0),
      gap: column ? Number.parseFloat(getComputedStyle(column).rowGap) : Number.NaN,
    }
  })

  expect(Math.abs(room.between - room.gap)).toBeLessThanOrEqual(1)
})

for (const at of SCREENS) {
  test(`the foot of the window can be scrolled above the bubble, and a click goes through it, ${String(at.width)}x${String(at.height)} at ${String(at.text)}%`, async ({
    open,
  }) => {
    const { page, window, cards, refuse } = await aQueueOf(open, at, COMMENTS)

    await pressAt(page, cards.first().getByRole('button', { name: 'Odobri', exact: true }))

    const foot = window.getByRole('button', { name: 'Zatvori' })

    await page.locator('.prompt').evaluate((one) => one.scrollTo(0, one.scrollHeight))
    await refuse(COMMENTS[0]?.id)
    await expect(window.locator('.toast__bubble')).toBeVisible()

    const places = await foot.evaluate((one) => {
      const bubble = document.querySelector('.prompt .toast__bubble')?.getBoundingClientRect()

      return {
        foot: one.getBoundingClientRect().bottom,
        bubble: bubble?.top ?? Number.NaN,
        under: document.elementFromPoint((bubble?.left ?? 0) + 5, (bubble?.top ?? 0) + 5)?.closest('.toast') ?? null,
      }
    })

    expect(places.foot).toBeLessThanOrEqual(places.bubble)
    expect(places.under).toBeNull()
  })
}

/**
 * WHATEVER HE DOES, drawn from a seed: he scrolls, approves, opens a box and writes, and the answers come in any order, each a
 * refusal, a decision made by somebody else or one that is taken. After every refusal the place that says it is in sight, and
 * the bubble says nothing of a card whose own sentence is in sight.
 */
const SEEDS = [1, 2, 3, 4, 5, 6]

for (const seed of SEEDS) {
  test(`every refusal is in sight, whatever he does (seed ${String(seed)})`, async ({ open }) => {
    test.setTimeout(90_000)

    const at = SCREENS[seed % SCREENS.length] ?? { width: 360, height: 740, text: 100 }
    const random = seeded(seed * 104729)
    const DECIDED = 'O stavci je već odlučeno.'
    let list: Row[] = seed % 2 === 0 ? COMMENTS : [BIOGRAPHY, PHOTOGRAPH, { ...BIOGRAPHY, id: 'ver-bio-3', subject: 'Biografija Ane' }]
    const { page, window } = await aQueueOf(open, at, list)
    const held = new Map<string, (answer: 'refused' | 'decided' | 'taken') => void>()
    const story: string[] = []
    const found: string[] = []

    await page.route(
      (url) => url.pathname === '/api/verification',
      (route) => route.fulfill({ json: list }),
    )
    await page.route('**/api/verification/*/decision', async (route) => {
      const id = new URL(route.request().url()).pathname.split('/')[3] ?? ''
      const answer = await new Promise<'refused' | 'decided' | 'taken'>((done) => {
        held.set(id, done)
      })

      if (answer !== 'refused') {
        list = list.filter((one) => String(one.id) !== id)
      }

      return answer === 'taken'
        ? route.fulfill({ json: { id: 1, state: 'approved' } })
        : route.fulfill({ status: 409, json: { reason: answer === 'decided' ? DECIDED : HELD } })
    })

    const cardOf = (name: unknown) =>
      window.locator('li.pending__item').filter({ has: page.getByRole('heading', { name: String(name), exact: true }) })

    for (let step = 0; step < 22 && list.length > 0; step += 1) {
      const waiting = list.filter((one) => held.has(String(one.id)))
      const one = oneOf(random, list)
      const act = random()

      if (act < 0.35 && waiting.length > 0) {
        const answered = oneOf(random, waiting)
        const id = String(answered.id)
        const answer = oneOf(random, ['refused', 'refused', 'refused', 'decided', 'taken'] as const)
        const mark = await page.evaluate(() => {
          const his = document.activeElement
          const box = his?.getBoundingClientRect()
          const own = his !== null && his !== document.body && box !== undefined && box.top >= 0 && box.bottom <= innerHeight
          const hand = own ? his : document.elementFromPoint(innerWidth / 2, innerHeight / 2)

          hand?.setAttribute('data-hand', '')

          return hand?.getBoundingClientRect().top ?? 0
        })

        held.get(id)?.(answer)
        held.delete(id)
        await page.waitForTimeout(250)
        await settled(page)

        const now = await seen(window)
        const moved = await page.evaluate((was) => {
          const hand = document.querySelector('[data-hand]')
          const top = hand?.getBoundingClientRect().top

          hand?.removeAttribute('data-hand')

          return top === undefined ? null : Math.round(top - was)
        }, mark)
        const name = `"${String(answered.subject)}"`
        const card = cardOf(answered.subject)
        const onHisCard = await card.evaluateAll(
          (drawn, said) =>
            drawn.some((his) =>
              [...his.querySelectorAll('.field__error')].some((line) => {
                const box = line.getBoundingClientRect()

                return line.textContent === said && box.height > 0 && box.top >= -0.5 && box.bottom <= innerHeight + 0.5
              }),
            ),
          HELD,
        )
        const overTheList = await window.getByText(DECIDED).evaluateAll((all) =>
          all.some((line) => {
            const box = line.getBoundingClientRect()

            return box.height > 0 && box.top >= -0.5 && box.bottom <= innerHeight + 0.5
          }),
        )

        story.push(`${String(step)} ${answer} ${name} moved ${String(moved)} ${JSON.stringify({ ...now, onHisCard, overTheList })}`)

        if (answer === 'refused' && !onHisCard && !now.line.includes(name) && !now.bubble.includes(name)) {
          found.push(`step ${String(step)}: ${name} was refused and nothing in sight says so`)
        }

        if (answer === 'refused' && onHisCard && now.bubble.includes(name)) {
          found.push(`step ${String(step)}: ${name} is said on its card and in the bubble`)
        }

        if (answer === 'decided' && !overTheList && !now.line.includes(name) && !now.bubble.includes(name) && now.bubble !== DECIDED) {
          found.push(`step ${String(step)}: ${name} was already decided and nothing in sight says so`)
        }
      } else if (act < 0.6 && !held.has(String(one.id))) {
        const approve = cardOf(one.subject).getByRole('button', { name: 'Odobri', exact: true })

        if ((await approve.count()) > 0) {
          await pressAt(page, approve.first())
          await page.waitForTimeout(120)
        }

        story.push(`${String(step)} approve ${String(one.subject)} sent ${String(held.has(String(one.id)))}`)
      } else if (act < 0.72) {
        const opens = cardOf(one.subject).getByRole('button', { name: /^(Odbij|Obriši)/ })

        if ((await opens.count()) > 0) {
          await pressAt(page, opens.first())
        }

        const box = window.getByRole('textbox').last()

        if ((await box.count()) > 0 && (await box.isEditable())) {
          await box.fill('Razlog koji pišem')
        }

        story.push(`${String(step)} box of ${String(one.subject)}`)
      } else {
        const to = oneOf(random, ['start', 'center', 'end'] as const)

        await cardOf(one.subject).evaluate((his, block) => his.scrollIntoView({ block }), to)
        story.push(`${String(step)} scroll ${String(one.subject)} ${to}`)
      }
    }

    expect(found, story.join('\n')).toEqual([])
  })
}
