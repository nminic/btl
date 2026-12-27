import { act, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { clearResourceCache } from '../../data/client'
import type { Attending } from '../../data/types'
import { must } from '../../test/at'
import { hisPageAsServed } from '../../test/hisPage'
import { renderAt } from '../../test/render'
import { serverThat, type Asked } from '../../test/serverAnswers'

/**
 * THE SMALL NUMBER ON A TILE: HOW MANY MEMBERS ARE GOING (owner, 28.11.2026, PDL P6), under the dots since 27.12.2026
 * („Može li broj ljudi ispod tačkica, u redu gde su vreme i mesto? Taman se prištedi prostor").
 *
 * Chosen between offered outcomes the same day: seen by active members only, and not by the administration as
 * such; counting DIFFERENT members going to any race of the event; nothing where nobody is going.
 *
 * <p><b>The event is `Beogradski maraton`</b>, of two races, with 000001 on both, 000032 on the short one and
 * 999999 on the long one: three different members and four rows, so a count of rows says 4 where the owner's
 * count says 3, and a count of one race says 2.
 */

const THE_MONTH = '/sr/kalendar?mesec=2027-04'

const ME = '000007'

let attendance: { asked: Asked[]; stop: () => void } | null = null

beforeEach(() => {
  clearResourceCache()
  const file = readFileSync(join(process.cwd(), 'src', 'test', 'mock', 'attendance.json'), 'utf-8')

  attendance = serverThat((path) =>
    path === '/api/attendance'
      ? new Response(file, { status: 200, headers: { 'content-type': 'application/json' } })
      : null,
  )
})

afterEach(() => {
  attendance?.stop()
  attendance = null
})

function readsOfIt(): number {
  return (attendance?.asked ?? []).filter((one) => one.path === '/api/attendance').length
}

/** The tile of the event, by its link. */
async function tile(): Promise<HTMLElement> {
  const links = await screen.findAllByRole('link', { name: /Beogradski maraton/ })

  return must(
    links.find((one) => one.getAttribute('href') === '/sr/kalendar/beogradski-maraton-2027'),
    'the tile of the event',
  )
}

describe('the number of members going, on the calendar', () => {
  it('counts the different members going to any race of the event, after the dots', async () => {
    const file: Attending[] = JSON.parse(readFileSync(join(process.cwd(), 'src', 'test', 'mock', 'attendance.json'), 'utf-8'))

    /* The setting, asked before it is used: four rows, three members, over the event's two races. */
    expect(file.filter((one) => one.raceId === 125 || one.raceId === 126)).toHaveLength(4)

    renderAt(THE_MONTH, 'competitor', ME)

    const chip = await tile()

    await waitFor(() => expect(chip.querySelector('.tile__going')).not.toBeNull())

    const going = must(chip.querySelector('.tile__going'), 'the number')

    expect(going.textContent).toBe('3idu 3 člana')
    expect(going.previousElementSibling?.classList.contains('tile__lengths')).toBe(true)
  })

  it('stands before the dots on the page of the day, which keeps the one line it had', async () => {
    renderAt('/sr/kalendar/dan/2027-04-03', 'competitor', ME)

    const chip = await tile()

    await waitFor(() => expect(chip.querySelector('.chip__going')).not.toBeNull())

    const going = must(chip.querySelector('.chip__going'), 'the number')

    expect(going.textContent).toBe('3idu 3 člana, ')
    expect(going.nextElementSibling?.classList.contains('length-dot')).toBe(true)
    /* And nothing of the month came with it: no hour, no place, no box. */
    expect(chip.className).toBe('chip chip--featured')
    expect(chip).not.toHaveTextContent('Beograd,')
  })

  it('draws nothing on a tile nobody is going to', async () => {
    renderAt(THE_MONTH, 'competitor', ME)

    const chip = await tile()

    await waitFor(() => expect(chip.querySelector('.tile__going')).not.toBeNull())

    const others = [...document.querySelectorAll('a.tile')].filter(
      (one) => one.getAttribute('href') !== '/sr/kalendar/beogradski-maraton-2027',
    )

    /* Never the only tile of the month: the number stands on the one event somebody is going to. */
    expect(others.length).toBeGreaterThan(0)
    expect(others.filter((one) => one.querySelector('.tile__going') !== null)).toEqual([])
  })

  it('is not drawn to a visitor, and nothing is asked for him', async () => {
    renderAt(THE_MONTH, 'visitor', null)

    const chip = await tile()

    expect(chip.querySelector('.tile__going')).toBeNull()
    expect(readsOfIt()).toBe(0)
  })

  it('is not drawn to the administration that is not an active member, and nothing is asked for it', async () => {
    renderAt(THE_MONTH, 'superadmin', null)

    const chip = await tile()

    expect(chip.querySelector('.tile__going')).toBeNull()
    expect(readsOfIt()).toBe(0)
  })

  it('is not drawn to a member the session says has lapsed', async () => {
    const session = hisPageAsServed({ memberNumber: ME, active: false })

    try {
      renderAt(THE_MONTH, 'visitor', null)

      const chip = await tile()

      await waitFor(() => expect(session.asked.some((one) => one.path === '/api/me')).toBe(true))
      await act(async () => {
        await new Promise((settled) => {
          setTimeout(settled, 0)
        })
      })

      expect(chip.querySelector('.tile__going')).toBeNull()
      expect(readsOfIt()).toBe(0)
    } finally {
      session.stop()
    }
  })

  it('is drawn to a moderator who is an active member', async () => {
    renderAt(THE_MONTH, 'moderator', ME)

    const chip = await tile()

    await waitFor(() => expect(chip.querySelector('.tile__going')).not.toBeNull())
  })
})
