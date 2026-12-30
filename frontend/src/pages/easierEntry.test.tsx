import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../data/client'
import type { BtlEvent, Race } from '../data/types'
import type { SentRun } from '../data/types'
import counted from '../test/mock/results.json'
import { first, must } from '../test/at'
import { proofBox } from '../test/proof'
import { renderAt } from '../test/render'
import { serverThat } from '../test/serverAnswers'
import { SLOW } from '../test/slow'
import { myOwnRecordFromMe, whoIAm } from '../test/theAnswer'
import { setupUser } from '../test/user'

/**
 * THE EASIER ENTRY OF A RESULT, on the screens a member meets it on (owner, 30.12.2026: „Kreni", over the draft of that day):
 * which race it is, what the time under the boxes is measured against, that a warning stops nothing, and what the
 * confirmation shows.
 *
 * <p>The calendar is this file's own, so that every number has a neighbour it could be mistaken for: two races of a length on
 * one event with different lengths, days and limits, neither named after the event.
 */
const ME = '000001'
const TODAY = '2027-08-23'
const SOON = { timeout: SLOW / 2 }
const event: BtlEvent = {
  id: 801,
  slug: 'dan-trcanja-2027',
  name: 'Dan trčanja',
  date: '2027-05-08',
  city: 'Niš',
  country: 'RS',
  kind: 'race',
  featured: false,
  highlighted: false,
  description: '',
  link: '',
  startTime: '',
  startsAt: '',
  copiedFrom: null,
}
const race = (over: Partial<Race>): Race => ({
  id: 1,
  eventId: 801,
  name: 'Trka',
  renamed: true,
  date: '2027-05-08',
  kind: 'length',
  startTime: '',
  cutoffSeconds: 0,
  endsAt: '',
  startsAt: '',
  limitSeconds: 0,
  distanceKm: 0,
  ascentM: 0,
  descentM: 0,
  category: 'short',
  dots: ['short'],
  ...over,
})
const LONG = race({ id: 11, name: 'Duga staza', distanceKm: 42.2, cutoffSeconds: 6 * 3600, category: 'long', dots: ['long'] })
const SHORT = race({ id: 12, name: 'Kratka staza', date: '2027-05-09', distanceKm: 21.1, cutoffSeconds: 3 * 3600 })
const TIMED = race({ id: 13, name: 'Krug na dan', kind: 'time', limitSeconds: 86400 })
const FREE = race({ id: 14, name: 'Slobodna', kind: 'free' })

let server: ReturnType<typeof serverThat>
let runs: SentRun[]
/** The seasons the server names open for a report, or null where it is not asked here. */
let seasons: number[] | null
let answer: () => Response

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  clearResourceCache()
  runs = []
  seasons = null
  answer = () => json({ id: 501 }, 201)
  server = serverThat((path, init) => {
    if (init?.method === 'POST' || init?.method === 'PUT') {
      return path.startsWith('/api/results') || path.startsWith('/api/me/result-submissions') ? answer() : null
    }

    if (path === '/api/me' && seasons !== null) {
      return json({ ...whoIAm, seasonsOpenForAReport: seasons, member: { ...myOwnRecordFromMe, memberNumber: ME } })
    }

    return path === '/api/events'
      ? json([event])
      : path === '/api/races'
        ? json([LONG, SHORT, TIMED, FREE])
        : path === '/api/me/result-submissions'
          ? json(runs)
          : null
  })
})

afterEach(() => {
  server.stop()
})

const boxesOfTheTime = () => ['Sati', 'Minuti', 'Sekunde'].map((one) => screen.getByLabelText<HTMLInputElement>(one).value)
const line = () => [...document.querySelectorAll('.race-line__words > *')].map((one) => one.textContent)
const under = () => document.querySelector('.timerow__said')?.textContent
const type = (user: ReturnType<typeof setupUser>, keys: string) => user.type(screen.getByLabelText('Sati'), keys)

async function report(of: Race) {
  const user = setupUser()

  renderAt(`/sr/kalendar/${event.slug}/prijava?trka=${of.id}`, 'competitor', ME, undefined, TODAY)
  await screen.findByRole('group', { name: 'Dokaz' }, SOON)

  return user
}

describe('the report of a race of the calendar', () => {
  it.each([
    [SHORT, ['Kratka staza', '9. 5. 2027. · 21,1 km']],
    [LONG, ['Duga staza', '8. 5. 2027. · 42,2 km']],
    [TIMED, ['Krug na dan', '8. 5. 2027. · 24 h']],
    [FREE, ['Slobodna', '8. 5. 2027.']],
  ])('says which race it is: $name', async (of, words) => {
    await report(of)

    expect(line()).toEqual(words)
  }, SLOW)

  it('measures the time against the length and the limit of that race and no other', async () => {
    const user = await report(SHORT)

    await type(user, '14530')
    expect(under()).toBe('1:45:30, tempo 5:00 po kilometru')

    await user.clear(screen.getByLabelText('Minuti'))
    await user.type(screen.getByLabelText('Minuti'), '30')
    await user.clear(screen.getByLabelText('Sati'))
    await user.type(screen.getByLabelText('Sati'), '3')
    expect(under()).toBe('3:30:30 je duže od limita trke, koji je 3 sata. Proveri vreme.')
  }, SLOW)

  it('sends a time it finds hard to believe, and shows what was sent with the way to change it', async () => {
    const user = await report(SHORT)

    await type(user, '{Tab}45{Tab}30')
    expect(under()).toMatch(/^45:30 je brže od svetskog vrha/)

    await user.type(await proofBox(user, 'Komentar'), 'Sat')
    await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))
    await screen.findByRole('heading', { name: 'Rezultat je poslat' }, SOON)

    const sent = server.asked.filter((one) => one.path === '/api/results' && one.init?.method === 'POST')

    expect(sent).toHaveLength(1)
    expect(JSON.parse(String(sent[0]?.init?.body))).toMatchObject({ raceId: 12, seconds: 2730, comment: 'Sat', link: '' })
    expect(line()).toEqual(['Kratka staza', '9. 5. 2027. · 21,1 km', '45:30', 'Dokaz: komentar'])
    expect(screen.getByRole('link', { name: 'Moji rezultati' })).toHaveAttribute('href', '/sr/moji-rezultati')
    expect(screen.getByRole('link', { name: 'Izmeni' })).toHaveAttribute('href', '/sr/rezultat/novi?izmena=501')
  }, SLOW)

  it('measures a free race by the length in the box, as it is typed', async () => {
    const user = await report(FREE)

    await type(user, '4500')
    expect(under()).toBe('45:00')

    await user.type(screen.getByLabelText(/^Dužina/), '9')
    expect(under()).toBe('45:00, tempo 5:00 po kilometru')
    await user.type(screen.getByLabelText(/^Dužina/), ',5')
    expect(under()).toBe('45:00, tempo 4:44 po kilometru')
  }, SLOW)

  it('asks a timed race for no time, and shows the length that was run in it', async () => {
    const user = await report(TIMED)

    expect(screen.queryByRole('group', { name: 'Vreme' })).toBeNull()
    await user.type(screen.getByLabelText(/^Dužina/), '101,5')
    await user.type(screen.getByLabelText(/^Uspon/), '10')
    await user.type(screen.getByLabelText(/^Spust/), '10')
    await user.type(await proofBox(user, 'Link'), 'https://primer.rs')
    await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))
    await screen.findByRole('heading', { name: 'Rezultat je poslat' }, SOON)

    expect(line()).toEqual(['Krug na dan', '8. 5. 2027. · 24 h', '101,5 km', 'Dokaz: link'])
  }, SLOW)
})

async function choose(of: Race) {
  const user = setupUser()

  renderAt('/sr/rezultat/novi', 'competitor', ME, undefined, TODAY)
  await user.type(await screen.findByLabelText(/^Događaj/, undefined, SOON), 'dan tr')
  await user.click(first(within(screen.getByRole('list', { name: '' })).getAllByRole('button')))
  await user.type(screen.getByLabelText(/^Naziv trke/), of.name)
  await user.click(first(within(screen.getByRole('list', { name: '' })).getAllByRole('button')))

  return user
}

describe('the form of a new result', () => {
  it('measures a chosen race by that race, and after „Promeni" by what stands in the box', async () => {
    const user = await choose(SHORT)

    expect(line()).toEqual(['Kratka staza', '9. 5. 2027. · 21,1 km'])
    await user.keyboard('33030')
    expect(under()).toBe('3:30:30 je duže od limita trke, koji je 3 sata. Proveri vreme.')

    await user.click(screen.getByRole('button', { name: 'Promeni' }))
    /* What the race filled is empty, and what the member chose and typed himself stays. */
    expect(
      [/^Događaj/, /^Naziv trke/, /^Datum/, /^Dužina/, /^Uspon/, /^Spust/, 'Sati'].map((one) => screen.getByLabelText<HTMLInputElement>(one).value),
    ).toEqual(['Dan trčanja', '', '', '', '', '', '3'])
    expect(screen.getByLabelText(/^Naziv trke/)).toHaveFocus()
    /* No race and no length: the time alone, and the limit went with the race. */
    expect(under()).toBe('3:30:30')

    await user.type(screen.getByLabelText(/^Dužina/), '42,1')
    expect(under()).toBe('3:30:30, tempo 5:00 po kilometru')
  }, SLOW)

  it('asks a chosen timed race for its length under the line, and for no time', async () => {
    const user = await choose(TIMED)

    expect(line()).toEqual(['Krug na dan', '8. 5. 2027. · 24 h'])
    expect(screen.queryByLabelText('Sati')).toBeNull()
    expect(screen.getByLabelText(/^Dužina/)).toHaveFocus()

    await user.keyboard('101,5')
    await user.type(screen.getByLabelText(/^Uspon/), '10')
    await user.type(screen.getByLabelText(/^Spust/), '10')
    await user.type(await proofBox(user, 'Link'), 'https://primer.rs')
    await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))
    await screen.findByRole('heading', { name: 'Rezultat je poslat' }, SOON)

    expect(line()).toEqual(['Krug na dan', '8. 5. 2027. · 24 h', '101,5 km', 'Dokaz: link'])
    expect(screen.getByRole('link', { name: 'Izmeni' })).toHaveAttribute('href', '/sr/rezultat/novi?izmena=501')
  }, SLOW)

  it('sends a time under an hour with the hours left empty', async () => {
    const user = await choose(SHORT)

    await user.type(screen.getByLabelText('Minuti'), '5930')
    await user.type(await proofBox(user, 'Komentar'), 'Sat')
    await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))
    await screen.findByRole('heading', { name: 'Rezultat je poslat' }, SOON)

    expect(line()).toEqual(['Kratka staza', '9. 5. 2027. · 21,1 km', '59:30', 'Dokaz: komentar'])
  }, SLOW)

  it('leads from the confirmation to what was just sent, as the server holds it, and twice', async () => {
    const user = await choose(SHORT)

    await user.type(screen.getByLabelText('Sati'), '14530')
    await user.type(await proofBox(user, 'Komentar'), 'Sat')
    runs = [{ ...WAITS, id: 501, seconds: 6330, hasPicture: false }]
    await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))
    await user.click(await screen.findByRole('link', { name: 'Izmeni' }, SOON))
    await screen.findByRole('group', { name: 'Dokaz' }, SOON)
    expect(boxesOfTheTime()).toEqual(['1', '45', '30'])

    await user.clear(screen.getByLabelText('Sekunde'))
    await user.type(screen.getByLabelText('Sekunde'), '09')
    runs = [{ ...WAITS, id: 501, seconds: 6309, hasPicture: false }]
    await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))
    await user.click(await screen.findByRole('link', { name: 'Izmeni' }, SOON))
    await screen.findByRole('group', { name: 'Dokaz' }, SOON)
    expect(boxesOfTheTime()).toEqual(['1', '45', '09'])

    expect(server.asked.flatMap((one) => (['POST', 'PUT'].includes(String(one.init?.method)) ? [`${one.init?.method} ${one.path}`] : []))).toEqual([
      'POST /api/results',
      'PUT /api/me/result-submissions/501',
    ])
  }, SLOW)

  it('sends nothing and says two things where only the race was chosen', async () => {
    const user = await choose(SHORT)

    await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))

    expect([...document.querySelectorAll('.field__error')].map((one) => one.textContent)).toEqual([
      'Upiši vreme. Ako je trka trajala manje od sata, sate preskoči.',
      'Nedostaje dokaz. Dodaj link, sliku ili komentar.',
    ])
    expect(screen.getByLabelText('Sati')).toHaveFocus()
    expect(line(), 'the line went although nothing under it was refused').toEqual(['Kratka staza', '9. 5. 2027. · 21,1 km'])
  }, SLOW)
})

const WAITS: SentRun = {
  id: 77,
  state: 'waiting',
  eventId: 801,
  eventName: 'Dan trčanja',
  eventKind: 'race',
  raceId: 12,
  raceName: 'Kratka staza',
  raceDate: '2027-05-09',
  raceKind: 'length',
  city: 'Niš',
  country: 'RS',
  distanceKm: 21.1,
  ascentM: 0,
  descentM: 0,
  seconds: 6309,
  link: '',
  comment: 'Sat',
  reason: null,
  amendsResultId: null,
  hasPicture: true,
}

describe('a run already sent', () => {
  it('brings its fields back where one the line covers is refused, so nothing is refused out of sight', async () => {
    runs = [{ ...WAITS, id: 78, state: 'rejected', reason: 'Nema te na spisku.', hasPicture: false }]
    seasons = [2028]
    const user = setupUser()

    renderAt('/sr/rezultat/novi?ponovo=78', 'competitor', ME, undefined, '2028-02-01')
    await screen.findByRole('group', { name: 'Dokaz' }, SOON)
    expect(line()).toEqual(['Kratka staza', '9. 5. 2027. · 21,1 km'])
    expect(screen.queryByLabelText(/^Datum/)).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))

    expect(line()).toEqual([])
    expect(screen.getByLabelText(/^Datum/)).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText(/^Datum/)).toHaveFocus()
    expect(server.asked.filter((one) => one.init?.method === 'POST')).toEqual([])
  }, SLOW)

  it('opens on the line of its race with the time written whole, and its picture is still a proof', async () => {
    runs = [WAITS]
    const user = setupUser()

    renderAt('/sr/rezultat/novi?izmena=77', 'competitor', ME, undefined, TODAY)
    await screen.findByRole('group', { name: 'Dokaz' }, SOON)

    expect(line()).toEqual(['Kratka staza', '9. 5. 2027. · 21,1 km'])
    expect(['Sati', 'Minuti', 'Sekunde'].map((one) => screen.getByLabelText<HTMLInputElement>(one).value)).toEqual(['1', '45', '09'])
    expect(screen.getByRole('button', { name: 'Komentar' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Link' })).toHaveAttribute('aria-expanded', 'false')

    answer = () => json({ id: 77 })
    await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))
    await screen.findByRole('link', { name: 'Izmeni' }, SOON)

    expect(line()).toEqual(['Kratka staza', '9. 5. 2027. · 21,1 km', '1:45:09', 'Dokaz: slika i komentar'])
  }, SLOW)

  it('is measured against the limit of its own race on the correction of a counted result, and keeps its fields', async () => {
    const his = must(counted.find((one) => one.memberNumber === ME), 'a counted result of his')

    server.stop()
    server = serverThat((path) =>
      path === '/api/races' ? json([LONG, { ...SHORT, id: his.raceId, cutoffSeconds: 2 * 3600 }]) : null,
    )
    const user = setupUser()

    renderAt(`/sr/rezultat/novi?ispravka=${his.id}`, 'competitor', ME, undefined, TODAY)
    await screen.findByText(/Menjaš rezultat koji je već uračunat/, undefined, SOON)

    expect(line()).toEqual([])
    expect(screen.getByLabelText(/^Naziv trke/)).toHaveAttribute('readonly')

    await user.clear(screen.getByLabelText(/^Dužina/))
    for (const box of ['Sati', 'Minuti', 'Sekunde']) {
      await user.clear(screen.getByLabelText(box))
    }
    await type(user, '21500')
    expect(under()).toBe('2:15:00 je duže od limita trke, koji je 2 sata. Proveri vreme.')

    await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))
    expect(screen.getByText(/^Uz izmenu uračunatog rezultata mora da ide dokaz/)).toBeVisible()
    expect(screen.queryByText(/^Nedostaje dokaz/)).toBeNull()
  }, SLOW)
})
