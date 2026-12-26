import { act, configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache } from '../../data/client'
import { must } from '../../test/at'
import { aDraft, aPage, aVersion, pagesOnTheServer, RULEBOOK, THE_DAY, TITLE, VERSION_1, VERSION_2, withOne, writesOf, type Pages } from '../../test/pagesOnTheServer'
import { renderAt } from '../../test/render'
import { answeredWith, refused } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'

/**
 * WHAT IS TRUE AFTER A WRITE THAT CANNOT BE TAKEN BACK, and what stands on the screen meanwhile (the review of PR 985): a
 * window owes nothing to the list behind it, which every save and every refusal asks for again; an answer that was lost is
 * told by what the server says stands; and what a refusal advises is what the screen then shows.
 *
 * <p><b>THE ANSWER AND THE DEED ARE TWO THINGS HERE</b>: `effect` does what the server does and the case says what is heard
 * of it, so a window that took silence for „no” or for „yes” says the wrong one of the two.
 */

vi.setConfig({ testTimeout: SLOW })
configure({ asyncUtilTimeout: SLOW / 2 })

it('waits less than a case has, so a miss is an assertion and never the clock', () => {
  expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
})

let server: Pages | null = null
const pages = () => must(server, 'a server')

afterEach(() => {
  server?.stop()
  server = null
  clearResourceCache()
})

const CHANGED = aDraft({
  boxes: withOne('nagrade', (was) => ({ ...was, sr: { ...was.sr, body: 'Nagrade se dodeljuju u februaru.' } })),
  changes: [{ section: 'nagrade', heading: 'Nagrade', what: 'changed', languages: ['sr'] }],
})
const IN_THE_LIST = { savedAt: '2027-02-09T18:30:00Z', savedBy: 'Mila Petrović', basedOn: 2, behind: false, changed: 1, englishToReview: 0 }
const NOT_DONE = 'Odgovor servera nije stigao. Portal je proverio: ništa nije urađeno. Pokušaj ponovo.'
const NOT_KNOWN = 'Odgovor servera nije stigao i ne zna se da li je ovo urađeno. Pre nego što pokušaš ponovo, pritisni "Proveri".'
const THE_LIST = '/api/pages/standing'
const saidBy = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)))
const lost = () => Promise.reject<Response>(new TypeError('Failed to fetch'))
const button = (name: string | RegExp) => screen.getByRole('button', { name })

function open(more: Partial<Pages> = {}) {
  const kept = pagesOnTheServer({ pages: [aPage(RULEBOOK)], drafts: { [RULEBOOK]: CHANGED }, ...more })

  kept.answering = more.answering ?? kept.answering
  server = kept
  renderAt('/sr/administracija/strane', 'superadmin', null, undefined, THE_DAY)

  return setupUser()
}

/** The window that publishes, with the note and the tick a writer leaves in it. */
async function publishing(more: Partial<Pages> = {}) {
  const user = open(more)

  await user.click(await screen.findByRole('button', { name: TITLE.sr }))
  await user.click(await screen.findByRole('button', { name: 'Pregledaj i objavi' }))
  await user.click(await screen.findByRole('button', { name: 'Dalje: objava' }))

  const asks = await screen.findByRole('dialog', { name: new RegExp(`^Objavi Verziju \\d: ${TITLE.sr}$`) })

  await user.type(within(asks).getByRole('textbox', { name: /^Beleška/ }), 'Moja beleška.')
  await user.click(within(asks).getByRole('checkbox'))

  return { user, asks, press: (name = 'Objavi') => user.click(within(asks).getByRole('button', { name })) }
}

/** What the server does with a write, done, whatever is heard of it. */
function published(): void {
  pages().versions[RULEBOOK] = [aVersion(3, { standing: 'inForce', validFrom: THE_DAY }), { ...VERSION_2, standing: 'past' }, VERSION_1]
  pages().texts[3] = CHANGED.boxes
  delete pages().drafts[RULEBOOK]
}

const toTheVersions = async (user: ReturnType<typeof setupUser>) => {
  await user.click(await screen.findByRole('button', { name: `Verzije: ${TITLE.sr}` }))

  return screen.findByRole('dialog', { name: `Verzije: ${TITLE.sr}` })
}

const COMING = { [RULEBOOK]: [aVersion(3, { standing: 'scheduled' as const, validFrom: '2027-02-11' }), VERSION_2, VERSION_1] }

describe('a window over a list that cannot be read again', () => {
  it.each([
    ['no connection', lost, NOT_KNOWN],
    ['502', () => answeredWith(502), NOT_KNOWN],
    ['401', () => answeredWith(401), 'U međuvremenu si odjavljen, pa ništa nije sačuvano. Prijavi se ponovo, pa pokušaj još jednom.'],
    ['404', () => answeredWith(404), 'Portal ovo više ne nalazi: ili je već urađeno sa drugog mesta, ili više nemaš pravo na pisane strane. Osveži stranu.'],
  ])('says what became of the publishing and keeps the note: %s from the press on', async (_named, answer, words) => {
    let off = false
    const { asks, press } = await publishing({
      answering: (_path, init) => {
        off ||= init?.method === 'POST'

        return off ? answer() : null
      },
    })

    await press()
    expect(await within(asks).findByText(words)).toBeVisible()
    await waitFor(() => expect(pages().asked.filter((one) => one.path === THE_LIST).length).toBeGreaterThan(1))
    expect(asks).toBeInTheDocument()
    expect(within(asks).getByRole('textbox', { name: /^Beleška/ })).toHaveValue('Moja beleška.')
    expect(within(asks).getByRole('checkbox')).toBeChecked()
  })

  it.each([
    ['502', () => answeredWith(502)],
    ['no connection', lost],
  ])('keeps the draft that is being written, and saves what is typed after: %s', async (_named, answer) => {
    let saved = false
    const user = open({
      answering: (path, init) => {
        saved ||= init?.method === 'PUT'

        return saved && path === THE_LIST ? answer() : null
      },
    })

    await user.click(await screen.findByRole('button', { name: TITLE.sr }))

    const title = await screen.findByRole('textbox', { name: 'Naslov strane' })

    await user.type(title, 'A')
    await waitFor(() => expect(writesOf(pages().asked, 'PUT')).toHaveLength(1))
    await waitFor(() => expect(pages().asked.filter((one) => one.path === THE_LIST).length).toBeGreaterThan(1))
    await user.type(title, 'B')
    await waitFor(() => expect(pages().drafts[RULEBOOK]?.title.sr).toBe(`${TITLE.sr}AB`))
    expect(title).toBeInTheDocument()
    expect(title).toHaveValue(`${TITLE.sr}AB`)
  })

  it('says that it is published, over a list that says it cannot be read', async () => {
    let off = false
    const { press } = await publishing({
      answering: (path, init) => {
        off ||= init?.method === 'POST'

        return off && path === THE_LIST ? answeredWith(502) : null
      },
    })

    await press()
    expect(await screen.findByText(`${TITLE.sr}: Verzija 3 je objavljena.`)).toBeVisible()
    expect(await screen.findByText('Podaci se ne mogu učitati.')).toBeVisible()
    /* The row that opened it is gone with the list, and the focus is on the screen and not on nothing. */
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus())
  })

  it('stands over the versions of the page after one was withdrawn', async () => {
    let off = false
    const user = open({
      versions: COMING,
      answering: (path, init) => {
        off ||= init?.method === 'DELETE'

        return off && path === THE_LIST ? answeredWith(502) : null
      },
    })
    const window = await toTheVersions(user)

    await user.click(await within(window).findByRole('button', { name: 'Povuci Verziju 3' }))
    await user.click(await screen.findByRole('button', { name: 'Povuci' }))
    expect(await screen.findByText(`${TITLE.sr}: Verzija 3 je povučena.`)).toBeVisible()
    await waitFor(() => expect(within(window).queryByRole('button', { name: 'Povuci Verziju 3' })).toBeNull())
    expect(window).toBeInTheDocument()
  })
})

describe('an answer that was lost', () => {
  it('is told as published where the server says it stands, and nothing is sent again', async () => {
    const { press } = await publishing({
      answering: (_path, init) => {
        if (init?.method !== 'POST') {
          return null
        }

        published()

        return lost()
      },
    })

    await press()
    expect(await screen.findByText(`${TITLE.sr}: Verzija 3 je objavljena.`)).toBeVisible()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(writesOf(pages().asked, 'POST')).toHaveLength(1)
  })

  it('is told as not published where nothing stands, and may be pressed again', async () => {
    let first = true
    const { asks, press } = await publishing({
      answering: (_path, init) => {
        if (init?.method !== 'POST' || !first) {
          return null
        }

        first = false

        return lost()
      },
    })

    await press()
    expect(await within(asks).findByText(NOT_DONE)).toBeVisible()
    await press()
    expect(await screen.findByText(`${TITLE.sr}: Verzija 3 je objavljena.`)).toBeVisible()
    expect(writesOf(pages().asked, 'POST')).toHaveLength(2)
  })

  it('is known for not published with no text to read, where no version came after the last one he looked at', async () => {
    let off = false
    const { asks, press } = await publishing({
      answering: (path, init) => {
        if (init?.method === 'POST') {
          off = true

          return lost()
        }

        return off && path.endsWith('/versions/2') ? answeredWith(502) : null
      },
    })

    await press()
    expect(await within(asks).findByText(NOT_DONE)).toBeVisible()
  })

  it('is not told as published by the same words in a version that was withdrawn', async () => {
    const { asks, press } = await publishing({
      versions: { [RULEBOOK]: [aVersion(3, { standing: 'withdrawn', validFrom: '2027-03-01', withdrawnAt: '2027-02-01T10:00:00Z' }), VERSION_2, VERSION_1] },
      texts: { 3: CHANGED.boxes },
      answering: (_path, init) => (init?.method === 'POST' ? lost() : null),
    })

    await press()
    expect(await within(asks).findByText(NOT_DONE)).toBeVisible()
    expect(screen.queryByText(/je objavljena\.$/)).toBeNull()
  })

  it('is not told as published where another person’s version stands there', async () => {
    const { asks, press } = await publishing({
      answering: (_path, init) => {
        if (init?.method !== 'POST') {
          return null
        }

        published()
        pages().texts[3] = withOne('uzrast', (was) => ({ ...was, sr: { ...was.sr, body: 'Tuđa izmena.' } }))

        return lost()
      },
    })

    await press()
    expect(await within(asks).findByText(NOT_DONE)).toBeVisible()
    expect(screen.queryByText(/je objavljena\.$/)).toBeNull()
  })

  it.each([
    ['the versions', (path: string) => path.endsWith('/versions')],
    ['the text of the last one', (path: string) => path.endsWith('/versions/3?as=boxes')],
  ])('is not known where %s cannot be read, and the press asks instead of publishing twice', async (_named, unread) => {
    let off = false
    const { asks, press } = await publishing({
      answering: (path, init) => {
        if (init?.method === 'POST') {
          off = true
          published()

          return lost()
        }

        return off && unread(path) ? answeredWith(502) : null
      },
    })

    await press()
    expect(await within(asks).findByText(NOT_KNOWN)).toBeVisible()
    expect(within(asks).queryByRole('button', { name: 'Objavi' })).toBeNull()

    await press('Proveri')
    expect(await within(asks).findByText(NOT_KNOWN)).toBeVisible()
    expect(writesOf(pages().asked, 'POST')).toHaveLength(1)

    off = false
    await press('Proveri')
    expect(await screen.findByText(`${TITLE.sr}: Verzija 3 je objavljena.`)).toBeVisible()
    expect(writesOf(pages().asked, 'POST')).toHaveLength(1)
  })

  it('is told by the number and the day the server gave it, and not by the ones of the form', async () => {
    const { press } = await publishing({
      answering: (_path, init) => {
        if (init?.method !== 'POST') {
          return null
        }

        /* Past midnight, and after two that were withdrawn meanwhile. */
        published()
        pages().versions[RULEBOOK] = [aVersion(5, { standing: 'scheduled', validFrom: '2027-02-11' }), VERSION_2, VERSION_1]
        pages().texts[5] = CHANGED.boxes

        return lost()
      },
    })

    await press()
    expect(await screen.findByText(`${TITLE.sr}: od 11. 2. 2027. važi Verzija 5.`)).toBeVisible()
  })

  it('is asked about once more where the second press is refused: the first may have come late', async () => {
    let presses = 0
    const { asks, press } = await publishing({
      answering: (_path, init) => {
        if (init?.method !== 'POST') {
          return null
        }

        presses += 1

        if (presses === 1) {
          return lost()
        }

        published()

        return refused('theDraftHasMovedOn', 409)
      },
    })

    await press()
    await within(asks).findByText(NOT_DONE)
    await press()
    expect(await screen.findByText(`${TITLE.sr}: Verzija 3 je objavljena.`)).toBeVisible()
    expect(screen.queryByText(/^Nacrt je u međuvremenu promenjen/)).toBeNull()
  })

  it.each([
    ['withdrawn', true],
    ['still to come', false],
  ])('of a withdrawal is told by the versions: %s', async (_named, done) => {
    const user = open({
      versions: COMING,
      answering: (_path, init) => {
        if (init?.method !== 'DELETE') {
          return null
        }

        if (done) {
          pages().versions[RULEBOOK] = [aVersion(3, { standing: 'withdrawn', validFrom: '2027-02-11', withdrawnAt: '2027-02-10T09:15:00Z' }), VERSION_2, VERSION_1]
        }

        return lost()
      },
    })
    const window = await toTheVersions(user)

    await user.click(await within(window).findByRole('button', { name: 'Povuci Verziju 3' }))
    await user.click(await screen.findByRole('button', { name: 'Povuci' }))
    expect(await screen.findByText(done ? `${TITLE.sr}: Verzija 3 je povučena.` : NOT_DONE)).toBeVisible()
    expect(screen.queryByText(done ? NOT_DONE : /je povučena\.$/)).toBeNull()
  })

  it.each([
    ['another one was withdrawn before', [aVersion(4, { standing: 'withdrawn', validFrom: '2027-03-01', withdrawnAt: '2027-02-01T10:00:00Z' }), ...COMING[RULEBOOK]]],
    ['it came into force meanwhile', [aVersion(3, { standing: 'inForce', validFrom: '2027-02-11' }), { ...VERSION_2, standing: 'past' as const }, VERSION_1]],
  ])('of a withdrawal is not told as done where %s', async (_named, stand) => {
    const user = open({
      versions: COMING,
      answering: (_path, init) => {
        if (init?.method !== 'DELETE') {
          return null
        }

        pages().versions[RULEBOOK] = stand

        return lost()
      },
    })
    const window = await toTheVersions(user)

    await user.click(await within(window).findByRole('button', { name: 'Povuci Verziju 3' }))
    await user.click(await screen.findByRole('button', { name: 'Povuci' }))
    expect(await screen.findByText(NOT_DONE)).toBeVisible()
    expect(screen.queryByText(/je povučena\.$/)).toBeNull()
  })

  it('of a withdrawal is not known where the versions cannot be read', async () => {
    let off = false
    const user = open({
      versions: COMING,
      answering: (path, init) => {
        off ||= init?.method === 'DELETE'

        return off && path.includes('/versions') ? answeredWith(502) : null
      },
    })
    const window = await toTheVersions(user)

    await user.click(await within(window).findByRole('button', { name: 'Povuci Verziju 3' }))
    await user.click(await screen.findByRole('button', { name: 'Povuci' }))
    expect(await screen.findByText(NOT_KNOWN)).toBeVisible()
    await user.click(button('Proveri'))
    await screen.findByText(NOT_KNOWN)
    expect(writesOf(pages().asked, 'DELETE')).toHaveLength(1)
  })

  it.each([
    ['made', 'the restored one', true, lost],
    ['made though nobody can read the answer', 'the restored one', true, () => saidBy({ revision: 'eight' })],
    ['not made', 'the one from before', false, lost],
    ['not made though something answered', 'the one from before', false, () => saidBy({ revision: 'eight' })],
  ])('of a restoring is told by the draft: %s, because it is %s', async (_named, _why, done, heard) => {
    const user = open({
      pages: [aPage(RULEBOOK, { draft: { revision: 7, ...IN_THE_LIST } })],
      texts: { 1: withOne('kraj', (was) => ({ ...was, sr: { ...was.sr, body: 'Iz prve verzije.' } })) },
      answering: (path) => {
        if (!path.endsWith('/restored?as=boxes')) {
          return null
        }

        if (done) {
          pages().drafts[RULEBOOK] = { ...CHANGED, revision: 8, boxes: must(pages().texts[1], 'the first text') }
        }

        return heard()
      },
    })
    const window = await toTheVersions(user)

    await user.click(await within(window).findByRole('button', { name: 'Vrati Verziju 1' }))
    await user.click(await screen.findByRole('button', { name: 'Napravi nacrt od Verzije 1' }))

    if (done) {
      expect(await screen.findByRole('dialog', { name: `Pregled i razlike: ${TITLE.sr}` })).toBeVisible()
    } else {
      expect(await screen.findByText(NOT_DONE)).toBeVisible()
      expect(screen.queryByRole('dialog', { name: /^Pregled i razlike/ })).toBeNull()
    }
  })

  it('of a restoring is not told as made where the draft there is another person’s', async () => {
    const user = open({
      pages: [aPage(RULEBOOK, { draft: { revision: 7, ...IN_THE_LIST } })],
      texts: { 1: withOne('kraj', (was) => ({ ...was, sr: { ...was.sr, body: 'Iz prve verzije.' } })) },
      answering: (path) => {
        if (!path.endsWith('/restored?as=boxes')) {
          return null
        }

        pages().drafts[RULEBOOK] = { ...CHANGED, revision: 8 }

        return lost()
      },
    })
    const window = await toTheVersions(user)

    await user.click(await within(window).findByRole('button', { name: 'Vrati Verziju 1' }))
    await user.click(await screen.findByRole('button', { name: 'Napravi nacrt od Verzije 1' }))
    expect(await screen.findByText(NOT_DONE)).toBeVisible()
  })

  it('of a restoring is not told as made by a draft that said the same before', async () => {
    const user = open({
      pages: [aPage(RULEBOOK, { draft: { revision: 7, ...IN_THE_LIST } })],
      /* Its draft reads as the first version does already, and nothing became of the press. */
      texts: { 1: CHANGED.boxes },
      answering: (path) => (path.endsWith('/restored?as=boxes') ? lost() : null),
    })
    const window = await toTheVersions(user)

    await user.click(await within(window).findByRole('button', { name: 'Vrati Verziju 1' }))
    await user.click(await screen.findByRole('button', { name: 'Napravi nacrt od Verzije 1' }))
    expect(await screen.findByText(NOT_DONE)).toBeVisible()
    expect(screen.queryByRole('dialog', { name: /^Pregled i razlike/ })).toBeNull()
  })

  it('of a restoring is not known where the draft cannot be read', async () => {
    let off = false
    const user = open({
      answering: (path) => {
        off ||= path.endsWith('/restored?as=boxes')

        return off && path.includes('/draft') ? answeredWith(502) : null
      },
    })
    const window = await toTheVersions(user)

    await user.click(await within(window).findByRole('button', { name: 'Vrati Verziju 1' }))
    await user.click(await screen.findByRole('button', { name: 'Napravi nacrt od Verzije 1' }))
    expect(await screen.findByText(NOT_KNOWN)).toBeVisible()
    expect(button('Proveri')).toBeVisible()
  })

  it.each([
    ['thrown away', true],
    ['still there', false],
  ])('of throwing the draft away is told by the draft: %s', async (_named, done) => {
    const user = open({
      pages: [aPage(RULEBOOK, { draft: { revision: 7, ...IN_THE_LIST } })],
      answering: (_path, init) => {
        if (init?.method !== 'DELETE') {
          return null
        }

        if (done) {
          delete pages().drafts[RULEBOOK]
        }

        return lost()
      },
    })

    await user.click(await screen.findByRole('button', { name: TITLE.sr }))
    await user.click(await screen.findByRole('button', { name: 'Odbaci nacrt' }))
    await user.click(within(await screen.findByRole('dialog', { name: /^Odbaci/ })).getByRole('button', { name: /^Odbaci/ }))
    expect(await screen.findByText(done ? `${TITLE.sr}: nacrt je odbačen.` : NOT_DONE)).toBeVisible()
    expect(screen.queryByText(done ? NOT_DONE : /nacrt je odbačen/)).toBeNull()
  })

  it('of throwing the draft away is not known where the draft cannot be read, and the press only asks again', async () => {
    let letGo: (answer: Response) => void = () => undefined
    const out = new Promise<Response>((done) => (letGo = done))
    let off = false
    const user = open({
      pages: [aPage(RULEBOOK, { draft: { revision: 7, ...IN_THE_LIST } })],
      answering: (path, init) => {
        if (init?.method === 'DELETE') {
          off = true

          return out
        }

        return off && path.includes('/draft') ? answeredWith(502) : null
      },
    })

    await user.click(await screen.findByRole('button', { name: TITLE.sr }))
    await user.click(await screen.findByRole('button', { name: 'Odbaci nacrt' }))

    const asks = await screen.findByRole('dialog', { name: /^Odbaci/ })

    await user.click(within(asks).getByRole('button', { name: /^Odbaci/ }))
    expect(await within(asks).findByText('Šalje se')).toBeVisible()
    letGo(new Response(null, { status: 502 }))
    expect(await within(asks).findByText(NOT_KNOWN)).toBeVisible()

    off = false
    await user.click(within(asks).getByRole('button', { name: 'Proveri' }))
    expect(await within(asks).findByText(NOT_DONE)).toBeVisible()
    expect(writesOf(pages().asked, 'DELETE')).toHaveLength(1)
  })
})

describe('where nobody can say what became of it', () => {
  const OFF = { off: false }
  const unread: Pages['answering'] = (_path, init) => {
    OFF.off ||= init?.method === 'POST' || init?.method === 'DELETE'

    return OFF.off ? answeredWith(502) : null
  }

  beforeEach(() => void (OFF.off = false))

  /** The press is a hand's and the rest is the keyboard's: Enter asks again, and Escape leaves. */
  async function byTheKeyboard(user: ReturnType<typeof setupUser>, asks: HTMLElement): Promise<void> {
    await within(asks).findByText(NOT_KNOWN)

    const check = within(asks).getByRole('button', { name: 'Proveri' })
    const asked = pages().asked.length

    expect(check).toHaveFocus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(pages().asked.length).toBeGreaterThan(asked))
    await within(asks).findByText(NOT_KNOWN)
    expect(within(asks).getByRole('button', { name: 'Proveri' })).toHaveFocus()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(asks).not.toBeInTheDocument())
  }

  it('the publication can be asked about and left by the keyboard', async () => {
    const { user, asks, press } = await publishing({ answering: unread })

    await press()
    await byTheKeyboard(user, asks)
  })

  it.each([
    ['a withdrawal', 'Povuci Verziju 3', 'Povuci'],
    ['a restoring', 'Vrati Verziju 1', 'Napravi nacrt od Verzije 1'],
  ])('%s can be asked about and left by the keyboard', async (_named, of, yes) => {
    const user = open({ versions: COMING, answering: unread })
    const window = await toTheVersions(user)

    await user.click(await within(window).findByRole('button', { name: of }))

    const asks = await screen.findByRole('dialog', { name: `${of}?` })

    await user.click(within(asks).getByRole('button', { name: yes }))
    await byTheKeyboard(user, asks)
  })

  it('throwing the draft away can be asked about and left by the keyboard', async () => {
    const user = open({ pages: [aPage(RULEBOOK, { draft: { revision: 7, ...IN_THE_LIST } })], answering: unread })

    await user.click(await screen.findByRole('button', { name: TITLE.sr }))
    await user.click(await screen.findByRole('button', { name: 'Odbaci nacrt' }))

    const asks = await screen.findByRole('dialog', { name: /^Odbaci/ })

    await user.click(within(asks).getByRole('button', { name: /^Odbaci/ }))
    await byTheKeyboard(user, asks)
  })
})

describe('what a refusal advises', () => {
  it('helps: a draft that moved on is told by the list that was read since', async () => {
    const user = open({
      pages: [aPage(RULEBOOK, { draft: { revision: 7, ...IN_THE_LIST } })],
      drafts: { [RULEBOOK]: { ...CHANGED, revision: 8 } },
    })

    await screen.findByRole('button', { name: TITLE.sr })
    pages().pages = [aPage(RULEBOOK, { draft: { revision: 8, ...IN_THE_LIST, savedAt: '2027-02-10T07:20:00Z' } })]

    const window = await toTheVersions(user)

    await user.click(await within(window).findByRole('button', { name: 'Vrati Verziju 1' }))

    const asks = await screen.findByRole('dialog', { name: 'Vrati Verziju 1?' })

    await user.click(within(asks).getByRole('button', { name: 'Napravi nacrt od Verzije 1' }))
    expect(await within(asks).findByText('Nacrt je u međuvremenu promenjen sa drugog mesta, pa ništa nije urađeno. Zatvori prozor i otvori ga ponovo.')).toBeVisible()

    /* Pressed again in the same window it is still about the draft that window named. */
    await user.click(within(asks).getByRole('button', { name: 'Napravi nacrt od Verzije 1' }))
    await waitFor(() => expect(writesOf(pages().asked, 'POST')).toHaveLength(2))
    await user.click(within(asks).getByRole('button', { name: 'Odustani' }))

    await user.click(within(window).getByRole('button', { name: 'Vrati Verziju 1' }))
    expect(await screen.findByText(/^Za ovu stranu već postoji nacrt \(10\.02\.2027\. 08:20\)/)).toBeVisible()
    await user.click(button('Napravi nacrt od Verzije 1'))
    expect(await screen.findByRole('dialog', { name: `Pregled i razlike: ${TITLE.sr}` })).toBeVisible()
    expect(writesOf(pages().asked, 'POST').map((one) => one.sent.revision)).toEqual([7, 7, 8])
  })

  it('helps: a version that came into force at midnight is no more offered to be withdrawn', async () => {
    const user = open({
      versions: COMING,
      answering: (_path, init) => {
        if (init?.method !== 'DELETE') {
          return null
        }

        pages().versions[RULEBOOK] = [aVersion(3, { standing: 'inForce', validFrom: '2027-02-11' }), { ...VERSION_2, standing: 'past' }, VERSION_1]

        return refused('theVersionIsInForce', 409)
      },
    })
    const window = await toTheVersions(user)

    await user.click(await within(window).findByRole('button', { name: 'Povuci Verziju 3' }))

    const asks = await screen.findByRole('dialog', { name: 'Povuci Verziju 3?' })
    const read = pages().asked.filter((one) => one.path === THE_LIST).length

    await user.click(within(asks).getByRole('button', { name: 'Povuci' }))
    expect(await within(asks).findByText('Ova verzija je već stupila na snagu, pa ne može da se povuče.')).toBeVisible()
    await waitFor(() => expect(within(window).queryByRole('button', { name: 'Povuci Verziju 3' })).toBeNull())
    expect(pages().asked.filter((one) => one.path === THE_LIST).length).toBeGreaterThan(read)
    await user.click(within(asks).getByRole('button', { name: 'Odustani' }))
    await waitFor(() => expect(within(window).getByRole('button', { name: 'Pogledaj Verziju 3' })).toHaveFocus())
  })

  it('leaves the focus in the window where the versions cannot be read again after one was withdrawn', async () => {
    let off = false
    const user = open({
      versions: COMING,
      answering: (path, init) => {
        off ||= init?.method === 'DELETE'

        return off && init?.method === undefined && path.includes('/versions') ? answeredWith(502) : null
      },
    })
    const window = await toTheVersions(user)

    await user.click(await within(window).findByRole('button', { name: 'Povuci Verziju 3' }))
    await user.click(await screen.findByRole('button', { name: 'Povuci' }))
    await waitFor(() => expect(within(window).queryByRole('table')).toBeNull())
    await waitFor(() => expect(window.contains(document.activeElement)).toBe(true))
  })

  it('reads the list again after a refused publication, which is where the reason stands', async () => {
    const { asks, press } = await publishing({ answering: (_path, init) => (init?.method === 'POST' ? refused('aLaterVersionIsScheduled', 409) : null) })
    const read = pages().asked.filter((one) => one.path === THE_LIST).length

    await press()
    await within(asks).findByText(/^Za kasniji dan je već zakazana jedna verzija/)
    await waitFor(() => expect(pages().asked.filter((one) => one.path === THE_LIST).length).toBeGreaterThan(read))
  })

  it('reads the list again after a version was made a draft, so its row says so', async () => {
    const user = open({ drafts: {} })
    const window = await toTheVersions(user)
    const read = pages().asked.filter((one) => one.path === THE_LIST).length

    pages().pages = [aPage(RULEBOOK, { draft: { revision: 1, ...IN_THE_LIST } })]
    await user.click(await within(window).findByRole('button', { name: 'Vrati Verziju 1' }))
    await user.click(await screen.findByRole('button', { name: 'Napravi nacrt od Verzije 1' }))
    await screen.findByRole('dialog', { name: `Pregled i razlike: ${TITLE.sr}` })
    await waitFor(() => expect(pages().asked.filter((one) => one.path === THE_LIST).length).toBeGreaterThan(read))
  })
})

describe('the number of the version that is being published', () => {
  it('comes after the withdrawn ones too, as the server counts, and both sentences say the same one', async () => {
    const user = open({
      versions: { [RULEBOOK]: [aVersion(4, { standing: 'withdrawn', validFrom: '2027-03-01', withdrawnAt: '2027-02-01T10:00:00Z' }), VERSION_2, VERSION_1] },
    })

    await user.click(await screen.findByRole('button', { name: TITLE.sr }))
    await user.click(await screen.findByRole('button', { name: 'Pregledaj i objavi' }))
    await user.click(await screen.findByRole('button', { name: 'Dalje: objava' }))

    const asks = await screen.findByRole('dialog', { name: `Objavi Verziju 5: ${TITLE.sr}` })

    expect(asks).toHaveTextContent('Verzija 2 ostaje sačuvana')
    await user.click(within(asks).getByRole('checkbox'))
    await user.click(within(asks).getByRole('button', { name: 'Objavi' }))
    expect(await screen.findByText(`${TITLE.sr}: Verzija 5 je objavljena.`)).toBeVisible()
  })

  it('is asked for again after a publication that did not go through, since another may have come meanwhile', async () => {
    const { asks, press } = await publishing({
      answering: (_path, init) => {
        if (init?.method !== 'POST') {
          return null
        }

        pages().versions[RULEBOOK] = [aVersion(3, { standing: 'withdrawn', validFrom: '2027-03-01', withdrawnAt: '2027-02-10T08:00:00Z' }), VERSION_2, VERSION_1]

        return refused('aLaterVersionIsScheduled', 409)
      },
    })

    expect(asks).toHaveAccessibleName(`Objavi Verziju 3: ${TITLE.sr}`)
    await press()
    await waitFor(() => expect(asks).toHaveAccessibleName(`Objavi Verziju 4: ${TITLE.sr}`))
  })

  it('is left out where it is not known, and is there once it is', async () => {
    let letGo: () => void = () => undefined
    const user = open({
      answering: (path, init) => (path.endsWith('/versions') && init?.method === undefined ? new Promise<Response>((said) => (letGo = () => said(answeredWith(502)))) : null),
    })

    await user.click(await screen.findByRole('button', { name: TITLE.sr }))
    await user.click(await screen.findByRole('button', { name: 'Pregledaj i objavi' }))
    await user.click(await screen.findByRole('button', { name: 'Dalje: objava' }))
    expect(await screen.findByRole('dialog', { name: `Objavi novu verziju: ${TITLE.sr}` })).not.toHaveTextContent(/Objavi Verziju \d/)
    await act(async () => letGo())
    expect(screen.getByRole('dialog', { name: `Objavi novu verziju: ${TITLE.sr}` })).toBeVisible()
  })
})

describe('a button that leaves on its own press', () => {
  it('leaves the focus in the window: „Uporedi sa Verzijom N”, and Escape still closes', async () => {
    const user = open({ drafts: { [RULEBOOK]: { ...CHANGED, basedOn: 1, latest: 2 } } })

    await user.click(await screen.findByRole('button', { name: TITLE.sr }))
    await user.click(await screen.findByRole('button', { name: 'Pregledaj i objavi' }))

    const window = await screen.findByRole('dialog', { name: `Pregled i razlike: ${TITLE.sr}` })

    await user.click(within(window).getByRole('button', { name: 'Uporedi sa Verzijom 2' }))
    await waitFor(() => expect(within(window).queryByRole('button', { name: 'Uporedi sa Verzijom 2' })).toBeNull())
    await waitFor(() => expect(within(window).getByText('U odnosu na Verziju 2.')).toHaveFocus())
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: `Pregled i razlike: ${TITLE.sr}` })).toBeNull())
    expect(screen.getByRole('dialog', { name: `Uređivanje: ${TITLE.sr}` })).toBeVisible()
  })
})
