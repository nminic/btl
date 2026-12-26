import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Competitor } from '../../data/types'
import { must } from '../../test/at'
import { renderAt } from '../../test/render'
import { serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { aCompetitor, asAnswered } from '../../test/theAnswer'
import { setupUser } from '../../test/user'
import { profilePath } from '../profileAddress'

/**
 * THE RUNNING PASSPORT ON A MEMBER'S OWN PROFILE: who is offered it, and what its window hands to a telephone.
 *
 * **The axes, each with both of its states.** Whose page, and who reads it. Whether he has a run, scored or not. Whether the
 * server has a passport for him (a hidden profile and a lapsed fee have none). Whether the browser can hand a file on: it
 * says yes, it says no, it does not know the question. The two shapes and the two languages, each a picture of its own: the
 * stand-in answers with the words „which picture this is” (`test/setup.ts`), so what is shared is read and not assumed. When
 * a picture comes: at once, late, after the other was chosen, after a failure, never. And the window opened again.
 *
 * The reader is 000009, neither the first of the file nor the only one with runs, and the member whose page he opens is 000003.
 */
configure({ asyncUtilTimeout: SLOW / 2 })

const RAW_FILE: Record<string, unknown>[] = JSON.parse(
  readFileSync(join(process.cwd(), 'src/test/mock/competitors.json'), 'utf-8'),
)
const FILE: Competitor[] = JSON.parse(readFileSync(join(process.cwd(), 'src/test/mock/competitors.json'), 'utf-8'))
const RUNS: { memberNumber: string }[] = JSON.parse(
  readFileSync(join(process.cwd(), 'src/test/mock/unscored-results.json'), 'utf-8'),
)

const inTheFile = (memberNumber: string): Competitor =>
  must(
    FILE.find((one) => one.memberNumber === memberNumber),
    memberNumber,
  )

const HIM = inTheFile('000009')
const OTHER = inTheFile('000003')
const LAPSED = inTheFile('000032')
const NEVER_RAN = inTheFile('000031')
const HIS_PAGE = profilePath(HIM, 'sr')
const nameOf = (one: Competitor) => `${one.firstName} ${one.lastName}`

const stops: (() => void)[] = []

afterEach(() => {
  while (stops.length > 0) {
    stops.pop()?.()
  }

  Reflect.deleteProperty(navigator, 'canShare')
  Reflect.deleteProperty(navigator, 'share')
  vi.restoreAllMocks()
})

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

/** A server that answers the passport with what `answer` says, or leaves it to the stand-in of the suite. */
function passports(answer: (path: string) => Response | Promise<Response> | null = () => null): Asked[] {
  const server = serverThat((path) => (path.startsWith('/api/me/passport/') ? answer(path) : null))

  stops.push(server.stop)

  return server.asked
}

const askedFor = (asked: Asked[]): string[] =>
  asked.map((one) => one.path).filter((path) => path.startsWith('/api/me/passport/'))

/** A telephone that can hand a file on, and what it was handed. */
function aTelephone(share: () => Promise<void> = async () => undefined) {
  const handed = vi.fn<(what: { files: File[] }) => Promise<void>>(share)

  Object.assign(navigator, { canShare: (what: { files: File[] }) => what.files[0]?.type === 'image/jpeg', share: handed })

  return handed
}

const wordsIn = (file: File): Promise<unknown> =>
  new Promise((read) => {
    const reader = new FileReader()

    reader.onload = () => read(reader.result)
    reader.readAsText(file)
  })

/** The one file of a press on „Podeli": its name, its kind and the picture it is. */
async function theFileOf(handed: ReturnType<typeof aTelephone>, press: number) {
  const what = must(handed.mock.calls[press], 'a press that handed something on')[0]
  const file = must(what.files[0], 'a file')

  return [what.files.length, file.name, file.type, await wordsIn(file)]
}

const theOpener = (word = 'Trkački pasoš') => screen.findByRole('button', { name: word })

async function opened(user = setupUser(), word = 'Trkački pasoš') {
  await user.click(await theOpener(word))

  return within(await screen.findByRole('dialog', { name: word }))
}

/** Lets every answer already given be read. */
const everyAnswerRead = () =>
  act(async () => {
    await new Promise((settled) => setTimeout(settled, 0))
  })

describe('the button of the running passport', () => {
  it.each([
    ['„Rezultati"', HIS_PAGE],
    ['„Priznanja"', `${HIS_PAGE}/priznanja`],
  ])('stands on his own profile, on %s, between what is known about him and the parts', async (_, page) => {
    const asked = passports()

    renderAt(page, 'competitor', HIM.memberNumber)

    const button = await theOpener()
    const after = (one: Element) => button.compareDocumentPosition(one) === Node.DOCUMENT_POSITION_FOLLOWING
    const before = (one: Element) => button.compareDocumentPosition(one) === Node.DOCUMENT_POSITION_PRECEDING

    expect(before(screen.getByText(`Članski broj ${HIM.memberNumber}`))).toBe(true)
    expect(after(screen.getByRole('link', { name: 'Priznanja' }))).toBe(true)
    expect(askedFor(asked), 'the picture is drawn before anybody asked for it').toEqual([])
  }, SLOW)

  it.each(['moderator', 'superadmin'] as const)('is offered to a %s who is a member with a fee that stands', async (role) => {
    renderAt(HIS_PAGE, role, HIM.memberNumber)

    expect(await theOpener()).toBeVisible()
  }, SLOW)

  it('is offered to a member whose only run is one the league does not score', async () => {
    const run = { ...must(RUNS[0], 'an unscored run'), memberNumber: NEVER_RAN.memberNumber }
    const server = serverThat((path) =>
      path === `/api/competitors/${NEVER_RAN.memberNumber}/unscored-results` ? json([run]) : null,
    )

    stops.push(server.stop)
    renderAt(profilePath(NEVER_RAN, 'sr'), 'competitor', NEVER_RAN.memberNumber)

    expect(await theOpener()).toBeVisible()
  }, SLOW)

  /** The public list with 000009 hiding his profile. */
  const heHides = () =>
    serverThat((path) =>
      path === '/api/competitors'
        ? json(
            RAW_FILE.filter((one) => one.active === true).map((row) => ({
              ...asAnswered(row, aCompetitor),
              ...(row.memberNumber === HIM.memberNumber ? { profileHidden: true } : {}),
            })),
          )
        : null,
    )

  it.each([
    ['another member\'s profile, read by a member', OTHER, 'competitor', HIM.memberNumber, false],
    ['another member\'s profile, read by the administration', OTHER, 'superadmin', HIM.memberNumber, false],
    ['his profile, read by a visitor', HIM, 'visitor', null, false],
    ['his own, who has never run', NEVER_RAN, 'competitor', NEVER_RAN.memberNumber, false],
    ['his own, which he hides', HIM, 'competitor', HIM.memberNumber, true],
    ['his own, whose fee has lapsed', LAPSED, 'competitor', LAPSED.memberNumber, false],
    ['his own, whose fee has lapsed and who is the administration', LAPSED, 'superadmin', LAPSED.memberNumber, false],
  ] as const)('is not there: %s', async (_, whose, role, reader, hides) => {
    if (hides) {
      stops.push(heHides().stop)
    }

    renderAt(profilePath(whose, 'sr'), role, reader)

    expect(await screen.findByRole('heading', { level: 1, name: nameOf(whose) })).toBeInTheDocument()
    await everyAnswerRead()
    await everyAnswerRead()

    expect(screen.queryByRole('button', { name: 'Trkački pasoš' })).toBeNull()
  }, SLOW)
})

describe('the window of the running passport', () => {
  let saved: string[][] = []

  beforeEach(() => {
    saved = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push([this.getAttribute('href') ?? '', this.download])
    })
  })

  it.each([
    {
      locale: 'sr',
      word: 'Trkački pasoš',
      name: 'trkacki-pasos-000009.jpg',
      stories: 'TikTok / priče',
      share: 'Podeli',
      save: 'Sačuvaj sliku',
      alt: `Trkački pasoš: ${nameOf(HIM)}, članski broj 000009`,
    },
    {
      locale: 'en',
      word: 'Running passport',
      name: 'running-passport-000009.jpg',
      stories: 'TikTok / stories',
      share: 'Share',
      save: 'Save picture',
      alt: `Running passport: ${nameOf(HIM)}, member number 000009`,
    },
  ] as const)('draws the picture off its own address and hands on that very picture, in $locale', async (said) => {
    const user = setupUser()
    const handed = aTelephone()

    renderAt(profilePath(HIM, said.locale), 'competitor', HIM.memberNumber)

    const sheet = await opened(user, said.word)
    const picture = await sheet.findByRole('img')

    expect(picture).toHaveAttribute('src', `/api/me/passport/feed/${said.locale}.jpg`)
    expect(picture.getAttribute('alt')).toContain(said.alt)

    await user.click(sheet.getByRole('button', { name: said.share }))
    await user.click(sheet.getByRole('button', { name: said.save }))
    await user.click(sheet.getByRole('button', { name: said.stories }))
    await waitFor(() =>
      expect(sheet.getByRole('img')).toHaveAttribute('src', `/api/me/passport/story/${said.locale}.jpg`),
    )
    await user.click(sheet.getByRole('button', { name: said.share }))
    await user.click(sheet.getByRole('button', { name: said.save }))

    expect(await theFileOf(handed, 0)).toEqual([1, said.name, 'image/jpeg', `feed ${said.locale} 000009`])
    expect(await theFileOf(handed, 1)).toEqual([1, said.name, 'image/jpeg', `story ${said.locale} 000009`])
    expect(saved).toEqual([
      [`/api/me/passport/feed/${said.locale}.jpg`, said.name],
      [`/api/me/passport/story/${said.locale}.jpg`, said.name],
    ])
  }, SLOW)

  it.each([
    ['cannot hand a file on', () => Object.assign(navigator, { canShare: () => false })],
    ['does not know the question', () => undefined],
  ])('offers „Sačuvaj sliku" alone in a browser that %s', async (_, arrange) => {
    arrange()
    renderAt(HIS_PAGE, 'competitor', HIM.memberNumber)

    const sheet = await opened()

    await sheet.findByRole('img')
    expect(sheet.queryByRole('button', { name: 'Podeli' })).toBeNull()
    expect(sheet.getByRole('button', { name: 'Sačuvaj sliku' })).not.toHaveAttribute('aria-disabled')
  }, SLOW)

  it('draws no title, keeps it as the name of the window, and starts the focus on the chosen shape', async () => {
    aTelephone()
    passports(() => null)
    renderAt(HIS_PAGE, 'competitor', HIM.memberNumber)

    const sheet = await opened()

    expect(sheet.getByRole('heading', { name: 'Trkački pasoš' })).toHaveClass('visually-hidden')
    expect(sheet.getByRole('button', { name: 'Facebook / Instagram' })).toHaveFocus()
  })

  it('never makes a picture that comes late the file of the other, and does not ask twice for one it has', async () => {
    const user = setupUser()
    const handed = aTelephone()
    const late: ((answer: Response) => void)[] = []
    const asked = passports((path) =>
      path.includes('/feed/') && late.length === 0 ? new Promise((answered) => late.push(answered)) : null,
    )

    renderAt(HIS_PAGE, 'competitor', HIM.memberNumber)

    const sheet = await opened(user)

    expect(sheet.getByText('Pravimo tvoj pasoš...')).toBeVisible()
    await user.click(sheet.getByRole('button', { name: 'Podeli' }))
    await user.click(sheet.getByRole('button', { name: 'Sačuvaj sliku' }))
    expect([handed.mock.calls.length, saved.length], 'a picture that has not come was handed on').toEqual([0, 0])

    await user.click(sheet.getByRole('button', { name: 'TikTok / priče' }))
    await sheet.findByRole('img')
    await act(async () => must(late[0], 'the feed that was asked for')(new Response('the late feed')))
    await everyAnswerRead()

    expect(sheet.getByRole('img')).toHaveAttribute('src', '/api/me/passport/story/sr.jpg')
    await user.click(sheet.getByRole('button', { name: 'Podeli' }))
    expect(await theFileOf(handed, 0)).toEqual([1, 'trkacki-pasos-000009.jpg', 'image/jpeg', 'story sr 000009'])

    await user.click(sheet.getByRole('button', { name: 'Facebook / Instagram' }))
    await waitFor(() => expect(sheet.getByRole('img')).toHaveAttribute('src', '/api/me/passport/feed/sr.jpg'))
    await user.click(sheet.getByRole('button', { name: 'TikTok / priče' }))
    expect(sheet.getByRole('img')).toHaveAttribute('src', '/api/me/passport/story/sr.jpg')
    expect(askedFor(asked)).toEqual([
      '/api/me/passport/feed/sr.jpg',
      '/api/me/passport/story/sr.jpg',
      '/api/me/passport/feed/sr.jpg',
    ])
  }, SLOW)

  it.each([
    ['the server is still drawing', 503, 'Pasoš se još pravi. Pokušaj ponovo za koji trenutak.'],
    ['it was asked too often', 429, 'Pasoš se još pravi. Pokušaj ponovo za koji trenutak.'],
    ['nobody was reached', 0, 'Nema veze sa portalom. Proveri internet, pa pokušaj ponovo.'],
    ['the server has none', 404, 'Pasoš trenutno ne može da se napravi. Pokušaj ponovo malo kasnije.'],
  ])('says so when %s, asks again where he pressed, and keeps the focus in the window', async (_, status, sentence) => {
    const user = setupUser()
    const handed = aTelephone()
    let failing = true
    let release: () => void = () => undefined

    passports(() => {
      if (!failing) {
        return new Promise((answered) => {
          release = () => answered(new Response('after all'))
        })
      }

      return status === 0 ? Promise.reject(new TypeError('Failed to fetch')) : new Response(null, { status })
    })
    renderAt(HIS_PAGE, 'competitor', HIM.memberNumber)

    const sheet = await opened(user)

    expect(await sheet.findByRole('alert')).toHaveTextContent(sentence)
    await user.click(sheet.getByRole('button', { name: 'Podeli' }))
    await user.click(sheet.getByRole('button', { name: 'Sačuvaj sliku' }))
    expect([handed.mock.calls.length, saved.length]).toEqual([0, 0])

    const again = sheet.getByRole('button', { name: 'Pokušaj ponovo' })

    /* Asked again and refused again: the same sentence, and the button is still the one he pressed. */
    await user.click(again)
    expect(await sheet.findByRole('alert')).toHaveTextContent(sentence)

    failing = false
    await user.click(again)
    expect(again).toHaveFocus()
    expect(again).toHaveAttribute('aria-disabled', 'true')

    await act(async () => release())
    await sheet.findByRole('img')
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
  }, SLOW)

  it('says so when the picture itself does not come, though the file did', async () => {
    renderAt(HIS_PAGE, 'competitor', HIM.memberNumber)

    const sheet = await opened()

    fireEvent.error(await sheet.findByRole('img'))
    expect(await sheet.findByRole('alert')).toHaveTextContent('Pasoš trenutno ne može da se napravi.')
    expect(sheet.getByRole('button', { name: 'Sačuvaj sliku' })).toHaveAttribute('aria-disabled', 'true')
  }, SLOW)

  it('says a sharing that failed, and not one he gave up or pressed twice', async () => {
    const user = setupUser()
    const why = ['AbortError', 'InvalidStateError', 'NotAllowedError', 'NotAllowedError', null]
    const handed = aTelephone(async () => {
      const name = why.shift()

      if (typeof name === 'string') {
        throw new DOMException('no', name)
      }
    })
    const sentence = 'Deljenje nije uspelo. Sačuvaj sliku, pa je objavi iz aplikacije koju želiš.'

    renderAt(HIS_PAGE, 'competitor', HIM.memberNumber)

    const sheet = await opened(user)
    const share = sheet.getByRole('button', { name: 'Podeli' })

    await sheet.findByRole('img')

    for (const given of [1, 2]) {
      await user.click(share)
      await everyAnswerRead()
      expect(handed).toHaveBeenCalledTimes(given)
      expect(sheet.queryByText(sentence)).toBeNull()
    }

    await user.click(share)
    expect(await sheet.findByText(sentence)).toBeVisible()

    /* It is about the press that failed: another choice takes it away, and so does a press that went through. */
    await user.click(sheet.getByRole('button', { name: 'TikTok / priče' }))
    expect(sheet.queryByText(sentence)).toBeNull()
    await sheet.findByRole('img')
    await user.click(share)
    expect(await sheet.findByText(sentence)).toBeVisible()
    await user.click(share)
    await everyAnswerRead()
    expect(sheet.queryByText(sentence)).toBeNull()
  }, SLOW)

  it('asks for the picture anew each time it is opened, and gives the focus back to its button', async () => {
    const user = setupUser()
    const handed = aTelephone()
    let drawn = 0
    const asked = passports(() => new Response(`drawing ${(drawn += 1)}`))

    renderAt(HIS_PAGE, 'competitor', HIM.memberNumber)

    const first = await opened(user)

    await first.findByRole('img')
    await user.click(first.getByRole('button', { name: 'TikTok / priče' }))
    await first.findByRole('img')
    await user.click(first.getByRole('button', { name: 'Zatvori' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await theOpener()).toHaveFocus()

    const again = await opened(user)

    await again.findByRole('img')
    expect(again.getByRole('button', { name: 'Facebook / Instagram' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(again.getByRole('button', { name: 'Podeli' }))
    expect(await theFileOf(handed, 0)).toEqual([1, 'trkacki-pasos-000009.jpg', 'image/jpeg', 'drawing 3'])
    expect(askedFor(asked)).toHaveLength(3)
  }, SLOW)
})
