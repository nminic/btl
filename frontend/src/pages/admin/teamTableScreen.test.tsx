import { configure, screen, within, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { clearResourceCache } from '../../data/client'
import type { LeadingGround, Team } from '../../data/types'
import { forgetTheTeamTableChoice } from '../../session/theTeamTableChoiceOfTheReader'
import { must } from '../../test/at'
import competitorsServed from '../../test/mock/competitors.json'
import teamsServed from '../../test/mock/teams.json'
import verificationServed from '../../test/mock/verification.json'
import { renderAt } from '../../test/render'
import { did, refused, serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'

/**
 * THE SCREEN „TIMOVI”, PHASE 1 (owner, 19.12.2026 and 20.12.2026, the plan of round 4): what it opens on, what each
 * view counts and in what order it draws, who the column Organizator names, the search, and the windows over the
 * table through the routes the old screens call. The served teams are `test/mock/teams.json`; the queue holds a
 * proposal, a change and a logo, sent on three days in an order that is not the order of their ids.
 */

const ADDRESS = '/sr/administracija/timovi'

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

/** A waiting item of the queue of teams, as `/api/verification` serves it. */
function waiting(id: string, date: string, kind: '' | 'teamEdit' | 'teamLogo', subjectId: string, change: Record<string, unknown> = {}) {
  const template = must(verificationServed.find((one) => one.queue === 'teams'), 'a team item in the mock')

  return { ...template, id, date, kind, subjectId, ...change }
}

/* The change was sent LAST, the logo FIRST, and the proposal between them; the ids run the other way. */
const PROPOSAL = waiting('20', '2026-12-17', '', '', {
  subject: 'Fruškogorski vukovi',
  who: 'Jelena Marković',
  memberNumber: '000058',
  city: 'Sremski Karlovci',
})
const EDIT = waiting('10', '2026-12-18', 'teamEdit', '3', {
  subject: 'Vardarski krug Skoplje',
  who: 'Anđelija Vukotić',
  memberNumber: '000003',
  city: 'Skoplje',
  country: 'MK',
  body: 'Trčimo obalom Vardara i po Vodnu, a od ove zime i noćne krugove po Keju.',
  link: '',
})
const LOGO = waiting('30', '2026-12-16', 'teamLogo', '2', { subject: 'Nišavski maraton klub', who: 'Bogoljub Nikolajević', memberNumber: '000005' })

/** A ground as the file holds it, read back into the closed list the type names. */
function ground(said: string | null): LeadingGround | null {
  return LEADING_GROUNDS.find((one) => one === said) ?? null
}

const LEADING_GROUNDS = ['chosen', 'founder', 'longest', 'named'] as const

function teams(): Team[] {
  return structuredClone(teamsServed).map((one) => ({
    ...one,
    leading:
      one.leading === null
        ? null
        : { ...one.leading, ground: ground(one.leading.ground) ?? 'longest', nextGround: ground(one.leading.nextGround) },
  }))
}

/** A server that answers the three lists and every write with what `write` says. */
function serving(
  queue: unknown[] = [PROPOSAL, EDIT, LOGO],
  write: (path: string, init: RequestInit | undefined) => Response | null = () => null,
  served: Team[] = teams(),
  competitors: unknown[] = competitorsServed,
) {
  clearResourceCache()

  return serverThat((path, init) => {
    if ((init?.method ?? 'GET') !== 'GET') {
      return write(path, init)
    }

    return path === '/api/teams'
      ? json(served)
      : path === '/api/competitors'
        ? json(competitors)
        : path === '/api/verification'
          ? json(queue)
          : null
  })
}

async function table(): Promise<HTMLElement> {
  return screen.findByRole('table', { name: 'Timovi (administracija)' })
}

/** The first line of the first cell of every row, which is the name of a team or of a proposal. */
function namesIn(of: HTMLElement): string[] {
  return within(of)
    .getAllByRole('row')
    .slice(1)
    .map((one) => within(one).getAllByRole('button')[0]?.textContent ?? '')
}

function rowOf(name: string): HTMLElement {
  return must(screen.getByRole('button', { name }).closest('tr'), `the row of ${name}`)
}

/** The bubble of the screen, where every outcome is said, and not the one of a window that stands over it. */
function theBubble(): Element {
  return must([...document.querySelectorAll('.toast')].find((one) => one.closest('.prompt') === null), 'the bubble of the screen')
}

/* EVERY WAIT OF THIS FILE IS GIVEN HALF OF THE TIME A CASE HAS (`saveWhileSaving.test.tsx`, the precedent): a wait that
   sticks fails on its own words, never on the clock of the case (the repository's `CLAUDE.md`, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })

beforeEach(forgetTheTeamTableChoice)

describe('the screen „Timovi”', () => {
  it('opens on „Zahteva akciju” while anything waits, the oldest task first whatever its kind', async () => {
    const server = serving()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')

    const drawn = await table()

    expect(screen.getByRole('button', { name: 'Zahteva akciju 3' })).toHaveAttribute('aria-pressed', 'true')
    /* Four teams and one proposal, which is a row of „Svi timovi” too (owner, 19.12.2026). */
    expect(screen.getByRole('button', { name: 'Svi timovi 5' })).toHaveAttribute('aria-pressed', 'false')
    expect(namesIn(drawn)).toEqual(['Nišavski maraton klub', 'Fruškogorski vukovi', 'Vardarski krug'])
    expect(
      within(screen.getByRole('group', { name: 'Vrste radne liste' }))
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Novi timovi 1', 'Izmene 1', 'Logoi 1'])
    expect(within(rowOf('Nišavski maraton klub')).getByRole('button', { name: 'Odobri logo' })).toBeInTheDocument()
    expect(within(rowOf('Vardarski krug')).getByRole('button', { name: 'Odobri izmenu · 18.12.2026.' })).toBeInTheDocument()
    expect(within(rowOf('Fruškogorski vukovi')).getByRole('button', { name: 'Odobri predlog · 17.12.2026.' })).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it('opens on „Svi timovi” when nothing waits: the teams by name and the proposals at the end, oldest first', async () => {
    const older = waiting('5', '2026-12-10', '', '', { subject: 'Avalski vukovi', who: 'Ana Kovač', memberNumber: '000030' })
    let server = serving([])
    const first = renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')

    expect(namesIn(await table())).toEqual(['Dunavski trkači', 'Nišavski maraton klub', 'Novoosnovani tim', 'Vardarski krug'])
    expect(screen.getByRole('button', { name: 'Svi timovi 4' })).toHaveAttribute('aria-pressed', 'true')
    first.unmount()
    server.stop()

    forgetTheTeamTableChoice()
    server = serving([PROPOSAL, older])
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()
    await user.click(screen.getByRole('button', { name: 'Svi timovi 6' }))

    expect(namesIn(await table())).toEqual([
      'Dunavski trkači',
      'Nišavski maraton klub',
      'Novoosnovani tim',
      'Vardarski krug',
      'Avalski vukovi',
      'Fruškogorski vukovi',
    ])

    server.stop()
  }, SLOW)

  it('names who leads by the server\'s answer and on what ground, never the seat, and the proposer of a proposal', async () => {
    const served = teams().map((one) =>
      one.id === 1
        ? { ...one, leading: { memberNumber: '000007', ground: 'longest' as const, nextMemberNumber: null, nextGround: null } }
        : one.id === 4
          ? { ...one, firstSeason: undefined }
          : one.id === 3
            ? { ...one, leading: { memberNumber: '000009', ground: 'named' as const, nextMemberNumber: null, nextGround: null } }
            : one,
    )
    const server = serving([PROPOSAL], () => null, served)
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()
    await user.click(screen.getByRole('button', { name: 'Svi timovi 5' }))
    await table()

    /* The seat of Dunavski trkači names 000001; who leads it, by the server, is 000007. */
    expect(within(rowOf('Dunavski trkači')).getByText('000007 · najduže u timu')).toBeInTheDocument()
    expect(within(rowOf('Dunavski trkači')).getByText('Strahinja Vukićević')).toBeInTheDocument()
    expect(within(rowOf('Nišavski maraton klub')).getByText('000005 · izabran')).toBeInTheDocument()
    expect(within(rowOf('Fruškogorski vukovi')).getByText('000058 · predlaže')).toBeInTheDocument()
    expect(within(rowOf('Fruškogorski vukovi')).getByText('Jelena Marković')).toBeInTheDocument()
    expect(within(rowOf('Vardarski krug')).getByText('boduje od 2027')).toBeInTheDocument()
    /* Named into the seat by the job of 1 January (owner, 20.12.2026, PR 938 (b)), in the owner's word for it: „Osnov uz
       takvog organizatora u tabeli glasi „preuzeo 1. 1.””. */
    expect(within(rowOf('Vardarski krug')).getByText('000009 · preuzeo 1. 1.')).toBeInTheDocument()
    expect(within(rowOf('Novoosnovani tim')).queryByText(/boduje od/)).toBeNull()

    server.stop()
  }, SLOW)

  it('finds by the name, the town and the organizer, and says when nothing is found', async () => {
    const server = serving([])
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    const search = screen.getByRole('searchbox', { name: 'Naziv tima, mesto ili organizator' })

    await user.type(search, 'Bogoljub')
    expect(namesIn(await table())).toEqual(['Nišavski maraton klub'])

    await user.clear(search)
    await user.type(search, 'skoplje')
    expect(namesIn(await table())).toEqual(['Vardarski krug'])

    await user.clear(search)
    await user.type(search, 'nigde')
    expect(await screen.findByText(/Nema tima za "nigde"/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Poništi pretragu' }))
    expect(namesIn(await table())).toHaveLength(4)

    server.stop()
  }, SLOW)

  it('narrows the work list to the kinds chosen, and says so when the kind chosen holds nothing', async () => {
    const server = serving([PROPOSAL])
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(screen.getByRole('button', { name: 'Novi timovi 1' }))

    expect(await screen.findByText('Nema zahteva za izabranu vrstu.')).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it('shows a change as the team is now beside what it asks, every field, with „promenjeno” beside what moves', async () => {
    /* A second item of the same member, so a window that showed his items instead of the one opened shows two. */
    const hisLogo = waiting('40', '2026-12-19', 'teamLogo', '3', { subject: 'Vardarski krug', who: 'Anđelija Vukotić', memberNumber: '000003' })
    const server = serving([PROPOSAL, EDIT, LOGO, hisLogo])
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(within(rowOf('Vardarski krug')).getByRole('button', { name: 'Odobri izmenu · 18.12.2026.' }))

    const window = await screen.findByRole('dialog', { name: 'Izmena tima: Vardarski krug' })
    const compare = within(window).getByRole('table', { name: 'Sadašnji podaci tima i izmena koja se traži' })
    const rows = within(compare)
      .getAllByRole('row')
      .slice(1)
      .map((one) => one.textContent)

    expect(rows).toEqual([
      'NazivVardarski krugVardarski krug Skoplje promenjeno',
      'MestoSkopljeSkoplje',
      'DržavaSeverna MakedonijaSeverna Makedonija',
      'OpisTrčimo obalom Vardara i po Vodnu. Tim je otvoren i za one koji dolaze iz drugih gradova, jer nas polovina ionako putuje na trke.Trčimo obalom Vardara i po Vodnu, a od ove zime i noćne krugove po Keju. promenjeno',
      'Linknemanema',
    ])
    expect(within(window).getByText('Anđelija Vukotić · 000003 · poslato 18.12.2026.')).toBeInTheDocument()
    /* ONE CARD, the item opened and no other of the queue (`PendingQueue`, `onlyItem`). */
    expect(within(window).getAllByRole('heading', { level: 3 }).map((one) => one.textContent)).toEqual(['Vardarski krug Skoplje'])
    /* The card of the queue itself, with today's actions. */
    expect(within(window).getByRole('button', { name: /Odobri/ })).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it('opens the window of a proposal from its name, and the proposal has no command of a real team', async () => {
    const server = serving()
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    const row = rowOf('Fruškogorski vukovi')

    expect(within(row).queryByRole('button', { name: /Obriši tim/ })).toBeNull()
    expect(within(row).queryByRole('button', { name: 'Dodaj člana' })).toBeNull()

    await user.click(within(row).getByRole('button', { name: 'Fruškogorski vukovi' }))

    expect(await screen.findByRole('dialog', { name: 'Predlog tima: Fruškogorski vukovi' })).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it('asks „Odbaciti ispravku?” before it closes over a correction that was typed and not sent, by the button and by Escape, and loses it on „Odbaci”', async () => {
    const server = serving()
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    const open = async () => {
      await user.click(within(rowOf('Fruškogorski vukovi')).getByRole('button', { name: 'Fruškogorski vukovi' }))

      return screen.findByRole('dialog', { name: 'Predlog tima: Fruškogorski vukovi' })
    }
    const asking = () => screen.queryByRole('dialog', { name: 'Odbaciti ispravku?' })

    /* A correction opened and left as the member sent it is nothing typed: the window closes without a question. */
    let window = await open()
    await user.click(within(window).getByRole('button', { name: 'Ispravi' }))
    await user.click(within(window).getByRole('button', { name: 'Zatvori' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    window = await open()
    await user.click(within(window).getByRole('button', { name: 'Ispravi' }))
    const name = within(window).getByLabelText('Naziv tima')
    await user.clear(name)
    await user.type(name, 'Fruškogorski orlovi')

    /* The button asks, and „Nastavi sa ispravkom” goes back to the card with the correction as it was typed. */
    await user.click(within(window).getByRole('button', { name: 'Zatvori' }))
    expect(await screen.findByRole('dialog', { name: 'Odbaciti ispravku?' })).toBeInTheDocument()
    await user.click(within(must(asking(), 'the question')).getByRole('button', { name: 'Nastavi sa ispravkom' }))
    expect(asking()).toBeNull()
    expect(within(window).getByLabelText('Naziv tima')).toHaveValue('Fruškogorski orlovi')

    /* Escape asks the same, and sends nothing to the server: the question is the only thing that happens. */
    await user.keyboard('{Escape}')
    await screen.findByRole('dialog', { name: 'Odbaciti ispravku?' })
    expect(within(window).getByLabelText('Naziv tima')).toHaveValue('Fruškogorski orlovi')

    await user.click(within(must(asking(), 'the question')).getByRole('button', { name: 'Odbaci' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(server.asked.filter((one) => one.init?.method !== undefined && one.init.method !== 'GET')).toEqual([])

    /* And what was typed is lost: the window opened again, a correction starts from the member's own words. */
    window = await open()
    await user.click(within(window).getByRole('button', { name: 'Ispravi' }))
    expect(within(window).getByLabelText('Naziv tima')).toHaveValue('Fruškogorski vukovi')

    server.stop()
  }, SLOW)

  it('deletes a team from the column Akcije, after asking, through the route of the old screen', async () => {
    const deleted: string[] = []
    const server = serving([], (path, init) => {
      if (init?.method === 'DELETE') {
        deleted.push(path)

        return did()
      }

      return null
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(within(rowOf('Nišavski maraton klub')).getByRole('button', { name: 'Obriši tim Nišavski maraton klub' }))

    const ask = await screen.findByRole('dialog', { name: 'Obriši tim?' })

    expect(within(ask).getByText('Nišavski maraton klub · 5 članova')).toBeInTheDocument()
    expect(deleted).toEqual([])

    await user.click(within(ask).getByRole('button', { name: 'Obriši' }))

    expect(await screen.findByText('Tim je obrisan.')).toBeInTheDocument()
    expect(deleted).toEqual(['/api/teams/2'])

    server.stop()
  }, SLOW)

  /* The row goes with its team once the list is read again, and the focus would go with it to the `body`. */
  it.each([
    { what: 'all the teams', queue: [], view: /^Svi timovi/ },
    /* The second switch of its group, so the first one of the screen is not the one in force. */
    { what: 'what waits', queue: [LOGO], view: /^Zahteva akciju/ },
  ])('puts the focus on the view in force once the deleted team has left the list: $what', async ({ queue, view }) => {
    const served = teams()
    serving(
      queue,
      (_path, init) => {
        if (init?.method !== 'DELETE') {
          return null
        }

        served.splice(served.findIndex((one) => one.id === 2), 1)

        return did()
      },
      served,
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    /* A group with a pressed switch that stands before the views on the page, so the views are found by their name and
       not as whatever group comes first (review of PR 997, N3). */
    const other = document.createElement('div')

    other.setAttribute('role', 'group')
    other.innerHTML = '<button type="button" aria-pressed="true">Drugo</button>'
    document.body.prepend(other)
    onTestFinished(() => {
      other.remove()
    })

    await user.click(within(rowOf('Nišavski maraton klub')).getByRole('button', { name: 'Obriši tim Nišavski maraton klub' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Obriši tim?' })).getByRole('button', { name: 'Obriši' }))

    /* The team is gone when its cross is: in the list of what waits, a logo sent for it stays as a row of its own. */
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Obriši tim Nišavski maraton klub' })).toBeNull()
    })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: view })).toHaveFocus()
    })
  }, SLOW)

  it('leaves the focus where the reader has put it while the list was still being read', async () => {
    clearResourceCache()

    const served = teams()
    let gone = false
    let arrive = () => {}
    const held = new Promise<void>((resolve) => {
      arrive = resolve
    })
    const server = serverThat((path, init) => {
      if (init?.method === 'DELETE') {
        served.splice(served.findIndex((one) => one.id === 2), 1)
        gone = true

        return did()
      }

      if (path === '/api/teams') {
        return gone ? held.then(() => json(served)) : json(served)
      }

      return path === '/api/competitors' ? json(competitorsServed) : path === '/api/verification' ? json([]) : null
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(within(rowOf('Nišavski maraton klub')).getByRole('button', { name: 'Obriši tim Nišavski maraton klub' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Obriši tim?' })).getByRole('button', { name: 'Obriši' }))
    await screen.findByText('Tim je obrisan.')

    const search = screen.getByRole('searchbox', { name: 'Naziv tima, mesto ili organizator' })

    await user.click(search)
    arrive()

    await waitFor(() => {
      expect(namesIn(screen.getByRole('table', { name: 'Timovi (administracija)' }))).not.toContain('Nišavski maraton klub')
    })
    expect(screen.getByRole('searchbox', { name: 'Naziv tima, mesto ili organizator' })).toHaveFocus()

    server.stop()
  }, SLOW)

  it('says the route\'s sentence in the window when the deletion is refused, and deletes nothing', async () => {
    const server = serving([], (_path, init) => (init?.method === 'DELETE' ? refused('theWindowIsShut', 409) : null))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(within(rowOf('Vardarski krug')).getByRole('button', { name: 'Obriši tim Vardarski krug' }))
    const ask = await screen.findByRole('dialog', { name: 'Obriši tim?' })
    await user.click(within(ask).getByRole('button', { name: 'Obriši' }))

    expect(await within(ask).findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Obriši tim?' })).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it('names who leads after the one taken out, by the server\'s answer, in the question before he goes', async () => {
    const server = serving([])
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(within(rowOf('Nišavski maraton klub')).getByRole('button', { name: '5 članova' }))

    const window = await screen.findByRole('dialog', { name: 'Članovi tima Nišavski maraton klub (5)' })

    await user.click(within(window).getByRole('button', { name: /Bogoljub Nikolajević/ }))

    const ask = await screen.findByRole('dialog', { name: /Izbaci/ })

    expect(
      within(ask).getByText('Bogoljub Nikolajević vodi ovaj tim. Posle izbacivanja tim vodi Vukašin Todorović · 000011, najduže u timu.'),
    ).toBeInTheDocument()
    await user.click(within(ask).getByRole('button', { name: 'Ne' }))

    /* One who does not lead it: the question says nothing of who leads after him. */
    await user.click(within(window).getByRole('button', { name: /Vukašin Todorović/ }))
    const other = await screen.findByRole('dialog', { name: /Izbaci/ })
    expect(within(other).queryByText(/vodi ovaj tim/)).toBeNull()

    server.stop()
  }, SLOW)

  it('closes the window of a team that goes with its last member, says it, and gives the focus to the view in force', async () => {
    let served = teams()
    /* Dunavski trkači (team 1) with Vladan Đurišić alone in it. */
    let competitors = competitorsServed.filter((one) => one.teamId !== 1 || one.memberNumber === '000001')
    clearResourceCache()
    const server = serverThat((path, init) => {
      if ((init?.method ?? 'GET') !== 'GET') {
        served = served.filter((one) => one.id !== 1)
        competitors = competitors.filter((one) => one.memberNumber !== '000001')

        return did()
      }

      return path === '/api/teams'
        ? json(served)
        : path === '/api/competitors'
          ? json(competitors)
          : path === '/api/verification'
            ? json([])
            : null
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(within(rowOf('Dunavski trkači')).getByRole('button', { name: '1 član' }))
    const window = await screen.findByRole('dialog', { name: 'Članovi tima Dunavski trkači (1)' })
    await user.click(within(window).getByRole('button', { name: /Vladan Đurišić/ }))
    await user.click(within(await screen.findByRole('dialog', { name: /Izbaci/ })).getByRole('button', { name: 'Da' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await screen.findByText('Tim je obrisan.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Dunavski trkači' })).toBeNull()
    await waitFor(() =>
      expect(
        within(screen.getByRole('group', { name: 'Prikaz timova' })).getByRole('button', { pressed: true }),
      ).toHaveFocus(),
    )

    server.stop()
  }, SLOW)

  /* The window put away while the list of the team that went is still being read (review of PR 1004, N2): the row and the
     focus on it go when the list arrives, and the end of the team is said as it is with the window standing. */
  it.each([
    ['nothing else is opened', false],
    ['the window of another team is opened meanwhile, which stays', true],
  ])('says a team is gone though its window was closed before the list arrived, where %s', async (_what, another) => {
    /* The team that goes stands last in the served list, so that „the first of the list” is another one. */
    let served = teams().toReversed()
    let competitors = competitorsServed.filter((one) => one.teamId !== 1 || one.memberNumber === '000001')
    const waits: (() => void)[] = []
    let slow = false
    const answered = (body: unknown): Response | Promise<Response> =>
      slow ? new Promise((done) => waits.push(() => done(json(body)))) : json(body)
    clearResourceCache()
    const server = serverThat((path, init) => {
      if ((init?.method ?? 'GET') !== 'GET') {
        served = served.filter((one) => one.id !== 1)
        competitors = competitors.filter((one) => one.memberNumber !== '000001')
        slow = true

        return did()
      }

      return path === '/api/teams'
        ? answered(served)
        : path === '/api/competitors'
          ? answered(competitors)
          : path === '/api/verification'
            ? json([])
            : null
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(within(rowOf('Dunavski trkači')).getByRole('button', { name: '1 član' }))
    const window = await screen.findByRole('dialog', { name: 'Članovi tima Dunavski trkači (1)' })
    await user.click(within(window).getByRole('button', { name: /Vladan Đurišić/ }))
    await user.click(within(await screen.findByRole('dialog', { name: /Izbaci/ })).getByRole('button', { name: 'Da' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Izbaci/ })).toBeNull())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()

    expect(screen.queryByText('Tim je obrisan.')).toBeNull()

    if (another) {
      await user.click(must(within(rowOf('Vardarski krug')).getAllByRole('button', { name: /član/ })[0], 'its members'))
    }

    waits.forEach((answer) => answer())
    expect(await screen.findByText('Tim je obrisan.')).toBeInTheDocument()

    if (another) {
      expect(screen.getByRole('dialog', { name: /Članovi tima Vardarski krug/ })).toContainElement(
        must(document.activeElement instanceof HTMLElement ? document.activeElement : null, 'the focus'),
      )
    } else {
      await waitFor(() =>
        expect(
          within(screen.getByRole('group', { name: 'Prikaz timova' })).getByRole('button', { pressed: true }),
        ).toHaveFocus(),
      )
    }

    server.stop()
  }, SLOW)

  /* A member added keeps the team, and a window opened after it is not closed by the list read again. */
  it('says nothing of a team that stands after a write from its window', async () => {
    const server = serving([], (_path, init) => (init?.method === 'POST' ? did() : null))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(must(within(rowOf('Vardarski krug')).getAllByRole('button', { name: /član/ })[0], 'its members'))
    const window = await screen.findByRole('dialog', { name: /Članovi tima Vardarski krug/ })
    await user.type(within(window).getByRole('combobox', { name: 'Član koga dodaješ' }), 'Ognjen')
    await user.click(screen.getByRole('option', { name: 'Ognjen Perišić (000008)' }))
    await user.click(within(window).getByRole('button', { name: 'Dodaj člana' }))
    await within(window).findByText('Član je dodat u tim.')

    expect(screen.queryByText('Tim je obrisan.')).toBeNull()
    expect(screen.getByRole('dialog', { name: /Članovi tima Vardarski krug/ })).toBeInTheDocument()

    server.stop()
  }, SLOW)

  /* „Izbaci” of the one just taken out stands until the list is read again, and the question gave it the focus back; a
     second press there asked about a member who is not in the team any more (review of PR 1004, N3). */
  it('asks nothing of a member just taken out while the list is being read, and the window still closes on Escape', async () => {
    let competitors: unknown[] = structuredClone(competitorsServed)
    let release = (): void => {}
    let held: Promise<Response> | null = null
    let deletes = 0
    clearResourceCache()
    const server = serverThat((path, init) => {
      if ((init?.method ?? 'GET') !== 'GET') {
        deletes += 1
        competitors = competitorsServed.filter((one) => one.memberNumber !== must(path.split('/').at(-1), 'who goes'))
        const after = competitors
        held = new Promise((done) => {
          release = () => done(json(after))
        })

        return did()
      }

      return path === '/api/teams'
        ? json(teams())
        : path === '/api/competitors'
          ? (held ?? json(competitors))
          : path === '/api/verification'
            ? json([])
            : null
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(within(rowOf('Nišavski maraton klub')).getByRole('button', { name: '5 članova' }))
    const window = await screen.findByRole('dialog', { name: 'Članovi tima Nišavski maraton klub (5)' })
    const outs = () => within(window).getAllByRole('button', { name: /^Izbaci/ })
    const gone = must(outs()[1], 'the one who goes')

    await user.click(gone)
    await user.click(within(await screen.findByRole('dialog', { name: /Izbaci/ })).getByRole('button', { name: 'Da' }))
    await waitFor(() => expect(gone).toHaveFocus())
    await user.keyboard('{Enter}')

    expect(screen.queryByRole('dialog', { name: /Izbaci/ })).toBeNull()
    /* Another member of the same team is asked about as ever. */
    await user.click(must(outs()[0], 'another'))
    await user.click(within(await screen.findByRole('dialog', { name: /Izbaci/ })).getByRole('button', { name: 'Ne' }))

    gone.focus()
    release()
    await waitFor(() => expect(outs()).toHaveLength(4))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(deletes).toBe(1)

    server.stop()
  }, SLOW)

  it.each([
    ['one in the middle', 1, 1, false],
    ['the last one', 4, 3, false],
    ['one in the middle, where the reader has moved on', 1, 1, true],
  ])('keeps the focus in the window after %s was taken out', async (_what, gone, to, moved) => {
    let competitors: unknown[] = structuredClone(competitorsServed)
    let after: unknown[] = competitors
    let release = (): void => {}
    let held: Promise<Response> | null = null
    clearResourceCache()
    const server = serverThat((path, init) => {
      if ((init?.method ?? 'GET') !== 'GET') {
        competitors = competitorsServed.filter((one) => one.memberNumber !== must(path.split('/').at(-1), 'who goes'))
        after = competitors
        held = new Promise((done) => {
          release = () => done(json(after))
        })

        return did()
      }

      return path === '/api/teams'
        ? json(teams())
        : path === '/api/competitors'
          ? (held ?? json(competitors))
          : path === '/api/verification'
            ? json([])
            : null
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(within(rowOf('Nišavski maraton klub')).getByRole('button', { name: '5 članova' }))
    const window = await screen.findByRole('dialog', { name: 'Članovi tima Nišavski maraton klub (5)' })
    const outs = () => within(window).getAllByRole('button', { name: /^Izbaci/ })
    const names = outs().map((one) => one.getAttribute('aria-label') ?? one.textContent)

    await user.click(must(outs()[gone], 'the one who goes'))
    await user.click(within(await screen.findByRole('dialog', { name: /Izbaci/ })).getByRole('button', { name: 'Da' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Izbaci/ })).toBeNull())
    const close = within(window).getByRole('button', { name: 'Zatvori' })

    if (moved) {
      close.focus()
    }

    release()
    await waitFor(() => expect(outs()).toHaveLength(4))

    if (moved) {
      expect(close).toHaveFocus()
    } else {
      const kept = names.filter((_name, at) => at !== gone)

      await waitFor(() => expect(must(outs()[to], 'who takes the place')).toHaveFocus())
      expect(document.activeElement).toHaveAccessibleName(must(kept[to], 'his name'))
    }

    server.stop()
  }, SLOW)

  it('says nothing of a successor where nobody would lead after him, and that a team goes with its last member', async () => {
    const alone = competitorsServed.filter((one) => one.teamId !== 1 || one.memberNumber === '000001')
    const served = teams().map((one) =>
      one.id === 2 ? { ...one, leading: { memberNumber: '000005', ground: 'chosen' as const, nextMemberNumber: null, nextGround: null } } : one,
    )
    const server = serving([], () => null, served, alone)
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(within(rowOf('Nišavski maraton klub')).getByRole('button', { name: 'Dodaj člana' }))
    let window = await screen.findByRole('dialog', { name: 'Članovi tima Nišavski maraton klub (5)' })
    await user.click(within(window).getByRole('button', { name: /Bogoljub Nikolajević/ }))
    let ask = await screen.findByRole('dialog', { name: /Izbaci/ })
    expect(within(ask).queryByText(/vodi ovaj tim/)).toBeNull()
    await user.click(within(ask).getByRole('button', { name: 'Ne' }))
    await user.click(within(window).getByRole('button', { name: 'Zatvori' }))

    await user.click(within(rowOf('Dunavski trkači')).getByRole('button', { name: '1 član' }))
    window = await screen.findByRole('dialog', { name: 'Članovi tima Dunavski trkači (1)' })
    await user.click(within(window).getByRole('button', { name: /Vladan Đurišić/ }))
    ask = await screen.findByRole('dialog', { name: /Izbaci/ })
    expect(within(ask).getByText('Ovo je poslednji član tima Dunavski trkači. Posle izbacivanja tim nestaje, po postojećem pravilu.')).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it('opens the window of a logo from „Odobri logo”, and „Podaci tima” from the description', async () => {
    const server = serving()
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    /* WHILE THE EDITOR'S LOGO WAITS THE ROW OFFERS ONLY „Odobri logo" (owner, 21.12.2026, PDL „ODLUKE 21.12.2026 … Timovi faza 3
       (PR 946)", (b)): the administration decides on his first, and only then can it set its own. */
    expect(within(rowOf('Nišavski maraton klub')).queryByRole('button', { name: /^(Logo|Dodaj logo)$/ })).toBeNull()
    await user.click(within(rowOf('Nišavski maraton klub')).getByRole('button', { name: 'Odobri logo' }))
    const logo = await screen.findByRole('dialog', { name: 'Logo tima: Nišavski maraton klub' })
    await user.click(within(logo).getByRole('button', { name: 'Zatvori' }))

    await user.click(within(rowOf('Nišavski maraton klub')).getByRole('button', { name: 'Opis' }))
    expect(await screen.findByRole('dialog', { name: 'Podaci tima: Nišavski maraton klub' })).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it('keeps a change and a logo whose team is gone as rows of their own, each saying what waits', async () => {
    const gone = waiting('50', '2026-12-12', 'teamEdit', '77', { subject: 'Obrisan tim' })
    const goneLogo = waiting('51', '2026-12-13', 'teamLogo', '78', { subject: 'Drugi obrisan tim', country: '' })
    const server = serving([gone, goneLogo])
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    expect(within(rowOf('Obrisan tim')).getByRole('button', { name: 'Odobri izmenu · 12.12.2026.' })).toBeInTheDocument()
    expect(within(rowOf('Drugi obrisan tim')).getByRole('button', { name: 'Odobri logo · 13.12.2026.' })).toBeInTheDocument()
    /* Its window names it by what the item says, there being no team to name it by. */
    await setupUser().click(within(rowOf('Obrisan tim')).getByRole('button', { name: 'Opis' }))
    expect(await screen.findByRole('dialog', { name: 'Izmena tima: Obrisan tim' })).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it('puts a kind back into the work list, and says there are no teams where there are none', async () => {
    let server = serving([PROPOSAL])
    const user = setupUser()
    const first = renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(screen.getByRole('button', { name: 'Novi timovi 1' }))
    expect(await screen.findByText('Nema zahteva za izabranu vrstu.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Novi timovi 1' }))
    expect(namesIn(await table())).toEqual(['Fruškogorski vukovi'])
    first.unmount()
    server.stop()

    forgetTheTeamTableChoice()
    server = serving([], () => null, [])
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')

    expect(await screen.findByText('Nema nijednog tima.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Zahteva akciju 0' }))
    expect(await screen.findByText('Nijedan tim ne zahteva akciju.')).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it('goes on to the next item of the work list after a decision, and closes after the last', async () => {
    /* A team and a change that carry no link at all, the shape of a record no route answers with a link. */
    const { link: _teamLink, ...vardarWithNoLink } = must(teams().find((one) => one.id === 3), 'Vardarski krug')
    const { link: _itemLink, ...editWithNoLink } = EDIT
    const served = [...teams().filter((one) => one.id !== 3), vardarWithNoLink]
    const server = serving([PROPOSAL, editWithNoLink], (_path, init) => (init?.method === 'GET' ? null : did()), served)
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(within(rowOf('Fruškogorski vukovi')).getByRole('button', { name: 'Fruškogorski vukovi' }))
    const proposal = await screen.findByRole('dialog', { name: 'Predlog tima: Fruškogorski vukovi' })
    await user.click(within(proposal).getByRole('button', { name: /^Odobri/ }))

    const edit = await screen.findByRole('dialog', { name: 'Izmena tima: Vardarski krug' })
    expect(within(edit).getByRole('row', { name: /^Link/ })).toHaveTextContent('Linknemanema')
    await user.click(within(edit).getByRole('button', { name: /^Odobri/ }))

    /* The last one decided: the window closes, and „Zahteva akciju” stays chosen (the plan, „Rešen poslednji zahtev”). */
    expect(await screen.findByText('Nema više zahteva.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()

    server.stop()
  }, SLOW)

  /* THE ITEM GOES, AND ITS WINDOW WITH IT (review of PR 1130, S4): what the server said of it goes on with the window. */
  it('says of an item somebody else decided that it was decided, in the window that comes next and in the bubble of the screen after the last', async () => {
    const DECIDED = 'O stavci je već odlučeno.'
    const HELD = 'Stavku trenutno drži drugi moderator.'
    const bubble = (dialog: HTMLElement) => must(dialog.querySelector('.toast'), 'the region of the bubble')
    const queue = [LOGO, PROPOSAL, EDIT]
    const reasons = [DECIDED, HELD, DECIDED]
    /* The proposal and the change are decided meanwhile, and the logo is not. */
    const server = serving(queue, (path) => {
      const reason = must(reasons.shift(), 'an answer')

      if (reason === DECIDED) {
        queue.splice(queue.findIndex((one) => path.includes(`/${one.id}/`)), 1)
      }

      return refused(reason, 409)
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(within(rowOf('Fruškogorski vukovi')).getByRole('button', { name: 'Fruškogorski vukovi' }))
    const proposal = await screen.findByRole('dialog', { name: 'Predlog tima: Fruškogorski vukovi' })
    expect(bubble(proposal)).toBeEmptyDOMElement()
    await user.click(within(proposal).getByRole('button', { name: /^Odobri/ }))

    const edit = await screen.findByRole('dialog', { name: 'Izmena tima: Vardarski krug' })
    await waitFor(() => expect(bubble(edit).textContent).toBe('O predlogu "Fruškogorski vukovi" je već odlučeno.'))
    expect(bubble(edit).closest('[aria-hidden="true"]')).toBeNull()
    /* On its own card there is nothing of the kind: it is the item before that was decided. */
    expect(within(edit).queryByRole('alert')).toBeNull()

    /* The next press puts it away, whatever becomes of that press. */
    await user.click(within(edit).getByRole('button', { name: /^Odobri/ }))
    expect(await within(edit).findByRole('alert')).toHaveTextContent(HELD)
    expect(bubble(edit)).toBeEmptyDOMElement()

    await user.click(within(edit).getByRole('button', { name: /^Odobri/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(theBubble()).toHaveTextContent(DECIDED)

    server.stop()
  }, SLOW)

  /* THE SENTENCE NAMES THE PROPOSAL IT IS ABOUT, because it stands over the next one (owner, 28.12.2026). */
  it.each([
    ['sr', (name: string) => `O predlogu "${name}" je već odlučeno.`],
    ['en', (name: string) => `The proposal "${name}" has already been decided.`],
  ])('names the proposal somebody else decided, over the next one and in the bubble of the screen after the last (%s)', async (locale, decided) => {
    const NEXT = { ...PROPOSAL, id: '21', date: '2026-12-18', subject: 'Dunavski galebovi', who: 'Petar Petrović', memberNumber: '000059' }
    const queue = [PROPOSAL, NEXT]
    const server = serving(queue, () => {
      queue.shift()

      return refused('O stavci je već odlučeno.', 409)
    })

    onTestFinished(server.stop)

    const user = setupUser()
    renderAt(ADDRESS.replace('/sr/', `/${locale}/`), 'superadmin', null, undefined, '2026-12-20')
    await user.click(await screen.findByRole('button', { name: 'Fruškogorski vukovi' }))
    await user.click(within(await screen.findByRole('dialog', { name: /Fruškogorski vukovi$/ })).getByRole('button', { name: /^(Odobri|Approve)/ }))

    const next = await screen.findByRole('dialog', { name: /Dunavski galebovi$/ })
    await waitFor(() => expect(must(next.querySelector('.toast'), 'the bubble').textContent).toBe(decided('Fruškogorski vukovi')))

    await user.click(within(next).getByRole('button', { name: /^(Odobri|Approve)/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(theBubble().textContent).toBe(decided('Dunavski galebovi'))
  }, SLOW)

  /* AN EDIT AND A LOGO ARE NOT NAMED, unlike a proposal (owner, 28.12.2026), in either place the sentence stands. */
  it.each([
    ['a change', EDIT],
    ['a logo', LOGO],
  ])('keeps the unnamed sentence for %s somebody else decided', async (_kind, item) => {
    const DECIDED = 'O stavci je već odlučeno.'
    const LAST = { ...item, id: '40', date: '2026-12-19' }
    const queue = [{ ...item }, LAST]
    const server = serving(queue, () => {
      queue.shift()

      return refused(DECIDED, 409)
    })

    onTestFinished(server.stop)

    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    const list = await table()
    await user.click(must(within(list).getAllByRole('button', { name: /^Odobri (izmenu|logo)/ })[0], 'the first of the two'))
    const first = await screen.findByRole('dialog')
    await user.click(within(first).getByRole('button', { name: /^Odobri/ }))

    await waitFor(() => expect(screen.getByRole('dialog').querySelector('.toast')?.textContent).not.toBe(''))
    expect(screen.getByRole('dialog').querySelector('.toast')?.textContent).toBe(DECIDED)
    /* Once: in the bubble of the window that came next, and not in that of the screen as well. */
    expect(theBubble()).toBeEmptyDOMElement()

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Odobri/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(theBubble().textContent).toBe(DECIDED)
  }, SLOW)

  it('says nothing in the bubble after an answer on the last item was taken', async () => {
    const queue = [PROPOSAL]
    const server = serving(queue, () => {
      queue.shift()

      return did()
    })

    onTestFinished(server.stop)

    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()
    await user.click(within(rowOf('Fruškogorski vukovi')).getByRole('button', { name: 'Fruškogorski vukovi' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^Odobri/ }))

    expect(await screen.findByText('Nema više zahteva.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(theBubble()).toBeEmptyDOMElement()
  }, SLOW)

  /* WHAT WAS SAID IS ABOUT THE LAST ANSWER, so it goes when the next one is begun, of whatever kind, and not before (review of
     PR 1131, S1): within its four seconds it would read as the outcome of the next, and stand over the bubble of the window. */
  it.each([
    ['a proposal', PROPOSAL, 'Fruškogorski vukovi', /^Odobri predlog/],
    ['a change', { ...EDIT, id: '11' }, 'Vardarski krug', /^Odobri izmenu/],
    ['a logo', LOGO, 'Nišavski maraton klub', /^Odobri logo/],
  ])('takes what was said away when %s is opened next, and not before', async (_kind, item, name, open) => {
    const DECIDED = 'O stavci je već odlučeno.'
    const queue: (typeof PROPOSAL)[] = [EDIT]
    const answers = [refused(DECIDED, 409), did()]
    const server = serving(queue, () => {
      queue.shift()

      return must(answers.shift(), 'an answer')
    })

    onTestFinished(server.stop)

    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()
    await user.click(within(rowOf('Vardarski krug')).getByRole('button', { name: /^Odobri izmenu/ }))
    queue.push(item)
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^Odobri/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(theBubble().textContent).toBe(DECIDED)

    /* Another view is no answer, and leaves it where it is. */
    await user.click(screen.getByRole('button', { name: /^Svi timovi/ }))
    expect(theBubble().textContent).toBe(DECIDED)

    await user.click(within(rowOf(name)).getByRole('button', { name: open }))
    const next = await screen.findByRole('dialog')
    expect(theBubble()).toBeEmptyDOMElement()

    await user.click(within(next).getByRole('button', { name: /^Odobri/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(theBubble()).toBeEmptyDOMElement()
  }, SLOW)

  it('takes what was said away when the group review is opened', async () => {
    const DECIDED = 'O stavci je već odlučeno.'
    const queue: (typeof PROPOSAL)[] = [EDIT]
    const server = serving(queue, () => {
      queue.splice(0, 1, { ...PROPOSAL })

      return refused(DECIDED, 409)
    })

    onTestFinished(server.stop)

    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()
    await user.click(within(rowOf('Vardarski krug')).getByRole('button', { name: /^Odobri izmenu/ }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^Odobri/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(theBubble().textContent).toBe(DECIDED)

    await user.click(await screen.findByRole('button', { name: /^Odobri sve/ }))
    await screen.findByRole('dialog')
    expect(theBubble()).toBeEmptyDOMElement()
  }, SLOW)

  /* THE BUBBLE OF „TAKMIČARI” (owner, 28.12.2026): its four seconds, after which nothing is left on the screen, and the same
     words said of the next team are said anew (a new element in the region, which is what a screen reader announces). */
  it('says each deletion anew in the bubble, which goes by itself, and nothing of it stands in the page', async () => {
    let served = teams()
    clearResourceCache()
    const server = serverThat((path, init) => {
      if ((init?.method ?? 'GET') !== 'GET') {
        served = served.filter((one) => path !== `/api/teams/${String(one.id)}`)

        return did()
      }

      return path === '/api/teams' ? json(served) : path === '/api/competitors' ? json(competitorsServed) : path === '/api/verification' ? json([]) : null
    })

    onTestFinished(server.stop)

    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()
    expect(theBubble()).toBeEmptyDOMElement()
    expect(theBubble()).toHaveAttribute('role', 'status')

    const remove = async (name: string) => {
      await user.click(within(rowOf(name)).getByRole('button', { name: `Obriši tim ${name}` }))
      await user.click(within(await screen.findByRole('dialog', { name: 'Obriši tim?' })).getByRole('button', { name: 'Obriši' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    }

    await remove('Nišavski maraton klub')
    const first = theBubble().firstElementChild
    expect(first).toHaveTextContent('Tim je obrisan.')
    expect(screen.getAllByText('Tim je obrisan.')).toHaveLength(1)

    await remove('Vardarski krug')
    expect(theBubble().firstElementChild).not.toBe(first)
    expect(screen.getAllByText('Tim je obrisan.')).toHaveLength(1)

    await waitFor(() => expect(theBubble()).toBeEmptyDOMElement())
    expect(screen.queryByText('Tim je obrisan.')).toBeNull()
  }, SLOW)

  /* THE BUBBLE STANDS OUTSIDE OF THE LISTS, which are read again after a deletion: what became of the press is said also where
     the list could not be read then. */
  it('says a team was deleted though the list cannot be read after it', async () => {
    let gone = false
    clearResourceCache()
    const server = serverThat((path, init) => {
      if ((init?.method ?? 'GET') !== 'GET') {
        gone = true

        return did()
      }

      return path === '/api/teams'
        ? gone
          ? new Response(null, { status: 500 })
          : json(teams())
        : path === '/api/competitors'
          ? json(competitorsServed)
          : path === '/api/verification'
            ? json([])
            : null
    })

    onTestFinished(server.stop)

    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()
    await user.click(within(rowOf('Nišavski maraton klub')).getByRole('button', { name: 'Obriši tim Nišavski maraton klub' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Obriši tim?' })).getByRole('button', { name: 'Obriši' }))

    await screen.findByRole('button', { name: 'Pokušaj ponovo' })
    expect(theBubble()).toHaveTextContent('Tim je obrisan.')
  }, SLOW)

  /* THE TWO BUBBLES STAND AT ONE PLACE. That a team is gone is new when it comes late over a window that stands, so an answer
     taken there leaves it; what the next window says takes its place. */
  it.each([
    ['stays where the answer given meanwhile was taken', 'taken'],
    ['gives its place to what the next window says', 'decided'],
  ])('a team said to be gone over a window of moderation %s', async (_what, answered) => {
    const NEXT = { ...PROPOSAL, id: '21', date: '2026-12-18', subject: 'Dunavski galebovi' }
    const queue = [PROPOSAL, NEXT]
    let served = teams().toReversed()
    let competitors = competitorsServed.filter((one) => one.teamId !== 1 || one.memberNumber === '000001')
    const waits: (() => void)[] = []
    let slow = false
    const held = (body: unknown): Response | Promise<Response> =>
      slow ? new Promise((done) => waits.push(() => done(json(body)))) : json(body)
    clearResourceCache()
    const server = serverThat((path, init) => {
      if ((init?.method ?? 'GET') !== 'GET') {
        if (path.startsWith('/api/verification')) {
          queue.shift()

          return answered === 'taken' ? did() : refused('O stavci je već odlučeno.', 409)
        }

        served = served.filter((one) => one.id !== 1)
        competitors = competitors.filter((one) => one.memberNumber !== '000001')
        slow = true

        return did()
      }

      return path === '/api/teams'
        ? held(served)
        : path === '/api/competitors'
          ? held(competitors)
          : path === '/api/verification'
            ? json(queue)
            : null
    })

    onTestFinished(server.stop)

    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()
    await user.click(screen.getByRole('button', { name: /^Svi timovi/ }))
    await user.click(within(rowOf('Dunavski trkači')).getByRole('button', { name: '1 član' }))
    const window = await screen.findByRole('dialog', { name: 'Članovi tima Dunavski trkači (1)' })
    await user.click(within(window).getByRole('button', { name: /Vladan Đurišić/ }))
    await user.click(within(await screen.findByRole('dialog', { name: /Izbaci/ })).getByRole('button', { name: 'Da' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Izbaci/ })).toBeNull())
    await user.keyboard('{Escape}')
    await user.click(within(rowOf('Fruškogorski vukovi')).getByRole('button', { name: 'Fruškogorski vukovi' }))
    const proposal = await screen.findByRole('dialog', { name: 'Predlog tima: Fruškogorski vukovi' })
    slow = false
    waits.forEach((answer) => answer())
    await waitFor(() => expect(theBubble()).toHaveTextContent('Tim je obrisan.'))

    await user.click(within(proposal).getByRole('button', { name: /^Odobri/ }))
    const next = await screen.findByRole('dialog', { name: 'Predlog tima: Dunavski galebovi' })
    const ofTheWindow = must(next.querySelector('.toast'), 'the bubble of the window')

    if (answered === 'taken') {
      expect(theBubble()).toHaveTextContent('Tim je obrisan.')
      expect(ofTheWindow).toBeEmptyDOMElement()
    } else {
      await waitFor(() => expect(ofTheWindow).toHaveTextContent('O predlogu "Fruškogorski vukovi" je već odlučeno.'))
      expect(theBubble()).toBeEmptyDOMElement()
    }
  }, SLOW)

  it('names the team, not its member, on the box that sends a proposal back', async () => {
    serving([PROPOSAL])
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()
    await user.click(within(rowOf('Fruškogorski vukovi')).getByRole('button', { name: 'Fruškogorski vukovi' }))
    const proposal = await screen.findByRole('dialog', { name: 'Predlog tima: Fruškogorski vukovi' })
    await user.click(within(proposal).getByRole('button', { name: /^Odbij/ }))

    expect(within(proposal).getByRole('group', { name: 'Odbijanje: Fruškogorski vukovi' })).toBeInTheDocument()
  }, SLOW)

  it('does not say that a proposal was decided where the server said something else of it and it left', async () => {
    const HELD = 'Stavku trenutno drži drugi moderator.'
    const queue = [PROPOSAL, EDIT]
    const server = serving(queue, () => {
      queue.shift()

      return refused(HELD, 409)
    })

    onTestFinished(server.stop)

    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await user.click(await screen.findByRole('button', { name: 'Fruškogorski vukovi' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Predlog tima: Fruškogorski vukovi' })).getByRole('button', { name: /^Odobri/ }))

    const next = await screen.findByRole('dialog', { name: 'Izmena tima: Vardarski krug' })
    await waitFor(() => expect(must(next.querySelector('.toast'), 'the bubble').textContent).toBe(HELD))
  }, SLOW)

  it('names the team and not the member who asked, where the refusal on its card is out of sight', async () => {
    const HELD = 'Stavku trenutno drži drugi moderator.'
    const rects = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return new DOMRect(0, this.textContent === HELD ? 5000 : 100, 300, 20)
    })
    const server = serving([PROPOSAL], () => refused(HELD, 409))

    onTestFinished(() => {
      rects.mockRestore()
      server.stop()
    })

    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()
    await user.click(within(rowOf('Fruškogorski vukovi')).getByRole('button', { name: 'Fruškogorski vukovi' }))
    const proposal = await screen.findByRole('dialog', { name: 'Predlog tima: Fruškogorski vukovi' })
    await user.click(within(proposal).getByRole('button', { name: /^Odobri/ }))

    await waitFor(() =>
      expect(must(proposal.querySelector('.toast'), 'the region of the bubble')).toHaveTextContent(
        'Odgovor za "Fruškogorski vukovi" nije prihvaćen. Otvori karticu.',
      ),
    )
  }, SLOW)

  it('says nothing of an item that was refused and then taken, nor in a window opened by hand after one that said it', async () => {
    const DECIDED = 'O stavci je već odlučeno.'
    const queue = [LOGO, PROPOSAL, EDIT]
    const answers = [refused('Stavku trenutno drži drugi moderator.', 409), did(), refused(DECIDED, 409)]
    const server = serving(queue, (path) => {
      const answer = must(answers.shift(), 'an answer')

      if (answers.length < 2) {
        queue.splice(queue.findIndex((one) => path.includes(`/${one.id}/`)), 1)
      }

      return answer
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(within(rowOf('Fruškogorski vukovi')).getByRole('button', { name: 'Fruškogorski vukovi' }))
    const proposal = await screen.findByRole('dialog', { name: 'Predlog tima: Fruškogorski vukovi' })
    await user.click(within(proposal).getByRole('button', { name: /^Odobri/ }))
    await within(proposal).findByRole('alert')
    await user.click(within(proposal).getByRole('button', { name: /^Odobri/ }))

    const edit = await screen.findByRole('dialog', { name: 'Izmena tima: Vardarski krug' })
    await user.click(within(edit).getByRole('button', { name: 'Zatvori' }))
    await user.click(within(rowOf('Vardarski krug')).getByRole('button', { name: /^Odobri izmenu/ }))
    const again = await screen.findByRole('dialog', { name: 'Izmena tima: Vardarski krug' })

    for (const one of [edit, again]) {
      expect(must(one.querySelector('.toast'), 'the region of the bubble')).toBeEmptyDOMElement()
    }

    await user.click(within(again).getByRole('button', { name: /^Odobri/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(theBubble()).toHaveTextContent(DECIDED)

    await user.click(within(rowOf('Nišavski maraton klub')).getByRole('button', { name: 'Odobri logo' }))
    const logo = await screen.findByRole('dialog', { name: 'Logo tima: Nišavski maraton klub' })
    expect(must(logo.querySelector('.toast'), 'the region of the bubble')).toBeEmptyDOMElement()

    server.stop()
  }, SLOW)

  /* FROM 1 JANUARY TO 31 MARCH THE ADMINISTRATION MAKES A TEAM OF THE SEASON BEING RUN (owner, 22.12.2026,
     PDL P13), so on 10 February 2027 the refusal of the founder's fee names 2027, not 2028. */
  it('names the season being run when the route refuses the founder\'s fee on 10 February', async () => {
    const server = serving([], (path, init) =>
      path === '/api/teams/direct' && init?.method === 'POST' ? refused('theSeasonIsNotPaid', 409) : null,
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2027-02-10')
    await table()

    await user.click(screen.getByRole('button', { name: 'Novi tim' }))
    const window = await screen.findByRole('dialog', { name: 'Novi tim' })
    await user.type(within(window).getByLabelText(/^Naziv tima/), 'Zemunski trkači')
    await user.type(within(window).getByLabelText(/^Mesto/), 'Zemun')
    await user.selectOptions(within(window).getByLabelText(/^Država/), 'RS')
    await user.selectOptions(within(window).getByLabelText(/^Organizator tima/), '000002')
    await user.click(within(window).getByRole('button', { name: 'Sačuvaj' }))

    expect(await within(window).findByText('Osnivač nije platio članarinu za sezonu 2027.')).toBeVisible()

    server.stop()
  }, SLOW)

  it('saves the data of a team through the route of the old screen, and sends the organizer only when it moved', async () => {
    const sent: unknown[] = []
    /* The seat of Dunavski trkači names nobody, and its founder leads it by the rule. */
    const served = teams().map((one) =>
      one.id === 1
        ? { ...one, organizerMemberNumber: '', leading: { memberNumber: '000001', ground: 'founder' as const, nextMemberNumber: '000007', nextGround: 'longest' as const } }
        : one,
    )
    const server = serving(
      [],
      (path, init) => {
        if (init?.method === 'PUT' || init?.method === 'POST') {
          sent.push([path, init.method, JSON.parse(String(init.body))])

          return path === '/api/teams/direct' ? json({ id: 9, slug: 'zemunski-trkaci' }) : did()
        }

        return null
      },
      served,
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(screen.getByRole('button', { name: 'Dunavski trkači' }))
    let window = await screen.findByRole('dialog', { name: 'Podaci tima: Dunavski trkači' })
    expect(within(window).getByLabelText(/^Organizator tima/)).toHaveValue('000001')
    await user.click(within(window).getByRole('button', { name: 'Sačuvaj' }))
    await user.click(await within(window).findByRole('button', { name: 'Nazad na spisak' }))

    await user.click(screen.getByRole('button', { name: 'Nišavski maraton klub' }))
    window = await screen.findByRole('dialog', { name: 'Podaci tima: Nišavski maraton klub' })
    await user.selectOptions(within(window).getByLabelText(/^Organizator tima/), '000011')
    await user.click(within(window).getByRole('button', { name: 'Sačuvaj' }))
    await user.click(await within(window).findByRole('button', { name: 'Nazad na spisak' }))

    await user.click(screen.getByRole('button', { name: 'Novi tim' }))
    window = await screen.findByRole('dialog', { name: 'Novi tim' })
    await user.type(within(window).getByLabelText(/^Naziv tima/), 'Zemunski trkači')
    await user.type(within(window).getByLabelText(/^Mesto/), 'Zemun')
    await user.selectOptions(within(window).getByLabelText(/^Država/), 'RS')
    await user.selectOptions(within(window).getByLabelText(/^Organizator tima/), '000002')
    await user.click(within(window).getByRole('button', { name: 'Sačuvaj' }))
    await user.click(await within(window).findByRole('button', { name: 'Nazad na spisak' }))

    expect(sent.map((one) => (Array.isArray(one) ? [one[0], one[1], Reflect.get(Object(one[2]), 'organizerMemberNumber')] : one))).toEqual([
      ['/api/teams/1', 'PUT', ''],
      ['/api/teams/2', 'PUT', '000011'],
      ['/api/teams/direct', 'POST', '000002'],
    ])
    expect(screen.queryByRole('dialog')).toBeNull()

    server.stop()
  }, SLOW)

  it('says the refusal of a save in the window, deletes from the window, and opens the logo of a team', async () => {
    const server = serving([], (_path, init) => (init?.method === 'PUT' ? refused('theNameMakesNoAddress', 409) : null))
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(screen.getByRole('button', { name: 'Vardarski krug' }))
    const window = await screen.findByRole('dialog', { name: 'Podaci tima: Vardarski krug' })
    await user.click(within(window).getByRole('button', { name: 'Sačuvaj' }))
    expect(await within(window).findByRole('alert')).toBeInTheDocument()

    await user.click(within(window).getByRole('button', { name: 'Obriši tim' }))
    expect(await screen.findByRole('dialog', { name: 'Obriši tim?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Odustani' }))

    await user.click(within(rowOf('Dunavski trkači')).getByRole('button', { name: 'Logo' }))
    const logo = await screen.findByRole('dialog', { name: 'Logo tima: Dunavski trkači' })
    await user.click(within(logo).getByRole('button', { name: 'Zatvori' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    server.stop()
  }, SLOW)

  /**
   * THE QUESTION BEFORE THE NEXT ONE NAMES WHO LEADS NOW, NOT WHO LED WHEN THE WINDOW OPENED (review of PR 938, V1, the
   * reviewer's case made a case): taken out one after the other in one window, in both orders, the list and the
   * server's answer move, and the next question reads them (owner, R2: „Isti obračun važi u tabeli, prozorima …”).
   */
  it.each([
    {
      first: /Vukašin Todorović/,
      gone: '000011',
      after: { memberNumber: '000005', ground: 'chosen' as const, nextMemberNumber: '000017', nextGround: 'longest' as const },
      next: /Bogoljub Nikolajević/,
      said: 'Bogoljub Nikolajević vodi ovaj tim. Posle izbacivanja tim vodi Andrija Pavlović · 000017, najduže u timu.',
    },
    {
      first: /Bogoljub Nikolajević/,
      gone: '000005',
      after: { memberNumber: '000011', ground: 'longest' as const, nextMemberNumber: '000017', nextGround: 'longest' as const },
      next: /Vukašin Todorović/,
      said: 'Vukašin Todorović vodi ovaj tim. Posle izbacivanja tim vodi Andrija Pavlović · 000017, najduže u timu.',
    },
  ])('names who leads after the next one as the list holds it after $gone was taken out', async ({ first, gone, after, next, said }) => {
    let competitors: unknown[] = structuredClone(competitorsServed)
    let served = teams()
    clearResourceCache()
    const server = serverThat((path, init) => {
      if ((init?.method ?? 'GET') !== 'GET') {
        if (path.endsWith(`/members/${gone}`)) {
          competitors = competitorsServed.filter((one) => one.memberNumber !== gone)
          served = served.map((one) => (one.id === 2 ? { ...one, leading: after } : one))
        }

        return did()
      }

      return path === '/api/teams'
        ? json(served)
        : path === '/api/competitors'
          ? json(competitors)
          : path === '/api/verification'
            ? json([])
            : null
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin', null, undefined, '2026-12-20')
    await table()

    await user.click(within(rowOf('Nišavski maraton klub')).getByRole('button', { name: '5 članova' }))
    await screen.findByRole('dialog', { name: 'Članovi tima Nišavski maraton klub (5)' })
    await user.click(within(screen.getByRole('dialog', { name: 'Članovi tima Nišavski maraton klub (5)' })).getByRole('button', { name: first }))
    await user.click(within(await screen.findByRole('dialog', { name: /Izbaci/ })).getByRole('button', { name: 'Da' }))

    const window = await screen.findByRole('dialog', { name: 'Članovi tima Nišavski maraton klub (4)' })
    await user.click(within(window).getByRole('button', { name: next }))

    expect(within(await screen.findByRole('dialog', { name: /Izbaci/ })).getByText(said)).toBeInTheDocument()

    server.stop()
  }, SLOW)
})
