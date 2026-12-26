import { configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache, timesDropped } from '../../data/client'
import { at, must } from '../../test/at'
import { aDraft, aPage, aVersion, pagesOnTheServer, PRESIDENT, POLICY, RULEBOOK, SECTIONS, TERMS, THE_DAY, VERSION_1, VERSION_2, writesOf, type Pages } from '../../test/pagesOnTheServer'
import { expectFrontPage, moderatorWith, renderAt } from '../../test/render'
import { answeredWith, refused } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'

/**
 * THE SCREEN „STATIČNE STRANE”: its table and its window „Verzije” (owner, 23.12.2026: „Zelim da i staticne strane mogu da se
 * uređuju i online”, and „Prihvatam sve” over the plan `strane-plan-v1.html`).
 *
 * <p><b>THE FOUR ROWS ARE IN FOUR DIFFERENT STATES</b>, and the page a case presses is never the first: one nobody has
 * changed, one with a draft that waits for its English and an announced version, one whose draft is behind, and the word of
 * the president with a draft that waits for nothing. Every number in them is another number.
 */

vi.setConfig({ testTimeout: SLOW })
configure({ asyncUtilTimeout: SLOW / 2 })

it('waits less than a case has, so a miss is an assertion and never the clock', () => {
  expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
})

const draft = (more: object) => ({
  revision: 7,
  savedAt: '2027-02-09T18:30:00Z',
  savedBy: 'Mila Petrović',
  basedOn: 3,
  behind: false,
  changed: 2,
  englishToReview: 0,
  ...more,
})

const FOUR = [
  aPage(POLICY, { title: 'Politika', sections: 7, inForce: { number: 1, publishedAt: VERSION_1.publishedAt, publishedBy: null, validFrom: null } }),
  aPage(RULEBOOK, {
    title: 'Pravilnik lige',
    sections: 19,
    articles: 67,
    inForce: { number: 4, publishedAt: '2027-01-04T10:00:00Z', publishedBy: 'Nikola Minić', validFrom: '2027-01-20' },
    scheduled: { number: 5, publishedAt: '2027-01-30T10:00:00Z', publishedBy: 'Nikola Minić', validFrom: '2027-03-01' },
    draft: draft({ englishToReview: 3 }),
  }),
  aPage(TERMS, { title: 'Uslovi', sections: 11, draft: draft({ behind: true, changed: 5 }) }),
  aPage(PRESIDENT, { title: 'Reč predsednika', sections: 1, draft: draft({ changed: 1 }) }),
]

let server: Pages | null = null

function open(more: Partial<Pages> = {}, locale = 'sr') {
  const kept = pagesOnTheServer({ pages: FOUR, ...more })

  kept.answering = more.answering ?? kept.answering
  server = kept

  const user = setupUser()

  return { user, ...renderAt(`/${locale}/administracija/strane`, 'superadmin', null, undefined, THE_DAY) }
}

afterEach(() => {
  server?.stop()
  server = null
  clearResourceCache()
})

const asked = () => must(server, 'a server').asked
const rowOf = async (title: string) => within(must((await screen.findByRole('button', { name: title })).closest('tr'), `the row of ${title}`))
const cellsOf = async (title: string) =>
  within(must((await screen.findByRole('button', { name: title })).closest('tr'), `the row of ${title}`))
    .getAllByRole('cell')
    /* Without the head of its column, which a card shows and a table does not. */
    .map((one) =>
      [...one.querySelectorAll('.two-lines__first, .two-lines__second')]
        .map((line) => line.textContent)
        .filter((words) => words !== '')
        .join('|'),
    )

describe('the table of the written pages', () => {
  it('says of every page what is in force, what is being written, whose turn the English is and how much there is', async () => {
    open()

    expect((await screen.findAllByRole('columnheader')).map((one) => one.textContent)).toEqual(['Strana', 'Važeći tekst', 'Nacrt', 'Engleski', 'Sadržaj', 'Akcije'])
    expect((await cellsOf('Politika')).slice(0, 5)).toEqual(['Politika|/sr/politika-privatnosti', 'Verzija 1|zatečen tekst', 'Napravi izmenu', 'usklađen', '7 sekcija'])
    expect((await cellsOf('Pravilnik lige')).slice(0, 5)).toEqual([
      'Pravilnik lige|/sr/pravilnik',
      'Verzija 4|Verzija 5 od 1. 3. 2027.',
      'Nastavi nacrt|2 izmene',
      '3 za pregled|u nacrtu',
      '19 sekcija|67 članova',
    ])
    expect((await cellsOf('Uslovi')).slice(0, 5)).toEqual(['Uslovi|/sr/uslovi-koriscenja', 'Verzija 2|važi od 5. 1. 2027.', 'Nastavi nacrt|polazi od druge verzije', 'usklađen', '11 sekcija'])
    expect((await cellsOf('Reč predsednika')).slice(0, 5)).toEqual(['Reč predsednika|na naslovnoj, bez svoje adrese', 'Verzija 2|važi od 5. 1. 2027.', 'Nastavi nacrt|1 izmena', 'usklađen', '1 sekcija'])
    /* Pages are neither added nor deleted. */
    expect(screen.queryByRole('button', { name: /Nova|Obriši/ })).toBeNull()
  })

  it('stands in the order of the plan, whatever order the server answers in, and one it does not know stands last', async () => {
    open({ pages: [aPage('nova', { title: 'Nova' }), ...[...FOUR].reverse()] })
    await screen.findByRole('button', { name: 'Nova' })

    expect(screen.getAllByRole('row').slice(1).map((one) => at(within(one).getAllByRole('button'), 0).textContent)).toEqual([
      'Pravilnik lige',
      'Uslovi',
      'Politika',
      'Reč predsednika',
      'Nova',
    ])
  })

  it('asks for attention where English waits or the draft is behind, and nowhere else', async () => {
    open()

    for (const [title, asks] of [
      ['Politika', false],
      ['Pravilnik lige', true],
      ['Uslovi', true],
      ['Reč predsednika', false],
    ] as const) {
      expect(must((await screen.findByRole('button', { name: title })).closest('tr'), title).classList.contains('two-lines__row--attention'), title).toBe(asks)
    }
  })

  it('leads out of the administration to the page itself, in a new tab, and for the word of the president to the front page', async () => {
    open()

    const link = (await rowOf('Uslovi')).getByRole('link', { name: 'Otvori stranu Uslovi, u novoj kartici' })

    expect(link).toHaveAttribute('href', '/sr/uslovi-koriscenja')
    expect(link).toHaveAttribute('target', '_blank')
    expect((await rowOf('Reč predsednika')).getByRole('link')).toHaveAttribute('href', '/sr')
  })

  it('draws the empty table while it is read, then says that it could not be, and asks again', async () => {
    let read = 0
    let let_go: (answer: Response) => void = () => undefined

    const { user } = open({
      answering: (path) => {
        if (path !== '/api/pages/standing') {
          return null
        }

        read += 1

        return read === 1 ? new Promise<Response>((done) => (let_go = done)) : null
      },
    })

    const table = await screen.findByRole('table', { name: 'Statične strane' })

    expect(must(table.closest('[aria-busy]'), 'the table that waits')).toHaveAttribute('aria-busy', 'true')
    expect(within(table).getAllByRole('row')).toHaveLength(5)

    let_go(new Response(null, { status: 500 }))

    expect(await screen.findByText('Podaci se ne mogu učitati.')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Pokušaj ponovo' }))

    expect(await screen.findByRole('button', { name: 'Pravilnik lige' })).toBeVisible()
  })

  it('names the pages in Serbian in the English administration, and says so to a screen reader', async () => {
    open({}, 'en')

    expect(await screen.findByRole('button', { name: 'Pravilnik lige' })).toHaveAttribute('lang', 'sr')
    expect((await cellsOf('Pravilnik lige'))[3]).toBe('3 to review|in the draft')
  })

  it.each([
    ['a member', 'competitor', undefined],
    ['a moderator with every other right', 'moderator', moderatorWith(['verification', 'events', 'results', 'members', 'teams', 'leagues', 'comments'])],
  ] as const)('is not there for %s', async (_who, role, moderator) => {
    server = pagesOnTheServer({ pages: FOUR })
    renderAt('/sr/administracija/strane', role, null, moderator, THE_DAY)

    await expectFrontPage()
    expect(asked().filter((one) => one.path.includes('standing'))).toEqual([])
  })
})

describe('the versions of a page', () => {
  /** Five versions in five states, the last first: announced, withdrawn, in force, past and the text from before. */
  const FIVE = [
    aVersion(5, { standing: 'scheduled', validFrom: '2027-03-01', publishedAt: '2027-01-30T10:00:00Z', publishedBy: 'Mila Petrović' }),
    aVersion(4, { standing: 'withdrawn', validFrom: '2027-02-20', withdrawnAt: '2027-01-28T09:15:00Z', note: 'Pogrešan dan.' }),
    aVersion(3, { standing: 'inForce', validFrom: '2027-01-20', publishedAt: '2027-01-18T10:00:00Z' }),
    { ...VERSION_2, standing: 'past' as const },
    VERSION_1,
  ]

  async function versions(more: Partial<Pages> = {}) {
    const drawn = open({ versions: { [RULEBOOK]: FIVE }, ...more })
    const from = (await rowOf('Pravilnik lige')).getByRole('button', { name: 'Verzije: Pravilnik lige' })

    await drawn.user.click(from)

    const window = await screen.findByRole('dialog', { name: 'Verzije: Pravilnik lige' })

    await within(window).findByRole('table')

    return { ...drawn, window, from }
  }

  const lineOf = (window: HTMLElement, number: number) =>
    within(must(within(window).getByRole('rowheader', { name: `Verzija ${String(number)}` }).closest('tr'), `the row of version ${String(number)}`))
  const actions = (window: HTMLElement, number: number) => lineOf(window, number).getAllByRole('button').map((one) => one.textContent)

  it('says of each when it was published and by whom, when it applies, its note, and what may be done with it', async () => {
    const { window } = await versions()
    const said = (number: number) =>
      lineOf(window, number)
        .getAllByRole('cell')
        .slice(0, 3)
        .map((one) => one.textContent)

    expect(said(5)).toEqual(['Objavljena30.01.2027. 11:00 Mila Petrović', 'Važiod 1. 3. 2027.', 'Beleška'])
    expect(said(4)).toEqual(['Objavljena04.01.2027. 11:00 Nikola Minić', 'Važipovučena 28.01.2027. 10:15', 'BeleškaPogrešan dan.'])
    expect(said(3)).toEqual(['Objavljena18.01.2027. 11:00 Nikola Minić', 'Važidanas, od 20. 1. 2027.', 'Beleška'])
    expect(said(2)).toEqual(['Objavljena04.01.2027. 11:00 Nikola Minić', 'Važiranije, od 5. 1. 2027.', 'BeleškaOdluka Skupštine 3/2027.'])
    expect(said(1)).toEqual(['Objavljenatekst zatečen pri uvođenju verzija', 'Važiranije', 'Beleška'])

    expect(actions(window, 5)).toEqual(['Pogledaj', 'Razlike', 'Povuci'])
    expect(actions(window, 4)).toEqual(['Pogledaj', 'Razlike', 'Vrati'])
    expect(actions(window, 3)).toEqual(['Pogledaj', 'Razlike'])
    expect(actions(window, 2)).toEqual(['Pogledaj', 'Razlike', 'Vrati'])
    /* The first has nothing before it to be laid over. */
    expect(actions(window, 1)).toEqual(['Pogledaj', 'Vrati'])
  })

  it('says of the text from before there were versions that it applies today, where nothing was published since', async () => {
    const { window } = await versions({ versions: { [RULEBOOK]: [{ ...VERSION_1, standing: 'inForce' }] } })

    expect(lineOf(window, 1).getAllByRole('cell')[1]).toHaveTextContent('Važidanas')
  })

  it('shows an earlier version whole, in either language, without the prices of today, and comes back to the list', async () => {
    const texts = {
      2: SECTIONS.map((one) => (one.key === 'nagrade' ? { ...one, sr: { heading: '4. Nagrade', body: 'Reči Verzije 2.' }, en: { heading: '4. Awards', body: 'Words of Version 2.' } } : one)),
    }
    const { user, window } = await versions({ texts })
    const press = lineOf(window, 2).getByRole('button', { name: 'Pogledaj Verziju 2' })

    await user.click(press)

    const over = await screen.findByRole('dialog', { name: 'Verzija 2: Pravilnik lige' })

    expect(await within(over).findByText('Reči Verzije 2.')).toBeVisible()
    expect(within(over).getByText('Važi: ranije, od 5. 1. 2027.')).toBeVisible()
    expect(within(over).getByText(/^Prikaz koji je stajao/)).toBeVisible()
    expect(within(over).getByRole('link', { name: 'Pogledaj današnju stranu' })).toHaveAttribute('href', '/sr/pravilnik')
    expect(within(over).queryByRole('table')).toBeNull()

    await user.click(within(over).getByRole('button', { name: 'Engleski' }))

    expect(within(over).getByText('Words of Version 2.')).toBeVisible()
    expect(within(over).queryByText('Reči Verzije 2.')).toBeNull()

    await user.click(within(over).getByRole('button', { name: 'Nazad' }))

    expect(screen.queryByRole('dialog', { name: 'Verzija 2: Pravilnik lige' })).toBeNull()
    expect(press).toHaveFocus()
  })

  it('draws the prices in the version still to come and in the one in force', async () => {
    const { user, window } = await versions()

    for (const number of [5, 3]) {
      await user.click(lineOf(window, number).getByRole('button', { name: `Pogledaj Verziju ${String(number)}` }))

      const over = await screen.findByRole('dialog', { name: `Verzija ${String(number)}: Pravilnik lige` })

      expect(await within(over).findByRole('table')).toBeVisible()
      expect(within(over).queryByText(/^Prikaz koji je stajao/)).toBeNull()
      await user.click(within(over).getByRole('button', { name: 'Nazad' }))
    }
  })

  it('draws none of today in one that was withdrawn, which never applied', async () => {
    const { user, window } = await versions()

    await user.click(lineOf(window, 4).getByRole('button', { name: 'Pogledaj Verziju 4' }))

    const over = await screen.findByRole('dialog', { name: 'Verzija 4: Pravilnik lige' })

    expect(await within(over).findByText(/^Prikaz koji je stajao/)).toBeVisible()
    expect(within(over).queryByRole('table')).toBeNull()
  })

  it('opens an old version in the language of the administration', async () => {
    const { user } = open({ versions: { [RULEBOOK]: FIVE } }, 'en')

    await user.click((await rowOf('Pravilnik lige')).getByRole('button', { name: /^Versions:/ }))
    await user.click(await screen.findByRole('button', { name: 'View Version 2' }))

    expect(await within(await screen.findByRole('dialog', { name: /^Version 2/ })).findByText('Awards are given in January.')).toBeVisible()
  })

  it('lays a version over the one before it that was not withdrawn', async () => {
    const texts = {
      3: SECTIONS.map((one) => (one.key === 'uzrast' ? { ...one, sr: { heading: '2. Kategorije', body: 'Član bira dve kategorije.' } } : one)),
      4: SECTIONS.map((one) => (one.key === 'uzrast' ? { ...one, sr: { heading: '2. Kategorije', body: 'Povučene reči.' } } : one)),
      5: SECTIONS.map((one) => (one.key === 'uzrast' ? { ...one, sr: { heading: '2. Kategorije', body: 'Član bira tri kategorije.' } } : one)),
    }
    const { user, window } = await versions({ texts })

    await user.click(lineOf(window, 5).getByRole('button', { name: 'Razlike između Verzije 5 i Verzije 3' }))

    const over = await screen.findByRole('dialog', { name: 'Šta je promenila Verzija 5: Pravilnik lige' })

    expect(within(over).getByText('U odnosu na Verziju 3.')).toBeVisible()

    const list = await within(over).findByRole('list')

    expect(within(list).getAllByRole('listitem')).toHaveLength(1)
    expect([...list.querySelectorAll('del')].map((one) => one.textContent)).toEqual(['obrisano: dve'])
    expect([...list.querySelectorAll('ins')].map((one) => one.textContent)).toEqual(['dodato: tri'])

    /* Only the Serbian was changed, and the English says that much. */
    await user.click(within(over).getByRole('button', { name: 'Engleski' }))
    expect(within(list).getByText('Reči su izmenjene samo na drugom jeziku.')).toBeVisible()
  })

  it('says inside its window what could not be read: the list, one version, and either of the two compared', async () => {
    let failing = '/versions'
    const { user } = open({
      versions: { [RULEBOOK]: FIVE },
      answering: (path) => (path.endsWith(failing) ? new Response(null, { status: 500 }) : null),
    })
    const again = async (window: HTMLElement, instead: string) => {
      expect(await within(window).findByText('Podaci se ne mogu učitati.')).toBeVisible()
      failing = instead
      await user.click(within(window).getByRole('button', { name: /^Pokušaj ponovo/ }))
    }

    await user.click((await rowOf('Pravilnik lige')).getByRole('button', { name: 'Verzije: Pravilnik lige' }))

    const window = await screen.findByRole('dialog', { name: 'Verzije: Pravilnik lige' })

    await again(window, '/versions/2')
    await user.click(await within(window).findByRole('button', { name: 'Pogledaj Verziju 2' }))

    const one = await screen.findByRole('dialog', { name: 'Verzija 2: Pravilnik lige' })

    await again(one, '/versions/3')
    expect(await within(one).findByText('Nagrade se dodeljuju u januaru.')).toBeVisible()
    await user.click(within(one).getByRole('button', { name: 'Nazad' }))

    for (const [name, title] of [
      ['Razlike između Verzije 3 i Verzije 2', 'Šta je promenila Verzija 3: Pravilnik lige'],
      ['Razlike između Verzije 5 i Verzije 3', 'Šta je promenila Verzija 5: Pravilnik lige'],
    ] as const) {
      failing = '/versions/3?as=boxes'
      await user.click(within(window).getByRole('button', { name }))

      const two = await screen.findByRole('dialog', { name: title })

      expect(await within(two).findByText('Podaci se ne mogu učitati.'), name).toBeVisible()
      await user.click(within(two).getByRole('button', { name: 'Nazad' }))
    }
  })

  it('withdraws the one still to come, says so, and reads the list and the pages again', async () => {
    const { user, window } = await versions()

    await user.click(lineOf(window, 5).getByRole('button', { name: 'Povuci Verziju 5' }))

    const asks = await screen.findByRole('dialog', { name: 'Povuci Verziju 5?' })

    expect(asks).toHaveTextContent('Verzija 5 je zakazana za 1. 3. 2027. i neće stupiti na snagu.')
    expect(writesOf(asked(), 'DELETE')).toEqual([])

    const read = asked().filter((one) => one.path === '/api/pages/standing').length
    const visitors = [timesDropped('pages'), timesDropped('page-days')]

    await user.click(within(asks).getByRole('button', { name: 'Povuci' }))

    expect(await screen.findByText('Pravilnik lige: Verzija 5 je povučena.')).toBeVisible()
    expect(writesOf(asked(), 'DELETE').map((one) => one.path)).toEqual(['/api/pages/pravilnik/versions/5'])
    await waitFor(() => expect(actions(window, 5)).toEqual(['Pogledaj', 'Razlike', 'Vrati']))
    /* The button that was pressed is gone, and the focus stands on the row it was in. */
    await waitFor(() => expect(lineOf(window, 5).getByRole('button', { name: 'Pogledaj Verziju 5' })).toHaveFocus())
    expect(asked().filter((one) => one.path === '/api/pages/standing').length).toBeGreaterThan(read)
    /* What a visitor reads is out of date too: the announcement of it stood over the page. */
    expect(timesDropped('pages')).toBeGreaterThan(at(visitors, 0))
    expect(timesDropped('page-days')).toBeGreaterThan(at(visitors, 1))
  })

  it.each([
    [() => refused('theVersionIsInForce', 409), 'Ova verzija je već stupila na snagu, pa ne može da se povuče.'],
    [() => refused('aLaterVersionIsScheduled', 409), 'Posle ove verzije je objavljena još jedna. Prvo povuci nju.'],
    [() => answeredWith(404), 'Portal ovo više ne nalazi: ili je već urađeno sa drugog mesta, ili više nemaš pravo na pisane strane. Osveži stranu.'],
    [() => answeredWith(401), 'U međuvremenu si odjavljen, pa ništa nije sačuvano. Prijavi se ponovo, pa pokušaj još jednom.'],
  ])('stays, and says why a version was not withdrawn (%#)', async (answer, words) => {
    const { user, window } = await versions({ answering: (_path, init) => (init?.method === 'DELETE' ? answer() : null) })

    await user.click(lineOf(window, 5).getByRole('button', { name: 'Povuci Verziju 5' }))

    const asks = await screen.findByRole('dialog', { name: 'Povuci Verziju 5?' })

    await user.click(within(asks).getByRole('button', { name: 'Povuci' }))

    expect(await within(asks).findByText(words)).toBeVisible()
    expect(screen.queryByText(/je povučena\.$/)).toBeNull()

    await user.click(within(asks).getByRole('button', { name: 'Odustani' }))
    expect(actions(window, 5)).toContain('Povuci')
  })

  it('makes a draft of an earlier one over the draft there is, and opens it at what is different', async () => {
    const { user, window } = await versions({
      drafts: { [RULEBOOK]: aDraft({ changes: [{ section: 'uzrast', heading: '2. Kategorije', what: 'changed', languages: ['sr'] }] }) },
    })

    await user.click(lineOf(window, 2).getByRole('button', { name: 'Vrati Verziju 2' }))

    const asks = await screen.findByRole('dialog', { name: 'Vrati Verziju 2?' })

    expect(asks).toHaveTextContent('Za ovu stranu već postoji nacrt (09.02.2027. 19:30). Vraćanje ga zamenjuje.')

    await user.click(within(asks).getByRole('button', { name: 'Napravi nacrt od Verzije 2' }))

    expect(await screen.findByRole('dialog', { name: 'Pregled i razlike: Pravilnik lige' })).toBeVisible()
    expect(writesOf(asked(), 'POST')).toEqual([{ path: '/api/pages/pravilnik/draft/restored?as=boxes', sent: { revision: 7, number: 2 } }])
    expect(screen.queryByRole('dialog', { name: 'Verzije: Pravilnik lige' })).toBeNull()
  })

  it('makes one where there is no draft yet, and says nothing about replacing one', async () => {
    const { user } = open({ versions: { [POLICY]: [{ ...VERSION_1, standing: 'past' }] } })

    await user.click(await screen.findByRole('button', { name: 'Verzija 1, sve verzije: Politika' }))
    await user.click(await screen.findByRole('button', { name: 'Vrati Verziju 1' }))

    const asks = await screen.findByRole('dialog', { name: 'Vrati Verziju 1?' })

    expect(asks).not.toHaveTextContent('već postoji nacrt')
    await user.click(within(asks).getByRole('button', { name: 'Napravi nacrt od Verzije 1' }))

    await waitFor(() => expect(writesOf(asked(), 'POST').map((one) => one.sent)).toEqual([{ revision: 0, number: 1 }]))
  })

  it('stays, and says why no draft was made of it', async () => {
    const { user, window } = await versions({ answering: (path) => (path.endsWith('/restored') ? refused('theDraftHasMovedOn', 409) : null) })

    await user.click(lineOf(window, 2).getByRole('button', { name: 'Vrati Verziju 2' }))

    const asks = await screen.findByRole('dialog', { name: 'Vrati Verziju 2?' })

    await user.click(within(asks).getByRole('button', { name: 'Napravi nacrt od Verzije 2' }))

    expect(await within(asks).findByText(/^Nacrt je u međuvremenu promenjen sa drugog mesta/)).toBeVisible()
  })

  it('gives the focus back to what opened it', async () => {
    const { user, window, from } = await versions()

    await user.click(within(window).getByRole('button', { name: 'Zatvori' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(from).toHaveFocus()
  })
})
