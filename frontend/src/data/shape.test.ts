import { isFlag, isListOf, isNullOr, isNumber, isOneOf, isRecordOf, isText, lookedUp, readAs } from './shape'

describe('the shape an answer has to have', () => {
  const isPage = isRecordOf({ slug: isText, number: isNumber, open: isFlag, day: isNullOr(isText), kinds: isListOf(isOneOf(['sr', 'en'])) })
  const page = { slug: 'a', number: 1, open: false, day: null, kinds: ['sr'] }

  it('lets the record through, and one with a day', () => {
    expect(isPage(page)).toBe(true)
    expect(isPage({ ...page, day: '2027-01-01', kinds: [] })).toBe(true)
  })

  it.each([
    null,
    'a',
    {},
    { ...page, slug: 1 },
    { ...page, number: '1' },
    { ...page, open: 'false' },
    { ...page, day: 5 },
    { ...page, kinds: 'sr' },
    { ...page, kinds: ['de'] },
  ])('and nothing else: %j', (said) => {
    expect(isPage(said)).toBe(false)
  })
})

describe('one read of an address', () => {
  const answering = (answer: () => Promise<Response>) => vi.spyOn(globalThis, 'fetch').mockImplementation(answer)

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('tells what stands there from what does not, and both from a read that did not come through', async () => {
    answering(() => Promise.resolve(new Response('"a"')))
    expect(await lookedUp('/x', isText)).toEqual({ found: 'a' })
    expect(await readAs('/x', isText)).toBe('a')

    answering(() => Promise.resolve(new Response('"a"', { status: 404 })))
    expect(await lookedUp('/x', isText)).toEqual({ found: null })
    expect(await readAs('/x', isText)).toBeNull()
  })

  it.each([
    ['a refusal with a body of the right shape', () => Promise.resolve(new Response('"a"', { status: 500 }))],
    ['another shape', () => Promise.resolve(new Response('5'))],
    ['words that are no JSON', () => Promise.resolve(new Response('<html>'))],
    ['no connection', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('is null for %s', async (_, answer) => {
    answering(answer)

    expect(await lookedUp('/x', isText)).toBeNull()
    expect(await readAs('/x', isText)).toBeNull()
  })
})
