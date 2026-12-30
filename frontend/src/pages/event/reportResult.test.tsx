import { render, screen, within } from '@testing-library/react'
import { useEffect, useRef, type ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { ClockProvider } from '../../clock/ClockProvider'
import { I18nProvider } from '../../i18n/I18nProvider'
import { SessionProvider } from '../../session/SessionProvider'
import type { SessionValue } from '../../session/context'
import { useSession } from '../../session/useSession'
import { beforeAnyRunIsIn } from '../../test/itsOwnDay'
import { findTheLanes } from '../../test/lanes'
import { theCookieNames } from '../../test/setup'

import { loadResource } from '../../data/client'
import { btlPoints } from '../../data/scoring'
import type { BtlEvent, Race } from '../../data/types'
import { first, must } from '../../test/at'
import { SLOW } from '../../test/slow'
import { formatDistance, formatNumber, formatShortDate, formatYear } from '../../i18n/format'
import { raceLabel, raceMeasure } from '../../data/raceLabel'

/** The event answering at that address, which is what a human wrote and what these
 *  cases are named by. Its identity is a number the file hands out and no case here
 *  has any business knowing which one (`data/types.ts`, `BtlEvent.id`). */
async function eventAt(slug: string): Promise<BtlEvent> {
  const events = await loadResource<BtlEvent[]>('events')

  return must(
    events.find((one) => one.slug === slug),
    `the event at ${slug}`,
  )
}
import { renderAt } from '../../test/render'
import { refused, serverThat } from '../../test/serverAnswers'
import { setupUser } from '../../test/user'
import { ReportResult } from './ReportResult'
import sr from '../../i18n/sr.json'
import { proofBox } from '../../test/proof'

/** Somebody signed in, since the form is only for members. */
const ME = '000007'

/** A wait of half a case's clock (`SLOW`), so a screen that never says what a case waits for fails on that
 *  assertion and not by running the case out of time, which names nothing. */
const SOON = { timeout: SLOW / 2 }

/**
 * EVERYTHING THIS SCREEN SENT TO `POST /api/results`, read off the requests themselves.
 *
 * <p>Since R2 of the results flows nothing about a run sent is written into the browser: the
 * screen used to keep a copy for „Moji rezultati", and that list reads the server now. So the
 * request is the one place what was sent can be read. Everything is passed on to the floor
 * (`test/setup.ts`), which answers `POST /api/results` with 201 as the route does.
 */
function recording(): { sent: () => Record<string, unknown>[]; stop: () => void } {
  const server = serverThat(() => null)

  return {
    sent: () =>
      server.asked
        .filter((one) => one.path === '/api/results' && one.init?.method === 'POST')
        .map((one) => {
          const body: unknown = JSON.parse(String(one.init?.body ?? '{}'))

          return typeof body === 'object' && body !== null ? { ...body } : {}
        }),
    stop: server.stop,
  }
}

/* A result reported from the race it was run at (owner, 03.08.2026, and
 * 23.08.2026 for the race).
 *
 * The portal already had a form for this and it began by asking which event,
 * then the date, then the distance, the climb and the descent, all of which the
 * portal knows: they are on the race.
 *
 * Which race was the last thing it still asked, in a field at the top, and that
 * went too: the way in is a button in the row of the race on the event, so the
 * address carries the race and the form opens knowing (owner: „ne treba onda ni
 * dropdown na vrhu za izbor trke nego to zavisi od reda iz kog je kliknuto").
 */

const EVENT = 'maraton-maratona-2015'

/** The event and its races, off the disc, so a fixture that changes changes what
 *  these tests say rather than what they assume. */
async function racesOf(slug: string) {
  const events = await loadResource<BtlEvent[]>('events')
  const races = await loadResource<Race[]>('races')
  const event = must(
    events.find((one) => one.slug === slug),
    `the event ${slug}`,
  )

  return { event, races: races.filter((one) => one.eventId === event.id) }
}

/** The address the button in a race's row writes (EventDetail.tsx). */
function reportAddress(slug: string, race: Race): string {
  return `/sr/kalendar/${slug}/prijava?trka=${race.id}`
}

describe('the way to report a result', () => {
  it('asks whoever is not signed in to sign in', async () => {
    const { races } = await racesOf(EVENT)

    renderAt(reportAddress(EVENT, first(races)))

    expect(await screen.findByRole('heading', { name: /prijav/i })).toBeVisible()
    expect(screen.queryByLabelText(/Sati/)).toBeNull()
  })

  it('opens on the race the address names and asks for nothing the portal knows', async () => {
    const { races } = await racesOf(EVENT)

    renderAt(reportAddress(EVENT, first(races)), 'competitor', ME)

    for (const asked of [/Sati/, /Minuti/, /Sekunde/]) {
      expect(await screen.findByLabelText(asked)).toBeVisible()
    }
    for (const proof of ['Link', 'Slika', 'Komentar']) {
      expect(screen.getByRole('button', { name: proof })).toHaveAttribute('aria-expanded', 'false')
    }

    /* And none of the five the race already carries, nor the sixth it used to
       ask for itself. */
    for (const known of [/^Naziv trke/, /Datum/, /Dužina/, /Uspon/, /Spust/, /^Trka/]) {
      expect(screen.queryByLabelText(known)).toBeNull()
    }
  })

  it('refuses a race that belongs to another event', async () => {
    /* The address is written by the row that leads here, so an address naming a
       race this event has not run was typed by hand. Nothing is guessed: a form
       that quietly fell back to some race of this event would file somebody's
       time against a distance they never ran, and the points are worked out from
       that distance. */
    const other = await racesOf('fruskogorski-maraton-2010')

    renderAt(reportAddress(EVENT, first(other.races)), 'competitor', ME)

    expect(await screen.findByText(/Rezultat se unosi sa reda trke/)).toBeVisible()
    expect(screen.queryByLabelText(/Sati/)).toBeNull()
  })

  it('refuses an address that names no race at all', async () => {
    renderAt(`/sr/kalendar/${EVENT}/prijava`, 'competitor', ME)

    expect(await screen.findByText(/Rezultat se unosi sa reda trke/)).toBeVisible()
    expect(screen.queryByLabelText(/Sati/)).toBeNull()
  })
})

describe('an address that names no event', () => {
  it('says so rather than drawing a form against nothing', async () => {
    renderAt('/sr/kalendar/nepostoji/prijava?trka=bilo-sta', 'competitor', ME)

    expect(await screen.findByRole('heading', { name: 'Ovog događaja nema.' })).toBeVisible()
  })
})

/**
 * Puts the session into a state before the screen under it is looked at.
 *
 * In an effect and not in the body. Calling it while rendering sets state on the
 * provider above during a child's render, which React reports as an error and
 * which happens to work; the screen under it waits for its data anyway, so an
 * effect is early enough.
 */
function Given({ act, children }: { act: (session: SessionValue) => void; children: ReactNode }) {
  const session = useSession()
  const done = useRef(false)

  useEffect(() => {
    if (!done.current) {
      done.current = true
      act(session)
    }
  }, [act, session])

  return <>{children}</>
}

describe('an event with no races on it', () => {
  it('says there is nothing to report rather than saying the race is unknown', async () => {
    /* Two different silences, and the screen tells them apart: an event that has
       no race to report on says so, and an event that has one says where the way
       in is. Said differently because they are answered differently, one by an
       organiser entering a distance and one by the reader pressing the button in
       the row.
     *
       It is a real state and not a defensive one: an event exists before its
       races do. During the fortnight before registration opens the owner enters
       a weekend, opens it to check, and adds the distances after. Every event in
       the generated data already has a race, so the state is reached here by
       taking the one race away, which is the same thing from the other end and
       is what an organiser dropping a distance does. */
    /* Read as the day after that race, because a form on an event nobody has run
       yet says so before it gets as far as the distances (NotRunYet). */
    /* And the server knows who the cookie names, since the form is drawn only where `/api/me` names a
       season open for his report (PDL P9, 24.11.2026). */
    theCookieNames({ role: 'competitor', memberNumber: '000007' })
    render(
      <ClockProvider simulatedDay="2027-12-28">
        <I18nProvider locale="sr">
          <MemoryRouter initialEntries={['/sr/kalendar/resolution-run-2027/prijava']}>
            <SessionProvider initialMemberNumber="000007">
              <Given act={(session) => session.remove('races', '1035')}>
                <Routes>
                  <Route path="/sr/kalendar/:slug/prijava" element={<ReportResult />} />
                </Routes>
              </Given>
            </SessionProvider>
          </MemoryRouter>
        </I18nProvider>
      </ClockProvider>,
    )

    expect(await screen.findByText(/nema nijednu trku/)).toBeVisible()
    expect(screen.queryByLabelText(/Sati/)).toBeNull()
  })
})

describe('a result reported this way', () => {
  /** The three boxes of the time, and the address of the official results. */
  async function fillIn(user: ReturnType<typeof setupUser>, said = 'https://primer.rs/rezultati') {
    await user.type(await screen.findByLabelText(/Sati/), '3')
    await user.type(screen.getByLabelText(/Minuti/), '41')
    await user.type(screen.getByLabelText(/Sekunde/), '12')
    await user.type(await proofBox(user, 'Link'), said)
  }

  /** What `fillIn` types, in seconds. */
  const TYPED_SECONDS = 3 * 3600 + 41 * 60 + 12

  it('sends the race’s own figures and the time typed, and nothing the server works out', async () => {
    /* Not the event the rest of this file uses: its races carry no climb and no
       fall, so a screen that read one of them for the other, or read neither and
       wrote nought, would have been measured as right. 195 of the file's 1612 races
       have a climb and a fall that differ and neither is nought; this event holds
       exactly one of them. */
    const uphill = '100-milja-istre-2015'
    const { races } = await racesOf(uphill)
    const mine = must(
      races.find((one) => one.ascentM !== one.descentM && one.ascentM > 0 && one.descentM > 0),
      'a race whose climb and fall differ',
    )
    const user = setupUser()
    const route = recording()

    try {
      renderAt(reportAddress(uphill, mine), 'competitor', ME)

      await fillIn(user)
      await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))

      expect(await screen.findByRole('heading', { name: 'Rezultat je poslat' })).toBeVisible()
      /* A race of a length answers for how far it is, so what goes is the race's own
         figures and the time the member typed. A round on 30.08.2026 measured what the
         other reading costs: with the length taken off the member's own boxes instead,
         which a race of a length does not draw, the run was worth nought, on 1612 races out
         of 1612, and the whole package stayed green.

         **The number itself is not shown and not sent.** The owner took it off the screen on
         28.09.2026 („Ne vidim razlog da se ispisuju bilo kome prilikom unosa parametara
         prijave rezultata"), and the server works it out from what is sent („THE POINTS ARE
         COMPUTED HERE AND NEVER ACCEPTED FROM A REQUEST", `ResultWriteApi`). The formula is
         still asked here, so that „not shown" is said about a number that exists. */
      const earned = btlPoints(mine.distanceKm, mine.ascentM, mine.descentM, TYPED_SECONDS)

      expect(earned, 'the formula gave nothing, so the case would pass on anything').not.toBeNull()
      expect(screen.queryByText(/BTL poena/)).toBeNull()
      expect(screen.getByText(/Rezultat ulazi u rang liste i na tvoj profil kad bude potvrđen/)).toBeVisible()

      /* And what was sent, which is the half the member never sees, read off the request:
         the race by its id, and the four figures each under its own name, compared as one
         record. „500" found anywhere is as true of the fall as of the climb, so the two could
         be swapped and a search would read the same. */
      expect(route.sent()).toHaveLength(1)
      expect(route.sent()[0]).toMatchObject({
        raceId: mine.id,
        distanceKm: mine.distanceKm,
        ascentM: mine.ascentM,
        descentM: mine.descentM,
        seconds: TYPED_SECONDS,
      })
      expect(Object.keys(route.sent()[0] ?? {})).not.toContain('points')
      expect(Object.keys(route.sent()[0] ?? {})).not.toContain('category')
    } finally {
      route.stop()
    }
  })

  /* THREE CASES STOOD HERE UNTIL R1 OF THE RESULTS FLOWS, and each walked a result from this
     form to the moderator's queue through the browser's session: that the queue drew the
     race's name and not the event's, that its column was headed „Trka", and that the member's
     comment and address reached it. The queue reads the server since R1 and this form's
     session copy never reaches it, so what they measured is measured where each half lives
     now: what this form sends is held in `pages/member/resultToTheServer.test.tsx` (the race
     by its id and nothing else about it), what the server answers is
     `VerificationApiTest`'s (the race's name as it is today), and what the queue draws of an
     answer is `pages/admin/resultsQueue.test.tsx`'s (the heading, the comment, the link). */

  it('sends no address at all where a picture stands in for one', async () => {
    /* The rulebook's article „Dokazi", and the rule the form keeps on both ways in since 23.08.2026: a
       picture makes the link optional and the comment obligatory. What reaches
       the moderator then has no address, and the queue draws the name of the
       race as a name rather than as a link, because a sentence in an `href` is
       an address made of somebody's sentence (admin/ReviewQueue.tsx).

       Held from this side and not from the queue's, because it is the form that
       decides whether an address is sent at all - and read off what it SENT, since
       R1 of the results flows, because the queue reads the server and not this
       form's copy. */
    const { races } = await racesOf(EVENT)
    const user = setupUser()
    const server = serverThat(() => null)

    try {
      renderAt(reportAddress(EVENT, first(races)), 'superadmin', ME)

      await user.type(await screen.findByLabelText(/Sati/), '3')
      await user.type(screen.getByLabelText(/Minuti/), '41')
      await user.type(screen.getByLabelText(/Sekunde/), '12')
      await user.upload(
        await proofBox(user, 'Slika'),
        new File(['proba'], 'sat.jpg', { type: 'image/jpeg' }),
      )
      await user.type(await proofBox(user, 'Komentar'), 'Snimak sa sata, bez zvanicne liste')
      await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))
      await screen.findByRole('heading', { level: 1 })

      const sent = server.asked.filter((one) => one.path === '/api/results' && one.init?.method === 'POST')

      expect(sent).toHaveLength(1)

      /* WITH THE PICTURE BESIDE IT since 28.11.2026 (owner: „Odradi i sliku kao dokaz uz rezultat"): the run is
         the part `run` of a body that carries the file as its part `picture` (`resultWrites.ts`). */
      const parts = sent[0]?.init?.body

      if (!(parts instanceof FormData)) {
        throw new Error('the run went without the picture that stood in for its address')
      }

      const body: { link: unknown; comment: unknown } = JSON.parse(String(parts.get('run')))

      expect(body.link, 'an address was sent where the picture stood in for one').toBe('')
      expect(body.comment).toBe('Snimak sa sata, bez zvanicne liste')
      expect(parts.get('picture')).toBeInstanceOf(File)
    } finally {
      server.stop()
    }
  })

  it('sends words alone as the proof, with no address and no picture', async () => {
    /* Owner, 09.10.2026: „tekst sam je dovoljan dokaz i bez slike", on every road of sending
       (03.10.2026); put into force 28.11.2026. The form of the event is the second of the two forms
       that carry the rule, and its comment is the one box that is also where a member who has no link
       says where the result comes from (`ReportResult`). Held on what was SENT: the address empty and
       the words as typed, which is what the server judges. */
    const { races } = await racesOf(EVENT)
    const user = setupUser()
    const route = recording()

    try {
      renderAt(reportAddress(EVENT, first(races)), 'competitor', ME)

      await user.type(await screen.findByLabelText(/Sati/), '3')
      await user.type(screen.getByLabelText(/Minuti/), '41')
      await user.type(screen.getByLabelText(/Sekunde/), '12')
      expect(await proofBox(user, 'Link'), 'with nothing else the link is asked for').toBeRequired()
      await user.type(await proofBox(user, 'Komentar'), 'Sat je stao, vreme je sa telefona.')
      expect(screen.getByLabelText(/Link ka zvaničnim/), 'words did not let the link go').not.toBeRequired()
      await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))

      expect(await screen.findByRole('heading', { name: 'Rezultat je poslat' }, SOON)).toBeVisible()
      expect(route.sent()).toHaveLength(1)
      expect(route.sent()[0]).toMatchObject({ link: '', comment: 'Sat je stao, vreme je sa telefona.' })
    } finally {
      route.stop()
    }
  }, SLOW)

  it.each([
    ['nothing at all', ''],
    ['blanks', '    '],
  ])('refuses %s in the comment and no link and no picture, and sends nothing', async (_, comment) => {
    const { races } = await racesOf(EVENT)
    const user = setupUser()
    const route = recording()

    try {
      renderAt(reportAddress(EVENT, first(races)), 'competitor', ME)

      await user.type(await screen.findByLabelText(/Sati/), '3')
      await user.type(screen.getByLabelText(/Minuti/), '41')
      await user.type(screen.getByLabelText(/Sekunde/), '12')

      if (comment !== '') {
        await user.type(await proofBox(user, 'Komentar'), comment)
      }

      await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))

      expect(await screen.findByText(sr.form.proof.missing, undefined, SOON)).toBeVisible()
      expect(route.sent()).toEqual([])
    } finally {
      route.stop()
    }
  }, SLOW)

  it('refuses a form that was never filled in', async () => {
    /* One sentence for each of the two things that are missing, and none for a single box (the draft of 30.12.2026). */
    const { races } = await racesOf(EVENT)
    const user = setupUser()

    renderAt(reportAddress(EVENT, first(races)), 'competitor', ME)

    await screen.findByLabelText(/Sati/)
    await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))

    expect([...document.querySelectorAll('.field__error')].map((one) => one.textContent)).toEqual([
      sr.form.runTime.missing,
      sr.form.proof.missing,
    ])
    expect(screen.getByLabelText('Sati')).toHaveFocus()
  })

  it('confirms nothing where the server refused it, and keeps the form as it was', async () => {
    /* Until 28.09.2026 this screen wrote the run into the browser and confirmed on the spot,
       so a member was told his run was in the queue when nothing had left the machine. Since
       R2 of the results flows nothing is written into the browser at all, so what is left to
       hold is the other half: a refusal confirms nothing and leaves every box as it was typed
       (`resultToTheServer.test.tsx` measures the same axis on the wire). */
    const { races } = await racesOf(EVENT)
    const user = setupUser()
    const server = serverThat((path, init) =>
      path.startsWith('/api/results') && init?.method !== undefined
        ? refused('theRaceHasNotBeenRun')
        : null,
    )

    try {
      renderAt(reportAddress(EVENT, first(races)), 'competitor', ME)

      await fillIn(user)
      await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))

      /* The route's own word, so the wait is really over the answer and not over a redraw
         that happened to land first. */
      await screen.findByText('Rezultat ne može da se pošalje pre dana same trke.')

      expect(screen.queryByRole('heading', { name: 'Rezultat je poslat' })).toBeNull()
      expect(screen.getByLabelText(/Minuti/)).toHaveValue('41')
    } finally {
      server.stop()
    }
  })
})

describe('an event that runs over two mornings', () => {
  /* A race carries its own day, and a result can be reported on the day of that
     race or later (owner, 11.08.2026): on the Saturday of a weekend the two
     Saturday races, on the Sunday all three.

     The rule used to be kept by the list of choices, which offered what had been
     run. With the list gone it is kept by the same test the address goes
     through, which is stricter: the Sunday race is refused on the Saturday even
     though its address can be typed.

     Read off the record rather than named here, so the day this fixture changes
     the test says what the screen says. */
  const WEEKEND = 'balkansko-prvenstvo-veterana-2021'

  async function mornings() {
    const { event, races } = await racesOf(WEEKEND)
    const days = [...new Set(races.map((one) => one.date))].sort()

    expect(days.length).toBeGreaterThan(1)

    return {
      event,
      races,
      firstDay: must(days[0], 'its first morning'),
      lastDay: must(days.at(-1), 'its last morning'),
    }
  }

  it('takes a race of the first morning on the first morning', async () => {
    const { races, firstDay } = await mornings()
    const race = must(
      races.find((one) => one.date === firstDay),
      'a race of the first morning',
    )

    renderAt(reportAddress(WEEKEND, race), 'competitor', ME, undefined, firstDay)

    expect(await screen.findByLabelText(/Sati/)).toBeVisible()
  })

  it('refuses a race of the last morning until that morning has come', async () => {
    const { races, firstDay, lastDay } = await mornings()
    const race = must(
      races.find((one) => one.date === lastDay),
      'a race of the last morning',
    )

    renderAt(reportAddress(WEEKEND, race), 'competitor', ME, undefined, firstDay)

    expect(await screen.findByText(/Rezultat se unosi sa reda trke/)).toBeVisible()
    expect(screen.queryByLabelText(/Sati/)).toBeNull()
  })

  it('takes that same race once the last morning has come', async () => {
    const { races, lastDay } = await mornings()
    const race = must(
      races.find((one) => one.date === lastDay),
      'a race of the last morning',
    )

    renderAt(reportAddress(WEEKEND, race), 'competitor', ME, undefined, lastDay)

    expect(await screen.findByLabelText(/Sati/)).toBeVisible()
  })

  it('takes a first-morning race on the day of the event itself', async () => {
    /* The day of an event is the day of its first race (PDL P10), so on that day
       there is something to report. */
    const { event, races } = await mornings()
    const race = must(
      races.find((one) => one.date === event.date),
      'a race of the day the event is dated',
    )

    renderAt(reportAddress(WEEKEND, race), 'competitor', ME, undefined, event.date)

    expect(await screen.findByLabelText(/Sati/)).toBeVisible()
  })
})

describe('a race, which has a name of its own since 23.08.2026', () => {
  /* It had none until 23.08.2026, when the owner gave it one, and a runner was
     shown the event and the measurements instead: „Beogradski maraton, 21,1 km".
     Since then every screen that writes a race writes its name and its length, and
     the two together are what tells it from the one beside it
     (`data/raceLabel.ts`). */
  /** And one run on a morning its event did not begin on, for the same reason: a
   *  race that carries its event's day cannot tell the two apart. Thirty of them
   *  in the file, counted the same day. */
  async function secondMorning() {
    const races = await loadResource<Race[]>('races')
    const events = await loadResource<BtlEvent[]>('events')
    const later = must(
      races
        .map((race) => ({ race, event: events.find((one) => one.id === race.eventId) }))
        .find(({ race, event }) => event !== undefined && event.date !== race.date),
      'a race run on a later morning than its event began',
    )

    return { race: later.race, event: must(later.event, 'the event it belongs to') }
  }

  async function anyRace() {
    const races = await loadResource<Race[]>('races')
    const events = await loadResource<BtlEvent[]>('events')
    const race = first(races)

    return {
      race,
      event: must(
        events.find((one) => one.id === race.eventId),
        'the event it belongs to',
      ),
    }
  }

  it('is listed under the event by its measurements', async () => {
    beforeAnyRunIsIn()
    /* The lane of a race carries the name, the day where there is more than one, and the numbers; this case is about
       the length at its finish.

       The measure carries its unit since 30.08.2026, when the heading stopped
       saying „Dužina": a column that may hold „24 h" cannot leave „km" to the word
       above it. */
    const { race, event } = await anyRace()

    renderAt(`/sr/kalendar/${event.slug}`, 'visitor', null, undefined, event.date)

    expect(
      within(await findTheLanes()).getAllByText(raceMeasure(race, 'sr', 2, 0)).length,
    ).toBeGreaterThan(0)
  })

  it('tells two races apart even where the day cannot, which is where it gave up', async () => {
    /* `formatDistance` writes one decimal, so 8,68 km and 8,74 km are two races and
       one label. BTL dezorijentiring 2018 runs twelve races of one name on one
       morning and holds both of those and 9,06 and 9,07 besides, so neither the
       name, nor the length as it is written, nor the day parts them: that page drew
       twelve links under ten different names, which is two pairs of links that
       sound the same and lead somewhere different (WCAG 2.2 SC 2.4.4).

       Two rounds of review were spent on this before it was closed. The first
       comparison used the stored number, so a pair that merely rounded together was
       counted as different and never offered the day at all; the second compared
       the written length, which offered them the day they already shared and made
       the labels fifteen characters longer without making them differ. What
       closes it is writing the length out exactly, and only there.

       Asked of the function rather than of a screen, because the pair that shows it
       is in one event of 1163 and the rule is about every event. */
    const races = await loadResource<Race[]>('races')
    const held = await eventAt('btl-dezorijentiring-2018')
    const together = races.filter((one) => one.eventId === held.id)

    expect(together.length, 'the file no longer holds the event this is about').toBeGreaterThan(1)

    const said = together.map((one) => raceLabel(one, together, 'sr-Latn'))

    expect(new Set(said).size, `two races read the same: ${said.join(' / ')}`).toBe(said.length)
    /* And the exact length is what does it, written the way the table of races on
       the same page already writes it. */
    /* The whole label and not a piece of it: „8,680 km" contains „8,68", so asking
       for the piece would let a finer number through, and the row of the table
       beside it writes two decimals. Measured by a review on 28.08.2026: with the
       label written to three decimals the suite stayed green.

       The row's own two decimals are guarded where the row is drawn („is listed
       under the event by its measurements"), and the two are written down here as
       one fact with two homes rather than joined into one: the row is a number in a
       column and the label is a sentence, and a helper shared between them would be
       a third home for a coincidence. What holds them together is that both are
       measured, each where it lives. */
    const eight = must(
      together.find((one) => one.distanceKm === 8.68),
      'the race this is about',
    )

    expect(raceLabel(eight, together, 'sr-Latn')).toBe(
      `${eight.name} ${formatYear(eight.date, 'sr-Latn')} (${formatNumber(8.68, 'sr-Latn', 2)} km)`,
    )
  })

  it('asks for no more than it needs, so an ordinary event reads as its lengths', async () => {
    /* Each step only where the one before it left two races reading the same. Three
       different lengths on one morning under one name need neither the day nor the
       second decimal, and a label that carries them anyway is a label nobody can
       scan. Measured over the whole file on 28.08.2026: of 1612 races, 24 labels
       reach the second step and 4 the third, and no two races of one event read the
       same.

       Measured by a review the same day: with the first step deciding on the name
       alone rather than on the whole label, the labels carrying a day went from 24
       to 722 and the whole suite stayed green. So this asks for the label itself,
       not for the absence of one part of it. */
    const races = await loadResource<Race[]>('races')
    const held = await eventAt('baja-sombor-2019')
    const plain = races.filter((one) => one.eventId === held.id)

    expect(plain.length, 'the file no longer holds the event this is about').toBe(3)

    const said = plain.map((one) => raceLabel(one, plain, 'sr-Latn'))

    expect(said).toEqual(
      plain.map((one) => `${one.name} ${formatYear(one.date, 'sr-Latn')} (${formatDistance(one.distanceKm, 'sr-Latn')})`),
    )
  })

  it('reaches for the exact length only where the day has already failed', async () => {
    /* The rule by which the third step is chosen over the second, which is the one
       thing the events in the file cannot measure: a review on 28.08.2026 replaced
       that rule with an unrelated one and **not one of the 1612 labels changed**,
       so the whole suite stayed green over a portal that would draw two links of
       one name.

       So the set is built here rather than found. Three races of one name: two that
       write the same length on one morning, and one on another morning. The day
       parts the third from the other two, so it must keep the day; it does not part
       the first two from each other, so they must go on to the exact length. */
    const one: Race = {
      id: 1,
      eventId: 1,
      name: 'Probna trka',
      renamed: false,
      kind: 'length',
      startTime: '',
      cutoffSeconds: 0,
      endsAt: '',
      startsAt: '',
      limitSeconds: 0,
      date: '2020-01-01',
      distanceKm: 8.68,
      ascentM: 0,
      descentM: 0,
      category: 'short',
      dots: ['short'],
    }
    const two: Race = { ...one, id: 2, distanceKm: 8.74 }
    /* The same written length as the other two, so all three collide at the first
       step and the day is what has to part them. */
    const three: Race = { ...one, id: 3, date: '2020-01-02', distanceKm: 8.7 }
    const among = [one, two, three]

    expect(raceLabel(one, among, 'sr-Latn')).toBe('Probna trka 2020. (8,68 km)')
    expect(raceLabel(two, among, 'sr-Latn')).toBe('Probna trka 2020. (8,74 km)')
    /* And the one the day does part keeps the day, rather than being written out to
       the hundredth along with them. */
    expect(raceLabel(three, among, 'sr-Latn')).toBe(
      `Probna trka ${formatShortDate(three.date, 'sr-Latn')} (${formatDistance(8.7, 'sr-Latn')})`,
    )
  })

  it('puts the day back where the exact length repeats across two mornings', async () => {
    /* The fault a review found on 29.08.2026, and the reason there is a fourth step
       at all. An event that runs the same two courses on two mornings collides at
       every one of the first three: both mornings hold 8,68 km and 8,74 km, so the
       name and the written length are one label for all four, the day is one label
       for each pair, and the exact length is one label for each pair again, because
       it repeats across the mornings. Ended at the third step, four races came out
       under two names.

       Not in `races.json` (0 collisions over 1612 races on 28.08.2026), and the
       administration takes it: a day and a length are typed by hand
       (`pages/admin/raceRows.ts`) and a race's name comes from its event. So the set
       is built here, as the set for the third step is.

       Where it is seen: `pages/EventDetail.tsx` draws one „Unesi rezultat" link per
       race, named by this, and four links two of which sound the same and lead
       somewhere different is WCAG 2.2 SC 2.4.4. */
    const morning: Race = {
      id: 1,
      eventId: 1,
      name: 'Probna trka',
      renamed: false,
      kind: 'length',
      startTime: '',
      cutoffSeconds: 0,
      endsAt: '',
      startsAt: '',
      limitSeconds: 0,
      date: '2020-01-01',
      distanceKm: 8.68,
      ascentM: 0,
      descentM: 0,
      category: 'short',
      dots: ['short'],
    }
    const among: Race[] = [
      morning,
      { ...morning, id: 2, distanceKm: 8.74 },
      { ...morning, id: 3, date: '2020-01-02' },
      { ...morning, id: 4, date: '2020-01-02', distanceKm: 8.74 },
    ]

    const said = among.map((one) => raceLabel(one, among, 'sr-Latn'))

    expect(new Set(said).size, `two races read the same: ${said.join(' / ')}`).toBe(4)
    /* And they read as the exact length **and** the day, rather than as one or the
       other: the whole label is written out here so that a fourth step which said
       less could not pass by making the four differ some other way. */
    expect(said).toEqual(
      among.map(
        (one) =>
          `Probna trka ${formatShortDate(one.date, 'sr-Latn')} (${formatNumber(one.distanceKm, 'sr-Latn', 2)} km)`,
      ),
    )
  })

  it('says the fullest thing it has where nothing at all tells two races apart', async () => {
    /* The limit named in the note on the function, asked for rather than left to be
       inferred: one name, one morning and two lengths that agree to the hundredth
       cannot be parted by any label, and 8,681 km and 8,684 km are such a pair. What
       is being measured is that the function still answers, and answers with its
       last step rather than with its first: a reader gets everything there is and
       the two are then as close as the portal can bring them. */
    const one: Race = {
      id: 1,
      eventId: 1,
      name: 'Probna trka',
      renamed: false,
      kind: 'length',
      startTime: '',
      cutoffSeconds: 0,
      endsAt: '',
      startsAt: '',
      limitSeconds: 0,
      date: '2020-01-01',
      distanceKm: 8.681,
      ascentM: 0,
      descentM: 0,
      category: 'short',
      dots: ['short'],
    }
    const among: Race[] = [one, { ...one, id: 2, distanceKm: 8.684 }]

    expect(raceLabel(one, among, 'sr-Latn')).toBe(
      `Probna trka ${formatShortDate(one.date, 'sr-Latn')} (${formatNumber(8.681, 'sr-Latn', 2)} km)`,
    )
  })

  it('lets two names of one length stand on the first rung', async () => {
    /* The names of the **other** races have to count, and a review on 29.08.2026
       found that nothing asked them to: with the comparison blind to them, every
       race read as though it shared its neighbours' name, so two races that their
       names already part were pushed down to the day and the hundredth. „Beogradski
       maraton 2020. (42,2 km)" became „Beogradski maraton 1. 1. 2020. (42,20 km)",
       which is a date and two decimals spent on a difference the first rung had
       already made.

       Both are asked, and by the whole label, because a rung is chosen once for the
       race and not once for the pair. */
    const one: Race = {
      id: 1,
      eventId: 1,
      name: 'Beogradski maraton',
      renamed: false,
      kind: 'length',
      startTime: '',
      cutoffSeconds: 0,
      endsAt: '',
      startsAt: '',
      limitSeconds: 0,
      date: '2020-01-01',
      distanceKm: 42.2,
      ascentM: 0,
      descentM: 0,
      category: 'long',
      dots: ['long'],
    }
    const among: Race[] = [one, { ...one, id: 2, name: 'Beogradski polumaraton' }]
    const said = among.map((race) => raceLabel(race, among, 'sr-Latn'))

    expect(said).toEqual([
      `Beogradski maraton ${formatYear(one.date, 'sr-Latn')} (${formatDistance(42.2, 'sr-Latn')})`,
      `Beogradski polumaraton ${formatYear(one.date, 'sr-Latn')} (${formatDistance(42.2, 'sr-Latn')})`,
    ])
  })

  it('adds the day where the lengths repeat, and stops there', async () => {
    /* The second step, on the event the note names: four races of 42,2 km on four
       consecutive mornings. It needs the day and must not need the second decimal.
     */
    const races = await loadResource<Race[]>('races')
    const held = await eventAt('danube-maraton-2022-03')
    const many = races.filter((one) => one.eventId === held.id)

    expect(many.length, 'the file no longer holds the event this is about').toBe(4)

    const said = many.map((one) => raceLabel(one, many, 'sr-Latn'))

    expect(said).toEqual(
      many.map(
        (one) =>
          `${one.name} ${formatShortDate(one.date, 'sr-Latn')} (${formatDistance(one.distanceKm, 'sr-Latn')})`,
      ),
    )
  })

  it('sends the race of the morning it was run on, whose day the server files it on', async () => {
    /* An event may run over several mornings (PDL P10) and its own day is the
       first of them, so a result reported from the second morning of a two day
       event was once filed on the first. The race carries the day it is run on,
       and that is the day somebody ran.

       **Since R2 of the results flows no day is sent from this road at all**: the race
       answers for its own day on the server (`ResultWriteApi.fromTheCalendar` reads it off the
       race, and `result_submission_race_fk` would refuse any other). So what this screen can
       get wrong is WHICH race it sends, and that is asked of a race whose day really differs
       from its event's, because thirty of the file's races do and the rest cannot tell the
       two apart. */
    const { race, event } = await secondMorning()

    expect(race.date, 'the walk is built on a race that begins its event').not.toBe(event.date)

    const user = setupUser()
    const route = recording()

    try {
      renderAt(reportAddress(event.slug, race), 'competitor', ME)

      await user.type(await screen.findByLabelText(/Sati/), '3')
      await user.type(screen.getByLabelText(/Minuti/), '30')
      await user.type(screen.getByLabelText(/Sekunde/), '0')
      await user.type(await proofBox(user, 'Link'), 'https://primer.rs/rezultati')
      await user.click(screen.getByRole('button', { name: /^Pošalji/ }))

      await screen.findByRole('heading', { name: 'Rezultat je poslat' })

      expect(route.sent()).toHaveLength(1)
      expect(route.sent()[0]?.raceId).toBe(race.id)
      expect(Object.keys(route.sent()[0] ?? {}), 'a day went with a race that answers for its own').not.toContain(
        'day',
      )
    } finally {
      route.stop()
    }
  })

  it('says what happens next and never what the run is worth', async () => {
    /* Owner, 28.09.2026, asked about the timed race alone and answering over both
       kinds: „bodovi ni na dužinskoj ni na vremenskoj trci ne ulaze u obračun pre
       verifikacije. Ne vidim razlog da se ispisuju bilo kome prilikom unosa parametara
       prijave rezultata. Ako ga zanima koliko će bodova dobiti, neka se igra
       kalkulatorom na naslovnoj strani portala."

       Until then this screen said the number and then took it back in the next breath,
       „Račun nije konačan". Both halves are asked for here, because removing only the
       first would leave a caveat about a number nobody is shown, and removing only the
       second would leave the number the owner objected to.

       Named sentences and not a sweep: the sweep over both roads is
       `member/pointsWhileEntering.test.ts`, which asks the dictionary which sentences
       carry the figure at all rather than taking two of them on trust. */
    const { races } = await racesOf(EVENT)
    const user = setupUser()

    renderAt(reportAddress(EVENT, first(races)), 'competitor', ME)

    await user.type(await screen.findByLabelText(/Sati/), '3')
    await user.type(screen.getByLabelText(/Minuti/), '30')
    await user.type(screen.getByLabelText(/Sekunde/), '0')
    await user.type(await proofBox(user, 'Link'), 'https://primer.rs/rezultati')
    await user.click(screen.getByRole('button', { name: /^Pošalji/ }))

    /* The confirmation really is on screen, so what follows is asked of a screen that
       has something on it: without this the two lines below pass over a form that has
       not moved at all. */
    expect(await screen.findByRole('heading', { name: 'Rezultat je poslat' })).toBeVisible()
    expect(screen.getByText(/Rezultat ulazi u rang liste i na tvoj profil kad bude potvrđen/)).toBeVisible()
    expect(screen.queryByText(/BTL poena/)).toBeNull()
    expect(screen.queryByText(/Bodovi su konačni kad liga potvrdi rezultat/)).toBeNull()
  })

  it('refuses a result run in no time at all', async () => {
    /* The third road a time reaches a submission by. The form away from the
       calendar and the panel in the verification queue both turned 0:0:0 away and
       this one did not, so the rule held on two of three roads and the queue got a
       race run in no time anyway (measured in review, 31.08.2026).

       No single box can refuse it: each of the three is right to take nought on
       its own, since a race of forty five minutes has nought hours. Read off what went
       to the route, since nothing about a run sent is written into the browser any more
       (R2 of the results flows). */
    const { race, event } = await secondMorning()
    const user = setupUser()
    const route = recording()

    try {
      renderAt(reportAddress(event.slug, race), 'competitor', ME)

      await user.type(await screen.findByLabelText(/Sati/), '0')
      await user.type(screen.getByLabelText(/Minuti/), '0')
      await user.type(screen.getByLabelText(/Sekunde/), '0')
      await user.type(await proofBox(user, 'Link'), 'https://primer.rs/rezultati')
      await user.click(screen.getByRole('button', { name: /^Pošalji/ }))

      expect(screen.getByText(/ne mogu svi biti nula/)).toBeVisible()
      expect(route.sent()).toHaveLength(0)

      /* And one of the three above nought is enough to send it. */
      await user.clear(screen.getByLabelText(/Minuti/))
      await user.type(screen.getByLabelText(/Minuti/), '45')
      await user.click(screen.getByRole('button', { name: /^Pošalji/ }))

      await screen.findByRole('heading', { name: 'Rezultat je poslat' })

      expect(route.sent()).toHaveLength(1)
      expect(route.sent()[0]?.seconds).toBe(45 * 60)
    } finally {
      route.stop()
    }
  })

  it('says which race in the calendar it was run in', async () => {
    /* The one thing that tells verification there is nothing to make. Without it
       every result reported from a row of the calendar arrives marked „NOVO", the
       sweep steps over it, and approving one makes a second event and a second race
       for a race the calendar already holds (measured in review, 31.08.2026: the
       line removed, the whole suite green). Read off the request since R2 of the
       results flows. */
    const { race, event } = await secondMorning()
    const user = setupUser()
    const route = recording()

    try {
      renderAt(reportAddress(event.slug, race), 'competitor', ME)

      await user.type(await screen.findByLabelText(/Sati/), '3')
      await user.type(screen.getByLabelText(/Minuti/), '30')
      await user.type(screen.getByLabelText(/Sekunde/), '0')
      await user.type(await proofBox(user, 'Link'), 'https://primer.rs/rezultati')
      await user.click(screen.getByRole('button', { name: /^Pošalji/ }))

      await screen.findByRole('heading', { name: 'Rezultat je poslat' })

      expect(route.sent()[0]?.raceId).toBe(race.id)
    } finally {
      route.stop()
    }
  })

  it('sends neither the kind nor the town, because the race answers for both', async () => {
    /* The form away from the calendar asks the member both, because there is no race behind
       it to ask. This road starts from a row of the calendar, so it asks neither, and since R2
       of the results flows it sends neither either: the run goes as the race's id and nothing
       else about it, and `ResultWriteApi.fromTheCalendar` refuses `theRaceIsNamedTwice` the
       moment a kind, a town or a country arrives beside an id. Until then the browser's own
       copy carried both, read off the race and its event, for the list „Moji rezultati" drew;
       that list reads the server now, which knows them. */
    const { race, event } = await secondMorning()
    const user = setupUser()
    const route = recording()

    try {
      renderAt(reportAddress(event.slug, race), 'competitor', ME)

      await user.type(await screen.findByLabelText(/Sati/), '3')
      await user.type(screen.getByLabelText(/Minuti/), '30')
      await user.type(screen.getByLabelText(/Sekunde/), '0')
      await user.type(await proofBox(user, 'Link'), 'https://primer.rs/rezultati')
      await user.click(screen.getByRole('button', { name: /^Pošalji/ }))

      await screen.findByRole('heading', { name: 'Rezultat je poslat' })

      const sent = Object.keys(route.sent()[0] ?? {})

      expect(sent, 'nothing went at all, so the lines below say nothing').toContain('raceId')
      expect(sent).not.toContain('raceKind')
      expect(sent).not.toContain('city')
      expect(sent).not.toContain('country')
      expect(sent).not.toContain('raceName')
    } finally {
      route.stop()
    }
  })
})
