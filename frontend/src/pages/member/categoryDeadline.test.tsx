import { act, cleanup, configure, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../../data/client'
import { neverPaidAsServed } from '../../test/neverPaid'
import { renderAt } from '../../test/render'
import { answeringCategory, anInvoice, invoiceAsServed, refused, serverThat, type CategoryAnswered } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'

/**
 * WHAT STANDS UNDER THE TWO OPTIONS OF „MOJA ČLANARINA" ONCE THE DEADLINE HAS PASSED.
 *
 * <p>From 1 January at 10.00 both options are held, and the line under them went on telling a member
 * with the right that the beginners' category was still open to him (PDL 26.12.2026, derived from the
 * decisions on the deadline: the deadline sentence stands there instead). Who has lost the right is told
 * why beside it, as before the deadline: his wish stays ticked and he runs in his age band (PDL P7,
 * 27.09.2026).
 *
 * <p><b>The axes, counted:</b> the deadline open or passed, the beginners' right held or lost, and the fee
 * paid or not. Eight readers, each shown what is his and nothing else of the three sentences.
 *
 * <p><b>The day the screen reads is set against the server's answer on purpose:</b> `open` is the server's,
 * because the deadline is an hour and the portal's clock knows days. So the open deadline is read on 1
 * January and the passed one inside the yearly window, and a screen that asked its own calendar is caught.
 *
 * <p>And the box drawn before 10.00 and pressed after it: the server refuses, and the box is held from then
 * on under the deadline sentence, said once and as a status.
 */
const ME = '000013'
const OPEN_DAY = '2027-01-01'
const SHUT_DAY = '2026-11-25'

const AVAILABLE = 'Početnička kategorija ti je još uvek dostupna.'
const LOST =
  'Početnička kategorija ti je nedostupna, jer si zvaničnu sezonu završio sa 12 i više bodova.'
const PASSED = 'Rok za izbor kategorije je istekao 1. januara u 10.00.'

configure({ asyncUtilTimeout: SLOW / 2 })

const stops: (() => void)[] = []

afterEach(() => {
  cleanup()

  while (stops.length > 0) {
    stops.pop()?.()
  }
})

function server(said: CategoryAnswered) {
  clearResourceCache()
  stops.push(serverThat((path) => (path === '/api/me/category' ? answeringCategory(said) : null)).stop)
}

const ASKED = [
  { open: true, allowed: true, expected: [AVAILABLE] },
  { open: true, allowed: false, expected: [LOST] },
  { open: false, allowed: true, expected: [PASSED] },
  { open: false, allowed: false, expected: [PASSED, LOST] },
].flatMap((one) => [
  { ...one, paid: true },
  { ...one, paid: false },
])

/** The box of the member who has a member number and whose fee stands, read on 1 January. */
const theBox = async () => {
  renderAt('/sr/moja-clanarina', 'competitor', ME, undefined, OPEN_DAY)

  return within(await screen.findByRole('group', { name: /U kojoj kategoriji se takmičiš 2027/ }))
}

/** A box drawn while the deadline stood open, whose press the server answers with `answer`. */
function serverAnswersThePress(said: CategoryAnswered, answer: () => Response | Promise<Response>) {
  clearResourceCache()
  stops.push(
    serverThat((path, init) => {
      if (path !== '/api/me/category') {
        return null
      }

      return init?.method === 'PUT' ? answer() : answeringCategory(said)
    }).stop,
  )
}

const OPEN_STILL: CategoryAnswered = {
  season: 2027,
  firstSeason: false,
  firstSeasonAllowed: true,
  category: 'M40-54',
  open: true,
}

describe('the sentence under the choice of category', () => {
  it.each(ASKED)(
    'deadline open $open, right held $allowed, fee paid $paid',
    async ({ open, allowed, paid, expected }) => {
      const day = open ? OPEN_DAY : SHUT_DAY

      if (!paid) {
        stops.push(neverPaidAsServed({}).stop)
        stops.push(invoiceAsServed(anInvoice(2027, 'RSD')).stop)
      }

      server({ season: 2027, firstSeason: false, firstSeasonAllowed: allowed, category: 'M40-54', open })

      renderAt('/sr/moja-clanarina', paid ? 'competitor' : 'visitor', paid ? ME : null, undefined, day)

      const box = await screen.findByRole('group', { name: /U kojoj kategoriji se takmičiš 2027/ })

      for (const sentence of expected) {
        expect(within(box).getByText(sentence)).toBeVisible()
      }

      for (const other of [AVAILABLE, LOST, PASSED].filter((sentence) => !expected.includes(sentence))) {
        expect(within(box).queryByText(other)).not.toBeInTheDocument()
      }

      /* A sentence read off the server answers no press, so it is no status. */
      expect(within(box).queryByRole('status')).not.toBeInTheDocument()

      const [age, beginners] = within(box).getAllByRole('radio')

      expect(age).toHaveProperty('disabled', !open)
      expect(beginners).toHaveProperty('disabled', !open || !allowed)
    },
    SLOW,
  )

  it('keeps the reason for a wish the right no longer stands behind, once the deadline has passed', async () => {
    server({ ...OPEN_STILL, firstSeason: true, firstSeasonAllowed: false, open: false })

    const box = await theBox()

    expect(box.getByRole('radio', { name: 'U početničkoj kategoriji' })).toBeChecked()
    expect(box.getByText(PASSED)).toBeVisible()
    expect(box.getByText(LOST)).toBeVisible()
  }, SLOW)

  it.each([true, false])(
    'holds the box once the server has refused the press for the deadline, the right held %s',
    async (firstSeasonAllowed) => {
      serverAnswersThePress({ ...OPEN_STILL, firstSeason: true, firstSeasonAllowed }, () =>
        refused('theChoiceIsShut', 409),
      )

      const box = await theBox()

      await setupUser().click(box.getByRole('radio', { name: 'U svojoj starosnoj kategoriji' }))

      /* Once: a second copy of the sentence would be a second match here. */
      expect(await box.findByText(PASSED)).toHaveAttribute('role', 'status')
      expect(box.queryByText(AVAILABLE)).not.toBeInTheDocument()

      /* The deadline takes no right away: only who has none is told why. */
      expect(box.queryByText(LOST) !== null).toBe(!firstSeasonAllowed)
      /* The radio pressed is disabled by the answer, so the focus goes to the sentence. */
      expect(box.getByText(PASSED)).toHaveFocus()

      for (const radio of box.getAllByRole('radio')) {
        expect(radio).toBeDisabled()
      }
    },
    SLOW,
  )

  /* A refusal the screen has no sentence for and an error of the server: neither is a passed deadline. */
  it.each([
    ['another refusal', () => refused('theFormIsNotComplete'), 'Zahtev nije prihvaćen (theFormIsNotComplete).'],
    ['an error of the server', () => new Response(null, { status: 500 }), /greška 500/],
  ])('keeps the box open and the focus on it after %s', async (_, answer, sentence) => {
    serverAnswersThePress(OPEN_STILL, answer)

    const box = await theBox()
    const beginners = box.getByRole('radio', { name: 'U početničkoj kategoriji' })

    await setupUser().click(beginners)

    expect(await box.findByRole('alert')).toHaveTextContent(sentence)
    expect(box.queryByText(PASSED)).not.toBeInTheDocument()
    expect(box.getByText(AVAILABLE)).toBeVisible()
    expect(beginners).toHaveFocus()

    for (const radio of box.getAllByRole('radio')) {
      expect(radio).toBeEnabled()
    }
  }, SLOW)

  /* While the request is out the box is only marked, so the focus stays on it, and a second press sends nothing. */
  it('keeps the focus and sends one write while the first is out', async () => {
    clearResourceCache()
    let release: () => void = () => undefined
    const server = serverThat((path, init) => {
      if (path !== '/api/me/category') {
        return null
      }

      return init?.method === 'PUT'
        ? new Promise<Response>((done) => {
            release = () => done(refused('theChoiceIsShut', 409))
          })
        : answeringCategory(OPEN_STILL)
    })
    stops.push(server.stop)

    const box = await theBox()
    const user = setupUser()
    const beginners = box.getByRole('radio', { name: 'U početničkoj kategoriji' })

    await user.click(beginners)

    expect(beginners).toHaveFocus()
    expect(beginners).toHaveAttribute('aria-disabled', 'true')
    expect(beginners).toBeEnabled()

    await user.click(beginners)

    expect(server.asked.filter((one) => one.init?.method === 'PUT')).toHaveLength(1)

    /* He has moved on by the time the answer comes, and keeps his place. */
    const elsewhere = document.querySelector<HTMLElement>('header a')

    act(() => elsewhere?.focus())
    act(() => release())

    expect(await box.findByText(PASSED)).not.toHaveFocus()
    expect(elsewhere).toHaveFocus()
  }, SLOW)

  /* The focus that fell to the body while the request was out goes to the sentence too. */
  it('takes a focus that is on nothing to the sentence of the deadline', async () => {
    let release: () => void = () => undefined
    serverAnswersThePress(OPEN_STILL, () => new Promise<Response>((done) => {
      release = () => done(refused('theChoiceIsShut', 409))
    }))

    const box = await theBox()
    const beginners = box.getByRole('radio', { name: 'U početničkoj kategoriji' })

    await setupUser().click(beginners)
    act(() => beginners.blur())

    /* Where the focus is in the very moment the sentence is drawn, and not only once everything has settled. */
    const focusedAsDrawn: (Element | null)[] = []
    const drawing = new MutationObserver(() => {
      if (focusedAsDrawn.length === 0 && box.queryByText(PASSED) !== null) {
        focusedAsDrawn.push(document.activeElement)
      }
    })

    drawing.observe(document.body, { childList: true, subtree: true })
    act(() => release())

    const sentence = await box.findByText(PASSED)

    await waitFor(() => expect(focusedAsDrawn).toHaveLength(1))
    drawing.disconnect()

    expect(focusedAsDrawn[0]).toBe(sentence)
    expect(sentence).toHaveFocus()
  }, SLOW)
})
