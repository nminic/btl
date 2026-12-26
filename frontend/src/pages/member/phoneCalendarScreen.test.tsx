import { readFileSync } from 'node:fs'
import { act, configure, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearResourceCache } from '../../data/client'
import { withClipboard } from '../../test/clipboard'
import { aLapsedMembersPage } from '../../test/hisPage'
import { aNeverPaidRecord } from '../../test/neverPaid'
import { renderAt } from '../../test/render'
import { answeredWith, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { CALENDAR_NAMES, GOOGLE_CALENDAR, MY_CALENDAR, MY_CALENDARS_NEW_ADDRESS, type PhoneCalendar } from './calendarInThePhone'

/* The page of the calendar in the telephone is measured as though it were on the portal, which since 26.12.2026
 * it is not (`app/phoneCalendarSwitch.ts`); the shut portal is measured by `phoneCalendarShut.test.tsx`. */
vi.mock('../../app/phoneCalendarSwitch', () => ({ PHONE_CALENDAR_ON: true }))

/**
 * „KALENDAR U TELEFONU", every state of it (PDL, 25.12.2026, „kalendar u telefonu").
 *
 * <p>The server here answers what each case says it answers and NOT what was sent to it, so a screen that draws what was
 * pressed instead of what was answered is told apart. The two addresses are two different ones, for the same reason.
 *
 * <p>Half of a case for every wait, so a wait that never succeeds ends in its own assertion.
 */
configure({ asyncUtilTimeout: SLOW / 2 })

const AT = '/sr/kalendar-u-telefonu'
const OLD = 'https://primer.rs/api/my-calendar/PRIMER-stara.ics'
const NEW = 'https://primer.rs/api/my-calendar/PRIMER-nova.ics'
/* The whole of what is said after a new address, so a sentence that only begins the same is not it (26.12.2026). */
const MADE =
  'Nova adresa je napravljena. Stari kalendar prvo ukloni iz telefona, pa dodaj nov. Tako uradi na svakom svom uređaju.'

const NONE: PhoneCalendar = { active: true, contents: null, address: null, canMakeAnAddress: true }
const HIS: PhoneCalendar = { active: true, contents: 'mine', address: OLD, canMakeAnAddress: true }
const HIDDEN: PhoneCalendar = { ...HIS, address: null }
const LAPSED: PhoneCalendar = { active: false, contents: 'whole', address: null, canMakeAnAddress: false }

const WHO = {
  standing: { role: 'competitor', account: 1, member: { ...aLapsedMembersPage, active: true } },
  lapsed: { role: 'competitor', account: 1, member: aLapsedMembersPage },
  neverPaid: { role: 'competitor', account: 107, member: aNeverPaidRecord },
  noRecord: { role: 'moderator', account: 11 },
}

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

const stops: (() => void)[] = []

afterEach(() => {
  while (stops.length > 0) {
    stops.pop()?.()
  }

  clearResourceCache()
})

type Answers = () => Response | Promise<Response>

function theServer(
  who: keyof typeof WHO,
  found: Answers,
  wrote: { put?: Answers; post?: Answers } = {},
  mailLanguage?: 'sr' | 'en',
): Asked[] {
  const server = serverThat((path, init) => {
    if (path === '/api/me') {
      return json({ ...WHO[who], mailLanguage })
    }

    if (path === MY_CALENDAR) {
      return init?.method === 'PUT' ? (wrote.put ?? (() => answeredWith(500)))() : found()
    }

    return path === MY_CALENDARS_NEW_ADDRESS ? (wrote.post ?? (() => answeredWith(500)))() : null
  })

  stops.push(server.stop)

  return server.asked
}

const written = (asked: Asked[]) =>
  asked
    .filter((one) => one.init?.method !== undefined && one.path.startsWith(MY_CALENDAR))
    .map((one) => [one.init?.method, one.path, JSON.parse(String(one.init?.body))])

const theTitle = () => screen.findByRole('heading', { level: 1, name: 'Kalendar u telefonu' })
const choice = (name: string) => screen.findByRole('button', { name })
const inThePage = () => within(screen.getByRole('main'))
/** What the live lines of the page say, the empty ones left out. */
const said = () => inThePage().getAllByRole('status').map((one) => one.textContent).filter((one) => one !== '')
const theAddressOnThePage = () => screen.queryByText(/my-calendar/)?.textContent ?? null

/** An answer a case lets go of when it wants it. */
function heldBack(): { answer: Answers; letGo: (said: Response) => void } {
  let letGo: (said: Response) => void = () => undefined
  const answer = new Promise<Response>((resolve) => {
    letGo = resolve
  })

  return { answer: () => answer, letGo: (said) => letGo(said) }
}

describe('a member with no calendar yet', () => {
  it('is offered the races he goes to, and no address before there is one', async () => {
    theServer('standing', () => json(NONE))
    renderAt(AT, 'visitor', null)

    await theTitle()
    expect(await choice('Trke na koje idem')).toHaveAttribute('aria-pressed', 'true')
    expect(await choice('Ceo BTL kalendar')).toHaveAttribute('aria-pressed', 'false')
    /* The owner's sentences of 26.12.2026, each whole: a clause added back after any of them is not the same text. */
    expect(screen.getByText('Trke uz koje na portalu stoji tvoje "Idem".')).toBeVisible()
    expect(screen.getByText('Dodaj BTL kalendar u svoj telefon i prati promene i novosti.')).toBeVisible()
    /* One sentence above the choice and nothing else: no second paragraph, no word of a subscription. */
    expect(inThePage().queryByText(/pretplat|bez ikakve aplikacije|za dan ili dva/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Dodaj ga' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Tvoja adresa' })).not.toBeInTheDocument()
  }, SLOW)

  it('draws the choice the server answered to the making, and not the one he pressed', async () => {
    const user = setupUser()
    theServer('standing', () => json(NONE), { put: () => json({ ...HIS, contents: 'whole' }) })
    renderAt(AT, 'visitor', null)

    await user.click(await choice('Napravi moj kalendar'))

    await screen.findByRole('heading', { name: 'Dodaj ga' })
    expect(await choice('Ceo BTL kalendar')).toHaveAttribute('aria-pressed', 'true')
    expect(await choice('Trke na koje idem')).toHaveAttribute('aria-pressed', 'false')
  }, SLOW)

  it('makes it with the choice he did not touch, and is taken to the way to add it', async () => {
    const user = setupUser()
    const asked = theServer('standing', () => json(NONE), { put: () => json(HIS) })
    renderAt(AT, 'visitor', null)

    await user.click(await choice('Napravi moj kalendar'))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Dodaj ga' })).toHaveFocus()
    })
    expect(written(asked)).toEqual([['PUT', MY_CALENDAR, { contents: 'mine' }]])
    expect(theAddressOnThePage()).toBe(OLD)
    expect(screen.queryByRole('button', { name: 'Napravi moj kalendar' })).not.toBeInTheDocument()
  }, SLOW)

  it('makes it with the one he chose, and nothing is sent by choosing', async () => {
    const user = setupUser()
    const asked = theServer('standing', () => json(NONE), { put: () => json({ ...HIS, contents: 'whole' }) })
    renderAt(AT, 'visitor', null)

    await user.click(await choice('Ceo BTL kalendar'))
    expect(screen.getByText('Sve trke, treninzi i skupovi iz BTL kalendara.')).toBeVisible()
    expect(written(asked)).toEqual([])

    await user.click(await choice('Napravi moj kalendar'))
    await screen.findByRole('heading', { name: 'Dodaj ga' })
    expect(written(asked)).toEqual([['PUT', MY_CALENDAR, { contents: 'whole' }]])
    expect(await choice('Ceo BTL kalendar')).toHaveAttribute('aria-pressed', 'true')
  }, SLOW)

  it('sends one request for two presses, and says it is being sent', async () => {
    const user = setupUser()
    const { answer, letGo } = heldBack()
    const asked = theServer('standing', () => json(NONE), { put: answer })
    renderAt(AT, 'visitor', null)

    const make = await choice('Napravi moj kalendar')

    await user.click(make)
    await user.click(make)
    expect(make).toHaveAttribute('aria-disabled', 'true')
    expect(said()).toEqual(['Šalje se'])

    letGo(json(HIS))
    await screen.findByRole('heading', { name: 'Dodaj ga' })
    expect(written(asked)).toHaveLength(1)
  }, SLOW)

  it('is told the address cannot be made, and is offered no button that could not make it', async () => {
    theServer('standing', () => json({ ...NONE, canMakeAnAddress: false }))
    renderAt(AT, 'visitor', null)

    expect(await screen.findByText(/^Adresa za tvoj kalendar trenutno ne može da se napravi/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Napravi moj kalendar' })).not.toBeInTheDocument()
  }, SLOW)

  it('is taken nowhere when the calendar was made and its address cannot be shown', async () => {
    const user = setupUser()
    theServer('standing', () => json(NONE), { put: () => json(HIDDEN) })
    renderAt(AT, 'visitor', null)

    await user.click(await choice('Napravi moj kalendar'))

    expect(await screen.findByText(/njegovu adresu više ne možemo da prikažemo/)).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Dodaj ga' })).not.toBeInTheDocument()
  }, SLOW)

  it.each([
    ['the server has no secret', () => refused('noAddressCanBeMade', 503), /^Adresa za tvoj kalendar trenutno ne može/],
    ['the choice is not one of the two', () => refused('theFormIsNotComplete'), 'Izaberi šta ulazi u kalendar.'],
    ['the fee ended in the meantime', () => answeredWith(404), 'Kalendar u telefonu ide uz važeću članarinu.'],
    ['the session ended', () => answeredWith(401), /U međuvremenu si odjavljen/],
  ] satisfies [string, Answers, string | RegExp][])(
    'is told so when %s, and stays where he was',
    async (_what, put, said) => {
      const user = setupUser()
      theServer('standing', () => json(NONE), { put })
      renderAt(AT, 'visitor', null)

      await user.click(await choice('Napravi moj kalendar'))

      expect(await screen.findByRole('alert')).toHaveTextContent(said)
      expect(await choice('Napravi moj kalendar')).toBeVisible()
      expect(screen.queryByRole('heading', { name: 'Dodaj ga' })).not.toBeInTheDocument()
    },
    SLOW,
  )
})

describe('a member who has one', () => {
  it('reads how to add it on each of the three, with the address he copies on every one', async () => {
    const user = setupUser()
    theServer('standing', () => json(HIS))
    renderAt(AT, 'visitor', null)

    expect(await choice('iPhone')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('link', { name: 'Dodaj u iPhone' })).toHaveAttribute(
      'href',
      'webcal://primer.rs/api/my-calendar/PRIMER-stara.ics',
    )
    expect(screen.getByText(/^Kad te pita za nalog, izaberi iCloud/)).toBeVisible()
    expect(theAddressOnThePage()).toBe(OLD)

    await user.click(await choice('Android'))
    expect(screen.queryByRole('link', { name: 'Dodaj u iPhone' })).not.toBeInTheDocument()
    expect(screen.getByText(/jednom treba računar/)).toBeVisible()
    expect(theAddressOnThePage()).toBe(OLD)
    expect(screen.getByRole('link', { name: 'Otvori Google Kalendar' })).toHaveAttribute('href', GOOGLE_CALENDAR)

    await user.click(await choice('Računar'))
    expect(screen.getByText('Outlook')).toBeVisible()
    expect(theAddressOnThePage()).toBe(OLD)
    /* A tab of its own, and nothing about this page told to it: the address stands on this page. */
    const google = screen.getByRole('link', { name: 'Otvori Google Kalendar' })

    expect(google).toHaveAttribute('target', '_blank')
    expect(google).toHaveAttribute('rel', 'noreferrer noopener')
  }, SLOW)

  it('copies the address, and says when it could not', async () => {
    const user = setupUser()
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('no'))
    theServer('standing', () => json(HIS))
    renderAt(AT, 'visitor', null)
    await user.click(await choice('Android'))

    await withClipboard({ writeText }, async () => {
      await user.click(await choice('Kopiraj adresu kalendara'))
      expect(await screen.findByText('Adresa je kopirana.')).toBeVisible()
      expect(writeText).toHaveBeenCalledExactlyOnceWith(OLD)

      await user.click(await choice('Kopiraj adresu kalendara'))
      expect(await screen.findByText('Kopiranje nije uspelo. Kopiraj adresu ručno.')).toBeVisible()
    })
  }, SLOW)

  it('draws the address the answer to the choice carries, which another tab may have made', async () => {
    const user = setupUser()
    theServer('standing', () => json(HIS), { put: () => json({ ...HIS, contents: 'whole', address: NEW }) })
    renderAt(AT, 'visitor', null)

    await user.click(await choice('Ceo BTL kalendar'))

    await screen.findByText('Sačuvano.')
    expect(theAddressOnThePage()).toBe(NEW)
    expect(document.body.innerHTML).not.toContain('PRIMER-stara')
  }, SLOW)

  it('changes what goes in at once, and is drawn what the server answered and not what he pressed', async () => {
    const user = setupUser()
    const { answer, letGo } = heldBack()
    const asked = theServer('standing', () => json(HIS), { put: answer })
    renderAt(AT, 'visitor', null)

    await user.click(await choice('Ceo BTL kalendar'))
    expect(await choice('Trke na koje idem')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Šalje se')).toBeVisible()
    /* Neither a second choice nor a new address while the first is out. */
    await user.click(await choice('Ceo BTL kalendar'))
    await user.click(await choice('Napravi novu adresu'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    letGo(json({ ...HIS, contents: 'whole' }))
    expect(await screen.findByText('Sačuvano.')).toBeVisible()
    expect(await choice('Ceo BTL kalendar')).toHaveAttribute('aria-pressed', 'true')
    expect(theAddressOnThePage()).toBe(OLD)
    expect(written(asked)).toEqual([['PUT', MY_CALENDAR, { contents: 'whole' }]])
  }, SLOW)

  it('keeps the choice that stands when the change was refused', async () => {
    const user = setupUser()
    theServer('standing', () => json({ ...HIS, contents: 'whole' }), { put: () => refused('theFormIsNotComplete') })
    renderAt(AT, 'visitor', null)

    await user.click(await choice('Trke na koje idem'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Izaberi šta ulazi u kalendar.')
    expect(await choice('Ceo BTL kalendar')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText('Sačuvano.')).not.toBeInTheDocument()
  }, SLOW)

  it('changes it again after a refusal, and once more after a yes', async () => {
    const user = setupUser()
    const answers = [refused('theFormIsNotComplete'), json({ ...HIS, contents: 'whole' }), json(HIS)]
    const asked = theServer('standing', () => json(HIS), { put: () => answers.shift() ?? answeredWith(500) })
    renderAt(AT, 'visitor', null)

    await user.click(await choice('Ceo BTL kalendar'))
    await screen.findByRole('alert')
    await user.click(await choice('Ceo BTL kalendar'))
    await screen.findByText('Sačuvano.')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await user.click(await choice('Trke na koje idem'))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Trke na koje idem' })).toHaveAttribute('aria-pressed', 'true')
    })
    expect(written(asked).map((one) => one[2])).toEqual([{ contents: 'whole' }, { contents: 'whole' }, { contents: 'mine' }])
  }, SLOW)
})

/** The reader leaves the tab, or comes back to it. */
const show = async (state: 'visible' | 'hidden') => {
  const looked = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)

  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  looked.mockRestore()
}

describe('an answer that says nothing about the write', () => {
  const DEAD: [string, Answers][] = [
    ['no answer comes', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a gateway gives up', () => answeredWith(504)],
    ['the server fails', () => answeredWith(500)],
    ['the answer is cut short', () => new Response('{"active":tr', { status: 200 })],
    ['the yes holds nothing that can be read', () => json({ contents: 'mine' })],
  ]

  /** Reads answer `first` once and `after` from then on: the calendar as it was, and as the write left it. */
  const reads = (first: PhoneCalendar, after: Answers): Answers => {
    let asked = 0

    return () => (asked++ === 0 ? json(first) : after())
  }

  const makeNewAddress = async (user: ReturnType<typeof setupUser>) => {
    await user.click(await choice('Napravi novu adresu'))
    await user.click(await choice('Napravi novu'))
  }

  it.each(DEAD)('shows the new address when it was made and %s', async (_what, post) => {
    const user = setupUser()
    theServer('standing', reads(HIS, () => json({ ...HIS, address: NEW })), { post })
    renderAt(AT, 'visitor', null)

    await makeNewAddress(user)

    expect(await screen.findByText(MADE)).toBeVisible()
    expect(theAddressOnThePage()).toBe(NEW)
    expect(document.body.innerHTML).not.toContain('PRIMER-stara')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  }, SLOW)

  it.each(DEAD)('says nothing was done only after reading that the old address stands, when %s', async (_what, post) => {
    const user = setupUser()
    theServer('standing', () => json(HIS), { post })
    renderAt(AT, 'visitor', null)

    await makeNewAddress(user)

    expect(await screen.findByRole('alert')).toHaveTextContent('Portal je proverio: ništa nije urađeno.')
    expect(theAddressOnThePage()).toBe(OLD)
  }, SLOW)

  it('offers no address while it does not know, asks again when asked, and says what it then reads', async () => {
    const user = setupUser()
    let back: PhoneCalendar | null = null
    const asked = theServer(
      'standing',
      reads(HIS, () => (back === null ? answeredWith(500) : json(back))),
      { post: () => answeredWith(504) },
    )
    renderAt(AT, 'visitor', null)

    await makeNewAddress(user)

    expect(await screen.findByRole('alert')).toHaveTextContent('ne zna se da li je ovo urađeno')
    expect(await choice('Proveri')).toHaveFocus()
    expect(document.body.innerHTML).not.toContain('PRIMER')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Napravi novu adresu' })).not.toBeInTheDocument()

    await user.click(await choice('Proveri'))
    expect(await choice('Proveri')).toBeVisible()
    expect(document.body.innerHTML).not.toContain('PRIMER')

    back = { ...HIS, address: NEW }
    await user.click(await choice('Proveri'))
    expect(await screen.findByText(MADE)).toBeVisible()
    expect(theAddressOnThePage()).toBe(NEW)
    expect(written(asked)).toHaveLength(1)
  }, SLOW)

  it('sends one read for two presses on Proveri', async () => {
    const user = setupUser()
    const { answer, letGo } = heldBack()
    let asked = 0
    const sent = theServer(
      'standing',
      () => (asked++ === 0 ? json(HIS) : asked === 2 ? answeredWith(500) : answer()),
      { post: () => answeredWith(504) },
    )
    renderAt(AT, 'visitor', null)
    await makeNewAddress(user)

    await user.click(await choice('Proveri'))
    await user.click(await choice('Proveri'))
    expect(await choice('Proveri')).toHaveAttribute('aria-disabled', 'true')
    expect(said()).toHaveLength(1)

    letGo(json(HIS))
    expect(await screen.findByText(/ništa nije urađeno/)).toBeVisible()
    expect(sent.filter((one) => one.path === MY_CALENDAR)).toHaveLength(3)
  }, SLOW)

  it.each(DEAD)('says the choice was saved when the read carries it and %s', async (_what, put) => {
    const user = setupUser()
    theServer('standing', reads(HIS, () => json({ ...HIS, contents: 'whole' })), { put })
    renderAt(AT, 'visitor', null)

    await user.click(await choice('Ceo BTL kalendar'))

    expect(await screen.findByText('Sačuvano.')).toBeVisible()
    expect(await choice('Ceo BTL kalendar')).toHaveAttribute('aria-pressed', 'true')
  }, SLOW)

  it('says nothing was done when the read still carries the old choice', async () => {
    const user = setupUser()
    theServer('standing', () => json(HIS), { put: () => answeredWith(504) })
    renderAt(AT, 'visitor', null)

    await user.click(await choice('Ceo BTL kalendar'))

    expect(await screen.findByRole('alert')).toHaveTextContent('ništa nije urađeno')
    expect(await choice('Trke na koje idem')).toHaveAttribute('aria-pressed', 'true')
  }, SLOW)

  it.each(DEAD)('shows the calendar that was made when %s', async (_what, put) => {
    const user = setupUser()
    theServer('standing', reads(NONE, () => json(HIS)), { put })
    renderAt(AT, 'visitor', null)

    await user.click(await choice('Napravi moj kalendar'))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Dodaj ga' })).toHaveFocus()
    })
    expect(theAddressOnThePage()).toBe(OLD)
  }, SLOW)

  it.each(DEAD)('says nothing was made when there is none to read and %s', async (_what, put) => {
    const user = setupUser()
    theServer('standing', () => json(NONE), { put })
    renderAt(AT, 'visitor', null)

    await user.click(await choice('Napravi moj kalendar'))

    expect(await screen.findByRole('alert')).toHaveTextContent('ništa nije urađeno')
    expect(await choice('Napravi moj kalendar')).toBeVisible()
  }, SLOW)

  /** A write whose answer and first read both fail, and a calendar the read finds from then on. */
  const inDoubt = async (
    user: ReturnType<typeof setupUser>,
    before: PhoneCalendar,
    write: 'make' | 'contents' | 'address',
  ) => {
    const server: { back: () => Response } = { back: () => answeredWith(500) }
    const asked = theServer('standing', reads(before, () => server.back()), {
      put: () => answeredWith(504),
      post: () => answeredWith(504),
    })
    renderAt(AT, 'visitor', null)

    if (write === 'address') {
      await makeNewAddress(user)
    } else {
      await user.click(await choice(write === 'make' ? 'Napravi moj kalendar' : 'Ceo BTL kalendar'))
    }

    await choice('Proveri')

    return { server, asked }
  }

  it.each([
    ['the choice was saved', HIS, 'contents', { ...HIS, contents: 'whole' }, 'Sačuvano.'],
    ['the choice was not', HIS, 'contents', HIS, /ništa nije urađeno/],
    ['the address was made', HIS, 'address', { ...HIS, address: NEW }, MADE],
    ['the address was not', HIS, 'address', HIS, /ništa nije urađeno/],
    ['no calendar was made', NONE, 'make', NONE, /ništa nije urađeno/],
  ] as const)(
    'puts what the check came to in a line that was there, and the focus on it, when %s',
    async (_what, before, write, after, words) => {
      const user = setupUser()
      const { server } = await inDoubt(user, before, write)
      const line = inThePage().getAllByRole('status')[0]

      expect(line).toBeEmptyDOMElement()
      server.back = () => json(after)
      await user.click(await choice('Proveri'))

      await waitFor(() => {
        expect(line).toHaveFocus()
      })
      expect(line).toHaveTextContent(words)
      /* Said once on the page, and not beside what was pressed as well. */
      expect(said()).toHaveLength(1)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    },
    SLOW,
  )

  it.each([
    ['the way to add the calendar that was made', HIS, () => screen.getByRole('heading', { name: 'Dodaj ga' })],
    ['the line, where the calendar was made and its address cannot be shown', HIDDEN, () => inThePage().getAllByRole('status')[0]],
  ] as const)('puts the focus on %s', async (_what, after, where) => {
    const user = setupUser()
    const { server } = await inDoubt(user, NONE, 'make')

    server.back = () => json(after)
    await user.click(await choice('Proveri'))

    await waitFor(() => {
      expect(where()).toHaveFocus()
    })
  }, SLOW)

  it('puts the focus on what it says about the fee, when that ended', async () => {
    const user = setupUser()
    const { server } = await inDoubt(user, HIS, 'contents')

    server.back = () => json(LAPSED)
    await user.click(await choice('Proveri'))

    await waitFor(() => {
      expect(screen.getByText(/^Tvoj kalendar u telefonu je prazan/)).toHaveFocus()
    })
  }, SLOW)

  it('keeps the button above the word that it is asking, so it does not move from under the pointer', async () => {
    const user = setupUser()
    const { answer, letGo } = heldBack()
    let asked = 0
    theServer('standing', () => (asked++ === 0 ? json(HIS) : asked === 2 ? answeredWith(500) : answer()), {
      post: () => answeredWith(504),
    })
    renderAt(AT, 'visitor', null)
    await makeNewAddress(user)

    const check = await choice('Proveri')
    await user.click(check)

    const loading = inThePage().getAllByRole('status').find((one) => one.textContent !== '')
    expect(loading && check.compareDocumentPosition(loading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(inThePage().getAllByRole('status')[0]).toBeEmptyDOMElement()
    letGo(json(HIS))
    expect(await screen.findByText(/ništa nije urađeno/)).toBeVisible()
  }, SLOW)

  it('is the check when the reader comes back to the tab', async () => {
    const user = setupUser()
    const { server, asked } = await inDoubt(user, HIS, 'address')

    await show('visible')
    expect(await choice('Proveri')).toBeVisible()

    server.back = () => json({ ...HIS, address: NEW })
    await show('visible')

    expect(await screen.findByText(MADE)).toBeVisible()
    expect(theAddressOnThePage()).toBe(NEW)
    expect(screen.queryByRole('button', { name: 'Proveri' })).not.toBeInTheDocument()
    expect(written(asked)).toHaveLength(1)
  }, SLOW)

  it('tells a reader whose session ended that he has to sign in, and checks once he has', async () => {
    const user = setupUser()
    const { server } = await inDoubt(user, HIS, 'address')

    server.back = () => answeredWith(401)
    await user.click(await choice('Proveri'))

    expect(await screen.findByRole('alert')).toHaveTextContent('Za ovo treba prijava')
    expect(screen.getByRole('link', { name: 'Otvori prijavu u novoj kartici' })).toHaveAttribute('target', '_blank')
    expect(screen.queryByText(/ništa nije sačuvano/i)).not.toBeInTheDocument()
    expect(document.body.innerHTML).not.toContain('PRIMER')

    server.back = () => json(HIS)
    await user.click(await choice('Proveri'))
    expect(await screen.findByText(/ništa nije urađeno/)).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Otvori prijavu u novoj kartici' })).not.toBeInTheDocument()
  }, SLOW)

  it('tells a member whose fee ended meanwhile that it comes with the fee, once that is read', async () => {
    const user = setupUser()
    theServer('standing', reads(HIS, () => answeredWith(404)), { post: () => answeredWith(504) })
    renderAt(AT, 'visitor', null)

    await makeNewAddress(user)

    expect(await screen.findByText('Kalendar u telefonu ide uz važeću članarinu.')).toBeVisible()
    expect(document.body.innerHTML).not.toContain('PRIMER')
  }, SLOW)
})

describe('coming back to the tab', () => {
  it('reads the calendar again, so an address another tab replaced is not left standing', async () => {
    let now: Answers = () => json(HIS)
    const asked = theServer('standing', () => now())
    renderAt(AT, 'visitor', null)
    await screen.findByRole('link', { name: 'Dodaj u iPhone' })

    now = () => json({ ...HIS, address: NEW })
    await show('hidden')
    expect(asked.filter((one) => one.path === MY_CALENDAR)).toHaveLength(1)
    await show('visible')
    await waitFor(() => {
      expect(theAddressOnThePage()).toBe(NEW)
    })

    now = () => answeredWith(500)
    await show('visible')
    expect(theAddressOnThePage()).toBe(NEW)
  }, SLOW)

  it.each([
    ['another address', { ...HIS, address: NEW }, false],
    ['the same state', HIS, true],
  ] as const)('keeps what it said of the last write only while the state is the one it was said of: %s', async (_what, later, kept) => {
    const user = setupUser()
    let now: PhoneCalendar = HIS
    theServer('standing', () => json(now), { put: () => answeredWith(504) })
    renderAt(AT, 'visitor', null)
    await user.click(await choice('Ceo BTL kalendar'))
    await screen.findByText(/ništa nije urađeno/)

    now = later
    await show('visible')

    await waitFor(() => {
      expect(theAddressOnThePage()).toBe(later.address)
    })
    expect(screen.queryByText(/ništa nije urađeno/) !== null).toBe(kept)
  }, SLOW)

  it('does not read while a write is out, so an older answer cannot come over it', async () => {
    const user = setupUser()
    const { answer, letGo } = heldBack()
    const asked = theServer('standing', () => json(HIS), { put: answer })
    renderAt(AT, 'visitor', null)
    await screen.findByRole('link', { name: 'Dodaj u iPhone' })

    await user.click(await choice('Ceo BTL kalendar'))
    await show('visible')

    expect(asked.filter((one) => one.path === MY_CALENDAR && one.init?.method === undefined)).toHaveLength(1)
    letGo(json({ ...HIS, contents: 'whole' }))
    await screen.findByText('Sačuvano.')
  }, SLOW)

  it('does not draw a read over what a write sent after it answered', async () => {
    const user = setupUser()
    const { answer, letGo } = heldBack()
    let asked = 0
    theServer('standing', () => (asked++ === 0 ? json(HIS) : answer()), {
      put: () => json({ ...HIS, contents: 'whole' }),
    })
    renderAt(AT, 'visitor', null)
    await screen.findByRole('link', { name: 'Dodaj u iPhone' })

    await show('visible')
    await user.click(await choice('Ceo BTL kalendar'))
    await screen.findByText('Sačuvano.')
    await act(async () => {
      letGo(json(HIS))
    })

    expect(await choice('Ceo BTL kalendar')).toHaveAttribute('aria-pressed', 'true')
  }, SLOW)
})

describe('the name the calendar has in the phone', () => {
  it.each([
    ['sr', 'BTL kalendar'],
    ['en', 'BTL calendar'],
  ] as const)('is the one of the language of his mail, %s, on a page in Serbian', async (mail, name) => {
    const user = setupUser()
    theServer('standing', () => json(HIS), {}, mail)
    renderAt(AT, 'visitor', null)

    await user.click(await choice('Android'))

    expect(await screen.findByText(new RegExp(`označi "${name}"\\.$`))).toBeVisible()
  }, SLOW)

  it('is the one the server writes, for each language', () => {
    for (const [language, name] of Object.entries(CALENDAR_NAMES)) {
      const words = readFileSync(`../backend/src/main/resources/calendar/${language}.properties`, 'utf-8')

      expect(words.split(/\r?\n/)).toContain(`name=${name}`)
    }
  })
})

describe('a new address', () => {
  it('is asked about first, because the old one stops at once, and nothing is sent by declining', async () => {
    const user = setupUser()
    const asked = theServer('standing', () => json(HIS), { post: () => json({ ...HIS, address: NEW }) })
    renderAt(AT, 'visitor', null)

    await user.click(await choice('Napravi novu adresu'))

    const sheet = within(screen.getByRole('dialog', { name: 'Da napravimo novu adresu?' }))

    expect(sheet.getByText(/^Stara adresa odmah prestaje da radi/)).toBeVisible()
    await user.click(sheet.getByRole('button', { name: 'Odustani' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(written(asked)).toEqual([])
    expect(theAddressOnThePage()).toBe(OLD)
  }, SLOW)

  it('takes the place of the old one everywhere, and the word that the old one was copied goes with it', async () => {
    const user = setupUser()
    const asked = theServer('standing', () => json(HIS), {
      post: () => json({ ...HIS, contents: 'whole', address: NEW }),
    })
    renderAt(AT, 'visitor', null)

    await withClipboard({ writeText: async () => undefined }, async () => {
      await user.click(await choice('Kopiraj adresu kalendara'))
      await screen.findByText('Adresa je kopirana.')
    })
    await user.click(await choice('Napravi novu adresu'))
    await user.click(await choice('Napravi novu'))

    expect(await screen.findByText(MADE)).toBeVisible()
    expect(theAddressOnThePage()).toBe(NEW)
    /* What the answer says is chosen, which another tab may have changed. */
    expect(await choice('Ceo BTL kalendar')).toHaveAttribute('aria-pressed', 'true')
    expect(document.body.innerHTML).not.toContain('PRIMER-stara')
    expect(screen.queryByText('Adresa je kopirana.')).not.toBeInTheDocument()
    expect(await choice('Napravi novu adresu')).toHaveFocus()
    expect(written(asked)).toEqual([['POST', MY_CALENDARS_NEW_ADDRESS, {}]])
  }, SLOW)

  it('is sent once, the sheet stays until the answer, and a refusal leaves the old one', async () => {
    const user = setupUser()
    const { answer, letGo } = heldBack()
    const asked = theServer('standing', () => json(HIS), { post: answer })
    renderAt(AT, 'visitor', null)

    await user.click(await choice('Napravi novu adresu'))
    await user.click(await choice('Napravi novu'))
    await user.click(await choice('Napravi novu'))
    expect(within(screen.getByRole('dialog')).getByRole('status')).toHaveTextContent('Šalje se')

    letGo(refused('noAddressCanBeMade', 503))
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Adresa za tvoj kalendar trenutno ne može/)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(written(asked)).toHaveLength(1)
    expect(theAddressOnThePage()).toBe(OLD)
  }, SLOW)

  it('is offered to one whose address cannot be shown, and brings the way to add it', async () => {
    const user = setupUser()
    theServer('standing', () => json(HIDDEN), { post: () => json({ ...HIS, address: NEW }) })
    renderAt(AT, 'visitor', null)

    expect(await screen.findByText(/njegovu adresu više ne možemo da prikažemo/)).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Dodaj ga' })).not.toBeInTheDocument()

    await user.click(await choice('Napravi novu adresu'))
    await user.click(await choice('Napravi novu'))
    expect(await screen.findByRole('heading', { name: 'Dodaj ga' })).toBeVisible()
    expect(theAddressOnThePage()).toBe(NEW)
  }, SLOW)

  it('is not offered where the server can neither show nor make one, and what goes in can still be changed', async () => {
    theServer('standing', () => json({ ...HIDDEN, canMakeAnAddress: false }))
    renderAt(AT, 'visitor', null)

    expect(await screen.findByText(/njegovu adresu trenutno ne možemo da prikažemo/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Napravi novu adresu' })).not.toBeInTheDocument()
    expect(await choice('Ceo BTL kalendar')).toBeVisible()
  }, SLOW)
})

describe('where the secret address may not go', () => {
  it('is in no address of the portal, no title, no word about the page, no storage and no console', async () => {
    const spoken = (['log', 'info', 'warn', 'error', 'debug'] as const).map((one) => vi.spyOn(console, one))
    theServer('standing', () => json(HIS))
    const { router } = renderAt(AT, 'visitor', null)

    await theTitle()
    await screen.findByRole('link', { name: 'Dodaj u iPhone' })
    expect(document.title).toBe('BTL kalendar u telefonu · Balkanska trkačka liga')
    expect(document.head.innerHTML).not.toContain('PRIMER')
    expect(JSON.stringify(router.state.location)).not.toContain('PRIMER')
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain('PRIMER')
    expect(JSON.stringify(spoken.flatMap((one) => one.mock.calls.map(String)))).not.toContain('PRIMER')
    /* And no link of the page carries it to somebody else: the one that does is the calendar of this phone. */
    expect(
      [...document.querySelectorAll('a[href*="PRIMER"]')].map((one) => one.getAttribute('href')),
    ).toEqual(['webcal://primer.rs/api/my-calendar/PRIMER-stara.ics'])
    spoken.forEach((one) => one.mockRestore())
  }, SLOW)
})

describe('everybody else at the address', () => {
  it('tells a member whose fee has lapsed that his calendar is empty until he renews', async () => {
    theServer('lapsed', () => json(LAPSED))
    renderAt(AT, 'visitor', null)

    await theTitle()
    expect(await screen.findByText(/^Tvoj kalendar u telefonu je prazan dok ne obnoviš članarinu/)).toBeVisible()
    expect(inThePage().getByRole('link', { name: 'Moja članarina' })).toHaveAttribute('href', '/sr/moja-clanarina')
    expect(screen.queryByRole('button', { name: 'Ceo BTL kalendar' })).not.toBeInTheDocument()
  }, SLOW)

  it.each([
    ['lapsed', 'answers 404', () => answeredWith(404)],
    ['lapsed', 'answers that nothing is chosen', () => json({ ...LAPSED, contents: null })],
    ['standing', 'answers 404', () => answeredWith(404)],
  ] as const)('tells a %s member, when the server %s, that it comes with the fee', async (who, _what, found) => {
    theServer(who, found)
    renderAt(AT, 'visitor', null)

    await theTitle()
    expect(await screen.findByText('Kalendar u telefonu ide uz važeću članarinu.')).toBeVisible()
    expect(inThePage().getByRole('link', { name: 'Moja članarina' })).toBeVisible()
  }, SLOW)

  it('sends somebody who has not paid to the page he pays on, and asks for no calendar', async () => {
    const asked = theServer('neverPaid', () => json(HIS))
    const { router } = renderAt(AT, 'visitor', null)

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr/moja-clanarina')
    })
    expect(asked.filter((one) => one.path === MY_CALENDAR)).toEqual([])
  }, SLOW)

  it('tells an account with no competitor record that it is for competitors', async () => {
    const asked = theServer('noRecord', () => json(HIS))
    renderAt(AT, 'visitor', null)

    expect(await screen.findByRole('heading', { level: 1, name: 'Ovaj deo je za takmičare' })).toBeVisible()
    expect(asked.filter((one) => one.path === MY_CALENDAR)).toEqual([])
  }, SLOW)

  it('asks a visitor to sign in, and asks the server for no calendar', async () => {
    const server = serverThat((path) => (path.startsWith('/api/me') ? answeredWith(401) : null))
    stops.push(server.stop)
    renderAt(AT, 'visitor', null)

    expect(await screen.findByRole('heading', { level: 1, name: 'Za ovo treba prijava' })).toBeVisible()
    expect(server.asked.filter((one) => one.path === MY_CALENDAR)).toEqual([])
  }, SLOW)

  it('says the calendar cannot be read when the server fails, and reads it again when asked', async () => {
    const user = setupUser()
    let failing = true
    theServer('standing', () => (failing ? answeredWith(500) : json(HIS)))
    renderAt(AT, 'visitor', null)

    expect(await screen.findByText('Podaci se ne mogu učitati.')).toBeVisible()
    expect(await theTitle()).toBeVisible()
    failing = false
    await user.click(await screen.findByRole('button', { name: /^Pokušaj ponovo/ }))
    expect(await screen.findByRole('link', { name: 'Dodaj u iPhone' })).toBeVisible()
  }, SLOW)
})

describe('the way in, on the calendar', () => {
  const theWayIn = () => screen.queryByRole('link', { name: 'Kalendar u telefonu' })

  it('is drawn to a member whose fee stands, and leads to the page', async () => {
    const user = setupUser()
    theServer('standing', () => json(HIS))
    renderAt('/sr/kalendar', 'visitor', null)

    await user.click(await screen.findByRole('link', { name: 'Kalendar u telefonu' }))
    expect(await theTitle()).toBeVisible()
  }, SLOW)

  it.each([
    ['lapsed', 'lapsed'],
    ['never paid', 'neverPaid'],
    ['with no record', 'noRecord'],
  ] as const)('is not drawn to an account %s', async (_what, who) => {
    const asked = theServer(who, () => json(HIS))
    renderAt('/sr/kalendar', 'visitor', null)

    await screen.findByRole('button', { name: 'Danas' })
    /* The header knows who is reading, so what is not drawn is not drawn to HIM and not to nobody yet. */
    await screen.findByRole('button', { name: /^Otvori (moj meni|nalog)/ })
    expect(asked.some((one) => one.path === '/api/me')).toBe(true)
    expect(theWayIn()).not.toBeInTheDocument()
  }, SLOW)

  it('is not drawn to a visitor', async () => {
    renderAt('/sr/kalendar', 'visitor', null)

    await screen.findByRole('button', { name: 'Danas' })
    expect(theWayIn()).not.toBeInTheDocument()
  }, SLOW)
})

describe('the sentence on „Moja članarina"', () => {
  const theSentence = () => screen.queryByText(/^Tvoj kalendar u telefonu je prazan/)

  it.each([
    ['his calendar is empty', () => json(LAPSED), true],
    ['his calendar is not empty', () => json(HIS), false],
    ['he has none', () => answeredWith(404), false],
    ['he has chosen nothing', () => json({ ...LAPSED, contents: null }), false],
    ['the server cannot be heard', () => answeredWith(500), false],
  ] as const)('to a member whose fee has lapsed, when %s', async (_what, found, told) => {
    const asked = theServer('lapsed', found)
    renderAt('/sr/moja-clanarina', 'visitor', null)

    await screen.findByRole('heading', { level: 1, name: 'Moja članarina' })
    await waitFor(() => {
      expect(asked.some((one) => one.path === MY_CALENDAR)).toBe(true)
    })

    if (told) {
      expect(await screen.findByText(/^Tvoj kalendar u telefonu je prazan/)).toBeVisible()
    } else {
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(theSentence()).not.toBeInTheDocument()
    }
  }, SLOW)

  it('is not asked about for a member whose fee stands', async () => {
    const asked = theServer('standing', () => json(LAPSED))
    renderAt('/sr/moja-clanarina', 'visitor', null)

    await screen.findByRole('heading', { level: 1, name: 'Moja članarina' })
    /* A moment for the sentence to arrive in, had it been asked for: it comes after the page does. */
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(asked.filter((one) => one.path === MY_CALENDAR)).toEqual([])
    expect(theSentence()).not.toBeInTheDocument()
  }, SLOW)
})
