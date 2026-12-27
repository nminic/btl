import { act, configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readAs } from '../../data/shape'
import { must } from '../../test/at'
import { renderAt } from '../../test/render'
import { answeredWith, did, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import onTheWire from './visitsOnTheWire.json'
import { isVisits, type Visits } from './visitsRead'

/**
 * THE SCREEN „POSETE”, drawn from the answer the server is held to (`visitsOnTheWire.json`, which `VisitsApiTest` reads as
 * well): seven days to 17 March 2027, with two posts of one day and one that was published before the period.
 */

vi.setConfig({ testTimeout: SLOW })
configure({ asyncUtilTimeout: SLOW / 2 })

it('waits less than a case has, so a miss is an assertion and never the clock', () => {
  expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
})

const THE_DAY = '2027-03-17'
const json = (of: unknown) => new Response(JSON.stringify(of), { status: 200, headers: { 'content-type': 'application/json' } })

/** The sample through the shape the screen reads it with, so that a case changes it as what it is. */
async function theSample(): Promise<Visits> {
  const server = serverThat((path) => (path === '/the-sample' ? json(onTheWire) : null))

  try {
    return must(await readAs('/the-sample', isVisits), 'the sample is not what the screen reads')
  } finally {
    server.stop()
  }
}

let server: { asked: Asked[]; stop: () => void } | null = null

afterEach(() => {
  server?.stop()
  server = null
})

/** The screen over a server that answers with what a case makes of the sample; `answers` may hold an answer back. */
async function open({
  of = (visits) => visits,
  answers,
  naming = did,
  locale = 'sr',
  today = THE_DAY,
}: {
  of?: (visits: Visits, period: { from: string; to: string }) => Visits
  answers?: (visits: Visits, path: string) => Response | Promise<Response>
  naming?: () => Response | Promise<Response>
  locale?: string
  today?: string
} = {}) {
  let kept = await theSample()

  server = serverThat((path, init) => {
    if (path.startsWith('/api/visits/posts/')) {
      const answer = naming()

      if (answer instanceof Response && answer.ok) {
        const { name } = Object(JSON.parse(String(init?.body)))

        kept = {
          ...kept,
          posts: kept.posts.map((one) => (path.endsWith(`/${one.post}`) ? { ...one, name: name === '' ? null : String(name) } : one)),
        }
      }

      return answer
    }

    if (!path.startsWith('/api/visits?')) {
      return null
    }

    const asked = new URLSearchParams(path.slice(path.indexOf('?')))
    const period = { from: asked.get('from') ?? '', to: asked.get('to') ?? '' }
    const said = of(kept, period)

    return answers === undefined ? json(said) : answers(said, path)
  })

  return { user: setupUser(), asked: server.asked, ...renderAt(`/${locale}/administracija/posete`, 'superadmin', null, undefined, today) }
}

const reads = (asked: Asked[]) => asked.map((one) => one.path).filter((path) => path.startsWith('/api/visits?'))
const writes = (asked: Asked[]) =>
  asked.filter((one) => one.path.startsWith('/api/visits/posts/')).map((one) => [one.init?.method, one.path, JSON.parse(String(one.init?.body))])

const card = (name: string) => screen.findByRole('region', { name })
const rowsOf = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .map((row) => [...row.querySelectorAll('th, td')].map((one) => one.textContent))
const tile = async (name: string) => {
  const section = must((await screen.findByRole('heading', { name, level: 2 })).closest('section'), name)

  return [section.querySelector('strong')?.textContent, section.querySelector('p')?.textContent]
}

describe('what is asked', () => {
  it('is thirty days to today at first, and the week and the season on a press', async () => {
    const { user, asked } = await open()

    await tile('Posete')
    expect(screen.getByRole('button', { name: '30 dana' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: '7 dana' }))
    await user.click(screen.getByRole('button', { name: 'Sezona' }))

    await waitFor(() =>
      expect(reads(asked)).toEqual([
        '/api/visits?from=2027-02-16&to=2027-03-17',
        '/api/visits?from=2027-03-11&to=2027-03-17',
        '/api/visits?from=2027-01-01&to=2027-03-17',
      ]),
    )
  })
})

describe('the first line', () => {
  it('says the days that were counted and today so far, with the year once', async () => {
    await open()

    expect(await screen.findByText('Od 11. marta do 17. marta 2027.')).toBeVisible()
    expect(screen.getByText(/^Danas do sada: 31 poseta\.$/)).toBeVisible()
  })

  it('begins with the first counted day where the counting began inside the period, and says its year where it is another', async () => {
    await open({ of: (visits) => ({ ...visits, from: '2026-12-20', since: '2026-12-29', to: '2027-01-18' }), today: '2027-01-18' })

    expect(await screen.findByText('Od 29. decembra 2026. do 18. januara 2027.')).toBeVisible()
  })

  it('names the season on its span', async () => {
    const { user } = await open({ of: (visits, period) => ({ ...visits, ...period }) })

    await tile('Posete')
    await user.click(screen.getByRole('button', { name: 'Sezona' }))

    expect(await screen.findByText('Sezona 2027, od 20. januara do 17. marta.')).toBeVisible()
  })
})

describe('the six numbers', () => {
  it('are each their own, with what each is out of', async () => {
    await open()

    expect(await tile('Posete')).toEqual(['412', 'do juče 20% više nego prethodnih 7 dana'])
    expect(await tile('Otvorene strane')).toEqual(['1.153', '2,8 po poseti'])
    expect(await tile('Samo jedna strana')).toEqual(['42%', '171 od 412 poseta'])
    expect(await tile('Sa telefona')).toEqual(['74%', '305 sa telefona, 107 sa računara ili tableta'])
    expect(await tile('Prijavljeni članovi')).toEqual(['29%', '120 od 412 poseta'])
    /* Eight of the nine came from a visit that was counted, out of the 292 visits of nobody signed in. */
    expect(await tile('Nove registracije')).toEqual(['9', '2,7 na 100 poseta bez prijave'])
  })

  it.each([
    ['fewer', { days: 7, visits: 420, before: 500 }, 'do juče 16% manje nego prethodnih 7 dana'],
    ['as many', { days: 7, visits: 420, before: 420 }, 'do juče isto kao prethodnih 7 dana'],
    ['none to compare with', { days: 7, visits: 420, before: 0 }, 'do juče prosečno 64 na dan'],
  ])('say %s than the days before, of the days to yesterday', async (_, compared, words) => {
    const { user } = await open({
      of: (visits, { from }) => (from === '2027-03-11' ? { ...visits, compared } : visits),
    })

    await tile('Posete')
    await user.click(screen.getByRole('button', { name: '7 dana' }))

    await waitFor(async () => expect(await tile('Posete')).toEqual(['412', words]))
  })

  it('say the average of a day where the days before were not counted, and on a season always', async () => {
    const { user } = await open({ of: (visits, { from }) => (from === '2027-01-01' ? visits : { ...visits, compared: null }) })

    expect(await tile('Posete')).toEqual(['412', 'do juče prosečno 64 na dan'])

    await user.click(screen.getByRole('button', { name: 'Sezona' }))
    await screen.findByRole('heading', { name: 'Posete po nedeljama' })

    expect(await tile('Posete')).toEqual(['412', 'do juče prosečno 64 na dan'])
  })

  it('and every average say in words that there is no whole day yet, on the day the counting was switched on', async () => {
    await open({
      of: (visits) => ({ ...visits, since: THE_DAY, compared: null, days: visits.days.slice(-1), daysOfTheWeek: [0, 0, 0, 0, 0, 0, 0], hours: [] }),
    })

    expect(await tile('Posete')).toEqual(['412', 'Prosek stiže posle prvog celog dana.'])
    expect(await card('Posete po danima')).not.toHaveTextContent('u proseku')

    const hours = await card('Kada dolaze')

    expect(hours).toHaveTextContent('Prosek stiže posle prvog celog dana.')
    expect(within(hours).queryByRole('table')).toBeNull()
  })

  it('decline the noun after how many there are', async () => {
    await open({ of: (visits) => ({ ...visits, totals: { ...visits.totals, visits: 21, onePage: 3 }, signedIn: { ...visits.signedIn, visits: 5 } }) })

    expect((await tile('Samo jedna strana')).at(1)).toBe('3 od 21 posete')
    expect((await tile('Prijavljeni članovi')).at(1)).toBe('5 od 21 posete')
  })

  it('divide by nothing nowhere: a dash stands where every visit was signed in', async () => {
    await open({
      of: (visits) => ({
        ...visits,
        signedOut: { visits: 0, opened: 0, onePage: 0 },
        registration: { visits: 0, openedTheForm: 0, sent: 0 },
        sources: visits.sources.map((one) => (one.source === 'site' ? { ...one, visits: 0, onePage: 0 } : one)),
      }),
    })

    expect(await tile('Nove registracije')).toEqual(['9', '– na 100 poseta bez prijave'])
    expect(within(await card('Od posete do registracije')).getAllByRole('listitem').map((one) => one.textContent)).toEqual([
      'Posete bez prijave 0',
      'Otvorile registraciju –0',
      'Poslate registracije –0',
    ])
    expect(rowsOf(within(await card('Odakle dolaze')).getByRole('table')).at(-1)).toEqual(['Drugi sajtoviRunTrace, sajtovi organizatora', '0', '0%', '–', '0'])
  })
})

describe('the two charts', () => {
  it('say their numbers in a table as well: the visits with those from Facebook and the posts of the day', async () => {
    const { user } = await open()
    const posted = await card('Posete po danima')

    expect(posted).toHaveTextContent('Na dan objave na Facebooku u proseku 121 poseta, ostalim danima 52, računato do juče.')
    expect(within(posted).getAllByRole('listitem').map((one) => one.textContent)).toEqual(['Sa Facebooka', 'Sve ostale', 'Dan objave'])

    await user.click(within(posted).getByText('Isto u tabeli'))

    const rows = rowsOf(within(posted).getByRole('table'))

    expect(rows).toHaveLength(8)
    expect(rows.at(0)).toEqual(['Dan', 'Posete', 'Sa Facebooka', 'Objava'])
    expect(rows.at(1)).toEqual(['četvrtak, 11. marta', '48', '6', '–'])
    expect(rows.at(4)).toEqual(['nedelja, 14. marta', '121', '74', 'Nove medalje, Objava od 14. marta'])
  })

  it('and the visits of who is signed in against the others', async () => {
    const { user } = await open()
    const signed = await card('Prijavljeni i neprijavljeni po danima')

    expect(within(signed).getAllByRole('listitem').map((one) => one.textContent)).toEqual(['Prijavljeni', 'Neprijavljeni'])
    await user.click(within(signed).getByText('Isto u tabeli'))
    expect(rowsOf(within(signed).getByRole('table')).slice(0, 2)).toEqual([
      ['Dan', 'Posete', 'Prijavljeni', 'Neprijavljeni'],
      ['četvrtak, 11. marta', '48', '15', '33'],
    ])
  })

  it('open the numbers of a day from the keyboard, each chart its own', async () => {
    const { user } = await open()
    const posted = await screen.findByRole('group', { name: 'Posete po danima, grafikon. Strelicama levo i desno ide se kroz dane.' })
    const signed = screen.getByRole('group', { name: 'Prijavljeni i neprijavljeni po danima, grafikon. Strelicama levo i desno ide se kroz dane.' })

    act(() => posted.focus())
    await user.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}')
    expect(posted).toHaveTextContent('nedelja, 14. marta, Posete 121, Sa Facebooka 74, Sve ostale 47, Dan objave: Nove medalje, Objava od 14. marta')

    act(() => signed.focus())
    await user.keyboard('{ArrowLeft}')
    expect(signed).toHaveTextContent('sreda, 17. marta, Posete 31, Prijavljeni 11, Neprijavljeni 20')
  })

  it('stand by week on a season', async () => {
    const { user } = await open()

    await tile('Posete')
    await user.click(screen.getByRole('button', { name: 'Sezona' }))

    const posted = await card('Posete po nedeljama')

    expect(within(posted).getByRole('group', { name: 'Posete po nedeljama, grafikon. Strelicama levo i desno ide se kroz nedelje.' })).toBeVisible()
    expect(within(posted).getByText('Nedelja sa objavom')).toBeVisible()
    await user.click(within(posted).getByText('Isto u tabeli'))
    expect(rowsOf(within(posted).getByRole('table'))).toEqual([
      ['Nedelja', 'Posete', 'Sa Facebooka', 'Objava'],
      ['11. marta – 14. marta', '265', '94', 'Nove medalje, Objava od 14. marta'],
      ['15. marta – 17. marta', '147', '34', '–'],
    ])
    expect(await card('Prijavljeni i neprijavljeni po nedeljama')).toBeVisible()
  })

  it('say no average of the days of a post where there was none', async () => {
    await open({ of: (visits) => ({ ...visits, posts: [] }) })

    expect(await card('Posete po danima')).not.toHaveTextContent('u proseku')
  })
})

describe('the posts', () => {
  const rowsNow = async () => rowsOf(within(await card('Objave na Facebooku')).getByRole('table'))
  const more = (visits: Visits, many: number): Visits => ({
    ...visits,
    posts: Array.from({ length: many }, (_, at) => ({ post: `2702${10 + at}`, day: `2027-02-${10 + at}`, name: `Objava ${at}`, visits: at, registrations: 0 })),
  })

  it('stand under their name, or under their day, and the second of a day says it is the second', async () => {
    await open({ of: (visits) => ({ ...visits, posts: [...visits.posts, { post: '270301b', day: '2027-03-01', name: null, visits: 2, registrations: 0 }] }) })

    /* The name, and the word of the button that writes it. */
    expect((await rowsNow()).map((row) => row.map((cell) => cell?.replace(/Upiši naziv$/, '')))).toEqual([
      ['Objava', 'Dan', 'Posete', 'Registracije'],
      ['Nove medalje', '14. mar', '23', '0'],
      ['Objava od 14. marta', '14. mar', '64', '3'],
      ['Objava od 7. marta', '7. mar', '5', '1'],
      ['Objava od 1. marta (2)', '1. mar', '2', '0'],
    ])
  })

  it('are seven until the rest is asked for, and seven again', async () => {
    const { user } = await open({ of: (visits) => more(visits, 9) })

    expect(await rowsNow()).toHaveLength(8)
    await user.click(screen.getByRole('button', { name: 'Prikaži svih 9' }))
    expect(await rowsNow()).toHaveLength(10)
    await user.click(screen.getByRole('button', { name: 'Prikaži samo poslednjih 7' }))
    expect(await rowsNow()).toHaveLength(8)
  })

  it('offer nothing more where there are seven', async () => {
    await open({ of: (visits) => more(visits, 7) })

    expect(await rowsNow()).toHaveLength(8)
    expect(screen.queryByRole('button', { name: /^Prikaži/ })).toBeNull()
  })

  it('say that there were none', async () => {
    await open({ of: (visits) => ({ ...visits, posts: [] }) })

    const posts = await card('Objave na Facebooku')

    expect(posts).toHaveTextContent('U ovom periodu niko nije došao preko linka iz objave.')
    expect(within(posts).queryByRole('table')).toBeNull()
  })
})

describe('the name of a post', () => {
  const openTheSheet = async (user: ReturnType<typeof setupUser>, post: string) => {
    await user.click(await screen.findByRole('button', { name: `Upiši naziv, ${post}` }))

    return screen.findByRole('dialog', { name: 'Naziv objave' })
  }

  it('is written for the post it was opened on, stands in the table and is said', async () => {
    const { user, asked } = await open()
    const sheet = await openTheSheet(user, 'Objava od 14. marta')
    const box = within(sheet).getByRole('textbox', { name: 'Naziv' })

    expect(box).toHaveFocus()
    expect(box).toHaveValue('')
    expect(box).toHaveAccessibleDescription('Najviše 80 znakova. Ako ostane prazno, stoji datum objave.')
    await user.keyboard('  Kalendar za april  ')
    await user.click(within(sheet).getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByText('Naziv objave je sačuvan.')).toBeVisible()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(writes(asked)).toEqual([['PUT', '/api/visits/posts/270314', { name: 'Kalendar za april' }]])
    expect(await screen.findByRole('rowheader', { name: /^Kalendar za april/ })).toBeVisible()
    expect(reads(asked)).toHaveLength(2)
  })

  it('is taken away when it is left empty, and the day stands again', async () => {
    const { user, asked } = await open()
    const sheet = await openTheSheet(user, 'Nove medalje')
    const box = within(sheet).getByRole('textbox', { name: 'Naziv' })

    expect(box).toHaveValue('Nove medalje')
    await user.clear(box)
    /* Enter in the box is the same press. */
    await user.keyboard('{Enter}')

    expect(await screen.findByText('Naziv je uklonjen, pa stoji datum objave.')).toBeVisible()
    expect(writes(asked)).toEqual([['PUT', '/api/visits/posts/270314b', { name: '' }]])
    expect(await screen.findByRole('rowheader', { name: /^Objava od 14\. marta \(2\)/ })).toBeVisible()
  })

  it('takes eighty characters as a reader counts them and not one more', async () => {
    const { user, asked } = await open()
    const sheet = await openTheSheet(user, 'Objava od 14. marta')
    const box = within(sheet).getByRole('textbox', { name: 'Naziv' })

    await user.click(box)
    await user.paste('🏅'.repeat(81))
    expect(box).toBeInvalid()
    expect(box).toHaveAccessibleDescription('Naziv je predugačak. Najviše 80 znakova. Ako ostane prazno, stoji datum objave.')
    await user.click(within(sheet).getByRole('button', { name: 'Sačuvaj' }))
    expect(writes(asked)).toEqual([])
    expect(box).toHaveFocus()

    await user.clear(box)
    await user.paste('🏅'.repeat(80))
    expect(box).toBeValid()
    await user.click(within(sheet).getByRole('button', { name: 'Sačuvaj' }))
    await waitFor(() => expect(writes(asked)).toHaveLength(1))
  })

  it.each([
    ['too long', () => refused('theNameIsTooLong'), 'Naziv je predugačak.'],
    ['of a post that is no longer counted', () => answeredWith(404), 'Ove objave više nema među izbrojanim.'],
  ])('that the server refuses as %s says so in the sheet and keeps what was written', async (_, naming, words) => {
    const { user, asked } = await open({ naming })
    const sheet = await openTheSheet(user, 'Objava od 7. marta')

    await user.type(within(sheet).getByRole('textbox', { name: 'Naziv' }), 'Mart')
    await user.click(within(sheet).getByRole('button', { name: 'Sačuvaj' }))

    expect(await within(sheet).findByText(words)).toBeVisible()
    expect(within(sheet).getByRole('textbox', { name: 'Naziv' })).toHaveValue('Mart')
    expect(reads(asked)).toHaveLength(1)
  })

  it('is sent once however often it is pressed, and the sheet is put away without it', async () => {
    let answer: (said: Response) => void = () => undefined
    const { user, asked } = await open({ naming: () => new Promise((said) => (answer = said)) })
    const sheet = await openTheSheet(user, 'Objava od 7. marta')

    await user.type(within(sheet).getByRole('textbox', { name: 'Naziv' }), 'Mart{Enter}{Enter}')
    expect(writes(asked)).toHaveLength(1)

    await act(async () => answer(answeredWith(500)))
    await user.click(await within(sheet).findByRole('button', { name: 'Odustani' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(reads(asked)).toHaveLength(1)
  })
})

describe('the other tables', () => {
  it('stand by the pages, with what the table does not name in one row', async () => {
    await open()

    expect(rowsOf(within(await card('Šta gledaju')).getByRole('table'))).toEqual([
      ['Strana', 'Otvaranja', 'Početak posete', 'Odlazak'],
      ['Naslovna', '301', '210', '32%'],
      ['Strana događaja', '264', '98', '50%'],
      ['Kalendar', '201', '60', '27%'],
      ['Registracija', '58', '9', '36%'],
      ['Ostale strane', '52', '6', '31%'],
    ])
  })

  it('and by the sources, the most visits first, with how many of each saw one page only', async () => {
    await open({ of: (visits) => ({ ...visits, sources: visits.sources.toReversed() }) })

    const sources = await card('Odakle dolaze')

    expect(rowsOf(within(sources).getByRole('table'))).toEqual([
      ['Odakle', 'Posete', 'Udeo', 'Samo jedna strana', 'Registracije'],
      ['Direktno ili nepoznatoukucana adresa, Viber, WhatsApp, mejl', '190', '46%', '42%', '3'],
      ['Facebook', '128', '31%', '52%', '4'],
      ['Google i drugi pretraživači', '71', '17%', '24%', '1'],
      ['Drugi sajtoviRunTrace, sajtovi organizatora', '23', '6%', '35%', '0'],
    ])
    expect(sources).toHaveTextContent('Za još 1 registraciju ne znamo odakle je došla.')
  })

  it('say nothing of a registration without a source where there is none', async () => {
    await open({ of: (visits) => ({ ...visits, registrationsFromElsewhere: 0 }) })

    expect(await card('Odakle dolaze')).not.toHaveTextContent('Za još')
  })

  it('and by the steps to a registration, of the visits nobody was signed in on', async () => {
    await open()

    expect(within(await card('Od posete do registracije')).getAllByRole('listitem').map((one) => one.textContent)).toEqual([
      'Posete bez prijave 292',
      'Otvorile registraciju 13,0%38',
      'Poslate registracije 3,1%9',
    ])
  })

  it('and by the hours of the week, in whole visits where they are many', async () => {
    await open()

    const rows = rowsOf(within(await card('Kada dolaze')).getByRole('table'))

    expect(rows.at(0)).toEqual(['Dan', '0–3', '3–6', '6–9', '9–12', '12–15', '15–18', '18–21', '21–24'])
    expect(rows.at(1)).toEqual(['pon', '0', '0', '3', '0', '0', '0', '0', '0'])
    /* Wednesday is today and nothing else in these seven days, so there is no average of it. */
    expect(rows.at(3)).toEqual(['sre', '–', '–', '–', '–', '–', '–', '–', '–'])
    expect(rows.at(7)).toEqual(['ned', '0', '0', '0', '0', '0', '0', '66', '0'])
    expect(screen.getByRole('rowheader', { name: 'nedelja' })).toBeVisible()
  })

  it('and with nought in every square where nobody came on a day that is over', async () => {
    await open({ of: (visits) => ({ ...visits, hours: [] }) })

    const table = within(await card('Kada dolaze')).getByRole('table')

    expect(rowsOf(table).at(1)).toEqual(['pon', '0', '0', '0', '0', '0', '0', '0', '0'])
    expect(within(table).getAllByRole('cell').map((one) => one.style.getPropertyValue('--heat'))).toEqual(Array.from({ length: 56 }, () => '0%'))
  })

  it('and with one decimal where they are few', async () => {
    await open({ of: (visits) => ({ ...visits, daysOfTheWeek: [4, 4, 4, 4, 4, 4, 8], hours: [{ weekday: 1, hour: 6, visits: 5 }, { weekday: 7, hour: 6, visits: 5 }] }) })

    const table = within(await card('Kada dolaze')).getByRole('table')
    const rows = rowsOf(table)

    expect(rows.at(1)?.at(3)).toBe('1,3')
    expect(rows.at(7)?.at(3)).toBe('0,6')
    /* The fullest hour in the full colour, one with half as many in half of it, and an empty one in none. */
    expect(within(table).getAllByRole('cell').map((one) => one.style.getPropertyValue('--heat')).filter((heat) => heat !== '0%')).toEqual(['100%', '50%'])
  })
})

describe('where there is nothing to draw', () => {
  it.each([
    ['nothing was counted yet', true, 'Još nema nijedne izbrojane posete.'],
    ['the counting was never switched on', false, 'Brojanje poseta još nije uključeno, pa ovde nema šta da se prikaže.'],
  ])('is one sentence when %s', async (_, counting, words) => {
    await open({ of: (visits) => ({ ...visits, counting, since: null }) })

    expect(await screen.findByText(words)).toBeVisible()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText(/^Od /)).toBeNull()
  })

  it('is one sentence under the days when the period has no visit', async () => {
    await open({ of: (visits) => ({ ...visits, totals: { ...visits.totals, visits: 0 } }) })

    expect(await screen.findByText('U ovom periodu nema nijedne posete.')).toBeVisible()
    expect(screen.getByText('Od 11. marta do 17. marta 2027.')).toBeVisible()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('says over the numbers that no new day is added once the counting is off', async () => {
    await open({ of: (visits) => ({ ...visits, counting: false }) })

    expect(await screen.findByText('Brojanje poseta je trenutno isključeno, pa se novi dani ne dodaju.')).toBeVisible()
    expect(await tile('Posete')).toEqual(['412', 'do juče 20% više nego prethodnih 7 dana'])
  })
})

describe('while it is read', () => {
  it('waits with a word first, and keeps the period before on the screen after that', async () => {
    const waiting: ((said: Response) => void)[] = []
    const { user } = await open({
      of: (visits, { from }) => 
        from === '2027-03-11'
          ? { ...visits, totals: { ...visits.totals, opened: 700 } }
          : { ...visits, compared: { days: 30, visits: 118, before: 100 } },
      answers: (visits) => new Promise((said) => waiting.push(() => said(json(visits)))),
    })

    expect(await screen.findByText('Učitavanje: Posete')).toBeVisible()
    await act(async () => waiting.at(0)?.(did()))
    expect((await tile('Otvorene strane')).at(0)).toBe('1.153')

    await user.click(screen.getByRole('button', { name: '7 dana' }))
    expect(screen.getByRole('button', { name: '7 dana' })).toHaveAttribute('aria-pressed', 'true')
    expect(await tile('Otvorene strane')).toEqual(['1.153', '2,8 po poseti'])
    /* Still the words of the period that is drawn, and not of the one that was asked for. */
    expect((await tile('Posete')).at(1)).toBe('do juče 18% više nego prethodnih 30 dana')
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull()

    await waitFor(() => expect(waiting).toHaveLength(2))
    await act(async () => waiting.at(1)?.(did()))
    await waitFor(async () => expect((await tile('Otvorene strane')).at(0)).toBe('700'))
    expect((await tile('Posete')).at(1)).toBe('do juče 20% više nego prethodnih 7 dana')
    expect(document.querySelector('[aria-busy="true"]')).toBeNull()
  })

  it('says that it could not be read, and reads again on a press', async () => {
    let failing = true
    const { user, asked } = await open({ answers: (visits) => (failing ? answeredWith(500) : json(visits)) })

    await screen.findByRole('alert')
    failing = false
    await user.click(screen.getByRole('button', { name: /ponovo/i }))

    expect((await tile('Posete')).at(0)).toBe('412')
    expect(reads(asked)).toHaveLength(2)
  })
})

it('is said in English on the English side', async () => {
  await open({ locale: 'en' })

  expect(await screen.findByText('From 11 March to 17 March 2027.')).toBeVisible()
  expect(await tile('One page only')).toEqual(['42%', '171 of 412 visits'])
  expect(await screen.findByRole('rowheader', { name: /^Post of 14 March/ })).toBeVisible()
})
