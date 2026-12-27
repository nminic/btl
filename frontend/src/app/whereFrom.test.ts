import { describe, expect, it, vi } from 'vitest'
import { arrival, takeTheMarkOut, withoutTheMark, type Opened } from './whereFrom'

/** Opened by hand, with nothing said; each case changes the one thing it is about. */
const TYPED: Opened = { search: '', host: 'balkanskatrkackaliga.net', referrer: '', how: 'navigate' }

const from = (changed: Partial<Opened>) => arrival({ ...TYPED, ...changed })

describe('where a visit came from', () => {
  it('is direct where nothing says otherwise', () => {
    expect(from({})).toEqual({ source: 'direct', again: false })
    expect(from({ how: undefined })).toEqual({ source: 'direct', again: false })
    expect(from({ referrer: 'not an address' })).toEqual({ source: 'direct', again: false })
  })

  it.each([
    ['https://www.google.com/', 'search'],
    ['https://google.rs/', 'search'],
    ['https://www.google.co.uk/', 'search'],
    ['android-app://com.google.android.googlequicksearchbox/', 'search'],
    ['https://www.bing.com/', 'search'],
    ['https://duckduckgo.com/', 'search'],
    ['https://yandex.com.tr/', 'search'],
    ['https://l.facebook.com/', 'facebook'],
    ['https://m.facebook.com/', 'facebook'],
    ['https://facebook.com/', 'facebook'],
    ['android-app://com.facebook.katana/', 'facebook'],
    ['https://mail.google.com/', 'site'],
    ['https://www.runtrace.net/', 'site'],
    ['https://notfacebook.com/', 'site'],
    ['https://facebook.com.example.rs/', 'site'],
    ['https://www.google.com.example.rs/', 'site'],
    ['https://xbing.com/', 'site'],
    ['https://balkanskatrkackaliga.net/sr/kalendar', 'reopened'],
    ['https://qa.balkanskatrkackaliga.net/sr', 'site'],
    ['https://accounts.google.com/', 'reopened'],
  ])('reads %s as %s', (referrer, source) => {
    expect(from({ referrer })).toEqual({ source, again: false })
  })

  it.each(['reload', 'back_forward'])('is the same page again after %s, whoever had sent him', (how) => {
    expect(from({ how, referrer: 'https://l.facebook.com/', search: '?fb=270314' })).toEqual({
      source: 'reopened',
      again: true,
    })
  })

  it('reads the mark of a post, over anything the browser says', () => {
    expect(from({ search: '?fb=270314', referrer: 'https://www.google.com/' })).toEqual({
      source: 'facebook',
      post: '270314',
      again: false,
    })
    expect(from({ search: '?mesec=2027-03&fb=270314b&fbclid=Iw' })).toEqual({
      source: 'facebook',
      post: '270314b',
      again: false,
    })
  })

  it.each(['?fb=27031', '?fb=2703144', '?fb=medalje', '?xfb=270314', '?fb=270314bb'])('takes %s for no mark', (search) => {
    expect(from({ search })).toEqual({ source: 'direct', again: false })
  })

  it('knows a link followed from Facebook by what Facebook adds to it', () => {
    expect(from({ search: '?fbclid=IwAR0' })).toEqual({ source: 'facebook', again: false })
    expect(from({ search: '?a=1&fbclid=IwAR0' })).toEqual({ source: 'facebook', again: false })
  })
})

describe('the query without the mark', () => {
  it.each([
    ['?fb=270314', ''],
    ['?fb=270314b&mesec=2027-03', '?mesec=2027-03'],
    ['?trazi=Pera%20P&fb=270314&x=a+b', '?trazi=Pera%20P&x=a+b'],
  ])('leaves the rest of %s as it was written', (search, left) => {
    expect(withoutTheMark(search)).toBe(left)
  })

  it('is nothing to do where there is no mark', () => {
    expect(withoutTheMark('')).toBeNull()
    expect(withoutTheMark('?fb=medalje&mesec=2027-03')).toBeNull()
  })
})

describe('the mark taken out of the address', () => {
  const page = (search: string) => {
    const replaceState = vi.fn()

    return {
      replaceState,
      window: {
        location: { origin: 'https://portal.example', pathname: '//sr/kalendar', search, hash: '#dan' },
        history: { state: { key: 'kept' }, replaceState },
      },
    }
  }

  it('leaves the rest of the address and what the entry holds, and answers with the query as it was', () => {
    const { window, replaceState } = page('?fb=270314&mesec=2027-03')

    expect(takeTheMarkOut(window)).toBe('?fb=270314&mesec=2027-03')
    /* Whole and not from the path on: a path of two slashes is another host, which the browser refuses. */
    expect(replaceState.mock.calls).toEqual([
      [{ key: 'kept' }, '', 'https://portal.example//sr/kalendar?mesec=2027-03#dan'],
    ])
  })

  it('touches nothing where there is none', () => {
    const { window, replaceState } = page('?mesec=2027-03')

    expect(takeTheMarkOut(window)).toBe('?mesec=2027-03')
    expect(replaceState).not.toHaveBeenCalled()
  })
  it('stays where the browser refuses, and nothing is thrown', () => {
    const { window, replaceState } = page('?fb=270314')

    replaceState.mockImplementation(() => {
      throw new DOMException('Attempt to use history.replaceState() more than 100 times', 'SecurityError')
    })
    expect(takeTheMarkOut(window)).toBe('?fb=270314')
    expect(replaceState).toHaveBeenCalledTimes(1)
  })
})
