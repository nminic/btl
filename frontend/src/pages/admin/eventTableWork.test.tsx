import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { arrivedResource, clearResourceCache, loadResource } from '../../data/client'
import { formatDuration } from '../../i18n/format'
import sr from '../../i18n/sr.json'
import { inputElement, must } from '../../test/at'
import servedComments from '../../test/mock/comments.json'
import servedEvents from '../../test/mock/events.json'
import servedRaces from '../../test/mock/races.json'
import servedResults from '../../test/mock/results.json'
import servedRunners from '../../test/mock/results/runners.json'
import servedVerification from '../../test/mock/verification.json'
import { renderAt } from '../../test/render'
import { recordScrolls } from '../../test/scrolls'
import { forgetTheHand } from './lettersHand'
import { refused, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'

/**
 * THE SCREEN „DOGAĐAJI”, PHASE 2: THE WORK LIST (the plan of 20.12.2026, „Faza 2: radna lista. „Zahteva akciju” sa četiri
 * vrste, prozori Prijava rezultata, Ispravka i Upiši trku sa svim današnjim radnjama i prečicama, … broj uz „Događaji”
 * bez nule, rečenice zamrznute sezone”; owner, 21.12.2026, PDL „Događaji faza 2 (radna lista)”, (a) and (b)).
 *
 * <p>The set-up holds both states of every axis the list reads: all four kinds, two kinds on one event and two of one kind
 * on one race; a correction whose race holds another member's result as well; a new race on its own and one under the
 * event its member chose; a comment whose author has a result at the event and one whose author has none there; a
 * comment on a training, which the screen does not draw, and an item of another queue, neither counted; the day a run was
 * run apart from the day it was sent; an edition whose earlier edition has comments of its own.
 */

const ADDRESS = '/sr/administracija/dogadjaji'
const TODAY = '2026-07-11'

configure({ asyncUtilTimeout: SLOW / 2 })

/** One item as `/api/verification` serves it, loosely: the mock's own type knows only the values it happens to hold. */
type Served = Record<string, unknown>

/** Two frames, which is what a window waits for before it hears a letter (`useTheKeysOfTheWindow`): the ones its own ref
 *  asked for are ahead of these, so by the time these run the window has been drawn and is heard. */
const drawn = (): Promise<void> =>
  act(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            done()
          })
        })
      }),
  )

/** Half a second and a little over, which is what a second press of the same letter waits after a task is shown (`SECOND_PRESS_WITHIN`). */
const halfASecond = (): Promise<void> => act(() => new Promise<void>((done) => setTimeout(done, 540)))

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

/** The two races of a past event, each with results of two members or more. */
const E1 = must(
  servedEvents.find((event) => {
    const mine = servedRaces.filter((race) => race.eventId === event.id)

    return (
      event.date < TODAY &&
      event.kind === 'race' &&
      mine.length >= 2 &&
      mine.filter((race) => new Set(servedResults.filter((one) => one.raceId === race.id).map((one) => one.memberNumber)).size >= 2)
        .length >= 2
    )
  }),
  'a past event of two races with two members at each',
)
const BOTH = servedRaces.filter(
  (race) =>
    race.eventId === E1.id &&
    new Set(servedResults.filter((one) => one.raceId === race.id).map((one) => one.memberNumber)).size >= 2,
)
const FIRST = must(BOTH[0], 'the first race')
const SECOND = must(BOTH[1], 'the second race')
/* The sample names every race of an event as the event; the races of the first event are served under names of their
   own, so a word about one race cannot be read off the other. */
const R1 = { ...FIRST, name: `${FIRST.name} 21K` }
const R2 = { ...SECOND, name: `${SECOND.name} 10K` }
const RACES = servedRaces.map((race) => (race.id === R1.id ? R1 : race.id === R2.id ? R2 : race))
/** The counted result a correction would replace, and another member's result at the same race, served FIRST: read by
 *  the race alone, the correction would find the other member's. */
const OTHER_AT_R2 = must(servedResults.find((one) => one.raceId === R2.id), 'a result at the second race')
const COUNTED = must(
  servedResults.find((one) => one.raceId === R2.id && one.memberNumber !== OTHER_AT_R2.memberNumber),
  'another member at the second race',
)
/** Another past event, which a member chose for a new race of his. */
const E3 = must(
  servedEvents.find((one) => one.kind === 'race' && one.date < TODAY && one.id !== E1.id && servedRaces.some((race) => race.eventId === one.id)),
  'another past event',
)
/** An edition copied from an earlier one, both with comments of their own. */
const COPY = must(servedEvents.find((one) => one.id === 1120), 'the edition 2027 of Šidski novogodišnji maraton')
const TRAINING = must(servedEvents.find((one) => one.kind === 'gathering'), 'a gathering, which the screen does not draw')

const COMMENT: Served = must(servedVerification.find((one) => one.queue === 'comments'), 'a comment in the mock')
/** Two members of the league with no result anywhere, so a search finds them by a report alone. */
const ANA = { memberNumber: '000901', firstName: 'Ana', lastName: 'Prva' }
const BOJAN = { memberNumber: '000902', firstName: 'Bojan', lastName: 'Drugi' }
const TEAM_ITEM = must(servedVerification.find((one) => one.queue === 'teams'), 'a team item in the mock')

function run(over: Served): Served {
  return {
    ...COMMENT,
    queue: 'results',
    kind: '',
    subjectId: '',
    body: '',
    rating: { organisation: 0, value: 0, ambience: 0 },
    raceKind: 'distance',
    distanceKm: 10,
    ascentM: 50,
    descentM: 50,
    eventKind: 'race',
    runSentAt: null,
    ...over,
  }
}

/* The reports: two at the first race, by two members, sent on two days. */
const A = run({ id: '501', date: '2026-07-05', memberNumber: ANA.memberNumber, who: 'Ana Prva', body: 'Startni broj 214.', subject: R1.name, raceId: R1.id, raceDate: R1.date, seconds: 3600 })
const B = run({ id: '502', date: '2026-07-08', memberNumber: BOJAN.memberNumber, who: 'Bojan Drugi', subject: R1.name, raceId: R1.id, raceDate: R1.date, seconds: 3700 })
/* A correction of a counted result, the oldest task of the list. */
const C = run({
  id: '503',
  date: '2026-07-02',
  kind: 'correction',
  memberNumber: must(COUNTED.memberNumber, 'a member number'),
  who: 'Cvetko Treći',
  subject: R2.name,
  raceId: R2.id,
  raceDate: R2.date,
  seconds: COUNTED.seconds + 100,
})
/* A comment on the first event by a member who ran there, and one on the edition whose author ran nowhere there. */
const D = {
  ...COMMENT,
  id: '504',
  date: '2026-07-09',
  subjectId: String(E1.id),
  subject: E1.name,
  memberNumber: must(COUNTED.memberNumber, 'n'),
  body: 'Odlična staza, a okrepa je stigla na vreme.',
}
const E = {
  ...COMMENT,
  id: '505',
  date: '2026-07-10',
  subjectId: String(COPY.id),
  subject: COPY.name,
  /* A member with results at other events and none at this one: asked of any event, he would seem to have one. */
  memberNumber: must(COUNTED.memberNumber, 'n'),
  who: 'Đorđe Peti',
  body: 'Nisam trčao, ali sam navijao ceo dan.',
}
/* A new race on its own, run on one day and sent on another, and a new race under the event its member chose. */
const F = run({
  id: '506',
  date: '2026-07-04',
  memberNumber: '000904',
  who: 'Filip Šesti',
  subject: 'Zimska trka Zemunski kej',
  eventName: 'Zimska trka Zemunski kej',
  raceId: null,
  raceDate: '2026-06-20',
  city: 'Beograd',
  country: 'RS',
  seconds: 2480,
  distanceKm: 8,
})
const G = run({
  id: '507',
  date: '2026-07-07',
  memberNumber: '000905',
  who: 'Goran Sedmi',
  subject: 'Nova trka 10 km',
  eventId: E3.id,
  eventName: E3.name,
  raceId: null,
  raceDate: E3.date,
  seconds: 2900,
})
/* Neither counted nor drawn: a comment on a training, and an item of another queue. */
const H = { ...COMMENT, id: '508', date: '2026-07-01', subjectId: String(TRAINING.id), subject: TRAINING.name }
const I = { ...TEAM_ITEM, id: '509', date: '2026-07-01' }

/* A results row naming no run at all (V10 permits it, nothing writes one): no race and no day, neither drawn nor counted. */
const J = run({ id: '510', date: '2026-07-01', memberNumber: '000907', who: 'Jovan Bez Trke', subject: 'Bez trke', raceId: null, raceDate: null, distanceKm: null, ascentM: null, descentM: null, seconds: null })

const WAITING = [A, B, C, D, E, F, G, H, I, J]

const servers: (() => void)[] = []

function serving(answers: Parameters<typeof serverThat>[0]) {
  const server = serverThat(answers)

  servers.push(server.stop)

  return server
}

/** The waiting list, and a decision taken by the server. */
function theServer(queue: unknown[] = WAITING) {
  return serving((path, init) =>
    path === '/api/verification'
      ? json(queue)
      : path === '/api/races'
        ? json(RACES)
        : path === '/api/results/runners'
          ? json([...servedRunners, ANA, BOJAN])
      : /^\/api\/verification\/\d+\/decision$/.test(path) && init?.method === 'POST'
        ? json({ id: 1, state: 'approved' })
        : null,
  )
}

function writes(asked: Asked[]): Asked[] {
  return asked.filter((one) => (one.init?.method ?? 'GET') !== 'GET')
}

beforeEach(() => {
  clearResourceCache()
  forgetTheHand()
})

afterEach(() => {
  for (const stop of servers.splice(0).reverse()) {
    stop()
  }
})

async function opened(path = ADDRESS, today = TODAY) {
  const drawn = renderAt(path, 'superadmin', null, undefined, today)

  await screen.findByRole('treegrid', { name: 'Događaji (administracija)' })

  return drawn
}

const entry = () => document.querySelector(`a[href="${ADDRESS}"]`)

function rowOf(name: string): HTMLElement {
  return must(screen.getByRole('button', { name: `Podaci događaja: ${name}` }).closest('tr'), `the row of ${name}`)
}

describe('the work list', () => {
  it('opens on „Zahteva akciju” with seven tasks, not four events, beside the view and in the navigation', async () => {
    theServer()
    await opened()

    expect(screen.getByRole('button', { name: 'Zahteva akciju 7' })).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(entry()).toHaveAccessibleName('Događaji, 7 na čekanju'))
    /* The kinds, each with its own number. */
    const kinds = screen.getByRole('group', { name: 'Vrste radne liste' })

    expect(within(kinds).getByRole('button', { name: 'Prijave 2' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(kinds).getByRole('button', { name: 'Ispravke 1' })).toBeInTheDocument()
    expect(within(kinds).getByRole('button', { name: 'Nove trke 2' })).toBeInTheDocument()
    expect(within(kinds).getByRole('button', { name: 'Komentari 2' })).toBeInTheDocument()
    /* „Zahteva akciju” knows no period. */
    expect(screen.queryByRole('combobox', { name: 'Period' })).toBeNull()
  }, SLOW)

  it('opens on „Događaji”, „Prošli”, where nothing waits, and the navigation draws no number', async () => {
    theServer([H, I])
    await opened()

    expect(screen.getByRole('button', { name: 'Događaji' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('combobox', { name: 'Period' })).toHaveValue('past')
    await waitFor(() => expect(entry()).toHaveAccessibleName('Događaji'))
  }, SLOW)

  it('puts the line of the oldest task first, whatever its kind, and draws an event only on what waits', async () => {
    theServer()
    await opened()

    const lines = screen
      .getAllByRole('row')
      .filter((row) => row.getAttribute('aria-level') === '1')
      .map((row) => row.querySelector('.event-table__open, .event-table__cut')?.textContent ?? '')

    expect(lines).toEqual([E1.name, 'Zimska trka Zemunski kej · van kalendara', E3.name, COPY.name])
    /* The first event, unfolded on its two races, with what waits under each and nothing counted under them. */
    expect(within(rowOf(E1.name)).getByText(/3 čekaju/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /izmeni rezultat/ })).toBeNull()
  }, SLOW)

  it('shows a correction as what is counted and what is asked, the counted one his and not another member’s', async () => {
    theServer()
    await opened()

    const button = screen.getByRole('button', { name: `Odobri ispravku: Cvetko Treći, ${R2.name}` })
    const row = must(button.closest('tr'), 'the row of the correction')

    expect(row).toHaveTextContent(`${formatDuration(COUNTED.seconds)} → ${formatDuration(COUNTED.seconds + 100)}`)
    expect(row).not.toHaveTextContent(formatDuration(OTHER_AT_R2.seconds))
  }, SLOW)

  it('stands a new race on its own day, not the day it was sent, and one under the event its member chose', async () => {
    theServer()
    await opened()

    const loose = must(screen.getByRole('button', { name: 'Upiši trku: Zimska trka Zemunski kej, Filip Šesti' }).closest('tr'), 'its row')

    expect(loose).toHaveTextContent('20.06.2026.')
    expect(loose).not.toHaveTextContent('04.07.2026.')
    const under = must(screen.getByRole('button', { name: 'Upiši trku: Nova trka 10 km, Goran Sedmi' }).closest('tr'), 'its row')

    expect(under).toHaveAttribute('aria-level', '2')
    /* Under its event: the row before it, going up, that opens an event is E3's. */
    let before = under.previousElementSibling

    while (before !== null && before.getAttribute('aria-level') !== '1') {
      before = before.previousElementSibling
    }

    expect(before).toBe(rowOf(E3.name))
  }, SLOW)

  it('draws a new race on its own day in „Prošli” as well', async () => {
    theServer()
    await opened(`${ADDRESS}?prikaz=dogadjaji&godina=2026`)

    expect(screen.getByRole('button', { name: 'Upiši trku: Zimska trka Zemunski kej, Filip Šesti' })).toBeInTheDocument()
  }, SLOW)

  it('leaves out the kinds unchosen, and keeps the choice in the address', async () => {
    const user = setupUser()

    theServer()
    const { router } = await opened()

    await user.click(screen.getByRole('button', { name: 'Komentari 2' }))

    await waitFor(() => expect(screen.queryByRole('button', { name: `Podaci događaja: ${COPY.name}` })).toBeNull())
    expect(router.state.location.search).toContain('vrsta=prijave%2Cispravke%2Cnove-trke')
    /* E1 stays, on what it has besides the comment. */
    expect(screen.getByRole('button', { name: `Podaci događaja: ${E1.name}` })).toBeInTheDocument()
  }, SLOW)

  it.each(['Beč', 'Vienna'])('finds a new race in a foreign town of the list typed as %s', async (typed) => {
    const user = setupUser()

    theServer(WAITING.map((one) => (one === F ? { ...F, city: 'Beč', country: 'AT' } : one)))
    await opened()
    await user.type(screen.getByRole('searchbox'), typed)

    await waitFor(() => expect(screen.queryByRole('button', { name: `Podaci događaja: ${E1.name}` })).toBeNull())
    expect(screen.getByRole('button', { name: 'Upiši trku: Zimska trka Zemunski kej, Filip Šesti' })).toBeInTheDocument()
  }, SLOW)

  it('finds a new race in a town with đ typed as a plain d', async () => {
    const user = setupUser()

    theServer(WAITING.map((one) => (one === F ? { ...F, city: 'Đurđevo' } : one)))
    await opened()
    await user.type(screen.getByRole('searchbox'), 'durdevo')

    await waitFor(() => expect(screen.queryByRole('button', { name: `Podaci događaja: ${E1.name}` })).toBeNull())
    expect(screen.getByRole('button', { name: 'Upiši trku: Zimska trka Zemunski kej, Filip Šesti' })).toBeInTheDocument()
  }, SLOW)

  it('finds a member by a report he has waiting, where he has no result', async () => {
    const user = setupUser()

    theServer()
    await opened(`${ADDRESS}?prikaz=dogadjaji`)
    await user.type(screen.getByRole('searchbox'), ANA.memberNumber)

    await waitFor(() => expect(screen.getByRole('button', { name: `Podaci događaja: ${E1.name}` })).toBeInTheDocument())
  }, SLOW)
})

describe('the window of a report', () => {
  it('approves with O in the window, says where it stands and goes on to the next task', async () => {
    const user = setupUser()
    const server = theServer()

    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))

    const window = await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })

    expect(window).toHaveTextContent('2 od 7 u radnoj listi')
    expect(window).toHaveTextContent(`Sledeća: Bojan Drugi, ${R1.name}.`)
    /* The race is before the league's first season, and the window says so before the decision. */
    expect(window).toHaveTextContent('Trka je pre prve sezone lige')

    await drawn()
    await user.keyboard('o')

    await waitFor(() => expect(writes(server.asked).map((one) => one.path)).toEqual(['/api/verification/501/decision']))
    expect(JSON.parse(String(must(writes(server.asked)[0], 'the decision').init?.body))).toMatchObject({ approved: true })
    /* On to the next, by the order the list was opened with. */
    /* The list is six now, and the next stands where the decided one stood; the navigation counts the decision too,
       before the server's answer is read again (which, here, still serves it). */
    await screen.findByText('2 od 6 u radnoj listi', { exact: false })
    await waitFor(() => expect(entry()).toHaveAccessibleName('Događaji, 6 na čekanju'))
    expect(screen.getByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })).toHaveTextContent('Bojan Drugi')
  }, SLOW)

  it('refuses only with a reason, and V opens the box', async () => {
    const user = setupUser()
    const server = theServer()

    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` }))
    await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })
    await drawn()
    await user.keyboard('v')

    const confirm = screen.getByRole('button', { name: 'Odbij uz ovaj razlog' })

    await user.click(confirm)
    expect(writes(server.asked)).toEqual([])

    await user.type(screen.getByRole('textbox', { name: /Razlog odbijanja/ }), 'Nema dokaza')
    await user.click(confirm)

    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    expect(JSON.parse(String(must(writes(server.asked)[0], 'the decision').init?.body))).toMatchObject({
      approved: false,
      reason: 'Nema dokaza',
    })
  }, SLOW)

  it('says the season is frozen where the freeze has written it down', async () => {
    const user = setupUser()
    const race2027 = must(servedRaces.find((race) => race.date.startsWith('2027')), 'a race of 2027')
    const event2027 = must(servedEvents.find((one) => one.id === race2027.eventId), 'its event')
    const late = run({ id: '600', date: '2026-07-06', memberNumber: '000906', who: 'Zoran Kasni', subject: race2027.name, raceId: race2027.id, raceDate: race2027.date, seconds: 4000 })

    theServer([late])
    serving((path) => (path === '/api/frozen-seasons' ? json([{ season: 2027 }]) : null))
    await opened()
    expect(screen.getByRole('button', { name: `Podaci događaja: ${event2027.name}` })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Zoran Kasni, ${race2027.name}` }))

    expect(await screen.findByRole('dialog', { name: `Prijava rezultata: ${race2027.name}` })).toHaveTextContent(
      'Sezona 2027 je zamrznuta: rezultat ide na profil',
    )
  }, SLOW)

  it('says nothing of a freeze the record has not written down, whatever the year', async () => {
    const user = setupUser()
    const race2027 = must(servedRaces.find((race) => race.date.startsWith('2027')), 'a race of 2027')
    const late = run({ id: '600', date: '2026-07-06', memberNumber: '000906', who: 'Zoran Kasni', subject: race2027.name, raceId: race2027.id, raceDate: race2027.date, seconds: 4000 })

    theServer([late])
    serving((path) => (path === '/api/frozen-seasons' ? json([]) : null))
    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Zoran Kasni, ${race2027.name}` }))

    const window = await screen.findByRole('dialog', { name: `Prijava rezultata: ${race2027.name}` })

    expect(window).not.toHaveTextContent('zamrznuta')
    expect(window).not.toHaveTextContent('pre prve sezone')
  }, SLOW)
})

describe('the sentences of the season over the list and the row', () => {
  it('says on 1 January what is being booked while the freeze has not written the season down', async () => {
    theServer()
    serving((path) => (path === '/api/frozen-seasons' ? json([]) : null))
    renderAt(ADDRESS, 'superadmin', null, undefined, '2028-01-01')

    expect(await screen.findByText('Do 16:00 se proknjižava sve što je stiglo do 10:00.')).toBeInTheDocument()
  }, SLOW)

  it('says nothing of it once the freeze has written the season down', async () => {
    theServer()
    serving((path) => (path === '/api/frozen-seasons' ? json([{ season: 2027 }]) : null))
    renderAt(ADDRESS, 'superadmin', null, undefined, '2028-01-01')

    await screen.findByRole('treegrid', { name: 'Događaji (administracija)' })
    expect(screen.queryByText('Do 16:00 se proknjižava sve što je stiglo do 10:00.')).toBeNull()
  }, SLOW)

  it('says above the row being entered that the race is before the first season', async () => {
    const user = setupUser()

    theServer()
    await opened()
    await user.click(screen.getByRole('button', { name: `+ Rezultat: ${R1.name}` }))

    expect(
      await screen.findByText('Trka je pre prve sezone lige: rezultat ostaje u istoriji i ne ulazi ni u jednu tabelu.'),
    ).toBeInTheDocument()
  }, SLOW)
})

describe('the window of the comments', () => {
  it('holds the comments of that event alone, and warns of an author with no result there', async () => {
    const user = setupUser()

    theServer()
    await opened()

    await user.click(screen.getByRole('button', { name: `Komentari na čekanju: ${COPY.name}, 1` }))
    const window = await screen.findByRole('dialog', { name: `Komentari na čekanju: ${COPY.name}` })

    expect(window).toHaveTextContent('Autor više nema odobren rezultat na ovom događaju.')
    expect(within(window).queryByText(D.body)).toBeNull()

    await user.click(within(window).getByRole('button', { name: 'Zatvori' }))
    await user.click(screen.getByRole('button', { name: `Komentari na čekanju: ${E1.name}, 1` }))

    const other = await screen.findByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })

    expect(other).not.toHaveTextContent('Autor više nema odobren rezultat')
  }, SLOW)
})

describe('the window of the comments, past the first comment decided', () => {
  /* Three comments waiting at the first event with the report A between the second and the third (the list runs: comment,
     comment, report, comment), so the task right after the first comment is another comment of the event, and the task
     after the second is no comment of it. */
  const D1 = { ...D, id: '520', date: '2026-07-03', body: 'Prvi komentar koji čeka.' }
  const D2 = { ...D, id: '521', date: '2026-07-04', body: 'Drugi komentar koji čeka.' }

  it('stays on the comments of the event while another waits, so the O after each decides the next comment and never the report', async () => {
    const user = setupUser()
    const server = theServer([A, D1, D2, D])

    await opened()
    await user.click(screen.getByRole('button', { name: `Komentari na čekanju: ${E1.name}, 3` }))
    const window = await screen.findByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })

    expect(window).toHaveTextContent(D1.body)
    expect(window).toHaveTextContent(D.body)
    /* The window says where it goes on to when the last comment is decided: the first task of the list after the comments
       of this event, which is the report A (not the second comment). */
    expect(window).toHaveTextContent(`Sledeća: Ana Prva, ${R1.name}.`)

    must(within(window).getAllByRole('button', { name: /^Odobri/ })[0]?.closest<HTMLElement>('[tabindex]'), 'the first card').focus()
    await drawn()
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked).map((one) => one.path)).toEqual(['/api/verification/520/decision']))
    /* The comment decided, the others wait: the window of the comments is still the window, and no longer holds the first. */
    await waitFor(() => expect(screen.getByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })).not.toHaveTextContent(D1.body))

    /* The O is heard at the next card once it has been drawn and the half second of (e) has passed. */
    await drawn()
    await halfASecond()
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(2))
    /* The second decided, the report A stands between it and the third comment, and the window does not go to it. */
    expect(screen.queryByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })).toBeNull()
    expect(screen.getByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })).toHaveTextContent(D.body)

    await drawn()
    await halfASecond()
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(3))
    expect(writes(server.asked).map((one) => one.path)).toEqual([
      '/api/verification/520/decision',
      '/api/verification/521/decision',
      '/api/verification/504/decision',
    ])
    /* Only now, the last of them decided, the window goes on, to the report, and says so as the other windows do. */
    expect(await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })).toHaveTextContent('Ana Prva')
  }, SLOW)

  it('goes on from the last comment of an event to the comments of another, which stay in turn while one of them waits', async () => {
    const user = setupUser()
    /* The comments of the edition, with a report at its race between them: the first comes right after the only comment of
       the first event. */
    const Y1 = { ...E, id: '531', date: '2026-07-04', body: 'Prvi komentar na izdanju.' }
    const RACE_OF_THE_EDITION = must(servedRaces.find((race) => race.eventId === COPY.id), 'a race of the edition')
    const Z = run({
      id: '541',
      date: '2026-07-06',
      memberNumber: ANA.memberNumber,
      who: 'Ana Prva',
      subject: RACE_OF_THE_EDITION.name,
      raceId: RACE_OF_THE_EDITION.id,
      raceDate: RACE_OF_THE_EDITION.date,
      seconds: 3600,
    })
    const server = theServer([D1, Y1, Z, E])

    await opened()
    await user.click(screen.getByRole('button', { name: `Komentari na čekanju: ${E1.name}, 1` }))
    const first = await screen.findByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })

    must(within(first).getAllByRole('button', { name: /^Odobri/ })[0]?.closest<HTMLElement>('[tabindex]'), 'the first card').focus()
    await drawn()
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))

    const second = await screen.findByRole('dialog', { name: `Komentari na čekanju: ${COPY.name}` })

    expect(second).toHaveTextContent(Y1.body)
    must(within(second).getAllByRole('button', { name: /^Odobri/ })[0]?.closest<HTMLElement>('[tabindex]'), 'its first card').focus()
    await drawn()
    await halfASecond()
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked).map((one) => one.path)).toContain('/api/verification/531/decision'))
    /* The report Z stands after it, and the window of the edition stays for the comment still waiting. */
    await waitFor(() => expect(screen.getByRole('dialog', { name: `Komentari na čekanju: ${COPY.name}` })).toHaveTextContent(String(E.body)))
    expect(screen.getByRole('dialog', { name: `Komentari na čekanju: ${COPY.name}` })).not.toHaveTextContent(Y1.body)
  }, SLOW)

  it('writes only „1 čeka” in the column of an event with no published comment, and counts the comment of another event nowhere in it', async () => {
    const ZERO = must(servedEvents.find((one) => one.id === 3), 'an event with no published comment')
    const OWN = { ...D, id: '530', date: '2026-07-04', subjectId: String(ZERO.id), subject: ZERO.name, body: 'Jedini komentar koji čeka.' }

    theServer([OWN, E])
    await opened()

    const button = screen.getByRole('button', { name: `Komentari na čekanju: ${ZERO.name}, 1` })

    expect(button).toHaveTextContent(/^1 čeka$/)
    expect(button).not.toHaveTextContent('Komentari')
    expect(button).not.toHaveTextContent('0')
  }, SLOW)

  /* The window of every comment, opened from the screen „Događaji”, holds the one that waits though none is published
     (review of PR 954, S1). It reads nothing left only where nothing waits either. */
  it('keeps the window of every comment open where one waits and none is published', async () => {
    const user = setupUser()
    const ZERO = must(servedEvents.find((one) => one.id === 3), 'an event with no published comment')
    const OWN = { ...D, id: '530', date: '2026-07-04', subjectId: String(ZERO.id), subject: ZERO.name, body: 'Jedini komentar koji čeka.' }

    theServer([OWN])
    await opened(`${ADDRESS}?prikaz=dogadjaji&godina=${ZERO.date.slice(0, 4)}`)
    await user.click(screen.getByRole('button', { name: new RegExp(`1 čeka.*${ZERO.name}|${ZERO.name}.*1 čeka`) }))

    const window = await screen.findByRole('dialog')

    expect(await within(window).findByText(OWN.body)).toBeVisible()
  }, SLOW)
})

describe('a held letter in the windows of the work list (owner, 21.12.2026, PDL „Događaji faza 2 (radna lista)”, (d))', () => {
  /** The window of the first report, drawn and heard. */
  async function theFirstReportDrawn() {
    const user = setupUser()
    const server = theServer()

    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))
    await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })
    await drawn()

    return { user, server }
  }

  it('counts a letter held as one press: the repeats of the O approve nothing', async () => {
    const { user, server } = await theFirstReportDrawn()

    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    await screen.findByText('2 od 6 u radnoj listi', { exact: false })
    await drawn()
    /* The hand is still on the O when the next report stands drawn and heard, which is what a held key is. */
    const next = must(document.activeElement ?? document.body, 'the focus')

    for (let repeat = 0; repeat < 5; repeat += 1) {
      fireEvent.keyDown(next, { key: 'o', repeat: true })
    }

    await drawn()
    expect(writes(server.asked)).toHaveLength(1)
  }, SLOW)

  it('counts the repeats of V and I as nothing as well, and a press that is not a repeat as one', async () => {
    const { user } = await theFirstReportDrawn()
    const window = screen.getByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })

    fireEvent.keyDown(window, { key: 'v', repeat: true })
    fireEvent.keyDown(window, { key: 'i', repeat: true })
    expect(within(window).queryByRole('textbox', { name: /Razlog odbijanja/ })).toBeNull()
    expect(within(window).queryByRole('group', { name: 'Ispravka pre odluke' })).toBeNull()

    await user.keyboard('v')
    expect(await within(window).findByRole('textbox', { name: /Razlog odbijanja/ })).toBeInTheDocument()
  }, SLOW)

  it('hears a letter only once the next task is drawn: an O before the frame decides nothing, and an O after it decides the new task', async () => {
    const { user, server } = await theFirstReportDrawn()

    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    await screen.findByText('2 od 6 u radnoj listi', { exact: false })
    /* The window of the next task is on the page, and no frame has been drawn since: the letter was pressed at something
       nobody has seen. */
    await user.keyboard('o')
    expect(writes(server.asked)).toHaveLength(1)

    await drawn()
    await halfASecond()
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(2))
    expect(JSON.parse(String(must(writes(server.asked)[1], 'the second decision').init?.body))).toMatchObject({ approved: true })
    expect(writes(server.asked).map((one) => one.path)[1]).not.toBe(writes(server.asked).map((one) => one.path)[0])
  }, SLOW)

  /* (e) Measured from the moment the new task is shown: the second O of a hand that did not stop, 60 ms or so after the task
     was drawn, is one nobody meant for it. The three windows of the runs, then the comments. */
  const TWO_CORRECTIONS = [C, { ...C, id: '563', date: '2026-07-03' }]
  const TWO_NEW_RACES = [
    F,
    { ...F, id: '564', date: '2026-07-05', subject: 'Druga trka Zemunski kej', eventName: 'Druga trka Zemunski kej' },
  ]

  it.each([
    ['a report', [A, B], /^Odobri prijavu: /, 'Prijava rezultata: '],
    ['a correction', TWO_CORRECTIONS, /^Odobri ispravku: /, 'Ispravka uračunatog rezultata: '],
    ['a new race', TWO_NEW_RACES, /^Upiši trku: /, 'Upiši trku: '],
  ])('does not count a second O in the half second after the next task of %s is shown, and counts one after it', async (_kind, queue, opener, title) => {
    const user = setupUser()
    const server = theServer(queue)

    await opened()
    await user.click(screen.getAllByRole('button', { name: opener })[0] ?? document.body)
    await screen.findByRole('dialog', { name: new RegExp(`^${title}`) })
    await drawn()
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    await screen.findByText('1 od 1 u radnoj listi', { exact: false })
    await drawn()
    /* Drawn, and the hand is still on the letter: heard by (d), not counted by (e). */
    await user.keyboard('o')
    expect(writes(server.asked)).toHaveLength(1)

    await halfASecond()
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(2))
  }, SLOW)

  it('measures the half second from the moment the next task is shown and not from the first press', async () => {
    const user = setupUser()
    const server = serving((path, init) =>
      path === '/api/verification'
        ? json([A, B])
        : path === '/api/races'
          ? json(RACES)
          : path === '/api/results/runners'
            ? json([...servedRunners, ANA, BOJAN])
            : /^\/api\/verification\/\d+\/decision$/.test(path) && init?.method === 'POST'
              ? /* The answer takes longer than the half second, so the task is shown after it has gone by. */
                new Promise<Response>((answer) => setTimeout(() => answer(json({ id: 1, state: 'approved' })), 600))
              : null,
    )

    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))
    await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })
    await drawn()
    await user.keyboard('o')
    await screen.findByText('1 od 1 u radnoj listi', { exact: false })
    await drawn()
    /* More than half a second since the first press, and a few frames since the task was shown. */
    await user.keyboard('o')
    expect(writes(server.asked)).toHaveLength(1)
  }, SLOW)

  it('does not count a second O in the half second after the next comment is shown, and counts one after it', async () => {
    const D1 = { ...D, id: '520', date: '2026-07-03', body: 'Prvi komentar koji čeka.' }
    const D2 = { ...D, id: '521', date: '2026-07-04', body: 'Drugi komentar koji čeka.' }
    const user = setupUser()
    const server = theServer([D1, D2, D])

    await opened()
    await user.click(screen.getByRole('button', { name: `Komentari na čekanju: ${E1.name}, 3` }))
    const window = await screen.findByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })

    must(within(window).getAllByRole('button', { name: /^Odobri/ })[0]?.closest<HTMLElement>('[tabindex]'), 'the first card').focus()
    await drawn()
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    await waitFor(() => expect(screen.getByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })).not.toHaveTextContent(D1.body))
    await drawn()
    await user.keyboard('o')
    expect(writes(server.asked)).toHaveLength(1)

    await halfASecond()
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(2))
  }, SLOW)

  it('counts a letter held in the window of the comments as one press', async () => {
    const D1 = { ...D, id: '520', date: '2026-07-03', body: 'Prvi komentar koji čeka.' }
    const D2 = { ...D, id: '521', date: '2026-07-04', body: 'Drugi komentar koji čeka.' }
    const user = setupUser()
    const server = theServer([A, D1, D2, D])

    await opened()
    await user.click(screen.getByRole('button', { name: `Komentari na čekanju: ${E1.name}, 3` }))
    const window = await screen.findByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })

    must(within(window).getAllByRole('button', { name: /^Odobri/ })[0]?.closest<HTMLElement>('[tabindex]'), 'the first card').focus()
    await drawn()
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    await waitFor(() => expect(screen.getByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })).not.toHaveTextContent(D1.body))
    await drawn()

    /* The next card holds the focus now, and the hand is still on the O. */
    for (const letter of ['o', 'v', 'i']) {
      fireEvent.keyDown(must(document.activeElement ?? document.body, 'the focus'), { key: letter, repeat: true })
    }

    await drawn()
    expect(writes(server.asked)).toHaveLength(1)
    expect(screen.getByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })).not.toHaveTextContent(D1.body)
  }, SLOW)

  it('lets the walk of the list through the box of the comments: a button taking the focus and a key that decides nothing are no business of the gate', async () => {
    const D1 = { ...D, id: '520', date: '2026-07-03', body: 'Prvi komentar koji čeka.' }
    const D2 = { ...D, id: '521', date: '2026-07-04', body: 'Drugi komentar koji čeka.' }
    const user = setupUser()

    theServer([D1, D2, D])
    await opened()
    await user.click(screen.getByRole('button', { name: `Komentari na čekanju: ${E1.name}, 3` }))
    const window = await screen.findByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })
    const card = must(within(window).getAllByRole('button', { name: /^Odobri/ })[0]?.closest<HTMLElement>('[tabindex]'), 'the first card')

    /* A button of the card takes the focus: no card is reached, so the gate does not shut. */
    within(card).getAllByRole('button')[0]?.focus()
    await drawn()
    card.focus()
    await drawn()
    await user.keyboard('j')
    expect(document.activeElement).not.toBe(card)
    expect(within(window).getAllByRole('button', { name: /^Odobri/ })).toHaveLength(3)
  }, SLOW)

  it('has no field in a card of the comments, so a letter held there is never one typed', async () => {
    const D1 = { ...D, id: '520', date: '2026-07-03', body: 'Prvi komentar koji čeka.' }
    const user = setupUser()

    theServer([D1])
    await opened()
    await user.click(screen.getByRole('button', { name: `Komentari na čekanju: ${E1.name}, 1` }))
    const window = await screen.findByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })

    must(within(window).getAllByRole('button', { name: /^Odobri/ })[0]?.closest<HTMLElement>('[tabindex]'), 'the card').focus()

    for (const letter of ['v', 'i', 'o']) {
      await user.keyboard(letter)
    }

    expect(within(window).queryAllByRole('textbox')).toEqual([])
  }, SLOW)
  /* (g) The half second is measured from a new item and from nothing else, and (the S1 of the reviews of PRs 951 and 952) a
     task decided with the pointer leaves no letter in the hand. Three reports, so the third is the one a hand meets after a
     keyboard decision and a pointer decision. */
  const A3 = run({ id: '511', date: '2026-07-06', memberNumber: BOJAN.memberNumber, who: 'Cilka Treća', subject: R1.name, raceId: R1.id, raceDate: R1.date, seconds: 3800 })
  const sixtyMs = (): Promise<void> => act(() => new Promise<void>((done) => setTimeout(done, 60)))
  const approveOf = (window: HTMLElement): HTMLElement => must(window.querySelector<HTMLElement>('[data-key="o"]'), 'the approval of the window')

  /** Watches for the next task to stand on the page and asks for one frame, in which a letter is pressed: before the frame that draws it. */
  function pressInTheFrameAfter(stands: () => boolean, at: () => EventTarget = () => document, frames = 1): () => void {
    const press = (left: number): void => {
      requestAnimationFrame(() => {
        if (left > 1) {
          press(left - 1)
        } else {
          at().dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true }))
        }
      })
    }
    const watch = new MutationObserver(() => {
      if (stands()) {
        watch.disconnect()
        press(frames)
      }
    })

    watch.observe(document.body, { subtree: true, childList: true, characterData: true })

    return () => watch.disconnect()
  }

  it('counts the first O at a task after a task decided with the pointer as a first press, though an O decided the one before that', async () => {
    const user = setupUser()
    const server = theServer([A, B, A3])

    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))
    await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })
    await drawn()
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    await screen.findByText('1 od 2 u radnoj listi', { exact: false })
    await drawn()
    await halfASecond()
    /* The second task is decided with the pointer, a second after the O. */
    await user.click(approveOf(screen.getByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })))
    await waitFor(() => expect(writes(server.asked)).toHaveLength(2))
    await screen.findByText('1 od 1 u radnoj listi', { exact: false })
    await drawn()
    await sixtyMs()
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(3))
  }, SLOW)

  /* The window that comes on to a task decided with O holds that O for its half second (e), and a pointer put down in it is
     a hand that has left the keys, so the O after it is a first press (review of PR 960, S1: the window's own letter was
     put down by no case). */
  it('counts an O made at once after a pointer is put down in the window that came on to it', async () => {
    const { server } = await theFirstReportDrawn()
    const user = setupUser()

    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    await screen.findByText('2 od 6 u radnoj listi', { exact: false })
    await drawn()
    fireEvent.pointerDown(screen.getByText('2 od 6 u radnoj listi', { exact: false }))
    await user.keyboard('o')
    /* A short wait of its own: the write goes out with the press, and a swallowed letter fails here in two seconds. */
    await waitFor(() => expect(writes(server.asked)).toHaveLength(2), { timeout: 2000 })
  }, SLOW)

  it('counts another letter in the first moments of the next task as a press of its own: V opens the box of the reason', async () => {
    const { user, server } = await theFirstReportDrawn()

    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    await screen.findByText('2 od 6 u radnoj listi', { exact: false })
    await drawn()
    await sixtyMs()
    await user.keyboard('v')
    expect(await screen.findByRole('textbox', { name: /Razlog odbijanja/ })).toBeInTheDocument()
    expect(writes(server.asked)).toHaveLength(1)
  }, SLOW)

  it('hears nothing in the frame in which the next task stands, and hears the task after the second frame', async () => {
    const user = setupUser()
    const server = theServer([A, B, A3])

    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))
    await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })
    await drawn()
    const stop = pressInTheFrameAfter(() => screen.queryByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })?.textContent?.includes('Bojan Drugi') === true)

    /* The pointer, so that no quick second press of an O stands in for the frames. */
    await user.click(approveOf(screen.getByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })))
    await screen.findByText('1 od 2 u radnoj listi', { exact: false })
    await drawn()
    stop()
    expect(writes(server.asked)).toHaveLength(1)

    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(2))
  }, SLOW)

  it('lets a hand that walks over the comments already on the page decide the one it reaches at once: an arrow, then O', async () => {
    const D1 = { ...D, id: '520', date: '2026-07-03', body: 'Prvi komentar koji čeka.' }
    const D2 = { ...D, id: '521', date: '2026-07-04', body: 'Drugi komentar koji čeka.' }
    const user = setupUser()
    const server = theServer([D1, D2, D])

    await opened()
    await user.click(screen.getByRole('button', { name: `Komentari na čekanju: ${E1.name}, 3` }))
    const window = await screen.findByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })

    must(within(window).getAllByRole('button', { name: /^Odobri/ })[0]?.closest<HTMLElement>('[tabindex]'), 'the first card').focus()
    await drawn()
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    await waitFor(() => expect(screen.getByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })).not.toHaveTextContent(D1.body))
    await drawn()
    await halfASecond()
    /* The next card has stood for more than half a second: the arrow brings the focus to the one after it, on the page all along. */
    await user.keyboard('{ArrowDown}')
    expect(must(document.activeElement, 'the focus')).toHaveTextContent(D.body)
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(2))
    expect(writes(server.asked)[1]?.path).toBe('/api/verification/504/decision')
  }, SLOW)

  it('measures the half second of the comments from the next comment shown and not from the window put on the page', async () => {
    const D1 = { ...D, id: '520', date: '2026-07-03', body: 'Prvi komentar koji čeka.' }
    const D2 = { ...D, id: '521', date: '2026-07-04', body: 'Drugi komentar koji čeka.' }
    const user = setupUser()
    const server = theServer([D1, D2, D])

    await opened()
    await user.click(screen.getByRole('button', { name: `Komentari na čekanju: ${E1.name}, 3` }))
    const window = await screen.findByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })

    must(within(window).getAllByRole('button', { name: /^Odobri/ })[0]?.closest<HTMLElement>('[tabindex]'), 'the first card').focus()
    await drawn()
    /* The window has stood for more than half a second when the first comment is decided. */
    await halfASecond()
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    await waitFor(() => expect(screen.getByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })).not.toHaveTextContent(D1.body))
    await drawn()
    await sixtyMs()
    await user.keyboard('o')
    await drawn()
    expect(writes(server.asked)).toHaveLength(1)
  }, SLOW)

  it('hears nothing in the frame in which the next comment stands, and counts the first O after a comment decided with the pointer', async () => {
    const D1 = { ...D, id: '520', date: '2026-07-03', body: 'Prvi komentar koji čeka.' }
    const D2 = { ...D, id: '521', date: '2026-07-04', body: 'Drugi komentar koji čeka.' }
    const user = setupUser()
    const server = theServer([D1, D2, D])

    await opened()
    await user.click(screen.getByRole('button', { name: `Komentari na čekanju: ${E1.name}, 3` }))
    const window = await screen.findByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })

    must(within(window).getAllByRole('button', { name: /^Odobri/ })[0]?.closest<HTMLElement>('[tabindex]'), 'the first card').focus()
    await drawn()
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    await waitFor(() => expect(screen.getByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })).not.toHaveTextContent(D1.body))
    await drawn()
    await halfASecond()

    /* The second comment is decided with the pointer, and an O pressed in the frame after the third stands is heard by nothing. */
    const stop = pressInTheFrameAfter(
      () => screen.queryByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })?.textContent?.includes(D2.body) === false,
      () => document.activeElement ?? document.body,
    )

    await user.click(must(within(screen.getByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })).getAllByRole('button', { name: /^Odobri/ })[0], 'its approval'))
    await waitFor(() => expect(writes(server.asked)).toHaveLength(2))
    await waitFor(() => expect(screen.getByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })).not.toHaveTextContent(D2.body))
    await drawn()
    stop()
    expect(writes(server.asked)).toHaveLength(2)

    /* Shown, and no letter in the hand: the first O decides the last comment even in its first moments. */
    await user.keyboard('o')
    await waitFor(() => expect(writes(server.asked)).toHaveLength(3))
  }, SLOW)
})

describe('a deletion', () => {
  it('names the reports at the races and the comments of this edition alone, never of the edition before', async () => {
    const user = setupUser()

    theServer()
    await opened()

    await user.click(screen.getByRole('button', { name: `Obriši događaj ${COPY.name}` }))
    const ask = await screen.findByRole('dialog', { name: 'Obriši događaj?' })
    const own = servedComments.filter((one) => one.eventId === COPY.id).length

    /* Its own published comments and the one waiting: the column counts the edition before as well, the deletion does not. */
    expect(own + 1).toBe(2)
    expect(ask).toHaveTextContent('Sa događajem odlaze i 2 komentara.')
    expect(ask).not.toHaveTextContent('prijav')

    await user.click(within(ask).getByRole('button', { name: 'Odustani' }))
    await user.click(screen.getByRole('button', { name: `Obriši događaj ${E1.name}` }))

    expect(await screen.findByRole('dialog', { name: 'Obriši događaj?' })).toHaveTextContent(
      'Sa događajem odlaze i 3 prijave rezultata koje čekaju.',
    )
  }, SLOW)

  it('does not count a new race whose member chose the event, which stays waiting', async () => {
    const user = setupUser()

    theServer()
    await opened()

    await user.click(screen.getByRole('button', { name: `Obriši događaj ${E3.name}` }))

    expect(await screen.findByRole('dialog', { name: 'Obriši događaj?' })).not.toHaveTextContent('prijav')
  }, SLOW)

  it('names the correction a result takes, and only of that member', async () => {
    const user = setupUser()
    const whose = (one: (typeof servedResults)[number]) => `${one.runner.firstName} ${one.runner.lastName}`

    theServer()
    await opened(`${ADDRESS}?prikaz=dogadjaji&godina=${E1.date.slice(0, 4)}`)
    await user.click(screen.getByRole('button', { name: `Raširi: ${E1.name}` }))

    await user.click(screen.getByRole('button', { name: `Obriši rezultat ${whose(COUNTED)}, ${R2.name}` }))
    const ask = await screen.findByRole('dialog', { name: 'Obriši rezultat?' })

    expect(ask).toHaveTextContent('Sa rezultatom odlazi i 1 ispravka koja čeka.')
    await user.click(within(ask).getByRole('button', { name: 'Odustani' }))

    await user.click(screen.getByRole('button', { name: `Obriši rezultat ${whose(OTHER_AT_R2)}, ${R2.name}` }))
    expect(await screen.findByRole('dialog', { name: 'Obriši rezultat?' })).not.toHaveTextContent('ispravk')
  }, SLOW)

  it('names the reports a race takes, and only that race’s', async () => {
    const user = setupUser()

    theServer()
    await opened()

    await user.click(screen.getByRole('button', { name: `Obriši trku ${R1.name}` }))

    expect(await screen.findByRole('dialog', { name: 'Obriši trku?' })).toHaveTextContent(
      'Sa trkom odlaze i 2 prijave rezultata koje čekaju.',
    )
  }, SLOW)

  it('says the reports are not known yet while what waits has not arrived', async () => {
    const user = setupUser()
    let answer: (value: Response) => void = () => undefined

    serving((path) => (path === '/api/verification' ? new Promise<Response>((resolve) => (answer = resolve)) : null))
    await opened(`${ADDRESS}?prikaz=dogadjaji&godina=${E1.date.slice(0, 4)}`)

    await user.click(screen.getByRole('button', { name: `Obriši događaj ${E1.name}` }))
    expect(await screen.findByRole('dialog', { name: 'Obriši događaj?' })).toHaveTextContent(
      'Broj prijava na čekanju koje odlaze još nije poznat.',
    )
    act(() => answer(json([])))
  }, SLOW)
})

describe('the number beside the entry', () => {
  it('is not written until the events and the races have arrived as well as what waits', async () => {
    let events: (value: Response) => void = () => undefined

    theServer()
    serving((path) => (path === '/api/events' ? new Promise<Response>((resolve) => (events = resolve)) : null))
    renderAt('/sr/administracija/lige', 'superadmin', null, undefined, TODAY)

    await waitFor(() => expect(entry()).toBeInTheDocument())
    /* What waits is here, the events are not: no number, and never the number of items alone. */
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(entry()).toHaveAccessibleName('Događaji')

    act(() => events(json(servedEvents)))
    await waitFor(() => expect(entry()).toHaveAccessibleName('Događaji, 7 na čekanju'))
  }, SLOW)
})

describe('the keys of the table', () => {
  it('walks the tasks with the arrows, and a letter in the table decides nothing', async () => {
    const user = setupUser()
    const server = theServer()

    await opened()
    const first = screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` })

    first.focus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` })).toHaveFocus()
    await user.keyboard('o')
    expect(writes(server.asked)).toEqual([])
    expect(screen.queryByRole('dialog')).toBeNull()
  }, SLOW)
})

describe('the states of the screen', () => {
  it('opens „Događaji” where what waits cannot be read, and says what was not read', async () => {
    serving((path) => (path === '/api/verification' ? new Response('', { status: 500 }) : null))
    await opened()

    expect(screen.getByRole('button', { name: 'Događaji' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('alert').some((one) => one.textContent?.includes('Deo podataka nije učitan'))).toBe(true)
  }, SLOW)

  it('says „Zahteva akciju” is loading while what waits is on its way, and draws no number beside it', async () => {
    let answer: (value: Response) => void = () => undefined

    serving((path) => (path === '/api/verification' ? new Promise<Response>((resolve) => (answer = resolve)) : null))
    renderAt(`${ADDRESS}?prikaz=akcija`, 'superadmin', null, undefined, TODAY)

    /* The bar is drawn, with no number beside the view, and the list says it loads. */
    await screen.findByRole('button', { name: 'Zahteva akciju' })
    expect(screen.getByText('Učitava se…')).toBeInTheDocument()
    act(() => answer(json([])))
    expect(await screen.findByText('Ništa ne čeka odluku.')).toBeInTheDocument()
  }, SLOW)

  it('says a kind unchosen holds nothing, chooses it again, and moves between the views', async () => {
    const user = setupUser()

    theServer()
    await opened()

    for (const kind of ['Prijave 2', 'Ispravke 1', 'Nove trke 2', 'Komentari 2']) {
      await user.click(screen.getByRole('button', { name: kind }))
    }

    expect(await screen.findByText('Među izabranim vrstama ništa ne čeka.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Komentari 2' }))
    await waitFor(() => expect(screen.getByRole('button', { name: `Podaci događaja: ${COPY.name}` })).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Događaji' }))
    expect(await screen.findByRole('combobox', { name: 'Period' })).toHaveValue('past')
  }, SLOW)

  it('says a search of the work list that finds nothing', async () => {
    const user = setupUser()

    theServer()
    await opened()
    await user.type(screen.getByRole('searchbox'), 'nema ga nigde')

    expect(await screen.findByText('Ništa u radnoj listi ne odgovara pretrazi "nema ga nigde".')).toBeInTheDocument()
  }, SLOW)

  it('walks the tasks up as well', async () => {
    const user = setupUser()

    theServer()
    await opened()
    screen.getByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` }).focus()
    await user.keyboard('{ArrowUp}')

    expect(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` })).toHaveFocus()
  }, SLOW)

  it('says the comments that wait where the published ones are not known', async () => {
    serving((path) => (path === '/api/comments' ? new Promise<Response>(() => undefined) : null))
    theServer()
    await opened()

    expect(screen.getByRole('button', { name: `Komentari na čekanju: ${E1.name}, 1` })).toHaveTextContent(/^1 čeka$/)
  }, SLOW)
})

describe('the windows of a run, further', () => {
  it('closes after the last task, and says which comes next where the next is a comment', async () => {
    const user = setupUser()

    theServer([B, D])
    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` }))

    const window = await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })

    expect(window).toHaveTextContent(`Sledeće: komentari, ${E1.name}.`)
    await user.click(within(window).getByRole('button', { name: 'Odobri (O)' }))
    /* The next is the comments of the event, in their own window. */
    expect(await screen.findByRole('dialog', { name: `Komentari na čekanju: ${E1.name}` })).toBeInTheDocument()
  }, SLOW)

  it('closes once the last task is decided', async () => {
    const user = setupUser()

    theServer([B])
    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Odobri (O)' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  }, SLOW)

  it('shows a correction as what is counted and what is asked, and says the counted one is not read yet', async () => {
    const user = setupUser()

    theServer()
    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri ispravku: Cvetko Treći, ${R2.name}` }))

    const window = await screen.findByRole('dialog', { name: `Ispravka uračunatog rezultata: ${R2.name}` })

    expect(window).toHaveTextContent(`Uračunato${formatDuration(COUNTED.seconds)}`)
    expect(window).toHaveTextContent(`Traženo${formatDuration(COUNTED.seconds + 100)}`)
    expect(within(window).getByRole('button', { name: 'Odobri ispravku (O)' })).toBeInTheDocument()
  }, SLOW)

  it('says nothing is counted yet where the results have not arrived', async () => {
    const user = setupUser()

    serving((path) => (path === '/api/results' ? new Promise<Response>(() => undefined) : null))
    theServer()
    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri ispravku: Cvetko Treći, ${R2.name}` }))

    expect(await screen.findByRole('dialog', { name: `Ispravka uračunatog rezultata: ${R2.name}` })).toHaveTextContent(
      'Uračunatonije učitano',
    )
  }, SLOW)

  it('names the race of a new race in the window and approves through it, and its „Odustani” closes the window', async () => {
    const user = setupUser()
    const server = theServer()

    await opened()
    await user.click(screen.getByRole('button', { name: 'Upiši trku: Zimska trka Zemunski kej, Filip Šesti' }))

    const window = await screen.findByRole('dialog', { name: 'Upiši trku: Zimska trka Zemunski kej' })

    expect(window).toHaveTextContent('trke nema u kalendaru')
    /* No correction of the figures alone on a race the calendar does not hold: the panel is where they are set. */
    await drawn()
    await user.keyboard('i')
    expect(within(window).queryByRole('group', { name: 'Ispravka pre odluke' })).toBeNull()
    await user.keyboard('o')

    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    expect(JSON.parse(String(must(writes(server.asked)[0], 'the decision').init?.body))).toHaveProperty('newRace')

    await user.click(screen.getByRole('button', { name: 'Upiši trku: Nova trka 10 km, Goran Sedmi' }))
    const under = await screen.findByRole('dialog', { name: 'Upiši trku: Nova trka 10 km' })

    await user.click(within(within(under).getByRole('group', { name: 'Trka za ovu prijavu' })).getByRole('button', { name: 'Odustani' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  }, SLOW)

  it('corrects the figures with I and approves them with O, and puts the panel away with „Odustani”', async () => {
    const user = setupUser()
    const server = theServer()

    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))
    const window = await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })

    await drawn()
    await user.keyboard('i')
    const panel = within(window).getByRole('group', { name: 'Ispravka pre odluke' })

    await user.click(within(panel).getByRole('button', { name: 'Odustani' }))
    expect(within(window).queryByRole('group', { name: 'Ispravka pre odluke' })).toBeNull()

    await user.keyboard('i')
    await user.click(within(window).getByRole('heading', { name: `Prijava rezultata: ${R1.name}` }))
    await user.keyboard('o')

    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    expect(JSON.parse(String(must(writes(server.asked)[0], 'the decision').init?.body))).toHaveProperty('amended')
  }, SLOW)

  it('holds „Odobri” shut until the picture of the proof has been seen, and says a picture that cannot be', async () => {
    const user = setupUser()
    const withPicture = { ...A, photoId: 77, link: 'https://rezultati.example/2026' }

    theServer([withPicture, { ...B, photoId: 78 }])
    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))

    const window = await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })
    const approve = within(window).getByRole('button', { name: 'Odobri (O)' })

    expect(within(window).getByRole('link', { name: 'rezultati.example' })).toBeInTheDocument()
    expect(approve).toHaveAttribute('aria-disabled', 'true')
    /* A refusal waits too while the picture is on its way, and its letter with it. */
    await drawn()
    await user.keyboard('v')
    expect(within(window).queryByRole('textbox', { name: /Razlog odbijanja/ })).toBeNull()
    fireEvent.load(within(window).getByRole('img'))
    await waitFor(() => expect(approve).toHaveAttribute('aria-disabled', 'false'))

    await user.click(within(window).getByRole('button', { name: 'Zatvori' }))
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` }))
    const other = await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })

    fireEvent.error(within(other).getByRole('img'))
    expect(await within(other).findByText('Slika se ne može učitati, pa se ne može ni odobriti. Odbijanje radi.')).toBeInTheDocument()
  }, SLOW)

  it('sends nothing for „Odobri” pressed before the picture is seen, and names the picture it saw once it is', async () => {
    /* Told off and not switched off, so the press reaches the decision, which refuses it (`runDecision.ts`, `decide`):
       the owner's „I odobravanje slike traži viđenu sliku.” And once seen, the approval names the picture by its key
       (`verificationWrites.ts`, `namingWhatHeSaw`), so a picture that moved on is refused by the route. Asked of the
       window of a report since phase 4 of „Događaji”, where the queue of results that asked it went. */
    const user = setupUser()
    const server = theServer([{ ...A, photoId: 77 }, B])

    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))

    const window = await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })
    const approve = within(window).getByRole('button', { name: 'Odobri (O)' })

    fireEvent.click(approve)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(writes(server.asked), 'an approval left over a picture nobody has seen').toEqual([])

    fireEvent.load(within(window).getByRole('img'))
    await waitFor(() => expect(approve).toHaveAttribute('aria-disabled', 'false'))
    fireEvent.click(approve)

    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    expect(JSON.parse(String(must(writes(server.asked)[0], 'the decision').init?.body))).toMatchObject({
      approved: true,
      seenPhotoId: 77,
    })
  }, SLOW)

  it('names the moment of the run it read, for the approval of its window as it came from the server', async () => {
    /* Two runs with two moments, and the second one decided, so the moment of another row is another value
       (`verificationWrites.ts`, `namingWhatHeSaw`; `pending.ts`, `runFrom`). */
    const user = setupUser()
    const server = theServer([
      { ...B, runSentAt: '2027-01-05T08:00:00.000001Z' },
      { ...A, runSentAt: '2027-01-06T10:20:30.123456Z' },
    ])

    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })).getByRole('button', { name: 'Odobri (O)' }))

    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    expect(JSON.parse(String(must(writes(server.asked)[0], 'the decision').init?.body))).toEqual({
      approved: true,
      reason: '',
      seenRunSentAt: '2027-01-06T10:20:30.123456Z',
    })
  }, SLOW)

  it('sends one decision for two presses of „Odobri” with nothing awaited between them', async () => {
    /* The second press lands before the first has drawn the button told off, and the decision that is out holds it back
       (`runDecision.ts`, `whileNothingElseIsOut`). */
    const user = setupUser()
    const server = theServer()

    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` }))

    const window = await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })
    const approve = within(window).getByRole('button', { name: 'Odobri (O)' })

    fireEvent.click(approve)
    fireEvent.click(approve)

    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(writes(server.asked), 'two presses sent two decisions').toHaveLength(1)
  }, SLOW)

  it('takes a figure typed into the correction, sends nothing while a box is wrong, and holds „Odustani” while it is out', async () => {
    const user = setupUser()
    let answer: (value: Response) => void = () => undefined

    theServer()

    const server = serving((path, init) =>
      path === '/api/verification/502/decision' && init?.method === 'POST'
        ? new Promise<Response>((resolve) => (answer = resolve))
        : null,
    )

    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` }))

    const window = await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })

    await drawn()
    await user.keyboard('i')

    const panel = within(within(window).getByRole('group', { name: 'Ispravka pre odluke' }))
    const box = must(panel.getAllByRole('textbox')[0], 'the first figure')
    const was = inputElement(box).value

    await user.clear(box)
    await user.type(box, 'x')
    expect(box).toHaveValue('x')

    await user.click(panel.getByRole('button', { name: /^Odobri sa ispravkom/ }))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(writes(server.asked), 'a correction with a wrong box was sent').toEqual([])

    await user.clear(box)
    await user.type(box, was)
    await user.click(panel.getByRole('button', { name: /^Odobri sa ispravkom/ }))
    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))

    await user.click(panel.getByRole('button', { name: 'Odustani' }))
    expect(within(window).getByRole('group', { name: 'Ispravka pre odluke' }), 'the panel went while its approval was out').toBeInTheDocument()

    act(() => answer(json({ id: 502, state: 'approved' })))
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Ispravka pre odluke' })).toBeNull())
  }, SLOW)

  it('keeps the box of a refusal while it is out, and lets nothing but the answer close it', async () => {
    const user = setupUser()
    let answer: (value: Response) => void = () => undefined

    theServer()
    serving((path, init) =>
      path === '/api/verification/502/decision' && init?.method === 'POST'
        ? new Promise<Response>((resolve) => (answer = resolve))
        : null,
    )
    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` }))
    const window = await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })

    await user.click(within(window).getByRole('button', { name: 'Odbij, uz razlog (V)' }))
    await user.type(within(window).getByRole('textbox', { name: /Razlog odbijanja/ }), 'Nema dokaza')
    await user.click(within(window).getByRole('button', { name: 'Odbij uz ovaj razlog' }))
    await user.click(within(window).getByRole('button', { name: 'Odustani' }))

    expect(within(window).getByRole('textbox', { name: /Razlog odbijanja/ })).toHaveValue('Nema dokaza')
    act(() => answer(json({ id: 502, state: 'rejected' })))
    await waitFor(() => expect(screen.queryByRole('textbox', { name: /Razlog odbijanja/ })).toBeNull())
  }, SLOW)

  it('puts the box of a refusal away with „Odustani” while nothing is out', async () => {
    const user = setupUser()

    theServer()
    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` }))
    const window = await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })

    await drawn()
    await user.keyboard('v')
    await user.click(within(window).getByRole('button', { name: 'Odustani' }))

    expect(within(window).queryByRole('textbox', { name: /Razlog odbijanja/ })).toBeNull()
  }, SLOW)

  it('decides nothing on a letter pressed with a modifier, or on a letter that is no key', async () => {
    const user = setupUser()
    const server = theServer()

    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` }))
    await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })

    await drawn()
    await user.keyboard('{Control>}o{/Control}{Alt>}o{/Alt}{Meta>}o{/Meta}x')
    expect(writes(server.asked)).toEqual([])
  }, SLOW)

  it('says what the route said, and reads the list again where it says the list is stale', async () => {
    const user = setupUser()

    const server = theServer()

    serving((path, init) =>
      path === '/api/verification/502/decision' && init?.method === 'POST'
        ? new Response(JSON.stringify({ reason: 'O stavci je već odlučeno.' }), {
            status: 409,
            headers: { 'content-type': 'application/json' },
          })
        : null,
    )

    await opened()
    const before = server.asked.filter((one) => one.path === '/api/verification').length

    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Odobri (O)' }))

    expect(await screen.findByText('O stavci je već odlučeno.')).toBeInTheDocument()
    await waitFor(() => expect(server.asked.filter((one) => one.path === '/api/verification').length).toBeGreaterThan(before))
  }, SLOW)

  it('says a refusal that is not about the list, and reads nothing again', async () => {
    /* The other side of `saysTheListIsStale` (`runDecision.ts`): a route that failed says so, and the list stands. */
    const user = setupUser()
    const server = theServer()

    serving((path, init) =>
      path === '/api/verification/502/decision' && init?.method === 'POST' ? new Response('pao', { status: 500 }) : null,
    )

    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` }))

    const before = server.asked.filter((one) => one.path === '/api/verification').length

    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Odobri (O)' }))

    expect(await screen.findByText(sr.server.wrong.replace('{status}', '500'))).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(server.asked.filter((one) => one.path === '/api/verification').length, 'the list was read again over a failure').toBe(before)
  }, SLOW)

  it('asks a correction of a race of a length for whole numbers, of a race to a time for a distance, and says a time of nought', async () => {
    const user = setupUser()

    theServer([{ ...A, raceKind: 'time', distanceKm: 168.42 }, B])
    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))

    let window = await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })

    await user.click(within(window).getByRole('button', { name: /^Ispravi/ }))

    const onTime = within(within(window).getByRole('group', { name: 'Ispravka pre odluke' })).getAllByRole('textbox')

    expect(onTime.map((one) => one.getAttribute('inputmode'))).toContain('decimal')
    await user.click(within(window).getByRole('button', { name: 'Zatvori' }))

    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` }))
    window = await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })
    await user.click(within(window).getByRole('button', { name: /^Ispravi/ }))

    const panel = within(within(window).getByRole('group', { name: 'Ispravka pre odluke' }))
    const boxes = panel.getAllByRole('textbox')

    expect(boxes.every((one) => one.getAttribute('inputmode') === 'numeric'), 'a box of a time asks for a fraction').toBe(true)

    for (const box of boxes) {
      await user.clear(box)
      await user.type(box, '0')
    }

    expect(panel.getByText(sr.newResult.needsTime)).toBeInTheDocument()
  }, SLOW)

  it('says the distance run on a race to a time limit, and no length', async () => {
    const user = setupUser()
    const timed = { ...A, raceKind: 'time', distanceKm: 168.42 }

    theServer([timed])
    await opened()
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))

    const window = await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })

    expect(window).toHaveTextContent('Pređeno168,420 km')
    expect(window).not.toHaveTextContent('Dužina')
  }, SLOW)
})

describe('a run its member changes under the open window', () => {
  /*
   * The change stays on the same item with another moment (`MyResultSubmissionsApi`), so the window stands over it. The
   * route here answers as the server does: a decision naming another moment than the one that waits is refused, one naming
   * it is taken, whatever figures it carries. So only the BODY of the second decision says which figures were approved.
   */
  const T1 = '2026-07-04T08:00:00.000001Z'
  const T2 = '2026-07-06T10:20:30.123456Z'
  const T3 = '2026-07-08T11:30:00.654321Z'
  const NOTE = 'Prijava je promenjena, pogledaj je ponovo.'
  /** The other rows, with moments of their own, so a moment of another row is another value. */
  const OTHERS = [
    { ...B, runSentAt: '2026-07-08T07:00:00.000007Z' },
    { ...G, runSentAt: '2026-07-07T07:00:00.000009Z' },
  ]

  /** A server over a list that can change, refusing a decision that names a moment the item no longer has. */
  function aListThatChanges(first: Served) {
    let row = first
    const server = theServer([])

    const over = serving((path, init) =>
      path === '/api/verification'
        ? json([...OTHERS, row])
        : path === `/api/verification/${String(first.id)}/decision` && init?.method === 'POST'
          ? JSON.parse(String(init.body)).seenRunSentAt === row.runSentAt
            ? json({ id: 1, state: 'approved' })
            : new Response(JSON.stringify({ reason: NOTE }), { status: 409, headers: { 'content-type': 'application/json' } })
          : null,
    )

    return {
      becomes: (next: Served) => {
        row = next
      },
      /** The bodies of the decisions sent, in order. */
      sent: () => writes([...server.asked, ...over.asked]).map((one) => JSON.parse(String(one.init?.body))),
      reads: () => [...server.asked, ...over.asked].filter((one) => one.path === '/api/verification').length,
    }
  }

  /** The list read again with nobody pressing anything, waited for until it has been drawn. */
  async function readAgain(list: ReturnType<typeof aListThatChanges>) {
    const before = list.reads()

    act(() => clearResourceCache('verification'))
    await waitFor(() => expect(list.reads()).toBeGreaterThan(before))
    await act(() => new Promise((done) => setTimeout(done, 50)))
  }

  const box = (label: RegExp | string) => within(screen.getByRole('dialog')).getByRole('textbox', { name: label })
  const press = (name: string) => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }))
  /** A changed run is answered once it is drawn and the hand has rested for half a second. */
  const atRest = async () => {
    await drawn()
    await halfASecond()
  }
  /* THE BUTTONS THAT DECIDE, EACH ASKED WHILE THE CHANGED RUN IS STILL SILENT. The change arrives with the list read again,
     so nothing has been said before the press: the sentence is the answer to the press itself. The clock the silence reads
     is held, so no machine is slow enough to let the half second go by between two lines of a case. */
  const DECIDING = [
    {
      name: 'Odobri (O)',
      first: { ...A, runSentAt: T1 },
      next: { ...A, seconds: 3333, runSentAt: T2 },
      opened: `Odobri prijavu: Ana Prva, ${R1.name}`,
      made: () => {},
    },
    {
      name: 'Odbij uz ovaj razlog',
      first: { ...A, runSentAt: T1 },
      next: { ...A, seconds: 3333, runSentAt: T2 },
      opened: `Odobri prijavu: Ana Prva, ${R1.name}`,
      made: () => {
        press('Odbij, uz razlog (V)')
        fireEvent.change(box(/Razlog odbijanja/), { target: { value: 'Nema dokaza' } })
      },
    },
    {
      name: 'Odobri sa ispravkom',
      first: { ...A, runSentAt: T1 },
      next: { ...A, seconds: 3333, runSentAt: T2 },
      opened: `Odobri prijavu: Ana Prva, ${R1.name}`,
      made: () => press('Ispravi (I)'),
    },
    {
      name: 'Odobri sa ovom trkom',
      first: { ...F, runSentAt: T1 },
      next: { ...F, seconds: 2603, runSentAt: T2 },
      opened: 'Upiši trku: Zimska trka Zemunski kej, Filip Šesti',
      made: () => {},
    },
  ]

  for (const one of DECIDING) {
    it(`sends nothing from „${one.name}” on a run just changed, says why, and sends it once the hand has rested`, async () => {
      const list = aListThatChanges(one.first)

      await opened()
      fireEvent.click(screen.getByRole('button', { name: one.opened }))
      const clock = vi.spyOn(performance, 'now').mockReturnValue(1_000_000)
      const scrolls = recordScrolls()

      try {
        list.becomes(one.next)
        await readAgain(list)
        await drawn()
        one.made()
        expect(screen.queryByText(NOTE), 'the sentence is there before anything was pressed').toBeNull()

        const button = within(screen.getByRole('dialog')).getByRole('button', { name: one.name })

        act(() => button.focus())
        press(one.name)
        /* Time for a decision that was let through to leave. */
        await act(() => new Promise((done) => setTimeout(done, 50)))

        expect(list.sent()).toEqual([])
        const said = within(screen.getByRole('dialog')).getByRole('alert')
        expect(said).toHaveTextContent(NOTE)

        /* The sentence is brought into sight, without a jump where it is seen already, and the focus stays on the button. */
        expect(scrolls.seen).toEqual([{ at: said, how: { block: 'nearest' } }])
        expect(button).toHaveFocus()

        /* Another press of the same silence shows it again and puts nothing new on the page to be read out. */
        press(one.name)
        expect(within(screen.getByRole('dialog')).getByRole('alert')).toBe(said)
        expect(scrolls.seen).toHaveLength(2)

        /* The next change is another silence: the sentence that stands is put on the page anew, once. */
        list.becomes({ ...one.next, runSentAt: T3 })
        await readAgain(list)
        await drawn()
        one.made()
        press(one.name)
        const again = within(screen.getByRole('dialog')).getByRole('alert')
        expect(again).not.toBe(said)
        expect(again).toHaveTextContent(NOTE)
        press(one.name)
        expect(within(screen.getByRole('dialog')).getByRole('alert')).toBe(again)
        expect(list.sent()).toEqual([])

        clock.mockReturnValue(1_004_000)
        press(one.name)
        await waitFor(() => expect(list.sent()).toHaveLength(1))
        expect(list.sent()[0]).toMatchObject({ seenRunSentAt: T3 })
      } finally {
        scrolls.stop()
        clock.mockRestore()
      }
    }, SLOW)
  }

  it('reads the sentence out once again for the next change, to the letter as to the button', async () => {
    const list = aListThatChanges({ ...A, runSentAt: T1 })

    await opened()
    fireEvent.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1_000_000)
    const o = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'o' })
    const said = () => within(screen.getByRole('dialog')).getByRole('alert')

    try {
      list.becomes({ ...A, seconds: 3333, runSentAt: T2 })
      await readAgain(list)
      await drawn()
      o()
      const first = said()

      expect(first).toHaveTextContent(NOTE)
      o()
      expect(said()).toBe(first)

      list.becomes({ ...A, seconds: 3334, runSentAt: T3 })
      await readAgain(list)
      await drawn()
      o()
      expect(said()).not.toBe(first)
      expect(said()).toHaveTextContent(NOTE)
      expect(list.sent()).toEqual([])
    } finally {
      clock.mockRestore()
    }
  }, SLOW)

  it('says why to the letter that would have approved, and nothing to a letter that decides nothing or is typed into a box', async () => {
    const list = aListThatChanges({ ...A, runSentAt: T1 })

    await opened()
    fireEvent.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1_000_000)

    try {
      list.becomes({ ...A, seconds: 3333, runSentAt: T2 })
      await readAgain(list)
      await drawn()

      for (const key of ['v', 'i', 'z', 'Enter', 'Shift', 'Tab']) {
        fireEvent.keyDown(document.body, { key })
      }

      fireEvent.keyDown(document.body, { key: 'o', repeat: true })
      press('Ispravi (I)')
      const typed = must(within(within(screen.getByRole('dialog')).getByRole('group', { name: 'Ispravka pre odluke' })).getAllByRole('textbox')[0], 'the first box of the correction')

      act(() => typed.focus())
      fireEvent.keyDown(typed, { key: 'o' })
      expect(screen.queryByText(NOTE)).toBeNull()

      act(() => typed.blur())
      fireEvent.keyDown(document.body, { key: 'o' })
      expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent(NOTE)
      expect(list.sent()).toEqual([])
    } finally {
      clock.mockRestore()
    }
  }, SLOW)

  const NEW_RACE = { ...F, runSentAt: T1 }
  const CHANGED = { ...F, subject: 'Zimska trka 8,5', distanceKm: 8.5, ascentM: 61, descentM: 62, seconds: 2603, runSentAt: T2 }

  it('approves the figures he has just been shown and never the ones it was opened with, and keeps what the route said', async () => {
    const list = aListThatChanges(NEW_RACE)

    await opened()
    fireEvent.click(screen.getByRole('button', { name: 'Upiši trku: Zimska trka Zemunski kej, Filip Šesti' }))
    fireEvent.change(box(/^Uspon/), { target: { value: '77' } })
    list.becomes(CHANGED)
    press('Odobri sa ovom trkom')

    expect(await screen.findByText(NOTE)).toBeInTheDocument()
    await screen.findByRole('dialog', { name: 'Upiši trku: Zimska trka 8,5' })
    expect(box(/^Uspon/)).toHaveValue('61')
    expect(box(/^Naziv trke/)).toHaveValue('Zimska trka 8,5')
    expect(screen.getByText(NOTE), 'the sentence went with the figures it is about').toBeInTheDocument()
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Odobri sa ovom trkom' })).toHaveAttribute('aria-disabled', 'false'))
    await atRest()
    press('Odobri sa ovom trkom')

    await waitFor(() => expect(list.sent()).toHaveLength(2))
    expect(list.sent()[0]).toMatchObject({ seenRunSentAt: T1, amended: { distanceKm: 8, ascentM: 77, seconds: 2480 } })
    expect(list.sent()[1]).toMatchObject({
      seenRunSentAt: T2,
      amended: { distanceKm: 8.5, ascentM: 61, descentM: 62, seconds: 2603 },
      newRace: { raceName: 'Zimska trka 8,5' },
    })
  }, SLOW)

  it('opens the boxes of the race where a run of the calendar becomes one it does not hold, and keeps the focus in the window', async () => {
    const list = aListThatChanges({ ...A, runSentAt: T1 })

    await opened()
    fireEvent.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))
    press('Ispravi (I)')
    const approve = within(within(screen.getByRole('dialog')).getByRole('group', { name: 'Ispravka pre odluke' })).getByRole('button', { name: 'Odobri sa ispravkom' })

    list.becomes({ ...A, raceId: null, subject: 'Trka van kalendara', eventName: 'Trka van kalendara', raceDate: '2026-06-21', city: 'Niš', country: 'RS', distanceKm: 9, seconds: 3111, runSentAt: T2 })
    act(() => approve.focus())
    fireEvent.click(approve)

    const window = await screen.findByRole('dialog', { name: 'Upiši trku: Trka van kalendara' })

    expect(within(window).queryByRole('group', { name: 'Ispravka pre odluke' })).toBeNull()
    expect(within(window).getByText(NOTE)).toBeInTheDocument()
    await waitFor(() => expect(window.contains(document.activeElement), 'the focus fell to the page behind the window').toBe(true))
    await waitFor(() => expect(within(window).getByRole('button', { name: 'Odobri sa ovom trkom' })).toHaveAttribute('aria-disabled', 'false'))
    await atRest()
    press('Odobri sa ovom trkom')

    await waitFor(() => expect(list.sent()).toHaveLength(2))
    expect(list.sent()[1]).toMatchObject({ seenRunSentAt: T2, amended: { distanceKm: 9, seconds: 3111 }, newRace: { raceName: 'Trka van kalendara' } })
  }, SLOW)

  it('takes the boxes of the race away where a run the calendar did not hold becomes one of its own', async () => {
    const list = aListThatChanges(NEW_RACE)

    await opened()
    fireEvent.click(screen.getByRole('button', { name: 'Upiši trku: Zimska trka Zemunski kej, Filip Šesti' }))
    const approve = within(screen.getByRole('dialog')).getByRole('button', { name: 'Odobri sa ovom trkom' })

    list.becomes({ ...F, raceId: R1.id, subject: R1.name, raceDate: R1.date, eventName: null, runSentAt: T2 })
    act(() => approve.focus())
    fireEvent.click(approve)

    const window = await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })

    expect(within(window).queryByRole('group', { name: 'Trka za ovu prijavu' })).toBeNull()
    expect(within(window).getByText(NOTE)).toBeInTheDocument()
    expect(window.contains(document.activeElement), 'the focus fell to the page behind the window').toBe(true)
    await waitFor(() => expect(within(window).getByRole('button', { name: 'Odobri (O)' })).toHaveAttribute('aria-disabled', 'false'))
    await atRest()
    press('Odobri (O)')

    await waitFor(() => expect(list.sent()).toHaveLength(2))
    expect(list.sent()[1]).toEqual({ approved: true, reason: '', seenRunSentAt: T2 })
  }, SLOW)

  it('lets go of the town he picked for the run as it was, whose country is not the country of the run as it is', async () => {
    const user = setupUser()
    const list = aListThatChanges(NEW_RACE)

    await opened()
    await user.click(screen.getByRole('button', { name: 'Upiši trku: Zimska trka Zemunski kej, Filip Šesti' }))
    const town = within(screen.getByRole('dialog')).getByLabelText(sr.review.placeTown)

    await user.clear(town)
    await user.type(town, 'Kranj')
    await user.click(await screen.findByRole('option', { name: /^Kranj \(/ }))
    list.becomes({ ...CHANGED, city: 'Xqzrtgrad', country: 'BA' })
    await readAgain(list)
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByLabelText(sr.review.placeTown)).toHaveValue('Xqzrtgrad'))
    await atRest()
    press('Odobri sa ovom trkom')

    await waitFor(() => expect(list.sent()).toHaveLength(1))
    expect(list.sent()[0]).toMatchObject({ seenRunSentAt: T2, newRace: { city: 'Xqzrtgrad', country: 'BA' } })
  }, SLOW)

  it('puts the correction of a run of the calendar away once the run is another, though nothing was pressed', async () => {
    const list = aListThatChanges({ ...A, runSentAt: T1 })
    const panel = () => within(screen.getByRole('dialog')).queryByRole('group', { name: 'Ispravka pre odluke' })

    await opened()
    fireEvent.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))
    press('Ispravi (I)')
    await readAgain(list)
    expect(panel(), 'the correction went though the run is the same').not.toBeNull()

    const refuse = within(screen.getByRole('dialog')).getByRole('button', { name: 'Odbij, uz razlog (V)' })

    act(() => refuse.focus())
    list.becomes({ ...A, seconds: 3333, runSentAt: T2 })
    await readAgain(list)
    await waitFor(() => expect(panel()).toBeNull())
    expect(refuse, 'the focus was taken off a button that is still there').toHaveFocus()
  }, SLOW)

  it('keeps what he typed while the list is read again with the run unchanged, and lets go of it once the run is another', async () => {
    const list = aListThatChanges(NEW_RACE)

    await opened()
    fireEvent.click(screen.getByRole('button', { name: 'Upiši trku: Zimska trka Zemunski kej, Filip Šesti' }))
    fireEvent.change(box(/^Uspon/), { target: { value: '77' } })
    press('Odbij, uz razlog (V)')
    fireEvent.change(box(/Razlog odbijanja/), { target: { value: 'Nema dokaza' } })
    act(() => box(/Razlog odbijanja/).focus())

    await readAgain(list)
    expect(box(/^Uspon/)).toHaveValue('77')
    expect(box(/Razlog odbijanja/)).toHaveValue('Nema dokaza')
    expect(box(/Razlog odbijanja/), 'the focus left the box he types in').toHaveFocus()

    list.becomes(CHANGED)
    await readAgain(list)
    await waitFor(() => expect(box(/^Uspon/)).toHaveValue('61'))
    expect(within(screen.getByRole('dialog')).queryByRole('textbox', { name: /Razlog odbijanja/ }), 'a reason about the run as it was stands over the run as it is').toBeNull()
  }, SLOW)

  const key = (letter: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key: letter })

  it('approves nothing on a second O in the half second after the run it refused came back changed, and hears the one after', async () => {
    const list = aListThatChanges({ ...A, runSentAt: T1 })

    await opened()
    fireEvent.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))
    await drawn()
    list.becomes({ ...A, seconds: 3333, runSentAt: T2 })
    key('o')
    expect(await screen.findByText(NOTE)).toBeInTheDocument()
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Odobri (O)' })).toHaveAttribute('aria-disabled', 'false'))
    await drawn()
    key('o')
    await act(() => new Promise((done) => setTimeout(done, 50)))
    expect(list.sent(), 'a run nobody has looked at was approved by the hand that was on the key').toHaveLength(1)

    await halfASecond()
    key('o')
    await waitFor(() => expect(list.sent()).toHaveLength(2))
    expect(list.sent()[1]).toMatchObject({ approved: true, seenRunSentAt: T2 })
  }, SLOW)

  it('takes no „o” typed into a box that went with the run it was about, though no letter had decided anything', async () => {
    const list = aListThatChanges(NEW_RACE)

    await opened()
    fireEvent.click(screen.getByRole('button', { name: 'Upiši trku: Zimska trka Zemunski kej, Filip Šesti' }))
    await drawn()
    act(() => box(/^Naziv trke/).focus())
    list.becomes({ ...F, raceId: R1.id, subject: R1.name, raceDate: R1.date, eventName: null, runSentAt: T2 })
    await readAgain(list)
    await screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Odobri (O)' })).toHaveAttribute('aria-disabled', 'false'))
    await drawn()
    key('o')
    await act(() => new Promise((done) => setTimeout(done, 50)))
    expect(list.sent()).toHaveLength(0)
  }, SLOW)

  const wait = (ms: number) => act(() => new Promise<void>((done) => setTimeout(done, ms)))

  /** The window of the first report, its approval refused as stale and the changed run drawn over it, one decision sent. */
  async function changedUnderTheHand() {
    const list = aListThatChanges({ ...A, runSentAt: T1 })

    await opened()
    fireEvent.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))
    await drawn()
    list.becomes({ ...A, seconds: 3333, runSentAt: T2 })
    press('Odobri (O)')
    expect(await screen.findByText(NOTE)).toBeInTheDocument()
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Odobri (O)' })).toHaveAttribute('aria-disabled', 'false'))
    await drawn()
    expect(list.sent()).toHaveLength(1)

    return list
  }

  it('stays quiet for as long as the hand goes on typing, whatever it types, and hears it half a second after it stops', async () => {
    const list = await changedUnderTheHand()

    for (const letter of ['z', 'i', 'm', 'o', 'v', 'o']) {
      key(letter)
      await wait(200)
    }

    expect(within(screen.getByRole('dialog')).queryByRole('textbox'), 'a panel was opened by the typing').toBeNull()
    expect(list.sent(), 'a changed run was approved by a hand that never stopped typing').toHaveLength(1)

    await halfASecond()
    key('o')
    await waitFor(() => expect(list.sent()).toHaveLength(2))
    expect(list.sent()[1]).toMatchObject({ approved: true, seenRunSentAt: T2 })
  }, SLOW)

  it('answers no press of the button that approves while it is quiet, and each such press makes the silence longer', async () => {
    const list = await changedUnderTheHand()

    for (let at = 0; at < 4; at += 1) {
      /* Asked for rather than got: a press that was answered would have taken the window on, and the count below says so. */
      const approve = within(screen.getByRole('dialog')).queryByRole('button', { name: 'Odobri (O)' })

      if (approve !== null) {
        fireEvent.click(approve)
      }
      await wait(200)
    }

    expect(list.sent(), 'a changed run was approved by a press made at once').toHaveLength(1)

    await halfASecond()
    press('Odobri (O)')
    await waitFor(() => expect(list.sent()).toHaveLength(2))
    expect(list.sent()[1]).toMatchObject({ approved: true, seenRunSentAt: T2 })
  }, SLOW)

  it('counts no decision of the next window as quiet: a run that waits after another is not a changed one', async () => {
    const asked = theServer([{ ...A, runSentAt: T1 }, { ...B, runSentAt: T2 }])

    await opened()
    fireEvent.click(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` }))
    await drawn()
    press('Odobri (O)')
    await waitFor(() => expect(screen.getByText(/Bojan Drugi · 000902/)).toBeInTheDocument())
    press('Odobri (O)')

    await waitFor(() => expect(writes(asked.asked)).toHaveLength(2))
  }, SLOW)
})

describe('the season of a row being entered, and of a result deleted', () => {
  const race2027 = must(servedRaces.find((race) => race.date.startsWith('2027')), 'a race of 2027')
  const event2027 = must(servedEvents.find((one) => one.id === race2027.eventId), 'its event')

  /* Read on the day of the race, since a row is entered only under a race that has been run. */
  it('says above the row of a frozen season that the table does not move, and nothing where it is not frozen', async () => {
    const user = setupUser()

    theServer([])
    serving((path) => (path === '/api/frozen-seasons' ? json([{ season: 2027 }]) : null))
    await opened(`${ADDRESS}?prikaz=dogadjaji&period=prosli&godina=2027`, race2027.date)
    await user.click(screen.getByRole('button', { name: `Raširi: ${event2027.name}` }))
    await user.click(screen.getByRole('button', { name: `+ Rezultat: ${race2027.name}` }))

    expect(await screen.findByText(/Sezona 2027 je zamrznuta: rezultat ide na profil/)).toBeInTheDocument()
  }, SLOW)

  const DAY_BEFORE = new Date(Date.parse(race2027.date) - 86_400_000).toISOString().slice(0, 10)

  it.each([
    ['the day before the race', DAY_BEFORE, 0],
    ['the day of the race', race2027.date, 1],
  ])('offers a row under a race only from the day it is run, read on %s (review of PR 941, S4)', async (_when, today, offered) => {
    const user = setupUser()

    theServer([])
    await opened(`${ADDRESS}?prikaz=dogadjaji&period=${offered === 0 ? 'predstojeci' : 'prosli'}&godina=2027`, today)
    await user.click(screen.getByRole('button', { name: `Raširi: ${event2027.name}` }))
    /* The event and its race bear one name, so the unfolded race is the second of the two. */
    expect(screen.getAllByText(race2027.name).length).toBeGreaterThan(1)
    expect(screen.queryAllByRole('button', { name: `+ Rezultat: ${race2027.name}` })).toHaveLength(offered)
  }, SLOW)

  it('says nothing above the row where the season is not frozen', async () => {
    const user = setupUser()

    theServer([])
    serving((path) => (path === '/api/frozen-seasons' ? json([]) : null))
    await opened(`${ADDRESS}?prikaz=dogadjaji&period=prosli&godina=2027`, race2027.date)
    await user.click(screen.getByRole('button', { name: `Raširi: ${event2027.name}` }))
    await user.click(screen.getByRole('button', { name: `+ Rezultat: ${race2027.name}` }))

    await screen.findByRole('combobox', { name: `Član, ${race2027.name}` })
    expect(screen.queryByText(/zamrznuta|pre prve sezone/)).toBeNull()
  }, SLOW)

  it('says before deleting a result of a frozen season that the table stays as it is', async () => {
    const user = setupUser()
    const there = { ...must(servedResults[0], 'a result'), id: 99001, raceId: race2027.id, date: race2027.date }

    theServer([])
    serving((path) =>
      path === '/api/frozen-seasons' ? json([{ season: 2027 }]) : path === '/api/results' ? json([...servedResults, there]) : null,
    )
    await opened(`${ADDRESS}?prikaz=dogadjaji&period=predstojeci&godina=2027`)
    await user.click(screen.getByRole('button', { name: `Raširi: ${event2027.name}` }))
    await user.click(screen.getByRole('button', { name: new RegExp(`^Obriši rezultat .*, ${race2027.name}$`) }))

    expect(await screen.findByRole('dialog', { name: 'Obriši rezultat?' })).toHaveTextContent(
      'Sezona 2027 je zamrznuta: tabela, plasmani i nagrade ostaju kakvi jesu.',
    )
  }, SLOW)
})

describe('what a decision in the window of a run leaves for the screens that read after it', () => {
  /* The two caches a decision moves (`runDecision.ts`, `dropWhatADecisionMoves` and `dropTheStaleList`), which the queue
     of results held in two cases until it went (phase 4). `results` is read by this very screen, so a drop is a read
     again, counted on the server; `attendance` is read by nothing mounted here (the profile reads it), so it is read off
     the cache, which is held before each step and must be gone after it. Both asked, each in the case that is its own, so
     dropping the other name instead of it, or dropping neither, fails the case. */
  const resultsRead = (asked: Asked[]): number =>
    asked.filter((one) => one.path === '/api/results' && (one.init?.method ?? 'GET') === 'GET').length

  async function heldBefore(): Promise<void> {
    clearResourceCache('attendance')
    await loadResource('attendance')

    expect(arrivedResource('attendance'), 'the case holds nothing, so it measures nothing').toBeDefined()
  }

  /** The server of the list, where a decision gets the answer handed in. */
  function deciding(answer: () => Response) {
    return serving((path, init) =>
      path === '/api/verification'
        ? json(WAITING)
        : path === '/api/races'
          ? json(RACES)
          : path === '/api/results/runners'
            ? json([...servedRunners, ANA, BOJAN])
            : /^\/api\/verification\/\d+\/decision$/.test(path) && init?.method === 'POST'
              ? answer()
              : null,
    )
  }

  async function windowOnTheSecondReport() {
    await opened()
    await screen.findByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` })
  }

  async function openTheWindow(user: ReturnType<typeof setupUser>) {
    await user.click(screen.getByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` }))

    return screen.findByRole('dialog', { name: `Prijava rezultata: ${R1.name}` })
  }

  it('drops the standings, the screen reading them again, and the attendance after an approval the route took', async () => {
    const user = setupUser()
    const server = deciding(() => json({ id: 1, state: 'approved' }))

    await windowOnTheSecondReport()
    await heldBefore()

    const before = resultsRead(server.asked)
    const window = await openTheWindow(user)

    await user.click(within(window).getByRole('button', { name: 'Odobri (O)' }))
    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))

    expect(arrivedResource('attendance'), 'an approval the route took').toBeUndefined()
    await waitFor(() => expect(resultsRead(server.asked), 'the standings, read again').toBe(before + 1))
  }, SLOW)

  it('drops the attendance and leaves the standings alone after a refusal the route took', async () => {
    const user = setupUser()
    const server = deciding(() => json({ id: 1, state: 'rejected' }))

    await windowOnTheSecondReport()
    await heldBefore()

    const window = await openTheWindow(user)

    await drawn()
    await user.keyboard('v')
    await user.type(within(window).getByRole('textbox', { name: /Razlog odbijanja/ }), 'Nema dokaza')

    const before = resultsRead(server.asked)

    await user.click(within(window).getByRole('button', { name: 'Odbij uz ovaj razlog' }))
    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))

    expect(arrivedResource('attendance'), 'a refusal the route took').toBeUndefined()
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(resultsRead(server.asked), 'a refusal changes no standing').toBe(before)
  }, SLOW)

  it('drops the attendance, and not the standings, after a refusal that says the list is stale', async () => {
    const user = setupUser()
    const server = deciding(() => refused('O stavci je već odlučeno.', 409))

    await windowOnTheSecondReport()
    await heldBefore()

    const before = resultsRead(server.asked)
    const window = await openTheWindow(user)

    await user.click(within(window).getByRole('button', { name: 'Odobri (O)' }))
    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))
    await within(window).findByRole('alert')

    expect(arrivedResource('attendance'), 'a refusal that says the list is stale').toBeUndefined()
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(resultsRead(server.asked), 'what the route refused changed no standing').toBe(before)
  }, SLOW)
})
