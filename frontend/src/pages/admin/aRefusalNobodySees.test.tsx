import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { must } from '../../test/at'
import eventsServed from '../../test/mock/events.json'
import { atRest } from '../../test/atRest'
import { onA } from '../../test/band'
import { renderAt } from '../../test/render'
import { refused, serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { openTheWaitingComments, THE_COMMENTS_WAITING } from '../../test/theScreenOfEvents'
import { THE_WINDOW } from '../../test/theWindowOfModeration'
import { setupUser } from '../../test/user'
import { decisionPath } from './verificationWrites'

/**
 * WHAT THE BUBBLE AT THE FOOT OF THE WINDOW SAYS OF A REFUSAL NOBODY SEES (reviews of PR 1124): which card, in which words, for
 * how long and to whom. Where things really stand is Chrome's to say (`geometry/aRefusalIsInSight.geometry.ts`); here a case
 * says which words are out of sight, and everything else is in it.
 */

/* Every wait is given half of the time a case has, so one that never comes ends in its own assertion. */
configure({ asyncUtilTimeout: SLOW / 2 })

const HELD = 'Stavku trenutno drži drugi moderator.'
const DECIDED = 'O stavci je već odlučeno.'
const CHANGED = 'Tekst je promenjen, pogledaj ga ponovo.'

const notAccepted = (name: string) => `Odgovor za "${name}" nije prihvaćen. Otvori karticu.`
const changed = (name: string) => `Prijava "${name}" je promenjena, pogledaj je ponovo.`

const aBiographyOf = (id: number, who: string, memberNumber: string, body: string) => ({
  queue: 'profiles',
  id,
  date: '2026-09-20',
  memberNumber,
  who,
  subject: who,
  subjectId: '',
  body,
  kind: 'bio',
  city: '',
  country: '',
  photoId: null,
  crop: null,
  rating: { organisation: 0, value: 0, ambience: 0 },
})

const neda = () => aBiographyOf(21, 'Neda Nedić', '000011', 'Trčim od 2021. godine.')
const mira = (body = 'Volim duge staze i društvo.') => aBiographyOf(23, 'Mira Mirić', '000013', body)
const ana = () => aBiographyOf(25, 'Ana Anić', '000014', 'Trčim uz reku.')

const IDS = { 'Neda Nedić': '21', 'Mira Mirić': '23', 'Ana Anić': '25' } as const

/** The event every comment of a window is about, so the heading of every card in it is this one name. */
const EVENT = must(eventsServed.find((one) => one.id === 1), 'the event with the comments')

type Name = keyof typeof IDS

/** The three comments that wait on one event, by the same three members. */
const comments = () =>
  [neda(), mira(), ana()].map((one) => ({ ...one, queue: 'comments', kind: '', subject: EVENT.name, subjectId: String(EVENT.id) }))

/** The card of a member, found by the heading or by the line under it, where a comment says who wrote it. */
const cardOf = (name: Name) =>
  within(must([...document.querySelectorAll<HTMLElement>('.prompt li.pending__item')].find((one) => one.querySelector('.pending__who')?.textContent.includes(name)), `the card of ${name}`))
const region = () => must(document.querySelector('.prompt .toast'), 'the region of the bubble')
const bubble = () => region().textContent
const line = () => must(document.querySelector('.pending__elsewhere'), 'the line over the cards').textContent

/** Six frames: the two after which the screen looks where things stand, and room for what it draws then. */
const looked = () =>
  act(async () => {
    for (let frame = 0; frame < 6; frame += 1) {
      await new Promise((done) => requestAnimationFrame(done))
    }
  })

/** The words that are out of sight, below the foot of the window unless a case says where. */
const outOfSight = new Set<string>()
let where = 5000

/** A window of three biographies, whose decisions are answered when a case says, and what the list is when read again. */
async function theQueue(readAgain?: () => unknown[] | Promise<unknown[]>, about: 'profiles' | 'comments' = 'profiles') {
  const first = () => (about === 'comments' ? comments() : [neda(), mira(), ana()])
  let read = 0
  const answers = new Map<string, (answer: Response | Error) => void>()
  const server = serverThat((path) => {
    if (path === '/api/verification') {
      read += 1

      return Promise.resolve(read === 1 || readAgain === undefined ? first() : readAgain()).then(
        (list) => new Response(JSON.stringify(list), { status: 200, headers: { 'content-type': 'application/json' } }),
      )
    }

    return path.endsWith('/decision')
      ? new Promise<Response>((done, failed) => {
          answers.set(path, (answer) => (answer instanceof Error ? failed(answer) : done(answer)))
        })
      : null
  })
  const user = setupUser()

  renderAt(about === 'comments' ? THE_COMMENTS_WAITING : `/sr/${THE_WINDOW}`, 'superadmin')

  if (about === 'comments') {
    await openTheWaitingComments(user)
  }

  await screen.findByRole('list', { name: /Čeka/ })

  return {
    ...server,
    user,
    approve: (name: Name) => user.click(cardOf(name).getByRole('button', { name: 'Odobri' })),
    handBack: async (name: Name) => {
      await user.click(cardOf(name).getByRole('button', { name: 'Odbij' }))
      await user.type(screen.getByLabelText('Razlog odbijanja'), 'Prekratko.')
      await atRest()
      await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))
    },
    /** The box of the note opened on the card of a comment, and the deletion sent from it. */
    drop: async (name: Name) => {
      await user.click(cardOf(name).getByRole('button', { name: `Obriši: ${name}` }))
      await atRest()
      await user.click(
        within(cardOf(name).getByRole('group', { name: `Brisanje komentara: ${name}` })).getByRole('button', { name: 'Obriši komentar' }),
      )
    },
    answer: async (name: Name, said: string | Error) => {
      await act(async () => {
        must(answers.get(decisionPath(IDS[name])), `the request about ${name}`)(typeof said === 'string' ? refused(said, 409) : said)
      })
      await looked()
    },
  }
}

describe('a refusal nobody sees', () => {
  let server: Awaited<ReturnType<typeof theQueue>> | undefined

  beforeEach(() => {
    outOfSight.clear()
    where = 5000
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return outOfSight.has(this.textContent ?? '') ? new DOMRect(0, where, 300, 20) : new DOMRect(0, 100, 300, 20)
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.stubGlobal('visualViewport', undefined)
    server?.stop()
    server = undefined
  })

  it('is named in the bubble and read out, where the answer itself has marked the card as the open one', async () => {
    onA('desk')
    outOfSight.add(HELD)
    server = await theQueue()
    await server.approve('Mira Mirić')
    await server.answer('Mira Mirić', HELD)

    expect(bubble()).toBe(notAccepted('Mira Mirić'))
    expect(line()).toBe('')
    expect(region().closest('[aria-hidden]')).toBeNull()
    expect(region()).toHaveAttribute('role', 'status')
  }, SLOW)

  for (const [title, top, seen] of [
    ['cut by the top edge', -10, null],
    ['cut by the foot', window.innerHeight - 10, null],
    ['under the keyboard of a telephone', window.innerHeight - 200, { height: window.innerHeight - 300, offsetTop: 0, scale: 1 }],
  ] as const) {
    it(`is named in the bubble where its sentence is ${title}`, async () => {
      onA('desk')
      where = top
      outOfSight.add(HELD)

      if (seen !== null) {
        vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), seen))
      }

      server = await theQueue()
      await server.approve('Mira Mirić')
      await server.answer('Mira Mirić', HELD)

      expect(bubble()).toBe(notAccepted('Mira Mirić'))
    }, SLOW)
  }

  it('is said on the card alone where the card is in sight', async () => {
    onA('desk')
    server = await theQueue()
    await server.approve('Mira Mirić')
    await server.answer('Mira Mirić', HELD)

    expect(cardOf('Mira Mirić').getByRole('alert')).toHaveTextContent(HELD)
    expect(bubble()).toBe('')
  }, SLOW)

  for (const lineSeen of [true, false]) {
    it(`of a card folded shut is ${lineSeen ? 'not repeated under the line that names it' : 'said in the words of the line that is out of sight, and not read out twice'}`, async () => {
      server = await theQueue()
      await server.approve('Mira Mirić')
      await server.user.click(cardOf('Ana Anić').getByRole('button', { name: /^Prikaži: / }))

      if (!lineSeen) {
        outOfSight.add(notAccepted('Mira Mirić'))
      }

      await server.answer('Mira Mirić', HELD)

      expect(line()).toBe(notAccepted('Mira Mirić'))
      expect(bubble()).toBe(lineSeen ? '' : notAccepted('Mira Mirić'))
      expect(region().closest('[aria-hidden="true"]') === null).toBe(lineSeen)
    }, SLOW)
  }

  it('that was a press the silence swallowed on a folded card is said as a change', async () => {
    server = await theQueue(() => [neda(), mira('Volim kratke staze.'), ana()])
    vi.spyOn(performance, 'now').mockReturnValue(1_000_000)
    outOfSight.add(changed('Mira Mirić'))
    await server.user.click(cardOf('Ana Anić').getByRole('button', { name: /^Prikaži: / }))
    await server.approve('Ana Anić')
    await server.answer('Ana Anić', CHANGED)
    await screen.findByText('Volim kratke staze.')
    expect(bubble()).toBe('')
    await server.approve('Mira Mirić')
    await looked()

    expect(line()).toBe(changed('Mira Mirić'))
    expect(bubble()).toBe(changed('Mira Mirić'))
  }, SLOW)

  it('is asked about every card, and the bubble names each one that is out of sight and no other', async () => {
    onA('desk')
    /* The box of Ana's card was the last he opened, so the line over the cards names the others, and it is out of sight too. */
    outOfSight.add(HELD).add(DECIDED).add(notAccepted('Mira Mirić')).add(notAccepted('Neda Nedić'))
    server = await theQueue()
    await server.handBack('Neda Nedić')
    await server.handBack('Mira Mirić')
    await server.handBack('Ana Anić')
    await server.answer('Mira Mirić', HELD)
    expect(bubble()).toBe(notAccepted('Mira Mirić'))
    await server.answer('Ana Anić', CHANGED)
    /* Hers is in sight, and what was said of Mira stands as it did. */
    expect(bubble()).toBe(notAccepted('Mira Mirić'))
    await server.answer('Neda Nedić', DECIDED)
    expect(bubble()).toBe(`${notAccepted('Mira Mirić')} ${notAccepted('Neda Nedić')}`)
  }, SLOW)

  it('leaves the bubble when its card is scrolled to and does not come back by scrolling away', async () => {
    onA('desk')
    outOfSight.add(HELD)
    server = await theQueue()
    await server.approve('Mira Mirić')
    await server.answer('Mira Mirić', HELD)
    fireEvent.scroll(document.body)
    expect(bubble()).toBe(notAccepted('Mira Mirić'))
    outOfSight.clear()
    fireEvent.scroll(document.body)
    expect(bubble()).toBe('')
    outOfSight.add(HELD)
    fireEvent.scroll(document.body)
    await looked()
    expect(bubble()).toBe('')
  }, SLOW)

  it('leaves the bubble when the next press starts, and is said again when it is refused again', async () => {
    onA('desk')
    outOfSight.add(HELD)
    server = await theQueue()
    await server.approve('Mira Mirić')
    await server.answer('Mira Mirić', HELD)
    await server.approve('Mira Mirić')
    await looked()
    expect(bubble()).toBe('')
    await server.answer('Mira Mirić', HELD)
    expect(bubble()).toBe(notAccepted('Mira Mirić'))
  }, SLOW)

  it('is said of the next card too, once the four seconds of the bubble have passed', async () => {
    onA('desk')
    outOfSight.add(HELD)
    server = await theQueue()
    await server.approve('Mira Mirić')
    await server.answer('Mira Mirić', HELD)
    expect(bubble()).toBe(notAccepted('Mira Mirić'))
    await waitFor(() => expect(bubble()).toBe(''))
    await server.approve('Ana Anić')
    await server.answer('Ana Anić', HELD)
    expect(bubble()).toBe(notAccepted('Ana Anić'))
  }, SLOW)

  it('is said in the bubble where the line over the cards is in sight and names another card', async () => {
    onA('desk')
    outOfSight.add(HELD)
    server = await theQueue()
    await server.handBack('Mira Mirić')
    await server.handBack('Ana Anić')
    await server.answer('Mira Mirić', HELD)
    expect(line()).toBe(notAccepted('Mira Mirić'))
    expect(bubble()).toBe('')
    await server.answer('Ana Anić', HELD)
    expect(line()).toBe(notAccepted('Mira Mirić'))
    expect(bubble()).toBe(notAccepted('Ana Anić'))
  }, SLOW)

  /* EVERY COMMENT OF A WINDOW IS ABOUT ONE EVENT (owner, 28.12.2026), so a sentence names the member and the heading stays. */
  describe('about a comment', () => {
    const headings = () => within(must(document.querySelector<HTMLElement>('.prompt'), 'the window')).getAllByRole('heading', { level: 3 }).map((one) => one.textContent)

    it('names the member who wrote it, in the bubble', async () => {
      onA('desk')
      outOfSight.add(HELD)
      server = await theQueue(undefined, 'comments')
      await server.approve('Mira Mirić')
      await server.answer('Mira Mirić', HELD)

      expect(bubble()).toBe(notAccepted('Mira Mirić'))
      expect(headings()).toEqual([EVENT.name, EVENT.name, EVENT.name])
    }, SLOW)

    it('names the member who wrote it, in the line over the cards, on the button and on the box that delete it', async () => {
      onA('desk')
      server = await theQueue(undefined, 'comments')
      await server.drop('Mira Mirić')
      await server.drop('Ana Anić')
      await server.answer('Mira Mirić', HELD)
      /* The later one marks its own card as the open one, and the line names the one before it. */
      await server.answer('Ana Anić', HELD)

      expect(line()).toBe(notAccepted('Mira Mirić'))
    }, SLOW)
  })

  for (const [said, words] of [
    [CHANGED, changed('Mira Mirić')],
    [DECIDED, DECIDED],
  ] as const) {
    it(`of a card that has left the list is said in the words that stand over the list: ${words}`, async () => {
      onA('desk')
      /* On the card it is in sight; where it stands afterwards it is not. */
      let gone = false

      server = await theQueue(() => {
        gone = true
        outOfSight.add(words)

        return [neda(), ana()]
      })
      await server.approve('Mira Mirić')
      await server.answer('Mira Mirić', said)
      await waitFor(() => expect(screen.queryByRole('heading', { name: 'Mira Mirić' })).toBeNull())
      await looked()

      expect(gone).toBe(true)
      expect(bubble()).toBe(words)
      expect(region().closest('[aria-hidden="true"]')).not.toBeNull()
    }, SLOW)
  }

  it('is asked again when its card leaves the list after it had been seen on the card', async () => {
    onA('desk')
    let arrives: (list: unknown[]) => void = () => undefined

    server = await theQueue(
      () =>
        new Promise((done) => {
          arrives = done
        }),
    )
    await server.approve('Mira Mirić')
    await server.answer('Mira Mirić', CHANGED)
    expect(cardOf('Mira Mirić').getByRole('alert')).toHaveTextContent(CHANGED)
    expect(bubble()).toBe('')
    outOfSight.add(changed('Mira Mirić'))
    await act(async () => arrives([neda(), ana()]))
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Mira Mirić' })).toBeNull())
    await looked()
    expect(bubble()).toBe(changed('Mira Mirić'))
  }, SLOW)

  it('is not said again of a card that left after the connection had brought no answer', async () => {
    onA('desk')
    server = await theQueue(() => [neda(), ana()])
    await server.handBack('Mira Mirić')
    await server.handBack('Ana Anić')
    await server.answer('Mira Mirić', new TypeError('Failed to fetch'))
    outOfSight.add(must(cardOf('Mira Mirić').getByRole('alert').textContent, 'what is said when nothing came'))
    await server.answer('Ana Anić', HELD)
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Mira Mirić' })).toBeNull())
    await looked()

    /* Not even an empty box. */
    expect(region()).toBeEmptyDOMElement()
  }, SLOW)

  it('is not said again of a card that left where the sentence over the list is in sight', async () => {
    onA('desk')
    server = await theQueue(() => [neda(), ana()])
    await server.approve('Mira Mirić')
    await server.answer('Mira Mirić', DECIDED)
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Mira Mirić' })).toBeNull())
    await looked()

    expect(screen.getByText(DECIDED)).toBeInTheDocument()
    expect(bubble()).toBe('')
  }, SLOW)
})
