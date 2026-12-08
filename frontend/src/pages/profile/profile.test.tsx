import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { at, first, must, selectElement } from '../../test/at'
import { inLeague, playTheHistoryAsLeagueSeasons } from '../../test/leagueSeasons'
import { renderAt } from '../../test/render'
import { SLOW } from '../../test/slow'
import { membersAsServed, serverThat } from '../../test/serverAnswers'
import { aCompetitor } from '../../test/theAnswer'
import { setupUser } from '../../test/user'
import { clearResourceCache, loadResource } from '../../data/client'
import sr from '../../i18n/sr.json'
import { formatNumber, formatPoints, formatShortDate } from '../../i18n/format'
import type { AgeBand } from '../../data/categories'
import type { Competitor, Result } from '../../data/types'
import { awardsOf } from './awards'
import { shortBio } from './bio'
import { whoRan } from '../../test/whoRan'

/* The parts of the profile that a screen alone cannot show: the cut on a long
 * biography, the awards of somebody who has won nothing, and the one piece of
 * layout jsdom refuses to compute. */

describe('the biography, cut to fit beside the widgets', () => {
  it('leaves a short one alone', () => {
    expect(shortBio('Trčim zbog druženja.')).toBe('Trčim zbog druženja.')
  })

  it('cuts a long one at a word, never in the middle of one', () => {
    const long = `${'reč '.repeat(200)}kraj`
    const cut = shortBio(long)

    expect(cut.length).toBeLessThanOrEqual(361)
    expect(cut.endsWith('…')).toBe(true)
    // The character before the ellipsis is the end of a word, not half of one.
    expect(cut.slice(-2, -1)).not.toBe(' ')
    expect(long.startsWith(cut.slice(0, -1))).toBe(true)
  })

  it('cuts one long word rather than refusing to cut', () => {
    // Nothing on the portal writes like this; a row that arrives from somewhere
    // else might, and the layout still has to survive it.
    const wall = 'a'.repeat(900)

    expect(shortBio(wall)).toHaveLength(361)
  })

  it('cuts the long one in the data, so the third card stays level with the other two', async () => {
    /* The rotation hands out nothing longer than two hundred and thirty seven
       characters, so until 000009 was given a long one the limit had nothing to
       act on and the card that has to finish where the two beside it finish was
       never once asked to. Measured in the browser at the limit: all three cards
       come to the same height and the words do not spill. */
    renderAt('/sr/takmicar/000009')

    const card = await screen.findByRole('heading', { name: 'Svojim rečima' })
    const text = must(must(card.parentElement, 'a parent').textContent, 'text')

    expect(text).toContain('…')
    expect(text.length).toBeLessThan(400)
  })

  it('now cuts a biography that used to fit', () => {
    /* The limit came down from six hundred to three hundred and sixty when the
       widget beside it lost its heading and a row (owner, 31.07.2026). A text
       right on the old limit must now be cut, or the card grows past the two it
       stands beside and the row of three stops being a row. */
    const wasFine = 'reč '.repeat(150).trim()

    expect(wasFine.length).toBeGreaterThan(361)
    expect(shortBio(wasFine).endsWith('…')).toBe(true)
  })
})

describe('what a competitor has won', () => {
  /* The history in league seasons, because no place taken before 2027 is a trophy (PDL P27;
     `test/leagueSeasons.ts`). Moved forward it still holds a 2026, the history's 2010, which
     000021 won alone: the one season the screen below must leave off. */
  playTheHistoryAsLeagueSeasons()

  it('lists no season before the league, though the history has one she won', async () => {
    renderAt('/sr/takmicar/000021/priznanja?sezona=sve')

    const table = await screen.findByRole('table', { name: 'BTL pehari' }, { timeout: SLOW / 2 })
    const seasons = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => Number(first(within(row).getAllByRole('cell')).textContent))

    expect(seasons).toContain(inLeague(2012))
    expect(seasons.filter((season) => season < 2027)).toEqual([])
  }, SLOW)

  it('says so plainly where they have won nothing', async () => {
    // 000031 has never raced, so no board has ever had them on it.
    renderAt('/sr/takmicar/000031/priznanja')

    /* Named for what the screen actually holds. P16 also gives a medal for
       twelve points and figures for the boards of Article 25 of the old rulebook (2017
       through 2021, whose Article 25 hands out the figures; this rulebook is
       numbered differently and was never meant here), and neither is
       here yet, so "no award at all" would have been a claim the screen cannot
       make. */
    expect(await screen.findByText('Ovaj takmičar još nema nijedan BTL pehar.')).toBeVisible()
    expect(screen.getByText('Još nijedan dukat.')).toBeVisible()
  })

  it('lists the seasons a place was taken in, newest first', async () => {
    renderAt('/sr/takmicar/000001/priznanja?sezona=sve')

    const table = await screen.findByRole('table', { name: 'BTL pehari' })
    const seasons = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => Number(first(within(row).getAllByRole('cell')).textContent))

    expect(seasons.length).toBeGreaterThan(0)
    expect([...seasons].sort((left, right) => right - left)).toEqual(seasons)
  })

  it('writes the place that was taken, not the row it is drawn in', async () => {
    /* The table is ordered by season, newest first, and only then by place
       (pages/profile/awards.ts). So a member who came second in one season and
       first in the one before reads „2." above „1.", and a table numbering its
       own rows would print those the other way round.

       This is the one screen on the portal where the two genuinely differ, and
       it went unguarded through two attempts to say where the rule was held. A
       review replaced the place with the row index twice over, once in
       `awards.ts` and once here, and all 1849 tests passed both times: the
       first because the standing it reads is numbered densely and nothing is
       cut out of it, the second because nobody was looking.

       Read against the awards themselves rather than against a number written
       here, and only where a member has two, since one row cannot disagree with
       its own index. */
    renderAt('/sr/takmicar/000001/priznanja?sezona=sve')

    const table = await screen.findByRole('table', { name: 'BTL pehari' })
    const rows = within(table).getAllByRole('row').slice(1)
    const places = rows.map((row) => at(within(row).getAllByRole('cell'), 2).textContent)

    /* Pinned to the places the ladder actually gave, and not merely to „these
       are not 1, 2, 3". A review moved every place up by one and that weaker
       assertion passed: the column then read „3." where the member came second
       and „2." where they came first, so the screen claimed a trophy nobody
       won (PDL P16 gives one to the first three). Worked out here from the same
       records the screen reads, so a change in the seed says so instead of
       passing. */
    const competitors = await loadResource<Competitor[]>('competitors')
    const results = await loadResource<Result[]>('results')
    const me = must(
      competitors.find((one) => one.memberNumber === '000001'),
      'the member whose trophies are on screen',
    )
    const won = awardsOf(me, competitors, results)

    expect(rows.length).toBeGreaterThan(1)
    expect(places).toEqual(won.map((one) => `${String(one.position)}. mesto`))
    /* The points beside the place, for the same reason and found the same way:
       a review moved every one of them by one and nothing noticed. A row of
       this table is two facts about one season, and a table that gets either of
       them wrong says the member won something they did not. */
    expect(rows.map((row) => at(within(row).getAllByRole('cell'), 3).textContent)).toEqual(
      won.map((one) => formatPoints(one.points, 'sr')),
    )
    /* And they really do differ from the row numbers, or the line above would
       hold just as well over a table that counted itself. */
    expect(places).not.toEqual(rows.map((_, index) => `${String(index + 1)}. mesto`))
  })

  it('is not there at all for a member who is no longer active', async () => {
    /* On the answer since 21.09.2026: such a member is not on `/api/competitors` at all
       (owner, 13.09.2026), and the generated file still carries them, so a case read off
       the file would open the very page PDL P11 closes. */
    const { stop } = membersAsServed()
    const { router } = renderAt('/sr/takmicar/000032/priznanja')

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
})

describe('clearing the filters', () => {
  /* EACH AXIS ON ITS OWN DRAWS THE BUTTON: a length chosen over the whole career is a filter, and the
     season being „all of them" is not one, so the button follows the length there and nothing else. */
  it('is offered for a length alone, over the whole career, and not for the whole career alone', async () => {
    const first = renderAt('/sr/takmicar/000002?sezona=sve&duzina=ultra')

    expect(await screen.findByRole('button', { name: 'Poništi filtere' }, { timeout: SLOW / 2 })).toBeVisible()
    first.unmount()

    renderAt('/sr/takmicar/000002?sezona=sve')

    expect(await screen.findByRole('table', { name: 'Trke' }, { timeout: SLOW / 2 })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Poništi filtere' })).toBeNull()
  }, SLOW)

  it('puts the reader back on the season the profile opens on', async () => {
    const user = setupUser()
    renderAt('/sr/takmicar/000007?sezona=2014&duzina=half')

    expect(await screen.findByText(/nema nijednog rezultata/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Poništi filtere' }))

    expect(screen.getByRole('table', { name: 'Trke' })).toBeVisible()
    // The length is a row of six now, and the one that is on says which.
    expect(screen.getByRole('button', { name: 'Sve distance' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: '42,2 km, Maraton' })).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('the length, as one row of six', () => {
  it('narrows the table on one click and says which one is on', async () => {
    const user = setupUser()
    const { router } = renderAt('/sr/takmicar/000002?sezona=sve')

    /* Counted as the heading counts them, not as the table draws them: the table
       grows as it is read and stops at fifty, so the number of rows on screen is
       a fact about how far somebody has scrolled (CompetitorProfile.tsx). */
    await screen.findByRole('table', { name: 'Trke' })
    const all = Number(must(document.querySelector('.profile__count')?.textContent, 'the count beside the heading'))

    await user.click(screen.getByRole('button', { name: '21,1 km, Polumaraton' }))
    /* And the rows really are only that length. The count above is the same
       expression the table draws from, so on its own it cannot tell a
       filtered table from an unfiltered one under a filtered heading. */
    const lengths = within(screen.getByRole('table', { name: 'Trke' }))
      .getAllByRole('row')
      .slice(1)
      .map((row) => must(at(within(row).getAllByRole('cell'), 2).textContent, 'the length cell'))
      .map((text) => text.split(':')[0])

    expect(lengths.length).toBeGreaterThan(0)
    expect([...new Set(lengths)]).toEqual(['Polumaraton'])

    const narrowed = Number(must(document.querySelector('.profile__count')?.textContent, 'the count beside the heading'))

    expect(narrowed).toBeLessThan(all)
    expect(narrowed).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: '21,1 km, Polumaraton' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Sve distance' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    // One click, and the choice is in the address so the link carries it.
    expect(router.state.location.search).toContain('duzina=half')
  })

  it('drops the length out of the address again when all of them are chosen', async () => {
    const user = setupUser()
    const { router } = renderAt('/sr/takmicar/000002?sezona=sve&duzina=half')

    await screen.findByRole('table', { name: 'Trke' })
    expect(router.state.location.search).toContain('duzina=half')

    await user.click(screen.getByRole('button', { name: 'Sve distance' }))

    // Written into the address only where it differs from the default, so an
    // address stays as short as it can be.
    expect(router.state.location.search).not.toContain('duzina')
    expect(router.state.location.search).toContain('sezona=sve')
  })

  it('is the very row the front page has: the same group, the same buttons, the short word on screen and the full name read out', async () => {
    renderAt('/sr/takmicar/000002?sezona=sve')

    await screen.findByRole('table', { name: 'Trke' })

    const group = screen.getByRole('group', { name: 'Distanca' })

    expect(group).toHaveClass('seg')

    const buttons = within(group).getAllByRole('button')

    expect(buttons).toHaveLength(6)

    for (const one of buttons) {
      expect(one).toHaveClass('seg__b')
    }

    /* The word on the button is inside its name (WCAG 2.5.3), and the rest of the name is in text a
       screen reader reads and the eye does not (`visually-hidden`), at every width. */
    expect(within(group).getByRole('button', { name: 'Kratke, Kraća trka' })).toBeVisible()
    expect(within(group).getByRole('button', { name: 'Kratke, Kraća trka' }).querySelector('.visually-hidden')).toHaveTextContent(
      'Kraća trka',
    )
    expect(within(group).getByRole('button', { name: '42,2 km, Maraton' })).toBeVisible()
    expect(within(group).getByRole('button', { name: 'Sve distance' })).toBeVisible()
  })

  it('has no styles of its own for the row: the front page and the profile draw one sheet', () => {
    const css = readFileSync(join(process.cwd(), 'src/pages/Profile.css'), 'utf-8')

    expect(css).not.toMatch(/\.profile__length/)
  })
})

describe('the five lengths, as five colours', () => {
  /* That each length has a colour of its own in the palette
     moved to `styles/lengthDots.test.ts` on 30.08.2026, where it is asked of
     `DOTS` rather than of five names written out here. The ring on this page
     draws one slice per length and stays at five; the calendar carries a sixth
     dot for a race that fixes no length, and a list written by hand had nothing
     to say about it. */

  it('turns the slices and not the figures in the middle of them', () => {
    const css = readFileSync(join(process.cwd(), 'src/components/CategoryDonut.css'), 'utf-8')

    expect(css).toContain('.donut__ring')
    expect(css).toContain('transform: rotate(-90deg)')
    // The names beside the ring, and the lines that ran to them, are gone.
    expect(css).not.toContain('donut-leader')
    expect(css).not.toContain('writing-mode')
  })
})

describe('a season in which both a trophy and a plaque were taken', () => {
  /* Built by hand rather than found in the generated data, because what has to
     be shown is one competitor on two boards in one season: the general standing
     of their gender, and their own category inside it. Both give out three
     (PDL P16), so somebody near the top of a small field takes both. */
  const person = (memberNumber: string, ageBand: AgeBand) => ({
    memberNumber,
    firstName: 'Probni',
    lastName: memberNumber,
    gender: 'M' as const,
    city: 'Čačak',
    country: 'RS',
    category: { season: 2027, ageBand, beginner: false },
    categories: [{ season: 2027, ageBand, beginner: false }],
    firstSeason: 2020,
    active: true,
    membershipBasis: 'payment' as const,
    referralCode: 'proba0000',
    referredBy: null,
    teamId: null,
    teamSince: null,
    profileHidden: false,
    birthdayShown: 'none' as const,
    photo: null,
    smallPhoto: null,
    crop: null,
    bio: '',
  })

  let made = 0

  const race = (memberNumber: string, points: number, date = '2027-05-01') => ({
    id: (made += 1),
    memberNumber,
    raceId: 1,
    raceName: 'Proba, polumaraton',
    eventName: 'Proba',
    eventSlug: 'proba',
    date,
    distanceKm: 10,
    ascentM: 0,
    descentM: 0,
    seconds: 3000,
    points,
    category: 'short' as const,
    inItsSeason: true,
    inItsStanding: true,
    runner: whoRan(memberNumber),
  })

  it('carries both, the better place first', () => {
    const mine = person('000101', '25-39')
    const others = [person('000102', '25-39'), person('000103', '55+')]
    const results = [
      race('000101', 100),
      race('000102', 200),
      race('000103', 300),
    ]

    const awards = awardsOf(mine, [mine, ...others], results)

    /* Third of the three overall, second of the two in the age band, and the
       better place is listed first. */
    expect(awards.map((one) => one.kind)).toEqual(['category', 'overall'])
    expect(awards.map((one) => one.position)).toEqual([2, 3])
    expect(first(awards).category).not.toBe('')
    expect(at(awards, 1).category).toBe('')
  })

  it('carries nothing from a season the competitor was not in the top three of', () => {
    const mine = person('000101', '25-39')
    const others = Array.from({ length: 5 }, (_, index) => person(`00020${index}`, '25-39'))
    const results = [
      race('000101', 1),
      ...others.map((one, index) => race(one.memberNumber, 100 + index)),
    ]

    expect(awardsOf(mine, [mine, ...others], results)).toEqual([])
  })

  it('carries nothing from a season before the league, though it was won outright', () => {
    /* PDL P27: „nijedan istorijski rezultat ne ulazi u tabele, rang liste, priznanja ni „all
       time" statistiku." First of three in 2026 and first of three in 2027, on two different
       days, and only the season of the league is a trophy. */
    const mine = person('000101', '25-39')
    const others = [person('000102', '25-39'), person('000103', '25-39')]
    const results = [
      race('000101', 300, '2026-06-06'),
      race('000102', 200, '2026-06-07'),
      race('000103', 100, '2026-06-08'),
      race('000101', 300, '2027-05-01'),
      race('000102', 200, '2027-05-02'),
      race('000103', 100, '2027-05-03'),
    ]

    expect([...new Set(awardsOf(mine, [mine, ...others], results).map((one) => one.season))]).toEqual([
      2027,
    ])
  })
})

describe('the address stays as short as it can be', () => {
  /* The history in league seasons: no place taken before 2027 is a trophy (PDL P27), so the
     cases below that read trophies stand on the history moved forward (`test/leagueSeasons.ts`). */
  playTheHistoryAsLeagueSeasons()

  it('carries the season only where it differs from the default', async () => {
    const user = setupUser()
    const { router } = renderAt('/sr/takmicar/000007')

    await screen.findByRole('heading', { level: 1 })
    const season = selectElement(screen.getByLabelText('Godina'))
    const another = must(at(within(season).getAllByRole('option'), 1).getAttribute('value'), 'value')

    /* All of them is the default (owner, 31.07.2026), so the bare address is
       the one that means it. Read from the router: a memory router never
       touches window.location, so an assertion against it passes no matter
       what the screen does. */
    expect(season.value).toBe('sve')
    expect(router.state.location.search).toBe('')

    await user.selectOptions(season, another)
    expect(router.state.location.search).toBe(`?sezona=${another}`)

    // And choosing all of them again takes it back out.
    await user.selectOptions(season, 'sve')
    expect(router.state.location.search).toBe('')
  })

  it('names the board a place was taken on, in both kinds', async () => {
    /* 000005 has taken a place in the general standing as well as in a
       category. Over the whole career: the trophies are narrowed by the season
       now (owner, 31.07.2026), and the season now has none in it. */
    renderAt('/sr/takmicar/000005/priznanja?sezona=sve')

    const table = await screen.findByRole('table', { name: 'BTL pehari' })
    const boards = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => at(within(row).getAllByRole('cell'), 1).textContent)

    expect(boards.some((one) => one === 'Generalni plasman')).toBe(true)
    expect(boards.some((one) => one?.startsWith('Kategorija'))).toBe(true)
  })

  it('holds the label of a category board on one line', async () => {
    /* The label reads „Kategorija M 55+" since 18.10.2026 and broke in two at 360px on every row
       (PENDING 29125): `styles/table.css` says `.table__category` is `nowrap` (held by
       `styles/categoryCell.test.ts`) and the cell has to wear it, which neither the sheet nor the
       text can say. Asked of the rows that name a category, which is what the label is of. */
    renderAt('/sr/takmicar/000005/priznanja?sezona=sve')

    const table = await screen.findByRole('table', { name: 'BTL pehari' })
    const boards = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => at(within(row).getAllByRole('cell'), 1))
    const ofACategory = boards.filter((one) => one.textContent?.startsWith('Kategorija') === true)

    expect(ofACategory.length, 'no category board is drawn, so nothing is measured').toBeGreaterThan(0)
    expect(ofACategory.filter((one) => !one.classList.contains('table__category'))).toEqual([])
  })
})

describe('an empty table says which of the four kinds of nothing it is', () => {
  it('names the length where the season is all of them', async () => {
    /* Never raced at all is a different fact from raced but not this season, and
       that from raced but never at this length. A reader told the wrong one goes
       looking for a fault in the portal. */
    renderAt('/sr/takmicar/000031?sezona=sve&duzina=ultra')

    await screen.findByRole('heading', { level: 1 })
    expect(screen.getByText('Na ovom profilu još nema nijednog rezultata.')).toBeVisible()
  })

  it('names the length for somebody who has raced, but never that far', async () => {
    // 000002 has raced a hundred and thirteen times and never an ultra.
    renderAt('/sr/takmicar/000002?sezona=sve&duzina=ultra')

    expect(
      await screen.findByText('Nema nijednog rezultata izabrane distance.'),
    ).toBeVisible()
  })

  it('names both where both are chosen', async () => {
    renderAt('/sr/takmicar/000002?sezona=2018&duzina=ultra')

    /* Waited on the button that stands beside every empty table, then the sentence is read at
       once: a wrong sentence fails here on the words, not on the clock of the case. */
    await screen.findByRole('button', { name: 'Poništi filtere' })
    expect(screen.getByText('Za izabranu godinu i distancu nema nijednog rezultata.')).toBeVisible()
  })
})

describe('a member whose fee has run out', () => {
  /* **Both cases read the answer and not the generated file, since 21.09.2026.** The rule
     is the same one it always was (PDL P11) and the portal no longer keeps it: such a
     member is not on `/api/competitors`, so there is nothing to leave off a list. The file
     still carries them with a flag, so a case that read it would be measuring the seed. */
  let putTheDiscBack = () => {}

  beforeEach(() => {
    putTheDiscBack = membersAsServed().stop
  })

  afterEach(() => {
    putTheDiscBack()
  })

  it('is on no list of this season, and nowhere carries a link', async () => {
    /* PDL P11: "u tabeli tekuće godine se ne pojavljuje uopšte", "link ka
       profilu postoji samo dok je članarina aktivna". 000032 is the first such
       member in the data, and being the newest number they went straight to the
       top of "Najnoviji članovi" on the front page, linking to a profile this
       change had just made unreachable. That widget has since gone (owner,
       31.07.2026) and the rule has not: the boards and the turning chart draw
       the same field, so the front page is still where this is proved. */
    renderAt('/sr')

    expect(await screen.findByRole('heading', { name: 'Top 10 muškarci' })).toBeVisible()
    expect(screen.queryByRole('link', { name: /Vojislav Antonijević/ })).not.toBeInTheDocument()
  })

  it('is not among the competitors either', async () => {
    renderAt('/sr/takmicari')

    await screen.findByRole('heading', { level: 1, name: 'Takmičari' })
    expect(screen.queryByText('Vojislav Antonijević')).not.toBeInTheDocument()
  })
})

describe('the season, over both parts of the profile', () => {
  /* The history in league seasons: no place taken before 2027 is a trophy (PDL P27), so the
     cases below that read trophies stand on the history moved forward (`test/leagueSeasons.ts`). */
  playTheHistoryAsLeagueSeasons()

  it('narrows the trophies too, and says which kind of empty it is', async () => {
    /* One control at the top of the page governs the results and the trophies
       alike (owner, 31.07.2026). 000001 has trophies, but not in every season,
       so a season without one has to say that rather than that there are none
       at all. A season he raced in, since a profile offers no other (owner,
       02.11.2026): he has results in 2020 and no trophy from it. */
    renderAt(`/sr/takmicar/000001/priznanja?sezona=${String(inLeague(2020))}`)

    expect(
      await screen.findByText('U izabranoj sezoni nije osvojen nijedan BTL pehar.'),
    ).toBeVisible()
    expect(screen.queryByText('Ovaj takmičar još nema nijedan BTL pehar.')).not.toBeInTheDocument()
  })

  /* The awards part holds the year from the address against its list exactly as the overview
     does, and since 02.11.2026 that list is only the years with results, so the hold decides
     something there too. A select shows its first option for a value it does not carry, so the
     control alone would read „sve" while the trophies below were narrowed to the year asked for
     (review of PR 670, round 2). Read at once after the heading, so a wrong page fails on the words. */
  it('reads the trophies in all of them when the address names a year the member never raced', async () => {
    renderAt('/sr/takmicar/000001/priznanja?sezona=1999')

    await screen.findByRole('heading', { level: 1 })

    expect(selectElement(screen.getByLabelText('Godina')).value).toBe('sve')
    expect(screen.getByRole('table', { name: 'BTL pehari' })).toBeVisible()
    expect(screen.queryByText('U izabranoj sezoni nije osvojen nijedan BTL pehar.')).not.toBeInTheDocument()
  })

  it('opens on all of them, which is what a profile is', async () => {
    /* Owner, 31.07.2026. A profile is somebody's whole running life, and the
       question it answers first is what they have done rather than what they
       have done since January; opening on the running season leaves it empty
       for the first weeks of every year. It opened on the running season for
       part of one day, and on the newest season they had raced before that. */
    renderAt('/sr/takmicar/000001', 'visitor', null, undefined, '2022-06-01')

    await screen.findByRole('heading', { level: 1 })

    expect(selectElement(screen.getByLabelText('Godina')).value).toBe('sve')
  })

  it('will not take a year that only looks like one', async () => {
    /* Four digits, not merely digits: `02010` is not 2010, and letting it
       through puts the control on a value none of its own options carry, so the
       table shows one year and the control shows another. */
    renderAt('/sr/takmicar/000001?sezona=02010', 'visitor', null, undefined, '2022-06-01')

    await screen.findByRole('heading', { level: 1 })

    expect(selectElement(screen.getByLabelText('Godina')).value).toBe('sve')
  })

  /* The choice travels between the two parts of one profile, because it lives
     in the address and every link in the control carries the query. */
  it('keeps the season chosen while moving between the two parts', async () => {
    const user = setupUser()
    /* A year 000001 has results in, as the history is played here: a year without any is not
       offered on the profile at all (owner, 02.11.2026). */
    const year = String(inLeague(2019))
    renderAt(`/sr/takmicar/000001?sezona=${year}`)

    await screen.findByRole('heading', { level: 1 })
    expect(selectElement(screen.getByLabelText('Godina')).value).toBe(year)

    await user.click(within(screen.getByRole('navigation', { name: 'Delovi profila' })).getByRole('link', { name: 'Priznanja' }))

    expect(selectElement(await screen.findByLabelText('Godina'))).toHaveValue(year)
  })
})

describe('the years a profile offers', () => {
  /* The history as the files carry it, not moved into league seasons: the question is which
     calendar years a person ran in. */
  /* Owner, 02.11.2026: a year with no result „ne treba da se pojavi kao opcija za tog takmicara u
     njegovoj listi". Read in 2027, when the running year is one 000002 has nothing in, so a list
     that still added the running year would carry it. */
  it('offers only the years the member has results in, not the running one', async () => {
    renderAt('/sr/takmicar/000002', 'visitor', null, undefined, '2027-06-01')

    await screen.findByRole('heading', { level: 1 })
    const offered = within(selectElement(screen.getByLabelText('Godina')))
      .getAllByRole('option')
      .map((option) => option.getAttribute('value'))

    expect(offered).toEqual(['sve', '2026', '2021', '2020', '2019', '2018', '2017', '2016', '2015'])
  })

  /* And a year an address names is no exception: 000002 has nothing in 2010, so the profile opens
     on all of them rather than on an empty year it would have to add to the list. */
  it('opens on all of them when the address names a year without results', async () => {
    renderAt('/sr/takmicar/000002?sezona=2010')

    await screen.findByRole('heading', { level: 1 })
    const picker = selectElement(screen.getByLabelText('Godina'))

    expect(picker.value).toBe('sve')
    expect(within(picker).queryByRole('option', { name: '2010' })).not.toBeInTheDocument()
    /* And what is below the control is all of them too. A select shows its first option for a
       value it does not carry, so the control alone would read „sve" while the table below was
       read in 2010 and stood empty (review of PR 670). */
    expect(screen.getByRole('table', { name: 'Trke' })).toBeVisible()
    expect(screen.queryByText(/nema nijednog rezultata/i)).not.toBeInTheDocument()
  })

  /* The awards part stands under the same control, so it offers the same years: a list of its own
     added the running year, and a year chosen there was lost on the way to the overview (review of
     PR 670; owner, 31.07.2026: „ono što se odabere ostaje dok se prelazi između dva taba"). */
  it('offers the same years on the awards part, and a year chosen there survives the way across', async () => {
    const user = setupUser()
    renderAt('/sr/takmicar/000002/priznanja?sezona=2019', 'visitor', null, undefined, '2027-06-01')

    await screen.findByRole('heading', { level: 1 })
    const offered = within(selectElement(screen.getByLabelText('Godina')))
      .getAllByRole('option')
      .map((option) => option.getAttribute('value'))

    expect(offered).toEqual(['sve', '2026', '2021', '2020', '2019', '2018', '2017', '2016', '2015'])
    expect(selectElement(screen.getByLabelText('Godina')).value).toBe('2019')

    await user.click(within(screen.getByRole('navigation', { name: 'Delovi profila' })).getByRole('link', { name: 'Rezultati' }))

    expect(selectElement(await screen.findByLabelText('Godina'))).toHaveValue('2019')
  })
})

/**
 * THE WALL OF DUCATS, ONCE THE PAGE HAS DRAWN.
 *
 * Waited for by the heading of the section, which stands whether he holds ducats or none, and then read
 * without waiting. A wait for the wall itself would sit out the whole of `asyncUtilTimeout` (`SLOW`,
 * twenty seconds) on a page that drew no wall, and the case would end on the clock of the case rather
 * than on its own sentence (`btl/CLAUDE.md`, section 25): measured on a page asking the wrong member's
 * ducats, four cases ended „Test timed out" and not one on what it says.
 */
async function theWallOfDucats(): Promise<HTMLElement> {
  await screen.findByRole('heading', { name: /^Dukati \d/ })

  return screen.getByRole('list', { name: '' })
}

describe('a ducat that belongs to one month rather than to all of them', () => {
  it('says which month, beside the coin that carries it', async () => {
    /* A profile holding July and August must not read as one ducat written down
       twice, so the month stands beside the coin as words of the page.
     *
     * Two answers are stood in for: one family that repeats by the month, and the
     * one ducat of it the server says this member holds, for July 2027 (the month
     * as the server keeps it, 1 to 12, so a page that read it 0 to 11 says August). */
    const real = globalThis.fetch
    const held = [{ ducat: 'duk-mesecni-km', value: 20, tier: 1, season: 2027, month: 7 }]
    const family = {
      id: 'duk-mesecni-km',
      name: 'Mesečni kilometri',
      kind: 'totalKm',
      value: 20,
      period: 'month',
      top: 'ISTRČANIH',
      topFemale: '',
      bottom: '',
      periodAt: 'bottom',
      mark: 'distance',
      art: 'none',
      tier: 1,
      step: 0,
      last: 0,
      tierUpFrom: 0,
    }

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const asked = String(input)

      if (asked === '/api/ducat-awards/000001') {
        return new Response(JSON.stringify(held), { status: 200 })
      }

      return asked.replace(/\?lang=[a-z]+$/, '').endsWith('/api/ducats')
        ? new Response(JSON.stringify([family]), { status: 200 })
        : real(input)
    })

    try {
      /* A season that is not the ducat's, on purpose: a trophy belongs to the
         season it was won in and the filter narrows those, but a ducat is
         permanent and the filter must not touch it (PDL P11). */
      renderAt('/sr/takmicar/000001/priznanja?sezona=2010', 'visitor', null, undefined, '2027-08-01')

      await theWallOfDucats()
      expect(screen.getByText('jul 2027.')).toBeVisible()

      /* The coin is an image with a name since the hint went (11.08.2026), and
         on a profile that name is the only thing telling one instance of a
         family from another: two months of the same ducat carry the same two
         words under them.

         It carries what the coin is worth as well, since the line that used to
         say so under the coin was taken off the page the same day: on screen
         the metal is the only thing left telling a bronze from a gold, and
         colour is never the only thing that says anything. */
      expect(
        screen.getByRole('img', {
          name: 'Mesečni kilometri, 20 km. Vrednost 1 od 5, bronzani dukat.',
        }),
      ).toBeVisible()

      /* And it is not written under the coin as well: the wall is coins, not
         coins and a grey sentence under each (owner, 11.08.2026). */
      expect(screen.queryByText('Vrednost 1 od 5, bronzani dukat.')).toBeNull()
    } finally {
      globalThis.fetch = real
    }
  })
})

describe('what the portal calls the person whose page it is', () => {
  /* A portal that calls every woman on it a takmičar is one written for half
     its members (owner, 11.08.2026). Said where the sentence is about the
     person: the empty biography and the empty list of results. */

  it('says takmičarka on a woman page, and takmičar on a man page', async () => {
    const competitors = await loadResource<Competitor[]>('competitors')
    /* Being in the answer is what „active" used to say, since 21.09.2026: a member whose fee
       has run out is not on `/api/competitors` at all (owner, 13.09.2026). */
    const silent = (gender: string) =>
      must(
        competitors.find((one) => one.gender === gender && one.bio === ''),
        `a ${gender} with no biography`,
      )
    renderAt(`/sr/takmicar/${silent('F').memberNumber}`)
    expect(await screen.findByText('Ova takmičarka još nije napisala ništa o sebi.')).toBeVisible()

    cleanup()

    renderAt(`/sr/takmicar/${silent('M').memberNumber}`)
    expect(await screen.findByText('Ovaj takmičar još nije napisao ništa o sebi.')).toBeVisible()
  })

  /**
   * AND A BIOGRAPHY OF `null` READS THE SAME AS ONE OF `''`, WHICH IS A STATE THE SERVER
   * NEVER ACTUALLY SENDS TO A READER WHO CAN REACH THIS PAGE.
   *
   * **Why this case builds a row the server would never really answer.** `bio: null` and
   * `profileHidden: false` together is exactly the combination `profile/visible.ts`'s
   * `reachable` and `CompetitorApi`'s own condition on `bio` would have to disagree about
   * for a visitor to see it here - the server only ever answers `null` for a member who is
   * hidden AND unreachable, and such a reader is sent to `/sr` before this component draws
   * at all (see the notes on `data/types.ts`'s `bio` and on this file's own `Biography`
   * call). So on the portal as it stands, `Biography`'s null branch is a guard against the
   * two conditions drifting apart rather than a state anybody types their way into.
   *
   * **And a guard nothing exercises is a claim nothing checks** (rule of 14.09.2026), so
   * this case builds the disagreement by hand rather than leaving the branch untested: the
   * synthesised row is reachable (not hidden) and carries `bio: null` anyway, which is a
   * shape only a bug could produce for real. What is measured is that the card reads
   * exactly as it does for a member who wrote nothing, rather than throwing or drawing the
   * word „null".
   */
  it('reads a null biography the same as an empty one, in case the two guards ever disagree', async () => {
    clearResourceCache()

    const { stop } = serverThat((path) =>
      path === '/api/competitors'
        ? new Response(JSON.stringify([{ ...aCompetitor, bio: null }]), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        : null,
    )

    try {
      renderAt(`/sr/takmicar/${aCompetitor.memberNumber}`)

      expect(
        await screen.findByText('Ovaj takmičar još nije napisao ništa o sebi.'),
      ).toBeVisible()
    } finally {
      stop()
      clearResourceCache()
    }
  })

  it('asks no gender at all for a profile that is not there', async () => {
    /* There is no record to read one off, so the sentence is written not to
       need one rather than guessed at. */
    const { router } = renderAt('/sr/takmicar/999999')

    /* **The home page, and not a page that says the profile is missing.** Since 06.09.2026 an
       address that leads nowhere and an address somebody is hiding behind answer the same way, so
       that a visitor cannot read the difference off the screen (PDL P23). Read off the address,
       because the name of the portal is written on every screen. */
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr')
    })
  })
})

describe('a wall of ducats that grows as it is read', () => {
  /* Five rows before the first refill (owner, 11.08.2026), and a row is however
     many stand across at this width. jsdom lays nothing out, so it counts one
     across and a row is one ducat: five before the button, which is the
     arrangement a telephone comes closest to.

     Stood up rather than found: the served file of ducats held is six long, so
     nothing in it is long enough to be cut. What is under test is the cutting.

     The member is told he holds every one of them, NEWEST FIRST AS THE SERVER
     ORDERS THEM (`DucatAwardApi`), which here is the catalogue backwards, so a
     page that drew the families' order instead of the record's is a different
     wall. And another member holds a ducat the asked one does not, so a page that
     read his answer would draw it. */
  function servingMany(howMany: number, tier = 1) {
    const real = globalThis.fetch
    const many = Array.from({ length: howMany }, (_, at) => ({
      id: `duk-proba-${String(at)}`,
      name: `Proba ${String(at + 1)}`,
      kind: 'raceCount',
      value: at + 1,
      period: 'always',
      top: 'ISTRČANIH',
      topFemale: '',
      bottom: 'TRKA',
      periodAt: 'none',
      mark: 'races',
      art: 'none',
      tier,
      step: 0,
      last: 0,
      tierUpFrom: 0,
      counted: '',
    }))

    const held = many
      .map((one) => ({ ducat: one.id, value: one.value, tier, season: null, month: null }))
      .reverse()
    const another = [{ ducat: 'duk-proba-tudji', value: 1, tier, season: null, month: null }]
    const familiesWithAnother = [...many, { ...must(many[0], 'a family'), id: 'duk-proba-tudji', name: 'Tuđi' }]

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const asked = String(input)

      if (asked === '/api/ducat-awards/000021') {
        return new Response(JSON.stringify(held), { status: 200 })
      }

      if (asked.startsWith('/api/ducat-awards/')) {
        return new Response(JSON.stringify(another), { status: 200 })
      }

      return asked.replace(/\?lang=[a-z]+$/, '').endsWith('/api/ducats')
        ? new Response(JSON.stringify(familiesWithAnother), { status: 200 })
        : real(input)
    })

    return () => {
      globalThis.fetch = real
    }
  }

  it('draws the ducats the server says he holds, in the order it says them, and nobody else\'s', async () => {
    const stop = servingMany(5)

    renderAt('/sr/takmicar/000021/priznanja')

    const wall = await theWallOfDucats()
    const names = within(wall)
      .getAllByRole('listitem')
      .map((item) => item.querySelector('strong')?.textContent)

    expect(names).toEqual(['Proba 5', 'Proba 4', 'Proba 3', 'Proba 2', 'Proba 1'])
    expect(screen.getByRole('heading', { name: 'Dukati 5' })).toBeVisible()

    /* Exactly five is the first refill's worth, so there is nothing more to load and no button saying so. */
    expect(screen.queryByRole('button', { name: 'Učitaj još dukata' })).toBeNull()

    stop()
  })

  it('shows five of them and grows, rather than the whole wall at once', async () => {
    const stop = servingMany(12)
    const user = setupUser()

    /* 000021 is answered all twelve as held (`servingMany`). */
    renderAt('/sr/takmicar/000021/priznanja')

    const wall = await theWallOfDucats()
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Učitaj još dukata' })).toHaveLength(1)
    })

    const count = () => within(wall).getAllByRole('listitem').length
    expect(count()).toBe(5)

    await user.click(screen.getByRole('button', { name: 'Učitaj još dukata' }))
    expect(count()).toBe(10)

    await user.click(screen.getByRole('button', { name: 'Učitaj još dukata' }))
    expect(count()).toBe(12)

    /* And the end of the wall is spoken and not drawn (owner, 23.08.2026: no
       „To je sve, 2 dukata" beside the coins).
     *
       Held on the class and not with `toBeVisible`, which is the whole lesson of
       this line: jsdom applies no stylesheet, so a paragraph carrying
       `visually-hidden` is as visible to it as any other, and the assertion that
       stood here went on passing after the sentence came off the screen. What
       makes it invisible is the class, so the class is what is asked about
       (styles/hooks.test.ts holds what that class does).
     *
       The sentence itself stays, because the focus lands on it after the last
       press and it is what tells a reader who cannot see the wall that it ended
       rather than broke (components/LoadMore.tsx). */
    const end = screen.getByText('To je sve, 12 dukata')

    expect([...end.classList]).toEqual(['visually-hidden'])

    stop()
  })

  it('writes nothing beside a coin about what it is worth, and still says it', async () => {
    /* „3/5" stood beside every name from 11.08.2026 until the owner had it off
       the screen on 23.08.2026: „Nigde gde su dukati ne treba da piše 3/5 i
       slično pored."

       Both halves, because only one of them was asked for. What goes is the
       seeing of it; what stays is the coin's own name, which is the only thing
       telling a bronze from a gold to somebody who does not see the metal (PDL
       P16, WCAG 2.2 SC 1.4.1). A guard on the absence alone would pass on a wall
       that had quietly lost the label too.

       Asked of the whole wall rather than of one line, and by shape rather than
       by the string that used to be there: „3 od 5" or „III" beside a name is
       the same thing said differently, and neither is a wall of coins. */
    const stop = servingMany(2, 3)

    renderAt('/sr/takmicar/000021/priznanja')

    const wall = await theWallOfDucats()

    expect(wall.textContent ?? '', 'a ducat is worth something on the screen again').not.toMatch(
      /[1-5]\s*(\/|od)\s*5|\bI{1,3}V?\b/,
    )
    expect(within(wall).getAllByRole('img', { name: /Vrednost 3 od 5/ })).toHaveLength(2)

    stop()
  })
})

describe('who the profile is about, above everything else', () => {
  it('draws the face first and the name and the line beside it', async () => {
    /* Owner, 23.08.2026: „prvo ide slika, onda desno od nje u gornjem redu ime i
       prezime, a u donjem trenutna linija". The circle stands level with both of
       those rows rather than with one of them, which is what makes it the
       picture of the person rather than a mark beside a name.

       jsdom lays nothing out, so what is held is the order in the markup and
       what holds what: the face first, everything else in one box after it. Where
       that box lands is a question for a browser, and it was measured there
       (Profile.css carries the numbers).

       A photograph where one was approved and initials where none was, and this
       member is the second of those: `000008` carries no portrait in the served
       file, so what the circle holds here is his initials. The owner asked for
       exactly that fallback, so the initials are held too. Which of the two forms
       is drawn, and on what, is measured in `components/portrait.test.tsx`. */
    renderAt('/sr/takmicar/000008')

    const name = await screen.findByRole('heading', { level: 1, name: 'Ognjen Perišić' })
    const head = must(document.querySelector('.profile__head--person'), 'the head of a profile')
    const [face, identity] = [...head.children]

    expect(face?.className, 'the first thing in the head is not the face').toContain('portrait')
    expect(face?.textContent, 'the circle holds no initials').toBe('OP')
    /* Hidden from a reader who hears the page rather than sees it: the name it
       would say stands beside it, in a heading, where a name belongs. */
    expect(face?.getAttribute('aria-hidden')).toBe('true')

    expect(identity?.contains(name), 'the name is not beside the face').toBe(true)
    expect(
      identity?.contains(must(document.querySelector('.profile__meta'), 'the line under the name')),
      'the line under the name is not beside the face',
    ).toBe(true)
  })

  it('never draws a date of birth, not even for a member whose record asks for it', async () => {
    /* **THE EXCEPTION IS GONE, AND THIS IS WHAT HOLDS IT** (12.09.2026). The rulebook (then its
       Article 74) and the privacy policy carried one: a member could publish a birthday „radi liste
       rođendana". The owner abolished the birthday list on 06.09.2026, so the exception
       named a thing that did not exist, and on 12.09.2026 he had the sentence struck
       from both documents rather than rewritten. What stands is the rule with nothing
       beside it: „Datum rođenja se nikada ne prikazuje, ni u punom ni u skraćenom
       obliku."

       The member rendered here asks for the FULL date in the served record, and that is
       the only way this measures anything: while every record said „none", a portal that
       still drew the year would read exactly like one that does not.

       Held in all three homes at once, because a sentence taken off a screen and left in
       a document comes back the first time somebody reads the document: the card, the
       dictionary, and the two published documents. */
    const served: Competitor[] = JSON.parse(
      readFileSync(join(process.cwd(), 'src/test/mock/competitors.json'), 'utf-8'),
    )

    /* BOTH ANSWERS THAT EVER SHOWED ANYTHING, and that is what the first round of
       review asked for: the case held „ceo datum" and nothing held „samo godinu", so a
       half-reverted screen conditioned on that one value would have published a year
       with every test green. The third answer, „ne prikazuj ništa", is held by
       `profilePrivacy.test.tsx` on a member entered in administration. */
    /* What each of those two lines says today, written out. Read off the screen once
       and pinned here; a change to any of it is a change somebody meant to make. */
    const SAID: Record<string, string> = {
      '000008': 'Članski broj 000008 · M 55+ · Sarajevo · U ligi od 2016. · Bez tima',
      '000007': 'Članski broj 000007 · M 24- · Banja Luka · U ligi od 2015. · U timu Dunavski trkači od 2021.',
    }

    for (const number of ['000008', '000007']) {
      const asked = must(
        served.find((one) => one.memberNumber === number),
        'the member this case is about',
      )

      expect(asked.birthdayShown, `${number} no longer asks for a birthday at all`).not.toBe(
        'none',
      )

      cleanup()
      renderAt(`/sr/takmicar/${number}`)

      await screen.findByRole('heading', { level: 1 })

      const line = must(document.querySelector('.profile__meta'), 'the line under the name')

      /* **Held as the whole line rather than as the absence of one year**
         (13.09.2026). This asked that the text not contain `String(asked.birthYear)`,
         which was the right question while the record carried a year. The year has
         gone from the record (`data/types.ts`), so that needle now reads „undefined",
         and a card printing a year in any other form would have passed — as would one
         printing this member's year taken from anywhere else.

         The words the line says are held as they stand instead. It judges nothing, so
         it cannot be wrong about a form of a date nobody has written yet: a day, a
         month, an age, a decade or a year all change these strings, and so does
         anything else arriving in that line. What it costs is that changing the line
         on purpose is a deliberate act that comes here too, which is the point.

         Two members and not one, and they differ in the answer they gave: 000008 asks
         for the full date and 000007 for the year alone. Both are the only answers
         that ever showed anything. */
      expect(line.textContent, `the line under the name of ${number}`).toBe(SAID[number])
    }

    const line = must(document.querySelector('.profile__meta'), 'the line under the name')

    expect(line, 'nothing was drawn at all, so nothing was measured').toBeTruthy()
    expect(JSON.stringify(sr), 'the dictionary still offers to show a birthday').not.toContain(
      'Rođendan na mom profilu',
    )

    const documents = readFileSync(join(process.cwd(), 'src/test/mock/pages.json'), 'utf-8')

    expect(documents, 'a published document still grants the exception').not.toContain(
      'Izuzetak postoji samo ako sami izaberete',
    )
  })

  it('no longer promises that what is won is never taken away', async () => {
    /* „Osvojeno se nikad ne skida. Sve sa ove strane ostaje trajno." stood over
       the trophies until 23.08.2026, when the owner called it meaningless and had
       it out.

       Held as an absence in both of its homes, the page and the dictionary,
       because a sentence deleted from the markup and left in the dictionary comes
       back the first time somebody reaches for a line to put over that heading. */
    renderAt('/sr/takmicar/000008/priznanja')

    await screen.findByRole('heading', { name: /BTL pehari/ })

    expect(screen.queryByText(/Osvojeno se nikad ne skida/)).not.toBeInTheDocument()
    expect(JSON.stringify(sr)).not.toContain('Osvojeno se nikad')
  })
})

describe('the head of my own profile', () => {
  it('is drawn exactly as anybody else is, and by the same rule', async () => {
    /* „Moj profil" is the same profile everybody else sees (PDL P14), and until
       23.08.2026 it was not: a wrapper left over from the row of five buttons the
       owner had taken out still stood around it, and `Member.css` gives `.member h1`
       a size of its own that outweighs `.profile__name`. Measured at 360px: 26px
       here against 28px on anybody else's profile, on every text size.

       Since 16.11.2026 „Moj profil" leads to his public profile and draws nothing of its own
       (owner, PDL P11, „Moj profil vodi na javnu adresu člana”), so this holds the way there.

       Held as „the same classes", because that is what decides which rule wins.
       jsdom applies no stylesheet (ADL A18), so the size itself is a question for a
       browser; what can be asked here is whether the two heads are the same thing. */
    const me = '000007'

    renderAt('/sr/moj-profil', 'competitor', me)

    const mine = await screen.findByRole('heading', { level: 1 })
    const classes = [...mine.classList]
    const inside = mine.closest('.member')

    cleanup()

    renderAt(`/sr/takmicar/${me}`, 'visitor')

    const theirs = await screen.findByRole('heading', { level: 1 })

    expect(classes, 'my own head is drawn by another rule').toEqual([...theirs.classList])
    expect(inside, "a wrapper stands around my own head and around nobody else").toBeNull()
  })
})

describe('the table of results on a profile, named in full', () => {
  it('heads its figures Dužina (km), Uspon (m) and Spust (m), and adds no column', async () => {
    /* Owner, 16.10.2026: „SAMO TREBA PREIMENOVATI POSTOJEĆE D + i - na profilu". The columns that
       stood as „d (km)", „+ (m)" and „− (m)" are the same three, named. Counted as well as named:
       „Nijedna kolona se ne dodaje", so the group a run falls in is still the dot beside the
       length and not a column. */
    renderAt('/sr/takmicar/000021?sezona=sve')

    const table = await screen.findByRole('table', { name: 'Trke' })

    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((one) => one.textContent),
    ).toEqual(['Datum', 'Trka', 'Dužina (km)', 'Uspon (m)', 'Spust (m)', 'Vreme', 'Bodovi'])
  })

  it('reads each of the three from its own field, in every row', async () => {
    renderAt('/sr/takmicar/000021?sezona=sve')

    const table = await screen.findByRole('table', { name: 'Trke' })
    /* „Sve" draws the races the league does not score as well (PDL, 14.11.2026), and they are
       read from the other list. */
    const mine = [
      ...(await loadResource<Result[]>('results')),
      ...(await loadResource<Result[]>('unscored-results')),
    ].filter((one) => one.memberNumber === '000021')
    const rows = within(table).getAllByRole('row').slice(1)
    let differing = 0

    expect(rows.length).toBeGreaterThan(5)

    for (const row of rows) {
      const cells = within(row).getAllByRole('cell')
      const date = must(at(cells, 0).textContent, 'the day')
      const race = must(at(cells, 1).textContent, 'the race')
      /* The run this row is: a day and a race name tell it from the others of the member. */
      const run = must(
        mine.find((one) => formatShortDate(one.date, 'sr') === date && one.raceName === race),
        `a run of 000021 on ${date} named ${race}`,
      )

      expect(at(cells, 2).textContent, 'the length').toContain(formatNumber(run.distanceKm, 'sr', 2))
      expect(at(cells, 3).textContent, 'the climb').toBe(formatNumber(run.ascentM, 'sr'))
      expect(at(cells, 4).textContent, 'the fall').toBe(formatNumber(run.descentM, 'sr'))
      differing += run.ascentM === run.descentM ? 0 : 1
    }

    /* The climb is not the fall in some of the rows drawn, so a column read from the other field is
       a different number and this cannot pass on it. */
    expect(differing, 'every run drawn climbs as far as it falls, so this measures nothing').toBeGreaterThan(0)
  })
})
