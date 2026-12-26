import { configure, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ROUTES, seoKeyFor } from '../../app/routes'
import { clearResourceCache } from '../../data/client'
import { aLapsedMembersPage } from '../../test/hisPage'
import { renderAt } from '../../test/render'
import { serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { MY_CALENDAR } from './calendarInThePhone'

/**
 * „KALENDAR U TELEFONU” WHILE IT IS TAKEN OFF THE PORTAL (owner, 26.12.2026: „samo neka ne moze da se pridje tim
 * sekcijama”). The switch is held off here whatever it says, so these cases go on measuring the shut portal after it is
 * brought back; the cases of the page itself hold it on the same way (`phoneCalendarScreen.test.tsx`).
 *
 * <p>The server here would answer a calendar to anybody who asked, so that nothing drawn and nothing asked is the
 * portal's own doing and not the server's.
 */
vi.mock('../../app/phoneCalendarSwitch', () => ({ PHONE_CALENDAR_ON: false }))

configure({ asyncUtilTimeout: SLOW / 2 })

const WHO = {
  standing: { role: 'competitor', account: 1, member: { ...aLapsedMembersPage, active: true } },
  lapsed: { role: 'competitor', account: 1, member: aLapsedMembersPage },
}

const stops: (() => void)[] = []

afterEach(() => {
  while (stops.length > 0) {
    stops.pop()?.()
  }

  clearResourceCache()
})

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

function theServer(who: keyof typeof WHO): Asked[] {
  const server = serverThat((path) => {
    if (path === '/api/me') {
      return json(WHO[who])
    }

    return path === MY_CALENDAR ? json({ active: false, contents: 'whole', address: null, canMakeAnAddress: false }) : null
  })

  stops.push(server.stop)

  return server.asked
}

/** A moment for what is asked after the page is drawn. */
const aMoment = () => new Promise((resolve) => setTimeout(resolve, 100))

const askedForIt = (asked: Asked[]) => asked.filter((one) => one.path.startsWith(MY_CALENDAR))

describe('while the calendar of the telephone is off', () => {
  it('has no such address among its routes, nor words for one', () => {
    expect(ROUTES.map((one) => one.path)).not.toContain('kalendar-u-telefonu')
    expect(seoKeyFor('kalendar-u-telefonu')).toBeUndefined()
  })

  it('draws no way in on the calendar to a member whose fee stands, nor the room for one', async () => {
    const asked = theServer('standing')
    renderAt('/sr/kalendar', 'visitor', null)

    await screen.findByRole('button', { name: 'Danas' })
    await screen.findByRole('button', { name: /^Otvori (moj meni|nalog)/ })
    await aMoment()
    expect(screen.queryByRole('link', { name: 'Kalendar u telefonu' })).not.toBeInTheDocument()
    /* A class and not a role: an empty row has neither, and it is the row that would leave a gap. */
    expect(document.querySelector('.calendar__phone')).toBeNull()
    expect(askedForIt(asked)).toEqual([])
  }, SLOW)

  it.each([
    ['sr', 'a visitor', null],
    ['en', 'a visitor', null],
    ['sr', 'a member whose fee stands', 'standing'],
    ['en', 'a member whose fee stands', 'standing'],
    ['sr', 'a member whose fee has lapsed', 'lapsed'],
  ] as const)('answers its address in %s to %s as an address it does not have', async (locale, _who, who) => {
    const read = async (address: string) => {
      const asked = who === null ? [] : theServer(who)
      const drawn = renderAt(`/${locale}/${address}`, 'visitor', null)

      await waitFor(() => {
        expect(drawn.router.state.location.pathname).toBe(`/${locale}`)
      })
      const heading = await screen.findByRole('heading', { level: 1 })
      await aMoment()

      const found = { heading: heading.textContent, title: document.title }

      expect(askedForIt(asked)).toEqual([])
      drawn.unmount()
      clearResourceCache()

      return found
    }

    const nowhere = await read('nema-ove-strane')

    /* An address the portal does not have answers with the front page, replaced in the bar (owner, 30.07.2026). */
    expect(await read('kalendar-u-telefonu')).toEqual(nowhere)
  }, SLOW)

  it('says nothing of it to a member whose fee has lapsed, and asks the server nothing', async () => {
    const asked = theServer('lapsed')
    renderAt('/sr/moja-clanarina', 'visitor', null)

    await screen.findByRole('heading', { level: 1, name: 'Moja članarina' })
    await waitFor(() => {
      expect(asked.some((one) => one.path === '/api/me')).toBe(true)
    })
    await aMoment()
    await aMoment()
    expect(screen.queryByText(/kalendar u telefonu/i)).not.toBeInTheDocument()
    expect(askedForIt(asked)).toEqual([])
  }, SLOW)
})
