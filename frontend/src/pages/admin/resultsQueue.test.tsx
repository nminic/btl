import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { useEffect } from 'react'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { arrivedResource, clearResourceCache, loadResource } from '../../data/client'
import { pointsOf } from '../../data/scoring'
import { NO_RATING, type ServedPendingItem } from '../../data/types'
import sr from '../../i18n/sr.json'
import { formatPoints, formatShortDate } from '../../i18n/format'
import { useSession } from '../../session/useSession'
import { at, must } from '../../test/at'
import { Decided, Inbox } from '../../test/decided'
import { renderAt } from '../../test/render'
import { answeredWith, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser, type Pressing } from '../../test/user'
import { figuresAsked } from './amendFields'
import { QUEUE } from './queues'

/**
 * THE QUEUE OF RESULTS, READ FROM THE SERVER AND DECIDED ON IT (R1 of the results flows).
 *
 * <p><b>Why this file exists rather than the describe that stood in `pages/adminFlows.test.tsx`.</b>
 * That one handed `ReviewQueue` a double of the session and asked whether `decide`, `amend` and
 * `notify` were called, because the queue read and decided results held in the browser: a decision
 * taken in one browser was a decision nobody else ever heard of, and the standings never moved.
 * The screen reads `GET /api/verification` now and decides through
 * `POST /api/verification/{id}/decision`, so every case here stands a server in front of the
 * harness that answers the queue with runs and records what was sent (`test/serverAnswers.ts`).
 *
 * <p><b>The one thing every case about a decision holds is the ORDER</b>, the same as
 * `verificationDecision.test.tsx` holds it for the queue of cards: the route is asked, and the row
 * leaves only in the branch that ran because the answer said it did.
 *
 * <p><b>The runs differ along every axis the screen reads</b> (the rule of 06.09.2026):
 * <ul>
 * <li>three races of the calendar, one of each kind, so which figures the panel asks for has three
 * answers and not one;</li>
 * <li>a run on a race the calendar does not hold, and a row that names no run at all (V10 permits
 * one, and nothing writes one today), which are the two ways of having no race and are not the same
 * thing;</li>
 * <li>a correction beside first reports, so the mark that says so has somewhere to be wrong;</li>
 * <li>a day the run was run beside a different day it was sent, so the two columns cannot be fed
 * from one value.</li>
 * </ul>
 */

const PATH = `/sr/${QUEUE.results.path}`

/** The member the case signs in as, and the runner of the first run: a line written to him by the
 *  screen itself would land in the inbox the probe reads. */
const RUNNER = '000010'

const A_RUN = {
  queue: 'results' as const,
  who: 'Ana Anić',
  subjectId: '',
  city: '',
  country: '',
  photoId: null,
  crop: null,
  rating: NO_RATING,
}

/** A race of a length: it fixes the distance, the climb and the drop, so the time is the runner's. */
const OF_A_LENGTH: ServedPendingItem = {
  ...A_RUN,
  id: 701,
  kind: '',
  date: '2027-03-08',
  memberNumber: RUNNER,
  subject: 'Beogradska desetka',
  body: 'Startni broj 412',
  raceId: 11,
  raceDate: '2027-03-06',
  raceKind: 'length',
  distanceKm: 10,
  ascentM: 50,
  descentM: 40,
  seconds: 3300,
  link: 'https://primer.rs/desetka',
  eventId: null,
  eventName: null,
  eventKind: null,
}

/** A race to a limit: it fixes the time, so the distance, the climb and the drop are the runner's. */
const TO_A_LIMIT: ServedPendingItem = {
  ...A_RUN,
  id: 702,
  kind: '',
  date: '2027-03-09',
  memberNumber: '000020',
  who: 'Bojan Bojić',
  subject: 'Šestočasovna',
  body: '',
  raceId: 12,
  raceDate: '2027-03-06',
  raceKind: 'time',
  distanceKm: 52.4,
  ascentM: 640,
  descentM: 610,
  seconds: 21600,
  link: '',
  eventId: null,
  eventName: null,
  eventKind: null,
}

/** A free race, which fixes nothing; and a correction of a result already counted. */
const FREE_AND_A_CORRECTION: ServedPendingItem = {
  ...A_RUN,
  id: 703,
  kind: 'correction',
  date: '2027-03-10',
  memberNumber: '000030',
  who: 'Vera Verić',
  subject: 'Brdska trka',
  body: '',
  raceId: 13,
  raceDate: '2027-03-07',
  raceKind: 'free',
  distanceKm: 14.35,
  ascentM: 780,
  descentM: 210,
  seconds: 7200,
  link: 'https://primer.rs/brdska',
  eventId: null,
  eventName: null,
  eventKind: null,
}

/** A run on a race the calendar does not hold: it carries the day it was run and no race. */
const NOT_IN_THE_CALENDAR: ServedPendingItem = {
  ...A_RUN,
  id: 704,
  kind: '',
  date: '2027-03-11',
  memberNumber: '000040',
  who: 'Goran Gorić',
  subject: 'Trka van kalendara',
  body: '',
  raceId: null,
  raceDate: '2027-03-07',
  raceKind: 'free',
  distanceKm: 12,
  ascentM: 100,
  descentM: 90,
  seconds: 3000,
  link: 'https://primer.rs/van',
  eventId: null,
  eventName: null,
  eventKind: null,
}

/** A results row naming no submission, which V10 permits: no day, no race, no figures. */
const NAMING_NO_RUN: ServedPendingItem = {
  ...A_RUN,
  id: 705,
  kind: '',
  date: '2027-03-12',
  memberNumber: '000050',
  who: 'Mira Mirić',
  subject: 'Red bez prijave',
  body: '',
  raceId: null,
  raceDate: null,
  raceKind: '',
  distanceKm: null,
  ascentM: null,
  descentM: null,
  seconds: null,
  link: '',
  eventId: null,
  eventName: null,
  eventKind: null,
}

const RUNS = [OF_A_LENGTH, TO_A_LIMIT, FREE_AND_A_CORRECTION, NOT_IN_THE_CALENDAR, NAMING_NO_RUN]

/** The other four tabs as the served file holds them, so the answer is the whole answer and a
 *  screen counting one tab off it is counting what it would count for real. */
const THE_OTHER_TABS: unknown[] = JSON.parse(
  readFileSync(join(process.cwd(), 'src', 'test', 'mock', 'verification.json'), 'utf-8'),
)

const answering = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** The route's word that it took the decision. */
const taken = (): Response => answering({ id: 1, state: 'approved' })

/**
 * A server that answers the queue with these runs and every decision with what `decided` says,
 * taking it by default. Everything else goes on to the disc reader.
 */
function serverWith(
  runs: ServedPendingItem[],
  decided: (id: string) => Response | Promise<Response> = taken,
): { asked: Asked[]; stop: () => void } {
  return serverThat((path, init) => {
    if (path === '/api/verification' && (init?.method ?? 'GET') === 'GET') {
      return answering([...runs, ...THE_OTHER_TABS])
    }

    const decision = /^\/api\/verification\/([^/]+)\/decision$/.exec(path)

    return decision !== null && init?.method === 'POST' ? decided(decision[1] ?? '') : null
  })
}

/** What was sent to decide something, in order. */
const decisionsIn = (asked: Asked[]): Asked[] => asked.filter((one) => one.path.endsWith('/decision'))

/** What one of those carried. */
const bodyOf = (one: Asked | undefined): unknown => JSON.parse(String(one?.init?.body ?? 'null'))

/** The row of the run sent by this member, which is the one value on a row nothing else repeats. */
async function rowOf(memberNumber: string) {
  const table = await screen.findByRole('table', { name: sr.review.waiting })

  return within(must(within(table).getByText(memberNumber).closest('tr'), `the row of ${memberNumber}`))
}

/** The members of the runs that are waiting, in the order the table draws them, from the top. Read
 *  when a case needs to say WHERE a run stands, which no query by a member's number can. */
async function membersInTheTable(): Promise<(string | null)[]> {
  const table = await screen.findByRole('table', { name: sr.review.waiting })

  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => at(within(row).getAllByRole('cell'), 1).querySelector('.table__member-number')?.textContent ?? null)
}

const decidedIn = () => within(screen.getByRole('list', { name: 'session decisions' }))

/**
 * ONE MESSAGE TO THE RUNNER THAT IS NOT A DECISION, so „the screen wrote nothing to him" is read off
 * a list that is drawn and not off one that is empty whatever happens (the reason
 * `verificationDecision.test.tsx` writes its own).
 */
function OneMessageToTheRunner() {
  const { notify } = useSession()

  useEffect(() => {
    notify({
      from: 'Balkanska trkačka liga',
      to: RUNNER,
      subject: 'Članarina je evidentirana',
      body: 'Uplata je zabeležena.',
      date: '2026-09-20',
    })
  }, [notify])

  return null
}

/**
 * THE LINE A SWEEP LEAVES, waited for whatever number it says and then read for the one it should.
 *
 * <p>Waited for by the sentence itself, a sweep that settled a different number never draws it, and
 * the case runs out its five seconds before Testing Library's own clock (`test/setup.ts`) says
 * anything: a timeout, which reads the same as a slow machine. Waited for by its beginning, the case
 * fails on what the line says.
 */
async function sweptSays(sentence: string): Promise<HTMLElement> {
  const line = await screen.findByText(/^Rešen/)

  expect(line.textContent).toBe(sentence)

  return line
}

/**
 * UNTIL WHATEVER DECISION WAS OUT HAS COME BACK, whatever it said: the buttons of the rows still
 * waiting stop saying they cannot act (`deciding`). Waited for this way rather than for the
 * sentence or the row the answer should leave, for the reason `sweptSays` gives, so a decision that
 * came back saying something else fails on what it says. Where nothing was sent at all it passes at
 * once, which is what lets a case that claims nothing was sent count AFTER anything that was sent
 * has been recorded: a request leaves a few turns after its press, and one counted at once reads as
 * one never sent.
 */
async function untilItHasAnswered(): Promise<void> {
  await waitFor(() => {
    for (const one of screen.queryAllByRole('button', { name: sr.review.approve })) {
      expect(one).toHaveAttribute('aria-disabled', 'false')
    }
  })
}

/** A decision the route holds until the case lets it answer, and then answers with `answer`, which
 *  takes it unless a case says otherwise; each request gets an answer of its own, so a second one
 *  sent by mistake is counted rather than broken. */
function heldDecision(answer: () => Response = taken): {
  decided: () => Promise<Response>
  release: () => void
} {
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })

  return { decided: () => gate.then(answer), release: () => release() }
}

/** The sentence that says a request is out, wherever on the page it was drawn. */
const sending = () =>
  screen.queryAllByRole('status').filter((one) => one.textContent === sr.results.sending)

function openTheQueue(probe = <Decided />) {
  return renderAt(PATH, 'superadmin', RUNNER, undefined, null, probe)
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the queue of results as the server answers it', () => {
  it('draws a run with the day it was run beside the day it was sent, and the race as it is named today', async () => {
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      const table = await screen.findByRole('table', { name: sr.review.waiting })
      const row = await rowOf(RUNNER)

      /* And no column of points, at any width: the owner's answer of 10.10.2026 (question 22),
         „Bodovi izlaze iz reda za proveru". */
      expect(within(table).getAllByRole('columnheader').map((one) => one.textContent)).toEqual([
        sr.newResult.date,
        sr.competitors.columns.member,
        sr.profile.columns.race,
        sr.profile.columns.distance,
        sr.rankings.columns.ascent,
        sr.rankings.columns.descent,
        sr.profile.columns.time,
        sr.review.sentOn,
        sr.review.decision,
      ])

      const cells = row.getAllByRole('cell').map((one) => one.textContent)

      /* Two days and never one: the day it was run (6 March) and the day it was sent (8 March),
         so a column fed from the other's value is a different row (owner, 18.09.2026). The day it was
         sent stands after the time, as the approved draft of 28.11.2026 has it. */
      expect(cells[0]).toBe(formatShortDate('2027-03-06', 'sr'))
      /* The name the row carries and the number beside it (owner, 28.11.2026, O6: „kolona Član nosi ime i
         broj"), which the last block of `adminFlaws.test.tsx` reads one part at a time. */
      expect(cells[1]?.startsWith(`${OF_A_LENGTH.who} ${RUNNER}`)).toBe(true)
      expect(cells[7]).toBe(formatShortDate('2027-03-08', 'sr'))
      /* The race by the name the server answers, which is its name today, as an address the
         moderator can follow; and the member's own words on a line of their own. */
      expect(row.getByRole('link', { name: /Beogradska desetka/ })).toHaveAttribute(
        'href',
        'https://primer.rs/desetka',
      )
      expect(row.getByText('Startni broj 412')).toBeVisible()
      expect(cells.slice(3, 7)).toEqual(['10,00', '50', '40', '55:00'])
      /* And no points anywhere on the row, which a cell of its own carried until question 22:
         10 km, 50 m up, 40 m down in 55:00 is worth this, and the row does not say it. */
      expect(row.queryByText(formatPoints(pointsOf(10, 50, 40, 3300, 'length'), 'sr'))).toBeNull()
    } finally {
      server.stop()
    }
  })

  it('marks a correction, and nothing else, as corrected', async () => {
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      expect((await rowOf('000030')).getByText(sr.admin.corrected)).toBeVisible()
      /* And on no other row, the first report of a run on a free race among them: the correction
         is on a free race too, so a mark read off the kind of race would land there as well. */
      for (const member of [RUNNER, '000020', '000040', '000050']) {
        expect((await rowOf(member)).queryByText(sr.admin.corrected)).toBeNull()
      }
    } finally {
      server.stop()
    }
  })

  it('marks a run on a race the calendar does not hold, and not a row that names no run', async () => {
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      const novo = await rowOf('000040')
      const none = await rowOf('000050')

      expect(novo.getByText(sr.review.newRace)).toBeVisible()
      expect(none.queryByText(sr.review.newRace)).toBeNull()
      /* And the row that names no run draws no day and no figure, rather than a nought that
         would read as a run of nought kilometres. */
      const cells = none.getAllByRole('cell').map((one) => one.textContent)

      expect(cells[0]).toBe('')
      expect(cells.slice(3, 7)).toEqual(['', '', '', ''])
    } finally {
      server.stop()
    }
  })

  /* A RUN SENT AS ONE OF AN UNSCORED RACE is marked so, as a fact and never as a choice (PDL, 15.11.2026,
     „moderator vrstu ne menja"), and the panel over it lets the climb be left out (PDL, 14.11.2026, „Uspon i
     spust na netrkačkoj trci su neobavezni"). The same run of a scored race carries no mark and is asked for
     both. A race to a limit leaves the climb to the runner, so its boxes are the ones asked. */
  it('marks a run of an unscored race, and its panel asks no climb of it where a scored one does', async () => {
    const UNSCORED: ServedPendingItem = { ...TO_A_LIMIT, id: 799, memberNumber: '000060', eventKind: 'unscored' }
    const server = serverWith([OF_A_LENGTH, TO_A_LIMIT, UNSCORED])
    const user = setupUser()

    try {
      openTheQueue()

      expect((await rowOf('000060')).getByText(sr.event.kind.unscored)).toBeVisible()
      expect((await rowOf('000020')).queryByText(sr.event.kind.unscored)).toBeNull()

      await user.click((await rowOf('000060')).getByRole('button', { name: sr.review.amend }))
      expect(screen.getByLabelText(/^Uspon/)).toHaveAttribute('aria-required', 'false')
      await user.click(screen.getByRole('button', { name: sr.review.cancel }))

      await user.click((await rowOf('000020')).getByRole('button', { name: sr.review.amend }))
      expect(screen.getByLabelText(/^Uspon/)).toHaveAttribute('aria-required', 'true')
    } finally {
      server.stop()
    }
  })

  it('offers to set the figures only on a race the calendar holds', async () => {
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      for (const member of [RUNNER, '000020', '000030']) {
        expect((await rowOf(member)).getByRole('button', { name: sr.review.amend })).toBeVisible()
      }

      for (const member of ['000040', '000050']) {
        expect((await rowOf(member)).queryByRole('button', { name: sr.review.amend })).toBeNull()
      }
    } finally {
      server.stop()
    }
  })

  it('says the list could not be read rather than passing for an empty one', async () => {
    const server = serverThat((path) =>
      path === '/api/verification' ? new Response('nema', { status: 500 }) : null,
    )

    try {
      openTheQueue()

      expect(await screen.findByText('Podaci se ne mogu učitati.')).toBeVisible()
      expect(screen.queryByText(sr.review.empty)).toBeNull()
      /* AND THE NAVIGATION SAYS ITS NUMBERS CANNOT BE TRUSTED (`SectionNav.tsx`, `verification.shortCount`):
         the file that failed feeds every queue, so five quiet noughts would read as an afternoon's work
         done. No case held the alarm until 06.11.2026 (`data/aFailedReadIsSaid.test.ts` said so). */
      expect(
        within(screen.getByRole('navigation', { name: 'Odeljak Verifikacija' })).getByRole('alert'),
      ).toHaveTextContent(sr.verification.shortCount)
    } finally {
      server.stop()
    }
  })

  it('leaves Rezultati with no number, which the screen „Događaji” says instead, and drops one the moment it is decided', async () => {
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      const results = () =>
        within(screen.getByRole('navigation', { name: 'Odeljak Verifikacija' })).getByRole('link', {
          name: /Rezultati/,
        })
      const events = () =>
        within(screen.getByRole('navigation', { name: 'Odeljak Podaci' })).getByRole('link', { name: /^Događaji \(novi ekran\)/ })
      const tally = () => events().querySelector('.adminsection__count')?.textContent

      await rowOf(RUNNER)
      /* The row stays to be clicked and carries no tally of its own (`carriesANumberInTheStrip`); the number is the screen's. */
      expect(results().querySelector('.adminsection__count')).toBeNull()
      /* The tasks of the work list the sample holds, which is a number the strip draws beside the screen and nowhere else. */
      await waitFor(() => expect(tally()).toBe('8'))

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.approve }))

      await untilItHasAnswered()

      await waitFor(() => expect(tally()).toBe('7'))
    } finally {
      server.stop()
    }
  })
})

describe('a decision on one run', () => {
  it('goes to the route, and the row leaves only once the route says it took it', async () => {
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.approve }))
      await untilItHasAnswered()

      expect(screen.queryByText(RUNNER)).toBeNull()

      const sent = decisionsIn(server.asked)

      expect(sent.map((one) => one.path)).toEqual(['/api/verification/701/decision'])
      expect(bodyOf(sent[0])).toEqual({ approved: true, reason: '' })
      expect(decidedIn().getByText(/^701 \| approved/)).toBeInTheDocument()
    } finally {
      server.stop()
    }
  })

  it('keeps the row and says the route’s own sentence when the route will not take it', async () => {
    const user = setupUser()
    const server = serverWith(RUNS, () => refused('O stavci je već odlučeno.', 409))

    try {
      openTheQueue()

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.approve }))

      await untilItHasAnswered()

      /* Once, on the row it is about, and the row is still there to be decided again. */
      expect(screen.getAllByRole('alert')).toHaveLength(1)
      expect((await rowOf(RUNNER)).getByRole('alert')).toHaveTextContent('O stavci je već odlučeno.')
      expect(decidedIn().queryByText(/^701/)).toBeNull()
    } finally {
      server.stop()
    }
  })

  it('offers a run on a race the calendar does not hold no plain approval, only the panel that names its race', async () => {
    /* The owner's answer of 10.10.2026: „red NOVO se odobrava samo kroz panel u kom se upisuje ili
       bira trka". Until R3b the row drew „Odobri" and the route refused it with a sentence; the
       button is gone, the panel's is there, and the row naming no run keeps its „Odobri", because
       it is not such a run (`admin/raceForTheRun.test.tsx` measures the panel itself). */
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      const novo = await rowOf('000040')

      expect(novo.queryByRole('button', { name: sr.review.approve })).toBeNull()
      expect(novo.getByRole('button', { name: sr.review.placeRace })).toBeVisible()
      expect(novo.getByRole('button', { name: sr.review.sendBack })).toBeVisible()

      for (const member of [RUNNER, '000020', '000030', '000050']) {
        expect((await rowOf(member)).getByRole('button', { name: sr.review.approve })).toBeVisible()
        expect((await rowOf(member)).queryByRole('button', { name: sr.review.placeRace })).toBeNull()
      }
    } finally {
      server.stop()
    }
  })

  it('sends a second press nothing while the first is out', async () => {
    const decision = heldDecision()
    const server = serverWith(RUNS, decision.decided)

    try {
      openTheQueue()

      const approve = (await rowOf(RUNNER)).getByRole('button', { name: sr.review.approve })

      /* Two presses in one go, before the render the first would cause: what stops the second
         is the ref and not the attribute. */
      fireEvent.click(approve)
      fireEvent.click(approve)

      expect(approve).toHaveAttribute('aria-disabled', 'true')

      decision.release()
      await untilItHasAnswered()

      expect(decisionsIn(server.asked)).toHaveLength(1)
    } finally {
      server.stop()
    }
  })

  it('says on every button that would send another decision that it cannot act while one is out', async () => {
    /* One decision out at a time over the whole tab. A box still opens, because opening one
       decides nothing; what it would send says it cannot act and sends nothing (`decide`), and
       the one decision for the whole queue does not even ask. Counted once the decision that
       was out has come back, because a request leaves a few turns after its press and one
       counted at once would read as one never sent. */
    const user = setupUser()
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const decision = heldDecision()
    const server = serverWith(RUNS, (id) => (id === '701' ? decision.decided() : taken()))

    try {
      openTheQueue()

      await user.click((await rowOf('000020')).getByRole('button', { name: sr.review.sendBack }))
      await user.type(screen.getByLabelText(sr.review.reason), 'Vreme se ne poklapa.')
      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.approve }))
      await waitFor(() => expect(decisionsIn(server.asked).length).toBeGreaterThan(0))

      const sweep = screen.getByRole('button', { name: 'Odobri sve' })
      const refuse = screen.getByRole('button', { name: sr.review.confirmSendBack })

      expect(sweep).toHaveAttribute('aria-disabled', 'true')
      expect(refuse).toHaveAttribute('aria-disabled', 'true')

      await user.click(sweep)
      await user.click(refuse)

      expect(ask).not.toHaveBeenCalled()

      await user.click((await rowOf('000030')).getByRole('button', { name: sr.review.amend }))

      const save = within(screen.getByRole('group', { name: sr.review.amendTitle })).getByRole('button', {
        name: sr.review.amendSave,
      })

      expect(save).toHaveAttribute('aria-disabled', 'true')

      await user.click(save)

      decision.release()
      await untilItHasAnswered()

      expect(screen.queryByText(RUNNER)).toBeNull()
      expect(decisionsIn(server.asked).map((one) => one.path)).toEqual(['/api/verification/701/decision'])
    } finally {
      server.stop()
    }
  })

  it('takes the route’s last sentence off the screen once the route takes a decision', async () => {
    /* The shape the queue of cards has (`PendingQueue.tsx`): the sentence is about the last press,
       so the next press that goes through takes it away. */
    const user = setupUser()
    const server = serverWith(RUNS, (id) => (id === '702' ? refused('O stavci je već odlučeno.', 409) : taken()))

    try {
      openTheQueue()

      await user.click((await rowOf('000020')).getByRole('button', { name: sr.review.approve }))
      await untilItHasAnswered()

      expect(screen.getByRole('alert')).toHaveTextContent('O stavci je već odlučeno.')

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.approve }))
      await untilItHasAnswered()

      expect(screen.queryByText(RUNNER)).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
      expect(await rowOf('000020')).toBeDefined()
    } finally {
      server.stop()
    }
  })
})

/**
 * WHAT THE QUEUE OF RESULTS DOES WITH EVERY ANSWER THE ROUTE CAN GIVE A DECISION (PENDING, security review of
 * PR 502, R1b).
 *
 * <p>The code asks `answer.got !== 'done'`, and `settle` and the clearing of the cache happen only for a
 * route that took it. Mutations that read every answer but a named refusal as success (`=== 'refused'` in
 * `sendOne` and in `sweep`, or only a bare number counted as done) survived 3886 cases across the pages,
 * because the one answer the cases here gave was a 409. The scenario they stand for: a moderator whose
 * session has expired, or whose right was taken, presses „Odobri sve" over twelve runs, is told „Rešeno je
 * 12 stavki", and nothing is written. The cases of the queue of cards (`verificationDecision.test.tsx`) are
 * the precedent, and these are the same questions of this tab: 401, 404 and 500 which carry no reason, 403,
 * which is its own answer, and no answer at all, for one row and for the sweep.
 */
describe('every answer a decision can get that is not the route taking it', () => {
  const THE_NUMBER = (status: number) => `Ništa nije sačuvano (greška ${String(status)}).`

  const ANSWERS: [string, () => Response | Promise<Response>, string | RegExp][] = [
    /* Owner, 06.12.2026 (PDL „Kad sesija istekne usred upisa"): a 401 is the session having ended. */
    ['401', () => answeredWith(401), sr.server.signedOut],
    ['404', () => answeredWith(404), THE_NUMBER(404)],
    ['500', () => answeredWith(500), THE_NUMBER(500)],
    ['403, which is its own answer', () => answeredWith(403), /Zahtev nije prošao/],
    [
      'no answer at all',
      () => {
        throw new Error('no connection')
      },
      sr.server.nothing,
    ],
  ]

  it.each(ANSWERS)('settles nothing for one row when the route answers %s', async (_name, decided, said) => {
    const user = setupUser()
    const server = serverWith(RUNS, decided)

    try {
      openTheQueue()

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.approve }))
      await untilItHasAnswered()

      expect((await rowOf(RUNNER)).getByRole('alert')).toHaveTextContent(said)
      expect(decidedIn().queryAllByRole('listitem')).toEqual([])
      expect(decisionsIn(server.asked)).toHaveLength(1)
    } finally {
      server.stop()
    }
  })

  it.each(ANSWERS)('settles nothing and says so for the whole walk of the sweep when the route answers %s', async (_name, decided, said) => {
    const user = setupUser()

    vi.spyOn(window, 'confirm').mockReturnValue(true)

    const server = serverWith(RUNS, decided)

    try {
      openTheQueue()

      await rowOf(RUNNER)
      await user.click(screen.getByRole('button', { name: 'Odobri sve' }))
      await sweptSays('Rešeno je 0 stavki.')

      /* Every run the sweep may approve was asked and none was taken: the three on a race of the calendar. */
      expect(decisionsIn(server.asked)).toHaveLength(3)
      expect(decidedIn().queryAllByRole('listitem')).toEqual([])
      expect((await rowOf(RUNNER)).getByRole('alert')).toHaveTextContent(said)
      expect(await rowOf('000020')).toBeDefined()
    } finally {
      server.stop()
    }
  })
})

describe('a moderator’s own run', () => {
  it('is decided by him like any other, which the owner chose against the recommendation (PDL 09.10.2026)', async () => {
    /* The mutation this holds hides the buttons on a row sent by the signed-in member for everybody but the
       superadmin. Every other case signs in as the superadmin, so it survived 262 of 262. The member
       the run belongs to is the one signed in, and he is a moderator. */
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      renderAt(PATH, 'moderator', RUNNER, undefined, null, <Decided />)

      const own = await rowOf(RUNNER)

      for (const button of [sr.review.approve, sr.review.sendBack, sr.review.amend]) {
        expect(own.getByRole('button', { name: button }), button).toBeVisible()
      }

      await user.click(own.getByRole('button', { name: sr.review.approve }))
      await untilItHasAnswered()

      expect(screen.queryByText(RUNNER)).toBeNull()
      expect(decisionsIn(server.asked).map((one) => one.path)).toEqual(['/api/verification/701/decision'])
    } finally {
      server.stop()
    }
  })
})

describe('the order of the queue', () => {
  it('is the order the route sent the runs in, whatever the race day or the member number would make of it', async () => {
    /* PDL 27.08.2026: a corrected result goes to the END of the queue as a new one, and the route orders
       by when each was raised (`VerificationApi`, `raised_at, id`). The case that held this turned the
       list round; ordering by the day of the race or by the number of the member preserved 37 of 37,
       because in that fixture the corrected run was last by every one of those keys too. Here the run
       that arrived LAST has the earliest race day and the lowest member number of the three, so a
       screen that sorts by either puts it first, and one that turns the list round does too. */
    const arrived = (id: number, member: string, raceDate: string, sentOn: string): ServedPendingItem => ({
      ...OF_A_LENGTH,
      id,
      memberNumber: member,
      who: `Član ${member}`,
      raceDate,
      date: sentOn,
    })
    const server = serverWith([
      arrived(801, '000090', '2027-03-20', '2027-03-21'),
      arrived(802, '000080', '2027-03-15', '2027-03-22'),
      arrived(803, '000011', '2027-03-01', '2027-03-23'),
    ])

    try {
      openTheQueue()

      await rowOf('000011')

      expect(await membersInTheTable()).toEqual(['000090', '000080', '000011'])
    } finally {
      server.stop()
    }
  })
})

describe('a run another moderator has already decided', () => {
  it('leaves the table once the route says so, is said over the table, and does not come back', async () => {
    /* PDL 18.09.2026: „kad moderator odluči, automatski se skida svim ostalima". The route's „O stavci je
       već odlučeno." says the list on the screen is no longer the queue, and the queue is read again
       (`saysTheListIsStale`). The case above that keeps the row serves the SAME list after the refusal,
       which a real server would not: here the run is gone from the list the second time it is asked. */
    const user = setupUser()
    const waiting = [...RUNS]
    const server = serverWith(waiting, () => {
      waiting.splice(0, 1)

      return refused('O stavci je već odlučeno.', 409)
    })

    try {
      const { router } = openTheQueue()

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.approve }))
      await waitFor(
        () => {
          expect(screen.queryByText(RUNNER)).toBeNull()
        },
        { timeout: 2000 },
      )

      /* Said once, over the table, where the row stood is no longer anywhere. */
      expect(screen.getAllByRole('alert')).toHaveLength(1)
      expect(screen.getByRole('alert')).toHaveTextContent('O stavci je već odlučeno.')
      expect(within(screen.getByRole('table', { name: sr.review.waiting })).queryByRole('alert')).toBeNull()
      expect(decidedIn().queryAllByRole('listitem')).toEqual([])

      await router.navigate('/sr')
      await screen.findByRole('heading', { level: 2, name: 'Reč predsednika' })
      await router.navigate(PATH)
      await screen.findByRole('table', { name: sr.review.waiting })

      expect(screen.queryByText(RUNNER)).toBeNull()
    } finally {
      server.stop()
    }
  })
})

describe('where the focus goes when a box is put away', () => {
  /* PDL 06.11.2026, the owner's: „Posle zatvaranja kutije u redu za proveru rezultata fokus se vraća na
     dugme koje je kutiju otvorilo", as `PendingQueue` does it. Until then it fell to the top of the page. */

  it('goes back to „Odbij" when the reason box is put away with „Odustani"', async () => {
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      const opener = (await rowOf('000020')).getByRole('button', { name: sr.review.sendBack })

      await user.click(opener)
      await user.click(
        within(screen.getByRole('group', { name: sr.review.sendBack })).getByRole('button', { name: sr.review.cancel }),
      )

      expect(screen.queryByLabelText(sr.review.reason)).toBeNull()
      await waitFor(
        () => {
          expect(opener).toHaveFocus()
        },
        { timeout: 2000 },
      )
    } finally {
      server.stop()
    }
  })

  it('goes back to „Ispravi" when the figures are put away with „Odustani"', async () => {
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      const opener = (await rowOf('000030')).getByRole('button', { name: sr.review.amend })

      await user.click(opener)
      await user.click(
        within(screen.getByRole('group', { name: sr.review.amendTitle })).getByRole('button', {
          name: sr.review.amendCancel,
        }),
      )

      expect(screen.queryByRole('group', { name: sr.review.amendTitle })).toBeNull()
      await waitFor(
        () => {
          expect(opener).toHaveFocus()
        },
        { timeout: 2000 },
      )
    } finally {
      server.stop()
    }
  })

  it('goes back to the button that names the race when that panel is put away', async () => {
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      const opener = (await rowOf('000040')).getByRole('button', { name: sr.review.placeRace })

      await user.click(opener)
      await user.click(
        within(screen.getByRole('group', { name: sr.review.placeTitle })).getByRole('button', { name: sr.review.cancel }),
      )

      expect(screen.queryByRole('group', { name: sr.review.placeTitle })).toBeNull()
      await waitFor(
        () => {
          expect(opener).toHaveFocus()
        },
        { timeout: 2000 },
      )
    } finally {
      server.stop()
    }
  })

  it('goes back there when the answer to what the box sent closes it, a refusal as much as a success', async () => {
    const user = setupUser()
    const server = serverWith(RUNS, () => refused('O stavci je već odlučeno.', 409))

    try {
      openTheQueue()

      const opener = (await rowOf('000020')).getByRole('button', { name: sr.review.sendBack })

      await user.click(opener)
      await user.type(screen.getByLabelText(sr.review.reason), 'Vreme se ne poklapa.')
      await user.click(screen.getByRole('button', { name: sr.review.confirmSendBack }))
      await untilItHasAnswered()

      expect(screen.queryByLabelText(sr.review.reason)).toBeNull()
      await waitFor(
        () => {
          expect(opener).toHaveFocus()
        },
        { timeout: 2000 },
      )
    } finally {
      server.stop()
    }
  })

  it.each([
    ['the same row', '000020'],
    ['another row', '000030'],
  ])('stays on the button pressed when no box is open and the route refuses it, after a box was opened and put away on %s', async (_which, pressedOn) => {
    /* Review of PR 694: the button that opened a box was remembered for good, so the next answer for that
       row - to a plain „Odobri" with no box open - gave the focus to „Odbij". A box that is closed spends it.
       The control is the same press with no box before it, where the focus stays on „Odobri". */
    const user = setupUser()
    const server = serverWith(RUNS, () => refused('O stavci je već odlučeno.', 409))

    try {
      openTheQueue()

      const opener = (await rowOf('000020')).getByRole('button', { name: sr.review.sendBack })

      await user.click(opener)
      await user.click(
        within(screen.getByRole('group', { name: sr.review.sendBack })).getByRole('button', { name: sr.review.cancel }),
      )
      await waitFor(
        () => {
          expect(opener).toHaveFocus()
        },
        { timeout: 2000 },
      )

      const approve = (await rowOf(pressedOn)).getByRole('button', { name: sr.review.approve })

      await user.click(approve)
      await untilItHasAnswered()

      expect(decisionsIn(server.asked)).toHaveLength(1)
      expect(screen.getByRole('alert')).toHaveTextContent('O stavci je već odlučeno.')
      expect((await rowOf(pressedOn)).getByRole('button', { name: sr.review.approve })).toHaveFocus()
    } finally {
      server.stop()
    }
  })

  it('is not taken from a box that is open over another row when a row elsewhere is settled', async () => {
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      const other = (await rowOf('000020')).getByRole('button', { name: sr.review.sendBack })

      await user.click(other)
      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.approve }))
      await untilItHasAnswered()

      expect(screen.queryByText(RUNNER)).toBeNull()
      expect(screen.getByLabelText(sr.review.reason)).toBeVisible()
      expect(other).not.toHaveFocus()
    } finally {
      server.stop()
    }
  })
})

describe('refusing a run', () => {
  it('says the reason has to be written, in both ways a field says it', async () => {
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.sendBack }))

      const reason = screen.getByLabelText(sr.review.reason)

      expect(reason).toHaveAttribute('aria-required', 'true')
      expect(must(reason.closest('.rankings__field'), 'its field').querySelector('.field__required')).not.toBeNull()
      /* And it promises a message, because the route writes one to the member it is about. */
      expect(reason).toHaveAttribute('placeholder', sr.review.reasonPlaceholder)
    } finally {
      server.stop()
    }
  })

  it('promises no message where the run carries nobody to receive it', async () => {
    const user = setupUser()
    const server = serverWith([{ ...OF_A_LENGTH, memberNumber: null }])

    try {
      openTheQueue()

      await user.click(await screen.findByRole('button', { name: sr.review.sendBack }))

      expect(screen.getByLabelText(sr.review.reason)).toHaveAttribute(
        'placeholder',
        sr.review.reasonKeptPlaceholder,
      )
    } finally {
      server.stop()
    }
  })

  it('sends the reason trimmed, and writes nothing to the member itself', async () => {
    /* The route writes the line in his inbox (`VerificationWriteApi.tell`), so a line written
       here as well would be the same message twice. Read off an inbox that already holds one
       message to him, so an absence is read off a list that is drawn. */
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      openTheQueue(
        <>
          <OneMessageToTheRunner />
          <Decided />
          <Inbox />
        </>,
      )

      const inbox = () => within(screen.getByRole('list', { name: 'session inbox' }))

      await waitFor(() => expect(inbox().getAllByRole('listitem')).toHaveLength(1))

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.sendBack }))
      await user.type(screen.getByLabelText(sr.review.reason), '  Vreme se ne poklapa.  ')
      await user.click(screen.getByRole('button', { name: sr.review.confirmSendBack }))

      await untilItHasAnswered()

      expect(decidedIn().getByText(/^701 \| rejected \| Vreme se ne poklapa\./)).toBeInTheDocument()
      expect(bodyOf(decisionsIn(server.asked)[0])).toEqual({ approved: false, reason: 'Vreme se ne poklapa.' })
      expect(inbox().getAllByRole('listitem')).toHaveLength(1)
      /* And the box closes with its answer. */
      expect(screen.queryByLabelText(sr.review.reason)).toBeNull()
    } finally {
      server.stop()
    }
  })

  it('takes no reason made of spaces, and says why it will not go', async () => {
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.sendBack }))
      await user.type(screen.getByLabelText(sr.review.reason), '   ')

      const confirm = screen.getByRole('button', { name: sr.review.confirmSendBack })

      expect(confirm).toHaveAttribute('aria-disabled', 'true')
      expect(confirm).toHaveAccessibleDescription(sr.review.reasonNeeded)

      await user.click(confirm)
      await untilItHasAnswered()

      expect(decisionsIn(server.asked)).toHaveLength(0)
    } finally {
      server.stop()
    }
  })

  it('closes when the moderator gives it up, and sends nothing', async () => {
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.sendBack }))
      await user.type(screen.getByLabelText(sr.review.reason), 'Nešto')
      await user.click(screen.getByRole('button', { name: sr.review.cancel }))
      await untilItHasAnswered()

      expect(screen.queryByLabelText(sr.review.reason)).toBeNull()
      expect(decisionsIn(server.asked)).toHaveLength(0)
    } finally {
      server.stop()
    }
  })
})

describe('the figures the moderator sets', () => {
  const panel = () => within(screen.getByRole('group', { name: sr.review.amendTitle }))

  it('asks on each kind of race exactly what the member’s own form asks on it', () => {
    /* The pairing itself, against the member's form and not against a list written here: the
       time on a race of a length, the distance, the climb and the drop on a race to a limit, all
       four on a free race. */
    expect(figuresAsked('length').map((one) => one.name)).toEqual(['hours', 'minutes', 'seconds'])
    expect(figuresAsked('time').map((one) => one.name)).toEqual(['distanceKm', 'ascentM', 'descentM'])
    expect(figuresAsked('free').map((one) => one.name)).toEqual([
      'distanceKm',
      'ascentM',
      'descentM',
      'hours',
      'minutes',
      'seconds',
    ])
    expect(figuresAsked('free').map((one) => one.field.labelKey)).toEqual([
      'newResult.distanceKm',
      'newResult.ascentM',
      'newResult.descentM',
      'newResult.hours',
      'newResult.minutes',
      'newResult.seconds',
    ])
  })

  it('opens on the figures the row shows, and asks for nothing the race fixes', async () => {
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.amend }))

      expect(panel().getAllByRole('textbox').map((one) => one.getAttribute('id'))).toEqual([
        'amend-hours',
        'amend-minutes',
        'amend-seconds',
      ])
      expect(panel().getByLabelText(sr.newResult.minutes)).toHaveValue('55')
      for (const box of panel().getAllByRole('textbox')) {
        expect(box).toHaveAttribute('aria-required', 'true')
      }

      await user.click(panel().getByRole('button', { name: sr.review.amendCancel }))
      await user.click((await rowOf('000020')).getByRole('button', { name: sr.review.amend }))

      expect(panel().getAllByRole('textbox').map((one) => one.getAttribute('id'))).toEqual([
        'amend-distanceKm',
        'amend-ascentM',
        'amend-descentM',
      ])
      expect(panel().getByLabelText(sr.newResult.distanceKm)).toHaveValue('52.4')
    } finally {
      server.stop()
    }
  })

  it('approves a race of a length at his time, in one request, and sends nothing the race fixes', async () => {
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.amend }))
      await user.clear(panel().getByLabelText(sr.newResult.minutes))
      await user.type(panel().getByLabelText(sr.newResult.minutes), '54')
      await user.click(panel().getByRole('button', { name: sr.review.amendSave }))

      await untilItHasAnswered()

      expect(decisionsIn(server.asked)).toHaveLength(1)
      expect(bodyOf(decisionsIn(server.asked)[0])).toEqual({
        approved: true,
        reason: '',
        amended: { seconds: 3240 },
      })
      /* And the panel goes with its answer, along with the row. */
      expect(screen.queryByRole('group', { name: sr.review.amendTitle })).toBeNull()
    } finally {
      server.stop()
    }
  })

  it('approves a race to a limit at his distance, climb and drop, and never at a time', async () => {
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      await user.click((await rowOf('000020')).getByRole('button', { name: sr.review.amend }))
      await user.clear(panel().getByLabelText(sr.newResult.distanceKm))
      /* The comma, which is how a length is written here (owner, 02.10.2026). */
      await user.type(panel().getByLabelText(sr.newResult.distanceKm), '53,1')
      await user.click(panel().getByRole('button', { name: sr.review.amendSave }))

      await untilItHasAnswered()

      expect(decisionsIn(server.asked)).toHaveLength(1)
      expect(bodyOf(decisionsIn(server.asked)[0])).toEqual({
        approved: true,
        reason: '',
        amended: { distanceKm: 53.1, ascentM: 640, descentM: 610 },
      })
    } finally {
      server.stop()
    }
  })

  it('approves a free race at all four of his', async () => {
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      await user.click((await rowOf('000030')).getByRole('button', { name: sr.review.amend }))
      await user.clear(panel().getByLabelText(sr.newResult.ascentM))
      await user.type(panel().getByLabelText(sr.newResult.ascentM), '800')
      await user.clear(panel().getByLabelText(sr.newResult.seconds))
      await user.type(panel().getByLabelText(sr.newResult.seconds), '20')
      await user.click(panel().getByRole('button', { name: sr.review.amendSave }))

      await untilItHasAnswered()

      expect(decisionsIn(server.asked)).toHaveLength(1)
      expect(bodyOf(decisionsIn(server.asked)[0])).toEqual({
        approved: true,
        reason: '',
        amended: { distanceKm: 14.35, ascentM: 800, descentM: 210, seconds: 7220 },
      })
    } finally {
      server.stop()
    }
  })

  /**
   * THE RUN THE PANEL WAS OPENED ON IS THE RUN THE APPROVAL GOES TO, wherever in the queue it stands
   * (the review of this branch, 09.10.2026).
   *
   * <p><b>What the cases above could not say.</b> The panel finds its run again by the identity it was
   * opened on (`fixingRow`), and the cases above either open it on the first run in the queue or read
   * only what the request carries. A panel that asked for the FIRST waiting run instead approved the
   * first member's result at the figures typed for the member the panel was opened on, and left that
   * member's own run waiting: the body is the one the case expects, the panel goes away as it should,
   * and an approval cannot be taken back.
   *
   * <p>One case per run the panel can be opened on, so a run read from any one fixed place in the queue
   * is the wrong run on two of the three. What is asked of each is what the body cannot say: WHERE the
   * request went, that THIS run left the queue, and that every other run, the first among them, is
   * still waiting.
   */
  const AMENDABLE = [
    { name: 'first run', member: RUNNER, id: 701, amended: { seconds: 3300 } },
    {
      name: 'second run',
      member: '000020',
      id: 702,
      amended: { distanceKm: 52.4, ascentM: 640, descentM: 610 },
    },
    {
      name: 'third run',
      member: '000030',
      id: 703,
      amended: { distanceKm: 14.35, ascentM: 780, descentM: 210, seconds: 7200 },
    },
  ]

  it.each(AMENDABLE)(
    'approves the $name where the panel was opened on it, and leaves every other run waiting',
    async ({ member, id, amended }) => {
      const user = setupUser()
      const server = serverWith(RUNS)

      try {
        openTheQueue()

        await user.click((await rowOf(member)).getByRole('button', { name: sr.review.amend }))
        await user.click(panel().getByRole('button', { name: sr.review.amendSave }))
        await untilItHasAnswered()

        expect(decisionsIn(server.asked).map((one) => one.path)).toEqual([
          `/api/verification/${id}/decision`,
        ])
        expect(bodyOf(decisionsIn(server.asked)[0])).toEqual({ approved: true, reason: '', amended })
        expect(screen.queryByText(member)).toBeNull()
        expect(screen.queryByRole('group', { name: sr.review.amendTitle })).toBeNull()

        for (const other of [RUNNER, '000020', '000030', '000040', '000050'].filter((one) => one !== member)) {
          expect(screen.getByText(other)).toBeVisible()
        }

        expect(decidedIn().getAllByRole('listitem').map((one) => one.textContent?.split(' | ')[0])).toEqual([
          String(id),
        ])
      } finally {
        server.stop()
      }
    },
    SLOW,
  )

  /**
   * THE PANEL KEEPS ITS RUN WHEN THE QUEUE MOVES UNDER IT (the second review of this branch, 10.10.2026).
   *
   * <p><b>What the three cases above could not say.</b> Each opens the panel and presses its button over a
   * queue that has not moved since: the run stands where the panel was opened at, no refusal stands on any
   * row, and every way of finding the run again gives the same run - by the identity the panel was opened
   * on, by the position the run had, by its position among all the runs the server holds, by the run the
   * route last refused, by the run whose own „Odobri" was pressed last. All of them but the first send the
   * approval to a run the moderator never opened a panel on, and an approval cannot be taken back.
   * Measured on the 54 cases as they stood: the position the run had when the panel was opened, its
   * position among all the runs and the run the route last refused (the three the review named), and with
   * them the position counted from the bottom and the run pressed last (the same class swept one step
   * further), each left all 54 green, exit code 0.
   *
   * <p><b>What the setup does about it.</b> Between opening the panel and saving it the queue moves under
   * it in every way a queue can: a run in front of it is approved and leaves, in the second flow a run
   * behind it leaves as well, and the route refuses one more run, so that a sentence stands on a row that
   * is not the panel's. The case says so before it saves anything - who is waiting and where, and that the
   * sentence is on that row - and only then saves the panel and asks what a body cannot say: WHERE the
   * approval went, that THIS run left and that the others are still waiting. The refusal is pressed last,
   * because a decision the route takes takes the last sentence away (`takes the route’s last sentence off
   * the screen once the route takes a decision`).
   *
   * <p><b>Two flows and not one</b>, because the position counted from the bottom moves only when a run
   * BEHIND the panel's leaves, and a run behind it that the route takes is one on a race the calendar
   * holds: the second flow opens the panel on the second run for that reason, where the third is one to
   * take. The first flow is the review's own.
   */
  const MOVED_UNDER_IT = [
    {
      name: 'a run in front leaves, one is refused',
      member: '000030',
      id: 703,
      amended: { distanceKm: 14.35, ascentM: 780, descentM: 210, seconds: 7200 },
      leave: [{ member: RUNNER, id: 701 }],
      stand: { member: '000020', id: 702, sentence: 'O stavci je već odlučeno.' },
      afterwards: ['000020', '000030', '000040', '000050'],
    },
    {
      name: 'a run on each side leaves, one refused',
      member: '000020',
      id: 702,
      amended: { distanceKm: 52.4, ascentM: 640, descentM: 610 },
      leave: [
        { member: RUNNER, id: 701 },
        { member: '000030', id: 703 },
      ],
      /* The row naming no run, which the route refuses for having none: the run on a race the
         calendar does not hold stood here until R3b, and „Odobri" is no longer drawn on it. */
      stand: {
        member: '000050',
        id: 705,
        sentence: 'Stavka ne nosi prijavljen rezultat.',
      },
      afterwards: ['000020', '000040', '000050'],
    },
  ]

  it.each(MOVED_UNDER_IT)(
    'approves the run the panel was opened on after the queue moved under it, when $name',
    async ({ member, id, amended, leave, stand, afterwards }) => {
      const user = setupUser()
      const server = serverWith(RUNS, (answered) =>
        answered === String(stand.id) ? refused(stand.sentence, 409) : taken(),
      )

      try {
        openTheQueue()

        const opened = await membersInTheTable()

        expect(opened).toEqual([RUNNER, '000020', '000030', '000040', '000050'])

        await user.click((await rowOf(member)).getByRole('button', { name: sr.review.amend }))

        for (const press of [...leave, stand]) {
          await user.click((await rowOf(press.member)).getByRole('button', { name: sr.review.approve }))
          await untilItHasAnswered()
        }

        /* THE SOURCES THE RUN COULD BE FOUND AGAIN BY ARE NO LONGER THE SAME, which is said before the
           panel is saved and not assumed: the run is higher in the table than where the panel was
           opened, the runs that are waiting are not the runs the server holds, and the route's last
           sentence stands on a row that is not the panel's. The panel has stood through all of it. */
        const now = await membersInTheTable()

        expect(now).toEqual(afterwards)
        expect(now.indexOf(member)).toBeLessThan(opened.indexOf(member))
        expect(screen.getAllByRole('alert')).toHaveLength(1)
        expect((await rowOf(stand.member)).getByRole('alert')).toHaveTextContent(stand.sentence)
        expect(screen.getByRole('group', { name: sr.review.amendTitle })).toBeVisible()

        await user.click(panel().getByRole('button', { name: sr.review.amendSave }))
        await untilItHasAnswered()

        const sent = decisionsIn(server.asked)

        expect(sent.map((one) => one.path)).toEqual(
          [...leave, stand, { id }].map((one) => `/api/verification/${one.id}/decision`),
        )
        expect(bodyOf(sent[leave.length + 1])).toEqual({ approved: true, reason: '', amended })
        expect(screen.queryByText(member)).toBeNull()
        expect(screen.queryByRole('group', { name: sr.review.amendTitle })).toBeNull()

        for (const other of afterwards.filter((one) => one !== member)) {
          expect(screen.getByText(other)).toBeVisible()
        }

        expect(
          decidedIn()
            .getAllByRole('listitem')
            .map((one) => one.textContent?.split(' | ')[0])
            .sort(),
        ).toEqual([...leave.map((one) => String(one.id)), String(id)].sort())
      } finally {
        server.stop()
      }
    },
    SLOW,
  )

  it('refuses a box the member’s own form would refuse, says which, and sends nothing', async () => {
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.amend }))
      await user.clear(panel().getByLabelText(sr.newResult.minutes))
      await user.type(panel().getByLabelText(sr.newResult.minutes), '99')

      const save = panel().getByRole('button', { name: sr.review.amendSave })

      expect(panel().getByLabelText(sr.newResult.minutes)).toHaveAttribute('aria-invalid', 'true')
      expect(save).toHaveAttribute('aria-disabled', 'true')
      expect(save).toHaveAccessibleDescription(`${sr.newResult.minutes}: Najveća dozvoljena vrednost je 59.`)

      await user.click(save)
      await untilItHasAnswered()

      expect(decisionsIn(server.asked)).toHaveLength(0)
    } finally {
      server.stop()
    }
  })

  it('refuses no time at all, and a figure left out on a race that leaves it to the runner', async () => {
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.amend }))
      await user.clear(panel().getByLabelText(sr.newResult.minutes))
      await user.type(panel().getByLabelText(sr.newResult.minutes), '0')

      expect(panel().getByRole('button', { name: sr.review.amendSave })).toHaveAccessibleDescription(
        sr.newResult.needsTime,
      )

      await user.click(panel().getByRole('button', { name: sr.review.amendCancel }))
      await user.click((await rowOf('000020')).getByRole('button', { name: sr.review.amend }))
      await user.clear(panel().getByLabelText(sr.newResult.distanceKm))

      const save = panel().getByRole('button', { name: sr.review.amendSave })

      expect(save).toHaveAccessibleDescription(`${sr.newResult.distanceKm}: Ovo polje je obavezno.`)

      await user.click(save)
      await untilItHasAnswered()

      expect(decisionsIn(server.asked)).toHaveLength(0)
    } finally {
      server.stop()
    }
  })

  it('never stands open beside the box that refuses one', async () => {
    const user = setupUser()
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      const row = await rowOf(RUNNER)

      await user.click(row.getByRole('button', { name: sr.review.amend }))
      await user.click(row.getByRole('button', { name: sr.review.sendBack }))

      expect(screen.queryByRole('group', { name: sr.review.amendTitle })).toBeNull()
      expect(screen.getByLabelText(sr.review.reason)).toBeVisible()

      await user.click(row.getByRole('button', { name: sr.review.amend }))

      expect(screen.queryByLabelText(sr.review.reason)).toBeNull()
      expect(screen.getByRole('group', { name: sr.review.amendTitle })).toBeVisible()
    } finally {
      server.stop()
    }
  })

  it('closes with the route’s refusal too, and the sentence stays on the row', async () => {
    const user = setupUser()
    const server = serverWith(RUNS, () => refused('Trka još nije održana, pa rezultat ne može da se odobri.', 409))

    try {
      openTheQueue()

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.amend }))
      await user.click(panel().getByRole('button', { name: sr.review.amendSave }))

      await untilItHasAnswered()

      expect(screen.getAllByRole('alert')).toHaveLength(1)
      expect((await rowOf(RUNNER)).getByRole('alert')).toHaveTextContent('Trka još nije održana')
      expect(screen.queryByRole('group', { name: sr.review.amendTitle })).toBeNull()
      expect(await rowOf(RUNNER)).toBeDefined()
    } finally {
      server.stop()
    }
  })
})

/**
 * A DECISION THAT IS OUT WITH THE ROUTE, ASKED OF THE TWO BOXES THAT CAN SEND ONE (owner, 02.10.2026,
 * choosing between three outcomes he was priced; PDL, „Odluke iz ciscenja nalaza", first item: „Ne",
 * „Odustani" and Escape are onemoguceni while the request travels, with the state said in words, and the
 * question is closed by whoever asked it when the answer arrives. It holds for ALL the screens with a
 * confirmation, and „vracanje sa razlogom" is named among them in the second item, „Odbijanje zatvara
 * pitanje kao i uspeh": „na svaki odgovor servera pitanje se zatvara, a razlog odbijanja stoji uz dugme").
 *
 * <p><b>What the two boxes did until the review of 09.10.2026, measured.</b> „Odustani" put either box
 * away over a request that went on, so a refusal that arrived afterwards was read against nothing and
 * the typed reason had gone with the box; and neither said in words that a request was out. The queue of
 * cards (`verificationDecision.test.tsx`, „a refusal that is out with the route") and the box they share
 * (`SendBack.test.tsx`) have had both rules since 02.10.2026. This queue sent nothing to the server until
 * R1, so the rules had nothing to hold for here, and the rewrite onto the route carried neither.
 *
 * <p><b>Escape.</b> Neither box handles Escape, so there is no key of theirs to refuse
 * (`components/Prompt.tsx`, which the sheet of a deletion is, says the same of itself). The case that presses it while a
 * request is out holds that a handler added to either box one day has to ask the same question.
 *
 * <p><b>The decision is HELD</b>, a promise that has not come back (`test/serverAnswers.ts` says why it
 * is the only way to measure a screen while it waits), so every case can press and inspect the box before
 * the route says anything. Every box is opened on the SECOND run of the queue, so the run a decision is
 * out for is not the first one the queue draws.
 */
type Box = {
  /** What a failure calls it. */
  name: string
  /** The box as a reader meets it, and nothing where none is open. */
  group: () => HTMLElement | null
  /** The button that sends what the box holds. */
  send: () => HTMLElement
  /** The button that puts the box away. */
  cancel: () => HTMLElement
  /** The box opened over the run of this member, with something typed in it that closing it would lose. */
  openOver: (user: Pressing, member: string) => Promise<void>
  /** Where that is typed. */
  typed: () => HTMLElement
  /** What it says. */
  said: string
  /** What the route is sent for the second run of the queue. */
  body: unknown
  /** What the session records once the route has taken the decision about the second run. */
  recorded: RegExp
}

const BOXES: Box[] = [
  {
    name: 'the reason for a refusal',
    group: () => screen.queryByRole('group', { name: sr.review.sendBack }),
    send: () => screen.getByRole('button', { name: sr.review.confirmSendBack }),
    cancel: () => screen.getByRole('button', { name: sr.review.cancel }),
    openOver: async (user, member) => {
      await user.click((await rowOf(member)).getByRole('button', { name: sr.review.sendBack }))
      await user.type(screen.getByLabelText(sr.review.reason), 'Vreme se ne poklapa.')
    },
    typed: () => screen.getByLabelText(sr.review.reason),
    said: 'Vreme se ne poklapa.',
    body: { approved: false, reason: 'Vreme se ne poklapa.' },
    recorded: /^702 \| rejected \| Vreme se ne poklapa\./,
  },
  {
    name: 'the figures of the moderator',
    group: () => screen.queryByRole('group', { name: sr.review.amendTitle }),
    send: () => screen.getByRole('button', { name: sr.review.amendSave }),
    cancel: () => screen.getByRole('button', { name: sr.review.amendCancel }),
    openOver: async (user, member) => {
      await user.click((await rowOf(member)).getByRole('button', { name: sr.review.amend }))
      await user.clear(screen.getByLabelText(sr.newResult.distanceKm))
      await user.type(screen.getByLabelText(sr.newResult.distanceKm), '53,1')
    },
    typed: () => screen.getByLabelText(sr.newResult.distanceKm),
    said: '53,1',
    body: { approved: true, reason: '', amended: { distanceKm: 53.1, ascentM: 640, descentM: 610 } },
    recorded: /^702 \| approved/,
  },
]

/** The member of the second run of the queue, which is the one every box here is opened over. */
const SECOND = '000020'

describe('a decision that is out with the route', () => {
  describe.each(BOXES)('over $name', (box) => {
    it('puts the box away on „Odustani" while nothing is out, and sends nothing', async () => {
      const user = setupUser()
      const server = serverWith(RUNS)

      try {
        openTheQueue()

        await box.openOver(user, SECOND)

        /* Told off by nothing, so what follows is the box's own state and not a leftover. */
        expect(box.cancel()).not.toHaveAttribute('aria-disabled', 'true')
        expect(sending()).toHaveLength(0)

        await user.click(box.cancel())
        await untilItHasAnswered()

        expect(box.group()).toBeNull()
        expect(decisionsIn(server.asked)).toHaveLength(0)
      } finally {
        server.stop()
      }
    }, SLOW)

    it('tells „Odustani" off while the decision is out, and keeps the box with what was typed in it', async () => {
      const user = setupUser()
      const decision = heldDecision()
      const server = serverWith(RUNS, decision.decided)

      try {
        openTheQueue()

        await box.openOver(user, SECOND)
        await user.click(box.send())

        const keep = box.cancel()

        /* TOLD OFF AND NOT SWITCHED OFF: the control that was pressed has the focus, and a native
           `disabled` would drop it to the top of the document (`SendBack.tsx` says the same). */
        expect(keep).toHaveAttribute('aria-disabled', 'true')
        expect(keep).not.toBeDisabled()

        await user.click(keep)

        /* THE BOX IS STILL THERE, with what was typed in it: put away, it took the moderator's words
           with it, and a refusal that arrived afterwards was drawn above buttons with nothing to be
           read against. */
        expect(box.group()).not.toBeNull()
        expect(box.typed()).toHaveValue(box.said)

        decision.release()

        /* AND THE ANSWER CLOSES THE BOX, which „Odustani" could not: nobody pressed anything to close
           it (the owner's „list se zatvara sam kad stigne odgovor"). Waited for the answer, which
           comes whatever the box does, and then read for the box, so a box that stays fails on being
           there and not on the clock. */
        await untilItHasAnswered()

        expect(box.group()).toBeNull()
        expect(decisionsIn(server.asked).map((one) => one.path)).toEqual(['/api/verification/702/decision'])
        expect(bodyOf(decisionsIn(server.asked)[0])).toEqual(box.body)
        expect(decidedIn().getByText(box.recorded)).toBeInTheDocument()
        expect(screen.queryByText(SECOND)).toBeNull()
      } finally {
        server.stop()
      }
    }, SLOW)

    it('says that it is sending, only while it is', async () => {
      const user = setupUser()
      const decision = heldDecision()
      const server = serverWith(RUNS, decision.decided)

      try {
        openTheQueue()

        await box.openOver(user, SECOND)

        expect(sending()).toHaveLength(0)

        await user.click(box.send())

        expect(sending()).toHaveLength(1)
        /* IN THE BOX AND NOT BESIDE IT, so it is said where the buttons that cannot act are. */
        expect(within(must(box.group(), 'the box')).getByRole('status')).toHaveTextContent(sr.results.sending)

        decision.release()
        await untilItHasAnswered()

        expect(sending()).toHaveLength(0)
      } finally {
        server.stop()
      }
    }, SLOW)

    it('is not put away by Escape while the decision is out', async () => {
      const user = setupUser()
      const decision = heldDecision()
      const server = serverWith(RUNS, decision.decided)

      try {
        openTheQueue()

        await box.openOver(user, SECOND)
        await user.click(box.send())

        /* PRESSED WHERE THE MODERATOR'S HANDS ARE: the button he just pressed has the focus, and it is
           inside the box. A press made with the focus on the page behind it would pass whatever a
           handler on the box did. */
        expect(box.send()).toHaveFocus()

        await user.keyboard('{Escape}')

        expect(box.group()).not.toBeNull()
        expect(box.typed()).toHaveValue(box.said)

        decision.release()
        await untilItHasAnswered()

        expect(decisionsIn(server.asked)).toHaveLength(1)
      } finally {
        server.stop()
      }
    }, SLOW)

    it('closes by itself when the route refuses, and leaves the sentence on the run’s row', async () => {
      /* THE OWNER'S RULE OF 02.10.2026 (PDL, „Odbijanje zatvara pitanje kao i uspeh"): „na svaki odgovor
         servera pitanje se zatvara, a razlog odbijanja stoji uz dugme". Nobody pressed „Odustani", so a
         box that is gone is one the ANSWER closed; the sentence is the one the route named, drawn on
         the row it is about where this screen has always drawn it. */
      const user = setupUser()
      const decision = heldDecision(() => refused('O stavci je već odlučeno.', 409))
      const server = serverWith(RUNS, decision.decided)

      try {
        openTheQueue()

        await box.openOver(user, SECOND)
        await user.click(box.send())

        decision.release()
        await untilItHasAnswered()

        expect(box.group()).toBeNull()
        expect(sending()).toHaveLength(0)
        expect(screen.getAllByRole('alert')).toHaveLength(1)
        expect((await rowOf(SECOND)).getByRole('alert')).toHaveTextContent('O stavci je već odlučeno.')
        /* And nothing was recorded, which is what a refusal is: the run is still waiting. */
        expect(decidedIn().queryAllByRole('listitem')).toHaveLength(0)
      } finally {
        server.stop()
      }
    }, SLOW)

    it('can be opened again after a refusal, with nothing of the first attempt left on it', async () => {
      /* WHAT THE FIRST ATTEMPT RAISED IS LET GO OF: a flag left standing after the answer would tell
         the second box off and make it say it is sending before anything was pressed, beside a button
         that looks live. */
      const user = setupUser()
      const decision = heldDecision(() => refused('O stavci je već odlučeno.', 409))
      const server = serverWith(RUNS, decision.decided)

      try {
        openTheQueue()

        await box.openOver(user, SECOND)
        await user.click(box.send())

        decision.release()
        await untilItHasAnswered()

        expect(box.group()).toBeNull()

        await box.openOver(user, SECOND)

        expect(box.cancel()).not.toHaveAttribute('aria-disabled', 'true')
        expect(sending()).toHaveLength(0)

        /* AND IT SENDS WHAT IT IS PRESSED FOR, which the attributes cannot say: the second asking
           reaches the route, and the answer to it closes the box again. */
        await user.click(box.send())
        await untilItHasAnswered()

        expect(decisionsIn(server.asked)).toHaveLength(2)
        expect(box.group()).toBeNull()
      } finally {
        server.stop()
      }
    }, SLOW)

    it('does not tell the box off for a decision about another run, and puts it away', async () => {
      /* A SOURCE REPLACEMENT, ASKED AS A CASE: „a request is out for THIS run" against „a request is
         out". `deciding` is true for any decision on the tab, and a box opened over another run while
         one is held has nothing of its own out - its buttons that cannot act are the ones that would
         SEND (`aria-disabled={deciding}`, one decision at a time over the whole tab), and it must not
         say a request is out that is not its own (the same fault the review of 02.10.2026 measured on
         the queue of cards, `verificationDecision.test.tsx`). */
      const user = setupUser()
      const decision = heldDecision()
      const server = serverWith(RUNS, (id) => (id === '701' ? decision.decided() : taken()))

      try {
        openTheQueue()

        await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.approve }))
        await waitFor(() => {
          expect(decisionsIn(server.asked)).toHaveLength(1)
        })

        await box.openOver(user, SECOND)

        expect(box.cancel()).not.toHaveAttribute('aria-disabled', 'true')
        expect(sending()).toHaveLength(0)

        await user.click(box.cancel())

        expect(box.group()).toBeNull()

        decision.release()
        await untilItHasAnswered()

        expect(decisionsIn(server.asked).map((one) => one.path)).toEqual(['/api/verification/701/decision'])
      } finally {
        server.stop()
      }
    }, SLOW)
  })
})

describe('the one decision for the whole queue', () => {
  it('approves every run on a race the calendar holds, one request each, and steps over the rest', async () => {
    const user = setupUser()
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      await rowOf(RUNNER)
      await user.click(screen.getByRole('button', { name: 'Odobri sve' }))

      /* The number the sweep will really decide, which is three and not five. */
      expect(ask).toHaveBeenCalledWith('Odobriti 3 stavke? Ovo se ne može opozvati.')

      expect(await sweptSays('Rešene su 3 stavke.')).toHaveFocus()
      expect(decisionsIn(server.asked).map((one) => one.path)).toEqual([
        '/api/verification/701/decision',
        '/api/verification/702/decision',
        '/api/verification/703/decision',
      ])
      for (const one of decisionsIn(server.asked)) {
        expect(bodyOf(one)).toEqual({ approved: true, reason: '' })
      }
      /* And what it stepped over, said where it says what it did. The row naming no run is not a
         run on a race the calendar does not hold, so it is not counted among them. */
      expect(
        screen.getByText('Ostala je 1 prijava sa trka kojih nema u kalendaru. Takva prijava se odobrava pojedinačno, uz trku koja se za nju upiše ili izabere.'),
      ).toBeVisible()
      expect(screen.getByText('000040')).toBeVisible()
      expect(screen.getByText('000050')).toBeVisible()
    } finally {
      server.stop()
    }
  })

  it('walks on past a run the route will not take, and says the route’s sentence on that run’s row', async () => {
    /* A refusal halfway through the walk, with a run settled before it and one after it, so a walk
       that stopped at the refusal and one that stepped over it do not end the same. */
    const user = setupUser()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const server = serverWith(RUNS, (id) => (id === '702' ? refused('O stavci je već odlučeno.', 409) : taken()))

    try {
      openTheQueue()

      await rowOf(RUNNER)
      await user.click(screen.getByRole('button', { name: 'Odobri sve' }))

      expect(await sweptSays('Rešene su 2 stavke.')).toBeVisible()
      expect(decisionsIn(server.asked).map((one) => one.path)).toEqual([
        '/api/verification/701/decision',
        '/api/verification/702/decision',
        '/api/verification/703/decision',
      ])
      expect((await rowOf('000020')).getByRole('alert')).toHaveTextContent('O stavci je već odlučeno.')
      expect(screen.queryByText(RUNNER)).toBeNull()
      expect(screen.queryByText('000030')).toBeNull()
      expect(decidedIn().getAllByRole('listitem').map((one) => one.textContent?.split(' | ')[0])).toEqual([
        '701',
        '703',
      ])
    } finally {
      server.stop()
    }
  })

  it('settles nothing where the route takes none, and says the first sentence on the row it is about', async () => {
    /* The same sentence on every run, so which row carries it is the whole question: the first
       refusal and not the last, and one sentence and not three, the shape the queue of cards
       has (`PendingQueue.tsx`, „The first of them, on the card it is about"). */
    const user = setupUser()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const server = serverWith(RUNS, () => refused('O stavci je već odlučeno.', 409))

    try {
      openTheQueue()

      await rowOf(RUNNER)
      await user.click(screen.getByRole('button', { name: 'Odobri sve' }))

      expect(await sweptSays('Rešeno je 0 stavki.')).toBeVisible()
      expect(decisionsIn(server.asked)).toHaveLength(3)
      expect(screen.getAllByRole('alert')).toHaveLength(1)
      expect((await rowOf(RUNNER)).getByRole('alert')).toHaveTextContent('O stavci je već odlučeno.')
      expect(decidedIn().queryAllByRole('listitem')).toHaveLength(0)
    } finally {
      server.stop()
    }
  })

  it('sends one walk for two presses with nothing awaited between them', async () => {
    /* TWO RAW CLICKS IN ONE `act`, the precedent `verificationDecision.test.tsx` gives for the
       queue of cards: `user.click` and `fireEvent.click` each let React render after their own
       click, so the flag the button reads would already have caught up and the guard inside the
       walk would never be asked. That nothing committed between these two is what the second
       question proves: the second press got past the flag and was stopped by the ref. */
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      await rowOf(RUNNER)

      const sweep = screen.getByRole('button', { name: 'Odobri sve' })

      act(() => {
        sweep.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
        sweep.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      })

      expect(await sweptSays('Rešene su 3 stavke.')).toBeVisible()
      expect(ask).toHaveBeenCalledTimes(2)
      expect(decisionsIn(server.asked).map((one) => one.path)).toEqual([
        '/api/verification/701/decision',
        '/api/verification/702/decision',
        '/api/verification/703/decision',
      ])
    } finally {
      server.stop()
    }
  })

  it('counts what is left in the plural the number really takes', async () => {
    const user = setupUser()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const server = serverWith([OF_A_LENGTH, NOT_IN_THE_CALENDAR, { ...NOT_IN_THE_CALENDAR, id: 706, memberNumber: '000060' }])

    try {
      openTheQueue()

      await rowOf(RUNNER)
      await user.click(screen.getByRole('button', { name: 'Odobri sve' }))

      await sweptSays('Rešena je 1 stavka.')

      expect(
        screen.getByText('Ostale su 2 prijave sa trka kojih nema u kalendaru. Takve prijave se odobravaju pojedinačno, uz trku koja se za svaku upiše ili izabere.'),
      ).toBeVisible()
    } finally {
      server.stop()
    }
  })

  it('says nothing about what is left before anybody has swept, or where it left nothing', async () => {
    const user = setupUser()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const server = serverWith([OF_A_LENGTH, TO_A_LIMIT])

    try {
      openTheQueue()

      await rowOf(RUNNER)
      expect(screen.queryByText(/kojih nema u kalendaru/)).toBeNull()

      await user.click(screen.getByRole('button', { name: 'Odobri sve' }))

      expect(await sweptSays('Rešene su 2 stavke.')).toBeVisible()
      expect(screen.queryByText(/kojih nema u kalendaru/)).toBeNull()
    } finally {
      server.stop()
    }
  })

  it('settles nothing when the question is answered no', async () => {
    const user = setupUser()
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      await rowOf(RUNNER)
      await user.click(screen.getByRole('button', { name: 'Odobri sve' }))
      await untilItHasAnswered()

      expect(decisionsIn(server.asked)).toHaveLength(0)
      expect(screen.queryByText(/Rešen/)).toBeNull()
    } finally {
      server.stop()
    }
  })

  it('is not offered where nothing waiting is on a race the calendar holds', async () => {
    const server = serverWith([NOT_IN_THE_CALENDAR, NAMING_NO_RUN])

    try {
      openTheQueue()

      await rowOf('000040')
      expect(screen.queryByRole('button', { name: 'Odobri sve' })).toBeNull()
    } finally {
      server.stop()
    }
  })

  it('leaves a box standing over a row it stepped over', async () => {
    const user = setupUser()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      await user.click((await rowOf('000040')).getByRole('button', { name: sr.review.sendBack }))
      await user.type(screen.getByLabelText(sr.review.reason), 'Napisano pre odobravanja')
      await user.click(screen.getByRole('button', { name: 'Odobri sve' }))
      await sweptSays('Rešene su 3 stavke.')

      expect(screen.getByLabelText(sr.review.reason)).toHaveValue('Napisano pre odobravanja')
    } finally {
      server.stop()
    }
  })

  it('takes away a box standing over a row it settled', async () => {
    const user = setupUser()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const server = serverWith(RUNS)

    try {
      openTheQueue()

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.amend }))
      await user.click(screen.getByRole('button', { name: 'Odobri sve' }))
      await sweptSays('Rešene su 3 stavke.')

      expect(screen.queryByRole('group', { name: sr.review.amendTitle })).toBeNull()
    } finally {
      server.stop()
    }
  })
})

describe('what a decision leaves for the screens that read after it', () => {
  /** How many times this address was read. */
  const reads = (asked: Asked[], path: string): number =>
    asked.filter((one) => one.path === path && (one.init?.method ?? 'GET') === 'GET').length

  it('makes them read the server again after what the route took, from either door, and after nothing else', async () => {
    /* A reader asks the server only as it mounts (`data/useResource.ts`), so each step leaves the
       queue for the front page, which reads the standings, and comes back, which reads the queue: a
       cache that was dropped is read again on the way, and one that was kept is not. Each count is
       read once its screen has drawn with what it read, so an absence is never read off a screen
       that had not asked yet.
     *
       Both caches, both doors, all three answers. A decision the route took changes the queue, and an
       approval is the one decision that changes the standings as well. What the route refused changed
       nothing on the server, so the standings are not read again for it - but since R3b the queue
       IS, at once and without leaving the screen: a refusal in the route's words says the list on
       the screen is not the queue any more („O stavci je već odlučeno." is another moderator's
       decision), which is the finding of the review of T5 (PENDING, „Odbijanje koje dokazuje da je
       ekran zastareo ostavlja zastareo crtež"). Until R3b this case held the opposite, on the reason
       `PendingQueue.tsx` gives for a screen that throws away an answer it still trusts. */
    const user = setupUser()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    let takes = false
    const server = serverWith(RUNS, () => (takes ? taken() : refused('O stavci je već odlučeno.', 409)))
    const queueReads = (): number => reads(server.asked, '/api/verification')

    try {
      const { router } = openTheQueue()

      const awayAndBack = async (): Promise<{ queue: number; standings: number }> => {
        await router.navigate('/sr')
        await screen.findByRole('heading', { level: 2, name: 'Reč predsednika' })
        await router.navigate(PATH)
        await screen.findByRole('table', { name: sr.review.waiting })

        return { queue: queueReads(), standings: reads(server.asked, '/api/results') }
      }

      await rowOf(RUNNER)
      expect(queueReads()).toBe(1)

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.approve }))
      await untilItHasAnswered()

      expect(screen.getAllByRole('alert')).toHaveLength(1)
      /* Read again while the screen stood, and only once. */
      expect(queueReads()).toBe(2)

      expect(await awayAndBack(), 'an approval the route refused').toEqual({ queue: 2, standings: 1 })

      await user.click(screen.getByRole('button', { name: 'Odobri sve' }))
      await sweptSays('Rešeno je 0 stavki.')
      /* Three refusals in one walk, and the list is read again once for the walk. */
      expect(queueReads()).toBe(3)

      expect(await awayAndBack(), 'a sweep the route took nothing from').toEqual({ queue: 3, standings: 1 })

      takes = true
      await user.click((await rowOf('000020')).getByRole('button', { name: sr.review.sendBack }))
      await user.type(screen.getByLabelText(sr.review.reason), 'Vreme se ne poklapa.')
      await user.click(screen.getByRole('button', { name: sr.review.confirmSendBack }))
      await untilItHasAnswered()

      expect(screen.queryByText('000020')).toBeNull()

      expect(await awayAndBack(), 'a refusal the route took').toEqual({ queue: 4, standings: 1 })

      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.approve }))
      await untilItHasAnswered()

      expect(screen.queryByText(RUNNER)).toBeNull()
      expect(await awayAndBack(), 'an approval the route took').toEqual({ queue: 5, standings: 2 })

      await user.click(screen.getByRole('button', { name: 'Odobri sve' }))
      await sweptSays('Rešena je 1 stavka.')

      expect(await awayAndBack(), 'a sweep the route took something from').toEqual({ queue: 6, standings: 3 })
    } finally {
      server.stop()
    }
  }, SLOW)
})

describe('what a decision leaves for the profile that counts a waiting run', () => {
  /* `attendance` says in `resultEntered` whether a result of a member's is in on a race he is going to,
     and a run that waits is in (`AttendanceApi`; PDL P6, 07.12.2026). Every decision moves it: an
     approval counts the run, a refusal stops a run that waited from being in, and a refusal that says
     the list is stale says another hand decided one. Nothing mounted here reads it, so it is read off
     the cache, which is held before each step and must be gone after it. */
  async function heldBefore(): Promise<void> {
    clearResourceCache('attendance')
    await loadResource('attendance')

    expect(arrivedResource('attendance'), 'the case holds nothing, so it measures nothing').toBeDefined()
  }

  it('drops it after each of the three decisions the route took, and after the one it said was already made', async () => {
    const user = setupUser()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    let takes = false
    const server = serverWith(RUNS, () => (takes ? taken() : refused('O stavci je već odlučeno.', 409)))

    try {
      openTheQueue()
      await rowOf(RUNNER)

      await heldBefore()
      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.approve }))
      await untilItHasAnswered()
      expect(arrivedResource('attendance'), 'a refusal that says the list is stale').toBeUndefined()

      takes = true
      await heldBefore()
      await user.click((await rowOf('000020')).getByRole('button', { name: sr.review.sendBack }))
      await user.type(screen.getByLabelText(sr.review.reason), 'Vreme se ne poklapa.')
      await user.click(screen.getByRole('button', { name: sr.review.confirmSendBack }))
      await untilItHasAnswered()
      expect(screen.queryByText('000020')).toBeNull()
      expect(arrivedResource('attendance'), 'a refusal the route took').toBeUndefined()

      await heldBefore()
      await user.click((await rowOf(RUNNER)).getByRole('button', { name: sr.review.approve }))
      await untilItHasAnswered()
      expect(screen.queryByText(RUNNER)).toBeNull()
      expect(arrivedResource('attendance'), 'an approval the route took').toBeUndefined()

      await heldBefore()
      await user.click(screen.getByRole('button', { name: 'Odobri sve' }))
      await sweptSays('Rešena je 1 stavka.')
      expect(arrivedResource('attendance'), 'a sweep the route took something from').toBeUndefined()
    } finally {
      server.stop()
    }
  }, SLOW)
})
