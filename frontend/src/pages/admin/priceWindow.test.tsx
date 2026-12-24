import { act, configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import { useClock } from '../../clock/useClock'
import { clearResourceCache, timesDropped } from '../../data/client'
import type { PriceStandingRow } from '../../data/types'
import { must } from '../../test/at'
import { members, pricesOnTheServer, sentIn, THE_DAY, theRows, type Prices } from '../../test/pricesOnTheServer'
import { moderatorWith, renderAt } from '../../test/render'
import { answeredWith, refused } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { WHEN_WRITING_A_PRICE } from './priceWrites'
import { setupUser, type Pressing } from '../../test/user'

/**
 * „IZMENA CENE”: what is typed, whom the change touches, what is sent and what happens when somebody else was faster (the
 * plan of 23.12.2026, step C2 and the table „Ose”).
 *
 * <p><b>NO TWO NUMBERS OF THE SAMPLE ARE THE SAME</b>: who owes in dinars and in euro, whose code is prepared, whom the balance
 * covers and how many payments are written down are five numbers, so a sentence that read the wrong one says another. The
 * row in sale is never the first, and what the server says while the window is open is never what the table said.
 */

vi.setConfig({ testTimeout: SLOW })
configure({ asyncUtilTimeout: SLOW / 2 })

it('waits less than a case has, so a miss is an assertion and never the clock', () => {
  expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
})

const REGULAR = '1. do 31. decembra'
const LATE = '1. januara do 31. marta'
const JUNIOR = 'Uzrast do 14 godina'
const FEE = 'Taksa za obradu plaćanja'
const REFERRAL = 'Preporuka novog člana'

const COUNTED = {
  regular: { inDinars: members(7, 5, 3), inEuro: members(2, 1, 1), recorded: 14 },
  processing: { inEuro: members(4, 1, 6), recorded: 11 },
}

let server: Prices | null = null
const theServer = () => must(server, 'a server')

/** The clock of the window that stands open, for a day that turns without a press taking the focus. */
let turnTheDay: (day: string) => void = () => undefined

/** Turns the day while a window stands open, and back again. */
function Midnight() {
  const { simulate } = useClock()
  turnTheDay = simulate

  return (
    <>
      <button type="button" onClick={() => simulate('2027-01-01')}>
        ponoć
      </button>
      <button type="button" onClick={() => simulate(THE_DAY)}>
        vrati dan
      </button>
    </>
  )
}

async function open(name: string, more: Partial<Prices> = {}, locale = 'sr') {
  server = pricesOnTheServer({ rows: theRows(COUNTED), ...more })

  const user = setupUser()

  renderAt(`/${locale}/administracija/cenovnik`, 'superadmin', null, moderatorWith([]), THE_DAY, <Midnight />)
  await user.click(await screen.findByRole('button', { name }))

  return { user, window: within(await screen.findByRole('dialog')) }
}

afterEach(() => {
  server?.stop()
  server = null
  clearResourceCache()
})

type Inside = ReturnType<typeof within>

const NAME = 'Naziv'
const RSD = 'Iznos u dinarima'
const EUR = 'Iznos u evrima'
const type = async (user: Pressing, window: Inside, box: string, said: string) => {
  await user.clear(window.getByLabelText(box))
  await user.type(window.getByLabelText(box), said)
}
const account = (window: Inside) => window.getByRole('group')
/** What the account says, sentence by sentence, once it has been counted. */
const says = async (window: Inside) => {
  await waitFor(() => expect(within(account(window)).queryByRole('status')).toBeNull())

  return within(account(window))
    .queryAllByRole('paragraph')
    .map((one) => one.textContent)
}
const understand = (window: Inside) => window.getByRole('checkbox', { name: 'Razumem da menjam cenu dok prodaja traje' })
const save = (user: Pressing, window: Inside) => user.click(window.getByRole('button', { name: 'Sačuvaj' }))
const sent = () => theServer().asked.filter((one) => one.init?.method === 'PUT').map((one) => ({ path: one.path, body: sentIn(one.init) }))
/** The row as the server has it now, changed by somebody else behind an open window. */
const elsewhere = (key: string, how: Partial<PriceStandingRow>) => {
  theServer().rows = theServer().rows.map((one) => (one.key === key ? { ...one, ...how } : one))
}

const DINARS = (words: string) => `${words} nov iznos i nov QR kod na strani "Moja članarina".`
const PREPARED = (count: number) =>
  `Članova kojima je kod za plaćanje već pripremljen: ${String(count)}. Ko plati po ranije sačuvanom kodu, šalje dosadašnji iznos, i ta uplata čeka odluku.`
const TABLE = 'Tabela cena na portalu i u Pravilniku menja se odmah.'
const FIXED = 'Pravilnik kaže da je dinarska cena fiksirana za celu sezonu.'

describe('whom a change of a row in sale touches', () => {
  it('says each currency by its own number, whose code is prepared, whom the balance covers and what stays', async () => {
    const { window } = await open(REGULAR)

    expect(window.getByRole('heading', { level: 3, name: 'Šta ova izmena menja: ovaj red važi danas, 23. 12. 2026.' })).toBeVisible()
    expect(await says(window)).toEqual([
      DINARS('7 članova koji plaćaju u dinarima, a još nisu platili, odmah dobija'),
      PREPARED(5),
      '2 člana koji plaćaju u evrima, a još nisu platili, odmah dobijaju nov iznos na strani "Moja članarina".',
      '4 člana danas nemaju šta da uplate, jer im balans pokriva sve ili je red besplatan.',
      `${TABLE} ${FIXED}`,
      'Ostaje kako jeste: 14 upisanih uplata po ovom redu, balans koji je članovima već obećan i zamrznute sezone.',
    ])
    expect(window.getByText('Portal nikom ne šalje poruku o novoj ceni.')).toBeVisible()
    expect(window.getByText('Dani ovog reda (1.12. - 31.12.) i pravo rangiranja se ovde ne menjaju.')).toBeVisible()
    expect(window.getByText('40 EUR × 120 = 4.800 RSD')).toBeVisible()
  })

  it('names nobody', async () => {
    const { window } = await open(REGULAR)

    expect((await says(window)).join(' ')).not.toMatch(/Mila|Petrović|video|videli/)
  })

  it('says of the dinars alone nothing about who pays in euro, and the other way round', async () => {
    const { user, window } = await open(REGULAR)

    await type(user, window, RSD, '5000')
    expect(await says(window)).toEqual([
      DINARS('7 članova koji plaćaju u dinarima, a još nisu platili, odmah dobija'),
      PREPARED(5),
      '3 člana danas nemaju šta da uplate, jer im balans pokriva sve ili je red besplatan. Ako podigneš iznos, to može da se promeni.',
      `${TABLE} ${FIXED}`,
      expect.stringMatching(/^Ostaje kako jeste: 14 /),
    ])
    expect(window.getByText('bilo 4.800 RSD')).toBeVisible()
    expect(window.queryByText('bilo 40 EUR')).toBeNull()

    await type(user, window, RSD, '4800')
    await type(user, window, EUR, '39')
    expect(await says(window)).toEqual([
      '2 člana koji plaćaju u evrima, a još nisu platili, odmah dobijaju nov iznos na strani "Moja članarina".',
      '1 član danas nema šta da uplati, jer mu balans pokriva sve ili je red besplatan.',
      TABLE,
      expect.stringMatching(/^Ostaje kako jeste: 14 /),
    ])
    expect(window.getByText('bilo 40 EUR')).toBeVisible()
    expect(window.getByText('39 EUR × 120 = 4.680 RSD')).toBeVisible()
  })

  it('warns whom the balance covers only where the amount goes up, in either currency', async () => {
    const { user, window } = await open(REGULAR)
    const WARNS = /Ako podigneš iznos/

    await says(window)
    await type(user, window, RSD, '4000')
    expect(account(window)).not.toHaveTextContent(WARNS)
    await type(user, window, EUR, '41')
    expect(account(window)).toHaveTextContent(WARNS)
    await type(user, window, EUR, '40')
    expect(account(window)).not.toHaveTextContent(WARNS)
  })

  it.each([
    [1, '1 član koji plaća u dinarima, a još nije platio, odmah dobija'],
    [2, '2 člana koji plaćaju u dinarima, a još nisu platili, odmah dobijaju'],
    [5, '5 članova koji plaćaju u dinarima, a još nisu platili, odmah dobija'],
    [21, '21 član koji plaća u dinarima, a još nije platio, odmah dobija'],
  ])('says it of %i in the form the number asks', async (count, words) => {
    const { window } = await open(REGULAR, { rows: theRows({ regular: { inDinars: members(count), inEuro: members(0) } }) })

    expect((await says(window))[0]).toBe(DINARS(words))
  })

  it('says nobody owes where nobody does, and that nobody is touched where only the other currency is', async () => {
    const { window } = await open(REGULAR, { rows: theRows({ regular: { inDinars: members(0), inEuro: members(0) } }) })

    expect((await says(window))[0]).toBe('Danas niko ne duguje po ovom redu.')
  })

  it('says nobody is touched today by the currency nobody pays in, while others owe in the other', async () => {
    const { user, window } = await open(REGULAR, { rows: theRows({ regular: { inEuro: members(0) } }) })

    await says(window)
    await type(user, window, EUR, '41')
    expect((await says(window))[0]).toBe('Ova izmena danas nikome ne menja iznos.')
  })

  it('has no day in the heading of the junior price, which is in force the whole season', async () => {
    const { window } = await open(JUNIOR)

    expect(window.getByRole('heading', { level: 3, name: 'Šta ova izmena menja' })).toBeVisible()
    expect((await says(window))[0]).toBe(DINARS('3 člana koji plaćaju u dinarima, a još nisu platili, odmah dobijaju'))
    expect(window.queryByText(/^Dani ovog reda/)).toBeNull()
    expect(understand(window)).toBeVisible()
  })
})

describe('a change of the other rows', () => {
  it('says of a row not in sale when it comes next, and asks for no understanding', async () => {
    const { user, window } = await open(LATE)

    expect(window.getByRole('heading', { level: 3, name: 'Ovaj red danas ne važi' })).toBeVisible()
    expect(await says(window)).toEqual([
      'Sledeći put važi od 1. 1. 2027. za sezonu 2027.',
      'Ova izmena danas nikome ne menja iznos.',
      TABLE,
      'Ostaje kako jeste: 0 upisanih uplata po ovom redu, balans koji je članovima već obećan i zamrznute sezone.',
    ])
    expect(window.queryByRole('checkbox')).toBeNull()
    await type(user, window, EUR, '55')
    await save(user, window)
    expect(await screen.findByText('Cena je sačuvana.')).toBeVisible()
    expect(sent()).toEqual([{ path: '/api/pricing/late', body: { label: LATE, eur: 55, rsd: 6000, seen: { label: LATE, eur: 50, rsd: 6000 } } }])
  })

  it('says of the charge that it is in the text of the rulebook too, never of the balance that a rise reaches it', async () => {
    const { user, window } = await open(FEE)

    expect(screen.getByRole('dialog', { name: `Izmena iznosa: ${FEE}` })).toBeVisible()
    expect(window.queryByLabelText(RSD)).toBeNull()
    expect(window.queryByText(/× 120/)).toBeNull()
    await says(window)
    await type(user, window, EUR, '4')
    expect(await says(window)).toEqual([
      '4 člana iz inostranstva koji još nisu platili odmah dobijaju nov zbir članarine i takse na strani "Moja članarina".',
      '6 članova danas nema šta da uplati, jer im balans pokriva sve ili je red besplatan.',
      'Iznos takse piše i u tekstu Pravilnika, gde se ne menja sam. Otvori Statične strane u novoj kartici',
      'Ostaje kako jeste: 11 upisanih uplata sa taksom.',
    ])

    const link = window.getByRole('link', { name: 'Otvori Statične strane u novoj kartici' })

    expect(link).toHaveAttribute('href', '/sr/administracija/strane')
    expect(link).toHaveAttribute('target', '_blank')
    await user.click(understand(window))
    await save(user, window)
    await screen.findByText('Cena je sačuvana.')
    expect(sent()).toEqual([{ path: '/api/pricing/processing', body: { label: FEE, eur: 4, rsd: null, seen: { label: FEE, eur: 3, rsd: null } } }])
  })

  it('says of an open referral that it moves the season on sale too, and until when it may be changed', async () => {
    const { user, window } = await open(REFERRAL, {
      rows: theRows({ referral: { locked: false, lockMovesOn: '2027-11-21', alsoMovesSeason: 2027 } }),
    })

    expect(await says(window)).toEqual([
      'Izmena važi za svakog novog člana kome se članarina aktivira posle nje, i to već u sezoni 2027, koja je sada u prodaji, a ne samo u narednoj.',
      'Od 21. 11. 2027. iznos se više ne menja.',
      'Ostaje kako jeste: 6 ranije upisanih nagrada.',
    ])
    expect(window.queryByRole('checkbox')).toBeNull()
    await type(user, window, RSD, '720')
    await save(user, window)
    await screen.findByText('Cena je sačuvana.')
    expect(sent()[0]?.body).toEqual({ label: REFERRAL, eur: 5, rsd: 720, seen: { label: REFERRAL, eur: 5, rsd: 600 } })
  })

  it('says of a locked referral when it opens again, and lets nothing be typed or saved', async () => {
    const { user, window } = await open(REFERRAL)

    expect(window.getByText(/^Iznos preporuke za sezonu 2027 se više ne menja\./)).toBeVisible()
    expect(window.getByText(/^Od 1\. 1\. 2027\. iznos ponovo može da se menja\./)).toBeVisible()
    expect(window.getAllByRole('button').map((one) => one.textContent)).toEqual(['Zatvori'])

    for (const box of [NAME, RSD, EUR]) {
      expect(window.getByLabelText(box)).toHaveAttribute('readonly')
    }

    await user.type(window.getByLabelText(EUR), '9')
    expect(window.getByLabelText(EUR)).toHaveValue('5')
    expect(window.queryByRole('group')).toBeNull()
  })
})

describe('what stops a save', () => {
  it.each([
    [RSD, '4.800', 'Unesi ceo broj.'],
    [RSD, '4800,00', 'Unesi ceo broj.'],
    [RSD, '4 800', 'Unesi broj.'],
    [EUR, '41.5', 'Unesi ceo broj.'],
    [EUR, '1001', 'Najveća dozvoljena vrednost je 1.000.'],
    [RSD, '200001', 'Najveća dozvoljena vrednost je 200.000.'],
    [RSD, '-1', 'Najmanja dozvoljena vrednost je 0.'],
  ])('is %s holding „%s”, said beside the box and never sent', async (box, typed, words) => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await user.click(understand(window))
    await type(user, window, box, typed)
    await save(user, window)
    expect(window.getByLabelText(box)).toBeInvalid()
    expect(window.getByLabelText(box)).toHaveAccessibleDescription(words)
    expect(window.getByLabelText(box)).toHaveFocus()
    expect(window.getByLabelText(box)).toHaveValue(typed)
    expect(sent()).toEqual([])
  })

  it.each([NAME, RSD, EUR])('is an empty box, „%s”', async (box) => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await user.clear(window.getByLabelText(box))
    await save(user, window)
    expect(window.getByLabelText(box)).toHaveAccessibleDescription('Ovo polje je obavezno.')
    expect(sent()).toEqual([])
    await user.type(window.getByLabelText(box), '1')
    expect(window.getByLabelText(box)).not.toBeInvalid()
  })

  it.each([[EUR, '040'], [RSD, '04800']])('is nothing changed, spaces around a name and noughts before „%s” included', async (box, padded) => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await save(user, window)
    expect(window.getByText('Nijedan podatak nije izmenjen.')).toBeVisible()
    await user.type(window.getByLabelText(NAME), '  ')
    expect(window.queryByText('Nijedan podatak nije izmenjen.')).toBeNull()
    await type(user, window, box, padded)
    await save(user, window)
    expect(window.getByText('Nijedan podatak nije izmenjen.')).toBeVisible()
    expect(sent()).toEqual([])
  })

  it('is „Razumem” not ticked on a row in sale, and the press leads to it', async () => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await type(user, window, RSD, '5000')
    await save(user, window)
    expect(understand(window)).toHaveFocus()
    expect(understand(window)).toHaveAccessibleDescription('Označi da razumeš, pa sačuvaj ponovo.')
    expect(sent()).toEqual([])
    await user.click(understand(window))
    expect(understand(window)).not.toBeInvalid()
    await save(user, window)
    expect(await screen.findByText('Cena je sačuvana.')).toBeVisible()
    expect(sent()).toHaveLength(1)
  })

  it('is „Razumem” ticked and taken back', async () => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await type(user, window, RSD, '5000')
    await user.click(understand(window))
    await user.click(understand(window))
    await save(user, window)
    expect(understand(window)).toHaveFocus()
    expect(sent()).toEqual([])
  })

  it('is whom it touches not being there yet: the press leads to the account and sends nothing', async () => {
    let let_go: (answer: null) => void = () => undefined
    let reads = 0
    const { user, window } = await open(LATE, {
      answering: (path) => {
        if (path !== '/api/pricing/standing') {
          return null
        }

        reads += 1

        /* The first is the table's; the window's own does not come back until it is let go. */
        return reads === 2
          ? new Promise<Response>((done) => (let_go = () => done(new Response(JSON.stringify({ countedAt: '', seasonOnSale: 2027, nextPeriod: { key: 'late', startsOn: '2027-01-01' }, rows: theServer().rows })))))
          : null
      },
    })

    await type(user, window, EUR, '55')
    await save(user, window)
    expect(account(window)).toHaveFocus()
    expect(sent()).toEqual([])
    act(() => let_go(null))
    expect((await says(window))[0]).toMatch(/^Sledeći put važi/)
    expect(window.getByLabelText(EUR)).toHaveValue('55')
    await save(user, window)
    await screen.findByText('Cena je sačuvana.')
  })

  it.each([
    ['the server fails', () => answeredWith(500)],
    ['the row is not in the answer', () => new Response(JSON.stringify({ countedAt: '', seasonOnSale: 2027, nextPeriod: { key: 'late', startsOn: '2027-01-01' }, rows: [] }))],
  ])('is whom it touches not being read (%s), said and asked again', async (_what, failure) => {
    let failing = false
    const { user, window } = await open(LATE, { answering: (path) => (failing && path === '/api/pricing/standing' ? failure() : null) })

    await says(window)
    await user.click(window.getByRole('button', { name: 'Odustani' }))
    failing = true
    await user.click(screen.getByRole('button', { name: LATE }))

    const again = within(await screen.findByRole('dialog'))

    expect(await again.findByText('Portal trenutno ne može da proveri koga izmena pogađa, pa ne može ni da je sačuva.')).toBeVisible()
    await type(user, again, EUR, '55')
    await save(user, again)
    expect(sent()).toEqual([])
    failing = false
    await user.click(again.getByRole('button', { name: 'Pokušaj ponovo: koga izmena pogađa' }))
    await waitFor(() => expect(again.queryByText(/^Portal trenutno ne može/)).toBeNull())
    await says(again)
    expect(again.getByLabelText(EUR)).toHaveValue('55')
    await save(user, again)
    await screen.findByText('Cena je sačuvana.')
  })
})

describe('a save', () => {
  it('sends the row as it stands on the server and not as the table had it, closes, says so and draws the new price', async () => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await type(user, window, RSD, '5000')
    await user.click(understand(window))

    const before = { pricing: timesDropped('pricing'), roster: timesDropped('roster') }

    await save(user, window)
    expect(await screen.findByText('Cena je sačuvana.')).toBeVisible()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(sent()).toEqual([{ path: '/api/pricing/regular', body: { label: REGULAR, eur: 40, rsd: 5000, seen: { label: REGULAR, eur: 40, rsd: 4800 } } }])
    expect(await screen.findByText('5.000 RSD')).toBeVisible()
    expect(screen.getByText('bilo 4.800 RSD')).toBeVisible()
    expect(screen.getByRole('button', { name: REGULAR })).toHaveFocus()
    /* The list everybody reads, and what each member owes, are read again. */
    expect(timesDropped('pricing')).toBeGreaterThan(before.pricing)
    expect(timesDropped('roster')).toBe(before.roster + 1)
  })

  it('of the name alone asks for no understanding on a row in sale, says no amount changes, and sends the name without the spaces around it', async () => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await type(user, window, NAME, '  Decembar ')
    expect(await says(window)).toEqual(['Menja se samo naziv ovog reda. Svi iznosi ostaju isti.', TABLE])
    expect(window.queryByRole('checkbox')).toBeNull()
    expect(window.queryByText(/^Portal nikom ne šalje/)).toBeNull()
    await save(user, window)
    expect(await screen.findByText('Naziv je sačuvan.')).toBeVisible()
    expect(sent()[0]?.body).toEqual({ label: 'Decembar', eur: 40, rsd: 4800, seen: { label: REGULAR, eur: 40, rsd: 4800 } })
  })

  it('of the name of the charge says nothing of the table of prices', async () => {
    const { user, window } = await open(FEE)

    await says(window)
    await type(user, window, NAME, 'Taksa')
    expect(await says(window)).toEqual(['Menja se samo naziv ovog reda. Svi iznosi ostaju isti.'])
  })

  it('goes once on two quick presses, and says that it is being sent', async () => {
    let let_go: () => void = () => undefined
    const { user, window } = await open(LATE, {
      answering: (_path, init) => (init?.method === 'PUT' ? new Promise<Response>((done) => (let_go = () => done(new Response('{}')))) : null),
    })

    await says(window)
    await type(user, window, EUR, '55')
    await user.dblClick(window.getByRole('button', { name: 'Sačuvaj' }))
    expect(await window.findByText('Šalje se')).toBeVisible()
    await user.click(window.getByRole('button', { name: 'Sačuvaj' }))
    expect(sent()).toHaveLength(1)
    let_go()
    await screen.findByText('Cena je sačuvana.')
    expect(sent()).toHaveLength(1)
  })

  it('goes from the keyboard', async () => {
    const { user, window } = await open(REGULAR)

    await says(window)
    window.getByLabelText(RSD).focus()
    await user.keyboard('{Control>}a{/Control}5000')
    understand(window).focus()
    await user.keyboard(' {Tab}')
    expect(window.getByRole('button', { name: 'Sačuvaj' })).toHaveFocus()
    await user.keyboard('{Enter}')
    await screen.findByText('Cena je sačuvana.')
  })
})

describe('a name that says other days', () => {
  it('is warned about and not refused', async () => {
    const { user, window } = await open(LATE)
    const WARNS = /^U nazivu piše dan ili mesec koji nije među danima ovog reda \(1\.1\. - 31\.3\.\)/

    await says(window)
    expect(window.queryByText(WARNS)).toBeNull()
    await type(user, window, NAME, '1. januara do 31. maja')
    expect(window.getByText(WARNS)).toBeVisible()
    await save(user, window)
    expect(await screen.findByText('Naziv je sačuvan.')).toBeVisible()
  })
})

describe('somebody else was faster', () => {
  const MOVED = 'Ovaj red je u međuvremenu promenjen, pa ništa nije sačuvano.'

  it('shows the price that stands now, keeps what was typed and asks for the understanding again', async () => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await type(user, window, RSD, '5000')
    await user.click(understand(window))
    elsewhere('regular', { eur: 41, rsd: 4900 })
    await save(user, window)

    expect(await window.findByText(MOVED)).toBeVisible()
    expect(document.activeElement).toHaveTextContent(MOVED)
    expect(await window.findByText(/Sada je: 4\.900 RSD, 41 EUR\. Tvoj unos je ostao\. Proveri ga i sačuvaj ponovo\.$/)).toBeVisible()
    expect(window.getByLabelText(RSD)).toHaveValue('5000')
    /* The box nobody touched follows the row, so a save does not put the old euro price back. */
    expect(window.getByLabelText(EUR)).toHaveValue('41')
    expect(window.getByText('bilo 4.900 RSD')).toBeVisible()
    expect(understand(window)).not.toBeChecked()

    await save(user, window)
    expect(understand(window)).toHaveFocus()
    expect(sent()).toHaveLength(1)
    await user.click(understand(window))
    await save(user, window)
    await screen.findByText('Cena je sačuvana.')
    expect(sent()[1]?.body).toEqual({ label: REGULAR, eur: 41, rsd: 5000, seen: { label: REGULAR, eur: 41, rsd: 4900 } })
  })

  it('says so before anything is sent where the table was old, and only over something typed', async () => {
    const { user, window } = await open(LATE, {
      answering: (path) => {
        /* Between the table and the window the euros moved. */
        if (path === '/api/pricing/standing' && theServer().asked.filter((one) => one.path === path).length === 2) {
          elsewhere('late', { eur: 52 })
        }

        return null
      },
    })

    await says(window)
    expect(window.queryByText(MOVED)).toBeNull()
    await type(user, window, RSD, '6100')
    expect(window.queryByText(MOVED)).toBeNull()
    await save(user, window)
    await screen.findByText('Cena je sačuvana.')
    expect(sent()[0]?.body).toEqual({ label: LATE, eur: 52, rsd: 6100, seen: { label: LATE, eur: 52, rsd: 6000 } })
  })

  it('locks the window where the referral was locked in the meantime, and what was typed is still there', async () => {
    const { user, window } = await open(REFERRAL, {
      rows: theRows({ referral: { locked: false, lockMovesOn: '2027-11-21', alsoMovesSeason: 2027 } }),
      answering: (_path, init) => {
        if (init?.method !== 'PUT') {
          return null
        }

        elsewhere('referral', { locked: true, lockMovesOn: '2028-01-01', alsoMovesSeason: null })

        return refused('theReferralIsSettledForTheComingSeason', 409)
      },
    })

    await says(window)
    await type(user, window, EUR, '7')
    await save(user, window)
    expect(await window.findByText(/^Od 1\. 1\. 2028\. iznos ponovo može/)).toBeVisible()
    expect(window.getByText(/^Iznos za preporuku je od 21\. novembra utvrđen/)).toBeVisible()
    expect(window.getByLabelText(EUR)).toHaveValue('7')
    expect(window.queryByRole('button', { name: 'Sačuvaj' })).toBeNull()
  })

  it('asks again who owes when the day turns under an open window, and takes the understanding back', async () => {
    const { user, window } = await open(LATE)

    await says(window)
    await type(user, window, EUR, '55')
    elsewhere('late', { inSaleNow: true, startsOn: null, startsForSeason: null, inEuro: members(9) })
    await user.click(screen.getByRole('button', { name: 'ponoć', hidden: true }))
    expect(await window.findByRole('heading', { level: 3, name: 'Šta ova izmena menja: ovaj red važi danas, 1. 1. 2027.' })).toBeVisible()
    expect((await says(window))[0]).toMatch(/^9 članova koji plaćaju u evrima/)
    expect(window.getByLabelText(EUR)).toHaveValue('55')
    await save(user, window)
    expect(understand(window)).toHaveFocus()
    expect(sent()).toEqual([])
  })

  it('names the season the last answer sells, and not the one of the table it was opened from', async () => {
    const { user, window } = await open(REFERRAL, {
      rows: theRows({ referral: { locked: true, lockMovesOn: '2028-01-01', alsoMovesSeason: null } }),
    })

    expect(await window.findByText(/^Iznos preporuke za sezonu 2027/)).toBeVisible()
    theServer().season = 2028
    await user.click(screen.getByRole('button', { name: 'ponoć', hidden: true }))
    expect(await window.findByText(/^Iznos preporuke za sezonu 2028/)).toBeVisible()
  })

  it('names the season the table was sold for until its own answer is there', async () => {
    const { window } = await open(REFERRAL, {
      season: 2029,
      rows: theRows({ referral: { locked: true, lockMovesOn: '2028-01-01', alsoMovesSeason: null } }),
      answering: (path) =>
        path === '/api/pricing/standing' && theServer().asked.filter((one) => one.path === path).length === 2 ? new Promise<Response>(() => undefined) : null,
    })

    expect(window.getByText(/^Iznos preporuke za sezonu 2029/)).toBeVisible()
  })

  it('never lets the answer of the day before stand over the one of today', async () => {
    let of_yesterday: () => void = () => undefined
    const { user, window } = await open(REGULAR, {
      answering: (path) => {
        if (path !== '/api/pricing/standing' || theServer().asked.filter((one) => one.path === path).length !== 2) {
          return null
        }

        const rows = theRows(COUNTED)

        return new Promise<Response>((done) => {
          of_yesterday = () =>
            done(new Response(JSON.stringify({ countedAt: '', seasonOnSale: 2027, nextPeriod: { key: 'late', startsOn: '2027-01-01' }, rows })))
        })
      },
    })

    elsewhere('regular', { inSaleNow: false, startsOn: '2027-12-01', startsForSeason: 2028 })
    await user.click(screen.getByRole('button', { name: 'ponoć', hidden: true }))
    expect(await window.findByRole('heading', { level: 3, name: 'Ovaj red danas ne važi' })).toBeVisible()
    await act(async () => {
      of_yesterday()
      await Promise.resolve()
    })
    await says(window)
    expect(window.getByRole('heading', { level: 3 })).toHaveTextContent('Ovaj red danas ne važi')
  })

  it('takes back an understanding given before midnight', async () => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await user.click(understand(window))
    expect(understand(window)).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'ponoć', hidden: true }))
    await waitFor(() => expect(understand(window)).not.toBeChecked())
  })
})

describe('a save that is refused', () => {
  it.each([
    ['a named reason', () => refused('theRowIsFreeInOneCurrencyOnly'), /^Red cenovnika je ili besplatan u obe valute/],
    ['the right taken away', () => answeredWith(404), /^Portal ovaj red više ne nalazi, ili više nemaš pravo na cenovnik\./],
    ['the session gone', () => answeredWith(401), /^U međuvremenu si odjavljen, pa ništa nije sačuvano\./],
    ['the server down', () => answeredWith(500), /^Ništa nije sačuvano \(greška 500\)\./],
    ['no server at all', () => Promise.reject(new TypeError('no network')), /^Portal nije uspeo da dođe do servera\./],
  ])('says why (%s), stays open, and keeps what was typed', async (_what, answer, words) => {
    let failing = true
    const { user, window } = await open(LATE, { answering: (_path, init) => (failing && init?.method === 'PUT' ? answer() : null) })

    await says(window)
    await type(user, window, EUR, '0')
    await save(user, window)
    expect(await window.findByText(words)).toBeVisible()
    expect(window.getByLabelText(EUR)).toHaveValue('0')
    failing = false
    await type(user, window, EUR, '55')
    await says(window)
    await save(user, window)
    await screen.findByText('Cena je sačuvana.')
  })
})

describe('every reason the server refuses a price by', () => {
  /** What the window says of each, in the words of the dictionary and not in its keys: a reason under another's sentence is
   *  seen here and nowhere else. */
  const SAYS: Record<string, string> = {
    theFormIsNotComplete: 'Nedostaje naziv, cena u evrima ili cena u dinarima.',
    theNameIsLongerThanTheFormAllows: 'Naziv sme da ima najviše 80 karaktera.',
    theAmountIsNotWhole: 'Cena mora da bude ceo broj, bez tačaka i zareza.',
    theAmountIsNotKeptExactly: 'Cena ne sme da bude negativna niti veća od najvećeg iznosa koji portal može da zapiše.',
    theAmountIsMoreThanARowMayCost: 'Cena je veća od najveće dozvoljene: 1.000 EUR i 200.000 RSD.',
    theFeeHasNoDinarPrice: 'Taksa za obradu plaćanja nema dinarsku cenu, jer se u dinarima ne plaća posredniku.',
    theRowIsFreeInOneCurrencyOnly: 'Red cenovnika je ili besplatan u obe valute, ili ima iznos u obe. Nula samo u jednoj se ne prihvata.',
    theReferralIsSettledForTheComingSeason: 'Iznos za preporuku je od 21. novembra utvrđen za sezonu koja se obnavlja i menja se samo za narednu.',
    thePriceListHasMoved: 'Ovaj red je u međuvremenu promenjen, pa ništa nije sačuvano.',
  }

  it('has its sentence here, and no reason is here that the window does not know', () => {
    expect(Object.keys(SAYS).sort()).toEqual(Object.keys(WHEN_WRITING_A_PRICE).sort())
  })

  it.each(Object.entries(SAYS))('%s', async (reason, words) => {
    const { user, window } = await open(LATE, { answering: (_path, init) => (init?.method === 'PUT' ? refused(reason) : null) })

    await says(window)
    await type(user, window, EUR, '55')
    await save(user, window)
    expect(await window.findByText(words)).toBeVisible()
    expect(window.getByLabelText(EUR)).toHaveValue('55')
  })
})

describe('„Razumem”', () => {
  const AGAIN = 'Potvrda više ne važi, jer je iznos promenjen ili su članovi ponovo prebrojani. Proveri i označi ponovo.'
  const LATER = 'Može da se označi tek kad se učita koga izmena pogađa.'
  /** It is not ticked, it says why, and a press sends nothing and leads to it. */
  const isAskedAgain = async (user: Pressing, window: Inside) => {
    const before = sent().length

    expect(understand(window)).not.toBeChecked()
    expect(understand(window)).toHaveAccessibleDescription(AGAIN)
    expect(window.getByText(AGAIN)).toHaveAttribute('role', 'status')
    await save(user, window)
    expect(understand(window)).toHaveFocus()
    expect(understand(window)).toBeInvalid()
    expect(sent()).toHaveLength(before)
    await user.click(understand(window))
    expect(understand(window)).not.toBeInvalid()
    expect(understand(window)).not.toHaveAccessibleDescription()
    await save(user, window)
    await screen.findByText('Cena je sačuvana.')
    expect(sent()).toHaveLength(before + 1)
  }
  /** Holds back the readings of the window from the second on, or from the moment it is told to. */
  const holding = (from: () => boolean) => {
    const held: (() => void)[] = []

    return {
      let_go: async () => {
        await act(async () => {
          held.forEach((one) => one())
          await Promise.resolve()
        })
      },
      answering: (path: string) =>
        path === '/api/pricing/standing' && from()
          ? new Promise<Response>((done) => {
              held.push(() => done(new Response(JSON.stringify(theServer().standing()))))
            })
          : null,
    }
  }
  const reads = () => theServer().asked.filter((one) => one.path === '/api/pricing/standing').length

  it('is of the amount it was said over, and not of the next one', async () => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await type(user, window, RSD, '5000')
    await user.click(understand(window))
    await type(user, window, RSD, '48000')
    await isAskedAgain(user, window)
    expect(sent()[0]?.body).toMatchObject({ rsd: 48000 })
  })

  it('is asked again of an amount typed back to what it was said over', async () => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await type(user, window, RSD, '5000')
    await user.click(understand(window))
    await type(user, window, RSD, '48000')
    await type(user, window, RSD, '5000')
    await isAskedAgain(user, window)
    expect(sent()[0]?.body).toMatchObject({ rsd: 5000 })
  })

  it('is asked again where it was said before anything was typed', async () => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await user.click(understand(window))
    expect(understand(window)).toBeChecked()
    await type(user, window, RSD, '48000')
    await isAskedAgain(user, window)
  })

  it('is asked again where it was said over the euros and the dinars were changed after it', async () => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await type(user, window, EUR, '45')
    expect((await says(window))[0]).toMatch(/^2 člana koji plaćaju u evrima/)
    await user.click(understand(window))
    await type(user, window, RSD, '48000')
    expect((await says(window))[0]).toMatch(/^7 članova koji plaćaju u dinarima/)
    await isAskedAgain(user, window)
  })

  it('is asked again where it was said over the dinars and the euros were changed after it', async () => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await type(user, window, RSD, '5000')
    await user.click(understand(window))
    await type(user, window, EUR, '45')
    await isAskedAgain(user, window)
  })

  it('takes no tick before the numbers are there, says why, and takes it over them', async () => {
    const held = holding(() => reads() === 2)
    const { user, window } = await open(REGULAR, { answering: held.answering })

    elsewhere('regular', { rsd: 7000, inDinars: members(33, 5, 3) })
    await type(user, window, RSD, '5000')
    expect(understand(window)).toHaveAttribute('aria-disabled', 'true')
    expect(understand(window)).toHaveAccessibleDescription(LATER)
    await user.click(understand(window))
    expect(understand(window)).not.toBeChecked()
    act(() => understand(window).focus())
    await user.keyboard(' ')
    expect(understand(window)).not.toBeChecked()
    await held.let_go()
    expect((await says(window))[0]).toMatch(/^33 člana koji plaćaju u dinarima/)
    expect(understand(window)).not.toBeChecked()
    expect(understand(window)).not.toHaveAttribute('aria-disabled')
    expect(understand(window)).not.toHaveAccessibleDescription()
    await save(user, window)
    expect(sent()).toEqual([])
    await user.click(understand(window))
    await save(user, window)
    await screen.findByText('Cena je sačuvana.')
    expect(sent()[0]?.body).toMatchObject({ rsd: 5000, seen: { rsd: 7000 } })
  })

  it('takes no tick after somebody else was faster until the new numbers are there, and then a new one', async () => {
    let holds = false
    const held = holding(() => holds)
    const { user, window } = await open(REGULAR, { answering: held.answering })

    await says(window)
    await type(user, window, RSD, '5000')
    await user.click(understand(window))
    elsewhere('regular', { rsd: 7000, inDinars: members(33, 5, 3) })
    holds = true
    await save(user, window)
    await window.findByText('Ovaj red je u međuvremenu promenjen, pa ništa nije sačuvano.')
    expect(understand(window)).toHaveAccessibleDescription(LATER)
    await user.click(understand(window))
    expect(understand(window)).not.toBeChecked()
    holds = false
    await held.let_go()
    expect((await says(window))[0]).toMatch(/^33 člana/)
    expect(window.getByLabelText(RSD)).toHaveValue('5000')
    await isAskedAgain(user, window)
    expect(sent()[1]?.body).toMatchObject({ rsd: 5000, seen: { rsd: 7000 } })
  })

  it('is neither asked for the name nor taken back by it', async () => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await type(user, window, RSD, '5000')
    await user.click(understand(window))
    await type(user, window, NAME, 'Decembar')
    expect(understand(window)).toBeChecked()
    await save(user, window)
    await screen.findByText('Cena je sačuvana.')
    expect(sent()[0]?.body).toMatchObject({ label: 'Decembar', rsd: 5000 })
  })

  it('says nothing of an earlier tick to who took it back himself', async () => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await user.click(understand(window))
    await user.click(understand(window))
    await type(user, window, RSD, '5000')
    expect(understand(window)).not.toHaveAccessibleDescription()
  })
})

describe('a window left open over midnight', () => {
  it('asks for the understanding again where the day turned and then turned back', async () => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await type(user, window, RSD, '5000')
    await user.click(understand(window))
    expect(understand(window)).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'ponoć' }))
    await says(window)
    await user.click(screen.getByRole('button', { name: 'vrati dan' }))
    await says(window)
    expect(understand(window)).not.toBeChecked()
    await save(user, window)
    expect(sent()).toEqual([])
  })

  it('does not save unconfirmed a row that came on sale since it was counted, and offers the box', async () => {
    const { user, window } = await open(LATE)

    await says(window)
    await type(user, window, EUR, '55')
    expect(window.queryByRole('checkbox')).toBeNull()
    elsewhere('late', { inSaleNow: true })
    await save(user, window)
    await waitFor(() => expect(understand(window)).toBeVisible())
    expect(sent()).toEqual([])
    await says(window)
    await user.click(understand(window))
    await save(user, window)
    await screen.findByText('Cena je sačuvana.')
    expect(sent()).toHaveLength(1)
  })

  it('does not save where the press cannot ask whether the row is in sale', async () => {
    let failing = false
    const { user, window } = await open(LATE, {
      answering: (path) => (failing && path === '/api/pricing/standing' ? answeredWith(500) : null),
    })

    await says(window)
    await type(user, window, EUR, '55')
    failing = true
    await save(user, window)
    expect(await window.findByText(/^Portal trenutno ne može da proveri/)).toBeVisible()
    expect(sent()).toEqual([])
  })

  it('keeps the focus in the window where the box it stood on leaves with the sale', async () => {
    const { window } = await open(REGULAR)

    await says(window)
    act(() => understand(window).focus())
    elsewhere('regular', { inSaleNow: false })
    act(() => turnTheDay('2027-01-01'))
    await waitFor(() => expect(window.queryByRole('checkbox')).toBeNull())
    expect(account(window)).toHaveFocus()
  })

  it('takes no tick where the numbers could not be read', async () => {
    let reads = 0
    const { user, window } = await open(REGULAR, {
      answering: (path) => (path === '/api/pricing/standing' && ++reads === 2 ? answeredWith(500) : null),
    })

    expect(await window.findByText(/^Portal trenutno ne može da proveri/)).toBeVisible()
    expect(understand(window)).toHaveAttribute('aria-disabled', 'true')
    await user.click(understand(window))
    expect(understand(window)).not.toBeChecked()
  })
})

describe('leaving the window', () => {
  it.each([
    ['the answer is lost', () => Promise.reject(new TypeError('Failed to fetch')), 1],
    ['the server fails after it wrote', () => answeredWith(500), 1],
    ['the server says no by name', () => refused('theAmountIsNotWhole'), 0],
  ])('reads the table, the public list and the members again where a save may have been kept (%s)', async (_what, answer, again) => {
    const { user, window } = await open(LATE, {
      answering: (_path, init) => {
        if (init?.method !== 'PUT') {
          return null
        }

        if (again === 1) {
          elsewhere('late', { rsd: 6500 })
        }

        return answer()
      },
    })
    const dropped = () => (['pricing', 'pricing/standing', 'roster'] as const).map((one) => timesDropped(one))

    await says(window)
    await type(user, window, RSD, '6500')

    const before = dropped()

    await save(user, window)
    await waitFor(() => expect(window.getByRole('button', { name: 'Odustani' })).toBeEnabled())
    await window.findByText(again === 1 ? /^Portal nije uspeo|^Ništa nije/ : /^Cena mora/)
    await says(window)
    expect(dropped()).toEqual(before)
    await user.click(window.getByRole('button', { name: 'Odustani' }))
    expect(dropped().map((now, at) => now - must(before[at], 'a count'))).toEqual([3 * again, again, again])
    await (again === 1 ? screen.findByText('6.500 RSD') : screen.findByText('6.000 RSD'))
  })


  const reads = () => theServer().asked.filter((one) => one.path === '/api/pricing/standing').length

  it('writes nothing, and the table is not read again where nothing moved', async () => {
    const { user, window } = await open(REGULAR)

    await says(window)
    await type(user, window, RSD, '5000')
    await user.click(window.getByRole('button', { name: 'Odustani' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(sent()).toEqual([])
    expect(reads()).toBe(2)
    expect(screen.getByRole('button', { name: REGULAR })).toHaveFocus()
    expect(screen.getByRole('button', { name: /^4\.800 RSD\. Izmena cene: 1\. do 31\. decembra$/ })).toBeVisible()
  })

  it('has the table read again where the window found another row than it showed, a count alone included', async () => {
    const { user, window } = await open(REGULAR, {
      answering: (path) => {
        if (path === '/api/pricing/standing' && reads() === 2) {
          elsewhere('regular', { inDinars: members(20) })
        }

        return null
      },
    })

    expect(screen.getByText('duguje 9 članova')).toBeInTheDocument()
    await says(window)
    await user.click(window.getByRole('button', { name: 'Odustani' }))
    expect(await screen.findByText('duguju 22 člana')).toBeVisible()
    expect(screen.getByRole('button', { name: REGULAR })).toHaveFocus()
  })

  it('opens from the amount too, and gives the focus back to it', async () => {
    server = pricesOnTheServer()

    const user = setupUser()

    renderAt('/sr/administracija/cenovnik', 'superadmin', null, moderatorWith([]), THE_DAY)

    const amount = await screen.findByRole('button', { name: `4.200 RSD. Izmena cene: 21. do 30. novembra` })

    await user.click(amount)
    expect(await screen.findByRole('dialog', { name: 'Izmena cene: 21. do 30. novembra' })).toBeVisible()
    await user.keyboard('{Escape}')
    expect(amount).toHaveFocus()
  })
})
