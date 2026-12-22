import { act, configure, screen, waitFor } from '@testing-library/react'
import { getConfig } from '@testing-library/dom'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../../data/client'
import sr from '../../i18n/sr.json'
import { renderAt } from '../../test/render'
import { serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { ADDRESS, json, sample } from '../../test/theRosterScreen'
import { setupUser } from '../../test/user'

/**
 * THE FORM OF SOMEBODY WITH NO NUMBER, `administracija/podaci-clana/:id`: which key it takes and which key it saves to.
 *
 * <p>Carried over from the cases of the screen Uplate, which goes (phase 5d).
 */

/* Every wait has half of what a case has, so one that never comes is told by its own assertion (btl, section 25). */
const waitsOf = getConfig().asyncUtilTimeout

beforeAll(() => {
  configure({ asyncUtilTimeout: SLOW / 2 })
})

afterAll(() => {
  configure({ asyncUtilTimeout: waitsOf })
})

beforeEach(() => {
  clearResourceCache()
})

const SARA = {
  memberNumber: null,
  firstName: 'Sara',
  lastName: 'Nikolić',
  fatherName: 'Jovan',
  gender: 'F',
  birthDate: '1990-05-15',
  idNumber: 'AB123',
  email: 'sara@primer.rs',
  emailConfirmed: false,
  viberCommunity: false,
  address: 'Ulica 1',
  phone: '060111222',
  placeId: null,
  city: 'Ljubljana',
  country: 'SI',
  shirtSize: 'M',
  bio: null,
  photo: null,
  crop: null,
}

/** His data at his key, and somebody else's at another, so a read or a save of the wrong key shows. */
function hisServer() {
  let held: Record<string, unknown> = SARA

  return serverThat((path, init) => {
    if (path === '/api/members/unnumbered/41/data') {
      return Response.json({ ...SARA, firstName: 'Ana' })
    }

    if (path !== '/api/members/unnumbered/110/data') {
      return null
    }

    if (init?.method === 'PUT') {
      held = { ...held, ...JSON.parse(String(init.body)) }
    }

    return Response.json(held)
  })
}

/** The same server with the list of „Takmičari” in front of it, which draws him under the name his data hold NOW. */
function hisServerAndTheList() {
  let firstName = SARA.firstName
  const data = hisServer()
  const list = serverThat((path, init) => {
    if (path === '/api/members/unnumbered/110/data' && init?.method === 'PUT') {
      firstName = String(Reflect.get(JSON.parse(String(init.body)), 'firstName'))
    }

    return path === '/api/roster'
      ? json(sample((rows) => rows.map((one) => (one.competitorId === 110 ? { ...one, firstName, lastName: SARA.lastName } : one))))
      : null
  })

  return { stop: () => [list, data].forEach((one) => one.stop()) }
}

describe('the form of somebody with no number', () => {
  it('is filled with his data and saves to his key', async () => {
    const server = hisServer()
    const user = setupUser()
    renderAt('/sr/administracija/podaci-clana/110', 'superadmin', null, undefined, '2026-12-19')

    expect(await screen.findByRole('heading', { level: 1, name: sr.profile.parts.data })).toBeVisible()

    const first = await screen.findByRole('textbox', { name: /^Ime(?! oca)/ })

    expect(first).toHaveValue('Sara')

    await user.clear(first)
    await user.type(first, 'Saša')
    await user.click(screen.getByRole('button', { name: sr.account.save }))

    expect(await screen.findByText(sr.account.saved)).toBeVisible()

    const puts = server.asked.filter((one) => one.init?.method === 'PUT')

    expect(puts.map((one) => one.path)).toEqual(['/api/members/unnumbered/110/data'])
    expect(JSON.parse(String(puts[0]?.init?.body))).toEqual({ firstName: 'Saša' })

    server.stop()
  }, SLOW)

  it('is read again by the list it was opened from, which draws him under his new name without a reload', async () => {
    const server = hisServerAndTheList()
    const user = setupUser()
    const { router } = renderAt(`${ADDRESS}?prikaz=svi`, 'superadmin', null, undefined, '2026-12-19')

    expect(await screen.findByRole('link', { name: 'Sara Nikolić' })).toBeVisible()
    await act(() => router.navigate('/sr/administracija/podaci-clana/110'))

    const first = await screen.findByRole('textbox', { name: /^Ime(?! oca)/ })

    await user.clear(first)
    await user.type(first, 'Saša')
    await user.click(screen.getByRole('button', { name: sr.account.save }))
    expect(await screen.findByText(sr.account.saved)).toBeVisible()

    await act(() => router.navigate(`${ADDRESS}?prikaz=svi`))
    expect(await screen.findByRole('link', { name: 'Saša Nikolić' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Sara Nikolić' })).toBeNull()

    server.stop()
  }, SLOW)

  /* An address the portal does not have sends the reader to the front page (`NotFound.tsx`). */
  it.each(['058', '58a', '0', '-58'])(
    'is a page that is not there for the key %s, and asks the server nothing',
    async (key) => {
      const server = hisServer()
      const page = renderAt(`/sr/administracija/podaci-clana/${key}`, 'superadmin')

      await waitFor(() => expect(page.router.state.location.pathname).toBe('/sr'))
      expect(server.asked.filter((one) => one.path.startsWith('/api/members/'))).toEqual([])

      server.stop()
    },
    SLOW,
  )
})
