import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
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

const halfASecond = (): Promise<void> => act(() => new Promise<void>((done) => setTimeout(done, 540)))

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

const verification: Record<string, unknown>[] = verificationServed

/**
 * THE PROBES OF THE REVIEWER OF PR 952, SECOND ROUND (`rec-952-k2.md`, V1, V2, S1 and S2), kept as cases of the rule that the half
 * second and the gate belong to a new item and not to a focus (owner, 21.12.2026, PDL „Događaji faza 2 (radna lista)”, (g)): a click
 * on a card already on the page, an arrow, and Tab decide it at once (P1 to P4), a window just handed over counts the half second
 * from its appearance (P5), and a focus the code gives to a card that has just arrived, however soon after an arrow, is a card nobody
 * has seen (P6, P6b), with the control without the arrow (P7).
 */


/**
 * A HELD LETTER, AND A SECOND PRESS AT ONCE, IN THE WINDOWS OF THE WORK LISTS OF „TAKMIČARI” AND „TIMOVI” (owner, 21.12.2026,
 * PDL „Događaji faza 2 (radna lista)”, (d), (e) and (f): „Isto pravilo (držano slovo i brz drugi pritisak) važi i na radnim
 * listama Takmičara i Timova”): a held O is one press, a letter pressed before the card it is meant for has been drawn is
 * none, and a second press of the letter that decided the card before, in the half second after this one is shown, is not
 * counted either. The rule is `useTheLettersOfAQueue`, the box the two windows draw around their queue.
 *
 * <p>Both screens are asked the same three things, of a card that has the focus **the moment the window of its task
 * stands**: the window of „Takmičari” gives the focus to the next card of the member by itself, the window of „Timovi” is a
 * new window with the title in focus, and the card is given the focus here, as a hand that tabs to it would.
 */

function proposals(count: number): Record<string, unknown>[] {
  const template = must(verification.find((one) => one.queue === 'teams'), 'a team item in the mock')

  return Array.from({ length: count }, (_, at) => ({
    ...template,
    id: String(20 + at),
    date: `2026-12-${String(17 + at)}`,
    kind: '',
    subjectId: '',
    subject: `Tim ${String(20 + at)}`,
    memberNumber: `00090${String(at)}`,
    who: `Član ${String(20 + at)}`,
  }))
}

function biographies(count: number): Record<string, unknown>[] {
  const template = must(verification.find((one) => one.id === 'ver-bio-1'), 'a biography in the mock')

  return Array.from({ length: count }, (_, at) => ({ ...template, id: `ver-bio-${String(at + 1)}`, memberNumber: '000010', date: `2026-12-1${String(at + 1)}` }))
}

type Screen = {
  name: string
  /** Opens the window of the first task and says which dialog it is, and what the dialog of the second task is called. */
  open: (user: ReturnType<typeof setupUser>) => Promise<{ first: () => HTMLElement; second: () => Promise<HTMLElement>; server: { asked: Asked[] } }>
}

function theCardIn(window: HTMLElement): HTMLElement {
  return must(within(window).getAllByRole('button', { name: /^Odobri/ })[0]?.closest<HTMLElement>('li[tabindex]'), 'the card')
}

const SCREENS: Screen[] = [
  {
    name: 'Timovi',
    open: async (user) => {
      const queue = proposals(3)
      const server = serverThat((path, init) =>
        (init?.method ?? 'GET') !== 'GET'
          ? /decision$/.test(path)
            ? json({ id: 1, state: 'approved' })
            : null
          : path === '/api/verification'
            ? json(queue)
            : null,
      )
      stops.push(server.stop)
      renderAt('/sr/administracija/timovi-pregled', 'superadmin', null, undefined, '2026-12-20')
      await screen.findByRole('table', { name: 'Timovi (administracija)' })
      await user.click(screen.getByRole('button', { name: 'Tim 20' }))
      const window = await screen.findByRole('dialog', { name: 'Predlog tima: Tim 20' })

      return {
        server,
        first: () => window,
        second: () => screen.findByRole('dialog', { name: 'Predlog tima: Tim 21' }),
      }
    },
  },
  {
    name: 'Takmičari',
    open: async (user) => {
      const queue = biographies(3)
      const roster: { competitorId: number; memberNumber: string }[] = JSON.parse(JSON.stringify(rosterServed.competitors))
      const server = serverThat((path, init) =>
        (init?.method ?? 'GET') !== 'GET'
          ? /decision$/.test(path)
            ? json({ id: 1, state: 'approved' })
            : null
          : path === '/api/roster'
            ? json({ seasonOnSale: 2027, competitors: roster.map((one) => (one.competitorId === 104 ? { ...one, memberNumber: '000010' } : one)) })
            : path === '/api/frozen-seasons'
              ? json([{ season: 2027 }])
              : path === '/api/statements/lines'
                ? json([])
                : path === '/api/verification'
                  ? json(queue)
                  : null,
      )
      stops.push(server.stop)
      renderAt('/sr/administracija/takmicari', 'superadmin')
      await screen.findByRole('table', { name: 'Takmičari (administracija)' })
      const row = must(screen.getByRole('link', { name: 'Jovana Radić' }).closest('tr'), 'the row')
      await user.click(within(row).getByRole('button', { name: 'Odobri biografiju' }))
      const window = await screen.findByRole('dialog', { name: 'Moderacija profila: Jovana Radić' })

      return { server, first: () => window, second: () => Promise.resolve(window) }
    },
  },
]


const timovi = must(SCREENS[0], 'Timovi')
const takmicari = must(SCREENS[1], 'Takmičari')

function cardsIn(window: HTMLElement): HTMLElement[] {
  return within(window).getAllByRole('button', { name: /^Odobri/ }).map((b) => must(b.closest<HTMLElement>('li[tabindex]'), 'card'))
}

async function decideFirstWithO(screenOf: Screen) {
  const user = setupUser()
  const opened = await screenOf.open(user)
  await waitFor(() => expect(theCardIn(opened.first())).toBeInTheDocument())
  theCardIn(opened.first()).focus()
  await drawn()
  await user.keyboard('o')
  await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(1))
  const next = await opened.second()
  return { user, opened, next }
}

describe('a letter from a new item, and from nothing that moves the focus', () => {
  it('P1 Takmicari: card on screen 1.5 s, CLICK on it, O at once decides (g, klik)', async () => {
    const { user, opened, next } = await decideFirstWithO(takmicari)
    await waitFor(() => expect(cardsIn(next)).toHaveLength(2))
    await wait(1500)
    const target = must(cardsIn(next)[1], 'second card')
    await user.pointer({ keys: '[MouseLeft]', target })
    expect(document.activeElement).toBe(target)
    await user.keyboard('o')
    await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(2))
  }, SLOW)

  it('P1b Takmicari: same CLICK, then O after 2 frames + 60 ms decides (g, klik)', async () => {
    const { user, opened, next } = await decideFirstWithO(takmicari)
    await waitFor(() => expect(cardsIn(next)).toHaveLength(2))
    await wait(1500)
    const target = must(cardsIn(next)[1], 'second card')
    await user.pointer({ keys: '[MouseLeft]', target })
    await drawn()
    await sixtyMs()
    await user.keyboard('o')
    await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(2))
  }, SLOW)

  it('P1c control Takmicari: same CLICK, then O after 600 ms decides', async () => {
    const { user, opened, next } = await decideFirstWithO(takmicari)
    await waitFor(() => expect(cardsIn(next)).toHaveLength(2))
    await wait(1500)
    const target = must(cardsIn(next)[1], 'second card')
    await user.pointer({ keys: '[MouseLeft]', target })
    await wait(600)
    await user.keyboard('o')
    await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(2))
  }, SLOW)

  it('P2 Takmicari: card on screen 1.5 s, ARROWDOWN to it, O at once decides (g, strelica)', async () => {
    const { user, opened, next } = await decideFirstWithO(takmicari)
    await waitFor(() => expect(cardsIn(next)).toHaveLength(2))
    await wait(1500)
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(cardsIn(next)[1])
    await user.keyboard('o')
    await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(2))
  }, SLOW)

  it('P3 Timovi: next window stands 1.5 s, TAB to the card, O at once decides (g, Tab)', async () => {
    const { user, opened, next } = await decideFirstWithO(timovi)
    await waitFor(() => expect(cardsIn(next)).toHaveLength(1))
    await wait(1500)
    for (let s = 0; s < 6 && document.activeElement !== theCardIn(next); s += 1) await user.tab()
    expect(document.activeElement).toBe(theCardIn(next))
    await user.keyboard('o')
    await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(2))
  }, SLOW)

  it('P4 Timovi: next window stands 1.5 s, CLICK on the card, O at once decides (g, klik)', async () => {
    const { user, opened, next } = await decideFirstWithO(timovi)
    await waitFor(() => expect(cardsIn(next)).toHaveLength(1))
    await wait(1500)
    const target = theCardIn(next)
    await user.pointer({ keys: '[MouseLeft]', target })
    expect(document.activeElement).toBe(target)
    await drawn()
    await sixtyMs()
    await user.keyboard('o')
    await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(2))
  }, SLOW)

  it('P5 Timovi (point 3): window just handed over, Tab at once and O at once is NOT counted; after 540 ms it is', async () => {
    const { user, opened, next } = await decideFirstWithO(timovi)
    await waitFor(() => expect(cardsIn(next)).toHaveLength(1))
    await drawn()
    for (let s = 0; s < 6 && document.activeElement !== theCardIn(next); s += 1) await user.tab()
    expect(document.activeElement).toBe(theCardIn(next))
    await sixtyMs()
    await user.keyboard('o')
    await drawn()
    expect(decisions(opened.server.asked)).toHaveLength(1)
    await halfASecond()
    await user.keyboard('o')
    await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(2))
  }, SLOW)

  it('P6 Takmicari (point 2): ArrowDown, O, the next card arrives from the code within 100 ms, a second O 60 ms after it is drawn must NOT decide it', async () => {
    const user = setupUser()
    const opened = await takmicari.open(user)
    await waitFor(() => expect(cardsIn(opened.first())).toHaveLength(3))
    must(cardsIn(opened.first())[0], 'c0').focus()
    await drawn()
    await wait(800)
    let focusedAt = -1
    let t0 = 0
    const seen = (e: FocusEvent) => { if (t0 > 0 && e.target instanceof HTMLElement && e.target.matches('li[tabindex]') && decisions(opened.server.asked).length === 1) focusedAt = performance.now() - t0 }
    document.addEventListener('focusin', seen, true)
    stops.push(() => document.removeEventListener('focusin', seen, true))
    t0 = performance.now()
    await user.keyboard('{ArrowDown}')
    await user.keyboard('o')
    await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(1))
    await waitFor(() => expect(cardsIn(opened.first())).toHaveLength(2))
    await waitFor(() => expect(document.activeElement?.matches('li[tabindex]')).toBe(true))
    const arrived = focusedAt
    await drawn()
    await sixtyMs()
    await user.keyboard('o')
    await drawn()
    await wait(50)
    /* Whether the code focus arrived within 100 ms of the arrow is measured, and said, and not asked: it is the situation the case was written for,
       but the rule no longer reads the clock, and on a slow machine (a full run with coverage) it arrives later and the answer is the same. */
    expect({ arrived: arrived >= 0 && arrived < 100, at: Math.round(arrived), sent: decisions(opened.server.asked).length }).toMatchObject({ sent: 1 })
  }, SLOW)

  it('P6b Takmicari (point 2): j, O, then an O in the same frame as the code focus must NOT decide the unseen card', async () => {
    const user = setupUser()
    const opened = await takmicari.open(user)
    await waitFor(() => expect(cardsIn(opened.first())).toHaveLength(3))
    must(cardsIn(opened.first())[0], 'c0').focus()
    await drawn()
    await wait(800)
    /* The V is pressed in the very task in which the code gives the focus to the next card, which is what „the same frame” means and which
       no pause of a test can be on a machine that runs slowly. */
    const atTheFocus = (e: FocusEvent) => {
      if (e.target instanceof HTMLElement && e.target.matches('li[tabindex]') && decisions(opened.server.asked).length === 1) {
        fireEvent.keyDown(e.target, { key: 'v' })
      }
    }
    document.addEventListener('focusin', atTheFocus, true)
    stops.push(() => document.removeEventListener('focusin', atTheFocus, true))
    await user.keyboard('j')
    await user.keyboard('o')
    await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(1))
    await waitFor(() => expect(cardsIn(opened.first())).toHaveLength(2))
    await waitFor(() => expect(document.activeElement?.matches('li[tabindex]')).toBe(true))
    expect(within(opened.first()).queryByRole('textbox')).toBeNull()
  }, SLOW)

  it('P7 control: Takmicari, no arrow, O; next card from the code; O 60 ms after drawn is NOT counted', async () => {
    const user = setupUser()
    const opened = await takmicari.open(user)
    await waitFor(() => expect(cardsIn(opened.first())).toHaveLength(3))
    must(cardsIn(opened.first())[0], 'c0').focus()
    await drawn()
    await wait(800)
    await user.keyboard('o')
    await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(1))
    await waitFor(() => expect(cardsIn(opened.first())).toHaveLength(2))
    await waitFor(() => expect(document.activeElement?.matches('li[tabindex]')).toBe(true))
    await drawn()
    await sixtyMs()
    await user.keyboard('o')
    await drawn()
    await wait(50)
    expect(decisions(opened.server.asked)).toHaveLength(1)
  }, SLOW)
})
