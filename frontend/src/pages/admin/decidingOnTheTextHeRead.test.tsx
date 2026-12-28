import { act, configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import { must } from '../../test/at'
import { atRest } from '../../test/atRest'
import { onA } from '../../test/band'
import { renderAt } from '../../test/render'
import { recordScrolls } from '../../test/scrolls'
import { did, refused, serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { decisionPath } from './verificationWrites'
import { THE_WINDOW } from '../../test/theWindowOfModeration'

/**
 * A DECISION ABOUT A TEXT IS ABOUT THE WORDS THE CARD DREW, AND THE CARD DRAWS WHAT IT NAMES.
 *
 * <p>PDL P11, 18.10.2026 (derived from „isto kao za sliku" and from the owner's answer of 10.10.2026
 * about the picture, recorded as derived and told to him): „Odluka moderatora o tekstu važi samo za tekst
 * koji je video. Ako je član u međuvremenu poslao nov tekst, odluka se odbija rečenicom da je tekst
 * promenjen i da ga pogleda ponovo." This is `decidingOnThePictureHeSaw.test.tsx` for a biography, and
 * for the same four things on this side of the wire:
 *
 * <ul>
 * <li><b>What a decision names is the words the card drew</b> (`body`), for both doors that
 * decide - the card's own Odobri and the box that hands a card back - and THAT card's own:
 * two cards side by side with two different texts, so a screen that sent the first card's words for the
 * second is a different request.
 * <li><b>Empty words are words</b>: a card whose text is empty names the empty string, never nothing.
 * <li><b>The refusal is said on the card and the list is read again</b>, so that the card holds what the
 * row holds now: a member overwrites the row that waits, and the card read before it still draws the
 * old words.
 * <li><b>And the next press names the words the card holds after it was read again</b>, not the ones it
 * first drew.
 * </ul>
 *
 * <p>Every case serves the list itself (`serverThat`), for the reason the picture's file gives.
 */

/* EVERY WAIT OF THIS FILE IS GIVEN HALF OF THE TIME A CASE HAS, for the reason the picture's file gives. */
configure({ asyncUtilTimeout: SLOW / 2 })

/** The sentence the route answers with, said whole and with its full stop, and written here rather than
 *  read off the route so that a reworded route fails the case instead of agreeing with itself. */
const THE_TEXT_WAS_CHANGED = 'Tekst je promenjen, pogledaj ga ponovo.'

/** The owner's words of 28.12.2026 for a submission that changed and whose card is not seen. */
const changed = (name: string) => `Prijava "${name}" je promenjena, pogledaj je ponovo.`

const notAccepted = (name: string) => `Odgovor za "${name}" nije prihvaćen. Otvori karticu.`

const RATING = { organisation: 0, value: 0, ambience: 0 }

/** A row the schema really produces for a biography waiting in the profiles tab: no picture, no circle. */
function aBiographyOf(id: number, who: string, memberNumber: string, body: string) {
  return {
    queue: 'profiles' as const,
    id,
    date: '2026-09-20',
    memberNumber,
    who,
    subject: who,
    subjectId: '',
    body,
    kind: 'bio' as const,
    city: '',
    country: '',
    photoId: null,
    crop: null,
    rating: RATING,
  }
}

/** The words of the cards below. Different on purpose, and none a prefix of another. */
const NEDA_WORDS = 'Trčim od 2021. godine.'

const NEDA_CORRECTED = 'Trčim planinske trke već deset godina.'

const MIRA_WORDS = 'Volim duge staze i društvo.'

const neda = (body = NEDA_WORDS) => aBiographyOf(21, 'Neda Nedić', '000011', body)

const mira = (body = MIRA_WORDS) => aBiographyOf(23, 'Mira Mirić', '000013', body)

const asTheList = (rows: unknown[]): Response =>
  new Response(JSON.stringify(rows), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })

const cardOf = (name: string) =>
  within(must(screen.getByRole('heading', { name }).closest('li'), `the card of ${name}`))

const openQueue = () => renderAt(`/sr/${THE_WINDOW}`, 'superadmin')

describe('what a decision about a text names', () => {
  it("is the words the card drew, on the card whose Odobri was pressed and on no other", async () => {
    const { asked, stop } = serverThat((path) =>
      path === '/api/verification'
        ? asTheList([neda(), mira()])
        : path === decisionPath('23')
          ? did()
          : null,
    )

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })

      await user.click(cardOf('Mira Mirić').getByRole('button', { name: 'Odobri' }))

      const bodies = asked
        .filter((one) => one.path.endsWith('/decision'))
        .map((one) => ({ path: one.path, body: JSON.parse(String(one.init?.body)) }))

      expect(bodies).toEqual([
        { path: decisionPath('23'), body: { approved: true, reason: '', seenText: MIRA_WORDS } },
      ])
    } finally {
      stop()
    }
  }, SLOW)

  it('is the words the card drew when it is the box that hands the card back', async () => {
    const { asked, stop } = serverThat((path) =>
      path === '/api/verification'
        ? asTheList([neda(), mira()])
        : path === decisionPath('23')
          ? did()
          : null,
    )

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })

      await user.click(cardOf('Mira Mirić').getByRole('button', { name: 'Odbij' }))
      await user.type(screen.getByLabelText('Razlog odbijanja'), 'Prekratko.')
      await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))

      const sent = asked.filter((one) => one.path.endsWith('/decision'))

      /* The SECOND card of the list, so that the words of the card and the words of the first
         biography on the list are two different strings, and the one decision on the wire, to the
         address of the second (review of PR 560, medium): rejected on the first card, a box that sent
         the words of the first biography instead of the words of the card it was opened on was the
         same request and passed. */
      expect(sent.map((one) => ({ path: one.path, body: JSON.parse(String(one.init?.body)) }))).toEqual([
        {
          path: decisionPath('23'),
          body: { approved: false, reason: 'Prekratko.', seenText: MIRA_WORDS },
        },
      ])
    } finally {
      stop()
    }
  }, SLOW)

  it('is the empty string for a card whose words are empty, and never nothing', async () => {
    /* Empty words are words (`VerificationWriteApi.Answered.seenText`): a screen that sent the field
       only when it was truthy would send nothing here, and the route answers 400 to a biography that
       names none. */
    const { asked, stop } = serverThat((path) =>
      path === '/api/verification'
        ? asTheList([neda('')])
        : path === decisionPath('21')
          ? did()
          : null,
    )

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })

      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))

      const sent = asked.find((one) => one.path === decisionPath('21'))

      expect(JSON.parse(String(sent?.init?.body))).toEqual({
        approved: true,
        reason: '',
        seenText: '',
      })
    } finally {
      stop()
    }
  }, SLOW)
})

describe('when the route says the text is not the one the card drew', () => {
  /**
   * A SERVER THAT CHANGES ITS MIND BETWEEN TWO READS OF THE LIST, which is the whole of what „the member
   * wrote the text over while the moderator looked" is on the wire: the first list holds the card with
   * one text, the first decision about it is refused with the sentence of the route, and the list read
   * after that holds the same row with another text.
   */
  function aServerThatSaysItChanged(lists: unknown[][], decision: Array<() => Response>) {
    let read = 0
    let pressed = 0

    const server = serverThat((path) => {
      if (path === '/api/verification') {
        const list = lists[Math.min(read, lists.length - 1)] ?? []

        read += 1

        return asTheList(list)
      }

      if (path === decisionPath('21')) {
        const answer = decision[Math.min(pressed, decision.length - 1)] ?? did

        pressed += 1

        return answer()
      }

      return null
    })

    return { ...server, reads: () => read }
  }

  const changed = () => refused(THE_TEXT_WAS_CHANGED, 409)

  it('says so on the card, reads the list again, draws the new words and names them on the next press', async () => {
    const { asked, reads, stop } = aServerThatSaysItChanged(
      [[neda()], [neda(NEDA_CORRECTED)]],
      [changed, did],
    )

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })

      expect(cardOf('Neda Nedić').getByText(NEDA_WORDS)).toBeVisible()

      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))

      /* THE SENTENCE, ON THE CARD IT IS ABOUT. */
      expect(await cardOf('Neda Nedić').findByRole('alert')).toHaveTextContent(THE_TEXT_WAS_CHANGED)

      /* THE LIST WAS READ AGAIN, and the card draws the words the row holds now. */
      await waitFor(() => {
        expect(cardOf('Neda Nedić').getByText(NEDA_CORRECTED)).toBeVisible()
      })
      expect(reads()).toBe(2)
      expect(cardOf('Neda Nedić').queryByText(NEDA_WORDS)).toBeNull()

      /* AND THE SENTENCE IS STILL THERE after the read: it is about a card that is still standing, and
         it tells the moderator why the text under him is another one. */
      expect(cardOf('Neda Nedić').getByRole('alert')).toHaveTextContent(THE_TEXT_WAS_CHANGED)

      await atRest()
      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))

      const bodies = asked
        .filter((one) => one.path === decisionPath('21'))
        .map((one) => JSON.parse(String(one.init?.body)))

      expect(bodies).toEqual([
        { approved: true, reason: '', seenText: NEDA_WORDS },
        { approved: true, reason: '', seenText: NEDA_CORRECTED },
      ])

      await waitFor(() => {
        expect(screen.queryByRole('heading', { name: 'Neda Nedić' })).toBeNull()
      })
    } finally {
      stop()
    }
  }, SLOW)

  it('does the same when it is the box that hands the card back, and the reason he typed goes with the box', async () => {
    const { asked, reads, stop } = aServerThatSaysItChanged(
      [[neda()], [neda(NEDA_CORRECTED)]],
      [changed, did],
    )

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })

      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odbij' }))
      await user.type(screen.getByLabelText('Razlog odbijanja'), 'Prekratko.')
      await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))

      expect(await cardOf('Neda Nedić').findByRole('alert')).toHaveTextContent(THE_TEXT_WAS_CHANGED)
      /* The box closed over the reason, as it closes over every answer (owner, 02.10.2026): a reason
         typed about one text is not carried over to the next. */
      expect(screen.queryByLabelText('Razlog odbijanja')).toBeNull()

      await waitFor(() => {
        expect(cardOf('Neda Nedić').getByText(NEDA_CORRECTED)).toBeVisible()
      })
      expect(reads()).toBe(2)

      await atRest()
      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odbij' }))
      await user.type(screen.getByLabelText('Razlog odbijanja'), 'Još uvek prekratko.')
      await atRest()
      await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))

      const bodies = asked
        .filter((one) => one.path === decisionPath('21'))
        .map((one) => JSON.parse(String(one.init?.body)))

      expect(bodies).toEqual([
        { approved: false, reason: 'Prekratko.', seenText: NEDA_WORDS },
        { approved: false, reason: 'Još uvek prekratko.', seenText: NEDA_CORRECTED },
      ])
    } finally {
      stop()
    }
  }, SLOW)
})

describe('a text that changes where its card stands', () => {
  /*
   * Neda's decision is refused, so the list is read again, and it is Mira's words that have changed: her card holds them
   * with nothing said about it, and the hand that was deciding is still pressing. Neda's card is the first of the list and
   * its words are the same, so a silence asked of the wrong card shows. The clock the silence reads is held, so no
   * machine is slow enough to let the half second go by between two lines of a case.
   */
  function hersChange() {
    let read = 0
    const server = serverThat((path) => {
      if (path === '/api/verification') {
        read += 1

        return asTheList(read === 1 ? [neda(), mira()] : [neda(), mira('Volim kratke staze.')])
      }

      if (path === decisionPath('21')) {
        return refused(THE_TEXT_WAS_CHANGED, 409)
      }

      return path === decisionPath('23') ? did() : null
    })
    const toMira = () => server.asked.filter((one) => one.path === decisionPath('23')).map((one) => JSON.parse(String(one.init?.body)))

    return { ...server, toMira }
  }

  async function openedAndChanged(user: ReturnType<typeof setupUser>) {
    openQueue()
    await screen.findByRole('list', { name: /Čeka/ })

    const clock = vi.spyOn(performance, 'now').mockReturnValue(1_000_000)

    await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))
    await screen.findByText('Volim kratke staze.')

    return clock
  }

  /** Two frames, which is when the half second of the silence begins to be counted. */
  const drawn = () => act(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))

  for (const how of ['the button', 'the letter', 'the box that hands it back'] as const) {
    it(`is not decided by ${how} while the hand does not rest, says why, and is once it has`, async () => {
      const server = hersChange()

      try {
        const user = setupUser()
        const clock = await openedAndChanged(user)

        await drawn()
        expect(cardOf('Mira Mirić').queryByRole('alert'), 'something was said before anything was pressed').toBeNull()

        const press = async () => {
          if (how === 'the button') {
            await user.click(cardOf('Mira Mirić').getByRole('button', { name: 'Odobri' }))
          } else if (how === 'the letter') {
            act(() => cardOf('Mira Mirić').getByRole('button', { name: 'Odobri' }).focus())
            await user.keyboard('o')
          } else {
            await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))
          }
        }

        if (how === 'the box that hands it back') {
          await user.click(cardOf('Mira Mirić').getByRole('button', { name: 'Odbij' }))
          await user.type(screen.getByLabelText('Razlog odbijanja'), 'Prekratko.')
          expect(cardOf('Mira Mirić').queryByRole('alert'), 'typing decides nothing and says nothing').toBeNull()
        }

        await press()

        expect(server.toMira()).toEqual([])
        expect(cardOf('Mira Mirić').getByRole('alert')).toHaveTextContent(THE_TEXT_WAS_CHANGED)

        /* A press inside the half second makes it last that much longer. */
        clock.mockReturnValue(1_000_400)
        await press()
        clock.mockReturnValue(1_000_800)
        await press()
        expect(server.toMira()).toEqual([])

        clock.mockReturnValue(1_002_000)
        await press()
        await waitFor(() => expect(server.toMira()).toHaveLength(1))
        expect(server.toMira()[0]).toMatchObject({ seenText: 'Volim kratke staze.' })
      } finally {
        vi.restoreAllMocks()
        server.stop()
      }
    }, SLOW)
  }

  it('brings its answer into sight at every press and reads a sentence that already stood out once again', async () => {
    let read = 0
    const server = serverThat((path) => {
      if (path === '/api/verification') {
        read += 1

        return asTheList(read === 1 ? [neda(), mira()] : [neda(NEDA_CORRECTED), mira()])
      }

      return path === decisionPath('21') ? refused(THE_TEXT_WAS_CHANGED, 409) : null
    })
    const scrolls = recordScrolls()

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })

      const clock = vi.spyOn(performance, 'now').mockReturnValue(1_000_000)

      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))
      await screen.findByText(NEDA_CORRECTED)
      await drawn()

      /* What the server said stands, and nothing has moved the screen for it. */
      const stood = cardOf('Neda Nedić').getByRole('alert')
      expect(stood).toHaveTextContent(THE_TEXT_WAS_CHANGED)
      expect(scrolls.seen).toEqual([])

      const approve = cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' })

      await user.click(approve)
      const again = cardOf('Neda Nedić').getByRole('alert')

      expect(again).not.toBe(stood)
      expect(again).toHaveTextContent(THE_TEXT_WAS_CHANGED)
      expect(scrolls.seen).toEqual([{ at: again, how: { block: 'nearest' } }])
      expect(approve).toHaveFocus()

      clock.mockReturnValue(1_000_400)
      await user.click(approve)
      expect(cardOf('Neda Nedić').getByRole('alert')).toBe(again)
      expect(scrolls.seen).toHaveLength(2)
      expect(cardOf('Neda Nedić').getAllByRole('alert')).toHaveLength(1)
    } finally {
      scrolls.stop()
      vi.restoreAllMocks()
      server.stop()
    }
  }, SLOW)

  it('is kept silent by a press made while another decision is still out', async () => {
    let read = 0
    let answer: (response: Response) => void = () => {}
    const server = serverThat((path) => {
      if (path === '/api/verification') {
        read += 1

        return asTheList(read === 1 ? [neda(), mira()] : [neda(), mira('Volim kratke staze.')])
      }

      if (path === decisionPath('21')) {
        return read === 1
          ? refused(THE_TEXT_WAS_CHANGED, 409)
          : new Promise<Response>((done) => {
              answer = done
            })
      }

      return path === decisionPath('23') ? did() : null
    })
    const sent = (id: string) => server.asked.filter((one) => one.path === decisionPath(id))

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })

      const clock = vi.spyOn(performance, 'now').mockReturnValue(1_000_000)

      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))
      await screen.findByText('Volim kratke staze.')
      await drawn()

      /* Neda's second decision is out. */
      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))
      expect(sent('21')).toHaveLength(2)

      clock.mockReturnValue(1_000_400)
      await user.click(cardOf('Mira Mirić').getByRole('button', { name: 'Odobri' }))
      expect(cardOf('Mira Mirić').getByRole('alert')).toHaveTextContent(THE_TEXT_WAS_CHANGED)

      act(() => answer(did()))
      await waitFor(() => expect(screen.queryByRole('heading', { name: 'Neda Nedić' })).toBeNull())
      /* The answer about Neda takes nothing from Mira's card. */
      expect(cardOf('Mira Mirić').getByRole('alert')).toHaveTextContent(THE_TEXT_WAS_CHANGED)

      /* Past the half second of the change, inside the half second of the press made while the other was out. */
      clock.mockReturnValue(1_000_800)
      await user.click(cardOf('Mira Mirić').getByRole('button', { name: 'Odobri' }))
      expect(sent('23')).toEqual([])

      clock.mockReturnValue(1_002_000)
      await user.click(cardOf('Mira Mirić').getByRole('button', { name: 'Odobri' }))
      await waitFor(() => expect(sent('23')).toHaveLength(1))
    } finally {
      vi.restoreAllMocks()
      server.stop()
    }
  }, SLOW)

  /** Neda's words are refused once, Mira's change with that reading, and Neda's second decision is held until answered. */
  async function withOneDecisionOut(second: 'approval' | 'refusal', readLater?: unknown[]) {
    let read = 0
    let answer: (response: Response) => void = () => {}
    const server = serverThat((path) => {
      if (path === '/api/verification') {
        read += 1

        return asTheList(
          read === 1 ? [neda(), mira()] : (read > 2 && readLater) || [neda(), mira('Volim kratke staze.')],
        )
      }

      return path === decisionPath('21')
        ? read === 1
          ? refused(THE_TEXT_WAS_CHANGED, 409)
          : new Promise<Response>((done) => {
              answer = done
            })
        : null
    })
    const user = setupUser()

    openQueue()
    await screen.findByRole('list', { name: /Čeka/ })
    vi.spyOn(performance, 'now').mockReturnValue(1_000_000)
    await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))
    await screen.findByText('Volim kratke staze.')
    await drawn()

    if (second === 'approval') {
      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))
    } else {
      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odbij' }))
      await user.type(screen.getByLabelText('Razlog odbijanja'), 'Prekratko.')
      await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))
    }

    await user.click(cardOf('Mira Mirić').getByRole('button', { name: 'Odobri' }))
    expect(cardOf('Mira Mirić').getByRole('alert')).toHaveTextContent(THE_TEXT_WAS_CHANGED)

    return { ...server, answer: (response: Response) => act(() => answer(response)) }
  }

  it('says both what was refused about the card that was out and why the press at the other was not heard', async () => {
    const server = await withOneDecisionOut('approval')

    try {
      server.answer(refused('O stavci je već odlučeno.', 409))

      await waitFor(() => expect(cardOf('Neda Nedić').getByRole('alert')).toHaveTextContent('O stavci je već odlučeno.'))
      expect(cardOf('Mira Mirić').getByRole('alert')).toHaveTextContent(THE_TEXT_WAS_CHANGED)
      expect(screen.getAllByRole('alert')).toHaveLength(2)
      /* Neda's answer opened her card, and Mira's, which an answer had opened, is named over the list: her press was
         never sent, so what is said of it is that her submission has changed. */
      expect(document.querySelector('.pending__elsewhere')).toHaveTextContent(changed('Mira Mirić'), {
        normalizeWhitespace: false,
      })
    } finally {
      vi.restoreAllMocks()
      server.stop()
    }
  }, SLOW)

  it('names no card over the list on a computer, where both sentences are on the screen and one was never sent', async () => {
    onA('desk')
    const server = await withOneDecisionOut('approval')

    try {
      const line = must(document.querySelector('.pending__elsewhere'), 'the line over the cards')

      /* Mira's press was swallowed while Neda's decision is still out. */
      expect(line).toBeEmptyDOMElement()

      server.answer(refused('O stavci je već odlučeno.', 409))
      await waitFor(() => expect(cardOf('Neda Nedić').getByRole('alert')).toHaveTextContent('O stavci je već odlučeno.'))

      expect(screen.getAllByRole('alert')).toHaveLength(2)
      expect(line).toBeEmptyDOMElement()
    } finally {
      vi.restoreAllMocks()
      server.stop()
    }
  }, SLOW)

  it('names a card that left after a swallowed press on it, and does not read out what the line has said', async () => {
    const server = await withOneDecisionOut('approval', [neda()])

    try {
      server.answer(refused('O stavci je već odlučeno.', 409))

      await waitFor(() => expect(screen.queryByRole('heading', { name: 'Mira Mirić' })).toBeNull())
      expect(screen.getByText(changed('Mira Mirić'))).not.toHaveAttribute('role')
      expect(screen.getAllByRole('alert')).toHaveLength(1)
      expect(document.querySelector('.pending__elsewhere')).toBeEmptyDOMElement()
    } finally {
      vi.restoreAllMocks()
      server.stop()
    }
  }, SLOW)

  it('keeps the sentence of the other card when the box that hands a card back is answered', async () => {
    const server = await withOneDecisionOut('refusal')

    try {
      server.answer(did())
      await waitFor(() => expect(screen.queryByRole('heading', { name: 'Neda Nedić' })).toBeNull())

      expect(cardOf('Mira Mirić').getByRole('alert')).toHaveTextContent(THE_TEXT_WAS_CHANGED)
      expect(screen.getAllByRole('alert')).toHaveLength(1)
    } finally {
      vi.restoreAllMocks()
      server.stop()
    }
  }, SLOW)

  for (const decided of ['the approval', 'the box'] as const) {
    it(`takes away what was said about a card when ${decided} of that card is taken`, async () => {
      let approval: (response: Response) => void = () => {}
      let refusal: (response: Response) => void = () => {}
      const { asked, stop } = serverThat((path, init) => {
        if (path === '/api/verification') {
          return asTheList([neda(), mira()])
        }

        if (path !== decisionPath('21')) {
          return null
        }

        return new Promise<Response>((done) => {
          if (JSON.parse(String(init?.body)).approved === true) {
            approval = done
          } else {
            refusal = done
          }
        })
      })

      try {
        const user = setupUser()

        openQueue()
        await screen.findByRole('list', { name: /Čeka/ })
        /* Both decisions of one card are out at once, the one thing this queue lets happen (`handBackGuarded`). */
        await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))
        await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odbij' }))
        await user.type(screen.getByLabelText('Razlog odbijanja'), 'Prekratko.')
        await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))
        expect(asked.filter((one) => one.path === decisionPath('21'))).toHaveLength(2)

        const [refusedFirst, takenThen] = decided === 'the approval' ? [refusal, approval] : [approval, refusal]

        act(() => refusedFirst(refused('O stavci je već odlučeno.', 409)))
        expect(await screen.findByRole('alert')).toHaveTextContent('O stavci je već odlučeno.')
        act(() => takenThen(did()))
        await waitFor(() => expect(screen.queryByRole('heading', { name: 'Neda Nedić' })).toBeNull())

        expect(screen.queryByText('O stavci je već odlučeno.')).toBeNull()
      } finally {
        stop()
      }
    }, SLOW)
  }

  it('is silent longer only for a key pressed on that card, not for one pressed on another', async () => {
    const server = hersChange()

    try {
      const user = setupUser()
      const clock = await openedAndChanged(user)

      await drawn()
      act(() => cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }).focus())
      clock.mockReturnValue(1_000_400)
      await user.keyboard('z')
      /* Past the half second of the change, which a key pressed on Neda's card did nothing to. */
      clock.mockReturnValue(1_000_800)
      await user.click(cardOf('Mira Mirić').getByRole('button', { name: 'Odobri' }))

      expect(server.toMira()).toHaveLength(1)
    } finally {
      vi.restoreAllMocks()
      server.stop()
    }
  }, SLOW)

  it('keeps silent longer for any key pressed on the card, one that decides nothing included', async () => {
    const server = hersChange()

    try {
      const user = setupUser()
      const clock = await openedAndChanged(user)

      await drawn()
      /* The card whose words did not change is silent about nothing: its press goes at once. */
      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))
      expect(server.asked.filter((one) => one.path === decisionPath('21'))).toHaveLength(2)
      act(() => cardOf('Mira Mirić').getByRole('button', { name: 'Odobri' }).focus())
      clock.mockReturnValue(1_000_400)
      await user.keyboard('z')
      clock.mockReturnValue(1_000_800)
      await user.click(cardOf('Mira Mirić').getByRole('button', { name: 'Odobri' }))

      expect(server.toMira()).toEqual([])
    } finally {
      vi.restoreAllMocks()
      server.stop()
    }
  }, SLOW)
})

/*
 * THE LINE OVER THE CARDS, AND A SENTENCE THAT OUTLIVES ITS CARD. Three biographies on a telephone, where each is folded
 * unless it is the open one, or on a computer, where every card is seen.
 */
describe('what is said over the list', () => {
  const ana = () => aBiographyOf(25, 'Ana Anić', '000014', 'Trčim uz reku.')
  const lineOverTheCards = () => must(document.querySelector('.pending__elsewhere'), 'the line over the cards')
  const toggleOf = (name: string) => cardOf(name).getByRole('button', { name: /^(Prikaži|Sakrij): / })

  /** Neda's and Mira's boxes both send, both are held, and then Ana is the card he reads. */
  async function twoRefusalsOut(readAgain: unknown[][]) {
    let read = 0
    const answers = new Map<string, (response: Response) => void>()
    const server = serverThat((path) => {
      if (path === '/api/verification') {
        read += 1

        return asTheList(readAgain[read - 2] ?? [neda(), mira(), ana()])
      }

      return path === decisionPath('21') || path === decisionPath('23')
        ? new Promise<Response>((done) => {
            answers.set(path, done)
          })
        : null
    })
    const user = setupUser()

    openQueue()
    await screen.findByRole('list', { name: /Čeka/ })

    for (const name of ['Neda Nedić', 'Mira Mirić']) {
      await user.click(cardOf(name).getByRole('button', { name: 'Odbij' }))
      await user.type(screen.getByLabelText('Razlog odbijanja'), 'Prekratko.')
      await atRest()
      await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))
    }

    await user.click(toggleOf('Ana Anić'))

    const answer = (id: string, reason: string) =>
      act(async () => {
        must(answers.get(decisionPath(id)), `the request for ${id}`)(refused(reason, 409))
      })

    return { ...server, answer }
  }

  it('names the card whose answer came last among those folded shut, not the first of the list', async () => {
    const server = await twoRefusalsOut([])

    try {
      await server.answer('23', 'O stavci je već odlučeno.')
      await screen.findByText('O stavci je već odlučeno.')
      expect(lineOverTheCards()).toHaveTextContent('Odgovor za "Mira Mirić"')
      await server.answer('21', 'Stavku trenutno drži drugi moderator.')
      await screen.findByText('Stavku trenutno drži drugi moderator.')
      expect(lineOverTheCards()).toHaveTextContent('Odgovor za "Neda Nedić"')
    } finally {
      server.stop()
    }
  }, SLOW)

  it('says every sentence about a card that has left, and reads out one that was folded shut on it', async () => {
    const server = await twoRefusalsOut([[neda(), mira(), ana()], [ana()]])

    try {
      await server.answer('23', 'O stavci je već odlučeno.')
      await waitFor(() => expect(screen.getByRole('alert', { hidden: true })).toHaveTextContent('O stavci'))
      await server.answer('21', 'Stavku trenutno drži drugi moderator.')
      await waitFor(() => expect(screen.queryByRole('heading', { name: 'Neda Nedić' })).toBeNull())

      expect(lineOverTheCards()).toBeEmptyDOMElement()
      expect(screen.getAllByRole('alert').map((one) => one.textContent)).toEqual([
        'O stavci je već odlučeno.',
        'Stavku trenutno drži drugi moderator.',
      ])
    } finally {
      server.stop()
    }
  }, SLOW)

  for (const [how, answered] of [
    ['the route refused', () => refused('Stavku trenutno drži drugi moderator.', 409)],
    ['the connection did not bring', () => Promise.reject(new TypeError('Failed to fetch'))],
  ] as const) {
    for (const [where, band] of [
      ['on a telephone', 'phone'],
      ['on a computer', 'desk'],
    ] as const) {
      it(`names the card whose answer ${how} while he writes on another, ${where}`, async () => {
        onA(band)
        let answer: () => void = () => {}
        const server = serverThat((path) => {
          if (path === '/api/verification') {
            return asTheList([neda(), mira()])
          }

          return path === decisionPath('21')
            ? new Promise<Response>((done, failed) => {
                answer = () => void Promise.resolve(answered()).then(done, failed)
              })
            : null
        })

        try {
          const user = setupUser()

          openQueue()
          await screen.findByRole('list', { name: /Čeka/ })
          await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))
          await user.click(cardOf('Mira Mirić').getByRole('button', { name: 'Odbij' }))
          expect(lineOverTheCards()).toBeEmptyDOMElement()
          await act(async () => answer())

          await cardOf('Neda Nedić').findByRole('alert')

          expect(lineOverTheCards()).toHaveTextContent('Odgovor za "Neda Nedić"')
        } finally {
          server.stop()
        }
      }, SLOW)
    }
  }

  /** Neda's approval is refused, and the list read after it no longer holds her. */
  async function nedaLeaves(folded: boolean, reason = 'O stavci je već odlučeno.') {
    let read = 0
    const server = serverThat((path) => {
      if (path === '/api/verification') {
        read += 1

        return asTheList(read === 1 ? [neda(), mira()] : [mira()])
      }

      return path === decisionPath('21') ? refused(reason, 409) : null
    })
    const user = setupUser()

    openQueue()
    await screen.findByRole('list', { name: /Čeka/ })

    if (folded) {
      await user.click(toggleOf('Mira Mirić'))
    }

    await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Neda Nedić' })).toBeNull())

    return server
  }

  for (const [where, band, folded] of [
    ['on a telephone, where an answer opened it', 'phone', false],
    ['on a computer, where it is seen though another card was opened', 'desk', true],
  ] as const) {
    it(`leaves the sentence of a card that has left standing and does not read it out again, ${where}`, async () => {
      onA(band)
      const server = await nedaLeaves(folded)

      try {
        expect(screen.getByText('O stavci je već odlučeno.')).toBeInTheDocument()
        expect(screen.queryByRole('alert')).toBeNull()
      } finally {
        server.stop()
      }
    }, SLOW)
  }

  it('names the card that changed and left, and reads that out where nothing of it was heard', async () => {
    const server = await nedaLeaves(true, THE_TEXT_WAS_CHANGED)

    try {
      expect(screen.getByRole('alert').textContent).toBe(changed('Neda Nedić'))
      expect(screen.queryByText(THE_TEXT_WAS_CHANGED)).toBeNull()
    } finally {
      server.stop()
    }
  }, SLOW)

  it('names the card that changed and left where its sentence was seen, without reading it out again', async () => {
    onA('desk')
    const server = await nedaLeaves(false, THE_TEXT_WAS_CHANGED)

    try {
      expect(screen.getByText(changed('Neda Nedić'))).not.toHaveAttribute('role')
      expect(screen.queryByRole('alert')).toBeNull()
    } finally {
      server.stop()
    }
  }, SLOW)

  const drawn = () => act(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))

  /**
   * Three cards on a telephone, Ana the one he reads. Neda's approval is out; the box of Ana's card is refused as
   * changed, and the list read after it holds Mira's new words, so a press on her card is swallowed.
   */
  async function aRefusalAndASwallowedPress(order: 'refused first' | 'swallowed first', readLast?: unknown[]) {
    let read = 0
    let answerNeda: () => void = () => {}
    const server = serverThat((path) => {
      if (path === '/api/verification') {
        read += 1

        return asTheList(
          read === 1 ? [neda(), mira(), ana()] : (read > 2 && readLast) || [neda(), mira('Volim kratke staze.'), ana()],
        )
      }

      if (path === decisionPath('25')) {
        return refused(THE_TEXT_WAS_CHANGED, 409)
      }

      return path === decisionPath('21')
        ? new Promise<Response>((done) => {
            answerNeda = () => done(refused('O stavci je već odlučeno.', 409))
          })
        : null
    })
    const user = setupUser()

    openQueue()
    await screen.findByRole('list', { name: /Čeka/ })
    vi.spyOn(performance, 'now').mockReturnValue(1_000_000)
    await user.click(toggleOf('Ana Anić'))
    await user.click(cardOf('Ana Anić').getByRole('button', { name: 'Odobri' }))
    await screen.findByText('Volim kratke staze.')
    await drawn()
    await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))

    if (order === 'refused first') {
      await act(async () => answerNeda())
      expect(lineOverTheCards().textContent).toBe(notAccepted('Neda Nedić'))
    }

    await user.click(cardOf('Mira Mirić').getByRole('button', { name: 'Odobri' }))

    return { server, answerNeda: () => act(async () => answerNeda()) }
  }

  it('says the change over a refusal that came before it, which stays on its own card', async () => {
    const { server } = await aRefusalAndASwallowedPress('refused first')

    try {
      expect(lineOverTheCards().textContent).toBe(changed('Mira Mirić'))
      expect(cardOf('Neda Nedić').getByRole('alert', { hidden: true })).toHaveTextContent('O stavci je već odlučeno.')
    } finally {
      vi.restoreAllMocks()
      server.stop()
    }
  }, SLOW)

  it('says a refusal that came after a swallowed press, which stays on its own card', async () => {
    const { server, answerNeda } = await aRefusalAndASwallowedPress('swallowed first')

    try {
      expect(lineOverTheCards().textContent).toBe(changed('Mira Mirić'))
      await answerNeda()
      expect(lineOverTheCards().textContent).toBe(notAccepted('Neda Nedić'))
      expect(cardOf('Mira Mirić').getByRole('alert', { hidden: true })).toHaveTextContent(THE_TEXT_WAS_CHANGED)
    } finally {
      vi.restoreAllMocks()
      server.stop()
    }
  }, SLOW)

  it('does not read out again what the line said of a folded card, once that card has left', async () => {
    /* Mira's card is never opened: nothing on it was heard, and the line over the cards is where the words were said. */
    const { server, answerNeda } = await aRefusalAndASwallowedPress('swallowed first', [neda(), ana()])

    try {
      expect(lineOverTheCards().textContent).toBe(changed('Mira Mirić'))
      await answerNeda()
      await waitFor(() => expect(screen.queryByRole('heading', { name: 'Mira Mirić' })).toBeNull())

      expect(screen.getByText(changed('Mira Mirić'), { ignore: '.pending__elsewhere' })).not.toHaveAttribute('role')
    } finally {
      vi.restoreAllMocks()
      server.stop()
    }
  }, SLOW)

  it('reads out the sentence of a card that has left where it was folded shut and so never heard', async () => {
    const server = await nedaLeaves(true)

    try {
      expect(screen.getByRole('alert')).toHaveTextContent('O stavci je već odlučeno.')
    } finally {
      server.stop()
    }
  }, SLOW)
})

describe('what a case of this file may end in', () => {
  it('is an assertion and never its own clock: every wait is given less time than a case has', () => {
    expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
  })
})
