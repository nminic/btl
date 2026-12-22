import { configure, screen, within } from '@testing-library/react'
import { getConfig } from '@testing-library/dom'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { forgetTheRosterChoice } from '../../session/theRosterChoiceOfTheReader'
import { renderAt } from '../../test/render'
import { did, refused } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { ADDRESS, json, sample, serving, theRosterRow, written } from '../../test/theRosterScreen'

/**
 * WHAT THE WINDOWS OF THE SCREEN „TAKMIČARI” SAY WHEN THE INVITATION AND THE DELETION ARE REFUSED.
 *
 * <p>Carried over from the cases of the screen Članovi, which goes (phase 5d). The sentences of the two maps do not
 * stand under the names of their reasons, so each is read on the screen.
 */

/* Every wait has half of what a case has, so one that never comes is told by its own assertion (btl, section 25). */
const waitsOf = getConfig().asyncUtilTimeout

beforeAll(() => {
  configure({ asyncUtilTimeout: SLOW / 2 })
})

afterAll(() => {
  configure({ asyncUtilTimeout: waitsOf })
})

beforeEach(forgetTheRosterChoice)

const IVANA = 'Ivana Đorđević-Vukmirović'
const INVITATION = '/api/members/000041/invitation'

async function theInvitation(user: ReturnType<typeof setupUser>): Promise<HTMLElement> {
  const row = await theRosterRow(user, IVANA)

  await user.click(within(row).getByRole('button', { name: `Pošalji pozivnicu, ${IVANA}` }))

  return screen.findByRole('dialog', { name: 'Pošalji pozivnicu' })
}

describe('a new invitation', () => {
  it.each([
    ['thePasswordIsSet', 'Član je već postavio lozinku.'],
    ['thereIsNoAccount', 'Član nema nalog na portalu.'],
    /* The window reads the letters' map over the invitation's, so this one reason says the letter's sentence. */
    ['thePostDidNotTakeIt', 'Pošta trenutno ne prima poruke, pa pismo nije poslato. Pokušaj ponovo za koji minut.'],
  ])('says, to the reason %s, its own sentence', async (reason, sentence) => {
    const server = serving(sample(), (path) => (path === INVITATION ? refused(reason, 409) : null))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    const window = await theInvitation(user)

    await user.click(within(window).getByRole('button', { name: 'Pošalji' }))

    expect(await within(window).findByText(sentence)).toBeVisible()
    expect(written(server.asked).map((one) => one.path)).toEqual([INVITATION])

    server.stop()
  }, SLOW)

  it('says it went without naming an address the server did not name', async () => {
    const server = serving(sample(), (path) => (path === INVITATION ? json({ email: null }) : null))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    const window = await theInvitation(user)

    await user.click(within(window).getByRole('button', { name: 'Pošalji' }))

    expect(await screen.findByText('Nova pozivnica je poslata. Prethodni link više ne važi.')).toBeVisible()

    server.stop()
  }, SLOW)
})

describe('a deletion of a profile', () => {
  it.each([
    [
      'Odlučite šta biva sa nalogom pre nego što član ode.',
      'Portal nije prosledio odluku o nalogu. Osveži stranu pa pokušaj ponovo.',
    ],
    [
      'Anonimizacija naloga još nije napisana; nalog se za sada može samo obrisati.',
      'Anonimizacija naloga još ne postoji. Član može samo da se obriše.',
    ],
    [
      'Nalog ovog člana administrira portal, pa se član ne može obrisati odavde.',
      'Ovaj nalog je administrator portala i ne briše se odavde.',
    ],
  ])('says, to the reason „%s”, its own sentence', async (reason, sentence) => {
    let answer: () => Response = () => refused(reason, 409)
    const server = serving(sample(), (path) => (path.startsWith('/api/competitors/') ? answer() : null))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-19')

    const row = await theRosterRow(user, 'Stevan Ilić')

    await user.click(within(row).getByRole('button', { name: 'Obriši profil, Stevan Ilić' }))

    const sheet = await screen.findByRole('dialog', { name: 'Obriši profil?' })

    await user.click(within(sheet).getByRole('button', { name: 'Obriši' }))

    expect(await within(sheet).findByText(sentence)).toBeVisible()

    answer = () => did()
    await user.click(within(sheet).getByRole('button', { name: 'Obriši' }))
    await screen.findByText('Član je obrisan.')
    expect(written(server.asked).map((one) => `${String(one.init?.method)} ${one.path}`)).toEqual([
      'DELETE /api/competitors/000003?account=delete',
      'DELETE /api/competitors/000003?account=delete',
    ])

    server.stop()
  }, SLOW)
})
