import { afterEach, describe, expect, it } from 'vitest'
import { answeredWith, serverThat } from '../../test/serverAnswers'
import { asASubscription, calendarIn, MY_CALENDAR, whatTheServerSaysOfMyCalendar } from './calendarInThePhone'

const HIS = { active: true, contents: 'mine', address: 'https://primer.rs/api/my-calendar/a.ics', canMakeAnAddress: true }

let stop: () => void = () => undefined

afterEach(() => {
  stop()
  stop = () => undefined
})

function serverAnswering(answer: () => Response | Promise<Response>): void {
  stop = serverThat((path) => (path === MY_CALENDAR ? answer() : null)).stop
}

describe('what the answer about the calendar is read as', () => {
  it.each([
    ['what stands', HIS],
    ['the whole calendar', { ...HIS, contents: 'whole' }],
    ['no calendar yet', { ...HIS, contents: null, address: null }],
    ['an address that cannot be shown', { ...HIS, address: null, canMakeAnAddress: false }],
    ['a fee that has lapsed', { active: false, contents: 'mine', address: null, canMakeAnAddress: false }],
  ])('keeps %s as it was said', (_what, said) => {
    expect(calendarIn(said)).toEqual(said)
  })

  it.each([
    ['nothing', null],
    ['a word', 'mine'],
    ['no word about the fee', { ...HIS, active: undefined }],
    ['a third choice', { ...HIS, contents: 'some' }],
    ['no choice at all', { ...HIS, contents: undefined }],
    ['an address that is a number', { ...HIS, address: 7 }],
    ['an address that would run as a script', { ...HIS, address: 'javascript:alert(1)' }],
    ['no word about making one', { ...HIS, canMakeAnAddress: 'yes' }],
  ])('is no answer when it holds %s', (_what, said) => {
    expect(calendarIn(said)).toBeNull()
  })
})

describe('asking for the calendar', () => {
  it('hands on what the server said', async () => {
    serverAnswering(() => new Response(JSON.stringify(HIS), { status: 200 }))

    expect(await whatTheServerSaysOfMyCalendar()).toEqual({ calendar: HIS })
  })

  it('knows the member it is not for from the server that could not be heard', async () => {
    serverAnswering(() => answeredWith(404))

    expect(await whatTheServerSaysOfMyCalendar()).toEqual({ calendar: null })
  })

  it.each([
    ['is signed out', () => answeredWith(401)],
    ['has failed', () => answeredWith(500)],
    ['answers with no text', () => answeredWith(200)],
    ['answers with something else', () => new Response('{}', { status: 200 })],
    ['cannot be reached', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('is nothing when the server %s', async (_what, answer) => {
    serverAnswering(answer)

    expect(await whatTheServerSaysOfMyCalendar()).toBeNull()
  })
})

describe('the address an iPhone opens', () => {
  it.each(['https', 'http'])('is the same one under %s, with the scheme that subscribes', (scheme) => {
    expect(asASubscription(`${scheme}://primer.rs/api/my-calendar/https:a.ics`)).toBe(
      'webcal://primer.rs/api/my-calendar/https:a.ics',
    )
  })
})
