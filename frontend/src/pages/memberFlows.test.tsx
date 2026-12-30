import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SLOW } from '../test/slow'
import type { ReactNode } from 'react'
import type { SentRun } from '../data/types'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { MEMBERS } from './admin/entityForms'
import { ClockProvider } from '../clock/ClockProvider'
import {
  ipsPayload,
  paymentPurpose,
  paymentReference,
  RECIPIENT_ACCOUNT,
  RECIPIENT_NAME,
} from '../data/paymentQr'
/* The bundled list, read only to NAME the figures this screen must no longer show: the
   served answer is moved away from them, and the assertions say so in both directions. */
import { JUNIOR, PRICES, PROCESSING_FEE_EUR, REFERRAL, seasonBeingPaidFor } from '../data/pricing'
import servedPrices from '../test/mock/pricing.json'
import { I18nProvider } from '../i18n/I18nProvider'
import { SessionProvider } from '../session/SessionProvider'
import { RoleProvider } from '../roles/RoleProvider'
import { useSession } from '../session/useSession'
import { first, must } from '../test/at'
import { readQr } from '../test/readQr'
import { AsksTheServerWhoIAm, expectFrontPage, renderAt } from '../test/render'
import { setupUser, type Pressing } from '../test/user'
import {
  anInvoice,
  answeringCategory,
  bookAsServed,
  categoryAsServed,
  invoiceAsServed,
  membersAsServed,
  refused,
  serverThat,
  THE_PAYER,
  type CategoryAnswered,
  type InvoiceAnswered,
} from '../test/serverAnswers'
import { theCookieNames } from '../test/setup'
import { myOwnRecordFromMe } from '../test/theAnswer'
import { withClipboard } from '../test/clipboard'
import { expectSeen } from '../test/visibility'
import { Membership } from './member/Membership'
import { Messages } from './member/Messages'
import sr from '../i18n/sr.json'
import { proofBox } from '../test/proof'

/* The flows a member walks. The one that matters most is the last: a result
 * goes in, the moderator finds it, decides, and the member sees the decision.
 * That sequence is the reason for building the front end before the database. */

/**
 * How long a case in this file is given, which is twice what a case drawing one screen gets.
 *
 * **It also keeps the failure readable, and that part is measured rather than reasoned.**
 * `asyncUtilTimeout` stays at `SLOW` (`test/setup.ts`), below the case's own clock. Asking one
 * case here for a button that does not exist prints, on this clock,
 * `Unable to find role="button" and name "…"`; on `SLOW` the same miss prints
 * `Test timed out in 20000ms` and names nothing, because the query and the case die at the same
 * instant. That is the fault `publicScreens.test.tsx` answers with `SLOW / 4` from the other side.
 *
 * `SLOW` stays the one home of the number (ADL A31); this is derived from it rather than a
 * second threshold written out by hand. Named for what separates these cases from the one
 * screen case `SLOW` was written for, and not `WALKED`, which `member/oneQuestion.test.tsx`
 * already uses for a list of screens.
 */
const SEVERAL_SCREENS = SLOW * 2

/**
 * THE FOUR STATES `GET /api/me/category` CAN BE IN, NAMED ONCE.
 *
 * Every field is spelt in every one of them, because the box draws the whole of itself off
 * this answer since 27.09.2026 and a state with a field missing is one the route cannot
 * produce. Between the four, all four booleans take both values and the season and the code
 * differ, so no case below can pass by reading the wrong state.
 *
 * `CLOSED_TO_HIM` is the one that would not have existed before: his wish stands and his
 * right is gone, which is the state the owner's decision of 26.09.2026 creates on purpose
 * („clan bira ono sto ZELI, ali ga ... verifikacijom necega moze gurnuti u starosnu
 * kategoriju"), and the only one where `firstSeason` and `category` disagree.
 */
const OPEN_TO_HIM: CategoryAnswered = {
  season: 2028,
  firstSeason: false,
  firstSeasonAllowed: true,
  category: 'M40-54',
  open: true,
}

const HE_WANTS_THE_BEGINNERS: CategoryAnswered = {
  season: 2028,
  firstSeason: true,
  firstSeasonAllowed: true,
  category: 'M R',
  open: true,
}

const CLOSED_TO_HIM: CategoryAnswered = {
  season: 2028,
  firstSeason: true,
  firstSeasonAllowed: false,
  category: 'M40-54',
  open: true,
}

const PAST_THE_DEADLINE: CategoryAnswered = {
  season: 2029,
  firstSeason: false,
  firstSeasonAllowed: true,
  category: 'M55+',
  open: false,
}

/* THE MEMBERS WERE READ OFF THE GENERATED FILE HERE UNTIL 21.09.2026, for the two
   cases about the referral balance: they worked the credit out themselves, over
   `referredBy` and `active`. `/api/competitors` answers neither name, so the count
   is the server's and arrives as `referredCount`, and the two cases are handed the
   real answer by `membersAsServed` rather than reading the file behind the
   screen's back. */

/**
 * Membership on a given day.
 *
 * The day is put on the clock above the screen rather than handed to the screen,
 * which is exactly what the switch in the header does (src/clock). The screen
 * used to take it as a prop, so a test could put it on a day the rest of the
 * portal was not on, and nothing would say so.
 */
/** And the other thing it does: it deletes a member, the way the list of members
 *  deletes one. `MEMBERS.id` rather than the word, so the two cannot drift. */
function Deleting({ memberNumber }: { memberNumber: string }) {
  const { remove } = useSession()

  return (
    <button type="button" onClick={() => remove(MEMBERS.id, memberNumber)}>
      obriši člana
    </button>
  )
}

/**
 * THE PRICE LIST AS THE SERVER ANSWERS IT, WITH ONE ROW MOVED.
 *
 * <p><b>This replaced a fake `Administration` button on 26.09.2026, and the difference is
 * the whole increment.</b> That button called `editRecord` to put a figure into the SESSION,
 * which is where the price list lived: two screens in one session, and nothing between them
 * and a server. So „administration set it and the member reads it" was measurable and was
 * also a statement about a browser - a price the owner really changed through
 * `PUT /api/pricing/{key}` reached neither screen.
 *
 * <p><b>What is served here differs from `data/pricing.ts` on purpose</b>, which is the
 * only way a case on this screen can say which door a figure came through: the bundled
 * constant and the served file carry the same seven amounts, because
 * `ThePriceListHasOneHomeTest` requires the repository's two halves to agree. So a case that
 * serves the same figures cannot tell a screen reading the route from one reading the
 * bundle.
 */
function pricesWith(row: string, amounts: { eur: number; rsd: number | null }) {
  return serverThat((path) =>
    path === '/api/pricing'
      ? new Response(
          JSON.stringify(
            servedPrices.map((one) => (one.key === row ? { ...one, ...amounts } : one)),
          ),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      : null,
  )
}

/* 000032 by default and not 000001: a member freed of the fee owes nothing and is shown
   no renewal at all (the rulebook's article „Cena i rokovi", PDL P16), so every test about renewal
   needs somebody who actually pays. Of the thirty, three do, and this is the
   grown one of them living in Serbia. His membership is not active, which this
   screen has no branch for and which none of these tests is about. */
/** The generated members, read once for their country. */
const generatedMembers: { memberNumber: string; country: string }[] = JSON.parse(
  readFileSync(join(process.cwd(), 'src/test/mock/competitors.json'), 'utf-8'),
)

/**
 * WHAT `GET /api/me/membership` ANSWERS A MEMBER OF THE GENERATED FILE ON `today`: the season the
 * panel sells that day, in his money (dinars for Serbia, euro for anywhere else, by the country on
 * his row), at `anInvoice`'s figures, which are on no row of the price list. Since 25.10.2026 the
 * amount on the slip is the server's (`member/WhatHeSends.tsx`).
 */
function owedBy(memberNumber: string, today: string): InvoiceAnswered {
  const row = must(
    generatedMembers.find((one) => one.memberNumber === memberNumber),
    `member ${memberNumber} in the generated file`,
  )

  return anInvoice(seasonBeingPaidFor(today), row.country === 'RS' ? 'RSD' : 'EUR')
}

/** The route's answer stood in front of the disc for the case; the file's `afterEach` takes it off. */
function owing(invoice: InvoiceAnswered | null | Response): void {
  invoiceAsServed(invoice)
}

/**
 * The referral link as the page draws it, read once the box that copies it is there.
 *
 * Waited for through the copy button, which stands in every shape of the link, and then READ, so
 * a page that draws another shape fails on what it drew and not on a wait the case's clock ends
 * (`btl/CLAUDE.md`, section 25).
 */
async function theLinkDrawn(copy = 'Kopiraj link za preporuku'): Promise<string> {
  await screen.findByRole('button', { name: copy })

  return must(screen.getByText(/registracija/).textContent, 'the link beside its button')
}

function renderMembershipOn(
  today: string,
  memberNumber = '000032',
  probe: ReactNode = null,
  invoice: InvoiceAnswered | null | Response = owedBy(memberNumber, today),
) {
  owing(invoice)
  /* **AND THE COOKIE NAMES HIM, which this screen needs and `renderAt` does for every
     case that goes through the router.** How a member's own fee is held reaches him
     through `GET /api/me` and through nothing else: `/api/competitors` decides that
     field by asking whether the CALLER is the administration (`CompetitorApi`), so it
     is withheld from a member even on his own row. This helper mounts the screen
     directly rather than at an address, so it says who is asking itself. */
  theCookieNames({ role: 'competitor', memberNumber })

  return render(
    <ClockProvider simulatedDay={today}>
      <I18nProvider locale="sr">
        <MemoryRouter>
          {/* The portal is never drawn outside one, and the question below reads the
              role through it. */}
          <RoleProvider initialRole="competitor">
            <SessionProvider initialMemberNumber={memberNumber}>
              {/* The shell'''s own question, which this render is outside of. */}
              <AsksTheServerWhoIAm />
              {/* Something drawn beside the screen inside the same session, which is the
                  shape `renderAt` already uses for the same need: administration changes a
                  row of the price list and this screen is read after it. Here rather than
                  in a render of its own, since 25.09.2026, because the wiring the screen
                  needs is no longer one prop - it is a cookie, a role and the shell's own
                  question - and two cases that wrote it out by hand were reading a session
                  with no record in it at all. */}
              {probe}
              <Membership />
            </SessionProvider>
          </RoleProvider>
        </MemoryRouter>
      </I18nProvider>
    </ClockProvider>,
  )
}

/* SIGNING IN IS MEASURED IN `pages/member/signIn.test.tsx` SINCE 20.09.2026, AND THE
   FOUR CASES THAT STOOD HERE ARE GONE RATHER THAN MOVED.

   All four were about a screen that no longer exists: a `select` of the members of the
   league, a button told off until one was chosen, and a note saying „portal ti veruje
   na rec". The form now sends an address and a password to `POST /api/sign-in` and
   takes the role from `GET /api/me`, so there is no member to choose and no word to
   take. A case rewritten to the new screen would be the new file's case written twice.

   What did NOT go with them is the rule they were holding - the owner's of 12.08.2026,
   that every field on every form carries a star and `aria-required` (the line saying
   what the star means went on 16.10.2026). It is held over both new fields, in that file, and the smallest
   form on the portal is still where it is worth holding. */

describe('a member looking at their own profile', () => {
  it('opens on Rezultati, the same part that is marked from the list of competitors', async () => {
    /* Owner, 23.08.2026: „kad se ulogujem u profil i odem na svoju stranu takmičara,
       treba da stoji selektovana prva opcija Pregled kao što stoji kad u nečiji
       profil uđem sa strane takmičara."

       Arrived at by „Moj profil", the way he reaches his own page. The page was drawn at
       `/moj-profil` itself until 16.11.2026, while the parts are built from the record's own
       address, and the two never matched until a part answered both; „Moj profil" leads to
       that address now (owner, PDL P11, „Moj profil vodi na javnu adresu člana”). */
    renderAt('/sr/moj-profil', 'competitor', '000007')

    const parts = within(await screen.findByRole('navigation', { name: 'Delovi profila' }))

    const open = parts
      .getAllByRole('link')
      .filter((one) => one.getAttribute('aria-current') !== null)

    /* „Pregled" in the owner's words above is „Rezultati" since 06.11.2026 (PDL „Profil: forma
       „Podaci" po obliku forme za prijavu"). */
    expect(open.map((one) => one.textContent), 'no part of the profile is marked open').toEqual([
      'Rezultati',
    ])
  })
})

describe('what the results of a member are named by', () => {
  it('names the race, and says so in the heading above it', async () => {
    /* Owner, 23.08.2026: „u listi rezultata treba da se prikazuju nazivi trka na
       kojima je čovek učestvovao, a ne događaja." „Moji rezultati" is one of the
       three screens he named.

       Measured against the one race in the data that carries a name of its own,
       „Mrazijada, polumaraton" under the event „Mrazijada": every other race is
       named after its event, so a screen drawing the wrong one of the two looks
       right. A round measured what that costs — four mutations that put the event's
       name back walked through all 2139 tests, this screen among them. */
    renderAt('/sr/moji-rezultati', 'competitor', '000002')

    const counted = within(await screen.findByRole('table', { name: 'Uračunato' }))

    expect(
      counted.getAllByRole('columnheader').map((one) => one.textContent),
      'the heading says the column holds events',
    ).toContain('Trka')

    const named = counted
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell')[1]?.textContent ?? '')

    expect(named.some((one) => one.includes('Mrazijada, polumaraton')), named.join(' | ')).toBe(
      true,
    )
  })
})

describe('member screens without a session', () => {
  it.each([
    ['/sr/moj-profil'],
    ['/sr/moji-rezultati'],
    ['/sr/moja-clanarina'],
    ['/sr/poruke'],
    ['/sr/poruke/41'],
    ['/sr/podesavanja'],
    ['/sr/rezultat/novi'],
  ])('sends %s to the sign in notice', async (path) => {
    renderAt(path, 'competitor')

    expect(await screen.findByRole('heading', { name: 'Za ovo treba prijava' })).toBeVisible()
  })
})

describe('my profile', () => {
  /** The menu behind the picture in the header, opened. */
  async function openAccount(user: Pressing): Promise<HTMLElement> {
    await user.click(screen.getByRole('button', { name: 'Otvori nalog' }))

    return must(document.getElementById('account-menu'), 'the account menu')
  }

  it('is the profile everybody else sees, and nothing under it', async () => {
    /* A row of five buttons stood under it until 23.08.2026: my results, my
       membership, messages, settings, sign out. The owner had it taken out,
       because every one of them is behind the picture in the header: „sve je to
       vec vidljivo iz klika na profilnu sliku gore desno portala".

       Held as an absence of all five and not of the heading over them, which is
       the half that rots: a heading is one line to delete and five links are five
       places for one of them to come back. */
    renderAt('/sr/moj-profil', 'competitor', '000007')

    expect(await screen.findByRole('table', { name: 'Trke' })).toBeVisible()

    const main = within(screen.getByRole('main'))

    expect(main.queryByRole('heading', { name: 'Moje stvari' })).not.toBeInTheDocument()
    // Notifications and the theme left the profile for the settings screen.
    expect(main.queryByRole('heading', { name: 'Obaveštenja' })).not.toBeInTheDocument()

    for (const gone of ['Moji rezultati', 'Moja članarina', 'Poruke', 'Podešavanja']) {
      expect(
        main.queryByRole('link', { name: gone }),
        `${gone} is still drawn under the profile`,
      ).not.toBeInTheDocument()
    }

    expect(main.queryByRole('button', { name: 'Odjavi se' })).not.toBeInTheDocument()
  })

  it('offers four of the five behind the picture, and never the messages', async () => {
    /* What the row under the profile used to be, in the one place it is now. The
       messages are not among them (owner, 23.08.2026): the envelope beside the
       picture opens the inbox and „Sve poruke" stands at the foot of it, which is
       one press fewer.

       The whole list rather than the absence of one name, because a menu is an
       order as much as a set: „Poruke" taken out and „Podešavanja" quietly taken
       out with it would pass a check that only asked whether the messages are
       gone. */
    const user = setupUser()
    const { router } = renderAt('/sr/moj-profil', 'competitor', '000007')

    await screen.findByRole('table', { name: 'Trke' })
    /* THE SCREEN HAS TO HAVE STOPPED MOVING BEFORE THE MENU IS OPENED. `/moj-profil` leads to his number and that to its
       one canonical spelling, and every new address hands the focus to the page (`app/useNewScreen.ts`): a menu opened
       just before that loses the focus to the page, and a press on the picture is a menu that shuts itself
       (`app/Dropdown.tsx`, `onBlur`). Under load the table is drawn a turn before the last move, which is how this case
       found its panel still `hidden` (CI of `main`, 23.11.2026). */
    await waitFor(() => expect(router.state.location.pathname).toBe('/sr/takmicar/000007-strahinja-vukicevic'))
    /* The address is the go-between and the focus is the cause: it is the page that takes the focus after the last
       move (`app/useNewScreen.ts`, `main.current?.focus`), and a menu is opened only after that. */
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus())

    const menu = within(await openAccount(user))
    /* By where each leads, because the name of „Moji podaci" (second, owner 07.11.2026) is his profile's to
       say: „Dopuni podatke" while it lacks a picture or words (`profile/finishTheProfile.test.tsx`). */
    const links = menu.getAllByRole('link').map((one) => one.getAttribute('href'))

    expect(links).toEqual([
      '/sr/takmicar/000007-strahinja-vukicevic',
      '/sr/moji-podaci',
      '/sr/moji-rezultati',
      '/sr/moja-clanarina',
      '/sr/podesavanja',
    ])
    expect(menu.getByRole('button', { name: 'Odjavi se' })).toBeVisible()
  }, SEVERAL_SCREENS)

  it('signs out from behind the picture, which is the only place that can', async () => {
    const user = setupUser()
    /* From a screen of the member area, which is what a sign out changes: his profile is public and
       stays drawn after it (`/moj-profil` leads to it since 16.11.2026). */
    renderAt('/sr/moji-rezultati', 'competitor', '000007')

    await screen.findByRole('heading', { level: 1, name: 'Moji rezultati' })

    const menu = within(await openAccount(user))

    await user.click(menu.getByRole('button', { name: 'Odjavi se' }))

    expect(screen.getByRole('heading', { name: 'Za ovo treba prijava' })).toBeVisible()
  }, SEVERAL_SCREENS)
})

describe('membership', () => {
  /* The payment slip lives inside renewal now (owner, 29.07.2026), and renewal
     only opens between the first of October and the end of December, so these
     render on a date inside that window. */
  function renderFor(memberNumber: string) {
    renderMembershipOn('2026-11-01', memberNumber)
  }

  /* Every way of paying is one way of using the slip above it, so all four sit a
     level below it (PDL P28a puts the slip inside renewal). As third level
     headings they read as four more sections of the renewal, which they are
     not. */
  /**
   * WHAT „STANJE" SAYS IS THE BASIS OF THE SEASON BEING SOLD, WITH ITS YEAR, AND A SEASON HE
   * HOLDS IS NOT SOLD TO HIM AGAIN.
   *
   * <p>The owner, 18.10.2026 (PDL P8, „Koja sezona se prikazuje"): „do 14.10. je osnova 2027, od
   * 15.10 je osnova 2028." Until that day this case held the opposite reading of 06.09.2026, that
   * the line names the season the member is IN, and the decision overturns it in as many words.
   *
   * <p><b>Each state is what the server answers and the file is never asked</b>: the generated row
   * of 000032 holds no season at all, so a screen that read anything but the answer draws the slip
   * on every one of these days. The days are chosen so that the season on sale and the season
   * running are different years on the three inside the window, and one number before the league
   * has a season.
   */
  function meSays(member: Record<string, unknown>) {
    return serverThat((path) =>
      path === '/api/me'
        ? new Response(
            JSON.stringify({
              role: 'competitor',
              account: 1,
              member: { memberNumber: '000032', country: 'RS', firstSeason: 2016, ...member },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        : null,
    )
  }

  it.each([
    ['freed of 2028, in the window', '2027-11-25', 'feeExempt', 2028,
      /Oslobođen si plaćanja članarine za sezonu 2028, odlukom/, /Članarina za sezonu 2028 je izmirena/],
    ['paid for 2028, in the window', '2027-11-25', 'payment', 2028,
      /^Članarina za sezonu 2028 je plaćena\.$/, /^Članarina za sezonu 2028 je plaćena\.$/],
    ['let into 2028 on his balance', '2027-11-25', 'balance', 2028,
      /^Članarina za sezonu 2028 je plaćena iz balansa\.$/, /^Članarina za sezonu 2028 je plaćena\.$/],
    ['freed of 2027, on the last day it is sold', '2027-11-20', 'feeExempt', 2027,
      /Oslobođen si plaćanja članarine za sezonu 2027, odlukom/, /Članarina za sezonu 2027 je izmirena/],
    ['freed of 2027 before the league has a season', '2026-11-01', 'feeExempt', 2027,
      /Oslobođen si plaćanja članarine za sezonu 2027, odlukom/, /Članarina za sezonu 2027 je izmirena/],
  ])('names the basis of the season on sale for a member %s, and sells it to him no more',
    async (_who, today, basis, season, inTheState, inTheRenewal) => {
      const { stop } = meSays({ membershipBasis: basis, membershipSeason: season })

      try {
        renderMembershipOn(today, '000032')

        /* Half the case's clock, so a wait that never ends fails on its own assertion and not on
           the clock of the case (`btl/CLAUDE.md`, section 25). */
        if (String(inTheState) === String(inTheRenewal)) {
          /* A member who holds the season on a payment reads the sentence once (owner, 11.11.2026: the renewal panel does not repeat the state line)
             (owner: `membership.paidFor` and `membership.alreadyPaid` both say „Članarina za sezonu
             {season} je plaćena."): in the state, and none where the renewal would be. Held as one
             and not as "at least one", so a third copy or a lost one fails here. */
          const both = await screen.findAllByText(inTheState, {}, { timeout: SLOW / 2 })

          expect(both).toHaveLength(1)
          expect(both[0]).toBeVisible()
        } else {
          expect(await screen.findByText(inTheState, {}, { timeout: SLOW / 2 })).toBeVisible()
          expect(screen.getByText(inTheRenewal)).toBeVisible()
        }
        expect(screen.queryByRole('heading', { name: 'Uplatnica' })).not.toBeInTheDocument()
        expect(screen.queryByRole('img', { name: /QR/ })).not.toBeInTheDocument()
      } finally {
        stop()
      }
    }, SLOW)

  /* AND A BASIS OF ANOTHER SEASON NEVER STANDS IN FOR THE ONE BEING SOLD: inside the window the
     season on sale is 2028, so a record that names 2027 is a season he no longer buys, and he is
     sold 2028 like anybody who has not renewed. The other direction of the case above, and the one
     a screen that read the basis without its season gets wrong. */
  it('sells the season on sale to a member whose basis is of another season', async () => {
    const { stop } = meSays({ membershipBasis: 'feeExempt', membershipSeason: 2027 })

    try {
      renderMembershipOn('2027-11-25', '000032')

      expect(await screen.findByRole('heading', { name: 'Uplatnica' }, { timeout: SLOW / 2 })).toBeVisible()
      expect(screen.queryByText(/Oslobođen si plaćanja/)).not.toBeInTheDocument()
      expect(screen.queryByText(/je plaćena/)).not.toBeInTheDocument()
    } finally {
      stop()
    }
  }, SLOW)

  /* AND A MEMBER WHO HOLDS NO SEASON ON SALE IS SOLD IT, which is the state of everybody who has
     not renewed yet: the answer carries neither field. */
  it('sells the season on sale to a member who holds none', async () => {
    const { stop } = meSays({})

    try {
      renderMembershipOn('2027-11-25', '000032')

      expect(await screen.findByRole('heading', { name: 'Uplatnica' }, { timeout: SLOW / 2 })).toBeVisible()
      expect(screen.queryByText(/je plaćena|je već plaćena|Oslobođen si/)).not.toBeInTheDocument()
    } finally {
      stop()
    }
  }, SLOW)

  it('asks a member freed of the fee for nothing at all', async () => {
    /* The rulebook's article „Cena i rokovi" and PDL P16: a member freed of the fee never has a payment.
       Only the line about their status said so, while the whole of the renewal
       underneath went on being drawn: a price, „Uplati sada", the recipient, a
       reference number and a QR code for money they do not owe.

       **THE TWO SOURCES ARE PULLED APART, since 21.09.2026.** How a member's own fee is
       held reaches him through `GET /api/me` and through no other door
       (`session/context.ts`). Rendered as somebody the generated file ALSO calls freed,
       this case passed with the reading put back on the public list, because the same
       word arrived either way and the case said nothing - measured that day. So the
       member here is one the file calls a PAYER, and the answer is the thing that says
       otherwise.

       **And that the file calls him a payer is read off the file rather than claimed in
       this comment**, which is the precedent `data/theRealAnswer.test.tsx` sets two files
       away: written as a number with a sentence beside it, moving that member to
       `feeExempt` in the seed would let the swap of sources pass again, with nothing but
       prose saying why it should not. */
    /* SINCE 18.10.2026 a member the file holds no season on sale for, which is what „a payer"
       was in the file until the per-person basis went (PDL P8, „Osnov članstva ima jedan dom”). */
    const payerInTheFile: { memberNumber: string; country: string; firstSeason: number } = must(
      JSON.parse(
        readFileSync(join(process.cwd(), 'src/test/mock/competitors.json'), 'utf-8'),
      ).find(
        (one: { membershipBasis?: string; active: boolean }) =>
          one.membershipBasis === undefined && one.active,
      ),
      'a member the generated file holds no season on sale for',
    )
    const whoPaysInTheFile = payerInTheFile.memberNumber
    /* **AND THE ANSWER NAMES HIM, since 24.09.2026.** The record used to carry the basis
       alone, which no real answer ever does: `MeApi.MyOwnRecord` sends the number beside
       it for anybody who has one. That was harmless while the portal read past the number
       and took the session's from the prop; now it reads it, so an answer that leaves it
       out is the server saying „this account races for nobody" and the screen below is
       rightly „Ovaj deo je za takmicare". His number is the one the swap of sources turns
       on, so it is the file's own rather than a constant written here. */
    const { stop } = serverThat((path) =>
      path === '/api/me'
        ? new Response(
            JSON.stringify({
              role: 'competitor',
              account: 1,
              member: {
                memberNumber: String(whoPaysInTheFile),
                /* **AND THE REST OF THE RECORD, since 25.09.2026 (PDL P8a).** The screen
                   reads five facts off this answer now and not one, so a `member` carrying
                   the basis alone is no longer a fee-exempt member at all - it is an answer
                   that named somebody and did not say where he lives, which is a state of
                   its own and has a case of its own („says so when the answer names a member
                   and carries no record"). Left as it was, THIS case measured that state
                   instead of the one it is about, and said nothing about the fee.

                   The country is the file's own rather than a constant, because the fee
                   being nothing has to be read on a screen that is otherwise the payer's:
                   `RS` is what draws the slip, so every sentence this case denies is one
                   the screen would really have drawn. */
                country: payerInTheFile.country,
                firstSeason: payerInTheFile.firstSeason,
                membershipBasis: 'feeExempt',
                membershipSeason: 2027,
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        : null,
    )

    renderFor(String(whoPaysInTheFile))

    /* **The season is named, and it is the one this screen is about.** Read as November 2026,
       what is being renewed is 2027, and the sentence carried that year typed into it until
       06.09.2026: from 1 January 2028 a member freed of the fee would have read that they were
       freed of a season already run (review, same day; ADL 31.07.2026 says the running season
       comes from the clock and never from the constant). Read on two days a year apart, because
       on one day „the season" and „the year somebody typed" are the same string. */
    expect(
      await screen.findByText(/Oslobođen si plaćanja članarine za sezonu 2027, odlukom/),
    ).toBeVisible()
    expect(screen.getByText(/Članarina za sezonu 2027 je izmirena/)).toBeVisible()

    expect(screen.queryByRole('heading', { name: 'Uplatnica' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Uplati sada' })).not.toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /QR/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/^K:PR\|V:01/)).not.toBeInTheDocument()

    /* And not a word about a PRICE either. The slip was taken away and the price line and the
       junior rate were not, so the screen went on quoting them to somebody it had just told
       pays nothing. The processing fee is not a price he is quoted but a fact the screen states
       to everybody (PDL P8, owner 04.08.2026, „Taksa se prikazuje svima, samo je ne plaćaju
       svi.": „ekran članarine ima jednu rečenicu za sve, koja kaže i ko je plaća"); this case
       held the opposite for it until the review of PR 609, with no decision recorded behind it. */
    expect(screen.queryByText(/Danas članarina košta/)).not.toBeInTheDocument()
    expect(screen.getByText(/taksa za obradu plaćanja/)).toBeVisible()
    expect(screen.queryByText(/bar jedan dan 14 godina/)).not.toBeInTheDocument()

    /* The disc reader goes back in front, or every case after this one in the file reads
       an answer written for this one. */
    stop()
  })

  it('carries the figure the server sends a junior, and not the grown fee of the day', async () => {
    /* **This case held the opposite from 13.09.2026 to 25.10.2026, and it is turned round on
       purpose.** It said the code a junior scans carries the grown fee, because the record lost the
       year of birth (section 3 of the privacy policy) and an age band cannot tell a junior from an
       adult. The server knows the year of birth, and since 25.10.2026 the amount is the server's
       (`GET /api/me/membership`, PDL 26.09.2026 „QR se kuje na iznos minus balans", and PDL P23,
       31.07.2026, „Uzrast se meri kroz celu sezonu, ne na jedan dan").

       000031 is the member it applies to. The answer is 2.400 less 500 on his book, so the figure
       is on no row of the price list: neither the grown fee of the day (4.800) nor the junior row
       (2.400) is what a screen reading the route draws. */
    renderMembershipOn('2026-11-01', '000031', null, anInvoice(2027, 'RSD', { toTransfer: 1900, fromTheBalance: 500 }))

    const payload = readQr(await screen.findByRole('img', { name: /QR/ }))

    expect(payload).toContain('I:RSD1900,00')
    expect(payload).not.toContain('I:RSD4800,00')
    expect(payload).not.toContain(`I:RSD${JUNIOR.rsd},00`)
    expect(screen.getByText('1.900 RSD')).toBeVisible()

    /* The sentence stays the price list's fixed rate, said to everybody. */
    expect(
      screen.getByText(/bar jedan dan 14 godina ili manje plaća 20 EUR, a iz Srbije 2.400 RSD/),
    ).toBeVisible()
  })

  it('offers a member abroad PayPal data written out to copy, and never the Serbian slip', async () => {
    /* PDL P8, owner 31.07.2026: „QR kod postoji samo za uplate iz Srbije. Član
       van Srbije ga ne vidi uopšte, ni u kom obliku. Udruženje ima jedan račun,
       u dinarima, kod srpske banke, i uplata na njega iz inostranstva je
       najsporiji i najskuplji put koji postoji." That half is unchanged: no
       heading, no dinar account, no code, ever, for anybody the country on the
       profile does not put in Serbia.

       **What the review of PR 385 found missing here is filled in now, with real
       data (owner, 27.09.2026, PDL „Plaćanje iz inostranstva: PayPal").** Until
       then „Podatke za uplatu vidiš u nastavku" was drawn for this member with
       nothing under it - no recipient, no account, no amount, no reference - which
       was the exact fault the sentence's own gate (`due.length > 0`,
       `Membership.tsx`) exists to prevent. The gate has not moved; what changed is
       that PayPal now has data to put under it, so the sentence is drawn again and
       this case is what proves it is not a false promise a second time: every fact
       it points at is checked below.

       000010 on 1 November 2026 is in the "regular" selling period (6 October -
       30 November, 40 EUR) and the processing fee is a fixed 3 EUR
       (`public/mock/pricing.json`), so the amount PayPal is told about is 43 - the
       same arithmetic the owner's own example uses for 1 October (35 + 3 = 38). */
    renderFor('000010')

    expect(await screen.findByRole('heading', { name: 'Moja članarina' })).toBeVisible()
    expect(await screen.findByText(/Podaci za uplatu su u nastavku/)).toBeVisible()

    expect(screen.queryByRole('heading', { name: 'Uplatnica' })).not.toBeInTheDocument()
    expect(screen.queryByText('Poziv na broj')).not.toBeInTheDocument()
    expect(screen.queryByText(RECIPIENT_ACCOUNT)).not.toBeInTheDocument()
    expect(screen.queryByText(/Severna Makedonija/)).not.toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /QR/ })).not.toBeInTheDocument()

    expect(screen.getByRole('heading', { level: 4, name: 'PayPal' })).toBeVisible()
    expect(screen.getByText(RECIPIENT_NAME)).toBeVisible()
    expect(screen.getByText('info@balkanskatrkackaliga.net')).toBeVisible()
    /* WHAT THE SERVER SAYS HE SENDS, since 25.10.2026: the answer's 33,50 and its fee of 3
       (`anInvoice`), as letter C adds them. Never the price list's period plus its fee (40 + 3)
       and never its junior row plus the fee (20 + 3), which are the two figures a screen reading
       the price list would draw; asserting only „36,50" would pass on a screen showing all three. */
    expect(screen.getByText('36,50')).toBeVisible()
    expect(screen.queryByText('43,00')).not.toBeInTheDocument()
    expect(screen.queryByText('23,00')).not.toBeInTheDocument()
    /* The same reference the Serbian slip would use for this member and season -
       `paymentReference(2027, '000010')` - read off the one function rather than
       computed a second time by this test, so the two cannot silently disagree
       about what „isti oblik" (owner) means. */
    expect(screen.getByText(paymentReference(2027, '000010'))).toBeVisible()
    /* AND THE WHOLE STRING, written out: `YYYYNNNNNN`, the season and the six digit number with
       its noughts (owner, 20.10.2026), so the function and this screen cannot move together. */
    expect(screen.getByText('2027000010')).toBeVisible()
  })

  it('draws the PayPal amount the server sends whatever the selling period, fee included', async () => {
    /* THIS WAS THE PERIOD AXIS UNTIL 25.10.2026: on 20 October the screen read the early row of
       the price list (35 EUR) plus the fee, 38. Which row a day falls in is the server's question
       now (`MembershipPrice`), so what this holds is that the screen draws the answer's figure on
       a day the price list would have given another one: 31 sent plus a fee of 3 is 34, and the
       early row plus the fee (38) is never drawn. */
    renderMembershipOn('2026-10-20', '000010', null, anInvoice(2027, 'EUR', { toTransfer: 31, fromTheBalance: 4 }))

    expect(await screen.findByText('34,00')).toBeVisible()
    expect(screen.queryByText('38,00')).not.toBeInTheDocument()
  })

  it('draws the slip the server answers although the served price list has no period in force', async () => {
    /* UNTIL 25.10.2026 A GAP IN THE SERVED PRICE LIST TOOK THE SLIP AWAY, because the slip's
       amount was the row in force. It is the server's now (`GET /api/me/membership`), so a hole in
       what `/api/pricing` serves takes away the line that quotes today's price and nothing of what
       he sends: the gate on „Podatke za uplatu vidiš u nastavku" reads the answer's amount
       (`member/WhatHeSends.tsx`). Emptied by dropping every `period` row, so no day has one. */
    const { stop } = serverThat((path) =>
      path === '/api/pricing'
        ? new Response(
            JSON.stringify(servedPrices.filter((row) => row.kind !== 'period')),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        : null,
    )
    const category = categoryAsServed(OPEN_TO_HIM)

    try {
      renderFor('000032')

      expect(await screen.findByRole('heading', { name: 'Uplatnica' })).toBeVisible()
      expect(screen.getByText('3.700 RSD')).toBeVisible()
      expect(screen.getByText(/Podaci za uplatu su u nastavku/)).toBeVisible()
      expect(screen.queryByText(/Danas članarina košta/)).not.toBeInTheDocument()
      /* The category choice does not depend on a price and stays. */
      expect(
        await screen.findByRole('radio', { name: 'U svojoj starosnoj kategoriji' }),
      ).toBeVisible()
    } finally {
      category.stop()
      stop()
    }
  })

  it.each([
    ['no period in force', 'period'],
    ['no fee row', 'fee'],
  ])('draws the PayPal amount the server answers although the served price list has %s', async (_what, dropped) => {
    /* The same change for a member abroad: the PayPal amount was the row in force plus the fee
       row, so either gap took it away. Both figures are the answer's now (`toTransfer` and
       `processingFeeEur`), so neither gap reaches it. */
    const { stop } = serverThat((path) =>
      path === '/api/pricing'
        ? new Response(
            JSON.stringify(servedPrices.filter((row) => row.kind !== dropped)),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        : null,
    )

    try {
      renderFor('000010')

      expect(await screen.findByText('36,50')).toBeVisible()
      expect(screen.getByText(/Podaci za uplatu su u nastavku/)).toBeVisible()
      expect(screen.getByText(paymentReference(2027, '000010'))).toBeVisible()
    } finally {
      stop()
    }
  })


  it('writes the amount owed to a member in Serbia, in dinars', async () => {
    /* The row carrying the amount was spelled RSD by hand while every other
       figure on the screen follows the country on the profile. It is the one
       figure somebody types into their bank, so it goes through the same rule as
       the rest even though the slip it sits in is now shown to Serbia alone. */
    renderFor('000032')

    expect(await screen.findByRole('heading', { name: 'Moja članarina' })).toBeVisible()

    const amount = must(
      (await screen.findByText('Iznos')).nextElementSibling?.textContent,
      'the amount beside its label',
    )

    /* In the money the server answered, and the answer's own figure. */
    expect(amount).toBe('3.700 RSD')
  })

  it('shows the balance the book holds, and not what a referral is worth times the head count', { timeout: SLOW }, async () => {
    /* **THE BALANCE WAS COUNTED ON THIS SCREEN UNTIL 22.10.2026, AND THAT WAS NOT A BALANCE.**
       It multiplied the amount of a referral by `referredCount` (members he brought in whose
       fee stands, `GET /api/me`) and called the product his balance. Measured that day: an
       administrator activated a member the owner had brought in, the book held 600 RSD
       (`BalanceBook.of` said 600), and the line said „0 RSD". The product knows nothing of what
       was spent, moves with the price list, falls to nought when a member he brought lapses,
       and does not see one whose link was taken off, though the money stays in the book.

       The balance is `GET /api/me/balance`, so this case hands the screen two
       sources that DISAGREE, which is the only setup in which the old count and the book
       can be told apart: four members counted (4 x 600 = 2.400) and a book of 600. A screen
       that went back to the count draws 2.400 here, and a case in which both said the same
       number would have gone on passing.

       And the deletion the case used to walk is kept: it is a thing done to the list, and the
       book is the server's, so it does not move. */
    const user = setupUser()
    const { stop } = membersAsServed('000001')
    const book = bookAsServed({ amount: 600, currency: 'RSD' })

    try {
      const counted = 4

      /* **AND THE COOKIE NAMES HIM AND THE SHELL'S OWN QUESTION IS ASKED**, because the count
         the book is set against comes off `GET /api/me` (`test/setup.ts`, `broughtIn`) and
         nothing asks for that outside `Shell`. Without the count the two sources would not
         disagree and the case would measure nothing. */
      theCookieNames({ role: 'competitor', memberNumber: '000001' })

      render(
        <ClockProvider simulatedDay="2026-11-01">
          <I18nProvider locale="sr">
            <MemoryRouter>
              {/* The answer names a ROLE as well as a member, and the thing that asks for
                  it writes that role down, so it is drawn inside one. */}
              <RoleProvider initialRole="competitor">
                <SessionProvider initialMemberNumber="000001">
                  <AsksTheServerWhoIAm />
                  <Deleting memberNumber="000009" />
                  <Membership />
                </SessionProvider>
              </RoleProvider>
            </MemoryRouter>
          </I18nProvider>
        </ClockProvider>,
      )

      expect(await screen.findByText('600 RSD')).toBeVisible()
      expect(
        screen.queryByText(`${(counted * 600).toLocaleString('sr-Latn')} RSD`),
        'the head count times the reward is not a balance',
      ).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'obriši člana' }))

      expect(screen.getByText('600 RSD')).toBeVisible()
    } finally {
      book.stop()
      stop()
    }
  })

  it('offers a member in Serbia the payment slip alone, never PayPal or a card', async () => {
    /* Card left both directions on 26.09.2026 (PDL.md:1659, `data/paymentQr.ts`
       `methodsFor`): no provider was ever chosen, so Serbia's own list is now
       `['ips']` alone, the same as it always excluded PayPal for the reason
       still checked below. */
    renderFor('000032')

    expect(await screen.findByRole('heading', { name: 'Moja članarina' })).toBeVisible()

    const written = await screen.findByRole('heading', { level: 3, name: 'Uplatnica' })

    expect(written).toBeVisible()
    /* ONE HEADING AND NOT TWO SINCE 18.10.2026 (PDL P8, owner: „obriši naslov Uplatnica sa QR
       kodom, nepotreban je”): the code's title is gone, in its words and in its level. */
    expect(screen.queryByRole('heading', { name: 'Uplatnica sa QR kodom' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 4 })).not.toBeInTheDocument()
    /* And the sentence under the details went the same day (owner: „Ovo obriši, ne služi
       ničemu”). */
    expect(screen.queryByText(/Poziv na broj je ono po čemu se uplata prepoznaje/)).not.toBeInTheDocument()

    /* THE TWO HALVES SHARE ONE WRAPPER, which is what „sa desne strane u nivou detalja
       za uplatu" (owner, 26.09.2026) means and `styles/membershipPaySlip.test.ts` cannot
       measure: that file reads `.pay__slip`'s `grid-template-columns` straight off
       `Member.css` (jsdom applies no stylesheet, ADL A33), and never asks whether
       anything in the rendered page actually wears the class the rule is about.
       Found by role rather than by the class itself (`btl/CLAUDE.md`: role/label
       queries, not CSS selectors) and then walked up to it, so a markup change that
       stopped naming the wrapper `pay__slip` - and left the CSS rule untouched - fails
       here even though the CSS-only guard cannot see it. */
    const slip = must(
      written.closest<HTMLElement>('.pay__slip'),
      'the wrapper the written half and the QR code are meant to share',
    )

    const code = within(slip).getByRole('img', { name: /QR/ })
    const half = must(code.closest<HTMLElement>('.pay__qr'), 'the half that holds the code')

    /* AND THE CODE IS WHAT STANDS UNDER ITS TITLE, with no sentence between (PDL P8, 18.10.2026,
       „Blok „Uplatnica sa QR kodom”: bez rečenice ispod naslova"). The element right after the
       title is the one that holds the code, so a sentence put back under the title - in either
       of its two old forms - is the element that takes its place and fails here. */
    expect(half.textContent).toBe('')
    expect(within(slip).queryByText(/Skeniraj kod/)).not.toBeInTheDocument()

    /* AND ITS HALF DRAWS NO LINE OF ITS OWN: the line over the slip is the wrapper's, and the class
       that draws one on a half (`pay`) put back on it would be the line over the right column alone
       again, under the wrapper's line (owner, 18.10.2026, „linija ... celom sirinom strane"). The
       sheet is read in `styles/membershipPaySlip.test.ts`; what only a rendered page can say is
       which class this element wears. */
    expect(half).not.toHaveClass('pay')

    expect(screen.queryByRole('heading', { name: /[Kk]artic/ })).not.toBeInTheDocument()
    // Paying between residents of Serbia through PayPal is not allowed.
    expect(screen.queryByRole('heading', { name: 'PayPal' })).not.toBeInTheDocument()
  })

  /* No code at all abroad (owner, 31.07.2026): the association has one account,
     in dinars, at a Serbian bank, and paying into it from abroad is the slowest
     and dearest way there is. PayPal alone since 26.09.2026, card having left
     both lists. */
  it('draws the slip the member is told to pay, and not some other text', async () => {
    /* The two ends joined: `ipsPayload` (data/paymentQr.ts) has its own tests and
       the decoder has its own (test/readQr.ts), and neither says the square on
       THIS member's screen is a drawing of THIS member's slip. Built here from
       the same four facts the screen itself reads for him - the account, the
       recipient, the season's reference and the amount in force on the day this
       renders - and compared against what the code actually decodes to.

       The written duplicate this used to compare against ("Prikaži sadržaj
       koda") left the screen on 26.09.2026 (owner: „Obriši ekstraktibilnu
       liniju Prikaži sadržaj koda"), so the expected side is built rather than
       read off a second element on screen; the point of the case, that the
       code says THIS member's slip and not some other text, survives the
       deletion unchanged. */
    renderFor('000032')

    await screen.findByRole('heading', { name: 'Moja članarina' })

    const expected = ipsPayload({
      account: RECIPIENT_ACCOUNT,
      recipient: RECIPIENT_NAME,
      /* What the server says he sends (`anInvoice`), since 25.10.2026. */
      amountRsd: 3700,
      purpose: paymentPurpose(2027),
      payer: THE_PAYER,
      reference: paymentReference(2027, '000032'),
    })

    expect(readQr(await screen.findByRole('img', { name: /QR/ }))).toBe(expected)
    /* The disclosure this used to sit beside is gone, not merely closed (stavka 1,
       owner 26.09.2026: „Obriši ekstraktibilnu liniju Prikaži sadržaj koda"). */
    expect(screen.queryByText('Prikaži sadržaj koda')).not.toBeInTheDocument()
  })

  it('offers a member abroad PayPal alone, and no code at all', async () => {
    /* 000010 is the one member abroad who pays rather than being honoured, and
       the generator says why one had to exist: with every foreign member
       freed of the fee, this screen would have nobody to show and the rule about the
       processing fee could not be checked. */
    renderFor('000010')

    expect(await screen.findByRole('heading', { level: 4, name: 'PayPal' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: /[Kk]artic/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Uplatnica' })).not.toBeInTheDocument()
    expect(screen.queryByText(/QR/)).not.toBeInTheDocument()
  })

  it('says what a payment carries besides the fee, to everybody', async () => {
    /* The owner asked for the fee to be something anybody can look up, not
       something only whoever pays it is told (04.08.2026). What differs is who
       pays it, and the sentence says the euro half: the euro payment carries it
       and its exchange difference and the bank's fee are the payer's. It said the
       dinar half as well („Uplata u dinarima nema ni taksu ni kursnu razliku")
       until the owner's words of 10.11.2026, which are held here as absent. */
    for (const member of ['000010', '000031']) {
      renderFor(member)

      const costs = await screen.findByText(/taksa za obradu plaćanja/)

      expect(costs).toHaveTextContent(`${PROCESSING_FEE_EUR} EUR`)
      expect(costs).toHaveTextContent('Kursnu razliku i naknadu banke plaća uplatilac.')
      expect(costs).not.toHaveTextContent('Uplata u dinarima')
      expect(costs).not.toHaveTextContent('ostaju na tebi')
      cleanup()
    }
  })

  it('has a price in any November of any year, because the list repeats', async () => {
    /* It used to run out at the end of 2027, and this screen carried a line
       saying membership was not on sale yet for the day it did. The four
       periods repeat now (owner, 30.07.2026), so that day never comes. */
    renderMembershipOn('2031-11-25')

    expect(await screen.findByRole('heading', { name: 'Uplatnica' })).toBeVisible()
    expect(screen.getAllByText(/35 EUR, a iz Srbije 4\.200 RSD/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/Članarina se još ne prodaje/)).not.toBeInTheDocument()
  })

  it('keeps the slip out of sight while renewal is shut', async () => {
    renderMembershipOn('2026-07-30')

    expect(await screen.findByRole('heading', { name: 'Moja članarina' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Uplatnica' })).not.toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /QR/ })).not.toBeInTheDocument()
    /* And nothing about what a payment costs, because on that day nothing is on
       sale: the panel says so a line above. What a payment carries belongs
       beside a price, and there is no price yet. */
    expect(screen.queryByText(/taksa za obradu plaćanja/)).toBeNull()
  })

  it('says what a payment carries outside the renewal window too, while there is a price', async () => {
    /* For the nine months a season is running the price is quoted and the
       renewal window is shut. Written inside the renewal, the sentence was
       missing exactly then, and a member abroad read a number three euro short
       of what they would pay. */
    renderMembershipOn('2027-06-01', '000010')

    await screen.findByRole('heading', { name: 'Moja članarina' })

    expect(screen.queryByRole('heading', { name: 'Uplatnica' })).not.toBeInTheDocument()
    expect(screen.getByText(/taksa za obradu plaćanja/)).toBeVisible()
  })

  it('carries the referral link, and credits a member in Serbia in dinars', { timeout: SLOW }, async () => {
    /* Owner, 12.08.2026: „personalizovani link koji donosi 5 eur / 600 din...
       po novom članu koji se registrovao preko tog linka i članarina mu je
       postala aktivirana prvi naredni put."

       One amount and not two, and it is the one this member pays in: „five euro,
       that is six hundred dinars" is a conversion, and the league holds no rate
       (data/pricing.ts). The balance underneath is in the same currency; it said
       „0 EUR" to everybody under a sentence promising dinars. */
    /* **ON THE ANSWER AND NOT ON THE GENERATED FILE, SINCE 21.09.2026.** The code and the
       count are answered on the caller's OWN row and on no other (`/api/competitors`), and
       the file `test/setup.ts` stands in with carries neither. `membersAsServed` is the one
       place that knows the difference, and it works the count out over that same file the way
       the server's own SQL does rather than writing a figure down here. */
    const { stop } = membersAsServed('000001')
    const book = bookAsServed({ amount: 600, currency: 'RSD' })

    try {
      renderAt('/sr/moja-clanarina', 'competitor', '000001')

      /* The link carries a code and not the member number. That number is public
         and consecutive, so a link built out of it can be assembled for anybody,
         by anybody, including for oneself. */
      expect(await theLinkDrawn()).toMatch(/\/sr\/registracija\/7f07b38ff7ee7543$/)
      expect(screen.queryByText(/registracija\/000001/)).not.toBeInTheDocument()
      expect(screen.queryByText(/preporuka=/)).not.toBeInTheDocument()
      expect(screen.getByText(/dobijaš 600 RSD na balans/)).toBeVisible()
      /* And the balance is the BOOK's, 600, in dinars because the server keeps it in dinars.
         This member brought five and four of them are active, which counted at the price of a
         referral would be 2.400, the figure this line drew until 22.10.2026; the case that
         holds the two apart is the one above, and this one holds that the line is drawn at all
         beside the link. What the rule credits and when (4 of the 5, the fifth never went
         active, a member freed of the fee counts all the same, owner 13.08.2026) is the
         server's, measured where it lives, in `CompetitorApiTest` and the tests of the
         referral credit. */
      expect(await screen.findByText('600 RSD')).toBeVisible()
      /* And when it lands, which is the half that keeps anybody from being paid
         for an account that was opened and left. */
      expect(screen.getByText(/kad mu članarina bude aktivirana/)).toBeVisible()
      expect(screen.getByText('na balansu')).toBeVisible()
    } finally {
      book.stop()
      stop()
    }
  })

  it('lets a member copy their referral link, and says so out loud', async () => {
    /* Owner, 26.09.2026: „stavi onu grafikicu za kopiranje, tako da ako kliknem
       na to iskopiram link kod sebe u profil." The name is on the button
       (`aria-label`), never only on the icon (WCAG 2.2 AA), so it is found by
       role and name here exactly as a screen reader would find it. */
    const user = setupUser()
    const writeText = vi.fn().mockResolvedValue(undefined)

    await withClipboard({ writeText }, async () => {
      renderAt('/sr/moja-clanarina', 'competitor', '000001')

      const link = await theLinkDrawn()

      expect(link).toMatch(/\/sr\/registracija\/7f07b38ff7ee7543$/)
      await user.click(screen.getByRole('button', { name: 'Kopiraj link za preporuku' }))

      expect(writeText).toHaveBeenCalledWith(link)
      /* Said through a live region that is on the page from the first render
         (present, empty, above), not one mounted only once there is something to
         announce - the confirmation is the region's text changing, not its
         arrival. And SEEN, not only heard (`expectSeen` above, PR 385). */
      expectSeen(await screen.findByText('Link je kopiran.'))
    })
  })

  it('says copying failed when the clipboard refuses', async () => {
    /* A user or a browser policy denying the permission is a rejected promise,
       the same shape `navigator.clipboard` being altogether absent takes below -
       and axis 5 asks that both reach the member as a sentence, not silence. */
    const user = setupUser()

    await withClipboard(
      { writeText: vi.fn().mockRejectedValue(new Error('permission denied')) },
      async () => {
        renderAt('/sr/moja-clanarina', 'competitor', '000001')

        expect(await theLinkDrawn()).toMatch(/\/sr\/registracija\/7f07b38ff7ee7543$/)
        await user.click(screen.getByRole('button', { name: 'Kopiraj link za preporuku' }))

        expectSeen(await screen.findByText('Kopiranje nije uspelo. Kopiraj link ručno.'))
        expect(screen.queryByText('Link je kopiran.')).not.toBeInTheDocument()
      },
    )
  })

  it('says copying failed when there is no clipboard to copy through', async () => {
    /* Older browsers and a page not served over https both leave
       `navigator.clipboard` `undefined` rather than refusing anything - the other
       half of axis 5, and the ordinary state of this API in jsdom itself. */
    const user = setupUser()

    await withClipboard(undefined, async () => {
      renderAt('/sr/moja-clanarina', 'competitor', '000001')

      expect(await theLinkDrawn()).toMatch(/\/sr\/registracija\/7f07b38ff7ee7543$/)
      await user.click(screen.getByRole('button', { name: 'Kopiraj link za preporuku' }))

      expectSeen(await screen.findByText('Kopiranje nije uspelo. Kopiraj link ručno.'))
    })
  })

  it('lets a member abroad copy the PayPal address, amount and note, each into its own confirmation', async () => {
    /* Axis 4 („Kopiranje: uspeh naspram odbijanja, kao i kod linka preporuke", owner
       27.09.2026) for the three PayPal fields, in one render: each button copies its
       OWN value and says so under itself, which is what proves Membership.tsx wired
       the three `CopyField`s correctly and not, say, the amount button to the note's
       value. Whether `CopyField` itself copies and announces correctly is a question
       its own file already answers (`components/CopyField.test.tsx`); this is the
       integration the unit test cannot see. */
    const user = setupUser()
    const writeText = vi.fn().mockResolvedValue(undefined)

    await withClipboard({ writeText }, async () => {
      renderFor('000010')

      await screen.findByRole('heading', { level: 4, name: 'PayPal' })

      await user.click(screen.getByRole('button', { name: 'Kopiraj adresu za uplatu' }))
      expect(writeText).toHaveBeenLastCalledWith('info@balkanskatrkackaliga.net')
      expectSeen(await screen.findByText('Adresa je kopirana.'))

      await user.click(screen.getByRole('button', { name: 'Kopiraj iznos za uplatu' }))
      expect(writeText).toHaveBeenLastCalledWith('36,50')
      expectSeen(await screen.findByText('Iznos je kopiran.'))

      await user.click(screen.getByRole('button', { name: 'Kopiraj napomenu za uplatu' }))
      expect(writeText).toHaveBeenLastCalledWith(paymentReference(2027, '000010'))
      /* The note is the reference of the slip, ten digits (owner, 20.10.2026: „isti oblik kao
         poziv na broj" of 27.09.2026 follows it), written out here too. */
      expect(writeText).toHaveBeenLastCalledWith('2027000010')
      expectSeen(await screen.findByText('Napomena je kopirana.'))
    })
  })

  it('says copying failed for whichever PayPal field the clipboard refuses', async () => {
    const user = setupUser()

    await withClipboard(
      { writeText: vi.fn().mockRejectedValue(new Error('permission denied')) },
      async () => {
        renderFor('000010')

        await screen.findByRole('heading', { level: 4, name: 'PayPal' })

        await user.click(screen.getByRole('button', { name: 'Kopiraj adresu za uplatu' }))
        expectSeen(await screen.findByText('Kopiranje nije uspelo. Kopiraj adresu ručno.'))

        await user.click(screen.getByRole('button', { name: 'Kopiraj iznos za uplatu' }))
        expectSeen(await screen.findByText('Kopiranje nije uspelo. Kopiraj iznos ručno.'))

        await user.click(screen.getByRole('button', { name: 'Kopiraj napomenu za uplatu' }))
        expectSeen(await screen.findByText('Kopiranje nije uspelo. Kopiraj napomenu ručno.'))
      },
    )
  })

  it('promises what the server answers, not what the bundle shipped', async () => {
    /* The amount is a row of the price list and an administrator changes it there
       (AdminPricing). Read off the constant, this screen went on promising the old figure
       while the table showed the new one, and the words above that table said it did not.

       **Held in BOTH directions, which is what makes it a measurement.** „Promises 840 RSD"
       alone would pass on a screen drawing both figures, and „does not promise 600" alone
       would pass on a screen that promises nothing at all. */
    const { stop } = pricesWith('referral', { eur: 7, rsd: 840 })

    try {
      expect(REFERRAL.rsd, 'the bundled figure has to differ, or this measures nothing').not.toBe(
        840,
      )

      renderAt('/sr/moja-clanarina', 'competitor', '000001', undefined, '2027-06-01')

      expect(await screen.findByText(/dobijaš 840 RSD na balans/)).toBeVisible()
      expect(screen.queryByText(/dobijaš 600 RSD na balans/)).not.toBeInTheDocument()
    } finally {
      stop()
    }
  })

  it('promises the amount as it stands, and does not round it to a whole', async () => {
    /* `price_row.rsd` is `numeric(10,2)` and a row can hold a fraction. An administrator cannot TYPE
       one any more - an amount is a whole number (PDL, ODLUKA 02.10.2026, „Iznosi se unose kao
       celi brojevi", for what is typed confirmed on 10.10.2026) and the route refuses a fraction
       with `theAmountIsNotWhole` - but a row written before that day, or a balance, can, and the
       screen has to say what the row holds. Written through the portal's own way of writing
       numbers, which rounds to whole unless told otherwise, the price list said 5,5 and this
       screen promised „6 EUR". A promise the terms of use point at is not a place to round. */
    const { stop } = pricesWith('referral', { eur: 5.5, rsd: 612.5 })

    try {
      renderAt('/sr/moja-clanarina', 'competitor', '000007', undefined, '2027-06-01')

      expect(await screen.findByText(/dobijaš 5,50 EUR na balans/)).toBeVisible()
      expect(screen.queryByText(/dobijaš 6 EUR na balans/)).not.toBeInTheDocument()
    } finally {
      stop()
    }
  })

  /**
   * THE AMOUNT INSIDE THE QR CODE IS THE ONE THE SERVER SENT, and this is the case the whole
   * increment exists for.
   *
   * <p><b>`PricingWriteApi` named this as the boundary that decides whether its own route
   * may be released.</b> The amount had four homes, the route could reach one of them, and
   * this screen read another: „an administrator who raises a price here raises what the next
   * member is CHARGED while the page he reads and the code he scans still say the old
   * number." A member therefore scanned a request for one sum and was booked as owing
   * another.
   *
   * <p><b>Read out of the code itself rather than off the screen beside it.</b> The written
   * amount and the code are two different renderings of one figure, and it was the CODE that
   * was right and the writing that was missing once already - „the only figure they could
   * read on this screen was the grown one, and the right one was inside the code, where only
   * a camera reaches". So both are asserted, and the code is decoded.
   *
   * <p><b>44 EUR and 5.280 RSD are in no row of the bundle</b>, and are not one worked out
   * from the other at any rate the league has ever used either: PDL P12d, owner 25.09.2026,
   * refusing the recommendation that the route convert one into the other.
   */
  it('puts what the server says he sends into the QR code, and neither the price served nor the one shipped', async () => {
    /* UNTIL 25.10.2026 THIS HELD THE SERVED PRICE LIST AGAINST THE BUNDLE: an administrator who
       changed a row changed what the code asked for. The code is the answer of
       `GET /api/me/membership` now, so a served row moved away from the bundle (44 EUR, 5.280 RSD)
       and the bundle itself are both figures the code must NOT carry, and the answer (3.700) is
       the one it must. Held in all three directions, so a screen drawing two of them fails. */
    const { stop } = pricesWith('early', { eur: 44, rsd: 5280 })

    try {
      const early = must(
        PRICES.find((one) => one.key === 'early'),
        'the early band of the bundled list',
      )

      expect(early.rsd, 'the bundled figure has to differ, or this measures nothing').not.toBe(5280)

      owing(anInvoice(2028, 'RSD'))
      renderAt('/sr/moja-clanarina', 'competitor', '000032', undefined, '2027-11-25')

      const payload = readQr(await screen.findByRole('img', { name: /QR/ }))

      expect(payload).toContain('I:RSD3700,00')
      expect(payload, 'the served row must not be what a member scans').not.toContain('I:RSD5280,00')
      expect(payload, 'the bundled figure must not be what a member scans').not.toContain(
        `I:RSD${early.rsd},00`,
      )

      /* And the writing beside it says the same thing, because a member typing the payment
         into a bank by hand never sees the code at all. */
      expect(screen.getByText('3.700 RSD')).toBeVisible()
      /* The price line above is still the served list's, which is what it quotes. */
      expect(screen.getByText(/Danas članarina košta 44 EUR, a iz Srbije 5\.280 RSD/)).toBeVisible()
    } finally {
      stop()
    }
  })

  it('credits a member from abroad in euro, on both lines', { timeout: SLOW }, async () => {
    /* 000007 is in Banja Luka, and pays in euro like everyone outside Serbia
       (data/paymentQr.ts). The same country decides both, so the promise and the
       way of paying can never fall out of step. */
    const book = bookAsServed({ amount: 5, currency: 'EUR' })

    try {
      renderAt('/sr/moja-clanarina', 'competitor', '000007')

      expect(await screen.findByText(/dobijaš 5 EUR na balans/)).toBeVisible()
      /* The balance is the book's, and 000007 has brought nobody in: the reward is in the
         book all the same (the incident of 22.10.2026 was exactly a book of 600 beside a head
         count of nought). */
      expect(await screen.findByText('5 EUR')).toBeVisible()
    } finally {
      book.stop()
    }
  })

  it('tells a paying member since when they have been one', async () => {
    renderAt('/sr/moja-clanarina', 'competitor', '000031')

    expect(await screen.findByText(/Član od .* sezone/)).toBeVisible()
  })

  /* **THE MEMBER WHOSE FEE HAS LAPSED, ON THE PAGE HE OPENS IN ORDER TO PAY IT.** This is
     what PDL P8a is about and what the screen could not do until 25.09.2026.

     **The public list is answered as the real server answers it** and that is the whole
     point of the setup: `CompetitorApi` ends `AMemberIsActive`, so he has no row on it,
     and `membersAsServed` is the one place that knows the generated file and the server's
     answer differ. Read off that list he was `undefined`, and the page he opens to renew
     told him his profile did not exist.

     **So every value on this screen is one the public list could not have supplied**, and
     that is the swap of sources written into the setup instead of asserted afterwards:
     there is no row of his anywhere in the answer to that address. `GET /api/me` answers
     one row and that row is his, standing fee or not. */
  it('draws the whole renewal for the member the public list does not carry', async () => {
    const { lapsed, stop } = membersAsServed('000032')

    try {
      /* The setup is what it claims to be, read off the same file the answer is built
         from rather than asserted in the comment above. */
      expect(lapsed, 'the answer really leaves him out').toContain('000032')

      renderMembershipOn('2026-11-01', '000032')

      expect(await screen.findByRole('heading', { name: 'Moja članarina' })).toBeVisible()
      /* And not the other screen, which is the one he would be on if any of the five
         facts below had been looked for in a list he is not in. */
      expect(
        screen.queryByRole('heading', { name: 'Tvoji podaci o članstvu nisu stigli' }),
      ).not.toBeInTheDocument()

      /* Renewal itself: the heading, and the sentence that has stood in place of a
         button since 26.09.2026 (PDL.md:1659). */
      expect(screen.getByRole('heading', { name: 'Obnova članarine za 2027.' })).toBeVisible()
      expect(
        await screen.findByText(/Podaci za uplatu su u nastavku/),
      ).toBeVisible()

      /* **His first season**, which is 2016 in the seed and is on no row the answer to the
         public list does carry. */
      expect(screen.getByText('Član od 2016. sezone.')).toBeVisible()
      /* **His team, which is none.** Sixteen of the thirty two are in none, so this is the
         ordinary answer and not a hole: what would be wrong is a team named for a man the
         answer says is in one. */
      expect(screen.getByText('Trenutno nisi ni u jednom timu.')).toBeVisible()
      /* **His country**, which decides that there is a slip at all and that the figure on
         it is in dinars (PDL P8, owner 31.07.2026). */
      expect(screen.getByRole('heading', { name: 'Uplatnica' })).toBeVisible()
      expect(
        must(
          screen.getByText('Iznos').nextElementSibling?.textContent,
          'the amount beside its label',
        ),
      ).toMatch(/RSD$/)
      /* **And his own referral link**, which V24 section 6 promises him on exactly this
         page and which P26a moved here for exactly this reason. */
      expect(screen.getByText(/\/sr\/registracija\/a92a9c8493cecc3e$/)).toBeVisible()
    } finally {
      stop()
    }
  })

  /* **AND THE SAME THING FOR A MEMBER WHO IS ON BOTH DOORS, WHICH IS THE ONLY WAY TO
     MEASURE WHICH DOOR IS READ.**

     The case above is satisfied by a screen that reads the list and falls back to the
     answer; this one is not. `000031` has a row on the public list - RS, first season
     2027, in Dunavski trkači - and `GET /api/me` is made to say something else about
     every one of the three. What is drawn is what the answer said, so the swap of sources
     is what the case turns on rather than something the setup arranged to be invisible.

     **Two rows and not one, because the team has two states and they are not one fact.** A
     team the answer names while the list names another, and NO team at all while the list
     has him in one, which is the state `MeApi.MyOwnRecord` spells by leaving the key out
     (`@JsonInclude(NON_NULL)`) and the commonest one on this screen. */
  it.each([
    [
      'a country, a season and a team it disagrees with on every one',
      { country: 'MK', firstSeason: 2019, teamId: 2 },
      {
        season: 'Član od 2019. sezone.',
        team: 'Trenutno si u timu Nišavski maraton klub.',
        slip: false,
      },
    ],
    [
      'no team at all, while the list has him in one',
      { country: 'RS', firstSeason: 2016 },
      {
        season: 'Član od 2016. sezone.',
        team: 'Trenutno nisi ni u jednom timu.',
        slip: true,
      },
    ],
  ])(
    'reads his own record off the answer and not off his row in the list, given %s',
    async (_what, answered, drawn) => {
      /* Installed before the list, so the list's server sits in front of this one and
         everything neither of them names still reaches the disc reader. Stopped in the
         other order, for the same reason. */
      const me = serverThat((path) =>
        path === '/api/me'
          ? new Response(
              JSON.stringify({
                role: 'competitor',
                account: 1,
                member: {
                  memberNumber: '000031',
                  membershipBasis: 'payment',
                  referralCode: '2480ede2bd9a787a',
                  referredCount: 0,
                  ...answered,
                },
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            )
          : null,
      )
      const list = membersAsServed('000031')

      try {
        /* The server decides his money by the same country, so its answer is in euro where the
           answer puts him abroad. */
        renderMembershipOn(
          '2026-11-01',
          '000031',
          null,
          anInvoice(2027, answered.country === 'RS' ? 'RSD' : 'EUR'),
        )

        expect(await screen.findByRole('heading', { name: 'Moja članarina' })).toBeVisible()
        /* The payment data has been drawn in either case, so the slip's absence below is the
           country's and not a read still out. */
        expect(await screen.findByText(/Podaci za uplatu su u nastavku/)).toBeVisible()

        expect(screen.getByText(drawn.season)).toBeVisible()
        expect(screen.getByText(drawn.team)).toBeVisible()
        /* The slip follows the country and is the third reading of it on one screen: a man
           the answer puts abroad may not be shown one at all, in any form (PDL P8). */
        expect(screen.queryByRole('heading', { name: 'Uplatnica' }) !== null).toBe(drawn.slip)
      } finally {
        list.stop()
        me.stop()
      }
    },
  )

  /* **THE BEGINNER CATEGORY IS DECIDED BY THE ROUTE AND NO LONGER BY WHAT `/api/results`
     HAPPENS TO CARRY**, since 27.09.2026.

     This case used to render one member twice on one day, differing only in whether a result
     of his in the running season was in the answer - because the right was worked out HERE,
     off `bestOfficialSeason` over whatever `/api/results` served. That made the answer to „may
     he be a beginner" a property of a list served for another purpose: PDL P8a (owner,
     25.09.2026) has `/api/results` withhold a lapsed member's running season on purpose („to
     ostaje kako jeste"), so the category stayed open to a man who had just left it, and this
     file wrote that down as a boundary rather than a fault because nothing here could fix it.

     It is fixed by moving the question, which PDL P7 says was always the right home: „Ko sme
     da bude u pocetnickoj kategoriji proverava portal, ne clan." So the two states below are
     two ANSWERS and not two lists, and `/api/results` no longer decides anything on this
     screen. What the server does with the sum is measured where it now lives, over a real
     database, in `BestOfficialSeason`'s own cases.

     **Both states carry the same wish and differ only in the right**, which is the axis: a
     screen reading the wrong field would draw the same box for both. */
  it.each([
    ['says the right is gone', CLOSED_TO_HIM, false],
    ['says it still stands', HE_WANTS_THE_BEGINNERS, true],
  ])(
    'decides the beginner category on what the route %s',
    async (_what, said, enabled) => {
      const { stop } = membersAsServed('000032')
      const category = categoryAsServed(said)

      try {
        renderMembershipOn('2027-11-25', '000032')

        const beginner = await screen.findByRole('radio', {
          name: 'U početničkoj kategoriji',
        })

        if (enabled) {
          expect(beginner).toBeEnabled()
        } else {
          expect(beginner).toBeDisabled()
        }

        /* AND THE WISH IS TICKED EITHER WAY, which is what makes the pair a measurement of
           the RIGHT alone. Both answers carry `firstSeason: true`, so a screen that had wired
           the radio to the right instead of to the wish would draw the first one unticked and
           this line is the only thing that sees it. */
        expect(beginner).toBeChecked()
      } finally {
        category.stop()
        stop()
      }
    },
  )

  /**
   * A MEMBER FREED OF THE FEE GETS THE BOX, AND THAT IS TWENTY NINE OF THE THIRTY TWO.
   *
   * The box was nested inside the renewal's own `feeExempt ? ... : windowOpen ? ...` until
   * 27.09.2026, so a member who owes the league nothing never saw it. The owner's sentence of
   * 26.09.2026 names payment and dismisses it in the same breath: „Clan je nov, uplatio je
   * clanarinu (ili nije), ali moze da bira u koju ce kategoriju." Measured against the shipped
   * data, that gate was very nearly the whole portal.
   *
   * The member is `000001`, who is freed of the fee in the file, and the sentence that says so
   * is asserted beside the box - so the case cannot pass by drawing the box for somebody who
   * turned out to be a payer after all.
   */
  it('draws the choice of category for a member who is freed of the fee', async () => {
    const { stop } = membersAsServed('000001')
    const category = categoryAsServed(OPEN_TO_HIM)

    try {
      /* 1 November 2026, when the season on sale is 2027: the file frees 000001 of 2027, and since
         18.10.2026 an exemption is of one season (PDL P8), so a year later he would be a member
         who has not renewed rather than one freed of the fee. */
      renderMembershipOn('2026-11-01', '000001')

      expect(
        await screen.findByRole('radio', { name: 'U svojoj starosnoj kategoriji' }),
      ).toBeVisible()
      expect(screen.getByRole('radio', { name: 'U početničkoj kategoriji' })).toBeEnabled()
      /* The renewal's own sentence for a man who owes nothing, which is what used to stand
         where the box now also stands. Asserted so the case cannot pass by drawing the box
         for somebody who turned out to be a payer after all. */
      expect(
        screen.getByText('Članarina za sezonu 2027 je izmirena.'),
      ).toBeVisible()
    } finally {
      category.stop()
      stop()
    }
  })

  /**
   * THE BOX IS DRAWN ON A DAY THE RENEWAL WINDOW IS SHUT, AND THIS CASE EXISTS BECAUSE A
   * MUTATION SURVIVED WITHOUT IT.
   *
   * <p>The whole claim of moving this question to the server is that the member's own
   * deadline is 10:00 on 1 January while `inYearlyWindow` runs only to 31 December, so ten
   * hours of it were unreachable. **Every other case in this file renders inside the window**
   * - 1 November of one year or another - so putting `windowOpen &&` back in front of the box
   * passed all 383 of them. Measured, not supposed: that mutation SURVIVED, and this is the
   * case that makes it fall.
   *
   * <p>Two days outside the window rather than one: 1 January, which is the ten hours
   * themselves, and a day in June, so the claim is „the window does not decide this" and not
   * „the first of January is special". The server says the choice is open in both, and that
   * is the only thing the box is allowed to read.
   */
  it.each([
    /* From 1 January to 31 March a member with no team reads that he may still enter a team (owner,
       22.12.2026, PDL P13: two sentences by state), so on 1 January that sentence is the anchor. */
    ['2028-01-01', /^Do 31\. marta još možeš da uđeš u tim/],
    ['2028-06-15', /Prelazni rok je zatvoren/],
  ])(
    'draws the choice of category on %s, when the renewal window is shut',
    async (today, transferSentence) => {
      const { stop } = membersAsServed('000032')
      const category = categoryAsServed(OPEN_TO_HIM)

      try {
        renderMembershipOn(today, '000032')

        /* The transfer panel's own sentence for a shut window, asserted first: without it the
           case could pass on a day the window is in fact open and say nothing at all. It was the
           renewal's sentence until 16.10.2026, but a member whose fee has lapsed (000032) is drawn
           the payment panel on these days now, so the sentence that is true of him and is the
           window's alone is this one. */
        expect(await screen.findByText(transferSentence)).toBeVisible()

        expect(
          await screen.findByRole('radio', { name: 'U svojoj starosnoj kategoriji' }),
        ).toBeEnabled()
        expect(screen.getByRole('radio', { name: 'U početničkoj kategoriji' })).toBeEnabled()
      } finally {
        category.stop()
        stop()
      }
    },
  )

  /**
   * TICKING A BOX REACHES THE ROUTE, AND WHAT COMES BACK IS WHAT THE SCREEN THEN SHOWS.
   *
   * Three things in one walk, because they are one act: the request really goes out, it
   * carries the wish as a boolean under the name the route reads, and the box afterwards is
   * drawn off the ANSWER rather than off what was sent. The third is the one that matters most
   * and the reason the route answers the whole state: the answer here says his right is gone,
   * so a screen folding in `{ firstSeason: true }` alone would leave the beginners' radio
   * enabled when the server has just said it is not.
   */
  it('sends the chosen category and then draws what the route answered', async () => {
    const { stop } = membersAsServed('000032')
    const category = categoryAsServed(OPEN_TO_HIM, answeringCategory(CLOSED_TO_HIM))

    try {
      renderMembershipOn('2027-11-25', '000032')

      const beginner = await screen.findByRole('radio', { name: 'U početničkoj kategoriji' })

      expect(beginner).not.toBeChecked()

      fireEvent.click(beginner)

      /* The wish is ticked from the answer, and the radio is disabled by the same answer:
         two fields of one body, so „it echoed the request" cannot produce this pair. */
      expect(await screen.findByRole('radio', { name: 'U početničkoj kategoriji' })).toBeChecked()
      expect(screen.getByRole('radio', { name: 'U početničkoj kategoriji' })).toBeDisabled()

      const wrote = first(category.asked.filter((one) => one.init?.method === 'PUT'))

      expect(wrote.path).toBe('/api/me/category')
      expect(JSON.parse(String(wrote.init?.body))).toEqual({ firstSeason: true })
    } finally {
      category.stop()
      stop()
    }
  })

  /**
   * AND THE WAY BACK, WHICH IS THE HALF A SCREEN LOSES.
   *
   * Owner, 26.09.2026 (PDL P7 §9): „Do tog roka se izbor menja koliko god puta", and PDL §13
   * says the switch is free in both directions. A screen wired only where the wish is turned ON
   * passes every case above: the member starts on the age band in all of them, so nothing there
   * ever presses the age band itself. This starts him on the beginners' category and sends him
   * back, and the body is asserted to carry `false` - which is the one value a handler written
   * as a copy of its neighbour would get wrong.
   */
  it('sends the way back when a first season member returns to his age band', async () => {
    const { stop } = membersAsServed('000032')
    const category = categoryAsServed(HE_WANTS_THE_BEGINNERS, answeringCategory(OPEN_TO_HIM))

    try {
      renderMembershipOn('2027-11-25', '000032')

      const age = await screen.findByRole('radio', { name: 'U svojoj starosnoj kategoriji' })

      expect(age).not.toBeChecked()

      fireEvent.click(age)

      expect(
        await screen.findByRole('radio', { name: 'U svojoj starosnoj kategoriji' }),
      ).toBeChecked()

      const wrote = first(category.asked.filter((one) => one.init?.method === 'PUT'))

      expect(JSON.parse(String(wrote.init?.body))).toEqual({ firstSeason: false })
    } finally {
      category.stop()
      stop()
    }
  })

  /**
   * A REFUSAL IS SAID OUT LOUD, AND THE BOX GOES BACK TO WHAT THE SERVER STILL HOLDS.
   *
   * The one refusal a reader can meet is `theChoiceIsShut`: his deadline passed between the
   * box being drawn and his pressing it. Swallowed, the radio would spring back on its own
   * with nothing to explain it, which PDL.md:1659 („Kontrola koja nista ne radi je gora nego
   * da je nema") calls worse than no control.
   *
   * <p>Both halves are asserted: the sentence appears, AND the wish is still the one the
   * server holds. A screen that showed the sentence and left the new radio ticked would be
   * telling the member two different things at once.
   */
  it('says so when the route refuses the choice because the deadline has passed', async () => {
    const { stop } = membersAsServed('000032')
    const category = categoryAsServed(OPEN_TO_HIM, refused('theChoiceIsShut', 409))

    try {
      renderMembershipOn('2027-11-25', '000032')

      fireEvent.click(await screen.findByRole('radio', { name: 'U početničkoj kategoriji' }))

      /* WAITED FOR BY ITS WORDS, THEN ASKED FOR ITS ROLE. `findByRole('status')` alone took the
         first live region the page had, and the page has more than one: `MyRacingPairs` draws
         its own inline `Loader` (`role="status"`, „Učitavanje") for as long as the list of
         members and the pairs are on their way, which is a separate read from the category
         box and can still be out when the radio is pressed. Measured with that
         list held back for 1,5 s: the case read „Učitavanje" where the refusal was due. The
         sentence is what is waited for; that it is announced is what is asked of it after,
         because what makes it do its job is that `role="status"` is a live region, so a
         reader who has just pressed a radio hears why it sprang back without the focus
         moving (WCAG 2.2 SC 4.1.3).

         **The announcing is asked through the ROLE QUERY and not through an attribute on the
         element found by its words.** `getByText` does not leave out what the accessibility
         tree leaves out, so a sentence under `aria-hidden` or `hidden` is found by it and
         announced to nobody; `getAllByRole` leaves such an element out, which is what
         `findByRole('status')` did before this case waited for words. „Some live region
         CONTAINS the sentence" rather than „the sentence IS the live region", so the words
         wrapped in a span inside the `<p role="status">` are still accepted. */
      const said = await screen.findByText(/istekao 1\. januara/i)

      expect(
        screen.getAllByRole('status').some((region) => region.contains(said)),
        'the refusal is not inside any live region that is announced',
      ).toBe(true)
      expect(screen.getByRole('radio', { name: 'U svojoj starosnoj kategoriji' })).toBeChecked()
    } finally {
      category.stop()
      stop()
    }
    /* The clock of a case that waits for a second screen's worth of reads, which is the one
       `SEVERAL_SCREENS` names. With the default five seconds the wait for the sentence (`SLOW`,
       `test/setup.ts`) outlived the case, so a refusal that never came was reported as
       `Test timed out in 5000ms` and named nothing; on this clock the wait ends first and
       says „Unable to find an element with the text". */
  }, SEVERAL_SCREENS)

  /**
   * PAST THE DEADLINE THE BOX IS DRAWN AND NOTHING IN IT CAN BE PRESSED.
   *
   * Drawn rather than hidden, because his category for the coming season is a fact he is
   * entitled to read: the answer still carries it (`M55+` here, which is neither of the two
   * the other states use). What he may no longer do is change it, and `open: false` is the one
   * field that says so - a screen reading `firstSeasonAllowed` instead would leave the age
   * band pressable, since that right never goes away.
   */
  it('draws the category past the deadline with both choices out of reach', async () => {
    const { stop } = membersAsServed('000032')
    const category = categoryAsServed(PAST_THE_DEADLINE)

    try {
      renderMembershipOn('2027-11-25', '000032')

      expect(
        await screen.findByRole('radio', { name: 'U svojoj starosnoj kategoriji' }),
      ).toBeDisabled()
      expect(screen.getByRole('radio', { name: 'U početničkoj kategoriji' })).toBeDisabled()
    } finally {
      category.stop()
      stop()
    }
  })

  /**
   * AND WHERE THE ROUTE ANSWERS NOTHING, THERE IS NO BOX AT ALL.
   *
   * 404 is what an account with no member behind it gets, and it is also every other way the
   * read can fail (`myCategory.ts` folds them into one outcome on purpose). The rest of the
   * screen is asserted to be standing, so this measures „no box" and not „no screen".
   */
  it('draws no choice of category where the route answers nothing', async () => {
    const { stop } = membersAsServed('000032')
    const category = categoryAsServed(null)

    try {
      renderMembershipOn('2027-11-25', '000032')

      expect(await screen.findByRole('heading', { name: 'Moja članarina' })).toBeVisible()
      expect(
        screen.queryByRole('radio', { name: 'U svojoj starosnoj kategoriji' }),
      ).not.toBeInTheDocument()
    } finally {
      category.stop()
      stop()
    }
  })

  /* **THE ANSWER NAMED A MEMBER AND CARRIED NO RECORD, WHICH IS A DIFFERENT PERSON FROM
     THE ONE THIS CASE USED TO BE ABOUT.**

     It was „says so when the member does not exist", and the man standing there was the
     member whose fee had LAPSED: named by `/api/me`, absent from `/api/competitors`, and
     told „Ovog profila nema." on the page PDL P8 sends him to in order to renew. He is not
     here any more - the first case above draws him the whole renewal - so what is left is
     an answer this portal does not know: a server one release ahead, a proxy answering
     something else, an address that is not ours. It cannot happen against this backend,
     where `MeApi` writes „never absent" against both of these fields, and it is drawn
     rather than asserted for exactly that reason (ADL A14).

     **Both halves of the condition and not one**, because they are two facts and either can
     be the one that did not arrive. The country decides the currency and whether there is a
     slip at all; the season is a sentence of its own.

     **AND EACH ROW USED TO DROP FIVE KEYS TO NAME ONE, which measured neither.** `member: {
     memberNumber, <the one field named> }` was short `membershipBasis`, `teamId`,
     `referralCode` and `referredCount` as well, on both rows, alongside whichever of
     `country` and `firstSeason` the row was supposedly about. A review proved that by two
     swaps, both green over the whole package: the crafted 200 below replaced with a bare
     `new Response(null, { status: 401 })`, and the guard on `Membership.tsx:221` widened to
     `myMembershipBasis === null || myCountry === null || myFirstSeason === undefined`.
     Neither swap could fail, because nothing below read a fact that only a named member's
     record can carry - the heading is drawn off `initialMemberNumber` (a prop, not the
     answer) and off two fields a visit starts at `null` anyway, which a refusal the server
     never sent reaches exactly the way a refusal it did send does.

     **So every row now carries the whole record and drops the one key it names**
     (`test/theAnswer.ts`'s `myOwnRecordFromMe`, the nineteen the contract test holds
     against the backend, the twelve of his page among them), and the case reads back a
     fact the session has no door to but
     this answer - the basis and the link, which this screen draws nowhere on this branch -
     so satisfying it by silence is no longer available. */
  function memberMissingOneFact(key: 'country' | 'firstSeason'): Record<string, unknown> {
    const whole = { ...myOwnRecordFromMe, memberNumber: '000032' }

    return Object.fromEntries(Object.entries(whole).filter(([name]) => name !== key))
  }

  /** Read off the session rather than off `Membership`, which draws neither field on this
   *  branch: they have no door here but `GET /api/me`, so finding them proves the answer
   *  named him rather than a 401, or the visit's own starting state, having done it. */
  function CarriedOnlyByTheAnswer() {
    const { myMembershipBasis, myReferralCode } = useSession()

    return (
      <p>
        basis {myMembershipBasis ?? 'none'} link {myReferralCode ?? 'none'}
      </p>
    )
  }

  it.each([
    ['no country', memberMissingOneFact('country')],
    ['no first season', memberMissingOneFact('firstSeason')],
  ])('says so when the answer names a member and carries %s', async (_what, member) => {
    const { stop } = serverThat((path) =>
      path === '/api/me'
        ? new Response(JSON.stringify({ role: 'competitor', account: 1, member }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        : null,
    )

    try {
      renderMembershipOn('2026-11-01', '000032', <CarriedOnlyByTheAnswer />)

      expect(
        await screen.findByRole('heading', { name: 'Tvoji podaci o članstvu nisu stigli' }),
      ).toBeVisible()
      expect(screen.getByText(/Podaci o članstvu se trenutno ne mogu učitati/)).toBeVisible()

      /* **And nothing of the renewal**, which is the half that says this is a refusal and
         not a screen missing one sentence. */
      expect(screen.queryByRole('heading', { name: /Obnova članarine/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Uplatnica' })).not.toBeInTheDocument()

      /* **AND THE REST OF THE RECORD REALLY ARRIVED**, which a 401 cannot satisfy and the
         two lines above cannot tell apart from one: `myMembershipBasis` and `myReferralCode`
         have no other door than this answer, so finding the real fixture values here is
         finding proof the answer was read rather than merely awaited. */
      expect(
        screen.getByText(
          `basis ${myOwnRecordFromMe.membershipBasis} link ${myOwnRecordFromMe.referralCode}`,
        ),
      ).toBeVisible()

      /* **AND A WAY OUT, which this branch has carried since 25.09.2026.** Measured that
         day on the answer the real server gives: the page carried zero links and zero
         buttons, and the man reading it was the one the portal had just stopped telling
         anything else. Read on the page itself rather than inside `main`, because this
         render mounts the screen alone: there is no header here, so the sign of the league
         that would answer this without the screen having changed is not on it. */
      expect(screen.getByRole('link', { name: 'Naslovna strana' })).toHaveAttribute('href', '/sr')
    } finally {
      stop()
    }
  })
})

describe('settings', () => {
  it('says what it is for, and opens on the password', async () => {
    renderAt('/sr/podesavanja', 'competitor', '000007')

    expect(await screen.findByRole('heading', { level: 1, name: 'Podešavanja' })).toBeVisible()
    /* The first box since 24.11.2026, when the box of the theme left (PDL „Portal ima samo tamnu temu;
       svetla se izbacuje"). */
    expect(within(screen.getByRole('main')).getAllByRole('heading', { level: 2 })[0]).toHaveTextContent('Lozinka')
    expect(screen.queryByRole('heading', { name: 'Izgled' })).not.toBeInTheDocument()
  })

  /* TWO CASES ABOUT NOTIFICATIONS STOOD HERE UNTIL 28.09.2026 - one pressed „Kad mi rezultat
     bude odobren" off and on, the other counted the boxes against `NOTIFICATION_KEYS` - and
     both went with the panel the owner removed („Ekran za podesavanja obavestenja se sklanja
     u celini"). They are not replaced here: what they measured was a panel, and what stands
     in its place is a rule about the screen, which lives in `member/settings.test.tsx`. */
})

/**
 * A MESSAGE THIS VISIT WROTE, because the bundle no longer writes any (PDL 34, 28.09.2026).
 *
 * <p>The four cases below read a seeded record until that day: `data/seedMessages.ts` put two
 * broadcasts into every session, one of them unread, so „1 nepročitana" and „a message to
 * open" arrived free. The owner found them on QA - „Zasto su ove testne poruke i dalje tu??????
 * NECU MOCK PODATKE NIGDE" - so a case that needs a message in the browser's half writes one
 * now, through the one thing that still writes there.
 *
 * <p><b>Addressed to this member and not to the league</b>, so no assertion below can be
 * satisfied by a message everybody would have received anyway; and dated between the two rows
 * `test/mock/inbox.json` serves, so the list this member reads really holds both halves.
 */
function WritesOneMessage() {
  const { notify } = useSession()

  return (
    <button
      type="button"
      onClick={() => {
        notify({
          from: 'Balkanska trkačka liga',
          to: '000007',
          subject: 'Profilna slika je vraćena',
          body: 'Pošalji sliku na kojoj ti se vidi lice.',
          date: '2026-08-15',
        })
      }}
    >
      napisi poruku ovom clanu
    </button>
  )
}

/** Writes it, then waits for the row it produced, so that everything after this line is read
 *  off a list that really holds both halves. */
async function withOneWritten(user: Pressing): Promise<void> {
  await user.click(screen.getByRole('button', { name: 'napisi poruku ovom clanu' }))
  await screen.findByRole('link', { name: /Profilna slika je vraćena/ })
}

describe('messages', () => {
  it('lists the inbox, says how many are unread, and offers no way to change that', async () => {
    const user = setupUser()
    renderAt('/sr/poruke', 'competitor', '000007', undefined, null, <WritesOneMessage />)

    /* The served rows arrive read (`test/mock/inbox.json`), so the one unread line is the one
       written here and the count is a claim about both halves being counted rather than about
       a number the build shipped. */
    await screen.findByRole('link', { name: /Fotografija je prihvaćena/ })
    await withOneWritten(user)

    expect(await screen.findByText('1 nepročitana')).toBeVisible()

    /* **THIS CASE PRESSED A BUTTON UNTIL PDL 27a (27.09.2026), AND THE BUTTON IS GONE.** It
       clicked „Označi kao pročitano" and watched the count fall to nought. The owner refused the
       control in his own words - „Ne treba mi dugme da se nesto oznaci kao procitano ili
       neprocitano" - so what is left to say about this LIST is that it reports the number and
       offers nothing that alters it. The trigger that replaced the button is opening the message,
       which the two cases below this one already walk, and
       `member/openingMarksItRead.test.tsx` measures on both halves of the inbox.

       Asked as „no buttons in the rows" rather than „no button called X": the name has left the
       dictionary in the same commit, so a query for the old words could never fail again. The
       rows are found through the subjects they draw, because the header of the portal is full of
       buttons and one of them carries this very count in its accessible name.

       **One row of each half**, which is what „on either half of the list" needs: the first was
       written into the browser during this visit and the second came off `GET /api/inbox`, so a
       screen that kept the control for whichever store it is the keeper of still fails here. */
    for (const subject of ['Profilna slika je vraćena', 'Fotografija je prihvaćena']) {
      const row = must(
        screen.getByRole('link', { name: subject }).closest('li'),
        `a row around "${subject}"`,
      )

      expect(within(row).queryAllByRole('button')).toEqual([])
    }
  })

  it('opens one message on its own address, and reading it is what marks it read', async () => {
    const user = setupUser()
    renderAt('/sr/poruke', 'competitor', '000007', undefined, null, <WritesOneMessage />)

    await withOneWritten(user)

    expect(await screen.findByRole('button', { name: 'Otvori poruke, 1 nepročitana' })).toBeVisible()

    /* Opened through the link the member would press, on the address that link carries. */
    await user.click(screen.getByRole('link', { name: /Profilna slika je vraćena/ }))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Profilna slika je vraćena' }),
    ).toBeVisible()
    expect(screen.getByText(/vidi lice/)).toBeVisible()
    /* Nothing was pressed, and the header ends up saying nothing is waiting.
       **Waited for since 27.09.2026, and the wait is the change rather than the claim.** The
       inbox is `GET /api/inbox` now, so this screen finds its message one tick after it mounts
       and marks it read in the tick after that; read synchronously here, the header is still
       one behind. What is asserted is the same thing it always was. */
    expect(
      await screen.findByRole('button', { name: 'Otvori poruke, 0 nepročitanih' }),
    ).toBeVisible()
  }, SEVERAL_SCREENS)

  it('leaves a message that was already read alone', async () => {
    const user = setupUser()
    renderAt('/sr/poruke', 'competitor', '000007', undefined, null, <WritesOneMessage />)

    await withOneWritten(user)

    /* The one opened is a row the SERVER kept and it arrives read, while the unread one stays
       where it is. Two messages and not one, deliberately: with a single message on the screen
       „nothing changed" and „everything was marked" answer the same, and the count below is the
       only thing that tells them apart. */
    await user.click(screen.getByRole('link', { name: /Fotografija je prihvaćena/ }))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Fotografija je prihvaćena' }),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'Otvori poruke, 1 nepročitana' })).toBeVisible()
  }, SEVERAL_SCREENS)

  it('leads back to the whole inbox, through the menu and not a link on the page', async () => {
    /* The way back that stood inside the page went with every other „Nazad" link (owner,
       05.09.2026: „ne želim da imam ni jedan takav slučaj na portalu"), and the browser's
       own back does that work now. What must stay reachable is the pigeonhole itself, and
       it lives in the menu, which is not a way back but a way anywhere. */
    const user = setupUser()
    /* A row the server kept (`test/mock/inbox.json`), since the bundle seeds none (PDL 34). */
    renderAt('/sr/poruke/17', 'competitor', '000007')

    /* Pinned by the message's own subject, not by „a level one heading": read as „any
       heading", the page that failed to draw at all satisfied the line below just as well
       as the one that drew (review, 06.09.2026). */
    await screen.findByRole('heading', { level: 1, name: 'Prevoz do Jadovnika' })

    expect(
      within(screen.getByRole('main')).queryByRole('link', { name: 'Sve poruke' }),
    ).toBeNull()

    await user.click(screen.getByRole('button', { name: /Otvori poruke/ }))
    await user.click(await screen.findByRole('link', { name: 'Sve poruke' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Poruke' })).toBeVisible()
  }, SEVERAL_SCREENS)

  it('goes to the front page when the address is a message that is not there', async () => {
    // Same road as any address the portal does not have (owner, 30.07.2026).
    renderAt('/sr/poruke/nema-ovakve', 'competitor', '000007')

    await expectFrontPage()
  })
})

/**
 * A SERVER THAT KEEPS WHAT IS SENT TO IT, which is the half of this walk the browser no longer
 * holds since R2 of the results flows: `POST /api/results` puts a run in the member's list, and
 * `GET /api/me/result-submissions` answers that list newest first, as `MyResultSubmissionsApi` does.
 *
 * <p>A moderator's refusal is pressed here rather than on the queue, which reads and decides on the
 * server since R1 (`pages/admin/resultsQueue.test.tsx` holds that half), so what reaches the member
 * is what the route answers him on his next read.
 *
 * <p>Only the road this walk takes is kept, a race the calendar does not hold: a body that names a
 * race of the calendar is not this walk's, and is refused, so a screen that sent one fails here
 * loudly instead of drawing a row out of nothing.
 */
function aServerThatKeepsWhatIsSent(): {
  posted: () => Record<string, unknown>[]
  sendBack: (race: string, reason: string) => void
  stop: () => void
} {
  let held: SentRun[] = []
  const bodyOf = (init: RequestInit | undefined): Record<string, unknown> => {
    /* A run with a picture is the part `run` of a body that carries the file beside it (`resultWrites.ts`,
       since 28.11.2026). */
    const sent = init?.body
    const said: unknown = JSON.parse(sent instanceof FormData ? String(sent.get('run')) : String(sent ?? '{}'))

    return typeof said === 'object' && said !== null ? { ...said } : {}
  }
  const server = serverThat((path, init) => {
    if (path === '/api/results' && init?.method === 'POST') {
      const run = bodyOf(init)

      if (Object.hasOwn(run, 'raceId')) {
        return refused('theRaceIsNotKnown')
      }

      held = [
        {
          id: held.length + 1,
          state: 'waiting',
          raceId: null,
          raceName: String(run.raceName),
          raceDate: String(run.day),
          raceKind: String(run.raceKind),
          city: String(run.city),
          country: String(run.country),
          distanceKm: Number(run.distanceKm),
          ascentM: Number(run.ascentM),
          descentM: Number(run.descentM),
          seconds: Number(run.seconds),
          link: String(run.link),
          comment: String(run.comment),
          reason: null,
          amendsResultId: null,
          eventId: typeof run.eventId === 'number' ? run.eventId : null,
          eventName: typeof run.eventName === 'string' ? run.eventName : null,
          eventKind: typeof run.eventKind === 'string' ? run.eventKind : 'race',
          hasPicture: false,
        },
        ...held,
      ]

      return new Response(null, { status: 201 })
    }

    return path.replace(/\?.*$/, '') === '/api/me/result-submissions'
      ? new Response(JSON.stringify(held), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      : null
  })

  return {
    posted: () =>
      server.asked
        .filter((one) => one.path === '/api/results' && one.init?.method === 'POST')
        .map((one) => bodyOf(one.init)),
    sendBack: (race, reason) => {
      held = held.map((one) =>
        one.raceName === race && one.state === 'waiting' ? { ...one, state: 'rejected', reason } : one,
      )
    },
    stop: server.stop,
  }
}

describe('a result from entry to decision', () => {
  /** The member's own list of what he has sent. */
  async function theMembersList() {
    return within(await screen.findByRole('region', { name: /^Poslato/ }))
  }

  async function enterResult(user: ReturnType<typeof setupUser>) {
    await user.type(await screen.findByLabelText(/^Događaj/), 'Probna trka')
    await user.type(screen.getByLabelText(/Datum trke/), '10052027')
    await user.type(screen.getByLabelText('Mesto'), 'Niš')
    await user.selectOptions(screen.getByLabelText(/^Država/), 'RS')
    await user.type(screen.getByLabelText(/Dužina/), '21.1')
    await user.type(screen.getByLabelText(/Uspon/), '540')
    await user.type(screen.getByLabelText(/Spust/), '540')
    await user.type(screen.getByLabelText('Sati'), '1')
    await user.type(screen.getByLabelText('Minuti'), '52')
    await user.type(screen.getByLabelText('Sekunde'), '10')
    await user.type(await proofBox(user, 'Link'), 'https://primer.rs/rezultati')
    /* Something said about the race, because it is one of the two optional fields
       the two doors of reporting share (PDL P9) and it has to survive the whole
       walk: to the moderator, and back into the form when a result is corrected. */
    await user.type(await proofBox(user, 'Komentar'), 'Sat mi je stao.')
    /* And the other of the two, which nothing on the portal attached until now.
       That is why `photo: ''` could be put into the correction and the whole suite
       stayed green: the field went in on both entry paths, sat on the record, and
       was read by nobody at all. */
    await user.upload(await proofBox(user, 'Slika'), new File(['sat'], 'sat.jpg', { type: 'image/jpeg' }))
    await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))
  }

  it('refuses a result with no link to official results', async () => {
    const user = setupUser()
    renderAt('/sr/rezultat/novi', 'competitor', '000007', undefined, '2027-08-23')

    await user.type(await screen.findByLabelText(/^Događaj/), 'Probna trka')
    await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))

    expect(screen.getByText(sr.form.proof.missing)).toBeVisible()
    expect(screen.getByText(sr.form.runTime.missing)).toBeVisible()
    expect(screen.getAllByText('Ovo polje je obavezno.').length).toBeGreaterThan(0)
  })

  it('goes in and waits, and the member sees it waiting', async () => {
    const user = setupUser()
    const server = aServerThatKeepsWhatIsSent()

    try {
      const { unmount } = renderAt('/sr/rezultat/novi', 'superadmin', '000007', undefined, '2027-08-23')

      await enterResult(user)

      /* The entry stays on a confirmation that says what happens next, instead of
         jumping to the list without a word.

         It said what the race earned until 28.09.2026 („Ova trka ti donosi 23,55 BTL
         poena.", 21,1 km with 540 up and 540 down in 1:52:10 by the formula in the
         rulebook), and the owner took that off every entry form that day. */
      expect(await screen.findByRole('heading', { name: 'Rezultat je poslat' })).toBeVisible()
      expect(screen.getByText(/Rezultat ulazi u rang liste i na tvoj profil kad bude potvrđen/)).toBeVisible()

      await user.click(screen.getByRole('link', { name: 'Moji rezultati' }))

      /* It lands among the things sent in, and says it is waiting: read off the server since R2
         of the results flows, so it is there only because the list was asked for again after
         the write went through. */
      expect(await screen.findByRole('heading', { name: /Poslato/ })).toBeVisible()
      expect(screen.getByText('Na čekanju')).toBeVisible()
      expect(screen.getByText('Probna trka')).toBeVisible()

      /* THE WALK WENT ON TO THE QUEUE UNTIL R1 OF THE RESULTS FLOWS: a moderator approved the
         result there and the member read „Odobreno" on this list, all of it inside this
         browser's session. The queue reads and decides on the server since R1, and an approved
         run leaves this list for the counted table since R2 (`MyResultSubmissionsApi` answers
         only what waits or was sent back). The decision is held in
         `pages/admin/resultsQueue.test.tsx` and on the server (`VerificationWriteApiTest`). */
      unmount()
    } finally {
      server.stop()
    }
  }, SEVERAL_SCREENS)

  it('sends what the member said about the race to the server', async () => {
    /* The form has asked for it all along (`unos-rezultata.form.json`), the
       rulebook lists it among what is entered from a profile (the article „Kako se prijavljuje rezultat"), and the
       moderator's screen draws it where there is one (admin/ReviewQueue.tsx).
       This one door dropped it: the screen wrote an empty string into the
       submission and the words went nowhere.
     *
       Nothing measured the difference. Putting it back and taking it away both
       left the whole suite green, which is why the fault survived until a review
       read the two doors side by side.
     *
       Read off what was SENT since R1 of the results flows, because the queue reads
       the server and not this browser's copy; the queue drawing what the server
       answers is held in `pages/admin/resultsQueue.test.tsx`. */
    const user = setupUser()
    const server = serverThat(() => null)

    renderAt('/sr/rezultat/novi', 'superadmin', '000007', undefined, '2027-08-23')

    await user.type(await screen.findByLabelText(/^Događaj/), 'Trka sa pričom')
    await user.type(screen.getByLabelText(/Datum trke/), '10052027')
    await user.type(screen.getByLabelText('Mesto'), 'Niš')
    await user.selectOptions(screen.getByLabelText(/^Država/), 'RS')
    await user.type(screen.getByLabelText(/Dužina/), '10')
    await user.type(screen.getByLabelText(/Uspon/), '0')
    await user.type(screen.getByLabelText(/Spust/), '0')
    await user.type(screen.getByLabelText('Sati'), '0')
    await user.type(screen.getByLabelText('Minuti'), '44')
    await user.type(screen.getByLabelText('Sekunde'), '2')
    await user.type(await proofBox(user, 'Link'), 'https://primer.rs/r')
    await user.type(await proofBox(user, 'Komentar'), 'Sat mi je stao na petom kilometru.')
    await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))

    try {
      expect(await screen.findByRole('heading', { name: 'Rezultat je poslat' })).toBeVisible()

      const sent = server.asked.filter((one) => one.path === '/api/results' && one.init?.method === 'POST')
      const body: { comment: unknown } = JSON.parse(String(sent[0]?.init?.body ?? '{}'))

      expect(sent).toHaveLength(1)
      expect(body.comment).toBe('Sat mi je stao na petom kilometru.')
    } finally {
      server.stop()
    }
  }, SEVERAL_SCREENS)

  it('says what happens next and never what the run is worth', async () => {
    /* The road away from the calendar, and the same question its twin on the event is
       asked (`event/reportResult.test.tsx`). Owner, 28.09.2026: „bodovi ni na dužinskoj
       ni na vremenskoj trci ne ulaze u obračun pre verifikacije. Ne vidim razlog da se
       ispisuju bilo kome prilikom unosa parametara prijave rezultata."

       Both halves, because each covers for the other's absence: with only the number
       gone a caveat would stand beside nothing, and with only the caveat gone the
       number the owner objected to would stay. */
    const user = setupUser()
    renderAt('/sr/rezultat/novi', 'competitor', '000007', undefined, '2027-08-23')

    await user.type(await screen.findByLabelText(/^Događaj/), 'Probna trka')
    await user.type(screen.getByLabelText(/Datum trke/), '10052027')
    await user.type(screen.getByLabelText('Mesto'), 'Niš')
    await user.selectOptions(screen.getByLabelText(/^Država/), 'RS')
    await user.type(screen.getByLabelText(/Dužina/), '21.1')
    await user.type(screen.getByLabelText(/Uspon/), '0')
    await user.type(screen.getByLabelText(/Spust/), '0')
    await user.type(screen.getByLabelText('Sati'), '1')
    await user.type(screen.getByLabelText('Minuti'), '52')
    await user.type(screen.getByLabelText('Sekunde'), '10')
    await user.type(await proofBox(user, 'Link'), 'https://primer.rs/r')
    await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))

    /* The confirmation really is on screen, so the two refusals below are asked of a
       screen that has something on it rather than of a form that never moved. */
    expect(await screen.findByRole('heading', { name: 'Rezultat je poslat' })).toBeVisible()
    expect(screen.getByText(/Rezultat ulazi u rang liste i na tvoj profil kad bude potvrđen/)).toBeVisible()
    expect(screen.queryByText(/BTL poena/)).toBeNull()
    expect(screen.queryByText(/Bodovi su konačni kad liga potvrdi rezultat/)).toBeNull()
  }, SEVERAL_SCREENS)

  it('refuses a result run in no time at all', async () => {
    const user = setupUser()
    renderAt('/sr/rezultat/novi', 'competitor', '000007', undefined, '2027-08-23')

    await user.type(await screen.findByLabelText(/^Događaj/), 'Trka bez vremena')
    await user.type(screen.getByLabelText(/Datum trke/), '10052027')
    await user.type(screen.getByLabelText('Mesto'), 'Niš')
    await user.selectOptions(screen.getByLabelText(/^Država/), 'RS')
    await user.type(screen.getByLabelText(/Dužina/), '10')
    await user.type(screen.getByLabelText(/Uspon/), '0')
    await user.type(screen.getByLabelText(/Spust/), '0')
    await user.type(screen.getByLabelText('Sati'), '0')
    await user.type(screen.getByLabelText('Minuti'), '0')
    await user.type(screen.getByLabelText('Sekunde'), '0')
    await user.type(await proofBox(user, 'Link'), 'https://primer.rs/r')
    await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))

    /* **Refused since 31.08.2026** (owner: „Ne sme da se popuni 0:0:0!"). It used
       to go through and be worth nothing: the confirmation said „0,00 BTL poena"
       and the queue got a result nobody could score. No single box can refuse it,
       since each of the three is right to take nought on its own, so the rule
       lives with the boxes themselves (`forms/clock.ts`) and this form and the
       panel in the verification queue ask the same one.

       Told what is wrong, not merely stopped: the sentence names the three boxes,
       because a member looking at a form where every field is filled in has no
       other way to know which one the portal means.

       **Whether it went is read off the confirmation, not off a number.** It was read
       off „BTL poena" until 28.09.2026, when the confirmation stopped carrying one; left
       that way, both lines below would have gone on passing over a form that never
       moved, which is the reading that measures nothing. */
    expect(await screen.findByText(/Sati, minuti i sekunde ne mogu svi biti nula/)).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Rezultat je poslat' })).toBeNull()

    /* And one of the three above nought is enough to send it. */
    await user.type(screen.getByLabelText('Minuti'), '45')
    await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))
    expect(await screen.findByRole('heading', { name: 'Rezultat je poslat' })).toBeVisible()
  }, SEVERAL_SCREENS)

  /* Its own limit, because it really does walk the whole way: a member enters a
     result, a moderator sends it back, the member corrects it and sends it again,
     and his list is read at every step.

     Measured 23.08.2026: 1,6 seconds of test time on a warm run and 4,4 under the
     load of the whole package, against the package's five, and the machine that
     decides is about half again slower. Re-measured 28.08.2026 under the same
     command: **5,8 and 6,2 seconds**, so it is over the default rather than a little
     under it. Re-measured 21.09.2026 across the whole suite: **4,3 s**, which is the
     longest single case of the 2933 in the repo, and **16,4 s** with the file run
     beside sixty processes burning the processor.

     A test that genuinely walks carries its own limit rather than raising
     everybody's (the same rule is written over the turning chart in
     `publicScreens.test.tsx`). */
  it('is corrected and sent again, and stands on the list beside the run sent back', async () => {
    /* Owner, 06.08.2026. A refusal is not the end of a result: the member is told
       why, corrects it and sends the same race again. Since R2 of the results flows
       it goes again through the routes that already exist and stands on the list
       beside the run that was sent back, the owner's choice of 10.10.2026 among the
       outcomes offered, in the record's wording: „sada ponovno slanje odbijene
       prijave preko postojećih ruta" and „posle ponovnog slanja na spisku stoje oba
       reda". It said „one row and not two" until then, because the browser wrote
       over the run that was sent back. */
    const user = setupUser()
    const server = aServerThatKeepsWhatIsSent()

    try {
      renderAt('/sr/rezultat/novi', 'superadmin', '000007', undefined, '2027-08-23')

      await enterResult(user)

      /* A second race, which this must leave alone: one correction is about one
         result, and a list rewritten wholesale would carry the correction into
         every row of it. */
      /* A link now, not a button: the confirmation lives on its own entry in the history
         since 06.09.2026, so starting another one is going somewhere rather than clearing
         something the screen was holding.
       *
         **Awaited since 28.09.2026, because the confirmation is no longer drawn on the
         press.** `POST /api/results` is what really puts the run in the queue, so the screen
         stays on the form until the route has answered. */
      await user.click(await screen.findByRole('link', { name: 'Unesi još jedan' }))
      await user.type(await screen.findByLabelText(/^Događaj/), 'Druga trka')
      await user.type(screen.getByLabelText(/Datum trke/), '11052027')
      await user.type(screen.getByLabelText('Mesto'), 'Niš')
      await user.selectOptions(screen.getByLabelText(/^Država/), 'RS')
      await user.type(screen.getByLabelText(/Dužina/), '10')
      await user.type(screen.getByLabelText(/Uspon/), '0')
      await user.type(screen.getByLabelText(/Spust/), '0')
      await user.type(screen.getByLabelText('Sati'), '0')
      await user.type(screen.getByLabelText('Minuti'), '44')
      await user.type(screen.getByLabelText('Sekunde'), '2')
      await user.type(await proofBox(user, 'Link'), 'https://primer.rs/druga')
      await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))
      await screen.findByRole('heading', { name: 'Rezultat je poslat' })

      /* The moderator sends the first back, on the server (`aServerThatKeepsWhatIsSent` says
         why it is pressed there and not on the queue). */
      server.sendBack('Probna trka', 'Link ne otvara rezultate.')

      /* Straight from the confirmation, which offers the list itself. */
      await user.click(screen.getByRole('link', { name: 'Moji rezultati' }))

      const sent = await theMembersList()

      expect(sent.getAllByRole('listitem')).toHaveLength(2)

      /* Named by the race, like everything else that names a result since 23.08.2026.
         A sweep of mutations found this one and six rounds of review did not: the name
         inside the accessible label was the only place left reading the event, and
         nothing measured it. A member with two refused results hears „Ispravi i pošalji
         ponovo" twice over otherwise. */
      expect(
        screen.queryByRole('link', { name: 'Ispravi i pošalji ponovo: Probna trka' }),
        'the link is named after something other than the race',
      ).not.toBeNull()

      await user.click(screen.getByRole('link', { name: /Ispravi i pošalji ponovo: / }))

      /* The form opens on what was refused, and says why it is full. */
      expect(await screen.findByText(/Link ne otvara rezultate\./)).toBeVisible()

      const link = screen.getByLabelText(/^Link/)

      expect(link).toHaveValue('https://primer.rs/rezultati')
      /* And what the member said about the race comes back with it. This is the one
         run where those words matter most: the refusal is usually about the link, and
         the comment is what explains it. A review measured exactly that on the first
         version of this fix: the link came back and the comment did not (PDL P9 binds
         the two as a pair). */
      expect(screen.getByLabelText(/Komentar/)).toHaveValue('Sat mi je stao.')

      await user.clear(link)
      await user.type(link, 'https://primer.rs/ispravno')
      await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))

      expect(await screen.findByText('Rezultat je ponovo poslat.')).toBeVisible()

      await user.click(screen.getByRole('link', { name: 'Moji rezultati' }))

      /* Three rows: the run sent again, waiting, the race nobody sent back, still waiting, and
         the run that was sent back, with its state and its reason. */
      const again = await theMembersList()

      expect(again.getAllByRole('listitem')).toHaveLength(3)
      expect(again.getAllByText('Na čekanju')).toHaveLength(2)
      expect(again.getAllByText('Odbijeno')).toHaveLength(1)
      expect(again.getByText(/Link ne otvara rezultate\./)).toBeVisible()
      expect(again.getByText('Druga trka')).toBeVisible()

      /* Now what the run sent again carried, which is where a run either carries the whole
         result over or quietly drops half of it.
       *
         `filledFrom` hands back every field of the run and this walk used to hold two of them.
         Measured: nine could be replaced by a wrong value and the whole suite of 1970 tests
         stayed green. Read off the request since R2 of the results flows: the corrected link,
         the words, the day of the race, and the figures of the race nobody was correcting. The
         day matters as much as the rest: a review put `date: fieldDate('2025-01-02')` into
         `filledFrom` and the whole suite passed, and a correction about a link would then have
         moved the day the race was run, and with it the season the result belongs to.
       *
         **The picture is not among them**: the route has no field for one
         (`ResultWriteApi.Ran`) and answers none, because a picture is deleted once it has been
         decided (ADL A12), so nothing of it comes back to be sent again. The upload is carried
         as debt until it is built (`PDL.md`, „Slika kao dokaz uz rezultat: upload se gradi, ali
         u oktobru"). */
      expect(server.posted().at(-1)).toEqual({
        raceName: 'Probna trka',
        day: '2027-05-10',
        raceKind: 'length',
        /* The event the run named, typed: a new one, whose name its race took (PDL P9, 19.10.2026), and
           the kind it was sent under, which the form starts from (V101, „podrazumevano Bodovana"). */
        eventName: 'Probna trka',
        eventKind: 'race',
        city: 'Niš',
        country: 'RS',
        distanceKm: 21.1,
        ascentM: 540,
        descentM: 540,
        seconds: 6730,
        link: 'https://primer.rs/ispravno',
        comment: 'Sat mi je stao.',
      })
    } finally {
      server.stop()
    }
  }, SEVERAL_SCREENS)

  /* „IS NOT SENT BACK WITHOUT A REASON, AND THE REASON REACHES THE MEMBER" stood here until R1 of
     the results flows. Its first half is the queue's - the confirmation told off and not switched
     off until a reason is written - and is held in `pages/admin/resultsQueue.test.tsx`. Its second
     half read the reason on the member's own list through this browser's session; the route writes
     it into his inbox since R1 (`VerificationWriteApi.tell`), and his list reads the server with
     R2. */
})

/**
 * The data as the portal serves it, with one result added to it.
 *
 * The generated seed stops at 2026 because that is what the league has: the
 * official seasons begin in 2027 (P26), so no member in it has one. Two of the
 * rules on this screen only mean anything once somebody does, and a rule that
 * cannot be seen refusing anybody is a rule nothing measures.
 *
 * Added at the door the data layer knocks on rather than by writing a fixture,
 * so everything else on the screen is still the real seed: the member, their
 * team, their history and the price they are shown. The cache is emptied before
 * every test (test/setup.ts), so the row is gone again by the next one.
 */
/**
 * The `fetch` these cases are meant to see between them, and it back after every
 * one of them, whatever became of the case before.
 *
 * The fixture below puts its own back in a `finally`, which is right while a case
 * runs to its end and worse than useless when one times out: Vitest calls such a
 * case failed and does not stop its body, so the `finally` runs later, inside the
 * next case, and takes that one's stub away. Measured in
 * `pages/league/leagueResults.test.tsx` on 28.08.2026, where it turned one slow
 * case into three broken screens with messages pointing at production code.
 *
 * This file holds the slowest case in the repo, 5,8 seconds under the gate's own
 * command, so it is the likeliest place for that to happen next.
 *
 * Not the browser's own `fetch`: `test/setup.ts` replaces it with a reader that
 * serves `public/` off the disc, and it runs before this module is evaluated, so
 * what is caught here is that reader, which is what has to go back.
 */
const REAL_FETCH = globalThis.fetch

afterEach(() => {
  globalThis.fetch = REAL_FETCH
})

describe('the transfer window and renewal', () => {
  function renderMembership(today: string) {
    renderMembershipOn(today)
  }

  it('opens both on the first of October', async () => {
    renderMembership('2026-11-01')

    expect(await screen.findByRole('heading', { name: /Obnova članarine/ })).toBeVisible()
    expect(screen.getByText(/Obnova je otvorena/)).toBeVisible()
    expect(screen.getByText(/Prelazni rok je otvoren do 31. decembra/)).toBeVisible()
    /* A sentence and not a button, because both ways in are pressed elsewhere: „Prijavi se u
       tim" on the team's page and „Prihvati" in the inbox. Whole, because the owner chose this
       wording on 10.10.2026 (T5) from the ones offered to him; until that day this sentence sent
       the member to agree a move outside the portal. */
    expect(
      screen.getByText(
        'U tim ulaziš prijavom na strani tima ili prihvatanjem poziva koji ti stigne u sanduče.',
      ),
    ).toBeVisible()
  })

  /* **THE TWO CASES BELOW USED TO MEASURE THE RULE AND NOW MEASURE THE SENTENCE**, and that
     is the move of 27.09.2026 rather than a loss.

     They read: this screen summed every result a member had, which in this portal is the
     history imported from 2010 to 2026 (P26), so it closed the category to thirty of the
     thirty two members over races run before the league existed; the owner settled it on
     11.08.2026 („gledaju se samo zvanične BTL sezone za pravilo od 12 poena"); and the
     second case handed the screen one more row to prove the rule was a rule.

     The rule is the server's now, which is what PDL P7 says it always was: „Ko sme da bude
     u početničkoj kategoriji proverava portal, ne član." So the sum over official seasons,
     the imported history that must not count and the threshold at a hundredth are measured
     against a real database in `MeCategoryApiTest`, and what is left here is the half this
     side owns: the right the route answers becomes the right control and the right sentence.

     **Both are kept rather than folded into one**, because they are the two sentences a
     member can read and they contradict each other: one says the category is open and one
     says leaving it cannot be undone. A single case could assert only one of them. */
  it('offers the first season category where the route says the right still stands', async () => {
    const category = categoryAsServed(OPEN_TO_HIM)

    try {
      renderMembership('2026-11-01')

      expect(
        await screen.findByRole('radio', { name: 'U početničkoj kategoriji' }),
      ).toBeEnabled()
      expect(
        screen.getByText(/Početnička kategorija ti je još uvek dostupna/),
      ).toBeVisible()
      expect(
        screen.queryByText(/jer si zvaničnu sezonu završio sa 12 i više bodova/),
      ).not.toBeInTheDocument()
    } finally {
      category.stop()
    }
  })

  it('closes it where the route says the right is gone, and says leaving cannot be undone', async () => {
    const category = categoryAsServed(CLOSED_TO_HIM)

    try {
      renderMembership('2026-11-01')

      expect(
        await screen.findByRole('radio', { name: 'U početničkoj kategoriji' }),
      ).toBeDisabled()
      expect(
        screen.getByText(/jer si zvaničnu sezonu završio sa 12 i više bodova/),
      ).toBeVisible()
      expect(
        screen.queryByText(/Početnička kategorija ti je još uvek dostupna/),
      ).not.toBeInTheDocument()

      /* **WHAT HE ACTUALLY RUNS IN, AND NOT WHAT HE TICKED** (PDL P7, owner, 18.10.2026: „strana
         članarine kaže koju kategoriju član zaista dobija za tu sezonu (izvedenu: želja i pravo)").
         The wish stays on the beginners - the radio is still on it, which is the journal's „čuva se
         ŽELJA" - and the right is gone, so the sentence names the age band the route worked out.
         Read off the wish instead, it would say „Početnici" here, and this is the one state in which
         the two differ. */
      expect(screen.getByRole('radio', { name: 'U početničkoj kategoriji' })).toBeChecked()
      expect(screen.getByText('U sezoni 2028 takmičiš se u kategoriji: M 40-54')).toBeVisible()
      expect(screen.queryByText(/takmičiš se u kategoriji: Početnici/)).not.toBeInTheDocument()
    } finally {
      category.stop()
    }
  })

  it('shuts both outside the window, and says when they open', async () => {
    renderMembership('2026-07-29')

    expect(await screen.findByText(/Obnova se otvara 21. novembra/)).toBeVisible()
    expect(screen.getByText(/Prelazni rok je zatvoren/)).toBeVisible()
    expect(screen.queryByText(/U tim ulaziš prijavom/)).not.toBeInTheDocument()
  })

  it('says plainly when somebody is in no team at all', async () => {
    renderMembershipOn('2026-11-01', '000006')

    expect(await screen.findByText('Trenutno nisi ni u jednom timu.')).toBeVisible()
  })

  /**
   * A MEMBER WHO ALREADY CHOSE THE BEGINNERS' CATEGORY FINDS IT STILL TICKED.
   *
   * This is what wiring the box actually bought, and the case that would have failed before
   * it: the radios were `defaultChecked` on the age band, so a member who chose the
   * beginners' category in October came back in November to a screen showing the other one.
   * PDL §13 (owner, 27.09.2026) puts the default on the age band deliberately - „svakako
   * treba da bude automatski izabrana od pocetka, a korisnik uvek moze da prebaci" - and that
   * default is the SERVER's, written in the column at registration, not a `defaultChecked`
   * here.
   *
   * <p>Both radios are asserted, not one: „his wish is ticked" and „both are ticked" are
   * different screens and a single assertion cannot tell them apart.
   */
  it('keeps a first season member in that choice while it is still open', async () => {
    const category = categoryAsServed(HE_WANTS_THE_BEGINNERS)

    try {
      renderMembershipOn('2026-11-01', '000031')

      expect(await screen.findByRole('radio', { name: 'U početničkoj kategoriji' })).toBeChecked()
      expect(
        screen.getByRole('radio', { name: 'U svojoj starosnoj kategoriji' }),
      ).not.toBeChecked()
      expect(
        screen.getByText(/Početnička kategorija ti je još uvek dostupna/),
      ).toBeVisible()
    } finally {
      category.stop()
    }
  })
})

describe('screens that depend on the date', () => {
  it('shows the price in force once membership is on sale, in both currencies', async () => {
    /* Side by side and with no choice between them (PDL P8, owner 31.07.2026).
       The dinar amount is written the way every amount on the portal is
       written, with the thousands separated: it was the one number on the
       screen printed as a bare 4200. */
    renderMembershipOn('2026-10-20', '000032')

    expect(await screen.findByText('Danas članarina košta 35 EUR, a iz Srbije 4.200 RSD.')).toBeVisible()
    /* And the junior price the same way. It was quoted in euro alone, one line
       under a price in both, which is the rule applied on one row and not on the
       one beside it (PDL P8: the price follows from the year of birth). */
    expect(
      screen.getByText(
        `Ko u sezoni ima bar jedan dan 14 godina ili manje plaća ${JUNIOR.eur} EUR, a iz Srbije ${JUNIOR.rsd.toLocaleString('sr-Latn')} RSD, bez obzira na datum uplate.`,
      ),
    ).toBeVisible()
  })

  it('moves the whole portal to another day from the switch in the header', async () => {
    /* The feature end to end, through the real route table and the real switch,
       rather than through a component holding a date: the owner asked for this
       so he could see a screen that only exists after a certain date before
       that date arrives.

       Registration used to be the sharpest of these, closing the whole form before 1
       October. That ban is gone (PDL, „Zabrana registracije pre 01.10.2026 se SKIDA",
       owner 27.09.2026), so this reaches for the sale of membership itself instead: it
       still reads `registrationOpen` off the same clock (data/pricing.ts) and still has
       nothing to sell before that date. The case right above already measures the "after"
       side of it on a fixed day; this is the same fact moved by the header's own switch
       rather than by a fresh render, which is what this test is really about. */
    renderAt('/sr/moja-clanarina', 'competitor', '000032', undefined, '2026-09-20')

    expect(
      await screen.findByText('Članarina se još ne prodaje. Naplata kreće 21. novembra.'),
    ).toBeVisible()

    /* Day first, because the switch is the portal's own date control since
       11.08.2026 and not the browser's. */
    fireEvent.change(screen.getByLabelText('Današnji datum'), {
      target: { value: '20/10/2026' },
    })

    expect(
      await screen.findByText('Danas članarina košta 35 EUR, a iz Srbije 4.200 RSD.'),
    ).toBeVisible()
    expect(
      screen.queryByText('Članarina se još ne prodaje. Naplata kreće 21. novembra.'),
    ).not.toBeInTheDocument()
  }, SEVERAL_SCREENS)
})

describe('an empty inbox and an empty result list', () => {
  it('says so rather than showing nothing', async () => {
    /* What the server answers a member who has sent nothing, since R2 of the results flows. The
       file the disc serves is one member's runs and is served to every case that names none, so
       this one names the empty answer. */
    const server = serverThat((path) =>
      path.replace(/\?.*$/, '') === '/api/me/result-submissions'
        ? new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })
        : null,
    )

    try {
      renderAt('/sr/moji-rezultati', 'competitor', '000031')

      // 000031 has never raced, so nothing is counted and nothing is waiting.
      expect(await screen.findByText('Još nisi poslao nijedan rezultat.')).toBeVisible()
      expect(screen.getByText('Na ovom profilu još nema nijednog rezultata.')).toBeVisible()
    } finally {
      server.stop()
    }
  })
})

describe('an inbox with nothing in it', () => {
  /* **Awaited since 27.09.2026.** `only={[]}` still empties the list the same way - it filters
     what ARRIVED, which is why it survived the move to the server unchanged - but the screen now
     waits for `GET /api/inbox` before it draws anything at all, so the first paint is the loader
     and the sentence comes with the answer. */
  it('says so', async () => {
    render(
      <I18nProvider locale="sr">
        <MemoryRouter>
          <SessionProvider initialMemberNumber="000001">
            <Messages only={[]} />
          </SessionProvider>
        </MemoryRouter>
      </I18nProvider>,
    )

    expect(await screen.findByText('Nemaš nijednu poruku.')).toBeVisible()
  })
})
