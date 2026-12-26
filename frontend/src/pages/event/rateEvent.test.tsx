import { slugify } from '../rulebookToc'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { formatDate } from '../../i18n/format'
import { prijava } from '../../forms/definitions'
import { limitOf } from '../../forms/records'
import { findTheLanes } from '../../test/lanes'
import { moderatorWith, renderAt } from '../../test/render'
import { setupUser } from '../../test/user'
import { at, first, must } from '../../test/at'
import { arrivedResource, clearResourceCache, loadResource } from '../../data/client'
import { aWaitingRating, fakeQueue } from '../../test/fakeQueue'
import { membersAsServed, refused, serverThat } from '../../test/serverAnswers'
import type { Asked } from '../../test/serverAnswers'
import type { BtlEvent, Competitor, EventComment, PendingItem } from '../../data/types'

import { overall, rated } from './overall'
import { THE_WINDOW } from '../../test/theWindowOfModeration'
import { SLOW } from '../../test/slow'
import { vi } from 'vitest'

/* Several cases here draw a whole screen and walk it: up to 5,2 of the five seconds a case has by default,
   on the runner of 26.12.2026 (`test/slow.ts`). */
vi.setConfig({ testTimeout: SLOW })

/* EVERY CASE HERE HAS A SERVER IN FRONT OF IT FOR `POST /api/comments`, BECAUSE SINCE
 * 22.09.2026 `RateEvent.tsx` SENDS TO ONE.
 *
 * `test/setup.ts` answers a bare 201 by default, enough for a case that only checks the
 * confirmation appeared - the great majority of the cases in this file, most of which
 * never submit anything at all. `fakeQueue()` is the fuller stand-in for the handful
 * that walk on into the moderator's queue in the same visit; installed once here
 * because it is a strict superset of the file it stands in front of, exactly as
 * `proposeTeam.test.tsx` installs it for the identical reason.
 *
 * A CASE THAT WALKS ON READS THE QUEUE AS A MODERATOR WOULD HAVE IT, WITHOUT ASKING FOR A
 * FRESH PAGE. It did ask until 19.10.2026 (`clearResourceCache()`, „for the reload a real
 * reader would need"), and that was the bug the owner met on QA: a comment sent by a
 * superadmin was in no queue, because `RateEvent.tsx` never dropped `verification` and the
 * shell had already loaded it for the header counter. A case that walks on now OPENS THE
 * QUEUE FIRST (`startFromTheQueue`), so the answer from before the write is really held, and
 * takes the cache as the send leaves it. */
let queue: { asked: Asked[]; stop: () => void } | null = null

beforeEach(() => {
  queue = fakeQueue()
})

afterEach(() => {
  queue?.stop()
  queue = null
})

/**
 * Opens the moderator's queue of comments and only then goes to the form, the way the owner
 * does it: a superadmin who is also a member has the shell ask for `verification` on every
 * admin screen (the header counter), so by the time he rates an event the queue is already
 * held from before the rating. The positive control is the assertion: a case that did not
 * hold it would pass with or without `RateEvent.tsx` dropping it.
 */
async function startFromTheQueue(day?: string) {
  const shown = renderAt(
    '/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari',
    'superadmin',
    ME,
    undefined,
    day,
  )

  await theWorkList()

  expect(
    arrivedResource('verification'),
    'the queue was never held, so nothing is measured',
  ).toBeDefined()

  await shown.router.navigate(`/sr/kalendar/${EVENT}/ocena`)

  return shown
}

/** The two letters a portrait draws for a name. */
const initialsOf = (who: string) =>
  who
    .split(' ')
    .map((part) => part.slice(0, 1))
    .join('')

/**
 * The words on a card, in the order they stand on it, with the overall left out:
 * that one is a figure beside a picture rather than a line of the card.
 *
 * Read as paragraphs, which is the one thing here no role reaches: a paragraph
 * has none, and what is being held is that a card with no words has no empty
 * one under the marks. Its content is what the checks compare, never its class.
 */
const paragraphsIn = (card: HTMLElement) =>
  [...card.getElementsByTagName('p')]
    .map((one) => (one.textContent ?? '').trim())
    .filter((one) => !one.startsWith('Ukupna ocena'))

/** The name on a card, which is the first paragraph on it. */
const whoOf = (card: HTMLElement) => paragraphsIn(card)[0] ?? ''

/* Rating an event, and reading what other people made of it (owner,
 * 06.08.2026).
 *
 * The event used for both is the one the mock file carries comments for. A past
 * event on purpose: the portal refuses to rate one that has not been run, for
 * the same reason it refuses a result from the future (PDL P9), and the rating
 * asks about the organisation and the surroundings, which are things somebody
 * saw on the day.
 */
const EVENT = 'fruskogorski-maraton-2010'
/** One nobody has run yet, read on the real day the suite runs on. */
const AHEAD = 'sidski-novogodisnji-maraton-2027'
/** The day that event is run, so the boundary itself can be stood on. */
const AHEAD_DAY = '2027-01-16'
/** A day before it, so the cases about a race nobody has run say what they say
 *  whatever day the suite is run on. On the real clock they would swap their
 *  answers on 16.01.2027. */
const BEFORE_AHEAD = '2026-12-31'
/** The day the one rating followed end to end is written on. The card it lands
 *  on keeps the day it was written, and a case that reads that date has to be
 *  the one that decided it: read off the machine, the card and the check were
 *  two readings of one clock and agreed with each other whatever it said. */
const THE_DAY_IT_WAS_WRITTEN = '2026-09-30'
/** One nobody has run and nobody has commented on, which is what makes the
 *  whole section absent rather than empty. AHEAD carries a comment on purpose:
 *  it stands for an event moved onto a later date. */
const AHEAD_EMPTY = 'podgoricka-desetka-2027'
const AHEAD_EMPTY_NAME = 'Podgorička desetka'
/* Somebody with a result on EVENT, because a rating belongs to whoever ran the
   race (owner, 11.08.2026): they are the only member the rating form opens
   for. Read off the data rather than picked: 000021 is the one competitor with
   a result on the Fruškogorski maraton of 2010. */
const ME = '000021'

/** The event that answers at an address, since an address is no longer its id
 *  with a prefix: it is the name and the year (owner, 10.08.2026). */
async function eventAt(slug: string): Promise<BtlEvent> {
  const events = await loadResource<BtlEvent[]>('events')

  return must(
    events.find((one) => one.slug === slug),
    `an event at /${slug}`,
  )
}

/** And the other way round: the event carrying that id. */
async function eventWithId(id: string): Promise<BtlEvent> {
  const events = await loadResource<BtlEvent[]>('events')

  return must(
    events.find((one) => String(one.id) === id),
    `an event with the id ${id}`,
  )
}
/**
 * THE COMMENTS AS THE SERVER WOULD HOLD THEM IF HE HAD NOT RATED THE EVENT YET: every one the generated
 * file carries except his of `EVENT`. Since 20.10.2026 the form opens with the rating he already gave
 * (owner, PDL P6, „izmena otvara formu sa starim zvezdicama i tekstom"), and he has one in the generated
 * data, so a case about an EMPTY form stands this in front. Taken away after the case, whatever it ended in.
 */
let notRatedYet: (() => void) | null = null

afterEach(() => {
  notRatedYet?.()
  notRatedYet = null
})

async function andHeHasNotRatedItYet(): Promise<void> {
  const event = await eventAt(EVENT)
  const all = await loadResource<EventComment[]>('comments')
  const without = all.filter((one) => !(one.eventId === event.id && one.memberNumber === ME))

  expect(without.length, 'he had no rating of the event to take away').toBeLessThan(all.length)

  const server = serverThat((path, init) =>
    path === '/api/comments' && (init?.method ?? 'GET') === 'GET'
      ? new Response(JSON.stringify(without), { status: 200 })
      : null,
  )

  clearResourceCache('comments')
  notRatedYet = server.stop
}

/** A second event that has been run, for the step from one rating to another. */
const OTHER = 'ironman-70-3-st-polten-2010'
const OTHER_NAME = 'Ironman 70.3 - St Polten'

/** All three marks given, which is what the form asks for before it will send
 *  anything: the overall is their average (PDL P6), so one mark on its own would
 *  be published as a third of itself. */
async function rateAll(user: ReturnType<typeof setupUser>, mark = 4) {
  for (const name of ['Organizacija', 'Vrednost za novac', 'Staza']) {
    const group = screen.getByRole('radiogroup', { name })

    await user.click(at(within(group).getAllByRole('radio'), mark - 1))
  }
}

/** One comment, once it is there. Whoever ran the event is an item of other lists of the page too (26.12.2026), so it is
 *  looked for in this one and never by a name on the page. */
function theItem(is: (one: HTMLElement) => boolean, what: string): Promise<HTMLElement> {
  return waitFor(() => must(within(screen.getByRole('list', { name: 'Komentari' })).getAllByRole('listitem').find(is), what))
}

describe('rating an event', () => {
  it('asks for three marks and a comment that may be left out', async () => {
    renderAt(`/sr/kalendar/${EVENT}/ocena`, 'competitor', ME)

    await screen.findByRole('heading', { level: 1, name: 'Fruškogorski maraton' })

    /* Three, and the fourth is not among them: the overall is the average of
       these (PDL P6), so a field for it would be a fourth place for the same
       fact to disagree with itself. */
    for (const mark of ['Organizacija', 'Vrednost za novac', 'Staza']) {
      expect(screen.getByRole('radiogroup', { name: mark })).toBeInTheDocument()
    }
    expect(screen.queryByRole('radiogroup', { name: 'Ukupna ocena' })).not.toBeInTheDocument()

    /* „Komentar (neobavezno)", as every optional field on the portal is named
       since 12.08.2026: the three ratings beside it are obligatory and say so
       with a star, and a field with neither mark says nothing about itself. */
    expect(screen.getByLabelText(/^Komentar \(neobavezno\)$/)).toBeInTheDocument()

    /* And the three that are asked for say it on the group, since it is the
       rating that is asked for and not any one star of it. */
    for (const mark of ['Organizacija', 'Vrednost za novac', 'Staza']) {
      const group = screen.getByRole('radiogroup', { name: mark })

      /* A radiogroup and not a bare fieldset, which is a plain `group`: ARIA
         gives `group` no `aria-required`, so the word went where no reader
         looks. Around the five stars and nothing else, since a radiogroup may
         own radios and nothing besides. */
      expect(group, `${mark} does not say it is obligatory`).toHaveAttribute(
        'aria-required',
        'true',
      )
      expect(within(group).getAllByRole('radio')).toHaveLength(5)
      expect(group.querySelector('legend')).toBeNull()

      /* One box carries the name, and it is this one: a fieldset around it named
         itself by its legend and the row named itself by the same words, so the
         name was announced twice on entering the rating.

         The star is beside the name and not among the stars, and the words the
         group is named by do not hold it: holding it, „Organizacija" reads as
         „Organizacija*" for anything that looks by text (forms/AskedLabel.tsx);
         laid outside the name entirely, it fell in among the five stars. */
      const field = must(group.closest('.stars--asking'), `the rating of ${mark}`)
      const named = must(field.querySelector('.stars__name'), `the name of ${mark}`)

      /* One box with that name and no second one around it. A fieldset named by
         its legend wrapped the row named by the same words, so a reader entering
         the rating heard „Organizacija" twice. Asked by role, since that is what
         a reader goes by: the outer box was a `group`, and there is none now. */
      expect(screen.queryByRole('group', { name: mark })).toBeNull()
      expect(named.querySelector('.field__required')).not.toBeNull()
      expect(must(named.firstElementChild, `the words of ${mark}`).textContent).toBe(mark)
    }

    expect(screen.queryByText('Polja sa zvezdicom su obavezna.')).not.toBeInTheDocument()
  })

  it('offers five stars to each mark, as radios rather than as five buttons', async () => {
    renderAt(`/sr/kalendar/${EVENT}/ocena`, 'competitor', ME)

    const group = await screen.findByRole('radiogroup', { name: 'Organizacija' })

    /* A rating is one choice out of five, so it is one group of radios: the
       arrow keys move through it and a reader hears which of the five is
       chosen. Five buttons would be five things to press with nothing saying
       they are one answer. */
    expect(within(group).getAllByRole('radio')).toHaveLength(5)
    expect(within(group).queryAllByRole('button')).toHaveLength(0)
  })

  it('sends nothing until there is a mark, and then says it is waiting', async () => {
    await andHeHasNotRatedItYet()
    const user = setupUser()
    renderAt(`/sr/kalendar/${EVENT}/ocena`, 'competitor', ME)

    const send = await screen.findByRole('button', { name: 'Pošalji' })

    /* The comment may be empty and the rating may not: the rating is what a
       member came to give.

       Said and not switched off, so the reason beside it can be tabbed to
       (Pager.css). Pressed anyway, it sends nothing, which is the half a
       reader who ignores the word depends on. */
    expect(send).toHaveAttribute('aria-disabled', 'true')

    await user.click(send)
    expect(screen.queryByText('Ocena je poslata, a komentar će se uskoro pojaviti.')).toBeNull()

    /* Two of the three is still not a rating. The average divides by three
       whatever is given, so a mark left out is published as a nought and the
       same card calls it "Bez ocene". */
    const ambience = screen.getByRole('radiogroup', { name: 'Staza' })

    await user.click(at(within(ambience).getAllByRole('radio'), 3))
    expect(send).toHaveAttribute('aria-disabled', 'true')

    await rateAll(user, 4)
    expect(send).toHaveAttribute('aria-disabled', 'false')

    await user.click(send)

    /* Three marks and no words are published on the spot (owner, 19.10.2026): the box was left
       empty, so there is no comment for a moderator to read. */
    expect(await screen.findByText('Ocena je objavljena.')).toBeVisible()
  })

  it('says how much room the comment has, and what a paste lost', async () => {
    /* The limit is refused at the door (owner, 01.08.2026), and a door that
       refuses in silence cuts three hundred characters off a pasted race report
       and says nothing. This box draws the one the form next door draws for the
       same field of the same definition (forms/LongBox.tsx), so it says all
       three things: the room on the way in, what a paste lost, and that it will
       take no more. */
    const user = setupUser()

    renderAt(`/sr/kalendar/${EVENT}/ocena`, 'competitor', ME)

    const box = await screen.findByLabelText(/^Komentar/)
    const limit = limitOf(prijava, 'comment')

    /* Read on the way into the field rather than left to whoever can see it: the
       box points at the count, so a screen reader says it on arrival. */
    /* The room it has left, read on the way in. The sentence that stood beside it
       went out on 31.08.2026 with the rest of the explanations the owner did not
       keep, so what is described now is the counter alone. */
    expect((box.getAttribute('aria-describedby') ?? '').split(' ').sort()).toEqual([
      'comment-left',
    ])
    expect(screen.getByText(new RegExp(`^Još ${limit} znak`))).toBeVisible()

    await user.type(box, 'Kratko.')

    expect(screen.getByText(new RegExp(`^Još ${limit - 'Kratko.'.length} znak`))).toBeVisible()

    /* And the door itself: what does not fit does not go in, and the writer is
       told what was left outside. */
    await user.clear(box)
    await user.paste('x'.repeat(limit + 12))

    expect(box).toHaveValue('x'.repeat(limit))
    /* Twice on purpose: the line under the box for whoever can see it, and the
       live region for whoever cannot (forms/LongBox.tsx). */
    expect(screen.getAllByText(/^Nalepljeni tekst je skraćen za 12 znak/)).toHaveLength(2)
    expect(screen.getByText(new RegExp(`^Dosta je, granica je ${limit} znak`))).toBeVisible()
  })

  it('carries the comment a member types, and sends it with the marks', async () => {
    const user = setupUser()
    renderAt(`/sr/kalendar/${EVENT}/ocena`, 'competitor', ME)

    const box = await screen.findByLabelText(/^Komentar/)

    await user.type(box, 'Staza je bila jasno obeležena.')
    expect(box).toHaveValue('Staza je bila jasno obeležena.')

    await rateAll(user, 5)
    await user.click(screen.getByRole('button', { name: 'Pošalji' }))

    expect(await screen.findByText('Ocena je poslata, a komentar će se uskoro pojaviti.')).toBeVisible()
  })

  it('takes a rating from a member the list of members has not caught up with', async () => {
    /* The number is handed out when the fee is recorded (PDL P8) and the member
       list is read separately, so for a moment there is a signed-in number with
       a result and no record behind it. The rating goes with no name on it
       rather than the screen falling over.

       Stood up by taking the record away rather than by finding a member
       without one: since 11.08.2026 the rating opens only for somebody with a
       result, and every result in the data belongs to somebody the list has. */
    const real = globalThis.fetch
    /* THE SECOND ARGUMENT IS FORWARDED, WHICH IS NEW SINCE 22.09.2026. Every
       fallthrough here used to be a bare GET with nothing in it to lose; this
       screen now POSTs a rating with a method, headers and a body, and dropping
       `init` on the way to `real` turned that POST into a bare GET that answered
       200 off the mock file instead of the 201 `askTheServer` reads as done -
       measured as a 5-second timeout on a sentence that never arrived. */
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith('/api/competitors')
        ? new Response('[]', { status: 200 })
        : real(input, init))

    try {
      const user = setupUser()
      renderAt(`/sr/kalendar/${EVENT}/ocena`, 'competitor', ME)

      await screen.findByRole('radiogroup', { name: 'Organizacija' })
      await rateAll(user, 3)
      await user.click(screen.getByRole('button', { name: 'Pošalji' }))

      expect(await screen.findByText('Ocena je objavljena.')).toBeVisible()
    } finally {
      /* Put back whatever happens: a stub left standing is every later test in
         the file reading an empty list of members. */
      globalThis.fetch = real
    }
  })

  it('turns away somebody with no result on the event, however they got here', async () => {
    /* The address can be typed, and a rule kept by hiding a link is not kept
       (owner, 11.08.2026). A member number that is not in the file at all is
       the sharpest case: it happens while a registration is going through, and
       what it must not do is fall over on the way to saying no. */
    renderAt(`/sr/kalendar/${EVENT}/ocena`, 'competitor', '999999')

    expect(
      await screen.findByRole('heading', { name: 'Ovaj događaj ocenjuju oni koji su ga istrčali' }),
    ).toBeVisible()
    expect(screen.queryByRole('radiogroup', { name: 'Organizacija' })).toBeNull()
  })

  it('starts empty on the next event, rather than carrying the last one over', async () => {
    /* The router keeps one element across a change of the address's own parts,
       so the marks, the words and "it has been sent" all survived a step from
       one event's rating to another's. One press would then have filed the
       first event's answers under the second. */
    const user = setupUser()
    const { router } = renderAt(`/sr/kalendar/${EVENT}/ocena`, 'competitor', ME)

    await screen.findByRole('radiogroup', { name: 'Organizacija' })
    await user.type(screen.getByLabelText(/^Komentar/), 'Reci o prvoj trci.')
    await rateAll(user, 4)

    await router.navigate(`/sr/kalendar/${OTHER}/ocena`)
    await screen.findByRole('heading', { level: 1, name: OTHER_NAME })

    expect(screen.getByLabelText(/^Komentar/)).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Pošalji' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    for (const mark of ['Organizacija', 'Vrednost za novac', 'Staza']) {
      const group = screen.getByRole('radiogroup', { name: mark })

      expect(within(group).queryAllByRole('radio', { checked: true })).toHaveLength(0)
    }
  })

  it('carries nothing over after one has been sent either', async () => {
    const user = setupUser()
    const { router } = renderAt(`/sr/kalendar/${EVENT}/ocena`, 'competitor', ME)

    await screen.findByRole('radiogroup', { name: 'Organizacija' })
    await rateAll(user, 5)
    await user.click(screen.getByRole('button', { name: 'Pošalji' }))
    await screen.findByText('Ocena je objavljena.')

    await router.navigate(`/sr/kalendar/${OTHER}/ocena`)

    expect(await screen.findByRole('radiogroup', { name: 'Organizacija' })).toBeVisible()
    expect(screen.queryByText('Ocena je objavljena.')).toBeNull()
    expect(screen.queryByText('Ocena je poslata, a komentar će se uskoro pojaviti.')).toBeNull()
  })

  it('says why it will not send yet, rather than leaving a dead button', async () => {
    /* A member who came from a button called "Oceni događaj", wrote a comment
       and gave one mark used to face a button that did nothing and said nothing.
       The reason is on the screen and tied to the button, the way the queue next
       door answers the same question. */
    await andHeHasNotRatedItYet()
    const user = setupUser()
    renderAt(`/sr/kalendar/${EVENT}/ocena`, 'competitor', ME)

    const send = await screen.findByRole('button', { name: 'Pošalji' })

    expect(screen.getByText('Daj sve tri ocene.')).toBeVisible()
    expect(send).toHaveAccessibleDescription('Daj sve tri ocene.')

    await rateAll(user, 4)

    /* And gone once there is nothing left to wait for. */
    expect(
      screen.queryByText('Daj sve tri ocene.'),
    ).not.toBeInTheDocument()
  })

  it('leads there from the event, and only for somebody signed in', async () => {
    /* Two things one link has to be: the right address, and drawn for the right
       reader. Pointed at the result form it still reads "Oceni događaj" and
       still works, and shown to a visitor it leads to a screen that turns them
       away. */
    renderAt(`/sr/kalendar/${EVENT}`, 'competitor', ME)

    const link = await screen.findByRole('link', { name: 'Oceni događaj' })

    expect(link).toHaveAttribute('href', `/sr/kalendar/${EVENT}/ocena`)

    cleanup()
    renderAt(`/sr/kalendar/${EVENT}`)
    await screen.findByRole('heading', { level: 1 })

    expect(screen.queryByRole('link', { name: 'Oceni događaj' })).not.toBeInTheDocument()
  })

  it('sends the marks that were given, and not a blank rating', async () => {
    /* The marks travel from three groups of radios into one record, and nothing
       between the two says so: sent as noughts, the screen still thanks the
       member and the queue still shows a card. Read back off the queue the
       moment it lands. */
    const user = setupUser()
    /* Signed in as a member and holding the rights, because this follows one
       rating from the form it is given on to the queue it lands in, and those
       are two screens with two doors. */
    const { router } = await startFromTheQueue()

    await screen.findByRole('radiogroup', { name: 'Organizacija' })
    /* WITH WORDS, because only a comment with words reaches a queue (owner, 19.10.2026). */
    await user.type(screen.getByLabelText(/^Komentar/), 'Sve tri ocene su pet.')
    await rateAll(user, 5)
    await user.click(screen.getByRole('button', { name: 'Pošalji' }))
    await screen.findByText('Ocena je poslata, a komentar će se uskoro pojaviti.')

    /* The queue the shell loaded before the form was opened, read again with nothing
       asking for a fresh page: dropping it is `RateEvent.tsx`'s own job. */
    await router.navigate('/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari')

    const mine = await cardFor('Sve tri ocene su pet.')

    /* Five on each of the three, so the overall is five as well. */
    for (const mark of ['Organizacija', 'Vrednost za novac', 'Staza']) {
      expect(within(mine).getByRole('img', { name: `${mark}: 5 od 5` })).toBeInTheDocument()
    }
    expect(within(mine).getByText('5,0')).toBeInTheDocument()
  })

  it("drops the moderator's queue once the server has taken the rating, so the next reading asks again", async () => {
    /* The cheapest form of the same guard, without walking to the queue: the answer the
       shell loaded for the header counter is held before the press and gone after a 201.
       Read through `arrivedResource` because what is measured is the cache and not a screen.
       Owner, 19.10.2026: a comment he posted as a superadmin was in no queue. */
    const user = setupUser()

    await startFromTheQueue()
    await loadResource<EventComment[]>('comments')
    expect(arrivedResource('comments'), 'the comments were never held').toBeDefined()

    const held = arrivedResource('verification')

    await screen.findByRole('radiogroup', { name: 'Organizacija' })
    await user.type(screen.getByLabelText(/^Komentar/), 'Ima reči, pa ide moderatoru.')
    await rateAll(user, 5)
    await user.click(screen.getByRole('button', { name: 'Pošalji' }))
    await screen.findByText('Ocena je poslata, a komentar će se uskoro pojaviti.')

    /* The answer held before the press is gone. Not „nothing is held": the header counter is
       mounted all the while and reads the queue again once it is dropped (PENDING 29561), so what
       is held a moment later is a NEW answer. A drop that never happened leaves the same object. */
    await waitFor(
      () => {
        expect(arrivedResource('verification')).not.toBe(held)
      },
      { timeout: 3000 },
    )
    expect(
      arrivedResource('comments'),
      'a comment that waits publishes nothing, so the event page has nothing new to read',
    ).toBeDefined()
  })

  it('says a rating with no words is published, and drops what the server changed so it shows this visit', async () => {
    /* Owner, 19.10.2026: three marks and no words are published at once. WHICH sentence is the
       server's answer (`waiting: false`), the comments the event page reads are dropped so the
       new rating is under the event this visit, and the queue is dropped as well because the
       newest rating a member sends also withdraws his waiting one. */
    const user = setupUser()
    const { router } = await startFromTheQueue()

    const before = (await loadResource<EventComment[]>('comments')).length

    expect(
      arrivedResource('comments'),
      'the comments were never held, so nothing is measured',
    ).toBeDefined()

    const held = arrivedResource('verification')

    await screen.findByRole('radiogroup', { name: 'Organizacija' })
    await rateAll(user, 5)
    await user.click(screen.getByRole('button', { name: 'Pošalji' }))

    expect(await screen.findByText('Ocena je objavljena.')).toBeVisible()
    expect(screen.queryByText('Ocena je poslata, a komentar će se uskoro pojaviti.')).toBeNull()
    expect(arrivedResource('comments')).toBeUndefined()
    /* Not „nothing is held": the header counter reads the queue again once it is dropped (PENDING
       29561), so what is held is a new answer and never the one from before the press. */
    await waitFor(
      () => {
        expect(arrivedResource('verification')).not.toBe(held)
      },
      { timeout: 3000 },
    )

    await router.navigate(`/sr/kalendar/${EVENT}`)

    const after = await loadResource<EventComment[]>('comments')

    /* ME already has a rating published on this event (the file's comment 2), and one rating per
       member per event is the rule (PDL, 19.10.2026): the new one REPLACES it, so the event holds
       as many comments as before, and exactly one of them is his. `before + 1` passed with two. */
    expect(after).toHaveLength(before)
    expect(after.filter((one) => one.memberNumber === ME)).toHaveLength(1)
    expect(first(after).memberNumber).toBe(ME)
    expect(first(after).body).toBe('')
    expect(first(after).rating).toEqual({ organisation: 5, value: 5, ambience: 5 })
  })

  it('says what the server said and not what the box holds: the answer decides the sentence', async () => {
    /* The crossed cases. A screen that read the box would say the opposite of the server in the
       first two, and the third is a body that says nothing, which is promised nothing. */
    const crossed = [
      { typed: 'Ima reči.', answered: { id: 1, waiting: false }, said: 'Ocena je objavljena.' },
      { typed: '', answered: { id: 1, waiting: true }, said: 'Ocena je poslata, a komentar će se uskoro pojaviti.' },
      { typed: '', answered: { id: 1 }, said: 'Ocena je poslata, a komentar će se uskoro pojaviti.' },
    ]

    for (const one of crossed) {
      cleanup()
      const server = serverThat((path, init) =>
        path === '/api/comments' && init?.method === 'POST'
          ? new Response(JSON.stringify(one.answered), {
              status: 201,
              headers: { 'content-type': 'application/json' },
            })
          : null,
      )

      try {
        const user = setupUser()
        renderAt(`/sr/kalendar/${EVENT}/ocena`, 'competitor', ME)

        await screen.findByRole('radiogroup', { name: 'Organizacija' })

        if (one.typed !== '') {
          await user.type(screen.getByLabelText(/^Komentar/), one.typed)
        }

        await rateAll(user, 4)
        await user.click(screen.getByRole('button', { name: 'Pošalji' }))

        expect(await screen.findByText(one.said)).toBeVisible()
      } finally {
        server.stop()
      }
    }
  })

  it("keeps the moderator's queue when the server refuses the rating, because nothing was queued", async () => {
    /* The other arm of the same condition: a refusal made no row, so dropping the queue
       would only send the next reader to fetch what has not moved. */
    /* The POST alone: the form reads the comments first, to open with what he gave (20.10.2026). */
    const server = serverThat((path, init) =>
      path === '/api/comments' && init?.method === 'POST' ? refused('theEventHasNotBeenRun') : null,
    )

    try {
      const user = setupUser()

      await startFromTheQueue()
      await screen.findByRole('radiogroup', { name: 'Organizacija' })
      await rateAll(user, 4)
      await user.click(screen.getByRole('button', { name: 'Pošalji' }))
      await screen.findByText('Rezultat i ocena se unose tek kad se trka istrči.')

      expect(arrivedResource('verification')).toBeDefined()
    } finally {
      server.stop()
    }
  })

  it('says why when the server refuses a rating, and changes nothing on the screen', async () => {
    /* A case about the answer rather than about any rule that produces it - the same
       question `Registration.test.tsx` asks of its own route. Nothing in this fixture
       can really make `CommentWriteApi` answer `theEventHasNotBeenRun` here (the form
       would already have refused to open), so the server is told to say it anyway: this
       is testing what the screen does with a refusal, not which refusals are real. */
    /* The POST alone: the form reads the comments first, to open with what he gave (20.10.2026). */
    const server = serverThat((path, init) =>
      path === '/api/comments' && init?.method === 'POST' ? refused('theEventHasNotBeenRun') : null,
    )

    try {
      const user = setupUser()
      renderAt(`/sr/kalendar/${EVENT}/ocena`, 'competitor', ME)

      await screen.findByRole('radiogroup', { name: 'Organizacija' })
      await user.type(screen.getByLabelText(/^Komentar/), 'Nešto što ostaje u kutiji.')
      await rateAll(user, 4)
      await user.click(screen.getByRole('button', { name: 'Pošalji' }))

      expect(
        await screen.findByText('Rezultat i ocena se unose tek kad se trka istrči.'),
      ).toBeVisible()
      /* Nothing moved: the three marks and the words are still on the screen. */
      expect(screen.queryByText('Ocena je poslata, a komentar će se uskoro pojaviti.')).toBeNull()
      expect(screen.getByLabelText(/^Komentar/)).toHaveValue('Nešto što ostaje u kutiji.')
    } finally {
      server.stop()
    }
  })

  it('is not offered to somebody who is not signed in', async () => {
    renderAt(`/sr/kalendar/${EVENT}/ocena`)

    expect(await screen.findByRole('heading', { level: 1 })).not.toHaveTextContent(
      'Fruškogorski maraton',
    )
    expect(screen.queryByRole('radiogroup', { name: 'Organizacija' })).not.toBeInTheDocument()
  })

  it('says so on an address that names no event of ours', async () => {
    renderAt('/sr/kalendar/nepostojeci-dogadjaj/ocena', 'competitor', ME)

    expect(await screen.findByRole('heading', { level: 1, name: 'Ovog događaja nema.' })).toBeVisible()
  })
})

/** Whether the words of a comment are drawn in the list under an event.
 *
 * Asked of the list and not of the document, because these tests walk between
 * the queue and the event and the screen they came from is still being taken
 * down: asked of everything, the queue's own copy of the same words answers. */
async function underEvent(body: string): Promise<boolean> {
  await screen.findByRole('heading', { level: 1 })

  /* Waited for until the comments have settled into one of the two things they
     can be: the list, or the sentence saying there is none. Asked before that,
     "is it there" is answered by a section that has not loaded yet, which reads
     as no for the wrong reason. */
  await waitFor(() => {
    expect(
      screen.queryByRole('list', { name: 'Komentari' }) !== null ||
        screen.queryByText('Za ovaj događaj još nema komentara.') !== null,
    ).toBe(true)
  })

  const list = screen.queryByRole('list', { name: 'Komentari' })

  /* And read out of that list by name. These tests walk between the queue and
     the event, and the queue a navigation is still taking down is a list of
     items carrying the very same words. */
  return (
    list !== null &&
    within(list)
      .getAllByRole('listitem')
      .some((one) => (one.textContent ?? '').includes(body))
  )
}

/** That comment's card in the queue, found now rather than remembered: these
 *  tests walk between screens, and a node caught before a navigation is one the
 *  router has since taken down. */
async function cardFor(body: string): Promise<HTMLElement> {
  /* THE WINDOW OF THE COMMENTS OF ITS EVENT ON THE SCREEN „DOGAĐAJI”, where a comment is decided since phase 4 of that screen
     (the plan of 20.12.2026). Each window of the work list is opened in
     turn and the one holding these words is the card, so the case names the words and not the event. */
  await theWorkList()

  const names = screen
    .getAllByRole('button', { name: WINDOW_OF_COMMENTS })
    .map((one) => one.getAttribute('aria-label') ?? one.textContent ?? '')

  for (const name of names) {
    fireEvent.click(must(screen.getAllByRole('button', { name }).at(0), `the button ${name}`))

    const sheet = await screen.findByRole('dialog', { name: WINDOW_OF_COMMENTS })
    const card = within(sheet)
      .queryAllByRole('listitem')
      .find((one) => (one.textContent ?? '').includes(body))

    if (card !== undefined) {
      return card
    }

    fireEvent.click(within(sheet).getByRole('button', { name: /^(Zatvori|Close)$/ }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  }

  throw new Error(`no window of comments holds ${body}`)
}

/** The name of a window of the comments of an event, and of the button that opens it, in either language. */
const WINDOW_OF_COMMENTS = /^(Komentari na čekanju|Comments waiting): /

/** The table of the screen „Događaji”, drawn. */
async function theWorkList(): Promise<void> {
  await screen.findByRole('treegrid', { name: /^(Događaji|Events) \((administracija|administration)\)$/ })
}

describe('a comment a moderator lets out', () => {
  it('shows the moderator the marks it carries, before they decide', async () => {
    renderAt('/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari', 'superadmin')

    /* Chosen by what it carries, not by where it sits: taken as the first item
       of the queue this said nothing the day a comment with no marks was put in
       front of it, and said it by throwing rather than by failing. */
    const queue = await loadResource<PendingItem[]>('verification')
    const marked = must(
      queue.find((one) => one.queue === 'comments' && rated(one.rating)),
      'a waiting comment carrying all three marks',
    )
    const first = await cardFor(marked.body)

    /* A comment is a rating and a paragraph, and the queue was drawing only the
       paragraph: the moderator was deciding about half of what was sent. */
    for (const mark of ['Organizacija', 'Vrednost za novac', 'Staza', 'Ukupna ocena']) {
      expect(within(first).getByText(mark)).toBeInTheDocument()
    }
    /* One picture per mark, and one only: `getAllByRole(...).not.toHaveLength(0)`
       stood here and asserted nothing, because getAllByRole throws on none. */
    expect(
      within(first).getAllByRole('img', { name: `Organizacija: ${marked.rating.organisation} od 5` }),
    ).toHaveLength(1)
  })

  it('draws the marks on the comments queue and on none of the others', async () => {
    /* A rating is about an event and the other four queues are not, so a card in
       them carrying "Organizacija / Vrednost za novac / Staza / Ukupna
       ocena: Bez ocene" is four lines of nothing on every biography, every
       photograph and every payment. The condition was written and held nowhere:
       drawn unconditionally, all 1384 tests passed. */
    /* The superadmin, whose screen „Događaji” holds the comments since its phase 4 (the plan of 20.12.2026); the queue of
       results, the other queue this asked, went with it. */
    const { router } = renderAt('/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari', 'superadmin')
    const queue = await loadResource<PendingItem[]>('verification')
    const card = await cardFor(must(queue.find((one) => one.queue === 'comments'), 'a waiting comment').body)

    expect(within(card).getAllByText('Vrednost za novac').length).toBeGreaterThan(0)

    await router.navigate(`/sr/${THE_WINDOW}`)
    /* Waited for by the window of the profiles and a card in it, because the list of
       waiting items is on the screen of the comments too. */
    const window = await screen.findByRole('dialog', { name: 'Moderacija profila' })
    await within(window).findByRole('list', { name: /Čeka proveru/ })

    expect(within(window).queryAllByText('Vrednost za novac')).toEqual([])
    expect(within(window).queryAllByText('Ukupna ocena')).toEqual([])
  })

  it('says the same words the event page does about a comment with no marks', async () => {
    /* The record allows a comment carrying no rating: one written before the
       ratings existed, still waiting. The queue read it as 0,0 while the event
       page called it "Bez ocene", which is two answers to one question about one
       record. */
    renderAt('/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari', 'superadmin')

    const queue = await loadResource<PendingItem[]>('verification')
    const bare = must(
      queue.find(
        (one) =>
          one.queue === 'comments' &&
          one.rating.organisation === 0 &&
          one.rating.value === 0 &&
          one.rating.ambience === 0,
      ),
      'a waiting comment with no marks',
    )
    const card = await cardFor(bare.body)

    expect(within(card).getByText('Bez ocene')).toBeInTheDocument()
    expect(card.textContent).not.toContain('0,0')
  })

  it('carries what was said about an earlier running of the same race', async () => {
    /* The whole of the editions feature, asked of the screen (owner,
       11.08.2026). Until this the screen read one event's comments, and nothing
       failed when the walk of editions was taken back out: `editionsOf` had its
       own tests and the page that uses it had none.

       Read out of the record rather than named here, so what is looked for is a
       comment that really is on the parent of the edition being opened. */
    const events = await loadResource<BtlEvent[]>('events')
    const comments = await loadResource<EventComment[]>('comments')
    const inherited = must(
      comments.find((one) =>
        events.some((event) => event.copiedFrom === one.eventId),
      ),
      'a comment on an event some later edition was copied from',
    )
    const later = must(
      events.find((event) => event.copiedFrom === inherited.eventId),
      'the later edition',
    )

    renderAt(`/sr/kalendar/${later.slug}`, 'competitor', ME)

    expect(await underEvent(inherited.body)).toBe(true)
  })

  it('says which running an inherited comment was written about', async () => {
    /* Otherwise the page of the 2027 race carries a paragraph about the 2024
       one with nothing to say so, and a reader takes last year's startni paket
       for this year's promise. */
    const events = await loadResource<BtlEvent[]>('events')
    const comments = await loadResource<EventComment[]>('comments')
    const inherited = must(
      comments.find((one) => events.some((event) => event.copiedFrom === one.eventId)),
      'a comment on an event some later edition was copied from',
    )
    const later = must(
      events.find((event) => event.copiedFrom === inherited.eventId),
      'the later edition',
    )
    const from = must(
      events.find((event) => event.id === inherited.eventId),
      'the edition it was written under',
    )

    renderAt(`/sr/kalendar/${later.slug}`, 'competitor', ME)

    const card = await theItem((one) => (one.textContent ?? '').includes(inherited.body), 'the inherited comment')

    expect(card).toHaveTextContent(`Izdanje ${from.date.slice(0, 4)}.`)
  })

  it('shows ten of them and grows by ten, rather than the whole of a long list', async () => {
    /* Ten before the first refill (owner, 11.08.2026). The generated data has
       six comments on its busiest event, so a longer list is stood up here: it
       is the length that is under test and not the data. */
    const real = globalThis.fetch
    const held = await eventAt(EVENT)
    const many = Array.from({ length: 23 }, (_, at) => ({
      id: at + 1,
      eventId: held.id,
      memberNumber: '000007',
      who: 'Neko Nekić',
      date: `2010-05-${String(10 + (at % 20)).padStart(2, '0')}`,
      rating: { organisation: 4, value: 4, ambience: 4 },
      body: `Komentar broj ${String(at + 1)}.`,
    }))

    /* `init` forwarded on the fallthrough as a matter of course now - see the note
       on the same shape earlier in this file - though nothing this test renders
       posts anything. */
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).replace(/\?lang=[a-z]+$/, '').endsWith('/api/comments')
        ? new Response(JSON.stringify(many), { status: 200 })
        : real(input, init))

    const user = setupUser()
    renderAt(`/sr/kalendar/${EVENT}`, 'competitor', ME)

    const list = await screen.findByRole('list', { name: 'Komentari' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(10)
    /* Kept for the keyboard and a screen reader, and dressed to be seen only with the focus on it
       (`LoadMore`'s `buttonOnFocusOnly`; the rule itself is held in `components/loadMore.test.tsx`). */
    expect(screen.getByRole('button', { name: 'Učitaj još komentara' })).toHaveClass(
      'load-more__button--on-focus',
    )

    await user.click(screen.getByRole('button', { name: 'Učitaj još komentara' }))
    expect(within(list).getAllByRole('listitem')).toHaveLength(20)
    /* Said after a step, with no number in it. */
    expect(screen.getAllByRole('status').map((one) => one.textContent)).toContain('Učitano još komentara.')

    await user.click(screen.getByRole('button', { name: 'Učitaj još komentara' }))
    expect(within(list).getAllByRole('listitem')).toHaveLength(23)
    /* NOTHING COUNTED, SEEN OR SPOKEN (owner, PDL P6, 20.10.2026: „Treba da bude infinite scroll. Dakle
       brise se sve to na dnu", and „Čitač ekrana ne čuje brojanje"): the end is said in words with no
       number in them, and said to a screen reader only (`endShown`), and the button is gone. */
    const end = screen.getByText('Nema više komentara.')

    expect(end).toHaveClass('visually-hidden')
    expect(screen.queryByRole('button', { name: 'Učitaj još komentara' })).toBeNull()
    expect(screen.queryByText(/sav sadržaj|Prikazano/)).toBeNull()

    globalThis.fetch = real
  })

  it('stands the overall mark beside the name of the race, and nowhere else', async () => {
    /* One place, by the owner's word (11.08.2026). It used to stand over the
       list of comments; asked of the head of the page, a mark that stayed down
       there would be missing here, and asked of the whole document a mark drawn
       twice would pass. */
    renderAt(`/sr/kalendar/${EVENT}`, 'competitor', ME)

    const head = must(
      (await screen.findByRole('heading', { level: 1, name: 'Fruškogorski maraton' })).closest(
        'header',
      ),
      'the head of the page',
    )

    await waitFor(() => {
      expect(head.querySelectorAll('.comments__mark')).toHaveLength(1)
    })

    /* And nowhere else on the page: it used to stand over the list of comments
       as well, and asked of the whole document a mark drawn twice would pass. */
    expect(document.querySelectorAll('.comments__mark')).toHaveLength(1)
  })

  it('is the average of every running of the race, not of this one and not the best of them', async () => {
    /* Three claims in one number, and the figure is the only place any of them
       can be read: that it counts the earlier editions (a race rated for
       fifteen years does not start from nothing because this year is a copy
       with an id of its own), that it is a mean and not a maximum, and that the
       count beside it says how many went into it.

       Worked out here from the record rather than written down, so the day a
       comment is added to the fixture this says what the screen says. */
    const events = await loadResource<BtlEvent[]>('events')
    const comments = await loadResource<EventComment[]>('comments')
    const inherited = must(
      comments.find((one) => events.some((event) => event.copiedFrom === one.eventId)),
      'a comment on an event some later edition was copied from',
    )
    const later = must(
      events.find((event) => event.copiedFrom === inherited.eventId),
      'the later edition',
    )

    const counted = comments.filter(
      (one) => (one.eventId === later.id || one.eventId === inherited.eventId) && rated(one.rating),
    )
    const mean = counted.reduce((so, one) => so + overall(one.rating), 0) / counted.length
    const highest = Math.max(...counted.map((one) => overall(one.rating)))

    /* The two must differ, or the mean and the maximum are the same number and
       this proves nothing about which of them is drawn. */
    expect(counted.length).toBeGreaterThan(1)
    expect(mean).not.toBeCloseTo(highest, 2)

    renderAt(`/sr/kalendar/${later.slug}`, 'competitor', ME)

    await screen.findByRole('heading', { level: 1 })

    const said = (value: number) => value.toFixed(1).replace('.', ',')

    expect(await screen.findByText(said(mean))).toBeVisible()
    expect(screen.queryByText(said(highest))).toBeNull()
    expect(screen.getByText(`iz ${String(counted.length)} ocene`)).toBeVisible()

    /* And the stars beside it, drawn to that number: they are the picture of
       it, and a figure with no picture is half of what was asked for. */
    const mark = must(document.querySelector<HTMLElement>('.comments__mark'), 'the mark')

    expect(within(mark).getByRole('img', { hidden: true })).toBeVisible()
  })

  it('starts the list again when the reader walks to another race', async () => {
    /* How far a list has grown belongs to the list, and a different race is a
       different list. React keeps a component across a change of address, so
       without a key the next race opened grown to wherever the last one was
       left: twenty six shown, no button, and the foot claiming that was all of
       them. */
    const real = globalThis.fetch
    const many = (eventId: number, howMany: number, from: number) =>
      Array.from({ length: howMany }, (_, at) => ({
        id: eventId * 1000 + at,
        eventId,
        memberNumber: '000007',
        who: 'Neko Nekić',
        date: `2010-05-${String(10 + (at % 20)).padStart(2, '0')}`,
        rating: { organisation: 4, value: 4, ambience: 4 },
        body: `Komentar ${String(from + at)}.`,
      }))

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).replace(/\?lang=[a-z]+$/, '').endsWith('/api/comments')
        ? new Response(
            JSON.stringify([
              ...many((await eventAt(EVENT)).id, 23, 1),
              ...many((await eventAt('ironman-70-3-st-polten-2010')).id, 14, 100),
            ]),
            { status: 200 },
          )
        : real(input, init))

    try {
      const user = setupUser()
      const { router } = renderAt(`/sr/kalendar/${EVENT}`, 'competitor', ME)

      const list = await screen.findByRole('list', { name: 'Komentari' })
      await user.click(screen.getByRole('button', { name: 'Učitaj još komentara' }))
      expect(within(list).getAllByRole('listitem')).toHaveLength(20)

      await router.navigate('/sr/kalendar/ironman-70-3-st-polten-2010')

      /* Waited for a comment that belongs to the other race: the list of the one
         being left is still on screen for a beat, and asked too early this
         counts the old one and passes whatever the key does. Its own words and
         not its heading, because the heading arrives before the comments do,
         and any of them rather than the first: the list is newest first and the
         first written is the last shown. */
      await screen.findByRole(
        'heading',
        { level: 1, name: 'Ironman 70.3 - St Polten' },
        /* Longer than the default, because this waits for a second screen and
           its data behind a suite that is measuring its own coverage. */
        { timeout: 5000 },
      )

      /* Counted once the list belongs to the other race, which is what the
         second half of the count says: fourteen there, ten of them shown. */
      await waitFor(() => {
        const drawn = within(screen.getByRole('list', { name: 'Komentari' })).getAllByRole(
          'listitem',
        )

        expect(drawn).toHaveLength(10)
        expect(must(drawn[0], 'the newest of them').textContent).toContain('Komentar 1')
      })

      expect(screen.getByRole('button', { name: 'Učitaj još komentara' })).toBeVisible()
    } finally {
      globalThis.fetch = real
    }
  })

  it('shows no overall mark for an event whose only comment carries none', async () => {
    /* The mark over the list is an average of the comments that carry one. A
       comment written before the ratings existed carries none (types.ts), and
       an event holding only that one has nothing to average: what it shows is
       no mark at all rather than a mark of nought, which would be a claim
       nobody made (owner, 11.08.2026). */
    const user = setupUser()
    const { router } = renderAt('/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari', 'superadmin')

    const queue = await loadResource<PendingItem[]>('verification')
    const bare = must(
      queue.find(
        (one) =>
          one.queue === 'comments' &&
          one.subjectId !== '' &&
          one.rating.organisation === 0 &&
          one.rating.value === 0 &&
          one.rating.ambience === 0,
      ),
      'a waiting comment with no marks',
    )

    await user.click(within(await cardFor(bare.body)).getByRole('button', { name: 'Odobri' }))

    const event = await eventWithId(bare.subjectId)
    await router.navigate(`/sr/kalendar/${event.slug}`)

    /* The comment is under the event, and there is no figure over it. */
    expect(await underEvent(bare.body)).toBe(true)
    expect(document.querySelector('.comments__mark')).toBeNull()
  })

  it('draws each of the three marks under its own name, not one under all three', async () => {
    /* Read off the record, and off a comment whose three marks differ: given the
       same mark three times, a queue drawing the organisation under all three
       names is indistinguishable from one drawing them right. */
    renderAt('/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari', 'superadmin')

    const queue = await loadResource<PendingItem[]>('verification')
    const mixed = must(
      queue.find(
        (one) =>
          one.queue === 'comments' &&
          new Set([one.rating.organisation, one.rating.value, one.rating.ambience]).size > 1,
      ),
      'a comment whose marks are not all the same',
    )

    const card = await cardFor(mixed.body)

    for (const [mark, name] of [
      ['organisation', 'Organizacija'],
      ['value', 'Vrednost za novac'],
      ['ambience', 'Staza'],
    ] as const) {
      expect(
        within(card).getByRole('img', { name: `${name}: ${mixed.rating[mark]} od 5` }),
      ).toBeInTheDocument()
    }
  })

  it('carries a rating from the form all the way under its event', async () => {
    /* The one path nothing followed end to end: the form writes the id of the
       event beside the name, and without it an approved rating is published
       under no event at all and disappears with nothing saying so. */
    const user = setupUser()
    /* On a day this case names, because the card below is read for the date it
       keeps and that date is the day the rating was written. Left to the
       machine, the walk compared one reading of the clock with another and
       agreed with itself whatever either said. */
    const { router } = await startFromTheQueue(THE_DAY_IT_WAS_WRITTEN)

    await screen.findByRole('radiogroup', { name: 'Organizacija' })
    await user.type(screen.getByLabelText(/^Komentar/), 'Prva trka u sezoni i dobro postavljena.')
    await rateAll(user, 4)
    await user.click(screen.getByRole('button', { name: 'Pošalji' }))
    await screen.findByText('Ocena je poslata, a komentar će se uskoro pojaviti.')

    /* The moderator half of this same superadmin, with the queue held from before the
       rating - see `startFromTheQueue`. */
    await router.navigate('/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari')

    const mineHere = await cardFor('Prva trka u sezoni i dobro postavljena.')
    const me = must(
      (await loadResource<Competitor[]>('competitors')).find((one) => one.memberNumber === ME),
      'the member who wrote it',
    )

    /* The name as it was on the day, which is what the queue shows the
       moderator and what the card keeps after that member leaves the league
       (types.ts, `who`). Held here because the event page reads it off the
       record instead while the member is still there, so a name left blank by
       the form is invisible on the only screen that would show it. */
    expect(
      within(mineHere).getByText(new RegExp(`^${me.firstName} ${me.lastName} · ${ME} · `)),
    ).toBeInTheDocument()
    /* And the marks the moderator is deciding about, so what is approved here
       can be compared with what appears under the event. */
    for (const mark of ['Organizacija', 'Vrednost za novac', 'Staza']) {
      expect(within(mineHere).getByRole('img', { name: `${mark}: 4 od 5` })).toBeInTheDocument()
    }

    await user.click(within(mineHere).getByRole('button', { name: 'Odobri' }))

    await router.navigate(`/sr/kalendar/${EVENT}`)

    expect(await underEvent('Prva trka u sezoni i dobro postavljena.')).toBe(true)

    /* Not only that it arrived, but whose it is and when. The form fills four
       things in beside the marks, and three of them were leaving the card blank
       without anything noticing: the member number is what the portrait and the
       link are looked up by, the name is what the card says after that member
       leaves the league, and the date is the day it was written. */
    const card = must(
      within(screen.getByRole('list', { name: 'Komentari' }))
        .getAllByRole('listitem')
        .find((one) => (one.textContent ?? '').includes('Prva trka u sezoni')),
      'the comment that was just published',
    )
    const mine = within(card).getByRole('link', { name: `${me.firstName} ${me.lastName}` })

    /* The address carries the name behind the number now (PDL P11). Spelt out of
       the name on the card rather than out of `addressOf`, which is the thing
       being checked: comparing a link against the function that built it passes
       even when that function has stopped putting the name in at all. `slugify`
       is the rulebook's, not this module's. */
    expect(mine).toHaveAttribute(
      'href',
      `/sr/takmicar/${me.memberNumber}-${slugify(`${me.firstName} ${me.lastName}`)}`,
    )
    /* The year of the day this case was read as. The day itself is written by
       the screen through Intl, and repeating that here would be the source
       assessing itself; the year is enough to tell the day it was written from
       the day the event was run, which is the thing that was going unwritten.
       Read off the machine until 21.09.2026, which made the card and the check
       two readings of one clock that could never disagree. */
    expect(card.textContent).toContain(THE_DAY_IT_WAS_WRITTEN.slice(0, 4))

    /* And the marks themselves, which is what the whole walk is about and was
       the one thing it did not check: four given, four approved, four drawn.
       Anything published in their place passed every test there was. */
    for (const mark of ['Organizacija', 'Vrednost za novac', 'Staza']) {
      expect(within(card).getByRole('img', { name: `${mark}: 4 od 5` })).toBeInTheDocument()
    }
    expect(card.textContent).toContain('Ukupna ocena: 4')
  })

  /* The number is written in the reader's language, not in the one the portal
     was built in. Held on the queue and on the event both, because each formats
     its own and a hardcoded 'sr' in either reads 4,7 to somebody on /en. */
  it('writes the overall mark in the language the page is read in', async () => {
    const { router } = renderAt('/en/administracija/dogadjaji?prikaz=akcija&vrsta=komentari', 'superadmin')

    const waiting = await cardFor('Organizacija na nivou')
    expect(within(waiting).getByText('4.7')).toBeInTheDocument()
    expect(within(waiting).queryByText('4,7')).toBeNull()

    await router.navigate(`/en/kalendar/${EVENT}`)

    /* Read off the whole list rather than off one node: the mark stands in the
       same sentence as the word for it, so it is not a text node of its own. */
    const list = await screen.findByRole('list', { name: /Komentari|Comments/ })
    expect(list.textContent).toMatch(/\d\.\d/)
    expect(list.textContent).not.toMatch(/\d,\d/)

    /* The day the comment was written, the same way. The Serbian date of kom-1
       is "8. 5. 2010." and the English one is "8 May 2010": one string cannot
       be both, so either spelling proves which language did the writing. */
    expect(list.textContent).toContain('8 May 2010')
    expect(list.textContent).not.toContain('8. 5. 2010.')
  })

  /*
   * „PUBLISHES NOTHING FROM THE QUEUES THAT ARE NOT ABOUT COMMENTS" stood here and was
   * DELETED on 24.09.2026, on the wrong reading that no queue's `subjectId` names a real,
   * navigable event any more once the schedule tab left (PDL P10a). Review of PR 363
   * measured the opposite: a `teamEdit` item's `subjectId` is a real team id (teams.json,
   * 1..4) and `events.json` carries ids in the same range, so the very case below is
   * still writable, and `queue.id === 'comments'` swapped for `true` left the whole
   * frontend package green, 3030/3030, while it stood deleted - a regression nothing
   * would have seen. Rewritten rather than restored, and again on 20.10.2026 when the copy
   * of a let-out comment the session used to keep was removed (`data/useResource.ts`,
   * `useComments`): what an approval on the queue of comments now does is drop the held
   * `comments` answer so the event page asks the server again, and what is held here is that
   * an approval on a queue that is not about comments leaves that answer where it was. The
   * condition is `queue.id === 'comments'` and nothing else holds it.
   */
  it('leaves the comments the page holds alone when a team edit is approved', async () => {
    const teamEdit: PendingItem = {
      id: 'ver-team-edit-1',
      queue: 'teams',
      kind: 'teamEdit',
      date: '2026-07-01',
      // Team 1, „Dunavski trkači", administered by 000001 (teams.json,
      // competitors.json): the one pair `teamProposal.ts`'s own `refusal`
      // accepts for a change, so approval is not itself refused first. Team 1
      // is also `EVENT` above by coincidence of range, not of kind - a team
      // edit's subjectId lands on a REAL, navigable event either way.
      memberNumber: '000001',
      who: 'Vladan Đurišić',
      subject: 'Dunavski trkači',
      subjectId: '1',
      body: '',
      picture: '',
      crop: { x: 0.5, y: 0.5, size: 1 },
      photoId: null,
      currentDate: '',
      proposedDate: '',
      rating: { organisation: 0, value: 0, ambience: 0 },
      email: '',
      city: 'Novi Sad',
      country: 'RS',
    }
    const served = globalThis.fetch

    /* `init` IS PASSED ON, and that is not tidiness. Since 26.09.2026 approving a
       card is a `POST` to `/api/verification/{id}/decision` and the stub underneath
       answers it by looking at the VERB (`test/setup.ts`). Dropped here, as it was,
       the decision arrived as a bare GET, met the 404 that stub ends on, and the
       card stayed in the queue - so the `waitFor` below waited for something that
       was never going to happen and the case timed out instead of failing. */
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith('/api/verification')
        ? new Response(JSON.stringify([teamEdit]), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        : served(input, init))

    try {
      const user = setupUser()

      /* THE EDIT IS DECIDED IN ITS WINDOW on the screen „Timovi” (phase 3: the queue „Novi timovi” is gone), the same card
         with the same button, which `PendingQueue` draws for the one item. */
      renderAt('/sr/administracija/timovi', 'superadmin')

      /* Held first, so that its staying is something this case can see: an answer that was
         never held is absent whether or not the approval dropped it. */
      await loadResource<EventComment[]>('comments')
      expect(arrivedResource('comments')).toBeDefined()

      await user.click(await screen.findByRole('button', { name: /^Odobri izmenu/ }))
      await user.click(within(await screen.findByRole('dialog', { name: 'Izmena tima: Dunavski trkači' })).getByRole('button', { name: /^Odobri/ }))

      /* The decision itself still has to land - a window closed after the last item is the only sign this test would
         otherwise have that anything happened at all - before the absence beside it means something. */
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(arrivedResource('comments')).toBeDefined()
    } finally {
      globalThis.fetch = served
    }
  })

  it('stays off the portal when it is deleted rather than approved', async () => {
    const user = setupUser()
    const { router } = renderAt('/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari', 'superadmin')

    const queue = await loadResource<PendingItem[]>('verification')
    const sent = must(
      queue.find((one) => one.queue === 'comments' && one.subjectId !== '' && one.body !== ''),
      'a waiting comment with words in it',
    )

    /* A comment is deleted rather than sent back (PDL P22), so the decision on
       it is the other one, and the other one must not publish. */
    /* Deleting asks for a note since 06.08.2026, which may be left empty, so it
       is two presses rather than one. */
    await user.click(
      within(await cardFor(sent.body)).getByRole('button', { name: /^Obriši: / }),
    )
    await user.click(screen.getByRole('button', { name: 'Obriši komentar' }))
    await router.navigate(`/sr/kalendar/${(await eventWithId(sent.subjectId)).slug}`)

    expect(await underEvent(sent.body)).toBe(false)
  })

  it('appears under its event once it is approved, and not before', async () => {
    const user = setupUser()
    const { router } = renderAt('/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari', 'superadmin')

    /* Read out of the record, so what is looked for under the event is the very
       comment that was approved rather than any comment at all. */
    const queue = await loadResource<PendingItem[]>('verification')
    const sent = must(
      queue.find((one) => one.queue === 'comments' && one.subjectId !== '' && one.body !== ''),
      'a waiting comment with words in it',
    )

    /* Absent first, which is the half the name of this test promises and the
       half nothing was holding: the event page reads the queue now, so the only
       thing keeping a waiting comment off the portal is that one word
       "approved". Read the other way round, or read as "decided", every waiting
       comment publishes itself, including the one in the fixture offering a
       discount for a referral link. */
    await router.navigate(`/sr/kalendar/${(await eventWithId(sent.subjectId)).slug}`)

    expect(await underEvent(sent.body)).toBe(false)

    /* Back to the queue, and the card found again: the one caught before the
       detour is a node two navigations have since taken down, and clicking it
       does nothing at all while looking exactly like a click. */
    await router.navigate('/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari')
    await user.click(within(await cardFor(sent.body)).getByRole('button', { name: 'Odobri' }))

    /* Approving is what publishes it. Until this it wrote a decision into the
       session and the event page went on showing what the file carried, so a
       moderator approved a comment and nothing appeared anywhere. */
    await router.navigate(`/sr/kalendar/${(await eventWithId(sent.subjectId)).slug}`)

    expect(await underEvent(sent.body)).toBe(true)
  })
})

/* AN APPROVED RATING IS THE ONE RATING THE MEMBER HAS ON THAT EVENT (PDL, 19.10.2026: „Jedna ocena po
 * članu po događaju; nova zamenjuje staru"), AND THE EVENT PAGE SHOWS WHAT THE SERVER HOLDS.
 *
 * Measured on QA on 20.10.2026: a moderator approved a rating, opened the event in the same visit and
 * saw two identical ratings by one member, one dated 19.10 and one 20.10. The database held one. The
 * second was a copy the queue drew into the session (`publish`), numbered by the card and dated by
 * the card, laid beside the list the event page had already read and still held, because approving
 * never dropped it. Every case below holds that list FIRST (`seenBefore`): a page that has not read
 * the comments before the approval reads them after it, and a copy kept in the session cannot be told
 * from the server's answer.
 *
 * Members and events are the generated file's own: 000007 has a rating on event 1 and another on
 * event 1120, 000020 has one on event 2 and none on event 1, and 000021 and the others have theirs on
 * event 1 beside him. */
describe('an approved rating on an event', () => {
  const STRAHINJA = { memberNumber: '000007', who: 'Strahinja Vukićević' }
  const SLOBODAN = { memberNumber: '000020', who: 'Slobodan Ristić' }
  const THE_OLD_WORDS = 'Odlična organizacija, staza je bila jasno obeležena'
  const NEW_WORDS = 'Ove godine slabije nego pre dve godine.'
  const NEW_MARKS = { organisation: 3, value: 3, ambience: 2 }

  /** Every rating drawn under the event, as the words on it, once the list has settled. */
  async function ratingsUnder(): Promise<string[]> {
    await underEvent('')

    return within(screen.getByRole('list', { name: 'Komentari' }))
      .getAllByRole('listitem')
      .map((one) => one.textContent ?? '')
  }

  /** The overall mark of the event as the head of the page says it: the figure and what it is out of. */
  function theMark(): { figure: string; of: string } {
    return {
      figure: must(document.querySelector('.comments__mark-figure'), 'the figure').textContent ?? '',
      of: must(document.querySelector('.comments__mark-count'), 'what it is out of').textContent ?? '',
    }
  }

  /** What the figure says for these ratings, worked out the way the page works it out. */
  const meanOf = (ratings: { rating: EventComment['rating'] }[]) => {
    const marked = ratings.filter((one) => rated(one.rating))

    return (marked.reduce((so, one) => so + overall(one.rating), 0) / marked.length)
      .toFixed(1)
      .replace('.', ',')
  }

  /**
   * Holds the event page, then decides the card from the queue, then reads the event page again, in
   * the one visit: the walk the owner took on QA.
   *
   * @returns the ratings of the event as the server held them before the decision, and what the page
   *   showed before and after it
   */
  async function decide(card: ReturnType<typeof aWaitingRating>, how: 'approve' | 'delete') {
    queue?.stop()
    queue = fakeQueue([card])

    const user = setupUser()
    const { router } = renderAt('/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari', 'superadmin')
    const held = (await loadResource<EventComment[]>('comments')).filter(
      (one) => one.eventId === Number(card.subjectId),
    )

    await router.navigate(`/sr/kalendar/${EVENT}`)

    const seenBefore = await ratingsUnder()
    const markBefore = theMark()

    await router.navigate('/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari')

    const waiting = await cardFor(card.body)

    if (how === 'approve') {
      await user.click(within(waiting).getByRole('button', { name: 'Odobri' }))
    } else {
      await user.click(within(waiting).getByRole('button', { name: /^Obriši: / }))
      await user.click(screen.getByRole('button', { name: 'Obriši komentar' }))
    }

    /* The card leaving is the sign the decision went through: nothing is read before it has. */
    await waitFor(() => expect(screen.queryByText(card.body)).toBeNull())
    await router.navigate(`/sr/kalendar/${EVENT}`)

    return { held, seenBefore, markBefore, seenAfter: await ratingsUnder(), markAfter: theMark(), router }
  }

  it('is the only rating its member has on the event once it is approved, and the older one is gone', async () => {
    const card = aWaitingRating(800001, STRAHINJA, 1, NEW_WORDS, NEW_MARKS)
    const { held, seenBefore, seenAfter, markBefore, markAfter } = await decide(card, 'approve')

    /* The positive control: he HAD one, drawn, with the words the file carries. */
    expect(seenBefore.filter((one) => one.includes(STRAHINJA.who))).toHaveLength(1)
    expect(seenBefore.join('\n')).toContain(THE_OLD_WORDS)
    expect(markBefore).toEqual({ figure: meanOf(held), of: 'iz 4 ocene' })

    /* Afterwards: one, and it is the new one. */
    const his = seenAfter.filter((one) => one.includes(STRAHINJA.who))

    expect(his).toHaveLength(1)
    expect(his[0]).toContain(NEW_WORDS)
    expect(seenAfter.join('\n')).not.toContain(THE_OLD_WORDS)

    /* Nobody else's moved: the same number of ratings, and every other member's still there. */
    expect(seenAfter).toHaveLength(seenBefore.length)

    for (const other of held.filter((one) => one.memberNumber !== STRAHINJA.memberNumber)) {
      expect(
        seenAfter.some((one) => one.includes(other.who)),
        other.who,
      ).toBe(true)
    }

    /* And the overall mark is worked out over that: four ratings, the new one in place of the old. */
    const worked = [
      ...held.filter((one) => one.memberNumber !== STRAHINJA.memberNumber),
      { rating: NEW_MARKS },
    ]

    expect(markAfter).toEqual({ figure: meanOf(worked), of: 'iz 4 ocene' })
    expect(markAfter.figure).not.toBe(markBefore.figure)
  })

  it('leaves the rating the same member has on another event where it was', async () => {
    const card = aWaitingRating(800002, STRAHINJA, 1, NEW_WORDS, NEW_MARKS)
    const { router } = await decide(card, 'approve')

    await router.navigate('/sr/kalendar/sidski-novogodisnji-maraton-2027')
    await screen.findByRole('heading', { level: 1, name: 'Šidski novogodišnji maraton' })

    expect((await ratingsUnder()).join('\n')).toContain('Komentar sa ranijeg izdanja')
  })

  it('adds a rating where its member has none on the event, and takes nobody else away', async () => {
    const card = aWaitingRating(800003, SLOBODAN, 1, NEW_WORDS, NEW_MARKS)
    const { held, seenBefore, seenAfter, markAfter, router } = await decide(card, 'approve')

    expect(seenBefore.some((one) => one.includes(SLOBODAN.who))).toBe(false)
    expect(seenAfter).toHaveLength(seenBefore.length + 1)
    expect(seenAfter.filter((one) => one.includes(SLOBODAN.who))).toHaveLength(1)
    expect(markAfter).toEqual({
      figure: meanOf([...held, { rating: NEW_MARKS }]),
      of: 'iz 5 ocena',
    })

    /* His rating on the other event is his, and stays. */
    await router.navigate('/sr/kalendar/ironman-70-3-st-polten-2010')
    await screen.findByRole('heading', { level: 1, name: /Ironman 70\.3/ })

    expect((await ratingsUnder()).join('\n')).toContain('Lepa trka, ali startni paket')
  })

  it('keeps what the page holds when the route refuses the approval, which changed nothing', async () => {
    /* The comments are asked for again only because the server's answer changed, and a refusal
       changed nothing: dropping them over it is a screen throwing away an answer it still has
       every reason to trust (the same reason `verification` is dropped only on `done > 0`). */
    queue?.stop()

    /* The refusing server stands IN FRONT of the one that remembers, and is taken down first. */
    const inner = fakeQueue([aWaitingRating(800005, STRAHINJA, 1, NEW_WORDS, NEW_MARKS)])
    const refusing = serverThat((path, init) =>
      init?.method === 'POST' && path.endsWith('/decision')
        ? refused('O stavci je već odlučeno.', 409)
        : null,
    )

    queue = {
      asked: refusing.asked,
      stop: () => {
        refusing.stop()
        inner.stop()
      },
    }

    const user = setupUser()

    renderAt('/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari', 'superadmin')

    await loadResource<EventComment[]>('comments')

    await user.click(within(await cardFor(NEW_WORDS)).getByRole('button', { name: 'Odobri' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('O stavci je već odlučeno.')
    expect(arrivedResource('comments')).toBeDefined()
  })

  it('changes nothing for a member whose waiting rating is deleted instead of approved', async () => {
    const card = aWaitingRating(800004, STRAHINJA, 1, NEW_WORDS, NEW_MARKS)
    const { seenBefore, seenAfter, markBefore, markAfter } = await decide(card, 'delete')

    expect(seenAfter).toEqual(seenBefore)
    expect(seenAfter.join('\n')).toContain(THE_OLD_WORDS)
    expect(seenAfter.join('\n')).not.toContain(NEW_WORDS)
    expect(markAfter).toEqual(markBefore)
  })
})

describe('what an event nobody has run yet offers', () => {
  /* The rule is PDL P9: a date in the future is refused. It was kept by hiding
     the two links, which keeps nothing, so each half is held separately: the row
     does not offer them, and the screens behind them refuse. */
  it('offers neither of the two forms in the row', async () => {
    renderAt(`/sr/kalendar/${AHEAD}`, 'competitor', ME, undefined, BEFORE_AHEAD)

    await screen.findByRole('heading', { level: 1 })

    expect(screen.queryByRole('link', { name: 'Oceni događaj' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Prijavi rezultat' })).toBeNull()
  })

  it('refuses the rating at its own address', async () => {
    renderAt(`/sr/kalendar/${AHEAD}/ocena`, 'competitor', ME, undefined, BEFORE_AHEAD)

    expect(await screen.findByRole('heading', { name: 'Ovaj događaj još nije održan' }))
      .toBeVisible()
    expect(screen.queryByRole('radiogroup', { name: /Organizacija/ })).toBeNull()
  })

  it('refuses the report of a result at its own address', async () => {
    renderAt(`/sr/kalendar/${AHEAD}/prijava`, 'competitor', ME, undefined, BEFORE_AHEAD)

    expect(await screen.findByRole('heading', { name: 'Ovaj događaj još nije održan' }))
      .toBeVisible()
    expect(screen.queryByLabelText(/^Trka/)).toBeNull()
  })

  /* The boundary itself. PDL P9 refuses a date in the future and says nothing
     against the day of the race, and a rating is given on the way home from it:
     that is the whole difference between `>` and `>=` here, and it is a
     difference no test would otherwise see. */
  it('offers the result on the day the race is run, and the rating only after it', async () => {
    /* The boundary the date draws is open on the day itself: a result is
       reported on the way home. The rating is not offered beside it, because a
       rating belongs to somebody with a result on the event and on the day of
       the race nobody has one yet (owner, 11.08.2026). It opens when the result
       is in. */
    renderAt(`/sr/kalendar/${AHEAD}`, 'competitor', ME, undefined, AHEAD_DAY)

    /* On the lane of the race, rather than over them all (owner, 23.08.2026). */
    const table = await findTheLanes()

    expect((await within(table).findAllByRole('link', { name: /^Unesi rezultat/ })).length)
      .toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: 'Oceni događaj' })).toBeNull()
  })

  it('says nothing about comments at all, not even that there are none', async () => {
    /* The sentence saying there are none would stand on the whole of next
       season's calendar and would mean only "not yet", which is the reason the
       results above it are silent there too (EventDetail.tsx).

       Walked from an event that has been run, so the absence is read after the
       comments have arrived: the section is drawn inside a Resource, and asked
       for the moment the name of the event appears it is not there yet on any
       screen at all. */
    const { router } = renderAt(
      `/sr/kalendar/${EVENT}`,
      'competitor',
      ME,
      undefined,
      BEFORE_AHEAD,
    )

    expect(await screen.findByRole('heading', { name: 'Komentari' })).toBeVisible()

    await router.navigate(`/sr/kalendar/${AHEAD_EMPTY}`)
    await screen.findByRole('heading', { level: 1, name: AHEAD_EMPTY_NAME })

    expect(screen.queryByRole('heading', { name: 'Komentari' })).toBeNull()
    expect(screen.queryByText('Za ovaj događaj još nema komentara.')).toBeNull()
  })

  it('keeps the comments of an event that has been moved onto a later date', async () => {
    /* Approving a change of date moves an event and its races (types.ts,
       `subjectId`), so a race that has been run can carry tomorrow's date. What
       is suppressed before a race is the sentence saying there are none, never
       a comment somebody wrote: hiding those would take them off the portal
       with nothing anywhere saying why. */
    const comments = await loadResource<EventComment[]>('comments')
    const ahead = await eventAt(AHEAD)
    const moved = must(
      comments.find((one) => one.eventId === ahead.id),
      'a comment on an event dated ahead of the day it is read on',
    )

    renderAt(`/sr/kalendar/${AHEAD}`, 'competitor', ME, undefined, BEFORE_AHEAD)

    expect(await screen.findByRole('heading', { name: 'Komentari' })).toBeVisible()
    expect(screen.getByText(moved.body)).toBeVisible()
  })

  it('stops saying the race has not been run, from the day it is', async () => {
    /* The boundary between `>` and `>=`, which is a difference no other test
       would see. What stands in the way from that day on is the other rule and
       not this one: the rating belongs to whoever has a result on the event
       (owner, 11.08.2026), and on the day of the race nobody has one. */
    renderAt(`/sr/kalendar/${AHEAD}/ocena`, 'competitor', ME, undefined, AHEAD_DAY)

    expect(
      await screen.findByRole('heading', { name: 'Ovaj događaj ocenjuju oni koji su ga istrčali' }),
    ).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Ovaj događaj još nije održan' })).toBeNull()
  })

  it('says there are none from the day the race is run', async () => {
    /* The one nobody has commented on: AHEAD carries a comment, which is the
       other case a few lines down. */
    renderAt(`/sr/kalendar/${AHEAD_EMPTY}`, 'competitor', ME, undefined, '2027-01-30')

    expect(await screen.findByRole('heading', { name: 'Komentari' })).toBeVisible()
    expect(
      await screen.findByText('Za ovaj događaj još nema komentara.'),
    ).toBeVisible()
  })

  it('takes a reported result on the day the race is run', async () => {
    /* Walked from the row of the race, which is the only way in and the only
       thing that knows the address. */
    const user = setupUser()

    renderAt(`/sr/kalendar/${AHEAD}`, 'competitor', ME, undefined, AHEAD_DAY)

    const table = await findTheLanes()

    await user.click(
      first(await within(table).findAllByRole('link', { name: /^Unesi rezultat/ })),
    )

    expect(await screen.findByLabelText(/Sati/)).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Ovaj događaj još nije održan' })).toBeNull()
  })

  /* And the other half of the row: somebody who runs the portal but is not a
     member of the league has nothing to report and nothing to rate. Held because
     the whole condition could be deleted with the rest of the suite still
     green: the visitor case is answered earlier, by the row drawing nothing at
     all.

     SINCE 19.10.2026 HE ENTERS RESULTS FOR OTHERS FROM THE SAME ROW, and nothing of his own: the
     superadmin holds the right that checks results, and „Unesi rezultat" opens the league's entry of
     several members (PDL P9, 18.10.2026, the owner: „UKOLIKO SAM ULOGOVAN KAO MODERATOR /
     ADMINISTRATOR ... Klikom na unesi rezultat, očekivano je da unosim rezultate za takmičare koje
     potvrđujem automatski"), never the member's own report. Rating is still not his. */
  it('offers him no rating and no report of his own, only the entry of results for others', async () => {
    renderAt(`/sr/kalendar/${EVENT}`, 'superadmin')

    /* The row is there: an administrator has the three buttons that change an
       event, so this is not the empty row a visitor gets. */
    expect(await screen.findByRole('button', { name: 'Kopiranje' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Oceni događaj' })).toBeNull()

    /* An event of several races asks which one, on the spot. */
    const several = screen.queryByRole('button', { name: 'Unesi rezultat' })

    if (several !== null) {
      fireEvent.click(several)
    }

    const ways = await screen.findAllByRole('link', { name: /^Unesi rezultat/ })

    expect(ways.length).toBeGreaterThan(0)
    expect(ways.map((one) => one.getAttribute('href') ?? '').filter((href) => !href.includes('/rezultati?trka=')))
      .toEqual([])
  })

  /* And a moderator who holds rights but not the one that checks results, and races for nobody:
     the row offers him nothing, because the server would answer him 404 (ADL A8). */
  it('offers a moderator without the right that checks results no way in', async () => {
    renderAt(`/sr/kalendar/${EVENT}`, 'moderator', null, moderatorWith(['entity:events']))

    expect(await screen.findByRole('button', { name: 'Kopiranje' })).toBeVisible()
    expect(screen.queryByRole('link', { name: /^Unesi rezultat/ })).toBeNull()
  })
})

describe('the comments under an event', () => {
  it('draws each one with its author, the day, and the marks it carries', async () => {
    renderAt(`/sr/kalendar/${EVENT}`, 'competitor', ME)

    /* Awaited by the first comment and not by the heading over it: the heading
       is drawn while the comments are still on their way, so waiting for it
       proves only that the section exists. */
    const first = await theItem((one) => (one.textContent ?? '').includes('8. maj 2010.'), 'a comment from the day of the race')

    /* The name leads to the profile, the way every name on the portal does
       (PDL P11). */
    expect(within(first).getByRole('link')).toHaveAttribute(
      'href',
      expect.stringContaining('/takmicar/'),
    )
    /* Three marks named, each with its own stars. */
    for (const mark of ['Organizacija', 'Vrednost za novac', 'Staza']) {
      expect(within(first).getByText(mark)).toBeInTheDocument()
    }
    /* And the overall, which is the average of the three, said as a figure with
       its name beside it rather than left to the stars alone. */
    expect(within(first).getByText('Ukupna ocena: 4,7')).toBeInTheDocument()
  })

  it('keeps a comment whose author is in no record at all, with no link', async () => {
    /* The number on the comment answers to nobody. It is not the case below and
       was standing in for it: there the member is in the record and is not to
       be linked to, which is a different question and was the one going wrong. */
    renderAt(`/sr/kalendar/${EVENT}`, 'competitor', ME)

    const gone = await theItem((one) => (one.textContent ?? '').includes('Nekadašnji član'), 'a comment by somebody in no record')

    expect(within(gone).queryByRole('link')).not.toBeInTheDocument()
  })

  it('keeps a comment whose author has left the league, with no link on the name', async () => {
    /* A member whose fee has run out has no visible profile (PDL P11), so the card must not
       link to one: it did, and the link led to "Ovog takmičara nema". What they wrote stays
       where it was published, under the name it was published with.

       **ON THE ANSWER THE SERVER GIVES AND NOT ON THE GENERATED FILE, SINCE 21.09.2026, AND
       THAT IS THE WHOLE OF THIS CASE.** It used to find such a member by reading `active` off
       the file. `/api/competitors` carries no such field and no such row (owner, 13.09.2026),
       so the question „has this author left the league" is now „is this author in the answer",
       and a case that went on reading the file would be measuring a fact the portal no longer
       has. `membersAsServed` is the one place that knows the file still carries both.

       The name comes off the COMMENT, which is the other half of the rule and the reason the
       card still says anything at all: the author's record is gone, so there is nothing else
       left to read a name from (owner, 06.08.2026). */
    const { lapsed, stop } = membersAsServed()

    try {
      const gone = first(lapsed)
      const comments = await loadResource<EventComment[]>('comments')
      const theirs = must(
        comments.find((one) => one.memberNumber === gone),
        'a comment by that member',
      )

      renderAt(`/sr/kalendar/${EVENT}`, 'competitor', ME)

      const card = await theItem((one) => (one.textContent ?? '').includes(theirs.body), 'that comment under the event')

      expect(within(card).getByText(theirs.who)).toBeInTheDocument()
      expect(within(card).queryByRole('link')).not.toBeInTheDocument()
    } finally {
      stop()
    }
  })

  it('says a comment from before the ratings carries no mark, all four times', async () => {
    /* Nought on all three is not a rating of nought (types.ts). The three marks
       already said "Bez ocene" and the overall beside them read "Ukupna ocena:
       0,0", which is the same card answering one question two ways. */
    renderAt(`/sr/kalendar/${EVENT}`, 'competitor', ME)

    const comments = await loadResource<EventComment[]>('comments')
    const ran = await eventAt(EVENT)
    const old = must(
      comments.find(
        (one) =>
          one.eventId === ran.id &&
          one.rating.organisation === 0 &&
          one.rating.value === 0 &&
          one.rating.ambience === 0,
      ),
      'a comment written before the ratings existed',
    )
    const card = await theItem((one) => (one.textContent ?? '').includes(old.body), 'that comment under the event')

    expect(within(card).getByText('Ukupna ocena: Bez ocene')).toBeInTheDocument()
    expect(card.textContent).not.toContain('Ukupna ocena: 0,0')
    /* And the three it is the average of, each said the same way. */
    expect(within(card).getAllByRole('img', { name: /: Bez ocene$/ })).toHaveLength(3)
    /* No stars for the overall either, where there is no overall to draw. */
    expect(
      within(card).queryAllByRole('img', { name: /^Ukupna ocena/, hidden: true }),
    ).toHaveLength(0)
  })

  it('withholds the overall where one of the three is missing, and keeps the rest', async () => {
    /* Two marks and a gap is not an average of three. Read as a rating it drew
       "Ukupna ocena: 3,0" beside a mark reading "Bez ocene", which is the card
       the form exists to refuse. What was given is still drawn. */
    renderAt(`/sr/kalendar/${EVENT}`, 'competitor', ME)

    const comments = await loadResource<EventComment[]>('comments')
    const ran = await eventAt(EVENT)
    const partial = must(
      comments.find(
        (one) =>
          one.eventId === ran.id &&
          !rated(one.rating) &&
          (one.rating.organisation > 0 || one.rating.value > 0 || one.rating.ambience > 0),
      ),
      'a comment missing one of the three marks',
    )
    const card = await theItem((one) => (one.textContent ?? '').includes(partial.body), 'that comment under the event')

    expect(within(card).getByText('Ukupna ocena: Bez ocene')).toBeInTheDocument()
    expect(
      within(card).getByRole('img', { name: `Organizacija: ${partial.rating.organisation} od 5` }),
    ).toBeInTheDocument()
    expect(within(card).getAllByRole('img', { name: /: Bez ocene$/ })).toHaveLength(1)

    /* And the picture, which said the opposite of the words beside it: drawn
       from the average whatever the record held, it filled three stars next to
       "Bez ocene". Read with `hidden`, because it is out of what is spoken. */
    expect(
      within(card).queryAllByRole('img', { name: /^Ukupna ocena/, hidden: true }),
    ).toHaveLength(0)
  })

  it('draws no empty paragraph where nobody wrote anything', async () => {
    /* The comment is optional, so a rating with no words is a card of marks and
       nothing else. Drawn unconditionally it is an empty paragraph: a gap under
       the marks that reads as something that failed to load. */
    renderAt(`/sr/kalendar/${EVENT}`, 'competitor', ME)

    const comments = await loadResource<EventComment[]>('comments')
    const ran = await eventAt(EVENT)
    const wordless = must(
      comments.find((one) => one.eventId === ran.id && one.body === ''),
      'a rating given with no words',
    )
    const card = await theItem((one) => (one.textContent ?? '').includes(wordless.who), 'that rating under the event')

    /* Read by what is on the card rather than by the class the paragraph wears:
       a card with no words has one paragraph, the day it was written, and a
       second empty one would be a second. */
    expect(paragraphsIn(card)).toEqual([wordless.who, formatDate(wordless.date, 'sr-Latn')])

    /* And the other side of it, so the check above is known to be looking at
       the right thing: a comment that does have words draws exactly one. */
    const spoken = must(
      comments.find((one) => one.eventId === ran.id && one.body !== ''),
      'a comment with words',
    )
    const said = await theItem((one) => (one.textContent ?? '').includes(spoken.body), 'that comment under the event')

    expect(paragraphsIn(said)).toEqual([
      whoOf(said),
      formatDate(spoken.date, 'sr-Latn'),
      spoken.body,
    ])
  })

  it('draws the portrait, the marks and the words, each of them', async () => {
    /* Every part the owner named (06.08.2026), because each is one line of
       markup and any one of them can go quietly: the portrait is a drawing with
       no text, the marks are pictures, and the body is a paragraph that is
       allowed to be empty. */
    renderAt(`/sr/kalendar/${EVENT}`, 'competitor', ME)

    const comments = await loadResource<EventComment[]>('comments')
    const here = must(
      comments.find((one) => one.body !== '' && one.rating.organisation > 0),
      'a comment with words and marks',
    )
    const card = await theItem((one) => (one.textContent ?? '').includes(here.body), 'that comment under the event')

    expect(within(card).getByText(here.who)).toBeInTheDocument()
    expect(within(card).getByText(here.body)).toBeInTheDocument()
    /* The face is a drawing and carries no name of its own, so it is looked for
       as the initials it draws. */
    expect(within(card).getByText(initialsOf(here.who))).toBeInTheDocument()

    for (const [mark, name] of [
      ['organisation', 'Organizacija'],
      ['value', 'Vrednost za novac'],
      ['ambience', 'Staza'],
    ] as const) {
      expect(
        within(card).getByRole('img', { name: `${name}: ${here.rating[mark]} od 5` }),
      ).toBeInTheDocument()
    }
  })

  it('draws the overall to the figure itself, and says the figure once', async () => {
    /* The stars beside the figure are hidden from a reader, which is right: the
       figure is the fact and hearing both is hearing one number twice. Hidden
       means no role, so this is the one thing on these screens read out of the
       markup rather than by role, and it is read because the alternative is a
       rounding nobody would notice: 4,7 drawn up is five filled stars saying
       what nobody gave, and 4,7 drawn down is four, saying less than the number
       beside it. The last star is cut across at the remainder (owner,
       11.08.2026).

       Read off the width of the cut, which is a number in the markup: jsdom
       computes no layout, so the drawing has to say in figures what it does in
       ink.

       `getByRole('img', { hidden: true })` would find it by role, but it would
       also find it if the `aria-hidden` came off, which is the other half of
       what this holds. */
    renderAt(`/sr/kalendar/${EVENT}`, 'competitor', ME)

    const comments = await loadResource<EventComment[]>('comments')
    const uneven = must(
      comments.find((one) => Number.isInteger(overall(one.rating)) === false),
      'a comment whose overall is not a whole number',
    )
    const card = await theItem((one) => (one.textContent ?? '').includes(uneven.who), 'that comment under the event')
    const mark = overall(uneven.rating)
    /* Named by the number it draws, written the way the portal writes numbers:
       the stars used to be drawn to the whole below the figure and said so, and
       now they say the figure. */
    const named = { name: `Ukupna ocena: ${mark.toString().replace('.', ',')} od 5` }

    /* Out of what is read aloud, and found by that: the figure beside it says
       the number, so a reader hearing the stars as well hears one number twice.
       Asked for without `hidden` there is nothing to find, which is the whole
       claim; asked for with it there is exactly one. */
    expect(within(card).queryAllByRole('img', named)).toHaveLength(0)

    const stars = must(
      within(card).getAllByRole('img', { ...named, hidden: true })[0],
      'the stars beside the figure',
    )
    /* The drawing itself, which no role can reach: a filled star and an empty
       one are one shape and differ by an attribute (Stars.tsx). */
    const filled = [...stars.querySelectorAll('path')].filter(
      (one) => one.getAttribute('fill') === 'currentColor',
    )

    /* The whole ones, and one more that is cut. */
    expect(filled).toHaveLength(Math.ceil(mark))

    const cut = must(stars.querySelector('clipPath rect'), 'the cut across the last star')
    /* 2.6 is where the star begins across the box it is drawn in and 18.8 is
       how far it runs, so the remainder is measured on the star and not on the
       box around it. */
    expect(Number(cut.getAttribute('width'))).toBeCloseTo(2.6 + 18.8 * (mark % 1), 5)
    /* And the figure itself, said once and named. */
    expect(
      within(card).getAllByText(
        `Ukupna ocena: ${overall(uneven.rating).toString().replace('.', ',')}`,
      ),
    ).toHaveLength(1)
  })

  it('puts the newest comment first', async () => {
    /* The record carries three comments on this event on three days, which it
       has to for this to say anything: written on one day, the sorted list and
       the unsorted one are the same list and the sort is unheld. */
    renderAt(`/sr/kalendar/${EVENT}`, 'competitor', ME)

    /* By the event the address answers with, not by the address itself: an
       address is the name and the year since 10.08.2026, and an id carries the
       whole day. */
    const ran = await eventAt(EVENT)
    const comments = (await loadResource<EventComment[]>('comments')).filter(
      (one) => one.eventId === ran.id,
    )

    expect(comments.length).toBeGreaterThan(1)

    const list = await screen.findByRole('list', { name: 'Komentari' })
    const drawn = (await within(list).findAllByRole('listitem'))
      .map((one) => comments.find((c) => (one.textContent ?? '').includes(c.who))?.date)
      .filter((one): one is string => one !== undefined)

    expect(drawn.length).toBeGreaterThan(1)
    expect([...drawn].sort((left, right) => right.localeCompare(left))).toEqual(drawn)
  })

  it('is not read by a visitor at all, and says as much', async () => {
    /* Owner, 11.08.2026: „komentare vide samo prijavljeni članovi BTL. Drugim
       (posetiocima) se ne prikazuju." Said rather than silently absent: a
       section that is simply not there reads as an event nobody has said
       anything about. */
    renderAt(`/sr/kalendar/${EVENT}`)

    await screen.findByRole('heading', { level: 1 })

    expect(await screen.findByText('Komentare vide članovi sa važećom članarinom.')).toBeVisible()
    expect(screen.queryByRole('list', { name: 'Komentari' })).toBeNull()
    /* And neither is the mark they add up to, which is read out of them. */
    expect(document.querySelector('.comments__mark')).toBeNull()
  })

  it('says nothing at all to a visitor on a race still to be run', async () => {
    /* Not even that the comments are for members. Said on a future event, the
       line appeared on exactly those whose earlier editions carry something and
       was missing from the rest, so the sentence meant to keep what was said
       from a visitor told them which race there is something to read about.
       Šidski novogodišnji maraton 2027 is a copy of the 2024 running, and that
       one has been commented on. */
    const AHEAD = '/sr/kalendar/sidski-novogodisnji-maraton-2027'

    /* First from a member's side, for two reasons: it proves this event really
       does carry what an earlier edition of it was told, so the absence below is
       an absence of something; and it leaves the three files in the cache
       (data/client.ts), so the visitor's page is whole at its first paint and
       „not there yet" cannot pass for „not shown". */
    /* On a day before that race is run, both times, for the same reason every
       other case about this event names one: read on the real clock this said
       „still to be run" until 16.01.2027 and the opposite after it, and the
       whole case is about the side of that boundary it stands on. */
    const { unmount } = renderAt(AHEAD, 'competitor', ME, undefined, BEFORE_AHEAD)
    await screen.findByRole('list', { name: 'Komentari' })
    unmount()

    renderAt(AHEAD, 'visitor', null, undefined, BEFORE_AHEAD)

    await screen.findByRole('heading', { level: 1 })

    expect(screen.queryByText('Komentare vide članovi sa važećom članarinom.')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Komentari' })).toBeNull()
  })

  it('still shows a member what the earlier editions said about it', async () => {
    /* The other half of the same event: what the visitor is not shown is shown
       to whoever is signed in, or the guard above would have quietly undone the
       chain of editions. */
    renderAt('/sr/kalendar/sidski-novogodisnji-maraton-2027', 'competitor', ME)

    expect(await screen.findByRole('list', { name: 'Komentari' })).toBeVisible()
  })

  it('is read by a moderator, who has no member number of their own', async () => {
    /* The administration reads them whatever it has for a member number
       (owner, 03.10.2026): a queue that publishes a comment leads straight to the
       event to look at it, and the moderator who approved it has no number.
       Who else reads, and who does not, is `commentsAreReadByActiveMembers.test.tsx`. */
    renderAt(`/sr/kalendar/${EVENT}`, 'superadmin')

    expect(await screen.findByRole('list', { name: 'Komentari' })).toBeVisible()
  })

  it('says so where nobody has commented yet', async () => {
    renderAt('/sr/kalendar/jadovnicki-ultramaraton-2026', 'competitor', ME)

    expect(await screen.findByText('Za ovaj događaj još nema komentara.')).toBeVisible()
  })

  it('works the overall out of the three, rather than reading a fourth', () => {
    /* PDL P6 says the overall is arithmetic. Rounded to one decimal, because
       three whole marks out of five cannot honestly carry two: 4,67 claims a
       precision nobody gave. */
    expect(overall({ organisation: 5, value: 4, ambience: 5 })).toBe(4.7)
    expect(overall({ organisation: 3, value: 3, ambience: 3 })).toBe(3)
    expect(overall({ organisation: 0, value: 0, ambience: 0 })).toBe(0)
  })

  it('works the overall out only when all three were given', () => {
    /* The overall is the average of the three (PDL P6), so two of them and a
       gap is not an overall of anything: read as one it printed 1,7 beside two
       marks reading "Bez ocene", which is the card the form refuses to send.
       The marks that were given are still drawn; only the figure is withheld. */
    expect(rated({ organisation: 4, value: 4, ambience: 3 })).toBe(true)
    expect(rated({ organisation: 0, value: 0, ambience: 0 })).toBe(false)
    expect(rated({ organisation: 5, value: 0, ambience: 0 })).toBe(false)
    expect(rated({ organisation: 0, value: 5, ambience: 0 })).toBe(false)
    expect(rated({ organisation: 0, value: 0, ambience: 5 })).toBe(false)
    expect(rated({ organisation: 5, value: 4, ambience: 0 })).toBe(false)
  })
})
