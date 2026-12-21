import { act, configure, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../../data/client'
import { forgetTheTeamTableChoice } from '../../session/theTeamTableChoiceOfTheReader'
import { forgetTheRosterChoice } from '../../session/theRosterChoiceOfTheReader'
import { must } from '../../test/at'
import verificationServed from '../../test/mock/verification.json'
import rosterServed from '../../test/mock/roster.json'
import { renderAt } from '../../test/render'
import { serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { forgetTheHand } from './lettersHand'

configure({ asyncUtilTimeout: SLOW / 2 })

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

const drawn = (): Promise<void> =>
  act(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))



const wait = (ms: number): Promise<void> => act(() => new Promise<void>((done) => setTimeout(done, ms)))

const sixtyMs = (): Promise<void> => act(() => new Promise<void>((done) => setTimeout(done, 60)))

const stops: (() => void)[] = []

beforeEach(() => {
  clearResourceCache()
  forgetTheHand()
  forgetTheTeamTableChoice()
  forgetTheRosterChoice()
})

afterEach(() => {
  for (const stop of stops.splice(0).reverse()) {
    stop()
  }
})

function decisions(asked: Asked[]): string[] {
  return asked.filter((one) => (one.init?.method ?? 'GET') === 'POST' && one.path.endsWith('/decision')).map((one) => one.path)
}

/**
 * THE PROBES OF THE REVIEWER OF PR 957 (`rec-957.md`), kept as cases of decision (h) (owner, 21.12.2026, PDL „Događaji faza 2 (radna
 * lista)”, (h): „Pola sekunde štiti samo karticu koja se upravo pojavila: posle odluke o kartici 1, strelica do kartice 3 koja je bila na
 * ekranu sve vreme pa O u prvih pola sekunde odobrava karticu 3”): R1 and R2 decide, R2c is the control, and the cases of the card
 * that did appear are in `heldLetterInTheQueues.test.tsx` and `heldLetterFromAnItem.test.tsx`.
 */
const verification: Record<string, unknown>[] = verificationServed


function biographies(count: number): Record<string, unknown>[] {
  const template = must(verification.find((one) => one.id === 'ver-bio-1'), 'a biography in the mock')
  return Array.from({ length: count }, (_, at) => ({ ...template, id: `ver-bio-${String(at + 1)}`, memberNumber: '000010', date: `2026-12-1${String(at + 1)}`, body: `Tekst ${String(at + 1)}` }))
}

const delay = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

/** Takmičari with three biographies; `decide` answers a POST, `queue` is read on every GET. */
async function openTakmicari(decide: (n: number) => Promise<Response>, queue: () => Record<string, unknown>[]) {
  const user = setupUser()
  const roster: { competitorId: number; memberNumber: string }[] = JSON.parse(JSON.stringify(rosterServed.competitors))
  let posts = 0
  const server = serverThat((path, init) =>
    (init?.method ?? 'GET') !== 'GET'
      ? /decision$/.test(path)
        ? decide((posts += 1))
        : null
      : path === '/api/roster'
        ? json({ seasonOnSale: 2027, competitors: roster.map((one) => (one.competitorId === 104 ? { ...one, memberNumber: '000010' } : one)) })
        : path === '/api/frozen-seasons'
          ? json([{ season: 2027 }])
          : path === '/api/statements/lines'
            ? json([])
            : path === '/api/verification'
              ? json(queue())
              : null,
  )
  stops.push(server.stop)
  renderAt('/sr/administracija/takmicari', 'superadmin')
  await screen.findByRole('table', { name: 'Takmičari (administracija)' })
  const row = must(screen.getByRole('link', { name: 'Jovana Radić' }).closest('tr'), 'the row')
  await user.click(within(row).getByRole('button', { name: 'Odobri biografiju' }))
  const window = await screen.findByRole('dialog', { name: 'Moderacija profila: Jovana Radić' })
  return { user, window, server }
}

function cardsIn(window: HTMLElement): HTMLElement[] {
  return within(window).getAllByRole('button', { name: /^Odobri/ }).map((b) => must(b.closest<HTMLElement>('li[tabindex]'), 'card'))
}

describe('the half second guards only the card that has just appeared (PDL Dogadjaji faza 2 (h))', () => {
  it('R1 Takmicari: O on card 1 with a slow answer, ArrowDown to card 2 while it is out, O 100 ms after card 1 left', async () => {
    const queue = biographies(3)
    const { user, window, server } = await openTakmicari(async () => { await delay(400); return json({ id: 1, state: 'approved' }) }, () => queue)
    await waitFor(() => expect(cardsIn(window)).toHaveLength(3))
    must(cardsIn(window)[0], 'c0').focus()
    await drawn()
    await wait(800)
    await user.keyboard('o')
    await user.keyboard('{ArrowDown}')
    const two = must(cardsIn(window)[1], 'c1')
    expect(document.activeElement).toBe(two)
    await waitFor(() => expect(cardsIn(window)).toHaveLength(2))
    expect(document.activeElement).toBe(two)
    await wait(100)
    await user.keyboard('o')
    await wait(150)
        expect(decisions(server.asked)).toHaveLength(2)
  }, SLOW)

  it('R2 Takmicari: O on card 1, card 2 gets the focus from the code, then ArrowDown to card 3 (on the page all along) and O at once', async () => {
    const queue = biographies(3)
    const { user, window, server } = await openTakmicari(async () => json({ id: 1, state: 'approved' }), () => queue)
    await waitFor(() => expect(cardsIn(window)).toHaveLength(3))
    const three = must(cardsIn(window)[2], 'c2')
    must(cardsIn(window)[0], 'c0').focus()
    await drawn()
    await wait(800)
    await user.keyboard('o')
    await waitFor(() => expect(cardsIn(window)).toHaveLength(2))
    await waitFor(() => expect(document.activeElement?.matches('li[tabindex]')).toBe(true))
    await drawn()
    await sixtyMs()
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(three)
    await user.keyboard('o')
    await wait(150)
        expect(decisions(server.asked)).toHaveLength(2)
  }, SLOW)

  it('R2c control: the same, ArrowDown to card 3 and O after 600 ms', async () => {
    const queue = biographies(3)
    const { user, window, server } = await openTakmicari(async () => json({ id: 1, state: 'approved' }), () => queue)
    await waitFor(() => expect(cardsIn(window)).toHaveLength(3))
    must(cardsIn(window)[0], 'c0').focus()
    await drawn()
    await wait(800)
    await user.keyboard('o')
    await waitFor(() => expect(cardsIn(window)).toHaveLength(2))
    await waitFor(() => expect(document.activeElement?.matches('li[tabindex]')).toBe(true))
    await wait(600)
    await user.keyboard('{ArrowDown}')
    await user.keyboard('o')
    await waitFor(() => expect(decisions(server.asked)).toHaveLength(2))
  }, SLOW)

})
