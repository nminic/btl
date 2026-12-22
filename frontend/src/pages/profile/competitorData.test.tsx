import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, configure, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import sr from '../../i18n/sr.json'
import { inputElement } from '../../test/at'
import { moderatorWith, renderAt } from '../../test/render'
import { membersAsServed, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { OVER_THE_MEMBERS } from './whoReadsTheData'

/**
 * THE CARD „PODACI" (owner, 22.10.2026, PDL „Profil dobija karticu „Podaci", posle „Pregled" i „Priznanja
 * i nagrade", koju vidi samo sam član i administracija"; „Tuđe podatke otvara i menja samo moderator sa
 * pravom nad članovima, i admin").
 *
 * <p><b>Every reader there is, and each one twice</b>: whether the head of the profile offers him the tab,
 * and what the card's own address does when he opens it. The two are asked of one home
 * (`whoReadsTheData.ts`), and these cases hold them to each other from the outside, so a tab offered to a
 * reader the card turns away, or the other way round, is a red case.
 *
 * <p><b>The member read and the member asking are never the same row</b> unless the case is about his
 * own card: 000007 reads 000001's card as somebody else, and the administration corrects 000001, not the
 * member the session would name.
 */

/* Every wait of this file is given half of the time a case has, so a wait that never succeeds ends the
   case with the assertion's own words and not with the case's clock (`btl/CLAUDE.md`, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })

const HIS = '000007'
const SOMEBODY = '000001'
const LAPSED = '000032'

const stops: (() => void)[] = []

afterEach(() => {
  while (stops.length > 0) {
    stops.pop()?.()
  }
})

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

/** What `GET /api/members/{memberNumber}/data` answers, for a member of the sample. */
function dataOf(memberNumber: string, over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    memberNumber,
    firstName: 'Vladan',
    lastName: 'Đurišić',
    fatherName: 'Petar',
    gender: 'M',
    birthDate: '1980-04-02',
    idNumber: 'AB12345',
    email: 'vladan@primer.rs',
    emailConfirmed: false,
    viberCommunity: false,
    address: 'Bulevar 1',
    phone: '060111222',
    placeId: null,
    city: 'Beograd',
    country: 'RS',
    shirtSize: 'L',
    ...over,
  }
}

/**
 * A SERVER OF THE ADMINISTRATION'S DATA, which answers a read of `memberNumber` and a correction of it,
 * and what the correction is answered with is what was sent laid over what stood.
 */
function theAdministrationsServer(
  memberNumber: string,
  over: Record<string, unknown> = {},
  answerTheCorrection: (body: Record<string, unknown>) => Response | null = () => null,
): Asked[] {
  let held = dataOf(memberNumber, over)
  const { asked, stop } = serverThat((path, init) => {
    if (path !== `/api/members/${memberNumber}/data`) {
      return null
    }

    if (init?.method === 'PUT') {
      const body: Record<string, unknown> = JSON.parse(String(init.body))
      const instead = answerTheCorrection(body)

      if (instead !== null) {
        return instead
      }

      held = { ...held, ...body }

      return json(held)
    }

    return json(held)
  })

  stops.push(stop)

  return asked
}

const corrections = (asked: Asked[]) =>
  asked.filter((one) => one.init?.method === 'PUT').map((one) => JSON.parse(String(one.init?.body)))

async function theDataTab(): Promise<HTMLElement | null> {
  const parts = await screen.findByRole('navigation', { name: sr.profile.parts.label })

  return within(parts).queryByRole('link', { name: sr.profile.parts.data })
}

async function sentHome(router: { state: { location: { pathname: string } } }): Promise<void> {
  await waitFor(() => expect(router.state.location.pathname).toBe('/sr'))
}

describe('who is offered the tab, and who the card turns away', () => {
  /* HIS OWN DATA ARE ON „MOJI PODACI" SINCE 07.11.2026 (PDL „Član svojim podacima pristupa iz glavnog menija”:
     „na svom profilu član vidi samo „Rezultati” i „Priznanja”"): his profile offers no card, and the address of
     his card takes him to his page and not home. */
  it('does not offer a member his own card, and the address of it takes him to „Moji podaci"', async () => {
    renderAt(`/sr/takmicar/${HIS}`, 'competitor', HIS)

    expect(await theDataTab()).toBeNull()

    const { router } = renderAt(`/sr/takmicar/${HIS}/podaci`, 'competitor', HIS)

    expect(await screen.findByRole('heading', { level: 2, name: sr.account.personalTitle })).toBeVisible()
    expect(router.state.location.pathname).toBe('/sr/moji-podaci')
  }, SLOW)

  /* AND A MODERATOR WHO RACES, ON HIS OWN PROFILE, IS THE MEMBER AND NOT THE ADMINISTRATION: it is his own
     profile, and the administration's route refuses a moderator his own record (PDL, M7). */
  it('does not offer a moderator who races the card on his own profile, though he holds the right', async () => {
    const own = renderAt(`/sr/takmicar/${HIS}`, 'moderator', HIS, moderatorWith([OVER_THE_MEMBERS]))

    expect(await theDataTab()).toBeNull()
    own.unmount()

    renderAt(`/sr/takmicar/${SOMEBODY}`, 'moderator', HIS, moderatorWith([OVER_THE_MEMBERS]))

    expect(await theDataTab()).not.toBeNull()
  }, SLOW)

  it('does not offer a member the card of somebody else, and the address of it sends him home', async () => {
    renderAt(`/sr/takmicar/${SOMEBODY}`, 'competitor', HIS)

    expect(await theDataTab()).toBeNull()

    const { router } = renderAt(`/sr/takmicar/${SOMEBODY}/podaci`, 'competitor', HIS)

    await sentHome(router)
  }, SLOW)

  it('does not offer a visitor any card, and the address of one sends him home', async () => {
    renderAt(`/sr/takmicar/${SOMEBODY}`)

    expect(await theDataTab()).toBeNull()

    const { router } = renderAt(`/sr/takmicar/${SOMEBODY}/podaci`)

    await sentHome(router)
  }, SLOW)

  /* To „Moji podaci", which sends him on to the page he renews on (owner, 07.11.2026: „adresa ga šalje na „Moja
     članarina”, kao do sada"). */
  it('sends a member whose fee has lapsed from his own card to the page he renews on', async () => {
    const { router } = renderAt(`/sr/takmicar/${LAPSED}/podaci`, 'competitor', LAPSED)

    await waitFor(() => expect(router.state.location.pathname).toBe('/sr/moja-clanarina'))
  }, SLOW)

  it('does not offer a moderator without the right over the members the card, and its address sends him home', async () => {
    const without = moderatorWith(['queue:results'])

    renderAt(`/sr/takmicar/${SOMEBODY}`, 'moderator', null, without)

    expect(await theDataTab()).toBeNull()

    const { router } = renderAt(`/sr/takmicar/${SOMEBODY}/podaci`, 'moderator', null, without)

    await sentHome(router)
  }, SLOW)

  it.each([
    ['a moderator with the right over the members', 'moderator' as const],
    ['the superadmin', 'superadmin' as const],
  ])('offers %s the card of a member, and opens the registration’s form on it', async (_who, role) => {
    theAdministrationsServer(SOMEBODY)

    renderAt(`/sr/takmicar/${SOMEBODY}`, role, null, moderatorWith([OVER_THE_MEMBERS]))

    expect(await theDataTab()).not.toBeNull()

    renderAt(`/sr/takmicar/${SOMEBODY}/podaci`, role, null, moderatorWith([OVER_THE_MEMBERS]))

    expect(await screen.findByRole('textbox', { name: /Ime oca/ })).toHaveValue('Petar')
  }, SLOW)
})

describe('the card the administration opens', () => {
  const asTheAdministration = (memberNumber = SOMEBODY) =>
    renderAt(`/sr/takmicar/${memberNumber}/podaci`, 'moderator', null, moderatorWith([OVER_THE_MEMBERS]))

  it('is the registration’s form without the password, the health, the parent and the category', async () => {
    theAdministrationsServer(SOMEBODY)
    asTheAdministration()

    const form = await screen.findByRole('form', { name: sr.account.personalTitle })

    expect(within(form).getByRole('textbox', { name: /^Ime(?! oca)/ })).toHaveValue('Vladan')
    expect(within(form).getByRole('textbox', { name: /Ime oca/ })).toHaveValue('Petar')
    expect(within(form).getByRole('textbox', { name: /Broj ličnog dokumenta/ })).toHaveValue('AB12345')
    expect(within(form).getByRole('textbox', { name: /Adresa elektronske pošte/ })).toHaveValue('vladan@primer.rs')
    expect(within(form).getByRole('radio', { name: sr.registration.genderMale })).toBeChecked()

    for (const left of [/Lozinka/, /Ponovi lozinku/, /zdravstveno/, /roditelj/i, sr.registration.categoryFirstSeason]) {
      expect(within(form).queryByLabelText(left), String(left)).toBeNull()
    }
  }, SLOW)

  it('sends only what moved, to the member the address names, and says it was kept', async () => {
    const user = setupUser()
    const asked = theAdministrationsServer(SOMEBODY)

    asTheAdministration()

    const fatherName = await screen.findByRole('textbox', { name: /Ime oca/ })

    await user.clear(fatherName)
    await user.type(fatherName, 'Jovan')
    await user.click(screen.getByRole('button', { name: sr.account.save }))

    expect(await screen.findByText(sr.account.saved)).toBeVisible()
    expect(corrections(asked)).toEqual([{ fatherName: 'Jovan' }])
    expect(asked.filter((one) => one.init?.method === 'PUT').map((one) => one.path)).toEqual([
      `/api/members/${SOMEBODY}/data`,
    ])
  }, SLOW)

  /* The list of „Takmičari” is kept for the visit, and it carries his name, the money worked out from his country and
     „Viber <broj>”, so a correction the server kept drops it, and the screen reads it again. */
  it('lets the list of the competitors be read again after a correction, and not before one', async () => {
    const user = setupUser()
    const asked = theAdministrationsServer(SOMEBODY)
    const readings = () => asked.filter((one) => one.path === '/api/roster').length
    const { router } = renderAt('/sr/administracija/takmicari?prikaz=svi', 'superadmin')

    await screen.findByText('Marko Petrović')

    const before = readings()

    expect(before, 'the list was read').toBeGreaterThan(0)

    /* THE CONTROL: with nothing corrected, the way to the form and back reads nothing again. */
    await act(() => router.navigate(`/sr/takmicar/${SOMEBODY}-vladan-durisic/podaci`))
    await screen.findByRole('textbox', { name: /Ime oca/ })
    await act(() => router.navigate('/sr/administracija/takmicari?prikaz=svi'))
    await screen.findByText('Marko Petrović')
    expect(readings()).toBe(before)

    await act(() => router.navigate(`/sr/takmicar/${SOMEBODY}-vladan-durisic/podaci`))

    const fatherName = await screen.findByRole('textbox', { name: /Ime oca/ })

    await user.clear(fatherName)
    await user.type(fatherName, 'Jovan')
    await user.click(screen.getByRole('button', { name: sr.account.save }))
    expect(await screen.findByText(sr.account.saved)).toBeVisible()
    await act(() => router.navigate('/sr/administracija/takmicari?prikaz=svi'))
    await waitFor(() => expect(readings()).toBeGreaterThan(before))
  }, SLOW)

  it('says nothing changed, and sends nothing, when the form is saved as it was opened', async () => {
    const user = setupUser()
    const asked = theAdministrationsServer(SOMEBODY)

    asTheAdministration()

    await screen.findByRole('textbox', { name: /Ime oca/ })
    await user.click(screen.getByRole('button', { name: sr.account.save }))

    expect(await screen.findByText(sr.memberData.nothingChanged)).toBeVisible()
    expect(corrections(asked)).toEqual([])
  }, SLOW)

  it('compares the next save with what the server answered, so a second save of the same sends nothing', async () => {
    const user = setupUser()
    const asked = theAdministrationsServer(SOMEBODY)

    asTheAdministration()

    const fatherName = await screen.findByRole('textbox', { name: /Ime oca/ })

    await user.clear(fatherName)
    await user.type(fatherName, 'Jovan')
    await user.click(screen.getByRole('button', { name: sr.account.save }))
    await screen.findByText(sr.account.saved)
    await user.click(screen.getByRole('button', { name: sr.account.save }))

    expect(await screen.findByText(sr.memberData.nothingChanged)).toBeVisible()
    expect(corrections(asked)).toHaveLength(1)
  }, SLOW)

  it('says the server’s reason in its own sentence, and not that anything was kept', async () => {
    const user = setupUser()

    theAdministrationsServer(SOMEBODY, {}, () => refused('aPairHoldsTheGender', 409))
    asTheAdministration()

    await user.click(await screen.findByRole('radio', { name: sr.registration.genderFemale }))
    await user.click(screen.getByRole('button', { name: sr.account.save }))

    expect(await screen.findByText(sr.memberData.aPairHoldsTheGender)).toBeVisible()
    expect(screen.queryByText(sr.account.saved)).toBeNull()
  }, SLOW)

  it('says the number of an answer that says done and cannot be read, and not that it was kept', async () => {
    const user = setupUser()

    theAdministrationsServer(SOMEBODY, {}, () => json({ nothing: 'here' }))
    asTheAdministration()

    const fatherName = await screen.findByRole('textbox', { name: /Ime oca/ })

    await user.clear(fatherName)
    await user.type(fatherName, 'Jovan')
    await user.click(screen.getByRole('button', { name: sr.account.save }))

    expect(await screen.findByText(/200/)).toBeVisible()
    expect(screen.queryByText(sr.account.saved)).toBeNull()
  }, SLOW)

  /* „ADMINISTRATOR SME DA ISPRAVI I POTVRĐENU ADRESU AKTIVIRANOG ČLANA, I NOVA ADRESA ODMAH VAŽI KAO POTVRĐENA” (owner,
     19.12.2026): a member with a number was activated, so his confirmed address is a box like any other, and the
     correction sends it. The confirmed address of somebody with no number is held (`fixed`, `TheMembersData.tsx`). */
  it('lets the confirmed address of a member with a number be corrected', async () => {
    const user = setupUser()
    const asked = theAdministrationsServer(SOMEBODY, { emailConfirmed: true })
    asTheAdministration()

    const email = await screen.findByRole('textbox', { name: /Adresa elektronske pošte/ })

    expect(email).not.toHaveAttribute('readonly')

    await user.clear(email)
    await user.type(email, 'nova@primer.rs')
    await user.click(screen.getByRole('button', { name: sr.account.save }))
    await screen.findByText(sr.account.saved)

    expect(corrections(asked)).toEqual([{ email: 'nova@primer.rs' }])
  }, SLOW)

  it('draws no box for the address of post for a member with no account', async () => {
    const user = setupUser()
    const asked = theAdministrationsServer(SOMEBODY, { email: null, emailConfirmed: null })

    asTheAdministration()

    await screen.findByRole('textbox', { name: /Ime oca/ })
    expect(screen.queryByRole('textbox', { name: /Adresa elektronske pošte/ })).toBeNull()

    /* And a save with the box absent sends no address at all. */
    const fatherName = screen.getByRole('textbox', { name: /Ime oca/ })

    await user.clear(fatherName)
    await user.type(fatherName, 'Jovan')
    await user.click(screen.getByRole('button', { name: sr.account.save }))
    await screen.findByText(sr.account.saved)

    expect(corrections(asked)).toEqual([{ fatherName: 'Jovan' }])
  }, SLOW)

  it('opens the card of a member the public list does not carry, under a heading of its own', async () => {
    /* The list as the server serves it: every member whose fee stands, and 000032 is not one. */
    stops.push(membersAsServed().stop)
    theAdministrationsServer(LAPSED, { firstName: 'Vojislav', fatherName: 'Milan' })
    asTheAdministration(LAPSED)

    expect(await screen.findByRole('heading', { level: 1, name: sr.profile.parts.data })).toBeVisible()
    expect(await screen.findByRole('textbox', { name: /Ime oca/ })).toHaveValue('Milan')
  }, SLOW)

  it.each([
    ['cannot be reached', () => Promise.reject(new TypeError('no server'))],
    ['answers something that is not JSON', () => new Response('<!doctype html><title>ne ovo</title>', { status: 200 })],
  ])('says the card could not be read when the server %s', async (_what, answer) => {
    const { stop } = serverThat((path) => (path === `/api/members/${SOMEBODY}/data` ? answer() : null))

    stops.push(stop)
    asTheAdministration()

    expect(await screen.findByRole('button', { name: /Pokušaj ponovo/ })).toBeVisible()
  }, SLOW)

  it('says the card could not be read when the server will not give it', async () => {
    const { stop } = serverThat((path) => (path === `/api/members/${SOMEBODY}/data` ? json({}, 404) : null))

    stops.push(stop)
    asTheAdministration()

    expect(await screen.findByRole('button', { name: /Pokušaj ponovo/ })).toBeVisible()
  }, SLOW)
})

/**
 * THE BOX FOR THE COMMUNITY ON VIBER ON THE CARD (owner, 23.11.2026, PDL „Tri brze izmene administracije":
 * „Hoću da u podacima članova vidim status štikliranosti Viber community", and „I da menja").
 *
 * <p><b>The axes:</b> the box as served ticked and as served not, so a box drawn off anything but the answer
 * fails one of the two; ticked with a telephone and with none; and taken back.
 */
describe('the box for Viber on the card', () => {
  const asTheAdministration = () =>
    renderAt(`/sr/takmicar/${SOMEBODY}/podaci`, 'moderator', null, moderatorWith([OVER_THE_MEMBERS]))
  const theBox = () => screen.findByRole('checkbox', { name: sr.registration.viberCommunity })

  it.each([
    [true, 'ticked'],
    [false, 'not ticked'],
  ])('is drawn as the server holds it, %s', async (served, _said) => {
    theAdministrationsServer(SOMEBODY, { viberCommunity: served })
    asTheAdministration()

    expect(await theBox()).toHaveProperty('checked', served)
  }, SLOW)

  it('is ticked by the administration and sent as a tick, alone', async () => {
    const user = setupUser()
    const asked = theAdministrationsServer(SOMEBODY)

    asTheAdministration()
    await user.click(await theBox())
    await user.click(screen.getByRole('button', { name: sr.account.save }))

    expect(await screen.findByText(sr.account.saved)).toBeVisible()
    expect(corrections(asked)).toEqual([{ viberCommunity: true }])
  }, SLOW)

  it('is taken back by the administration and sent as no tick', async () => {
    const user = setupUser()
    const asked = theAdministrationsServer(SOMEBODY, { viberCommunity: true })

    asTheAdministration()
    await user.click(await theBox())
    await user.click(screen.getByRole('button', { name: sr.account.save }))

    expect(await screen.findByText(sr.account.saved)).toBeVisible()
    expect(corrections(asked)).toEqual([{ viberCommunity: false }])
  }, SLOW)

  it('asks for a telephone when it is ticked for a member with none, in the member’s own sentence, and sends nothing', async () => {
    const user = setupUser()
    const asked = theAdministrationsServer(SOMEBODY, { phone: null })

    asTheAdministration()
    await user.click(await theBox())
    await user.click(screen.getByRole('button', { name: sr.account.save }))

    expect(await screen.findByText(sr.registration.phoneForViber)).toBeVisible()
    expect(corrections(asked)).toEqual([])
  }, SLOW)

  it('says the server’s refusal of a tick with no telephone in the same sentence', async () => {
    const user = setupUser()

    theAdministrationsServer(SOMEBODY, {}, () => refused('theViberCommunityNeedsATelephone'))
    asTheAdministration()
    await user.click(await theBox())
    await user.click(screen.getByRole('button', { name: sr.account.save }))

    expect(await screen.findByText(sr.registration.phoneForViber)).toBeVisible()
    expect(screen.queryByText(sr.account.saved)).toBeNull()
  }, SLOW)

  /* THE TELEPHONE OF A MEMBER ON VIBER (owner, 23.11.2026, PDL „Tri brze izmene administracije": the screen says
     the sentence of 20.11.2026, „Član je prijavljen za Viber zajednicu, pa broj ne može da se obriše dok se ne
     odjavi.", and not „Za Viber zajednicu upišite broj telefona."). Three states, each with the telephone
     emptied; the first two differ in what the SERVER holds (ticked, and not, with the box as served in the
     first and ticked now in the second), so a card that read the box from the form instead of from the served
     record answers one of them wrongly. The stub refuses as the route does (`MemberDataWriteApi`): an emptied telephone of a
     member held on Viber. */
  const theRouteThatHoldsThePhone = (held: boolean) =>
    theAdministrationsServer(SOMEBODY, { viberCommunity: held }, (body) =>
      held && body.viberCommunity !== false && (body.phone === '' || body.phone === null)
        ? refused('theViberCommunityHoldsThePhone', 409)
        : null,
    )
  const theTelephone = () => screen.findByRole('textbox', { name: new RegExp(`^${sr.registration.phone}`) })

  it('says the sentence of 20.11.2026 for a telephone emptied of a member served ticked, and not the form’s own', async () => {
    const user = setupUser()
    const asked = theRouteThatHoldsThePhone(true)

    asTheAdministration()
    await user.clear(await theTelephone())
    await user.click(screen.getByRole('button', { name: sr.account.save }))

    expect(screen.queryByText(sr.registration.phoneForViber), 'the form stopped the press with its own sentence').toBeNull()
    expect(
      await screen.findByText('Član je prijavljen za Viber zajednicu, pa broj ne može da se obriše dok se ne odjavi.'),
    ).toBeVisible()
    expect(screen.queryByText(sr.registration.phoneForViber)).toBeNull()
    /* The press WENT to the server, which is what says the sentence. */
    expect(corrections(asked)).toEqual([{ phone: '' }])
  }, SLOW)

  it('marks the telephone as asked while the member is held on Viber, and as optional while he is not', async () => {
    theRouteThatHoldsThePhone(true)
    asTheAdministration()

    const asked = await screen.findByRole('textbox', { name: /^Telefon/ })

    /* The star is drawn and hidden from the name, so the name is the bare word and the star is read off the label. */
    expect(asked).toHaveAccessibleName('Telefon')
    expect(inputElement(asked).labels?.[0]?.parentElement?.querySelector('.field__required')?.textContent).toBe('*')
    expect(asked).toHaveAttribute('aria-required', 'true')
  }, SLOW)

  it('marks the telephone as optional for a member not held on Viber', async () => {
    theRouteThatHoldsThePhone(false)
    asTheAdministration()

    const optional = await screen.findByRole('textbox', { name: /^Telefon/ })

    expect(inputElement(optional).labels?.[0]?.textContent).toBe('Telefon (neobavezno)')
    expect(optional).not.toHaveAttribute('aria-required')
  }, SLOW)

  it('says „upišite broj" for a box ticked now over a member served not ticked, with the telephone emptied', async () => {
    const user = setupUser()
    const asked = theRouteThatHoldsThePhone(false)

    asTheAdministration()
    await user.clear(await theTelephone())
    await user.click(await theBox())
    await user.click(screen.getByRole('button', { name: sr.account.save }))

    expect(await screen.findByText('Za Viber zajednicu upišite broj telefona.')).toBeVisible()
    expect(screen.queryByText(sr.memberData.theViberCommunityHoldsThePhone)).toBeNull()
    expect(corrections(asked)).toEqual([])
  }, SLOW)

  it('goes by what the server holds NOW: a box saved ticked, then the telephone emptied, says the sentence of 20.11.2026', async () => {
    /* Served not ticked and saved ticked (with his telephone), so the record moved and the page did not reload:
       the box as OPENED and the box as HELD now are two sources of one fact, and only this case tells them apart. */
    const user = setupUser()
    const asked = theAdministrationsServer(SOMEBODY, { viberCommunity: false }, (body) =>
      body.phone === '' ? refused('theViberCommunityHoldsThePhone', 409) : null,
    )

    asTheAdministration()
    await user.click(await theBox())
    await user.click(screen.getByRole('button', { name: sr.account.save }))
    expect(await screen.findByText(sr.account.saved)).toBeVisible()

    await user.clear(await theTelephone())
    await user.click(screen.getByRole('button', { name: sr.account.save }))

    expect(screen.queryByText(sr.registration.phoneForViber), 'the form stopped the press with its own sentence').toBeNull()
    expect(
      await screen.findByText('Član je prijavljen za Viber zajednicu, pa broj ne može da se obriše dok se ne odjavi.'),
    ).toBeVisible()
    expect(corrections(asked)).toEqual([{ viberCommunity: true }, { phone: '' }])
  }, SLOW)

  it('lets the telephone go with the box taken back in the same press, for a member served ticked', async () => {
    const user = setupUser()
    const asked = theRouteThatHoldsThePhone(true)

    asTheAdministration()
    await user.clear(await theTelephone())
    await user.click(await theBox())
    await user.click(screen.getByRole('button', { name: sr.account.save }))

    expect(await screen.findByText(sr.account.saved)).toBeVisible()
    expect(corrections(asked)).toEqual([{ phone: '', viberCommunity: false }])
  }, SLOW)
})

describe('his own data, on „Moji podaci"', () => {
  /* THE LIST IS A CACHE OF THE VISIT AND THE ANSWER ABOUT HIM IS THE SERVER'S, so for the length of a
     visit they can disagree: his fee stands and the list read earlier does not carry him (his fee was
     recorded since). His boxes are then drawn off his own record (`HisOwnRecord`), as his profile is, and
     not refused for a row the list does not have yet. */
  it('draws his boxes off his own record when the list read earlier does not carry him', async () => {
    const { stop } = serverThat((path) => {
      if (path !== '/api/competitors') {
        return null
      }

      const file: { memberNumber: string; active: boolean }[] = JSON.parse(
        readFileSync(join(process.cwd(), 'src/test/mock/competitors.json'), 'utf-8'),
      )

      return json(file.filter((one) => one.active && one.memberNumber !== HIS))
    })

    stops.push(stop)
    renderAt('/sr/moji-podaci', 'competitor', HIS)

    expect(await screen.findByRole('heading', { level: 2, name: sr.account.personalTitle })).toBeVisible()
    expect(screen.getByRole('heading', { level: 1, name: sr.nav.myData })).toBeVisible()
    expect(await screen.findByRole('region', { name: sr.picture.title })).toBeVisible()
    expect(screen.getByRole('region', { name: sr.bio.title })).toBeVisible()
  }, SLOW)

  it('sends a new town together with its country, and a new size alone', async () => {
    const user = setupUser()
    const { asked, stop } = serverThat((path, init) =>
      path === '/api/me' && init?.method === 'PUT' ? json({}) : null,
    )

    stops.push(stop)
    renderAt('/sr/moji-podaci', 'competitor', HIS)

    const size = await screen.findByRole('combobox', { name: new RegExp(sr.registration.shirtSize) })

    await user.selectOptions(size, 'XXL')
    await user.click(screen.getByRole('button', { name: sr.account.save }))
    await screen.findByText(sr.account.saved)

    const town = screen.getByRole('combobox', { name: new RegExp(`^${sr.registration.city}`) })

    await user.clear(town)
    await user.type(town, 'Zzyzx Brdo')
    await user.click(screen.getByRole('button', { name: sr.account.save }))
    await screen.findByText(sr.account.saved)

    /* THE COUNTRY IS HIS OWN, NOT A COUNTRY: 000007 is from Banja Luka, so a member who types a town and
       leaves the country alone sends BA. Asked as `expect.any(String)` it said only that a country went
       along, and `country: me.country` replaced by a constant 'RS' (the country of most of the file)
       stayed green (review of PR 643).

       THE TOWN IS ONE THE CODEBOOK HAS NEVER HEARD OF, and it has to be. 'Novi Grad', which stood here,
       is a place the codebook recognises, and a recognised place writes its own country into the field
       (`forms/PlaceField.tsx`, the effect on `known`): the case then sent BA from the codebook and
       measured nothing about where the card opened with its country from. A hamlet the codebook does not
       hold leaves the country exactly as the field was given it. */
    expect(
      asked.filter((one) => one.path === '/api/me' && one.init?.method === 'PUT').map((one) => JSON.parse(String(one.init?.body))),
    ).toEqual([{ shirtSize: 'XXL' }, { city: 'Zzyzx Brdo', country: 'BA' }])
  }, SLOW)
})
