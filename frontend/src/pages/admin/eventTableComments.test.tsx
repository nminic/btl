import { act, configure, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../../data/client'
import { must } from '../../test/at'
import servedVerification from '../../test/mock/verification.json'
import { renderAt } from '../../test/render'
import { serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { forgetTheHand } from './lettersHand'

/**
 * THE SCREEN „DOGAĐAJI”, PHASE 3: THE WINDOW OF THE COMMENTS (the plan of 20.12.2026, „Faza 3: komentari. Prozor
 * Komentari sa objavljenim i čekajućim komentarima; brisanje objavljenog komentara iz administracije”; PDL „Događaji
 * faza 3 (komentari)”, (a) to (e)).
 *
 * <p><b>The axes, each with both of its states in the set-up:</b>
 * <ul>
 * <li><b>Published or waiting:</b> the edition carries both.
 * <li><b>This edition or an earlier one:</b> the edition 2027 of Šidski novogodišnji maraton (1120) is copied from the
 * one of 2024 (1060), and each has a published comment; a third event has one too, and it stands FIRST in the answer
 * among those of the edition, so a window that read the comments of every event, or the first ones, is seen.
 * <li><b>Words or marks alone:</b> one published rating has no words.
 * <li><b>The author:</b> a member, and one who is gone (no number); none of them ran the edition, so a warning drawn
 * over a published comment would be drawn on every card.
 * <li><b>Which row is deleted:</b> never the first card; the carried one under its own edition and not the window's.
 * <li><b>Gone while the window stood:</b> the server answers 404 and the list it answers no longer holds it.
 * <li><b>Where it is opened from:</b> the screen „Događaji” (every comment) and the work list (what waits alone).
 * </ul>
 */

const ADDRESS = '/sr/administracija/dogadjaji'
const ON_THE_SCREEN = `${ADDRESS}?prikaz=dogadjaji&godina=2027`
const TODAY = '2027-02-01'
const EDITION = { id: 1120, name: 'Šidski novogodišnji maraton' }
const EARLIER = 1060

configure({ asyncUtilTimeout: SLOW / 2 })

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const rating = { organisation: 4, value: 3, ambience: 5 }

/* The published comments, newest first as the server answers them (`CommentApi`, „order by c.published_at desc"). */
const OF_ANOTHER_EVENT = { id: 102, eventId: 1, memberNumber: '000021', who: 'Drugi Događaj', date: '2027-01-21', rating, body: 'Ne pripada ovom događaju.' }
const NEWEST = { id: 101, eventId: EDITION.id, memberNumber: '000007', who: 'Ana Nova', date: '2027-01-20', rating, body: 'Najnoviji komentar na izdanju.' }
const MARKS_ALONE = { id: 103, eventId: EDITION.id, memberNumber: '000012', who: 'Vera Zvezdice', date: '2027-01-18', rating, body: '' }
/* Of the time before the marks (nought on all three, `types.ts`): its overall is „Bez ocene”, never 0,0. */
const GONE_AUTHOR = { id: 105, eventId: EDITION.id, memberNumber: null, who: 'Obrisani član', date: '2027-01-17', rating: { organisation: 0, value: 0, ambience: 0 }, body: 'Autor više nije član.' }
/* Written the year after its edition, so the year of the edition and the year of the comment are two facts (review of
   PR 997, N2). */
const CARRIED = { id: 104, eventId: EARLIER, memberNumber: '000001', who: 'Vladan Đurišić', date: '2025-01-15', rating, body: 'Staza uz Savu, ravna i brza.' }
const PUBLISHED = [OF_ANOTHER_EVENT, NEWEST, MARKS_ALONE, GONE_AUTHOR, CARRIED]

const COMMENT = must(servedVerification.find((one) => one.queue === 'comments'), 'a comment in the mock')
/* What waits: one comment of the edition, and one of another event. */
const WAITING_HERE = { ...COMMENT, id: '601', date: '2027-01-25', subjectId: String(EDITION.id), subject: EDITION.name, body: 'Čeka odobrenje na izdanju.' }
const WAITING_ELSEWHERE = { ...COMMENT, id: '602', date: '2027-01-24', subjectId: '1', subject: 'Fruškogorski maraton', body: 'Čeka na drugom događaju.' }

const servers: (() => void)[] = []

/**
 * The comments and what waits, and a deletion that answers `deleted` and takes the comment off the list it answers
 * afterwards, unless it says the comment was already gone (404), which the list then no longer holds either.
 */
function theServer({
  published = PUBLISHED,
  waiting = [WAITING_HERE, WAITING_ELSEWHERE],
  deleted = 204,
}: { published?: typeof PUBLISHED; waiting?: unknown[]; deleted?: number } = {}) {
  let list = [...published]
  const server = serverThat((path, init) => {
    const deleting = /^\/api\/events\/(\d+)\/comments\/(\d+)$/.exec(path)

    if (deleting !== null && init?.method === 'DELETE') {
      if (deleted === 204 || deleted === 404) {
        list = list.filter((one) => String(one.id) !== deleting[2])
      }

      return deleted === 204 ? new Response(null, { status: 204 }) : json({}, deleted)
    }

    return path === '/api/comments' ? json(list) : path === '/api/verification' ? json(waiting) : null
  })

  servers.push(server.stop)

  return server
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

async function opened(path = ON_THE_SCREEN) {
  renderAt(path, 'superadmin', null, undefined, TODAY)
  await screen.findByRole('treegrid', { name: 'Događaji (administracija)' })
}

/** The window of every comment of the edition, opened from its column. */
async function theWindow() {
  const user = setupUser()

  await user.click(await screen.findByRole('button', { name: `Komentari 4 · 1 čeka, ${EDITION.name}` }))

  return { user, window: await screen.findByRole('dialog', { name: `Komentari: ${EDITION.name}` }) }
}

/** The names on the published cards, in the order they stand. */
function publishedNames(window: HTMLElement): string[] {
  const list = within(window).getByRole('list', { name: 'Objavljeni' })

  return within(list)
    .getAllByRole('heading', { level: 4 })
    .map((one) => one.textContent ?? '')
}

describe('the window of every comment of an event', () => {
  it('holds what waits on top and the published under it, newest first, the earlier edition with its year, and no comment of another event', async () => {
    theServer()
    await opened()
    const { window } = await theWindow()

    const waitingText = must(within(window).getByText(WAITING_HERE.body), 'the comment that waits')
    const publishedText = within(window).getByText(NEWEST.body)

    /* What waits stands before what is published, and neither holds the other. */
    expect(waitingText.compareDocumentPosition(publishedText) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(waitingText.contains(publishedText) || publishedText.contains(waitingText)).toBe(false)
    expect(within(window).getByRole('heading', { name: 'Čekaju odobrenje' })).toBeInTheDocument()

    expect(publishedNames(window)).toEqual([NEWEST.who, MARKS_ALONE.who, GONE_AUTHOR.who, CARRIED.who])
    expect(window).not.toHaveTextContent(OF_ANOTHER_EVENT.body)
    expect(window).not.toHaveTextContent(WAITING_ELSEWHERE.body)

    /* The year of the earlier edition stands on its card alone. */
    const cards = within(within(window).getByRole('list', { name: 'Objavljeni' })).getAllByRole('listitem')

    expect(cards.map((one) => one.textContent?.includes('Izdanje 2024.'))).toEqual([false, false, false, true])
    /* The number while there is one, and none for the author who is gone. */
    expect(cards[0]).toHaveTextContent('000007')
    expect(cards[2]).not.toHaveTextContent(/\d{6}/)
    /* The overall worked out where it is drawn, and „Bez ocene” where the marks are not there. */
    expect(cards[0]).toHaveTextContent('Ukupna ocena4,0')
    expect(cards[2]).toHaveTextContent('Ukupna ocenaBez ocene')
    /* „Obriši” on every published card, the rating of marks alone among them ((a)); and no warning about an author on
       any of them, although none ran the edition ((d)). */
    expect(cards.map((one) => within(one).queryByRole('button', { name: /^Obriši: / }) !== null)).toEqual([true, true, true, true])
    expect(within(within(window).getByRole('list', { name: 'Objavljeni' })).queryByText(/Autor više nema odobren rezultat/)).toBeNull()
    /* The words whole: never the class that cuts them to four lines. */
    expect(within(window).getByText(NEWEST.body)).not.toHaveClass('pending__body--cut')
    /* And the words of the comment that waits as well, the card of the queue drawn whole in this window. */
    expect(within(window).getByText(WAITING_HERE.body)).toHaveClass('pending__body')
    expect(within(window).getByText(WAITING_HERE.body)).not.toHaveClass('pending__body--cut')
  }, SLOW)

  it('deletes a published rating under its own event, asks first with no note, says it, and reads the list again', async () => {
    const server = theServer()

    await opened()
    const { user, window } = await theWindow()

    await user.click(within(window).getByRole('button', { name: `Obriši: ${MARKS_ALONE.who}` }))
    const asking = await screen.findByRole('dialog', { name: 'Obriši komentar?' })

    expect(asking).toHaveTextContent(`${MARKS_ALONE.who} · ${EDITION.name} ·`)
    expect(asking).toHaveTextContent('Komentar nestaje sa strane događaja. Ovo ne može da se vrati.')
    expect(within(asking).queryByRole('textbox')).toBeNull()

    await user.click(within(asking).getByRole('button', { name: 'Obriši' }))
    await waitFor(() => expect(writes(server.asked).map((one) => [one.init?.method, one.path])).toEqual([
      ['DELETE', `/api/events/${String(EDITION.id)}/comments/${String(MARKS_ALONE.id)}`],
    ]))

    expect(await screen.findByText('Komentar je obrisan.')).toBeInTheDocument()
    const again = await screen.findByRole('dialog', { name: `Komentari: ${EDITION.name}` })

    await waitFor(() => expect(publishedNames(again)).toEqual([NEWEST.who, GONE_AUTHOR.who, CARRIED.who]))
    expect(screen.getByRole('button', { name: `Komentari 3 · 1 čeka, ${EDITION.name}` })).toBeInTheDocument()
  }, SLOW)

  it('deletes a comment of the earlier edition under that edition, not the window’s', async () => {
    const server = theServer()

    await opened()
    const { user, window } = await theWindow()

    await user.click(within(window).getByRole('button', { name: `Obriši: ${CARRIED.who}` }))

    const ask = await screen.findByRole('dialog', { name: 'Obriši komentar?' })

    /* The question says which edition the comment is of, as its card does. */
    expect(ask).toHaveTextContent(`${CARRIED.who} · ${EDITION.name} · Izdanje 2024. · `)
    await user.click(within(ask).getByRole('button', { name: 'Obriši' }))

    await waitFor(() => expect(writes(server.asked).map((one) => one.path)).toEqual([
      `/api/events/${String(EARLIER)}/comments/${String(CARRIED.id)}`,
    ]))
  }, SLOW)

  it('says nothing of a comment already gone, and draws the list the server has', async () => {
    theServer({ deleted: 404 })
    await opened()
    const { user, window } = await theWindow()

    await user.click(within(window).getByRole('button', { name: `Obriši: ${GONE_AUTHOR.who}` }))

    const ask = await screen.findByRole('dialog', { name: 'Obriši komentar?' })

    /* A comment of this edition names none. */
    expect(ask).not.toHaveTextContent('Izdanje')
    await user.click(within(ask).getByRole('button', { name: 'Obriši' }))

    const again = await screen.findByRole('dialog', { name: `Komentari: ${EDITION.name}` })

    await waitFor(() => expect(publishedNames(again)).toEqual([NEWEST.who, MARKS_ALONE.who, CARRIED.who]))
    expect(screen.queryByText('Komentar je obrisan.')).toBeNull()
  }, SLOW)

  it('keeps a refusal in the question, and „Odustani” goes back to the list with nothing deleted', async () => {
    theServer({ deleted: 500 })
    await opened()
    const { user, window } = await theWindow()

    await user.click(within(window).getByRole('button', { name: `Obriši: ${NEWEST.who}` }))
    const asking = await screen.findByRole('dialog', { name: 'Obriši komentar?' })

    await user.click(within(asking).getByRole('button', { name: 'Obriši' }))
    expect(await within(asking).findByText(/greška 500/)).toBeInTheDocument()

    await user.click(within(asking).getByRole('button', { name: 'Odustani' }))
    const again = await screen.findByRole('dialog', { name: `Komentari: ${EDITION.name}` })

    expect(publishedNames(again)).toEqual([NEWEST.who, MARKS_ALONE.who, GONE_AUTHOR.who, CARRIED.who])
    expect(screen.queryByText('Komentar je obrisan.')).toBeNull()
  }, SLOW)

  it('holds the published alone where nothing waits, and closes once the last of them is deleted', async () => {
    /* A comment waits, at another event: the cards of the queue are of this event and do not stand here. */
    theServer({ published: [CARRIED], waiting: [WAITING_ELSEWHERE] })
    await opened(`${ADDRESS}?prikaz=dogadjaji&godina=2024`)
    const user = setupUser()

    await user.click(await screen.findByRole('button', { name: `Komentari 1, ${EDITION.name}` }))
    const window = await screen.findByRole('dialog', { name: `Komentari: ${EDITION.name}` })

    expect(within(window).queryByRole('heading', { name: 'Čekaju odobrenje' })).toBeNull()
    expect(publishedNames(window)).toEqual([CARRIED.who])

    await user.click(within(window).getByRole('button', { name: `Obriši: ${CARRIED.who}` }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Obriši komentar?' })).getByRole('button', { name: 'Obriši' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const row = must(screen.getByRole('button', { name: `Podaci događaja: ${EDITION.name}` }).closest('tr'), 'the row')

    expect(await within(row).findByText('bez komentara')).toBeInTheDocument()
  }, SLOW)

  it('draws „bez komentara” as words and not as a button', async () => {
    theServer({ published: [], waiting: [] })
    await opened()

    const row = must(screen.getByRole('button', { name: `Podaci događaja: ${EDITION.name}` }).closest('tr'), 'the row')

    expect(within(row).getByText('bez komentara').closest('button')).toBeNull()
  }, SLOW)
})

describe('the window of every comment, while the published are not known', () => {
  it('opens on what waits and says the published are on their way', async () => {
    theServer()
    /* Asked last, so it answers first: the comments never arrive. */
    servers.push(serverThat((path) => (path === '/api/comments' ? new Promise<Response>(() => undefined) : null)).stop)
    await opened()
    const user = setupUser()

    await user.click(await screen.findByRole('button', { name: `1 čeka, ${EDITION.name}` }))
    const window = await screen.findByRole('dialog', { name: `Komentari: ${EDITION.name}` })

    expect(window).toHaveTextContent(WAITING_HERE.body)
    expect(within(window).queryByRole('list', { name: 'Objavljeni' })).toBeNull()
    expect(window).toHaveTextContent('Učitava se')
  }, SLOW)
})

/**
 * THE CARD OF A COMMENT THAT WAITS NEVER FOLDS (owner, 22.12.2026, PDL „Komentari nisu redovi tabele”: „„Komentari se
 * vide celi” važi i na telefonu; komentar koji čeka odobrenje je uvek otvoren, sa celim tekstom, i ne sklapa se.”).
 * Read here as jsdom can read it, by the class that draws the part of a card and by the buttons; what is drawn at 360,
 * 768 and 1280 is measured in Chrome (`geometry/eventTable.geometry.ts`).
 */
describe('the card of a comment that waits', () => {
  const SECOND = { ...WAITING_HERE, id: '603', date: '2027-01-24', body: 'Drugi komentar koji čeka.' }

  /** The window hears no letter before the second frame after a card appears (`useTheLettersOfAQueue`). */
  async function theWindowHearsLetters() {
    await act(
      () =>
        new Promise<void>((done) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              done()
            })
          })
        }),
    )
  }

  /** The window opened from the column of the edition, whatever its count of comments says. */
  async function theWindowOfTwo() {
    const user = setupUser()

    await user.click(await screen.findByRole('button', { name: new RegExp(`^Komentari .*, ${EDITION.name}$`) }))

    return { user, window: await screen.findByRole('dialog', { name: `Komentari: ${EDITION.name}` }) }
  }

  const partOf = (window: HTMLElement, text: string) =>
    must(within(window).getByText(text).closest('.pending__card'), `the part of the card that says ${text}`)

  it('stands open with its text, with no button that folds it', async () => {
    theServer({ waiting: [WAITING_HERE, SECOND] })
    await opened()
    const { window } = await theWindowOfTwo()

    for (const text of [WAITING_HERE.body, SECOND.body]) {
      expect(await within(window).findByText(text)).toBeInTheDocument()
      expect(partOf(window, text)).toHaveClass('pending__card--open')
    }

    expect(within(window).queryByRole('button', { name: /^(Prikaži|Sakrij): / })).toBeNull()
  }, SLOW)

  /* „Otvori karticu” is what the line over the cards says of a card that is folded, and no card of a comment is. Neither
     „Obriši” on another card nor Enter on it makes that card „the one he reads” and the refused one a folded one. */
  it('is not named over the cards as one to open, whatever was pressed on another card before it was refused', async () => {
    const server = serverThat((path, init) =>
      init?.method === 'POST' && path.includes('/decision')
        ? json({}, 409)
        : path === '/api/comments'
          ? json(PUBLISHED)
          : path === '/api/verification'
            ? json([WAITING_HERE, SECOND])
            : null,
    )

    servers.push(server.stop)
    await opened()
    const { user, window } = await theWindowOfTwo()
    const cardOf = (text: string) => must(within(window).getByText(text).closest('li'), `the card that says ${text}`)

    await within(window).findByText(SECOND.body)
    await user.click(within(cardOf(SECOND.body)).getByRole('button', { name: /^Obriši/ }))
    act(() => {
      cardOf(SECOND.body).focus()
    })
    await theWindowHearsLetters()
    await user.keyboard('{Enter}')
    await user.click(within(cardOf(WAITING_HERE.body)).getByRole('button', { name: 'Odobri' }))
    await within(cardOf(WAITING_HERE.body)).findByRole('alert')

    expect(within(window).queryByText(/Otvori karticu/)).toBeNull()
  }, SLOW)
})

describe('the window of the comments from the work list', () => {
  it('holds what waits alone, as in phase 2 ((e))', async () => {
    theServer()
    await opened(ADDRESS)
    const user = setupUser()

    await user.click(await screen.findByRole('button', { name: `Komentari na čekanju: ${EDITION.name}, 1` }))
    const window = await screen.findByRole('dialog', { name: `Komentari na čekanju: ${EDITION.name}` })

    expect(window).toHaveTextContent(WAITING_HERE.body)
    expect(window).not.toHaveTextContent(NEWEST.body)
    expect(within(window).queryByRole('list', { name: 'Objavljeni' })).toBeNull()
    expect(within(window).queryByRole('heading', { name: 'Čekaju odobrenje' })).toBeNull()
    /* Its words whole (owner, 19.12.2026: „Komentari se vide celi”), as in the whole window. */
    expect(within(window).getByText(WAITING_HERE.body)).not.toHaveClass('pending__body--cut')
    expect(within(window).queryByRole('button', { name: 'Prikaži ceo tekst' })).toBeNull()
  }, SLOW)

  /* THE ROW OF AN EVENT WHERE A REPORT WAITS AND NO COMMENT DOES, with comments published (review of PR 954, V1): in the
     work list its column says how many and opens nothing, since the window of the work list holds what waits alone. */
  it('opens nothing from a row whose comments are all published', async () => {
    const RUN = {
      ...COMMENT,
      queue: 'results',
      kind: '',
      subjectId: '',
      body: '',
      rating: { organisation: 0, value: 0, ambience: 0 },
      raceKind: 'distance',
      distanceKm: 42.2,
      ascentM: 0,
      descentM: 0,
      eventKind: 'race',
      id: '603',
      date: '2027-01-26',
      memberNumber: '000901',
      who: 'Ana Prva',
      subject: EDITION.name,
      raceId: 1096,
      raceDate: '2027-01-16',
      seconds: 12600,
    }

    theServer({ waiting: [RUN, WAITING_ELSEWHERE] })
    await opened(ADDRESS)

    const row = must(
      (await screen.findByRole('button', { name: `Podaci događaja: ${EDITION.name}` })).closest('tr'),
      'the row of the edition in the work list',
    )
    const cell = must(row.querySelector<HTMLElement>('td.event-table__comments'), 'its column of comments')

    expect(cell).toHaveTextContent(/^Komentari 4$/)
    expect(within(cell).queryByRole('button')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  }, SLOW)
})
