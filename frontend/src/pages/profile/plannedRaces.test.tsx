import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache } from '../../data/client'
import type { Attending } from '../../data/types'
import { must } from '../../test/at'
import { hisPageAsServed } from '../../test/hisPage'
import { renderAt } from '../../test/render'
import { serverThat, type Asked } from '../../test/serverAnswers'
import { setupUser } from '../../test/user'

/**
 * THE RACES A MEMBER SAID HE IS GOING TO, AT THE HEAD OF THE LIST OF HIS RESULTS.
 *
 * Owner, 28.11.2026 (PDL P6): „Hocu da se izlistavaju trke na profilu takmičara za koje se prijavio da ide u
 * budućnosti", and chosen the same day: in the list of results, at the top, in another colour, „Planirano" where
 * the points stand, nearest first, gone once the day of the race has passed; seen by active members and the
 * administration and by nobody else.
 *
 * <p><b>The member is 000001</b>, who in the file is going to ten races, two of them on one event, and has
 * results of his own, so „at the head of the list" is a claim about a table that has rows under it.
 */

const HIS = '/sr/takmicar/000001'

/** Somebody signed in who is not the member whose profile it is. */
const ME = '000007'

/** The rows of the table of results, as the words of each row. */
function rows(): string[] {
  return within(screen.getAllByRole('table', { name: 'Trke' })[0] ?? document.body)
    .getAllByRole('row')
    .slice(1)
    .map((one) => one.textContent ?? '')
}

let attendance: { asked: Asked[]; stop: () => void } | null = null

/** Who is going, as the file has it, served at the address the profile asks: so the reads can be counted. */
function served(changed: (file: Attending[]) => Attending[] = (file) => file): void {
  const file: Attending[] = JSON.parse(readFileSync(join(process.cwd(), 'src', 'test', 'mock', 'attendance.json'), 'utf-8'))

  attendance = serverThat((path) =>
    path === '/api/attendance'
      ? new Response(JSON.stringify(changed(file)), { status: 200, headers: { 'content-type': 'application/json' } })
      : null,
  )
}

function readsOfIt(): number {
  return (attendance?.asked ?? []).filter((one) => one.path === '/api/attendance').length
}

beforeEach(() => {
  clearResourceCache()
})

afterEach(() => {
  attendance?.stop()
  attendance = null
})

describe('the planned races on a profile', () => {
  it('stand at the head of his results, nearest first, each saying „Planirano" where the points stand', async () => {
    served()
    renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

    await screen.findAllByText('Planirano')

    const drawn = rows()
    const planned = drawn.filter((one) => one.includes('Planirano'))

    expect(planned.length).toBe(10)
    /* Every planned row above every result. */
    expect(drawn.slice(0, planned.length)).toEqual(planned)
    expect(drawn.length).toBeGreaterThan(planned.length)
    /* Nearest first: the race of 30 January, then 27 February, and the two races of one event apart, by day. */
    expect(must(planned[0], 'the first').startsWith('30. 1. 2027.')).toBe(true)
    expect(must(planned[0], 'the first')).toContain('Podgorička desetka')
    expect(must(planned[1], 'the second').startsWith('27. 2. 2027.')).toBe(true)
    expect(planned.filter((one) => one.includes('Beogradski maraton'))).toHaveLength(2)
  })

  it('wears the columns of the head, and hides on a telephone the ones the head hides', async () => {
    /* `styles/tableWidths.test.ts` holds the head and the row of a result alike; a planned row is drawn by
       another file, so the same two questions are asked of it here: as many cells as headings, and the same
       columns taken off a telephone. */
    served()
    renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

    await screen.findAllByText('Planirano')

    const table = must(screen.getAllByRole('table', { name: 'Trke' })[0], 'the table')
    const heads = within(table).getAllByRole('columnheader')
    const planned = must(table.querySelector('tr.profile__planned'), 'a planned row')
    const hiddenOf = (cells: Element[]) =>
      cells.flatMap((one, place) => (one.classList.contains('table__hide-phone') ? [place] : []))

    expect(planned.children).toHaveLength(heads.length)
    expect(hiddenOf([...planned.children])).toEqual(hiddenOf(heads))
    expect(hiddenOf(heads)).not.toEqual([])
  })

  it('is gone once the day of the race has passed, by the day the page is read on', async () => {
    served()
    renderAt(HIS, 'competitor', ME, undefined, '2027-02-01')

    await screen.findAllByText('Planirano')

    const planned = rows().filter((one) => one.includes('Planirano'))

    expect(planned).toHaveLength(9)
    expect(planned.some((one) => one.includes('Podgorička desetka'))).toBe(false)
    /* A race run today is still ahead (owner, 07.11.2026). */
    expect(must(planned[0], 'the first').startsWith('27. 2. 2027.')).toBe(true)
  })

  it('shows only his own planned races and not anybody else going to the same races', async () => {
    served((file) => [...file, { raceId: 1292, memberNumber: ME }, { raceId: 95, memberNumber: '000002' }])
    renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

    await screen.findAllByText('Planirano')

    expect(rows().filter((one) => one.includes('Planirano'))).toHaveLength(10)
  })

  it('draws no planned race whose event the calendar does not serve, since there is nothing for it to lead to', async () => {
    served()
    const file: { id: number }[] = JSON.parse(readFileSync(join(process.cwd(), 'src', 'test', 'mock', 'events.json'), 'utf-8'))
    /* Podgorička desetka, the nearest of his ten, is left out of the calendar. */
    const calendar = serverThat((path) =>
      path === '/api/events'
        ? new Response(JSON.stringify(file.filter((one) => one.id !== 1121)), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        : null,
    )

    try {
      renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

      await screen.findAllByText('Planirano')

      const planned = rows().filter((one) => one.includes('Planirano'))

      expect(planned).toHaveLength(9)
      expect(planned.some((one) => one.includes('Podgorička desetka'))).toBe(false)
    } finally {
      calendar.stop()
    }
  })

  it('is read by the administration', async () => {
    served()
    renderAt(HIS, 'superadmin', null, undefined, '2026-08-01')

    expect((await screen.findAllByText('Planirano')).length).toBe(10)
  })

  it('is not shown to a visitor, and nothing is asked for him', async () => {
    served()
    renderAt(HIS, 'visitor', null, undefined, '2026-08-01')

    await screen.findByRole('heading', { name: /Trke/ })
    expect(screen.queryByText('Planirano')).toBeNull()
    expect(readsOfIt()).toBe(0)
  })

  it('is not shown to a member the session says has lapsed, and nothing is asked for him', async () => {
    served()
    const session = hisPageAsServed({ memberNumber: ME, active: false })

    try {
      renderAt(HIS, 'visitor', null, undefined, '2026-08-01')

      await screen.findByRole('heading', { name: /Trke/ })
      await waitFor(() => expect(session.asked.some((one) => one.path === '/api/me')).toBe(true))
      await act(async () => {
        await new Promise((settled) => {
          setTimeout(settled, 0)
        })
      })

      expect(screen.queryByText('Planirano')).toBeNull()
      expect(readsOfIt()).toBe(0)
    } finally {
      session.stop()
    }
  })

  it('stands alone in the table on a profile with no results, above the sentence that there are none', async () => {
    served((file) => [...file, { raceId: 1292, memberNumber: '000031' }])
    renderAt('/sr/takmicar/000031', 'competitor', ME, undefined, '2026-08-01')

    expect(await screen.findByText('Planirano')).toBeVisible()
    expect(rows()).toHaveLength(1)
    expect(must(rows()[0], 'the planned row')).toContain('Topla Voda Trail')
  })

  it('says so when who is going cannot be read, with a way to ask again, and draws no planned row', async () => {
    const user = setupUser()
    let fails = true

    attendance = serverThat((path) =>
      path === '/api/attendance'
        ? fails
          ? new Response('', { status: 500 })
          : new Response(readFileSync(join(process.cwd(), 'src', 'test', 'mock', 'attendance.json'), 'utf-8'), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            })
        : null,
    )

    renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

    /* Waited for by the profile and the failed read, and then asked once with half the clock of the case, so a
       screen that drew the failure as nothing planned fails on this sentence and not on the clock of the case
       (`btl/CLAUDE.md`, section 25). */
    await screen.findByRole('heading', { name: /Trke/ })
    await waitFor(() => expect(readsOfIt()).toBeGreaterThan(0))
    await waitFor(() => expect(screen.getByText('Planirane trke se ne mogu učitati.')).toBeVisible(), { timeout: 2500 })
    expect(screen.queryByText('Planirano')).toBeNull()

    fails = false
    await user.click(screen.getByRole('button', { name: 'Pokušaj ponovo' }))

    expect((await screen.findAllByText('Planirano')).length).toBe(10)
  })
})
