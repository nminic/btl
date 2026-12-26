import { act, cleanup, configure, fireEvent, getConfig, screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache } from '../../data/client'
import { at, inputElement, must, selectElement } from '../../test/at'
import {
  aDraft,
  aPage,
  noDraft,
  pagesOnTheServer,
  POLICY,
  RULEBOOK,
  saidBy,
  SECTIONS,
  THE_DAY,
  TITLE,
  withOne,
  writesOf,
  type Pages,
} from '../../test/pagesOnTheServer'
import { renderAt } from '../../test/render'
import { answeredWith, did, refused } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { SAVES_AFTER, TRIES_AGAIN_AFTER } from './pageDraftRun'
import type { Draft, Box } from './pageAnswers'
import { SECTION_AT_MOST } from './pageWrites'

/**
 * WRITING A PAGE IN THE WINDOW „UREĐIVANJE” (owner, 23.12.2026; the plan `strane-plan-v1.html` accepted whole).
 *
 * <p><b>WHAT IS HELD ABOVE ALL IS THAT NOTHING TYPED IS LOST WITHOUT A WORD</b>: a save that did not get through, one the
 * server refuses, one another person was faster than, one asked for while the last is still out, a session that ended, a
 * window closed over all of it. Each case types, and then looks for its own words in the window AND in what was sent.
 *
 * <p><b>WHAT COULD GIVE THE SAME ANSWER IS KEPT APART</b> (`test/pagesOnTheServer.ts`): five sections that differ in every
 * heading and every text and in both languages; the section a case works on is never the first; what the server says of a
 * saved draft (who, when, which revision) differs from what the draft said before it.
 */

vi.setConfig({ testTimeout: SLOW })
configure({ asyncUtilTimeout: SLOW / 2 })

it('waits less than a case has, so a miss is an assertion and never the clock', () => {
  expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
})

let server: Pages | null = null
const pages = () => must(server, 'a server')

afterEach(() => {
  cleanup()
  server?.stop()
  server = null
  clearResourceCache()
  vi.restoreAllMocks()
})

const TITLE_OF_IT = `Uređivanje: ${TITLE.sr}`

/** The page opened for writing by pressing its name, the way a writer opens it. */
async function write(more: Partial<Pages> = {}, slug = RULEBOOK) {
  const kept = pagesOnTheServer({ pages: [aPage(POLICY, { title: 'Druga strana' }), aPage(slug)].slice(slug === POLICY ? 1 : 0), ...more })

  kept.answering = more.answering ?? kept.answering
  kept.saysOf = more.saysOf ?? kept.saysOf
  server = kept

  const user = setupUser()
  const drawn = renderAt('/sr/administracija/strane', 'superadmin', null, undefined, THE_DAY)

  await user.click(await screen.findByRole('button', { name: TITLE.sr }))

  const window = await screen.findByRole('dialog', { name: TITLE_OF_IT })

  await within(window).findByRole('textbox', { name: 'Naslov strane' })

  return { user, window, ...drawn }
}

const list = () => screen.getByRole('region', { name: 'Sekcije' })
const names = () => within(list()).getAllByRole('listitem').map((one) => must(one.querySelector('.page-editor__name'), 'a section').textContent)
const open = (heading: string) => within(list()).getByRole('button', { name: new RegExp(`^${heading.replace('.', '\\.')}`) })
const heading = () => inputElement(screen.getByRole('textbox', { name: /Naslov sekcije$/ }))
const title = () => inputElement(screen.getByRole('textbox', { name: 'Naslov strane' }))
const text = () => screen.findByRole('textbox', { name: 'Uvodni tekst sekcije' })
const saves = () => writesOf(pages().asked, 'PUT')
const lastSave = () => must(saves().at(-1), 'a save').sent
const sectionsSent = (): unknown[] => {
  const { boxes } = lastSave()

  return Array.isArray(boxes) ? boxes : []
}
const sectionSent = (key: string): Record<string, unknown> => {
  const one = sectionsSent().find((each) => Reflect.get(Object(each), 'key') === key)

  return Object.fromEntries(Object.entries(Object(one)))
}
/** The fourth section as the version has it, and nothing said of its English: that is the server's to know. */
const AS_PUBLISHED = (({ englishReviewed: _known, number: _its, ...words }: Box) => ({ ...words, englishRead: 'no' }))(at(SECTIONS, 3))
const saved = () => screen.findByText(/^Nacrt je sačuvan 10\.02\.2027\. 09:05 \(Nikola Minić\)\./)

/** Words put after the last letter of the text of the open section, as a writer types them. */
async function typeText(user: ReturnType<typeof setupUser>, words: string): Promise<void> {
  const box = await text()
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode()
  let last = node

  while (node !== null) {
    last = node
    node = walker.nextNode()
  }

  const range = document.createRange()

  range.setStart(must(last, 'a letter in the text'), must(last?.textContent, 'its words').length)

  act(() => {
    box.focus()
    document.getSelection()?.removeAllRanges()
    document.getSelection()?.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
  })
  await user.keyboard(words)
}

/** An answer a case lets go when it wants to. */
function held() {
  let letGo: (answer: Response) => void = () => undefined
  const answer = new Promise<Response>((done) => (letGo = done))

  return { answer, letGo: (said: Response) => act(async () => letGo(said)) }
}

describe('writing a page', () => {
  it('opens with its title, its sections and the first of them, and says that there is no draft until a change makes one', async () => {
    const { window } = await write()

    expect(title()).toHaveValue(TITLE.sr)
    expect(names()).toEqual(SECTIONS.map((one, place) => `${String(place + 1)}. ${one.sr.heading}`))
    expect(open('1. Opšte odredbe')).toHaveAttribute('aria-current', 'true')
    expect(heading()).toHaveValue('Opšte odredbe')
    expect(await text()).toHaveTextContent('Pravilnik uređuje takmičenje.')
    expect(within(window).getByText(/^Nacrt još ne postoji/)).toHaveTextContent('Nacrt još ne postoji. Nastaje sa prvom izmenom. Polazi od Verzije 2. Vidi ga samo administracija.')
    expect(within(window).queryByRole('button', { name: 'Odbaci nacrt' })).toBeNull()

    /* Looking is not writing: nothing is sent for it. */
    await new Promise((later) => setTimeout(later, SAVES_AFTER + 300))
    expect(saves()).toEqual([])
  })

  it('saves by itself what was typed in the text, over the revision and the version it was read at', async () => {
    const { user } = await write()

    await user.click(open('4. Nagrade'))
    await typeText(user, ' I medalje.')

    await saved()
    expect(saves()).toHaveLength(1)
    expect(at(saves(), 0).path).toBe('/api/pages/pravilnik/draft?as=boxes')
    expect(lastSave()).toMatchObject({ revision: 0, basedOn: 2, title: TITLE })
    expect(sectionSent('nagrade')).toMatchObject({ sr: { heading: 'Nagrade', body: 'Nagrade se dodeljuju u januaru. I medalje.' }, en: { body: 'Awards are given in January.' }, englishOrigin: 'person' })
    expect(lastSave().boxes).toHaveLength(5)

    /* The next one goes over the revision the server answered with. */
    await user.type(title(), ' 2027')
    await waitFor(() => expect(saves()).toHaveLength(2))
    expect(lastSave()).toMatchObject({ revision: 1, title: { sr: 'Pravilnik lige 2027', en: TITLE.en } })
    expect(await screen.findByRole('button', { name: 'Odbaci nacrt' })).toBeVisible()
  })

  it('writes the English beside the Serbian and never over it', async () => {
    const { user } = await write()

    await user.click(open('2. Kategorije'))
    await user.click(screen.getByRole('button', { name: 'Engleski' }))

    expect(title()).toHaveValue(TITLE.en)
    expect(title()).toHaveAttribute('lang', 'en')
    expect(heading()).toHaveValue('Categories')

    await user.type(heading(), ' of members')
    await user.type(title(), '!')

    await waitFor(() => expect(saves().length).toBeGreaterThan(0))
    await saved()
    expect(sectionSent('uzrast')).toMatchObject({ sr: { heading: 'Kategorije' }, en: { heading: 'Categories of members' }, englishOrigin: 'person' })
    expect(lastSave().title).toEqual({ sr: TITLE.sr, en: 'The rulebook!' })
  })

  it('says the draft was begun from a version still to come, so that its changes are not lost', async () => {
    const scheduled = { number: 3, publishedAt: '2027-02-01T10:00:00Z', publishedBy: 'Nikola Minić', validFrom: '2027-03-01' }
    const { window } = await write({ pages: [aPage(RULEBOOK, { scheduled })], drafts: { [RULEBOOK]: aDraft({ basedOn: 3, latest: 3 }) } })

    expect(within(window).getByText(/^Nacrt je sačuvan/)).toHaveTextContent(
      'Nacrt je sačuvan 09.02.2027. 19:30 (Mila Petrović). Polazi od Verzije 3 (stupa na snagu 1. 3. 2027.), da se njene izmene ne izgube. Vidi ga samo administracija.',
    )
  })

  it('names no version to come where the draft was begun from the one in force', async () => {
    const scheduled = { number: 3, publishedAt: '2027-02-01T10:00:00Z', publishedBy: 'Nikola Minić', validFrom: '2027-03-01' }
    const { user, window } = await write({ pages: [aPage(RULEBOOK, { scheduled })], drafts: { [RULEBOOK]: aDraft({ basedOn: 2, latest: 3 }) } })

    expect(within(window).getByText(/^Nacrt je sačuvan/)).toHaveTextContent('Polazi od Verzije 2. Vidi ga')

    /* And it stays begun from that one while it is written: only the writer says that he has compared it with the latest. */
    await user.type(title(), '!')
    await saved()
    expect(lastSave()).toMatchObject({ basedOn: 2 })
  })

  it('marks what the server says was changed, what is new and what waits to be read in English', async () => {
    await write({
      drafts: {
        [RULEBOOK]: aDraft({
          boxes: withOne('uzrast', (was) => ({ ...was, englishReviewed: false })),
          changes: [
            { section: 'uzrast', heading: 'Kategorije', what: 'changed', languages: ['sr'] },
            { section: 'kraj', heading: 'Završne odredbe', what: 'new', languages: ['sr', 'en'] },
            { section: 'cene', heading: 'Članarina', what: 'moved', languages: [] },
          ],
        }),
      },
    })

    expect(names()).toEqual(['1. Opšte odredbe', '2. Kategorije · izmenjeno · engleski za pregled', '3. Članarina', '4. Nagrade', '5. Završne odredbe · nova'])
    expect(screen.getByRole('button', { name: 'Sledeće za pregled (1)' })).toBeVisible()
  })

  it('says that the draft cannot be read, asks again, and can be closed', async () => {
    let failing = true

    server = pagesOnTheServer()
    server.answering = (path) => (path.endsWith('/draft?as=boxes') && failing ? answeredWith(500) : null)

    const user = setupUser()

    renderAt('/sr/administracija/strane', 'superadmin', null, undefined, THE_DAY)

    const from = await screen.findByRole('button', { name: `Napravi izmenu: ${TITLE.sr}` })

    await user.click(from)

    const window = await screen.findByRole('dialog', { name: TITLE_OF_IT })

    expect(await within(window).findByText('Podaci se ne mogu učitati.')).toBeVisible()
    await user.click(within(window).getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => expect(from).toHaveFocus())

    await user.click(from)
    failing = false
    await user.click(await screen.findByRole('button', { name: /^Pokušaj ponovo/ }))
    expect(await screen.findByRole('textbox', { name: 'Naslov strane' })).toHaveValue(TITLE.sr)
  })
})

describe('the sections of a page', () => {
  it('are moved by the arrows, which keep the focus and stop at both ends, and the new place is said', async () => {
    const { user } = await write()
    /* The name of the arrow carries the number the section has now, so it is another name after every step. */
    const arrow = (way: 'gore' | 'dole', number: number) => screen.getByRole('button', { name: `Pomeri ${way}: ${String(number)}. Kategorije` })

    await user.click(open('2. Kategorije'))
    await user.click(arrow('gore', 2))

    expect(names().slice(0, 2)).toEqual(['1. Kategorije', '2. Opšte odredbe'])
    expect(screen.getByText('Premeštena je sekcija 1. Kategorije.', { selector: 'strong' })).toBeInTheDocument()
    expect(arrow('gore', 1)).toHaveFocus()
    expect(arrow('gore', 1)).toHaveAttribute('aria-disabled', 'true')

    /* A press at the end moves nothing. */
    await user.click(arrow('gore', 1))
    expect(names()[0]).toBe('1. Kategorije')

    for (let step = 1; step < 5; step += 1) {
      await user.click(arrow('dole', step))
      expect(arrow('dole', step + 1)).toHaveFocus()
    }

    await user.click(arrow('dole', 5))
    expect(names()).toEqual(['1. Opšte odredbe', '2. Članarina', '3. Nagrade', '4. Završne odredbe', '5. Kategorije'])
    expect(arrow('dole', 5)).toHaveAttribute('aria-disabled', 'true')

    await saved()
    expect(sectionsSent().map((one) => Reflect.get(Object(one), 'key'))).toEqual(['uvod', 'cene', 'nagrade', 'kraj', 'uzrast'])
  })

  it('are added at the end, empty in both languages and under a key of their own, with the focus in the heading', async () => {
    const { user } = await write()

    await user.click(screen.getByRole('button', { name: 'Dodaj sekciju' }))

    expect(names().at(-1)).toBe('6. (bez naslova) · nova · engleski za pregled')
    expect(heading()).toHaveFocus()
    expect(heading()).toHaveValue('')

    await user.keyboard('Nova')
    await saved()

    const boxes = sectionsSent()
    const key = String(Reflect.get(Object(boxes.at(-1)), 'key'))

    expect(boxes).toHaveLength(6)
    expect(SECTIONS.map((one) => one.key)).not.toContain(key)
    expect(sectionSent(key)).toEqual({ key, level: 'section', gallery: null, sr: { heading: 'Nova', body: '' }, en: { heading: '', body: '' }, englishRead: 'no', englishOrigin: 'person' })
    /* There is a Serbian now and no English beside it, and the server's word that a person wrote it does not hide that. */
    await waitFor(() => expect(names().at(-1)).toContain('engleski za pregled'))
  })

  it('are deleted only after a yes, and the focus goes to the one that takes the place', async () => {
    const { user } = await write()

    await user.click(open('2. Kategorije'))
    await user.click(screen.getByRole('button', { name: 'Obriši sekciju' }))

    const asks = await screen.findByRole('dialog', { name: /^Obriši: / })

    expect(asks).toHaveAccessibleName('Obriši: 2. Kategorije?')
    expect(asks).toHaveTextContent('Važeći tekst se ne menja dok ne objaviš.')
    expect(asks).not.toHaveTextContent('deo koji portal prikazuje sam')
    expect(asks).not.toHaveTextContent('Posle brisanja')
    await user.click(within(asks).getByRole('button', { name: 'Odustani' }))
    expect(names()).toHaveLength(5)

    await user.click(screen.getByRole('button', { name: 'Obriši sekciju' }))
    await user.click(within(await screen.findByRole('dialog', { name: /^Obriši: / })).getByRole('button', { name: 'Obriši sekciju' }))

    expect(names()).toEqual(['1. Opšte odredbe', '2. Članarina', '3. Nagrade', '4. Završne odredbe'])
    expect(heading()).toHaveValue('Članarina')
    await waitFor(() => expect(heading()).toHaveFocus())
  })

  it('say what goes with the one that holds the prices, and the last of them leaves the button that adds one', async () => {
    const { user } = await write({ drafts: { [RULEBOOK]: noDraft({ boxes: SECTIONS.slice(2, 4) }) } })

    await user.click(screen.getByRole('button', { name: 'Obriši sekciju' }))

    const asks = await screen.findByRole('dialog', { name: /^Obriši: / })

    expect(asks).toHaveTextContent('Ovde stoji deo koji portal prikazuje sam. Bez njega nacrt ne može da se objavi.')
    await user.click(within(asks).getByRole('button', { name: 'Obriši sekciju' }))
    expect(heading()).toHaveValue('Nagrade')

    await user.click(screen.getByRole('button', { name: 'Obriši sekciju' }))
    await user.click(within(await screen.findByRole('dialog', { name: /^Obriši: / })).getByRole('button', { name: 'Obriši sekciju' }))

    expect(within(list()).queryAllByRole('listitem')).toHaveLength(0)
    expect(screen.queryByRole('textbox', { name: /Naslov sekcije$/ })).toBeNull()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Dodaj sekciju' })).toHaveFocus())
  })

  it('need not be there at all: a draft saved without any opens, and one can be added', async () => {
    const { user } = await write({ drafts: { [RULEBOOK]: aDraft({ boxes: [] }) } })

    expect(screen.queryByRole('textbox', { name: /Naslov sekcije$/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Dodaj sekciju' }))
    expect(heading()).toHaveFocus()
  })

  it('go to the one before where the last of the list is deleted', async () => {
    const { user } = await write()

    await user.click(open('5. Završne odredbe'))
    await user.click(screen.getByRole('button', { name: 'Obriši sekciju' }))
    await user.click(within(await screen.findByRole('dialog', { name: /^Obriši: / })).getByRole('button', { name: 'Obriši sekciju' }))

    expect(heading()).toHaveValue('Nagrade')
    await waitFor(() => expect(heading()).toHaveFocus())
  })

  it('are taken back to the version they were changed from, in both languages, after a yes', async () => {
    const changed = withOne('nagrade', () => ({ ...at(SECTIONS, 3), sr: { heading: 'Nagrade i medalje', body: 'Sasvim drugo.' }, en: { heading: 'Medals', body: 'Something else.' }, englishReviewed: false }))
    /* The version it stands on ends that very section with its day, which no draft carries. */
    const texts = {
      2: withOne('nagrade', (was) => ({
        ...was,
        sr: { ...was.sr, body: `${was.sr.body}\n\nPoslednja izmena: 5.11.2026.` },
        en: { ...was.en, body: `${was.en.body}\n\nLast amended: 5.11.2026.` },
      })),
    }
    const { user } = await write({
      texts,
      drafts: { [RULEBOOK]: aDraft({ boxes: changed, changes: [{ section: 'nagrade', heading: 'Nagrade', what: 'changed', languages: ['sr', 'en'] }] }) },
    })

    expect(screen.queryByRole('button', { name: /^Vrati sekciju/ })).toBeNull()
    await user.click(open('4. Nagrade i medalje'))
    await user.click(await screen.findByRole('button', { name: 'Vrati sekciju na Verziju 2' }))

    const asks = await screen.findByRole('dialog', { name: 'Vrati sekciju na Verziju 2?' })

    expect(asks).toHaveTextContent('Tvoje izmene nestaju, na oba jezika: 4. Nagrade i medalje')
    await user.click(within(asks).getByRole('button', { name: 'Odustani' }))
    expect(heading()).toHaveValue('Nagrade i medalje')

    await user.click(screen.getByRole('button', { name: 'Vrati sekciju na Verziju 2' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Vrati sekciju na Verziju 2?' })).getByRole('button', { name: 'Vrati' }))

    expect(heading()).toHaveValue('Nagrade')
    await waitFor(async () => expect(await text()).toHaveTextContent('Nagrade se dodeljuju u januaru.'))
    await saved()
    expect(sectionSent('nagrade')).toEqual(AS_PUBLISHED)
  })

  it('are chosen on a telephone in one row: any of them, or the one before and after, with what waits in each', async () => {
    const { user } = await write({
      drafts: {
        [RULEBOOK]: aDraft({
          boxes: withOne('nagrade', (was) => ({ ...was, englishReviewed: false })),
          changes: [{ section: 'nagrade', heading: 'Nagrade', what: 'changed', languages: ['sr'] }],
        }),
      },
    })
    const row = () => selectElement(screen.getByRole('combobox', { name: 'Otvorena sekcija' }))
    const step = (name: string) => screen.getByRole('button', { name })

    expect([...row().options].map((one) => one.text)).toEqual(['1. Opšte odredbe', '2. Kategorije', '3. Članarina', '4. Nagrade · izmenjeno · engleski za pregled', '5. Završne odredbe'])
    expect(step('Prethodna sekcija')).toHaveAttribute('aria-disabled', 'true')
    await user.click(step('Prethodna sekcija'))
    expect(heading()).toHaveValue('Opšte odredbe')

    await user.selectOptions(row(), 'kraj')
    expect(heading()).toHaveValue('Završne odredbe')
    expect(row()).toHaveFocus()
    expect(step('Sledeća sekcija')).toHaveAttribute('aria-disabled', 'true')
    await user.click(step('Sledeća sekcija'))
    expect(heading()).toHaveValue('Završne odredbe')

    await user.click(step('Prethodna sekcija'))
    expect(heading()).toHaveValue('Nagrade')
    expect(row()).toHaveValue('nagrade')
    expect(step('Prethodna sekcija')).toHaveFocus()
    await user.click(step('Sledeća sekcija'))
    expect(heading()).toHaveValue('Završne odredbe')
  })

  it('say in the rulebook that a heading is also a link, and in no other page', async () => {
    await write()
    expect(heading()).toHaveAccessibleDescription('U direktnoj vezi ka sekciji stoje njen broj i naslov. Zato se veza menja kad promeniš naslov, a i kad ispred sekcije dodaš, obrišeš ili premestiš drugu.')
    cleanup()
    pages().stop()
    clearResourceCache()

    await write({}, POLICY)
    expect(screen.queryByText(/direktnoj vezi/)).toBeNull()
  })

  it('hold what the server holds, and no more letters', async () => {
    await write()
    expect(heading()).toHaveAttribute('maxlength', '150')
    expect(title()).toHaveAttribute('maxlength', '150')
    expect(await screen.findByText(new RegExp(`${String(SECTION_AT_MOST - 29)}|${(SECTION_AT_MOST - 29).toLocaleString('sr-Latn')}`))).toBeInTheDocument()
  })
})

describe('what was typed and is not saved', () => {
  it('is tried again by itself where the server was not reached, and says so until it is', async () => {
    let down = true
    const { user } = await write({ answering: (_path, init) => (init?.method === 'PUT' && down ? answeredWith(502) : null) })

    await user.type(title(), ' A')
    expect(await screen.findByText('Nacrt nije sačuvan. Portal pokušava ponovo.')).toBeVisible()
    expect(title()).toHaveValue('Pravilnik lige A')

    /* A key more while it is down: the sentence stays, for it is still true. */
    await user.type(title(), 'B')
    expect(screen.getByText('Nacrt nije sačuvan. Portal pokušava ponovo.')).toBeVisible()

    down = false
    await saved()
    expect(screen.queryByText('Nacrt nije sačuvan. Portal pokušava ponovo.')).toBeNull()
    expect(lastSave().title).toMatchObject({ sr: 'Pravilnik lige AB' })
  })

  it('stands in its window while the server has no turn for anything, the list behind it and the draft alike (a bare 503)', async () => {
    let turns: 'free' | 'busy' | 'free again' = 'free'
    const { user, window } = await write({
      answering: (path) => {
        /* The first save gets its turn, and the list that is read again because of it does not, nor anything after it. */
        if (turns === 'free' && path === '/api/pages/standing' && saves().length === 1) {
          turns = 'busy'
        }

        return turns === 'busy' ? answeredWith(503) : null
      },
    })
    const onTheServer = () => pages().drafts[RULEBOOK]?.title.sr

    await user.type(title(), ' A')
    expect(await screen.findByText('Podaci se ne mogu učitati.', undefined, { timeout: 5000 })).toBeInTheDocument()
    expect(onTheServer()).toBe('Pravilnik lige A')

    await user.type(title(), 'B')
    expect(await screen.findByText('Nacrt nije sačuvan. Portal pokušava ponovo.')).toBeVisible()
    expect(window).toBeInTheDocument()
    expect(title()).toHaveValue('Pravilnik lige AB')
    expect(onTheServer()).toBe('Pravilnik lige A')

    turns = 'free again'
    await waitFor(() => expect(onTheServer()).toBe('Pravilnik lige AB'), { timeout: 8000 })
    expect(title()).toHaveValue('Pravilnik lige AB')
  })

  it('is sent again with nobody typing', async () => {
    let answers = 0
    const { user } = await write({ answering: (_path, init) => (init?.method === 'PUT' && (answers += 1) === 1 ? Promise.reject(new TypeError('no network')) : null) })

    await user.type(title(), ' A')
    await screen.findByText('Nacrt nije sačuvan. Portal pokušava ponovo.')

    const before = performance.now()

    await saved()
    expect(performance.now() - before).toBeGreaterThan(TRIES_AGAIN_AFTER - 1000)
    expect(saves()).toHaveLength(2)
  })

  it('is not taken for saved where the answer is no draft', async () => {
    let first = true
    const { user } = await write({
      answering: (_path, init) => {
        if (init?.method === 'PUT' && first) {
          first = false

          return saidBy({ revision: 'jedan' })
        }

        return null
      },
    })

    await user.type(title(), ' A')
    expect(await screen.findByText('Nacrt nije sačuvan. Portal pokušava ponovo.')).toBeVisible()
  })

  it.each([
    ['theHeadingIsTooLong', 'Naslov je predugačak. Može da ima najviše 150 znakova.'],
    ['theSectionIsTooLong', 'Tekst je predugačak. Podeli ga na dva dela.'],
    ['thereAreTooManySections', 'Strana može da ima najviše 60 sekcija, odnosno 300 zajedno sa članovima.'],
    ['thePageIsTooLong', 'Strana je predugačka. Skrati tekst.'],
    ['theFormIsNotComplete', 'Portal nije prihvatio ono što je poslato, pa ništa nije upisano. Ako imaš nesačuvan tekst, prekopiraj ga, pa osveži stranu.'],
  ])('says why the server would not take it (%s), and goes with the next change', async (reason, words) => {
    let no = true
    const { user } = await write({ answering: (_path, init) => (init?.method === 'PUT' && no ? refused(reason) : null) })

    await user.type(title(), ' A')
    expect(await screen.findByText(words)).toBeVisible()
    expect(title()).toHaveValue('Pravilnik lige A')

    no = false
    await user.type(title(), 'B')
    await saved()
    expect(screen.queryByText(words)).toBeNull()
  })

  it('stays in the window where the right to write is gone, and says to copy it', async () => {
    const { user } = await write({ answering: (_path, init) => (init?.method === 'PUT' ? answeredWith(404) : null) })

    await user.type(title(), ' A')
    expect(await screen.findByText(/^Više nemaš pravo na pisane strane/)).toHaveTextContent('Prekopiraj tekst pre nego što zatvoriš prozor.')
    expect(title()).toHaveValue('Pravilnik lige A')
  })

  it('stays in the window where the session ended, and is saved once he has signed in again', async () => {
    let out = true
    const { user } = await write({ answering: (_path, init) => (init?.method === 'PUT' && out ? answeredWith(401) : null) })

    await user.type(title(), ' A')
    expect(await screen.findByText(/^U međuvremenu si odjavljen/)).toBeVisible()
    expect(screen.getByRole('link', { name: /Otvori prijavu/ })).toBeVisible()
    expect(title()).toHaveValue('Pravilnik lige A')

    out = false
    await saved()
    expect(title()).toHaveValue('Pravilnik lige A')
    expect(lastSave().title).toMatchObject({ sr: 'Pravilnik lige A' })
  })

  it('goes one save at a time: what is typed while one is out goes after it, over its revision', async () => {
    const first = held()
    let puts = 0
    const { user } = await write({ answering: (_path, init) => (init?.method === 'PUT' && (puts += 1) === 1 ? first.answer : null) })

    await user.type(title(), ' A')
    await waitFor(() => expect(saves()).toHaveLength(1))
    await user.type(title(), 'B')
    await new Promise((later) => setTimeout(later, SAVES_AFTER + 300))
    expect(saves()).toHaveLength(1)

    const answered = noDraft({ revision: 1, savedAt: '2027-02-10T08:00:00Z', savedBy: 'Nikola Minić', title: { ...TITLE, sr: 'Pravilnik lige A' } })

    pages().drafts[RULEBOOK] = answered
    await first.letGo(saidBy(answered))

    await waitFor(() => expect(saves()).toHaveLength(2))
    expect(lastSave()).toMatchObject({ revision: 1, title: { sr: 'Pravilnik lige AB' } })
    expect(title()).toHaveValue('Pravilnik lige AB')
  })

  it('takes from the server which English waits to be read, for the sections that still stand as they were sent', async () => {
    const { user } = await write({ saysOf: (saved) => ({ ...saved, boxes: saved.boxes.map((one) => (one.key === 'nagrade' ? { ...one, englishReviewed: false } : one)) }) })

    await user.click(open('4. Nagrade'))
    await user.type(heading(), 'X')
    await saved()

    expect(names()[3]).toBe('4. NagradeX · engleski za pregled')
    expect(screen.getByRole('button', { name: 'Sledeće za pregled (1)' })).toBeVisible()
    expect(heading()).toHaveValue('NagradeX')
  })
})

describe('a draft another person saved', () => {
  const HIS = aDraft({ revision: 12, savedAt: '2027-02-10T08:40:00Z', savedBy: 'Žarko Šarić', title: { sr: 'Njen naslov', en: 'Her title' } })

  async function twoOfThem(now: () => Response, first = aDraft()) {
    let moved = true
    const drawn = await write({
      drafts: { [RULEBOOK]: first },
      answering: (path, init) => {
        if (init?.method === 'PUT' && moved) {
          pages().drafts[RULEBOOK] = HIS
          moved = false

          return refused('theDraftHasMovedOn', 409)
        }

        return init?.method === undefined && path.endsWith('/draft?as=boxes') && !moved ? now() : null
      },
    })

    await drawn.user.type(title(), ' A')

    return drawn
  }

  it('stops the saving, says who and when, and keeps his words, which then go over the saved ones', async () => {
    const { user } = await twoOfThem(() => saidBy(HIS))

    expect(await screen.findByText(/^Nacrt je u međuvremenu sačuvan/)).toHaveTextContent(
      'Nacrt je u međuvremenu sačuvan sa drugog mesta (Žarko Šarić, 10.02.2027. 09:40). Tvoj tekst je i dalje u ovom prozoru, ali nije sačuvan.',
    )
    expect(title()).toHaveValue('Pravilnik lige A')

    /* Nothing is sent until he chooses, whatever he types. */
    await user.type(title(), 'B')
    await new Promise((later) => setTimeout(later, SAVES_AFTER + 300))
    expect(saves()).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Sačuvaj moj tekst' }))
    await saved()
    expect(lastSave()).toMatchObject({ revision: 12, title: { sr: 'Pravilnik lige AB' } })
    expect(title()).toHaveValue('Pravilnik lige AB')
  })

  it('takes the saved words instead of his where he says so', async () => {
    const { user } = await twoOfThem(() => saidBy(HIS))

    await user.click(await screen.findByRole('button', { name: 'Učitaj sačuvano' }))

    expect(title()).toHaveValue('Njen naslov')
    expect(screen.queryByText(/^Nacrt je u međuvremenu/)).toBeNull()
    expect(screen.getByText(/^Nacrt je sačuvan 10\.02\.2027\. 09:40 \(Žarko Šarić\)/)).toBeVisible()
    await new Promise((later) => setTimeout(later, SAVES_AFTER + 300))
    expect(saves()).toHaveLength(1)
  })

  /** Version 3 published by another meanwhile, over the draft that was begun from Version 2 and is no more. */
  const NONE_NOW = { savedAt: null, savedBy: null, revision: 0, basedOn: 3, latest: 3 }

  it('says which version was published meanwhile, and that his words are without it, and keeps where they come from', async () => {
    const { user } = await twoOfThem(() => {
      pages().drafts[RULEBOOK] = aDraft(NONE_NOW)

      return saidBy(aDraft(NONE_NOW))
    })

    expect(await screen.findByText('U međuvremenu je objavljena Verzija 3. Tvoj tekst je i dalje u ovom prozoru, ali nije sačuvan.')).toBeVisible()
    expect(screen.getByText(/^Izmene iz Verzije 3 nisu u tvom tekstu\./)).toBeVisible()
    expect(screen.getByText(/^"Sačuvaj moj tekst" pravi nov nacrt .* otvara tekst Verzije 3\.$/)).toBeVisible()
    expect(screen.queryByText(/odbačen sa drugog mesta/)).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Sačuvaj moj tekst' }))
    await saved()
    expect(lastSave()).toMatchObject({ revision: 0, basedOn: 2, title: { sr: 'Pravilnik lige A' } })
  })

  it('says that it was thrown away where no version came meanwhile, and begins one of his words', async () => {
    const none = { savedAt: null, savedBy: null, revision: 0, basedOn: 2, latest: 2 }
    const { user } = await twoOfThem(() => {
      pages().drafts[RULEBOOK] = aDraft(none)

      return saidBy(aDraft(none))
    })

    expect(await screen.findByText('Nacrt je u međuvremenu odbačen sa drugog mesta. Tvoj tekst je i dalje u ovom prozoru, ali nije sačuvan.')).toBeVisible()
    expect(screen.queryByText(/je objavljena Verzija/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Sačuvaj moj tekst' }))
    await saved()
    expect(lastSave()).toMatchObject({ revision: 0, basedOn: 2, title: { sr: 'Pravilnik lige A' } })
  })

  it('says that his words are without the new version also where another draft was already begun from it', async () => {
    await twoOfThem(() => saidBy({ ...HIS, basedOn: 3, latest: 3 }))

    expect(await screen.findByText(/^Nacrt je u međuvremenu sačuvan sa drugog mesta \(Žarko Šarić/)).toBeVisible()
    expect(screen.getByText(/^Izmene iz Verzije 3 nisu u tvom tekstu\./)).toBeVisible()
    expect(screen.getByText(/^"Sačuvaj moj tekst" zamenjuje sačuvani nacrt tvojim\./)).toBeVisible()
  })

  it('says that it was thrown away, and no publication, where the version he is without was there before he began', async () => {
    const none = { savedAt: null, savedBy: null, revision: 0, basedOn: 3, latest: 3 }

    await twoOfThem(() => saidBy(aDraft(none)), aDraft({ basedOn: 2, latest: 3 }))

    expect(await screen.findByText(/^Nacrt je u međuvremenu odbačen sa drugog mesta\./)).toBeVisible()
    expect(screen.queryByText(/je objavljena Verzija/)).toBeNull()
    expect(screen.getByText(/^Izmene iz Verzije 3 nisu u tvom tekstu\./)).toBeVisible()
  })

  it('says nothing of a version where none came meanwhile', async () => {
    await twoOfThem(() => saidBy(HIS))

    expect(await screen.findByText(/^Nacrt je u međuvremenu sačuvan/)).toBeVisible()
    expect(screen.queryByText(/^Izmene iz Verzije/)).toBeNull()
  })

  it('stays with his words where the other draft cannot be read, and asks again when he presses', async () => {
    let failing = true
    const { user } = await twoOfThem(() => (failing ? answeredWith(500) : saidBy(HIS)))

    expect(await screen.findByText(/^Nacrt je u međuvremenu promenjen sa drugog mesta, a portal trenutno ne može da pročita/)).toBeVisible()

    /* It is read again on the press, and where it still cannot be the reason keeps the focus and his words stay. */
    const read = pages().asked.length

    await user.click(screen.getByRole('button', { name: 'Učitaj sačuvano' }))
    await waitFor(() => expect(must(document.getElementById('page-said'), 'the reason')).toHaveFocus())
    expect(pages().asked.length).toBeGreaterThan(read)
    expect(title()).toHaveValue('Pravilnik lige A')

    failing = false
    await user.click(screen.getByRole('button', { name: 'Sačuvaj moj tekst' }))
    expect(await screen.findByText(/^Nacrt je u međuvremenu sačuvan/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Sačuvaj moj tekst' }))
    await saved()
    expect(lastSave().title).toMatchObject({ sr: 'Pravilnik lige A' })
  })
})

describe('closing the window', () => {
  it('sends what is not saved yet first, and closes only when it is', async () => {
    const { user } = await write()

    await user.type(title(), ' A')
    await user.click(screen.getByRole('button', { name: 'Zatvori' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(lastSave().title).toMatchObject({ sr: 'Pravilnik lige A' })
    /* The table is read again, for there is a draft now. */
    expect(pages().asked.filter((one) => one.path === '/api/pages/standing').length).toBeGreaterThan(1)
  })

  it('asks also where only what was typed during a save could not be', async () => {
    const out = held()
    const { user } = await write({
      answering: (_path, init) => (init?.method !== 'PUT' ? null : saves().length > 1 ? answeredWith(502) : out.answer),
    })

    await user.type(title(), ' A')
    await waitFor(() => expect(saves()).toHaveLength(1))
    await user.type(title(), 'B')
    await out.letGo(saidBy(aDraft({ revision: 1, title: { ...TITLE, sr: 'Pravilnik lige A' } })))
    await waitFor(() => expect(saves()).toHaveLength(2))
    await user.click(screen.getByRole('button', { name: 'Zatvori' }))
    expect(await screen.findByRole('dialog', { name: 'Zatvori bez čuvanja?' })).toBeVisible()
    expect(title()).toHaveValue('Pravilnik lige AB')
  })

  it('asks before it throws away what could not be saved, and sends nothing after a yes', async () => {
    const { user } = await write({ answering: (_path, init) => (init?.method === 'PUT' ? answeredWith(502) : null) })

    await user.type(title(), ' A')
    await user.click(screen.getByRole('button', { name: 'Zatvori' }))

    const asks = await screen.findByRole('dialog', { name: 'Zatvori bez čuvanja?' })

    await user.click(within(asks).getByRole('button', { name: 'Nastavi sa izmenom' }))
    expect(title()).toHaveValue('Pravilnik lige A')

    await user.click(screen.getByRole('button', { name: 'Zatvori' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Zatvori bez čuvanja?' })).getByRole('button', { name: 'Zatvori bez čuvanja' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    const sent = saves().length

    await new Promise((later) => setTimeout(later, SAVES_AFTER + 300))
    expect(saves()).toHaveLength(sent)
  })

  it('asks before the whole screen is left, and before the tab is closed, over words that are not saved', async () => {
    const { user, router } = await write({ answering: (_path, init) => (init?.method === 'PUT' ? held().answer : null) })
    const leaving = () => {
      const event = new Event('beforeunload', { cancelable: true })

      globalThis.dispatchEvent(event)

      return event.defaultPrevented
    }

    expect(leaving()).toBe(false)
    await user.type(title(), ' A')
    expect(leaving()).toBe(true)

    await act(async () => router.navigate('/sr/administracija/timovi'))
    expect(router.state.location.pathname).toBe('/sr/administracija/strane')
    expect(title()).toHaveValue('Pravilnik lige A')
  })

  it('tries once on the way out where it does not get through, and not for ever after', async () => {
    const { user, unmount } = await write({ answering: (_path, init) => (init?.method === 'PUT' ? answeredWith(502) : null) })

    await user.type(title(), ' A')
    unmount()
    await waitFor(() => expect(saves()).toHaveLength(1))
    await new Promise((later) => setTimeout(later, TRIES_AGAIN_AFTER + 500))
    expect(saves()).toHaveLength(1)
  })

  it('sends on the way out what the writer did not choose to throw away', async () => {
    const { user, unmount } = await write()

    await user.type(title(), ' A')
    unmount()
    await waitFor(() => expect(saves()).toHaveLength(1))
    expect(lastSave().title).toMatchObject({ sr: 'Pravilnik lige A' })
  })
})

describe('throwing the draft away', () => {
  it('asks first, waits for what is on its way, and says so in the bubble', async () => {
    const out = held()
    let puts = 0
    const { user } = await write({
      drafts: { [RULEBOOK]: aDraft() },
      answering: (_path, init) => (init?.method === 'PUT' && (puts += 1) === 1 ? out.answer : null),
    })

    await user.type(title(), ' A')
    await waitFor(() => expect(saves()).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: 'Odbaci nacrt' }))

    const asks = await screen.findByRole('dialog', { name: 'Odbaci nacrt?' })

    expect(asks).toHaveTextContent('Nacrt se briše i ne može da se vrati.')
    await user.click(within(asks).getByRole('button', { name: 'Odbaci nacrt' }))
    expect(writesOf(pages().asked, 'DELETE')).toEqual([])

    pages().drafts[RULEBOOK] = aDraft({ revision: 8 })
    await out.letGo(saidBy(aDraft({ revision: 8 })))

    expect(await screen.findByText(`${TITLE.sr}: nacrt je odbačen.`)).toBeVisible()
    expect(writesOf(pages().asked, 'DELETE').map((one) => one.path)).toEqual(['/api/pages/pravilnik/draft/8'])
    expect(screen.queryByRole('dialog')).toBeNull()
    await new Promise((later) => setTimeout(later, SAVES_AFTER + 300))
    expect(saves()).toHaveLength(1)
  })

  it('says why it was not thrown away, and goes on saving', async () => {
    let no = true
    const { user } = await write({
      drafts: { [RULEBOOK]: aDraft() },
      answering: (_path, init) => (init?.method === 'DELETE' ? (no ? refused('theDraftHasMovedOn', 409) : did()) : null),
    })

    await user.click(screen.getByRole('button', { name: 'Odbaci nacrt' }))

    const asks = await screen.findByRole('dialog', { name: 'Odbaci nacrt?' })

    await user.click(within(asks).getByRole('button', { name: 'Odbaci nacrt' }))
    expect(await within(asks).findByText(/^Nacrt je u međuvremenu promenjen/)).toBeVisible()
    no = false
    await user.click(within(asks).getByRole('button', { name: 'Odustani' }))

    await user.type(title(), ' A')
    await saved()
    expect(lastSave().title).toMatchObject({ sr: 'Pravilnik lige A' })
  })
})

describe('the English of a section', () => {
  const STALE = withOne('nagrade', (was) => ({ ...was, sr: { heading: 'Nagrade', body: 'Nagrade se dodeljuju u februaru.' }, englishReviewed: false }))
  const PROPOSED = { section: 'nagrade', en: { heading: 'Awards', body: 'Awards are given in February.' }, englishOrigin: 'machine', headingChanged: null, changed: [{ line: 1, from: 'translated', was: 'Awards are given in January.' }], dropped: [] }

  async function english(answering: Pages['answering'] = () => null, boxes = STALE) {
    const drawn = await write({ drafts: { [RULEBOOK]: aDraft({ boxes }) }, answering })

    await drawn.user.click(open('4. Nagrade'))
    await drawn.user.click(screen.getByRole('button', { name: /^Engleski/ }))

    return drawn
  }

  const proposes = (answer: () => Response | Promise<Response>): Pages['answering'] => (path) => (path.endsWith('/translated?as=boxes') ? answer() : null)
  const press = (name: string) => screen.getByRole('button', { name })

  it('says over it that nobody has read it, with its Serbian to be read beside it', async () => {
    const { user } = await english()

    expect(screen.getByText('Engleski ove sekcije još nije pregledan. Kad ga pročitaš uz srpski, pritisni "Pregledano" ispod teksta.')).toBeVisible()
    await user.click(screen.getByText('Srpski tekst ove sekcije'))
    expect(screen.getByText('Nagrade se dodeljuju u februaru.')).toBeVisible()
    /* And over no section whose English is read. */
    await user.click(open('5. Final'))
    expect(screen.queryByText(/još nije pregledan/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Predloži prevod' })).toBeNull()
  })

  it('is proposed out of the saved draft, stands in the box as a proposal, and is read by a person', async () => {
    const { user } = await english(proposes(() => saidBy(PROPOSED)))

    /* What is typed goes to the server before the proposal is made of it. */
    await user.type(title(), '!')
    await user.click(press('Predloži prevod'))

    expect(await screen.findByText(/^Ovo je predlog mašinskog prevoda/)).toBeVisible()
    await waitFor(async () => expect(await text()).toHaveTextContent('Awards are given in February.'))
    expect(writesOf(pages().asked, 'POST')).toEqual([{ path: '/api/pages/pravilnik/draft/translated?as=boxes', sent: { revision: 8, section: 'nagrade' } }])

    await saved()
    await waitFor(() => expect(sectionSent('nagrade')).toMatchObject({ en: PROPOSED.en, englishOrigin: 'machine', englishRead: 'no' }))
    expect(names()[3]).toContain('za pregled')

    await user.click(press('Pregledano'))
    expect(screen.queryByText(/^Ovo je predlog/)).toBeNull()
    expect(heading()).toHaveFocus()
    await waitFor(() => expect(sectionSent('nagrade')).toMatchObject({ en: PROPOSED.en, englishOrigin: 'machine', englishRead: 'said' }))
    expect(names()[3]).not.toContain('za pregled')
  })

  it('names every row it put in, as it reads by itself, until it is read', async () => {
    const body = ['Untouched.', '- An item with **weight**', '| Winner | 5 000 |  |', 'Awards are given in February.', 'BTL 2027'].join('\n')
    const { user } = await english(proposes(() => saidBy({
      ...PROPOSED,
      en: { heading: 'Prizes', body },
      headingChanged: { from: 'translated', was: 'Awards' },
      changed: [
        { line: 2, from: 'machine', was: null },
        { line: 3, from: 'version', was: '| Winner | 4 000 |' },
        { line: 4, from: 'person', was: 'Awards are given in January.' },
        { line: 5, from: 'serbian', was: '' },
      ],
      dropped: ['## Gone'],
    })))
    const isNew = () => screen.queryByText(/^Šta se menja u engleskom/)?.closest('details') ?? null

    expect(isNew()).toBeNull()
    await user.click(press('Predloži prevod'))
    expect(await screen.findByText('Šta se menja u engleskom (6)')).toBeVisible()

    const rows = within(must(isNew(), 'what is new')).getAllByRole('listitem')

    expect(rows.map((one) => one.textContent)).toEqual([
      'obrisano: Awardsdodato: Prizes · mašinski prevod',
      'dodato: • An item with **weight** · raniji mašinski prevod',
      'Winner · obrisano: 4dodato: 5 000 · engleski iz verzije od koje nacrt polazi',
      'Awards are given in obrisano: January.dodato: February. · engleski iz nacrta',
      'dodato: BTL 2027 · isto kao u srpskom',
      'obrisano: Gone · izbačeno, jer srpskog više nema',
    ])
    expect(within(at(rows, 1)).getByText('• An item with **weight**')).toHaveAttribute('lang', 'en')

    await user.click(press('Pregledano'))
    expect(isNew()).toBeNull()
  })

  it('says that no machine wrote it where it is put together of what people wrote, keeps it so, and stays until it is read', async () => {
    const { user } = await english(
      proposes(() => saidBy({ ...PROPOSED, englishOrigin: 'person', changed: [{ line: 1, from: 'version', was: 'Awards are given in January.' }] })),
    )

    await user.click(press('Predloži prevod'))
    expect(await screen.findByText(/^Ovo je predlog engleskog za ovo mesto/)).toBeVisible()
    await saved()
    expect(sectionSent('nagrade')).toMatchObject({ en: PROPOSED.en, englishOrigin: 'person', englishRead: 'no' })
    expect(press('Pregledano')).toBeVisible()
    await user.click(press('Pregledano'))
    expect(screen.queryByText(/^Šta se menja u engleskom/)).toBeNull()
  })

  it('says that only the changed paragraphs were translated where that is all it did, and no more than that where it is not', async () => {
    const only = /^Ovo je predlog mašinskog prevoda samo izmenjenih pasusa/
    const more = /^Ovo je predlog engleskog za ovo mesto/
    const translated = { line: 1, from: 'translated', was: 'Awards are given in January.' }

    for (const [changes, says, saysNot] of [
      [{ changed: [translated] }, only, more],
      [{ changed: [translated, { line: 1, from: 'version', was: null }] }, more, only],
      [{ changed: [translated], dropped: ['Gone'] }, more, only],
      [{ changed: [translated], headingChanged: { from: 'serbian', was: null } }, more, only],
    ] as const) {
      const { user } = await english(proposes(() => saidBy({ ...PROPOSED, ...changes })))

      await user.click(press('Predloži prevod'))
      expect(await screen.findByText(says)).toBeVisible()
      expect(screen.queryByText(saysNot)).toBeNull()
      cleanup()
      pages().stop()
      clearResourceCache()
    }
  })

  it('is said of its own section and of no other', async () => {
    const { user } = await english(
      proposes(() => saidBy(PROPOSED)),
      STALE.map((one) => (one.key === 'kraj' ? { ...one, englishReviewed: false } : one)),
    )

    await user.click(press('Predloži prevod'))
    expect(await screen.findByText(/^Šta se menja u engleskom/)).toBeVisible()
    await user.click(open('5. Final'))
    expect(screen.queryByText(/^Šta se menja u engleskom/)).toBeNull()
    expect(press('Predloži prevod')).toBeVisible()
  })

  it('is a machine’s still where only the Serbian is typed after it', async () => {
    const { user } = await english(() => null, withOne('nagrade', (was) => ({ ...was, englishOrigin: 'machine', englishReviewed: false })))

    await user.click(press('Srpski'))
    await user.type(heading(), '!')
    await saved()
    expect(sectionSent('nagrade')).toMatchObject({ sr: { heading: 'Nagrade!' }, englishOrigin: 'machine' })
  })

  it('is counted as read at once, before the save says so', async () => {
    const out = held()
    const { user } = await english((_path, init) => (init?.method === 'PUT' ? out.answer : null))
    const waits = () => screen.queryByRole('button', { name: /^Sledeće za pregled/ })

    expect(waits()).toBeVisible()
    await user.click(press('Pregledano'))
    expect(waits()).toBeNull()
    expect(names()[3]).toBe('4. Awards')
  })

  it('is a person’s once he corrects the proposal, and still waits for the press that says it is read', async () => {
    const { user } = await english(proposes(() => saidBy(PROPOSED)))

    await user.click(press('Predloži prevod'))
    await waitFor(async () => expect(await text()).toHaveTextContent('Awards are given in February.'))
    await typeText(user, ' Yes.')
    await waitFor(() => expect(saves()).toHaveLength(1))
    expect(sectionSent('nagrade')).toMatchObject({ en: { body: 'Awards are given in February. Yes.' }, englishOrigin: 'person', englishRead: 'no' })
    await saved()
    expect(screen.getByText(/^Ovo je predlog mašinskog prevoda/)).toBeVisible()
    expect(press('Pregledano')).toBeVisible()
  })

  it.each([
    [false, 'za pregled'],
    [true, null],
  ])('typed by a person stands as the server answers, whatever was sent (read: %s)', async (englishReviewed, mark) => {
    const { user } = await english()

    pages().saysOf = (now) => ({ ...now, boxes: now.boxes.map((one) => (one.key === 'nagrade' ? { ...one, englishReviewed } : one)) })
    await typeText(user, ' Yes.')
    await saved()
    expect(sectionSent('nagrade')).toMatchObject({ englishOrigin: 'person', englishRead: 'no' })
    expect(names()[3]?.includes('za pregled')).toBe(mark !== null)
    expect(screen.queryByRole('button', { name: 'Pregledano' }) !== null).toBe(mark !== null)
    expect(screen.queryByRole('button', { name: 'Sledeće za pregled (1)' }) !== null).toBe(mark !== null)
  })

  it('is not read any more where the Serbian goes on after „Pregledano”, before that save or after it', async () => {
    const { user } = await english()

    await user.click(press('Pregledano'))
    await user.click(press('Srpski'))
    await user.type(heading(), '!')
    expect(names()[3]).toContain('za pregled')
    await saved()
    expect(saves()).toHaveLength(1)
    expect(sectionSent('nagrade')).toMatchObject({ sr: { heading: 'Nagrade!' }, englishRead: 'no' })

    /* Said and saved, and then the Serbian changed: what he said was of another Serbian. */
    await user.click(screen.getByRole('button', { name: /^Engleski/ }))
    await user.click(press('Pregledano'))
    await waitFor(() => expect(saves()).toHaveLength(2))
    await saved()
    expect(names()[3]).not.toContain('za pregled')
    await user.click(press('Srpski'))
    await user.type(heading(), '?')
    await waitFor(() => expect(saves()).toHaveLength(3))
    expect(sectionSent('nagrade')).toMatchObject({ englishRead: 'no' })
    expect(names()[3]).toContain('za pregled')
  })

  it('stays the old one where he says so, which is a word that he has read it', async () => {
    const { user } = await english(proposes(() => saidBy(PROPOSED)))

    await user.click(press('Predloži prevod'))
    await user.click(await screen.findByRole('button', { name: 'Ostavi stari engleski' }))
    await waitFor(async () => expect(await text()).toHaveTextContent('Awards are given in January.'))
    await waitFor(() => expect(sectionSent('nagrade')).toMatchObject({ en: { heading: 'Awards', body: 'Awards are given in January.' }, englishOrigin: 'person', englishRead: 'said' }))
  })

  /* The English that stood was a machine's too, so whose it is cannot be read off it: only who types now can say. */
  const A_MACHINES = STALE.map((one) => (one.key === 'nagrade' ? { ...one, englishOrigin: 'machine' as const } : one))

  it('is a person’s where he types in the old one he kept', async () => {
    const { user } = await english(proposes(() => saidBy(PROPOSED)), A_MACHINES)

    await user.click(press('Predloži prevod'))
    await user.click(await screen.findByRole('button', { name: 'Ostavi stari engleski' }))
    await waitFor(async () => expect(await text()).toHaveTextContent('Awards are given in January.'))
    await typeText(user, ' Yes.')
    await waitFor(() => expect(saves()).toHaveLength(1))
    expect(sectionSent('nagrade')).toMatchObject({ en: { body: 'Awards are given in January. Yes.' }, englishOrigin: 'person' })
  })

  it('is a person’s where he types in the draft of another that he took over the proposal, and the proposal is gone', async () => {
    let refuses = true
    const { user } = await english((path, init) => {
      if (path.endsWith('/translated?as=boxes')) {
        return saidBy(PROPOSED)
      }

      if (init?.method !== 'PUT' || !refuses) {
        return null
      }

      refuses = false

      return refused('theDraftHasMovedOn', 409)
    }, A_MACHINES)

    await user.click(press('Predloži prevod'))
    await user.click(await screen.findByRole('button', { name: 'Učitaj sačuvano' }))
    await waitFor(async () => expect(await text()).toHaveTextContent('Awards are given in January.'))
    expect(screen.queryByText(/^Ovo je predlog/)).toBeNull()
    await typeText(user, ' Yes.')
    await waitFor(() => expect(saves()).toHaveLength(2))
    expect(sectionSent('nagrade')).toMatchObject({ en: { body: 'Awards are given in January. Yes.' }, englishOrigin: 'person' })
  })

  it('is said to need nothing where the proposal changes nothing', async () => {
    const { user } = await english(proposes(() => saidBy({ ...PROPOSED, changed: [] })))

    await user.click(press('Predloži prevod'))
    expect(await screen.findByText('Nijedan pasus ne traži nov prevod.')).toBeVisible()
    expect(await text()).toHaveTextContent('Awards are given in January.')
    expect(press('Pregledano')).toBeVisible()
  })

  it('takes a proposal of the heading alone', async () => {
    const { user } = await english(proposes(() => saidBy({ ...PROPOSED, en: { heading: 'Prizes', body: 'Awards are given in January.' }, headingChanged: { from: 'translated', was: 'Awards' }, changed: [] })))

    await user.click(press('Predloži prevod'))
    await waitFor(() => expect(heading()).toHaveValue('Prizes'))
  })

  it('cannot be typed in while the proposal is on its way, and nothing is asked twice', async () => {
    const out = held()
    const { user } = await english(proposes(() => out.answer))

    await user.click(press('Predloži prevod'))
    expect(await screen.findByText('Predlog prevoda se čeka…')).toBeVisible()
    expect(heading()).toHaveAttribute('readonly')
    expect(press('Predloži prevod')).toHaveAttribute('aria-disabled', 'true')
    await user.click(press('Predloži prevod'))
    await user.click(press('Pregledano'))
    expect(screen.getByText('Predlog prevoda se čeka…')).toBeVisible()
    expect(writesOf(pages().asked, 'POST')).toHaveLength(1)

    await out.letGo(saidBy(PROPOSED))
    await waitFor(() => expect(heading()).not.toHaveAttribute('readonly'))
  })

  it.each([
    [() => refused('theTranslatorDidNotAnswer', 503), 'Predlog prevoda nije stigao. Pokušaj ponovo ili otkucaj engleski ručno.'],
    [() => refused('theTranslationQuotaIsSpent', 503), 'Predloga prevoda za sada nema. Engleski otkucaj ručno.'],
    [() => refused('tooManyAttempts', 429), 'Previše predloga za kratko vreme. Pokušaj ponovo za sat vremena ili otkucaj engleski ručno.'],
    [() => refused('theTranslationCannotBeUsed', 503), 'Predlog prevoda je pokvario oblik teksta (vezu, podebljano ili tabelu), pa nije upisan. Engleski otkucaj ručno.'],
    [() => refused('thereIsNothingToTranslate'), 'Srpski tekst je prazan, pa nema šta da se prevede.'],
    [() => refused('thereIsTooMuchToTranslate'), 'Tekst je prevelik za predlog prevoda. Engleski otkucaj ručno.'],
    [() => refused('theDraftHasMovedOn', 409), 'Nacrt je u međuvremenu promenjen sa drugog mesta, pa ništa nije urađeno. Zatvori prozor i otvori ga ponovo.'],
    [() => refused('theFormIsNotComplete'), 'Portal nije prihvatio ono što je poslato, pa ništa nije upisano. Ako imaš nesačuvan tekst, prekopiraj ga, pa osveži stranu.'],
    [() => answeredWith(404), 'Portal ovo više ne nalazi: ili je već urađeno sa drugog mesta, ili više nemaš pravo na pisane strane. Osveži stranu.'],
    [() => saidBy({ section: 'nagrade' }), 'Portal nije uspeo da dođe do servera. Proveri vezu i pokušaj ponovo.'],
  ])('is written by hand where there is no proposal, and why is said (%#)', async (answer, words) => {
    const { user } = await english(proposes(answer))

    await user.click(press('Predloži prevod'))
    expect(await screen.findByText(words)).toBeVisible()

    /* The old English stands, and can be typed in. */
    await user.type(heading(), 'X')
    await waitFor(() => expect(sectionSent('nagrade')).toMatchObject({ en: { heading: 'AwardsX', body: 'Awards are given in January.' }, englishOrigin: 'person' }))
  })

  it('is not asked for where the draft itself could not be saved', async () => {
    const { user } = await english((_path, init) => (init?.method === 'PUT' ? answeredWith(502) : null))

    await user.type(title(), '!')
    await user.click(press('Predloži prevod'))
    expect(await screen.findByText('Nacrt nije sačuvan. Portal pokušava ponovo.')).toBeVisible()
    await waitFor(() => expect(press('Predloži prevod')).toHaveAttribute('aria-disabled', 'false'))
    expect(writesOf(pages().asked, 'POST')).toEqual([])
  })

  it('is not asked for while another person’s draft waits for his answer, and nothing is sent over it', async () => {
    let moved = true
    const { user } = await english((_path, init) => {
      if (init?.method !== 'PUT' || !moved) {
        return null
      }

      moved = false

      return refused('theDraftHasMovedOn', 409)
    })

    await user.type(title(), '!')
    expect(await screen.findByText(/^Nacrt je u međuvremenu sačuvan/)).toBeVisible()
    await user.click(press('Predloži prevod'))
    await waitFor(() => expect(press('Predloži prevod')).toHaveAttribute('aria-disabled', 'false'))
    expect(writesOf(pages().asked, 'POST')).toEqual([])
    expect(saves()).toHaveLength(1)
    expect(title()).toHaveValue('The rulebook!')
  })

  it('is offered for a section that has none at all, which nobody can say he has read', async () => {
    await english(() => null, withOne('nagrade', (was) => ({ ...was, en: { heading: 'Awards', body: ' ' }, englishReviewed: false })))

    expect(press('Predloži prevod')).toBeVisible()
    expect(screen.getByText('Engleski ove sekcije još nije pregledan.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Pregledano' })).toBeNull()
  })

  it('opens at once from the row that says that it waits', async () => {
    server = pagesOnTheServer({
      pages: [aPage(RULEBOOK, { draft: { revision: 7, savedAt: '2027-02-09T18:30:00Z', savedBy: 'Mila Petrović', basedOn: 2, behind: false, changed: 1, englishToReview: 1 } })],
      drafts: { [RULEBOOK]: aDraft({ boxes: STALE }) },
    })

    const user = setupUser()

    renderAt('/sr/administracija/strane', 'superadmin', null, undefined, THE_DAY)
    await user.click(await screen.findByRole('button', { name: /^Engleski za pregled: / }))

    expect(inputElement(await screen.findByRole('textbox', { name: 'Naslov strane' }))).toHaveValue(TITLE.en)
    await user.click(screen.getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => expect(screen.getByRole('button', { name: TITLE.sr })).toHaveFocus())
  })
})

/**
 * EVERY ROAD THE REVIEW OF PR 985 FOUND, one case each: the storms (`pageDraftRun.test.ts`, `pageDraftHands.test.tsx`) hold the
 * rule over any order, and these hold it over the very windows, with the words the writer sees.
 */
describe('what the writer said and wrote, whatever comes in between', () => {
  const BY_HAND = 'Awards corrected by hand.'
  const STALE = withOne('nagrade', (was) => ({ ...was, sr: { ...was.sr, body: 'Nagrade se dodeljuju u februaru.' }, en: { ...was.en, body: BY_HAND }, englishReviewed: false }))
  const PROPOSED = { section: 'nagrade', en: { heading: 'Awards', body: 'Awards are given in February.' }, englishOrigin: 'machine', headingChanged: null, changed: [{ line: 1, from: 'translated', was: BY_HAND }], dropped: [] }
  const CHANGES = [{ section: 'nagrade', heading: 'Nagrade', what: 'changed' as const, languages: ['sr' as const, 'en' as const] }]
  const press = (name: string | RegExp) => screen.getByRole('button', { name })
  const kept = () => must(pages().drafts[RULEBOOK]?.boxes.find((one) => one.key === 'nagrade'), 'the section on the server')
  const asked = () => writesOf(pages().asked, 'POST')
  const later = (ms: number) => act(() => new Promise<void>((come) => setTimeout(come, ms)))

  /** The English of a section that waits to be read, with an answer to a proposal that comes when the case lets it. */
  async function waiting(more: Partial<Draft> = {}, answering: Pages['answering'] = () => null, goesOn: () => boolean = () => false) {
    const out = held()
    const drawn = await write({
      drafts: { [RULEBOOK]: aDraft({ boxes: STALE, changes: CHANGES, ...more }) },
      answering: (path, init) => (path.endsWith('/translated?as=boxes') && !goesOn() ? out.answer : answering(path, init)),
    })

    await drawn.user.click(open('4. Nagrade'))
    await drawn.user.click(press(/^Engleski/))

    return { ...drawn, letGo: () => out.letGo(saidBy(PROPOSED)) }
  }

  /** Another person's draft in the way of the first save. */
  const another = (his: Draft): Pages['answering'] => {
    let moved = false

    return (_path, init) => {
      if (init?.method === 'PUT' && !moved) {
        moved = true
        pages().drafts[RULEBOOK] = his
      }

      return null
    }
  }

  it('does not take the English for read where the Serbian goes on while a save is out', async () => {
    const out = held()
    let first = true
    const { user } = await write({
      drafts: { [RULEBOOK]: aDraft() },
      answering: (_path, init) => {
        if (init?.method !== 'PUT' || !first) {
          return null
        }

        first = false

        return out.answer
      },
    })

    await user.click(open('4. Nagrade'))
    await user.type(heading(), 'a')
    await waitFor(() => expect(saves()).toHaveLength(1))
    expect(sectionSent('nagrade')).toMatchObject({ englishRead: 'no' })

    await user.type(heading(), 'b')

    const his = withOne('nagrade', (was) => ({ ...was, sr: { ...was.sr, heading: 'Nagradea' }, englishReviewed: false }))

    pages().drafts[RULEBOOK] = aDraft({ revision: 8, boxes: his })
    await out.letGo(saidBy(aDraft({ revision: 8, boxes: his })))
    await waitFor(() => expect(saves()).toHaveLength(2))
    expect(sectionSent('nagrade')).toMatchObject({ sr: { heading: 'Nagradeab' }, englishRead: 'no' })
    await saved()
    expect(kept().englishReviewed).toBe(false)
    expect(names()[3]).toContain('za pregled')
  })

  it('does not take it for read where the answer to the save that changed the Serbian was lost', async () => {
    let lost = true
    const { user } = await write({
      drafts: { [RULEBOOK]: aDraft() },
      answering: (_path, init) => {
        if (init?.method !== 'PUT' || !lost) {
          return null
        }

        lost = false
        /* It was taken, and nobody heard. */
        pages().drafts[RULEBOOK] = aDraft({ revision: 8, boxes: withOne('nagrade', (was) => ({ ...was, sr: { ...was.sr, heading: 'Nagrade!' }, englishReviewed: false })) })

        return Promise.reject(new TypeError('Failed to fetch'))
      },
    })

    await user.click(open('4. Nagrade'))
    await user.type(heading(), '!')
    expect(await screen.findByText('Nacrt nije sačuvan. Portal pokušava ponovo.')).toBeVisible()

    /* What stands on the server is his own save, so nobody is asked whose words stay. */
    await waitFor(() => expect(screen.queryByText('Nacrt nije sačuvan. Portal pokušava ponovo.')).toBeNull())
    expect(screen.queryByRole('button', { name: 'Sačuvaj moj tekst' })).toBeNull()
    expect(names()[3]).toContain('za pregled')
    expect(kept()).toMatchObject({ sr: { heading: 'Nagrade!' }, englishReviewed: false })
  })

  it('does not take it for read where his words go over a draft with that section waiting', async () => {
    const { user } = await write({
      drafts: { [RULEBOOK]: aDraft() },
      answering: another(aDraft({ revision: 12, savedBy: 'Žarko Šarić', boxes: withOne('nagrade', (was) => ({ ...was, sr: { ...was.sr, body: 'Njegov srpski.' }, englishReviewed: false })) })),
    })

    await user.click(open('4. Nagrade'))
    await user.type(heading(), '!')
    await user.click(await screen.findByRole('button', { name: 'Sačuvaj moj tekst' }))
    expect(title()).toHaveFocus()
    await waitFor(() => expect(saves()).toHaveLength(2))
    await saved()
    expect(kept()).toMatchObject({ sr: { heading: 'Nagrade!' }, englishReviewed: false })
    expect(names()[3]).toContain('za pregled')
  })

  it('does not take it for read where his words only bring back an English another person had changed', async () => {
    const other = withOne('nagrade', (was) => ({ ...was, sr: { ...was.sr, body: 'Nagrade se dodeljuju u februaru.' }, en: { ...was.en, body: 'Another English.' } }))
    const { user } = await write({ drafts: { [RULEBOOK]: aDraft({ boxes: STALE }) }, answering: another(aDraft({ revision: 12, savedBy: 'Žarko Šarić', boxes: other })) })

    await user.type(title(), '!')
    await user.click(await screen.findByRole('button', { name: 'Sačuvaj moj tekst' }))
    await saved()
    expect(kept()).toMatchObject({ en: { body: BY_HAND }, englishReviewed: false })
    expect(names()[3]).toContain('za pregled')
  })

  it('says „Pregledano” again in every save while the words stand, so one that did not get through loses nothing of it', async () => {
    let refuses = true
    const { user } = await write({
      drafts: { [RULEBOOK]: aDraft() },
      answering: (_path, init) => {
        const now = init?.method === 'PUT' && refuses

        refuses = refuses && !now

        return now ? answeredWith(502) : null
      },
    })

    await user.click(open('4. Nagrade'))
    await user.type(heading(), '!')
    await user.click(press(/^Engleski/))
    await user.click(press('Pregledano'))
    await waitFor(() => expect(saves()).toHaveLength(2))
    await saved()
    expect(saves().map((one) => Reflect.get(Object(Reflect.get(Object(one.sent.boxes), '3')), 'englishRead'))).toEqual(['said', 'said'])
    expect(kept()).toMatchObject({ sr: { heading: 'Nagrade!' }, englishReviewed: true })
    expect(names()[3]).not.toContain('za pregled')
  })

  it('takes the word back with the first letter typed in the English after it', async () => {
    const { user } = await write({ drafts: { [RULEBOOK]: aDraft({ boxes: STALE }) } })

    await user.click(open('4. Nagrade'))
    await user.click(press(/^Engleski/))
    await user.click(press('Pregledano'))
    await user.type(heading(), '!')
    expect(names()[3]).toContain('za pregled')
    expect(press('Pregledano')).toBeVisible()
    await waitFor(() => expect(saves()).toHaveLength(1))
    expect(sectionSent('nagrade')).toMatchObject({ en: { heading: 'Awards!' }, englishRead: 'no' })
  })

  it('leads from each English that waits to the next, with one press for each, until there is none', async () => {
    const waits = STALE.map((one) => (one.key === 'uzrast' ? { ...one, englishReviewed: false } : one))
    const { user } = await write({ drafts: { [RULEBOOK]: aDraft({ boxes: waits }) } })
    const says = () => screen.getByText(/^Engleski ove sekcije još nije pregledan/)

    /* From the Serbian of a section that waits, its own English is the next. */
    await user.click(open('4. Nagrade'))
    expect(screen.queryByText(/^Engleski ove sekcije/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Pregledano' })).toBeNull()
    await user.click(press('Sledeće za pregled (2)'))
    expect(heading()).toHaveValue('Awards')
    expect(says()).toHaveFocus()

    /* From its English, the one after it, and past the last of them the first. */
    await user.click(press('Sledeće za pregled (2)'))
    expect(heading()).toHaveValue('Categories')
    await user.click(press('Sledeće za pregled (2)'))
    expect(heading()).toHaveValue('Awards')

    await user.click(press('Pregledano'))
    expect(press('Sledeće za pregled: 2. Categories')).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(heading()).toHaveValue('Categories')
    expect(says()).toHaveFocus()

    await user.click(press('Pregledano'))
    expect(heading()).toHaveFocus()
    expect(screen.queryByRole('button', { name: /^Sledeće za pregled/ })).toBeNull()
  })

  it('says of the next one that it has no heading, and stays with the only one that waits', async () => {
    const waits = SECTIONS.map((one) => (one.key === 'kraj' ? { ...one, en: { ...one.en, heading: '' }, englishReviewed: false } : one))
    const { user } = await write({ drafts: { [RULEBOOK]: aDraft({ boxes: waits }) } })

    await user.click(press(/^Engleski/))
    await user.click(press('Sledeće za pregled: 5. (bez naslova)'))
    expect(await text()).toHaveTextContent('The rulebook is in force once published.')
    await user.click(press('Sledeće za pregled (1)'))
    expect(await text()).toHaveTextContent('The rulebook is in force once published.')
    expect(screen.getByText(/^Engleski ove sekcije još nije pregledan/)).toHaveFocus()
  })

  it('says of an English typed before its Serbian that nobody has read it, in the very save that carries both', async () => {
    const { user } = await write({ drafts: { [RULEBOOK]: aDraft() } })

    await user.click(open('4. Nagrade'))
    await user.click(press(/^Engleski/))
    await typeText(user, ' Yes.')
    await user.click(press('Srpski'))
    await user.type(heading(), '!')
    await waitFor(() => expect(saves()).toHaveLength(1))
    expect(sectionSent('nagrade')).toMatchObject({ sr: { heading: 'Nagrade!' }, en: { body: 'Awards are given in January. Yes.' }, englishRead: 'no' })
    await saved()
    expect(kept().englishReviewed).toBe(false)
    expect(names()[3]).toContain('za pregled')
  })

  /** Another person's draft in the way, which could not be read at first, and is slow to come when it is asked for again. */
  async function readingAnother() {
    const out = held()
    let reads = 0
    const drawn = await write({
      drafts: { [RULEBOOK]: aDraft() },
      answering: (path, init) => {
        if (init?.method === 'PUT' && reads === 0) {
          pages().drafts[RULEBOOK] = aDraft({ revision: 12, savedBy: 'Žarko Šarić' })
          reads = 1

          return null
        }

        if (reads > 0 && init?.method === undefined && path.endsWith('/draft?as=boxes')) {
          reads += 1

          return reads === 2 ? answeredWith(502) : reads === 3 ? out.answer : null
        }

        return null
      },
    })
    const says = 'Čita se sačuvani nacrt. Ako nastaviš da pišeš ili pritisneš drugo dugme, ostaje tvoj tekst.'

    await drawn.user.type(title(), ' MOJE')
    await drawn.user.click(await screen.findByRole('button', { name: 'Učitaj sačuvano' }))
    expect(await screen.findByText(says)).toBeVisible()
    expect(screen.queryByText(/a portal trenutno ne može da pročita/)).toBeNull()
    expect(press('Učitaj sačuvano')).toHaveAttribute('aria-disabled', 'true')
    await drawn.user.click(press('Učitaj sačuvano'))
    expect(reads).toBe(3)

    return { ...drawn, says, comes: (answer = saidBy(aDraft({ revision: 12, savedBy: 'Žarko Šarić' }))) => out.letGo(answer) }
  }

  it('loads what he asked for where he waits for it, and says that it is being read', async () => {
    const { says, comes } = await readingAnother()

    await comes()
    await waitFor(() => expect(title()).toHaveValue(TITLE.sr))
    expect(title()).toHaveFocus()
    expect(screen.queryByText(says)).toBeNull()
  })

  it('says again that it cannot be read, and offers both, where it could not be', async () => {
    const { says, comes } = await readingAnother()

    await comes(answeredWith(502))
    expect(await screen.findByText(/a portal trenutno ne može da pročita/)).toBeVisible()
    expect(screen.queryByText(says)).toBeNull()
    expect(press('Učitaj sačuvano')).toHaveAttribute('aria-disabled', 'false')
    expect(title()).toHaveValue(`${TITLE.sr} MOJE`)
  })

  it('does not load it over what he typed meanwhile, and leaves him where he types', async () => {
    const { user, says, comes } = await readingAnother()

    await user.click(open('2. Kategorije'))
    await user.type(heading(), ' NOVO')
    expect(screen.queryByText(says)).toBeNull()
    expect(press('Učitaj sačuvano')).toHaveAttribute('aria-disabled', 'false')
    await comes()
    expect(heading()).toHaveValue('Kategorije NOVO')
    expect(heading()).toHaveFocus()
    expect(title()).toHaveValue(`${TITLE.sr} MOJE`)
    expect(press('Sačuvaj moj tekst')).toBeVisible()
  })

  /** Everything of the window that is pressed or chosen, but for the one that loads: read from what is drawn, so a button that
   *  comes tomorrow is in it. */
  const everythingPressed = () => [
    ...must(screen.getByRole('dialog', { name: TITLE_OF_IT }), 'the window').querySelectorAll<HTMLElement>('button, select, summary'),
  ].filter((one) => one.textContent !== 'Učitaj sačuvano')
  const PARTS = 6

  it.each(Array.from({ length: PARTS }, (_, part) => part))('keeps his words where any button or choice of the window comes after it (part %i)', async (part) => {
    let nth = part
    let all = PARTS

    for (; nth < all; nth += PARTS) {
      const { user, comes } = await readingAnother()
      const every = everythingPressed()
      const one = at(every, nth)
      const what = `${String(nth)} ${one.tagName} ${one.getAttribute('aria-label') ?? one.textContent}`

      all = every.length
      expect(all).toBeGreaterThan(20)

      if (one instanceof HTMLSelectElement) {
        /* Chosen with the arrows, where nothing is clicked. */
        fireEvent.change(one, { target: { value: at([...one.options].filter((each) => !each.selected), 0).value } })
      } else {
        await user.click(one)
      }

      await comes()
      await later(20)

      const serbian = within(screen.getByRole('dialog', { name: TITLE_OF_IT, hidden: true })).getByRole('button', { name: 'Srpski', hidden: true })

      act(() => serbian.click())
      expect(screen.getByLabelText('Naslov strane'), what).toHaveValue(`${TITLE.sr} MOJE`)
      cleanup()
      pages().stop()
      clearResourceCache()
    }
  })

  it('keeps his words where he asks to close with the key, and stays', async () => {
    const { user, comes } = await readingAnother()

    await user.keyboard('{Escape}')
    await comes()
    await user.click(await screen.findByRole('button', { name: 'Nastavi sa izmenom' }))
    expect(title()).toHaveValue(`${TITLE.sr} MOJE`)
    expect(press('Sačuvaj moj tekst')).toBeVisible()
  })

  it('does not load it over the other choice he made meanwhile', async () => {
    const { user, comes } = await readingAnother()

    await user.click(press('Sačuvaj moj tekst'))
    await comes()
    await later(50)
    expect(title()).toHaveValue(`${TITLE.sr} MOJE`)
  })

  it('keeps the English locked while a proposal is on its way, also after a look at the Serbian, and takes it then', async () => {
    const { user, letGo } = await waiting()

    await user.click(press('Predloži prevod'))
    await waitFor(() => expect(asked()).toHaveLength(1))
    await user.click(press('Srpski'))
    await user.click(press(/^Engleski/))
    expect(heading()).toHaveAttribute('readonly')
    expect(await text()).toHaveAttribute('contenteditable', 'false')
    expect(screen.getByText('Predlog prevoda se čeka…')).toBeVisible()

    await letGo()
    await waitFor(async () => expect(await text()).toHaveTextContent('Awards are given in February.'))

    /* And what he can do about it is there after another look. */
    await user.click(press('Srpski'))
    await user.click(press(/^Engleski/))
    expect(screen.getByText('Šta se menja u engleskom (1)')).toBeVisible()
    await user.click(press('Ostavi stari engleski'))
    await waitFor(async () => expect(await text()).toHaveTextContent(BY_HAND))
  })

  it('keeps „Ostavi stari engleski” waiting too, while a second proposal is on its way over the first', async () => {
    const second = held()
    let times = 0
    const { user, letGo } = await waiting({}, (path) => (path.endsWith('/translated?as=boxes') ? second.answer : null), () => (times += 1) > 1)

    await user.click(press('Predloži prevod'))
    await waitFor(() => expect(asked()).toHaveLength(1))
    await letGo()
    await user.click(await screen.findByRole('button', { name: 'Srpski' }))
    await user.type(await text(), 'X')
    await user.click(press(/^Engleski/))
    await user.click(press('Predloži prevod'))
    await waitFor(() => expect(asked()).toHaveLength(2))
    expect(press('Ostavi stari engleski')).toHaveAttribute('aria-disabled', 'true')
    await user.click(press('Ostavi stari engleski'))
    expect(await text()).toHaveTextContent('Awards are given in February.')
    expect(press('Ostavi stari engleski')).toBeVisible()

    await second.letGo(saidBy({ ...PROPOSED, en: { ...PROPOSED.en, body: 'Awards are given in February, X.' } }))
    await waitFor(async () => expect(await text()).toHaveTextContent('Awards are given in February, X.'))
    await user.click(press('Ostavi stari engleski'))
    await waitFor(async () => expect(await text()).toHaveTextContent(BY_HAND))
  })

  const LATE = 'U međuvremenu je ovaj tekst promenjen, učitan drugi nacrt ili otvoren pregled, pa predlog prevoda nije upisan. Ako ti i dalje treba, zatraži ga ponovo.'

  it('puts no proposal over a section whose Serbian went on, and says so', async () => {
    const { user, letGo } = await waiting()

    await user.click(press('Predloži prevod'))
    await waitFor(() => expect(asked()).toHaveLength(1))
    await user.click(press('Srpski'))
    await user.type(heading(), '!')
    await letGo()
    await user.click(press(/^Engleski/))
    expect(await screen.findByText(LATE)).toBeVisible()
    expect(await text()).toHaveTextContent(BY_HAND)
    expect(press('Predloži prevod')).toHaveAttribute('aria-disabled', 'false')
  })

  it('puts no proposal over the draft of another that he loaded', async () => {
    const his = aDraft({ revision: 12, savedBy: 'Žarko Šarić', boxes: STALE.map((one) => (one.key === 'nagrade' ? { ...one, en: { ...one.en, body: 'Her careful English.' } } : one)) })
    const { user, letGo } = await waiting({}, another(his))

    await user.click(press('Predloži prevod'))
    await waitFor(() => expect(asked()).toHaveLength(1))
    await user.type(title(), '!')
    await user.click(await screen.findByRole('button', { name: 'Učitaj sačuvano' }))
    await waitFor(async () => expect(await text()).toHaveTextContent('Her careful English.'))
    expect(title()).toHaveFocus()
    await letGo()
    expect(screen.getByText(LATE)).toBeVisible()
    await later(SAVES_AFTER + 300)
    expect(await text()).toHaveTextContent('Her careful English.')
    expect(kept().en.body).toBe('Her careful English.')

    /* What he writes next goes over HER draft, and not over his own from before. */
    await user.type(title(), '?')
    await waitFor(() => expect(saves()).toHaveLength(2))
    expect(lastSave()).toMatchObject({ revision: 12, title: { en: `${TITLE.en}?` } })
    expect(sectionSent('nagrade')).toMatchObject({ en: { body: 'Her careful English.' } })
  })

  it('puts no proposal over a section he took back to its version, and leaves none standing there', async () => {
    const { user, letGo } = await waiting()

    await user.click(press('Predloži prevod'))
    await waitFor(() => expect(asked()).toHaveLength(1))
    await user.click(press('Vrati sekciju na Verziju 2'))
    await user.click(press('Vrati'))
    await letGo()
    await saved()
    expect(sectionSent('nagrade')).toEqual(AS_PUBLISHED)
    expect(await text()).toHaveTextContent('Awards are given in January.')
    expect(screen.queryByText(/^Ovo je predlog/)).toBeNull()
  })

  it('is no proposal any more once the section was taken back over it', async () => {
    const { user, letGo } = await waiting()

    await user.click(press('Predloži prevod'))
    await letGo()
    await screen.findByRole('button', { name: 'Ostavi stari engleski' })
    await user.click(press('Vrati sekciju na Verziju 2'))
    await user.click(press('Vrati'))
    expect(screen.queryByRole('button', { name: 'Ostavi stari engleski' })).toBeNull()
    expect(screen.queryByText(/^Ovo je predlog/)).toBeNull()
  })

  it('writes nothing once the window is closed', async () => {
    const { user, letGo } = await waiting()

    await user.click(press('Predloži prevod'))
    await waitFor(() => expect(asked()).toHaveLength(1))
    await user.click(press('Zatvori'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await letGo()
    await later(SAVES_AFTER + 300)
    expect(saves()).toEqual([])
  })

  it('changes nothing under the look at the draft', async () => {
    const { user, letGo } = await waiting()

    await user.click(press('Predloži prevod'))
    await waitFor(() => expect(asked()).toHaveLength(1))
    await user.click(press('Pregledaj i objavi'))
    await screen.findByRole('dialog', { name: /^Pregled i razlike/ })
    await letGo()
    await later(SAVES_AFTER + 300)
    expect(saves()).toEqual([])
    await user.click(press('Nazad na uređivanje'))
    expect(screen.getByText(LATE)).toBeVisible()
  })

  it('goes on asking whose words stay where it was found by a comparison, until he says', async () => {
    const { user } = await write({ drafts: { [RULEBOOK]: aDraft({ basedOn: 1, latest: 2 }) }, answering: another(aDraft({ revision: 12, basedOn: 1, latest: 2, savedBy: 'Žarko Šarić' })) })

    await user.click(press('Pregledaj i objavi'))
    await user.click(await screen.findByRole('button', { name: 'Uporedi sa Verzijom 2' }))
    expect(await screen.findByText(/^Nacrt je u međuvremenu sačuvan/)).toBeVisible()

    await user.click(press('Pregledaj i objavi'))
    await waitFor(() => expect(must(document.getElementById('page-said'), 'the reason')).toHaveFocus())
    expect(screen.queryByRole('dialog', { name: /^Pregled i razlike/ })).toBeNull()
    expect(screen.getByText(/^Nacrt je u međuvremenu sačuvan/)).toBeVisible()

    await user.type(title(), '!')
    await user.click(press('Sačuvaj moj tekst'))
    await waitFor(() => expect(saves()).toHaveLength(2))
    expect(lastSave()).toMatchObject({ revision: 12, title: { sr: 'Pravilnik lige!' } })
  })

  it('has a section open after a draft without the one that was open is loaded', async () => {
    const { user } = await write({ drafts: { [RULEBOOK]: aDraft() }, answering: another(aDraft({ revision: 12, savedBy: 'Žarko Šarić', boxes: SECTIONS.filter((one) => one.key !== 'nagrade') })) })

    await user.click(open('4. Nagrade'))
    await user.type(title(), '!')
    await user.click(await screen.findByRole('button', { name: 'Učitaj sačuvano' }))
    await waitFor(() => expect(heading()).toHaveValue('Opšte odredbe'))
    expect(selectElement(screen.getByRole('combobox', { name: 'Otvorena sekcija' }))).toHaveValue('uvod')
  })

  it('takes a section back to the version the draft was begun from, and not to the latest', async () => {
    const texts = {
      1: withOne('nagrade', (was) => ({ ...was, sr: { ...was.sr, body: 'Iz prve verzije.' } })),
      2: withOne('nagrade', (was) => ({ ...was, sr: { ...was.sr, body: 'Iz druge verzije.' } })),
    }
    const { user } = await write({ texts, drafts: { [RULEBOOK]: aDraft({ basedOn: 1, latest: 2, boxes: STALE, changes: CHANGES }) } })

    await user.click(open('4. Nagrade'))
    await user.click(await screen.findByRole('button', { name: 'Vrati sekciju na Verziju 1' }))
    await user.click(press('Vrati'))
    await waitFor(async () => expect(await text()).toHaveTextContent('Iz prve verzije.'))
  })

  it('moves the focus to what is said of the proposal, where a second Enter throws nothing away', async () => {
    const { user, letGo } = await waiting()

    act(() => press('Predloži prevod').focus())
    await user.keyboard('{Enter}')
    await letGo()
    await waitFor(() => expect(must(document.getElementById('page-proposal'), 'what is said of it')).toHaveFocus())
    expect(document.activeElement).toHaveTextContent(/^Ovo je predlog/)
    await user.keyboard('{Enter}')
    expect(await text()).toHaveTextContent('Awards are given in February.')
    expect(press('Ostavi stari engleski')).toBeVisible()
  })
})
