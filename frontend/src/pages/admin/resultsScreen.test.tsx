import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NO_RATING, type ServedPendingItem } from '../../data/types'
import sr from '../../i18n/sr.json'
import { htmlElement, must } from '../../test/at'
import { moderatorWith, renderAt } from '../../test/render'
import { serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { QUEUE } from './queues'

/**
 * THE SCREEN OF THE QUEUE OF RESULTS AS THE OWNER APPROVED IT ON 28.11.2026 („Odobravam ekrane"), the part of it
 * that is behaviour and not geometry (`geometry/resultsQueue.geometry.ts` asks Chrome the rest):
 *
 * - **no choice of rows** (O13, owner, 28.11.2026: „Nigde gde postoji kvacica za odobravanje, ne treba da postoji
 *   opcija Odobri izabrane ... A odobri sve treba da postoji"), so neither a box on a row nor a button for the
 *   rows chosen, and „Odobri sve" stays;
 * - **the keys** (O11: „strelice, Enter, O odobri, V odbij, I ispravi, S slika ... ? spisak prečica; rade samo dok
 *   je fokus u spisku"; X went with the choice of rows): each a press of the row's own control, heard on the row
 *   and nowhere else;
 * - **the list is one stop for Tab**, and after a decision the focus goes to the next row (plan of
 *   administration 14.4, approved with the drafts);
 * - **the race whole in the title of its cell**, which the dots cut on a desktop;
 * - **where to go when nothing waits** (plan 7.7).
 *
 * **The axes of the set-up are not one value:** three runs on three different days, sent on three other days,
 * so a row is never told apart by being the first; the reader signed in (000001) is none of their members; the
 * row the keys are asked of is the SECOND, so a key that pressed the first row's control is a different request.
 */

/* EVERY WAIT HAS HALF THE CASE'S CLOCK (`saveWhileSaving.test.tsx`'s arrangement, CLAUDE.md section 25), so a
   wait that does not come true fails on its own assertion and never on the clock of the case. */
configure({ asyncUtilTimeout: SLOW / 2 })

const PATH = `/sr/${QUEUE.results.path}`

const A_RUN = {
  queue: 'results' as const,
  subjectId: '',
  city: '',
  country: '',
  rating: NO_RATING,
  kind: '' as const,
  raceKind: 'length',
  distanceKm: 10,
  ascentM: 50,
  descentM: 40,
  seconds: 3300,
  link: '',
  body: '',
  photoId: null,
  crop: null,
  eventId: null,
  eventName: null,
  eventKind: null,
}

const FIRST: ServedPendingItem = {
  ...A_RUN,
  id: 901,
  date: '2027-03-08',
  raceDate: '2027-03-01',
  memberNumber: '000701',
  who: 'Ana Anić',
  subject: 'Beogradska desetka',
  raceId: 11,
}

const SECOND: ServedPendingItem = {
  ...A_RUN,
  id: 902,
  date: '2027-03-09',
  raceDate: '2027-03-02',
  memberNumber: '000702',
  who: 'Bojan Bojić',
  subject: 'Brdska trka',
  kind: 'correction',
  raceId: 12,
  link: 'https://primer.rs/brdska',
  body: 'Startni broj 77',
  city: 'Valjevo',
  country: 'RS',
}

const THIRD: ServedPendingItem = {
  ...A_RUN,
  id: 903,
  date: '2027-03-10',
  raceDate: '2027-03-03',
  memberNumber: '000703',
  who: 'Vera Verić',
  subject: 'Niška desetka',
  raceId: 13,
  photoId: 77,
  crop: { x: 0.5, y: 0.5, size: 1 },
}

/** A run on a race the calendar does not hold: no „Ispravi" on its row. */
const NEW_RACE: ServedPendingItem = {
  ...A_RUN,
  id: 904,
  date: '2027-03-11',
  raceDate: '2027-03-04',
  memberNumber: '000704',
  who: 'Goran Gorić',
  subject: 'Trka van kalendara',
  raceId: null,
  raceKind: 'free',
}

const THE_OTHER_TABS: unknown[] = JSON.parse(
  readFileSync(join(process.cwd(), 'src', 'test', 'mock', 'verification.json'), 'utf-8'),
)

const answering = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function serverWith(
  runs: ServedPendingItem[],
  others: unknown[] = THE_OTHER_TABS,
  /** What a decision about each run waits for before it is answered: nothing, unless a case holds one back. */
  held: (id: string) => Promise<void> = () => Promise.resolve(),
): { asked: Asked[]; stop: () => void } {
  return serverThat((path, init) => {
    if (path === '/api/verification' && (init?.method ?? 'GET') === 'GET') {
      return answering([...runs, ...others])
    }

    const decision = /^\/api\/verification\/([^/]+)\/decision$/.exec(path)

    return decision !== null && init?.method === 'POST'
      ? held(decision[1] ?? '').then(() => answering({ id: 1, state: 'approved' }))
      : null
  })
}

/** An answer about one run held back until the case lets it go. */
function holding(run: number): { held: (id: string) => Promise<void>; release: () => void } {
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })

  return { held: (id) => (id === String(run) ? gate : Promise.resolve()), release: () => release() }
}

const decisionsIn = (asked: Asked[]): string[] =>
  asked.filter((one) => one.path.endsWith('/decision')).map((one) => one.path)

async function theRows(): Promise<HTMLElement[]> {
  const table = await screen.findByRole('table', { name: sr.review.waiting })

  return within(table).getAllByRole('row').slice(1)
}

const rowOf = (rows: HTMLElement[], memberNumber: string): HTMLElement =>
  must(
    rows.find((one) => within(one).queryByText(memberNumber) !== null),
    `the row of ${memberNumber}`,
  )

/** Every control of a row that a press can reach, the links among them. */
const controlsOf = (row: HTMLElement): HTMLElement[] => [...row.querySelectorAll<HTMLElement>('a[href], button')]

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the queue of results as the owner approved it', () => {
  it('offers no box to choose a row with and no approval of the rows chosen, beside the one for all', async () => {
    const server = serverWith([FIRST, SECOND, THIRD])

    try {
      renderAt(PATH, 'superadmin', '000001')

      /* Asked over a table that holds rows, so „no box" is not the emptiness of an empty table. */
      expect(await theRows()).toHaveLength(3)
      expect(screen.queryAllByRole('checkbox')).toEqual([])
      expect(screen.queryByRole('button', { name: /izabran/i })).toBeNull()
      expect(screen.getByRole('button', { name: sr.verification.approveAll })).toBeVisible()
    } finally {
      server.stop()
    }
  }, SLOW)

  it('is one stop for Tab: the controls of every row but the one in focus are out of its order', async () => {
    const server = serverWith([FIRST, SECOND, THIRD])

    try {
      renderAt(PATH, 'superadmin', '000001')

      const [first, second] = await theRows()
      const one = must(first, 'the first row')
      const two = must(second, 'the second row')

      expect(one).toHaveAttribute('tabindex', '0')
      expect(two).toHaveAttribute('tabindex', '-1')
      expect(controlsOf(one).filter((each) => each.hasAttribute('tabindex'))).toEqual([])
      /* The link of the race and the address in his words among them, and not only the buttons. */
      expect(controlsOf(two).some((each) => each.tagName === 'A')).toBe(true)
      expect(controlsOf(two).every((each) => each.getAttribute('tabindex') === '-1')).toBe(true)

      act(() => {
        two.focus()
      })

      await waitFor(() => {
        expect(two).toHaveAttribute('tabindex', '0')
      })
      expect(one).toHaveAttribute('tabindex', '-1')
      expect(controlsOf(two).filter((each) => each.hasAttribute('tabindex'))).toEqual([])
      expect(controlsOf(one).every((each) => each.getAttribute('tabindex') === '-1')).toBe(true)
    } finally {
      server.stop()
    }
  }, SLOW)

  it('moves between the rows with the arrows and with J and K, and stays at either end', async () => {
    const user = setupUser()
    const server = serverWith([FIRST, SECOND, THIRD])

    try {
      renderAt(PATH, 'superadmin', '000001')

      const [one, two, three] = (await theRows()).map((each) => htmlElement(each))

      act(() => {
        one?.focus()
      })
      await user.keyboard('{ArrowDown}')
      expect(two).toHaveFocus()
      await user.keyboard('j')
      expect(three).toHaveFocus()
      await user.keyboard('{ArrowDown}')
      expect(three).toHaveFocus()
      await user.keyboard('k')
      expect(two).toHaveFocus()
      await user.keyboard('{ArrowUp}')
      expect(one).toHaveFocus()
      await user.keyboard('{ArrowUp}')
      expect(one).toHaveFocus()
    } finally {
      server.stop()
    }
  }, SLOW)

  it('approves with O the row in focus and no other, and gives the focus to the row after it', async () => {
    const user = setupUser()
    const server = serverWith([FIRST, SECOND, THIRD])

    try {
      renderAt(PATH, 'superadmin', '000001')

      const rows = await theRows()

      act(() => {
        rowOf(rows, '000701').focus()
      })
      await user.keyboard('{ArrowDown}o')

      await waitFor(() => {
        expect(decisionsIn(server.asked)).toEqual(['/api/verification/902/decision'])
      })
      await waitFor(() => {
        expect(rowOf(screen.getAllByRole('row'), '000703')).toHaveFocus()
      })
    } finally {
      server.stop()
    }
  }, SLOW)

  it('gives the focus to the row before where the last row is decided', async () => {
    const user = setupUser()
    const server = serverWith([FIRST, SECOND])

    try {
      renderAt(PATH, 'superadmin', '000001')

      const rows = await theRows()

      act(() => {
        rowOf(rows, '000702').focus()
      })
      await user.keyboard('o')

      await waitFor(() => {
        expect(decisionsIn(server.asked)).toEqual(['/api/verification/902/decision'])
      })
      await waitFor(() => {
        expect(rowOf(screen.getAllByRole('row'), '000701')).toHaveFocus()
      })
    } finally {
      server.stop()
    }
  }, SLOW)

  it('does not approve with O a row whose picture nobody has seen, and does once it has loaded', async () => {
    const user = setupUser()
    const server = serverWith([FIRST, THIRD])

    try {
      renderAt(PATH, 'superadmin', '000001')

      const row = rowOf(await theRows(), '000703')

      act(() => {
        row.focus()
      })
      await user.keyboard('o')
      expect(decisionsIn(server.asked)).toEqual([])

      fireEvent.load(within(row).getByRole('img'))
      await user.keyboard('o')
      await waitFor(() => {
        expect(decisionsIn(server.asked)).toEqual(['/api/verification/903/decision'])
      })
    } finally {
      server.stop()
    }
  }, SLOW)

  it('opens with V the reason box and with I the panel of figures, of the row in focus', async () => {
    const user = setupUser()
    const server = serverWith([FIRST, SECOND, THIRD])

    try {
      renderAt(PATH, 'superadmin', '000001')

      const rows = await theRows()

      act(() => {
        rowOf(rows, '000702').focus()
      })
      await user.keyboard('v')
      expect(await screen.findByRole('group', { name: sr.review.sendBack })).toBeVisible()
      /* The box is the second row's: refusing it sends the decision about 902. */
      await user.type(screen.getByLabelText(new RegExp(sr.review.reason)), 'Nema dokaza')
      await user.click(screen.getByRole('button', { name: sr.review.confirmSendBack }))
      await waitFor(() => {
        expect(decisionsIn(server.asked)).toEqual(['/api/verification/902/decision'])
      })

      await waitFor(() => {
        expect(rowOf(screen.getAllByRole('row'), '000703')).toHaveFocus()
      })
      await user.keyboard('i')
      const panel = await screen.findByRole('group', { name: sr.review.amendTitle })

      expect(panel).toBeVisible()
      expect(screen.queryByRole('group', { name: sr.review.sendBack })).toBeNull()
    } finally {
      server.stop()
    }
  }, SLOW)

  it('hears nothing outside the list, nothing with a key held with it, and nothing for X', async () => {
    const user = setupUser()
    const server = serverWith([FIRST, SECOND, NEW_RACE])

    try {
      renderAt(PATH, 'superadmin', '000001')

      const rows = await theRows()
      const first = rowOf(rows, '000701')

      /* Outside the list: on the button of the sweep, and typing in the reason box. */
      act(() => {
        screen.getByRole('button', { name: sr.verification.approveAll }).focus()
      })
      await user.keyboard('ovi?')
      expect(screen.queryByRole('group', { name: sr.review.sendBack })).toBeNull()
      expect(screen.queryByRole('dialog')).toBeNull()

      await user.click(within(first).getByRole('button', { name: sr.review.sendBack }))
      const reason = screen.getByLabelText(new RegExp(sr.review.reason))

      await user.type(reason, 'ovi')
      expect(reason).toHaveValue('ovi')
      expect(screen.queryByRole('group', { name: sr.review.amendTitle })).toBeNull()

      /* On the row, with a key held: a shortcut of the browser, and not this list's. */
      act(() => {
        first.focus()
      })
      await user.keyboard('{Control>}o{/Control}{Alt>}o{/Alt}{Meta>}o{/Meta}')
      /* X chose a row until the choice went (O13), and chooses nothing now. */
      await user.keyboard('x')
      /* And I on a row that has no „Ispravi", on a race the calendar does not hold. */
      act(() => {
        rowOf(screen.getAllByRole('row'), '000704').focus()
      })
      await user.keyboard('i')

      expect(decisionsIn(server.asked)).toEqual([])
      expect(screen.queryByRole('group', { name: sr.review.amendTitle })).toBeNull()
    } finally {
      server.stop()
    }
  }, SLOW)

  it('opens with S the picture of the row in focus, and nothing on a row that has none', async () => {
    const user = setupUser()
    const server = serverWith([FIRST, THIRD])
    const pressed: Element[] = []

    vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(function (this: HTMLElement) {
      pressed.push(this)
    })

    try {
      renderAt(PATH, 'superadmin', '000001')

      const rows = await theRows()

      act(() => {
        rowOf(rows, '000701').focus()
      })
      await user.keyboard('s')
      expect(pressed).toEqual([])

      act(() => {
        rowOf(rows, '000703').focus()
      })
      await user.keyboard('s')
      expect(pressed).toEqual([within(rowOf(rows, '000703')).getByRole('img').closest('a')])
    } finally {
      server.stop()
    }
  }, SLOW)

  it('folds and unfolds the row in focus with Enter, and Enter on a button of it is that button', async () => {
    const user = setupUser()
    const server = serverWith([FIRST, SECOND])

    try {
      renderAt(PATH, 'superadmin', '000001')

      const row = rowOf(await theRows(), '000701')
      const arrow = () => within(row).getByRole('button', { name: /: Ana Anić$/ })

      expect(arrow()).toHaveAttribute('aria-expanded', 'false')
      expect(arrow()).toHaveAccessibleName(sr.verification.openCardNamed.replace('{name}', 'Ana Anić'))

      act(() => {
        row.focus()
      })
      await user.keyboard('{Enter}')
      expect(arrow()).toHaveAttribute('aria-expanded', 'true')
      expect(arrow()).toHaveAccessibleName(sr.verification.foldCardNamed.replace('{name}', 'Ana Anić'))
      expect(row.className).toContain('review-table__row--open')
      /* The arrow says what it opens: the cell of the race. */
      expect(htmlElement(document.getElementById(must(arrow().getAttribute('aria-controls'), 'the cell')))).toBe(
        within(row).getAllByRole('cell')[2],
      )
      await user.keyboard('{Enter}')
      expect(arrow()).toHaveAttribute('aria-expanded', 'false')

      /* Enter on „Odbij" opens its box and folds nothing. */
      act(() => {
        within(row).getByRole('button', { name: sr.review.sendBack }).focus()
      })
      await user.keyboard('{Enter}')
      expect(await screen.findByRole('group', { name: sr.review.sendBack })).toBeVisible()
      expect(arrow()).toHaveAttribute('aria-expanded', 'false')

      /* And the press of the arrow folds it too, one row at a time. */
      await user.click(arrow())
      expect(arrow()).toHaveAttribute('aria-expanded', 'true')
      await user.click(within(rowOf(screen.getAllByRole('row'), '000702')).getByRole('button', { name: /: Bojan Bojić$/ }))
      expect(arrow()).toHaveAttribute('aria-expanded', 'false')
      /* And a second press of the open row's own arrow folds it. */
      const theOther = within(rowOf(screen.getAllByRole('row'), '000702')).getByRole('button', { name: /: Bojan Bojić$/ })

      expect(theOther).toHaveAttribute('aria-expanded', 'true')
      await user.click(theOther)
      expect(theOther).toHaveAttribute('aria-expanded', 'false')
    } finally {
      server.stop()
    }
  }, SLOW)

  it('lists every key in a box opened by „?" or by its line, and Escape gives the focus back', async () => {
    const user = setupUser()
    const server = serverWith([FIRST, SECOND])

    try {
      renderAt(PATH, 'superadmin', '000001')

      const row = rowOf(await theRows(), '000702')

      act(() => {
        row.focus()
      })
      await user.keyboard('?')

      const box = await screen.findByRole('dialog', { name: sr.review.keys.title })

      expect(within(box).getAllByRole('definition').map((one) => one.textContent)).toEqual([
        sr.review.keys.rows,
        sr.review.keys.open,
        sr.review.keys.approve,
        sr.review.keys.refuse,
        sr.review.keys.amend,
        sr.review.keys.picture,
        sr.review.keys.list,
      ])
      expect(within(box).getAllByRole('term').map((one) => one.textContent)).toEqual([
        `↑ ↓ ${sr.review.keys.or} K J`,
        'Enter',
        'O',
        'V',
        'I',
        'S',
        '?',
      ])
      /* No X among them, nor „/". */
      expect(box.textContent).not.toMatch(/\bX\b|\//u)

      await user.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(row).toHaveFocus()

      await user.click(screen.getByRole('button', { name: `? ${sr.review.keys.lineAll}` }))
      expect(await screen.findByRole('dialog', { name: sr.review.keys.title })).toBeVisible()
      await user.click(screen.getByRole('button', { name: sr.review.keys.close }))
      expect(screen.queryByRole('dialog')).toBeNull()
    } finally {
      server.stop()
    }
  }, SLOW)

  it('says the key in the box of each control, and tells it to a reader', async () => {
    const user = setupUser()
    const server = serverWith([FIRST])

    try {
      renderAt(PATH, 'superadmin', '000001')

      const row = rowOf(await theRows(), '000701')

      for (const [word, key] of [
        [sr.review.approve, 'O'],
        [sr.review.sendBack, 'V'],
        [sr.review.amend, 'I'],
      ] as const) {
        const button = within(row).getByRole('button', { name: word })

        expect(button).toHaveAttribute('aria-keyshortcuts', key)
        await user.hover(button)
        expect(document.querySelector('.action-tip__words')?.getAttribute('data-word')).toBe(`${word} (${key})`)
        await user.unhover(button)
      }
    } finally {
      server.stop()
    }
  }, SLOW)

  it('holds the whole of the race in the title of its cell, in the order the cell draws it', async () => {
    /* A town with no country on the run off the calendar, so the town is said with and without one. */
    const server = serverWith([FIRST, SECOND, { ...NEW_RACE, city: 'Negde' }])

    try {
      renderAt(PATH, 'superadmin', '000001')

      const rows = await theRows()
      const race = (row: HTMLElement) => htmlElement(within(row).getAllByRole('cell')[2])

      expect(race(rowOf(rows, '000702'))).toHaveAttribute(
        'title',
        `Brdska trka primer.rs · ${sr.admin.corrected} · Startni broj 77 · ${sr.newResult.city}: Valjevo (Srbija)`,
      )
      expect(race(rowOf(rows, '000701'))).toHaveAttribute('title', 'Beogradska desetka')
      expect(race(rowOf(rows, '000704'))).toHaveAttribute(
        'title',
        `${sr.review.newRace} · Trka van kalendara · ${sr.newResult.city}: Negde`,
      )
    } finally {
      server.stop()
    }
  }, SLOW)
})

/**
 * THE FOCUS AFTER A DECISION GOES TO THE NEXT ROW ONLY WHERE IT WENT WITH THE DECIDED ROW (review of PR 858, V1).
 * The answer of the server arrives late, and the moderator does not wait for it: he opens the reason box of another
 * row and types, or moves down the list. A focus taken from there turned the letters he typed next into keys of the
 * row it landed on, and in the review a reason typed for 903 sent a decision about 902 as well. Each answer here is
 * held back and let go while the moderator is somewhere else, and what is asked is that nothing but the decision he
 * made was sent, and that his focus is where he left it.
 */
describe('a late answer about one row', () => {
  const PLAIN: ServedPendingItem = { ...THIRD, photoId: null, crop: null }

  it('leaves the focus in the reason box of another row, so the words typed after it are words', async () => {
    const user = setupUser()
    const late = holding(901)
    const server = serverWith([FIRST, SECOND, PLAIN], THE_OTHER_TABS, late.held)

    try {
      renderAt(PATH, 'superadmin', '000001')

      const rows = await theRows()

      await user.click(within(rowOf(rows, '000701')).getByRole('button', { name: sr.review.approve }))
      await user.click(within(rowOf(rows, '000703')).getByRole('button', { name: sr.review.sendBack }))

      const reason = screen.getByLabelText(new RegExp(sr.review.reason))

      await user.type(reason, 'Ne')
      late.release()
      await waitFor(() => {
        expect(screen.queryByText('000701')).toBeNull()
      })
      await user.keyboard(' o dokazu')

      expect(reason).toHaveFocus()
      expect(reason).toHaveValue('Ne o dokazu')
      expect(decisionsIn(server.asked)).toEqual(['/api/verification/901/decision'])
    } finally {
      server.stop()
    }
  }, SLOW)

  it('leaves the focus on the row the arrows moved it to, so the next O approves that row', async () => {
    const user = setupUser()
    const late = holding(901)
    const server = serverWith([FIRST, SECOND, PLAIN], THE_OTHER_TABS, late.held)

    try {
      renderAt(PATH, 'superadmin', '000001')

      const rows = await theRows()

      act(() => {
        rowOf(rows, '000701').focus()
      })
      await user.keyboard('o{ArrowDown}{ArrowDown}')
      expect(rowOf(rows, '000703')).toHaveFocus()

      late.release()
      await waitFor(() => {
        expect(screen.queryByText('000701')).toBeNull()
      })
      expect(rowOf(screen.getAllByRole('row'), '000703')).toHaveFocus()

      await user.keyboard('o')
      await waitFor(() => {
        expect(decisionsIn(server.asked)).toEqual(['/api/verification/901/decision', '/api/verification/903/decision'])
      })
    } finally {
      server.stop()
    }
  }, SLOW)
})

describe('the queue of results with nothing in it', () => {
  it('says so, and names the next queue that has something waiting, by its name and with no number', async () => {
    const server = serverWith([])

    try {
      renderAt(PATH, 'superadmin', '000001')

      expect(await screen.findByText(sr.review.empty)).toBeVisible()

      /* The queue after this one in the strip, which has something waiting in the files of the suite. */
      const next = await screen.findByRole('link', { name: sr.verification.payments })

      expect(next).toHaveAttribute('href', `/sr/${QUEUE.payments.path}`)
      expect(must(next.parentElement, 'the sentence').textContent).toBe(
        `${sr.review.empty} ${sr.review.next} ${sr.verification.payments}`,
      )
    } finally {
      server.stop()
    }
  }, SLOW)

  it('steps over a queue with nothing waiting, to the first one that has something', async () => {
    /* Teams come before the profiles in the strip, and nothing waits among the teams here. */
    const server = serverWith(
      [],
      THE_OTHER_TABS.filter((one) => typeof one === 'object' && one !== null && 'queue' in one && one.queue === 'profiles'),
    )

    try {
      renderAt(PATH, 'moderator', null, moderatorWith(['queue:results', 'queue:teams', 'queue:profiles']))

      const sentence = must((await screen.findByText(sr.review.empty)).parentElement, 'the sentence')
      const next = await within(sentence).findByRole('link')

      expect(next).toHaveAccessibleName(sr.verification.profiles)
      expect(next).toHaveAttribute('href', `/sr/${QUEUE.profiles.path}`)
    } finally {
      server.stop()
    }
  }, SLOW)

  it('says only that, to somebody whose only queue is this one', async () => {
    const server = serverWith([])

    try {
      renderAt(PATH, 'moderator', null, moderatorWith(['queue:results']))

      const said = await screen.findByText(sr.review.empty)

      expect(must(said.parentElement, 'the sentence').textContent).toBe(sr.review.empty)
      expect(screen.queryByText(sr.review.next)).toBeNull()
    } finally {
      server.stop()
    }
  }, SLOW)
})
