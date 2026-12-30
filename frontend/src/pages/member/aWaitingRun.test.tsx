import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Result, SentRun } from '../../data/types'
import { must } from '../../test/at'
import { sayNo, sayYes, theSheet } from '../../test/deleteSheet'
import { renderAt } from '../../test/render'
import { serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { myOwnRecordFromMe, whoIAm } from '../../test/theAnswer'
import { setupUser } from '../../test/user'
import { proofBox } from '../../test/proof'

/**
 * A RUN THAT STILL WAITS, CHANGED OR TAKEN BACK BY ITS MEMBER (owner, 27.12.2026: „Zasto to ne bi odmah radio?").
 *
 * <p>Every list here holds two runs that wait and one sent back, and the one a case acts on is never the first, so a
 * control or a form that took another row's number is a different answer. The server answers what it was told: a run
 * taken back is gone from the next read, and one that was changed is not.
 */

const ME = '000007'
const MINE = '/sr/moji-rezultati'
const NEW = '/sr/rezultat/novi'
const TODAY = '2027-08-23'
const SOON = { timeout: SLOW / 2 }
const ASKS = 'Obriši prijavu rezultata?'
const DECIDED = 'Liga je u međuvremenu odlučila o ovoj prijavi, pa više ne može da se izmeni ni da se obriše.'

const results: Result[] = JSON.parse(readFileSync(join(process.cwd(), 'src/test/mock/results.json'), 'utf-8'))
const counted = must(
  results.find((one) => one.memberNumber === ME),
  'a counted result of the member',
)

function aRun(id: number, over: Partial<SentRun> = {}): SentRun {
  return {
    id,
    state: 'waiting',
    raceId: null,
    raceName: `Trka ${String(id)}`,
    raceDate: '2027-05-10',
    raceKind: 'length',
    city: 'Niš',
    country: 'RS',
    distanceKm: 21.1,
    ascentM: 540,
    descentM: 530,
    seconds: 6730,
    link: 'https://primer.rs/rezultati',
    comment: 'Moj komentar.',
    reason: null,
    amendsResultId: null,
    eventId: null,
    eventName: `Događaj ${String(id)}`,
    eventKind: 'race',
    hasPicture: false,
    ...over,
  }
}

const FIRST = aRun(90)
const DESCRIBED = aRun(91, { eventKind: 'unscored' })
const CORRECTION = aRun(92, { raceName: counted.raceName, amendsResultId: counted.id, seconds: 7100 })
const SENT_BACK = aRun(93, { state: 'rejected', reason: 'Link ne otvara rezultate.' })

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

let server: { asked: Asked[]; stop: () => void }
let runs: SentRun[]
let seasons: number[]
/** What a write about a run that waits is answered. */
let write: () => Response

beforeEach(() => {
  runs = [FIRST, DESCRIBED, CORRECTION, SENT_BACK]
  seasons = [2027]
  write = () => new Response(null, { status: 204 })
  server = serverThat((path) => {
    if (path === '/api/me') {
      return json({ ...whoIAm, seasonsOpenForAReport: seasons, member: { ...myOwnRecordFromMe, memberNumber: ME } })
    }

    if (path === '/api/me/result-submissions') {
      return json(runs)
    }

    return path.startsWith('/api/me/result-submissions/') ? write() : null
  })
})

afterEach(() => {
  server.stop()
})

const writes = () =>
  server.asked
    .filter((one) => /^\/api\/(me\/result-submissions\/|results(\/|$))/.test(one.path) && one.init?.method !== undefined)
    .map((one) => ({ path: one.path, method: one.init?.method, body: one.init?.body }))

const reads = (path: string) =>
  server.asked.filter((one) => one.path === path && (one.init?.method ?? 'GET') === 'GET').length

/** The row of a run he sent, by the name of its race. */
async function rowOf(run: SentRun): Promise<ReturnType<typeof within>> {
  const list = await screen.findByRole('region', { name: /^Poslato/ }, SOON)
  const row = within(list)
    .getAllByRole('listitem')
    .find((one) => within(one).queryByText(run.raceName) !== null)

  return within(must(row, `the row of ${run.raceName}`))
}

describe('the row of a run that waits', () => {
  it('offers „Izmeni” and „Obriši” of that run, and one sent back neither of the two', async () => {
    renderAt(MINE, 'competitor', ME, undefined, TODAY)

    const row = await rowOf(DESCRIBED)

    expect(await row.findByRole('link', { name: 'Izmeni rezultat: Trka 91' }, SOON)).toHaveAttribute(
      'href',
      '/sr/rezultat/novi?izmena=91',
    )
    expect(row.getByRole('button', { name: 'Obriši: Trka 91' })).toBeVisible()

    const back = await rowOf(SENT_BACK)

    expect(back.queryByRole('link', { name: /^Izmeni/ })).toBeNull()
    expect(back.queryByRole('button', { name: /^Obriši/ })).toBeNull()
  }, SLOW)

  it('names a correction as one, apart from the counted result under it', async () => {
    renderAt(MINE, 'competitor', ME, undefined, TODAY)

    const row = await rowOf(CORRECTION)

    expect(row.getByRole('link', { name: `Izmeni rezultat: ${counted.raceName} (ispravka)` })).toHaveAttribute(
      'href',
      '/sr/rezultat/novi?izmena=92',
    )
    expect(row.getByRole('button', { name: `Obriši: ${counted.raceName} (ispravka)` })).toBeVisible()
  }, SLOW)

  it('keeps „Izmeni” of a correction and „Obriši” of both where no season is open for a report', async () => {
    seasons = []
    renderAt(MINE, 'competitor', ME, undefined, '2026-12-28')

    const correction = await rowOf(CORRECTION)

    await waitFor(() => {
      expect(reads('/api/me')).toBeGreaterThan(0)
    })

    expect(correction.getByRole('link', { name: /^Izmeni/ })).toBeVisible()
    expect(correction.getByRole('button', { name: /^Obriši/ })).toBeVisible()

    const fresh = await rowOf(DESCRIBED)

    expect(fresh.queryByRole('link', { name: /^Izmeni/ })).toBeNull()
    expect(fresh.getByRole('button', { name: /^Obriši/ })).toBeVisible()
  }, SLOW)
})

describe('a run that waits, taken back', () => {
  it('is asked about first, goes by its own number, and is gone from the list with a word over it', async () => {
    const user = setupUser()

    write = () => {
      runs = runs.filter((one) => one !== DESCRIBED)

      return new Response(null, { status: 204 })
    }
    renderAt(MINE, 'competitor', ME, undefined, TODAY)

    await user.click((await rowOf(DESCRIBED)).getByRole('button', { name: /^Obriši/ }))

    const sheet = within(await theSheet(ASKS))

    expect(sheet.getByText('Trka 91')).toBeVisible()
    expect(sheet.queryByText(/ispravka/)).toBeNull()
    expect(writes()).toEqual([])

    await sayYes(user, ASKS)

    const list = within(screen.getByRole('region', { name: /^Poslato/ }))

    expect(await list.findByText('Prijava rezultata je obrisana.', undefined, SOON)).toBeVisible()
    await waitFor(() => {
      expect(list.queryByText('Trka 91')).toBeNull()
    })
    expect(list.getByText('Trka 90')).toBeVisible()
    expect(writes()).toEqual([{ path: '/api/me/result-submissions/91', method: 'DELETE', body: '{}' }])
  }, SLOW)

  it('says of a correction that the counted result stays, and leaves it where it stands', async () => {
    const user = setupUser()

    write = () => {
      runs = runs.filter((one) => one !== CORRECTION)

      return new Response(null, { status: 204 })
    }
    renderAt(MINE, 'competitor', ME, undefined, TODAY)

    const table = await screen.findByRole('table', { name: 'Uračunato' }, SOON)
    const rows = within(table).getAllByRole('row').length

    await user.click((await rowOf(CORRECTION)).getByRole('button', { name: /^Obriši/ }))

    expect(within(await theSheet(ASKS)).getByText('Briše se samo ispravka. Uračunati rezultat ostaje.')).toBeVisible()

    await sayYes(user, ASKS)
    await screen.findByText('Prijava rezultata je obrisana.', undefined, SOON)

    expect(writes().map((one) => one.path)).toEqual(['/api/me/result-submissions/92'])
    expect(within(screen.getByRole('table', { name: 'Uračunato' })).getAllByRole('row')).toHaveLength(rows)
  }, SLOW)

  it('is told a moderator answered first, over the list it is on, and both lists are read again', async () => {
    const user = setupUser()

    write = () => {
      runs = [FIRST, { ...DESCRIBED, state: 'rejected', reason: 'Ne vidi se.' }]

      return json({ reason: 'theRunIsAlreadyDecided' }, 409)
    }
    renderAt(MINE, 'competitor', ME, undefined, TODAY)
    await user.click((await rowOf(DESCRIBED)).getByRole('button', { name: /^Obriši/ }))

    const before = { sent: reads('/api/me/result-submissions'), counted: reads('/api/results') }

    await sayYes(user, ASKS)

    const list = within(screen.getByRole('region', { name: /^Poslato/ }))

    expect(await list.findByText(DECIDED, undefined, SOON)).toBeVisible()
    expect(await list.findByText('Ne vidi se.', undefined, SOON)).toBeVisible()
    expect(reads('/api/me/result-submissions')).toBe(before.sent + 1)
    expect(reads('/api/results')).toBe(before.counted + 1)
  }, SLOW)

  it('leaves the list as it is on a fault of the server, and the word goes when he puts the next question away', async () => {
    const user = setupUser()

    write = () => new Response(null, { status: 500 })
    renderAt(MINE, 'competitor', ME, undefined, TODAY)
    await user.click((await rowOf(DESCRIBED)).getByRole('button', { name: /^Obriši/ }))

    const before = reads('/api/me/result-submissions')

    await sayYes(user, ASKS)

    expect(await screen.findByRole('alert', undefined, SOON)).toBeVisible()
    expect(reads('/api/me/result-submissions')).toBe(before)

    await user.click((await rowOf(DESCRIBED)).getByRole('button', { name: /^Obriši/ }))
    await sayNo(user, ASKS)

    expect(screen.queryByRole('alert')).toBeNull()
    expect(writes()).toHaveLength(1)
  }, SLOW)

  it('goes once, whichever row a second press comes from while the first is out', async () => {
    const user = setupUser()
    let answer: (response: Response) => void = () => undefined
    const stopped = server.stop

    stopped()
    server = serverThat((path) =>
      path === '/api/me/result-submissions'
        ? json(runs)
        : path.startsWith('/api/me/result-submissions/')
          ? new Promise<Response>((resolve) => {
              answer = resolve
            })
          : null,
    )
    renderAt(MINE, 'competitor', ME, undefined, TODAY)
    await user.click((await rowOf(DESCRIBED)).getByRole('button', { name: /^Obriši/ }))
    await sayYes(user, ASKS)

    /* The other row's own sheet, answered while the first question still waits for the server. */
    const other = (await rowOf(FIRST)).getByRole('button', { name: /^Obriši/, hidden: true })

    fireEvent.click(other)

    for (const sheet of screen.getAllByRole('dialog', { name: ASKS, hidden: true })) {
      const yes = within(sheet).queryByRole('button', { name: 'Obriši', hidden: true })

      if (yes !== null) {
        fireEvent.click(yes)
      }
    }

    expect(writes().map((one) => one.path)).toEqual(['/api/me/result-submissions/91'])
    answer(new Response(null, { status: 204 }))
    await screen.findByText('Prijava rezultata je obrisana.', undefined, SOON)
  }, SLOW)
})

describe('a run that waits, changed', () => {
  const send = () => screen.getByRole('button', { name: 'Pošalji rezultat' })
  const parsed = (at = 0): unknown => JSON.parse(String(writes()[at]?.body))

  it('opens filled with that run and is written over at its own address, its race and all', async () => {
    const user = setupUser()

    write = () => json({ id: 91 })
    renderAt(`${NEW}?izmena=91`, 'competitor', ME, undefined, TODAY)

    expect(await screen.findByLabelText(/^Naziv trke/, undefined, SOON)).toHaveValue('Trka 91')
    expect(screen.getByLabelText(/^Naziv trke/)).not.toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByLabelText(/^Komentar/)).toHaveValue('Moj komentar.')
    expect(screen.getByText('Menjaš prijavu koja čeka potvrdu. Kad je izmeniš, ide na kraj reda.')).toBeVisible()

    await user.clear(screen.getByLabelText(/^Naziv trke/))
    await user.type(screen.getByLabelText(/^Naziv trke/), 'Druga trka')
    /* The kind he sent it under is an unscored one, so the climb may be left out, as on a new run. */
    await user.clear(screen.getByLabelText(/Uspon/))
    await user.clear(screen.getByLabelText('Minuti'))
    await user.type(screen.getByLabelText('Minuti'), '40')
    await user.click(send())

    expect(await screen.findByRole('heading', { name: 'Prijava je izmenjena' }, SOON)).toBeVisible()
    expect(screen.getByText('Prijava sada čeka potvrdu sa novim podacima.')).toBeVisible()
    expect(writes().map((one) => [one.path, one.method])).toEqual([['/api/me/result-submissions/91', 'PUT']])
    expect(parsed()).toEqual({
      raceName: 'Druga trka',
      day: '2027-05-10',
      raceKind: 'length',
      eventName: 'Događaj 91',
      eventKind: 'unscored',
      city: 'Niš',
      country: 'RS',
      distanceKm: 21.1,
      ascentM: null,
      descentM: 530,
      seconds: 6010,
      link: 'https://primer.rs/rezultati',
      comment: 'Moj komentar.',
    })
  }, SLOW)

  it('says a picture he sent stays, where he sent one and only there', async () => {
    runs = [FIRST, { ...DESCRIBED, hasPicture: true }]
    renderAt(`${NEW}?izmena=91`, 'competitor', ME, undefined, TODAY)

    expect(await screen.findByText(/Poslata slika ostaje uz prijavu, osim ako izabereš drugu\./, undefined, SOON)).toBeVisible()
  }, SLOW)

  it('sends a new picture with it, beside the run', async () => {
    const user = setupUser()

    renderAt(`${NEW}?izmena=91`, 'competitor', ME, undefined, TODAY)

    expect(await screen.findByLabelText(/^Naziv trke/, undefined, SOON)).toBeVisible()
    expect(screen.queryByText(/Poslata slika/)).toBeNull()

    await user.upload(await proofBox(user, 'Slika'), new File(['x'], 'sat.png', { type: 'image/png' }))
    await user.click(send())
    await screen.findByRole('heading', { name: 'Prijava je izmenjena' }, SOON)

    const body = writes()[0]?.body

    expect(body instanceof FormData && [...body.keys()]).toEqual(['run', 'picture'])
  }, SLOW)

  it('is a correction where it corrects a counted result: its race is held, no season is asked, and the figures go alone', async () => {
    const user = setupUser()

    seasons = []
    renderAt(`${NEW}?izmena=92`, 'competitor', ME, undefined, '2026-12-28')

    expect(await screen.findByLabelText(/^Naziv trke/, undefined, SOON)).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByLabelText('Minuti')).toHaveValue('58')

    await user.clear(screen.getByLabelText('Minuti'))
    await user.type(screen.getByLabelText('Minuti'), '40')
    await user.click(send())
    await screen.findByRole('heading', { name: 'Prijava je izmenjena' }, SOON)

    expect(writes().map((one) => [one.path, one.method])).toEqual([['/api/me/result-submissions/92', 'PUT']])
    expect(parsed()).toEqual({
      distanceKm: 21.1,
      ascentM: 540,
      descentM: 530,
      seconds: 6020,
      link: 'https://primer.rs/rezultati',
      comment: 'Moj komentar.',
    })
  }, SLOW)

  it('is not opened where no season is open for a report and it is a fresh run', async () => {
    seasons = []
    renderAt(`${NEW}?izmena=91`, 'competitor', ME, undefined, '2026-12-28')

    expect(await screen.findByText('Prijava rezultata još nije otvorena', undefined, SOON)).toBeVisible()
    expect(screen.queryByLabelText(/^Naziv trke/)).toBeNull()
  }, SLOW)

  it.each([
    ['a moderator answered first', () => json({ reason: 'theRunIsAlreadyDecided' }, 409), DECIDED],
    ['it is no longer there', () => new Response(null, { status: 404 }), null],
  ])('keeps what was typed when %s, and a second press asks of the same run', async (_what, refused, said) => {
    const user = setupUser()

    write = refused
    renderAt(`${NEW}?izmena=91`, 'competitor', ME, undefined, TODAY)
    await user.type(await proofBox(user, 'Komentar'), ' Još reči.')
    runs = [FIRST]

    const read = reads('/api/me/result-submissions')

    await user.click(send())

    const alert = await screen.findByRole('alert', undefined, SOON)

    if (said !== null) {
      expect(alert).toHaveTextContent(said)
    }

    expect(screen.getByLabelText(/^Komentar/)).toHaveValue('Moj komentar. Još reči.')

    /* AND THE LIST IS NOT READ AGAIN UNDER THE FORM: without the run on it, the next press would send a new one. */
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(reads('/api/me/result-submissions')).toBe(read)

    await user.click(send())
    await waitFor(() => {
      expect(writes().map((one) => [one.path, one.method])).toEqual([
        ['/api/me/result-submissions/91', 'PUT'],
        ['/api/me/result-submissions/91', 'PUT'],
      ])
    })
  }, SLOW)

  it.each([
    ['sent back', 93],
    ['not on his list', 900],
  ])('opens nothing for a run %s, and the form is the one for a new run', async (_what, id) => {
    renderAt(`${NEW}?izmena=${String(id)}`, 'competitor', ME, undefined, TODAY)

    expect(await screen.findByLabelText(/^Naziv trke/, undefined, SOON)).toHaveValue('')
    expect(screen.queryByText(/Menjaš prijavu/)).toBeNull()
  }, SLOW)
})
