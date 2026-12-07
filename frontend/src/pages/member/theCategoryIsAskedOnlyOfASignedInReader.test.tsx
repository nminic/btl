import { cleanup, configure, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../../data/client'
import { aNeverPaidRecord } from '../../test/neverPaid'
import { renderAt } from '../../test/render'
import {
  answeredWith,
  answeringCategory,
  forgetEveryCookie,
  isResource,
  serverThat,
  type Asked,
  type CategoryAnswered,
} from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'

/* Half of a case's clock for every wait, so a wait that never succeeds ends with the assertion's own words. */
configure({ asyncUtilTimeout: SLOW / 2 })

/**
 * THE PAGE „MOJA ČLANARINA" ASKS FOR THE CATEGORY ONLY WHERE THE PORTAL KNOWS THE READER IS SIGNED IN.
 *
 * Owner, PDL 07.12.2026 (chosen between offered outcomes, with my recommendation): „Strana Moja članarina ne
 * traži kategoriju dok čitalac nije prijavljen, pa nestaje greška u konzoli (401 za `/api/me/category`); niko
 * ne vidi ništa drugačije." The read went out for a visitor and was answered 401, which is a failed request in
 * the console of every visitor who opens the page (e2e phase 1, PR 885). The precedent in shape is the counts of
 * the header (`pages/admin/theCountsAskOnlyWhatHeMayRead.test.tsx`).
 *
 * <p><b>The axes, each with both of its states.</b> WHO: a visitor (nothing asked), a member (asked, the box
 * drawn as it was), and a signed-in account with NO member number, who registered and has not paid and who may
 * choose his category (PDL P8, 10.10.2026) - so the question is „signed in" and not „has a number". WHEN: before
 * `GET /api/me` has answered (nothing asked, for a member as for a visitor, because the session names nobody
 * yet) and after it has (asked for the member). Nobody here is the only one of his kind: the member of the
 * second case and the member of the fourth are two people with two numbers.
 */

const DAY = '2026-10-20'

const SAID: CategoryAnswered = {
  season: 2027,
  firstSeason: false,
  firstSeasonAllowed: true,
  category: 'M40-54',
  open: true,
}

const THE_BOX = /U kojoj kategoriji se takmičiš 2027/

let server: { asked: Asked[]; stop: () => void } | null = null

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
}

/**
 * A server whose `GET /api/me` answers what the case hands in (a promise held open for the moment before it
 * answers), whose category route answers `SAID`, and which gives every other resource off the disc.
 */
function aServerWhoseSessionIs(me: () => Response | Promise<Response> | null): Asked[] {
  clearResourceCache()

  server = serverThat((path) => {
    if (path === '/api/me') {
      return me()
    }

    if (path === '/api/me/category') {
      return answeringCategory(SAID)
    }

    return path.startsWith('/api') && !isResource(path) ? answeredWith(404) : null
  })

  return server.asked
}

const timesAsked = (asked: Asked[]): number =>
  asked.filter((one) => one.path.split('?')[0] === '/api/me/category').length

/** Lets what is going to be asked be asked: the same pause the counter's own cases leave. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 150))

beforeEach(() => {
  forgetEveryCookie()
})

afterEach(() => {
  cleanup()
  server?.stop()
  server = null
  forgetEveryCookie()
})

describe('a visitor on „Moja članarina"', () => {
  it('is told to sign in and the portal asks nothing about a category', async () => {
    const asked = aServerWhoseSessionIs(() => answeredWith(401))

    renderAt('/sr/moja-clanarina', 'visitor', null, undefined, DAY)

    /* The sentence is the proof that `GET /api/me` has come back and said nobody: the pause below is then a
       pause AFTER the answer, which is when a read that was going to be asked would have been. */
    expect(await screen.findByRole('heading', { name: 'Za ovo treba prijava' })).toBeVisible()
    await settle()

    expect(timesAsked(asked)).toBe(0)
    expect(screen.queryByRole('group', { name: THE_BOX })).toBeNull()
  }, SLOW)
})

describe('a member on „Moja članarina"', () => {
  it('is asked for his category and the box is drawn as it always was', async () => {
    /* The member the suite's own cookie names (`renderAt`), answered by `GET /api/me` as every other case of
       the portal has him answered: a member with his whole record, which is what the box is drawn for. */
    const asked = aServerWhoseSessionIs(() => null)

    renderAt('/sr/moja-clanarina', 'competitor', '000013', undefined, DAY)

    expect(await screen.findByRole('group', { name: THE_BOX })).toBeVisible()
    expect(timesAsked(asked)).toBeGreaterThan(0)
  }, SLOW)

  it('is asked only once the session has answered, and not in the moment before', async () => {
    let answer: (response: Response) => void = () => undefined
    const waiting = new Promise<Response>((go) => {
      answer = go
    })
    const asked = aServerWhoseSessionIs(() => waiting)

    /* A browser that has touched nothing: the only thing that can make this a session is the answer held
       above, which is how a real member arrives. */
    renderAt('/sr/moja-clanarina', 'visitor', null, undefined, DAY)

    /* `/api/me` has been asked and has not been answered: the session names nobody, for a member as for a
       visitor, and nothing about a category goes out. */
    await waitFor(() => expect(asked.some((one) => one.path === '/api/me')).toBe(true))
    await settle()

    expect(timesAsked(asked)).toBe(0)

    answer(json({ role: 'competitor', account: 108, member: { memberNumber: '000021' }, seasonsOpenForAReport: [2027] }))

    await waitFor(() => expect(timesAsked(asked)).toBeGreaterThan(0))
  }, SLOW)
})

describe('somebody who registered and has not paid, on „Moja članarina"', () => {
  it('is asked for his category although he has no member number', async () => {
    const asked = aServerWhoseSessionIs(() =>
      json({ role: 'competitor', account: 109, member: aNeverPaidRecord, seasonsOpenForAReport: [2027] }),
    )

    renderAt('/sr/moja-clanarina', 'visitor', null, undefined, DAY)

    await waitFor(() => expect(timesAsked(asked)).toBeGreaterThan(0))
  }, SLOW)
})
