import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, vi } from 'vitest'
import sr from '../../i18n/sr.json'
import { must } from '../../test/at'
import { atRest } from '../../test/atRest'
import { matchingMedia } from '../../test/media'
import { renderAt } from '../../test/render'
import { did, refused, serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { openTheCardOf } from '../../test/theCardOfTeams'
import { THE_COMMENTS_WAITING, openTheWaitingComments } from '../../test/theScreenOfEvents'
import { setupUser } from '../../test/user'
import { pictureOn, thePictureFails } from '../../test/waitingPicture'
import { decisionPath } from './verificationWrites'
import { forgetTheHand } from './lettersHand'
import { THE_WINDOW, theWindowHearsLetters } from '../../test/theWindowOfModeration'

/**
 * THE CARDS OF VERIFICATION AFTER THE APPROVED DRAFT (owner, 28.11.2026: „Odobravam ekrane"; draft
 * `predlozi/admin/nacrti/07-kartice.html`), on the three queues one screen draws: the racing profile, the comments
 * and the new teams.
 *
 * <ul>
 * <li><b>O4:</b> a text shows its first four lines and „Prikaži ceo tekst" where there is more; a proposal of a team
 * is a closed card whose fields open on „Ispravi".
 * <li><b>O13:</b> no choice of cards (and since 19.12.2026 no „Odobri sve" either: each is approved in its window),
 * and a text whose end was not opened is NOT unseen („Dva pitanja").
 * <li><b>O11:</b> the keys of the list, heard only on a card in focus and never from a field in it.
 * <li><b>P1 to P5</b> („Kartice verifikacije, pitanja P1 do P5", 03.12.2026): the card of a picture never folds on a
 * telephone; S puts the focus on the circle; Enter shows the whole text at the width of a computer and folds the
 * card on a telephone; the sentence of a picture that cannot be loaded stands in the head.
 * </ul>
 *
 * <p>Every case serves the list itself (`serverThat`), and every list has its card of interest away from the top,
 * so a screen that answered for the first card is told apart from one that answered for the right one.
 */

/* EVERY WAIT OF THIS FILE IS GIVEN HALF OF THE TIME A CASE HAS, so a wait that never succeeds fails on its own
   assertion and not on the clock of its case (`saveWhileSaving.test.tsx`, the presedent). */
configure({ asyncUtilTimeout: SLOW / 2 })

const RATING = { organisation: 4, value: 3, ambience: 5 }

const SHORT = 'Volim duge staze i društvo.'

/** Long enough to be cut at four lines by the measure below, and none of it a prefix of the short one. */
const LONG = `Trčim od 2009. godine. ${'Polumaraton sam istrčao više puta, maraton dvaput, a planine svake godine. '.repeat(6)}`

function aBiography(id: number, who: string, memberNumber: string, body: string) {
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
    rating: { organisation: 0, value: 0, ambience: 0 },
  }
}

function aPicture(id: number, who: string, memberNumber: string, photoId: number) {
  return {
    ...aBiography(id, who, memberNumber, ''),
    kind: 'photo' as const,
    photoId,
    crop: { x: 0.4, y: 0.6, size: 0.5 },
  }
}

function aComment(id: number, who: string, memberNumber: string, event: string, body: string) {
  return {
    ...aBiography(id, who, memberNumber, body),
    queue: 'comments' as const,
    kind: '' as const,
    subject: event,
    subjectId: '7',
    rating: RATING,
  }
}

function aProposal(id: number, who: string, memberNumber: string, name: string) {
  return {
    ...aBiography(id, who, memberNumber, `Tim iz grada, ${name}.`),
    queue: 'teams' as const,
    kind: '' as const,
    subject: name,
    city: 'Zaječar',
    country: 'RS',
    link: '',
  }
}

const MIRA = aBiography(21, 'Mira Mirić', '000013', SHORT)
const NEDA = aPicture(22, 'Neda Nedić', '000011', 9)
const VESNA = aBiography(23, 'Vesna Vesić', '000015', LONG)

/* Three proposals by three members who are in no team (`test/mock/competitors.json`). */
const TIMOK = aProposal(31, 'Časlav Radenković', '000004', 'Timočki vukovi')
const MORAVA = aProposal(32, 'Ognjen Perišić', '000008', 'Moravski maratonci')
const NISAVA = aProposal(33, 'Jovan Jović', '000006', 'Nišavski koraci')

const asTheList = (rows: unknown[]): Response =>
  new Response(JSON.stringify(rows), { status: 200, headers: { 'content-type': 'application/json' } })

/** The card a heading names, as an element and as a scope to look in. */
const cardElement = (name: string): HTMLElement =>
  must(screen.getByRole('heading', { name }).closest('li'), `the card of ${name}`)

const cardOf = (name: string) => within(cardElement(name))

/** The decisions sent, by the address each went to and what it said. */
function decisionsIn(asked: { path: string; init?: RequestInit }[]): { path: string; body: Record<string, unknown> }[] {
  return asked
    .filter((one) => one.path.endsWith('/decision'))
    .map((one) => ({ path: one.path, body: JSON.parse(String(one.init?.body)) }))
}

/** A queue served from the list given, deciding every row it is asked about. */
function aQueueOf(rows: unknown[]) {
  return serverThat((path) =>
    path === '/api/verification' ? asTheList(rows) : path.endsWith('/decision') ? did() : null,
  )
}

/**
 * THE FOUR LINES, AS A BROWSER WOULD MEASURE THEM. jsdom lays nothing out, so a box is given the two heights the
 * clamp is asked about: what it holds is taller than four lines when the text is longer than a hundred characters,
 * and a box of four lines is 80 px. The observer is kept, so a case can say the box changed size.
 */
function measuringTheLines(tallerThan = 100) {
  const watchers: (() => void)[] = []
  let longerThan = tallerThan
  /* Put back by hand and not by `vi.unstubAllGlobals`, which would take the suite's own stubs with it. */
  const had = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver')

  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    writable: true,
    /* Told about a change only once it was asked to watch a box, as a browser's is. */
    value: class {
      changed: () => void

      constructor(changed: () => void) {
        this.changed = changed
      }

      observe(): void {
        watchers.push(this.changed)
      }

      disconnect(): void {}
    },
  })
  const scroll = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return (this.textContent ?? '').length > longerThan ? 200 : 40
  })
  const client = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(80)

  return {
    /** The window changed, and every box is asked again; from now on a text this long is cut. */
    resized(nowTallerThan: number): void {
      longerThan = nowTallerThan
      act(() => {
        for (const one of watchers) {
          one()
        }
      })
    },
    stop(): void {
      scroll.mockRestore()
      client.mockRestore()

      if (had === undefined) {
        Reflect.deleteProperty(globalThis, 'ResizeObserver')
      } else {
        Object.defineProperty(globalThis, 'ResizeObserver', had)
      }
    },
  }
}

/** The width of a computer, or of a telephone (`51.25em`, the width from which every card is open). */
function atTheWidth(wide: boolean): () => void {
  const was = window.matchMedia

  window.matchMedia = matchingMedia((query) => wide && query.includes('51.25em'))

  return () => {
    window.matchMedia = was
  }
}

/** The picture of a card arrives, of a shape the circle can be moved over: the sliders come with it. */
function thePictureArrivesWhole(name: string): void {
  const picture = pictureOn(cardOf(name))

  Object.defineProperty(picture, 'naturalWidth', { value: 800, configurable: true })
  Object.defineProperty(picture, 'naturalHeight', { value: 800, configurable: true })
  fireEvent.load(picture)
}

const openProfiles = () => renderAt(`/sr/${THE_WINDOW}`, 'moderator')

/**
 * The card of the comment in the window of the comments of its event on the screen „Događaji”, where a comment is decided since
 * phase 4 of that screen (the plan of 20.12.2026), which is not a member's: the role is changed first, as the teams'
 * half of these cases does.
 */
async function theCommentsOfTheEvent(user: ReturnType<typeof setupUser>, router: { navigate: (to: string) => Promise<void> }) {
  await user.selectOptions(await screen.findByLabelText('Uloga'), 'superadmin')
  await router.navigate(THE_COMMENTS_WAITING)
  await openTheWaitingComments(user)
  await screen.findByRole('heading', { name: 'Mrazaton' })
}

describe('the text on a card', () => {
  it('offers the whole text where it is cut, shows it on the press and hides it again, and nothing where it fits', async () => {
    const lines = measuringTheLines()
    const server = aQueueOf([MIRA, NEDA, VESNA])

    try {
      const user = setupUser()

      openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })

      expect(cardOf('Mira Mirić').queryByRole('button', { name: sr.verification.wholeText })).toBeNull()

      const more = await waitFor(() => cardOf('Vesna Vesić').getByRole('button', { name: sr.verification.wholeText }))

      /* It names the text it opens, and the text is all in the document, cut only to the eye. */
      expect(more).toHaveAttribute('aria-expanded', 'false')
      expect(must(document.getElementById(String(more.getAttribute('aria-controls'))), 'the text').textContent).toBe(LONG)

      await user.click(more)

      expect(cardOf('Vesna Vesić').getByRole('button', { name: sr.verification.foldText })).toHaveAttribute(
        'aria-expanded',
        'true',
      )

      await user.click(cardOf('Vesna Vesić').getByRole('button', { name: sr.verification.foldText }))

      expect(cardOf('Vesna Vesić').getByRole('button', { name: sr.verification.wholeText })).toHaveAttribute(
        'aria-expanded',
        'false',
      )
    } finally {
      server.stop()
      lines.stop()
    }
  }, SLOW)

  it('asks again when the box changes size, so a text that fit is offered whole once it is cut', async () => {
    const lines = measuringTheLines(1000)
    const server = aQueueOf([MIRA, NEDA, VESNA])

    try {
      openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })

      expect(cardOf('Vesna Vesić').queryByRole('button', { name: sr.verification.wholeText })).toBeNull()

      lines.resized(100)

      expect(await cardOf('Vesna Vesić').findByRole('button', { name: sr.verification.wholeText })).toBeVisible()
      expect(cardOf('Mira Mirić').queryByRole('button', { name: sr.verification.wholeText })).toBeNull()
    } finally {
      server.stop()
      lines.stop()
    }
  }, SLOW)

  it('draws the line under the name of each sort: what a profile is, who wrote a comment, who sent a team', async () => {
    const server = serverThat((path) =>
      path === '/api/verification'
        ? asTheList([MIRA, NEDA, aComment(41, 'Andrija Pavlović', '000017', 'Mrazaton', SHORT), TIMOK, { ...NISAVA, country: '' }])
        : null,
    )

    try {
      const { router } = openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })

      expect(cardOf('Mira Mirić').getByText('Tekst biografije · 000013 · 20. 9. 2026.')).toBeVisible()
      expect(cardOf('Neda Nedić').getByText('Fotografija · 000011 · 20. 9. 2026.')).toBeVisible()

      const user = setupUser()

      await theCommentsOfTheEvent(user, router)

      expect(cardOf('Mrazaton').getByText('Andrija Pavlović · 000017 · 20. 9. 2026.')).toBeVisible()
      /* The three marks in one line, each said in words. */
      expect(cardOf('Mrazaton').getByRole('img', { name: 'Staza: 5 od 5' })).toBeVisible()

      /* The proposals are cards in the windows of the screen „Timovi” since phase 3 of it. */

      await user.selectOptions(await screen.findByLabelText('Uloga'), 'superadmin')
      await router.navigate('/sr/administracija/timovi')

      const timok = within(await openTheCardOf(user, /Timočki vukovi/))

      expect(timok.getByText('Časlav Radenković 000004 · 20. 9. 2026. · Tim iz grada, Timočki vukovi.')).toBeVisible()
      expect(timok.getByText('· Zaječar, Srbija')).toBeVisible()
      await user.click(screen.getByRole('button', { name: 'Zatvori' }))

      /* A proposal that names no country says the town alone, with no comma and no empty name after it. */
      expect(within(await openTheCardOf(user, /Nišavski koraci/)).getByText('· Zaječar')).toBeVisible()
    } finally {
      server.stop()
    }
  }, SLOW)
})

describe('a card whose sender is nobody in the record', () => {
  it('says so in the line under the name, in the window of its proposal', async () => {
    /* A row may be about nobody in the record at all (V9): the member was deleted after the proposal was sent. */
    const server = aQueueOf([{ ...TIMOK, who: '', memberNumber: '' }])

    try {
      const user = setupUser()

      renderAt('/sr/administracija/timovi', 'superadmin')

      const card = within(await openTheCardOf(user, /Timočki vukovi/))

      expect(card.getByText(new RegExp(`^${sr.verification.sentByAnonymous}`))).toBeVisible()
    } finally {
      server.stop()
    }
  }, SLOW)
})

describe('a long text whose end was never opened', () => {
  it('is approved by its own „Odobri”, without being opened first', async () => {
    const lines = measuringTheLines()
    const server = aQueueOf([MIRA, NEDA, VESNA])

    try {
      const user = setupUser()

      openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })
      await cardOf('Vesna Vesić').findByRole('button', { name: sr.verification.wholeText })

      await user.click(cardOf('Vesna Vesić').getByRole('button', { name: 'Odobri' }))

      await waitFor(() => {
        expect(decisionsIn(server.asked).map((one) => one.path)).toEqual([decisionPath('23')])
      })
    } finally {
      server.stop()
      lines.stop()
    }
  }, SLOW)
})

describe('the card of a picture', () => {
  it('never folds on a telephone, so the picture is seen with the card, while a card of a text folds', async () => {
    const server = aQueueOf([MIRA, NEDA, VESNA])

    try {
      openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })

      /* No arrow on the picture, and its part of the card stands open; the text's arrow is there and its part
         is shut until it is pressed (owner, P1, and 06.08.2026). */
      expect(cardOf('Neda Nedić').queryByRole('button', { name: /^Prikaži: / })).toBeNull()
      expect(must(document.getElementById('22-card'), 'the open part of the picture')).toHaveClass('pending__card--open')
      expect(must(document.getElementById('22-card'), 'the open part of the picture')).toContainElement(
        pictureOn(cardOf('Neda Nedić')),
      )

      const arrow = cardOf('Vesna Vesić').getByRole('button', { name: 'Prikaži: Vesna Vesić' })

      expect(arrow).toHaveAttribute('aria-controls', '23-card')
      expect(must(document.getElementById('23-card'), 'the part of the text')).not.toHaveClass('pending__card--open')
    } finally {
      server.stop()
    }
  }, SLOW)

  it('is not what a team is: the card of a proposal starts folded on a telephone, as the biography does', async () => {
    const server = aQueueOf([TIMOK])

    try {
      const user = setupUser()

      renderAt('/sr/administracija/timovi', 'superadmin')

      const card = within(await openTheCardOf(user, /Timočki vukovi/))

      expect(card.getByRole('button', { name: 'Prikaži: Timočki vukovi' })).toHaveAttribute('aria-expanded', 'false')
      expect(must(document.getElementById('31-card'), 'the part of the team')).not.toHaveClass('pending__card--open')
    } finally {
      server.stop()
    }
  }, SLOW)

  it('says in its head, under the row of its name and actions and not inside the part that folds, that its picture cannot be loaded', async () => {
    const server = aQueueOf([MIRA, NEDA, VESNA])

    try {
      openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })
      thePictureFails(cardOf('Neda Nedić'))

      const said = await cardOf('Neda Nedić').findByText(sr.verification.pictureUnavailable)
      const approve = cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' })

      expect(approve).toHaveAttribute('aria-disabled', 'true')
      expect(approve).toHaveAccessibleDescription(sr.verification.pictureUnavailable)
      const folding = must(document.getElementById('22-card'), 'the part that folds')

      expect(folding).not.toContainElement(said)
      expect(said.contains(approve)).toBe(false)
      expect(approve.compareDocumentPosition(said) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(said.compareDocumentPosition(folding) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    } finally {
      server.stop()
    }
  }, SLOW)
})

describe('the keys of the list of cards', () => {
  /* The window reads the letter the hand used on the one before it, which a case must not inherit from the one before. */
  beforeEach(() => {
    forgetTheHand()
  })

  it('O approves the card in focus, and the focus goes to the card after it', async () => {
    const server = aQueueOf([MIRA, NEDA, VESNA])

    try {
      const user = setupUser()

      openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })

      act(() => {
        cardElement('Neda Nedić').focus()
      })
      thePictureArrivesWhole('Neda Nedić')
      await theWindowHearsLetters()
      await user.keyboard('o')

      await waitFor(() => {
        expect(decisionsIn(server.asked).map((one) => one.path)).toEqual([decisionPath('22')])
      })
      await waitFor(() => {
        expect(cardElement('Vesna Vesić')).toHaveFocus()
      })
    } finally {
      server.stop()
    }
  }, SLOW)

  it('O on the last card gives the focus to the card above it, and not to the first', async () => {
    const server = aQueueOf([MIRA, VESNA, NEDA])

    try {
      const user = setupUser()

      openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })

      act(() => {
        cardElement('Neda Nedić').focus()
      })
      thePictureArrivesWhole('Neda Nedić')
      await theWindowHearsLetters()
      await user.keyboard('o')

      await waitFor(() => {
        expect(decisionsIn(server.asked).map((one) => one.path)).toEqual([decisionPath('22')])
      })
      await waitFor(() => {
        expect(cardElement('Vesna Vesić')).toHaveFocus()
      })
      expect(cardElement('Mira Mirić')).not.toHaveFocus()
    } finally {
      server.stop()
    }
  }, SLOW)

  it('leaves the focus where the moderator took it while the answer was out', async () => {
    let answer: (response: Response) => void = () => {}
    const server = serverThat((path) =>
      path === '/api/verification'
        ? asTheList([MIRA, NEDA, VESNA])
        : path === decisionPath('21')
          ? new Promise<Response>((resolve) => {
              answer = resolve
            })
          : null,
    )

    try {
      const user = setupUser()

      openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })

      act(() => {
        cardElement('Mira Mirić').focus()
      })
      await theWindowHearsLetters()
      await user.keyboard('o')
      await user.click(cardOf('Vesna Vesić').getByRole('button', { name: 'Odbij' }))

      const reason = screen.getByLabelText('Razlog odbijanja')

      await user.click(reason)
      await act(async () => {
        answer(did())
      })
      await waitFor(() => {
        expect(screen.queryByRole('heading', { name: 'Mira Mirić' })).toBeNull()
      })

      expect(reason).toHaveFocus()
    } finally {
      server.stop()
    }
  }, SLOW)

  it('is not heard from a field in the card, nor with a key held beside it', async () => {
    const server = aQueueOf([MIRA, NEDA, VESNA])

    try {
      const user = setupUser()

      openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })
      await user.click(cardOf('Vesna Vesić').getByRole('button', { name: 'Odbij' }))
      await user.type(screen.getByLabelText('Razlog odbijanja'), 'o')

      expect(screen.getByLabelText('Razlog odbijanja')).toHaveValue('o')

      act(() => {
        cardElement('Mira Mirić').focus()
      })
      await theWindowHearsLetters()
      await user.keyboard('{Control>}o{/Control}{Alt>}o{/Alt}{Meta>}o{/Meta}')

      expect(decisionsIn(server.asked)).toEqual([])
    } finally {
      server.stop()
    }
  }, SLOW)

  it('walks the cards with the arrows and with J and K, and stops at either end', async () => {
    const server = aQueueOf([MIRA, NEDA, VESNA])

    try {
      const user = setupUser()

      openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })

      act(() => {
        cardElement('Mira Mirić').focus()
      })
      await theWindowHearsLetters()
      await user.keyboard('{ArrowUp}')
      expect(cardElement('Mira Mirić')).toHaveFocus()
      await theWindowHearsLetters()
      await user.keyboard('{ArrowDown}')
      expect(cardElement('Neda Nedić')).toHaveFocus()
      await theWindowHearsLetters()
      await user.keyboard('j')
      expect(cardElement('Vesna Vesić')).toHaveFocus()
      await theWindowHearsLetters()
      await user.keyboard('{ArrowDown}')
      expect(cardElement('Vesna Vesić')).toHaveFocus()
      await theWindowHearsLetters()
      await user.keyboard('k')
      expect(cardElement('Neda Nedić')).toHaveFocus()
      await theWindowHearsLetters()
      await user.keyboard('{ArrowUp}')
      expect(cardElement('Mira Mirić')).toHaveFocus()
    } finally {
      server.stop()
    }
  }, SLOW)

  it('is one stop for Tab: only the card in focus is in its order, with its own controls', async () => {
    const server = aQueueOf([MIRA, NEDA, VESNA])

    try {
      openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })

      expect(cardElement('Mira Mirić')).toHaveAttribute('tabindex', '0')
      expect(cardElement('Vesna Vesić')).toHaveAttribute('tabindex', '-1')
      expect(cardOf('Mira Mirić').getByRole('button', { name: 'Odobri' })).not.toHaveAttribute('tabindex')
      expect(cardOf('Vesna Vesić').getByRole('button', { name: 'Odobri' })).toHaveAttribute('tabindex', '-1')

      act(() => {
        cardElement('Vesna Vesić').focus()
      })

      await waitFor(() => {
        expect(cardElement('Vesna Vesić')).toHaveAttribute('tabindex', '0')
      })
      expect(cardOf('Vesna Vesić').getByRole('button', { name: 'Odobri' })).not.toHaveAttribute('tabindex')
      expect(cardOf('Mira Mirić').getByRole('button', { name: 'Odobri' })).toHaveAttribute('tabindex', '-1')
    } finally {
      server.stop()
    }
  }, SLOW)

  it('gives a control that had a place in the order of Tab of its own that place back', async () => {
    const server = aQueueOf([MIRA, NEDA, VESNA])

    try {
      openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })

      /* A control of the card that carries a place of its own, put there as a component would put it. */
      const own = document.createElement('span')

      own.setAttribute('tabindex', '0')
      cardOf('Vesna Vesić').getByRole('button', { name: 'Odobri' }).after(own)

      act(() => {
        cardElement('Mira Mirić').focus()
        cardElement('Vesna Vesić').focus()
      })

      await waitFor(() => {
        expect(own).toHaveAttribute('tabindex', '0')
      })

      act(() => {
        cardElement('Mira Mirić').focus()
      })

      await waitFor(() => {
        expect(own).toHaveAttribute('tabindex', '-1')
      })

      /* And back: what it had is given back, not taken away. */
      act(() => {
        cardElement('Vesna Vesić').focus()
      })

      await waitFor(() => {
        expect(own).toHaveAttribute('tabindex', '0')
      })
    } finally {
      server.stop()
    }
  }, SLOW)

  it('V opens the box of the reason on the card in focus, and on the comments V opens nothing', async () => {
    const server = aQueueOf([MIRA, NEDA, VESNA, aComment(41, 'Andrija Pavlović', '000017', 'Mrazaton', SHORT)])

    try {
      const user = setupUser()
      const { router } = openProfiles()

      await screen.findByRole('list', { name: /Čeka/ })

      act(() => {
        cardElement('Vesna Vesić').focus()
      })
      await theWindowHearsLetters()
      await user.keyboard('v')

      expect(within(cardElement('Vesna Vesić')).getByLabelText('Razlog odbijanja')).toBeVisible()

      await theCommentsOfTheEvent(user, router)

      act(() => {
        cardElement('Mrazaton').focus()
      })
      await theWindowHearsLetters()
      await user.keyboard('v')

      expect(screen.queryByLabelText(/Napomena/)).toBeNull()
      expect(decisionsIn(server.asked)).toEqual([])
    } finally {
      server.stop()
    }
  }, SLOW)

  it('S puts the focus on the circle over the picture, and on a card with no picture it stays', async () => {
    const server = aQueueOf([MIRA, NEDA, VESNA])

    try {
      const user = setupUser()

      openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })
      thePictureArrivesWhole('Neda Nedić')

      const sliders = await cardOf('Neda Nedić').findAllByRole('slider')

      act(() => {
        cardElement('Neda Nedić').focus()
      })
      await theWindowHearsLetters()
      await user.keyboard('s')

      expect(sliders[0]).toHaveFocus()

      /* And the arrows then move the circle and not the focus: the slider is a field. */
      await theWindowHearsLetters()
      await user.keyboard('{ArrowDown}')
      expect(sliders[0]).toHaveFocus()

      act(() => {
        cardElement('Vesna Vesić').focus()
      })
      await theWindowHearsLetters()
      await user.keyboard('s')

      expect(cardElement('Vesna Vesić')).toHaveFocus()
    } finally {
      server.stop()
    }
  }, SLOW)

  it('Enter on a computer shows the whole text where it is cut and does nothing where it is not', async () => {
    const lines = measuringTheLines()
    const width = atTheWidth(true)
    const server = aQueueOf([MIRA, NEDA, VESNA])

    try {
      const user = setupUser()

      openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })
      await cardOf('Vesna Vesić').findByRole('button', { name: sr.verification.wholeText })

      act(() => {
        cardElement('Vesna Vesić').focus()
      })
      await theWindowHearsLetters()
      await user.keyboard('{Enter}')

      expect(cardOf('Vesna Vesić').getByRole('button', { name: sr.verification.foldText })).toHaveAttribute(
        'aria-expanded',
        'true',
      )
      /* Nothing folds at this width. */
      expect(cardOf('Vesna Vesić').getByRole('button', { name: 'Prikaži: Vesna Vesić' })).toHaveAttribute(
        'aria-expanded',
        'false',
      )

      act(() => {
        cardElement('Mira Mirić').focus()
      })
      await theWindowHearsLetters()
      await user.keyboard('{Enter}')

      expect(cardOf('Mira Mirić').getByRole('button', { name: 'Prikaži: Mira Mirić' })).toHaveAttribute(
        'aria-expanded',
        'false',
      )
    } finally {
      server.stop()
      width()
      lines.stop()
    }
  }, SLOW)

  /* ENTER ON A BUTTON OF THE CARD PRESSES THAT BUTTON (owner, P4: Enter on the card ITSELF; WCAG 2.1.1; review of PR
     869): the key is heard by the card from every control in it, and the card answers only to a press aimed at itself, so
     „Odbij” in the head opens its box of the reason, and the card neither shows its text nor folds. */
  it.each([
    ['a computer', true],
    ['a telephone', false],
  ])('Enter on „Odbij” in the head of a card opens the box of the reason, and does not show the text, on %s', async (_where, wide) => {
    const lines = measuringTheLines()
    const width = atTheWidth(wide)
    const server = aQueueOf([MIRA, NEDA, VESNA])

    try {
      const user = setupUser()

      openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })
      await cardOf('Vesna Vesić').findByRole('button', { name: sr.verification.wholeText })

      act(() => {
        cardOf('Vesna Vesić').getByRole('button', { name: 'Odbij' }).focus()
      })
      await theWindowHearsLetters()
      await user.keyboard('{Enter}')

      expect(within(cardElement('Vesna Vesić')).getByLabelText('Razlog odbijanja')).toBeVisible()
      expect(cardOf('Vesna Vesić').getByRole('button', { name: sr.verification.wholeText })).toHaveAttribute(
        'aria-expanded',
        'false',
      )
      expect(decisionsIn(server.asked)).toEqual([])
    } finally {
      server.stop()
      width()
      lines.stop()
    }
  }, SLOW)

  /* AND ON EVERY OTHER BUTTON OF THE CARD THE SAME (review of PR 872): the case above asks „Odbij” alone, so a card that
     took Enter from every button but that one passed it. Each button is pressed with Enter in turn and must receive its
     own click, which is counted at the button and kept from going further, so no button does its work and the card is
     left as it was; a card that takes the key prevents the click and presses its own control instead. */
  it.each([
    ['a computer', true],
    ['a telephone', false],
  ])('Enter on every button of a card presses that button and is not taken by the card, on %s', async (_where, wide) => {
    const lines = measuringTheLines()
    const width = atTheWidth(wide)
    const server = aQueueOf([MIRA, NEDA, VESNA])

    try {
      const user = setupUser()

      openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })
      await cardOf('Vesna Vesić').findByRole('button', { name: sr.verification.wholeText })

      const buttons = cardOf('Vesna Vesić').getAllByRole('button')
      const taken: string[] = []
      const moved: string[] = []
      /* What the card shows, read after EVERY press and not once at the end: a card folded by one press and unfolded by
         the next is back where it was, so a state read at the end cannot tell a card that took no key from one that took
         an even number of them (review of PR 875). Every button of the card is read by what it says of itself and NOT by
         its name: a button that says „show" turns into one that says „fold" when the card unfolds, so a read by the old
         name throws where it should have answered something else, and the comparison below never got to run (review of
         PR 876, NIZAK 1). The buttons that say nothing of folding give a dash, so a button that appears or goes also
         moves the card. */
      const shows = () =>
        cardOf('Vesna Vesić')
          .getAllByRole('button')
          .map((button) => button.getAttribute('aria-expanded') ?? '-')
          .join(' ')
      const asItStood = shows()

      for (const button of buttons) {
        let clicked = 0
        const count = (event: Event) => {
          clicked += 1
          event.stopPropagation()
        }

        button.addEventListener('click', count)
        act(() => {
          button.focus()
        })
        await theWindowHearsLetters()
        await user.keyboard('{Enter}')
        button.removeEventListener('click', count)

        const name = button.getAttribute('aria-label') ?? button.textContent ?? ''

        if (clicked !== 1) {
          taken.push(name)
        }

        if (shows() !== asItStood) {
          moved.push(name)
        }
      }

      /* More than „Odbij” and the two that show and fold, or the case asks what the one above already does. */
      expect(buttons.length).toBeGreaterThan(3)
      expect(taken).toEqual([])
      expect(moved).toEqual([])
      expect(cardOf('Vesna Vesić').getByRole('button', { name: sr.verification.wholeText })).toHaveAttribute(
        'aria-expanded',
        'false',
      )
      expect(cardOf('Vesna Vesić').getByRole('button', { name: 'Prikaži: Vesna Vesić' })).toHaveAttribute(
        'aria-expanded',
        'false',
      )
      expect(decisionsIn(server.asked)).toEqual([])
    } finally {
      server.stop()
      width()
      lines.stop()
    }
  }, SLOW)

  it('Enter on a telephone opens and folds the card, and the text stays cut', async () => {
    const lines = measuringTheLines()
    const width = atTheWidth(false)
    const server = aQueueOf([MIRA, NEDA, VESNA])

    try {
      const user = setupUser()

      openProfiles()
      await screen.findByRole('list', { name: /Čeka/ })
      await cardOf('Vesna Vesić').findByRole('button', { name: sr.verification.wholeText })

      act(() => {
        cardElement('Vesna Vesić').focus()
      })
      await theWindowHearsLetters()
      await user.keyboard('{Enter}')

      expect(cardOf('Vesna Vesić').getByRole('button', { name: 'Sakrij: Vesna Vesić' })).toHaveAttribute(
        'aria-expanded',
        'true',
      )
      expect(cardOf('Vesna Vesić').getByRole('button', { name: sr.verification.wholeText })).toHaveAttribute(
        'aria-expanded',
        'false',
      )

      await theWindowHearsLetters()
      await user.keyboard('{Enter}')

      expect(cardOf('Vesna Vesić').getByRole('button', { name: 'Prikaži: Vesna Vesić' })).toHaveAttribute(
        'aria-expanded',
        'false',
      )

      /* On the card of a picture, which does not fold, Enter does nothing. */
      act(() => {
        cardElement('Neda Nedić').focus()
      })
      await theWindowHearsLetters()
      await user.keyboard('{Enter}')

      expect(must(document.getElementById('22-card'), 'the part of the picture')).toHaveClass('pending__card--open')
      expect(cardOf('Vesna Vesić').getByRole('button', { name: 'Prikaži: Vesna Vesić' })).toHaveAttribute(
        'aria-expanded',
        'false',
      )
    } finally {
      server.stop()
      width()
      lines.stop()
    }
  }, SLOW)

  it('? opens the list of the keys this queue has, and the line under the list says the same ones', async () => {
    const server = aQueueOf([MIRA, NEDA, VESNA, aComment(41, 'Andrija Pavlović', '000017', 'Mrazaton', SHORT), TIMOK])

    try {
      const user = setupUser()
      const { router } = openProfiles()

      await screen.findByRole('list', { name: /Čeka/ })

      act(() => {
        cardElement('Neda Nedić').focus()
      })
      await theWindowHearsLetters()
      await user.keyboard('?')

      const keys = within(await screen.findByRole('dialog', { name: 'Prečice' }))

      expect(keys.getByText(sr.verification.keys.picture)).toBeVisible()
      expect(keys.getByText(sr.review.keys.refuse)).toBeVisible()
      expect(keys.queryByText(sr.verification.keys.amend)).toBeNull()

      await user.click(keys.getByRole('button', { name: 'Zatvori' }))

      const line = (): string => String(screen.getByRole('button', { name: /sve prečice/ }).closest('p')?.textContent)

      expect(line()).toBe('↑↓ kartica · O odobri · V odbij · S slika · Enter otvori · ? sve prečice')

      await theCommentsOfTheEvent(user, router)

      expect(line()).toBe('↑↓ kartica · O odobri · Enter otvori · ? sve prečice')

      await user.click(screen.getByRole('button', { name: /sve prečice/ }))

      const commentKeys = within(await screen.findByRole('dialog', { name: 'Prečice' }))

      expect(commentKeys.queryByText(sr.review.keys.refuse)).toBeNull()
      expect(commentKeys.queryByText(sr.verification.keys.picture)).toBeNull()

      await user.click(commentKeys.getByRole('button', { name: 'Zatvori' }))
      /* The proposal of a team has its own card in a window of the screen „Timovi” and no list of cards to walk, so the line of keys of that
         queue is what the window carries. */
      await user.selectOptions(await screen.findByLabelText('Uloga'), 'superadmin')
      await router.navigate('/sr/administracija/timovi')
      await openTheCardOf(user, /Timočki vukovi/)

      await user.click(screen.getByRole('button', { name: /sve prečice/ }))

      expect(within(await screen.findByRole('dialog', { name: 'Prečice' })).getByText(sr.verification.keys.amend)).toBeVisible()
    } finally {
      server.stop()
    }
  }, SLOW)
})

/**
 * THE CORRECTION OF A TEAM, IN THE WINDOW OF ITS PROPOSAL. Since phase 3 of the screen „Timovi” a proposal is decided in its own window over
 * the table (owner, 19.12.2026, PDL: „„Odobri sve” se uklanja sa timova”; svaka stavka se odobrava u svom prozoru), so there is one card on
 * the screen at a time, and what these cases held about several cards standing in one list (the sweep that skipped an open correction, the
 * correction kept on each of two cards, the key that opened the correction of the card in focus among them) has no card to stand on. What is
 * held here is what a card of a proposal does for itself.
 */
describe('the correction of a team', () => {
  const openTeams = () => renderAt('/sr/administracija/timovi', 'superadmin')

  /** The window of the proposal asked for is opened over the table, and the card in it is the one the cases below look at, asked again every time. */
  async function openedOn(user: ReturnType<typeof setupUser>, name: string): Promise<void> {
    await openTheCardOf(user, new RegExp(name))
  }

  const card = () =>
    within(must(within(screen.getByRole('dialog', { name: /^Predlog tima:/ })).getAllByRole('listitem')[0], 'the card in the window'))

  it('sends nothing of a change written over under the hand until it rests, from the head or from the correction', async () => {
    const WAS_CHANGED = 'Izmena tima je promenjena, pogledaj je ponovo.'
    let read = 0
    const server = serverThat((path) => {
      if (path === '/api/verification') {
        read += 1

        return asTheList([read === 1 ? MORAVA : { ...MORAVA, city: 'Niš' }])
      }

      return path === decisionPath('32') ? (read === 1 ? refused(WAS_CHANGED, 409) : did()) : null
    })
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1_000_000)

    try {
      const user = setupUser()

      openTeams()
      await openedOn(user, 'Moravski maratonci')
      await user.click(card().getByRole('button', { name: 'Odobri' }))
      expect(await card().findByRole('alert')).toHaveTextContent(WAS_CHANGED)
      await waitFor(() => expect(card().getByText(/· Niš/)).toBeVisible())

      await user.click(card().getByRole('button', { name: 'Odobri' }))
      await user.click(card().getByRole('button', { name: 'Ispravi' }))
      await user.click(card().getByRole('button', { name: 'Odobri sa ispravkom' }))

      expect(decisionsIn(server.asked)).toHaveLength(1)
      expect(card().getByRole('alert')).toHaveTextContent(WAS_CHANGED)

      clock.mockReturnValue(1_002_000)
      await atRest()
      await user.click(card().getByRole('button', { name: 'Odobri sa ispravkom' }))

      await waitFor(() => expect(decisionsIn(server.asked)).toHaveLength(2))
      expect(decisionsIn(server.asked)[1]?.body.seenTeam).toMatchObject({ city: 'Niš' })
    } finally {
      clock.mockRestore()
      server.stop()
    }
  }, SLOW)

  it('draws no field until „Ispravi”, and while it is open the head has no Odobri', async () => {
    const server = aQueueOf([TIMOK, MORAVA, NISAVA])

    try {
      const user = setupUser()

      openTeams()
      await openedOn(user, 'Moravski maratonci')

      expect(screen.queryByLabelText('Naziv tima')).toBeNull()

      const correct = card().getByRole('button', { name: 'Ispravi' })

      expect(correct).toHaveAttribute('aria-expanded', 'false')

      await user.click(correct)

      expect(correct).toHaveAttribute('aria-expanded', 'true')
      expect(card().getByLabelText('Naziv tima')).toHaveValue('Moravski maratonci')
      expect(card().queryByRole('button', { name: 'Odobri' })).toBeNull()
      expect(card().getByText(sr.verification.correcting)).toBeVisible()
      expect(decisionsIn(server.asked)).toEqual([])
    } finally {
      server.stop()
    }
  }, SLOW)

  it('sends what was corrected on „Odobri sa ispravkom”, beside the words the card showed', async () => {
    const server = aQueueOf([TIMOK, MORAVA, NISAVA])

    try {
      const user = setupUser()

      openTeams()
      await openedOn(user, 'Moravski maratonci')
      await user.click(card().getByRole('button', { name: 'Ispravi' }))

      const name = card().getByLabelText('Naziv tima')

      await user.clear(name)
      await user.type(name, 'Moravski orlovi')
      await user.click(card().getByRole('button', { name: 'Odobri sa ispravkom' }))

      await waitFor(() => {
        expect(decisionsIn(server.asked)).toHaveLength(1)
      })

      const [sent] = decisionsIn(server.asked)

      expect(sent?.path).toBe(decisionPath('32'))
      expect(sent?.body.team).toMatchObject({ name: 'Moravski orlovi' })
      expect(sent?.body.seenTeam).toMatchObject({ name: 'Moravski maratonci' })
    } finally {
      server.stop()
    }
  }, SLOW)

  it('gives up on „Odustani”: the proposal is as it was sent, the focus is on „Ispravi”, and Odobri sends it as sent', async () => {
    const server = aQueueOf([TIMOK, MORAVA, NISAVA])

    try {
      const user = setupUser()

      openTeams()
      await openedOn(user, 'Moravski maratonci')
      await user.click(card().getByRole('button', { name: 'Ispravi' }))

      const name = card().getByLabelText('Naziv tima')

      await user.clear(name)
      await user.type(name, 'Moravski orlovi')
      await user.click(card().getByRole('button', { name: 'Odustani' }))

      expect(card().getByRole('button', { name: 'Ispravi' })).toHaveFocus()
      expect(screen.queryByLabelText('Naziv tima')).toBeNull()

      await user.click(card().getByRole('button', { name: 'Odobri' }))

      await waitFor(() => {
        expect(decisionsIn(server.asked)).toHaveLength(1)
      })
      expect(decisionsIn(server.asked)[0]?.body.team).toMatchObject({ name: 'Moravski maratonci' })
    } finally {
      server.stop()
    }
  }, SLOW)

  it('gives up the same way on „Ispravi” pressed again, and on „Odbij” on the same card', async () => {
    const server = aQueueOf([TIMOK, MORAVA, NISAVA])

    try {
      const user = setupUser()

      openTeams()
      await openedOn(user, 'Moravski maratonci')

      for (const away of ['Ispravi', 'Odbij']) {
        await user.click(card().getByRole('button', { name: 'Ispravi' }))

        const name = card().getByLabelText('Naziv tima')

        await user.clear(name)
        await user.type(name, 'Moravski orlovi')
        await user.click(card().getByRole('button', { name: away }))

        expect(card().getByRole('heading', { name: 'Moravski maratonci' })).toBeVisible()
        expect(screen.queryByLabelText('Naziv tima')).toBeNull()
      }

      await user.click(screen.getByRole('button', { name: 'Odustani' }))
      await user.click(card().getByRole('button', { name: 'Odobri' }))

      await waitFor(() => {
        expect(decisionsIn(server.asked)).toHaveLength(1)
      })
      expect(decisionsIn(server.asked)[0]?.body.team).toMatchObject({ name: 'Moravski maratonci' })
    } finally {
      server.stop()
    }
  }, SLOW)

  it('I opens the correction of the card in focus, and a letter typed in its fields is a letter', async () => {
    const server = aQueueOf([TIMOK, MORAVA, NISAVA])

    try {
      const user = setupUser()

      openTeams()
      await openedOn(user, 'Moravski maratonci')

      act(() => {
        must(within(screen.getByRole('dialog', { name: /^Predlog tima:/ })).getAllByRole('listitem')[0], 'the card').focus()
      })
      /* A focus given from the code is a card nobody has seen until a frame has drawn it (`useTheLettersOfAQueue`). */
      await act(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
      await user.keyboard('i')

      const name = card().getByLabelText('Naziv tima')

      await user.type(name, 'o')
      await user.selectOptions(card().getByLabelText(/^Država/), 'BA')

      /* THE BOX OF THE DESCRIPTION IS A BOX TO TYPE IN TOO (`typedInto`, review of PR 869): „v” there is the letter of
         „Odbij” and „i” the letter of „Ispravi”, and neither is pressed. */
      const bio = card().getByLabelText('Opis tima')

      await user.type(bio, 'vi')

      expect(name).toHaveValue('Moravski maratoncio')
      expect(bio).toHaveValue('Tim iz grada, Moravski maratonci.vi')
      expect(screen.queryByLabelText('Razlog odbijanja')).toBeNull()
      expect(decisionsIn(server.asked)).toEqual([])
    } finally {
      server.stop()
    }
  }, SLOW)

  /* Gone from this describe: „lets no two proposals of one name through in one sweep: the second sees the team the first made” pressed the
     sweep, which is gone from the teams (owner, 19.12.2026, PDL: „„Odobri sve” se uklanja sa timova”; svaka stavka se odobrava u svom prozoru).
     The second proposal is now refused by the team the SERVER made of the first and read again, which this file's server (it decides and makes
     nothing) cannot answer; the same claim is held with the server that does, in `member/proposeTeam.test.tsx`, „lets no two proposals of one name
     through one after the other”. */
})

/**
 * A CORRECTION LEFT OPEN WHEN THE MODERATOR LEAVES THE SCREEN (review of PR 869, V1). What is typed is kept by the
 * session, which outlives the screen; which correction is open is the screen's, and the card comes back closed. What
 * is not on the card is not sent and not shown: its heading is the member's name for the team, its town is the
 * member's, „Odobri" sends the team as the member sent it, and what was typed does not refuse it. The card is the one in the window of its
 * proposal since phase 3 of the screen „Timovi”, and the window goes with the screen.
 */
describe('a correction left open when the screen is left', () => {
  const openTeams = () => renderAt('/sr/administracija/timovi', 'superadmin')

  async function openedOn(user: ReturnType<typeof setupUser>, name: string): Promise<void> {
    await openTheCardOf(user, new RegExp(name))
  }

  const card = () =>
    within(must(within(screen.getByRole('dialog', { name: /^Predlog tima:/ })).getAllByRole('listitem')[0], 'the card in the window'))

  /** „Ispravi" on Morava, a new name, a new town and a link typed, and the screen left for Rezultati and back, with the window of Morava opened again. */
  async function typedAndLeft(user: ReturnType<typeof setupUser>, router: { navigate: (to: string) => Promise<void> }) {
    await openedOn(user, 'Moravski maratonci')
    await user.click(card().getByRole('button', { name: 'Ispravi' }))

    const name = card().getByLabelText('Naziv tima')
    const town = card().getByLabelText('Mesto')
    const link = card().getByLabelText('Link')

    await user.clear(town)
    await user.type(town, 'Bor')
    await user.type(link, 'https://neko.example')
    await user.clear(name)
    await user.type(name, 'Moravski orlovi')

    await router.navigate(`/sr/${THE_WINDOW}`)
    await screen.findByRole('dialog', { name: 'Moderacija profila' })
    await router.navigate('/sr/administracija/timovi')
    await openedOn(user, 'Moravski maratonci')
  }

  it('comes back closed, under the name and in the town the member sent, and „Odobri” sends the team as sent', async () => {
    const server = aQueueOf([TIMOK, MORAVA, NISAVA])

    try {
      const user = setupUser()
      const { router } = openTeams()

      await typedAndLeft(user, router)

      expect(screen.queryByRole('heading', { name: 'Moravski orlovi' })).toBeNull()
      expect(screen.queryByLabelText('Naziv tima')).toBeNull()
      expect(card().getByRole('button', { name: 'Ispravi' })).toHaveAttribute('aria-expanded', 'false')
      expect(card().getByText('· Zaječar, Srbija')).toBeVisible()
      expect(card().queryByText(/Bor/)).toBeNull()

      await user.click(card().getByRole('button', { name: 'Odobri' }))

      await waitFor(() => {
        expect(decisionsIn(server.asked)).toHaveLength(1)
      })
      expect(decisionsIn(server.asked)[0]?.body.team).toEqual({
        name: 'Moravski maratonci',
        city: 'Zaječar',
        country: 'RS',
        bio: MORAVA.body,
        link: '',
      })
    } finally {
      server.stop()
    }
  }, SLOW)

  it('is not a reason to refuse the card, and opened again it starts from what the member sent', async () => {
    const server = aQueueOf([TIMOK, MORAVA, NISAVA])

    try {
      const user = setupUser()
      const { router } = openTeams()

      await openedOn(user, 'Moravski maratonci')
      await user.click(card().getByRole('button', { name: 'Ispravi' }))
      /* A town left empty, which a team cannot be made without (`refusal`). */
      await user.clear(card().getByLabelText('Mesto'))

      expect(card().getByRole('status')).toHaveTextContent(/moraju biti popunjeni/)

      await router.navigate(`/sr/${THE_WINDOW}`)
      await screen.findByRole('dialog', { name: 'Moderacija profila' })
      await router.navigate('/sr/administracija/timovi')
      await openedOn(user, 'Moravski maratonci')

      expect(card().getByRole('status')).toBeEmptyDOMElement()
      expect(card().getByRole('button', { name: 'Odobri' })).toHaveAttribute('aria-disabled', 'false')

      await user.click(card().getByRole('button', { name: 'Ispravi' }))

      expect(card().getByLabelText('Mesto')).toHaveValue('Zaječar')
    } finally {
      server.stop()
    }
  }, SLOW)

  /**
   * THE CORRECTION OPEN IS ANOTHER CARD'S (review of PR 869, round 2). „Odustani" does not take the typed name back
   * from the session (that is done when a correction is opened), so what was typed on Morava stays there while the
   * correction open is Nisava's. Only the card whose correction is open may read it: here the two cards are opened one
   * after the other, each in its own window.
   */
  it('what was typed on one card and given up is not read by it while another card is the one open', async () => {
    const server = aQueueOf([TIMOK, MORAVA, NISAVA])

    try {
      const user = setupUser()

      openTeams()
      await openedOn(user, 'Moravski maratonci')
      await user.click(card().getByRole('button', { name: 'Ispravi' }))

      const name = card().getByLabelText('Naziv tima')

      await user.clear(name)
      await user.type(name, 'Moravski orlovi')
      await user.click(card().getByRole('button', { name: 'Odustani' }))
      await user.click(within(screen.getByRole('dialog', { name: /^Predlog tima:/ })).getByRole('button', { name: 'Zatvori' }))

      await openedOn(user, 'Nišavski koraci')
      await user.click(card().getByRole('button', { name: 'Ispravi' }))
      await user.click(within(screen.getByRole('dialog', { name: /^Predlog tima:/ })).getByRole('button', { name: 'Zatvori' }))

      await openedOn(user, 'Moravski maratonci')

      expect(screen.queryByRole('heading', { name: 'Moravski orlovi' })).toBeNull()
      expect(card().getByRole('button', { name: 'Odobri' })).toBeVisible()

      await user.click(card().getByRole('button', { name: 'Odobri' }))

      await waitFor(() => {
        expect(decisionsIn(server.asked)).toHaveLength(1)
      })
      expect(decisionsIn(server.asked)[0]?.path).toBe(decisionPath('32'))
      expect(decisionsIn(server.asked)[0]?.body.team).toMatchObject({ name: 'Moravski maratonci' })
    } finally {
      server.stop()
    }
  }, SLOW)

  it('and the same when the screen is left and come back to before the other card is opened', async () => {
    const server = aQueueOf([TIMOK, MORAVA, NISAVA])

    try {
      const user = setupUser()
      const { router } = openTeams()

      await openedOn(user, 'Moravski maratonci')
      await user.click(card().getByRole('button', { name: 'Ispravi' }))

      const name = card().getByLabelText('Naziv tima')

      await user.clear(name)
      await user.type(name, 'Moravski orlovi')
      await user.click(card().getByRole('button', { name: 'Odustani' }))

      await router.navigate(`/sr/${THE_WINDOW}`)
      await screen.findByRole('dialog', { name: 'Moderacija profila' })
      await router.navigate('/sr/administracija/timovi')
      await openedOn(user, 'Nišavski koraci')
      await user.click(card().getByRole('button', { name: 'Ispravi' }))
      await user.click(within(screen.getByRole('dialog', { name: /^Predlog tima:/ })).getByRole('button', { name: 'Zatvori' }))
      await openedOn(user, 'Moravski maratonci')

      expect(screen.queryByRole('heading', { name: 'Moravski orlovi' })).toBeNull()

      await user.click(card().getByRole('button', { name: 'Odobri' }))

      await waitFor(() => {
        expect(decisionsIn(server.asked)).toHaveLength(1)
      })
      expect(decisionsIn(server.asked)[0]?.path).toBe(decisionPath('32'))
      expect(decisionsIn(server.asked)[0]?.body.team).toMatchObject({ name: 'Moravski maratonci' })
    } finally {
      server.stop()
    }
  }, SLOW)

  /* Gone from this describe, with the sweep: „and „Odobri sve" sends it as sent as well” pressed the sweep over the three proposals of the list, and
     that button is gone from the teams (owner, 19.12.2026, PDL: „„Odobri sve” se uklanja sa timova”; svaka stavka se odobrava u svom prozoru). What
     it held about the team sent as the member sent it is held by the first case here, through „Odobri”. */
})
