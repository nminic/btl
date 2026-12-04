import { act, configure, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { htmlElement, must } from '../../test/at'
import { renderAt } from '../../test/render'
import { refused, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { STATEMENT_LINES } from './statement'

/**
 * THE ARROWS BETWEEN THE LINES OF A BANK STATEMENT ON THE PAYMENTS SCREEN (owner, 29.11.2026, PDL „kretanje
 * strelicama od reda do reda na Uplatama gradi se zajedno sa ekranom Rezultati, posle njega"; O11: „na Uplatama
 * nema prečica od jednog tastera"; and 04.12.2026: Tab stays as it is). The precedent is
 * `resultsScreen.test.tsx`, and what holds there and here differs on purpose:
 *
 * - the arrows move from line to line and stop at either end; J, K, Home, End and the letters of the queue of
 *   results do nothing, and no key presses „Potvrdi" or „Nije članarina";
 * - **Tab stays as it was, forward and back** (on the queue of results the controls of every other row are taken out of
 *   it, and the row last in focus is a stop): no line is a stop, every control of every line is;
 * - the box of a member keeps its arrows: the focus stays in it and no line moves;
 * - a line set aside gives the focus to the line after it, or before it where it was the last.
 *
 * **The axes of the set-up are not one value:** three lines whose payers, ids and suggestions differ, the key is
 * asked of the SECOND (so „the first" and „the next" are different requests), and the line set aside is the middle
 * one in one case and the last in the other.
 */

configure({ asyncUtilTimeout: SLOW / 2 })

const PAYMENTS = '/sr/administracija/verifikacija/uplate'

const DUSKO = { competitorId: 4, memberNumber: '000004', firstName: 'Duško', lastName: 'Kunić', city: 'Beograd' }
const MARKO = { competitorId: 27, memberNumber: '000027', firstName: 'Marko', lastName: 'Marković', city: 'Niš' }
const ANA = { competitorId: 6, memberNumber: '000006', firstName: 'Ana', lastName: 'Anić', city: 'Zagreb' }

const owing = (one: typeof DUSKO) => ({ ...one, currency: 'RSD', expected: 4200, price: 4200, balance: 0 })

const DUE = { season: 2027, accounts: [owing(DUSKO), owing(MARKO), owing(ANA)] }

function aLine(id: number, payer: string, candidates: unknown[]): Record<string, unknown> {
  return {
    id,
    dated: '2026-10-23',
    statement: 1,
    position: id,
    payer,
    payerAccount: `200-000000000000${String(id)}-11`,
    amount: 4200,
    currency: 'RSD',
    paymentCode: '289',
    purpose: 'Članarina za 2027. godinu',
    reference: null,
    season: 2027,
    state: 'waiting',
    member: null,
    candidates,
    waitsBecause: 'noReference',
  }
}

const LINES = [
  aLine(11, 'PRVI PLATIŠA', [DUSKO]),
  aLine(12, 'DRUGI PLATIŠA', [MARKO]),
  aLine(13, 'TREĆI PLATIŠA', [ANA]),
]

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

let stop = (): void => {}

afterEach(() => {
  stop()
})

/** A server whose list of lines loses a line once it is set aside, as the real one does. */
function serving(setAside: (id: number) => Response | Promise<Response> = () => new Response(null, { status: 204 })): {
  asked: Asked[]
} {
  const gone = new Set<number>()
  const server = serverThat((path, init) => {
    if (path === '/api/payments' && (init?.method ?? 'GET') === 'GET') {
      return json(DUE)
    }

    if (path === STATEMENT_LINES) {
      return json(LINES.filter((one) => !gone.has(Number(one.id))))
    }

    const aside = /^\/api\/statements\/lines\/(\d+)\/set-aside$/.exec(path)

    if (aside !== null && init?.method === 'POST') {
      const id = Number(aside[1])

      return Promise.resolve(setAside(id)).then((answer) => {
        if (answer.ok) {
          gone.add(id)
        }

        return answer
      })
    }

    return null
  })

  stop = server.stop

  return { asked: server.asked }
}

async function theLines(): Promise<HTMLElement[]> {
  const table = await screen.findByRole('table', { name: /Uplate sa izvoda koje čekaju potvrdu/ })

  return within(table).getAllByRole('row').slice(1)
}

const lineOf = (lines: HTMLElement[], payer: string): HTMLElement =>
  must(
    lines.find((one) => within(one).queryByText(payer) !== null),
    `the line of ${payer}`,
  )

const focus = (one: HTMLElement): void => {
  act(() => {
    one.focus()
  })
}

const controlsOf = (line: HTMLElement): HTMLElement[] => [...line.querySelectorAll<HTMLElement>('input, button')]

const writes = (asked: Asked[]): string[] =>
  asked.filter((one) => one.init?.method === 'POST').map((one) => one.path)

describe('the arrows between the lines of a statement', () => {
  it('move from line to line with the arrows and stay at either end', async () => {
    const user = setupUser()
    serving()
    renderAt(PAYMENTS, 'superadmin')

    const [one, two, three] = (await theLines()).map((each) => htmlElement(each))

    focus(must(one, 'the first line'))
    await user.keyboard('{ArrowUp}')
    expect(one).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(two).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(three).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(three).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(two).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(one).toHaveFocus()
  }, SLOW)

  it('move from a button of a line to the next line, and the next arrow goes on from there', async () => {
    const user = setupUser()
    serving()
    renderAt(PAYMENTS, 'superadmin')

    const lines = await theLines()
    const first = lineOf(lines, 'PRVI PLATIŠA')

    focus(within(first).getByRole('button', { name: 'Nije članarina' }))
    await user.keyboard('{ArrowDown}')
    expect(lineOf(lines, 'DRUGI PLATIŠA')).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(lineOf(lines, 'TREĆI PLATIŠA')).toHaveFocus()
  }, SLOW)

  it('leave Tab as it is, forward and back: no line is a stop, and every control of every line is', async () => {
    const user = setupUser()
    serving()
    renderAt(PAYMENTS, 'superadmin')

    const lines = (await theLines()).map((each) => htmlElement(each))

    /* The lines can take the focus from an arrow and from nothing else. */
    for (const each of lines) {
      expect(each).toHaveAttribute('tabindex', '-1')
      expect(controlsOf(each).length).toBeGreaterThanOrEqual(3)
      expect(controlsOf(each).filter((control) => control.hasAttribute('tabindex'))).toEqual([])
    }

    /* THE STOPS OF TAB AS THE DOCUMENT HOLDS THEM, with no line among them: asked of the page, so a line that is a stop
       is a stop the walk below meets and this list does not. */
    const stops = [
      ...document.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]',
      ),
    ].filter((each) => each.tagName !== 'TR' && each.getAttribute('tabindex') !== '-1')

    expect(stops.length).toBeGreaterThan(lines.length * 3)

    const walked: Element[] = []

    for (let at = 0; at < stops.length; at += 1) {
      await user.tab()
      walked.push(must(document.activeElement, 'the element in focus'))
    }

    expect(walked).toEqual(stops)

    /* And back, from the last stop to the first, a line never in between: the walk a line that took the focus with a
       control of its own put a stop into. */
    const back: Element[] = []

    for (let at = 1; at < stops.length; at += 1) {
      await user.tab({ shift: true })
      back.push(must(document.activeElement, 'the element in focus'))
    }

    expect(back).toEqual([...stops].reverse().slice(1))
  }, SLOW)

  it('hear no key of one letter, no Home or End, nothing held with Ctrl, Alt, Meta or Shift, and press no control', async () => {
    const user = setupUser()
    const { asked } = serving()
    renderAt(PAYMENTS, 'superadmin')

    const lines = await theLines()
    const second = htmlElement(lineOf(lines, 'DRUGI PLATIŠA'))

    focus(second)
    await user.keyboard('jkoviSx?/{Home}{End}{Enter}{ }')
    await user.keyboard('{Control>}{ArrowDown}{/Control}{Alt>}{ArrowDown}{/Alt}{Meta>}{ArrowUp}{/Meta}{Shift>}{ArrowUp}{/Shift}')

    expect(second).toHaveFocus()
    expect(writes(asked)).toEqual([])
    expect(screen.queryByText(/Otvoren je red za uplatu sa izvoda/)).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  }, SLOW)

  it('leave the arrows to the box of a member: the focus stays in it, the list opens, and no line moves', async () => {
    const user = setupUser()
    serving()
    renderAt(PAYMENTS, 'superadmin')

    const lines = await theLines()
    const box = within(lineOf(lines, 'DRUGI PLATIŠA')).getByRole('combobox')

    focus(box)
    await user.keyboard('{ArrowUp}')
    expect(box).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(box).toHaveFocus()
    expect(box).toHaveAttribute('aria-expanded', 'true')
    await user.keyboard('{ArrowDown}{ArrowUp}')
    expect(box).toHaveFocus()
    expect(lineOf(lines, 'DRUGI PLATIŠA')).not.toHaveFocus()
  }, SLOW)

  it('give the focus to the line after one set aside, and to the line before it where it was the last', async () => {
    const user = setupUser()
    const { asked } = serving()
    renderAt(PAYMENTS, 'superadmin')

    const lines = await theLines()

    await user.click(within(lineOf(lines, 'DRUGI PLATIŠA')).getByRole('button', { name: 'Nije članarina' }))

    await waitFor(() => {
      expect(screen.queryByText('DRUGI PLATIŠA')).toBeNull()
    })
    await waitFor(() => {
      expect(lineOf(screen.getAllByRole('row'), 'TREĆI PLATIŠA')).toHaveFocus()
    })

    await user.click(within(lineOf(screen.getAllByRole('row'), 'TREĆI PLATIŠA')).getByRole('button', { name: 'Nije članarina' }))

    await waitFor(() => {
      expect(screen.queryByText('TREĆI PLATIŠA')).toBeNull()
    })
    await waitFor(() => {
      expect(lineOf(screen.getAllByRole('row'), 'PRVI PLATIŠA')).toHaveFocus()
    })
    expect(writes(asked)).toEqual([
      '/api/statements/lines/12/set-aside',
      '/api/statements/lines/13/set-aside',
    ])
  }, SLOW)

  it('gives the focus to the line before the last when the last of three is set aside, and not to the first', async () => {
    const user = setupUser()
    const { asked } = serving()
    renderAt(PAYMENTS, 'superadmin')

    const lines = await theLines()

    await user.click(within(lineOf(lines, 'TREĆI PLATIŠA')).getByRole('button', { name: 'Nije članarina' }))

    await waitFor(() => {
      expect(screen.queryByText('TREĆI PLATIŠA')).toBeNull()
    })
    await waitFor(() => {
      expect(lineOf(screen.getAllByRole('row'), 'DRUGI PLATIŠA')).toHaveFocus()
    })
    expect(lineOf(screen.getAllByRole('row'), 'PRVI PLATIŠA')).not.toHaveFocus()
    expect(writes(asked)).toEqual(['/api/statements/lines/13/set-aside'])
  }, SLOW)

  it('leaves the focus where the moderator went while the line was being set aside', async () => {
    let release: (answer: Response) => void = () => undefined
    const gate = new Promise<Response>((resolve) => {
      release = resolve
    })
    const user = setupUser()
    serving(() => gate)
    renderAt(PAYMENTS, 'superadmin')

    const lines = await theLines()
    const box = within(lineOf(lines, 'PRVI PLATIŠA')).getByRole('combobox')

    await user.click(within(lineOf(lines, 'DRUGI PLATIŠA')).getByRole('button', { name: 'Nije članarina' }))
    focus(box)
    release(new Response(null, { status: 204 }))

    await waitFor(() => {
      expect(screen.queryByText('DRUGI PLATIŠA')).toBeNull()
    })
    expect(box).toHaveFocus()
  }, SLOW)

  /* THE FOCUS IS GIVEN TO THE NEXT LINE ONLY WHERE IT WENT WITH THE LINE (review of PR 870): the case above takes the
     moderator to the box of ANOTHER LINE, which is still in the table, so a rule that gave the focus away whenever it
     was outside the line set aside would pass it. Here he goes to the search of the list under the table, outside it
     altogether, and the line leaving must not take him from there. */
  it('leaves the focus in the search under the table while the line was being set aside', async () => {
    let release: (answer: Response) => void = () => undefined
    const gate = new Promise<Response>((resolve) => {
      release = resolve
    })
    const user = setupUser()
    serving(() => gate)
    renderAt(PAYMENTS, 'superadmin')

    const lines = await theLines()
    const search = await screen.findByRole('searchbox')

    expect(lines.every((one) => !one.contains(search))).toBe(true)

    await user.click(within(lineOf(lines, 'DRUGI PLATIŠA')).getByRole('button', { name: 'Nije članarina' }))
    focus(search)
    release(new Response(null, { status: 204 }))

    await waitFor(() => {
      expect(screen.queryByText('DRUGI PLATIŠA')).toBeNull()
    })
    expect(search).toHaveFocus()
    expect(lineOf(screen.getAllByRole('row'), 'TREĆI PLATIŠA')).not.toHaveFocus()
  }, SLOW)

  it('keeps the focus on the button of a line the server refused to set aside', async () => {
    const user = setupUser()
    serving(() => refused('theStatementLineIsSettled', 409))
    renderAt(PAYMENTS, 'superadmin')

    const lines = await theLines()
    const button = within(lineOf(lines, 'DRUGI PLATIŠA')).getByRole('button', { name: 'Nije članarina' })

    await user.click(button)

    expect(await screen.findByText('Ova stavka izvoda je već zatvorena. Osveži stranicu.')).toBeVisible()
    expect(button).toHaveFocus()
    expect(screen.getByText('DRUGI PLATIŠA')).toBeVisible()
  }, SLOW)
})
