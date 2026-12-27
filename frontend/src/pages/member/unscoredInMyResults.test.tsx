import { act, screen, waitFor, within } from '@testing-library/react'
import sr from '../../i18n/sr.json'
import { sayNo, sayYes } from '../../test/deleteSheet'
import { setupUser } from '../../test/user'
import { at, must } from '../../test/at'
import { renderAt } from '../../test/render'
import { SLOW } from '../../test/slow'
import { serverThat } from '../../test/serverAnswers'
import { loadResource } from '../../data/client'
import { resultsOf } from '../../data/derive'
import type { Result } from '../../data/types'

/* „MOJI REZULTATI" BESIDE THE RACES THE LEAGUE DOES NOT SCORE (PDL, 14.11.2026, „Ostale discipline kao
   lična evidencija"; step 4 of the plan of the increment).

   THE AXES: the result (scored or unscored, of the one member and the one year, 000002 in 2026 and
   2020) and the member (one who has unscored races and one who has none, 000007). The two lists are
   asked for apart (`data/unscoredResults.ts`), so a table that drew one list twice, or the wrong
   one, cannot give the same rows. */

const MEMBER = '000002'
const WITH_NONE = '000007'

const PAGE = '/sr/moji-rezultati'

async function bothLists(): Promise<{ scored: Result[]; unscored: Result[] }> {
  return {
    scored: resultsOf(await loadResource<Result[]>('results'), MEMBER),
    unscored: resultsOf(await loadResource<Result[]>('unscored-results'), MEMBER),
  }
}

describe('the races the league does not score, in „Moji rezultati"', () => {
  it('are a section of their own, with every one of them and „–" for the points', async () => {
    renderAt(PAGE, 'competitor', MEMBER)

    const table = await screen.findByRole('table', { name: 'Nebodovane trke' }, { timeout: SLOW / 2 })
    const { unscored } = await bothLists()
    const rows = within(table).getAllByRole('row').slice(1)

    expect(unscored.length).toBeGreaterThan(1)
    expect(rows.map((row) => at(within(row).getAllByRole('cell'), 1).textContent)).toEqual(
      unscored.map((result) => result.raceName),
    )
    expect(
      rows.map((row) => at(within(row).getAllByRole('cell'), 4).textContent),
    ).toEqual(unscored.map(() => '–Bez bodova'))
    expect(screen.getByRole('heading', { name: `Nebodovane trke ${String(unscored.length)}` })).toBeVisible()
  }, SLOW)

  /* „IZMENI" AND „OBRIŠI" ON EVERY ONE OF THEM, through the routes of a counted result (the plan's step 3,
     „Unos rezultata na svim vratima: … ispravka"): the pencil opens the same form at the result's own
     address, and the x asks first, as on a counted result. */
  it('offer to change and to take back every one of them, as a counted result does', async () => {
    renderAt(PAGE, 'competitor', MEMBER)

    const table = await screen.findByRole('table', { name: 'Nebodovane trke' }, { timeout: SLOW / 2 })
    const { unscored } = await bothLists()

    expect(within(table).getAllByRole('link', { name: /^Izmeni/ }).map((one) => one.getAttribute('href'))).toEqual(
      unscored.map((result) => `/sr/rezultat/novi?ispravka=${String(result.id)}`),
    )
    expect(within(table).getAllByRole('button', { name: /^Obriši/ })).toHaveLength(unscored.length)
  }, SLOW)

  it('are not among the counted ones, whose table keeps its own rows and its own controls', async () => {
    renderAt(PAGE, 'competitor', MEMBER)

    const counted = await screen.findByRole('table', { name: 'Uračunato' }, { timeout: SLOW / 2 })
    const { scored, unscored } = await bothLists()
    const rows = within(counted).getAllByRole('row').slice(1)
    const named = new Set(unscored.map((result) => result.raceName))

    expect(rows).toHaveLength(scored.length)
    expect(rows.filter((row) => named.has(must(at(within(row).getAllByRole('cell'), 1).textContent, 'race')))).toEqual([])
    expect(within(at(rows, 0)).getAllByRole('link').length).toBeGreaterThan(0)
  }, SLOW)

  /* A RUN SENT AS ONE OF AN UNSCORED RACE is listed with no points and no word about them (PDL, 14.11.2026, „bez
     prikaza bodova"), and a run of a scored race beside it keeps both. */
  it('list a run sent as an unscored one with no points, beside a scored one that keeps them', async () => {
    const sent = (id: number, raceName: string, eventKind: string) => ({
      id,
      state: 'waiting',
      raceId: null,
      raceName,
      raceDate: '2026-07-12',
      raceKind: 'free',
      city: 'Beograd',
      country: 'RS',
      distanceKm: 3,
      ascentM: 0,
      descentM: 0,
      seconds: 3600,
      link: 'https://primer.rs/rezultati',
      comment: '',
      reason: null,
      amendsResultId: null,
      eventId: null,
      eventName: raceName,
      eventKind,
      hasPicture: false,
    })
    const stop = serverThat((path) =>
      path === '/api/me/result-submissions'
        ? new Response(JSON.stringify([sent(81, 'Plivanje oko Ade', 'unscored'), sent(82, 'Kros oko Ade', 'race')]), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        : null,
    ).stop

    try {
      renderAt(PAGE, 'competitor', MEMBER)

      const swim = must(
        (await screen.findByText('Plivanje oko Ade', undefined, { timeout: SLOW / 2 })).closest('li'),
        'the run sent as an unscored one',
      )
      const run = must(screen.getByText('Kros oko Ade').closest('li'), 'the run sent as a scored one')

      expect(swim.textContent).not.toMatch(/poen|bod/i)
      expect(run.textContent).toMatch(/poen/i)
    } finally {
      stop()
    }
  }, SLOW)

  /* TAKEN BACK BY ITS OWN X, through the route of a counted result (`DELETE /api/results/{id}`), and gone from its
     own list at once (`UNSCORED_RESULTS`, the overlay of `useUnscoredResults`), not from the scored one. */
  it('take one back with its x, through the route of a counted result, and lose its row at once', async () => {
    const server = serverThat((_path, init) =>
      (init?.method ?? 'GET') === 'DELETE' ? new Response(null, { status: 204 }) : null,
    )

    try {
      const user = setupUser()

      renderAt(PAGE, 'competitor', MEMBER)

      const table = await screen.findByRole('table', { name: 'Nebodovane trke' }, { timeout: SLOW / 2 })
      const { unscored } = await bothLists()
      const first = at(unscored, 0)

      /* Kept first, which sends nothing and leaves the row, then taken back. */
      await user.click(within(table).getByRole('button', { name: `Obriši: ${first.raceName}` }))
      await sayNo(user, 'Obriši rezultat?')
      expect(within(table).getByText(first.raceName)).toBeVisible()
      expect(server.asked.filter((one) => one.init?.method === 'DELETE')).toEqual([])

      await user.click(within(table).getByRole('button', { name: `Obriši: ${first.raceName}` }))
      await sayYes(user, 'Obriši rezultat?')

      await waitFor(() => {
        expect(within(table).queryByText(first.raceName)).toBeNull()
      })
      expect(server.asked.filter((one) => one.init?.method === 'DELETE').map((one) => one.path)).toEqual([
        `/api/results/${String(first.id)}`,
      ])
    } finally {
      server.stop()
    }
  }, SLOW)

  /* CORRECTED BY ITS PENCIL, on the form of a correction that lets the climb be left out (PDL, 14.11.2026). */
  it('open the correction of one with the climb left to be left out', async () => {
    const { unscored } = await bothLists()

    renderAt(`/sr/rezultat/novi?ispravka=${String(at(unscored, 0).id)}`, 'competitor', MEMBER)

    expect(await screen.findByLabelText(/^Uspon/, undefined, { timeout: SLOW / 2 })).not.toBeRequired()
  }, SLOW)

  it('leave no heading behind for a member who has none', async () => {
    renderAt(PAGE, 'competitor', WITH_NONE)

    await screen.findByRole('table', { name: 'Uračunato' }, { timeout: SLOW / 2 })
    expect(screen.queryByRole('heading', { name: /Nebodovane trke/ })).not.toBeInTheDocument()
  }, SLOW)

  it('say so, with the one button that asks again, when the list of them cannot be read', async () => {
    const stop = serverThat((path) =>
      path === '/api/unscored-results' ? new Response('no', { status: 500 }) : null,
    ).stop

    try {
      renderAt(PAGE, 'competitor', MEMBER)

      /* Not drawn as though it were the whole of what there is: the screen is one read of three lists. */
      expect(await screen.findByRole('button', { name: /pokušaj ponovo/i }, { timeout: SLOW / 2 })).toBeVisible()
      expect(screen.queryByRole('table', { name: 'Uračunato' })).not.toBeInTheDocument()
    } finally {
      stop()
    }
  }, SLOW)
})

/* WHAT HE MAY DO THERE IS THE SERVER'S TO GIVE, to a member whose fee stands and to nobody else (`ResultWriteApi`,
   `activeMember`), and nobody else is drawn the screen: a member whose fee has lapsed is sent to the page he renews on
   (PDL, 26.12.2026). So everything is offered to whoever reads it. */
describe('what „Moji rezultati” offers a member whose fee stands', () => {
  const run = {
    id: 91,
    state: 'rejected',
    raceId: null,
    raceName: 'Kros oko Ade',
    raceDate: '2026-07-12',
    raceKind: 'free',
    city: 'Beograd',
    country: 'RS',
    distanceKm: 3,
    ascentM: 0,
    descentM: 0,
    seconds: 3600,
    link: 'https://primer.rs/rezultati',
    comment: '',
    reason: 'Nema dokaza.',
    amendsResultId: null,
    eventId: null,
    eventName: 'Kros oko Ade',
    eventKind: 'race',
  }

  it('offers him to add, to send again, to change and to delete', async () => {
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    const server = serverThat((path) =>
      path === '/api/me'
        ? json({ role: 'competitor', account: 1, member: { memberNumber: MEMBER, active: true }, seasonsOpenForAReport: [2026] })
        : path === '/api/me/result-submissions'
          ? json([run])
          : null,
    )

    try {
      renderAt(PAGE, 'competitor', MEMBER)

      const counted = await screen.findByRole('table', { name: 'Uračunato' }, { timeout: SLOW / 2 })
      const unscored = screen.getByRole('table', { name: 'Nebodovane trke' })
      const lists = await bothLists()

      await waitFor(() => expect(server.asked.map((one) => one.path)).toContain('/api/me'))
      await act(async () => {
        await new Promise((later) => {
          setTimeout(later, 50)
        })
      })

      const rows = (table: HTMLElement) => within(table).getAllByRole('row').length - 1

      expect([rows(counted), rows(unscored)]).toEqual([lists.scored.length, lists.unscored.length])
      expect(screen.getByText('Nema dokaza.')).toBeVisible()
      expect([
        screen.queryByRole('link', { name: 'Unesi rezultat' }) !== null,
        screen.queryByRole('link', { name: /^Ispravi i pošalji ponovo/ }) !== null,
        screen.queryAllByRole('link', { name: /^Izmeni/ }).length > 0,
        screen.queryAllByRole('button', { name: /^Obriši/ }).length > 0,
        within(counted).queryByRole('columnheader', { name: sr.myResults.own }) !== null,
        within(unscored).queryByRole('columnheader', { name: sr.myResults.own }) !== null,
      ]).toEqual(Array.from({ length: 6 }, () => true))
      /* And every row keeps as many cells as its table has headings. */
      for (const table of [counted, unscored]) {
        const [head, ...body] = within(table).getAllByRole('row')
        const headings = within(must(head, 'headings')).getAllByRole('columnheader').length

        expect(body.map((row) => within(row).getAllByRole('cell').length)).toEqual(body.map(() => headings))
      }
    } finally {
      server.stop()
    }
  }, SLOW)
})
