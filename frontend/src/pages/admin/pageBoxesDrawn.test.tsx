import { act, cleanup, configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import axe from 'axe-core'
import { clearResourceCache } from '../../data/client'
import { at, inputElement, must, selectElement } from '../../test/at'
import { ARTICLES, aDraft, anArticle, aPage, noDraft, pagesOnTheServer, POLICY, PRESIDENT, RULEBOOK, SECTIONS, THE_DAY, TITLE, writesOf, type Pages } from '../../test/pagesOnTheServer'
import { renderAt } from '../../test/render'
import { refused } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import type { Box } from './pageAnswers'

/**
 * A PAGE IN BOXES, DRAWN AND WORKED (owner, 25.12.2026: „Zašto ovi dokumenti nisu razbijeni tako da članovi imaju svoje
 * boksove za tekst? Članovi treba da se podrazumevaju po naslovima i numerišu redom zavisno od toga gde je šta dodato”). What
 * the numbers are is held by `pageBoxes.test.ts`; here, that the window draws them, says what every act does to them, before
 * it or after, and sends what the writer did and nothing else.
 *
 * <p>The page is `ARTICLES`: 1. Opšte odredbe (Član 1 and 2), 2. Članarina (Član 3, 4 and 5), 3. Završne odredbe (Član 6).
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

async function write(more: Partial<Pages> = {}, slug = RULEBOOK) {
  const kept = pagesOnTheServer({ pages: [aPage(slug)], texts: { 2: [...ARTICLES] }, ...more })

  kept.answering = more.answering ?? kept.answering
  kept.saysOf = more.saysOf ?? kept.saysOf
  server = kept

  const user = setupUser()
  const drawn = renderAt('/sr/administracija/strane', 'superadmin', null, undefined, THE_DAY)

  await user.click(await screen.findByRole('button', { name: TITLE.sr }))

  const window = await screen.findByRole('dialog', { name: `Uređivanje: ${TITLE.sr}` })

  await within(window).findByRole('textbox', { name: 'Naslov strane' })

  return { user, window, ...drawn }
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const list = () => screen.getByRole('region', { name: 'Sekcije i članovi' })
const names = () => within(list()).getAllByRole('listitem').map((one) => must(one.querySelector('.page-editor__name'), 'a name').textContent)
const inTheList = (name: string) => within(list()).getByRole('button', { name: new RegExp(`^${name.replace('.', '\\.')}`) })
/** The name with the blank between its pieces or without: jsdom leaves it out where a browser reads it. */
const spaced = (name: string) => new RegExp(`^${name.replaceAll('.', '\\.').replaceAll(' ', '\\s*')}$`)
/** The heading that is written: „Član 4.” is read before what the box is. */
const heading = (name: string) => inputElement(screen.getByRole('textbox', { name: spaced(name) }))
const closed = () => screen.getAllByRole('article').map((one) => within(one).getByRole('heading').textContent)
const text = () => screen.findByRole('textbox', { name: /^(Tekst|Uvodni tekst) / })
const said = () => must(document.querySelector('.page-moved'), 'what was done').textContent
const saves = () => writesOf(pages().asked, 'PUT')
const sent = (): Record<string, unknown>[] => {
  const boxes = must(saves().at(-1), 'a save').sent.boxes

  return (Array.isArray(boxes) ? boxes : []).map((one: unknown) => Object.fromEntries(Object.entries(Object(one))))
}
const order = () => sent().map((one) => one.key)
const saved = () => screen.findByText(/^Nacrt je sačuvan 10\.02\.2027/)
/** What the window says will be. */
const says = (window: HTMLElement) => within(window).getAllByRole('status').map((one) => one.textContent).join('').trim()
const asks = (name: string | RegExp) => screen.findByRole('dialog', { name })

/** The cursor after the last letter of the text that is open, with these words typed. */
async function typeText(user: ReturnType<typeof setupUser>, words: string): Promise<void> {
  const box = await text()
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT)
  let last: Node | null = null

  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    last = node
  }

  const range = document.createRange()

  range.setStart(last ?? must(box.querySelector('p'), 'a paragraph'), last?.textContent?.length ?? 0)
  act(() => {
    box.focus()
    document.getSelection()?.removeAllRanges()
    document.getSelection()?.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
  })
  await user.keyboard(words)
}

describe('the page in its boxes', () => {
  it('comes up at its top, and brings a box that opens later into sight with its row', async () => {
    const shown: string[] = []

    /* jsdom scrolls nothing and has no such function. */
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: Element) {
        shown.push(this.textContent.slice(0, 12))
      },
    })

    try {
      const { user } = await write()

      expect(shown).toEqual([])
      await user.click(inTheList('2. Članarina'))
      expect(shown).toHaveLength(2)
      await user.click(inTheList('1. Opšte odredbe'))
      expect(shown).toHaveLength(4)
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    }
  })

  it('opens a section with all of its articles, and beside it the list with the numbers of every other', async () => {
    const { user, window } = await write()

    expect(names()).toEqual(['1. Opšte odredbe', '1. Liga', '2. Sezona', '2. Članarina', '3. Završne odredbe'])
    expect(inTheList('2. Članarina')).toHaveTextContent('Članovi: 3–5')
    expect(inTheList('3. Završne')).toHaveTextContent('Član: 6')
    expect(inTheList('1. Opšte')).toHaveAttribute('aria-expanded', 'true')
    expect(inTheList('2. Članarina')).toHaveAttribute('aria-expanded', 'false')
    expect(closed()).toEqual(['Član 1. Liga', 'Član 2. Sezona'])

    /* A section that says nothing before its articles opens the first of them, and only its own are drawn. */
    await user.click(inTheList('2. Članarina'))
    expect(names()).toEqual(['1. Opšte odredbe', '2. Članarina', '3. Cena i rokovi', '4. Povraćaj', '5. Šta članstvo donosi', '3. Završne odredbe'])
    expect(heading('Član 3. Naslov člana')).toHaveValue('Cena i rokovi')
    expect(heading('2. Naslov sekcije')).toHaveValue('Članarina')
    expect(closed()).toEqual(['Član 4. Povraćaj', 'Član 5. Šta članstvo donosi'])

    await user.click(inTheList('5. Šta'))
    expect(inTheList('5. Šta')).toHaveAttribute('aria-current', 'true')
    expect(heading('Član 5. Naslov člana')).toHaveValue('Šta članstvo donosi')
    expect(await text()).toHaveTextContent('Pravo rangiranja po Članu 2 i majica.')

    /* Looking is not writing. */
    expect(saves()).toEqual([])
    expect((await axe.run(window, { rules: { 'color-contrast': { enabled: false } } })).violations).toEqual([])
  })

  it('leads from a number in a closed box to the article it is of, and says its name', async () => {
    const { user } = await write()

    await user.click(inTheList('2. Članarina'))
    await user.click(within(at(screen.getAllByRole('article'), 1)).getByRole('button', { name: 'Član 2. Sezona' }))
    expect(heading('Član 2. Naslov člana')).toHaveValue('Sezona')
    expect(heading('Član 2. Naslov člana')).toHaveFocus()
    expect(names()).toContain('1. Liga')
  })

  it('opens a closed box by its button, with the focus in its heading, and says the names in the language that is written', async () => {
    const { user } = await write()

    await user.click(inTheList('2. Članarina'))
    await user.click(button('Izmeni: Član 5. Šta članstvo donosi'))
    expect(heading('Član 5. Naslov člana')).toHaveFocus()

    await user.click(button('Engleski'))
    expect(names()).toContain('5. What it brings')
    expect(closed()).toEqual(['Article 3. Price and deadlines', 'Article 4. Refunds'])
    expect(heading('Article 5. Naslov člana')).toHaveValue('What it brings')
  })

  it('writes what a section says before its articles only where he asks for it, and keeps the box while it is empty', async () => {
    const { user } = await write()

    await user.click(inTheList('3. Završne'))
    await user.click(button('Dodaj uvodni tekst sekcije'))
    expect(document.getElementById('page-text-label')).toHaveFocus()
    await typeText(user, 'Na kraju.')
    await saved()
    expect(sent().find((one) => one.key === 'kraj')).toMatchObject({ level: 'section', sr: { heading: 'Završne odredbe', body: 'Na kraju.' } })

    await user.keyboard('{Control>}a{/Control}{Backspace}')
    expect((await text()).textContent).toBe('')
    expect(screen.queryByRole('button', { name: 'Dodaj uvodni tekst sekcije' })).toBeNull()

    /* Nothing stands in it, and still its English heading waits to be read, so in English it has a box that leads there. */
    await user.click(inTheList('6. '))
    expect(screen.queryAllByRole('article')).toEqual([])
    await user.click(button('Engleski'))
    expect(closed()).toEqual(['Naslov sekcije · engleski za pregled'])
    await user.click(button('Izmeni: Naslov sekcije'))
    expect(screen.getByText(/^Engleski ove sekcije još nije pregledan\./)).toBeVisible()
    await user.click(button('Srpski'))

    /* A closed one says what stands in it, and leads to it. */
    await user.click(inTheList('1. Opšte'))
    await user.click(inTheList('2. Sezona'))
    expect(closed()).toEqual(['Uvodni tekst sekcije', 'Član 1. Liga'])
    await user.click(button('Izmeni: Uvodni tekst sekcije'))
    expect(await text()).toHaveTextContent('Pravilnik uređuje takmičenje.')
  })

  it('offers the intro of the section that is open by itself, and of one with no article', async () => {
    const { user } = await write({ drafts: { [RULEBOOK]: noDraft({ boxes: ARTICLES.filter((one) => one.key !== 'c6') }) } })

    await user.click(inTheList('3. Završne'))
    expect(heading('3. Naslov sekcije')).toHaveValue('Završne odredbe')
    expect(inTheList('3. Završne')).toHaveAttribute('aria-expanded', 'false')
    await user.click(button('Dodaj uvodni tekst sekcije'))
    expect(await text()).toBeVisible()
  })

  it('is signed by the portal under the last section, in the language that is written', async () => {
    const { user } = await write()

    expect(screen.queryByText('Sportsko udruženje BTL')).toBeNull()
    await user.click(inTheList('3. Završne'))
    expect(screen.getByText('Sportsko udruženje BTL')).toBeVisible()
    expect(screen.getByText('Potpis dodaje portal, na oba jezika.')).toBeVisible()
    await user.click(button('Engleski'))
    expect(screen.getByText('BTL sports association')).toHaveAttribute('lang', 'en')
  })

  it('reaches every article of the page by one choice on a telephone', async () => {
    const { user } = await write()
    const row = () => selectElement(screen.getByRole('combobox', { name: 'Otvorena sekcija' }))

    expect([...row().options].map((one) => one.text.trim())).toEqual([
      '1. Opšte odredbe · 1–2',
      'Član 1. Liga',
      'Član 2. Sezona',
      '2. Članarina · 3–5',
      'Član 3. Cena i rokovi',
      'Član 4. Povraćaj',
      'Član 5. Šta članstvo donosi',
      '3. Završne odredbe · 6',
      'Član 6. Tumačenje',
    ])
    await user.selectOptions(row(), 'c4')
    expect(heading('Član 4. Naslov člana')).toHaveValue('Povraćaj')
    expect(row()).toHaveValue('clanarina')
    await user.selectOptions(row(), 'kraj')
    expect(heading('Član 6. Naslov člana')).toHaveValue('Tumačenje')
    await user.click(button('Prethodna sekcija'))
    expect(heading('Član 3. Naslov člana')).toHaveValue('Cena i rokovi')
  })
})

describe('an article that is added', () => {
  it('stands exactly where he pressed, takes the number of that place, and the others are said to have moved', async () => {
    const { user } = await write()

    await user.click(inTheList('2. Članarina'))
    /* Before the first, between every two and after the last. */
    expect(screen.getAllByRole('button', { name: /^Dodaj član ovde/ }).map((one) => one.getAttribute('aria-label'))).toEqual([
      'Dodaj član ovde, na početak',
      'Dodaj član ovde, posle: Član 3. Cena i rokovi',
      'Dodaj član ovde, posle: Član 4. Povraćaj',
      'Dodaj član ovde, posle: Član 5. Šta članstvo donosi',
    ])
    await user.click(button('Dodaj član ovde, posle: Član 3. Cena i rokovi'))

    expect(heading('Član 4. Naslov člana')).toHaveValue('')
    expect(heading('Član 4. Naslov člana')).toHaveFocus()
    expect(names().slice(1, 6)).toEqual(['2. Članarina', '3. Cena i rokovi', '4. (bez naslova) · nov · engleski za pregled', '5. Povraćaj', '6. Šta članstvo donosi'])
    /* The new one is not among the ones that moved, and the place that is in English alone is said so. */
    expect(said()).toBe('Dodat je Član 4. Članovi od 4 do 6 su sada od 5 do 7. Pozivanja sa novim brojem: 0, a na engleskom 1. Poništi')
    expect(screen.getByText('Dodat je Član 4.', { selector: '[role=status]' })).toBeInTheDocument()

    await user.keyboard('Zamrzavanje')
    await saved()
    expect(order()).toEqual(['uvod', 'c1', 'c2', 'clanarina', 'c3', sent()[5]?.key, 'c4', 'c5', 'kraj', 'c6'])
    expect(sent()[5]).toMatchObject({ level: 'article', sr: { heading: 'Zamrzavanje', body: '' }, englishRead: 'no' })
    /* The text of what refers to one that moved is not touched. */
    expect(sent().find((one) => one.key === 'c5')).toMatchObject({ en: { body: 'Ranking under Article [[#c2]], and Article [[#c4]].' }, englishRead: 'no' })
    expect(within(must(document.querySelector<HTMLElement>('.page-moved'), 'what was done')).queryByRole('button')).toBeNull()
  })

  it('after the last of a section is in that section and not in the next, and before the first is its first', async () => {
    const { user } = await write()

    await user.click(inTheList('2. Članarina'))
    await user.click(button('Dodaj član ovde, posle: Član 5. Šta članstvo donosi'))
    expect(heading('Član 6. Naslov člana')).toHaveFocus()
    expect(names().slice(1)).toEqual(['2. Članarina', '3. Cena i rokovi', '4. Povraćaj', '5. Šta članstvo donosi', '6. (bez naslova) · nov · engleski za pregled', '3. Završne odredbe'])
    expect(said()).toContain('Član 6 je sada Član 7.')

    await user.click(button('Dodaj član ovde, na početak'))
    expect(heading('Član 3. Naslov člana')).toHaveFocus()
    expect(heading('Član 3. Naslov člana')).toHaveValue('')
  })

  it('is asked about before it is taken back, once the text refers to it', async () => {
    const { user } = await write()

    await user.click(inTheList('2. Članarina'))
    await user.click(button('Dodaj član ovde, na početak'))
    await user.click(inTheList('4. Cena'))
    await user.click(button('Pozovi se na član'))
    await user.click(within(screen.getByRole('dialog', { name: 'Pozovi se na član' })).getByRole('button', { name: /^3\./ }))
    await user.click(inTheList('3. \\(bez'))
    await user.click(button('Poništi'))

    const question = await asks(/^Obriši: Član 3\./)

    expect(question).toHaveTextContent('Na ovaj član se tekst poziva na 1 mestu')
    await user.click(within(question).getByRole('button', { name: 'Odustani' }))
    expect(names()).toContain('3. (bez naslova) · nov · engleski za pregled')
  })

  it('goes away again by one press while it is empty, and what was open is open again', async () => {
    const { user } = await write()

    await user.click(inTheList('2. Članarina'))
    await user.click(inTheList('5. Šta'))
    await user.click(button('Dodaj član ovde, na početak'))
    await user.click(button('Poništi'))
    expect(heading('Član 5. Naslov člana')).toHaveValue('Šta članstvo donosi')
    expect(heading('Član 5. Naslov člana')).toHaveFocus()
    expect(document.querySelector('.page-moved')).toBeNull()
    expect(screen.getByText('Poništeno.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText(/se čuva/)).toBeNull())
    expect(names()).toHaveLength(6)
  })

  it('may be a whole section, at the end of the page, whose articles are added the same way', async () => {
    const { user } = await write()

    await user.click(button('Dodaj sekciju'))
    expect(heading('4. Naslov sekcije')).toHaveFocus()
    expect(said()).toBe('Dodata je sekcija 4.  Poništi')
    await user.keyboard('Prilozi')
    await user.click(button('Dodaj član ovde, na početak'))
    await user.keyboard('Obrasci')
    await saved()
    expect(sent().slice(-2)).toMatchObject([
      { level: 'section', sr: { heading: 'Prilozi' } },
      { level: 'article', sr: { heading: 'Obrasci' } },
    ])
    expect(inTheList('4. Prilozi')).toHaveTextContent('Član: 7')
  })
})

describe('a box that is moved', () => {
  it('steps among the articles of its section and never into another one', async () => {
    const { user } = await write()

    await user.click(inTheList('2. Članarina'))
    expect(button('Pomeri gore: Član 3. Cena i rokovi')).toHaveAttribute('aria-disabled', 'true')
    await user.click(button('Pomeri gore: Član 3. Cena i rokovi'))
    expect(document.querySelector('.page-moved')).toBeNull()

    await user.click(button('Pomeri dole: Član 3. Cena i rokovi'))
    expect(button('Pomeri dole: Član 4. Cena i rokovi')).toHaveFocus()
    expect(said()).toBe('Premešten je Član 4. Cena i rokovi. Član 3 je sada Član 4. Član 4 je sada Član 3. Pozivanja sa novim brojem: 0, a na engleskom 1. Poništi')
    await user.click(button('Pomeri dole: Član 4. Cena i rokovi'))
    expect(button('Pomeri dole: Član 5. Cena i rokovi')).toHaveAttribute('aria-disabled', 'true')
    await user.click(button('Pomeri dole: Član 5. Cena i rokovi'))
    await saved()
    expect(order()).toEqual(['uvod', 'c1', 'c2', 'clanarina', 'c4', 'c5', 'c3', 'kraj', 'c6'])

    /* The last step alone is taken back. */
    await user.click(button('Poništi'))
    await waitFor(() => expect(order()).toEqual(['uvod', 'c1', 'c2', 'clanarina', 'c4', 'c3', 'c5', 'kraj', 'c6']))
  })

  it('goes to another section by the window, which says its number and what becomes of the others before he presses', async () => {
    const { user } = await write()

    await user.click(inTheList('2. Članarina'))
    await user.click(inTheList('4. Povraćaj'))
    await user.click(button('Premesti u drugu sekciju'))

    const window = await asks('Premesti: Član 4. Povraćaj')
    const section = selectElement(within(window).getByRole('combobox', { name: 'Sekcija' }))
    const place = selectElement(within(window).getByRole('combobox', { name: 'Mesto' }))
    const outcome = () => says(window)

    /* It begins at where the article is, and there is nothing to be done there. */
    expect(section).toHaveValue('clanarina')
    expect(place).toHaveValue('c3')
    expect(outcome()).toBe('Član je već na tom mestu.')
    await user.click(within(window).getByRole('button', { name: 'Premesti' }))
    expect(saves()).toEqual([])

    await user.click(button('Premesti u drugu sekciju'))

    const again = await asks('Premesti: Član 4. Povraćaj')

    await user.selectOptions(within(again).getByRole('combobox', { name: 'Sekcija' }), 'uvod')
    expect([...selectElement(within(again).getByRole('combobox', { name: 'Mesto' })).options].map((one) => one.text)).toEqual([
      'na početak sekcije',
      'iza člana 1. Liga',
      'iza člana 2. Sezona',
    ])
    await user.selectOptions(within(again).getByRole('combobox', { name: 'Mesto' }), 'c1')
    expect(says(again)).toBe(
      'Biće Član 2. Članovi od 2 do 3 postaju 3 do 4. Pozivanja sa novim brojem: 2, a na engleskom 3.',
    )
    expect(saves()).toEqual([])
    await user.click(within(again).getByRole('button', { name: 'Premesti' }))

    expect(heading('Član 2. Naslov člana')).toHaveValue('Povraćaj')
    expect(heading('Član 2. Naslov člana')).toHaveFocus()
    expect(names()).toEqual(['1. Opšte odredbe', '1. Liga', '2. Povraćaj', '3. Sezona', '2. Članarina', '3. Završne odredbe'])
    await saved()
    expect(order()).toEqual(['uvod', 'c1', 'c4', 'c2', 'clanarina', 'c3', 'c5', 'kraj', 'c6'])

    await user.click(button('Poništi'))
    await waitFor(() => expect(order()).toEqual(ARTICLES.map((one) => one.key)))
    expect(heading('Član 4. Naslov člana')).toHaveValue('Povraćaj')
  })

  it('begins at the start of a section where the article is its first, and may go into one that has none', async () => {
    const boxes = ARTICLES.filter((one) => one.key !== 'c6').map((one): Box => (one.key === 'c2' ? { ...one, sr: { ...one.sr, heading: ' ' } } : one))
    const { user } = await write({ texts: { 2: boxes } })

    await user.click(inTheList('1. Liga'))
    await user.click(button('Premesti u drugu sekciju'))

    const window = await asks('Premesti: Član 1. Liga')
    const place = () => selectElement(within(window).getByRole('combobox', { name: 'Mesto' }))

    expect(place().selectedOptions[0]).toHaveTextContent('na početak sekcije')
    expect([...place().options].map((one) => one.text)).toEqual(['na početak sekcije', 'iza člana 2. (bez naslova)'])
    expect(says(window)).toBe('Član je već na tom mestu.')

    await user.selectOptions(within(window).getByRole('combobox', { name: 'Sekcija' }), 'kraj')
    expect([...place().options].map((one) => one.text)).toEqual(['na početak sekcije'])
    expect(says(window)).toContain('Biće Član 5. Članovi od 2 do 5 postaju 1 do 4.')
    await user.click(within(window).getByRole('button', { name: 'Premesti' }))
    await saved()
    expect(order()).toEqual(['uvod', 'c2', 'clanarina', 'c3', 'c4', 'c5', 'kraj', 'c1'])
  })

  it('is left where it is by „Odustani”', async () => {
    const { user } = await write()

    await user.click(inTheList('2. Sezona'))
    await user.click(button('Premesti u drugu sekciju'))

    const window = await asks('Premesti: Član 2. Sezona')

    await user.selectOptions(within(window).getByRole('combobox', { name: 'Sekcija' }), 'kraj')
    /* Behind the last one there, until he says otherwise. */
    expect(within(window).getByRole('combobox', { name: 'Mesto' })).toHaveValue('c6')
    expect(says(window)).toContain('Biće Član 6.')
    await user.click(within(window).getByRole('button', { name: 'Odustani' }))
    expect(screen.queryByRole('dialog', { name: /^Premesti/ })).toBeNull()
    expect(names()).toContain('2. Sezona')
    expect(saves()).toEqual([])
  })

  it('takes its articles with it where it is a section', async () => {
    const { user } = await write()

    await user.click(inTheList('2. Članarina'))
    await user.click(button('Pomeri gore: 2. Članarina'))
    expect(button('Pomeri gore: 1. Članarina')).toHaveFocus()
    expect(names()).toEqual(['1. Članarina', '1. Cena i rokovi', '2. Povraćaj', '3. Šta članstvo donosi', '2. Opšte odredbe', '3. Završne odredbe'])
    await saved()
    expect(order()).toEqual(['clanarina', 'c3', 'c4', 'c5', 'uvod', 'c1', 'c2', 'kraj', 'c6'])
  })
})

describe('a box that is deleted', () => {
  it('names every place that refers to it, in both languages, before he presses', async () => {
    const { user } = await write()

    await user.click(inTheList('2. Sezona'))
    await user.click(button('Obriši član'))

    const window = await asks('Obriši: Član 2. Sezona?')

    expect(window).toHaveTextContent('Na ovaj član se tekst poziva na 2 mesta:')
    expect(within(window).getAllByRole('listitem').map((one) => one.textContent)).toEqual([
      'Član 3. Cena i rokovi: "Rok je po Članu 2."',
      'Član 5. Šta članstvo donosi: "Pravo rangiranja po Članu 2 i majica."',
    ])
    expect(window).toHaveTextContent('Na engleskom su to ista mesta.')
    expect(window).toHaveTextContent('Posle brisanja ta mesta ostaju obeležena crveno, i nacrt ne može da se objavi dok ih ne ispraviš. Važeći tekst se ne menja dok ne objaviš.')
    await user.click(within(window).getByRole('button', { name: 'Obriši član' }))

    /* The one before it, for it was the last of its section. */
    expect(heading('Član 1. Naslov člana')).toHaveValue('Liga')
    expect(heading('Član 1. Naslov člana')).toHaveFocus()
    expect(said()).toBe('Obrisan je Član 2. Sezona. Članovi od 3 do 6 su sada od 2 do 5. Pozivanja sa novim brojem: 0, a na engleskom 1. Poništi')
    expect(names()).toContain('2. Članarina · poziva se na obrisano')

    await user.click(inTheList('2. Članarina'))
    expect(names()).toContain('4. Šta članstvo donosi · poziva se na obrisano')
    expect(await text()).toHaveTextContent('Rok je po Članu obrisan član.')
    /* A press on it in a closed box opens that box, where another one is chosen. */
    await user.click(button('obrisan član'))
    expect(heading('Član 4. Naslov člana')).toHaveFocus()
    await saved()
    expect(order()).not.toContain('c2')
  })

  it('is said by the English alone where only that refers to it', async () => {
    const { user } = await write()

    await user.click(inTheList('2. Članarina'))
    await user.click(inTheList('4. Povraćaj'))
    await user.click(button('Obriši član'))

    const window = await asks('Obriši: Član 4. Povraćaj?')

    expect(window).toHaveTextContent('Poziva se samo engleski tekst, na 1 mestu:')
    expect(within(window).getAllByRole('listitem').map((one) => one.textContent)).toEqual(['Article 5. What it brings: "Ranking under Article 2, and Article 4."'])
    expect(window).toHaveTextContent('nacrt ne može da se objavi dok ih ne ispraviš')
    expect(window).not.toHaveTextContent('ista mesta')
    await user.click(within(window).getByRole('button', { name: 'Odustani' }))
    expect(names()).toContain('4. Povraćaj')
  })

  it('says each language by itself where they differ', async () => {
    const boxes = ARTICLES.map((one): Box => (one.key === 'c6' ? { ...one, en: { ...one.en, body: 'See Article [[#c2]].' } } : one))
    const { user } = await write({ drafts: { [RULEBOOK]: noDraft({ boxes }) } })

    await user.click(inTheList('2. Sezona'))
    await user.click(button('Obriši član'))

    const window = await asks('Obriši: Član 2. Sezona?')

    expect(window).toHaveTextContent('Na engleskom su to 3 mesta:')
    expect(within(window).getAllByRole('listitem')).toHaveLength(5)
  })

  it('takes its articles with it where it is a section, and says how many and what refers to any of them', async () => {
    const { user } = await write()

    await user.click(inTheList('2. Članarina'))
    await user.click(button('Obriši sekciju'))

    const window = await asks('Obriši: 2. Članarina?')

    expect(window).toHaveTextContent('Sa sekcijom se brišu i 3 člana koja su u njoj.')
    expect(window).toHaveTextContent('Na sekciju i njene članove se ostatak teksta poziva na 1 mestu:')
    expect(within(window).getAllByRole('listitem').map((one) => one.textContent)).toEqual(['Član 6. Tumačenje: "Pravilnik tumači Upravni odbor, vidi sekciju 2."'])
    expect(window).toHaveTextContent('Ovde stoji deo koji portal prikazuje sam. Bez njega nacrt ne može da se objavi.')
    await user.click(within(window).getByRole('button', { name: 'Obriši sekciju' }))

    /* The section that takes its place opens as it is opened from the list. */
    expect(heading('Član 3. Naslov člana')).toHaveValue('Tumačenje')
    expect(said()).toContain('Obrisana je sekcija 2. Članarina. Sekcija 3 je sada sekcija 2. Član 6 je sada Član 3.')
    await saved()
    expect(order()).toEqual(['uvod', 'c1', 'c2', 'kraj', 'c6'])

    /* All of it comes back with one press, with the words it had. */
    await user.click(button('Poništi'))
    await waitFor(() => expect(order()).toEqual(ARTICLES.map((one) => one.key)))
    expect(sent().find((one) => one.key === 'c5')).toMatchObject({ sr: { body: 'Pravo rangiranja po Članu [[#c2]] i majica.' } })
    expect(heading('Član 3. Naslov člana')).toHaveValue('Cena i rokovi')
  })

  it('leaves the section open where it was its only article', async () => {
    const { user } = await write()

    await user.click(inTheList('3. Završne'))
    await user.click(button('Obriši član'))

    const window = await asks('Obriši: Član 6. Tumačenje?')

    expect(window).not.toHaveTextContent('poziva')
    await user.click(within(window).getByRole('button', { name: 'Obriši član' }))
    expect(heading('3. Naslov sekcije')).toHaveFocus()
    await user.click(button('Poništi'))
    expect(heading('Član 6. Naslov člana')).toHaveValue('Tumačenje')
  })

  it('that was the only one of the page is said where the page has none left, and comes back from there', async () => {
    const { user } = await write({ drafts: { [RULEBOOK]: noDraft({ boxes: ARTICLES.slice(0, 1) }) } })

    await user.click(button('Obriši sekciju'))
    await user.click(within(await asks('Obriši: 1. Opšte odredbe?')).getByRole('button', { name: 'Obriši sekciju' }))
    expect(button('Dodaj sekciju')).toHaveFocus()
    expect(screen.queryByRole('region', { name: /^Sekcije/ })).toBeNull()
    await user.click(button('Poništi'))
    expect(heading('1. Naslov sekcije')).toHaveValue('Opšte odredbe')
  })
})

describe('a number typed by hand', () => {
  it('is said the moment it stands in the text, and follows its article by one press', async () => {
    const { user } = await write()

    await user.click(inTheList('2. Sezona'))
    await typeText(user, ' Vidi član 5.')
    expect(await screen.findByText(/^"član 5" je otkucano/)).toBeVisible()
    await user.click(button('Veži za Član 5. Šta članstvo donosi'))
    expect(screen.queryByText(/je otkucano/)).toBeNull()
    expect(document.getElementById('page-text-label')).toHaveFocus()
    expect(await text()).toHaveTextContent('Sezona traje godinu dana. Vidi član 5.')
    await waitFor(() => expect(sent().find((one) => one.key === 'c2')).toMatchObject({ sr: { body: 'Sezona traje godinu dana. Vidi član [[#c5]].' } }))
  })

  it('may stay as it is, and is not asked about again in that box', async () => {
    const { user } = await write()

    await user.click(inTheList('2. Sezona'))
    await typeText(user, ' Vidi član 5 i član 3.')
    await user.click(button('Ostavi kao tekst'))
    /* The next one is another number. */
    expect(await screen.findByText(/^"član 3" je otkucano/)).toBeVisible()
    await user.click(button('Ostavi kao tekst'))
    expect(screen.queryByText(/je otkucano/)).toBeNull()
    await user.click(inTheList('1. Liga'))
    await user.click(inTheList('2. Sezona'))
    expect(screen.queryByText(/je otkucano/)).toBeNull()
    await user.click(inTheList('1. Liga'))
    await typeText(user, ' Vidi član 5.')
    expect(await screen.findByText(/^"član 5" je otkucano/)).toBeVisible()
    await waitFor(() => expect(sent().find((one) => one.key === 'c2')).toMatchObject({ sr: { body: 'Sezona traje godinu dana. Vidi član 5 i član 3.' } }))
  })

  it('that stood in the version is the number of another document, and is not asked about', async () => {
    const boxes = ARTICLES.map((one): Box => (one.key === 'c2' ? { ...one, sr: { ...one.sr, body: 'Po zakonu, član 5.' } } : one))
    const { user } = await write({ texts: { 2: boxes } })

    await user.click(inTheList('2. Sezona'))
    expect(await text()).toHaveTextContent('Po zakonu, član 5.')
    expect(screen.queryByText(/je otkucano/)).toBeNull()
  })

  it('cannot be tied while the translation is awaited', async () => {
    const boxes = ARTICLES.map((one): Box => (one.key === 'c2' ? { ...one, en: { ...one.en, body: 'See Article 5.' }, englishReviewed: false } : one))
    const never = new Promise<Response>(() => undefined)
    const { user } = await write({
      drafts: { [RULEBOOK]: aDraft({ boxes }) },
      answering: (path) => (path.includes('/translated') ? never : null),
    })

    await user.click(inTheList('2. Sezona'))
    await user.click(button('Engleski'))
    expect(await screen.findByText(/^"Article 5" je otkucano/)).toBeVisible()
    await user.click(button('Predloži prevod'))
    expect(button('Veži za Article 5. What it brings')).toHaveAttribute('aria-disabled', 'true')
    await user.click(button('Veži za Article 5. What it brings'))
    expect(await text()).toHaveTextContent('See Article 5.')
    expect(screen.getByText(/^"Article 5" je otkucano/)).toBeVisible()
  })
})

describe('a page without articles', () => {
  it('has all of its sections under one another, a way to add one between every two, and the numbers of sections alone', async () => {
    const { user } = await write({ texts: { 2: [...SECTIONS] } }, POLICY)
    const region = screen.getByRole('region', { name: 'Sekcije' })

    expect(within(region).queryByText(/Brojevi desno/)).toBeNull()
    expect(within(region).getAllByRole('button')[0]).not.toHaveAttribute('aria-expanded')
    expect(closed()).toEqual(['2. Kategorije', '3. Članarina', '4. Nagrade', '5. Završne odredbe'])
    expect(screen.getAllByRole('button', { name: /^Dodaj sekciju ovde/ })).toHaveLength(6)
    expect(screen.queryByRole('button', { name: /^(Dodaj|Obriši|Pozovi se na) član|^Premesti/ })).toBeNull()
    expect(button('Pozovi se na sekciju')).toBeVisible()
    expect(screen.getByText('Sportsko udruženje BTL')).toBeVisible()

    await user.click(button('Dodaj sekciju ovde, posle: 3. Članarina'))
    expect(heading('4. Naslov sekcije')).toHaveFocus()
    expect(said()).toBe('Dodata je sekcija 4. Sekcije od 4 do 5 su sada od 5 do 6.  Poništi')
    await user.keyboard('Nova')
    await saved()
    expect(order().map((key) => (SECTIONS.some((one) => one.key === key) ? key : 'nova'))).toEqual(['uvod', 'uzrast', 'cene', 'nova', 'nagrade', 'kraj'])

    await user.click(button('Dodaj sekciju ovde, na početak'))
    expect(heading('1. Naslov sekcije')).toHaveFocus()
  })

  it('says of a reference to a section that is gone that it was one', async () => {
    const boxes = SECTIONS.map((one): Box => (one.key === 'nagrade' ? { ...one, sr: { ...one.sr, body: 'Vidi sekciju [[#nema]].' } } : one))
    const { user } = await write({ texts: { 2: boxes } }, POLICY)

    await user.click(button('obrisana sekcija'))
    expect(heading('4. Naslov sekcije')).toHaveFocus()
  })

  it('has no numbers, no signature and nothing to refer to on the word of the president', async () => {
    const { user } = await write({ texts: { 2: SECTIONS.slice(0, 2) } }, PRESIDENT)

    expect(closed()).toEqual(['Kategorije'])
    expect(await text()).toBeVisible()
    expect(screen.queryByRole('button', { name: /^Pozovi se/ })).toBeNull()
    expect(screen.queryByText('Sportsko udruženje BTL')).toBeNull()
    await user.click(button('Pomeri dole: Opšte odredbe'))
    expect(said()).toBe('Premeštena je sekcija Opšte odredbe.  Poništi')
    await user.click(button('Dodaj sekciju ovde, na početak'))
    expect(said()).toContain('Dodata je nova sekcija.')
    await user.click(button('Obriši sekciju'))
    await user.click(within(await asks('Obriši: (bez naslova)?')).getByRole('button', { name: 'Obriši sekciju' }))
    expect(said()).toContain('Obrisana je sekcija (bez naslova).')
  })
})

describe('two who write the same page', () => {
  it('opens what there is of it where the other one deleted the article that was open, and forgets what was done to the old order', async () => {
    const { user } = await write({ drafts: { [RULEBOOK]: aDraft({ boxes: [...ARTICLES] }) } })

    await user.click(inTheList('2. Članarina'))
    await user.click(inTheList('4. Povraćaj'))
    /* Another person deletes that very article and saves. */
    pages().drafts[RULEBOOK] = aDraft({ revision: 12, savedBy: 'Dragan Savić', boxes: ARTICLES.filter((one) => one.key !== 'c4') })
    await user.click(button('Pomeri gore: Član 4. Povraćaj'))
    expect(await screen.findByText(/^Nacrt je u međuvremenu sačuvan sa drugog mesta \(Dragan Savić/)).toBeVisible()
    expect(said()).toContain('Premešten je Član 3. Povraćaj.')

    await user.click(button('Učitaj sačuvano'))
    await waitFor(() => expect(names()).not.toContain('3. Povraćaj'))
    expect(document.querySelector('.page-moved')).toBeNull()
    expect(names()).toEqual(['1. Opšte odredbe', '1. Liga', '2. Sezona', '2. Članarina · poziva se na obrisano', '3. Završne odredbe'])
    expect(await text()).toBeVisible()
  })

  it('says nothing of the order he made over a draft that was loaded, where the box he moved stands in it as well', async () => {
    const { user } = await write({ drafts: { [RULEBOOK]: aDraft({ boxes: [...ARTICLES] }) } })

    await user.click(inTheList('2. Članarina'))
    await user.click(inTheList('4. Povraćaj'))
    pages().drafts[RULEBOOK] = aDraft({ revision: 12, savedBy: 'Dragan Savić', boxes: [...ARTICLES] })
    await user.click(button('Pomeri gore: Član 4. Povraćaj'))
    expect(said()).toContain('Premešten je Član 3. Povraćaj.')

    await user.click(await screen.findByRole('button', { name: 'Učitaj sačuvano' }))
    /* His order is gone, the article is open where it was, and there is nothing left to take back. */
    await waitFor(() => expect(names()).toContain('4. Povraćaj'))
    expect(document.querySelector('.page-moved')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Poništi' })).toBeNull()
  })

  it('keeps the order he made where the server will not take it, and says why', async () => {
    const { user } = await write({ answering: (_, init) => (init?.method === 'PUT' ? refused('thereAreTooManySections') : null) })

    await user.click(inTheList('2. Sezona'))
    await user.click(button('Pomeri gore: Član 2. Sezona'))
    expect(await screen.findByText('Strana može da ima najviše 60 sekcija, odnosno 300 zajedno sa članovima.')).toBeVisible()
    expect(names().slice(1, 3)).toEqual(['1. Sezona', '2. Liga'])
  })
})

describe('a reference turned to another box', () => {
  const TABLE = (to: string) => `| Šta |\n|---|\n| po članu [[#${to}]] |`
  const withBody = (boxes: readonly Box[], key: string, sr: string, en = sr) =>
    boxes.map((one): Box => (one.key === key ? { ...one, sr: { ...one.sr, body: sr }, en: { ...one.en, body: en } } : one))
  /* c2 is gone, so c3 has the number it had: what led to it and is turned to c3 is printed as before. */
  const was = withBody(
    withBody(withBody(ARTICLES, 'c3', 'Rok je po Članu [[#c2]].', 'The deadline is in Article [[#c2]].'), 'c4', TABLE('c2')),
    'c6',
    'Vidi sekciju [[#clanarina]].',
  )
  const now = withBody(
    withBody(withBody(was, 'c3', 'Rok je po Članu [[#c3]].', 'The deadline is in Article [[#c3]].'), 'c4', TABLE('c3')),
    'c6',
    'Vidi sekciju [[#c3]].',
  ).filter((one) => one.key !== 'c2')
  const changes = (['c3', 'c4', 'c6'] as const).map((section) => ({ section, heading: '', what: 'changed' as const, languages: ['sr', 'en'] as const }))

  async function look(boxes: readonly Box[], texts: readonly Box[]) {
    const { user } = await write({
      texts: { 2: [...texts] },
      drafts: { [RULEBOOK]: aDraft({ boxes: [...boxes], changes: changes.map((one) => ({ ...one, languages: [...one.languages] })) }) },
    })

    await user.click(button('Pregledaj i objavi'))

    const window = await asks(`Pregled i razlike: ${TITLE.sr}`)

    await within(window).findAllByRole('heading', { level: 3 })

    return { user, window }
  }

  const rowOf = async (name: string) => must((await screen.findByRole('heading', { name: spaced(name) })).closest('li'), 'the row')
  const marked = (row: HTMLElement) => [...row.querySelectorAll('del, ins')].map((one) => one.textContent.trim()).join(' ')

  it('is said by the heading of the box it led to and of the one it leads to, though the number is the same', async () => {
    const { user, window } = await look(now, was)
    const row = await rowOf('2. Članarina · Član 2. Cena i rokovi')

    expect(marked(row)).toContain('Sezona')
    expect(marked(row)).toContain('Cena i rokovi')
    expect(row).toHaveTextContent('Članu 2 (Član 2.')
    /* In a cell of a table as well. */
    expect(marked(await rowOf('2. Članarina · Član 3. Povraćaj'))).toContain('Sezona')
    /* A section and an article of one number. */
    const other = await rowOf('3. Završne odredbe · Član 5. Tumačenje')

    expect(marked(other)).toContain('Članarina')
    expect(marked(other)).toContain('Cena i rokovi')

    await user.click(within(window).getByRole('button', { name: 'Engleski' }))
    const english = await rowOf('2. Članarina · Član 2. Cena i rokovi')

    expect(marked(english)).toContain('season')
    expect(marked(english)).toContain('and deadlines')
    expect(marked(english)).not.toContain('Sezona')
  })

  it('is said by the heading of a box that is new in the second text, which the first one does not have', async () => {
    const added = anArticle('nov', ['Zamrzavanje', 'Članarina može da se zamrzne.'], ['Freezing', 'The fee can be frozen.'])
    const boxes = withBody(was, 'c3', 'Rok je po Članu [[#nov]].').map((one) => (one.key === 'c2' ? added : one))

    await look(boxes, was)

    expect(marked(await rowOf('2. Članarina · Član 3. Cena i rokovi'))).toContain('Zamrzavanje')
  })

  it.each([
    ['another box of another number', 'Po Članu [[#c1]] i [[#c4]].'],
    ['the same box, whose number moved by itself', 'Sada po Članu [[#c2]] i [[#c4]].'],
  ])('is told by its number alone where that says it: %s', async (_, body) => {
    const before = withBody(ARTICLES, 'c5', 'Po Članu [[#c2]] i [[#c4]].')
    /* c3 is gone, so c4 has another number than it had. */
    const after = withBody(before, 'c5', body).filter((one) => one.key !== 'c3')
    const { user } = await write({ texts: { 2: [...before] }, drafts: { [RULEBOOK]: aDraft({ boxes: after, changes: [{ section: 'c5', heading: '', what: 'changed', languages: ['sr'] }] }) } })

    await user.click(button('Pregledaj i objavi'))

    const row = await rowOf('2. Članarina · Član 4. Šta članstvo donosi')

    expect(row).toHaveTextContent('Članu')
    expect(row).not.toHaveTextContent('(Član')
  })
})

describe('the look at a page in boxes', () => {
  const NEW = anArticle('nov', ['Zamrzavanje', 'Članarina može da se zamrzne.'], ['Freezing', 'The fee can be frozen.'])
  const after = [...ARTICLES.slice(0, 5), NEW, ...ARTICLES.slice(5)]
  /** As the server says it (`PageBoxesChecks.renumbered`): c4 is referred to in English alone, c6 by nobody. */
  const draft = aDraft({
    boxes: after,
    changes: [{ section: 'nov', heading: 'Zamrzavanje', what: 'new', languages: ['sr', 'en'] }],
    renumbered: {
      boxes: [
        { key: 'c4', was: 4, is: 5 },
        { key: 'c5', was: 5, is: 6 },
        { key: 'c6', was: 6, is: 7 },
      ],
      references: [
        { section: 'c5', language: 'en', to: 'c4', was: 4, is: 5 },
        { section: 'c6', language: 'sr', to: 'c5', was: 5, is: 6 },
        { section: 'c6', language: 'en', to: 'c5', was: 5, is: 6 },
        { section: 'c3', language: 'sr', to: 'c6', was: 6, is: 7 },
      ],
    },
  })

  it('shows the one that changed and not the ones whose number moved by itself, which it says apart, place by place', async () => {
    const { user } = await write({ drafts: { [RULEBOOK]: draft } })

    await user.click(button('Pregledaj i objavi'))

    const window = await asks(`Pregled i razlike: ${TITLE.sr}`)

    expect(await within(window).findByRole('heading', { name: spaced('2. Članarina · Član 4. Zamrzavanje · nov član') })).toBeVisible()
    expect(within(window).getAllByRole('heading', { level: 3 }).map((one) => one.textContent)).toEqual(['2. Članarina · Član 4. Zamrzavanje · nov član', 'Brojevi'])

    const card = within(window).getByRole('region', { name: 'Brojevi' })

    expect(card).toHaveTextContent('Članovi od 4 do 6 su sada od 5 do 7. Pozivanja sa novim brojem: 2, i na engleskom isto toliko. Sam pomeren broj nije izmena člana')
    expect(within(card).queryByRole('table')).toBeNull()
    await user.click(within(card).getByRole('button', { name: 'Prikaži ih' }))
    expect(within(card).getAllByRole('row').slice(1).map((one) => [...one.children].map((cell) => cell.textContent))).toEqual([
      ['Član 6. Šta članstvo donosi (engleski)', '4 → 5bilo 4, sada 5', 'Član 5. Povraćaj'],
      ['Član 7. Tumačenje', '5 → 6bilo 5, sada 6', 'Član 6. Šta članstvo donosi'],
      ['Član 3. Cena i rokovi (srpski)', '6 → 7bilo 6, sada 7', 'Član 7. Tumačenje'],
    ])
    await user.click(within(card).getByRole('button', { name: 'Sakrij ih' }))
    expect(within(card).queryByRole('table')).toBeNull()

    expect(window).toHaveTextContent('Nepromenjenih članova: 6.')
    expect(within(window).getByText('Svako pozivanje vodi na član ili sekciju koji postoje.')).toBeVisible()
    expect(within(window).getByText('Cenovnik i dukati stoje tačno jednom.')).toBeVisible()
    expect((await axe.run(window, { rules: { 'color-contrast': { enabled: false } } })).violations).toEqual([])
  })

  it('does not show a number the portal moved among the words of an article that somebody changed', async () => {
    const boxes = after.map((one): Box => (one.key === 'c6' ? { ...one, sr: { ...one.sr, body: 'Pravilnik tumači Upravni odbor, vidi član [[#c5]] i sekciju [[#clanarina]].' } } : one))
    const before = ARTICLES.map((one): Box => (one.key === 'c6' ? { ...one, sr: { ...one.sr, body: 'Pravilnik tumači Skupština, vidi član [[#c5]] i sekciju [[#clanarina]].' } } : one))
    const { user } = await write({
      texts: { 2: before },
      drafts: { [RULEBOOK]: aDraft({ boxes, changes: [{ section: 'c6', heading: 'Tumačenje', what: 'changed', languages: ['sr'] }], renumbered: draft.renumbered }) },
    })

    await user.click(button('Pregledaj i objavi'))

    const row = must((await screen.findByRole('heading', { name: spaced('3. Završne odredbe · Član 7. Tumačenje') })).closest('li'), 'the row')

    expect([...row.querySelectorAll('del, ins')].map((one) => one.textContent.trim())).toEqual(['obrisano: Skupština,', 'dodato: Upravni', 'dodato: odbor,'])
    expect(row).toHaveTextContent('vidi član 6 i sekciju 2.')
  })

  it('says the same of two versions, by what each of them says itself', async () => {
    /* The second article is gone and another refers to the third, which is a change of words; the numbers of the rest moved. */
    const before = ARTICLES.map((one): Box => (one.key === 'c1' ? { ...one, sr: { ...one.sr, body: 'Vidi član [[#c4]] i član [[#c4]].' } } : one))
    const now = [...before, anArticle('nov', ['Izuzetak', 'Vidi član [[#c4]].'], ['An exception', 'See article [[#c4]].'])]
      .filter((one) => one.key !== 'c2')
      .map((one): Box => (one.key === 'c3' ? { ...one, sr: { ...one.sr, body: 'Rok, vidi član [[#c5]].' }, en: { ...one.en, body: 'The deadline.' } } : one.key === 'c5' ? { ...one, sr: { ...one.sr, body: 'Pravo rangiranja i majica.' } } : one))
    const { user } = await write({ texts: { 1: before, 2: now } })

    await user.click(button('Zatvori'))
    await user.click(await screen.findByRole('button', { name: `Verzije: ${TITLE.sr}` }))
    await user.click(await screen.findByRole('button', { name: 'Razlike između Verzije 2 i Verzije 1' }))

    const card = await screen.findByRole('region', { name: 'Brojevi' })

    expect(card).toHaveTextContent('Članovi od 3 do 6 su sada od 2 do 5. Pozivanja sa novim brojem: 1, i na engleskom isto toliko.')
    await user.click(within(card).getByRole('button', { name: 'Prikaži ih' }))
    /* A reference that is new in this version had no number before, nor has one of a new article, and one written twice in a
       box is one row. */
    expect(within(card).getAllByRole('row').slice(1).map((one) => [...one.children].map((cell) => cell.textContent))).toEqual([
      ['Član 1. Liga (srpski)', '4 → 3bilo 4, sada 3', 'Član 3. Povraćaj'],
      ['Član 4. Šta članstvo donosi (engleski)', '4 → 3bilo 4, sada 3', 'Član 3. Povraćaj'],
    ])
    expect(screen.getByRole('heading', { name: spaced('1. Opšte odredbe · Član 2. Sezona · obrisan član') })).toBeVisible()
  })

  it('names the article a finding is about and opens it, and does not say that all is in order beside it', async () => {
    const { user } = await write({
      drafts: {
        [RULEBOOK]: aDraft({
          boxes: after,
          changes: draft.changes,
          refusals: [
            { what: 'theReferenceLeadsNowhere', section: 'c5', language: 'en', detail: 'x' },
            { what: 'theSectionHasTwoDrawings', section: 'nov', language: null, detail: 'ducats' },
          ],
          refusalsInAll: 2,
        }),
      },
    })

    await user.click(button('Pregledaj i objavi'))

    const window = await asks(`Pregled i razlike: ${TITLE.sr}`)

    expect(within(window).getByText('Article 6. What it brings (engleski)')).toBeVisible()
    expect(within(window).queryByText(/^Svako pozivanje/)).toBeNull()
    expect(within(window).queryByText(/^Cenovnik i dukati/)).toBeNull()
    await user.click(within(window).getByRole('button', { name: 'Otvori: Article 6. What it brings' }))
    expect(heading('Article 6. Naslov člana')).toHaveValue('What it brings')
  })

  it('says on a page of sections that it is about sections', async () => {
    const boxes = [at(SECTIONS, 1), at(SECTIONS, 0), ...SECTIONS.slice(2)]
    const { user } = await write(
      {
        texts: { 2: [...SECTIONS] },
        drafts: {
          [POLICY]: aDraft({
            slug: POLICY,
            boxes,
            changes: [{ section: 'uzrast', heading: 'Kategorije', what: 'moved', languages: [] }],
            renumbered: { boxes: [{ key: 'uzrast', was: 2, is: 1 }, { key: 'uvod', was: 1, is: 2 }], references: [] },
          }),
        },
      },
      POLICY,
    )

    await user.click(button('Pregledaj i objavi'))

    const card = await screen.findByRole('region', { name: 'Brojevi' })

    expect(card).toHaveTextContent('Sekcija 1 je sada sekcija 2. Sekcija 2 je sada sekcija 1. Sam pomeren broj nije izmena sekcije')
    expect(within(card).queryByRole('button')).toBeNull()
    expect(screen.getByRole('heading', { name: spaced('1. Kategorije · premeštena sekcija') })).toBeVisible()
    expect(screen.getByText('Svako pozivanje vodi na sekciju koja postoji.')).toBeVisible()
    expect(screen.queryByText(/^Cenovnik i dukati/)).toBeNull()
    expect(screen.getByText('4 sekcije su nepromenjene i ne prikazuju se.')).toBeVisible()
  })
})
