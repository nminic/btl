import { render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { arrivedResource, loadResource } from '../data/client'
import { isResource, serverThat } from '../test/serverAnswers'
import { setupUser } from '../test/user'
import { SessionProvider } from './SessionProvider'
import { readerOf } from './theCachesFollowTheReader'
import type { RosterTaskKind } from '../data/types'
import {
  rememberedRosterAddress,
  rememberedRosterChoice,
  rememberedRosterTerm,
  rememberRosterAddress,
  rememberRosterChoice,
  rememberRosterTerm,
  type RosterChoice,
} from './theRosterChoiceOfTheReader'
import { useSession } from './useSession'

/**
 * THE TWO CACHES THAT ANSWER DIFFERENTLY TO DIFFERENT READERS, AND THE MOMENT THEY ARE
 * THROWN AWAY.
 *
 * <p><b>Asked of the cache itself and not of a screen</b>: the cases that draw a team, a roster
 * and a control are `pages/signingInAndOutInPlace.test.tsx`, and they measure what a reader
 * SEES. These measure the one thing underneath, which is whether `competitors` and `teams`
 * are still held at the moment a case looks, so a mutation of the rule fails here by name
 * before it fails there by symptom.
 *
 * <p><b>Six names are warmed and only five may go</b>, because „all were dropped" is
 * satisfied by a rule that empties the whole cache, and that is a request more for every
 * screen of every visit for nothing. `events` is the one that must stay.
 *
 * <p><b>`verification` is the fifth that goes, since PENDING 28771</b>: the queues a moderator may
 * work in are answered to HIM (`VerificationApi`, through `WhatHeMayDo`), so the list one
 * moderator was answered may not be found by the next reader of the visit.
 *
 * <p><b>`comments` is the fourth that goes, since 03.10.2026</b>: every comment of every event is
 * answered to an active member and to the administration and refused to anybody else signed in
 * (PDL P6, 03.10.2026, „Komentare vide aktivni članovi i administracija, isto kao najava
 * dolaska"), so a list a member was answered may not be found by the next reader of the visit.
 */

const A_MEMBER = {
  account: 7,
  memberNumber: '000101',
  country: null,
  firstSeason: null,
  teamId: null,
  membershipBasis: null,
  membershipSeason: null,
  referralCode: null,
  referredCount: null,
  hasARecord: true,
  feeStands: null,
}

/* Another PERSON and not another record of the same one: a different account AND a different
   number, which is the only thing the portal can see change when somebody else signs in. */
const ANOTHER_MEMBER = { ...A_MEMBER, account: 8, memberNumber: '000102' }

/* No number, which is what a moderator and a superadmin are permanently (PDL P21). */
const A_MODERATOR = { ...A_MEMBER, account: 9, memberNumber: null, hasARecord: false }

/* Registered and not paid, which is the third way of being signed in without a number and the
   first one with a record behind it (PDL P8, „Šta sme neplaćen član", 10.10.2026): the caches
   follow an account for him exactly as they do for a moderator, and the header says he is a
   different kind of account. */
const A_NEWCOMER = { ...A_MEMBER, account: 10, memberNumber: null }

/* A member whose fee has lapsed: the same number, and a plain no on the flag. The reader is the
   same person as `A_MEMBER` and the answer says one thing more about him. */
const A_LAPSED_MEMBER = { ...A_MEMBER, feeStands: false }

/* A number and no record behind it, which no server sends and the provider has to answer all the
   same: the number is what makes somebody a member, and a record that is not there cannot
   unmake one. */
const A_NUMBER_ALONE = { ...A_MEMBER, hasARecord: false }

/* The same member told again, with something about him changed: what `Membership` does after
   he leaves a team. The reader is the same and what the answer says about him is not. */
const THE_SAME_MEMBER_AGAIN = { ...A_MEMBER, teamId: 41 }

/* Who the header would say is signed in, beside who the caches follow: the two are worked out from
   the same two facts and the same order in two places, and the case at the bottom ties them. */
function WhoIsAsking() {
  const { signedIn, memberNumber, account } = useSession()

  return <output aria-label="who is signed in">{JSON.stringify({ signedIn, reader: readerOf(memberNumber, account) })}</output>
}

/**
 * A screen that is mounted by the render a sign in causes, and reads the cache the way every
 * `useResource` does: once, while it renders, and never again.
 *
 * <p>That is the whole of what makes the MOMENT of the drop matter. What a screen reads at its first
 * render is what it holds from then on, so a drop that comes after that render (in an effect, of
 * the provider or of anybody else) is a drop the screen never hears about. The header's
 * `AccountMenu` is exactly this, and the only one on the portal: it exists while somebody is signed
 * in, so it mounts in the render in which the reader changes.
 */
function AScreenThatMountsWithTheSignIn() {
  const [found] = useState(() => ({
    competitors: arrivedResource('competitors') !== undefined,
    teams: arrivedResource('teams') !== undefined,
    verification: arrivedResource('verification') !== undefined,
  }))

  return <output aria-label="what the screen found when it mounted">{JSON.stringify(found)}</output>
}

function Probe() {
  const { theServerAnswered, theServerSignedMeIn, signOut, markRead, signedIn } = useSession()

  return (
    <>
      <WhoIsAsking />
      {signedIn !== null && <AScreenThatMountsWithTheSignIn />}
      <button type="button" onClick={theServerAnswered}>
        server answered nobody
      </button>
      <button
        type="button"
        onClick={() => {
          /* In ONE handler, which is how `useTheServersSession` calls them and what makes them one
             render: the first answer of a returning member, who is both „the server has answered"
             and „somebody is signed in" at once. */
          theServerAnswered()
          theServerSignedMeIn(A_MEMBER)
        }}
      >
        server answered a member
      </button>
      <button type="button" onClick={() => theServerSignedMeIn(A_MEMBER)}>
        member signs in
      </button>
      <button type="button" onClick={() => theServerSignedMeIn(ANOTHER_MEMBER)}>
        another member signs in
      </button>
      <button type="button" onClick={() => theServerSignedMeIn(A_MODERATOR)}>
        moderator signs in
      </button>
      <button type="button" onClick={() => theServerSignedMeIn(THE_SAME_MEMBER_AGAIN)}>
        the same member is told again
      </button>
      <button type="button" onClick={() => theServerSignedMeIn(A_NEWCOMER)}>
        newcomer signs in
      </button>
      <button type="button" onClick={() => theServerSignedMeIn(A_LAPSED_MEMBER)}>
        lapsed member signs in
      </button>
      <button type="button" onClick={() => theServerSignedMeIn(A_NUMBER_ALONE)}>
        a number alone signs in
      </button>
      <button type="button" onClick={signOut}>
        signs out
      </button>
      {/* Marking read a message nobody holds hands the provider a new list all the same, so it
          renders again with the reader exactly as he was (`setGoing` did this until 03.10.2026,
          when the switch it set went to the server). */}
      <button type="button" onClick={() => markRead('nobody holds this one')}>
        something else changes
      </button>
    </>
  )
}

let server: { stop: () => void } | null = null

afterEach(() => {
  server?.stop()
  server = null
})

/** Nine names read and arrived, so there is something for each case to find held or gone. */
async function warm(): Promise<void> {
  server = serverThat((path) =>
    isResource(path)
      ? new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })
      : null,
  )

  await Promise.all([
    loadResource('competitors'),
    loadResource('teams'),
    loadResource('attendance'),
    loadResource('comments'),
    loadResource('verification'),
    loadResource('leagues'),
    loadResource('roster'),
    loadResource('events'),
    loadResource('moderators'),
  ])
}

/** The nine read again, on the server `warm` started, after something has dropped them. */
async function refill(): Promise<void> {
  await Promise.all([
    loadResource('competitors'),
    loadResource('teams'),
    loadResource('attendance'),
    loadResource('comments'),
    loadResource('verification'),
    loadResource('leagues'),
    loadResource('roster'),
    loadResource('events'),
    loadResource('moderators'),
  ])
}

function held() {
  return {
    competitors: arrivedResource('competitors') !== undefined,
    teams: arrivedResource('teams') !== undefined,
    attendance: arrivedResource('attendance') !== undefined,
    comments: arrivedResource('comments') !== undefined,
    verification: arrivedResource('verification') !== undefined,
    leagues: arrivedResource('leagues') !== undefined,
    roster: arrivedResource('roster') !== undefined,
    events: arrivedResource('events') !== undefined,
    moderators: arrivedResource('moderators') !== undefined,
  }
}

const ALL_HELD = {
  competitors: true,
  teams: true,
  attendance: true,
  comments: true,
  verification: true,
  leagues: true,
  roster: true,
  events: true,
  moderators: true,
}
/* Four since 03.10.2026: who is going to an event and every comment on one are answered to an
   active member and to the administration and refused to anybody else, so they are a reader's
   answers like the two before them. Five since PENDING 28771: the queues a moderator may work in
   are answered to him and to nobody else. Six since 09.12.2026: the league of the next season is
   answered to the administration of the leagues alone until 21 November (`LeagueApi`). And the list of
   „Takmičari”, the same to everybody who may read it and personal all the same. */
const THE_READERS_ANSWERS_ARE_GONE = {
  competitors: false,
  teams: false,
  attendance: false,
  comments: false,
  verification: false,
  leagues: false,
  roster: false,
  moderators: false,
  events: true,
}

function visit(initialMemberNumber: string | null = null) {
  render(
    <SessionProvider initialMemberNumber={initialMemberNumber}>
      <Probe />
    </SessionProvider>,
  )

  return setupUser()
}

describe('the first answer of a visit', () => {
  it.each([
    ['nobody (a 401, a server that is not there)', 'server answered nobody'],
    ['a member who comes back with a cookie', 'server answered a member'],
  ])('drops nothing when it names %s', async (_who, button) => {
    /* **Everything the first screen asked for was answered to whoever the cookie names, which is
       the person this answer then names.** Dropped here, each returning member would be sent back
       for `competitors` and `teams` a second time on every visit, to be handed what he already
       holds. The cache is filled BEFORE the answer, which is the order a visit really has. */
    const user = visit()

    await warm()
    await user.click(screen.getByRole('button', { name: button }))

    expect(held()).toEqual(ALL_HELD)
  })

  it('is what registers the reader, so the first CHANGE after it is the one that drops', async () => {
    const user = visit()

    await warm()
    await user.click(screen.getByRole('button', { name: 'server answered nobody' }))
    await user.click(screen.getByRole('button', { name: 'member signs in' }))

    expect(held()).toEqual(THE_READERS_ANSWERS_ARE_GONE)
  })
})

describe('somebody signing in BEFORE the first answer of the visit (PENDING 28766)', () => {
  /* **The visitor the first screen was answered to, and the member who then signs in while
     `GET /api/me` is still out.** The visit began with nobody named and no answer, so the reader
     is not registered yet; registered without a drop, the lists below stay as the visitor was
     answered them. Every other case here answers first, which is the order a quick server gives
     and the one order in which this cannot happen. */
  it.each([
    ['a member', 'member signs in'],
    ['an account that races for nobody', 'moderator signs in'],
  ])('drops what the visitor was answered when %s signs in', async (_who, button) => {
    const user = visit()

    await warm()
    await user.click(screen.getByRole('button', { name: button }))

    expect(held()).toEqual(THE_READERS_ANSWERS_ARE_GONE)
  })

  it('does so in the render that names him, so the screen that mounts with it finds nothing', async () => {
    const user = visit()

    await warm()
    await user.click(screen.getByRole('button', { name: 'member signs in' }))

    expect(screen.getByLabelText('what the screen found when it mounted')).toHaveTextContent(
      JSON.stringify({ competitors: false, teams: false, verification: false }),
    )
  })

  it('is not what a visit rendered as a member does, who is named by its very first render', async () => {
    /* The other end of the case above, and what keeps it from being satisfied by a rule that drops
       whenever somebody is named and the server has not answered: nothing has been seen with
       nobody named, so nobody has signed IN. What is held when that first render happens was asked
       for by this visit, for him. */
    await warm()
    visit('000101')

    expect(held()).toEqual(ALL_HELD)
  })

  it('registers him, so the answer that then names the same member drops nothing more', async () => {
    const user = visit()

    await warm()
    await user.click(screen.getByRole('button', { name: 'member signs in' }))
    /* What the member's own screens then asked for, answered to him. */
    await refill()
    await user.click(screen.getByRole('button', { name: 'server answered a member' }))

    expect(held()).toEqual(ALL_HELD)
  })
})

describe('somebody signing in', () => {
  it('drops competitors and teams, and nothing else', async () => {
    const user = visit()

    await user.click(screen.getByRole('button', { name: 'server answered nobody' }))
    await warm()
    await user.click(screen.getByRole('button', { name: 'member signs in' }))

    expect(held()).toEqual(THE_READERS_ANSWERS_ARE_GONE)
  })

  it('does so for an account the league has given no number, which is a reader of its own', async () => {
    /* A moderator and a superadmin race for nobody, and the administration is answered a shape of
       its own. Read by the member number alone, a moderator signing in behind a visitor is nobody
       changing and nothing is dropped - which this fails by name. */
    const user = visit()

    await user.click(screen.getByRole('button', { name: 'server answered nobody' }))
    await warm()
    await user.click(screen.getByRole('button', { name: 'moderator signs in' }))

    expect(held()).toEqual(THE_READERS_ANSWERS_ARE_GONE)
  })
})

describe('a screen that mounts in the render that changes the reader', () => {
  /* **The guard of the mechanism, and not of an outcome.** Every other case here asks whether the
     two names are held at the moment the case looks, and an effect that dropped them a render later
     would pass all of them: by then it has run. The screen below reads at its FIRST render, so it
     sees only what is already gone when the provider hands over. */
  it('finds nothing of the answers the other reader was given', async () => {
    const user = visit()

    await user.click(screen.getByRole('button', { name: 'server answered nobody' }))
    await warm()
    await user.click(screen.getByRole('button', { name: 'member signs in' }))

    expect(screen.getByLabelText('what the screen found when it mounted')).toHaveTextContent(
      JSON.stringify({ competitors: false, teams: false, verification: false }),
    )
  })

  it('finds what the first screen read, when the render is the first answer of a visit', async () => {
    /* The other end of the case above, and the one that keeps it from being satisfied by a screen
       that cannot see the cache at all: the same screen, mounted by the same kind of render, finds
       both lists where nothing was dropped. */
    const user = visit()

    await warm()
    await user.click(screen.getByRole('button', { name: 'server answered a member' }))

    expect(screen.getByLabelText('what the screen found when it mounted')).toHaveTextContent(
      JSON.stringify({ competitors: true, teams: true, verification: true }),
    )
  })
})

describe('somebody signing out', () => {
  it('drops competitors and teams, and nothing else, because nobody is a reader like any other', async () => {
    const user = visit()

    await user.click(screen.getByRole('button', { name: 'server answered a member' }))
    await warm()
    await user.click(screen.getByRole('button', { name: 'signs out' }))

    expect(held()).toEqual(THE_READERS_ANSWERS_ARE_GONE)
  })

  it('does so for an account that races for nobody as well', async () => {
    const user = visit()

    await user.click(screen.getByRole('button', { name: 'server answered nobody' }))
    await user.click(screen.getByRole('button', { name: 'moderator signs in' }))
    await warm()
    await user.click(screen.getByRole('button', { name: 'signs out' }))

    expect(held()).toEqual(THE_READERS_ANSWERS_ARE_GONE)
  })

  it('does so for a member the portal was TOLD about before the server had answered', async () => {
    /* A case rendered as a member (`renderAt` with a number) names him in the first render, so
       there is a reader before there is an answer. A visit that waited for the answer to know who
       is asking would drop nothing here, and the sign out that follows would leave `competitors`
       and `teams` as he was answered. */
    const user = visit('000101')

    await warm()
    await user.click(screen.getByRole('button', { name: 'signs out' }))

    expect(held()).toEqual(THE_READERS_ANSWERS_ARE_GONE)
  })

  it('and the answer that then names the same member changes nothing', async () => {
    const user = visit('000101')

    await warm()
    await user.click(screen.getByRole('button', { name: 'server answered a member' }))

    expect(held()).toEqual(ALL_HELD)
  })
})

describe('somebody else signing in behind a member', () => {
  it('is a change of reader, whichever of them it is', async () => {
    const user = visit()

    await user.click(screen.getByRole('button', { name: 'server answered a member' }))
    await warm()
    await user.click(screen.getByRole('button', { name: 'another member signs in' }))

    expect(held()).toEqual(THE_READERS_ANSWERS_ARE_GONE)
  })
})

describe('what is not a change of reader', () => {
  it('is the same member being told about himself again', async () => {
    /* `member/Membership.tsx` does this after he leaves a team: `GET /api/me` again, written into
       the session whole. His team changed, and the caches are dropped by the write that did it
       (`member/teamExit.ts`); who is asking did not, and a rule that dropped on every call would
       send every screen back for both lists after each of them. */
    const user = visit()

    await user.click(screen.getByRole('button', { name: 'server answered a member' }))
    await warm()
    await user.click(screen.getByRole('button', { name: 'the same member is told again' }))

    expect(held()).toEqual(ALL_HELD)
  })

  it('is any other change in the session, which renders the provider again', async () => {
    const user = visit()

    await user.click(screen.getByRole('button', { name: 'server answered a member' }))
    await warm()
    await user.click(screen.getByRole('button', { name: 'something else changes' }))

    expect(held()).toEqual(ALL_HELD)
  })
})

describe('who the caches follow and who the header says is signed in', () => {
  /* **Two places work out who is asking from the same two facts, and nothing but this holds them
     together.** `signedIn` says it for the header and the screens behind it, `readerOf` for the caches.
     A member number that wins in one and loses in the other is a header that says one person and a
     cache that was dropped for another. Both ends of each state are named, so a case that reads the
     same wrong thing from both cannot pass. */
  it.each([
    ['nobody', 'server answered nobody', { signedIn: null, reader: null }],
    ['a member, whose account is set as well', 'member signs in', { signedIn: { as: 'member', memberNumber: '000101', feeStands: true }, reader: 'member 000101' }],
    ['an account that races for nobody', 'moderator signs in', { signedIn: { as: 'account', account: 9 }, reader: 'account 9' }],
    /* **THE THREE THAT ARE NEW SINCE 11.10.2026, and each is the wrong answer to one of the others.**
       Somebody who registered and has not paid is neither a member nor an account that races for
       nobody; a member whose fee has lapsed is a member and says so on the arm; and a number with no
       record behind it is a member all the same, because the number is what decides it. */
    ['somebody who registered and has not paid', 'newcomer signs in', { signedIn: { as: 'neverPaid', account: 10 }, reader: 'account 10' }],
    ['a member whose fee has lapsed', 'lapsed member signs in', { signedIn: { as: 'member', memberNumber: '000101', feeStands: false }, reader: 'member 000101' }],
    ['a number with no record behind it', 'a number alone signs in', { signedIn: { as: 'member', memberNumber: '000101', feeStands: true }, reader: 'member 000101' }],
  ])('name the same person for %s', async (_who, button, said) => {
    const user = visit()

    await user.click(screen.getByRole('button', { name: button }))

    expect(screen.getByLabelText('who is signed in')).toHaveTextContent(JSON.stringify(said))
  })
})

describe('what one sign in leaves for the next, in one visit', () => {
  /* **THE ROAD `theServerSignedMeIn` WRITES EVEN WHEN NULL FOR** (the note on that call): `SignIn` can
     be walked to while somebody is signed in, so two people sign in during one visit. The two facts
     the session keeps about the record are the newest of the eight, and the comfortable way to
     write them - only when the answer really has one - is wrong on exactly this road. */
  it('does not give a moderator who signs in behind somebody who has not paid his record', async () => {
    const user = visit()

    await user.click(screen.getByRole('button', { name: 'newcomer signs in' }))
    expect(screen.getByLabelText('who is signed in')).toHaveTextContent('"as":"neverPaid"')

    await user.click(screen.getByRole('button', { name: 'moderator signs in' }))

    expect(screen.getByLabelText('who is signed in')).toHaveTextContent(
      JSON.stringify({ signedIn: { as: 'account', account: 9 }, reader: 'account 9' }),
    )
  })

  it('does not give a member who signs in behind one whose fee has lapsed his lapsed fee', async () => {
    const user = visit()

    await user.click(screen.getByRole('button', { name: 'lapsed member signs in' }))
    expect(screen.getByLabelText('who is signed in')).toHaveTextContent('"feeStands":false')

    await user.click(screen.getByRole('button', { name: 'another member signs in' }))

    expect(screen.getByLabelText('who is signed in')).toHaveTextContent(
      JSON.stringify({
        signedIn: { as: 'member', memberNumber: '000102', feeStands: true },
        reader: 'member 000102',
      }),
    )
  })
})

describe('who is asking', () => {
  it('is the member number where there is one, and the account where there is not', () => {
    expect(readerOf('000101', null)).toBe('member 000101')
    expect(readerOf('000101', 7)).toBe('member 000101')
    expect(readerOf(null, 7)).toBe('account 7')
  })

  it('is nobody where there is neither', () => {
    expect(readerOf(null, null)).toBeNull()
  })

  it('never reads a member and an account as one reader, whatever their numbers are', () => {
    /* Two numbers that spell alike are two readers: an account is a row of `account` and a
       member number names a person in the league (`SessionProvider`, `signedIn`). */
    expect(readerOf('7', null)).not.toBe(readerOf(null, 7))
  })

  it('is somebody else when the member is somebody else', () => {
    expect(readerOf('000101', 7)).not.toBe(readerOf('000102', 7))
  })
})

describe('the choice of the filters of „Takmičari”, which is the reader\'s own', () => {
  const MADE: RosterChoice = { operational: 'all', kinds: new Set<RosterTaskKind>(['payment']) }
  /* Since phase 5a the whole choice and the words searched for are kept with it (owner, 19.12.2026, „Pamti se”), and
     they are the reader's as much as the choice: a name searched for is often of somebody who is not yet a member. */
  const ADDRESS = 'prikaz=svi&drzava=RS&redosled=mesto'

  function remember() {
    rememberRosterChoice(MADE)
    rememberRosterAddress(ADDRESS)
    rememberRosterTerm('Petrović')
  }

  it('is gone when the reader signs out, so the next one in the same visit opens on the default', async () => {
    const user = visit('000101')

    remember()
    await user.click(screen.getByRole('button', { name: 'signs out' }))

    expect(rememberedRosterChoice()).toBeNull()
    expect(rememberedRosterAddress()).toBeNull()
    expect(rememberedRosterTerm()).toBe('')
  })

  it('is gone when somebody else signs in behind him', async () => {
    const user = visit('000101')

    remember()
    await user.click(screen.getByRole('button', { name: 'another member signs in' }))

    expect(rememberedRosterChoice()).toBeNull()
    expect(rememberedRosterAddress()).toBeNull()
    expect(rememberedRosterTerm()).toBe('')
  })

  it('stays when the same member is only told again', async () => {
    const user = visit('000101')

    remember()
    await user.click(screen.getByRole('button', { name: 'the same member is told again' }))

    expect(rememberedRosterChoice()).toEqual(MADE)
    expect(rememberedRosterAddress()).toBe(ADDRESS)
    expect(rememberedRosterTerm()).toBe('Petrović')
  })
})
