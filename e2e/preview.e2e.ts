/**
 * P2, THE PREVIEW OF A PROFILE: WHAT A NETWORK SHOWS WHEN SOMEBODY PASTES THE ADDRESS OF A MEMBER'S PAGE
 * (PDL P11, 15.11.2026), asked of the real nginx and the real backend the way a crawler asks, as plain
 * requests: Viber and Facebook run no script, so the page is read as it leaves the server and never as the
 * browser draws it.
 *
 * <p><b>Two members, both visible, with different names and different numbers</b> (`support/seed.ts`), because
 * with one a page that named „a member" could not be told from one that names THE member. Each case asks
 * for the number of one of them, takes the name from the seed's record of that same number, and requires that
 * the other's name is nowhere in what came back. Where the number the page was asked for and the number the
 * expectation is made from could be one and the same, they are two different fields of two different
 * members.
 *
 * <p>A member the portal does not show (his fee lapsed), a number nobody holds, and the tabs under a
 * profile are the front page's block, byte for byte, and not a block of nobody's.
 *
 * <p>And since 27.12.2026 an event with its own card, and an event that does not exist, which is not to be indexed.
 */
import { expect, test } from '@playwright/test'
import { readState, stackIsUp, theDay, type State } from './support/stack.ts'

const day = theDay()

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

/** What a network reads out of a page: the tags of its head that name it, as the server wrote them. */
function theTagsOf(page: string) {
  const content = (property: string) =>
    new RegExp(`<meta\\s+(?:property|name)="${property}"\\s+content="([^"]*)"`).exec(page)?.[1]

  return {
    title: /<title>([^<]*)<\/title>/.exec(page)?.[1],
    ogTitle: content('og:title'),
    twitterTitle: content('twitter:title'),
    image: content('og:image'),
    url: content('og:url'),
    alt: content('og:image:alt'),
  }
}

function member(which: 'standing' | 'second') {
  const found = state.facts[which]

  if (found === undefined) {
    throw new Error(`NOT MEASURED: the seed made no ${which} member on ${state.day}: ${JSON.stringify(state.refused)}`)
  }

  return found
}

for (const [which, other] of [
  ['standing', 'second'],
  ['second', 'standing'],
] as const) {
  test(`the page of the ${which} member names him, his number and his card, and the ${other} member nowhere`, async ({ request }) => {
    const him = member(which)
    const hers = member(other)

    /* THE NUMBER ALONE AND THE NUMBER WITH A NAME AFTER A DASH open the same profile (nginx.conf: the name
       is not read), and both are asked. */
    for (const written of [him.memberNumber, `${him.memberNumber}-whatever-is-written-here`]) {
      const answered = await request.get(`${state.portal}/sr/takmicar/${written}`)
      const page = await answered.text()
      const tags = theTagsOf(page)

      expect(answered.status()).toBe(200)
      expect(tags.title, `the title of /sr/takmicar/${written}`).toBe(`${him.name} u Balkanskoj trkačkoj ligi`)
      expect(tags.ogTitle).toBe(tags.title)
      expect(tags.twitterTitle).toBe(tags.title)
      expect(tags.alt).toBe(`Kartica profila: ${him.name}`)
      expect(tags.image, 'the picture of the card').toMatch(new RegExp(`^https://btl-e2e\\.test/api/cards/competitor/${him.memberNumber}-sr[0-9]+-[0-9a-f]+\\.jpg$`))
      expect(tags.url, 'the address of the profile').toContain(`/sr/takmicar/${him.memberNumber}-`)
      expect(page, 'the other member is named in the page').not.toContain(hers.name)
      expect(page, 'the other member\'s number is in the page').not.toContain(hers.memberNumber)

      /* THE CARD THE PREVIEW POINTS AT IS THERE: a picture of 1200 by 630, asked through nginx the way the
         network that read the page asks for it, at the path of the address it wrote. */
      const card = await request.get(`${state.portal}${new URL(tags.image ?? 'http://none').pathname}`)
      const bytes = await card.body()

      expect(card.status(), 'the card the preview names').toBe(200)
      expect(card.headers()['content-type']).toBe('image/jpeg')
      expect([bytes[0], bytes[1]], 'the card is not a JPEG').toEqual([0xff, 0xd8])
    }
  })
}

test('the same profile in English is named in English, with an English card', async ({ request }) => {
  const him = member('standing')
  const page = await (await request.get(`${state.portal}/en/takmicar/${him.memberNumber}`)).text()
  const tags = theTagsOf(page)

  expect(tags.title).toBe(`${him.name} in the Balkan Running League`)
  expect(tags.alt).toBe(`Profile card: ${him.name}`)
  expect(tags.image).toMatch(new RegExp(`/api/cards/competitor/${him.memberNumber}-en[0-9]+-[0-9a-f]+\\.jpg$`))
})

test('a profile the portal does not show, a number nobody holds and the tabs under a profile are the front page\'s own block, byte for byte', async ({ request }) => {
  const lapsed = state.facts.lapsed

  if (lapsed === undefined) {
    throw new Error(`NOT MEASURED: no lapsed member was made on ${state.day}: ${JSON.stringify(state.refused)}`)
  }

  const him = member('standing')
  const read = async (address: string) => (await request.get(`${state.portal}${address}`)).text()
  /* `/` and the page of signing in, because every public page is sent with its own block since 27.12.2026, the front page
     under a language among them. */
  const frontPage = await read('/')
  const english = await read('/en/prijava')

  expect(frontPage, 'the front page carries the name of a member').not.toContain('u Balkanskoj trkačkoj ligi')

  for (const address of [
    `/sr/takmicar/${lapsed.memberNumber}`,
    '/sr/takmicar/999999',
    `/sr/takmicar/${him.memberNumber}/priznanja`,
    `/sr/takmicar/${him.memberNumber}/podaci`,
  ]) {
    expect(await read(address), `${address} is not the front page's block`).toBe(frontPage)
  }

  expect(await read('/en/takmicar/999999'), 'an English number nobody holds is not the English front page').toBe(english)
})

test('an event is sent with its name, its days and its card, and one that does not exist is not to be indexed', async ({ request }) => {
  const event = state.facts.event

  if (event === undefined) {
    throw new Error(`NOT MEASURED: no event was made on ${state.day}: ${JSON.stringify(state.refused)}`)
  }

  const page = await (await request.get(`${state.portal}/sr/kalendar/${event.slug}`)).text()
  const tags = theTagsOf(page)
  const year = event.date.slice(0, 4)

  expect(tags.title, 'the title of the event').toMatch(new RegExp(`^E2e Trka ${year}, [0-9]+\\. [a-z]+, .+$`))
  expect(tags.ogTitle).toBe(tags.title)

  /* The town and the day and nothing else („Samo mesto i datum", owner, 27.12.2026), in all three. */
  for (const name of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
    const said = new RegExp(`<meta ${name} content="([^"]*)"`).exec(page)?.[1]

    expect(said, name).toMatch(new RegExp(`^[^,.0-9]+, [0-9]+\\. [a-z]+ ${year}\\.$`))
  }

  expect(tags.image).toMatch(/^https:\/\/btl-e2e\.test\/api\/cards\/event\/[0-9]+-sr[0-9]+-[0-9a-f]{16}\.jpg$/)
  expect(tags.url).toBe(`https://btl-e2e.test/sr/kalendar/${event.slug}`)
  expect(page).not.toContain('content="noindex"')

  const card = await request.get(`${state.portal}${new URL(tags.image ?? 'http://none').pathname}`)

  expect(card.status(), 'the card of the event').toBe(200)
  expect(card.headers()['content-type']).toBe('image/jpeg')

  const nothing = await (await request.get(`${state.portal}/sr/kalendar/dogadjaj-kog-nema`)).text()

  expect(nothing, 'an event that does not exist may be indexed').toContain('<meta name="robots" content="noindex" />')
  expect(nothing).not.toContain('/api/cards/')
})
