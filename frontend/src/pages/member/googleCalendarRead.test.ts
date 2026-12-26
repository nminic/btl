import { afterEach, describe, expect, it } from 'vitest'
import { answeredWith, serverThat } from '../../test/serverAnswers'
import {
  askForGoogle,
  googleAddressIn,
  googleCalendarIn,
  isInsideAnotherApp,
  MY_GOOGLE_CALENDAR,
  readMyGoogleCalendar,
  returnedWith,
} from './googleCalendarRead'

const ON = { available: true, state: 'on', what: 'mine', lastWritten: '2026-12-26T14:05:00Z' }
const PAGE = 'https://accounts.google.com/o/oauth2/v2/auth?scope=calendar.app.created'

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

let stop: () => void = () => undefined

afterEach(() => {
  stop()
})

const answering = (answer: () => Response | Promise<Response>) => {
  const server = serverThat((path) => (path.startsWith(MY_GOOGLE_CALENDAR) ? answer() : null))

  stop = server.stop

  return server.asked
}

describe('what the server says about the calendar', () => {
  it('is read field by field', () => {
    expect(googleCalendarIn(ON)).toEqual(ON)
    expect(googleCalendarIn({ ...ON, state: 'none', lastWritten: null, more: 1 })).toEqual({
      ...ON,
      state: 'none',
      lastWritten: null,
    })
  })

  it.each([
    ['nothing', null],
    ['a word', 'on'],
    ['no offer', { ...ON, available: 'yes' }],
    ['a state the page does not know', { ...ON, state: 'paused' }],
    ['a choice the page does not know', { ...ON, what: 'some' }],
    ['a time that is no time', { ...ON, lastWritten: 'yesterday' }],
    ['a time that is a number', { ...ON, lastWritten: 5 }],
    ['no time at all', { available: true, state: 'on', what: 'all' }],
  ])('is nothing where it is %s', (_, body) => {
    expect(googleCalendarIn(body)).toBeNull()
  })

  it('is „not offered” where the server has no such address, and nothing where it could not be heard', async () => {
    answering(() => answeredWith(404))
    expect((await readMyGoogleCalendar())?.available).toBe(false)
    stop()

    answering(() => json(ON))
    expect(await readMyGoogleCalendar()).toEqual(ON)
    stop()

    answering(() => answeredWith(500))
    expect(await readMyGoogleCalendar()).toBeNull()
    stop()

    answering(() => Promise.reject(new TypeError('no network')))
    expect(await readMyGoogleCalendar()).toBeNull()
  })
})

describe('the way to Google', () => {
  it('is an address of Google and no other', () => {
    expect(googleAddressIn({ address: PAGE })).toBe(PAGE)

    for (const address of [
      'http://accounts.google.com/o/oauth2',
      'https://accounts.google.com.example.com/',
      'https://example.com/?to=https://accounts.google.com/',
      'https://accounts.google.com@example.com/',
      'javascript:alert(1)',
      7,
    ]) {
      expect(googleAddressIn({ address }), String(address)).toBeNull()
    }

    expect(googleAddressIn(null)).toBeNull()
    expect(googleAddressIn('https://accounts.google.com/')).toBeNull()
  })

  it('is asked for with what goes in and the language of the page', async () => {
    const asked = answering(() => json({ address: PAGE }))

    expect(await askForGoogle('mine', 'en')).toEqual({ address: PAGE })
    expect(asked.filter((one) => one.init?.body !== undefined).map((one) => [one.init?.method, one.path, JSON.parse(String(one.init?.body))])).toEqual([
      ['POST', '/api/me/google-calendar/start', { what: 'mine', language: 'en' }],
    ])
  })

  it('is not a yes where the server answered no page of Google, and says the number it refused with', async () => {
    answering(() => json({ address: 'https://example.com/' }))
    expect(await askForGoogle('all', 'sr')).toEqual({ got: 'wrong', status: 200 })
    stop()

    answering(() => answeredWith(500))
    expect(await askForGoogle('all', 'sr')).toMatchObject({ got: 'wrong', status: 500 })
  })

  it('comes back with one of three words', () => {
    expect(['on', 'refused', 'failed', 'yes', null].map(returnedWith)).toEqual(['on', 'refused', 'failed', null, null])
  })
})

describe('a page open inside another application', () => {
  it.each([
    [
      'Facebook on an iPhone',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [FBAN/FBIOS;FBAV/490.0.0.34.109;FBDV/iPhone16,1]',
    ],
    [
      'Messenger on Android, without the mark of a view',
      'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/485.0.0.68.111;]',
    ],
    [
      'Instagram on an iPhone',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 359.0.0.29.89 (iPhone16,1; iOS 18_1)',
    ],
    [
      'Viber on Android',
      'Mozilla/5.0 (Linux; Android 13; SM-A536B) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Viber/24.7.0.0',
    ],
    [
      'any view of Android',
      'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36',
    ],
  ])('is known: %s', (_, agent) => {
    expect(isInsideAnotherApp(agent)).toBe(true)
  })

  it.each([
    [
      'Chrome on Android',
      'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    ],
    [
      'Safari on an iPhone',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    ],
    [
      'Chrome on an iPhone',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
    ],
    [
      'an application on an iPhone that does not say its name, which is not certain',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
    ],
    ['Firefox on a desktop', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'],
  ])('is not claimed of %s', (_, agent) => {
    expect(isInsideAnotherApp(agent)).toBe(false)
  })
})
