import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache } from '../../data/client'
import { renderAt } from '../../test/render'
import { did, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { setupUser } from '../../test/user'
import { must } from '../../test/at'
import { SLOW } from '../../test/slow'

/* Every wait is given half of what a case is given (`admin/saveWhileSaving.test.tsx`). */
configure({ asyncUtilTimeout: SLOW / 2 })

/**
 * „DODAJ ČLANA” AND „IZBACI” ON THE ADMINISTRATION'S SCREEN OF TEAMS (PDL P13, „[ODLUKA 23.11.2026 ...]
 * Administracija dodaje i izbacuje članove tima direktno”).
 *
 * <p><b>The axes, and nothing is the only one of its kind:</b> the team acted on is served second of three
 * and keyed neither lowest nor highest, so an address built off the first or the last team is a different
 * address; it has two members, and another team has one, so „its members" is a filter that can fail; the box
 * offers the two members in no team and never one who is in a team; and every write is read off the
 * recording server, never off what the case typed.
 */
describe('members of a team moved by the administration', () => {
  const ACTED = 14

  const ITS_NAME = 'Savski tim'

  const TEAMS = [
    { id: 12, slug: 'vardarski-krug', name: 'Vardarski krug', city: 'Skoplje', country: 'MK', bio: '',
      logo: null, crop: null, smallLogo: null, organizerMemberNumber: '000003' },
    { id: ACTED, slug: 'savski-tim', name: ITS_NAME, city: 'Šabac', country: 'RS', bio: '',
      logo: null, crop: null, smallLogo: null, organizerMemberNumber: '000007' },
    { id: 9, slug: 'dunavski-trkaci', name: 'Dunavski trkači', city: 'Novi Sad', country: 'RS', bio: '',
      logo: null, crop: null, smallLogo: null, organizerMemberNumber: '' },
  ]

  const MEMBERS = [
    { memberNumber: '000002', firstName: 'Relja', lastName: 'Momčilović', teamId: ACTED },
    { memberNumber: '000007', firstName: 'Strahinja', lastName: 'Vukićević', teamId: ACTED },
    { memberNumber: '000003', firstName: 'Anđelija', lastName: 'Vukotić', teamId: 12 },
    { memberNumber: '000005', firstName: 'Časlav', lastName: 'Radenković', teamId: null },
    { memberNumber: '000008', firstName: 'Milica', lastName: 'Ranković', teamId: null },
  ]

  function listOf(what: unknown): Response {
    return new Response(JSON.stringify(what), { status: 200, headers: { 'content-type': 'application/json' } })
  }

  function serving(toAWrite: (asked: string, init: RequestInit | undefined) => Response = did) {
    clearResourceCache()

    return serverThat((path, init) => {
      const how = init?.method ?? 'GET'

      if (how === 'GET' && path === '/api/teams') {
        return listOf(TEAMS)
      }

      /* NOTHING WAITS, so the screen opens on „Svi timovi” and draws every team (it opens on „Zahteva akciju” when anything
         waits, and the mock's proposals would be what it drew instead). */
      if (how === 'GET' && path === '/api/verification') {
        return listOf([])
      }

      if (how === 'GET' && path === '/api/competitors') {
        return listOf(MEMBERS)
      }

      return how === 'GET' ? null : toAWrite(path, init)
    })
  }

  function writes(asked: Asked[]): { path: string; how: string; body: unknown }[] {
    return asked
      .filter((one) => one.init?.method !== undefined && one.init.method !== 'GET')
      .map((one) => ({
        path: one.path,
        how: String(one.init?.method),
        body: typeof one.init?.body === 'string' ? JSON.parse(one.init.body) : null,
      }))
  }

  function reads(asked: Asked[], path: string): number {
    return asked.filter((one) => one.path === path && (one.init?.method ?? 'GET') === 'GET').length
  }

  /** The row of a team in the table of the screen „Timovi”, by the button its name is. */
  async function rowOf(name: string): Promise<HTMLElement> {
    return must((await screen.findByRole('button', { name })).closest('tr'), `the row of ${name}`)
  }

  /**
   * Opens the window „Članovi tima” of the acted team, by the button its head count is (phase 3 of the screen „Timovi”: the
   * members stood under the row of the old screen, and are in a window over the table now, with the same panel in it).
   */
  async function openTheTeam(user: ReturnType<typeof setupUser>) {
    await user.click(within(await rowOf(ITS_NAME)).getByRole('button', { name: '2 člana' }))

    return screen.findByRole('dialog', { name: `Članovi tima ${ITS_NAME} (2)` })
  }

  const IN_WINDOW = '2026-11-25'

  /** The question „Izbaci” asks (PDL P13, [ODLUKE 23.11.2026], (3)), answered by its own words. */
  async function answer(user: ReturnType<typeof setupUser>, word: 'Da' | 'Ne') {
    const sheet = await screen.findByRole('dialog', { name: 'Izbaci člana iz tima?' })

    await user.click(within(sheet).getByRole('button', { name: word }))

    return sheet
  }

  it('draws the team\'s own members under its row, each with Izbaci, and offers only members in no team',
    async () => {
      const server = serving()
      const user = setupUser()
      renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

      expect(screen.queryByRole('dialog', { name: `Članovi tima ${ITS_NAME} (2)` })).toBeNull()

      const panel = await openTheTeam(user)

      expect(within(panel).getAllByRole('listitem').map((one) => one.textContent)).toEqual([
        'Relja Momčilović (000002)',
        'Strahinja Vukićević (000007)',
      ].map((one) => expect.stringContaining(one)))
      expect(within(panel).getByRole('button', { name: 'Izbaci iz tima: Relja Momčilović (000002)' }))
        .toBeVisible()

      /* NO DESCRIPTION IN THE EMPTY BOX: „Ime ili članski broj” is the rows of results' alone (PDL 04.12.2026,
         review of PR 871). */
      expect(within(panel).getByRole('combobox', { name: 'Član koga dodaješ' })).not.toHaveAttribute('placeholder')

      await user.click(within(panel).getByRole('combobox', { name: 'Član koga dodaješ' }))

      expect(within(screen.getByRole('listbox', { name: 'Ponuđeni članovi' })).getAllByRole('option').map((one) => one.textContent)).toEqual([
        'Časlav Radenković (000005)',
        'Milica Ranković (000008)',
      ])

      server.stop()
    }, SLOW)

  it('says a team with nobody is empty, in a window of its own that is put away with „Zatvori”', async () => {
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    await user.click(within(await rowOf('Dunavski trkači')).getByRole('button', { name: '0 članova' }))

    const empty = await screen.findByRole('dialog', { name: 'Članovi tima Dunavski trkači (0)' })

    expect(within(empty).getByText('U timu nema nikoga.')).toBeVisible()
    /* One window at a time: the other team's members are not drawn beside it (it was one panel at a time under the rows). */
    expect(screen.queryByRole('dialog', { name: `Članovi tima ${ITS_NAME} (2)` })).toBeNull()

    await user.click(within(empty).getByRole('button', { name: 'Zatvori' }))

    expect(screen.queryByRole('dialog')).toBeNull()

    server.stop()
  }, SLOW)

  it('adds the member chosen to ITS OWN team by his number, and reads both lists again', async () => {
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    const panel = await openTheTeam(user)
    const before = reads(server.asked, '/api/competitors')

    await user.type(within(panel).getByRole('combobox', { name: 'Član koga dodaješ' }), 'Milica')
    await user.click(screen.getByRole('option', { name: 'Milica Ranković (000008)' }))
    await user.click(within(panel).getByRole('button', { name: 'Dodaj člana' }))

    await waitFor(() => {
      expect(writes(server.asked)).toEqual([
        { path: `/api/teams/${String(ACTED)}/members`, how: 'POST', body: { memberNumber: '000008' } },
      ])
    })
    await waitFor(() => {
      expect(reads(server.asked, '/api/competitors')).toBeGreaterThan(before)
    })
    expect(await screen.findByText('Član je dodat u tim.')).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it('sends one POST for „Dodaj člana” pressed twice while the first request is out, and says the first answer', async () => {
    /* Review of PR 810, medium 1: the second press met the box again and sent a second POST, whose refusal
       (`heIsAlreadyInATeam`) overwrote „Član je dodat u tim.”. Two presses of ONE event, so that neither sees the
       render the other caused. */
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    const panel = await openTheTeam(user)

    await user.type(within(panel).getByRole('combobox', { name: 'Član koga dodaješ' }), 'Milica')
    await user.click(screen.getByRole('option', { name: 'Milica Ranković (000008)' }))

    const add = within(panel).getByRole('button', { name: 'Dodaj člana' })

    act(() => {
      fireEvent.click(add)
      fireEvent.click(add)
    })

    /* While the request is out the reader is told so, in the place the answer will be said. */
    expect(screen.getByText('Šalje se')).toHaveAttribute('aria-live', 'polite')
    expect(await screen.findByText('Član je dodat u tim.')).toBeInTheDocument()
    expect(writes(server.asked)).toEqual([
      { path: `/api/teams/${String(ACTED)}/members`, how: 'POST', body: { memberNumber: '000008' } },
    ])

    server.stop()
  }, SLOW)

  it('sends nothing for a name typed and not chosen, and says to choose', async () => {
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    const panel = await openTheTeam(user)

    await user.type(within(panel).getByRole('combobox', { name: 'Član koga dodaješ' }), 'Milica')
    await user.click(within(panel).getByRole('button', { name: 'Dodaj člana' }))

    expect(await within(panel).findByRole('alert')).toHaveTextContent('Izaberi člana sa spiska.')
    expect(writes(server.asked)).toEqual([])

    server.stop()
  }, SLOW)

  it('takes out the member pressed on, at his number under ITS OWN team', async () => {
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    const panel = await openTheTeam(user)

    await user.click(within(panel).getByRole('button', { name: 'Izbaci iz tima: Strahinja Vukićević (000007)' }))
    await answer(user, 'Da')

    await waitFor(() => {
      expect(writes(server.asked)).toEqual([
        { path: `/api/teams/${String(ACTED)}/members/000007`, how: 'DELETE', body: {} },
      ])
    })
    expect(await screen.findByText('Član je izveden iz tima.')).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it.each([
    ['theSeasonIsNotPaid', 'Taj član nije platio članarinu za sezonu 2027.'],
    ['heIsAlreadyInATeam', 'Taj član je već u nekom timu.'],
    ['theWindowIsShut', 'Član bez tima može da se doda od 21. novembra do 31. marta, a izbacivanje je moguće samo u prelaznom roku, od 21. novembra do 31. decembra.'],
    ['theMemberIsNotKnown', 'Portal ne poznaje tog člana.'],
  ])('says the route\'s %s in the panel\'s own sentence, and keeps what was chosen', async (reason, sentence) => {
    const server = serving(() => refused(reason, 409))
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    const panel = await openTheTeam(user)
    const box = within(panel).getByRole('combobox', { name: 'Član koga dodaješ' })

    await user.type(box, 'Časlav')
    await user.click(screen.getByRole('option', { name: 'Časlav Radenković (000005)' }))
    await user.click(within(panel).getByRole('button', { name: 'Dodaj člana' }))

    expect(await within(panel).findByRole('alert')).toHaveTextContent(sentence)
    expect(box).toHaveValue('Časlav Radenković (000005)')

    server.stop()
  }, SLOW)

  /* FROM 1 JANUARY TO 31 MARCH A MEMBER WITH NO TEAM IS ADDED FOR THE SEASON BEING RUN (owner, 22.12.2026,
     PDL P13), so on 10 February 2027 the season he has not paid is 2027 and not 2028. */
  it('names the season being run when the route refuses the fee on 10 February', async () => {
    const server = serving(() => refused('theSeasonIsNotPaid', 409))
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, '2027-02-10')

    const panel = await openTheTeam(user)
    const box = within(panel).getByRole('combobox', { name: 'Član koga dodaješ' })

    await user.type(box, 'Časlav')
    await user.click(screen.getByRole('option', { name: 'Časlav Radenković (000005)' }))
    await user.click(within(panel).getByRole('button', { name: 'Dodaj člana' }))

    expect(await within(panel).findByRole('alert')).toHaveTextContent('Taj član nije platio članarinu za sezonu 2027.')

    server.stop()
  }, SLOW)

  it('says heIsNotInTheTeam when a member pressed on has already gone', async () => {
    const server = serving(() => refused('heIsNotInTheTeam', 409))
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    const panel = await openTheTeam(user)

    await user.click(within(panel).getByRole('button', { name: 'Izbaci iz tima: Relja Momčilović (000002)' }))
    await answer(user, 'Da')

    expect(await within(panel).findByRole('alert')).toHaveTextContent('Taj član više nije u ovom timu.')
    must(writes(server.asked)[0], 'the write')

    server.stop()
  }, SLOW)

  it('asks before taking a member out, names him under the question, and sends nothing until Da', async () => {
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    const panel = await openTheTeam(user)

    await user.click(within(panel).getByRole('button', { name: 'Izbaci iz tima: Strahinja Vukićević (000007)' }))

    const sheet = await screen.findByRole('dialog', { name: 'Izbaci člana iz tima?' })

    expect(sheet).toHaveTextContent('Strahinja Vukićević (000007) izlazi iz tima Savski tim.')
    expect(writes(server.asked)).toEqual([])

    server.stop()
  }, SLOW)

  it('puts the question away on Ne, sends nothing, and the row is as it was', async () => {
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    const panel = await openTheTeam(user)
    const out = within(panel).getByRole('button', { name: 'Izbaci iz tima: Strahinja Vukićević (000007)' })

    await user.click(out)
    await answer(user, 'Ne')

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Izbaci člana iz tima?' })).toBeNull()
    })
    expect(writes(server.asked)).toEqual([])
    expect(out).toBeVisible()
    expect(screen.queryByText('Član je izveden iz tima.')).toBeNull()

    server.stop()
  }, SLOW)

  it('sends one deletion for Da pressed twice while the first is out', async () => {
    let release: () => void = () => undefined
    const held = new Promise<void>((done) => {
      release = done
    })
    clearResourceCache()

    /* The write is held until the second press has been made, so the second press meets a request that is
       still out. */
    const holding = serverThat((path, init) => {
      const how = init?.method ?? 'GET'

      if (how === 'GET' && path === '/api/teams') {
        return listOf(TEAMS)
      }

      /* NOTHING WAITS, so the screen opens on „Svi timovi” and draws every team (it opens on „Zahteva akciju” when anything
         waits, and the mock's proposals would be what it drew instead). */
      if (how === 'GET' && path === '/api/verification') {
        return listOf([])
      }

      if (how === 'GET' && path === '/api/competitors') {
        return listOf(MEMBERS)
      }

      return how === 'GET' ? null : held.then(() => did())
    })
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    const panel = await openTheTeam(user)

    await user.click(within(panel).getByRole('button', { name: 'Izbaci iz tima: Strahinja Vukićević (000007)' }))

    const sheet = await answer(user, 'Da')

    await user.click(within(sheet).getByRole('button', { name: 'Da' }))
    release()

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Izbaci člana iz tima?' })).toBeNull()
    })
    expect(writes(holding.asked).filter((one) => one.how === 'DELETE')).toHaveLength(1)

    holding.stop()
  }, SLOW)

  /** A server whose lists of members after the first are what `after` answers, so what stands between the two is the case's. */
  function servingThen(after: (read: number) => Response | Promise<Response>) {
    clearResourceCache()
    let read = 0

    return serverThat((path, init) => {
      const how = init?.method ?? 'GET'

      if (how === 'GET' && path === '/api/teams') {
        return listOf(TEAMS)
      }

      if (how === 'GET' && path === '/api/verification') {
        return listOf([])
      }

      if (how === 'GET' && path === '/api/competitors') {
        read += 1

        return read === 1 ? listOf(MEMBERS) : after(read)
      }

      return how === 'GET' ? null : did()
    })
  }

  const OUT_STRAHINJA = 'Izbaci iz tima: Strahinja Vukićević (000007)'
  const OUT_RELJA = 'Izbaci iz tima: Relja Momčilović (000002)'

  async function takeOut(user: ReturnType<typeof setupUser>, panel: HTMLElement, name: string) {
    await user.click(within(panel).getByRole('button', { name }))
    await answer(user, 'Da')
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Izbaci člana iz tima?' })).toBeNull()
    })
  }

  /* PR 1008, N1: only the last one taken out was remembered, so after two in a row „Izbaci” on the first asked again. */
  it('asks nothing of ANY member taken out while the list is still being read', async () => {
    const server = servingThen(() => new Promise<Response>(() => undefined))
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    const panel = await openTheTeam(user)

    await takeOut(user, panel, OUT_STRAHINJA)
    await takeOut(user, panel, OUT_RELJA)

    for (const name of [OUT_STRAHINJA, OUT_RELJA]) {
      await user.click(within(panel).getByRole('button', { name }))

      expect(screen.queryByRole('dialog', { name: 'Izbaci člana iz tima?' })).toBeNull()
    }

    server.stop()
  }, SLOW)

  /* PR 1008, N2: once the list is read again it says who is in the team, so one put back by somebody else can go again. */
  it('asks again of one the list read again still holds', async () => {
    /* The list read again holds him still, and one more, by which its arrival is seen. */
    const server = servingThen(() =>
      listOf(MEMBERS.map((one) => (one.memberNumber === '000005' ? { ...one, teamId: ACTED } : one))))
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    const panel = await openTheTeam(user)

    await takeOut(user, panel, OUT_STRAHINJA)
    await within(panel).findByRole('button', { name: 'Izbaci iz tima: Časlav Radenković (000005)' })
    await user.click(within(panel).getByRole('button', { name: OUT_STRAHINJA }))

    expect(await screen.findByRole('dialog', { name: 'Izbaci člana iz tima?' })).toHaveTextContent('Strahinja Vukićević')

    server.stop()
  }, SLOW)

  /* The server leaves him in the list of members with no team, which is what „gone” is read off; and two can be gone
     from one reading of it, where the focus goes to the one who took the place of the LAST one taken out. Four in the
     team, the third taken out first and the first after it. */
  it('puts the focus where the last one taken out stood, once the list is read without either', async () => {
    const four = MEMBERS.map((one) => ({ ...one, teamId: one.teamId === 12 || one.teamId === null ? ACTED : one.teamId }))
      .filter((one) => one.memberNumber !== '000008')
    const releases: (() => void)[] = []

    clearResourceCache()
    let read = 0
    const server = serverThat((path, init) => {
      const how = init?.method ?? 'GET'

      if (how === 'GET' && path === '/api/teams') {
        return listOf(TEAMS)
      }

      if (how === 'GET' && path === '/api/verification') {
        return listOf([])
      }

      if (how === 'GET' && path === '/api/competitors') {
        read += 1

        return read === 1
          ? listOf(four)
          : new Promise<Response>((done) => {
              releases.push(() => done(listOf(four.map((one) => (['000002', '000003'].includes(one.memberNumber) ? { ...one, teamId: null } : one)))))
            })
      }

      return how === 'GET' ? null : did()
    })
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    await user.click(within(await rowOf(ITS_NAME)).getByRole('button', { name: '4 člana' }))

    const panel = await screen.findByRole('dialog', { name: `Članovi tima ${ITS_NAME} (4)` })

    /* Served as 000002, 000007, 000003, 000005: the third goes first, then the first. */
    await takeOut(user, panel, 'Izbaci iz tima: Anđelija Vukotić (000003)')
    await takeOut(user, panel, OUT_RELJA)
    releases.forEach((release) => release())

    await waitFor(() => {
      expect(within(panel).getByRole('button', { name: OUT_STRAHINJA })).toHaveFocus()
    })

    server.stop()
  }, SLOW)

  /** The acted team with four: Relja 000002, Strahinja 000007, Anđelija 000003 and Časlav 000005, served in that order. */
  const FOUR = MEMBERS.map((one) => ({ ...one, teamId: one.teamId === 12 || one.teamId === null ? ACTED : one.teamId }))
    .filter((one) => one.memberNumber !== '000008')

  function without(...gone: string[]) {
    return listOf(FOUR.map((one) => (gone.includes(one.memberNumber) ? { ...one, teamId: null } : one)))
  }

  /** Four in the team, and every list after the first is held until the case lets it go. */
  function holdingFour() {
    const releases: ((answer: Response) => void)[] = []

    clearResourceCache()
    let read = 0
    const server = serverThat((path, init) => {
      const how = init?.method ?? 'GET'

      if (how === 'GET' && path === '/api/teams') {
        return listOf(TEAMS)
      }

      if (how === 'GET' && path === '/api/verification') {
        return listOf([])
      }

      if (how === 'GET' && path === '/api/competitors') {
        read += 1

        return read === 1
          ? listOf(FOUR)
          : new Promise<Response>((done) => {
              releases.push(done)
            })
      }

      return how === 'GET' ? null : did()
    })

    return { server, releases }
  }

  async function openTheFour(user: ReturnType<typeof setupUser>) {
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    await user.click(within(await rowOf(ITS_NAME)).getByRole('button', { name: '4 člana' }))

    return screen.findByRole('dialog', { name: `Članovi tima ${ITS_NAME} (4)` })
  }

  const OUT_ANDJELIJA = 'Izbaci iz tima: Anđelija Vukotić (000003)'

  const OUT_CASLAV = 'Izbaci iz tima: Časlav Radenković (000005)'

  /* The one who took the place is neither the first nor the last: the second goes, and the third comes up to it. */
  it.each([
    ['the second of four', OUT_STRAHINJA, '000007', OUT_ANDJELIJA],
    ['the last of four', OUT_CASLAV, '000005', OUT_ANDJELIJA],
  ])('puts the focus on who took the place of %s', async (_, out, number, took) => {
    const { server, releases } = holdingFour()
    const user = setupUser()
    const panel = await openTheFour(user)

    await takeOut(user, panel, out)
    releases.forEach((release) => release(without(number)))

    await waitFor(() => expect(within(panel).getByRole('button', { name: took })).toHaveFocus())

    server.stop()
  }, SLOW)

  /* PR 1011, ZAT2: the first two go before the list is read again, and the focus passed over the one who took the place. */
  it('puts the focus on the one who took the place when those above him are gone too', async () => {
    const { server, releases } = holdingFour()
    const user = setupUser()
    const panel = await openTheFour(user)

    await takeOut(user, panel, OUT_RELJA)
    await takeOut(user, panel, OUT_STRAHINJA)
    releases.forEach((release) => release(without('000002', '000007')))

    await waitFor(() => expect(within(panel).getByRole('button', { name: OUT_ANDJELIJA })).toHaveFocus())

    server.stop()
  }, SLOW)

  /* PR 1011, ZAT1: the list arrives while the question about the next one stands, and the focus was left on the body. */
  it('finds the place after a list that was read while the question stood', async () => {
    const { server, releases } = holdingFour()
    const user = setupUser()
    const panel = await openTheFour(user)

    await takeOut(user, panel, OUT_RELJA)
    await user.click(within(panel).getByRole('button', { name: OUT_STRAHINJA }))
    act(() => releases.forEach((release) => release(without('000002'))))
    await waitFor(() => expect(within(panel).queryByRole('button', { name: OUT_RELJA })).toBeNull())

    await answer(user, 'Da')
    await waitFor(() => expect(releases).toHaveLength(2))
    releases.slice(1).forEach((release) => release(without('000002', '000007')))

    await waitFor(() => expect(within(panel).getByRole('button', { name: OUT_ANDJELIJA })).toHaveFocus())

    server.stop()
  }, SLOW)

  /* PR 1011, N1: somebody else put him back, so nobody has taken his place and nothing is moved. */
  it('moves no focus when the one taken out is still in the list read again', async () => {
    const { server, releases } = holdingFour()
    const user = setupUser()
    const panel = await openTheFour(user)

    await takeOut(user, panel, OUT_STRAHINJA)
    act(() => document.querySelector<HTMLElement>(':focus')?.blur())
    act(() => releases.forEach((release) => release(without('000005'))))
    await waitFor(() => expect(within(panel).queryByText('Časlav Radenković (000005)')).toBeNull())

    expect(document.body).toHaveFocus()

    server.stop()
  }, SLOW)

  /* A reader who has moved keeps his place when the list cannot be read. */
  it('leaves a focus that did not fall where it is when the list cannot be read', async () => {
    let fail: () => void = () => undefined
    const server = servingThen(() => new Promise<Response>((done) => {
      fail = () => done(new Response('', { status: 500 }))
    }))
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    const panel = await openTheTeam(user)

    await takeOut(user, panel, OUT_STRAHINJA)

    const elsewhere = must(document.querySelector<HTMLElement>('header a'), 'a link of the header')

    act(() => elsewhere.focus())
    fail()

    await screen.findByRole('button', { name: 'Pokušaj ponovo' })

    expect(elsewhere).toHaveFocus()

    server.stop()
  }, SLOW)

  /* PR 1008, Z2: the list that cannot be read takes the table and the window with it, and the focus fell to the body. */
  it('puts the focus on „Pokušaj ponovo” when the list cannot be read after a member is taken out', async () => {
    const server = servingThen(() => new Response('', { status: 500 }))
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    const panel = await openTheTeam(user)

    await takeOut(user, panel, OUT_STRAHINJA)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Pokušaj ponovo' })).toHaveFocus()
    })

    server.stop()
  }, SLOW)

  /* A screen that could not be read at all is not a list taken from under anybody: the focus stays where it is. */
  it('takes no focus to „Pokušaj ponovo” when the screen could not be read in the first place', async () => {
    clearResourceCache()
    const server = serverThat((path) => (path === '/api/competitors' ? new Response('', { status: 500 }) : null))
    renderAt('/sr/administracija/timovi', 'superadmin', null, undefined, IN_WINDOW)

    expect(await screen.findByRole('button', { name: 'Pokušaj ponovo' })).not.toHaveFocus()

    server.stop()
  }, SLOW)
})
