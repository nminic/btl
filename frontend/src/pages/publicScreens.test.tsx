import { SLOW } from '../test/slow'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { loadResource } from '../data/client'
import {
  categoriesOf,
  rankingFor,
  topByCategory,
  topByKilometers,
  topByTimeOnCourse,
} from '../data/derive'
import en from '../i18n/en.json'
import sr from '../i18n/sr.json'
import pages from '../test/mock/pages.json'
import words from '../test/leagueWords.snapshot.json'
import screens from '../test/leagueScreens.snapshot.json'
import { formatDuration, formatNumber, formatPoints } from '../i18n/format'
import { sep } from 'node:path'
import { sources } from '../test/sources'
import { at, first, htmlElement, last, must, selectElement } from '../test/at'
import { countTheHistoryInItsSeasons } from '../test/countedHistory'
import { inHistoryOrder } from '../test/historyOrder'
import { inLeague, playTheHistoryAsLeagueSeasons } from '../test/leagueSeasons'
import { renderAt } from '../test/render'
import { membersAsServed, serverThat } from '../test/serverAnswers'
import { everyRule } from '../test/stylesheet'
import { setupUser } from '../test/user'
import type { Competitor, Result } from '../data/types'
import { offAPhone } from '../test/offAPhone'

/**
 * The figure in the last cell of a row, read the way the portal writes it: a
 * dot every three digits and a comma before the decimals.
 *
 * Every board on these screens puts the number it ranks by last, so four tests
 * were reading that cell with four copies of the same line. One reader, and it
 * says what went wrong: a cell that is empty or holds a word is a column that
 * has moved, and left to itself it would arrive as a nought or a NaN and turn
 * "sorted by points" into an assertion about a list of noughts.
 */
/**
 * Every word a screen puts in front of a reader: the text it draws, the title of
 * the tab, and every label that is read out rather than shown.
 *
 * The markup itself is deliberately not read. An `aria-label` says as much to
 * somebody reading by ear as a paragraph does and never enters `textContent`, so
 * it is collected; a class name is not something the portal says, and holding it
 * would turn every change of style into a change of words.
 */
function wordsDrawn(): { text: string; title: string; labels: string[]; head: string[] } {
  const spoken = [...document.body.querySelectorAll('[aria-label], [alt], [title]')]
    .flatMap((one) => ['aria-label', 'alt', 'title'].map((name) => one.getAttribute(name) ?? ''))
    .filter((one) => one.trim() !== '')

  /* The head is read with the body. What a search engine is told is the portal
     speaking in its own voice as much as a paragraph is, and it is drawn by an
     effect rather than by the tree, so nothing in `document.body` can see it: a
     rule written into the description of a competition passed the whole gate while
     only the body was read (review, 01.09.2026). */
  const told = [...document.head.querySelectorAll('meta')]
    .map((one) => one.getAttribute('content') ?? '')
    .filter((one) => one.trim() !== '')

  return {
    text: must(document.body.textContent, 'the words a screen draws').replace(/\s+/g, ' ').trim(),
    title: document.title,
    labels: [...new Set(spoken)].sort(),
    head: [...new Set(told)].sort(),
  }
}

function lastNumberIn(row: HTMLElement): number {
  const text = last(within(row).getAllByRole('cell')).textContent
  const figure =
    text === null || text.trim() === ''
      ? Number.NaN
      : Number(text.replace(/\./g, '').replace(',', '.'))

  if (Number.isNaN(figure)) {
    throw new Error(`the last cell of the row reads "${text}", which is not a figure`)
  }

  return figure
}

/**
 * Every result of a season, read out of the record and written the way a table
 * writes it, kept under the points that identify it.
 *
 * For the same reason `distancesOf` exists: a test about which column is which
 * cannot be satisfied by whatever number happens to stand there. Eight columns
 * of figures all look right until two of them change places, and the row that
 * leads the board of 2019 has the same ascent as descent, so a test written off
 * that row alone would not notice the swap.
 *
 * Kept under the points rather than in the order of the board, because the order
 * is the thing the test beside this one is for. All of them under the same
 * points, not the last one read: in 2019 alone eighty-six figures are shared by
 * two results or more, seventy-nine of them by results that differ in the very
 * columns this reads back, and a map keeping one of each would fail on a correct
 * board the day two of them meet in the same ten.
 */
async function racesOf(season: number, locale = 'sr'): Promise<Map<string, string[][]>> {
  const results = await loadResource<Result[]>('results')
  const rows = new Map<string, string[][]>()

  for (const one of results.filter((result) => result.date.startsWith(String(season)))) {
    const points = formatPoints(one.points, locale)

    rows.set(points, [
      ...(rows.get(points) ?? []),
      [
        /* The race, which is what the column holds since 24.08.2026. Read off the
           record so a test about which column is which cannot be satisfied by
           whatever text happens to stand there; the two names agree on nearly
           every generated result, so this alone does not measure the change and
           the test below serves a race renamed by hand. */
        one.raceName,
        formatNumber(one.distanceKm, locale, 2),
        formatNumber(one.ascentM, locale),
        formatNumber(one.descentM, locale),
        formatDuration(one.seconds),
      ],
    ])
  }

  return rows
}

/** Every distance this member has raced, newest first, written the way the table
 *  writes them. Read out of the record so a test about which column is which
 *  cannot be satisfied by whatever number happens to stand there. */
async function distancesOf(memberNumber: string): Promise<string[]> {
  const results = await loadResource<Result[]>('results')

  return results
    .filter((one) => one.memberNumber === memberNumber)
    .sort((left, right) => right.date.localeCompare(left.date))
    .map((one) => one.distanceKm.toFixed(2).replace('.', ','))
}

/** How the time on the course is written: hours, then minutes and seconds in
 *  two digits each. Written once because two tests read it. */
const TIME_ON_COURSE = /^\d+ h \d{2}' \d{2}''$/

/**
 * The number written in a bar of a chart.
 *
 * A column reads as the initials on the face above the bar, then the number in
 * the bar, then the name it belongs to, so the initials are dropped before the
 * number is read. Left in, the number would arrive as a NaN and every assertion
 * about the order of the bars would be an assertion about a list of them.
 */
function countIn(column: HTMLElement): number {
  const written = must(column.textContent, 'stubac')
    /* The place is said first and is not the number in the bar. */
    .replace(/^\d+\. mesto/, '')
    .replace(/^\D+/, '')
  const figure = Number(written.replace(/\D[\s\S]*$/, ''))

  if (Number.isNaN(figure)) {
    throw new Error(`stubac glasi "${column.textContent}", u njemu nema broja`)
  }

  return figure
}

/**
 * The number written in the level of a bar that reads as `name`.
 *
 * The bars of the progress chart carry two of them, and each says what it is,
 * because two figures in one bar with nothing to tell them apart are not a fact
 * anybody can use. Read through those words rather than by position: that is how
 * somebody who cannot see the chart reads them, and it is the whole reason they
 * are there.
 */
function levelIn(column: HTMLElement, name: string): number {
  return Number(
    writtenIn(column, name)
      .replace(/\./g, '')
      .replace(',', '.'),
  )
}

/** The figure in that level, exactly as it is written on the screen. */
function writtenIn(column: HTMLElement, name: string): string {
  return must(levelOf(column, name).textContent, 'nivo stupca').replace(name, '').trim()
}

/** The element that draws one level of a bar, reached from the words that say
 *  what it is rather than from a class name. */
function levelOf(column: HTMLElement, name: string): HTMLElement {
  const reading = within(column).getByText(name)
  const level = reading.parentElement?.parentElement

  if (!(level instanceof HTMLElement)) {
    throw new Error(`nivo koji glasi "${name}" nema element oko sebe`)
  }

  return level
}

/**
 * How tall that level asks to be, as a share of the bar, in per cent.
 *
 * The heights of the two levels travel to the stylesheet as a custom property
 * and nowhere else, so nothing a screen test can see says whether the drawing
 * agrees with the numbers written in it. jsdom lays nothing out, but the value
 * asked for is on the element and it is the whole of the arithmetic.
 */
function shareOf(column: HTMLElement, name: string): number {
  return Number(levelOf(column, name).style.getPropertyValue('--level').replace('%', ''))
}

/* One file for the screens a visitor sees. They share a shape: read the data
 * layer, sort it, put it in a table. */

/* The standing sits at /tabela. /top-liste is the page of Top 10 boards beside
 * it (PDL P28a), and has its own block further down. */
/** A season the league barely raced in, so a category the chips offer can
 *  hold nobody. Named once, because three assertions read it. */
const SPARSE = inLeague(2022)

/** Every wait in a case written for 16.10.2026 is half of the case's own clock, so a wait that
 *  never ends fails on its own words rather than on the clock (`pages/admin/saveWhileSaving.test.tsx`). */
const HALF = SLOW / 2

/** The standing at a season, and at a category if one is asked for. */
const ADDRESS = (season: number, category?: string) =>
  `/sr/tabela?sezona=${String(season)}&pol=z${
    category === undefined ? '' : `&kategorija=${encodeURIComponent(category)}`
  }`

/** The Serbian dictionary, so a word the screen must never show is read from
 *  where it is written rather than typed here a second time. */
const dictionary = sr

/** Every phrase the dictionary carries under a key that names this fact, as pairs of
 *  key and words. Found by the key rather than listed, so a fourth wording added
 *  tomorrow is asked about without this file being touched. */
function everySaying(inKey: string): [string, string][] {
  const found: [string, string][] = []
  const walk = (node: unknown, path: string): void => {
    if (typeof node === 'string') {
      if (path.toLowerCase().includes(inKey)) {
        found.push([path, node])
      }

      return
    }

    if (typeof node === 'object' && node !== null) {
      for (const [key, value] of Object.entries(node)) {
        walk(value, path === '' ? key : `${path}.${key}`)
      }
    }
  }

  walk(dictionary, '')

  return found
}

describe('Rankings', () => {
  /* The history in league seasons, because no season before 2027 is on these screens
     (`test/leagueSeasons.ts`). */
  playTheHistoryAsLeagueSeasons()

  it('opens on the first season of the league, with everybody on it and nothing yet, and offers nothing before it', async () => {
    /* Owner, 16.10.2026: „Prva sezona je 2027, pa su samim tim svi brojači na nuli, a i
       sve su statistike prazne"; chosen with it, between the options put to him, that
       an empty season is not swapped for an earlier one. And 10.10.2026: „Ne postoje
       obracuni liga" before 2027.

       **Read on the suite's two days, 30.09.2026 and 1.11.2027, and both open on
       2027**, because the history moved into league seasons has nothing in it. And it
       has a full 2026 (the history's 2010), which is the season the floor must keep
       off the control: a floor at „the year before" or none at all offers it. */
    renderAt('/sr/tabela')

    const season = selectElement(await screen.findByLabelText('Sezona', {}, { timeout: HALF }))

    expect(season.value).toBe('2027')
    /* NOT EMPTY SINCE 18.10.2026: every member whose fee stands is on the table of the season shown
       as the running one, with 0 points and 0 races (PDL P7, owner: „tabela sezone prikazuje svakog
       člana sa važećom članarinom za tu sezonu, i bez ijedne trke ... uvek"), and none of them on the
       podium („Red bez trke ima redni broj, ali nikad boju postolja"). */
    const rows = within(await screen.findByRole('table', {}, { timeout: HALF })).getAllByRole('row').slice(1)

    expect(rows.length).toBeGreaterThan(1)
    expect(rows.filter((row) => row.classList.contains('podium'))).toEqual([])
    expect(screen.queryByText('U ovoj sezoni i kategoriji nema nijednog rezultata.')).not.toBeInTheDocument()
    expect(
      within(season)
        .getAllByRole('option')
        .map((option) => Number(option.textContent))
        .filter((year) => year < 2027),
      'a season before the league is on offer',
    ).toEqual([])
    expect(within(season).getByRole('option', { name: String(inLeague(2019)) })).toBeInTheDocument()
  }, SLOW)

  it('ignores an address that names a season before the league', async () => {
    /* `?sezona=2019` in a link from before 16.10.2026: the control cannot name it, so
       the table under it must not draw it either (`offeredSeason`). */
    renderAt('/sr/tabela?sezona=2019')

    expect(selectElement(await screen.findByLabelText('Sezona', {}, { timeout: HALF })).value).toBe('2027')
    /* The table of 2027, which carries everybody since 18.10.2026 (PDL P7), and no row of 2019. */
    expect(await screen.findByRole('table', {}, { timeout: HALF })).toBeVisible()
    expect(screen.queryByText('U ovoj sezoni i kategoriji nema nijednog rezultata.')).not.toBeInTheDocument()
  }, SLOW)

  /** The history as this describe serves it, and these results of the league on top of it,
   *  each on a day of its own. Put back by the hook the describe already has. */
  function serveAlso(added: { memberNumber: string; date: string }[]): void {
    const served = globalThis.fetch

    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const answer = await served(input, init)

      if (String(input) !== '/api/results' || (init?.method ?? 'GET') !== 'GET') {
        return answer
      }

      const history: unknown = await answer.json()
      const rows = Array.isArray(history) ? history : []
      const template: unknown = rows[0]

      return new Response(
        JSON.stringify([
          ...rows,
          ...added.map((one, index) => ({
            ...(typeof template === 'object' && template !== null ? template : {}),
            id: 900_000 + index,
            ...one,
          })),
        ]),
        { headers: { 'content-type': 'application/json' } },
      )
    })
  }

  it('opens on 2027 with the one who raced first, and everybody else under him with nothing', async () => {
    /* Until 16.10.2026 a season needed three people before the table opened on it. Since
       18.10.2026 the members with no race stand under the ones who have points, numbered on, with
       0 points and 0 races, and with no colour of the podium (PDL P7, owner, „Red bez trke ima
       redni broj, ali nikad boju postolja"). */
    serveAlso([{ memberNumber: '000001', date: '2027-02-02' }])
    renderAt('/sr/tabela', 'visitor', null, undefined, '2027-03-01')

    const rows = within(await screen.findByRole('table', {}, { timeout: HALF })).getAllByRole('row').slice(1)

    expect(selectElement(screen.getByLabelText('Sezona')).value).toBe('2027')
    expect(rows.length).toBeGreaterThan(3)
    expect(first(rows).textContent).toContain('Đurišić')
    expect(first(rows)).toHaveClass('podium')

    const [, ...unraced] = rows

    /* Numbered on from the one above them, in the order of their member numbers: the season has begun
       (1 March), and the order of the history is the pre-season's only (PDL, 12.11.2026, owner: „Ovo se
       odnosi samo na predsezonu"). */
    expect(unraced.map((row) => within(row).getAllByRole('cell')[0]?.textContent)).toEqual(
      unraced.map((_, index) => String(index + 2)),
    )
    const numbers = unraced.map((row) => must(row.textContent?.match(/\d{6}/)?.[0], 'a member number'))

    expect(numbers).toEqual([...numbers].sort())
    /* And not the order of the history, which on this fixture is another order. */
    expect(numbers).not.toEqual(inHistoryOrder(numbers))
    /* Second and third place are not gold for somebody who has not run. */
    expect(unraced.filter((row) => row.classList.contains('podium'))).toEqual([])
    expect(unraced.every((row) => row.textContent?.includes(formatPoints(0, 'sr')) === true)).toBe(true)
  }, SLOW)

  it('stands everybody by the points of their whole history before the season begins, and not the order of the numbers', async () => {
    /* The same fixture as the case above, read on the last day before 2027 (PDL, 12.11.2026). */
    serveAlso([])
    renderAt('/sr/tabela', 'visitor', null, undefined, '2026-12-31')

    const rows = within(await screen.findByRole('table', {}, { timeout: HALF })).getAllByRole('row').slice(1)
    const numbers = rows.map((row) => must(row.textContent?.match(/\d{6}/)?.[0], 'a member number'))

    expect(selectElement(screen.getByLabelText('Sezona')).value).toBe('2027')
    expect(numbers.length).toBeGreaterThan(3)
    expect(numbers).toEqual(inHistoryOrder(numbers))
    expect(numbers).not.toEqual([...numbers].sort())
  }, SLOW)

  it('opens on a 2028 of everybody with nothing, and leaves 2027 to the ones who raced', async () => {
    serveAlso([
      { memberNumber: '000001', date: '2027-02-02' },
      { memberNumber: '000002', date: '2027-04-04' },
      { memberNumber: '000004', date: '2027-06-06' },
    ])
    const { router } = renderAt('/sr/tabela', 'visitor', null, undefined, '2028-02-01')

    const season = selectElement(await screen.findByLabelText('Sezona', {}, { timeout: HALF }))

    expect(season.value).toBe('2028')
    /* The season shown as the running one carries everybody (PDL P7, 18.10.2026). */
    const now = within(await screen.findByRole('table', {}, { timeout: HALF })).getAllByRole('row').slice(1)

    expect(now.length).toBeGreaterThan(3)
    expect(within(season).getByRole('option', { name: '2027' })).toBeInTheDocument()

    /* AND A SEASON THAT IS OVER IS ITS RACED AND NOBODY ELSE (same day, „Ovo je samo sada bitno":
       the rule is for the season shown as the running one). The three who raced in 2027 are all men,
       so the men's table of 2027 is those three, and a member who did not race that year is not on it. */
    await router.navigate('/sr/tabela?sezona=2027')

    await waitFor(
      () => {
        expect(within(screen.getByRole('table')).getAllByRole('row').slice(1)).toHaveLength(3)
      },
      { timeout: HALF },
    )
  }, SLOW)

  it('draws the columns from the rulebook', async () => {
    renderAt(`/sr/tabela?sezona=${String(inLeague(2020))}`)

    expect(await screen.findByRole('table')).toBeVisible()
    // The two vertical columns stand beside the distance, and no column below is
    // left out of the markup at any width. Δ from PDL P12 is not among them: it
    // needs the standing as it stood at the end of last month, which the
    // prototype has nothing to compute from yet.
    for (const column of ['#', 'Član', 'Kat.', 'Trke', 'd (km)', '+ (m)', '− (m)', 'Vreme', 'Bodovi']) {
      expect(screen.getByRole('columnheader', { name: column })).toBeInTheDocument()
    }
    expect(screen.getAllByRole('row').length).toBeGreaterThan(2)
  })

  it('orders by points, and marks the podium gold', async () => {
    renderAt(`/sr/tabela?sezona=${String(inLeague(2020))}`)

    const rows = within(await screen.findByRole('table')).getAllByRole('row').slice(1)
    const points = rows.map(lastNumberIn)

    expect([...points].sort((a, b) => b - a)).toEqual(points)
    /* Three, and the three at the top (owner, 03.08.2026). They came off on
       01.08.2026 on a misreading of his note: what he asked to be rid of was
       the yellow-edged line of prose above the table, not the places in it. */
    expect(rows.slice(0, 3).map((row) => row.className)).toEqual(['podium', 'podium', 'podium'])
    expect(rows.slice(3).filter((row) => row.className === 'podium')).toEqual([])
  })

  it('keeps men and women apart', async () => {
    const user = setupUser()
    renderAt(`/sr/tabela?sezona=${String(inLeague(2020))}`)

    const men = within(await screen.findByRole('table')).getAllByRole('row').length
    await user.click(screen.getByRole('link', { name: 'Žene' }))
    expect(await screen.findByRole('link', { name: 'Žene', current: 'page' })).toBeVisible()
    const women = within(screen.getByRole('table')).getAllByRole('row').length

    expect(women).not.toBe(men)
    /* The same season, so the two counts are two halves of one field (owner, 16.11.2026: „Moze svuda
       da se cuva sezona"). */
    expect(screen.getByLabelText('Sezona')).toHaveValue(String(inLeague(2020)))
  })

  it('goes back to the men after the women, and changes the season', async () => {
    const user = setupUser()
    renderAt('/sr/tabela')

    await screen.findByRole('table')
    await user.click(screen.getByRole('link', { name: 'Žene' }))
    expect(await screen.findByRole('link', { name: 'Žene', current: 'page' })).toBeVisible()
    await user.click(screen.getByRole('link', { name: 'Muškarci' }))
    expect(await screen.findByRole('link', { name: 'Muškarci', current: 'page' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Žene' })).not.toHaveAttribute('aria-current')

    await user.selectOptions(screen.getByLabelText('Sezona'), String(inLeague(2019)))
    expect(screen.getByLabelText('Sezona')).toHaveValue(String(inLeague(2019)))
  })

  /* THE THREE CARDS, IN THE ORDER THE OWNER NAMED THEM, BEFORE THE SEASON (16.11.2026: „Timovi prelazi
     BTL tabele kao treća ravnopravna opcija koja se otvara klikom na Timovi (nakon dugmeta Žene, a pre
     izbora godine iz dropdown)"), and each one the address of its card (answer 8). Asked on both
     screens that draw them, because each draws its own row. */
  it.each([
    ['/sr/tabela', 'Muškarci'],
    ['/sr/timovi', 'Timovi'],
  ])('draws Muškarci, Žene and Timovi before the season on %s, and marks %s', async (address, marked) => {
    renderAt(address)

    const cards = await screen.findByRole('group', { name: 'BTL tabele' })
    const links = within(cards).getAllByRole('link')

    expect(links.map((one) => [one.textContent, one.getAttribute('href')])).toEqual([
      ['Muškarci', '/sr/tabela'],
      ['Žene', '/sr/tabela?pol=z'],
      ['Timovi', '/sr/timovi'],
    ])
    expect(within(cards).getAllByRole('link', { current: 'page' }).map((one) => one.textContent)).toEqual([marked])
    /* Before the season and in the same row, which is the row beside the heading. */
    const season = screen.getByLabelText('Sezona')

    expect(cards.parentElement).toBe(season.closest('.rankings__head-tool'))
    expect(cards.compareDocumentPosition(season) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(cards.contains(season)).toBe(false)
    expect(screen.getByRole('heading', { level: 1, name: 'BTL tabele' })).toBeVisible()
  })

  /* THE SEASON GOES WITH THE CARD, BUT A FUTURE SEASON OF THE TEAMS DOES NOT (owner, 16.11.2026, his own
     words: „Moze svuda da se cuva sezona, osim kad se iz buduce sezone timova prelazi na M ili Z, onda se
     prebacuje na aktuelnu."). Read on a day after every season of the moved history, so that a season the
     history holds is a past one, as it is on the portal: `RUNNING` is the season every card opens on,
     `PAST` is one the history holds and is not `RUNNING`, and `NEXT` is the one that has not begun, which
     the teams offer all year and the tables only in the transfer window. The season chosen is never the one a
     card would open on by itself, so a card that carried it and a card that did not draw different
     screens. And the age category, which the tables carry and the other gender cannot read, goes. */
  const PAST = String(inLeague(2019))
  const RUNNING = '2043'
  const NEXT = '2044'

  it.each([
    ['Muškarci → Žene', `/sr/tabela?sezona=${PAST}&kategorija=M40-54`, 'Žene', '2043-06-01', PAST, PAST],
    ['Žene → Muškarci', `/sr/tabela?sezona=${PAST}&pol=z`, 'Muškarci', '2043-06-01', PAST, PAST],
    ['Muškarci → Timovi', `/sr/tabela?sezona=${PAST}`, 'Timovi', '2043-06-01', PAST, PAST],
    ['Timovi → Muškarci', `/sr/timovi?sezona=${PAST}`, 'Muškarci', '2043-06-01', PAST, PAST],
    ['Timovi → Žene', `/sr/timovi?sezona=${PAST}`, 'Žene', '2043-06-01', PAST, PAST],
    /* The exception: the next season of the teams, on a day the tables do not offer it. */
    ['Timovi, naredna sezona → Muškarci', `/sr/timovi?sezona=${NEXT}`, 'Muškarci', '2043-06-01', NEXT, null],
    ['Timovi, naredna sezona → Žene', `/sr/timovi?sezona=${NEXT}`, 'Žene', '2043-06-01', NEXT, null],
    /* And on a day the tables offer it too, in the transfer window: then it is carried, because the other card
       offers it as well (derived, PDL „Pravilnik prelazi u podnožje"). */
    ['Timovi, naredna sezona u prelaznom roku → Muškarci', `/sr/timovi?sezona=${NEXT}`, 'Muškarci', '2043-12-01', NEXT, NEXT],
  ])('keeps the season on %s', async (_name, address, pressed, day, before, after) => {
    const user = setupUser()
    const { router } = renderAt(address, 'visitor', null, undefined, day)

    await screen.findByRole('group', { name: 'BTL tabele' }, { timeout: SLOW / 2 })
    /* The setting, before anything is pressed: the season chosen is not the one a card opens on. */
    expect(screen.getByLabelText('Sezona')).toHaveValue(before)
    expect(before).not.toBe(RUNNING)

    await user.click(screen.getByRole('link', { name: pressed }))

    /* Half the clock of the case, so a card that never arrives fails on this line and not on the
       clock (CLAUDE.md, section 25). */
    expect(await screen.findByRole('link', { name: pressed, current: 'page' }, { timeout: SLOW / 2 })).toBeVisible()
    expect(screen.getByLabelText('Sezona')).toHaveValue(after ?? RUNNING)
    const asked = new URLSearchParams(router.state.location.search)

    expect(asked.get('sezona')).toBe(after)
    expect(asked.get('kategorija')).toBeNull()
  }, SLOW)

  it('narrows by category, and lets it go again', async () => {
    const user = setupUser()
    const { router } = renderAt(`/sr/tabela?sezona=${String(inLeague(2020))}`)

    const all = within(await screen.findByRole('table')).getAllByRole('row').length
    const categories = within(screen.getByRole('group', { name: 'Kategorija' }))

    await user.click(categories.getByRole('button', { name: 'M 40-54' }))
    expect(within(screen.getByRole('table')).getAllByRole('row').length).toBeLessThan(all)
    /* The button says „M 40-54" and the address says what it always said (owner, 18.10.2026:
       only what is shown gets the space), so a bookmark made before that day still opens it. */
    expect(new URLSearchParams(router.state.location.search).get('kategorija')).toBe('M40-54')

    await user.click(categories.getByRole('button', { name: 'Sve' }))
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(all)
  })

  it('lists „Sve" first and then the categories in the order of their codes, as one pressable row', async () => {
    /* The order the table has always offered them in (owner, 21.11.2026, the filter is the shared segmented
       control and the order does not change with it): „Sve", then the codes sorted, men before women. The
       whole list is read, so a reversed or shuffled row fails, and each button says whether it is pressed. */
    renderAt(ADDRESS(inLeague(2020)))

    await screen.findByRole('table')

    const buttons = within(screen.getByRole('group', { name: 'Kategorija' })).getAllByRole('button')
    /* The full name is what a button is called; the short form (`24-`, drawn instead of it on a narrow row) is
       `aria-hidden` and is checked below. */
    const names = buttons.map((one) => (one.querySelector('.seg__long') ?? one).textContent ?? '')

    expect(buttons.slice(1).map((one) => one.querySelector('.seg__short')?.textContent ?? null)).toEqual(
      names.slice(1).map((one) => (/ /.test(one) ? one.slice(one.indexOf(' ') + 1) : null)),
    )
    expect(first(names)).toBe('Sve')
    expect(names.length).toBeGreaterThan(2)
    const letter = first(names.slice(1)).charAt(0)

    expect(names.slice(1)).toEqual(['24-', '25-39', '40-54', '55+'].map((band) => `${letter} ${band}`).filter((one) => names.includes(one)))
    expect(names.slice(1).length, 'every band of the gender is offered').toBeGreaterThanOrEqual(4)
    expect(buttons.map((one) => one.getAttribute('aria-pressed'))).toEqual(['true', ...names.slice(1).map(() => 'false')])
  })

  it('drops a search out of an address that still carries one, on arrival', async () => {
    /* Somebody has this bookmarked from before the search went, and nothing on this
       screen reads `trazi` any more. Left alone it is carried into every filter
       pressed after it and every link shared from there, so the address goes on
       naming a control that is not on the screen. The table itself is drawn from
       the season and the category, so it was right either way; the address is what
       a reader copies.

       On arrival and not on the way past, which is what a round measured on
       23.08.2026: written into this screen's own `change`, pressing a category
       dropped it and changing the season did not, because the season is drawn by a
       shared control that writes the address for itself. Both controls are pressed
       below, and the address is read before either of them. */
    const user = setupUser()
    const { router } = renderAt(`/sr/tabela?sezona=${String(inLeague(2020))}&trazi=nesto`)
    const address = () => new URLSearchParams(router.state.location.search)

    await screen.findByRole('table')

    expect(address().get('trazi'), 'the address still names a control that is gone').toBeNull()
    expect(address().get('sezona'), 'the rest of the address went with it').toBe(String(inLeague(2020)))

    await user.click(
      within(screen.getByRole('group', { name: 'Kategorija' })).getAllByRole('button')[1] ??
        screen.getByRole('button', { name: 'Sve' }),
    )

    expect(address().get('trazi')).toBeNull()
    expect(address().get('kategorija')).not.toBeNull()

    await user.selectOptions(screen.getByLabelText('Sezona'), String(inLeague(2019)))

    expect(address().get('trazi'), 'the season wrote it back').toBeNull()
    expect(address().get('sezona')).toBe(String(inLeague(2019)))
  })

  it('marks the chosen category as chosen, and not only to a screen reader', async () => {
    /* `aria-pressed` says which chip is on, and the class is what draws it: a
       filled background and an accent edge (`seg__b--on` in
       Segmented.css). A review replaced both class expressions with the plain
       one and watched all 1846 tests pass, because everything here asked only
       after the attribute. A reader who can see the screen would have had eight
       identical chips and no way to tell which one they had pressed.
     *
       Read as a pair, since the two are separate expressions on separate
       controls: „Sve" is on when nothing is filtered, and a band is on when it
       is the one in the address. */
    const user = setupUser()
    renderAt(ADDRESS(inLeague(2020)))

    await screen.findByRole('table')

    const chips = within(screen.getByRole('group', { name: 'Kategorija' }))
    const all = chips.getByRole('button', { name: 'Sve' })
    const one = chips.getAllByRole('button').filter((chip) => chip !== all)

    expect(all.className).toContain('seg__b--on')
    expect(first(one).className).not.toContain('seg__b--on')

    await user.click(first(one))

    expect(first(one).className).toContain('seg__b--on')
    expect(chips.getByRole('button', { name: 'Sve' }).className).not.toContain(
      'seg__b--on',
    )
  })

  it('offers no search at all, because the standing is not searched', async () => {
    /* Owner, 31.07.2026: „Pretraga po imenu na rang listama se briše." It was
       the most expensive thing on the screen, since the whole standing was
       summed again on every letter typed, and it answered a question the list
       of competitors already answers with its own search (PDL P12).
     *
       A guard rather than a deletion left to speak for itself. The decision was
       taken on 31.07.2026 and PDL P12 has read „obrisana" ever since, while the
       box stayed on the screen for a fortnight: nothing said otherwise, because
       nothing was looking. Both the control and the words it used are asked
       after, since a label that comes back is a control that came back.
     *
       What went with it is the one case on this screen where a place and a row
       number parted: searching narrowed the view without re-ranking, so the
       seventh stood alone reading „7".
     *
       **Nothing on this screen holds that rule any more, and saying otherwise
       was wrong.** The first version of this comment sent the reader to
       data/derive.test.ts, and a review showed why that cannot be: `rankingFor`
       now hands back exactly what `withPlaces` made, and `withPlaces` numbers
       from one with nothing skipped (PDL P12), so in that model a place and a
       row cannot differ. A test over the ladder cannot guard a table that
       counts its own rows. Where the rule is still alive and still guarded is
       the awards on a profile, which lift one row out of a standing and keep
       the place it held (pages/profile/awards.ts, and the assertion on `[2, 3]`
       in pages/profile/profile.test.tsx). */
    renderAt(`/sr/tabela?sezona=${String(inLeague(2020))}`)

    /* Waited for, and that is not a formality. Written without it this test
       passed while a search box was put back on the screen: the standing is
       fetched, so nothing at all is drawn on the first tick and „there is no
       search here" is true of an empty page. An absence asserted before the
       thing exists is not an assertion. */
    await screen.findByRole('table')

    /* Asked of the row of filters and not of the document. Over the whole page
       this fails on a search box put into the shared header, which is a control
       this screen has nothing to do with: a guard that goes off at somebody
       else's work is one that gets loosened rather than heeded. */
    const filters = within(must(document.querySelector('.rankings__filters'), 'the row of filters'))

    expect(filters.queryByRole('searchbox')).not.toBeInTheDocument()
    expect(filters.queryByLabelText('Pretraga')).not.toBeInTheDocument()
    /* Both words and not only the first. The label is what a reader hears and
       the placeholder is what the box suggests typing; leaving one behind
       leaves the next person to put the box back a sentence already written. */
    expect(Object.keys(sr.rankings)).not.toContain('search')
    expect(Object.keys(sr.rankings)).not.toContain('searchPlaceholder')
  })

  it('writes the women\'s bands with the letter of the language, and the men\'s with M in both', async () => {
    /* Owner, 18.10.2026: `Ž 40-54` in Serbian, `F 40-54` in English, `M 40-54` in both. Both
       sexes are drawn in both languages, so a letter that is right for one sex or one language
       only is not enough to pass; and the address of the woman's chip is her code, `Ž40-54`,
       whatever the language reads. */
    const user = setupUser()
    const season = String(inLeague(2020))

    for (const [path, dictionary, mark] of [
      [`/sr/tabela?sezona=${season}&pol=z`, sr, 'Ž'],
      [`/en/tabela?sezona=${season}&pol=z`, en, 'F'],
    ] as const) {
      const { router } = renderAt(path)
      const chips = within(await screen.findByRole('group', { name: dictionary.rankings.categoryFilter }))

      await user.click(chips.getByRole('button', { name: `${mark} 25-39` }))

      expect(new URLSearchParams(router.state.location.search).get('kategorija')).toBe('Ž25-39')
      expect(chips.queryByRole('button', { name: 'Ž25-39' })).toBeNull()
      expect(chips.queryByRole('button', { name: 'F25-39' })).toBeNull()

      cleanup()
    }

    renderAt(`/en/tabela?sezona=${season}`)

    const men = within(await screen.findByRole('group', { name: en.rankings.categoryFilter }))

    expect(men.getByRole('button', { name: 'M 40-54' })).toBeVisible()
    expect(men.queryByRole('button', { name: 'F 40-54' })).toBeNull()
  })

  it('writes the category of every row of the table with the space after the letter of the gender', async () => {
    /* The cell and not only the chip above the table (owner, 18.10.2026): the chip is drawn from
       the code and the cell from the member, in two places, and either could keep the old
       spelling or show the code itself. The column is found by its head, and every cell in it is
       held whole. */
    renderAt(`/sr/tabela?sezona=${String(inLeague(2020))}`)

    const table = await screen.findByRole('table')
    const column = within(table)
      .getAllByRole('columnheader')
      .findIndex((one) => one.textContent === 'Kat.')

    expect(column, 'the table has no column of categories').toBeGreaterThan(-1)

    const cells = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => at(within(row).getAllByRole('cell'), column))
    const said = cells.map((one) => must(one.textContent, 'text'))

    expect(said.length).toBeGreaterThan(1)
    /* And on one line (`styles/table.css`, `.table__category`): the rule says nowrap and the
       cell has to carry it, which is the half that neither the sheet nor the text can say. */
    expect(cells.filter((one) => !one.classList.contains('table__category'))).toEqual([])
    expect(said.filter((one) => /^M (24-|25-39|40-54|55\+)$/.test(one)).length).toBeGreaterThan(0)
    expect(said.filter((one) => !/^(M (24-|25-39|40-54|55\+)|Početnici)$/.test(one))).toEqual([])
  })

  it('names the beginners by their word, on the buttons and in the table alike', async () => {
    /* The category the league keeps as `M R` is read as „Početnici" wherever a
       visitor meets it (owner, 11.08.2026: „Tako neka se zovu od sada svuda").
       The code is what the filter and the address are written with, and it never
       reaches the screen.

       Both places are held here, because they were not the same for a while: the
       table was translated and the row of buttons above it was not, so one screen
       called one category two things. */
    const user = setupUser()
    renderAt(`/sr/tabela?sezona=${String(inLeague(2020))}`)

    const categories = within(await screen.findByRole('group', { name: 'Kategorija' }))

    expect(categories.getByRole('button', { name: 'Početnici' })).toBeVisible()
    expect(categories.queryByRole('button', { name: 'M R' })).toBeNull()

    /* And pressing it filters, so the word on the button and the code behind it
       are the same category and not two. */
    await user.click(categories.getByRole('button', { name: 'Početnici' }))

    expect(categories.getByRole('button', { name: 'Početnici' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('says which category is being read, and says it in the buttons themselves', async () => {
    /* Chosen by pressing one rather than out of a list that opens (owner,
       11.08.2026). Which one is on is said by `aria-pressed` and not by colour
       alone, because a row of buttons where the chosen one is merely darker
       says nothing to anybody who cannot see it (WCAG 2.2 SC 1.4.1). */
    const user = setupUser()
    const { router } = renderAt(`/sr/tabela?sezona=${String(inLeague(2020))}`)

    const categories = within(await screen.findByRole('group', { name: 'Kategorija' }))
    expect(categories.getByRole('button', { name: 'Sve' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await user.click(categories.getByRole('button', { name: 'M 40-54' }))

    expect(categories.getByRole('button', { name: 'M 40-54' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(new URLSearchParams(router.state.location.search).get('kategorija')).toBe('M40-54')
    expect(categories.getByRole('button', { name: 'Sve' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('says so when a filter leaves nothing', async () => {
    /* A category chosen and then a season moved to, which is the way a reader
       actually empties this table: the category stays in the address while the
       field changes under it. The chips are drawn from every member of that
       sex rather than from the ones who raced, so a band can be offered and
       hold nobody at all in the season on screen.
     *
       Which band is asked of the data rather than written down. The first
       version named `F55+`, and a review found that female codes carry a „Z"
       and not an „F": it matched nobody of either sex in any season, so the
       test would have stayed green whatever happened to the seed, and would
       have passed just as well on a category nobody has ever heard of. `must`
       is what makes this fail rather than skip if every offered band turns out
       to hold somebody. */
    const competitors = await loadResource<Competitor[]>('competitors')
    const results = await loadResource<Result[]>('results')
    const empty = must(
      categoriesOf(competitors, results, 'F', SPARSE).find(
        (code) =>
          rankingFor(competitors, results, { season: SPARSE, gender: 'F', categoryCode: code })
            .length === 0,
      ),
      'a category the chips offer and nobody raced in',
    )

    renderAt(ADDRESS(SPARSE, empty))

    expect(
      await screen.findByText('U ovoj sezoni i kategoriji nema nijednog rezultata.'),
    ).toBeVisible()

    /* And the same season without that band draws a table, so what is being
       read is the filter rather than a screen that answers this to everything. */
    cleanup()
    renderAt(ADDRESS(SPARSE))

    expect(within(await screen.findByRole('table')).getAllByRole('row').length).toBeGreaterThan(1)
  })

  it('leads from a row to the profile', async () => {
    renderAt(`/sr/tabela?sezona=${String(inLeague(2020))}`)

    const rows = within(await screen.findByRole('table')).getAllByRole('row').slice(1)
    const link = within(first(rows)).getByRole('link')

    expect(link).toHaveAttribute('href', expect.stringContaining('/sr/takmicar/'))
  })

  it('puts the member number under the name, in the same plate and never inside the link', async () => {
    /* Owner, 28.09.2026, from a screenshot of this exact row: „clanski broj treba da ide ispod
       Imena i prezimena." Before that the number stood outside `NamePlate` entirely, a sibling of
       the whole plate rather than a second line inside it, so a mutation that put it back there is
       what this asks the DOM to catch; jsdom lays nothing out, so the stylesheet cannot answer this
       and the DOM has to (`components/NamePlate.css` stacks two block children of `.plate__words`
       one under the other, and this is the same question asked of the tree instead of the sheet).

       And the number still never becomes part of what the link says: a screen reader must not read
       a member's name and his number as one word, which is why `link.contains(number)` is asked
       before anything about order. `compareDocumentPosition` sets FOLLOWING for a descendant too
       (`CLAUDE.md`, „bez izricitog !a.contains(b) tvrdnja o redosledu je tvrdnja o hijerarhiji"), so
       containment is refused first and order is asked only once containment is already false. */
    renderAt(`/sr/tabela?sezona=${String(inLeague(2020))}`)

    const rows = within(await screen.findByRole('table')).getAllByRole('row').slice(1)
    const cell = at(within(first(rows)).getAllByRole('cell'), 1)
    const link = within(cell).getByRole('link')
    const number = within(cell).getByText(/^\d+$/)
    const plateWords = must(cell.querySelector('.plate__words'), 'the words beside the circle')

    expect(plateWords.contains(number)).toBe(true)
    expect(link.contains(number)).toBe(false)
    expect(link.compareDocumentPosition(number) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    /* Independent review of PR 412: nothing above asks whether `link` and `number` actually
       carry the classes `Rankings.css` writes its two-line rule for. Dropping
       `rankings__member-name` from Rankings.tsx:269, or `rankings__member-number` from the span
       on :270, left every case in this file and in rankingsMemberRow.test.ts green: the list
       there only reads that the rule exists, and the tree above only reads where the number
       sits, never which class put it there. Not a silent difference on screen either, the review
       measured it: the anchor falls back to `display: inline` and an inherited line-height, so
       `.plate__words` grows to 41.59px against the circle's own 33.59px, 8px past the owner's
       equal-height sentence at the top of rankingsMemberRow.test.ts, on every row. */
    expect(link.className).toContain('rankings__member-name')
    expect(number.className).toContain('rankings__member-number')
  })

  /**
   * THE CIRCLE IS A WAY INTO THE PROFILE TOO, AS ON THE OTHER THREE SCREENS THAT DRAW IT.
   *
   * <p>`PDL.md`, „Odluke iz ciscenja nalaza" (02.10.2026, stavka 114): a press on the circle opens
   * the profile on the standing of a competition and on the top boards and did not here, which is
   * the plate standing outside the link while the link stood inside it.
   *
   * <p><b>It is a SECOND link, and not one link around the whole plate as on those three screens,
   * because the member number stands in the plate and must stay out of every link</b> (the case
   * above, PR 412). So the circle gets a link of its own to the same place, which is out of the
   * accessibility tree and out of the tab order: a keyboard and a screen reader meet the name's link
   * and only that one, and a finger or a mouse meets a larger target. Each half is its own case,
   * because each is one attribute and taking away either leaves the rest green.
   *
   * <p><b>Every row is asked and not the first</b>: a circle that led everywhere to the first row's
   * profile satisfies a case that reads the first row.
   */
  describe('the circle in the row', () => {
    async function theRows() {
      const user = setupUser()
      const { router } = renderAt(`/sr/tabela?sezona=${String(inLeague(2020))}`)
      const rows = within(await screen.findByRole('table')).getAllByRole('row').slice(1)

      return {
        user,
        router,
        plates: rows.map((row) => {
          const cell = at(within(row).getAllByRole('cell'), 1)

          return {
            cell,
            /* `hidden: true`, because the circle's link is out of the accessibility tree on purpose
               and the default reading would not find it. In the order of the page: the circle first. */
            links: within(cell).getAllByRole('link', { hidden: true }),
          }
        }),
      }
    }

    it('is one more link in the row, and the name keeps the other', async () => {
      const { plates } = await theRows()

      expect(plates.length).toBeGreaterThan(1)

      for (const { cell, links } of plates) {
        expect(links, 'the circle and the name').toHaveLength(2)
        expect(at(links, 0).contains(must(cell.querySelector('.portrait'), 'the circle'))).toBe(true)
        expect(at(links, 1).contains(at(links, 0))).toBe(false)
      }
    }, SLOW)

    it('opens the profile when it is pressed', async () => {
      const { user, router, plates } = await theRows()
      const { cell, links } = must(first(plates), 'the first row')

      await user.click(must(cell.querySelector('.portrait'), 'the circle'))

      await waitFor(() => {
        expect(router.state.location.pathname).toBe(at(links, 1).getAttribute('href'))
      })
    }, SLOW)

    it('leads to the profile the name leads to, in every row', async () => {
      const { plates } = await theRows()

      for (const { links } of plates) {
        expect(at(links, 0).getAttribute('href')).toBe(at(links, 1).getAttribute('href'))
      }
    }, SLOW)

    it('leaves exactly one link in the row to a screen reader', async () => {
      const { plates } = await theRows()

      for (const { cell } of plates) {
        expect(within(cell).getAllByRole('link')).toHaveLength(1)
      }
    }, SLOW)

    it('is not a stop of the Tab key, which goes to the name', async () => {
      const { user, plates } = await theRows()
      const { cell, links } = must(first(plates), 'the first row')

      /* Walked to rather than aimed at: the circle comes first in the row, so a circle that could be
         tabbed to is the first thing the walk meets in it. Bounded, so a row nobody can reach fails
         this case and does not end it by running out of the time it is given. */
      for (let pressed = 0; pressed < 80 && !cell.contains(document.activeElement); pressed++) {
        await user.tab()
      }

      expect(document.activeElement).toBe(at(links, 1))
    }, SLOW)
  })
})

/* The words on the row of filters, and the count under it (owner, 05.08.2026).
 *
 * Each of these is one string in the dictionary and each was asked for by name,
 * so each is read off the screen rather than trusted to stay: a label that goes
 * back to what it said is a change nobody would notice for a month.
 */
describe('what the filters are called', () => {
  /* The history in league seasons, because no season before 2027 is on these screens
     (`test/leagueSeasons.ts`). */
  playTheHistoryAsLeagueSeasons()

  it('keeps the gender and the season in the head, and the categories alone under it', async () => {
    /* Owner, 23.08.2026: the season goes up beside the name of the screen, in the
       shape it has on the top boards, and the two gender buttons stand in front
       of it. What is left under the heading is the categories, and they start at
       the edge of the screen rather than behind a field. The season had stood in
       front of them since 11.08.2026, and a search box stood at the end of that
       row until 31.07.2026.

       jsdom computes no layout, so what is held is the order in the markup and
       what holds what. Asked through the two groups and the field themselves
       rather than through the class of the box around them: the box is how the
       layout is built, and a screen that put the season back among the filters
       while keeping the class would have gone past a guard that only counted
       children of `.rankings__head-tool`.

       Both halves of it, because the season arriving in the head while a copy of
       it stayed among the filters reads right on the screen and is two controls
       of one purpose, which is exactly what the owner had taken apart. */
    renderAt(`/sr/tabela?sezona=${String(inLeague(2020))}`)

    await screen.findByRole('table')

    const genders = screen.getByRole('group', { name: 'BTL tabele' })
    const season = must(screen.getByLabelText('Sezona').closest('label'), 'the season field')
    const categories = screen.getByRole('group', { name: 'Kategorija' })
    const head = must(genders.parentElement, 'what holds the gender buttons')

    expect([...head.children]).toEqual([genders, season])
    expect(head.contains(categories)).toBe(false)

    const row = must(document.querySelector('.rankings__filters'), 'the row of filters')
    const named = [...row.children].map((one) => one.querySelector('span')?.textContent ?? '')

    expect(named).toEqual(['Kategorija'])
  })

  it('names the category in full, and offers all of them as Sve', async () => {
    renderAt(`/sr/tabela?sezona=${String(inLeague(2019))}`)

    const categories = within(await screen.findByRole('group', { name: 'Kategorija' }))

    /* Written out on the control and short in the table, which is the whole of
       the decision: both are on this screen at once. */
    expect(screen.getByRole('columnheader', { name: 'Kat.' })).toBeInTheDocument()
    expect(categories.getAllByRole('button').map((one) => one.textContent)[0]).toBe('Sve')
  })

  it('counts women as takmičarke, in the case the number asks for', async () => {
    /* One, a few and many are three different words in Serbian, and the portal
       has `Intl.PluralRules` for exactly this.
     *
       Driven through the season, which is a control that is still there. It used
       to be driven through the search box, on the reasoning that no season holds
       all three counts, and that reasoning was simply wrong: 2022 holds one
       woman, 2023 holds two and 2019 holds nine. The counts are read off the
       data below rather than written out here, so a change in the seed says so
       instead of passing. */
    const user = setupUser()
    const women = (await loadResource<Competitor[]>('competitors')).filter(
      (one) => one.gender === 'F',
    )
    const results = await loadResource<Result[]>('results')
    const raced = (season: number) =>
      new Set(
        results
          .filter(
            (one) =>
              one.date.startsWith(String(season)) &&
              women.some((her) => her.memberNumber === one.memberNumber),
          )
          .map((one) => one.memberNumber),
      ).size

    renderAt(`/sr/tabela?sezona=${String(inLeague(2019))}&pol=z`)

    const count = async () => must((await screen.findByText(/takmičar/)).textContent, 'the count')
    const seasons = await screen.findByLabelText('Sezona')

    expect(await count()).toBe(`${String(raced(inLeague(2019)))} takmičarki`)

    await user.selectOptions(seasons, String(inLeague(2022)))
    expect(await count()).toBe(`${String(raced(inLeague(2022)))} takmičarka`)

    await user.selectOptions(seasons, String(inLeague(2023)))
    expect(await count()).toBe(`${String(raced(inLeague(2023)))} takmičarke`)
  })

  it('counts men as takmičari, which is the other word entirely', async () => {
    renderAt(`/sr/tabela?sezona=${String(inLeague(2019))}`)

    expect(must((await screen.findByText(/takmičar/)).textContent, 'the count')).toMatch(
      /takmičara?$/,
    )
  })
})

describe('TopBoards', () => {
  /* The history in league seasons, because no season before 2027 is on these screens
     (`test/leagueSeasons.ts`). */
  playTheHistoryAsLeagueSeasons()

  /** The day these screens are read on. Handed to the render rather than left to
   *  the real clock, so what a test works out beside a screen is worked out for
   *  the same day the screen had (PDL P11: who a season's field is drawn from
   *  depends on it). */
  const TODAY = '2026-08-04'

  /** A day of the first season, for the cases about what the page opens on and falls back to: before
   *  it the page opens on the warm-up (owner, 12.11.2026), whose own cases are in `warmUp.test.tsx`. */
  const IN_THE_SEASON = '2027-03-01'

  /** The board with the given heading, looked up the way a screen reader does:
   *  through the region the heading names. Both kinds answer to it, the ones
   *  drawn as a table and the ones drawn as a chart. */
  function board(name: string) {
    return within(screen.getByRole('region', { name }))
  }

  /* The layout the owner asked for on 04.08.2026, read top to bottom the way a
     phone reads it: two lengths, then the board that stands beside them on a
     wide screen, then the next two, and the best single races under all of it.
     Deliberately not the wide screen read strictly across each row, because a
     board on the right spans two rows on the left and belongs to neither
     (TopBoards.tsx).

     Ten, not eleven. The best team went off this page: the teams have a page of
     their own, and a standing of teams belongs there. */
  const BOARDS = [
    'Najviše ultramaratona',
    'Najviše maratona',
    'Najviše kilometara',
    'Najviše dužih trka',
    'Najviše polumaratona',
    'Najduže na stazi',
    'Najviše kraćih trka',
    'Najbolji napredak',
    'Najbolji trkački parovi',
    'Najbolji pojedinačni rezultati',
  ]

  it('carries the ten boards in the order the owner laid them out', async () => {
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

    expect(await screen.findByRole('heading', { level: 1, name: 'Top liste' })).toBeVisible()

    const shown = screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent)

    expect(shown).toEqual(BOARDS)
  })

  it('leaves the best team to the page the teams have of their own', async () => {
    /* Owner, 04.08.2026: "Top timove ne prezentovati uopšte, jer timovi imaju
       svoju zasebnu stranu." It is still one of the lists of the article „Top liste" and
       still worked out; it is not drawn here. */
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

    await screen.findByRole('heading', { level: 1, name: 'Top liste' })

    expect(screen.queryByRole('region', { name: 'Najbolji tim' })).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Članova' })).not.toBeInTheDocument()
  })

  it('says which place every column stands in, since an ol cannot', async () => {
    /* The place is said in words, because a chart is not a table and has no
       column to carry it. What this holds is that every column says one, that
       it is the one the board gave, and that it stands with the right name.

       It does not hold that the chart reads the place rather than counting its
       own rows: every board here is drawn whole from the top, so on this screen
       the two agree column for column and no test could tell them apart. Where
       they part is the standing under a search, and that is where the rule is
       guarded (`keeps the real place when the search narrows the table`).

       Until 11.08.2026 they parted here too: the last two of the longer races
       of 2016 are level down to the member number, which made them a shared
       ninth place and this test read 9, 9. There is no shared place any more
       (PDL P12), so the lower member number takes the ninth and the other the
       tenth.

       The day is handed to the screen and used here as well, so both sides are reading
       one day (PDL P11).

       **The field is the answer itself since 21.09.2026.** `fieldFor` stood here, narrowing
       the list to members whose fee was standing; `/api/competitors` does not answer for the
       others at all (owner, 13.09.2026), so the screen and this case are handed the same list
       without either of them narrowing anything. */
    const [competitors, results] = await Promise.all([
      loadResource<Competitor[]>('competitors'),
      loadResource<Result[]>('results'),
    ])
    const ranked = topByCategory(competitors, results, inLeague(2016), 'long', 10)

    expect(ranked.map((row) => row.position).slice(-2)).toEqual([9, 10])

    renderAt(`/sr/top-liste?sezona=${String(inLeague(2016))}`, 'visitor', null, undefined, TODAY)
    await screen.findByRole('heading', { level: 1, name: 'Top liste' })

    const columns = board('Najviše dužih trka').getAllByRole('listitem')

    expect(columns).toHaveLength(ranked.length)

    columns.forEach((column, index) => {
      const row = at(ranked, index)

      expect(must(column.textContent, 'stubac')).toContain(`${row.position}. mesto`)
      expect(column).toHaveTextContent(`${row.competitor.firstName} ${row.competitor.lastName}`)
    })
  })

  it('puts the heading of a chart before the chart, and draws it under it', async () => {
    /* The gold band is drawn at the foot of a chart, where the old portal had it,
       and a heading that comes after its own content is a heading nobody can jump
       to: a reader landing on "Najviše maratona" would find the next board's
       columns under it. It is first in the markup and last on the screen, which
       is what `order` in the stylesheet is for. */
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

    await screen.findByRole('heading', { level: 1, name: 'Top liste' })

    const region = screen.getByRole('region', { name: 'Najviše maratona' })
    const heading = within(region).getByRole('heading', { level: 2 })
    const columns = within(region).getByRole('list')

    expect(
      heading.compareDocumentPosition(columns) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    // And the stylesheet is what puts it back at the foot.
    const css = readFileSync(join(process.cwd(), 'src/components/ColumnChart.css'), 'utf-8')
    const band = css.slice(css.indexOf('.colchart__caption {'))

    expect(band.slice(0, band.indexOf('}'))).toMatch(/order:\s*1/)
  })

  it('draws the five lengths as charts, ten columns at the most', async () => {
    /* Owner, 04.08.2026: "poslednjih 5 vidžeta uradi grafikone kao sa naslovne
       strane... bez rotiranja (jer će svaki imati svoj prikaz)". So each of the
       five stands still and keeps its own widget, and none of them is a table
       any more. */
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

    await screen.findByRole('heading', { level: 1, name: 'Top liste' })

    for (const name of [
      'Najviše kraćih trka',
      'Najviše dužih trka',
      'Najviše polumaratona',
      'Najviše maratona',
      'Najviše ultramaratona',
    ]) {
      const columns = board(name).getAllByRole('listitem')

      expect(columns.length).toBeGreaterThan(0)
      expect(columns.length).toBeLessThanOrEqual(10)
      expect(board(name).queryByRole('table')).not.toBeInTheDocument()
      // Nothing turns here, so there is no control to stop it either.
      expect(board(name).queryByRole('button')).not.toBeInTheDocument()
      /* And no room kept for the one it does not have. The band across the top
         of the chart is for the pause disc; on a board it was fifty empty pixels
         over the bars, which is the whole of the owner's sixth note on
         04.08.2026: "gornji deo widgeta je neiskorišćen". The room is asked for
         by the class, so the class is what says whether it was asked for: put on
         every chart, the band comes back on all six boards and nothing else on
         the portal changes. */
      expect(screen.getByRole('region', { name })).not.toHaveClass('colchart--control')
    }
  })

  it('puts the tallest column first and the number inside every bar', async () => {
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

    await screen.findByRole('heading', { level: 1, name: 'Top liste' })

    const counts = board('Najviše kraćih trka').getAllByRole('listitem').map(countIn)

    expect(counts.length).toBeGreaterThan(1)
    expect([...counts].sort((left, right) => right - left)).toEqual(counts)
  })

  it('leads from a column of a chart to the profile behind it', async () => {
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

    await screen.findByRole('heading', { level: 1, name: 'Top liste' })

    const columns = board('Najviše polumaratona').getAllByRole('listitem')

    expect(within(first(columns)).getByRole('link')).toHaveAttribute(
      'href',
      expect.stringContaining('/sr/takmicar/'),
    )
  })

  it('says so on a chart that the season leaves empty', async () => {
    // 2012 has two results in it, and neither of them is a marathon.
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2012))}`)

    expect(await screen.findByRole('heading', { level: 2, name: 'Najviše maratona' })).toBeVisible()
    expect(
      board('Najviše maratona').getByText('U ovoj sezoni nema nijednog rezultata.'),
    ).toBeVisible()
    expect(board('Najviše maratona').queryAllByRole('listitem')).toHaveLength(0)
  })

  it('ranks the single races by the points of one result, and shows the whole of it', async () => {
    /* Owner, 04.08.2026: the board carried the event and the points, which says
       what it ranks by and nothing about the race that earned it. A reader
       looking at the ten best runs of a season wants to see what they were, so
       the whole result is here, which is also why this board takes the whole
       width of the page. */
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

    await screen.findByRole('table', { name: 'Najbolji pojedinačni rezultati' })
    const races = board('Najbolji pojedinačni rezultati')

    expect(races.getAllByRole('columnheader').map((one) => one.textContent)).toEqual([
      '#',
      'Član',
      'Trka',
      'd (km)',
      '+ (m)',
      '− (m)',
      'Vreme',
      'Bodovi',
    ])

    const points = races.getAllByRole('row').slice(1).map(lastNumberIn)

    expect([...points].sort((left, right) => right - left)).toEqual(points)

    /* And every row says the race it is, not merely eight things that look like
       a race. Each is looked up in the record by the points it was ranked on,
       and the five columns after the name are read back off it: a column drawn
       from the wrong field, or two of them changed places, is eight cells that
       are all filled and all plausible. */
    const record = await racesOf(inLeague(2019))
    const rows = races.getAllByRole('row').slice(1)

    expect(rows.length).toBeGreaterThan(1)

    for (const row of rows) {
      const cells = within(row).getAllByRole('cell')

      expect(cells).toHaveLength(8)
      const points = must(last(cells).textContent, 'the points of the row')

      /* Through `must`, so a row whose points match no result in the season says
         so: left to itself the lookup arrives as undefined and the failure reads
         "undefined is not iterable", which names neither the row nor the season. */
      expect(must(record.get(points), `the races worth ${points} points`)).toContainEqual(
        cells.map((cell) => cell.textContent).slice(2, 7),
      )
    }
  })

  it('names the race a runner ran, not the event it was run at', async () => {
    /* Owner, 23.08.2026, about the lists of results: „treba da se prikazuju nazivi
       trka na kojima je čovek učestvovao, a ne događaja", and on 24.08.2026 about
       this board, which was not in the list when that was decided: „treba da bude
       naziv trke onda". Until then it printed the event, so an event with nine
       races on one morning was nine rows of one text.

       Served rather than read, and that is the point of the round: a race opens
       under the name of its event and only a hand parts them (owner, 23.08.2026),
       so in the generated data the two agree on every one of the best results of
       every season, measured. Read off the file as it is, this test passes just as
       well with the event in the column, which is a test that cannot fail. One
       record is given a race renamed by hand, which is the case the column exists
       for. */
    const served = globalThis.fetch
    const best = 1816
    const own = 'Sri Chinmoy Šamorin, 125 km'

    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const answer = await served(input, init)

      if (!String(input).endsWith('/api/results')) {
        return answer
      }

      const results: Result[] = await answer.json()

      return new Response(
        JSON.stringify(results.map((one) => (one.id === best ? { ...one, raceName: own } : one))),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    })

    try {
      renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

      await screen.findByRole('table', { name: 'Najbolji pojedinačni rezultati' })
      const races = board('Najbolji pojedinačni rezultati')

      expect(races.getByText(own)).toBeVisible()
      /* Exactly, so the event's own name standing alone in that cell is what
         fails here rather than the row simply being found twice. */
      expect(races.queryByText('Sri Chinmoy Šamorin')).toBeNull()
    } finally {
      vi.stubGlobal('fetch', served)
    }
  })

  it('keeps four columns on a telephone, the way the standing does', async () => {
    /* Eight columns in 360 pixels is 211 pixels of sideways scroll inside the
       card, which is the thing PDL P12 forbids in as many words: what a phone
       keeps is the place, the name, one column of its own and the measure. The
       columns are marked rather than dropped, so the head and the body cannot
       disagree about which went. */
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

    await screen.findByRole('table', { name: 'Najbolji pojedinačni rezultati' })
    const races = board('Najbolji pojedinačni rezultati')

    const onPhone = (row: HTMLElement, role: 'columnheader' | 'cell') =>
      within(row)
        .getAllByRole(role)
        .map((one, index) => ({ index, hidden: one.className.includes('table__hide-phone') }))
        .filter((one) => !one.hidden)
        .map((one) => one.index)

    const rows = races.getAllByRole('row')
    const kept = onPhone(at(rows, 0), 'columnheader')

    expect(
      within(at(rows, 0))
        .getAllByRole('columnheader')
        .filter((_, index) => kept.includes(index))
        .map((one) => one.textContent),
    ).toEqual(['#', 'Član', 'Trka', 'Bodovi'])

    /* The same columns, not merely the same number of them. Counted, the
       distance could hide while the race stayed and the heading "Trka" would sit
       over a figure: four columns either way, and nothing would say so. */
    expect(onPhone(at(rows, 1), 'cell')).toEqual(kept)
  })

  it('writes the measure of a board the way every measure on the portal is', async () => {
    /* Bold, and gold on the row that leads. It is the last column of every board
       and it lost both when the boards learned to carry more than one column;
       the Top liste were then the one place on the portal where the number a
       table ranks by looked like any other number. */
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

    await screen.findByRole('table', { name: 'Najviše kilometara' })

    for (const name of ['Najviše kilometara', 'Najduže na stazi', 'Najbolji pojedinačni rezultati']) {
      const rows = board(name).getAllByRole('row').slice(1)
      const cells = within(at(rows, 0)).getAllByRole('cell')

      expect(last(cells).className).toContain('table__points')
      /* And nothing before it claims to be the measure. */
      expect(cells.slice(0, -1).filter((one) => one.className.includes('table__points'))).toEqual([])
    }
  })

  it('carries the season in the address only while it is not the one it opens on', async () => {
    /* The shared control, as on the teams and on a profile (its own reasoning is
       in SeasonPicker.tsx). This screen used to write the year every time, so an
       address named the season it was already showing; the boards drew the same
       thing either way, and it is the one behaviour that changed when the copy
       of this control here was given up for the shared one. */
    const user = setupUser()
    const { router } = renderAt('/sr/top-liste', 'visitor', null, undefined, '2026-06-01')

    const season = selectElement(await screen.findByLabelText('Sezona'))
    const opens = season.value

    expect(router.state.location.search).toBe('')

    await user.selectOptions(season, String(inLeague(2019)))
    expect(router.state.location.search).toBe(`?sezona=${String(inLeague(2019))}`)

    await user.selectOptions(season, opens)
    expect(router.state.location.search).toBe('')
    /* And the boards are of that season either way. */
    expect(selectElement(screen.getByLabelText('Sezona')).value).toBe(opens)
  })

  it('offers the seasons that have results, and never all of them at once', async () => {
    /* A board of a season is a ladder of that season, so "all of them" is not a
       thing it can show. The shared control offers it only where nothing is
       handed in as the default, and this screen hands one in. */
    renderAt('/sr/top-liste', 'visitor', null, undefined, '2026-06-01')

    const season = selectElement(await screen.findByLabelText('Sezona', {}, { timeout: HALF }))

    expect(within(season).queryByRole('option', { name: 'Sve' })).not.toBeInTheDocument()
    expect(within(season).getAllByRole('option').length).toBeGreaterThan(3)
    /* And none before the league's first, although the history this describe is served
       holds a full 2026 (owner, 10.10.2026: „Ne postoje obracuni liga" before 2027). */
    expect(
      within(season)
        .getAllByRole('option')
        .map((option) => Number(option.textContent))
        .filter((year) => year < 2027),
      'a season before the league is on offer',
    ).toEqual([])
  })

  it.each(['2019', '2026'])('ignores an address that names a season before the league, %s', async (named) => {
    /* The same case the table has (`Rankings`, „ignores an address that names a season before the
       league"), for the page that was changed with it: `?sezona=2019` is held against what the
       control offers (`offeredSeason`), so the boards under it are of the season it says, 2027, and
       not of one it cannot name. Read as the address says it (`Number(seasonParam)`) the control
       falls to no selection at all and the boards are drawn for 2019, so what is asked is both: the
       value of the control and the rows under it.

       **Two seasons, because one of them can hide the fault.** The history this describe serves
       begins in 2026, so 2019 has nothing in it and the boards under it are empty either way: only
       the control tells the two apart. 2026 is the season the floor exists to keep off, and it is
       full: the boards under it are not empty if the address is believed.

       **Read on a day of the season**, because before it the page opens on the warm-up (owner,
       12.11.2026), and that fallback is held in `pages/warmUp.test.tsx`. */
    renderAt(`/sr/top-liste?sezona=${named}`, 'visitor', null, undefined, IN_THE_SEASON)

    expect(selectElement(await screen.findByLabelText('Sezona', {}, { timeout: HALF })).value).toBe('2027')
    expect(board('Najviše kilometara').queryAllByRole('row').slice(1)).toEqual([])
    expect(board('Najduže na stazi').queryAllByRole('row').slice(1)).toEqual([])
  }, SLOW)

  it('tells the stylesheet how many characters the longest number in it is', async () => {
    /* The circle in a bar is as wide as that (owner, 05.08.2026: it has to be a
       circle, and a circle holding two decimals is wider than one holding a
       count of races). The width is worked out in the stylesheet from this one
       number, so without it every circle falls back to the small disc and the
       longest numbers stand half on the bare bar again.

       Both levels of a bar count, because both carry a number, and the lower one
       carries the season before. Which of the two runs longer is a fact about
       the season and not about the chart: in 2013 it is the gain, at six
       characters against five. So what this holds is that the number handed to
       the stylesheet is the longest thing actually drawn on the board; that both
       levels are counted is held on a chart written for it, in
       pages/home/widgets.test.tsx, because no season in the record has the lower
       level longer than the upper one. */
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2013))}`)

    const board = must(
      (await screen.findByRole('heading', { level: 2, name: 'Najbolji napredak' })).closest(
        'section',
      ),
      'the board of best progress',
    )
    const longest = Math.max(
      ...within(board)
        .getAllByRole('listitem')
        .flatMap((column) =>
          ['Prethodna sezona', 'Prirast'].map((level) => writtenIn(column, level).length),
        ),
    )

    expect(longest).toBeGreaterThan(4)
    expect(board.style.getPropertyValue('--count-chars')).toBe(String(longest))

    /* And a board of race counts asks for far less, or every chart on the portal
       would carry the widest circle any of them needs. */
    const races = must(
      (await screen.findByRole('heading', { level: 2, name: 'Najviše maratona' })).closest(
        'section',
      ),
      'a board of race counts',
    )

    expect(Number(races.style.getPropertyValue('--count-chars'))).toBeLessThan(longest)
  })

  it('writes the whole surname, on its own line, on the boards that read like the standing', async () => {
    /* **Owner, 07.09.2026:** „Zasto se ovde nije nasao krug a onda ime i prezime u dva reda?",
       asked of „Najvise kilometara". His sentence that morning had put these boards with the
       standing of a competition („Tako bi trebalo da izgledaju i top liste Najvise kilometara,
       Najduze na stazi…"), and „u tabelama jedan" was about the two he named as additions, the
       main standing and the best single races.
     *
       **This replaces the guard over the surname that gave way to an initial** (owner, 05.08.2026,
       „umesto prezimena stavi samo inicijal sa tackom"). That was written when the name and the
       figure shared one line and a long surname wrapped; with a line of its own the surname fits,
       measured in a browser: at 1280 the card is 351px, the row 64px and the board 741px, with
       „Vukićević" whole; at 360 the card is 328px, the rows 64 and 75px, the boards 741 and 831px,
       „Vukićević" whole, and the page scrolls sideways at neither width. The container query, the
       two spans and the initial are gone, and `@container` no longer appears anywhere in the
       portal.
     *
       What is held here is what a reader gets: both halves drawn, the whole surname in the page,
       and the accessible name still one name. */
    /* Read on a fixed day, the way the case about a season with no results is. It used to have
       to be the same day the case worked the field out for, because `fieldFor` narrowed the list
       by the day (review, 07.09.2026); since 21.09.2026 the answer is the field and there is
       nothing left to keep in step. */
    const TODAY = '2026-08-04'

    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`, 'visitor', null, undefined, TODAY)

    await screen.findByRole('table', { name: 'Najviše kilometara' })

    /* **Compared with the members, not with itself, and on every row** (review, 07.09.2026,
       twice). Asked as „the surname is longer than one character", the case passed while every
       surname on a board was „V.": an initial and a full stop are two characters. Asked of the
       first row only, it passed while a shortening written by **length** rather than by width left
       the leader alone and cut the nine below him, which is the first shape anybody would write and
       the one PDL names as the wrong reading.
     *
       So all ten rows of each board are read against the ten the board is ranking, in order. That
       is a second source for the name and, because the two boards rank differently below the top,
       a second source for **which board** as well: they share a leader and part company at once
       (their second places are Radoslav Milovanović and Andrija Pavlović).
     *
       The day is the one the screen is read on, and it stays that way although the field no
       longer moves with it: `fieldFor` used to drop members who were no longer active, and since
       21.09.2026 the answer itself does (owner, 13.09.2026), so the screen and this case read
       one list. The fixed day is kept because the screen reads other things off it. */
    const field = await loadResource<Competitor[]>('competitors')
    const results = await loadResource<Result[]>('results')

    for (const [name, ranked] of [
      ['Najviše kilometara', topByKilometers(field, results, inLeague(2019), 10)],
      ['Najduže na stazi', topByTimeOnCourse(field, results, inLeague(2019), 10)],
    ] as const) {
      const rows = board(name).getAllByRole('row').slice(1)

      expect(rows.length, name).toBe(ranked.length)

      for (const [index, row] of rows.entries()) {
        const who = must(at(ranked, index), `place ${index + 1} of ${name}`).competitor
        const link = within(row).getByRole('link')
        const where = `${name}, ${index + 1}.`

        expect(must(link.querySelector('.plate__given'), 'the given name').textContent, where)
          .toBe(who.firstName)
        expect(must(link.querySelector('.plate__family'), 'the surname').textContent, where)
          .toBe(who.lastName)
        /* One name to the ear, whatever the sheet does with the two lines. The circle says nothing
           (`components/Portrait.tsx` is `aria-hidden`), so the accessible name is the two halves
           with the space between them. */
        expect(link, where).toHaveAccessibleName(`${who.firstName} ${who.lastName}`)
      }
    }
  }, SLOW)

  /* Every board of the page that really is a table, asked of the drawn screen.
   *
   * **The floor under the two hand-written lists below**, and it took three rounds to write. Both
   * lists named three boards; the pairs became a fourth on 07.09.2026 and neither grew, so a cell
   * of that board could be marked as words while its heading stayed a figure, and its places could
   * be numbered from two with no gold on the leader, both with the whole gate green. A list is
   * safe when the day it goes short is the day the gate fails (`CLAUDE.md`, „Spisak u čuvaru se
   * piše zajedno sa svojim podom"), and the precedent is `pages/namePlateOnScreens.test.tsx`. */
  const tableBoards = () =>
    [...document.querySelectorAll('.boards__board')]
      .filter((one) => one.querySelector('table') !== null)
      .map((one) => must(one.querySelector('.boards__title'), 'a board title').textContent)
      .sort()

  const BOARDS_THAT_ARE_TABLES = [
    'Najbolji pojedinačni rezultati',
    'Najbolji trkački parovi',
    'Najduže na stazi',
    'Najviše kilometara',
  ]

  it('sets a figure to the right and words to the left, on every board', async () => {
    /* The shared table pushes its first three columns to the left, which is
       right for a name and wrong for a number, and on two of these boards the
       measure is the third column. Each cell therefore says which of the two it
       is, and the head says the same as the body under it: a heading over its
       column and the figures under it drifting apart is the one thing a reader
       sees before anything else.

       Held here because the alignment lives in a stylesheet jsdom does not
       apply. What is checked is that the marks are on the right cells, and
       goldBand.test.ts checks that the stylesheet still does something with
       them. */
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

    await screen.findByRole('table', { name: 'Najbolji pojedinačni rezultati' })

    /* Which cells of which board carry a figure and which carry words. Hand written, because it
       is the shape of each board and nothing derives it; the floor is at the end of this case,
       where the names walked here are compared with the boards the screen really draws as tables.

       The board of pairs has one column: its second line, the races they share, lives inside the
       figure's own cell rather than in a column of its own. */
    const marked = [
      ['Najviše kilometara', ['figure']],
      ['Najduže na stazi', ['figure']],
      ['Najbolji pojedinačni rezultati', ['words', 'figure', 'figure', 'figure', 'figure', 'figure']],
      ['Najbolji trkački parovi', ['figure']],
    ] as const

    for (const [name, expected] of marked) {
      const rows = board(name).getAllByRole('row')
      /* The place and the name are the shared table's own two columns and are
         set by it; what these marks are for is everything after them. */
      const setting = (one: Element) => {
        const words = one.className.includes('boards__detail')
        const figure = one.className.includes('boards__figure')

        if (words === figure) {
          throw new Error(`"${one.textContent}" says neither that it is words nor that it is a figure`)
        }

        return words ? 'words' : 'figure'
      }

      expect(within(at(rows, 0)).getAllByRole('columnheader').slice(2).map(setting)).toEqual(
        expected,
      )
      expect(within(at(rows, 1)).getAllByRole('cell').slice(2).map(setting)).toEqual(expected)
    }

    /* **And the list this loop walks is every board that is a table**, in both directions
        (review, 07.09.2026). Written as „each of these names is in the constant" it was one way
        only: a fifth board added to the constant to quiet the other guard would never reach this
        loop, and its column of figures could be laid out as words with the gate green. */
    expect(marked.map(([name]) => name).sort()).toEqual(BOARDS_THAT_ARE_TABLES)
    expect(tableBoards()).toEqual(BOARDS_THAT_ARE_TABLES)
  })

  it('marks the leader of a board and nobody else', async () => {
    /* Owner, 04.08.2026: "Nagrade se i dodeljuju samo najboljima." The standing
       still gilds three, because three is its podium; a Top lista gilds one. */
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

    await screen.findByRole('table', { name: 'Najviše kilometara' })

    /* **Every board that is a table**, and the list is checked against the screen below: until
       07.09.2026 this named three by hand, the pairs became a fourth, and its places could be
       numbered from two with no gold on the leader while the gate stayed green (review). */
    expect(tableBoards()).toEqual(BOARDS_THAT_ARE_TABLES)

    for (const name of BOARDS_THAT_ARE_TABLES) {
      const rows = board(name).getAllByRole('row').slice(1)
      /* Read off the place written in the row rather than counted, because a
         shared first place is two rows and both of them won: counting one would
         be a test that fails on correct data. None of these boards has a
         tie at the top today, and none of them is promised not to. */
      const leading = (row: HTMLElement) => first(within(row).getAllByRole('cell')).textContent

      /* More than one, so „the leader and nobody else" has somebody to be nobody. The board of
         pairs carries two rows and the other three carry ten. */
      expect(rows.length).toBeGreaterThan(1)
      expect(rows.filter((row) => row.className === 'podium').map(leading)).toEqual(
        rows.filter((row) => leading(row) === '1').map(leading),
      )
      expect(first(rows).className).toBe('podium')
    }
  })

  it('shows the time on the course in the shape the owner asked for', async () => {
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

    const rows = (await screen.findAllByRole('row')).length

    expect(rows).toBeGreaterThan(0)
    expect(board('Najduže na stazi').getAllByText(TIME_ON_COURSE).length).toBe(10)
  })

  it('ranks the pairs of a season, and stands empty in a season that has none', async () => {
    /* **This case said the opposite until 07.09.2026**, and it was right until then: a pair is made
       by two people confirming each other, nothing in the data said who had, and an invented pair
       would have been worse than an empty board. The owner then asked to see the shape: „Izmokuj mi
       podatke za neki fiktivni par da mogu da vidim kako to izgleda", „neka dva para". Two pairs are
       now mocked in `src/test/mock/pairs.json`, and both of them are two members who really do share
       races in the mocked results, so the figures are derived and not written by hand.

       **Both halves are still here**, because only one of them changed: a season the pairs were
       formed for has a table, and a season they were not formed for still says the sentence. Without
       the second half the empty board would have no case at all, and the sentence it stands on could
       be deleted with the whole gate green. */
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

    await screen.findByRole('heading', { level: 2, name: 'Najbolji trkački parovi' })

    const pairs = board('Najbolji trkački parovi')
    const rows = pairs.getAllByRole('row').slice(1)

    expect(rows.length).toBe(2)

    /* **The order is the ladder's, and the mocked file is written to prove it** (review,
       07.09.2026). The weaker pair is listed **first** in `src/test/mock/pairs.json` and holds the
       lower first member number, which is what `withPlaces` ends every board on. So neither the
       order of the file nor that last rung can produce this order: only the points can. */
    expect(within(at(rows, 0)).getByText('Milovanović')).toBeVisible()
    expect(within(at(rows, 1)).getByText('Đurišić')).toBeVisible()

    /* The number under the points, which the owner asked for on 04.08.2026 and which nothing drew
       until now: their points together, and under them the races they share. The second pair ran
       **more** races for **fewer** points, so neither figure can stand in for the other. */
    expect(within(at(rows, 0)).getByText('546,05')).toBeVisible()
    expect(within(at(rows, 0)).getByText('13 zajedničkih trka')).toBeVisible()
    expect(within(at(rows, 1)).getByText('472,78')).toBeVisible()
    expect(within(at(rows, 1)).getByText('21 zajednička trka')).toBeVisible()

    cleanup()

    /* And a season nobody paired up for: the sentence, and no table at all. The sentence is about
       **this season** and not about the database, which is what it said until 07.09.2026 and what
       it could no longer say once another season had a table (review). */
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2018))}`)

    await screen.findByRole('heading', { level: 2, name: 'Najbolji trkački parovi' })

    const none = board('Najbolji trkački parovi')

    expect(none.getByText(/nijedan trkački par još nema zajedničku trku/)).toBeVisible()
    expect(none.queryByRole('table')).not.toBeInTheDocument()
  }, SLOW)

  it('draws five pairs and no more, however many there are', async () => {
    /* PDL, 07.09.2026: „Kod parova stoje dve sličice jedna ispod druge… **Ima mesta jer se
       prikazuje pet parova, ne deset.**" The whole shape rests on that number, and with two mocked
       pairs nothing on any screen could see it: a review swapped the board's limit for the general
       ten and the gate stayed green.

       **So the file is served rather than changed** (the precedent is `pages/adminEventKind.test.tsx`
       and three others): six pairs go over the wire for this one case, the two that ship stay as
       they are, and the cut is measured. Every one of the six is a real mixed pair out of the
       mocked results with at least one race in common, so the board has something to rank. */
    const served = globalThis.fetch
    const six = [
      ['000009', '000020'],
      ['000014', '000030'],
      ['000008', '000018'],
      ['000006', '000028'],
      ['000027', '000029'],
      ['000007', '000015'],
    ].map(([one, two], index) => ({
      id: `probe-${index}`,
      season: inLeague(2019),
      memberNumbers: [one, two],
      since: `${String(inLeague(2018))}-12-01`,
    }))

    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes('/api/pairs')
        ? new Response(JSON.stringify(six), { headers: { 'content-type': 'application/json' } })
        : served(input, init),
    )

    try {
      renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

      await screen.findByRole('table', { name: 'Najbolji trkački parovi' })

      const rows = within(screen.getByRole('table', { name: 'Najbolji trkački parovi' }))
        .getAllByRole('row')
        .slice(1)

      expect(rows.length, 'the board of pairs is cut somewhere other than five').toBe(5)
      /* And the cut is the board's and not the length of this setup (review, 07.09.2026): take one
         pair out of the six above and the board draws five whatever the limit says, so the case
         would go on passing with the limit gone. */
      expect(rows.length, 'the setup is no longer longer than the cut').toBeLessThan(six.length)
    } finally {
      /* Put back what stood before, and not `vi.unstubAllGlobals`: this suite serves the mocked
         files through a stub of its own, and unstubbing reverts to the one that stood before that
         (`pages/publicData.test.tsx` records the same). */
      vi.stubGlobal('fetch', served)
    }
  }, SLOW)

  it('draws the progress as one bar of two levels, the season before under the gain', async () => {
    /* Owner, 04.08.2026: "svaki stubac ima dva nivoa: manje istaknut niži iz
       prethodne godine, u koji je upisan skor iz prethodne sezone, i više
       istaknut gornji za tekuću godinu, u koji je upisan prirast."

       Both numbers are read, in that order, and each says what it is: two
       figures in one bar with nothing to tell them apart are not a fact anybody
       can use.

       Rounded to whole points for a day, on the same owner's word, and then to
       two decimals on his next one: "neka vrednosti BTL poena u krugovima budu
       zaokružene na dve decimale. Ovako je neprecizno." The second is what
       stands, and it is what the portal writes everywhere else. */
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

    await screen.findByRole('heading', { level: 2, name: 'Najbolji napredak' })

    const columns = board('Najbolji napredak').getAllByRole('listitem')

    /* Five, not ten (owner, 04.08.2026). */
    expect(columns.length).toBeGreaterThan(1)
    expect(columns.length).toBeLessThanOrEqual(5)
    expect(board('Najbolji napredak').queryByRole('table')).not.toBeInTheDocument()

    for (const column of columns) {
      const previous = levelIn(column, 'Prethodna sezona')
      const gain = levelIn(column, 'Prirast')

      /* A whole point is not what a BTL point is: two people a quarter of a
         point apart both read the same number. */
      for (const name of ['Prethodna sezona', 'Prirast']) {
        expect(writtenIn(column, name)).toMatch(/^[\d.]+,\d{2}$/)
      }

      expect(gain).toBeGreaterThan(0)
      /* The drawing agrees with the two numbers written in it. Read off the
         height each level asks for, because that is the only place the
         arithmetic goes: the levels are laid out entirely from it. The whole
         column is this season, so the two of them are the bar between them and
         the lower one is the share the season before was of it. */
      const under = shareOf(column, 'Prethodna sezona')
      const over = shareOf(column, 'Prirast')

      expect(under + over).toBeCloseTo(100, 6)
      expect(under).toBeCloseTo((previous / (previous + gain)) * 100, 0)
      expect(over).toBeGreaterThan(0)
    }
  })

  it('ranks the progress by the gain, tallest first', async () => {
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

    await screen.findByRole('heading', { level: 2, name: 'Najbolji napredak' })

    const gains = board('Najbolji napredak')
      .getAllByRole('listitem')
      .map((column) => levelIn(column, 'Prirast'))

    expect(gains.length).toBeGreaterThan(1)
    expect(gains.some((gain) => Number.isNaN(gain))).toBe(false)
    expect([...gains].sort((left, right) => right - left)).toEqual(gains)
  })

  it('leaves out whoever did not race the season before', async () => {
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

    await screen.findByRole('heading', { level: 2, name: 'Najbolji napredak' })

    /* Miloje Stanojlović scored the second most points of 2019 and ran nothing
       in 2018. Counting the season he was not there as a zero would make his
       whole score a gain and put him at the top of a board about improvement,
       which is the one thing a board about improvement must not do (PDL P12,
       30.07.2026). He is on the boards that measure the season itself. */
    expect(board('Najbolji napredak').queryByText('Miloje Stanojlović')).not.toBeInTheDocument()
    /* By the name the link carries rather than by the words on the screen: on this board the
       given name and the surname are two elements, one under the other, so the whole name is the
       accessible name rather than one run of text. */
    expect(
      board('Najviše kilometara').getByRole('link', { name: 'Miloje Stanojlović' }),
    ).toBeVisible()
  })

  it('stands the progress board empty for a season nobody has a season before', async () => {
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2012))}`)

    await screen.findByRole('heading', { level: 2, name: 'Najbolji napredak' })
    const progress = board('Najbolji napredak')

    /* 2012 of the history comes after a year with no results at all (2011), so
       there is nothing to measure a gain against and the board says which rules
       left it empty. It was 2010, the first season of the history, until
       16.10.2026; moved into league seasons that one is 2026, which no seasonal
       view offers (`test/leagueSeasons.ts`). Both
       of them: a season in which everybody ran and nobody bettered their total
       is just as empty, and a sentence naming only the first tells that season
       that nobody ran (PDL P12, 30.07.2026). */
    expect(progress.getByText(/niko nije popravio zbir bodova iz prethodne sezone/)).toBeVisible()
    expect(progress.queryAllByRole('listitem')).toHaveLength(0)
  })

  it('leads from every name to the profile behind it', async () => {
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

    await screen.findByRole('table', { name: 'Najviše kilometara' })
    // The first row of the board, which is the second row of the table.
    const top = at(board('Najviše kilometara').getAllByRole('row'), 1)

    expect(within(top).getByRole('link')).toHaveAttribute(
      'href',
      expect.stringContaining('/sr/takmicar/'),
    )
  })

  it('opens on a season of its own, and changes every board with one filter', async () => {
    const user = setupUser()
    renderAt('/sr/top-liste', 'visitor', null, undefined, IN_THE_SEASON)

    const season = await screen.findByLabelText('Sezona', {}, { timeout: HALF })
    /* No season in the address, so the page opens on the first season of the league
       on a day of it, empty as it is: nothing falls back to a fuller one (owner,
       16.10.2026). The history has nothing in 2027. Before the season it opens on the
       warm-up instead (owner, 12.11.2026, `pages/warmUp.test.tsx`). */
    expect(selectElement(season).value).toBe('2027')
    expect(board('Najviše kilometara').queryAllByRole('row').slice(1)).toEqual([])

    await user.selectOptions(season, String(inLeague(2016)))

    expect(screen.getByLabelText('Sezona')).toHaveValue(String(inLeague(2016)))
    expect(board('Najviše kilometara').getAllByRole('row').slice(1).length).toBeGreaterThan(0)
    // The one filter reaches the charts and the boards further down the page.
    expect(board('Najduže na stazi').getAllByRole('row').length).toBeGreaterThan(1)
    expect(board('Najviše kraćih trka').getAllByRole('listitem').length).toBeGreaterThan(0)
  }, SLOW)

})

/**
 * What is written on a competitor's card, apart from the letters in its circle: the name, the
 * number, the category and the town, in the order the card has them.
 *
 * **Built out of the record that was served and not read off the card**, so that the card has
 * something to disagree with. The category is the one part that is worked out and not copied, and
 * it is worked out below from the gender, the band and the first season flag of the record.
 */
function whatTheCardSays(one: Competitor): string {
  /* **The category is written out here by hand and not by `categoryLabel`**, which is the
     function the screen draws it with: an oracle that calls the subject agrees with it whatever
     it does. The letter and the two words are the dictionary's own, and the space after the
     letter is typed here (owner, 18.10.2026). */
  const word = one.gender === 'M' ? sr.category.rookieMale : sr.category.rookieFemale
  const mark = one.gender === 'M' ? sr.category.markMale : sr.category.markFemale
  const category =
    one.category === null ? '' : one.category.beginner ? word : `${mark} ${one.category.ageBand}`

  return `${one.firstName} ${one.lastName}${one.memberNumber}${category}${one.city}`
}

/** The letters in the circle of a card, or nothing where the circle is a photograph. */
function circleOf(card: HTMLElement): string {
  return must(card.querySelector('.portrait'), 'the circle of a card').textContent ?? ''
}

/**
 * Every element of the document that sets `--face-hue`, the colour a circle once took from a number.
 *
 * **Asked of every element and not of the circle** (review of PR 613): the variable is inherited, so a
 * card, a list or a row that sets it gives every circle inside it a colour while the circle's own
 * `style` stays empty, and a guard that reads only the circle's style passes over exactly that. The
 * document is walked, `html` and `body` included, and both the property and the text of the `style`
 * attribute are read, since a hue written in a spelling the property reader does not know is still
 * written.
 */
function settingAHue(): string[] {
  return [...document.querySelectorAll<HTMLElement>('*')]
    .filter(
      (one) =>
        one.style.getPropertyValue('--face-hue') !== '' ||
        (one.getAttribute('style') ?? '').includes('--face-hue'),
    )
    .map((one) => `${one.tagName.toLowerCase()}.${one.className}`)
}

describe('Competitors', () => {
  /* Cards rather than a table (PDL P28a): the league is about people, and a row
     does not show a person. */
  it('gives everyone a card that says who they are and where from, and nothing under it', async () => {
    /* Owner, 03.10.2026: „Na strani Takmičari, na pločici takmičara ceo donji deo nije potreban da
       se vidi. Dakle bez Trke i bodova, visina pločice treba da bude kraća, više nalik kvadratu."
       This case used to hold the opposite, and of the first card only: that it said „Trke" and
       „Bodovi".

       **The whole text of EVERY card, and not two words missing from one.** An absence is
       satisfied by a card that is not drawn at all, and the first card is satisfied by a figure
       that is drawn only for the others: for a member who has run, say, which the first one has
       and 000031 has not. So each card is held against the record it was drawn from, and the two
       states the count of races used to stand on are asked of the data and not assumed of it. */
    renderAt('/sr/takmicari')

    const everybody = await loadResource<Competitor[]>('competitors')
    const ran = new Set((await loadResource<Result[]>('results')).map((one) => one.memberNumber))

    expect(
      everybody.some((one) => ran.has(one.memberNumber)),
      'nobody has run, so the card of a member who has is not asked',
    ).toBe(true)
    expect(
      everybody.some((one) => !ran.has(one.memberNumber)),
      'everybody has run, so the card of a member who has not is not asked',
    ).toBe(true)

    const cards = within(await screen.findByRole('list')).getAllByRole('listitem')

    expect(cards).toHaveLength(everybody.length)

    everybody.forEach((one, index) => {
      const card = at(cards, index)

      expect(card.textContent, `the card of ${one.memberNumber}`).toBe(
        `${circleOf(card)}${whatTheCardSays(one)}`,
      )
      /* The way in is named by what the card says and by nothing else: the circle is decoration
         (`components/Portrait.tsx`), so its letters are not part of the name. */
      expect(within(card).getByRole('link')).toHaveAccessibleName(whatTheCardSays(one))
    })
  })

  it('draws a member who hides his profile as the very same card, with no way in', async () => {
    /* Hiding takes the way in and nothing else (owner, 06.09.2026: „podaci kako jesu"), so his
       card must neither lose a line the others have nor gain one. Read against the members who do
       NOT hide in the same list, because „no link" is also what a screen that drew no cards at
       all would say. The server answers him no picture (`data/types.ts`, `photo`), so the letters
       of his circle stand in for it.

       The members are read off the disc and not through `loadResource`: that remembers what it
       was asked, so a list read before the server below stands in front of the portal is a list
       the screen would be handed from memory, and the members who hide would never reach it. */
    const everybody: Competitor[] = JSON.parse(
      readFileSync(join(process.cwd(), 'src/test/mock/competitors.json'), 'utf-8'),
    )
    const hiding = ['000002', '000007']
    const served = everybody.map((one) =>
      hiding.includes(one.memberNumber)
        ? { ...one, profileHidden: true, photo: null, crop: null, smallPhoto: null, bio: null }
        : one,
    )
    const server = serverThat((path) =>
      path === '/api/competitors'
        ? new Response(JSON.stringify(served), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        : null,
    )

    try {
      renderAt('/sr/takmicari')

      const cards = within(await screen.findByRole('list')).getAllByRole('listitem')

      served.forEach((one, index) => {
        const card = at(cards, index)

        expect(card.textContent, `the card of ${one.memberNumber}`).toBe(
          `${circleOf(card)}${whatTheCardSays(one)}`,
        )
        expect(
          within(card).queryByRole('link') === null,
          `${one.memberNumber} has no way in`,
        ).toBe(hiding.includes(one.memberNumber))
      })
    } finally {
      server.stop()
    }
  })

  it('styles nothing that a card does not draw', async () => {
    /* The rules of a block of the card that has gone must go with it: a class the stylesheet
       dresses and no screen wears is the overturned decision kept alive, and the next reader puts
       the block back to give it something to dress (03.10.2026, the count of races and the points).
       Asked of the stylesheet through the browser's own parser and of the page as it is drawn, so
       that no class is named here and the next one to go is held without anybody remembering it. */
    const css = readFileSync(join(process.cwd(), 'src/pages/Competitors.css'), 'utf-8')
    const dressed = [
      ...new Set(
        everyRule(css, 'Competitors.css').flatMap((rule) => rule.selectorText.match(/\.[\w-]+/g) ?? []),
      ),
    ]

    renderAt('/sr/takmicari')
    await screen.findByRole('list')

    expect(dressed, 'the parser found no class at all, so nothing was asked').toContain('.card')
    for (const selector of dressed) {
      expect(document.querySelector(selector), `${selector} is dressed and drawn nowhere`).not.toBeNull()
    }
  })

  it('draws each competitor’s own picture on their card, never the first competitor’s', async () => {
    /* 000003, Anđelija Vukotić, is the THIRD record of the fixture and the SECOND one with
       an approved photo (000001 is the first and carries one too), so a card that drew the
       first competitor's picture on every row would still show Vladan's square here instead
       of her own. Written because a mutation survived: replacing the `competitor` this card
       is built from with the first card's own competitor passed the whole suite, since
       nothing here had read a picture from any row but the first. */
    renderAt('/sr/takmicari')

    await screen.findByRole('list')

    const her = must(screen.getByText('Anđelija Vukotić').closest('li'), 'her card')

    /* Her SMALL picture, already cut on the server (PDL, 23.10.2026, „umanjenu, već isečenu sliku
       za kružiće [...] original ostaje za profil"): a card is one of the circles. */
    expect(must(her.querySelector('img'), 'her portrait')).toHaveAttribute(
      'src',
      '/mock/photo/andjelija.small.svg',
    )
  })

  it('draws the ORIGINAL on her profile, cut to her square, and the small one nowhere there', async () => {
    /* The other half of the same sentence: „original ostaje za profil" (PDL, 23.10.2026). The
       head of the profile is the one circle that still draws the whole picture and cuts it in
       the browser, so what is asserted is the original's address AND her own square on it - the
       small one is already cut, and a square applied to it would cut it twice. */
    renderAt('/sr/takmicar/000003')

    const head = must(
      (await screen.findByRole('heading', { level: 1, name: /Anđelija Vukotić/ })).closest('header'),
      'the head of her profile',
    )
    const portrait = must(head.querySelector('img'), 'her portrait on her profile')

    expect(portrait).toHaveAttribute('src', '/mock/photo/andjelija.svg')
    expect(portrait).toHaveStyle({ objectPosition: '30% 15%', transformOrigin: '30% 15%' })
  })

  it('searches, and says so when nothing matches', async () => {
    const user = setupUser()
    renderAt('/sr/takmicari')

    await user.type(await screen.findByLabelText('Pretraga'), '000001')
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(1)

    await user.clear(screen.getByLabelText('Pretraga'))
    await user.type(screen.getByLabelText('Pretraga'), 'zzzz')
    expect(screen.getByText('Nema takmičara koji odgovara pretrazi.')).toBeVisible()
  })

  it('sets no hue on any element, so every card is drawn in the same colour whoever the member is', async () => {
    /* PDL P28 (31.07.2026, vlasnik): „Sve kartice takmičara su identične", and „Boja izvedena iz
       članskog broja se ukida". This case asked for the opposite, one stable hue per member,
       until 21.10.2026 (PENDING 29205). Asked of the property the circle used to set, since jsdom
       applies no stylesheet: nothing sets one, so every card falls back to the sheet's one blue.

       **Of every element of the screen, the card and the list that hold a circle included**
       (review of PR 613, 21.10.2026): this read only the circle's own `style` while the variable is
       inherited, so `cards__item` setting it would have coloured every circle inside it and passed.
       The stylesheets are asked in `styles/circle.test.ts`. */
    renderAt('/sr/takmicari')
    await screen.findByRole('list')

    /* Measured and not assumed: the circles are drawn, and more than one. */
    expect(document.querySelectorAll('.cards .card .portrait').length).toBeGreaterThan(1)
    expect(document.querySelectorAll('.cards__item').length).toBeGreaterThan(1)
    expect(settingAHue()).toEqual([])
  })

  it('does not carry anybody whose fee has not been recorded', async () => {
    /* Before paying, a member has an account and is visible nowhere (PDL P8), and
       since 30.07.2026 they do not even have a member number: it is handed out at
       the moment the fee is recorded. Three of them used to sit in the member list
       as inactive members holding 000032 to 000034, and everything that reads that
       list reads all of it, so they turned up on the front page among the newest
       members. They are not members now; they wait in the queue of memberships,
       and nothing public can reach them.

       The names come out of the queue rather than being written down here. Written
       down, they were three names that competitors.json does not contain and could
       not contain, so the test could not fail whatever the generator did; asked of
       the queue, it fails the day one of the two files carries somebody the other
       one does. */
    const waiting = await loadResource<{ queue: string; who: string }[]>('verification')
    const names = waiting.filter((one) => one.queue === 'payments').map((one) => one.who)

    renderAt('/sr/takmicari')

    const list = within(await screen.findByRole('list'))
    expect(names.length).toBeGreaterThan(0)
    for (const name of names) {
      expect(list.queryByText(name)).not.toBeInTheDocument()
    }
  })
})

describe('CompetitorProfile', () => {
  it('opens on all of them, which is what a profile is', async () => {
    /* Owner, 31.07.2026, reversing the decision of the day before: a profile is
       somebody's whole running life, and the question it answers first is what
       they have done rather than what they have done since January. */
    renderAt('/sr/takmicar/000007')

    await screen.findByRole('heading', { level: 1 })
    const season = selectElement(screen.getByLabelText('Godina'))
    const years = within(season)
      .getAllByRole('option')
      .map((one) => Number(one.getAttribute('value')))
      .filter((one) => !Number.isNaN(one))

    // All of them, and the years are still on offer one choice away.
    expect(season.value).toBe('sve')
    expect(years.length).toBeGreaterThan(1)
    /* The widget wears no heading any more (owner, 31.07.2026): the season is
       chosen above it and the ring beside it carries the race count. It keeps
       its name where a screen reader can still find it. */
    expect(screen.getByRole('region', { name: 'Zbirna statistika' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Zbirna statistika' })).not.toBeInTheDocument()
    /* And it counts everything except the races, which the ring beside it
       carries. The number itself is not lost: it is in the ring's own reading,
       which is what a screen reader gets instead of the drawing. */
    expect(screen.queryByText(/Istrčanih trka/)).not.toBeInTheDocument()
    expect(
      within(screen.getByRole('table', { name: 'Trke po distanci' })).getByRole('rowheader', {
        name: 'Zbirno',
      }).parentElement,
    ).toHaveTextContent(/\d+ trk/)
    expect(within(screen.getByRole('table', { name: 'Trke' })).getAllByRole('row').length)
      .toBeGreaterThan(1)
  })

  it('chooses the season at the top of the page, level with the name', async () => {
    /* It has been four things in three weeks: a band of its own with a sentence
       under it, then inside the control that names the part, then beside the name
       (owner, 31.07.2026), and since 23.08.2026 one of three boxes in a grid that
       holds the head, the parts and it, so it can stand beside the name on a wide
       screen and in the row with the parts on a narrow one.

       Asked here as „one of the three, and only one": which row it lands in is a
       question for a browser and jsdom lays nothing out (ADL A18), so the numbers
       live in `Profile.css` where they were measured. */
    renderAt('/sr/takmicar/000007')

    const heading = await screen.findByRole('heading', { level: 1 })
    const top = htmlElement(
      must(heading.closest('.profile__top'), 'the head, the parts and the season'),
    )

    /* And the row around the name still carries the class the whole of its spacing
       comes through. It was the profile's line in the list of screens with a shared
       row that held this, and taking the profile off that list took the last hold on
       it with it: measured, without the class the distance from the name to the
       number goes from 6px to 26,8px and the season is drawn 10,39px below the name.
       A round found that nothing failed when the class was removed. */
    expect([...must(heading.parentElement, 'the row around the name').classList]).toContain(
      'rankings--tooled',
    )

    expect(within(top).getAllByLabelText('Godina')).toHaveLength(1)
    /* Not inside either of the other two, which is what lets one grid put it in
       either row without drawing it twice. */
    expect(
      within(must(heading.parentElement, 'a parent')).queryByLabelText('Godina'),
    ).not.toBeInTheDocument()
    expect(
      within(screen.getByRole('navigation', { name: 'Delovi profila' })).queryByLabelText('Godina'),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/Sezona se bira jednom/)).not.toBeInTheDocument()
  })

  it('narrows only the table by length, and leaves the widgets on the season', async () => {
    /* The season governs everything on the page; the length governs the table
       and nothing else. A donut narrowed to marathons is a chart with one
       segment, and a scoreboard quietly showing marathon kilometres under a
       heading that names a season is a number meaning whatever the reader
       guesses. */
    const user = setupUser()
    renderAt('/sr/takmicar/000007?sezona=sve')

    await screen.findByRole('heading', { level: 1 })
    /* Counted as the heading counts them, not as the table draws them: the
       table grows as it is read and stops at fifty, so the number of rows on
       screen says how far somebody has scrolled, not how many results there
       are (CompetitorProfile.tsx). */
    const all = Number(must(document.querySelector('.profile__count')?.textContent, 'the count beside the heading'))

    /* What the ring says before and after, read whole. Naming one length would
       not do any more: the ring names only the lengths this person has run, so
       an anchor row is not guaranteed to be there. Reading every row also makes
       the check stronger, because narrowing the ring to marathons would show up
       as rows disappearing, not merely as one number changing. */
    const ring = () =>
      within(screen.getByRole('table', { name: 'Trke po distanci' }))
        .getAllByRole('row')
        .map((row) => row.textContent)
    const before = ring()

    expect(before.length).toBeGreaterThan(1)

    await user.click(screen.getByRole('button', { name: '42,2 km, Maraton' }))
    /* The rows themselves, not only the count: the count is the expression
       the table draws from, so it cannot tell the two apart. */
    const lengths = within(screen.getByRole('table', { name: 'Trke' }))
      .getAllByRole('row')
      .slice(1)
      .map((row) => must(at(within(row).getAllByRole('cell'), 2).textContent, 'the length cell'))
      .map((text) => text.split(':')[0])

    expect(lengths.length).toBeGreaterThan(0)
    expect([...new Set(lengths)]).toEqual(['Maraton'])

    expect(Number(must(document.querySelector('.profile__count')?.textContent, 'the count beside the heading'))).toBeLessThan(all)
    expect(ring()).toEqual(before)
  })

  it('lets a filter go again', async () => {
    const user = setupUser()
    renderAt('/sr/takmicar/000007?sezona=sve')

    await screen.findByRole('heading', { level: 1 })
    /* Counted as the heading counts them, not as the table draws them: the
       table grows as it is read and stops at fifty, so the number of rows on
       screen says how far somebody has scrolled, not how many results there
       are (CompetitorProfile.tsx). */
    const all = Number(must(document.querySelector('.profile__count')?.textContent, 'the count beside the heading'))

    await user.selectOptions(screen.getByLabelText('Godina'), '2020')
    expect(Number(must(document.querySelector('.profile__count')?.textContent, 'the count beside the heading'))).toBeLessThan(all)

    await user.selectOptions(screen.getByLabelText('Godina'), 'sve')
    expect(Number(must(document.querySelector('.profile__count')?.textContent, 'the count beside the heading'))).toBe(all)
  })

  it('opens on all of them when the address names a year this person has nothing in', async () => {
    /* The select is built from the years they raced. It used to add the year the address named,
       so the control could show an empty year; since 02.11.2026 a year without results is not
       offered at all (owner: „Ne treba da se pojavi kao opcija za tog takmicara u njegovoj
       listi"), and the address falls back to all of them. */
    renderAt('/sr/takmicar/000007?sezona=2010')

    await screen.findByRole('heading', { level: 1 })
    expect(selectElement(screen.getByLabelText('Godina')).value).toBe('sve')
    expect(screen.getByRole('table', { name: 'Trke' })).toBeVisible()
  })

  it('names the race a result was run in, not the event it belonged to', async () => {
    /* Owner, 23.08.2026: „u listi rezultata na profilu npr. treba da se prikazuju
       nazivi trka na kojima je čovek učestvovao, a ne događaja."

       Measurable only because one race in the data carries a name of its own:
       „Mrazijada, polumaraton" under the event „Mrazijada". Every other race is
       named after its event, so a screen drawing the wrong one of the two would
       look right everywhere else, and a round measured exactly that — three
       mutations that put the event's name back went unnoticed by 2137 tests. */
    renderAt('/sr/takmicar/000002?sezona=2020')

    const results = await screen.findByRole('table', { name: 'Trke' })
    const inside = within(results)

    expect(
      inside.getAllByRole('columnheader').map((one) => one.textContent),
      'the heading says the column holds events',
    ).toContain('Trka')

    const named = inside
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell')[1]?.textContent ?? '')

    expect(named.some((one) => one.includes('Mrazijada, polumaraton')), named.join(' | ')).toBe(
      true,
    )
  })

  it('gives the heading back to the name and puts the club in the line below', async () => {
    /* Owner, 31.07.2026. The club spent a day in brackets inside the heading and
       now stands after how long this person has been in the league: "U ligi od
       2014. · U klubu Dunavski trkači od 2014." Two different facts, said the
       way anybody would say them. */
    renderAt('/sr/takmicar/000001')

    const heading = await screen.findByRole('heading', { level: 1 })

    expect(heading.textContent).not.toMatch(/[()]/)
    expect(within(heading).queryByRole('link')).not.toBeInTheDocument()

    /* „U timu”, not „U klubu” (PDL P11, owner, 18.10.2026: „ne treba da piše npr. U klubu HTEC
       nego u timu HTEC”), and the year stays with it. */
    const club = screen.getByText(/U timu/)
    expect(club.textContent).toMatch(/U timu .+ od \d{4}\./)
    expect(within(club).getByRole('link')).toHaveAttribute(
      'href',
      expect.stringContaining('/tim/'),
    )
    expect(screen.getByText(/U ligi od \d{4}\./)).toBeVisible()
  })

  it('says nothing about a club for somebody who is in none', async () => {
    // 000002 has no team, and empty brackets or a year with nothing to belong
    // to would both be worse than the plain fact.
    renderAt('/sr/takmicar/000002')

    await screen.findByRole('heading', { level: 1 })
    expect(screen.getByText('Bez tima')).toBeVisible()
    expect(screen.queryByText(/U timu/)).not.toBeInTheDocument()
    expect(screen.queryByText(/U klubu/)).not.toBeInTheDocument()
  })

  it('leads to what the competitor has won, and back', async () => {
    const user = setupUser()
    renderAt('/sr/takmicar/000001')

    await screen.findByRole('heading', { level: 1 })
    await user.click(within(screen.getByRole('navigation', { name: 'Delovi profila' })).getByRole('link', { name: 'Priznanja' }))

    expect(await screen.findByRole('heading', { name: /^BTL pehari \d+$/ })).toBeVisible()
    /* The season control stands on this part too, and narrows it (owner,
       31.07.2026): one choice at the top of the page governs both. */
    expect(screen.getByLabelText('Godina')).toBeVisible()

    await user.click(within(screen.getByRole('navigation', { name: 'Delovi profila' })).getByRole('link', { name: 'Rezultati' }))
    expect(await screen.findByRole('region', { name: 'Zbirna statistika' })).toBeVisible()
  })

  it('shows the biography beside the widgets where there is one', async () => {
    /* Named "Svojim rečima" rather than "Biografija" (owner, 31.07.2026): the
       box holds a paragraph the member wrote about themselves, and a biography
       promises a page. */
    renderAt('/sr/takmicar/000001')

    expect(await screen.findByRole('heading', { name: 'Svojim rečima' })).toBeVisible()
  })

  it('draws the biography card for the members who have not written one too', async () => {
    /* Owner, 31.07.2026: the card stands on every profile. Everybody will have
       one, since it is written at the moment of joining, and a row of three
       that is sometimes a row of two changes shape from person to person for no
       reason the reader can see. */
    renderAt('/sr/takmicar/000002')

    expect(await screen.findByRole('heading', { name: 'Svojim rečima' })).toBeVisible()
    expect(screen.getByText(/još nije napisao ništa/)).toBeVisible()
  })

  it('hides the profile of a member who is no longer active', async () => {
    /* PDL P11: "Nigde na portalu nema vidljiv profil", "softverski je sakriven
       kao da ne postoji". Nothing read the flag, so the profile of somebody who
       had left was public; there was no such member in the data either, so the
       rule had nothing to be checked against. 000032 is one now.

       **Asked of the answer since 21.09.2026, and there is no flag left to read.** The
       rule is kept by the shape of the answer: such a member is not on
       `/api/competitors`, so the profile is refused for the same reason a number nobody
       has is (PDL P23). The generated file still carries them, so a case read off the
       file would draw the very page the rule forbids. */
    const { stop } = membersAsServed()
    const { router } = renderAt('/sr/takmicar/000032')

    /* **The home page, and not a page that says the profile is missing.** Since 06.09.2026 an
       address that leads nowhere and an address somebody is hiding behind answer the same way, so
       that a visitor cannot read the difference off the screen (PDL P23). Read off the address,
       because the name of the portal is written on every screen. */
    try {
      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/sr')
      })
    } finally {
      stop()
    }
  })

  /* Its own limit, and not the whole suite's: `ADL.md` A2 keeps `testTimeout` at the
     Vitest default because that number is a performance budget rather than a guard
     against hanging, and „test koji zaista čeka da vreme prođe nosi sopstveni rok, ne ceo
     paket". This one presses „load more" up to twenty times and redraws a table that
     grows each time, so it is slow by construction rather than by accident: 3237 ms here,
     and the machine that decides is about half again slower, which put it over five
     seconds and failed a branch that had nothing to do with it. */
  it('names on the ring only the lengths this person has run', async () => {
    /* It used to draw all five whatever the counts were, so most profiles
       carried three rows reading nought (owner, 31.07.2026). Checked against the
       table of results rather than against a fixed number, or this passes on any
       count at all. */
    const user = setupUser()
    renderAt('/sr/takmicar/000007?sezona=sve')

    const chart = await screen.findByRole('table', { name: 'Trke po distanci' })

    /* The whole table first. It grows as it is read and stops at fifty, and this
       reads the lengths out of the rows: with only the first fifty on screen a
       length that this person ran once, late, would be missing from the reading
       and not from the ring. */
    for (let guard = 0; guard < 20; guard += 1) {
      const more = screen.queryByRole('button', { name: 'Učitaj još rezultata' })

      if (more === null) {
        break
      }

      await user.click(more)
    }

    /* And it really did fill: the loop is allowed to run out, and a reading taken
       from a table still half drawn would pass while saying nothing. */
    expect(screen.queryByRole('button', { name: 'Učitaj još rezultata' })).toBeNull()

    /* And the wall says it ended without writing it on the screen (owner,
       23.08.2026: „Linija na dnu To je sve, 78 rezultata ne treba da postoji").
       Read off the class, because jsdom applies no stylesheet and `toBeVisible`
       cannot tell a hidden paragraph from a drawn one (ADL A18); the sentence
       itself stays, because the focus lands on it after the last press and it is
       what tells a reader who cannot see the wall that it ended rather than broke
       (components/LoadMore.tsx).

       The same sentence over the coins has its own guard in
       `profile/profile.test.tsx`; this is the wall the owner named, and until
       23.08.2026 it had none: taking `endShown` off it left the whole suite
       green. */
    const end = screen.getByText(/^To je sve, \d+ rezultat/)

    expect([...end.classList], 'the end of the wall is written on the screen').toEqual([
      'visually-hidden',
    ])

    // Everything the ring names, less the total, which is not a length.
    const named = within(chart)
      .getAllByRole('rowheader')
      .map((one) => one.textContent)
      .filter((one) => one !== 'Zbirno')

    /* The length has no column of its own any more: it is the colour of the dot
       beside the distance, and its name is there for a screen reader, which is
       what this reads. */
    const cells = within(screen.getByRole('table', { name: 'Trke' }))
      .getAllByRole('row')
      .slice(1)
      .map((row) => offAPhone(at(within(row).getAllByRole('cell'), 2)))
    const results = cells.map((one) => one.split(':')[0])

    expect(named.length).toBeGreaterThan(0)
    expect(named.length).toBeLessThan(5)
    expect([...named].sort()).toEqual([...new Set(results)].sort())

    /* And the number beside the name is the distance and not one of the two
       columns of climb it now stands next to. Read from the record rather than
       written out here, so a change in the data cannot make this pass for the
       wrong reason. */
    const shown = cells.map((one) => one.split(': ')[1])
    const distances = await distancesOf('000007')

    expect(shown).toEqual(distances)

    /* And the dot beside each distance wears that row's own length. It is the
       one thing on the row that says which of the five it is, and every row
       taking the same colour looked exactly like every row taking its own. */
    const dots = within(screen.getByRole('table', { name: 'Trke' }))
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.querySelector('.profile__dot')?.className.split('--')[1])
    const kinds = results.map((one) => one)

    expect(new Set(dots).size).toBe(new Set(kinds).size)
    expect(dots.every((one) => one !== undefined)).toBe(true)
  }, SLOW)

  it('says which of the four kinds of nothing it is', async () => {
    /* Never raced at all is a different fact from raced but not at this distance in this year, and
       a reader told the wrong one goes looking for a fault. A year is offered only where there are
       results (owner, 02.11.2026), so a chosen year is empty only with a distance: 000007 ran in
       2019 and never ran a half marathon. */
    renderAt('/sr/takmicar/000007?sezona=2019&duzina=half')

    expect(await screen.findByText('Za izabranu godinu i distancu nema nijednog rezultata.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Poništi filtere' })).toBeVisible()
  })

  it('says so when the competitor does not exist', async () => {
    const { router } = renderAt('/sr/takmicar/M9999')

    /* **The home page, and not a page that says the profile is missing.** Since 06.09.2026 an
       address that leads nowhere and an address somebody is hiding behind answer the same way, so
       that a visitor cannot read the difference off the screen (PDL P23). Read off the address,
       because the name of the portal is written on every screen. */
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr')
    })
  })

  it('handles a competitor who has never raced', async () => {
    // 000031 is the deliberately empty profile in the generated data. Read over
    // the whole career, or the season now would be the reason the table is empty.
    renderAt('/sr/takmicar/000031?sezona=sve')

    expect(await screen.findByText('Na ovom profilu još nema nijednog rezultata.')).toBeVisible()
    // Nothing to filter, so nothing to reset.
    expect(screen.queryByRole('button', { name: 'Poništi filtere' })).not.toBeInTheDocument()
  })

  it('says plainly when somebody is in no team', async () => {
    renderAt('/sr/takmicar/000006')

    await screen.findByRole('heading', { level: 1 })
    expect(screen.getByText('Bez tima')).toBeInTheDocument()
  })

  it('leads to the team page', async () => {
    renderAt('/sr/takmicar/000007')

    /* Scoped to the head of the page: over the whole career the table below
       carries dozens of event names, and some of them are clubs too. */
    const head = htmlElement((await screen.findByRole('heading', { level: 1 })).closest(
      'header',
    ))

    expect(within(head).getByRole('link')).toHaveAttribute(
      'href',
      expect.stringContaining('/sr/tim/'),
    )
  })

  it('never tells a visitor who is a member freed of the fee', async () => {
    // It is a fact about money, not about running, and it is nobody's business.
    renderAt('/sr/takmicar/000007')

    await screen.findByRole('heading', { level: 1 })

    /* Every way the portal has of saying it, found by its key rather than typed here,
       and read off the whole page rather than out of one element.
       Both halves were wrong before. Asked as the exact text of a single node, this
       passed while the profile printed the fact in plain words: `profile__meta` writes
       the category, the town and „U ligi od" as bare text in one paragraph, and a fourth
       phrase among them is invisible to `queryByText`. Measured, a review put it there
       and this stayed green. And asked about one key, it watched the one key no
       component draws, while the portal says the same thing in three others. */
    /* The markup and not only the words in it: `textContent` carries no attribute, so
       the same phrase put in a `title` or an `aria-label` was shown to anybody hovering
       the member number and read aloud to every screen reader, with nothing failing.
       Measured. */
    const shown = `${document.body.textContent ?? ''} ${document.body.innerHTML}`
    const sayings = everySaying('feeexempt')

    expect(sayings.length, 'the dictionary has no way of saying the fee is waived').toBeGreaterThan(
      1,
    )

    for (const [key, said] of sayings) {
      expect(shown, `${key} stands on a public profile`).not.toContain(said)
    }
  })

  it('names itself on a profile too, in the one shape the portal has', async () => {
    /* It was a pill with its name hidden, on the reasoning that beside a name a
       labelled field reads as a second heading. The owner asked for the same
       shape on every screen on 05.08.2026, so the name is drawn here as well,
       and the first year on offer is all of them. */
    renderAt('/sr/takmicar/000007')

    const control = await screen.findByLabelText('Godina')

    expect(within(must(control.closest('label'), 'the label around it')).getByText('Godina')).not.toHaveClass(
      'visually-hidden',
    )
    expect(within(control).getAllByRole('option').map((one) => one.textContent)[0]).toBe('Sve')
  })
})

describe('EventDetail', () => {
  it('says so when the event does not exist', async () => {
    renderAt('/sr/kalendar/nepostojeci-dogadjaj')

    expect(await screen.findByRole('heading', { level: 1, name: 'Ovog događaja nema.' })).toBeVisible()
  })
})

/* The page that said what membership costs was deleted on 04.08.2026, with the
 * story of the league: "O ligi i Članarina se brišu" (owner). What is charged is
 * on the screen of a member's own membership and in the terms of use, and both
 * are held to `pricing.ts` in their own files. */

describe('Teams', () => {
  /* The history in league seasons, because no season before 2027 is on these screens
     (`test/leagueSeasons.ts`). */
  playTheHistoryAsLeagueSeasons()

  it('names its season control and draws it in the shape the other screens use', async () => {
    /* Owner, 04.08.2026: the one here "je ružnija nego u Top listama". It is the
       same control as the season on the Top liste now, with its name beside it
       rather than said only to a screen reader. The pill stays on a profile,
       where the name of the competitor is the heading and a labelled field
       beside it would read as a second one. */
    renderAt('/sr/timovi')

    const control = await screen.findByLabelText('Sezona')

    expect(control.tagName).toBe('SELECT')
    /* Drawn, not merely said. jsdom applies no stylesheet, so what is asked is
       which of the two the markup carries; the class is the mechanism, and
       `toBeVisible` cannot see it. */
    expect(within(must(control.closest('label'), 'labela')).getByText('Sezona')).not.toHaveClass(
      'visually-hidden',
    )
  })

  /** The first table on the screen is the standing; the drawers open inside it. */
  const standing = async () => within(await screen.findByRole('table'))

  it('ranks teams by the plain sum of their members', async () => {
    /* The same day the rest of this screen's cases stand on. The standing is a
       season's, so which season is running decides whether there is a podium at
       all, and a case that says nothing about the day says nothing about that
       either. */
    renderAt('/sr/timovi', 'visitor', null, undefined, `${String(inLeague(2020))}-06-01`)

    const rows = (await standing()).getAllByRole('row').slice(1)

    expect(rows.length).toBeGreaterThan(1)
    expect(first(rows).className).toBe('podium')
  })

  it('draws the initials of every team as the same mark, with nothing on it that could say which team', async () => {
    /* Owner, 21.10.2026 (PDL: „Inicijali tima postaju jednobojni, kao kartice članova"). A team mark
       took a hue off the team's id until then (`hueFor`, `components/TeamMark.tsx`).

       **The decision is held, and not a name** (review of PR 619, measured on 925 cases): asked only
       for `--face-hue`, three ways of colouring initials by team id passed, an inline `background`, an
       inline `--team-hue` and a class per team. So the drawn mark is asked what it IS: the one class
       list it is born with and no attribute but the two it is born with, `class` and `aria-hidden`.
       A `style` of any content, a `data-*`, a class that says which team, all of them are a thing the
       mark carries that another mark does not need, and none is asked for by name. Every initials
       mark and more than one, so a value derived from an id would be a different thing on each.

       The ancestors are asked too, as before (review of PR 613): `--face-hue` is inherited, so a
       card, a list or a row that sets it gives every circle inside it a colour while the circle's own
       `style` stays empty. What is NOT held here: a colour that comes from a stylesheet by position
       or by a class the mark does not carry, which jsdom cannot see (`styles/circle.test.ts` asks the
       selectors that may name a mark, and says what it leaves). */
    renderAt('/sr/timovi', 'visitor', null, undefined, `${String(inLeague(2020))}-06-01`)
    await standing()

    const marks = [...document.querySelectorAll<HTMLElement>('.team-mark:not(.team-mark--logo)')]

    /* Measured and not assumed: there are marks made of initials, and more than one. */
    expect(marks.length).toBeGreaterThan(1)
    expect(marks.map((one) => one.className)).toEqual(marks.map(() => 'face-circle team-mark'))
    expect(marks.map((one) => one.getAttributeNames().sort())).toEqual(
      marks.map(() => ['aria-hidden', 'class']),
    )
    expect(settingAHue()).toEqual([])
  })

  it('draws the logo in the head of a team from the same small mark as the table of teams', async () => {
    /* The circle in the head is 80px at its largest, which the small mark of 240px covers on a screen
       three times as dense; the original may weigh five megabytes. */
    renderAt('/sr/timovi')
    await standing()

    const inTheTable = must(document.querySelector('img[src$="dunav.small.svg"]'), 'the small mark in the table')
    const asked = inTheTable.getAttribute('src')

    expect(inTheTable.closest('.team-mark')).not.toBeNull()
    cleanup()
    renderAt('/sr/tim/dunavski-trkaci')

    const heading = await screen.findByRole('heading', { level: 1, name: 'Dunavski trkači' })

    expect(must(heading.querySelector('.team-mark img'), 'the logo in the head').getAttribute('src')).toBe(asked)
  })

  /* The drawer is gone (owner, 31.07.2026). Who is in a team and what each of
     them brought lives on the team's own page, which is where somebody who
     wants it is going anyway, so a row here is a team and a link to it. */
  it('carries no way to open a team inside the table', async () => {
    renderAt('/sr/timovi')

    await standing()
    expect(screen.queryByRole('button', { name: /članove tima/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Ovaj tim još nema članova.')).not.toBeInTheDocument()
  })

  /* A team is a thing of one season, so the standing is of one season and all
     of them is not on offer (owner, 31.07.2026). */
  it('stands for one season, chosen beside the heading, and never for all of them', async () => {
    const user = setupUser()
    renderAt('/sr/timovi', 'visitor', null, undefined, '2026-06-01')

    await standing()
    const season = selectElement(screen.getByLabelText('Sezona'))

    /* The first season of the league, read on a day of 2026, and nothing before it on
       offer although the history moved into league seasons holds a 2026 (owner,
       16.10.2026 and 10.10.2026). */
    expect(season.value).toBe('2027')
    expect(within(season).queryByRole('option', { name: 'Sve' })).not.toBeInTheDocument()
    expect(within(season).queryByRole('option', { name: '2026' })).not.toBeInTheDocument()

    /* Every team keeps its row whatever the season, so what has to change is
       what the rows say: the points are of the season being looked at. */
    const points = async () =>
      (await standing())
        .getAllByRole('row')
        .slice(1)
        .map((row) => within(row).getAllByRole('cell').at(-1)?.textContent)

    const before = await points()

    await user.selectOptions(season, String(inLeague(2019)))
    expect(selectElement(screen.getByLabelText('Sezona')).value).toBe(String(inLeague(2019)))
    expect(await points()).not.toEqual(before)
  })

  /* THE RUNNING SEASON, AND THE NEXT ONE ON OFFER (owner, 16.11.2026, his own words: „Default svakako
     treba da bude trenutna sezona, a clan na timovima moze odabrati narednu ako pozeli"). Read on a day
     on which the two are different seasons, the transfer window of 2027: on a day of 2026 the running
     one is shown as 2027 and the next one is 2027 as well, so a card that opened on the next season
     would draw the same screen as this one. */
  it('opens on the running season and offers the next one, on a day on which the two differ', async () => {
    renderAt('/sr/timovi', 'visitor', null, undefined, '2027-11-20')

    await standing()

    const season = selectElement(screen.getByLabelText('Sezona'))

    expect(season.value).toBe('2027')
    expect(within(season).getByRole('option', { name: '2028' })).toBeInTheDocument()
  })

  it('says so plainly when there is no team at all', async () => {
    /* Every other screen says what an empty one means rather than showing an
       empty table with headings over nothing. The standing had the sentence
       written and never reached it. */
    const real = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL) =>
      String(input).endsWith('/api/teams')
        ? new Response('[]', { headers: { 'content-type': 'application/json' } })
        : real(input))

    try {
      renderAt('/sr/timovi', 'visitor', null, undefined, '2026-06-01')

      expect(await screen.findByText('Nema timova.')).toBeVisible()
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
    } finally {
      globalThis.fetch = real
    }
  })

  it('ignores a season in the address that it does not offer', async () => {
    /* A shared link naming 1999 names a season the league never ran. Taking it
       left the control with no option to sit on, so it rendered blank, while
       the table below showed every team at 0,00 with nothing saying which year
       that was. The address picks from the options; it does not add to them. */
    renderAt('/sr/timovi?sezona=1999', 'visitor', null, undefined, '2026-06-01')

    await standing()

    expect(selectElement(screen.getByLabelText('Sezona')).value).toBe('2027')
    expect(
      within(screen.getByLabelText('Sezona')).queryByRole('option', { name: '1999' }),
    ).not.toBeInTheDocument()
  })
})

/* The control beside a heading, on every screen that has one (owner,
 * 05.08.2026: the same vertical position as on the teams).
 *
 * Where it lands is a matter of layout, which jsdom does not do, and the rules
 * that place it are guarded as text in styles/goldBand.test.ts. What is held
 * here is the other half of it: that each screen actually asks for that row, so
 * a page keeping its own arrangement fails rather than quietly sitting where it
 * used to.
 */
/**
 * Every screen that wears the shared row of a heading and a control, and the file that draws it.
 *
 * **The file is written down beside the address so the list can have a floor** (review,
 * 07.09.2026). It was a list of addresses and nothing else, and two screens added that same day
 * were simply not on it: the list of competitions and the page of one. Both wear the row, neither
 * was walked, and a control wrapped in one more element on either of them passed the whole gate.
 *
 * The floor is the case under this one: whatever file writes `rankings__head-tool` is either here
 * with an address, or it is `profile/ProfileHead.tsx`, which is on neither list for a reason
 * written out below.
 */
const SHARED_ROW = [
  ['/sr/tabela', 'the season table', 'pages/Rankings.tsx'],
  /* An event is not here since 26.12.2026: its head is a row of its own, with the leaf of the calendar before the name
     (owner, the approved draft; `event/EventHead.tsx`, held by `event/eventHead.test.tsx`). */
  ['/sr/takmicari', 'the competitors', 'pages/Competitors.tsx'],
  ['/sr/timovi', 'the teams', 'pages/Teams.tsx'],
  ['/sr/top-liste', 'the top boards', 'pages/TopBoards.tsx'],
  ['/sr/kalendar', 'the calendar', 'pages/Calendar.tsx'],
  /* The two the owner asked for on 07.09.2026: the season beside „Lige", and „Muškarci / Žene"
     beside the name of a competition, „kao što je recimo za Timove". */
  ['/sr/lige', 'the list of competitions', 'pages/Leagues.tsx'],
  ['/sr/liga/brdska-2019', 'a competition', 'pages/LeagueDetail.tsx'],
  /* A profile is **not** on this list since 23.08.2026, and that is the owner's
     decision rather than an oversight: its season has to stand beside the name on
     a wide screen and in the row with the parts on a narrow one, so the head, the
     parts and the season are one grid and the season is a child of that grid
     rather than of the row around the heading (`profile/ProfileHead.tsx`,
     `ProfileTop`). What it does keep is asked two blocks up, in „chooses the
     season at the top of the page". */
  ['/sr/tim/dunavski-trkaci', 'a team', 'pages/TeamDetail.tsx'],
] as const

describe('the row a screen opens with', () => {
  it('is walked on every screen that draws one, and that list is not written from memory', () => {
    /* The floor. A screen added tomorrow either appears on the walk above or fails here and asks
       for a line once, which is the whole difference between a list and a list with a floor.

       `profile/ProfileHead.tsx` is the one file that writes the class and is not walked, and the
       reason is in the comment above; it is named here so that the exception is a decision rather
       than a gap. */
    const drawing = sources()
      .filter(({ code }) => code.includes('rankings__head-tool'))
      .map(({ path }) => path.slice(process.cwd().length + 1).split(sep).join('/'))
      .filter((path) => path !== 'src/pages/profile/ProfileHead.tsx')
      .sort()

    expect(drawing.length, 'the portal draws no such row at all').toBeGreaterThan(0)
    expect(drawing).toEqual(SHARED_ROW.map(([, , file]) => `src/${file}`).sort())
  }, SLOW)

  for (const [path, screenName] of SHARED_ROW) {
    it(`is the shared one on ${screenName}`, async () => {
      renderAt(path, 'competitor', '000007')

      const heading = await screen.findByRole('heading', { level: 1 })
      const row = must(heading.parentElement, 'the row around the heading')

      /* The whole class and not a piece of one: `toContain` on the string was
         happy with `rankings--tooledX`, which is a class no stylesheet has. */
      expect([...row.classList]).toContain('rankings--tooled')
      /* A child of that row and not merely somewhere inside it: the row places
         its own children, so a control wrapped in one more element is a control
         that has left the row while every class it wears is still in the page. */
      expect(
        [...row.children].some((one) => [...one.classList].includes('rankings__head-tool')),
      ).toBe(true)
    })
  }
})

/* The row that belongs to whoever is reading (owner, 05.08.2026: "moj red ...
 * treba da bude istaknut").
 *
 * Four screens draw it and one class carries it, so what is checked is that
 * each of the four asks the question, and that three of them say nothing to a
 * visitor: the mark is a fact about the reader, and a portal that marks a row
 * for somebody who has not signed in is telling them something about a
 * stranger.
 */
/* An empty box is not nothing.
 *
 * The row is a grid of two tracks, so a second child with nothing in it is
 * still a track: the heading beside it loses the gap and the space that child
 * would have taken. The component says it draws no box when it has nothing to
 * put in one, and that claim is the reason the old two by two grid could be
 * deleted, so it is held here rather than believed. */
describe('the head of an event with nothing to offer', () => {
  for (const [name, role, member, address] of [
    ['a visitor', 'visitor', null, '/sr/kalendar/fruskogorski-maraton-2010'],
    /* A member on a race nobody has run: signed in, so the early return cannot
       be reached by being nobody, and nothing to report or rate. */
    ['a member before the race', 'competitor', '000007', '/sr/kalendar/sidski-novogodisnji-maraton-2027'],
  ] as const) {
    it(`draws no box for ${name}`, async () => {
      /* Read on a fixed day. On the real clock the second case says the
         opposite of itself from 16.01.2027, which is a test that breaks the
         build on a date rather than on a change. */
      renderAt(address, role, member, undefined, '2026-12-31')

      const heading = await screen.findByRole('heading', { level: 1 })
      const row = must(heading.parentElement, 'the row around the heading')

      /* The mark of the race is not a box of controls: it stands beside the
         name from 11.08.2026, it is a fact rather than something to press, and
         a race rated in an earlier edition carries one before this year's
         running (event/OverallMark.tsx). What this holds is that there is no
         second track holding nothing. */
      const boxes = [...row.children]
        .map((one) => one.className)
        .filter((one) => one !== 'comments__mark')

      expect(boxes).toEqual([heading.className])
    })
  }
})

describe('the row of whoever is signed in', () => {
  /* The history in league seasons, because no season before 2027 is on these screens
     (`test/leagueSeasons.ts`). */
  playTheHistoryAsLeagueSeasons()

  /* 000007 is in the field of 2019 on every one of these screens, and is in a
     team, which the standing of teams needs. */
  const ME = '000007'

  const marked = (rows: HTMLElement[]) => rows.filter((row) => row.classList.contains('table__mine'))

  /* PDL, and the owner's own words quoted in `components/mine.ts`: his row is marked on the boards
     that are tables „ukoliko sam u paru". A row of a pair is about **two** people.
   *
     **Both of them are read, and that took two rounds of review to get right.** The first draft
     signed in only 000001, who is the lower half by points **and** the first member number written
     in the file, so it could not tell „both halves are marked" from either of the two ways of
     marking one. Read from both ends there is no such value: 000001 is the second line and the
     first number, 000009 is the first line and the second number, so marking either one alone
     fails one of the two readings. */
  for (const [member, family] of [
    ['000001', 'Đurišić'],
    ['000009', 'Bogdanović'],
  ] as const) {
    it(`is marked on the board of pairs for ${family}`, async () => {
      renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`, 'competitor', member)

      await screen.findByRole('table', { name: 'Najbolji trkački parovi' })

      const mine = marked(
        within(screen.getByRole('table', { name: 'Najbolji trkački parovi' }))
          .getAllByRole('row')
          .slice(1),
      )

      expect(mine).toHaveLength(1)
      expect(within(at(mine, 0)).getByText(family)).toBeVisible()
    }, SLOW)
  }

  it('is marked in the season table, and nowhere else in it', async () => {
    renderAt(`/sr/tabela?sezona=${String(inLeague(2019))}`, 'competitor', ME)

    const rows = within(await screen.findByRole('table')).getAllByRole('row').slice(1)
    const mine = marked(rows)

    expect(mine).toHaveLength(1)
    expect(within(at(mine, 0)).getByText(ME)).toBeInTheDocument()
  })

  it('is marked on every board that is a table and has him, and on no chart', async () => {
    /* 2021 rather than 2019, because in 2021 he stands on all three boards that
       are tables. A season where he is on two of them cannot say anything about
       the third, and the third is where the mark would be missing. (It was 2015
       until the formula of 26.11.2026 moved the points of the mock: in 2015 none
       of his runs is among the ten best any more.) */
    renderAt(`/sr/top-liste?sezona=${String(inLeague(2021))}`, 'competitor', ME)

    await screen.findByRole('table', { name: 'Najviše kilometara' })

    /* His rows are the ones that lead to his profile, so a board that has him
       and does not mark him is caught rather than covered for by a board that
       does. Which boards those are is a fact about the season, so they are
       looked for rather than named. */
    const his = screen
      .getAllByRole('row')
      .filter((row) =>
        within(row)
          .queryAllByRole('link')
          /* By the member number in front of the address rather than by the whole
             of it: the address carries the name behind the number now (PDL P11),
             and this test is about whose row is marked, not about how a name is
             spelt. */
          .some((link) => link.getAttribute('href')?.startsWith(`/sr/takmicar/${ME}`) === true),
      )

    /* Three boards are tables, and he is on all three of them this season. */
    expect(his.length).toBeGreaterThanOrEqual(3)
    expect(marked(his)).toEqual(his)
    /* And nothing inside a chart is marked, which is where the owner drew the
       line: the boards by length draw bars, not rows. */
    expect(document.querySelectorAll('.colchart .table__mine')).toHaveLength(0)
  })

  it('is marked among the results of an event he ran', async () => {
    const results = await loadResource<Result[]>('results')
    const ran = must(
      results.find((one) => one.memberNumber === ME),
      'a result of his',
    )
    /* Through the race, because the address of an event is its name and the
       year since 10.08.2026 and the id of a race is built from the id of its
       event, which carries the whole day. */
    const races = await loadResource<{ id: number; eventId: number }[]>('races')
    const events = await loadResource<{ id: number; slug: string }[]>('events')
    const race = must(
      races.find((one) => one.id === ran.raceId),
      'the race it was run at',
    )
    const event = must(
      events.find((one) => one.id === race.eventId),
      'the event it was run at',
    )

    renderAt(`/sr/kalendar/${event.slug}`, 'competitor', ME)

    /* The table of results by name, not the first table that appears: the races
       of the event are drawn before the results arrive, and a wait for any row
       at all was over as soon as they were. */
    const rows = within(await screen.findByRole('table', { name: 'Rezultati članova' }))
      .getAllByRole('row')
      .slice(1)

    expect(marked(rows)).not.toHaveLength(0)
  })

  it('is marked on the standing of teams, on the row of his own team', async () => {
    const competitors = await loadResource<Competitor[]>('competitors')
    const me = must(
      competitors.find((one) => one.memberNumber === ME),
      'the member',
    )

    expect(me.teamId, 'the member has to be in a team for this to say anything').not.toBeNull()

    renderAt('/sr/timovi', 'competitor', ME)

    const rows = within(await screen.findByRole('table')).getAllByRole('row').slice(1)

    expect(marked(rows)).toHaveLength(1)
  })

  it('says so in words as well as in colour', async () => {
    /* The tint and the bar are for the eye. A reader who is not using one gets
       nothing from either, and the mark is a fact about the reader rather than
       decoration, so the row says it (WCAG 2.2 SC 1.4.1 is about not leaning on
       colour; this is the same thought carried to somebody who sees none of it).
       Said in the first cell of the row, which on three of these four screens is
       the one that numbers it; the results of an event have no such column, so
       there it is the cell with the name in it. */
    for (const [path, said] of [
      [`/sr/tabela?sezona=${String(inLeague(2019))}`, 'tvoj red'],
      [`/sr/top-liste?sezona=${String(inLeague(2015))}`, 'tvoj red'],
      ['/sr/kalendar/beogradski-maraton-2019', 'tvoj red'],
      ['/sr/timovi', 'tvoj tim'],
    ] as const) {
      cleanup()
      renderAt(path, 'competitor', ME)
      await screen.findAllByRole('row')

      const rows = screen.getAllByRole('row')
      const mine = marked(rows)

      expect(mine.length, `no row of his on ${path}`).toBeGreaterThan(0)

      /* Once in each of his rows, and in none of anybody else's. Said twice it
         is heard twice; said in the wrong dictionary block it comes out as the
         key itself, which is what happened on the teams and what no screen test
         was looking at. */
      for (const row of mine) {
        expect(within(row).getAllByText(said)).toHaveLength(1)
      }

      for (const row of rows.filter((one) => !one.classList.contains('table__mine'))) {
        expect(within(row).queryByText(said)).not.toBeInTheDocument()
      }
    }
  })

  it('says nothing to a visitor, on any of them', async () => {
    for (const path of [`/sr/tabela?sezona=${String(inLeague(2019))}`, `/sr/top-liste?sezona=${String(inLeague(2019))}`, '/sr/timovi']) {
      cleanup()
      renderAt(path)
      await screen.findAllByRole('row')

      expect(marked(screen.getAllByRole('row'))).toHaveLength(0)
    }
  })
})

describe('Leagues', () => {
  /* The competitions of the generated files are of 2019, whose runs no season counts as served
     (`test/countedHistory.ts`); these cases measure how one is drawn. */
  countTheHistoryInItsSeasons()

  it('lists what runs alongside the league, and never the league itself', async () => {
    renderAt('/sr/lige')

    expect(await screen.findByRole('heading', { level: 1, name: 'Lige' })).toBeVisible()
    /* And it says nothing about how any of them groups. It said „Grupisanje samo
       po polu" or „Grupisanje po kategorijama" under each until 31.08.2026, when
       the owner settled that there is one ranking and it is by gender („nego
       globalno! Lige treba da imaju poredak samo po polu"): a line printed under
       every competition to say the one thing true of all of them is a line that
       tells a reader there is something to choose between. */
    expect(screen.queryAllByText(/^Grupisanje/)).toEqual([])
    // The league the portal exists for is implied, not listed.
    expect(screen.queryByRole('link', { name: /Balkanska trkačka liga 2027/ })).not.toBeInTheDocument()
  })

  it('says nowhere in its own voice that a competition settles its own categories', async () => {
    /* The line under each competition went in the first round of this change and
       the sentence introducing all of them did not: „Bodovanje je uvek isto, menja
       se samo koji događaji ulaze **i kako se poredak grupiše**", printed above the
       list and, in its own wording, into the description a search engine shows.
       Found in review on 31.08.2026, and worse than the comments found beside it,
       because a member reads this one.

       Asked of what the screen really draws, on the stem „grupis", which „grupiše"
       and „grupišu" share and which no other word on this screen carries.

       **It holds the verb, not the idea.** „...i kako se u njima dele takmičari" says
       the same thing and walks past (measured in review, 31.08.2026). Holding the idea
       would mean listing every way of saying it, which is a guard nobody can keep;
       what this catches is this sentence coming back, and it is the wording it has
       come back in twice.

       **And of the dictionary too, which the screen cannot answer for.** The second
       home said the same thing in its own words and went into the description a
       search engine shows rather than into the page, so a screen test looked
       straight past it: reworded there, the whole suite stayed green (measured
       31.08.2026). Both subtrees are read, so a third place to say it is caught
       before it is drawn anywhere. */
    renderAt('/sr/lige')

    expect(await screen.findByRole('heading', { level: 1, name: 'Lige' })).toBeVisible()
    expect(screen.queryAllByText(/grupi[sš]/i)).toEqual([])

    /* **Every word these four screens draw, held as it stands**
       (`test/leagueScreens.snapshot.json`).

       Six drafts of a refusal over the drawn page were each measured wrong, and each
       failed in both directions at once: „na nivou svake **pojedinačne** Lige" and
       „Kategorije zavise od toga u kojoj se ligi takmičite" walked past, while „Bodovi
       se sabiraju na nivou cele lige, bez obzira na kategoriju", which says the
       opposite of the overturned rule, was refused. A refusal has to be right about
       sentences nobody has written yet, and none of them could be.

       Nothing has ever escaped from a text held as it stands, so that is what this is:
       the words each screen draws, its title, and every label read out to somebody
       working by ear. It judges nothing, so it cannot be wrong about a sentence; it
       only notices that the words changed, which is the question worth asking. It
       holds what no other guard here reaches: a sentence written straight into a
       component, and a key from a branch no snapshot covers. Both were measured to
       pass the whole gate while this was missing (review, 01.09.2026).

       **Read on three sides, because the first draft read one.** The body is where a
       sentence is seen; the head is what a search engine is told, drawn by an effect
       no query over the body reaches; and a screen is opened once as a visitor and
       once as somebody who may change it, since everything behind `canEdit` is
       invisible to the first. A rule was put through each of the three in turn and
       each passed the whole gate while only the body of a visitor's screen was held
       (review, 01.09.2026).

       **What it costs, said plainly:** changing anything these four screens say is a
       deliberate act that comes here too, mock data included. That is the same cost
       the written pages already pay, and it is the point.

       The day is pinned, because a screen that changes with the date would otherwise
       hold today rather than what the portal says. */
    /* **The seats moved with the screens on 07.09.2026**, and the reason each one is
       here moved with them. What the owner took off the page of one competition — the
       terms, the prizes and the events that count — is read on the list of them, so the
       branches that used to be reached one screen in are reached on the list now.

       **Asked again on 12.09.2026 and answered the same way on the 13th**, so the seats stayed
       where they are. What did arrive on the list on the 13th is the box of events and races.
       It is open when a seat opens (owner, 03.11.2026), and its words are held here whether it is
       open or not: a folded panel is hidden by the `hidden` attribute rather than taken out of the
       document, and `textContent` reads a hidden node like any other. So every event of every
       competition on these seats, and every race under it, is inside the text below. That the
       press folds its own box and no other is measured where a press can be made
       (`pages/details.test.tsx`). */
    const SCREENS = [
      ['/sr/lige', 'RunTrace liga 2027', 'visitor'],
      /* The list through the eyes of somebody who may change a competition, which is the
         one reader the pencil in the head of the sheet is drawn for (owner, 21.11.2026, PDL
         „Glava lista lige: na desktopu sve u jednom redu”): its name is held here, and a
         visitor's seat never draws it. Until that day this seat held the boxes of the terms
         and the prizes as somebody who could write them in place saw them. Since the owner
         chose that only the chosen competition is written out (PDL „Strana „Lige” se radi po
         predlogu B”), the second one is its own seat, opened by the address. */
      ['/sr/lige', 'RunTrace liga 2027', 'superadmin'],
      ['/sr/lige?liga=planinska-2027', 'Planinska liga 2027', 'superadmin'],
      /* The other season, which is the whole of what the control beside the heading
         does. Read without it, a competition of 2019 is on no seat at all. */
      ['/sr/lige?sezona=2019', 'Brdska liga 2019', 'visitor'],
      ['/sr/liga/brdska-2019', 'Brdska liga 2019', 'visitor'],
      /* The other half of the field, which is the other branch of the one control this
         screen has. Read only as it opens, everything the women's standing draws is
         outside every guard here. */
      ['/sr/liga/brdska-2019?pol=z', 'Brdska liga 2019', 'visitor'],
      /* A second competition, because seats over one record see only the branches that
         one record takes. `planinska-2027` is public, reachable from the list, and empty
         in every way `brdska-2019` is full: no events and no standing. */
      ['/sr/liga/planinska-2027', 'Planinska liga 2027', 'visitor'],
      /* And the competition that is not there, which is its own screen. */
      ['/sr/liga/ne-postoji', 'Ove lige nema.', 'visitor'],
      ['/sr/administracija/lige', 'RunTrace liga 2027', 'superadmin'],
      /* The same list with one competition open for change, which is where its box of races lives since
         the races moved from the list into the form of the competition, under the prizes. The plain seat
         above can no longer see them, so without this one every word of that box is held by nothing. */
      ['/sr/administracija/lige?izmena=1', 'Izmena lige', 'superadmin'],
    ] as const

    const drawn: Record<string, unknown> = screens

    for (const [route, ready, as] of SCREENS) {
      const seat = `${route} · ${as}`

      cleanup()
      renderAt(route, as, null, undefined, '2026-09-01')

      /* Waited for by something only this page draws once its own record has arrived.
         Two tab labels went in here first and neither waits for anything: „Rezultati"
         and „Propozicije" are both written by the shell on the change of route, before
         the record is there, so a page that drew nothing at all passed as if it had
         (measured 31.08. and 01.09.2026). */
      /* All of them, not one. The name of a competition stands both in its heading and
         in the line read out on arriving, and `findByText` throws on a second match
         (measured 01.09.2026). */
      await screen.findAllByText(new RegExp(ready))

      /* Waited on rather than read once, and on a shorter clock than the case itself.
         A screen arrives in two steps: `useRouteChrome` computes the title, the line
         read out on arriving takes it at once, and `applyHead` writes it into the tab
         one cycle later. Read between the two, the same screen answers twice, and the
         first draft of this file held one step in `text` and the other in `title` —
         two different moments of one screen, which is why it failed twice in thirteen
         runs on an untouched tree (review, 01.09.2026).

         The clock matters as much as the wait. Given the same twenty seconds as the
         case, a real change in the words never reports a difference: the case dies of
         its own timeout at the same instant, and vitest prints a bare „Test timed out"
         with no route and no diff, which reads exactly like the flake above. On a
         shorter clock the assertion loses first and says what changed (review,
         01.09.2026). */
      await waitFor(
        () => {
          expect(wordsDrawn(), seat).toEqual(drawn[seat])
        },
        { timeout: SLOW / 4 },
      )
    }

    /* The held file cannot carry a screen this loop never opens. */
    expect(Object.keys(drawn).sort()).toEqual(
      SCREENS.map(([route, , as]) => `${route} · ${as}`).sort(),
    )

    cleanup()
    renderAt('/sr/lige')
    expect(await screen.findByRole('heading', { level: 1, name: 'Lige' })).toBeVisible()

    const said = (branch: unknown): string[] => {
      if (typeof branch === 'string') {
        return [branch]
      }

      /* A branch of the dictionary may hold an object of names rather than a sentence,
         so the walk goes down rather than stopping at the first thing it meets. It was
         written for `leagues.parts`, three names of the two tabs a competition had until
         07.09.2026; those are gone with the tabs, and the walk stays, because the next
         branch of names would otherwise be read as nothing at all. */
      return branch !== null && typeof branch === 'object' ? Object.values(branch).flatMap(said) : []
    }

    expect(said(sr.leagues).filter((one) => /grupi[sš]/i.test(one))).toEqual([])

    /* The **whole** of `seo`, not the one branch named after this page. Asked of
       `seo.leagues` alone it passed while `seo.adminLeagues` next to it said the
       same thing in its own words and put it into the description of the screen in
       the administration (review, 31.08.2026): the third home, one step further
       along in the object the walk was already in. Nothing else under `seo` says
       the word, so reading all of it costs nothing. */
    expect(said(sr.seo).filter((one) => /grupi[sš]/i.test(one))).toEqual([])

    /* **And the written pages, which are the fifth home and the last one found.**
       The article „Liga kao pojam" said „Podela na kategorije zadaje se na nivou svake Lige" — the
       overturned rule itself, in the prose a member accepts on joining, standing while
       the field was gone from the model and the code. The owner had it deleted
       (31.08.2026).

       **Held as the whole section stands.** Three drafts before this one were wrong.
       Two were patterns: the first named two phrasings, so the same rule with the
       words in another order walked past; the second asked for a category and a league
       in one sentence, which refused a legitimate line about the category a
       **competitor** is in, and still let the rule back because the rulebook writes
       „lige" in lower case in thirty-five of the forty-six sentences that mention one.
       The third froze the article and stopped at its last sentence, so the same rule
       put one line further down — still under the article on a league, before the one
       on Round 'n' Around — passed with the whole gate green (all three measured in
       review, 31.08.2026). The four articles were renumbered on 22.10.2026 (owner, PDL
       "Uprošćavanje pravnih tekstova (22.10.2026)"), and the section is held as it now
       stands, numbers included. On 29.10.2026 the article was renamed „Prateće lige", and
       the explanation and the promotional sentence in the two articles after it went (owner,
       PDL "Urednička revizija Pravilnika, Uslova i Politike privatnosti (29.10.2026)").

       So the unit is the section, which is what a reader meets as one piece, and there
       is no edge left inside it. This is the first passage in this repo held word for
       word; the neighbouring guards read prose with patterns, and that is exactly why
       they kept missing this. The cost is the point: changing any of these four
       articles is a deliberate act that comes here too. */
    const SECTION_13 = `### Član 50. Prateće lige

Pored glavnog takmičenja postoje i Lige, zasebna takmičenja sa sopstvenim spiskom događaja koji tokom godine ulaze u njih. Spisak događaja sme da se menja tokom godine.

- Svaka Liga boduje se istim BTL bodovima. Posebnog sistema bodovanja nema.
- Svi članovi su u Ligi automatski, bez prijave.
- Svaka Liga ima svoju stranu i tabelu.

Šta se u pojedinoj Ligi osvaja određuje njen organizator i to nije predmet ovog pravilnika.

### Član 51. BTL Round 'n' Around

Ultramaraton u obliku slobodne trke: prati se ukupna kilometraža i ukupno vreme.

Trka može trajati nekoliko minuta ili nekoliko dana, a broj BTL bodova koji se na njoj skupi nije ničim ograničen.

Detalji će biti objavljeni na raspisu samog događaja u BTL kalendaru.

### Član 52. BTL dezorijentiring

Cilj je da se tokom sat vremena sakupi što više BTL bodova. Detalji će biti objavljeni na raspisu samog događaja u BTL kalendaru.

### Član 53. BTL sreda

Redovna trening okupljanja članova lige. Ne boduju se i ne ulaze ni u jednu tabelu.`

    const written = pages.flatMap((page) =>
      page.sections.map((one) => ({ slug: page.slug, heading: one.heading, body: one.body })),
    )
    const held = written.filter((one) => one.slug === 'pravilnik' && one.heading === "13. Prateća takmičenja i lige")

    expect(held, 'the section that carries the article on a league stands once').toHaveLength(1)
    expect(held[0]?.body).toBe(SECTION_13)

    /* **And the words the portal says about a competition, held as they stand**
       (`test/leagueWords.snapshot.json`).

       Four drafts tried to refuse the overturned rule by pattern and each was
       measured wrong. The first named two phrasings, so the words in another order
       walked past. The second asked for a category and a league in one sentence,
       which refused a legitimate line about the category a competitor is in and still
       let the rule back in lower case. The third froze the article and the rule went
       one line below it; the fourth froze the section and it went into the next
       section along. The fifth asked for a pairing and let through „na nivou svake
       **pojedinačne** Lige", „Podelu na kategorije zadaje svaka Liga", „Svaka Liga
       **definiše** svoje takmičarske kategorije", and the rule split across two
       sentences — while refusing „Bodovi se sabiraju na nivou cele lige, bez obzira
       na kategoriju", which says the opposite (all measured in review, 31.08.2026).

       Nothing has ever escaped from inside a text held as it stands. Every escape was
       outside the range. So the range is every word the dictionary says about a
       competition and every description the portal writes about itself, and the rule
       cannot be put back into any of them under any wording.

       **A sentence written straight into a component is not held here, and is not meant
       to be.** This holds only the branches its seats happen to take, and three rounds of
       review each found another branch it did not: no events, no rows, nothing written,
       no competitions at all, the cell that counts races while its file is on the way and
       again when it never arrives, the state a competition is edited in. Each was closed
       by opening one more seat, and the next round found the next branch. That is a class
       and it is swept in one place, by reading the source of the four components rather
       than by contriving the state each branch needs
       (`pages/league/componentWords.test.ts`).

       What stays open is the rest of the portal, where nothing keeps Serbian prose out of
       a `.tsx` file at all. That is a rule about the whole portal rather than about this
       change, and it is written down in `btl-produkt/PENDING.md` instead of being
       invented here.

       The cost is the same as everywhere this is done: a deliberate change to any of
       these words is made here too. The lead sentence alone has carried this rule
       twice and been corrected twice, which is what that cost buys. */
    expect(sr.leagues).toEqual(words.leagues)

    /* **And what the portal says about the pages of a standing**, which is neither under
       `leagues` nor under `seo` and so was held by nothing. `pager.leagueStanding` is the
       name a reader working by ear hears for the pages of a competition's standing; it is
       drawn only once a competition has more placed than fit on one page, which no seat
       above has, and the one case that names it reads its text out of the dictionary and
       so cannot fall. The overturned rule was appended to it and the whole gate stayed
       green (review, 01.09.2026). The branch is five words long, so holding all of it
       costs nothing. */
    expect(sr.pager).toEqual(words.pager)

    /* **And what the portal says when the record does not arrive.** `Resource` draws
       `data.error` in place of the whole screen, competition screens included, so the
       sentence a visitor reads when `leagues.json` fails is the portal speaking about a
       competition as much as anything else on the page. No seat above is in that state,
       and the one case that draws it matches by substring, so the overturned rule
       appended to `data.error` passed the whole gate (review, 01.09.2026). Five words,
       held whole: the fifth is `data.retry`, the word of the button that asks again for a list
       that could not be read (02.10.2026, PENDING stavka 368). */
    expect(sr.data).toEqual(words.data)

    /* **The whole of `seo`, not the four names about competitions.** Held as four, the
       rule went into `seo.rulebook.description`, which is the sentence a search engine
       shows for the rulebook and still under the hundred and sixty characters that
       description is allowed (review, 31.08.2026). Every description the portal writes
       is one place a rule can be put, so every one of them is held.

       The loop walks the **snapshot**, so an emptied snapshot would make no assertion
       at all — but the comparison of key sets below catches that on its own, and a
       floor beside it was a rule with nothing left to do (review, 31.08.2026). It is
       the key sets that keep this from being a check over nothing. */
    const seo: Record<string, unknown> = sr.seo

    for (const [key, said] of Object.entries(words.seo)) {
      expect(seo[key], `seo.${key}`).toEqual(said)
    }

    /* And no description has appeared that the snapshot does not know. */
    expect(Object.keys(seo).sort()).toEqual(Object.keys(words.seo).sort())
  }, SLOW)
})

describe('a member whose fee has run out, in the tables', () => {
  /* The history in league seasons, because no season before 2027 is on these screens
     (`test/leagueSeasons.ts`). */
  playTheHistoryAsLeagueSeasons()

  /* **BOTH CASES BELOW CHANGED ON 21.09.2026, AND THE FIRST OF THEM IS A COST RATHER
     THAN A DECISION TAKEN HERE.** PDL P11 has two halves: the name stays in the table
     of the season they were a member of, and the link goes because the profile it
     pointed at is hidden as though it did not exist. Both halves used to be drawn off
     the member's own record, which the generated file still carries with a flag on it.
     `/api/competitors` does not answer for such a member at all (owner, 13.09.2026), so
     the standing - which is built out of that list - has no row of theirs to draw in
     any season, history or not.

     Two of the owner's own decisions meet here and only he can part them. It is in
     `PENDING.md` as a question and measured below as what it is. */
  it('is not in the table of a season they raced, because the answer has no record', async () => {
    // Read on a day well after 2017, so that season is history.
    const { stop } = membersAsServed()

    try {
      renderAt(`/sr/tabela?sezona=${String(inLeague(2017))}`, 'visitor', null, undefined, '2026-06-01')

      const table = await screen.findByRole('table')

      expect(within(table).queryByText(/Vojislav Antonijević/)).not.toBeInTheDocument()
      // Everybody else is still there and still a link, or this would pass on an empty table.
      expect(within(table).getAllByRole('link').length).toBeGreaterThan(0)
    } finally {
      stop()
    }
  })

  it('is not in the table of the season that is running now either', async () => {
    /* The same table, the same season, read on a day inside it. This half of the rule
       is unchanged and is now kept by the answer rather than by the portal: on a day in
       2017 that table is the season now, and they are not in it because they are not in
       the list.
     *
     * Read through the simulated clock and not through the SEASON constant, which is
     * 2027 for ever and would say the wrong thing about every year after it. */
    const { stop } = membersAsServed()

    try {
      renderAt(`/sr/tabela?sezona=${String(inLeague(2017))}`, 'visitor', null, undefined, `${String(inLeague(2017))}-06-01`)

      await screen.findByRole('table')
      expect(screen.queryByText(/Vojislav Antonijević/)).not.toBeInTheDocument()
    } finally {
      stop()
    }
  })
})

describe('the top boards, when a member on them has left the league', () => {
  /* The history in league seasons, because no season before 2027 is on these screens
     (`test/leagueSeasons.ts`). */
  playTheHistoryAsLeagueSeasons()

  it('keep the name on the board and take the link off it', async () => {
    /* PDL P11 again, on the one page that builds its links from a helper rather
       than from the shared component. Nobody in the generated data is both
       inactive and on a board, so the list is made inactive here: without it the
       branch exists and nothing ever walks it. */
    /* **EVERYBODY HIDING, WHICH IS THE ONE REASON LEFT SINCE 21.09.2026.** This used to
       answer with every member and `active: false` on each of them. `/api/competitors`
       has no such flag - a member whose fee has run out is not on the list at all (owner,
       13.09.2026) - and answering with the empty list instead would be measuring nothing,
       because the standing is built out of that list and would have no rows to carry a
       link or not. Hiding is the other half of the same rule (P23) and it is the half
       that leaves a row standing, which is exactly the arrangement this case is for: rows
       there, links not. Read as a visitor, because a hidden profile is hidden from nobody
       else. */
    const real = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      if (String(input) !== '/api/competitors') {
        return real(input)
      }

      const all: Record<string, unknown>[] = await (await real(input)).json()

      return new Response(
        JSON.stringify(all.map((one) => ({ ...one, profileHidden: true }))),
        { status: 200 },
      )
    })

    try {
      renderAt(`/sr/top-liste?sezona=${String(inLeague(2019))}`)

      const board = await screen.findByRole('table', { name: 'Najviše kilometara' })
      const names = within(board)
        .getAllByRole('row')
        .slice(1)
        .map((row) => first(within(row).getAllByRole('cell')).textContent)

      expect(names.length).toBeGreaterThan(0)
      expect(names.every((one) => one !== null && one.trim() !== '')).toBe(true)
      expect(within(board).queryAllByRole('link')).toHaveLength(0)
    } finally {
      globalThis.fetch = real
    }
  })
})

describe('the front page, in the season running now', () => {
  /* The history in league seasons (`test/leagueSeasons.ts`): the front page shows the
     running season and nothing before 2027, so read on a day of 2017 it would draw an empty
     2027 and the case below would hold of a page with nobody on it. */
  playTheHistoryAsLeagueSeasons()

  it('has nobody on it whose fee has run out', async () => {
    /* PDL P11: they are not in the season now at all, and the top ten and the
       turning chart are that season's standing in another shape. Read on a day
       inside the one season 000032 raced, so they would be there if the rule
       were not kept. */
    renderAt('/sr', 'visitor', null, undefined, `${String(inLeague(2017))}-06-01`)

    await screen.findAllByRole('heading', { name: /Top 10/ }, { timeout: HALF })
    /* Somebody is on it, or the line under this one says nothing. */
    expect(await screen.findByRole('heading', { name: `Sezona ${String(inLeague(2017))}.` }, { timeout: HALF })).toBeVisible()
    await waitFor(() => {
      expect(
        screen.getAllByRole('link').filter((one) => one.getAttribute('href')?.includes('/takmicar/')),
      ).not.toEqual([])
    }, { timeout: HALF })
    expect(screen.queryByText(/Vojislav Antonijević/)).not.toBeInTheDocument()
  }, SLOW)

  /* **The Top 10 of the front page is filled with members who have not scored until 1.1.2027, and
     from that day only with those who have** (owner, 17.10.2026, against the recommendation put to
     him). The history moved into league seasons has nothing in 2027, so a page read on either of
     these two days draws the same empty season, and the day alone is what tells them apart. */
  describe.each([
    ['2026-12-31', true],
    ['2027-01-01', false],
  ])('read on %s', (day, filled) => {
    it.each(['Top 10 muškarci', 'Top 10 žene'])(
      `${filled ? 'holds' : 'does not hold'} members who have not scored on the board "%s"`,
      async (name) => {
        renderAt('/sr', 'visitor', null, undefined, day)

        const board = await screen.findByRole('region', { name }, { timeout: HALF })
        const faces = within(board).queryAllByRole('link', { name: /^\d+\. / })

        /* Both genders have joined members in the served list, so a filled board is never empty. */
        expect(faces.length > 0).toBe(filled)
        expect(faces).toHaveLength(filled ? 10 : 0)
      },
      SLOW,
    )
  })
})
