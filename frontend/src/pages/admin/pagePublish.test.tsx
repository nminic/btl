import { act, configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache, timesDropped } from '../../data/client'
import { at, inputElement, must } from '../../test/at'
import {
  aBox,
  aDraft,
  aPage,
  aVersion,
  noDraft,
  pagesOnTheServer,
  POLICY,
  PRESIDENT,
  RULEBOOK,
  saidBy,
  SECTIONS,
  TERMS,
  THE_DAY,
  TITLE,
  VERSION_1,
  VERSION_2,
  withOne,
  writesOf,
  type Pages,
} from '../../test/pagesOnTheServer'
import { renderAt, renderWithI18n } from '../../test/render'
import { answeredWith, refused } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import type { Draft, Finding, Box } from './pageAnswers'
import { PageDifferences } from './PageReading'

/**
 * WHAT IS READ BEFORE A PAGE IS PUBLISHED, AND PUBLISHING IT (owner, 23.12.2026: „Prihvatam sve” over the plan: the rulebook
 * changed in its season is warned about, asks for a reason, begins on 1 January unless the writer says otherwise, and may
 * begin at once where only the article on the awards of the sponsors was changed).
 *
 * <p><b>FOUR DAYS, FOUR DATES</b>: the day it is read on (10.02.2027), the day the text in force began (05.01.2027), the day
 * the next season begins (01.01.2028) and a day the writer types himself. The section that changed is never the first.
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
  boxes: withOne('nagrade', (was) => ({ ...was, sr: { heading: 'Nagrade', body: 'Nagrade se dodeljuju u februaru.' } })),
  changes: [{ section: 'nagrade', heading: 'Nagrade', what: 'changed', languages: ['sr'] }],
})
const finding = (what: string, more: Partial<Finding> = {}): Finding => ({ what, section: null, language: null, detail: null, ...more })

async function look(draft: Draft = CHANGED, more: Partial<Pages> = {}, slug = RULEBOOK) {
  const kept = pagesOnTheServer({ pages: [aPage(slug)], drafts: { [slug]: draft }, ...more })

  kept.answering = more.answering ?? kept.answering
  server = kept

  const user = setupUser()

  renderAt('/sr/administracija/strane', 'superadmin', null, undefined, THE_DAY)
  await user.click(await screen.findByRole('button', { name: TITLE.sr }))
  await user.click(await screen.findByRole('button', { name: 'Pregledaj i objavi' }))

  return { user, window: await screen.findByRole('dialog', { name: `Pregled i razlike: ${TITLE.sr}` }) }
}

describe('the look at a draft', () => {
  it('sends what was typed first, and shows what the server then says was changed', async () => {
    server = pagesOnTheServer()
    server.saysOf = (saved) => ({ ...saved, changes: [{ section: null, heading: saved.title.sr, what: 'title', languages: ['sr'] }] })

    const user = setupUser()

    renderAt('/sr/administracija/strane', 'superadmin', null, undefined, THE_DAY)
    await user.click(await screen.findByRole('button', { name: TITLE.sr }))
    await user.type(await screen.findByRole('textbox', { name: 'Naslov strane' }), ' 2027')
    await user.click(screen.getByRole('button', { name: 'Pregledaj i objavi' }))

    const window = await screen.findByRole('dialog', { name: /^Pregled i razlike/ })

    expect(writesOf(pages().asked, 'PUT')).toHaveLength(1)
    expect(within(window).getByRole('button', { name: 'Šta se menja · 1' })).toHaveAttribute('aria-pressed', 'true')

    const row = must((await within(window).findByRole('heading', { name: 'Naslov strane' })).closest('li'), 'the row of the title')

    expect(row.querySelector('ins')).toHaveTextContent('dodato: 2027')
    expect(row.querySelector('del')).toBeNull()
    expect(within(window).getByText('5 sekcija je nepromenjeno i ne prikazuje se.')).toBeVisible()
  })

  it('does not open where the draft could not be saved', async () => {
    const { user } = await look(CHANGED, { answering: (_path, init) => (init?.method === 'PUT' ? answeredWith(502) : null) })

    await user.click(screen.getByRole('button', { name: 'Nazad na uređivanje' }))
    await user.type(screen.getByRole('textbox', { name: 'Naslov strane' }), 'X')
    await user.click(screen.getByRole('button', { name: 'Pregledaj i objavi' }))
    expect(await screen.findByText('Nacrt nije sačuvan. Portal pokušava ponovo.')).toBeVisible()
    expect(screen.queryByRole('dialog', { name: /^Pregled i razlike/ })).toBeNull()
    /* The reader is taken to the reason, which stands at the top of the window he pressed at the foot of. */
    await waitFor(() => expect(must(screen.getByText('Nacrt nije sačuvan. Portal pokušava ponovo.').closest('[role="alert"]'), 'the reason')).toHaveFocus())
  })

  it('lays the words over the version the draft was begun from, each in its language', async () => {
    const { user, window } = await look()
    const row = must((await within(window).findByRole('heading', { name: '4. Nagrade' })).closest('li'), 'the row of the section')

    await waitFor(() => expect(row.querySelector('del')).toHaveTextContent('obrisano: januaru.'))
    expect(row.querySelector('ins')).toHaveTextContent('dodato: februaru.')
    expect(within(window).getByText('4 sekcije su nepromenjene i ne prikazuju se.')).toBeVisible()

    await user.click(within(window).getByRole('button', { name: 'Engleski' }))
    expect(within(row).getByText('Reči su izmenjene samo na drugom jeziku.')).toBeVisible()
  })

  it('begins with what changed, says how much did not, and shows the whole section where that is asked for', async () => {
    const saying = (one: string) => (was: Box): Box => ({
      ...was,
      sr: { ...was.sr, body: `### Prvi član\n\nMiran jedan.\n\nMiran dva.\n\n### Drugi član\n\n- ${one} stavka\n\nMiran tri.\n\nMiran četiri.\n\nMiran pet.` },
      en: { ...was.en, body: `Calm one.\n\nCalm two.\n\n${one}` },
    })
    const { user, window } = await look(
      aDraft({ boxes: withOne('nagrade', saying('Nova')), changes: [{ section: 'nagrade', heading: 'Nagrade', what: 'changed', languages: ['sr', 'en'] }] }),
      { texts: { 2: withOne('nagrade', saying('Stara')) } },
    )
    const row = must((await within(window).findByRole('heading', { name: '4. Nagrade' })).closest('li'), 'the row of the section')
    const words = () => must(row.querySelector('.page-diff__words'), 'the words')

    await waitFor(() => expect(row.querySelector('ins')).not.toBeNull())
    expect(words()).toHaveTextContent(/^Nagrade ?Pasusa bez izmene: 2 ?Drugi član • obrisano: Staradodato: Nova stavka ?Pasusa bez izmene: 3 ?Prikaži ceo tekst$/)

    expect(must(row.querySelector('ins'), 'the new word').parentElement).toHaveClass('page-diff__item')

    const unfold = within(row).getByRole('button', { name: 'Prikaži ceo tekst: 4. Nagrade', expanded: false })

    expect(document.getElementById(must(unfold.getAttribute('aria-controls'), 'what it unfolds'))).toHaveTextContent('Drugi član')
    await user.click(unfold)
    expect(words()).toHaveTextContent(/^Nagrade ?Prvi član Miran jedan\. Miran dva\. Drugi član • obrisano: Staradodato: Nova stavka Miran tri\. Miran četiri\. Miran pet\. ?Prikaži samo izmene$/)
    const back = within(row).getByRole('button', { name: 'Prikaži samo izmene: 4. Nagrade', expanded: true })

    expect(back).toHaveFocus()
    await user.click(back)
    expect(words()).not.toHaveTextContent('Miran jedan')

    /* What was unfolded is unfolded in the language it was read in. */
    await user.click(within(row).getByRole('button', { name: 'Prikaži ceo tekst: 4. Nagrade' }))
    await user.click(within(window).getByRole('button', { name: 'Engleski' }))
    expect(words()).toHaveTextContent(/Pasusa bez izmene: 2 ?obrisano: Staradodato: Nova ?Prikaži ceo tekst$/)
    /* The section is named as over it, in Serbian, whatever language is read. */
    expect(within(row).getByRole('button', { name: 'Prikaži ceo tekst: 4. Nagrade' })).toBeVisible()
  })

  it('keeps the button that unfolds a section where it was on the screen, with what stood over it', async () => {
    const saying = (one: string) => (was: Box): Box => ({ ...was, sr: { ...was.sr, body: `Miran jedan.\n\nMiran dva.\n\n${one}` } })
    const { user, window } = await look(
      aDraft({ boxes: withOne('nagrade', saying('Nova.')), changes: [{ section: 'nagrade', heading: 'Nagrade', what: 'changed', languages: ['sr'] }] }),
      { texts: { 2: withOne('nagrade', saying('Stara.')) } },
    )
    const button = await within(window).findByRole('button', { name: /^Prikaži ceo tekst/ })
    const sheet = must(button.closest('.prompt'), 'what scrolls')

    /* jsdom lays nothing out: 300 px down the screen while it is folded, 900 once it is not (`geometry/writtenPages`). */
    vi.spyOn(button, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, button.getAttribute('aria-expanded') === 'true' ? 900 : 300, 10, 10))
    sheet.scrollTop = 50
    await user.click(button)
    expect(sheet.scrollTop).toBe(650)
    await user.click(button)
    expect(sheet.scrollTop).toBe(50)
  })

  it('says that rows of a table were left out where no paragraph was, and unfolds them outside of a window too', async () => {
    const page = (last: string) => ({ title: { sr: '', en: '' }, boxes: [{ ...at(SECTIONS, 0), sr: { heading: '', body: `| Podatak | Rok |\n|---|---|\n| Ime | 1 |\n| Slika | ${last} |` } }] })
    const { container } = renderWithI18n(
      <PageDifferences slug={POLICY} before={page('30')} after={page('60')} changes={[{ section: at(SECTIONS, 0).key, heading: '', what: 'changed', languages: ['sr'] }]} language="sr" />,
    )
    const words = must(container.querySelector('.page-diff__words'), 'the words')

    expect(words).toHaveTextContent(/^\| Podatak \| Rok \| ?… ?\| Slika \| obrisano: 30dodato: 60 \| ?Prikaži ceo tekst$/)
    await setupUser().click(screen.getByRole('button', { name: 'Prikaži ceo tekst: 1. (bez naslova)' }))
    expect(words).toHaveTextContent('| Ime | 1 |')
  })

  it('draws a heading as one, and says in words where a paragraph became one, stopped being one or changed its rank', async () => {
    const saying = (body: string) => (was: Box): Box => ({ ...was, sr: { ...was.sr, body } })
    const { window } = await look(
      aDraft({
        boxes: withOne('nagrade', saying('### Isti\n### Postao\nPrestao\n## Drugi\n### Nov red')),
        changes: [{ section: 'nagrade', heading: 'Nagrade', what: 'changed', languages: ['sr'] }],
      }),
      { texts: { 2: withOne('nagrade', saying('### Isti\nPostao\n### Prestao\n### Drugi')) } },
    )
    const row = must((await within(window).findByRole('heading', { name: '4. Nagrade' })).closest('li'), 'the row of the section')

    await waitFor(() => expect(row.querySelector('del')).not.toBeNull())
    expect(
      [...must(row.querySelector('.page-diff__line-heading')?.parentElement, 'the text').children].map((one) => `${one.matches('.page-diff__line-heading') ? 'H ' : ''}${one.textContent.trim()}`),
    ).toEqual([
      'H Isti',
      'H dodato: Naslov: Postao',
      'obrisano: Naslov: Prestao',
      'H obrisano: Naslov 3. nivoa: dodato: Naslov 2. nivoa: Drugi',
      'H dodato: Nov red',
    ])
    /* Nothing of it is folded, so there is nothing to unfold. */
    expect(within(row).queryByRole('button')).toBeNull()
  })

  it('shows the page as it will be read, with the prices drawn where they stand, in either language', async () => {
    const { user, window } = await look()

    await user.click(within(window).getByRole('button', { name: 'Kako će izgledati' }))

    expect(within(window).getByText('Nagrade se dodeljuju u februaru.')).toBeVisible()
    expect(await within(window).findByRole('table')).toBeVisible()
    await user.click(within(window).getByRole('button', { name: 'Engleski' }))
    expect(within(window).getByText('Awards are given in January.').closest('[lang]')).toHaveAttribute('lang', 'en')
    /* And its title with it. */
    expect(within(window).getByText(TITLE.en)).toHaveAttribute('lang', 'en')
    expect(within(window).queryByText(TITLE.sr)).toBeNull()
  })

  it('names a section that is new, moved, drawn otherwise or gone, and one with no heading', async () => {
    const { window } = await look(
      aDraft({
        boxes: withOne('uzrast', (was) => ({ ...was, sr: { ...was.sr, heading: '' } })),
        changes: [
          { section: 'uzrast', heading: '', what: 'new', languages: ['sr', 'en'] },
          { section: 'nagrade', heading: 'Nagrade', what: 'moved', languages: [] },
          { section: 'cene', heading: 'Članarina', what: 'drawing', languages: [] },
          { section: 'stara', heading: 'Stara', what: 'deleted', languages: ['sr', 'en'] },
        ],
      }),
      { texts: { 2: [...SECTIONS, { ...at(SECTIONS, 1), key: 'stara', sr: { heading: 'Stara', body: 'Nestaje.' } }] } },
    )

    expect((await within(window).findAllByRole('heading', { level: 3 })).map((one) => one.textContent)).toEqual([
      '2. (bez naslova) · nova sekcija',
      '4. Nagrade · premeštena sekcija',
      '3. Članarina · promenjen deo koji portal prikazuje sam',
      '6. Stara · obrisana sekcija',
    ])
    await waitFor(() => expect(within(window).getByText('Nestaje.')).toBeVisible())
  })

  it('says what stops the publishing and what is only to be checked, with how many more there are', async () => {
    const { user, window } = await look({
      ...CHANGED,
      refusals: [
        finding('theLinkIsNotAllowed', { section: 'nagrade', language: 'sr', detail: 'javascript:x' }),
        finding('theDrawingIsMissing', { detail: 'prices' }),
        finding('theDrawingIsThereTwice', { detail: 'ducats' }),
        finding('theDrawingIsNotOfThisPage', { section: 'kraj', detail: '[[gallery]]' }),
        finding('theEnglishWasNotReviewed', { section: 'uzrast', language: 'en' }),
        finding('theEnglishTitleWasNotChanged', { language: 'en' }),
      ],
      refusalsInAll: 9,
      warnings: [finding('thePortalComputesThisArticle', { section: 'uzrast', language: 'sr', detail: 'Član 12' })],
      warningsInAll: 5,
    })
    const said = (title: string) =>
      [...must(within(window).getByRole('heading', { name: title }).closest('section'), title).querySelectorAll('li')].map((one) => one.textContent?.replace(/\s+/g, ' ').trim())

    expect(said('Pre objave ispravi')).toEqual([
      '4. Nagrade (srpski) Veza javascript:x nije ispravna. Otvori sekciju',
      'Nedostaje mesto za tabelu cena.',
      'Strana sme da ima prikaz dukata samo jednom.',
      '5. Završne odredbe Ovde ne sme da stoji mesto za tabelu cena ili dukate. Otvori sekciju',
      '2. Categories (engleski) Engleski nije pregledan. Pročitaj ga uz srpski, pa pritisni "Pregledano". Otvori sekciju',
      'Srpski naslov strane je izmenjen, a engleski nije.',
    ])
    expect(within(window).getByText('i još 3')).toBeVisible()
    expect(said('Proveri pre objave')).toHaveLength(1)
    expect(within(window).getByText('i još 4')).toBeVisible()
    expect(within(window).queryByText('Portal nije našao ništa što zaustavlja objavu.')).toBeNull()
    expect(within(window).queryByRole('button', { name: 'Dalje: objava' })).toBeNull()

    /* A finding opens its own section, in its own language. */
    await user.click(within(window).getByRole('button', { name: 'Otvori sekciju 2. Categories' }))
    expect(screen.queryByRole('dialog', { name: /^Pregled i razlike/ })).toBeNull()
    expect(inputElement(screen.getByRole('textbox', { name: /Naslov sekcije$/ }))).toHaveValue('Categories')
    /* Where its writing begins: nothing waits to be read in this one, so in its heading. */
    expect(screen.getByRole('textbox', { name: /Naslov sekcije$/ })).toHaveFocus()
  })

  it('has a sentence for everything the server finds, and shows no reader a name out of the code', async () => {
    const all = [
      'theTitleIsEmpty', 'thePageHasNoSections', 'theSectionIsEmpty', 'theDrawingIsMissing', 'theDrawingIsThereTwice', 'theDrawingIsNotOfThisPage',
      'theLinkIsNotAllowed', 'thePortalHasNoSuchAddress', 'theTextCarriesHtml', 'theDirectionOfTheTextIsTurned', 'theDateIsTypedInTheText',
      'theEnglishWasNotReviewed', 'theEnglishTitleWasNotChanged', 'theArticlesAreNotNumberedInOrder', 'theArticleReferredToDoesNotExist', 'thePortalComputesThisArticle', 'theRulebookChangesDuringItsSeason',
      'theReferenceLeadsNowhere', 'theReferenceRunsIntoANumber', 'anArticleIsTypedInTheText', 'theSectionHasTwoDrawings', 'theNumberIsTyped', 'theSignatureIsTyped', 'theLanguagesReferToDifferentBoxes',
    ]
    const { window } = await look({ ...CHANGED, refusals: all.map((one) => finding(one, { detail: 'X9' })), refusalsInAll: all.length })

    const words = within(window).getAllByRole('listitem').map((one) => String(one.textContent))

    expect(words.length).toBeGreaterThanOrEqual(all.length)
    expect(words.filter((one) => /pageFinding|the[A-Z]|\{/.test(one))).toEqual([])
    /* And no two of them are said by one sentence. */
    expect(new Set(words).size).toBe(words.length)
  })

  it('has nothing to publish where the draft says what the version says', async () => {
    const { window } = await look(aDraft())

    expect(within(window).getByText('Nacrt je isti kao Verzija 2, pa nema šta da se objavi.')).toBeVisible()
    expect(within(window).queryByRole('button', { name: 'Dalje: objava' })).toBeNull()
    expect(within(window).queryByRole('list')).toBeNull()
  })

  it('is measured against the version that came in the meantime before it can be published', async () => {
    const { user, window } = await look({ ...CHANGED, latest: 3 })

    expect(within(window).getByText(/^Ovaj nacrt ne polazi od poslednje verzije, a to je Verzija 3/)).toBeVisible()
    expect(within(window).queryByRole('button', { name: 'Dalje: objava' })).toBeNull()

    await user.click(within(window).getByRole('button', { name: 'Uporedi sa Verzijom 3' }))
    expect(await within(window).findByRole('button', { name: 'Dalje: objava' })).toBeVisible()
    expect(at(writesOf(pages().asked, 'PUT'), 0).sent).toMatchObject({ revision: 7, basedOn: 3 })
    await waitFor(() => expect(pages().asked.map((one) => one.path)).toContain('/api/pages/pravilnik/versions/3?as=boxes'))
  })

  it('goes back to the writing, which says why, where that could not be done', async () => {
    const { user, window } = await look({ ...CHANGED, latest: 3 }, { answering: (_path, init) => (init?.method === 'PUT' ? refused('thePageIsTooLong') : null) })

    await user.click(within(window).getByRole('button', { name: 'Uporedi sa Verzijom 3' }))
    expect(await screen.findByText('Strana je predugačka. Skrati tekst.')).toBeVisible()
    expect(screen.queryByRole('dialog', { name: /^Pregled i razlike/ })).toBeNull()
  })

  it('says that the version cannot be read where the differences would stand', async () => {
    const { window } = await look(CHANGED, { answering: (path) => (path.endsWith('/versions/2?as=boxes') ? answeredWith(500) : null) })

    expect(await within(window).findByText('Podaci se ne mogu učitati.')).toBeVisible()
  })
})

describe('publishing', () => {
  const IN_SEASON = finding('theRulebookChangesDuringItsSeason', { detail: '2027' })
  /** The server's word about a day: a rulebook in force before the next season changes in this one. */
  const inSeason = (path: string): Response | null => {
    const day = /&validFrom=(.*)$/.exec(path)?.[1]

    return day === undefined ? null : saidBy(day < '2028-01-01' ? { ...CHANGED, warnings: [IN_SEASON], warningsInAll: 1 } : CHANGED)
  }

  async function publish(more: Partial<Pages> = {}, slug = RULEBOOK) {
    const { user, window } = await look(CHANGED, more, slug)

    await user.click(await within(window).findByRole('button', { name: 'Dalje: objava' }))

    const asks = await screen.findByRole('dialog', { name: `Objavi Verziju 3: ${TITLE.sr}` })
    const say = (name: string) => within(asks).getByRole('radio', { name })
    const day = () => inputElement(within(asks).getByRole('textbox', { name: 'Važi od' }))
    const note = () => within(asks).getByRole('textbox', { name: /^Beleška uz verziju/ })
    const tick = () => within(asks).getByRole('checkbox', { name: 'Sve izmene su pročitane, na oba jezika' })
    const press = () => user.click(within(asks).getByRole('button', { name: 'Objavi' }))

    return { user, asks, say, day, note, tick, press }
  }

  const sent = () => writesOf(pages().asked, 'POST').map((one) => one.sent)

  it('puts out the very revision that was looked at, at once, and says so in the bubble', async () => {
    const { user, asks, say, note, tick, press } = await publish()

    expect(say('Važi odmah')).toBeChecked()
    expect(within(asks).queryByRole('textbox', { name: 'Važi od' })).toBeNull()
    expect(asks).toHaveTextContent('Na strani će pisati "Poslednja izmena: 10.02.2027.".')
    expect(asks).toHaveTextContent('Verzija 2 ostaje sačuvana i može da se vrati.')
    expect(asks).not.toHaveTextContent('Do tada posetioci')
    expect(asks).not.toHaveTextContent('mejl')

    /* Nothing goes before he says he has read it, and the focus goes to what is missing. */
    await press()
    expect(within(asks).getByText('Označi da su izmene pročitane.')).toBeVisible()
    expect(tick()).toHaveFocus()
    expect(tick()).toHaveAccessibleDescription('Označi da su izmene pročitane.')
    expect(sent()).toEqual([])

    await user.click(tick())
    expect(within(asks).queryByText('Označi da su izmene pročitane.')).toBeNull()
    await user.type(note(), ' Odluka 3/2027. ')

    const visitors = [timesDropped('pages'), timesDropped('page-days')]

    await press()

    expect(await screen.findByText(`${TITLE.sr}: Verzija 3 je objavljena.`)).toBeVisible()
    expect(sent()).toEqual([{ revision: 7, validFrom: null, note: 'Odluka 3/2027.', material: false }])
    expect(at(writesOf(pages().asked, 'POST'), 0).path).toBe('/api/pages/pravilnik/versions?as=boxes')
    expect(screen.queryByRole('dialog')).toBeNull()
    /* What a visitor reads, and the days under it, are asked for again. */
    expect(timesDropped('pages')).toBeGreaterThan(at(visitors, 0))
    expect(timesDropped('page-days')).toBeGreaterThan(at(visitors, 1))
  })

  it('begins on the day the writer types, which is asked for, and says what a visitor sees until then', async () => {
    const { user, asks, say, day, tick, press } = await publish()

    await user.click(say('Važi od datuma'))
    expect(day()).toHaveValue('')
    await user.click(tick())
    await press()
    expect(within(asks).getByText('Izaberi datum.')).toBeVisible()
    expect(day()).toHaveFocus()
    expect(asks).not.toHaveTextContent('Poslednja izmena')

    /* Today is no day to wait for. */
    await user.type(day(), '10022027')
    expect(asks).toHaveTextContent('Na strani će pisati "Poslednja izmena: 10.02.2027.".')
    expect(asks).not.toHaveTextContent('Do tada posetioci')

    await user.clear(day())
    await user.type(day(), '01032027')
    expect(within(asks).queryByText('Izaberi datum.')).toBeNull()
    expect(asks).toHaveTextContent('Na strani će pisati "Poslednja izmena: 01.03.2027.".')
    expect(asks).toHaveTextContent('Do tada posetioci vide važeći tekst i najavu novog.')

    await press()
    expect(await screen.findByText(`${TITLE.sr}: od 1. 3. 2027. važi Verzija 3.`)).toBeVisible()
    expect(sent()).toEqual([{ revision: 7, validFrom: '2027-03-01', note: null, material: false }])
  })

  it('begins a rulebook changed in its season on the first day of the next one, where no reason is asked for', async () => {
    const { user, asks, say, day, tick, press } = await publish({ drafts: { [RULEBOOK]: { ...CHANGED, suggestedFrom: '2028-01-01' } }, answering: inSeason })

    await waitFor(() => expect(say('Važi od datuma')).toBeChecked())
    expect(day()).toHaveValue('01/01/2028')
    await waitFor(() => expect(within(asks).queryByText(/^Pravilnik se menja dok traje/)).toBeNull())
    await user.click(tick())
    await press()
    expect(await screen.findByText(`${TITLE.sr}: od 1. 1. 2028. važi Verzija 3.`)).toBeVisible()
    expect(sent()).toEqual([{ revision: 7, validFrom: '2028-01-01', note: null, material: false }])
  })

  it('asks for no reason for another warning than that of the season', async () => {
    const { asks, user, note, tick, press } = await publish({
      answering: (path) =>
        path.includes('&validFrom=')
          ? saidBy({ ...CHANGED, warnings: [finding('thePortalComputesThisArticle', { section: 'nagrade', language: 'sr', detail: 'Član 12' })], warningsInAll: 1 })
          : null,
    })

    await waitFor(() => expect(pages().asked.some((one) => one.path.includes('&validFrom='))).toBe(true))
    await user.click(tick())
    expect(note()).toHaveAttribute('aria-required', 'false')
    expect(within(asks).queryByText(/^Pravilnik se menja dok traje/)).toBeNull()
    await press()
    expect(await screen.findByText(`${TITLE.sr}: Verzija 3 je objavljena.`)).toBeVisible()
  })

  it('warns, and asks for a reason, where the writer has it begin in the season all the same', async () => {
    const { user, asks, say, note, tick, press } = await publish({ drafts: { [RULEBOOK]: { ...CHANGED, suggestedFrom: '2028-01-01' } }, answering: inSeason })

    await waitFor(() => expect(say('Važi od datuma')).toBeChecked())
    await user.click(say('Važi odmah'))
    expect(await within(asks).findByText(/^Pravilnik se menja dok traje sezona 2027/)).toBeVisible()
    await waitFor(() => expect(note()).toHaveAttribute('aria-required', 'true'))
    await user.click(tick())

    for (const nothing of ['', '  ', '\u200B\u00A0\u2060']) {
      await user.clear(note())

      if (nothing !== '') {
        await user.click(note())
        await user.paste(nothing)
      }

      await press()
      expect(within(asks).getByText('Upiši razlog izmene.')).toBeVisible()
      expect(note()).toHaveFocus()
      expect(sent()).toEqual([])
    }

    await user.type(note(), 'Greška u članu.')
    expect(within(asks).queryByText('Upiši razlog izmene.')).toBeNull()
    await press()
    expect(await screen.findByText(`${TITLE.sr}: Verzija 3 je objavljena.`)).toBeVisible()
    expect(at(sent(), 0)).toMatchObject({ validFrom: null })
    expect(String(at(sent(), 0).note)).toContain('Greška u članu.')
  })

  it('asks for the reason in the same words where only the server knew that it is needed, and loses nothing', async () => {
    let read = 0
    const { user, asks, note, tick, press } = await publish({
      answering: (path, init) => {
        if (path.includes('&validFrom=')) {
          read += 1

          return answeredWith(500)
        }

        return init?.method === 'POST' && !String(init.body).includes('Razlog') ? refused('theRulebookNeedsAReason') : null
      },
    })

    await waitFor(() => expect(read).toBeGreaterThan(0))
    await user.click(tick())
    await press()
    expect(await within(asks).findByText('Upiši razlog izmene.')).toBeVisible()
    await waitFor(() => expect(note()).toHaveFocus())
    expect(tick()).toBeChecked()

    await user.type(note(), 'Razlog')
    await press()
    expect(await screen.findByText(`${TITLE.sr}: Verzija 3 je objavljena.`)).toBeVisible()
  })

  it.each([POLICY, TERMS])('reminds on /%s that a letter was promised, and asks the server about no season', async (slug) => {
    const { asks } = await publish({}, slug)

    expect(asks).toHaveTextContent('Portal taj mejl još ne šalje sam, pa ga pošalji posebno.')
    expect(pages().asked.filter((one) => one.path.includes('&validFrom='))).toEqual([])
  })

  it('promises no day on the word of the president, which says none', async () => {
    const { user, asks, say, day } = await publish({}, PRESIDENT)

    await user.click(say('Važi od datuma'))
    await user.type(day(), '01032027')
    expect(asks).not.toHaveTextContent('Poslednja izmena')
    expect(asks).not.toHaveTextContent('Do tada posetioci')
    expect(asks).not.toHaveTextContent('mejl')
  })

  it.each([
    [() => refused('theDraftHasMovedOn', 409), 'Nacrt je u međuvremenu promenjen sa drugog mesta, pa ništa nije urađeno. Zatvori prozor i otvori ga ponovo.'],
    [() => refused('thereIsAnotherLatestVersion', 409), 'Tekst je u međuvremenu promenjen: objavljena je ili povučena jedna verzija. Pogledaj razlike, pa objavi ponovo.'],
    [() => refused('theDayHasPassed'), 'Datum važenja ne može da bude u prošlosti.'],
    [() => refused('theDayIsTooFar'), 'Datum važenja može da bude najviše godinu dana unapred.'],
    [() => refused('aLaterVersionIsScheduled', 409), 'Za kasniji dan je već zakazana jedna verzija. Izaberi taj dan ili neki posle njega, ili je prvo povuci u prozoru "Verzije".'],
    [() => refused('theDraftCannotBePublished'), 'Nacrt ne može da se objavi. Vrati se na pregled i ispravi ono što piše pod "Pre objave ispravi".'],
    [() => refused('nothingIsDifferent'), 'Nacrt je isti kao poslednja verzija, pa nema šta da se objavi.'],
    [() => refused('theNoteIsTooLong'), 'Beleška je predugačka. Može da ima najviše 300 znakova.'],
    [() => refused('theDirectionOfTheTextIsTurned'), 'U belešci je nevidljiv znak koji okreće smer pisanja. Otkucaj belešku ponovo.'],
    [() => answeredWith(404), 'Portal ovo više ne nalazi: ili je već urađeno sa drugog mesta, ili više nemaš pravo na pisane strane. Osveži stranu.'],
    [() => answeredWith(401), 'U međuvremenu si odjavljen, pa ništa nije sačuvano. Prijavi se ponovo, pa pokušaj još jednom.'],
  ])('stays, says why it was refused, and keeps the note (%#)', async (answer, words) => {
    const { user, asks, note, tick, press } = await publish({ answering: (_path, init) => (init?.method === 'POST' ? answer() : null) })

    await user.type(note(), 'Beleška.')
    await user.click(tick())
    await press()
    expect(await within(asks).findByText(words)).toBeVisible()
    expect(note()).toHaveValue('Beleška.')
    expect(screen.queryByText(/je objavljena\.$/)).toBeNull()
  })

  it('never puts out a draft another person saved after the look, however often it is pressed', async () => {
    const hers = aDraft({ revision: 8, title: { sr: 'Njen naslov', en: 'Hers' } })
    const { user, asks, tick, press } = await publish({
      answering: (_path, init) => {
        if (init?.method !== 'POST') {
          return null
        }

        pages().drafts[RULEBOOK] = hers

        return JSON.parse(String(init.body)).revision === 8 ? null : refused('theDraftHasMovedOn', 409)
      },
    })

    await user.click(tick())
    await press()
    await within(asks).findByText(/^Nacrt je u međuvremenu promenjen/)
    await waitFor(() => expect(pages().asked.filter((one) => one.path.endsWith('/draft?as=boxes')).length).toBeGreaterThan(1))
    await press()
    await waitFor(() => expect(sent()).toHaveLength(2))
    expect(sent().map((one) => one.revision)).toEqual([7, 7])
    expect(screen.queryByText(/je objavljena\.$/)).toBeNull()
  })

  it('goes back to a look that measures against the version published meanwhile', async () => {
    const { user, asks, tick, press } = await publish({
      answering: (_path, init) => {
        if (init?.method !== 'POST') {
          return null
        }

        pages().drafts[RULEBOOK] = { ...CHANGED, latest: 3 }

        return refused('thereIsAnotherLatestVersion', 409)
      },
    })

    await user.click(tick())
    await press()
    await within(asks).findByText(/^Tekst je u međuvremenu promenjen/)
    await user.click(within(asks).getByRole('button', { name: 'Nazad' }))
    expect(await screen.findByRole('button', { name: 'Uporedi sa Verzijom 3' })).toBeVisible()
  })

  it('counts the version still to come into the number of the next', async () => {
    server = pagesOnTheServer({
      pages: [aPage(RULEBOOK, { scheduled: { number: 6, publishedAt: '2027-02-01T10:00:00Z', publishedBy: null, validFrom: '2027-03-01' } })],
      drafts: { [RULEBOOK]: { ...CHANGED, basedOn: 6, latest: 6 } },
      versions: { [RULEBOOK]: [aVersion(6, { standing: 'scheduled', validFrom: '2027-03-01' }), VERSION_2, VERSION_1] },
    })

    const user = setupUser()

    renderAt('/sr/administracija/strane', 'superadmin', null, undefined, THE_DAY)
    await user.click(await screen.findByRole('button', { name: TITLE.sr }))
    await user.click(await screen.findByRole('button', { name: 'Pregledaj i objavi' }))
    await user.click(await screen.findByRole('button', { name: 'Dalje: objava' }))
    expect(await screen.findByRole('dialog', { name: `Objavi Verziju 7: ${TITLE.sr}` })).toHaveTextContent('Verzija 6 ostaje sačuvana')
  })

  it('says it is published where the answer to it could not be read, and is not pressed twice while it goes', async () => {
    let letGo: (answer: Response) => void = () => undefined
    const { user, asks, tick, press } = await publish({ answering: (_path, init) => (init?.method === 'POST' ? new Promise<Response>((done) => (letGo = done)) : null) })

    await user.click(tick())
    await press()
    expect(await within(asks).findByText('Objavljuje se…')).toBeVisible()
    await press()
    expect(sent()).toHaveLength(1)

    /* It was done, and what came back is no answer of the server's. */
    pages().versions[RULEBOOK] = [aVersion(3, { standing: 'inForce', validFrom: THE_DAY }), { ...VERSION_2, standing: 'past' }, VERSION_1]
    pages().texts[3] = CHANGED.boxes
    await act(async () => letGo(saidBy({})))
    expect(await screen.findByText(`${TITLE.sr}: Verzija 3 je objavljena.`)).toBeVisible()
  })

  it('takes the number and the day from the server', async () => {
    const { user, tick, press } = await publish({
      answering: (_path, init) => (init?.method === 'POST' ? saidBy({ number: 9, validFrom: '2027-04-02', warnings: [], warningsInAll: 0 }) : null),
    })

    await user.click(tick())
    await press()
    expect(await screen.findByText(`${TITLE.sr}: od 2. 4. 2027. važi Verzija 9.`)).toBeVisible()
  })

  it('takes the number from the server for one that is in force at once', async () => {
    const { user, tick, press } = await publish({
      answering: (_path, init) => (init?.method === 'POST' ? saidBy({ number: 9, validFrom: THE_DAY, warnings: [], warningsInAll: 0 }) : null),
    })

    await user.click(tick())
    await press()
    expect(await screen.findByText(`${TITLE.sr}: Verzija 9 je objavljena.`)).toBeVisible()
  })

  it('is over the text of a page that had no draft before he opened it', async () => {
    server = pagesOnTheServer()
    server.saysOf = (saved) => ({ ...saved, changes: CHANGED.changes })

    const user = setupUser()

    renderAt('/sr/administracija/strane', 'superadmin', null, undefined, THE_DAY)
    await user.click(await screen.findByRole('button', { name: TITLE.sr }))
    await user.type(await screen.findByRole('textbox', { name: 'Naslov strane' }), 'X')
    await user.click(screen.getByRole('button', { name: 'Pregledaj i objavi' }))
    await user.click(await screen.findByRole('button', { name: 'Dalje: objava' }))
    await user.click(await screen.findByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Objavi' }))
    await waitFor(() => expect(sent()).toEqual([{ revision: noDraft().revision + 1, validFrom: null, note: null, material: false }]))
  })
})

/* WHICH BOX A REFERENCE LEADS TO IS SAID BY ITS HEADING where its number alone would hide that it is another one: a
   section and an article of one number (review of PR 1042). */
describe('a box referred to, in the comparison of two texts', () => {
  const box = (key: string, level: 'section' | 'article', heading: string, sr: string, en: string) =>
    aBox(key, [heading, sr], [`${heading} EN`, en], { level })
  const page = (host: [string, string] | null, title = 'Cena * i_rok_ [a] | b') => ({
    title: { sr: '', en: '' },
    boxes: [
      box('s1', 'section', 'Sekcija jedan', '', ''),
      box('a1', 'article', title, '', ''),
      box('a2', 'article', 'Drugi', '', ''),
      ...(host === null ? [] : [box('a3', 'article', 'Treći', host[0], host[1])]),
    ],
  })
  const shown = (before: [string, string] | null, after: [string, string], language: 'sr' | 'en') => {
    const { container } = renderWithI18n(
      <PageDifferences
        slug={RULEBOOK}
        before={page(before)}
        after={page(after)}
        changes={[{ section: 'a3', heading: 'Treći', what: before === null ? 'new' : 'changed', languages: [language] }]}
        language={language}
      />,
    )

    return must(container.querySelector('.page-diff__words'), 'the words').textContent ?? ''
  }

  it('says a heading with marks in it as it is written', () => {
    const words = shown(['Po [[#a1]].', ''], ['Po [[#s1]].', ''], 'sr')

    expect(words).toContain('Cena * i_rok_ [a]')
    expect(words).not.toContain('\\')
  })

  it('names it where the reference was turned in English alone', () => {
    const words = shown(['Po [[#a2]].', 'See [[#a1]].'], ['Po [[#a2]].', 'See [[#s1]].'], 'en')

    expect(words).toContain('Article 1. Cena')
    expect(words).toContain('jedan EN')
  })

  it('names nothing where the references stayed and the sentence around them changed', () => {
    expect(shown(['Po [[#a1]] i [[#s1]].', ''], ['Prema [[#a1]] i [[#s1]].', ''], 'sr')).not.toContain('(')
  })

  it('names nothing in a box that is wholly new', () => {
    expect(shown(null, ['Po [[#a1]] i [[#s1]].', ''], 'sr')).not.toContain('(')
  })
})
