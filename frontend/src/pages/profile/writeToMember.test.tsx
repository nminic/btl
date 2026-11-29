import { screen, waitFor } from '@testing-library/react'
import { must } from '../../test/at'
import { hisPageAsServed } from '../../test/hisPage'
import { renderAt } from '../../test/render'
import { refused, serverThat, type Asked } from '../../test/serverAnswers'
import { setupUser } from '../../test/user'

/**
 * A NOTE TO A MEMBER, WRITTEN FROM HIS PROFILE (owner, 28.11.2026: the envelope beside a name of who is going
 * „otpada, piše se sa profila"; PDL P6). The form is the one that stood under the list of who is going until that
 * day, with its guards, and the inbox it writes into is the portal's own (owner, 11.08.2026).
 *
 * <p><b>Every case has a server in front of `/api/inbox`.</b> Without one `test/setup.ts` answers a `POST` there
 * off the disc with 200 and the file, and the confirmation would appear over a write nothing recognised.
 */

/** The member whose profile is read, and who is written to. */
const THEIRS = '/sr/takmicar/000002'

const THEIR_NAME = 'Relja Momčilović'

/** Somebody signed in who is not him. */
const ME = '000007'

const posted: Record<string, unknown>[] = []

let inbox: { asked: Asked[]; stop: () => void } | null = null

/** What a request body carried, key by key, narrowed by looking at it and not by claiming a shape. */
function everyFieldIn(sent: unknown): Record<string, unknown> {
  const fields: Record<string, unknown> = {}

  if (typeof sent !== 'object' || sent === null) {
    return fields
  }

  for (const name of Object.keys(sent)) {
    fields[name] = Reflect.get(sent, name)
  }

  return fields
}

/** The route as it answers, or a refusal, and a way to hold the answer back. */
let answer: () => Response | Promise<Response> = () =>
  new Response(JSON.stringify({ id: 4242, subject: 'x' }), { status: 201, headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  posted.length = 0
  answer = () =>
    new Response(JSON.stringify({ id: 4242, subject: 'x' }), { status: 201, headers: { 'content-type': 'application/json' } })
  inbox = serverThat((path, init) => {
    if (path !== '/api/inbox' || init?.method !== 'POST') {
      return null
    }

    posted.push(everyFieldIn(JSON.parse(String(init.body))))

    return answer()
  })
})

afterEach(() => {
  inbox?.stop()
  inbox = null
})

const envelope = () => screen.findByRole('button', { name: `Piši članu ${THEIR_NAME}` })

const box = () => screen.getByRole('textbox', { name: `Piši članu ${THEIR_NAME}` })

describe('writing to a member from his profile', () => {
  it('is offered to an active member on somebody else’s profile', async () => {
    renderAt(THEIRS, 'competitor', ME)

    expect(await envelope()).toBeVisible()
  })

  it('is not offered on his own profile', async () => {
    renderAt('/sr/takmicar/000007', 'competitor', ME)
    await screen.findByRole('heading', { name: /Trke/ })
    expect(screen.queryByRole('button', { name: /^Piši članu/ })).toBeNull()
  })

  it('is not offered to a visitor', async () => {
    renderAt(THEIRS, 'visitor', null)
    await screen.findByRole('heading', { name: /Trke/ })
    expect(screen.queryByRole('button', { name: /^Piši članu/ })).toBeNull()
  })

  it('is not offered to the superadmin, who has no number to write as', async () => {
    renderAt(THEIRS, 'superadmin', null)
    await screen.findByRole('heading', { name: /Trke/ })
    expect(screen.queryByRole('button', { name: /^Piši članu/ })).toBeNull()
  })

  it('is not offered to a member the session says has lapsed', async () => {
    const session = hisPageAsServed({ memberNumber: ME, active: false })

    try {
      renderAt(THEIRS, 'visitor', null)
      await waitFor(() => expect(session.asked.some((one) => one.path === '/api/me')).toBe(true))
      await screen.findByRole('heading', { name: /Trke/ })
      expect(screen.queryByRole('button', { name: /^Piši članu/ })).toBeNull()
    } finally {
      session.stop()
    }
  })

  it('opens a box that takes the focus, answers for its own rules, and sends nothing while it is empty', async () => {
    const user = setupUser()

    renderAt(THEIRS, 'competitor', ME)

    await user.click(await envelope())

    expect(box()).toHaveFocus()
    expect(box()).toHaveAttribute('aria-required', 'true')
    expect(must(box().closest('form'), 'the form')).toHaveAttribute('novalidate')

    const send = screen.getByRole('button', { name: 'Pošalji poruku' })

    expect(send).toHaveAttribute('aria-disabled', 'true')
    expect(send).not.toBeDisabled()
    expect(send).toHaveAccessibleDescription('Napiši poruku.')

    await user.click(send)
    await user.type(box(), '   ')
    await user.click(send)

    expect(posted).toHaveLength(0)
  })

  it('sends three fields to him and to nobody else, and confirms only once the server has said so', async () => {
    const user = setupUser()

    renderAt(THEIRS, 'competitor', ME)

    await user.click(await envelope())
    await user.type(box(), 'Imam mesta u kolima, javi se.')
    await user.click(screen.getByRole('button', { name: 'Pošalji poruku' }))

    const said = await screen.findByText(new RegExp(`^Poruka je poslata članu ${THEIR_NAME}`))

    expect(said).toHaveAttribute('role', 'status')
    expect(said).toHaveFocus()

    const wrote = must(posted[0], 'the note')

    expect(Object.keys(wrote).sort()).toEqual(['body', 'subject', 'to'])
    expect(wrote['to']).toBe('000002')
    expect(wrote['to']).not.toBe(ME)
    expect(wrote['to']).not.toBe('')
    expect(wrote['subject']).toBe('Poruka od člana lige')
    expect(wrote['body']).toBe('Imam mesta u kolima, javi se.')

    await user.click(screen.getByRole('button', { name: 'Zatvori' }))
    expect(screen.queryByText(/^Poruka je poslata članu/)).toBeNull()
  })

  it('says why the server refused, and keeps every word in the box', async () => {
    const user = setupUser()

    answer = () => refused('theMemberIsNotKnown')

    renderAt(THEIRS, 'competitor', ME)

    await user.click(await envelope())
    await user.type(box(), 'Vidimo se na startu.')
    await user.click(screen.getByRole('button', { name: 'Pošalji poruku' }))

    expect(await screen.findByText('Ovog člana više nema na portalu.')).toBeVisible()
    expect(box()).toHaveValue('Vidimo se na startu.')
    expect(screen.queryByText(/^Poruka je poslata članu/)).toBeNull()
  })

  it('writes one note and not two when the button is pressed twice before an answer, and says it is sending', async () => {
    const user = setupUser()
    let letItAnswer = (): void => {}
    const held = new Promise<void>((resolve) => {
      letItAnswer = resolve
    })

    answer = async () => {
      await held

      return new Response(JSON.stringify({ id: 4242, subject: 'x' }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      })
    }

    renderAt(THEIRS, 'competitor', ME)

    await user.click(await envelope())
    await user.type(box(), 'Jedno pismo.')

    const send = screen.getByRole('button', { name: 'Pošalji poruku' })

    await user.click(send)
    await user.click(send)

    expect(await screen.findByText('Šalje se')).toBeVisible()
    expect(posted).toHaveLength(1)

    letItAnswer()

    await screen.findByText(new RegExp(`^Poruka je poslata članu ${THEIR_NAME}`))
    expect(posted).toHaveLength(1)
  })

  it('lets the note be abandoned, and the envelope closes what it opened', async () => {
    const user = setupUser()

    renderAt(THEIRS, 'competitor', ME)

    await user.click(await envelope())
    expect(box()).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Zatvori' }))
    expect(screen.queryByRole('textbox', { name: `Piši članu ${THEIR_NAME}` })).toBeNull()

    await user.click(await envelope())
    expect(box()).toHaveValue('')
    expect(await envelope()).toHaveAttribute('aria-expanded', 'true')

    await user.click(await envelope())
    expect(screen.queryByRole('textbox', { name: `Piši članu ${THEIR_NAME}` })).toBeNull()
  })
})
