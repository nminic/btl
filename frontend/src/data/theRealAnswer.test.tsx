import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { must } from '../test/at'
import { SLOW } from '../test/slow'
import { clearResourceCache, loadResource } from './client'
import { THE_COMMENTS_WAITING } from '../test/theScreenOfEvents'
import { renderAt } from '../test/render'
import { theCookieNames } from '../test/setup'
import { anInvoice, invoiceAsServed, membersAsServed, serverThat } from '../test/serverAnswers'
import {
  aCompetitor,
  asAnswered,
  aWaitingItem,
  myOwnRecordFromMe,
  myOwnRow,
} from '../test/theAnswer'
import { readerAdministers, teamAdminOf } from './teamAdmin'
import type { Competitor, Team } from './types'
import { THE_WINDOW } from '../test/theWindowOfModeration'

/**
 * THE SCREENS, AGAINST THE ANSWER THE SERVER REALLY GIVES.
 *
 * **Why this file has to exist, and it is the one thing a green suite could be
 * hiding.** Every other case on the portal is answered out of `public/mock`, which
 * is what keeps them reading real generated data rather than a fixture somebody
 * wrote (`test/setup.ts`). That file is older than the resources it now stands in
 * for. It carries `competitors[].active`, it carries `pairs[].since`, and it
 * carries a team's seat on every row. `/api` carries none of the three: the first
 * two the owner closed (13.09.2026), and the third leaves only to the
 * administration (P-javno, 13.09.2026, and `TeamApi`).
 *
 * So a screen that went on reading one of those three would be green in every case
 * the portal has and wrong on QA, and it is exactly what happened to be measured
 * before the switch: `profile/visible.ts` read `active`, and a field an answer has
 * not got arrives `undefined`, so the first reader of the switched portal would
 * have been refused every profile on it, the owner's included.
 *
 * **What each case below does is put the real answer in front of the screen**, with
 * the three names gone, and then ask for the thing the field used to decide. Each
 * one fails if the reading comes back, which is what none of the other cases can
 * say.
 *
 * **The address is not what is measured here**, and that is deliberate: `BASE`
 * moving back to `/mock` is held by `data/contract.test.ts`, which reads what was
 * ASKED FOR. These read what is DRAWN out of what was answered, so the two together
 * say „the portal goes to `/api`" and „the portal can read what `/api` says".
 */

/** The generated members, as JSON rather than as the type: this file is about the
 *  difference between the two, so it starts from what is really on the disc. */
const generated: Record<string, unknown>[] = JSON.parse(
  readFileSync(join(process.cwd(), 'src/test/mock/competitors.json'), 'utf-8'),
)

/**
 * Every member `/api/competitors` answers a VISITOR with, off the generated file.
 *
 * Both halves of what the route does, and neither is a tidy-up: the rows whose fee has
 * lapsed are gone, and every name the answer does not carry is gone with them.
 *
 * **Reduced by the KEYS of the record the server declares and never by a list of names
 * to take away** (`test/theAnswer.ts`). A list here would be a second home for the
 * thing `test/serverAnswers.ts` already keeps, and a second home is how the first one
 * went short: `active` was on it, `referredBy` was on it, and `membershipBasis` was
 * not, so a member's own fee screen read a field the server does not give him with
 * every case green.
 */
function membersTheServerAnswers(): Record<string, unknown>[] {
  return generated
    .filter((one) => one.active === true)
    .map((one) => asAnswered(one, aCompetitor))
}

/** And the numbers it leaves out, which is what „their fee has run out" is now. */
const lapsed = generated
  .filter((one) => one.active !== true)
  .map((one) => String(one.memberNumber))

/** Somebody the answer does carry, for the half of every case that says „and this
 *  one is fine", so „nobody is drawn" cannot pass for „this one is not". */
const theMember = generated.find((one) => one.active === true) ?? {}

const stillAMember = String(theMember.memberNumber ?? '')

/** And what they are called, because a page has to be read by the one thing only
 *  that page says. Taken off the record rather than written here, so a change to the
 *  seed moves the case with it. */
const theirName = `${String(theMember.firstName ?? '')} ${String(theMember.lastName ?? '')}`

function answering(rows: Record<string, unknown>[], at: string) {
  return serverThat((path) =>
    path.split('?')[0] === at
      ? new Response(JSON.stringify(rows), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      : null,
  )
}

/**
 * WHAT `GET /api/me` SAYS ABOUT THE CALLER, for the cases about a field that leaves the
 * server through that door and no other.
 *
 * **It lived inside one `describe` until 25.09.2026 and is out here now**, because P26a
 * gave a second subject the same door: the fee screen reads the caller's own basis, and
 * as of that day it reads his referral link and his count of whom he brought in through
 * the same answer. Two describes asking the same server two ways would be two places that
 * can disagree about what a server says.
 *
 * **THE RECORD NAMES HIM, since 24.09.2026.** It carried the basis alone, which no real
 * answer ever does: `MeApi.MyOwnRecord` sends the number beside it to anybody who has one,
 * and the portal has read it since that day to know whose screens to draw. An answer
 * without it is the server saying „this account races for nobody", and a case using it
 * then meets „Ovaj deo je za takmicare" instead of the screen it measures.
 *
 * **Every field named rather than positional**, because a swap of two positional strings
 * is a call that still compiles: signed in under the number „feeExempt" is not a state
 * anything here would have reported.
 *
 * **AND THE RECORD CARRIES A COUNTRY AND A FIRST SEASON, since 25.09.2026 (PDL P8a).**
 * The fee screen reads five facts off this answer now and not one, and refuses to draw
 * itself at all where the country or the season did not arrive - so a record without them
 * stopped being „a member the league has freed" and became „an answer that named somebody
 * and said nothing about him". Measured the day it changed: left out, four cases here
 * waited for a screen that was never going to be drawn, timed out, and took five more
 * down with them, because a case that times out runs its `finally` inside the NEXT one
 * and takes that one's server away.
 *
 * **A constant and not a value off the seed, said rather than left to be wondered at.**
 * No case in this file is about either field, and both are sent on every real answer
 * carrying a number, so there is nothing here for them to disagree with. The cases that
 * ARE about them hand their own (`pages/memberFlows.test.tsx`, where the axis has a screen
 * to be read on).
 */
function meAnswering({
  memberNumber,
  membershipBasis,
  membershipSeason,
  referralCode,
  referredCount,
}: {
  memberNumber: string
  membershipBasis: string
  /* The season that basis is the basis of, which the server answers exactly when he holds a
     membership of the season on sale (PDL P8, 18.10.2026). Absent where the case names a basis
     of no season he holds. */
  membershipSeason?: number
  /* Absent where the case is not about them, which is what a `?` means here and not a
     default: the record is then answered WITHOUT the key, which is a state a real server
     sends (a person registered who has no number yet) and is the one that used to be
     drawn as „?preporuka=undefined". */
  referralCode?: unknown
  referredCount?: unknown
}) {
  return serverThat((path) =>
    path === '/api/me'
      ? new Response(
          JSON.stringify({
            role: 'competitor',
            account: 1,
            member: {
              memberNumber,
              country: 'RS',
              firstSeason: 2016,
              membershipBasis,
              membershipSeason,
              ...(referralCode === undefined ? {} : { referralCode }),
              ...(referredCount === undefined ? {} : { referredCount }),
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      : null,
  )
}

describe('the answer the harness stands in with', () => {
  /* **THE FLOOR UNDER THE THING THAT STANDS IN FOR THE SERVER, and it is here because
     without it the standing-in is not load-bearing.** `test/serverAnswers.ts` is what a
     case gets when it asks for the answer a member really receives, and it reduces the
     generated rows to the keys of the record the server declares
     (`test/theAnswer.ts`). Measured 21.09.2026: taking that reduction away left every
     case that uses it green, because no screen reads the three names it removes - so
     nothing held the harness to its own claim, and the next name to be withheld would
     have gone through unnoticed exactly as `membershipBasis` did.

     Asked of what goes ON THE WIRE rather than of the function, because that is what a
     screen is handed: the case loads the resource the way the portal does. */
  it('carries the names the record declares, and not one more', async () => {
    const { stop } = membersAsServed('000001')

    try {
      clearResourceCache()

      const answered = await loadResource<Record<string, unknown>[]>('competitors')
      const mine = must(
        answered.find((one) => one.memberNumber === '000001'),
        "the caller's own row",
      )
      const somebodyElse = must(
        answered.find((one) => one.memberNumber !== '000001'),
        'a row that is not his',
      )

      /* His own row carries the two the caller is given about himself; every other row
         carries neither, and no row carries the basis - that one is the
         administration's and reaches a member through `/api/me` instead. */
      expect(Object.keys(mine).sort()).toEqual(Object.keys(myOwnRow).sort())
      expect(Object.keys(somebodyElse).sort()).toEqual(Object.keys(aCompetitor).sort())
    } finally {
      stop()
      clearResourceCache()
    }
  })

  it("carries the caller's own record by the same measure, at /api/me", async () => {
    /* **THE SAME FLOOR OVER THE ONE ANSWER THAT IS NOT A RESOURCE.** `data/contract.test.ts`
       holds the record's KEYS against the components `MeApi.MyOwnRecord` declares; this
       holds what the harness really puts on the wire against that record. The two together
       are what the fourteen resources have had since round 2, and without this one the
       harness could go back to writing the whole generated row into `member` - measured
       21.09.2026, that mutation left every case green, which is the same shape of blindness
       the hand-written list had.

       Asked of the answer rather than of the function, because that is what the portal
       parses. */
    /* The cookie has to name somebody, or the answer is the 401 a visitor gets and there
       is no record on it at all. `renderAt` does this for every case that goes through
       the router; this one asks the address straight. */
    theCookieNames({ role: 'competitor', memberNumber: stillAMember })

    const answered: unknown = await (await fetch('/api/me')).json()
    const member: unknown =
      typeof answered === 'object' && answered !== null ? Reflect.get(answered, 'member') : null

    /* Narrowed by asking rather than by asserting (ADL A14): what comes back is the
       one value on this portal nobody can vouch for, so a cast here would be the file
       claiming what it is here to measure. An answer that carried no record at all
       leaves nothing to compare and fails against the names below. */
    const names =
      typeof member === 'object' && member !== null ? Object.keys(member) : []

    /* EVERY NAME BUT ONE. `bioWaiting` is in the template because the server declares it
       (`data/contract.test.ts` holds that), and it is NOT on the wire here on purpose: the server
       leaves it out for a member whose words do not wait, which is nearly every one, and a harness
       that answered it would show every member a text that waits. The name is taken out by name
       and nothing else is, so a second key the harness stopped answering still fails here. */
    expect(names.sort()).toEqual(
      Object.keys(myOwnRecordFromMe)
        .filter((name) => name !== 'bioWaiting')
        .sort(),
    )
    expect(names, 'the harness answers the words that wait for every member').not.toContain('bioWaiting')
  })
})

describe('a profile, on the answer the server gives', () => {
  it('opens for a member the answer carries, although no field says they are active', async () => {
    /* **The case the whole switch turned on.** `reachable` read `competitor.active`;
       the answer has no such field, so the reading came back `undefined` for every
       member there is and `undefined && anything` is false. Put the reading back and
       this fails, on the real answer rather than on the generated file - which is the
       difference, because the file still carries the flag and would keep it green. */
    const { stop } = answering(membersTheServerAnswers(), '/api/competitors')

    try {
      const { router } = renderAt(`/sr/takmicar/${stillAMember}`)

      /* **BY THEIR NAME, AND NOT BY „there is a heading".** Written as
         `findByRole('heading', { level: 1 })` this passed with the reading of `active`
         put back, measured 21.09.2026: a profile that may not be read sends the reader
         to the front page (PDL P23), and the front page has a heading of its own. The
         assertion was satisfied by the very screen it was meant to refuse. */
      expect(await screen.findByRole('heading', { level: 1, name: theirName })).toBeVisible()
      /* And the reader is still where they asked to be, which is the other half of the
         same mistake: a redirect is what „refused" looks like, so it is the address that
         says the profile opened. */
      expect(router.state.location.pathname).toContain(stillAMember)
    } finally {
      stop()
    }
  })

  it('is not there for a member the answer leaves out', async () => {
    /* The other state of the same axis, and the reason the first case is not just
       „every profile opens": a member whose fee has run out is not in the answer, and
       the portal has to say the same thing about them as about a number nobody has
       (PDL P23). Measured on somebody who IS in the generated file, so a screen that
       went back to reading the file instead of the answer would draw them. */
    const { stop } = answering(membersTheServerAnswers(), '/api/competitors')

    try {
      const gone = lapsed[0] ?? ''

      expect(gone).not.toBe('')

      /* The home page, and not a page saying the profile is missing: an address that
         leads nowhere and an address somebody is hiding behind answer the same way
         (PDL P23, 06.09.2026). Read off the address, because the name of the portal
         is written on every screen. */
      const { router } = renderAt(`/sr/takmicar/${gone}`)

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/sr')
      })
    } finally {
      stop()
    }
  })
})

describe('a member freed of the fee, on the answer the server gives', () => {
  /* **THE ONE SCREEN THAT ASKS FOR MONEY, MEASURED AGAINST THE ANSWER A MEMBER REALLY
     GETS.** The owner's sentence has two halves and one answer keeps each: „Clan vidi
     SVOJ osnov clanstva; tudj ne vidi niko osim administracije" (20.09.2026).
     `/api/competitors` keeps the second by asking whether the CALLER is the
     administration and never whether the row is his, so it withholds the field from a
     member about himself; `/api/me` keeps the first, on one row, and that row is his.

     Read off the public list the field came back nothing for every member, „freed of
     the fee" was false, and this screen opened the renewal panel with a payment slip on
     it: a member who owes the league nothing, asked to pay. Nothing failed, because the
     generated file still carries the field and the whole suite reads that file.

     Both states of the axis, because one of them alone says nothing: a member the
     league has freed is shown no renewal, and a member who pays is shown one. */
  /* **AND THE TWO SOURCES ARE PULLED APART, which is what makes either case able to
     fail.** The generated file carries a basis of its own on every row, and the case
     below puts the OTHER word on the wire, so the screen reading the wrong source draws
     the wrong screen. Written the other way round - the wire agreeing with the file -
     both cases passed with the bug put back, measured 21.09.2026: the same value reached
     the screen either way and the case said nothing at all.

     Taken off the file rather than written here, so a change to the seed moves the case
     with it instead of quietly making the two agree again. */
  const generatedBasis = (memberNumber: string) =>
    String(
      (generated.find((one) => one.memberNumber === memberNumber) ?? {}).membershipBasis ?? '',
    )

  /* A member whose fee stands and whom the file gives NO basis of the season on sale, which since
     18.10.2026 is what a member who has not renewed yet is answered (PDL P8, „Osnov članstva ima
     jedan dom”): it was the per-person word „payment" until that day. */
  const whoPaysInTheFile = String(
    (generated.find((one) => one.membershipBasis === undefined && one.active === true) ?? {})
      .memberNumber ?? '',
  )

  it('is asked for nothing at all, although the list says he pays', async () => {
    /* A member the generated file holds no season for, told by the answer that he is freed of
       the season on sale, which on 1 November 2026 is 2027. */
    expect(generatedBasis(whoPaysInTheFile)).toBe('')
    expect(whoPaysInTheFile).not.toBe('')

    const { stop } = meAnswering({
      memberNumber: whoPaysInTheFile,
      membershipBasis: 'feeExempt',
      membershipSeason: 2027,
    })

    try {
      renderAt('/sr/moja-clanarina', 'competitor', whoPaysInTheFile, undefined, '2026-11-01')

      expect(
        await screen.findByText(/Oslobođen si plaćanja članarine za sezonu \d{4}, odlukom/),
      ).toBeVisible()
      /* **AND NO WAY TO PAY ANYWHERE ON THE SCREEN, which is the harm rather than the
         sentence.** A slip, a code and an amount are what a member acts on, and a member
         freed of the fee was being shown all three. The renewal panel itself stays, and
         says there is nothing to pay: that is the portal answering the question rather
         than hiding it. */
      expect(screen.getByText(/Članarina za sezonu 2027 je izmirena/)).toBeVisible()
      expect(screen.queryByRole('heading', { name: 'Uplatnica' })).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Kartica' })).not.toBeInTheDocument()
    } finally {
      stop()
    }
  })

  it('is asked to pay although the list says he is freed', async () => {
    /* The other state, off the same field and the same door, and with the two sources
       crossed the other way: the file calls this one freed. Without this case „nobody is
       asked to pay" would read exactly like „the screen is right". */
    expect(generatedBasis(stillAMember)).toBe('feeExempt')

    const { stop } = meAnswering({ memberNumber: stillAMember, membershipBasis: 'payment' })
    /* And the route that says what he sends, which is asked only where a slip is drawn. */
    const owes = invoiceAsServed(anInvoice(2027, 'RSD'))

    try {
      renderAt('/sr/moja-clanarina', 'competitor', stillAMember, undefined, '2026-11-01')

      expect(await screen.findByRole('heading', { name: 'Uplatnica' })).toBeVisible()
      expect(screen.queryByText(/Oslobođen si plaćanja/)).not.toBeInTheDocument()
    } finally {
      owes.stop()
      stop()
    }
  })
})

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

describe('the referral link, on the answer the server gives', () => {
  it('carries no code where the answer carried none, rather than the word undefined', async () => {
    /* **THIS ASKED `/api/competitors` UNTIL 25.09.2026 AND ASKS `/api/me` NOW, which is
       the whole of what P26a moved.** The link was answered on the caller's OWN row of
       the public list and this case took it off that row to see what the screen drew.

       The owner took it off that list altogether: it ends `AMemberIsActive`, so a member
       whose fee has LAPSED had no row there and was answered no link - and he is the man
       V24 section 6 promises it to, on exactly this page, which is the page he opens to
       renew.

       **The state being measured has not moved with it, and there are still three ways
       into it:** an account that races for nobody, a person registered who has not been
       given a number, and a server saying something this portal does not read. In all
       three the session holds null, and the address under the sentence would read
       „…?preporuka=undefined" - a link a reader would copy and send on.

       Until 25.10.2026 what was drawn instead was the address with nothing after the sign. Since
       the code is in the path that nothing would be the registration page itself, a link that
       works and credits nobody, so no box to copy is drawn at all (owner, 25.10.2026). Waited for
       through the sentence above the box, which comes off the price list and is drawn in the same
       pass, so „not drawn yet" cannot pass for „not drawn". */
    const { stop } = meAnswering({ memberNumber: stillAMember, membershipBasis: 'payment' })

    try {
      renderAt('/sr/moja-clanarina', 'competitor', stillAMember)

      expect(await screen.findByText(/^Za svakog ko se učlani preko tvog linka/)).toBeVisible()
      expect(screen.queryByRole('button', { name: 'Kopiraj link za preporuku' })).not.toBeInTheDocument()
      expect(screen.queryByText(/registracija/)).not.toBeInTheDocument()
      expect(screen.queryByText(/undefined/)).not.toBeInTheDocument()
    } finally {
      stop()
    }
  })

  it('carries the code the answer gave, and not one off the public list', async () => {
    /* **THE OTHER HALF OF THE SAME AXIS, and it is the one that says which DOOR the
       screen is reading.** Without it the case above is satisfied by a screen that draws
       an empty link always, and by a screen that went on reading the public list - which
       is where the code lived until 25.09.2026 and where every generated row still
       carries one.

       So the two sources are pulled apart rather than left to agree: the wire says a code
       that is in the generated file NOWHERE, and the case asserts that what is drawn is
       the wire's. A screen reading the old door draws the file's code for this member and
       fails here; one reading no door at all draws nothing and fails here. */
    const onTheWire = 'aaaaaaaaaaaaaaaa'

    expect(
      generated.map((one) => one.referralCode),
      'the generated file already carries this code, so the wire and the file agree and'
        + ' this case cannot tell which of the two the screen read',
    ).not.toContain(onTheWire)

    const { stop } = meAnswering({
      memberNumber: stillAMember,
      membershipBasis: 'payment',
      referralCode: onTheWire,
      referredCount: 3,
    })

    try {
      renderAt('/sr/moja-clanarina', 'competitor', stillAMember)

      /* Matched as a fragment, because what the page draws is the WHOLE address the
         origin gives it (`app/head.ts`, `addressOf`), and this case is about the code
         in the path rather than about where the portal lives. */
      expect(await theLinkDrawn()).toMatch(new RegExp(`/sr/registracija/${onTheWire}$`))
      /* AND THE COUNT ON THE SAME WIRE IS NOT A BALANCE ANY MORE (22.10.2026). Three
         referrals at six hundred dinars would be 1.800, which is what this line drew when
         it multiplied the count; the balance is the book's (`balanceFromTheBook.test.tsx`)
         and the book is not asked here, so nothing is drawn. */
      expect(screen.queryByText('1.800 RSD')).not.toBeInTheDocument()
    } finally {
      stop()
    }
  })

  it('is the English pair on the English page', async () => {
    /* PDL, 22.10.2026: „balkanskatrkackaliga.net/sr/registracija/413f1023555bd1be (i engleski par)".
       The member's own page in English shares the English registration page, so the language is
       the page's and not a fixed one. */
    const { stop } = meAnswering({
      memberNumber: stillAMember,
      membershipBasis: 'payment',
      referralCode: 'aaaaaaaaaaaaaaaa',
    })

    try {
      renderAt('/en/moja-clanarina', 'competitor', stillAMember)

      expect(await theLinkDrawn('Copy the referral link')).toMatch(/\/en\/registracija\/aaaaaaaaaaaaaaaa$/)
    } finally {
      stop()
    }
  })

  it.each([
    ['an ampersand and a hash in it', 'a&b=c#d'],
    ['capitals, which the schema refuses', '7F07B38FF7EE7543'],
    ['a space and a percent sign in it', '7f07b38f 7ee754%'],
  ])('draws no code for a code with %s, and never the text it carried', async (_what, sent) => {
    /* **THE ADDRESS IS WHAT THE FINDING WAS ABOUT, SO IT IS ASKED ON THE PAGE AND NOT ONLY ON
       THE READER** (PENDING 227, part b; the reader's own rows are in `session/theServer.test.ts`).
       The link is there to be copied and sent on, and it used to be built from whatever string the
       answer carried: a code with an ampersand and a hash in it was drawn as „…?preporuka=a&b=c#d",
       which is an address with another parameter and a fragment in place of a code. The reader
       believes only what the schema holds now, so such a code is „I was not told", and the page
       draws what it draws for that: since 25.10.2026, no link at all.

       **Nothing is encoded where the address is built, and this is the case that makes that safe**:
       the alphabet of a code has no character an address spells differently, and what keeps a
       character that has one from arriving is the question the reader asks, not a second one asked
       by the page. Three codes that differ in the way that matters - a character an address
       spells differently, a code refused for its capitals alone, and one with a space and a percent
       sign - so a reader that gave up any one of them is found on the page as well as in its table.

       And the text that was sent is asked to be NOWHERE on the page, because „no link" is also
       satisfied by a page that prints the code somewhere else. */
    const { stop } = meAnswering({
      memberNumber: stillAMember,
      membershipBasis: 'payment',
      referralCode: sent,
    })

    try {
      renderAt('/sr/moja-clanarina', 'competitor', stillAMember)

      /* Waited for through the sentence drawn in the same pass as the link would be. */
      expect(await screen.findByText(/^Za svakog ko se učlani preko tvog linka/)).toBeVisible()
      expect(screen.queryByRole('button', { name: 'Kopiraj link za preporuku' })).not.toBeInTheDocument()
      expect(document.body.textContent ?? '', 'the code the answer carried, written on the page').not.toContain(
        sent,
      )
    } finally {
      stop()
    }
  })
})

describe('the balance, on a count the server gives', () => {
  it.each([
    ['a count below nought', -3, '-1.800 RSD'],
    ['a count of three', 3, '1.800 RSD'],
  ])('is not worked out of %s', async (_what, counted, sum) => {
    /* **THIS WAS A CASE ABOUT A SUM BELOW NOUGHT UNTIL 22.10.2026** (PENDING 227): the screen
       multiplied the count by the price of a referral, so minus three at six hundred dinars was
       „-1.800 RSD", printed as what a member is owed. The reader still believes only a whole
       number of nought or more (`session/theServer.ts`, `wholeIn`; its own cases are in
       `session/theServer.test.ts`), but the screen no longer draws a sum of the count at all:
       the balance is the book's, so no count, in range or out of it, is multiplied into a line.
       Kept as a case on the page rather than deleted, because the fault it guarded (a sum drawn
       out of a count) is exactly the one that would come back by reading the count again. */
    const { stop } = meAnswering({
      memberNumber: stillAMember,
      membershipBasis: 'payment',
      referralCode: 'aaaaaaaaaaaaaaaa',
      referredCount: counted,
    })

    try {
      renderAt('/sr/moja-clanarina', 'competitor', stillAMember)

      /* Waited for through the address under the sentence, which comes off the same answer, so „nothing
         is drawn about a balance yet" cannot pass for „the sum is not drawn". */
      expect(await theLinkDrawn()).toMatch(/\/sr\/registracija\/aaaaaaaaaaaaaaaa$/)
      expect(screen.queryByText(sum)).not.toBeInTheDocument()
    } finally {
      stop()
    }
  })
})

describe('a racing pair, on the answer the server gives', () => {
  it('says which season it is for, and asks the answer for no day', { timeout: SLOW }, async () => {
    /* The day a pair was made „se ne prikazuje nikome" (owner, 13.09.2026) and
       `/api/pairs` does not answer it, so a screen that drew it would print
       „Invalid Date" over every pair on the portal. Answered without it here, which
       the generated file cannot do because it still carries one. */
    /* A season that has not been run yet, read on a day inside the one before it: a
       pair of a season already over is history and this line does not draw one at all
       (`member/MyRacingPairs.tsx`), so a pair of 2019 read on today's date would be measuring
       nothing. Read on „Moja članarina” since 18.10.2026, where the season is said beside the
       pair (PDL P11: the line under the name on the profile carries no season). */
    const pairs = [{ id: 1, season: 2027, memberNumbers: [stillAMember, '000009'] }]
    const { stop } = answering(pairs, '/api/pairs')

    try {
      renderAt('/sr/moja-clanarina', 'competitor', stillAMember, undefined, '2026-11-01')

      const said = await screen.findByText('Za sezonu 2027.', {}, { timeout: SLOW / 2 })

      expect(said).toBeVisible()

      /* **ASKED AS A PROPERTY OF THE WHOLE LINE, not as a list of days to refuse.**
         Written as „it does not say 20. 11. 2026" the case passed while the line carried
         any OTHER day, which is what a portal reading a field the answer has not got
         would draw: `undefined` through a formatter is „Invalid Date", and `undefined`
         through none is nothing at all. So what is read is the line, whole, and what is
         refused is anything shaped like a day - digits with dots between them, which is
         how every date on this portal is written (`i18n/format.ts`, sr-Latn).

         The season is a number too, and it survives: it has no dots. */
      const line = must(said.closest('p'), 'the line the pair is said on').textContent ?? ''

      expect(line).toContain('Za sezonu 2027.')
      expect(line).not.toMatch(/\d{1,2}\.\s*\d{1,2}\./)
      expect(line).not.toContain('Invalid Date')
    } finally {
      stop()
    }
  })
})

/**
 * THE QUEUE AS `/api/verification` REALLY ANSWERS IT, out of the generated file.
 *
 * **Why this one had nothing and had to get something, which is measured and not
 * argued.** Every case that draws a moderation screen is answered out of
 * `public/mock/verification.json` by `test/setup.ts`, and that file carries all
 * FIFTEEN names a card is drawn by (seventeen until PDL P10a, 22.09.2026 took
 * `currentDate` and `proposedDate` off every row with the schedule tab). The answer
 * carries twelve: the six that have no
 * home in the schema are filled in on this side (`pages/admin/pending.ts`), the key is a
 * number rather than text, and the member number may be nothing at all. So no case on the
 * portal had ever walked a queue screen through the world the server really makes, and it
 * showed: `pages/admin/pending.ts` put back to the day before this increment left all 944
 * cases green and `npm run build` at nought, although it is the whole of the half that
 * makes the answer readable.
 *
 * **Reduced by the KEYS of the record the server declares and never by a list of names
 * to take away** (`test/theAnswer.ts`), which is the same floor `membersTheServerAnswers`
 * stands on above and for the same reason: a list written here is a second home for the
 * shape, and it is the home that goes short.
 *
 * **What it claims, said exactly, because it is not everything.** The set of field NAMES
 * a row carries, and the two whose SORT differs. The VALUES beside them are the file's:
 * where the server's value differs by tab - the town it answers on two tabs and not on
 * six, the key of the team a change is about - that is measured on the side that decides
 * it (`VerificationApiTest`), and saying it twice would be two homes for one fact.
 */
function queueAsServed(): Record<string, unknown>[] {
  const file: Record<string, unknown>[] = JSON.parse(
    readFileSync(join(process.cwd(), 'src/test/mock/verification.json'), 'utf-8'),
  )

  return file.map((row, nth) => ({
    ...asAnswered(row, aWaitingItem),
    /* `verification.id` is a `bigserial` and the file's are text slugs, which is the
       first of the two differences of sort the portal's own type writes out. */
    id: nth + 1,
    /* And the second: the server answers nothing where there is no member number to
       give, and the file spells the same state as an empty string. */
    memberNumber: row.memberNumber === '' ? null : row.memberNumber,
    /* The key of the row in `photo`, which the portal does not read and the answer
       carries. Nothing here, because ADL A60 keeps a picture that is waiting for a
       decision out of every address the portal could ask for it at. */
    photoId: null,
  }))
}

/** One card off a queue screen, by something only that card says. */
/** The window of the comments that wait on this event, opened from the work list of the screen „Događaji”. */
async function commentsOf(event: string): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^Komentari na čekanju: ${event}, `) }))

  return screen.findByRole('dialog', { name: `Komentari na čekanju: ${event}` })
}

function cardSaying(waiting: HTMLElement, said: string): HTMLElement {
  return must(
    within(waiting)
      .getAllByRole('listitem')
      .find((one) => (one.textContent ?? '').includes(said)),
    `the card that says ${said}`,
  )
}

describe('a queue of things waiting, on the answer the server gives', () => {
  /* **THE FLOOR UNDER THE ANSWER THE CASES BELOW ARE FED, and it is the one this
     resource never had.** `servedShape.test.ts` holds the declared record against the
     generated file and prints the six the server has nowhere to read; this holds what
     really goes to a screen against that same record. Written as a comparison of the two
     key sets rather than as six names, so a seventh name leaving the answer - or one of
     the six quietly coming back - is red here on the day it happens. */
  it('carries the names the queue item declares, and not one more', () => {
    const served = must(queueAsServed()[0], 'a first item of the answer')

    expect(Object.keys(served).sort()).toEqual(Object.keys(aWaitingItem).sort())
  })

  it('draws no frame where the answer carries no picture', async () => {
    /* **WHY THIS STILL STANDS AFTER 27.09.2026, WHEN THE DRAWING IT WATCHED WAS REMOVED.**
       It was written against a card that asked `one.picture !== ''` before drawing a frame,
       and it held `ABSENT.picture` being the empty string: set to any file name at all, the
       card drew a frame around nothing and only this case said so, because every row of the
       generated file carries `picture: ""` of its own and the fill-in had nothing to do.
     *
       That frame is gone (`admin/PendingQueue.tsx`, where the comment in its place says what
       the branch bringing the picture owes). So what this asserted is now true BY
       CONSTRUCTION, and a case that cannot fail is worth nothing - except that this one can,
       and against exactly the mutation that matters: **a frame drawn again without being
       fed.** The branch that serves the picture out has to put the drawing back, and the day
       it does, it meets this case first and has to make the answer carry a picture before it
       goes green. That is the whole reason it is kept rather than deleted with the block. */
    const { stop } = answering(queueAsServed(), '/api/verification')

    try {
      renderAt(`/sr/${THE_WINDOW}`, 'superadmin')

      const waiting = await screen.findByRole('list', { name: /Čeka/ })
      const card = cardSaying(waiting, 'profilna-sa-maratona.jpg')

      /* The file name is what a moderator reads and it is still there, so „nothing is
         drawn" cannot pass for „the card is not on the screen". */
      expect(within(card).getByText('profilna-sa-maratona.jpg')).toBeVisible()
      expect(
        within(card).queryByRole('img', { name: /Slika koju je poslao/ }),
      ).not.toBeInTheDocument()
    } finally {
      stop()
    }
  })

  /* A CASE STOOD HERE ABOUT THE ADDRESS ON A PAYMENTS ROW, and both halves of what it held
   * have moved rather than gone (27.09.2026).
   *
   * It read the payments tab off `GET /api/verification` and held that the row carried no
   * address - `account.email` being the one of the six missing fields that is a DECISION rather
   * than a missing column - and that the town beside it was drawn. The screen does not read that
   * answer at all any more: the tab is a derived list off `GET /api/payments`, which serves five
   * fields and no address, so what was a decision waiting to be taken is now simply not served.
   *
   * Both halves are measured in `pages/admin/adminPayments.test.tsx`: nothing shaped like an
   * address anywhere on the screen, and the town in its own cell on every row, with the reason
   * it is there at all rewritten - it separates two people of one name, and no longer has
   * anything to do with how somebody pays.
   */
  it('says a waiting comment carries no marks where the member gave none', async () => {
    /* **The three marks of a comment answer for real now, off `comment_submission`**
       (ADL A64 A1, 22.09.2026); until then `verification` had no column for a mark and
       no pointer to one, and this case measured that every comment arrived as the
       portal's own „nobody has marked this" - `NO_RATING` - whether the member had
       rated it or not. `ver-kom-4` (`Resolution Run`, Borivoje Jovanović) is genuinely
       nought on all three in the generated file, which is what a comment predating the
       ratings looks like (V7), so this case still holds - now measuring the SERVER'S
       nought and not a fill-in this side invented. The card has to say so in the same
       words the event page uses, because two screens showing one record must not answer
       „Bez ocene" and „0,0" to the same question.

       The next case below is the other half: a comment that IS rated has to show what
       it was rated, not nought either. */
    const { stop } = answering(queueAsServed(), '/api/verification')

    try {
      /* In the window of the comments of its event on the screen „Događaji”, since phase 4 of that screen. */
      renderAt(THE_COMMENTS_WAITING, 'superadmin')

      const card = cardSaying(await commentsOf('Resolution Run'), 'Trčao sam ovo tri godine zaredom')

      expect(within(card).getByText('Bez ocene')).toBeVisible()
    } finally {
      stop()
    }
  })

  it('shows the marks a member actually gave, on the comment they belong to', async () => {
    /* **THE OTHER STATE OF THE SAME AXIS, and the one no case held before 22.09.2026.**
       Every comment used to arrive nought on all three marks regardless of what the
       member wrote, so a fixture where the only comment sampled was genuinely unrated -
       `ver-kom-4` above - could not tell a server that fills in real marks from one that
       fills in nothing at all. `ver-kom-1` (`Južni pripravnički FG maraton`, Nemanja
       Cvetković) is rated 5/4/5 in the generated file and always has been; this is the
       first case to read it as a rating rather than as a nought to discard. */
    const { stop } = answering(queueAsServed(), '/api/verification')

    try {
      renderAt(THE_COMMENTS_WAITING, 'superadmin')

      const card = cardSaying(await commentsOf('Južni pripravnički FG maraton'), 'Organizacija na nivou')

      expect(within(card).queryByText('Bez ocene')).not.toBeInTheDocument()
      expect(within(card).getByRole('img', { name: 'Organizacija: 5 od 5' })).toBeInTheDocument()
      expect(
        within(card).getByRole('img', { name: 'Vrednost za novac: 4 od 5' }),
      ).toBeInTheDocument()
      expect(within(card).getByRole('img', { name: 'Ambijent: 5 od 5' })).toBeInTheDocument()
      /* (5 + 4 + 5) / 3 rounded to one decimal, in the portal's own words for a number
         (`i18n/format.ts`, sr-Latn comma). */
      expect(within(card).getByText('4,7')).toBeVisible()
    } finally {
      stop()
    }
  })
})

/** Every team as a signed in MEMBER is answered one: no seat at all, and a yes or a
 *  no about his own. Built out of the generated file rather than written here, so the
 *  rosters and the seats stay the portal's own. */
function teamsAsAMemberIsAnswered(
  reader: string,
  administers: (seat: unknown, slug: unknown) => boolean = (seat) => seat === reader,
): Record<string, unknown>[] {
  const file: Record<string, unknown>[] = JSON.parse(
    readFileSync(join(process.cwd(), 'src/test/mock/teams.json'), 'utf-8'),
  )

  /* Both fields, as `TeamApi` answers every member: the SEAT and the RIGHT. They agree unless a case
     says otherwise through `administers`. */
  return file.map(({ organizerMemberNumber: seat, ...rest }) => ({
    ...rest,
    foundedByMe: seat === reader,
    administeredByMe: administers(seat, rest.slug),
  }))
}

describe('the controls of a team, on the answer a member is given', () => {
  it('refuses the edit screen to a member who founded nothing', async () => {
    /* **MEASURED ON THE PORTAL'S OWN DATA, AND THIS IS THE HOLE THIS ROUND CLOSED.**
       One team's seat names a member who joined it later than another member did. Read
       through „who administers this team, compared with me", the second member was
       handed the whole edit screen - and with it the way to change the team, to delete
       it, and to decide who joins - because a member is not told who sits in the seat
       and the comparison fell through to „whoever has been here longest".

       The answer here is the one a member really gets: no seat on any team, and
       `foundedByMe` false on all of them. */
    const { stop } = answering(teamsAsAMemberIsAnswered('000011'), '/api/teams')

    try {
      const { router } = renderAt('/sr/tim/nisavski-maraton-klub/izmena', 'competitor', '000011')

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/sr')
      })

      expect(screen.queryByRole('heading', { name: 'Izmena tima' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Pošalji izmenu/ })).not.toBeInTheDocument()
    } finally {
      stop()
    }
  })

  it('opens it for a member who leads by the rule and founded nothing', async () => {
    /* The right and the seat disagree: 000011 is told `foundedByMe` false beside `administeredByMe`
       true on this team (the founder left it and the rule gave it to him, PDL 21.09.2026, R2), and the
       screen asks the second. Read off the first he was sent to the front page. */
    const { stop } = answering(
      teamsAsAMemberIsAnswered('000011', (_seat, slug) => slug === 'nisavski-maraton-klub'),
      '/api/teams',
    )

    try {
      renderAt('/sr/tim/nisavski-maraton-klub/izmena', 'competitor', '000011')

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Izmena tima' }),
      ).toBeVisible()
    } finally {
      stop()
    }
  })

  it('draws „Izmeni" on the page of a team for a member who leads by the rule and founded nothing', async () => {
    /* The buttons of the team's own page ask the same field as the screen they open (PENDING S-k2-1). */
    const { stop } = answering(
      teamsAsAMemberIsAnswered('000011', (_seat, slug) => slug === 'nisavski-maraton-klub'),
      '/api/teams',
    )

    try {
      renderAt('/sr/tim/nisavski-maraton-klub', 'competitor', '000011')

      expect(await screen.findByRole('link', { name: 'Izmeni' })).toBeVisible()
    } finally {
      stop()
    }
  })

  it('draws no „Izmeni" on the page of a team for the founder the rule does not lead by', async () => {
    const { stop } = answering(
      teamsAsAMemberIsAnswered('000005', () => false),
      '/api/teams',
    )

    try {
      renderAt('/sr/tim/nisavski-maraton-klub', 'competitor', '000005')

      expect(await screen.findByRole('heading', { level: 1, name: 'Nišavski maraton klub' })).toBeVisible()
      expect(screen.queryByRole('link', { name: 'Izmeni' })).not.toBeInTheDocument()
    } finally {
      stop()
    }
  })

  it('refuses it to the founder whose seat has been given to somebody else', async () => {
    /* The other direction of the same disagreement: 000005 holds the seat by the file and is told he
       does not administer the team. */
    const { stop } = answering(
      teamsAsAMemberIsAnswered('000005', () => false),
      '/api/teams',
    )

    try {
      const { router } = renderAt('/sr/tim/nisavski-maraton-klub/izmena', 'competitor', '000005')

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/sr')
      })

      expect(screen.queryByRole('heading', { name: 'Izmena tima' })).not.toBeInTheDocument()
    } finally {
      stop()
    }
  })

  it('opens it for the member whose seat it is, so the refusal is not of everybody', async () => {
    /* The other side of the same answer, and the reason the case above says something:
       `foundedByMe` true opens the screen. Without this, „nobody may edit" would read
       exactly like „the guard is right". */
    const { stop } = answering(teamsAsAMemberIsAnswered('000005'), '/api/teams')

    try {
      renderAt('/sr/tim/nisavski-maraton-klub/izmena', 'competitor', '000005')

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Izmena tima' }),
      ).toBeVisible()
    } finally {
      stop()
    }
  })
})

describe('who administers a team, on the answer a member is given', () => {
  /* A member is never told who sits in a team's seat: the number leaves to the
     administration alone, and what a member gets instead is whether the seat is his
     (`TeamApi`, P-javno 13.09.2026). These are asked of `teamAdminOf` directly rather
     than through a screen, because what is being measured is which FIELD the answer
     is read off, and the two fields never arrive together. */
  const team = (fields: Partial<Team>): Team => ({
    id: 1,
    slug: 'dunav',
    name: 'Dunav',
    city: 'Novi Sad',
    country: 'RS',
    bio: '',
    logo: null,
    smallLogo: null,
    crop: null,
    alsoInTheTeam: [],
    ...fields,
  })

  const member = (memberNumber: string, teamSince: number): Competitor => ({
    memberNumber,
    firstName: 'Ime',
    lastName: 'Prezime',
    gender: 'M',
    city: 'Novi Sad',
    country: 'RS',
    category: { season: 2027, ageBand: '25-39', beginner: false },
    categories: [{ season: 2027, ageBand: '25-39', beginner: false }],
    firstSeason: 2019,
    teamId: 1,
    teamSince,
    profileHidden: false,
    birthdayShown: 'none',
    birthday: null,
    photo: null,
    smallPhoto: null,
    crop: null,
    bio: '',
  })

  it('is the reader the answer says administers it, read off administeredByMe where no seat is answered', () => {
    /* The reader is NOT the longest-serving member here, which is what makes this
       case about the field rather than about the fallback: read off
       `organizerMemberNumber`, which this answer has not got, the standing rule would
       hand the team to 000002. */
    expect(
      readerAdministers(
        team({ foundedByMe: true, administeredByMe: true }),
        [member('000001', 2019), member('000002', 2017)],
        '000001',
      ),
    ).toBe(true)
  })

  it('is the member who leads by the rule and did not found it', () => {
    /* THE SEAT AND THE RIGHT DISAGREE, in the direction this was wrong in until 20.12.2026
       (PENDING S-k2-1): `foundedByMe` false and `administeredByMe` true. Read off the seat this was a
       no, and the member who leads by R2 had no button on the page of his own team. */
    expect(
      readerAdministers(
        team({ foundedByMe: false, administeredByMe: true }),
        [member('000001', 2019), member('000002', 2017)],
        '000001',
      ),
    ).toBe(true)
  })

  it('is not the founder whose seat holds him and who the rule does not lead by', () => {
    /* The other direction: `foundedByMe` true and `administeredByMe` false, a founder whose seat
       was given to somebody else. */
    expect(
      readerAdministers(
        team({ foundedByMe: true, administeredByMe: false }),
        [member('000001', 2017), member('000002', 2019)],
        '000001',
      ),
    ).toBe(false)
  })

  it('is not the reader where the answer says they do not administer it', () => {
    /* False and absent are two sentences and this is the first: somebody is asking,
       and the right is not theirs. */
    expect(
      readerAdministers(
        team({ foundedByMe: false, administeredByMe: false }),
        [member('000001', 2019), member('000002', 2017)],
        '000001',
      ),
    ).toBe(false)
  })

  it('is STILL not the reader where the standing rule would have taken them', () => {
    /* **THE OTHER STATE OF THE SAME AXIS, AND THE ONE THIS WAS WRONG ABOUT UNTIL
       21.09.2026.** The case above is a setup where the standing rule refuses the
       reader anyway, so it passed with the hole wide open. Here the reader IS the
       longest-serving member, so the old reading - the seat the member is not told
       about, falling through to that rule - handed him the team, its deletion and its
       applications. `false` is a definite no: it does not say whether the seat is
       empty, and the rule may not be reached for it. */
    expect(
      readerAdministers(
        team({ foundedByMe: false, administeredByMe: false }),
        [member('000001', 2017), member('000002', 2019)],
        '000001',
      ),
    ).toBe(false)
  })

  it('is nobody at all where nobody is asking', () => {
    /* A visitor is answered neither field and draws no control this decides. */
    expect(
      readerAdministers(team({}), [member('000001', 2019)], null),
    ).toBe(false)
  })

  it('reads the seat itself where the administration is the one asking', () => {
    /* The other half of the same function, and the reason it takes both: the
       administration is answered the number and no `foundedByMe` at all, and it may
       ask about anybody rather than only about itself. */
    expect(
      teamAdminOf(team({ organizerMemberNumber: '000001' }), [
        member('000001', 2019),
        member('000002', 2017),
      ]),
    ).toBe('000001')
  })

  it('answers the standing rule for a seat nobody holds', () => {
    /* The empty string is „nobody holds this seat" and is the administration's
       answer for a team whose founder has gone (`TeamApi`, four states). It matches
       no member number, so the rule below it answers, and this is the state the
       whole fallback exists for. */
    expect(
      teamAdminOf(team({ organizerMemberNumber: '' }), [
        member('000001', 2019),
        member('000002', 2017),
      ]),
    ).toBe('000002')
  })

  it('answers the standing rule for a seat held by somebody with no number', () => {
    /* JSON null is the fourth state: somebody holds it and there is no member number
       to give. A row in `competitor` may have none since V16, and nothing keeps such
       a row out of a seat. */
    expect(
      teamAdminOf(team({ organizerMemberNumber: null }), [
        member('000001', 2019),
        member('000002', 2017),
      ]),
    ).toBe('000002')
  })
})
