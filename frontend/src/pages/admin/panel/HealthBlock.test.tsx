import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearResourceCache } from '../../../data/client'
import type { SystemHealth } from '../../../data/types'
import type { Locale } from '../../../i18n/config'
import { I18nProvider } from '../../../i18n/I18nProvider'
import { at } from '../../../test/at'
import served from '../../../test/mock/panel/health.json'
import { HealthBlock } from './HealthBlock'

const { copy, proof, disk, ...rest } = served

/** What the served file says, with the three words that are one of a few written as that. */
const WELL: SystemHealth = {
  ...rest,
  copy: { ...copy, state: 'good' },
  proof: { ...proof, state: 'good' },
  disk: { ...disk, state: 'good' },
}
const UNKNOWN = { state: 'unknown', run: null, good: null, bytes: null } as const

let asked = 0

function answered(health: unknown, status = 200) {
  vi.stubGlobal('fetch', (url: string) => {
    expect(url).toBe('/api/panel/health')
    asked += 1

    return Promise.resolve(new Response(JSON.stringify(health), { status, headers: { 'Content-Type': 'application/json' } }))
  })
}

function drawn(locale: Locale = 'sr') {
  return render(
    <MemoryRouter initialEntries={[locale === 'en' ? '/en' : '/']}>
      <I18nProvider locale={locale}>
        <HealthBlock />
      </I18nProvider>
    </MemoryRouter>,
  )
}

/** The lines of the block as they are read, each with the mark in front of it. */
async function lines(health: unknown, locale: Locale = 'sr') {
  answered(health)
  const { unmount } = drawn(locale)
  const block = screen.getByRole('region', { name: locale === 'en' ? 'Health of the system' : 'Zdravlje sistema' })
  const list = at(await within(block).findAllByRole('list'), 0)
  const read = [...list.children].map((line) => {
    const mark = /health__mark--(\w+)/.exec(line.querySelector('svg')?.getAttribute('class') ?? '')?.[1]
    const words = line.querySelector('div')

    return [mark, words?.querySelector('b')?.textContent, words?.querySelector('small')?.textContent ?? null]
  })
  unmount()

  return {
    errors: at(read, 0),
    version: at(read, 1),
    copy: at(read, 2),
    proof: at(read, 3),
    disk: at(read, 4),
    google: at(read, 5),
    many: read.length,
  }
}

function screensBuilt(at: string) {
  const meta = document.createElement('meta')
  meta.name = 'btl-built'
  meta.content = at
  document.head.append(meta)
}

beforeEach(() => {
  asked = 0
  clearResourceCache()
})

afterEach(() => {
  document.querySelector('meta[name="btl-built"]')?.remove()
  vi.unstubAllGlobals()
})

it('says of each of the six how it is, in words and with a mark', async () => {
  expect(await lines(WELL)).toEqual({
    errors: ['attention', '2 greške za 24 sata', 'Poslednja 27.12.2026. 11:42'],
    version: ['good', 'Poslednja verzija je podignuta', '27.12.2026. 16:05'],
    copy: ['good', 'Rezervna kopija je uspela', '27.12.2026. 04:00, 34 MB'],
    proof: ['good', 'Proba vraćanja iz kopije je uspela', '02.12.2026. 05:00'],
    disk: ['good', 'Na disku ima mesta', 'Slobodno 14 od 40 GB'],
    google: ['good', 'Google kalendar se upisuje', '1 povezan nalog; poslednji upis 27.12.2026. 17:16'],
    many: 6,
  })
})

it('says it in English on an English address', async () => {
  const { errors, copy, google } = await lines(WELL, 'en')

  expect(errors).toEqual(['attention', '2 errors in 24 hours', 'The last one 27.12.2026. 11:42'])
  expect(copy).toEqual(['good', 'The backup succeeded', '27.12.2026. 04:00, 34 MB'])
  expect(google).toEqual(['good', 'Google calendars are being written', '1 linked account; last written 27.12.2026. 17:16'])
})

it('never draws what is not known as what is well', async () => {
  const said = await lines({
    ...WELL,
    builtAt: null,
    copy: UNKNOWN,
    proof: UNKNOWN,
    disk: { state: 'unknown', free: null, total: null },
    calendars: { offered: false, linked: 0, failing: 0, broken: 0, lastWritten: null },
  })

  expect(said).toMatchObject({
    version: ['unknown', 'Ne zna se kad je podignuta poslednja verzija', null],
    copy: ['unknown', 'Ne zna se da li je rezervna kopija uspela', 'Server nije ostavio zapis o njoj.'],
    proof: ['unknown', 'Ne zna se da li je proba vraćanja iz kopije uspela', 'Server nije ostavio zapis o njoj.'],
    disk: ['unknown', 'Ne zna se koliko na disku ima mesta', null],
    google: ['unknown', 'Google kalendar na ovom serveru nije uključen', null],
  })
})

it('says what is wrong with a copy, and with its proof, each on its own', async () => {
  const run = '2026-12-27T03:00:08Z'
  const good = '2026-12-26T03:00:08Z'
  const failed = { state: 'failed', run, good, bytes: 7 }

  expect(await lines({ ...WELL, copy: failed })).toMatchObject({
    copy: ['attention', 'Rezervna kopija nije uspela', 'Pokušaj 27.12.2026. 04:00, a poslednja uspela 26.12.2026. 04:00'],
    proof: ['good', 'Proba vraćanja iz kopije je uspela', '02.12.2026. 05:00'],
  })
  expect(await lines({ ...WELL, proof: { ...failed, good: null, bytes: null } })).toMatchObject({
    copy: ['good', 'Rezervna kopija je uspela', '27.12.2026. 04:00, 34 MB'],
    proof: [
      'attention',
      'Proba vraćanja iz kopije nije uspela',
      'Pokušaj 27.12.2026. 04:00, a uspele pre toga nema u zapisu',
    ],
  })
  const old = { state: 'old', run: good, good, bytes: 7 }
  expect(await lines({ ...WELL, copy: old, proof: old })).toMatchObject({
    copy: ['attention', 'Rezervna kopija kasni', 'Poslednja uspela 26.12.2026. 04:00, a pravi se svake noći'],
    proof: ['attention', 'Proba vraćanja iz kopije kasni', 'Poslednja uspela 26.12.2026. 04:00, a radi se svakog meseca'],
  })
})

it('says when the disk is running out of room', async () => {
  const { disk } = await lines({ ...WELL, disk: { state: 'low', free: 3_400_000_000, total: 40_000_000_000 } })

  expect(disk).toEqual(['attention', 'Na disku ponestaje mesta', 'Slobodno 3 od 40 GB'])
})

it('tells a calendar that is not being written from one nobody linked', async () => {
  const google = async (calendars: Partial<SystemHealth['calendars']>) =>
    (await lines({ ...WELL, calendars: { ...WELL.calendars, ...calendars } })).google

  expect(await google({ linked: 0, lastWritten: null })).toEqual(['good', 'Niko još nije povezao Google kalendar', null])
  expect(await google({ linked: 3, failing: 2 })).toEqual([
    'attention',
    'Upis u Google kalendar zapinje',
    '3 povezana naloga; kod 2 upis trenutno ne uspeva; poslednji upis 27.12.2026. 17:16',
  ])
  expect(await google({ linked: 0, broken: 1, lastWritten: null })).toEqual([
    'attention',
    'Upis u Google kalendar zapinje',
    '0 povezanih naloga; 1 je izgubio vezu',
  ])
})

/** The two go up apart from one another, so the last version is whichever was built later. */
it('takes the later of the server and the screens for the last version', async () => {
  screensBuilt('2026-12-27T15:40:00.000Z')
  expect(at((await lines(WELL)).version, 2)).toBe('27.12.2026. 16:40')
  expect(at((await lines({ ...WELL, builtAt: '2026-12-27T15:50:00Z' })).version, 2)).toBe('27.12.2026. 16:50')
  expect(at((await lines({ ...WELL, builtAt: null })).version, 2)).toBe('27.12.2026. 16:40')
})

it('says when the last error was on a day without one, and that there was none yet', async () => {
  const none = { lastDay: 0, kinds: [] }

  expect((await lines({ ...WELL, errors: { ...none, last: '2026-12-19T10:00:00Z' } })).errors).toEqual([
    'good',
    'Bez grešaka za 24 sata',
    'Poslednja je bila 19.12.2026. 11:00',
  ])
  expect((await lines({ ...WELL, errors: { ...none, last: null } })).errors).toEqual([
    'good',
    'Bez grešaka za 24 sata',
    'Nijedna još nije zabeležena',
  ])
})

it('opens the errors by when, where and of what kind', async () => {
  answered({
    ...WELL,
    errors: {
      lastDay: 6,
      last: '2026-12-27T10:42:00Z',
      kinds: [
        { at: '2026-12-27T10:42:00Z', place: 'PaymentApi.record', kind: 'PSQLException', times: 5 },
        { at: '2026-12-27T02:15:00Z', place: 'org.somebody.Pool', kind: '', times: 1 },
      ],
    },
  })
  drawn()
  await userEvent.click(await screen.findByText('Prikaži greške'))
  const opened = screen.getByRole('group')
  /* Six errors, of two kinds: what is counted is what happened and not in how many shapes. */
  expect(screen.getByText('6 grešaka za 24 sata')).toBeVisible()

  expect(within(opened).getAllByRole('listitem').map((one) => one.textContent)).toEqual([
    '27.12.2026. 11:42 PaymentApi.record: PSQLException (5 puta)',
    '27.12.2026. 03:15 org.somebody.Pool',
  ])
})

it('says that its answer did not arrive, and asks again when it is opened again', async () => {
  answered({}, 500)
  const first = drawn()
  expect(await screen.findByRole('button', { name: /Zdravlje sistema/ })).toBeVisible()
  first.unmount()

  await lines(WELL)
  const before = asked
  await lines(WELL)
  expect(asked).toBe(before + 1)
})
