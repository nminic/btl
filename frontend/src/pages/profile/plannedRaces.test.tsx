import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache } from '../../data/client'
import type { Attending, Race } from '../../data/types'
import { must } from '../../test/at'
import { hisPageAsServed } from '../../test/hisPage'
import { renderAt } from '../../test/render'
import { serverThat, type Asked } from '../../test/serverAnswers'
import { setupUser } from '../../test/user'

/**
 * THE RACES A MEMBER SAID HE IS GOING TO, IN A SMALL TABLE OF THEIR OWN ABOVE HIS RESULTS.
 *
 * Owner, 28.11.2026 (PDL P6): „Hocu da se izlistavaju trke na profilu takmičara za koje se prijavio da ide u
 * budućnosti", and chosen the same day: nearest first, „Planirano" where the points stand, gone once the day of
 * the race has passed, seen by active members and the administration and by nobody else; and „ipak ih izdvojiti u
 * posebnu tabelicu", so they stand apart from the season and the length chosen for the results, and nothing stands
 * where there are none.
 *
 * <p><b>The member is 000001</b>, who in the file is going to ten races, two of them on one event, and has
 * results of his own, so „apart from the results" is a claim about a page that has both.
 */

const HIS = '/sr/takmicar/000001'

/** Somebody signed in who is not the member whose profile it is, and who plans nothing in the file. */
const ME = '000007'

/** The table of the planned races, which is named by the words alone. */
const PLANNED = 'Planirane trke'

/** The heading and its button, which say the number of the planned races after the words, as „Trke 283" does. */
const HEADED = /^Planirane trke \d+$/

/** Whatever the heading of the planned races says, with a number or without: for a block that is not there. */
const ANY_HEADING = /^Planirane trke/

/** The rows of the table of the planned races, as the words of each row. */
function plannedRows(): string[] {
  return within(screen.getByRole('table', { name: PLANNED }))
    .getAllByRole('row')
    .slice(1)
    .map((one) => one.textContent ?? '')
}

/** Opens the folded block (it stands folded, owner 30.11.2026) and answers its table. */
async function opened(timeout?: number): Promise<HTMLElement> {
  const toggle = await screen.findByRole('button', { name: HEADED }, timeout === undefined ? undefined : { timeout })

  if (toggle.getAttribute('aria-expanded') === 'false') {
    await setupUser().click(toggle)
  }

  return screen.findByRole('table', { name: PLANNED })
}

let attendance: { asked: Asked[]; stop: () => void } | null = null

function file(): Attending[] {
  return JSON.parse(readFileSync(join(process.cwd(), 'src', 'test', 'mock', 'attendance.json'), 'utf-8'))
}

/** Who is going, as the file has it or changed, served at the address the profile asks, so the reads can be counted. */
function served(changed: (rows: Attending[]) => Attending[] = (rows) => rows): void {
  attendance = serverThat((path) =>
    path === '/api/attendance'
      ? new Response(JSON.stringify(changed(file())), { status: 200, headers: { 'content-type': 'application/json' } })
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
  it('stand FOLDED until the heading is pressed, and the heading is the button that says whether they are open', async () => {
    served()
    const user = setupUser()

    renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

    const toggle = await screen.findByRole('button', { name: HEADED })

    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('heading', { level: 2, name: HEADED })).toContainElement(toggle)
    expect(screen.queryByRole('table', { name: PLANNED })).toBeNull()

    await user.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    const table = screen.getByRole('table', { name: PLANNED })

    expect(table).toBeVisible()
    expect(toggle.getAttribute('aria-controls')).toBe(must(table.closest('[id]'), 'the panel').id)

    await user.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('table', { name: PLANNED })).toBeNull()
  })

  it('says how many races are planned beside the heading, folded and open, and counts the planned ones and nothing else', async () => {
    served()
    renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

    /* Folded: the number is there, in the name of the button and in what is drawn, as „Trke 180" has it. */
    const toggle = await screen.findByRole('button', { name: ANY_HEADING })

    expect(toggle).toHaveAccessibleName('Planirane trke 10')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(within(toggle).getByText('10')).toBeVisible()

    /* Not the number of his results, which stands beside the other heading and is another number. */
    const results = screen.getByRole('heading', { level: 2, name: /^Trke \d+$/ })
    const ran = Number(within(results).getByText(/^\d+$/).textContent)

    expect(ran).toBeGreaterThan(10)

    await setupUser().click(toggle)

    expect(toggle).toHaveAccessibleName('Planirane trke 10')
    expect(plannedRows()).toHaveLength(10)
  })

  it('opens and closes from the keyboard', async () => {
    served()
    const user = setupUser()

    renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

    const toggle = await screen.findByRole('button', { name: HEADED })

    toggle.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('table', { name: PLANNED })).toBeVisible()
    await user.keyboard(' ')
    expect(screen.queryByRole('table', { name: PLANNED })).toBeNull()
  })

  it('says a failed read at once, not folded away', async () => {
    attendance = serverThat((path) => (path === '/api/attendance' ? new Response('', { status: 500 }) : null))
    renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

    await waitFor(() => expect(screen.getByText('Planirane trke se ne mogu učitati.')).toBeVisible(), { timeout: 2500 })
    expect(screen.queryByRole('button', { name: ANY_HEADING })).toBeNull()
  })

  it('names a race of a time by its dot alone, with no hours, as a free race stands, while a race of a length keeps its length', async () => {
    served()
    const races: Race[] = JSON.parse(readFileSync(join(process.cwd(), 'src', 'test', 'mock', 'races.json'), 'utf-8'))
    const changed = serverThat((path) =>
      path === '/api/races'
        ? new Response(
            JSON.stringify(
              races.map((one) =>
                one.id === 957
                  ? { ...one, kind: 'time', limitSeconds: 3600, distanceKm: 0 }
                  : one.id === 51
                    ? { ...one, kind: 'free', limitSeconds: 0, distanceKm: 0 }
                    : one,
              ),
            ),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        : null,
    )

    try {
      renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

      await opened()

      const rows = plannedRows()
      const time = must(rows.find((one) => one.startsWith('30. 1. 2027.')), 'the race of a time')
      const free = must(rows.find((one) => one.startsWith('27. 2. 2027.') && one.includes('Avala')), 'the free race')
      const length = must(rows.find((one) => one.startsWith('3. 4. 2027.')), 'a race of a length')

      expect(time).toBe('30. 1. 2027.Podgorička desetkaBez zadate dužine: 157157Planirano')
      expect(free).toBe("27. 2. 2027.Avala Trail 2023Bez zadate dužine: 310310Planirano")
      expect(length).toBe('3. 4. 2027.Beogradski maratonKraća trka: 2,47 km1116Planirano')
    } finally {
      changed.stop()
    }
  })

  it('draws the dot of a race of a time or a free one violet, as the calendar does a race with no length, and a race of a length in its own colour (owner, 30.11.2026)', async () => {
    served()
    const races: Race[] = JSON.parse(readFileSync(join(process.cwd(), 'src', 'test', 'mock', 'races.json'), 'utf-8'))
    const changed = serverThat((path) =>
      path === '/api/races'
        ? new Response(
            JSON.stringify(
              races.map((one) =>
                one.id === 957
                  ? { ...one, kind: 'time', limitSeconds: 3600, distanceKm: 0 }
                  : one.id === 51
                    ? { ...one, kind: 'free', limitSeconds: 0, distanceKm: 0 }
                    : one,
              ),
            ),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        : null,
    )

    try {
      renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

      const table = await opened()
      const rows = within(table).getAllByRole('row').slice(1)
      const dotOf = (starts: string, also = ''): string => {
        const row = must(
          rows.find((one) => (one.textContent ?? '').startsWith(starts) && (one.textContent ?? '').includes(also)),
          `the row of ${starts}`,
        )
        return must(row.querySelector('.profile__dot'), 'its dot').className
      }

      expect(dotOf('30. 1. 2027.')).toBe('profile__dot profile__dot--unmeasured')
      expect(dotOf('27. 2. 2027.', 'Avala')).toBe('profile__dot profile__dot--unmeasured')
      expect(dotOf('3. 4. 2027.')).toBe('profile__dot profile__dot--short')

      const nameOf = (starts: string, also = ''): string =>
        must(
          rows.find((one) => (one.textContent ?? '').startsWith(starts) && (one.textContent ?? '').includes(also)),
          `the row of ${starts}`,
        ).textContent ?? ''

      expect(nameOf('30. 1. 2027.')).toContain('Bez zadate dužine: ')
      expect(nameOf('27. 2. 2027.', 'Avala')).toContain('Bez zadate dužine: ')
      expect(nameOf('3. 4. 2027.')).toContain('Kraća trka: ')
      expect(nameOf('3. 4. 2027.')).not.toContain('Bez zadate dužine')
    } finally {
      changed.stop()
    }
  })

  it('stand in a table of their own under a heading, nearest first, each saying „Planirano" where the points stand', async () => {
    served()
    renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

    const table = await opened()
    const planned = plannedRows()

    expect(screen.getByRole('heading', { level: 2, name: HEADED })).toBeVisible()
    expect(planned).toHaveLength(10)
    expect(planned.every((one) => one.endsWith('Planirano'))).toBe(true)
    /* Nearest first: the race of 30 January, then 27 February, and the two races of one event apart, by day. */
    expect(must(planned[0], 'the first').startsWith('30. 1. 2027.')).toBe(true)
    expect(must(planned[0], 'the first')).toContain('Podgorička desetka')
    expect(must(planned[1], 'the second').startsWith('27. 2. 2027.')).toBe(true)
    expect(planned.filter((one) => one.includes('Beogradski maraton'))).toHaveLength(2)
    /* Apart from the results: the table of the results is another table, and carries no planned race. */
    const results = must(screen.getAllByRole('table', { name: 'Trke' })[0], 'the results')

    expect(results).not.toBe(table)
    expect(within(results).queryByText('Planirano')).toBeNull()
    expect(table.compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('is not narrowed by the season or the length chosen for the results', async () => {
    served()
    renderAt(`${HIS}?sezona=2025&duzina=marathon`, 'competitor', ME, undefined, '2026-08-01')

    /* Asked once the profile and who is going have been read, with half the clock of the case, so a table that
       followed the filters fails on this and not on the clock (`btl/CLAUDE.md`, section 25). */
    await screen.findByRole('heading', { name: /Trke/ })
    await opened(2500)

    expect(plannedRows()).toHaveLength(10)
  })

  it('wears as many cells as headings, and hides on a telephone the columns its head hides', async () => {
    served()
    renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

    const table = await opened()
    const heads = within(table).getAllByRole('columnheader')
    const row = must(within(table).getAllByRole('row')[1], 'a planned row')
    const hiddenOf = (cells: Element[]) =>
      cells.flatMap((one, place) => (one.classList.contains('table__hide-phone') ? [place] : []))

    expect(row.children).toHaveLength(heads.length)
    expect(hiddenOf([...row.children])).toEqual(hiddenOf(heads))
    expect(hiddenOf(heads)).not.toEqual([])
  })

  it('is gone once the day of the race has passed, by the day the page is read on', async () => {
    served()
    renderAt(HIS, 'competitor', ME, undefined, '2027-02-01')

    await opened()

    const planned = plannedRows()

    expect(planned).toHaveLength(9)
    expect(planned.some((one) => one.includes('Podgorička desetka'))).toBe(false)
    expect(must(planned[0], 'the first').startsWith('27. 2. 2027.')).toBe(true)
  })

  it('shows only his own planned races and not anybody else going to the same races', async () => {
    served((rows) => [
      ...rows,
      { raceId: 1292, memberNumber: ME, resultEntered: false },
      { raceId: 95, memberNumber: '000002', resultEntered: false },
    ])
    renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

    await opened()

    expect(plannedRows()).toHaveLength(10)
  })

  it('is gone once the server says a result of his on THAT race is in, and the count beside the heading with it (owner, 07.12.2026)', async () => {
    /* „ILI kad se clanu unese rezultat sa planirane trke". His result on the first morning of the Belgrade
       marathon (race 125, 3. 4. 2027.), while the second morning of the same event (race 126) has none; and
       another member's result on Avala Trail (race 51), which he is going to as well. */
    served((rows) =>
      rows.map((one) =>
        (one.raceId === 125 && one.memberNumber === '000001') || (one.raceId === 51 && one.memberNumber === '000002')
          ? { ...one, resultEntered: true }
          : one,
      ),
    )
    renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

    const toggle = await screen.findByRole('button', { name: HEADED })

    expect(toggle).toHaveAccessibleName('Planirane trke 9')

    await opened()

    const planned = plannedRows()

    expect(planned).toHaveLength(9)
    expect(planned.some((one) => one.startsWith('3. 4. 2027.'))).toBe(false)
    expect(planned.filter((one) => one.startsWith('4. 4. 2027.') && one.includes('Beogradski maraton'))).toHaveLength(
      1,
    )
    expect(planned.filter((one) => one.includes('Avala Trail'))).toHaveLength(1)
  })

  it('stands nowhere once a result is in on every race he planned, not even its heading', async () => {
    served((rows) => rows.map((one) => (one.memberNumber === '000001' ? { ...one, resultEntered: true } : one)))
    renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

    await screen.findByRole('heading', { name: /Trke/ })
    await waitFor(() => expect(readsOfIt()).toBeGreaterThan(0))
    await act(async () => {
      await new Promise((settled) => {
        setTimeout(settled, 0)
      })
    })

    expect(screen.queryByRole('button', { name: ANY_HEADING })).toBeNull()
    expect(screen.queryByRole('heading', { name: ANY_HEADING })).toBeNull()
  })

  it('draws no planned race whose event the calendar does not serve, since there is nothing for it to lead to', async () => {
    served()
    const events: { id: number }[] = JSON.parse(
      readFileSync(join(process.cwd(), 'src', 'test', 'mock', 'events.json'), 'utf-8'),
    )
    const calendar = serverThat((path) =>
      path === '/api/events'
        ? new Response(JSON.stringify(events.filter((one) => one.id !== 1121)), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        : null,
    )

    try {
      renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

      await opened()

      expect(plannedRows()).toHaveLength(9)
      expect(plannedRows().some((one) => one.includes('Podgorička desetka'))).toBe(false)
      /* The number counts what is drawn: a race with no event is in neither the rows nor the count. */
      expect(screen.getByRole('button', { name: 'Planirane trke 9' })).toBeVisible()
    } finally {
      calendar.stop()
    }
  })

  it('stands nowhere for a member who plans nothing, not even its heading', async () => {
    served()
    renderAt('/sr/takmicar/000007', 'competitor', '000002', undefined, '2026-08-01')

    await screen.findByRole('heading', { name: /Trke/ })
    await waitFor(() => expect(readsOfIt()).toBeGreaterThan(0))
    await act(async () => {
      await new Promise((settled) => {
        setTimeout(settled, 0)
      })
    })

    expect(screen.queryByRole('heading', { name: ANY_HEADING })).toBeNull()
    expect(screen.queryByRole('table', { name: PLANNED })).toBeNull()
  })

  it('is read by the administration', async () => {
    served()
    renderAt(HIS, 'superadmin', null, undefined, '2026-08-01')

    await opened()

    expect(plannedRows()).toHaveLength(10)
  })

  it('is not shown to a visitor, and nothing is asked for him', async () => {
    served()
    renderAt(HIS, 'visitor', null, undefined, '2026-08-01')

    await screen.findByRole('heading', { name: /Trke/ })
    expect(screen.queryByRole('heading', { name: ANY_HEADING })).toBeNull()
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

      expect(screen.queryByRole('heading', { name: ANY_HEADING })).toBeNull()
      expect(readsOfIt()).toBe(0)
    } finally {
      session.stop()
    }
  })

  it('says so when who is going cannot be read, with a way to ask again, and draws no planned row', async () => {
    const user = setupUser()
    let fails = true

    attendance = serverThat((path) =>
      path === '/api/attendance'
        ? fails
          ? new Response('', { status: 500 })
          : new Response(JSON.stringify(file()), { status: 200, headers: { 'content-type': 'application/json' } })
        : null,
    )

    renderAt(HIS, 'competitor', ME, undefined, '2026-08-01')

    /* Asked once with half the clock of the case, so a screen that drew the failure as nothing planned fails on
       this sentence and not on the clock (`btl/CLAUDE.md`, section 25). */
    await screen.findByRole('heading', { name: /Trke/ })
    await waitFor(() => expect(readsOfIt()).toBeGreaterThan(0))
    await waitFor(() => expect(screen.getByText('Planirane trke se ne mogu učitati.')).toBeVisible(), { timeout: 2500 })
    expect(screen.queryByRole('table', { name: PLANNED })).toBeNull()

    fails = false
    await user.click(screen.getByRole('button', { name: 'Pokušaj ponovo' }))

    await opened()
    expect(plannedRows()).toHaveLength(10)
  })
})
