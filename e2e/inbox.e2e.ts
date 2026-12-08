/**
 * M1: A MESSAGE TO ONE MEMBER, HIS COUNT OF UNREAD, OPENING IT, AND A THIRD MEMBER WHO DOES NOT SEE IT (predlog e2e,
 * phase 2, „timovi, poruke i privatnost"), on every day of the suite.
 *
 * <p><b>Who writes, and why not the superadmin.</b> The row of the proposal names the superadmin among the roles. The only
 * routes that write into the inbox are `POST /api/inbox` (a member to a member, `InboxWriteApi`, which answers 404 to an
 * account whose member's fee does not stand) and `POST /api/inbox/{id}/read`; the administration has no route by which it
 * writes to one member, and the seed's superadmin never paid. So the writer is a paid member of this case, and that is a
 * boundary of the portal, not a fault of it (coordinator, 08.12.2026).
 *
 * <p><b>The axes, each with both of its states in the setting:</b>
 * <ul>
 *   <li>the addressee: R is written to; T, a third member with a session of his own, holds a message of his own from the
 *       same writer, so „T does not see it" is never satisfied by an empty inbox; and S, the writer, is asked too;</li>
 *   <li>which message is opened: a second member writes to R AFTER S, so the message measured is never the first line of
 *       his inbox, and the one left unread is the newer one;</li>
 *   <li>the reader of the header: a member whose fee stands has the envelope; an account that never paid has none (PDL,
 *       24.10.2026, „Neplaćenom članu se koverta sa porukama u zaglavlju sakriva dok ne plati.");</li>
 *   <li>the addressee who is not shown: a member whose fee has lapsed is refused with the very answer a number nobody holds
 *       is refused with (`InboxWriteApi`, quoting PDL P11, „Oba slučaja dobijaju isti ishod.").</li>
 * </ul>
 */
import { expect, test } from '@playwright/test'
import { whatItSaid } from './support/answers.ts'
import { holding, hisInbox, theEnvelope, theEnvelopeSays, unreadOf } from './support/inbox.ts'
import { aMark, aPaidMember } from './support/league.ts'
import { aVisitor, aVisitorWith, open } from './support/opening.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { press, quiet, shown, withVisits } from './support/visits.ts'
import { words } from './support/words.ts'

const day = theDay()

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

function expectMade(what: string, answer: { status: number; text: string }) {
  if (answer.status < 200 || answer.status > 299) {
    throw notMeasured(`${what} answered ${answer.status}: ${answer.text.slice(0, 300)}`)
  }
}

test('M1: a member writes to one member from his profile, the count of unread follows, opening it reads that one, and neither a third member nor the writer is served it', async ({ browser }) => {
  test.setTimeout(300_000)

  const writer = await aPaidMember(state, 'Posiljalac')
  const later = await aPaidMember(state, 'Kasniji')
  const reader = await aPaidMember(state, 'Primalac')
  const third = await aPaidMember(state, 'Treci')
  const mark = aMark()
  const toTheReader = `Za primaoca ${mark}`
  const toTheThird = `Za treceg ${mark}`
  const fromTheLaterOne = `Kasnije ${mark}`

  /* THE SETTING, THROUGH THE ROUTE: the third member holds a message of his own from the same writer. */
  expectMade('the writer writing to the third member', await writer.person.send('POST', '/api/inbox', { to: third.memberNumber, subject: words('event.writeSubject'), body: toTheThird }))

  const readerBefore = await unreadOf(reader.person)
  const thirdBefore = await unreadOf(third.person)

  const his = await aVisitorWith(browser, state, writer.session)
  const theReader = await aVisitorWith(browser, state, reader.session)
  const theThird = await aVisitorWith(browser, state, third.session)
  const neverPaid = await aVisitor(browser, state, 'neverPaid')

  await withVisits([his, theReader, theThird, neverPaid], async () => {
    /* THE FLOW, THROUGH THE SCREEN: the envelope on the reader's profile, the words, „Pošalji poruku". */
    await open(his, `${state.portal}/sr/takmicar/${reader.memberNumber}`)
    await press(his.page.getByRole('button', { name: words('event.writeTo', { name: reader.name }), exact: true }))
    await his.page.getByRole('textbox', { name: words('event.writeTo', { name: reader.name }), exact: true }).fill(toTheReader)

    const [sent] = await Promise.all([
      his.page.waitForResponse((one) => new URL(one.url()).pathname === '/api/inbox' && one.request().method() === 'POST', { timeout: 60_000 }),
      press(his.page.getByRole('button', { name: words('event.writeSend'), exact: true })),
    ])

    expect(sent.status(), `what POST /api/inbox answered: ${await whatItSaid(sent)}`).toBe(201)
    expect(new URL(sent.url()).origin, 'the message did not go through nginx').toBe(new URL(state.portal).origin)

    const body: unknown = sent.request().postDataJSON()

    if (typeof body !== 'object' || body === null) {
      throw notMeasured(`the body of POST /api/inbox could not be read: ${String(sent.request().postData())}`)
    }

    expect(Reflect.get(body, 'to'), 'the screen addressed the message to somebody other than the member whose profile it is').toBe(reader.memberNumber)
    await shown(his.page.getByRole('status').filter({ hasText: words('event.written', { name: reader.name }) }), 'the screen did not say the message was sent')
    quiet(his, 'writing to a member')

    /* A SECOND MEMBER WRITES TO HIM AFTERWARDS, so the message the case opens is not the newest line of his inbox. */
    expectMade('a second member writing to the reader', await later.person.send('POST', '/api/inbox', { to: reader.memberNumber, subject: words('event.writeSubject'), body: fromTheLaterOne }))

    const served = await hisInbox(reader.person)
    const measured = holding(served, toTheReader)
    const newer = holding(served, fromTheLaterOne)

    expect(measured.length, 'the reader is not served the message written to him, once').toBe(1)
    expect(newer.length, 'the reader is not served the second member\'s message, once').toBe(1)
    expect(measured[0]?.from, 'the message does not name the member who wrote it').toBe(writer.name)
    expect(
      served.findIndex((one) => one.body.includes(fromTheLaterOne)),
      'the newer message is not ahead of the measured one, so the case would open the first line',
    ).toBeLessThan(served.findIndex((one) => one.body.includes(toTheReader)))

    /* HIS HEADER COUNTS BOTH, and then he opens the older one from the list. */
    await open(theReader, `${state.portal}/sr/poruke`)
    await theEnvelopeSays(theReader.page, readerBefore + 2, 'the header of the reader does not count the two new messages')

    const row = theReader.page.locator('main li').filter({ hasText: toTheReader })

    await expect(row, 'the list of messages does not hold the message written to him').toHaveCount(1)

    const [marked] = await Promise.all([
      theReader.page.waitForResponse((one) => /^\/api\/inbox\/\d+\/read$/.test(new URL(one.url()).pathname) && one.request().method() === 'POST', { timeout: 60_000 }),
      press(row.getByRole('link', { name: words('event.writeSubject') })),
    ])

    expect(marked.status(), `what POST /api/inbox/{id}/read answered: ${await whatItSaid(marked)}`).toBe(204)
    expect(new URL(marked.url()).pathname, 'opening the message marked another one').toBe(`/api/inbox/${String(measured[0]?.id)}/read`)
    await shown(theReader.page.getByText(toTheReader), 'the opened message does not show its words')

    const after = await hisInbox(reader.person)

    expect(holding(after, toTheReader)[0]?.read, 'the opened message is not read').toBe(true)
    expect(holding(after, fromTheLaterOne)[0]?.read, 'opening one message read the other one too').toBe(false)

    await open(theReader, `${state.portal}/sr/poruke`)
    await theEnvelopeSays(theReader.page, readerBefore + 1, 'the header of the reader does not count one fewer once he opened one')
    quiet(theReader, 'reading his messages')

    /* THE THIRD MEMBER, WITH HIS OWN SESSION: his own message, and not the one to the reader. */
    const hisThird = await hisInbox(third.person)

    expect(holding(hisThird, toTheThird).length, 'the third member is not served his own message').toBe(1)
    expect(holding(hisThird, toTheReader), 'the third member is served the message written to somebody else').toEqual([])
    expect(holding(hisThird, fromTheLaterOne), 'the third member is served the message written to somebody else').toEqual([])
    await open(theThird, `${state.portal}/sr/poruke`)
    await shown(theThird.page.getByText(toTheThird), 'the third member\'s screen does not show his own message')
    await expect(theThird.page.getByText(toTheReader), 'the third member\'s screen shows the message written to somebody else').toHaveCount(0)
    await theEnvelopeSays(theThird.page, thirdBefore, 'the third member\'s header counts a message that is not his')
    quiet(theThird, 'the third member reading his messages')

    /* THE WRITER IS NOT SERVED WHAT HE WROTE as a message of his own. */
    expect(holding(await hisInbox(writer.person), toTheReader), 'the writer is served the message he wrote as one written to him').toEqual([])

    /* AN ACCOUNT THAT NEVER PAID HAS NO ENVELOPE, where the reader has one. */
    await open(neverPaid, `${state.portal}/sr`)
    await expect(theEnvelope(theReader.page), 'the member whose fee stands has no envelope to measure against').toHaveCount(1)
    await expect(theEnvelope(neverPaid.page), 'an account that never paid is drawn the envelope of messages').toHaveCount(0)
    quiet(neverPaid, 'an account that never paid opening the front page')
  })

  /* A MEMBER WHOSE FEE HAS LAPSED IS REFUSED AS A NUMBER NOBODY HOLDS IS, word for word. */
  const lapsed = state.facts.lapsed

  if (lapsed === undefined) {
    throw notMeasured(`the seed made no lapsed member on ${day}: ${JSON.stringify(state.refused)}`)
  }

  const toTheLapsed = await writer.person.send('POST', '/api/inbox', { to: lapsed.memberNumber, subject: words('event.writeSubject'), body: `Istekao ${mark}` })
  const toNobody = await writer.person.send('POST', '/api/inbox', { to: '999999', subject: words('event.writeSubject'), body: `Niko ${mark}` })

  expect(toNobody.status, `a number nobody holds was written to: ${toNobody.text}`).toBe(400)
  expect({ status: toTheLapsed.status, said: toTheLapsed.text }, 'a member whose fee lapsed is told apart from a number nobody holds').toEqual({ status: toNobody.status, said: toNobody.text })
})
