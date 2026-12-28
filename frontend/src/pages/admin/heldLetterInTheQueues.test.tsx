import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
      renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, '2026-12-20')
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

for (const one of SCREENS) {
  describe(`the window of „${one.name}”`, () => {
    /** The first card decided with a press that is no repeat, and the card of the next task standing with the focus on it. */
    async function afterTheFirst(atOnce?: (next: HTMLElement) => void) {
      const user = setupUser()
      const opened = await one.open(user)

      await waitFor(() => expect(theCardIn(opened.first())).toBeInTheDocument())
      theCardIn(opened.first()).focus()
      await drawn()
      await user.keyboard('o')
      await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(1))
      const next = await opened.second()

      /* Said the moment a window of „Timovi” stands, before the slow queries below: a window is drawn two frames after it is put on
         the page, and on a slow machine the queries take longer than that. */
      if (one.name === 'Timovi') {
        atOnce?.(next)
      }

      await waitFor(() => expect(within(next).getAllByRole('button', { name: /^Odobri/ })).toHaveLength(one.name === 'Timovi' ? 1 : 2))
      const card = theCardIn(next)

      if (document.activeElement !== card) {
        card.focus()
      }

      return { user, opened, card }
    }

    it('counts an O held down as one press: the repeats decide nothing of the next task', async () => {
      const { opened, card } = await afterTheFirst()

      await drawn()
      await halfASecond()

      for (let repeat = 0; repeat < 5; repeat += 1) {
        fireEvent.keyDown(card, { key: 'o', repeat: true })
      }

      await drawn()
      expect(decisions(opened.server.asked)).toHaveLength(1)
    }, SLOW)

    it('hears no letter before the card it is pressed at has been drawn, and the same letter after it', async () => {
      const { user, opened, card } = await afterTheFirst((next) => {
        const at = must(next.querySelector('li[tabindex]'), 'the card')

        fireEvent.keyDown(at, { key: 'v' })
        fireEvent.keyDown(at, { key: 'i' })
      })

      /* The focus has just reached the card and no frame has been drawn since: the letter was pressed at something nobody saw. */
      if (one.name === 'Takmičari') {
        await user.keyboard('v')
        await user.keyboard('i')
      }

      expect(within(card).queryByRole('textbox')).toBeNull()
      expect(decisions(opened.server.asked)).toHaveLength(1)

      await drawn()
      await halfASecond()
      await user.keyboard('o')
      await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(2))
    }, SLOW)

    it('does not count a second O in the first moments after the card is shown, and counts it after the half second', async () => {
      const { user, opened } = await afterTheFirst()

      await drawn()
      await sixtyMs()
      await user.keyboard('o')
      await drawn()
      expect(decisions(opened.server.asked)).toHaveLength(1)

      await halfASecond()
      await user.keyboard('o')
      await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(2))
    }, SLOW)

    it('counts a different letter in the first moments as a press of its own: V opens the box of the reason at once', async () => {
      const { user, card, opened } = await afterTheFirst()

      await drawn()
      await sixtyMs()
      await user.keyboard('v')
      await waitFor(() => expect(within(card).getByRole('textbox')).toBeInTheDocument())
      expect(decisions(opened.server.asked)).toHaveLength(1)
    }, SLOW)

    it('lets a hand that moves the focus over a card already on the page decide it at once: Tab, then O, however soon', async () => {
      const { user, opened, card } = await afterTheFirst()

      await drawn()
      await halfASecond()
      /* The card has stood for more than half a second. The focus leaves it and comes back, as Tab and an arrow bring it. */
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur()
      }

      /* As Tab brings it: the key goes to the document and the focus follows. */
      fireEvent.keyDown(document.body, { key: 'Tab' })
      card.focus()
      await user.keyboard('o')
      await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(2))
    }, SLOW)

    it('measures the half second from the card shown and not from the window put on the page', async () => {
      const user = setupUser()
      const opened = await one.open(user)

      await waitFor(() => expect(theCardIn(opened.first())).toBeInTheDocument())
      /* The window has stood for more than half a second when the first card is decided. */
      await drawn()
      await halfASecond()
      fireEvent.keyDown(document.body, { key: 'Tab' })
      theCardIn(opened.first()).focus()
      /* Longer than a focus counts as the hand's own after a key (100 ms), so the next card, which the queue focuses itself, is a new one. */
      await act(() => new Promise<void>((done) => setTimeout(done, 150)))
      await user.keyboard('o')
      await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(1))
      const next = await opened.second()

      await waitFor(() => expect(within(next).getAllByRole('button', { name: /^Odobri/ })).toHaveLength(one.name === 'Timovi' ? 1 : 2))
      const card = theCardIn(next)

      if (document.activeElement !== card) {
        card.focus()
      }

      await drawn()
      await sixtyMs()
      await user.keyboard('o')
      await drawn()
      expect(decisions(opened.server.asked)).toHaveLength(1)
    }, SLOW)

    it('counts the first O at a card after a card decided with the pointer as a first press, though an O decided the one before that', async () => {
      const { user, opened } = await afterTheFirst()

      await drawn()
      await halfASecond()
      await user.click(must(within(await opened.second()).getAllByRole('button', { name: /^Odobri/ })[0], 'its approval'))
      await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(2))
      const last = one.name === 'Timovi' ? await screen.findByRole('dialog', { name: 'Predlog tima: Tim 22' }) : await opened.second()

      await waitFor(() => expect(within(last).getAllByRole('button', { name: /^Odobri/ })).toHaveLength(1))
      const card = theCardIn(last)

      if (document.activeElement !== card) {
        card.focus()
      }

      await drawn()
      await sixtyMs()
      await user.keyboard('o')
      await waitFor(() => expect(decisions(opened.server.asked)).toHaveLength(3))
    }, SLOW)

    it('leaves a letter held in a field, and a letter with a modifier, to the field and to the browser', async () => {
      const { user, card } = await afterTheFirst()

      await drawn()
      await halfASecond()
      await user.keyboard('v')
      const field = await within(card).findByRole('textbox')

      field.focus()
      /* `fireEvent` says false when the event was cancelled: a held „o” in a field is a letter held, and Ctrl+O is the browser's. */
      expect(fireEvent.keyDown(field, { key: 'o', repeat: true })).toBe(true)
      expect(fireEvent.keyDown(card, { key: 'o', repeat: true, ctrlKey: true })).toBe(true)
      expect(fireEvent.keyDown(card, { key: 'o', repeat: true })).toBe(false)
    }, SLOW)
  })
}

/**
 * AND A HELD LETTER KEEPS A CHANGED CARD SILENT, as in the window of a run (review of PR 1116): the box stops the repeats
 * before the card hears them, and the silence has to count them all the same.
 */
describe('a card that changed under a held O', () => {
  it('is silent for half a second after the last repeat, and then heard', async () => {
    let posted = 0
    const roster: { competitorId: number; memberNumber: string }[] = JSON.parse(JSON.stringify(rosterServed.competitors))
    const server = serverThat((path, init) =>
      (init?.method ?? 'GET') !== 'GET'
        ? /decision$/.test(path)
          ? (posted += 1) === 1
            ? new Response(JSON.stringify({ reason: 'Tekst je promenjen, pogledaj ga ponovo.' }), { status: 409, headers: { 'content-type': 'application/json' } })
            : json({ id: 1, state: 'approved' })
          : null
        : path === '/api/roster'
          ? json({ seasonOnSale: 2027, competitors: roster.map((one) => (one.competitorId === 104 ? { ...one, memberNumber: '000010' } : one)) })
          : path === '/api/frozen-seasons'
            ? json([{ season: 2027 }])
            : path === '/api/statements/lines'
              ? json([])
              : path === '/api/verification'
                ? json(biographies(2).map((row) => ({ ...row, body: posted === 0 ? 'Stare reči.' : 'Nove reči.' })))
                : null,
    )
    stops.push(server.stop)

    const user = setupUser()

    renderAt('/sr/administracija/takmicari', 'superadmin')
    await screen.findByRole('table', { name: 'Takmičari (administracija)' })
    const row = must(screen.getByRole('link', { name: 'Jovana Radić' }).closest('tr'), 'the row')
    await user.click(within(row).getByRole('button', { name: 'Odobri biografiju' }))
    const window = await screen.findByRole('dialog', { name: 'Moderacija profila: Jovana Radić' })
    await drawn()
    await halfASecond()

    const clock = vi.spyOn(performance, 'now').mockReturnValue(1_000_000)

    try {
      await user.click(must(within(window).getAllByRole('button', { name: /^Odobri/ })[0], 'the button'))
      await waitFor(() => expect(within(window).getAllByText('Nove reči.')).toHaveLength(2))
      await drawn()

      const card = theCardIn(window)

      act(() => card.focus())
      clock.mockReturnValue(1_000_400)
      fireEvent.keyDown(card, { key: 'o', repeat: true })
      clock.mockReturnValue(1_000_800)
      fireEvent.keyDown(card, { key: 'o' })
      expect(decisions(server.asked)).toHaveLength(1)
      expect(within(card).getByRole('alert')).toHaveTextContent('Tekst je promenjen')

      clock.mockReturnValue(1_002_000)
      fireEvent.keyDown(card, { key: 'o' })
      await waitFor(() => expect(decisions(server.asked)).toHaveLength(2))
    } finally {
      clock.mockRestore()
    }
  }, SLOW)
})
