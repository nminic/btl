import { afterEach, describe, expect, it } from 'vitest'
import { serverThat } from '../../test/serverAnswers'
import { whenTheFormWasOpened } from './formOpened'

let server: ReturnType<typeof serverThat> | null = null

afterEach(() => {
  server?.stop()
  server = null
})

const answers = (answer: () => Response | Promise<Response>) => {
  server = serverThat((path) => (path === '/api/registration/form' ? answer() : null))
}

describe('when the form was opened', () => {
  it('is the server\'s own word for it', async () => {
    answers(() => new Response(JSON.stringify({ formOpened: '1000.signed' })))

    expect(await whenTheFormWasOpened()).toBe('1000.signed')
  })

  it.each([
    ['an answer that says nothing of it', () => new Response('{}')],
    ['a number where the word should be', () => new Response('{"formOpened":1000}')],
    ['a body that is nothing', () => new Response('null')],
    ['a body that is not JSON', () => new Response('<html>', { status: 502 })],
    ['no answer at all', () => Promise.reject(new TypeError('no network'))],
  ])('is empty after %s', async (_, answer) => {
    answers(answer)

    expect(await whenTheFormWasOpened()).toBe('')
  })
})
