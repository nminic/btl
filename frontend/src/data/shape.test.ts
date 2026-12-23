import { isFlag, isListOf, isNullOr, isNumber, isRecordOf, isText, readAs } from './shape'

describe('the shape an answer has to have', () => {
  const isPage = isRecordOf({ slug: isText, number: isNumber, open: isFlag, day: isNullOr(isText), kinds: isListOf(isText) })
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
    { ...page, kinds: [5] },
  ])('and nothing else: %j', (said) => {
    expect(isPage(said)).toBe(false)
  })
})

describe('one read of an address', () => {
  const answering = (answer: () => Promise<Response>) => vi.spyOn(globalThis, 'fetch').mockImplementation(answer)

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('is what stands there, and nothing where the server says that nothing does', async () => {
    answering(() => Promise.resolve(new Response('"a"')))
    expect(await readAs('/x', isText)).toBe('a')

    answering(() => Promise.resolve(new Response('"a"', { status: 404 })))
    expect(await readAs('/x', isText)).toBeNull()
  })

  it.each([
    ['a refusal with a body of the right shape', () => Promise.resolve(new Response('"a"', { status: 500 }))],
    ['another shape', () => Promise.resolve(new Response('5'))],
    ['words that are no JSON', () => Promise.resolve(new Response('<html>'))],
    ['no connection', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('is null for %s', async (_, answer) => {
    answering(answer)

    expect(await readAs('/x', isText)).toBeNull()
  })
})
