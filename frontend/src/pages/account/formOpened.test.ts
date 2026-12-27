import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { must } from '../../test/at'
import { serverThat } from '../../test/serverAnswers'
import { aStampOldEnough, OLD_ENOUGH, whenTheFormWasOpened } from './formOpened'

let server: ReturnType<typeof serverThat> | null = null

afterEach(() => {
  server?.stop()
  server = null
  vi.useRealTimers()
  vi.unstubAllGlobals()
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

/** A server that says nothing: the request ends only where the one who sent it gives it up. */
const aServerThatNeverAnswers = () => {
  vi.stubGlobal('fetch', (_: string, init?: RequestInit) =>
    new Promise((_answered, failed) => {
      init?.signal?.addEventListener('abort', () => {
        failed(new DOMException('given up', 'AbortError'))
      })
    }))
}

describe('a moment that does not come', () => {
  it('is given up after ten seconds and not before, and is then the same as none', async () => {
    vi.useFakeTimers()
    aServerThatNeverAnswers()
    let said: string | undefined

    void whenTheFormWasOpened().then((stamp) => {
      said = stamp
    })

    await vi.advanceTimersByTimeAsync(9_999)
    expect(said).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(said).toBe('')
  })
})

describe('a stamp old enough to be sent', () => {
  it('is held for as long as the server asks, and a little over', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('{"formOpened":"1000.signed"}')))
    let said: string | undefined

    void aStampOldEnough().then((stamp) => {
      said = stamp
    })

    await vi.advanceTimersByTimeAsync(OLD_ENOUGH - 1)
    expect(said).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(said).toBe('1000.signed')
  })

  it('is not waited for where there is none', async () => {
    answers(() => new Response('{}'))

    expect(await aStampOldEnough()).toBe('')
  }, 2_000)

  /* The number is the server's: read off the server's own source, so that a longer shortest time there
     is not met here by a screen that sends too soon. */
  it('waits longer than the server\'s shortest time', () => {
    const java = readFileSync(
      join(process.cwd(), '../backend/src/main/java/com/btl/portal/domain/registration/FormStamp.java'),
      'utf-8',
    )
    const seconds = /SHORTEST = Duration\.ofSeconds\((\d+)\)/.exec(java)

    expect(OLD_ENOUGH).toBeGreaterThan(Number(must(seconds?.[1], 'the shortest time of the server')) * 1000)
  })
})
