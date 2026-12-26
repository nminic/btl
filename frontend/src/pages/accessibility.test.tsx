import { act, cleanup, configure, getConfig, screen } from '@testing-library/react'
import axe from 'axe-core'
import { matchRoutes, type RouteObject } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { routeObjects } from '../app/routeObjects'
import type { Role } from '../roles/context'
import { BEHIND, BEHIND_DAY, DAY, PUBLIC, WITH_ROWS } from '../test/addresses'
import { playTheHistoryAsLeagueSeasons } from '../test/leagueSeasons'
import { renderAt } from '../test/render'
import { SLOW } from '../test/slow'

/* The page of the calendar in the telephone is measured as though it were on the portal, which since 26.12.2026
 * it is not (`app/phoneCalendarSwitch.ts`); the shut portal is measured by `member/phoneCalendarShut.test.tsx`. */
vi.mock('../app/phoneCalendarSwitch', () => ({ PHONE_CALENDAR_ON: true }))

/**
 * EVERY SCREEN OF THE PORTAL IS HANDED TO AXE, AND WHAT AXE FINDS FAILS THE GATE.
 *
 * <p><b>Why.</b> ADL, 02.10.2026, the owner choosing between offered outcomes: „Alat za automatsku
 * proveru pristupačnosti (axe) ulazi u testove posle tekućeg čišćenja nalaza." The standard is WCAG 2.2
 * AA as a minimum (ADL A7, `btl/CLAUDE.md`). Every other guard over accessibility in this portal is
 * written by hand about one thing, a label here and a heading there; axe asks the same questions of
 * every screen.
 *
 * <p><b>Which screens, and the floor under that.</b> The walk is not a list written for this file. It
 * is the two tables the other walks already read (`test/addresses.ts`): every address outside
 * administration, read once by a visitor and once by a member, and administration with the two member
 * forms the first table cannot reach, plus the two addresses that are no screen of their own and only
 * send a reader on. And the floor is not those tables either: the case at the foot asks THE ROUTER
 * (`matchRoutes` over `routeObjects`) which of the routes it serves were named by a row that axe
 * actually ran on, and every one must be. A screen added to the router tomorrow fails here until
 * somebody walks it, and a row that is skipped fails it today.
 *
 * <p><b>The three screens that draw rows are walked twice, and the second time with rows in them.</b> Since
 * 16.10.2026 the table and the top boards open on the league's first season, and since 17.10.2026 a
 * member's trophies are the places he took in a season of the league, so on `DAY` and the history that
 * `test/mock` serves (nothing after 2026) all three are drawn with no row: a table that says nobody has
 * raced, boards that say the same, trophies that count nought. Axe was given those, and an `<img>` with no
 * `alt` put into the cell of a row of each (`Rankings.tsx`, `CompetitorAwards.tsx`, `TopBoards.tsx`) passed
 * the whole file, 87 of 87 (review of PR 538, measured again 17.10.2026). So `WITH_ROWS`
 * (`test/addresses.ts`) is walked as well, in the history moved forward into league seasons
 * (`test/leagueSeasons.ts`), and every one of those rows asks for a cell before it asks axe anything: a
 * screen that is empty again fails with the words of the wait and not with a clean report.
 *
 * <p><b>A route that only sends the reader on counts as walked</b> (`*`, the bare `/`, and the two
 * sectors of administration, which open their first section): what a reader meets there is the screen
 * it sends them to, and that screen is what axe was given.
 *
 * <p><b>The boundary, said rather than left to be found.</b> The floor is over routes, not over the
 * states of a screen. `/sr/novi-tim` is named by the visitor's row, which meets the sign-in sentence at
 * that very address, so the floor would still be satisfied if the row that draws the form were deleted
 * from `BEHIND`. What holds those rows is the count of `BEHIND` in `pages/publicData.test.tsx`, and that
 * count holds the TABLE, not that this walk spends it: a walk narrowed in place (`BEHIND.slice(0, 15)`,
 * or the whole public walk deleted) answered to the router's floor and to its own length alike, because
 * both were read off the walk already narrowed (review of PR 534: 173 and 55 passed). So the case at the
 * foot also asks the rows axe ran on against the rows the tables name, which it works out from the
 * tables themselves and not from the walk.
 *
 * <p><b>What is waited for before axe runs.</b> A fresh render per row, so no earlier screen can still
 * be standing; then the heading that only that screen draws, which is what makes the row about the
 * screen it names; then the page has to stop changing (`settled`), because half of these screens read a
 * second resource inside the first and axe would otherwise judge the skeleton.
 *
 * <p><b>Read as production reads:</b> the development controls are switched off, as in
 * `pages/publicData.test.tsx`. They are drawn on no screen in production (`src/dev/tools.ts`).
 */

vi.mock('../dev/tools', () => ({
  devToolsEnabled: () => false,
  DEV_TOOLS_IN_THIS_BUILD: false,
  loadTheDevControls: null,
}))

/* EVERY WAIT OF THIS FILE IS GIVEN HALF OF THE TIME A CASE HAS, so a screen that never draws its heading
   fails with the words of the wait and not with the clock of the case. The precedent and the reason are
   in `pages/admin/saveWhileSaving.test.tsx`; the case at the foot holds that the half is still half. */
configure({ asyncUtilTimeout: SLOW / 2 })

/** The member the public half of the walk signs in as, the same one `pages/publicData.test.tsx` uses:
 *  somebody with a result on the event whose rating screen is in the table, so that row draws a form. */
const ME = '000021'

/**
 * The rules axe cannot answer in jsdom, each switched off by name and for a reason. Nothing else is.
 *
 * jsdom builds the document and never draws it: there is no layout and no painted colour. A rule that
 * reads either one answers about nothing, and an answer about nothing in a gate is worse than none.
 */
const NOT_IN_JSDOM: Record<string, string> = {
  /* Contrast is measured on the painted page, colour against colour, and jsdom paints nothing. What is
     held of it is held elsewhere and only in part: chosen pairs of tokens, measured by the WCAG formula
     in `test/contrast.ts` (`styles/goldBand.test.ts`, `forms/choiceControl.test.tsx`), not every pair a
     screen draws. */
  'color-contrast': 'jsdom does not paint, so there is no colour to measure against another',
  /* Whether a link inside a sentence can be told from the sentence without its colour: the same two
     colours again, and a stylesheet this harness does not load. */
  'link-in-text-block': 'jsdom does not paint, and the stylesheets are not loaded under Vitest',
  /* Whether a box that scrolls can be reached by the keyboard. A box scrolls when what is in it is taller
     than the box, and in jsdom every height is nought, so no box ever scrolls and the rule never applies. */
  'scrollable-region-focusable': 'jsdom has no layout, so nothing is ever taller than its box',
  /* WCAG 2.2 AA 2.5.8, the size of what is pressed. Axe leaves it off by default and it is named here
     anyway, so that the one criterion of 2.2 that axe can test is not mistaken for one that is tested:
     it reads the box an element is drawn in, and jsdom draws no box. */
  'target-size': 'jsdom has no layout, so every target measures nought by nought',
}

/** One screen as the walk reads it: where, as whom, the heading that says it is that screen, and the
 *  day it is read on, each table on the day the walks before this one read it. */
type Row = [address: string, role: Role, who: string | null, heading: string, day: string]

/**
 * WHAT IS DRAWN AT A POINT OF THE SCREEN, answered the way jsdom would answer it if it could: nothing.
 *
 * jsdom has no `document.elementFromPoint`, and axe asks it before two rules that are about the
 * document and not about the screen: whether the page has a `main` and whether it has an `h1`. It asks
 * in order to find a box drawn over the whole page that behaves like a dialog without saying so, and
 * without the function the question throws and axe files both rules as „incomplete" on every screen,
 * which is two rules quietly measuring nothing. Measured 16.10.2026: 81 rows, 81 times each.
 *
 * Nothing is drawn at any point of a document that has no layout, so that is the answer given. It
 * keeps the half of the question jsdom can answer (an open `dialog`, `role="dialog"` or
 * `aria-modal="true"` is found by axe without any point) and gives up only the half about geometry,
 * which no rule here could answer anyway.
 *
 * **Given by the setup of every file since 17.10.2026, and asked here rather than given twice.** The
 * editor of the texts of the administration asks the same question on every press of the mouse
 * (`test/proseMirrorInJsdom.ts`), with the same answer, so the stub this file put in and took out
 * again is now there for every file. What this file still holds is that axe gets that answer: a
 * function that says nothing is drawn, and not a missing one.
 */
beforeAll(() => {
  expect(document.elementFromPoint(0, 0), 'axe is told nothing is drawn at any point').toBeNull()
})

/** The same three screens a second time, each as a visitor and as a member, in a season that has rows
 *  (`WITH_ROWS`). Read on `DAY` like the first walk; what differs is the history they are served. */
const WITH_ROWS_WALK: Row[] = [
  ...WITH_ROWS.map(([address, heading]): Row => [address, 'visitor', null, heading, DAY]),
  ...WITH_ROWS.map(([address, heading]): Row => [address, 'competitor', ME, heading, DAY]),
]

/** Where the portal sends whoever arrives somewhere it has no screen for. */
const FRONT_PAGE = 'Balkanska trkačka liga'

/* The two routes that are no screen at all, so that the router's own list has no exception in it:
   the bare root, which picks the language, and an address the portal does not have (`NotFound`).
   Both end on the front page (owner, 30.07.2026), which is what is handed to axe. */
const SENDS_ON: Row[] = [
  ['/', 'visitor', null, FRONT_PAGE, DAY],
  ['/sr/ove-adrese-nema', 'visitor', null, FRONT_PAGE, DAY],
]

const WALK: Row[] = [
  ...PUBLIC.map(([address, asVisitor]): Row => [address, 'visitor', null, asVisitor, DAY]),
  ...PUBLIC.map(([address, , asMember]): Row => [address, 'competitor', ME, asMember, DAY]),
  ...BEHIND.map(([address, role, who, heading]): Row => [address, role, who, heading, BEHIND_DAY]),
  ...SENDS_ON,
]

/** A row as the floor at the foot names it: who read which address. */
const rowOf = (address: string, role: Role): string => `${role} ${address}`

/**
 * What axe finds and is known, by the screen, by the rule and by how many places, with the reason.
 *
 * Keyed by role and address, so an allowance on one reading of an address does not free the other; and
 * counted, so a second place breaking the same rule on the same screen does not ride in on the first.
 * Every entry is a decision about a look or a text that is not this branch's to make, and the report
 * that brought this file in offers outcomes for each. Every entry must also be MET: the case at the foot
 * fails on an allowance nobody needs any more.
 */
const KNOWN: Record<string, Record<string, { places: number; why: string }>> = {
  /* Empty since 17.10.2026. The one allowance this file began with, `heading-order` on the box „Trke u
     ligi" in administration, was the owner's to decide, and he decided it (PDL „Jedini nalaz axe-a",
     16.10.2026): the title is an `h2`, drawn at the size it had (`admin/LeagueRaceModeration.tsx`). The
     mechanism stays, with the case at the foot that fails on an allowance nobody needs. */
}

/** Which allowances were actually needed, so the list above cannot quietly go stale. */
const met = new Set<string>()

/** The rows axe really ran on, by the address the row names. Written after axe answers, so a row that
 *  is skipped, or that throws before axe is asked, is missing here and the floor says so. */
const measured: string[] = []

/** The same rows by who read them, for the floor that asks them against the tables. */
const measuredBy: string[] = []

/** Waits until the page stops changing: three readings of the whole body in a row, all the same and
 *  none of them empty. */
async function settled(): Promise<void> {
  let last = ''

  for (let still = 0; still < 3; ) {
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 5)
      })
    })

    const now = document.body.innerHTML

    still = now === last && now !== '' ? still + 1 : 0
    last = now
  }
}

/** A finding as a reader of the log needs it: the rule, what it asks, and where. */
function said(found: axe.Result): string {
  return `${found.id}: ${found.help} at ${found.nodes.map((node) => node.target.join(' ')).join(', ')}`
}

/**
 * One row of the walk handed to axe: drawn fresh, waited for until it is the screen it names and has
 * stopped changing, and then every rule asked of it.
 *
 * @param draws what the screen must be seen to hold before axe is asked anything, when it is a screen
 *        whose business is rows. Axe on an empty room answers in the words of a clean screen.
 */
async function handToAxe([address, role, who, heading, day]: Row, draws: 'rows' | null): Promise<void> {
  renderAt(address, role, who, undefined, day)

  expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeVisible()

  await settled()

  /* That there is a row for axe to read, on the screens that are read for their rows. A `cell` is a
     `td`, so it is a row of data and not the heading of a column. */
  if (draws === 'rows') {
    expect(screen.queryAllByRole('cell').length, `${role} on ${address} draws no row`).toBeGreaterThan(0)
  }

  const results = await axe.run(document, {
    rules: Object.fromEntries(Object.keys(NOT_IN_JSDOM).map((rule) => [rule, { enabled: false }])),
    /* Every place is listed for a violation, and one place for every other answer, which is all the
       cases below read of them: that a rule passed, and which rules were left undecided. Measured
       16.10.2026 on `/sr/moji-rezultati` as a member, 2918 elements: 8.6 s for a full report, 0.8 s
       for this one. The full one timed out at 20 s under coverage in CI (PR 534). */
    resultTypes: ['violations'],
  })

  /* That axe asked something at all. A run that matched nothing answers „no violations" in the
     words of a clean screen. */
  expect(results.passes.length, `${role} on ${address}`).toBeGreaterThan(0)

  /* And that axe decided every rule it asked. „Incomplete" is two things and neither is an answer: a
     rule that threw (axe says so in `error`, and it reads like a question left to a person when it is
     a question never asked), and a rule axe could not settle and leaves to a person. A gate has no
     person, so either one is a screen this file did not measure. Measured 16.10.2026: with the
     answer above and contrast off, no row of the walk leaves anything undecided. */
  expect(
    results.incomplete.map((found) => `${found.id}${found.error === undefined ? '' : ' (threw)'}`),
    `${role} on ${address}`,
  ).toEqual([])

  measured.push(address)
  measuredBy.push(rowOf(address, role))

  const screenOf = `${role} ${address}`
  const known = KNOWN[screenOf] ?? {}
  const unknown = results.violations.filter((found) => known[found.id] === undefined)

  expect(unknown.map(said), `${role} on ${address}`).toEqual([])

  results.violations.forEach((found) => {
    const allowed = known[found.id]

    expect(found.nodes, `${role} on ${address}, ${found.id}: ${allowed?.why}`).toHaveLength(
      allowed?.places ?? 0,
    )
    met.add(`${screenOf} ${found.id}`)
  })
}

describe('every screen, as axe reads it', () => {
  it.each(WALK)('%s, as %s', async (...row) => {
    await handToAxe(row, null)
  }, SLOW)
})

describe('the three screens that draw rows, as axe reads them with rows in them', () => {
  /* The history in league seasons, because the table and the boards offer no season before 2027 and
     the trophies count none (`test/leagueSeasons.ts`). Put back as it was after every case. */
  playTheHistoryAsLeagueSeasons()

  it.each(WITH_ROWS_WALK)('%s, as %s', async (...row) => {
    await handToAxe(row, 'rows')
  }, SLOW)
})

/** Every route the router serves, down to the leaves: the routes that answer an address. */
function leaves(routes: RouteObject[]): RouteObject[] {
  return routes.flatMap((route) => (route.children === undefined ? [route] : leaves(route.children)))
}

describe('the walk itself', () => {
  it('named every route the router serves, on a row axe ran on', () => {
    const reached = new Set(
      measured.flatMap((address) => {
        const leaf = matchRoutes(routeObjects, address.split('?')[0] ?? address)?.at(-1)

        return leaf === undefined ? [] : [leaf.route]
      }),
    )

    const missing = leaves(routeObjects)
      .filter((route) => !reached.has(route))
      .map((route) => (route.index === true ? '(the front page)' : route.path))

    /* Asked beside the answer, because a walk narrowed by accident answers „nothing is missing" in
       the words of a clean portal. */
    expect(measured).toHaveLength(WALK.length + WITH_ROWS_WALK.length)
    expect(missing).toEqual([])
  })

  it('walked every row the tables name, once for each way they are read, and no fewer', () => {
    /* WORKED OUT FROM THE TABLES AND NOT FROM `WALK`. Both the length above and the router's floor
       are answers about a walk that may already be narrower than the tables: `BEHIND.slice(0, 15)`
       leaves 173 cases green and the whole public walk deleted leaves 55 (review of PR 534, measured),
       because the leaves of the router are mostly reached by several rows and nothing else asks how
       many rows there were meant to be. So the rows axe ran on are asked against the rows the tables
       hold - each address of `PUBLIC` as a visitor and as a member, each of `BEHIND` as the role it
       names, the two that only send a reader on, and the three that draw rows, as both - as a list
       with its repeats, since an address in two tables is walked twice. */
    const named = [
      ...PUBLIC.flatMap(([address]) => [rowOf(address, 'visitor'), rowOf(address, 'competitor')]),
      ...BEHIND.map(([address, role]) => rowOf(address, role)),
      ...SENDS_ON.map(([address, role]) => rowOf(address, role)),
      ...WITH_ROWS.flatMap(([address]) => [rowOf(address, 'visitor'), rowOf(address, 'competitor')]),
    ]

    expect(named.length, 'the tables name no row').toBeGreaterThan(0)
    expect(measuredBy.toSorted()).toEqual(named.toSorted())
  })

  it('meets every allowance it keeps', () => {
    const promised = Object.entries(KNOWN).flatMap(([screenOf, rules]) =>
      Object.keys(rules).map((rule) => `${screenOf} ${rule}`),
    )

    expect([...met].sort()).toEqual(promised.sort())
  })

  it('switches off only rules axe has, so a misspelt name switches nothing off in silence', () => {
    const rules = new Set(axe.getRules().map((rule) => rule.ruleId))

    expect(Object.keys(NOT_IN_JSDOM).filter((rule) => !rules.has(rule))).toEqual([])
    expect(
      Object.values(KNOWN)
        .flatMap((byRule) => Object.keys(byRule))
        .filter((rule) => !rules.has(rule)),
    ).toEqual([])
  })

  it('waits half of the time a case has', () => {
    expect(getConfig().asyncUtilTimeout).toBe(SLOW / 2)
  })
})

afterEach(() => {
  cleanup()
})
