import { within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import sr from '../i18n/sr.json'
import { clearResourceCache } from '../data/client'
import type { Competitor, Result, WhoRanIt } from '../data/types'
import { at } from '../test/at'
import { onA } from '../test/band'
import { renderAt } from '../test/render'
import { serverThat } from '../test/serverAnswers'
import { SLOW } from '../test/slow'
import { cellsOf, findTheResults } from '../test/theResults'

/**
 * WHO A ROW OF „REZULTATI” ON THE PAGE OF AN EVENT IS HEADED BY.
 *
 * <p>PDL P11, the owner's choice of 03.10.2026 between offered outcomes: „Ime ide uz stari rezultat člana kome je
 * istekla članarina.” - the result carries the name as plain text with no link to the profile, and the list of
 * current competitors stays as it is; its occasion, in the same item, was that „pod događajem red ostaje sa brojem
 * umesto imena”. And 10.10.2026, the name goes with every served result of a member with a number (question 33,
 * S1). The server names him in `runner` (`ResultApi.Runner`); this page used to look the name up on
 * `/api/competitors` only, and drew the number of a member it did not find there.
 *
 * <p><b>THE AXES, and the setup keeps every source apart.</b>
 * <ul>
 *   <li>whether he is on `/api/competitors` (a link to his profile) or not (his fee has run out: words, no link);</li>
 *   <li>the name of a member on the list is NOT the one his record carries here, so a page that took the name off
 *       the record instead of off the result shows it ({@link ON_THE_LIST}); the server writes both off one record
 *       (`ResultApi.Runner`, „the name on his record as a competitor”), so the difference exists only in this case;</li>
 *   <li>TWO members who are not on the list, with different names, neither of them first in what is served nor
 *       first by points, so a row that borrowed the name of the first row, or of the other such row, shows it;</li>
 *   <li>a member on the list whose profile is hidden: named all the same, as words to a visitor (PDL P23,
 *       27.09.2026, „Rezultati na trkama i u rang listama ostaju vidljivi posetiocu skrivenog člana”);</li>
 *   <li>a run by somebody with no number (`runner: null`), whose row says the portal's own word for a member it cannot
 *       name, and so do his controls (an empty cell until 26.12.2026: beside a circle with nobody in it, an empty
 *       place reads as something that did not arrive);</li>
 *   <li>the reader: a visitor, who gets no control, and the administration, whose pencil and x are named by the
 *       name of the row (WCAG 2.2 SC 2.4.4), never by the number; and an active member, who reads a hidden
 *       profile, so the hidden member's name leads to it for him and only for him (review of PR 901, low 3:
 *       nothing measured that link, and the hidden member is on `/api/competitors` for every reader, flagged
 *       `profileHidden`, `CompetitorApi`, „A hidden profile is still in this list”);</li>
 *   <li>the list the run is served on: `/api/results` for a scored event and `/api/unscored-results` for an
 *       unscored one, whose row was not measured at all (review of PR 901, medium 1), so a page that named
 *       the rows of an unscored event the old way, by number or off the record, shows it.</li>
 * </ul>
 */

const SLUG = 'novogodisnja-trka-mrsac-2017'
const PAGE = `/sr/kalendar/${SLUG}`
const TODAY = '2027-08-23'

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

const named = (firstName: string, lastName: string): WhoRanIt => ({
  firstName,
  lastName,
  gender: 'M',
  ageBand: '25-39',
  beginner: false,
})

/** On the list, under a record named „Relja Momčilović”, and named otherwise on his result. */
const ON_THE_LIST = { memberNumber: '000002', runner: named('Ranko', 'Rezultatović') }
/** On the list with his profile hidden (`profileHidden` is set on his record below). */
const HIDDEN = { memberNumber: '000003', runner: named('Skrivena', 'Skrivenović') }
/** Not on the list: their fee has run out. Numbers the served list does not hold. */
const LAPSED = { memberNumber: '900001', runner: named('Lazar', 'Isteklić') }
const ALSO_LAPSED = { memberNumber: '900002', runner: named('Mila', 'Prošlić') }

const aRun = (id: number, who: { memberNumber: string | null; runner: WhoRanIt | null }, points: number): Result => ({
  id,
  memberNumber: who.memberNumber,
  raceId: 799,
  raceName: 'Novogodišnja trka Mrsać',
  eventName: 'Novogodišnja trka Mrsać',
  eventSlug: SLUG,
  date: '2017-01-02',
  distanceKm: 3.3,
  ascentM: 8,
  descentM: 8,
  seconds: 1032,
  points,
  category: 'short',
  inItsSeason: false,
  inItsStanding: false,
  runner: who.runner,
})

/** Served in no order of the page, which orders by points: the second lapsed member first, the run with no
 *  number before the member on the list. The page draws ON_THE_LIST, LAPSED, ALSO_LAPSED, HIDDEN, nobody. */
const RUNS: Result[] = [
  aRun(9103, ALSO_LAPSED, 30),
  aRun(9105, { memberNumber: null, runner: null }, 10),
  aRun(9101, ON_THE_LIST, 50),
  aRun(9104, HIDDEN, 20),
  aRun(9102, LAPSED, 40),
]

/** An unscored event of the served list, and its one race; its runs are ordered by race and then by time. */
const UNSCORED_SLUG = 'palicki-triatlon-2027'
const UNSCORED_PAGE = `/sr/kalendar/${UNSCORED_SLUG}`

const anUnscoredRun = (id: number, who: { memberNumber: string | null; runner: WhoRanIt | null }, seconds: number): Result => ({
  ...aRun(id, who, 0),
  raceId: 1613,
  raceName: 'Palićki triatlon',
  eventName: 'Palićki triatlon',
  eventSlug: UNSCORED_SLUG,
  date: '2027-07-18',
  distanceKm: 51.5,
  seconds,
})

/** Served in no order of the page, which orders an unscored event by race and then by time. */
const UNSCORED_RUNS: Result[] = [
  anUnscoredRun(9203, ALSO_LAPSED, 9300),
  anUnscoredRun(9205, { memberNumber: null, runner: null }, 9500),
  anUnscoredRun(9201, ON_THE_LIST, 9100),
  anUnscoredRun(9204, HIDDEN, 9400),
  anUnscoredRun(9202, LAPSED, 9200),
]

/** An active member, who may read a hidden profile (`roles/activeMemberOrAdministration.ts`). */
const AN_ACTIVE_MEMBER = '000007'

const nameOf = (who: { runner: WhoRanIt | null }) =>
  who.runner === null ? '' : `${who.runner.firstName} ${who.runner.lastName}`

describe('who a row of the results of an event is headed by', () => {
  let server: ReturnType<typeof serverThat>
  const real = globalThis.fetch

  beforeEach(() => {
    onA('desk')
    clearResourceCache()
    server = serverThat((path) => {
      if (path === '/api/results') {
        return json(RUNS)
      }

      if (path === '/api/unscored-results') {
        return json(UNSCORED_RUNS)
      }

      if (path === '/api/competitors') {
        return real('/api/competitors')
          .then((served) => served.json())
          .then((competitors: Competitor[]) =>
            json(
              competitors.map((one) =>
                one.memberNumber === HIDDEN.memberNumber ? { ...one, profileHidden: true } : one,
              ),
            ),
          )
      }

      return null
    })
  })

  afterEach(() => {
    server.stop()
  })

  const theRows = async () => {
    const table = await findTheResults(SLOW / 2)

    return within(table).getAllByRole('row').slice(1)
  }

  it('names every member by his result, links only the ones on the list, and never says a number', async () => {
    renderAt(PAGE, 'visitor', undefined, undefined, TODAY)

    const rows = await theRows()
    const first = (row: HTMLElement) => at(cellsOf(row), 0)

    /* The floor under the case: the competitors served really are the ones it names, so a list that came to
       carry one of the lapsed numbers, or stopped carrying the member it links, says so here. */
    const served: Competitor[] = await (await real('/api/competitors')).json()
    const onTheList = new Set(served.map((one) => one.memberNumber))

    expect([ON_THE_LIST, HIDDEN].map((one) => onTheList.has(one.memberNumber))).toEqual([true, true])
    expect([LAPSED, ALSO_LAPSED].map((one) => onTheList.has(one.memberNumber))).toEqual([false, false])
    expect(served.find((one) => one.memberNumber === ON_THE_LIST.memberNumber)?.firstName).not.toBe(
      ON_THE_LIST.runner.firstName,
    )

    expect(rows.map((row) => first(row))).toEqual([
      nameOf(ON_THE_LIST),
      nameOf(LAPSED),
      nameOf(ALSO_LAPSED),
      nameOf(HIDDEN),
      sr.event.someMember,
    ])

    /* The member on the list leads to his profile, under the name his result carries. */
    expect(within(at(rows, 0)).getByRole('link', { name: nameOf(ON_THE_LIST) })).toHaveAttribute(
      'href',
      expect.stringContaining(ON_THE_LIST.memberNumber),
    )

    /* And nobody else does: the two whose fee has run out are words, as is the hidden one to a visitor. */
    for (const row of rows.slice(1)) {
      expect(within(row).queryAllByRole('link')).toEqual([])
    }

    for (const [index, who] of [ON_THE_LIST, LAPSED, ALSO_LAPSED, HIDDEN].entries()) {
      expect(at(rows, index).textContent).not.toContain(who.memberNumber)
    }
  }, SLOW)

  it('names the pencil and the x of a lapsed member by his name, and those of a run with no number by the word', async () => {
    renderAt(PAGE, 'superadmin', null, undefined, TODAY)

    const rows = await theRows()
    const names = [nameOf(ON_THE_LIST), nameOf(LAPSED), nameOf(ALSO_LAPSED), nameOf(HIDDEN), sr.event.someMember]

    expect(rows).toHaveLength(names.length)

    /* Each row by its own name, in its own row: a pencil named after another row is not found where it is
       looked for. */
    names.forEach((name, index) => {
      const row = at(rows, index)

      expect(
        within(row).getByRole('link', { name: sr.leagueResults.editNamed.replace('{name}', name) }),
      ).toBeInTheDocument()
      expect(
        within(row).getByRole('button', { name: sr.admin.form.deleteNamed.replace('{name}', name) }),
      ).toBeInTheDocument()
    })
  }, SLOW)
  it('names every runner of an UNSCORED event by his result too, and links only the ones on the list', async () => {
    renderAt(UNSCORED_PAGE, 'visitor', undefined, undefined, TODAY)

    const rows = await theRows()
    const first = (row: HTMLElement) => at(cellsOf(row), 0)

    expect(rows.map((row) => first(row))).toEqual([
      nameOf(ON_THE_LIST),
      nameOf(LAPSED),
      nameOf(ALSO_LAPSED),
      nameOf(HIDDEN),
      sr.event.someMember,
    ])
    expect(within(at(rows, 0)).getByRole('link', { name: nameOf(ON_THE_LIST) })).toHaveAttribute(
      'href',
      expect.stringContaining(ON_THE_LIST.memberNumber),
    )

    for (const row of rows.slice(1)) {
      expect(within(row).queryAllByRole('link')).toEqual([])
    }

    for (const [index, who] of [ON_THE_LIST, LAPSED, ALSO_LAPSED, HIDDEN].entries()) {
      expect(at(rows, index).textContent).not.toContain(who.memberNumber)
    }
  }, SLOW)

  it('leads an active member to the hidden profile, and still to nobody whose fee has run out', async () => {
    renderAt(PAGE, 'competitor', AN_ACTIVE_MEMBER, undefined, TODAY)

    const rows = await theRows()

    expect(within(at(rows, 3)).getByRole('link', { name: nameOf(HIDDEN) })).toHaveAttribute(
      'href',
      expect.stringContaining(HIDDEN.memberNumber),
    )
    expect(within(at(rows, 0)).getByRole('link', { name: nameOf(ON_THE_LIST) })).toBeInTheDocument()

    for (const row of [at(rows, 1), at(rows, 2), at(rows, 4)]) {
      expect(within(row).queryAllByRole('link')).toEqual([])
    }
  }, SLOW)
})
