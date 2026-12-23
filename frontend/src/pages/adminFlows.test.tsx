import { theHeadingOfTheCard } from '../test/theCardOfTeams'
import { SLOW } from '../test/slow'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import sr from '../i18n/sr.json'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { Decided } from '../test/decided'
import { sayNo } from '../test/deleteSheet'
import { at, first, must } from '../test/at'
import { expectFrontPage, moderatorWith, renderAt } from '../test/render'
import { THE_COMMENTS_WAITING, openTheWaitingComments } from '../test/theScreenOfEvents'
import { setupUser } from '../test/user'
import { ENTITY_FORMS } from './admin/entityForms'
import type { PendingItem, PendingQueueId } from '../data/types'
import { NO_RATING } from '../data/types'
import { canSendBack, QUEUE, returned } from './admin/queues'
import {
  ipsPayload,
  methodsFor,
  paymentPurpose,
  paymentReference,
  RECIPIENT_ACCOUNT,
  RECIPIENT_NAME,
} from '../data/paymentQr'
import { fakeQueue } from '../test/fakeQueue'
import { THE_WINDOW } from '../test/theWindowOfModeration'

/* THE SERVER'S TEAMS ARE IN FRONT OF EVERY CASE HERE since 23.11.2026, because the screens of teams
 * speak to routes (`POST /api/teams/direct`, `PUT` and `DELETE /api/teams/{id}`) and read the lists
 * again after a write instead of keeping the row in the session. `fakeQueue()` remembers what was
 * written and serves the two lists it changes. */
let theServerOfTeams: { stop: () => void } | null = null

beforeEach(() => {
  theServerOfTeams = fakeQueue()
})

afterEach(() => {
  theServerOfTeams?.stop()
  theServerOfTeams = null
})

describe('administration is closed to everyone else', () => {
  it.each([
    ['/sr/administracija'],
    ['/sr/administracija/takmicari'],
    ['/sr/administracija/dogadjaji'],
    ['/sr/administracija/cenovnik'],
    ['/sr/administracija/timovi'],
    ['/sr/administracija/lige'],
    ['/sr/administracija/sponzori'],
    ['/sr/administracija/strane'],
    ['/sr/administracija/moderatori'],
  ])('turns a competitor away from %s', async (path) => {
    renderAt(path, 'competitor')

    /* To the front page, and with nothing of administration around it (owner,
       30.07.2026). The door is fitted outside the section on purpose
       (routeObjects.tsx): drawn inside it, a competitor at a queue would be
       turned away from the work and handed the column beside it, which names
       every screen and says how much is waiting on each. */
    await expectFrontPage()
    expect(
      screen.queryByRole('navigation', { name: 'Odeljak Verifikacija' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Odeljak Podaci' })).not.toBeInTheDocument()
  })

  it('turns a moderator away from the screen that took over a queue, section and all', async () => {
    /* The other half of the same rule, and the one that is not about a stranger:
       a moderator is staff, so it is only the door that stops him. He is not
       told which right it was; he is told nothing, which is the whole of the
       30.07.2026 decision. */
    renderAt('/sr/administracija/takmicari', 'moderator', null, moderatorWith(['queue:payments']))

    await expectFrontPage()
    expect(
      screen.queryByRole('navigation', { name: 'Odeljak Verifikacija' }),
    ).not.toBeInTheDocument()
  })

  it('turns a moderator away from the entity of moderators, section and all', async () => {
    renderAt('/sr/administracija/moderatori', 'moderator')

    await expectFrontPage()
    expect(screen.queryByRole('navigation', { name: 'Odeljak Podaci' })).not.toBeInTheDocument()
  })
})

describe('the panel', () => {
  it('sends away a moderator who holds nothing at all', async () => {
    /* The address draws no content of its own since 06.08.2026, and a sector
       with nothing in it is not drawn either, so somebody holding no right at
       all arrived at a white screen with a hidden heading, by a link the header
       still offered him. Every other closed door on the portal answers with the
       front page. */
    renderAt('/sr/administracija', 'moderator', null, moderatorWith([]))

    await expectFrontPage()
  })

  it('lets in a moderator who holds only a record', async () => {
    /* A record whose screen a moderator may open. The queues and the members lead to the screens „Takmičari”, „Događaji” and
       „Timovi”, which are the superadmin's alone until the rights are carried over by page (the plan of 20.12.2026); that a
       moderator with those rights is turned away is held in `admin/administrationAddresses.test.tsx`. */
    renderAt('/sr/administracija', 'moderator', null, moderatorWith(['entity:leagues']))

    expect(await screen.findByRole('link', { name: 'Lige', current: 'page' })).toBeVisible()
  })

  it('carries no content of its own, and sends on to the work beside it', async () => {
    /* Four counts and three links stood here, and every one of them said again
       what the navigation beside it says (owner, 06.08.2026). Since 28.11.2026 the
       address sends on to the first queue with something waiting in it (O1), so
       there is still nothing of its own: what is held is where it sends, and that
       the navigation stands beside the work there. The choice
       itself is held in `admin/adminStrip.test.tsx`. */
    const { router } = renderAt('/sr/administracija', 'superadmin')

    /* The results in the sample are all decided, so the first queue with something waiting is the one of the payments,
       which is counted off „Takmičari” (a payment, an unconfirmed address and a reminder wait there): what is held is
       the first one WAITING, not the first one. */
    await waitFor(() => {
      expect(`${router.state.location.pathname}${router.state.location.search}`).toBe('/sr/administracija/takmicari?prikaz=akcija')
    }, { timeout: 2000 })
    expect(await screen.findByRole('link', { name: /^Takmičari, \d+ na čekanju$/, current: 'page' })).toBeVisible()
    expect(screen.queryByRole('heading', { level: 1, name: 'Administracija' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Cenovnik' })).toBeVisible()
  })

  it('counts what is waiting in one place, and the header says the same', async () => {
    /* The panel used to carry a tile of its own with the same sum on it, which
       is two numbers on one screen and the thing PDL P28a forbids. It is gone
       (owner, 06.08.2026); what is left is the header, and beside every queue
       the number waiting in it. The sum is exact because the data is fixed: an
       "at least" here would survive the counter losing a whole queue.

       THE SUM OF THE THREE NUMBERS OF THE STRIP (owner, 21.12.2026: „Zaglavlje „Administracija N” je zbir brojeva koji stoje uz
       stavke trake”): five people of `src/test/mock/roster.json` with a task, and the rows of the teams and the tasks of
       the events off `src/test/mock/verification.json`. Until phase 5d of „Takmičari” the four accounts of the screen
       „Uplate” were added too; that work is a task of a row of „Takmičari”, counted by people, and the screen is gone. */
    renderAt('/sr/administracija/lige', 'superadmin')

    const said = await screen.findByRole('link', { name: /^Administracija, \d+ na čekanju$/ })

    expect(said).toHaveAccessibleName('Administracija, 12 na čekanju')
  })
})

describe('events', () => {
  it('opens the empty form on the day the calendar sent, and on no day otherwise', async () => {
    /* The other half of the `+` in the corner of a calendar day (owner,
       12.08.2026): pressing it is only a saving if the day arrives with it.
       The date is read from the address, so the shortcut is a link and the
       screen has one way of being open rather than two. */
    renderAt('/sr/administracija/dogadjaji?nov=2027-05-08', 'superadmin')

    expect(await screen.findByLabelText(/^Datum$/)).toHaveValue('08/05/2027')

    /* And the same screen without it opens on the table with no window over it, with nothing being written. */
    cleanup()
    renderAt('/sr/administracija/dogadjaji', 'superadmin')

    expect(await screen.findByRole('treegrid', { name: 'Događaji (administracija)' })).toBeVisible()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens the form empty when the address carries a day that does not exist', async () => {
    /* „2027-13-45" has the shape of a date and is not one, and the shape was all
       that was asked: the form opened holding „45/13/2027", a day the calendar
       cannot show and the form refuses only once it is sent. Reachable by hand
       typed address alone, which is exactly why nothing was watching it. */
    renderAt('/sr/administracija/dogadjaji?nov=2027-13-45', 'superadmin')

    expect(await screen.findByLabelText(/^Datum$/)).toHaveValue('')
  })

  /* „OPENS ON WHAT IS STILL AHEAD, AND SEARCHES THE WHOLE CALENDAR” stood here, over the old list of events, which opened on
     what was ahead and searched every event once a word was typed. The list is gone with the old screen (the plan of
     20.12.2026, „Faza 4: prelaz”); the screen „Događaji” opens on „Prošli” and searches the period chosen, saying where else
     there is a hit (owner, 19.12.2026), which `pages/admin/eventTableScreen.test.tsx` asks. */
})

describe('payment payloads', () => {
  it('builds the NBS IPS payload in the order the standard fixes', () => {
    const payload = ipsPayload({
      account: '000000000000000000',
      recipient: 'Sportsko udruzenje BTL',
      amountRsd: 4800,
      purpose: 'Clanarina',
      payer: 'Žarko Đurđević-Ćosić',
      reference: '',
    })

    expect(payload.startsWith('K:PR|V:01|C:1|')).toBe(true)
    expect(payload).toContain('I:RSD4800,00')
    // No reference means the tag is left out, not sent empty.
    expect(payload).not.toContain('RO:')
  })

  /* „SAYS HOW MANY EVENTS A SEARCH FOUND, NOT ONLY HOW MANY IT DREW” stood here, over the old list of events, which stopped
     at sixty. The list is gone with the old screen (the plan of 20.12.2026, „Faza 4: prelaz”); the screen „Događaji” draws
     fifty to a page and every page of what it found (owner, 19.12.2026, „Stranice u pregledaču”), which
     `pages/admin/eventTableScreen.test.tsx` asks. */

  /* A CASE STOOD HERE ABOUT THE COUNTRY UNDER THE TOWN and it is gone with the field
     (27.09.2026). It held that the Uplate row spelled „Srbija" rather than the code `RS` or a
     missing dictionary key, which was right while the row came out of the verification fixture.
     `GET /api/payments` serves five fields and the country is not one of them: its only purpose
     was that how somebody pays follows where he lives, and the owner's decision of 27.09.2026
     („Novac je legao, mogu da ga aktiviram") took the currency and the method out of activation
     altogether.

     The TOWN is still served and still drawn, for a reason that is new rather than inherited -
     it tells two people of one name apart - and both halves are measured in
     `pages/admin/adminPayments.test.tsx`: that the town is in its cell, and that no address and
     no country appear anywhere on the screen. */

  /* TWO CASES STOOD HERE AND BOTH MEASURED A BOX THAT IS GONE (27.09.2026). They held the
     words over „Odbij uz ovaj razlog" and where the message went: to nobody for a
     registration with no number, and to the member himself for one renewing. The screen of
     payments offers no such control any more, and the reason is the owner's decision that
     took the queue away: nobody sends anything in here, so there is nothing to hand back and
     nobody to write to. A reason written against one of these rows would have reached a
     member as „your submission was sent back" about a submission he never made.

     The RULE they were about is not gone and is not left unmeasured: `refusalTo` still
     decides who a refusal reaches, and `ReviewQueue.tsx` still asks it on the queue of
     results for the words over the box (the line in the member's inbox is written by the
     server there since R1 of the results flows). What went is this screen's reading of it. */

  /* THE BANK STATEMENT'S CASES MOVED TO `admin/statementScreen.test.tsx` on 25.10.2026, when the server
     started reading the file (PDL „Učitavanje izvoda iz banke"): the box now speaks to a route, and its
     cases need a server in front of them. */

  /* The whole payload, written out, built from the exported constants.
   *
   * Every other test here checked a part: a prefix, one tag, one value. Under
   * that, the account number could be changed to a different one, the recipient
   * renamed, the seat corrected to a wrong address, or the tags reordered, and
   * the suite stayed green. This is the payload real money is sent by, so it is
   * held whole and by value: the number below is the association's account and
   * the only test that fails when it changes. */
  it('is exactly this, tag for tag', () => {
    expect(
      ipsPayload({
        account: RECIPIENT_ACCOUNT,
        recipient: RECIPIENT_NAME,
        amountRsd: 4800,
        purpose: paymentPurpose(2027),
        payer: 'Žarko Đurđević-Ćosić',
        reference: paymentReference(2027, '000037'),
      }),
    ).toBe(
      'K:PR|V:01|C:1|R:105000000000328471|N:Sportsko udruženje BTL|I:RSD4800,00' +
        '|P:Žarko Đurđević-Ćosić|SF:289|S:Članarina za 2027. godinu|RO:2027000037',
    )
  })

  /* The seat is on the screen in writing and not in the code: the field it would
     sit in has a length the two together were pushing at. */
  it('keeps the seat of the association out of the code', () => {
    const dinars = ipsPayload({
      account: RECIPIENT_ACCOUNT,
      recipient: RECIPIENT_NAME,
      amountRsd: 4800,
      purpose: paymentPurpose(2027),
      payer: 'Žarko Đurđević-Ćosić',
      reference: paymentReference(2027, '000037'),
    })

    expect(dinars).not.toContain('Čarnojevića')
    expect(dinars.length).toBeLessThan(200)
  })

  it('carries the reference exactly as it was handed in', () => {
    /* The association's slips use no model, so nothing is prefixed to the
       reference (owner, 31.07.2026). */
    const payload = ipsPayload({
      account: '000000000000000000',
      recipient: 'x',
      amountRsd: 100,
      purpose: 'y',
      payer: 'Žarko Đurđević-Ćosić',
      reference: '2027000037',
    })

    expect(payload).toContain('RO:2027000037')
  })

  it('writes the reference as the season and the six digit member number, digits only', () => {
    /* Whose money it is, in the one field a bank statement carries through
       (owner, 31.07.2026; the form `YYYYNNNNNN` is the owner's of 20.10.2026). The season is
       in it because the same person pays every year; the noughts are IN, one fixed width of
       ten digits, which the 31.07.2026 form left out; and there is no separator, because the
       field is read by a machine and a separator is one more thing that can go missing. */
    expect(paymentReference(2027, '000037')).toBe('2027000037')
    expect(paymentReference(2027, '000001')).toBe('2027000001')
    expect(paymentReference(2027, '001234')).toBe('2027001234')
    expect(paymentPurpose(2027)).toBe('Članarina za 2027. godinu')
  })

  /* Two boundaries, not preferences. PayPal is not allowed between residents of
     Serbia under the foreign exchange act (PDL P8), and the slip pays into a
     dinar account at a Serbian bank, which from abroad is the slowest and
     dearest way there is (owner, 31.07.2026). */
  it('offers the slip only inside Serbia, and PayPal only outside it', () => {
    /* Card left both lists on 26.09.2026: no provider was ever chosen, so it was a
       heading and a note and nothing a member could act on (PDL.md:1659). */
    expect(methodsFor('RS')).toEqual(['ips'])
    expect(methodsFor('ME')).toEqual(['paypal'])
    expect(methodsFor('HR')).toEqual(['paypal'])
    expect(methodsFor('BA')).toEqual(['paypal'])
    expect(methodsFor('DE')).toEqual(['paypal'])
  })
})

/* „AN EMPTY QUEUE SAYS SO AND OFFERS NO DECISIONS” stood here, on the queue of results, whose address leads to the screen
   „Događaji” since its phase 4. The empty queue that remains is asked in „keeps the queue in view even after the last thing in
   it is decided” below, and the empty work list of „Događaji” in `pages/admin/eventTableWork.test.tsx`. */

/* THE WHOLE DESCRIBE OF „the queue of results" STOOD HERE UNTIL R1 OF THE RESULTS FLOWS,
 * and it is a move rather than a deletion. Every case in it handed `ReviewQueue` a double of
 * the session and watched what the screen did to it - `decide`, `amend`, `notify`, `create`
 * - because the queue read and decided results held in the browser. It reads the server and
 * decides on it now, so what those cases measured is measured where the screen is fed the
 * way it really is, `pages/admin/resultsQueue.test.tsx`: the reason box and its rules, the
 * sweep and what it steps over, the panel that sets the runner's figures, and the order of
 * the press and the answer.
 *
 * WHAT DID NOT MOVE, because the thing it measured is not on this screen any more: the event
 * and the race made for a result the calendar does not hold, and the event's name settled in
 * the panel. Both are the decision over such a race, which R3 of the same flows builds on the
 * server; until then the route refuses that approval with a sentence of its own, and the new
 * file holds that the sentence is what the moderator reads.
 */

/**
 * THE FIRST CARD OF THE QUEUE OF TEAMS, in its window over the screen „Timovi” (phase 3 of the screen: the queue „Novi timovi” is
 * gone, and its card is the window of one item, which is `PendingQueue` itself drawing that one card). For the cases that measure
 * the card of a proposed team through the queue that used to hold it.
 */
async function openTheFirstCardOfTeams() {
  const user = setupUser()

  renderAt('/sr/administracija/timovi', 'superadmin')

  await user.click(first(await screen.findAllByRole('button', { name: /^Odobri predlog/ })))
  await screen.findByRole('dialog', { name: /^Predlog tima:/ })

  return user
}

describe('verification', () => {
  /* „COUNTS A RESULT FROM THE MOMENT IT IS SENT IN" stood here: a member sent a result through
     the form and the number beside Rezultati went up, because both read the browser's session.
     Since R1 of the results flows that number is counted off the server's answer, like every
     other queue's, so the moment that matters is the server holding the run; the counter
     reading the served runs is held in `pages/admin/resultsQueue.test.tsx`. */

  /*
   * „COUNTS NO MORE BESIDE A QUEUE THAN THE SCREEN BEHIND IT CAN SHOW" stood
   * here, feeding a fake `/api/events` response in and checking that the
   * schedule tab's own row count stayed equal to what its screen could
   * actually list, back when a date whose freshness clock ran out (PDL P10)
   * used to be counted towards that queue from the calendar rather than from
   * what a visitor had sent in. PDL P10a, 22.09.2026 removed the queue this
   * measured along with the only reason `/api/events` was ever in reach of a
   * queue's count. None of the four that remain reads that endpoint or has
   * ever been asked to, so mocking it beside any of them would prove nothing
   * a passing test could tell from a vacuous one.
   */

  /** What the server answers for one list, in place of the disc, and how the disc is put back. */
  function answering(list: '/api/verification' | '/api/competitors', how: () => Response | Promise<Response>) {
    const served = globalThis.fetch

    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => (String(input).endsWith(list) ? how() : served(input)))

    return () => vi.stubGlobal('fetch', served)
  }

  it('says the numbers may be short wherever the numbers are, and keeps the ones the broken file has nothing to do with', async () => {
    const putBack = answering('/api/verification', () => new Response('nema', { status: 500 }))

    try {
      /* The alarm used to stand on the way into the section, which was the only screen the numbers were on. They are in the
         navigation beside every screen since 06.08.2026, so a screen that reads the file for nothing else says it too. */
      renderAt('/sr/administracija/lige', 'superadmin')

      const nav = within(await screen.findByRole('navigation', { name: 'Odeljak Podaci' }))
      const alarm = await nav.findByRole('alert')

      expect(alarm).toHaveTextContent(/nije dostupan/)
      /* A failure used to take the whole screen down with it. The entries stand, the number that comes from another list is
         whole, and the two that come from the broken one are not said at all. */
      expect(await nav.findByRole('link', { name: 'Takmičari, 5 na čekanju' })).toBeVisible()
      expect(nav.getByRole('link', { name: 'Timovi' })).toBeVisible()
      expect(nav.getByRole('link', { name: 'Događaji' })).toBeVisible()

      /* Before the list in the document and not after it: the strip scrolls inside itself from 51.25em up, so the last thing in
         it is the first to fall off the bottom (measured in Chrome at a viewport of 673 CSS pixels, a 1366x768 laptop, when the
         strip had two sections). Where it stands on a telephone is asked of Chrome (`geometry/adminStrip.geometry.ts`). */
      expect(alarm.compareDocumentPosition(nav.getByRole('list'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    } finally {
      putBack()
    }
  })

  it('says nothing while the file is still on its way, because a file that has not answered has not failed', async () => {
    const putBack = answering('/api/verification', () => new Promise<Response>(() => undefined))

    try {
      renderAt('/sr/administracija/lige', 'superadmin')

      const nav = within(await screen.findByRole('navigation', { name: 'Odeljak Podaci' }))

      /* The number that comes from the other list has arrived, so the strip has been drawn past the wait. */
      expect(await nav.findByRole('link', { name: 'Takmičari, 5 na čekanju' })).toBeVisible()
      expect(nav.getByRole('link', { name: 'Timovi' })).toBeVisible()
      expect(nav.queryByRole('alert')).toBeNull()
    } finally {
      putBack()
    }
  }, SLOW)

  it('raises no alarm over a file none of the numbers come from', async () => {
    /* An alarm that goes off when nothing is wrong is how a moderator learns to ignore the one that matters, and no number of
       the strip comes from the list of competitors. */
    const putBack = answering('/api/competitors', () => new Response('nema', { status: 500 }))

    try {
      renderAt('/sr/administracija/lige', 'superadmin')

      const nav = within(await screen.findByRole('navigation', { name: 'Odeljak Podaci' }))

      expect(await nav.findByRole('link', { name: 'Takmičari, 5 na čekanju' })).toBeVisible()
      expect(await nav.findByRole('link', { name: /^Timovi, \d+ na čekanju$/ })).toBeVisible()
      expect(nav.queryByRole('alert')).toBeNull()
    } finally {
      putBack()
    }
  })

  it('gives every screen of the strip its own name in the browser tab', async () => {
    const user = setupUser()
    renderAt('/sr/administracija/takmicari', 'superadmin')

    /* Eight addresses used to share one name, so eight tabs, eight history entries and eight bookmarks read the same (ADL A7). */
    await waitFor(() => expect(document.title).toContain('Takmičari (administracija)'))

    const nav = within(screen.getByRole('navigation', { name: 'Odeljak Podaci' }))
    await user.click(nav.getByRole('link', { name: /^Timovi/ }))

    await waitFor(() => expect(document.title).toContain('Timovi (administracija)'))
  })

  it('says no number beside „Administracija” and none in the strip while nothing is waiting', async () => {
    const user = setupUser()
    const served = globalThis.fetch
    // An empty league has nothing to approve, and a zero beside a name is noise.
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) =>
      Response.json(String(input).endsWith('/api/roster') ? { seasonOnSale: 2027, competitors: [] } : []),
    )

    try {
      renderAt('/sr/prijava', 'superadmin', '000007')

      await user.click(await screen.findByRole('link', { name: /^Administracija/ }))

      expect(await screen.findByRole('navigation', { name: 'Odeljak Podaci' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Administracija' })).toBeVisible()
      expect(document.querySelectorAll('.adminsection__count')).toHaveLength(0)
    } finally {
      vi.stubGlobal('fetch', served)
    }
  })
})

describe('the five queues read from the file', () => {
  /** What is waiting on one queue, read off the file the screen reads. */
  const itemsOf = (queue: string): PendingItem[] =>
    JSON.parse(
      readFileSync(join(process.cwd(), 'src/test/mock/verification.json'), 'utf-8'),
    ).filter((one: PendingItem) => one.queue === queue)

  const open = async (queue: PendingQueueId, title: string) => {
    expect([queue, title]).toEqual(['profiles', 'Trkački profil'])
    const user = setupUser()
    renderAt(`/sr/${THE_WINDOW}`, 'moderator', null, undefined, null, <Decided />)
    const window = await screen.findByRole('dialog', { name: 'Moderacija profila' })
    await within(window).findByRole('list', { name: /Čeka proveru/ })

    return user
  }

  /** The cards waiting on the screen, by the name of the heading over them. The
   *  screen carries the navigation of the whole section beside it now, so a
   *  list asked for without a name is one of two and neither says which. */
  const waitingList = () => screen.getByRole('list', { name: /Čeka proveru/ })

  const QUEUES: [PendingQueueId, string, number][] = [
    ['profiles', 'Trkački profil', 4],
  ]

  it.each(QUEUES)(
    'has something waiting in %s, and decides it both ways',
    async (queue, title, waiting) => {
      const user = await open(queue, title)

      // A queue with no data cannot be reviewed at all, so every one of them is
      // generated with items in it.
      expect(
        screen.getByRole('heading', { level: 2, name: `Čeka proveru ${waiting}` }),
      ).toBeVisible()
      expect(screen.getAllByRole('button', { name: 'Odobri' })).toHaveLength(waiting)
      /* „Odbij" only where there is somebody to write to. Since 15.08.2026 a
         refusal reaches the member on every queue, so an item that carries no
         member number cannot be refused: an empty recipient in this portal is the
         whole league. On the reported dates one of the three is such an item, a
         report from somebody with no account at all (PDL P10). */
      const named = itemsOf(queue).filter((one) => one.memberNumber !== '').length

      expect(screen.getAllByRole('button', { name: 'Odbij' })).toHaveLength(named)

      // The rule on these queues: no reason, no sending back.
      await user.click(first(screen.getAllByRole('button', { name: 'Odbij' })))
      /* Told off, not switched off: the button stays reachable so the line saying
         why it will not go is reachable with it. */
      const confirm = screen.getByRole('button', { name: 'Odbij uz ovaj razlog' })

      expect(confirm).toHaveAttribute('aria-disabled', 'true')
      expect(confirm).not.toBeDisabled()
      expect(confirm).toHaveAccessibleDescription('Upiši razlog.')

      /* Pressed with nothing written, on the box five queues share. Reachable
         means pressable, so the refusal has to live in the handler too: without
         it this sends the item back with no reason at all, on all five. */
      await user.click(confirm)

      expect(
        screen.getByRole('heading', { level: 2, name: `Čeka proveru ${waiting}` }),
      ).toBeVisible()
      await user.click(screen.getByRole('button', { name: 'Odustani' }))

      // Approving needs none, and the counter falls the moment it happens.
      await user.click(first(screen.getAllByRole('button', { name: 'Odobri' })))
      expect(
        screen.getByRole('heading', { level: 2, name: `Čeka proveru ${waiting - 1}` }),
      ).toBeVisible()
    },
  )

  /* Comments go their own way (PDL P22, 30.07.2026): accepted or deleted, and
     nothing at all is sent to the member either way. The word is half the
     decision. "Odbijeno" reads as a refused comment being kept somewhere it
     could be brought back from, and there is no such place.

     Deleting asks for a note since 06.08.2026, and the note may be left empty:
     it is a trace for whoever reads the queue next, not a reason given to
     anybody. A trace nobody is obliged to leave is a trace that gets left; one
     that is obliged is three dots typed to get past a button. */
  it('folds a card open and shut, one at a time', async () => {
    /* On a telephone a card is a screenful, so five of them mean scrolling
       through four to reach the third (owner, 06.08.2026). The control is drawn
       at every width in the markup and hidden by the stylesheet from 51.25em up,
       exactly as the sectors of the navigation are, so what is held here is the
       folding itself. On the racing profile, the one queue left that draws its cards as a list (the comments are the window
       of an event on the screen „Događaji” since its phase 4). */
    const user = await open('profiles', 'Trkački profil')

    const cards = within(waitingList()).getAllByRole('listitem')
    const first_card = within(at(cards, 0))
    const second = within(at(cards, 1))

    /* The part of the card the control opens, found through the control rather
       than by a class name: what has to hold is that pressing it marks that part
       as open, since the stylesheet draws the card off that mark and jsdom lays
       nothing out. The button's own label proves nothing: it reads off the same
       state either way. */
    const bodyOf = (card: ReturnType<typeof within>) => {
      const opens = card.getByRole('button', { name: /^(Prikaži|Sakrij): / }).getAttribute('aria-controls')

      return must(document.getElementById(String(opens)), 'the part of the card that folds')
    }

    expect(first_card.getByRole('button', { name: /^Prikaži: / })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(bodyOf(first_card).className).not.toContain('--open')

    await user.click(first_card.getByRole('button', { name: /^Prikaži: / }))

    expect(first_card.getByRole('button', { name: /^Sakrij: / })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(bodyOf(first_card).className).toContain('--open')

    /* One at a time: two open cards on a telephone are the scrolling this was
       meant to end. */
    await user.click(second.getByRole('button', { name: /^Prikaži: / }))

    expect(bodyOf(second).className).toContain('--open')
    expect(bodyOf(first_card).className).not.toContain('--open')

    await user.click(second.getByRole('button', { name: /^Sakrij: / }))

    expect(bodyOf(second).className).not.toContain('--open')
  })

  it('names the part of the card the control opens', async () => {
    /* The control says which region it opens, so a screen reader moving by
       controls knows what is about to appear rather than hearing "Prikaži" four
       times over. */
    await open('profiles', 'Trkački profil')

    const card = within(first(within(waitingList()).getAllByRole('listitem')))
    const opens = card.getByRole('button', { name: /^Prikaži: / }).getAttribute('aria-controls')

    expect(opens).not.toBeNull()
    expect(document.getElementById(String(opens))).not.toBeNull()
  })

  /*
   * „MOVES A RACE ENTERED DURING THE VISIT, AND MOVES IT FROM THE DAY IT NOW HAS" stood
   * here, walking a race added during the visit through an approval on the schedule
   * queue to prove the move picked it up and read the event's day fresh rather than
   * stale. PDL P10a, 22.09.2026 removed the only thing that made this its own case
   * rather than a duplicate: `moveTheEvent` (backend) and `moveEvent` (`pages/admin/
   * moveEvent.ts`, deleted with it) were the one road a session-added race could be
   * carried across by anything other than the administrator's own save, which this
   * file's other case over `EventWriteApi` (`AdminEvents.tsx`) already covers on its
   * own terms - one screen, one save, nothing left to read a second time from a
   * report.
   */

  /* THE COMMENTS ARE DECIDED IN THE WINDOW OF AN EVENT ON THE SCREEN „DOGAĐAJI” since its phase 4 (the plan of 20.12.2026),
     and the card in it is the old queue's own (`PendingQueue`), so the two cases below ask the same card there. */
  it('deletes a comment with a note nobody has to write', async () => {
    const user = setupUser()

    renderAt(THE_COMMENTS_WAITING, 'superadmin', null, undefined, null, <Decided />)

    const window = within(await openTheWaitingComments(user))

    expect(window.queryByRole('button', { name: 'Odbij' })).not.toBeInTheDocument()

    await user.click(first(window.getAllByRole('button', { name: /^Obriši: / })))

    /* Not a reason: the words say what it is and what it is for, and so does
       the name of the box around them. The one word this queue must not use is
       "Odbij": a deleted comment is not kept anywhere it could be brought back
       from (queues.ts). */
    expect(window.getByRole('group', { name: /^Brisanje komentara: / })).toBeVisible()
    expect(window.queryByRole('group', { name: /^Odbijanje: / })).toBeNull()

    /* „(neobavezno)" beside its name, as every optional field on the portal
       carries: this is the one hand written field that may be left empty, and it
       said nothing at all about itself while the obligatory ones beside it
       carried a star (forms/AskedLabel.tsx). */
    const note = window.getByLabelText('Napomena o brisanju (neobavezno)')
    expect(window.queryByLabelText('Razlog odbijanja')).not.toBeInTheDocument()

    const confirm = window.getByRole('button', { name: 'Obriši komentar' })
    // Empty is an answer here, unlike everywhere else the box is opened.
    expect(confirm).toBeEnabled()

    await user.type(note, 'Reklama za prodavnicu opreme.')
    await user.click(confirm)

    const decided = within(await screen.findByRole('list', { name: 'session decisions' }))
    await waitFor(() => expect(decided.getAllByRole('listitem')).toHaveLength(1))
    expect(decided.getByText(/Reklama za prodavnicu opreme\./)).toBeVisible()
  })

  it('takes an empty note for a deletion, which is the whole point of it', async () => {
    const user = setupUser()

    renderAt(THE_COMMENTS_WAITING, 'superadmin', null, undefined, null, <Decided />)

    const window = within(await openTheWaitingComments(user))

    await user.click(first(window.getAllByRole('button', { name: /^Obriši: / })))
    await user.click(window.getByRole('button', { name: 'Obriši komentar' }))

    await waitFor(() =>
      expect(within(screen.getByRole('list', { name: 'session decisions' })).getAllByRole('listitem')).toHaveLength(1),
    )
  })

  it('holds the text and the picture in one queue, decided each its own way', async () => {
    /* Owner, 06.08.2026: the same member's profile is one thing to look at, so
       the two used to be two queues and are one. What is done with them is not
       quite one thing: both go back to the member when they are refused, and
       what the moderator is asked to write differs. A biography is refused with
       a reason and the member writes another; a picture is handed back with an
       instruction precise enough to work from, which is what the empty box on
       that card asks for (PDL P22). */
    await open('profiles', 'Trkački profil')

    const cards = within(waitingList()).getAllByRole('listitem')
    /* Told apart by the line under the name, which says what the card is (approved draft 07a, 28.11.2026). */
    const texts = cards.filter((one) => within(one).queryByText(/^Tekst biografije · /) !== null)
    const pictures = cards.filter((one) => within(one).queryByText(/^Fotografija · /) !== null)

    expect(texts).toHaveLength(2)
    expect(pictures).toHaveLength(2)

    /* The same two decisions on both sorts. „Objavi" stood on a biography
       alone until 15.08.2026, when the code caught up with the decision that
       took it away (PDL P22, 06.08.2026): a word that says the moderator lets
       something out belongs to a text they may rewrite, and they may not. */
    for (const one of [...texts, ...pictures]) {
      const card = within(one)

      expect(card.getByRole('button', { name: 'Odobri' })).toBeVisible()
      expect(card.getByRole('button', { name: 'Odbij' })).toBeVisible()
      /* And there is no such word to draw. Asking the screen alone stopped being
         an assertion the moment `verification.publish` left the dictionary: a
         button nobody can name cannot appear. So the dictionary is asked as
         well, which is where the word would have to come back first. */
      expect(card.queryByRole('button', { name: 'Objavi' })).toBeNull()
      expect(JSON.stringify(sr.verification)).not.toContain('Objavi')
    }
  })

  it('refuses a biography with a reason, and hands it back to the member', async () => {
    /* Owner, 06.08.2026, confirmed 11.08.2026 (PDL P22): „Sve što se odbije
       vraća se članu", uz obavezan razlog, i član sme da pošalje ponovo. Until
       15.08.2026 the code did the thing that decision replaced: the moderator
       rewrote the text in place and published what they left, so somebody
       else's sentences went onto a member's profile under their name. */
    const user = await open('profiles', 'Trkački profil')

    expect(screen.getByRole('heading', { level: 2, name: 'Čeka proveru 4' })).toBeVisible()

    const card = within(
      must(
        within(waitingList())
          .getAllByRole('listitem')
          .find((one) => within(one).queryByText(/^Tekst biografije · /) !== null),
        'a card carrying a biography',
      ),
    )

    /* The same two decisions every other queue that hands work back offers, and
       not the one word that used to stand here alone. */
    expect(card.getByRole('button', { name: 'Odobri' })).toBeVisible()
    expect(card.getByRole('button', { name: 'Odbij' })).toBeVisible()
    expect(card.queryByRole('button', { name: 'Objavi' })).not.toBeInTheDocument()
    expect(JSON.stringify(sr.verification)).not.toContain('Objavi')

    await user.click(card.getByRole('button', { name: 'Odbij' }))

    const reason = screen.getByLabelText('Razlog odbijanja')

    await user.type(reason, 'Napiši nešto o sebi, ovo je prepisano sa tuđeg profila.')
    await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))

    expect(await screen.findByRole('heading', { level: 2, name: 'Čeka proveru 3' })).toBeVisible()

    /* And the reason is written down where a refusal is written down, so the
       member can be told what to change. */
    expect(
      within(screen.getByRole('list', { name: 'session decisions' })).getByText(
        /prepisano sa tuđeg profila/,
      ),
    ).toBeVisible()
  })

  it('approves a biography exactly as it came in, and nowhere lets it be rewritten', async () => {
    const user = await open('profiles', 'Trkački profil')

    const waiting = first(within(waitingList()).getAllByRole('listitem'))
    const card = within(waiting)
    /* Two paragraphs with an empty line between them, which is what a biography
       looks like and what has to survive being read untouched. */
    const sent = must(card.getByText(/Rekreativac iz Čačka/).textContent, 'the biography')

    /* Nothing to press that would open it for editing. A moderator used to
       adjust the text and publish what they left; the owner withdrew that on
       06.08.2026 (PDL P22), so the words on the card are the words that go out. */
    expect(card.queryByRole('button', { name: 'Izmeni' })).not.toBeInTheDocument()
    expect(card.queryByRole('textbox')).not.toBeInTheDocument()

    expect(sent).toContain(String.fromCharCode(10))

    await user.click(card.getByRole('button', { name: 'Odobri' }))

    /* An approval records that it happened and nothing about the text, which is
       the difference the withdrawal made: what used to be written down here was
       „what the profile now says", because a moderator could have changed it on
       the way out. Nothing can change it now, so the item is the record. */
    const lines = within(screen.getByRole('list', { name: 'session decisions' }))
      .getAllByRole('listitem')
      .map((one) => String(one.textContent))

    expect(lines.some((line) => line.includes('approved'))).toBe(true)
    expect(lines.some((line) => line.includes(sent))).toBe(false)
    expect(within(waitingList()).queryAllByRole('listitem')).not.toContain(waiting)
  })

  /* Both sorts go back to the member (PDL P22, 06.08.2026).
     It is the same box with the same words as every other queue that hands work
     back, because it is the same decision; what differs is what the moderator is
     asked to write, since that reason is what the member reads and changes the
     picture by (PDL P22, owner, 30.07.2026). */
  it('promises the message on the three queues in the middle, because they send one', async () => {
    /* Leagues, teams and reported dates draw the shared box through the queue
       screen, which chooses the words itself rather than taking the default.
     *
       The name of this test said the opposite until 16.08.2026, and it said it
       for a whole round after the behaviour had turned round: these three sent
       nothing until the owner had the refusal go out from every queue
       (15.08.2026), and the words followed. The assertion moved with the
       behaviour and the name did not, which is worse than a wrong assertion,
       because a reader scanning the list of tests is told the opposite of what
       the portal does. */
    const user = await openTheFirstCardOfTeams()

    await user.click(first(screen.getAllByRole('button', { name: 'Odbij' })))

    expect(screen.getByLabelText('Razlog odbijanja')).toHaveAttribute(
      'placeholder',
      sr.review.reasonPlaceholder,
    )
  })

  it('asks the picture for an instruction and the biography for a reason', async () => {
    const user = await open('profiles', 'Trkački profil')

    const cardFor = (words: RegExp) =>
      within(
        must(
          within(waitingList())
            .getAllByRole('listitem')
            .find((one) => within(one).queryByText(words) !== null),
          `a card carrying ${String(words)}`,
        ),
      )

    await user.click(cardFor(/^Fotografija · /).getByRole('button', { name: 'Odbij' }))

    /* The name of the field is the one every queue uses, so a member is never
       told about two different things. */
    expect(screen.getByLabelText('Razlog odbijanja')).toHaveAttribute(
      'placeholder',
      'Napiši tačno šta na slici treba promeniti da bi bila prihvaćena.',
    )
    expect(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' })).toBeInTheDocument()

    /* And the biography beside it asks for the ordinary reason. Both go back to
       the member since 06.08.2026 (PDL P22), and they are not the same errand:
       a picture is handed back with an instruction to work from, a text is
       refused and the member writes another. Until 15.08.2026 this could not be
       compared at all, because a biography had no way back. */
    await user.click(screen.getByRole('button', { name: 'Odustani' }))
    await user.click(cardFor(/^Tekst biografije · /).getByRole('button', { name: 'Odbij' }))

    expect(screen.getByLabelText('Razlog odbijanja')).toHaveAttribute(
      'placeholder',
      sr.review.reasonPlaceholder,
    )
  })

  it('leaves the reason for a returned biography in the inbox too, under its own heading', async () => {
    /* The half that was missing. When the biography stopped being published and
       started being refused (PDL P22, 06.08.2026), the refusal arrived without
       the message: the empty box went on promising „Član dobija tvoj razlog"
       and the inbox stayed exactly as it was. A review measured it, two
       messages before and two after, and then measured the obvious repair as
       well: handed the picture heading, a refused biography reaches the member
       as „Profilna slika je vraćena", a message about a thing they did not
       send. Both halves are asserted here, the arrival and the heading. */
    const user = setupUser()
    renderAt(`/sr/${THE_WINDOW}`, 'moderator', '000011')
    await screen.findByRole('dialog', { name: 'Moderacija profila' })

    /* The card of the member at the keyboard, and not simply the first
       biography in the queue: a message carries the number it was written to
       (Message.to), so a refusal aimed at somebody else never reaches this
       inbox and the test would fail for the wrong reason. */
    const card = within(
      must(
        within(waitingList())
          .getAllByRole('listitem')
          .find((one) => within(one).queryByText('Vukašin Todorović') !== null),
        'a waiting card carrying the biography of Vukašin Todorović',
      ),
    )

    await user.click(card.getByRole('button', { name: 'Odbij' }))
    await user.type(
      screen.getByLabelText('Razlog odbijanja'),
      'Napiši nešto svoje, ovo je prepisano sa tuđeg profila.',
    )
    await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))

    await user.click(screen.getByRole('button', { name: /Otvori poruke/ }))
    await user.click(screen.getByRole('link', { name: /Tekst o sebi je vraćen/ }))

    expect(
      screen.getByRole('heading', { level: 1, name: 'Tekst o sebi je vraćen' }),
    ).toBeVisible()
    expect(await screen.findByText(/prepisano sa tuđeg profila/)).toBeVisible()
    /* And it is not the other heading, which is the mistake the one place that
       knows both was written to stop (queues.ts, `returned`). */
    expect(screen.queryByText('Profilna slika je vraćena')).not.toBeInTheDocument()
  })

  /* The other queue that writes to the member, with the one card in the seed
     that carries a member number, and the heading its refusal has to arrive
     under. The racing profile writes too and is tested on its own above,
     under its own two-sided heading (a text or a picture); a row for it here
     would test the bio heading a second time rather than guard a heading
     this table does not already hold.

     Two rows stood here until PDL P10a, 22.09.2026 removed the second,
     schedule, and nothing takes its seat: results carries no item at all in
     the seed (EMPTY_QUEUES above), and payments carries no item with a real
     member number, so a row for either would find no card to refuse.

     One row is what is left to render, but the cross-check below does not
     need a second live row to stay a cross-check: every heading a refusal
     could arrive under is read out of the dictionary instead, the same
     source a live row would have carried it from. A review once swapped the
     league's heading for the schedule's and all 1940 tests passed, so a
     member whose league was refused would have been told „Prijava promene
     termina je vraćena"; the dictionary lookup below is what would have
     caught that swap, and goes on catching its like without needing the
     schedule queue itself alive to do it. */
  /* THE ONE ROW THAT WAS LEFT HERE, THE QUEUE OF TEAMS, WENT WITH THE QUEUE (phase 3 of the screen „Timovi”, the plan of 20.12.2026): its card is
     decided in a window over that screen now, and what the member is told when the proposal or the change is turned down, under
     which heading and with which words, is measured there, in `member/proposeTeam.test.tsx` and `member/editTeam.test.tsx`. */

  it('promises the message only where one is actually sent', async () => {
    /* Owner, R10: the screen must not promise what the code does not do. The
       empty box used to read „Član dobija tvoj razlog" everywhere a reason is
       asked for, and a refusal writes to the member on one queue only, so on the
       other six it was telling a moderator that words they were about to write
       would be read by somebody who never sees them.
     *
       Read against `returned`, which is the one place that knows whether a
       message goes, rather than against a list of queue names written here: a
       queue added later gets the right words or fails this. */
    /* `QUEUE` and not `QUEUES`, because a local list of that name shadows the
       import inside this describe block and holds tuples rather than queues. */
    for (const one of Object.values(QUEUE)) {
      const sends = returned(one, { kind: 'bio' }) !== null

      /* Which of the two makes the promise, and not merely that one of them
         does. Written the loose way this passed while a review swapped the two
         values in the dictionary, at which point every queue that sends nothing
         promised a message and the one that sends one said it does not: exactly
         backwards, on both screens this round had just corrected. Every other
         test compares a placeholder against `sr.review.*`, so they all move
         together with the values and none of them can see it. */
      /* Every queue sends except two, and the two are two different reasons.
         The comments are DELETED rather than returned and write to nobody
         (owner, 15.08.2026, PDL P22). And since 27.09.2026 the payments send
         nothing either, because nothing is sent IN: the tab is a derived list of
         whoever is not a member yet, so there is no submission to hand back and
         nobody to write to. `QUEUE.payments` carries no `returnedKey` for that
         reason, which is what `returned` reads. */
      expect(sends, one.id).toBe(one.id !== 'comments' && one.id !== 'payments')
    }

    /* And the words themselves, once rather than once per queue: these say
       nothing about any single one of them.
     *
       **Brittle on purpose, which is worth knowing before rewriting either
       sentence.** „Član dobija tvoj razlog" written as „Član će dobiti tvoj
       razlog" fails this, and so does „Poruka ne ide" written as „Poruka se ne
       šalje",
       although neither changes the meaning. Anything looser cannot see the thing
       it exists for: a review swapped the two values in the dictionary and every
       other test moved with them, since they all compare a placeholder against
       `sr.review.*` rather than against words. Reword freely, and change these
       four lines with the sentence.
     *
       Two sentences and not one, because the portal still has both: one for a
       queue that writes to the member, one for an item that has nobody to write
       to. A merge dropped the two lines that held the second of them and left
       this loop reading the first twice, so the words that withhold a message
       could have been rewritten into words that promise one and nothing would
       have said so. Measured: they were, and all 1940 tests passed. */
    expect(sr.review.reasonPlaceholder).toContain('Razlog koji upišeš stiže članu u poruci')
    expect(sr.review.reasonKeptPlaceholder).toBe('Upiši razlog odbijanja.')
    expect(sr.review.reasonKeptPlaceholder).not.toContain('Član dobija tvoj razlog')
    expect(sr.review.reasonKeptPlaceholder).not.toContain('stiže članu')
    /* And neither of them says the member may send another. Until 16.08.2026
       they could not: a biography was written once, at joining. The panel in
       Podešavanja changes that (PR94), and these words are still not the place
       to say it, because they are about a decision on a queue rather than about
       what the member does next. */
    for (const words of [sr.review.reasonPlaceholder, sr.review.reasonKeptPlaceholder]) {
      expect(words, words).not.toContain('pošalje ponovo')
    }
  })

  it('writes it to that member and to nobody else, least of all to everybody', async () => {
    /* The half the two tests below cannot see. Each of them signs in as the very
       member whose item is refused, and an inbox shows a member what was written
       to them as well as what was written to the whole league, which is the empty
       recipient (SessionProvider). So a refusal addressed to nobody still lands in
       front of the one person looking, and both tests pass: a review changed the
       recipient to an empty string and all 1902 of them did.
     *
       This one refuses the biography of one member and then reads the inbox of
       another, which is the only way to tell what was written to somebody from
       what was written to everybody. It is the fault canSendBack exists to
       prevent, so it is worth a test that can see it. */
    const user = setupUser()
    renderAt(`/sr/${THE_WINDOW}`, 'moderator', '000013')
    await screen.findByRole('dialog', { name: 'Moderacija profila' })

    const card = within(
      must(
        within(waitingList())
          .getAllByRole('listitem')
          .find((one) => within(one).queryByText('Vukašin Todorović') !== null),
        'a waiting card carrying the biography of Vukašin Todorović',
      ),
    )

    await user.click(card.getByRole('button', { name: 'Odbij' }))
    await user.type(screen.getByLabelText('Razlog odbijanja'), 'Prepisano sa tuđeg profila.')
    await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))

    /* The refusal really happened, said before anything is read about where it
       went. Without this the test can pass because nothing was refused at all,
       which is how its first two versions passed while the recipient was an
       empty string. */
    expect(await screen.findByRole('heading', { level: 2, name: 'Čeka proveru 3' })).toBeVisible()

    /* Read as somebody else, in the same visit, and through the control the
       member would press rather than by pushing an address: the two are not the
       same screen, and the first version of this walked to one that never holds
       messages, so the assertion could not fail either way. */
    await user.click(screen.getByRole('button', { name: /Otvori poruke/ }))

    /* This inbox is not simply empty, and it is not proved so by counting links:
       the first version did that and counted the navigation, which draws „Sve
       poruke" whether or not there is a message. A review emptied the messages and
       it still passed. What is asked for is one of them by name.

       **Off the SERVER since 28.09.2026, and it used to be a broadcast the bundle
       seeded.** PDL 34 („NECU MOCK PODATKE NIGDE", owner) took those two records
       out, so the witness that this panel really drew something is now a row
       `GET /api/inbox` answers - `test/mock/inbox.json`, which the harness serves
       to whoever asks. The claim underneath is untouched: a message written to
       everybody is exactly what an empty recipient would be mixed up with, and the
       line below is what says this reader was not written to. */
    expect(await screen.findByText(/Fotografija je prihvaćena/)).toBeVisible()
    expect(screen.queryByText(/Tekst o sebi je vraćen/)).not.toBeInTheDocument()
  })

  it('leaves the reason for a returned picture in the inbox of the member', async () => {
    const user = setupUser()
    /* Signed in as the member whose picture is waiting, because the prototype has
       one person at the keyboard and the point of the test is where the message
       lands. A message carries the number it was written to (Message.to), so a
       moderator who is somebody else never sees it. */
    renderAt(`/sr/${THE_WINDOW}`, 'moderator', '000013')
    await screen.findByRole('dialog', { name: 'Moderacija profila' })

    const card = within(
      must(
        within(waitingList())
          .getAllByRole('listitem')
          .find((one) => within(one).queryByText('Damjan Krstić') !== null),
        'a waiting card for Damjan Krstić',
      ),
    )

    await user.click(card.getByRole('button', { name: 'Odbij' }))
    await user.type(
      screen.getByLabelText('Razlog odbijanja'),
      'Slika je mutna, pošalji oštriju u kojoj se vidi lice.',
    )
    await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))

    /* A reason the member never reads is a reason to nobody, and this is the one
       queue where the member is expected to act on it. The portal already has an
       inbox, so it goes there (PDL P22, P28a). */
    await user.click(screen.getByRole('button', { name: /Otvori poruke/ }))
    await user.click(screen.getByRole('link', { name: /Profilna slika je vraćena/ }))

    expect(
      screen.getByRole('heading', { level: 1, name: 'Profilna slika je vraćena' }),
    ).toBeVisible()
    expect(
      screen.getByText('Slika je mutna, pošalji oštriju u kojoj se vidi lice.'),
    ).toBeVisible()
  })

  /* An instruction is written to one person, and this portal has no way of
   * writing to nobody: an empty recipient is the whole league (Message.to). A
   * picture with no member behind it is therefore one click away from
   * "Slika je mutna, vidi ti se lice" in the inbox of every member there is. */
  describe('a picture with nobody to send it back to', () => {
    const original = globalThis.fetch

    afterEach(() => {
      globalThis.fetch = original
    })

    it('is decided by the queue rather than by the screen that draws it', () => {
      /* Every queue that returns something writes to whoever sent it in, so
         every one of them needs somebody to write to. An empty recipient in this
         portal is the whole league rather than nobody (Message.to), so a refusal
         with no number would put a moderator words about one member on the front
         of every member inbox.
       *
         It read „the racing profile and nobody else" until 15.08.2026, first
         because a picture was the only thing handed back, then because a
         biography joined it. The owner then had the message sent from all of
         them, so the guard is about all of them. The comments are the one
         exception: deleted rather than returned, and nothing is written. */
      expect(canSendBack(QUEUE.profiles, { kind: 'photo', memberNumber: '000013' })).toBe(true)
      expect(canSendBack(QUEUE.profiles, { kind: 'photo', memberNumber: '' })).toBe(false)
      expect(canSendBack(QUEUE.profiles, { kind: 'bio', memberNumber: '000011' })).toBe(true)
      expect(canSendBack(QUEUE.profiles, { kind: 'bio', memberNumber: '' })).toBe(false)
      /* And the teams too, since 15.08.2026. Every queue that writes to somebody
         needs somebody to write to; the owner had the message sent from all of
         them, so the guard that was about pictures is about all of them. */
      expect(canSendBack(QUEUE.teams, { kind: '', memberNumber: '000011' })).toBe(true)
      expect(canSendBack(QUEUE.teams, { kind: '', memberNumber: '' })).toBe(false)
      /* The comments are the exception: deleted rather than returned, nothing is
         written, so there is nobody the deletion needs. */
      expect(canSendBack(QUEUE.comments, { kind: '', memberNumber: '' })).toBe(true)
      /* And a racing profile item of no sort at all cannot go back either. The
         empty sort belongs to the queues that hold one kind of thing and this
         one never carries it (data/types.ts), so an item that does is a record
         nobody understands: there is no heading it could arrive under, and the
         first shape of `returned` called it a picture. */
      expect(canSendBack(QUEUE.profiles, { kind: '', memberNumber: '000011' })).toBe(false)
    })

    it('offers no way to send it, and says why in the place the button stood', async () => {
      const orphan: PendingItem = {
        id: 'ver-sli-bez-clana',
        queue: 'profiles',
        kind: 'photo',
        date: '2026-07-27',
        memberNumber: '',
        who: '',
        subject: 'Nepoznat pošiljalac',
        subjectId: '',
        body: 'profilna.jpg',
        picture: '',
        crop: { x: 0.5, y: 0.5, size: 1 },
        photoId: null,
        currentDate: '',
        proposedDate: '',
        rating: NO_RATING,
        email: '',
        city: '',
        country: '',
      }

      globalThis.fetch = ((input: RequestInfo | URL) =>
        String(input).endsWith('/api/verification')
          ? Promise.resolve(
              new Response(JSON.stringify([orphan]), {
                status: 200,
                headers: { 'content-type': 'application/json' },
              }),
            )
          : original(input))

      renderAt(`/sr/${THE_WINDOW}`, 'moderator')
      await screen.findByRole('dialog', { name: 'Moderacija profila' })

      expect(screen.queryByRole('button', { name: 'Odbij' })).not.toBeInTheDocument()
      expect(
        screen.getByText(/nema člana kome bi stigao odgovor/),
      ).toBeVisible()
      // Approving is still a decision the moderator can take; nothing is sent.
      expect(screen.getByRole('button', { name: 'Odobri' })).toBeVisible()
    })
  })

  /* „LEAVES THE TELLING OF THE MEMBER WHOSE TEAM WAS ACCEPTED TO THE ROUTE” was measured here through the queue of teams, as the member at the
     keyboard. Since phase 3 of the screen „Timovi” the approval is made in its window by the superadmin, who has no inbox, and the
     same case stands in `member/proposeTeam.test.tsx` („leaves the notice to the member who asked for it to the route, and writes
     none of its own”), where the member proposes, the administration approves and the member's inbox is read. */

  it('says every obligatory field is obligatory, on every queue', async () => {
    /* Owner, 12.08.2026: „Ova pravila... treba da funkcioniše na svim formama za
       unos i verifikaciju." Eight fields on these screens are written by hand
       rather than drawn from a definition, and the rule reached one of them: the
       reason a result is sent back. The other seven, this box and the three a
       proposed team is corrected in, said nothing at all and the button below
       them simply stayed dead.

       Both halves at each, since one without the other is what was found: the
       star for the eye and `aria-required` for a reader. The line that said what
       a star means went on 16.10.2026 (owner: „ovo za obavezna polja sa
       zvezdicom pobriši svuda sa sajta"), and nothing on this screen brings it
       back. */
    const user = await openTheFirstCardOfTeams()

    expect(screen.queryByText('Polja sa zvezdicom su obavezna.')).not.toBeInTheDocument()

    /* The fields of a proposal are drawn on „Ispravi" (owner, 28.11.2026, O4: „predlog tima je zatvoren red"). */
    await user.click(first(screen.getAllByRole('button', { name: 'Ispravi' })))

    for (const name of ['Naziv tima', 'Mesto', /^Država/]) {
      const field = screen.getAllByLabelText(name)[0]

      expect(field, `${name} is not on the screen`).toBeDefined()
      expect(field).toHaveAttribute('aria-required', 'true')
    }

    await user.click(first(screen.getAllByRole('button', { name: 'Odbij' })))

    const reason = screen.getByLabelText('Razlog odbijanja')

    expect(reason).toHaveAttribute('aria-required', 'true')
    expect(
      must(reason.closest('.rankings__field'), 'the field the reason stands in').querySelector(
        '.field__required',
      ),
    ).not.toBeNull()
    expect(screen.queryByText('Polja sa zvezdicom su obavezna.')).not.toBeInTheDocument()
  })

  it('draws no star on a queue where nothing is obligatory', async () => {
    /* The comments queue is the one where nothing is obligatory: the only field
       on it is the note that goes with a deletion, and that note may be left
       blank, so it carries no star and no `aria-required`. In the window of an event on the screen „Događaji” since its
       phase 4. */
    const user = setupUser()

    renderAt(THE_COMMENTS_WAITING, 'superadmin')

    const window = within(await openTheWaitingComments(user))

    expect(document.querySelectorAll('.field__required')).toHaveLength(0)

    await user.click(first(window.getAllByRole('button', { name: /^Obriši:/ })))

    expect(screen.getByLabelText(/Napomena/)).toBeVisible()
    expect(screen.getByLabelText(/Napomena/)).not.toHaveAttribute('aria-required')
    expect(document.querySelectorAll('.field__required')).toHaveLength(0)
  })

  it('says so when the last item has been decided', async () => {
    /* Asked of the racing profile rather than of the new teams, which is where
       this stood until the queue of proposed leagues left on 24.08.2026: a team
       whose name is already taken is left standing by an approval rather than
       settled (`refusal` in PendingQueue), so a queue of two would not empty in
       two presses and the emptiness this test is about would never be reached. */
    const user = await open('profiles', 'Trkački profil')

    /* ONE PRESS AT A TIME, EACH WAITED OUT, and that is a measurement of 26.09.2026
       rather than caution. A decision now goes to the server before anything local
       happens (`admin/PendingQueue.tsx`), so the card it settles leaves the queue a
       turn AFTER the press. Four presses in a row therefore handed `first(...)` the
       same card twice, the queue never emptied, and it did so INTERMITTENTLY - two
       full runs of the suite passed before one failed in 221ms - which is worse than
       never, because it reads as somebody else's flake.
     *
       The count is read off the screen rather than written as four, so a fifth
       waiting profile in the generated file makes this press five times instead of
       leaving a card behind and failing on a number nobody would look at. */
    for (let left = screen.getAllByRole('button', { name: 'Odobri' }).length; left > 0; left -= 1) {
      await user.click(first(screen.getAllByRole('button', { name: 'Odobri' })))
      await waitFor(() =>
        expect(screen.queryAllByRole('button', { name: 'Odobri' })).toHaveLength(left - 1),
      )
    }

    expect(await screen.findByText('Nema nijedne stavke na čekanju.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Odobri' })).not.toBeInTheDocument()
  })

  it('shows a biography of three and a half thousand characters whole', async () => {
    await open('profiles', 'Trkački profil')

    const cards = within(waitingList()).getAllByRole('listitem')
    const longest = first(
      cards.map((card) => card.textContent).sort((a, b) => b.length - a.length),
    )

    // People really do write this much about themselves, and the card wraps it
    // rather than pushing the page sideways.
    expect(longest.length).toBeGreaterThan(3000)
    expect(screen.getAllByText(/^Tekst biografije · /)).toHaveLength(2)
  })

  it('shows a comment of one word, and the name it is clearly a copy of', async () => {
    /* In the window of its event on the screen „Događaji” since its phase 4: the sample's comment of one word is on
       „Srebrno jezero polumaraton”. */
    const user = setupUser()

    renderAt(THE_COMMENTS_WAITING, 'superadmin')
    await user.click(await screen.findByRole('button', { name: /^Komentari na čekanju: Srebrno jezero polumaraton, / }))
    expect(within(await screen.findByRole('dialog', { name: /^Komentari na čekanju: / })).getByText('Odlično')).toBeVisible()

    cleanup()
    renderAt('/sr/administracija/timovi', 'superadmin')
    // The same name as an approved team but for the capitals, which is exactly
    // the case a person has to see to catch (PDL P13).
    expect(await theHeadingOfTheCard(setupUser(), 'dunavski trkači')).toBeVisible()
  })

  /*
   * „KEEPS TWO INDEPENDENT REPORTS OF THE SAME DATE APART" stood here, opening
   * the schedule tab on a race with two separate visitor reports of a changed
   * date and checking that approving one left the other's own heading and its
   * own pair of dates in place. PDL P10a, 22.09.2026 removed the tab along with
   * the only thing the case measured: a proposed date sitting beside the
   * calendar's own, and two rows about one race being decided independently.
   * No remaining queue carries two competing reports of the same fact, so no
   * substitute reaches what this test was for.
   */

  it('closes the reason without deciding anything', async () => {
    const user = await open('profiles', 'Trkački profil')

    await user.click(first(screen.getAllByRole('button', { name: 'Odbij' })))
    await user.click(screen.getByRole('button', { name: 'Odustani' }))

    expect(screen.queryByLabelText('Razlog odbijanja')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Čeka proveru 4' })).toBeVisible()
  })

  it('keeps the focus on the card in both directions', async () => {
    const user = await open('profiles', 'Trkački profil')
    /* Every card carries the button since 15.08.2026, the biographies among
       them (PDL P22), so this reads whichever ones have it rather than naming
       a sort. The second of them and not the first, because the fault being
       held is the focus landing on the top card instead of the one the
       moderator was working on. */
    const cards = within(waitingList())
      .getAllByRole('listitem')
      .filter((one) => within(one).queryByRole('button', { name: 'Odbij' }) !== null)
    const second = within(at(cards, 1))

    /* The box takes the place of the buttons of its own card, so both directions
       used to drop the focus onto the document and the next Tab started the page
       from the top, past everything (src/app/Dropdown.tsx has the same problem in
       the header). */
    await user.click(second.getByRole('button', { name: 'Odbij' }))
    expect(second.getByLabelText('Razlog odbijanja')).toHaveFocus()

    await user.click(second.getByRole('button', { name: 'Odustani' }))
    expect(second.getByRole('button', { name: 'Odbij' })).toHaveFocus()

    // And the card it came from is the one that has it, not the first on screen.
    expect(within(first(cards)).getByRole('button', { name: 'Odbij' })).not.toHaveFocus()
  })

  it('carries no dates on a queue that has none', async () => {
    await open('profiles', 'Trkački profil')

    expect(screen.queryByText('Prijavljen datum')).not.toBeInTheDocument()
    expect(screen.getByText('profilna-sa-maratona.jpg')).toBeVisible()
  })
})

describe('the section of entities', () => {
  /** The section standing beside the work, which is where the entities are now
   *  (owner, 30.07.2026). */
  const sectionNav = () => within(screen.getByRole('navigation', { name: 'Odeljak Podaci' }))

  const openSection = async () => {
    renderAt('/sr/administracija/lige', 'superadmin')
    await screen.findByRole('navigation', { name: 'Odeljak Podaci' })
  }

  it('offers every entity administration owns, screen or not', async () => {
    /* Seven of them and the screen „Takmičari”, which took the place of the members in phase 5d (owner, 21.12.2026), in the
       order the owner gave them (06.08.2026). The price list is
       among them now; it was outside both sections, because nothing is created
       or removed on it, which left it an address the panel had to link to. The
       races are not: a race is edited inside its event. Nor are the ducats,
       which are a catalogue in the rulebook and a collection on a profile. */
    const names = [
      'Takmičari',
      'Događaji',
      'Timovi',
      'Lige',
      /* Since 24.11.2026 (PDL, „Strana za upravljanje sponzorima u Administraciji → Podaci → Sponzori"). */
      'Sponzori',
      'Statične strane',
      'Moderatori',
      'Cenovnik',
    ]

    await openSection()
    /* Written out and not counted off the list under test: an entity that fell
       out of it would have satisfied a count taken from itself. */
    expect(names).toHaveLength(8)
    expect(ENTITY_FORMS.map((one) => one.id)).toEqual([
      'members',
      'events',
      'teams',
      'leagues',
      'sponsors',
      'pages',
      'moderators',
      'pricing',
    ])

    const nav = sectionNav()

    for (const name of names) {
      /* The first three are drawn with the number of what waits beside them when anything does. */
      expect(
        nav.getByRole('link', {
          name: ['Takmičari', 'Timovi', 'Događaji'].includes(name) ? new RegExp(`^${name}(, \\d+ na čekanju)?$`) : name,
        }),
      ).toBeVisible()
    }

    expect(nav.getByRole('link', { name: /^Takmičari/ })).toHaveAttribute('href', '/sr/administracija/takmicari')
    expect(nav.queryByRole('link', { name: 'Članovi' })).toBeNull()
  })

  it('stays beside the entity being worked on', async () => {
    /* The point of moving them out of the screen and into a navigation: opening
       a second entity was a trip back through the list of entities every time. */
    renderAt('/sr/administracija/lige', 'superadmin')

    await screen.findByRole('heading', { level: 1, name: 'Lige' })

    expect(sectionNav().getByRole('link', { name: /^Događaji(, \d+ na čekanju)?$/ })).toBeVisible()
  })

  it('names the entity for the tab and the screen reader, and nowhere on the screen', async () => {
    renderAt('/sr/administracija/timovi', 'superadmin')

    const name = await screen.findByRole('heading', { level: 1, name: 'Timovi' })

    expect(name).toHaveClass('visually-hidden')
  })

  it('offers a moderator only the entities he was given', async () => {
    /* Owner, 30.07.2026: a moderator is not to be aware that there are actions
       nobody gave him. He used to be shown all nine and refused at the door on
       eight of them, which is a list of rooms he is being kept out of. */
    renderAt(
      '/sr/administracija/lige',
      'moderator',
      null,
      moderatorWith(['entity:events', 'entity:leagues']),
    )

    await screen.findByRole('navigation', { name: 'Odeljak Podaci' })
    const nav = sectionNav()

    expect(nav.getByRole('link', { name: 'Lige' })).toBeVisible()
    /* The screens „Timovi” and „Događaji” are the superadmin's alone while the screens are built (the plan of 20.12.2026), so
       a moderator is not offered them whatever box is ticked for the old ones. */
    expect(nav.queryByRole('link', { name: /^Timovi/ })).not.toBeInTheDocument()
    expect(nav.queryByRole('link', { name: /^Događaji/ })).not.toBeInTheDocument()
    expect(nav.queryByRole('link', { name: /^Takmičari/ })).not.toBeInTheDocument()
    expect(nav.queryByRole('link', { name: 'Cenovnik' })).not.toBeInTheDocument()
  })

  it('leaves moderators off it for a moderator, who may not assign rights', async () => {
    /* The one entity the two roles do not share, and the one a moderator cannot
       be given: assigning rights is what the superadmin does not hand over
       (PDL P21). */
    renderAt('/sr/administracija/lige', 'moderator')
    await screen.findByRole('navigation', { name: 'Odeljak Podaci' })

    const nav = sectionNav()

    expect(nav.getByRole('link', { name: 'Lige' })).toBeVisible()
    expect(nav.queryByRole('link', { name: 'Moderatori' })).not.toBeInTheDocument()
  })

  it('opens an entity from the section', async () => {
    const user = setupUser()
    await openSection()

    await user.click(sectionNav().getByRole('link', { name: 'Statične strane' }))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Statične strane' }),
    ).toBeVisible()
  })

  it('carries no count, because nothing about an entity is waiting', async () => {
    /* How many leagues there are is not work to be done, and a number beside
       every entity would mean loading all nine files to draw a navigation. */
    await openSection()

    expect(sectionNav().getByRole('link', { name: 'Lige' }).textContent).toBe('Lige')
  })

  /* „REMOVES A RECORD, ONCE IT HAS BEEN ASKED TWICE” walked the cross of the row of the old screen of teams; the question and its two answers are
     measured on every screen that still has such a row, in `admin/deletionSheet.test.tsx`, and on the screen „Timovi” in
     `admin/teamTableScreen.test.tsx`. */

  it('puts the question away again on second thoughts', async () => {
    const user = setupUser()
    renderAt('/sr/administracija/sponzori', 'superadmin')

    const table = () => within(screen.getByRole('table', { name: 'Sponzori' }))
    const before = (await screen.findAllByRole('button', { name: /^Obriši:/ })).length

    await user.click(first(table().getAllByRole('button', { name: /^Obriši:/ })))
    await sayNo(user, 'Obriši sponzora?')

    expect(table().queryAllByRole('button', { name: /^Obriši:/ })).toHaveLength(before)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
