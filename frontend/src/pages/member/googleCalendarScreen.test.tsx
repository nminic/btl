import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearResourceCache } from '../../data/client'
import { whoTheServerSaysIAm } from '../../session/theServer'
import { withClipboard } from '../../test/clipboard'
import { aLapsedMembersPage } from '../../test/hisPage'
import { renderAt } from '../../test/render'
import { answeredWith, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { MY_GOOGLE_CALENDAR, START_WITH_GOOGLE, type GoogleCalendar } from './googleCalendarRead'
import { leaveForGoogle } from './leaveForGoogle'

/**
 * THE BOX „GOOGLE KALENDAR" OF THE SETTINGS, every state of it (PDL, 26.12.2026, „BTL kalendar na članovom Google nalogu").
 *
 * <p>The server here answers what each case says it answers and NOT what was sent to it, so a screen that draws what was
 * pressed instead of what was answered is told apart. Google itself is never reached: the one step out of the portal is
 * `leaveForGoogle`, and it is stood in for.
 *
 * <p>Half of a case for every wait, so a wait that never succeeds ends in its own assertion.
 */
configure({ asyncUtilTimeout: SLOW / 2 })

vi.mock('./leaveForGoogle', () => ({ leaveForGoogle: vi.fn() }))

const AT = '/sr/podesavanja'
const PAGE = 'https://accounts.google.com/o/oauth2/v2/auth?state=primer'
const ADDED = 'BTL kalendar je dodat. Pojaviće se u aplikaciji za minut-dva.'
const REFUSED = 'BTL kalendar nije dodat, jer nema tvoje dozvole. Možeš da probaš ponovo.'
const FAILED = 'Nije uspelo. Probaj ponovo.'
const REMOVED = 'BTL kalendar je uklonjen. Uskoro nestaje i iz telefona.'
const SAVED = 'Sačuvano. U aplikaciji će se videti za minut-dva.'
const ON_AN_IPHONE =
  'Na iPhone-u ga vidiš u aplikaciji Google kalendar, a u Apple kalendaru ako je tvoj Google nalog dodat u telefon.'
const WITH_THE_FEE = 'BTL kalendar u Google kalendaru ide uz važeću članarinu.'
const DELETE_IT_YOURSELF = 'Ako BTL kalendar posle toga ostane u tvom Google-u, obriši ga tamo ručno.'
const REMOVED_HERE = `BTL kalendar je uklonjen sa portala. ${DELETE_IT_YOURSELF}`

const NONE: GoogleCalendar = { available: true, state: 'none', what: 'all', lastWritten: null }
const CONNECTING: GoogleCalendar = { ...NONE, state: 'connecting' }
/* Written at 13:20 in Belgrade, on a day that is no day the cases are read on. */
const ON: GoogleCalendar = { available: true, state: 'on', what: 'mine', lastWritten: '2026-12-20T12:20:00Z' }
const BROKEN: GoogleCalendar = { ...ON, state: 'broken' }

const WHO = {
  standing: {
    role: 'competitor',
    account: 1,
    member: { ...aLapsedMembersPage, active: true },
    googleCalendarOffered: true,
  },
  /* The same member on a server without the settings of Google. */
  unconfigured: {
    role: 'competitor',
    account: 1,
    member: { ...aLapsedMembersPage, active: true },
    googleCalendarOffered: false,
  },
  /* And on a server older than the page, which does not say. */
  silent: { role: 'competitor', account: 1, member: { ...aLapsedMembersPage, active: true } },
  lapsed: { role: 'competitor', account: 1, member: aLapsedMembersPage },
  /* An administration account with no member (PDL P21). */
  account: { role: 'moderator', account: 11 },
}

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

const stops: (() => void)[] = []

beforeEach(() => {
  vi.mocked(leaveForGoogle).mockClear()
})

afterEach(() => {
  while (stops.length > 0) {
    stops.pop()?.()
  }

  vi.restoreAllMocks()
  vi.useRealTimers()
  clearResourceCache()
})

type Answers = () => Response | Promise<Response>

function theServer(
  found: Answers,
  wrote: { start?: Answers; put?: Answers; remove?: Answers; everybody?: Answers; me?: Answers } = {},
  who: keyof typeof WHO = 'standing',
): Asked[] {
  const no: Answers = () => answeredWith(500)
  const server = serverThat((path, init) => {
    if (path === '/api/me') {
      return wrote.me === undefined ? json(WHO[who]) : wrote.me()
    }

    if (path === '/api/competitors' && wrote.everybody !== undefined) {
      return wrote.everybody()
    }

    if (path === START_WITH_GOOGLE) {
      return (wrote.start ?? no)()
    }

    if (path !== MY_GOOGLE_CALENDAR) {
      return null
    }

    return init?.method === 'PUT' ? (wrote.put ?? no)() : init?.method === 'DELETE' ? (wrote.remove ?? no)() : found()
  })

  stops.push(server.stop)

  return server.asked
}

/** Answers the first read with one thing and every later one with another. */
function thenAnswers(first: GoogleCalendar, later: Answers): Answers {
  let reads = 0

  return () => {
    reads += 1

    return reads === 1 ? json(first) : later()
  }
}

const written = (asked: Asked[]) =>
  asked
    .filter((one) => one.init?.method !== undefined && one.path.startsWith(MY_GOOGLE_CALENDAR))
    .map((one) => [one.init?.method, one.path, JSON.parse(String(one.init?.body))])

const reads = (asked: Asked[]) =>
  asked.filter((one) => one.init?.method === undefined && one.path === MY_GOOGLE_CALENDAR).length

const theTitle = () => screen.findByRole('heading', { level: 2, name: 'Google kalendar' })
const theBox = () => screen.getByRole('region', { name: 'Google kalendar' })
const button = (name: string) => screen.findByRole('button', { name })
const all = () => screen.findByRole('radio', { name: 'Ceo BTL kalendar' })
const mine = () => screen.findByRole('radio', { name: 'Samo trke na koje idem' })
const inTheBox = () => within(theBox())
/** What the live lines of the box say, the empty ones left out. */
const said = () =>
  inTheBox()
    .getAllByRole('status')
    .map((one) => one.textContent)
    .filter((one) => one !== '')
const isOnGoogle = () => screen.findByText('BTL kalendar je na tvom Google nalogu')

/** An answer a case lets go of when it wants it. */
function heldBack(): { answer: Answers; letGo: (said: Response) => void } {
  let letGo: (said: Response) => void = () => undefined
  const answer = new Promise<Response>((resolve) => {
    letGo = resolve
  })

  return { answer: () => answer, letGo: (said) => letGo(said) }
}

/** What was scrolled to, in order; jsdom has no `scrollIntoView` of its own. */
function watchTheScroll(): Element[] {
  const scrolled: Element[] = []

  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    value(this: Element) {
      scrolled.push(this)
    },
  })
  stops.push(() => {
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  return scrolled
}

const readIn = (agent: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agent)

describe('a member whose Google account has no BTL calendar', () => {
  it('is offered the two choices, the one the server holds chosen, and one button', async () => {
    theServer(() => json({ ...NONE, what: 'mine' }))
    renderAt(AT, 'visitor', null)

    await theTitle()
    expect(await mine()).toBeChecked()
    expect(await all()).not.toBeChecked()
    expect(await mine()).toHaveAccessibleDescription('Trke uz koje na portalu stoji tvoje "Idem".')
    expect(await all()).toHaveAccessibleDescription('Sve trke, treninzi i skupovi iz BTL kalendara.')
    expect(screen.getByRole('group', { name: 'Šta želiš da vidiš?' })).toBeVisible()
    expect(
      screen.getByText('Google će te pitati za dozvolu. BTL vidi i menja samo kalendar koji sam napravi.'),
    ).toBeVisible()
    expect(screen.getByText(ON_AN_IPHONE)).toBeVisible()
    /* The same on every device (owner, 26.12.2026): no telephone is named as a condition. */
    expect(inTheBox().queryByText(/Android/)).not.toBeInTheDocument()
    expect(inTheBox().getAllByRole('button').map((one) => one.textContent)).toEqual(['Dodaj u Google kalendar'])
    expect(screen.queryByText(/na tvom Google nalogu/)).not.toBeInTheDocument()
    expect(said()).toEqual([])
  }, SLOW)

  it('goes to the page of Google the server answered, with the choice he made and the language he reads', async () => {
    const user = setupUser()
    const asked = theServer(() => json(NONE), { start: () => json({ address: PAGE }) })
    renderAt('/en/podesavanja', 'visitor', null)

    await user.click(await screen.findByRole('radio', { name: 'Only the races I am going to' }))
    expect(written(asked)).toEqual([])
    await user.click(await button('Add to Google Calendar'))

    await waitFor(() => {
      expect(vi.mocked(leaveForGoogle).mock.calls).toEqual([[PAGE]])
    })
    expect(written(asked)).toEqual([['POST', START_WITH_GOOGLE, { what: 'mine', language: 'en' }]])
  }, SLOW)

  it('asks once for two presses, says Google is opening, and stays so until the page is gone', async () => {
    const user = setupUser()
    const { answer, letGo } = heldBack()
    const asked = theServer(() => json(NONE), { start: answer })
    renderAt(AT, 'visitor', null)

    const add = await button('Dodaj u Google kalendar')

    await user.click(add)
    await user.click(add)
    await user.click(await mine())

    expect(said()).toEqual(['Otvara se Google.'])
    expect(add).toHaveAttribute('aria-disabled', 'true')
    expect(await all()).toBeChecked()

    await act(async () => {
      letGo(json({ address: PAGE }))
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(leaveForGoogle).toHaveBeenCalledTimes(1)
    })
    expect(said()).toEqual(['Otvara se Google.'])
    await user.click(add)
    expect(written(asked)).toEqual([['POST', START_WITH_GOOGLE, { what: 'all', language: 'sr' }]])

    /* Back from Google with the Back button: a page brought back as it was can be pressed again, one loaded anew is new. */
    fireEvent(window, new PageTransitionEvent('pageshow', { persisted: false }))
    expect(add).toHaveAttribute('aria-disabled', 'true')
    fireEvent(window, new PageTransitionEvent('pageshow', { persisted: true }))
    expect(add).not.toHaveAttribute('aria-disabled')
    expect(said()).toEqual([])
    await user.click(add)
    await waitFor(() => {
      expect(written(asked)).toHaveLength(2)
    })
  }, SLOW)

  it.each([
    ['no page of Google', () => json({ address: 'https://example.com/' }), /./],
    ['a reason it named', () => refused('theFormIsNotComplete'), /^Izaberi šta želiš da vidiš\.$/],
    ['that he has tried too often', () => refused('tooManyAttempts', 429), /^Previše pokušaja\. Pokušaj ponovo za sat vremena\.$/],
    ['that his fee has ended', () => answeredWith(404), new RegExp(`^${WITH_THE_FEE}$`)],
  ])('is told when the server answers %s, and can press again', async (_, start, sentence) => {
    const user = setupUser()
    theServer(() => json(NONE), { start })
    renderAt(AT, 'visitor', null)

    await user.click(await button('Dodaj u Google kalendar'))

    expect(await inTheBox().findByRole('alert')).toHaveTextContent(sentence)
    expect(leaveForGoogle).not.toHaveBeenCalled()
    expect(await button('Dodaj u Google kalendar')).not.toHaveAttribute('aria-disabled')
    expect(said()).toEqual([])
  }, SLOW)
})

describe('a member who has it from another window', () => {
  it('is drawn the calendar that stands and not sent to Google a second time', async () => {
    const user = setupUser()
    theServer(thenAnswers(NONE, () => json(ON)), { start: () => answeredWith(409) })
    renderAt(AT, 'visitor', null)

    await user.click(await button('Dodaj u Google kalendar'))

    await isOnGoogle()
    expect(await mine()).toBeChecked()
    expect(inTheBox().queryByRole('alert')).not.toBeInTheDocument()
    expect(leaveForGoogle).not.toHaveBeenCalled()
  }, SLOW)

  it('is drawn the button to add it where he took it off there', async () => {
    const user = setupUser()
    theServer(thenAnswers(ON, () => json({ ...NONE, what: 'all' })), { put: () => answeredWith(404) })
    renderAt(AT, 'visitor', null)

    await user.click(await all())

    expect(await button('Dodaj u Google kalendar')).toBeVisible()
    expect(said()).toEqual([])
    expect(screen.queryByText(WITH_THE_FEE)).not.toBeInTheDocument()
  }, SLOW)
})

describe('a member Google sent back', () => {
  it.each([
    ['refused', NONE, REFUSED],
    ['failed', NONE, FAILED],
    ['failed', BROKEN, FAILED],
    ['on', ON, ADDED],
    ['on', CONNECTING, ADDED],
  ])('is told „%s" while the server says the same, and the address keeps no trace of it', async (word, found, words) => {
    theServer(() => json(found))
    const { router } = renderAt(`${AT}?google=${word}`, 'visitor', null)

    await waitFor(() => {
      expect(said()).toEqual([words])
    })
    expect(router.state.location.pathname).toBe(AT)
    expect(router.state.location.search).toBe('')
    /* In place of the one he came with, so the Back button does not say it again. */
    expect(router.state.historyAction).toBe('REPLACE')
  }, SLOW)

  it.each([
    ['on', NONE],
    ['on', BROKEN],
    ['refused', ON],
    ['failed', CONNECTING],
    ['bogus', NONE],
  ])('is not told „%s" where the server says otherwise', async (word, found) => {
    theServer(() => json(found))
    const { router } = renderAt(`${AT}?google=${word}`, 'visitor', null)

    await all()
    await waitFor(() => {
      expect(router.state.location.search).toBe('')
    })
    expect(said()).toEqual([])
  }, SLOW)

  it.each([
    ['?google=refused', REFUSED],
    ['?google=failed', FAILED],
    ['#google-kalendar', null],
  ])('is brought to the box, keyboard and eye, by %s', async (by, words) => {
    const scrolled = watchTheScroll()
    theServer(() => json(NONE))
    renderAt(`${AT}${by}`, 'visitor', null)

    await theTitle()
    await waitFor(() => {
      expect(theBox()).toHaveFocus()
    })
    expect(scrolled.length).toBeGreaterThan(0)
    expect(new Set(scrolled)).toEqual(new Set([theBox()]))
    await waitFor(() => {
      expect(said()).toEqual(words === null ? [] : [words])
    })
  }, SLOW)

  it('is brought to it again when the boxes above it arrive, and the keyboard is not taken a second time', async () => {
    const scrolled = watchTheScroll()
    const { answer, letGo } = heldBack()
    theServer(() => json(NONE), { everybody: answer })
    renderAt(`${AT}?google=failed`, 'visitor', null)

    await waitFor(() => {
      expect(theBox()).toHaveFocus()
    })
    expect(screen.queryByRole('heading', { name: 'Privatnost' })).not.toBeInTheDocument()
    const before = scrolled.length

    ;(await all()).focus()
    await act(async () => {
      letGo(json([]))
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(scrolled.length).toBeGreaterThan(before)
    })
    expect(await all()).toHaveFocus()
  }, SLOW)

  it('who opens the settings by himself stays at their top', async () => {
    const scrolled = watchTheScroll()
    theServer(() => json(NONE))
    renderAt(AT, 'visitor', null)

    await theTitle()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(scrolled).toEqual([])
    expect(theBox()).not.toHaveFocus()
  }, SLOW)

  it('may try again, and what he was told goes as he does', async () => {
    const user = setupUser()
    theServer(() => json(NONE), { start: heldBack().answer })
    renderAt(`${AT}?google=refused`, 'visitor', null)

    await waitFor(() => {
      expect(said()).toEqual([REFUSED])
    })
    await user.click(await button('Dodaj u Google kalendar'))
    expect(said()).toEqual(['Otvara se Google.'])
  }, SLOW)
})

describe('a member whose Google account carries the BTL calendar', () => {
  it('sees what goes in, when it was last written, and where to look', async () => {
    theServer(() => json(ON))
    renderAt(AT, 'visitor', null)

    await isOnGoogle()
    expect(await mine()).toBeChecked()
    /* What each brings is said before he has it; the choice itself is all he needs after. */
    expect(await mine()).not.toHaveAttribute('aria-describedby')
    expect(inTheBox().queryByText(/stoji tvoje/)).not.toBeInTheDocument()
    expect(screen.getByText('Poslednji upis: 20.12.2026. 13:20')).toBeVisible()
    expect(
      screen.getByText('Ne vidiš ga u aplikaciji Google kalendar? Otvori meni gore levo i pritisni "Osveži".'),
    ).toBeVisible()
    expect(screen.getByText(ON_AN_IPHONE)).toBeVisible()
    expect(screen.queryByText('Prvi upis je u toku.')).not.toBeInTheDocument()
    expect(inTheBox().getAllByRole('button').map((one) => one.textContent)).toEqual(['Ukloni BTL kalendar'])
    expect(said()).toEqual([])
  }, SLOW)

  it('is told the first writing is under way, with or without a return from Google', async () => {
    theServer(() => json({ ...CONNECTING, lastWritten: ON.lastWritten }))
    renderAt(AT, 'visitor', null)

    await isOnGoogle()
    expect(screen.getByText('Prvi upis je u toku.')).toBeVisible()
    expect(screen.queryByText(/Poslednji upis/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Dodaj u Google kalendar' })).not.toBeInTheDocument()
  }, SLOW)

  it('says nothing of a writing the server gave no time of', async () => {
    theServer(() => json({ ...ON, lastWritten: null }))
    renderAt(AT, 'visitor', null)

    await isOnGoogle()
    expect(screen.queryByText(/upis/i)).not.toBeInTheDocument()
  }, SLOW)

  it('draws the choice the server answered and not the one he pressed', async () => {
    const user = setupUser()
    const { answer, letGo } = heldBack()
    const asked = theServer(() => json(ON), { put: answer })
    renderAt(AT, 'visitor', null)

    await user.click(await all())
    expect(await mine()).toBeChecked()
    expect(said()).toEqual(['Šalje se'])
    /* One act at a time: the calendar cannot be removed while the choice is on its way. */
    await user.click(await button('Ukloni BTL kalendar'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await act(async () => {
      letGo(json({ ...ON, lastWritten: '2026-12-21T12:20:00Z' }))
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(said()).toEqual([SAVED])
    })
    expect(await mine()).toBeChecked()
    expect(screen.getByText('Poslednji upis: 21.12.2026. 13:20')).toBeVisible()
    expect(written(asked)).toEqual([['PUT', MY_GOOGLE_CALENDAR, { what: 'all' }]])
  }, SLOW)

  it.each([
    ['an answer that was lost', () => answeredWith(500)],
    ['an answer the page cannot read', () => json({})],
  ])('keeps a choice the server took behind %s', async (_, put) => {
    const user = setupUser()
    theServer(thenAnswers(ON, () => json({ ...ON, what: 'all' })), { put })
    renderAt(AT, 'visitor', null)

    await user.click(await all())

    await waitFor(() => {
      expect(said()).toEqual([SAVED])
    })
    expect(await all()).toBeChecked()
    expect(inTheBox().queryByRole('alert')).not.toBeInTheDocument()
  }, SLOW)

  it.each<[string, Answers, Answers]>([
    ['the calendar is as it was', () => answeredWith(500), () => json(ON)],
    ['and the calendar cannot be read either', () => json({}), () => answeredWith(500)],
    ['and the portal no longer offers it', () => answeredWith(500), () => json({ ...ON, what: 'all', available: false })],
  ])('is told a choice did not go through where %s', async (_, put, later) => {
    const user = setupUser()
    theServer(thenAnswers(ON, later), { put })
    renderAt(AT, 'visitor', null)

    await user.click(await all())

    await inTheBox().findByRole('alert')
    expect(await mine()).toBeChecked()
    expect(said()).toEqual([])
  }, SLOW)

  it.each([
    ['theFormIsNotComplete', 400, 'Izaberi šta želiš da vidiš.'],
    ['tooManyAttempts', 429, 'Previše pokušaja. Pokušaj ponovo za sat vremena.'],
  ])('is told what the server named (%s), and the calendar is not asked about again', async (reason, status, sentence) => {
    const user = setupUser()
    const asked = theServer(() => json(ON), { put: () => refused(reason, status) })
    renderAt(AT, 'visitor', null)

    await user.click(await all())

    expect(await inTheBox().findByRole('alert')).toHaveTextContent(sentence)
    expect(await mine()).toBeChecked()
    expect(reads(asked)).toBe(1)
  }, SLOW)
})

describe('removing it', () => {
  const asks = async () => {
    const user = setupUser()

    await user.click(await button('Ukloni BTL kalendar'))

    return { user, sheet: await screen.findByRole('dialog', { name: 'Da uklonimo BTL kalendar?' }) }
  }

  it('is asked about first, with what it means, and „Odustani" sends nothing', async () => {
    const asked = theServer(() => json(ON))
    renderAt(AT, 'visitor', null)

    const { user, sheet } = await asks()

    expect(
      within(sheet).getByText(
        'Kalendar nestaje sa tvog Google naloga, pa i iz telefona. Možeš ponovo da ga dodaš kad hoćeš.',
      ),
    ).toBeVisible()
    expect(screen.queryByText(DELETE_IT_YOURSELF)).not.toBeInTheDocument()
    await user.click(within(sheet).getByRole('button', { name: 'Odustani' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(written(asked)).toEqual([])
    await isOnGoogle()
  }, SLOW)

  it('takes it away, and he is taken to the sentence that says so with the button to add it under it', async () => {
    const { answer, letGo } = heldBack()
    const asked = theServer(() => json(ON), { remove: answer })
    renderAt(AT, 'visitor', null)

    const { user, sheet } = await asks()

    await user.click(within(sheet).getByRole('button', { name: 'Ukloni' }))
    expect(within(sheet).getByRole('status')).toHaveTextContent('Šalje se')

    await act(async () => {
      letGo(new Response(null, { status: 204 }))
      await Promise.resolve()
    })
    expect(await button('Dodaj u Google kalendar')).toBeVisible()
    await waitFor(() => {
      expect(screen.getByText(REMOVED)).toHaveFocus()
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(said()).toEqual([REMOVED])
    expect(await mine()).toBeChecked()
    expect(written(asked)).toEqual([['DELETE', MY_GOOGLE_CALENDAR, {}]])
  }, SLOW)

  it('holds where the answer was lost and the calendar is gone', async () => {
    theServer(thenAnswers(ON, () => json(NONE)), { remove: () => answeredWith(500) })
    renderAt(AT, 'visitor', null)

    const { user, sheet } = await asks()

    await user.click(within(sheet).getByRole('button', { name: 'Ukloni' }))
    await waitFor(() => {
      expect(said()).toEqual([REMOVED])
    })
    expect(inTheBox().queryByRole('alert')).not.toBeInTheDocument()
  }, SLOW)

  it('is said where the answer was lost and the calendar still stands', async () => {
    theServer(() => json(ON), { remove: () => answeredWith(500) })
    renderAt(AT, 'visitor', null)

    const { user, sheet } = await asks()

    await user.click(within(sheet).getByRole('button', { name: 'Ukloni' }))
    await inTheBox().findByRole('alert')
    await isOnGoogle()
    expect(said()).toEqual([])
  }, SLOW)

  it('is said where it did not go through, with the calendar as it was', async () => {
    theServer(thenAnswers(ON, () => answeredWith(404)), { remove: () => answeredWith(404) })
    renderAt(AT, 'visitor', null)

    const { user, sheet } = await asks()

    await user.click(within(sheet).getByRole('button', { name: 'Ukloni' }))
    expect(await inTheBox().findByRole('alert')).toHaveTextContent(WITH_THE_FEE)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await isOnGoogle()
  }, SLOW)
})

describe('a calendar Google no longer lets the portal into', () => {
  it('says so and is connected again with the choice that stood', async () => {
    const user = setupUser()
    const asked = theServer(() => json(BROKEN), { start: () => json({ address: PAGE }) })
    renderAt(AT, 'visitor', null)

    expect(
      await screen.findByText(
        'BTL više ne može da upisuje u tvoj Google kalendar, pa promene ne stižu. Poveži ga ponovo.',
      ),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Dodaj u Google kalendar' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Poslednji upis/)).not.toBeInTheDocument()

    await user.click(await button('Poveži ponovo'))
    await waitFor(() => {
      expect(leaveForGoogle).toHaveBeenCalledWith(PAGE)
    })
    expect(written(asked)).toEqual([['POST', START_WITH_GOOGLE, { what: 'mine', language: 'sr' }]])
  }, SLOW)
})

describe('removing a calendar Google no longer lets the portal into', () => {
  const asks = async () => {
    const user = setupUser()

    await user.click(await button('Ukloni BTL kalendar'))

    return { user, sheet: await screen.findByRole('dialog', { name: 'Da uklonimo BTL kalendar?' }) }
  }

  it('stands under „Poveži ponovo" with the sentence, and asks first without promising the calendar goes', async () => {
    const asked = theServer(() => json(BROKEN))
    renderAt(AT, 'visitor', null)

    await button('Poveži ponovo')
    expect(inTheBox().getAllByRole('button').map((one) => one.textContent)).toEqual([
      'Poveži ponovo',
      'Ukloni BTL kalendar',
    ])
    expect(screen.getByRole('button', { name: 'Poveži ponovo' })).toHaveClass('button--primary')
    expect(screen.getByRole('button', { name: 'Ukloni BTL kalendar' })).toHaveClass('button--secondary')
    expect(screen.getByText(DELETE_IT_YOURSELF)).toBeVisible()

    const { user, sheet } = await asks()

    expect(within(sheet).getByText(DELETE_IT_YOURSELF)).toBeVisible()
    expect(within(sheet).queryByText(/nestaje/)).not.toBeInTheDocument()
    await user.click(within(sheet).getByRole('button', { name: 'Odustani' }))
    expect(written(asked)).toEqual([])
  }, SLOW)

  it('sends one request for two presses in one frame, and leaves him on the sentence over an unconnected page', async () => {
    const { answer, letGo } = heldBack()
    const asked = theServer(() => json(BROKEN), { remove: answer })
    renderAt(AT, 'visitor', null)

    const { sheet } = await asks()
    const yes = within(sheet).getByRole('button', { name: 'Ukloni' })

    await act(async () => {
      fireEvent.click(yes)
      fireEvent.click(yes)
      await Promise.resolve()
    })
    expect(written(asked)).toEqual([['DELETE', MY_GOOGLE_CALENDAR, {}]])

    await act(async () => {
      letGo(new Response(null, { status: 204 }))
      await Promise.resolve()
    })
    expect(await button('Dodaj u Google kalendar')).toBeVisible()
    await waitFor(() => {
      expect(screen.getByText(REMOVED_HERE)).toHaveFocus()
    })
    expect(said()).toEqual([REMOVED_HERE])
    expect(screen.queryByText(REMOVED)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ukloni|Poveži/ })).not.toBeInTheDocument()
    expect(written(asked)).toHaveLength(1)
  }, SLOW)

  it('holds where the answer was lost and the calendar is gone', async () => {
    theServer(thenAnswers(BROKEN, () => json(NONE)), { remove: () => answeredWith(500) })
    renderAt(AT, 'visitor', null)

    const { user, sheet } = await asks()

    await user.click(within(sheet).getByRole('button', { name: 'Ukloni' }))
    await waitFor(() => {
      expect(said()).toEqual([REMOVED_HERE])
    })
    expect(inTheBox().queryByRole('alert')).not.toBeInTheDocument()
  }, SLOW)

  it.each<[string, Answers, RegExp]>([
    ['the server is not set up', () => answeredWith(503), /./],
    ['the network is down', () => Promise.reject(new TypeError('offline')), /./],
    ['the fee has ended', () => answeredWith(404), new RegExp(`^${WITH_THE_FEE}$`)],
  ])('is told where %s, and both buttons still stand', async (_, remove, sentence) => {
    theServer(() => json(BROKEN), { remove })
    renderAt(AT, 'visitor', null)

    const { user, sheet } = await asks()

    await user.click(within(sheet).getByRole('button', { name: 'Ukloni' }))
    expect(await inTheBox().findByRole('alert')).toHaveTextContent(sentence)
    expect(inTheBox().getAllByRole('alert')).toHaveLength(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await button('Poveži ponovo')).not.toHaveAttribute('aria-disabled')
    expect(await button('Ukloni BTL kalendar')).not.toHaveAttribute('aria-disabled')
    expect(said()).toEqual([])
  }, SLOW)

  it('is not offered while the page of Google is being asked for', async () => {
    const user = setupUser()
    theServer(() => json(BROKEN), { start: heldBack().answer })
    renderAt(AT, 'visitor', null)

    await user.click(await button('Poveži ponovo'))
    const remove = await button('Ukloni BTL kalendar')

    expect(remove).toHaveAttribute('aria-disabled', 'true')
    await user.click(remove)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  }, SLOW)

  it('is offered inside another application too, where connecting again is not', async () => {
    readIn('Mozilla/5.0 (Linux; Android 13; wv) Viber/24.7')
    theServer(() => json(BROKEN))
    renderAt(AT, 'visitor', null)

    expect(await button('Ukloni BTL kalendar')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Poveži ponovo' })).not.toBeInTheDocument()
  }, SLOW)
})

describe('while the page is open', () => {
  /* The page listens, asks by itself and stops once what it drew is settled, a moment after the words are there. */
  const isSettled = () => act(() => Promise.resolve())

  const comesBack = async () => {
    await isSettled()
    fireEvent(document, new Event('visibilitychange'))
  }

  it('asks again when he comes back to it, and a read that fails keeps what is drawn', async () => {
    let later: Answers = () => answeredWith(500)
    const asked = theServer(thenAnswers(CONNECTING, () => later()))
    renderAt(AT, 'visitor', null)

    await screen.findByText('Prvi upis je u toku.')
    await comesBack()
    await waitFor(() => {
      expect(reads(asked)).toBe(2)
    })
    expect(screen.getByText('Prvi upis je u toku.')).toBeVisible()

    /* Nor is an answer that the portal no longer offers it drawn over a page he is reading. */
    later = () => json({ ...ON, available: false })
    await comesBack()
    await waitFor(() => {
      expect(reads(asked)).toBe(3)
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(screen.getByText('Prvi upis je u toku.')).toBeVisible()

    later = () => json(ON)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    await comesBack()
    expect(reads(asked)).toBe(3)

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    await comesBack()
    expect(await screen.findByText('Poslednji upis: 20.12.2026. 13:20')).toBeVisible()
  }, SLOW)

  it('asks by itself while the first writing is under way, and no longer', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setInterval', 'clearInterval'] })
    const asked = theServer(thenAnswers(CONNECTING, () => json(ON)))
    renderAt(AT, 'visitor', null)

    await screen.findByText('Prvi upis je u toku.')
    expect(reads(asked)).toBe(1)
    await isSettled()
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    await screen.findByText('Poslednji upis: 20.12.2026. 13:20')
    await isSettled()
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(reads(asked)).toBe(2)
  }, SLOW)

  it('does not draw a read that began before a choice over what the choice was answered', async () => {
    const user = setupUser()
    const { answer, letGo } = heldBack()
    const asked = theServer(thenAnswers(ON, answer), { put: () => json({ ...ON, what: 'all' }) })
    renderAt(AT, 'visitor', null)

    await isOnGoogle()
    await comesBack()
    await user.click(await all())
    await waitFor(() => {
      expect(said()).toEqual([SAVED])
    })

    await act(async () => {
      letGo(json(ON))
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(reads(asked)).toBe(2)
    expect(await all()).toBeChecked()
  }, SLOW)

  it('does not ask while an act is on its way', async () => {
    const user = setupUser()
    const asked = theServer(() => json(ON), { put: heldBack().answer })
    renderAt(AT, 'visitor', null)

    await user.click(await all())
    await comesBack()
    expect(reads(asked)).toBe(1)
  }, SLOW)
})

describe('inside another application', () => {
  const VIBER = 'Mozilla/5.0 (Linux; Android 13; SM-A536B; wv) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36 Viber/24.7'

  it.each([NONE, BROKEN])('offers the address of the box instead of a button Google would turn away', async (found) => {
    readIn(VIBER)
    theServer(() => json(found))
    renderAt(AT, 'visitor', null)
    const writeText = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve())

    expect(
      await screen.findByText(
        'Google ovde ne dozvoljava prijavu. Otvori ovu stranu u Chrome-u ili Safariju, pa nastavi tamo.',
      ),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: /Dodaj u|Poveži/ })).not.toBeInTheDocument()

    await withClipboard({ writeText }, async () => {
      fireEvent.click(await button('Kopiraj adresu strane'))
      expect(await screen.findByText('Adresa je kopirana.')).toBeInTheDocument()
    })
    expect(writeText.mock.calls).toEqual([[`${window.location.origin}${AT}#google-kalendar`]])
  }, SLOW)

  it('changes nothing of a calendar that stands', async () => {
    readIn(VIBER)
    theServer(() => json(ON))
    renderAt(AT, 'visitor', null)

    await isOnGoogle()
    expect(screen.queryByText(/Chrome-u ili Safariju/)).not.toBeInTheDocument()
    expect(await button('Ukloni BTL kalendar')).toBeVisible()
  }, SLOW)
})

describe('where there is nothing to offer', () => {
  it.each<[string, Answers]>([
    ['the server says it cannot', () => json({ ...NONE, available: false })],
    ['the server has no such address', () => answeredWith(404)],
  ])('the settings have no such box, whoever brings him: %s', async (_, found) => {
    const scrolled = watchTheScroll()
    const asked = theServer(found)
    const { router } = renderAt(`${AT}?google=on#google-kalendar`, 'visitor', null)

    expect(await screen.findByRole('heading', { level: 2, name: 'Pošta' })).toBeVisible()
    await waitFor(() => {
      expect(reads(asked)).toBe(1)
      expect(router.state.location.search).toBe('')
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(screen.queryByText(/Google/)).not.toBeInTheDocument()
    expect(document.getElementById('google-kalendar')).toBeNull()
    expect(scrolled).toEqual([])
  }, SLOW)

  it('and none until the server has said that it can', async () => {
    const { answer, letGo } = heldBack()
    theServer(answer)
    renderAt(AT, 'visitor', null)

    expect(await screen.findByRole('heading', { level: 2, name: 'Pošta' })).toBeVisible()
    expect(document.getElementById('google-kalendar')).toBeNull()
    letGo(json(NONE))
    await theTitle()
  }, SLOW)

  it('there is no page of its own any more', async () => {
    theServer(() => json(ON))
    const { router } = renderAt('/sr/google-kalendar', 'visitor', null)

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr')
    })
  }, SLOW)

  it('a read that failed is said, and can be asked again', async () => {
    const user = setupUser()
    let found: Answers = () => answeredWith(500)
    theServer(() => found())
    renderAt(AT, 'visitor', null)

    const again = await screen.findByRole('button', { name: 'Pokušaj ponovo: Google kalendar' })

    await theTitle()
    found = () => json(NONE)
    await user.click(again)
    expect(await button('Dodaj u Google kalendar')).toBeVisible()
  }, SLOW)

  it.each([
    [500, 'unconfigured'],
    [429, 'unconfigured'],
    [500, 'silent'],
  ] as const)('and none for a read that failed on a server without Google: %i, %s', async (status, who) => {
    const asked = theServer(() => answeredWith(status), {}, who)
    renderAt(`${AT}?google=failed`, 'visitor', null)

    expect(await screen.findByRole('heading', { level: 2, name: 'Pošta' })).toBeVisible()
    await waitFor(() => {
      expect(reads(asked)).toBe(1)
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(document.getElementById('google-kalendar')).toBeNull()
  }, SLOW)

  /* As at a delivery: the server goes away after the page is open, and neither question is answered. */
  it('stays with the button that asks again while the whole server is away', async () => {
    const user = setupUser()
    let away = false
    let found: Answers = () => {
      away = true

      return answeredWith(503)
    }
    theServer(() => found(), { me: () => (away ? answeredWith(503) : json(WHO.standing)) })
    renderAt(AT, 'visitor', null)

    const again = await screen.findByRole('button', { name: 'Pokušaj ponovo: Google kalendar' })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(again).toBeInTheDocument()

    /* The session asks who is signed in again and hears nothing: what the server last said of Google still stands. */
    await expect(whoTheServerSaysIAm()).resolves.toBeNull()
    await user.click(again)
    expect(await button('Pokušaj ponovo: Google kalendar')).toBeInTheDocument()

    away = false
    found = () => json(NONE)
    await user.click(again)
    expect(await button('Dodaj u Google kalendar')).toBeVisible()
  }, SLOW)

  it.each([
    ['in the box goes to the page', true],
    ['nowhere is not taken there', false],
  ])('a box that goes leaves no keyboard behind: %s', async (_, inTheBoxStill) => {
    const user = setupUser()
    const { answer, letGo } = heldBack()
    let found: Answers = () => answeredWith(500)
    theServer(() => found())
    renderAt(AT, 'visitor', null)

    const again = await screen.findByRole('button', { name: 'Pokušaj ponovo: Google kalendar' })
    found = answer
    await user.click(again)
    expect(again).toHaveFocus()

    if (!inTheBoxStill) {
      again.blur()
    }

    letGo(answeredWith(404))
    await waitFor(() => {
      expect(document.getElementById('google-kalendar')).toBeNull()
    })
    expect(inTheBoxStill ? screen.getByRole('main') : document.body).toHaveFocus()
  }, SLOW)

  it.each(['lapsed', 'account'] as const)('is drawn no box and nothing is asked for him: %s', async (who) => {
    const asked = theServer(() => json(ON), {}, who)
    const { router } = renderAt(`${AT}?google=failed`, 'visitor', null)

    expect(await screen.findByRole('heading', { level: 2, name: 'Pošta' })).toBeVisible()
    /* Back from Google after the fee ended: the word goes from the address all the same. */
    await waitFor(() => {
      expect(router.state.location.search).toBe('')
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(screen.queryByText(/Google/)).not.toBeInTheDocument()
    expect(reads(asked)).toBe(0)
  }, SLOW)
})

describe('the way in from the calendar', () => {
  const theWay = () => screen.queryByRole('link', { name: /Google kalendar/ })
  const theCalendar = () => screen.findByRole('heading', { level: 1, name: 'Kalendar' })

  it.each([
    ['Dodaj u Google kalendar', NONE],
    ['Google kalendar', CONNECTING],
    ['Google kalendar', ON],
    ['Google kalendar', BROKEN],
  ])('leads to the box where the server offers it, as „%s"', async (name, found) => {
    theServer(() => json(found))
    renderAt('/sr/kalendar', 'visitor', null)

    await theCalendar()
    const way = await screen.findByRole('link', { name })

    expect(way).toHaveAttribute('href', '/sr/podesavanja#google-kalendar')
    /* A small link and not a button (PDL, 26.12.2026). */
    expect(way).not.toHaveClass('button')
  }, SLOW)

  it('and a press on it puts him in the box', async () => {
    const user = setupUser()
    const scrolled = watchTheScroll()
    theServer(() => json(NONE))
    const { router } = renderAt('/sr/kalendar', 'visitor', null)

    await user.click(await screen.findByRole('link', { name: 'Dodaj u Google kalendar' }))

    await theTitle()
    expect(router.state.location.pathname + router.state.location.hash).toBe('/sr/podesavanja#google-kalendar')
    await waitFor(() => {
      expect(theBox()).toHaveFocus()
    })
    expect(scrolled).toContain(theBox())
  }, SLOW)

  it.each<[string, Answers]>([
    ['says it cannot', () => json({ ...ON, available: false })],
    ['has no such address', () => answeredWith(404)],
    ['cannot be heard', () => answeredWith(500)],
  ])('is not drawn where the server %s', async (_, found) => {
    const asked = theServer(found)
    renderAt('/sr/kalendar', 'visitor', null)

    await theCalendar()
    await waitFor(() => {
      expect(reads(asked)).toBe(1)
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(theWay()).not.toBeInTheDocument()
  }, SLOW)

  it('is neither drawn nor asked about for a member whose fee has ended', async () => {
    const asked = theServer(() => json(ON), {}, 'lapsed')
    renderAt('/sr/kalendar', 'visitor', null)

    await theCalendar()
    /* The header knows who is reading, so what is not drawn is not drawn to HIM and not to nobody yet. */
    await screen.findByRole('button', { name: /^Otvori (moj meni|nalog)/ })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(theWay()).not.toBeInTheDocument()
    expect(reads(asked)).toBe(0)
  }, SLOW)
})
