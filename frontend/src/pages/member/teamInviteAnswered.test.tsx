import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, configure, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { aLapsedMembersPage } from '../../test/hisPage'
import { renderAt } from '../../test/render'
import {
  did,
  forgetEveryCookie,
  refused,
  answeredWith,
  serverThat,
  type Asked,
} from '../../test/serverAnswers'
import { setupUser } from '../../test/user'
import { arrivedResource, clearResourceCache } from '../../data/client'
import { SLOW } from '../../test/slow'
import sr from '../../i18n/sr.json'

/* EVERY WAIT OF THIS FILE IS GIVEN HALF OF THE TIME A CASE HAS, the arrangement
   `pages/teamInviteOnTheServer.test.tsx` holds and for its reason: `test/setup.ts` gives a wait and
   a case the same `SLOW`, so a sentence that is never drawn ended the case in `Test timed out`
   and not in the wait's own words, which a series of mutations cannot tell from a fault of the
   machine. Measured 18.10.2026 on the cases that choose the word by the reader's sex: seven
   mutations that changed the sentence ended in a timeout and not in a missing text. */
configure({ asyncUtilTimeout: SLOW / 2 })

/**
 * ANSWERING A SERVED INVITATION INTO A TEAM, BY PRESSING A BUTTON.
 *
 * <p>Owner, PDL, 05.09.2026: „**Poziv u tim prihvata pozvani član.** Niko ne sme da upiše
 * promenu koja se tiče drugog čoveka bez njegove reči." Both routes it takes existed already -
 * `PUT /api/teams/{id}/invitations/{invitation}` and `GET /api/me/applications` - and nothing
 * called either, so a served invitation drew a subject, a sender and a body.
 *
 * <p><b>THE ADDRESS TAKES TWO KEYS AND THAT IS WHAT MOST OF THIS FILE IS ABOUT.</b> The pair
 * screen's route is satisfied by the one key the inbox already carries; this one needs the TEAM
 * as well, and the team can only come from `GET /api/me/applications`. So the fixture below is
 * built so that every number in that address has somewhere ELSE it could have come from.
 *
 * <p><b>WHY THE FIXTURE IS FOUR MESSAGES AND FOUR LISTS.</b> Every value an assertion here
 * reads could arrive from somewhere else if the code were wrong, so each has to have somewhere
 * else to arrive from:
 *
 * <ul>
 * <li><b>the message opened is NOT the newest</b>, so „this message" and „the first line of the
 * inbox" are different values. Newest first the order is 611, 613, 614, 612, and 612 is the one
 * opened;
 * <li><b>its invitation is NOT the first of the waiting ones</b>: 44 stands before 31 in
 * `teamInvitations`, so a screen sending the first invitation it can find sends 44;
 * <li><b>the two invitations name DIFFERENT TEAMS</b> (5 against 8), so a screen that found the
 * right invitation and took the team off the wrong row still fails;
 * <li><b>THE SAME KEY 31 STANDS IN THREE OF THE FOUR LISTS, EACH UNDER A DIFFERENT TEAM</b> -
 * an application at team 99 and a proposal at team 77 - so a screen reading the wrong list finds
 * something and builds a wrong address rather than finding nothing and drawing no buttons. That
 * is the one mistake a fixture with one list cannot catch: it would pass while the screen
 * answered off `teamApplications`;
 * <li><b>no key equals any other</b>. The messages are 611 to 614, the invitations 31 and 44,
 * the teams 5, 8, 77 and 99, so sending a message key or a team key where an invitation key
 * belongs cannot land on the right number by luck;
 * <li><b>a message that only tells, and one that asks about a PAIR, stand beside them</b>, which
 * are the two states in which these buttons must not appear at all.
 * </ul>
 *
 * <p><b>AND WHAT IS DELIBERATELY NOT HERE: a message carrying BOTH keys.</b> It would be the
 * shortest way to measure „which of the two travels", and it is a row the database refuses: V13
 * holds `check (team_invitation_id is null or pair_invite_id is null)`. So the swap is measured
 * the way it really shows - the opened message's `pairInviteId` is `null`, and a screen reading
 * that field instead finds nothing and draws no buttons at all.
 */

/* One reader for all but one case: whose MAIL is served is `member/inboxFromTheServer.test.tsx`'s
   question. What is this file's is whose WAITING LIST is served, because that answer is the one
   that carries a team and a team is half an address; the last case below is about exactly that. */
const HIM = { role: 'competitor', account: 1, member: aMember('000007', 'M') }

/** And somebody else on the same laptop, who has an invitation of his own under the very same
 *  key. Signing out and back in happens IN PLACE on this portal, so a visit is not one person.
 *  **She is a woman, and she is not on the public list in the cases that say so**: her sex is
 *  read off her own record, which is the only place a member whose fee has lapsed is carried. */
const HER = { role: 'competitor', account: 2, member: aMember('000009', 'F') }

/**
 * A member as `GET /api/me` answers one, which is the record the reader's sex is read from (PDL
 * P18, 18.10.2026: the word follows the sex of the member the sentence is about, who here is the
 * reader). Written as the whole record and not as a number with a letter beside it, because the
 * portal believes an answer only when it is a whole one (`session/theServer.ts`, `profileIn`).
 */
function aMember(memberNumber: string, gender: 'M' | 'F', active = true) {
  return { ...aLapsedMembersPage, memberNumber, gender, active }
}

/** The members the file carries, for the case that serves the list without one of them. */
const MEMBERS_ON_FILE: { memberNumber: string; active: boolean }[] = JSON.parse(
  readFileSync(join(process.cwd(), 'src/test/mock/competitors.json'), 'utf-8'),
)

/** Whom the fake server is answering as, which only a case that switches ever moves. */
let asking = HIM

/** The key of the invitation this message asks about. Not 612, not 44. */
const HIS_INVITE = 31

/** The team that invitation really names, which only `/api/me/applications` can say. Not 5,
 *  not 77, not 99. */
const HIS_TEAM = 8

/**
 * THE ADDRESS THAT ANSWER MUST REACH, WRITTEN OUT RATHER THAN BUILT.
 *
 * <p><b>Not `theAnswerGoesTo(HIS_TEAM, HIS_INVITE)`, and `member/pairInviteAnswered.test.tsx`
 * paid for that lesson:</b> the screen builds its address with that same function, so a mutation
 * putting anything at all into it moves BOTH the address asked for and the address expected, and
 * the case stays green over a screen answering the wrong question. A guard may not be written in
 * terms of the thing it guards.
 *
 * <p>Spelt out, it also says what the route really is: the team comes FIRST and the invitation
 * second, which is the one thing about this address a reader cannot infer from the key names.
 */
const THE_ADDRESS = '/api/teams/8/invitations/31'

/** Every address the two halves of this fixture could have built instead, each a real mistake:
 *  the first invitation's team, the first invitation's key, both of the first invitation's, the
 *  message's key, the other lists' teams, and the invitation key read as a team. */
const THE_WRONG_ADDRESSES = [
  '/api/teams/5/invitations/31',
  '/api/teams/8/invitations/44',
  '/api/teams/5/invitations/44',
  '/api/teams/8/invitations/612',
  '/api/teams/99/invitations/31',
  '/api/teams/77/invitations/31',
  '/api/teams/31/invitations/31',
]

/**
 * THE ONE HE OPENS, and it is the OLDEST of the four rather than the newest.
 *
 * <p><b>ALREADY READ, and that is a measurement rather than a detail.</b> Opening an unread
 * message sends `POST /api/inbox/{id}/read` and a receipt the server accepts drops the inbox
 * cache (PDL 27a), so `/api/inbox` would be asked a second time for a reason that has nothing to
 * do with answering anything. Two cases below count those asks to tell „the screen read the
 * server again" from „the screen hid its own buttons"; with an unread message they would have
 * counted the receipt's re-read instead.
 */
const OPENED = {
  id: 612,
  from: 'Balkanska trkačka liga',
  subject: 'Poziv u tim "Dunavski trkači"',
  body: 'Tim "Dunavski trkači" te poziva da od naredne sezone trčiš za njih.',
  date: '2026-10-06',
  read: true,
  teamInvitationId: HIS_INVITE,
  pairInviteId: null,
}

/** ANOTHER TEAM'S INVITATION, newer, so that „the invitation this message asks about" and „the
 *  first invitation in the inbox" are two different numbers. */
const ANOTHER_TEAM_QUESTION = {
  ...OPENED,
  id: 611,
  subject: 'Poziv u tim "Savski maratonci"',
  date: '2026-10-09',
  read: false,
  teamInvitationId: 44,
}

/** A QUESTION ABOUT A PAIR, which these buttons must not answer and must not appear under. */
const A_PAIR_QUESTION = {
  ...OPENED,
  id: 613,
  subject: 'Poziv u trkački par',
  body: 'Milica te poziva u trkački par.',
  date: '2026-10-08',
  read: false,
  teamInvitationId: null,
  pairInviteId: 77,
}

/** AND ONE THAT ONLY TELLS, the other state of „does this message ask". */
const ONLY_TELLS = {
  ...OPENED,
  id: 614,
  subject: 'Članarina je evidentirana',
  body: 'Uplata je proknjižena.',
  date: '2026-10-07',
  read: false,
  teamInvitationId: null,
}

const ALL_FOUR = [ANOTHER_TEAM_QUESTION, A_PAIR_QUESTION, ONLY_TELLS, OPENED]

/**
 * WHAT `GET /api/me/applications` ANSWERS, with the key 31 standing in three lists under three
 * different teams.
 *
 * <p>`alreadyInATeam` is one of the two fields a case overrides, and it is a field on the ANSWER
 * rather than on any invitation, which is `MyApplicationsApi`'s own arrangement: „it cannot
 * differ between two of his invitations".
 *
 * <p><b>The list of invitations is the other, and it is an argument rather than something a
 * caller spreads over.</b> Written as a spread the one case that wants a shorter list needed a
 * type assertion, which this portal bans outright - the three OTHER lists must stay exactly as
 * they are for that case to mean anything, since what it measures is a screen finding the key
 * in a list it should not be reading.
 */
function waitingWhere(
  alreadyInATeam = false,
  teamInvitations: { id: number; teamId: number; date: string }[] = [
    { id: 44, teamId: 5, date: '2026-10-09' },
    { id: HIS_INVITE, teamId: HIS_TEAM, date: '2026-10-06' },
  ],
  seasonToPayFor: number | null = null,
): unknown {
  return {
    /* The same key under a different team, so reading the wrong list is a wrong address rather
       than no address. */
    teamApplications: [{ id: HIS_INVITE, teamId: 99, date: '2026-10-01' }],
    teamInvitations,
    teamProposals: [{ id: HIS_INVITE, teamId: 77, name: 'Dunavski trkači', date: '2026-10-02' }],
    pairInvites: [{ id: 77, memberNumber: '000031', sentByMe: false, date: '2026-10-08' }],
    alreadyInATeam,
    seasonToPayFor,
  }
}

let server: { asked: Asked[]; stop: () => void } | null = null

/** Which invitations the fake server has closed. */
let closed = new Set<number>()

/**
 * A server that answers `GET /api/me`, the inbox, what he is waiting on and the one write, and
 * lets every other address fall through to the mock on the disc.
 *
 * <p><b>Both reads are rebuilt on every ask rather than handed back as fixtures</b>, because an
 * answered invitation stops being served as a question - `TeamJoiningWriteApi.theInvitationIsOver`
 * empties `message.team_invitation_id` and then deletes the row - and a fake server that answered
 * the same body for ever could not tell „the portal read the server again" from „the portal left
 * the buttons where they were".
 *
 * @param answering what the write answers, or `did()` for a route that took it
 */
function aServerWhere(
  waiting: unknown,
  answering: () => Response = () => did(),
  /** What the OTHER member is waiting on, for the one case that switches in place. Answered by
   *  who `GET /api/me` says is asking, which is the only thing that really decides it. */
  hers: unknown = waiting,
  /** What is different about the two reads that are not the waiting list. */
  other: {
    /** The public list of members, or `null` for the mock on the disc. */
    members?: () => Response | null
    /** The `n`th ask of `/api/me` (the first is the shell's own: who is asking), or `null` for
     *  the answer it always gives. */
    me?: (n: number) => Response | Promise<Response> | null
  } = {},
): void {
  closed = new Set()
  asking = HIM
  let meAsked = 0

  server = serverThat((path, init) => {
    if (path === '/api/me') {
      meAsked += 1

      const special = other.me?.(meAsked) ?? null

      if (special !== null) {
        return special
      }

      return new Response(JSON.stringify(asking), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }

    if (path === '/api/competitors' && other.members !== undefined) {
      const said = other.members()

      if (said !== null) {
        return said
      }
    }

    if (path === '/api/inbox') {
      return asJson(
        ALL_FOUR.map((row) =>
          row.teamInvitationId !== null && closed.has(row.teamInvitationId)
            ? { ...row, teamInvitationId: null }
            : row,
        ),
      )
    }

    if (path === '/api/me/applications') {
      return asJson(withoutTheClosed(asking === HIM ? waiting : hers))
    }

    if (/^\/api\/teams\/\d+\/invitations\/\d+$/.test(path)) {
      const said = answering()

      if (said.status < 400) {
        closed.add(Number(path.slice(path.lastIndexOf('/') + 1)))
      }

      return said
    }

    /* AND EVERY OTHER WRITE IS REFUSED RATHER THAN LET THROUGH, so a screen that sent its answer
       somewhere else entirely does not quietly meet the 404 at the bottom of the disc reader and
       look like a route that said no. */
    return init?.method === undefined || init.method === 'GET' ? null : answeredWith(500)
  })
}

function asJson(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

/** The waiting list with whatever the server has since closed taken out of it, which is what the
 *  real route does by deleting the row. */
function withoutTheClosed(waiting: unknown): unknown {
  if (waiting === null || typeof waiting !== 'object') {
    return waiting
  }

  const invitations: unknown = Reflect.get(waiting, 'teamInvitations')
  const standing = Array.isArray(invitations) ? invitations : []

  return {
    ...waiting,
    teamInvitations: standing.filter(
      (one: unknown) =>
        !(one !== null && typeof one === 'object' && closed.has(Number(Reflect.get(one, 'id')))),
    ),
  }
}

/** Every address the portal asked for, in order. */
function asked(): string[] {
  return (server?.asked ?? []).map((one) => one.path)
}

/** What was sent to one address, as the route would parse it. */
function sentTo(path: string): unknown[] {
  return (server?.asked ?? [])
    .filter((one) => one.path === path)
    .map((one) => JSON.parse(String(one.init?.body ?? 'null')))
}

/**
 * WHICH VERB CARRIED IT, and `member/pairInviteAnswered.test.tsx` measured why this is its own
 * question: a screen's `'PUT'` changed to `'POST'` left every case of that file green, because
 * the fake server matches on the path alone while `TeamJoiningWriteApi` maps `@PutMapping` at
 * this address and `@PostMapping` at a DIFFERENT one. A harness looser than the server is a
 * harness that can only be trusted where something asks the question it skips.
 */
function verbFor(path: string): (string | undefined)[] {
  return (server?.asked ?? []).filter((one) => one.path === path).map((one) => one.init?.method)
}

/**
 * „Prihvati" where it has to be there, and it THROWS where it is not.
 *
 * <p>Two functions rather than one that answers `null`, which is the portal's own ban on type
 * assertions carried out rather than worked around: a case that presses the button needs an
 * `HTMLElement` and a case that asks whether it is absent needs `null`, and one signature
 * serving both ends in `as HTMLElement` at every press. Split, the compiler gives each case
 * what it really has and `getByRole` fails with the button's own name in the message.
 */
function theAcceptButton(): HTMLElement {
  return screen.getByRole('button', { name: sr.teams.inviteAccept })
}

/** And the same question asked as „is it there at all". */
function anyAcceptButton(): HTMLElement | null {
  return screen.queryByRole('button', { name: sr.teams.inviteAccept })
}

function theRefuseButton(): HTMLElement {
  return screen.getByRole('button', { name: sr.teams.inviteRefuse })
}

/** A day inside the transfer window, and one outside it. Whole days, written out rather than
 *  worked out from `inYearlyWindow`, for the reason `THE_ADDRESS` gives about itself. */
const IN_THE_WINDOW = '2026-11-15'
const OUTSIDE_IT = '2026-06-15'

/** The screen, opened on the message that asks, once the buttons are there. */
async function openTheQuestion(today = IN_THE_WINDOW): Promise<void> {
  renderAt(`/sr/poruke/${String(OPENED.id)}`, 'competitor', '000007', undefined, today)

  await screen.findByRole('heading', { level: 1, name: OPENED.subject })
  await screen.findByRole('button', { name: sr.teams.inviteRefuse })
}

beforeEach(() => {
  forgetEveryCookie()
  document.cookie = 'XSRF-TOKEN=imam'
  clearResourceCache()
})

afterEach(() => {
  server?.stop()
  server = null
  clearResourceCache()
})

describe('answering a served invitation into a team', () => {
  it(
    'accepts it, and sends both keys of the invitation this message asks about',
    async () => {
      const user = setupUser()

      aServerWhere(waitingWhere())
      await openTheQuestion()

      await user.click(theAcceptButton())

      /* **THE ADDRESS IS THE WHOLE OF THIS ASSERTION AND IT IS THE JOIN OF TWO ROUTES.** The
         invitation comes off `/api/inbox` and the team off `/api/me/applications`, and neither
         alone is an address. Seven other addresses this fixture could have produced are refused
         below, and each is a real mistake: the first invitation's team, its key, both of them,
         the message's key, and the same key read off either of the two other lists. */
      await waitFor(() => {
        expect(asked()).toContain(THE_ADDRESS)
      })

      for (const wrong of THE_WRONG_ADDRESSES) {
        expect(asked(), wrong).not.toContain(wrong)
      }

      /* **AND WHAT WAS SENT SAYS „PRIHVATI".** `TeamJoiningWriteApi.Answered` boxes this field
         on purpose - „a primitive would read it as „Odbij" and close somebody's question for
         him" - so a screen that sent nothing, or the wrong one of the two, answers for him. */
      expect(sentTo(THE_ADDRESS)).toEqual([{ accepted: true }])

      /* **AND BY `PUT`, which is the third of the three things a request is.** */
      expect(verbFor(THE_ADDRESS)).toEqual(['PUT'])
    },
    SLOW,
  )

  it(
    'refuses it, and that is a different body to the same address',
    async () => {
      const user = setupUser()

      aServerWhere(waitingWhere())
      await openTheQuestion()

      await user.click(theRefuseButton())

      await waitFor(() => {
        expect(asked()).toContain(THE_ADDRESS)
      })

      /* **THE SECOND HALF OF THE TWO BUTTONS, and it is the half that goes missing.** A screen
         that sent `true` from both would pass every case about accepting and would put the
         member into a team he refused. */
      expect(sentTo(THE_ADDRESS)).toEqual([{ accepted: false }])
      expect(verbFor(THE_ADDRESS)).toEqual(['PUT'])
    },
    SLOW,
  )

  it(
    'reads the inbox again once the server took the answer, and drops what he is waiting on',
    async () => {
      const user = setupUser()

      aServerWhere(waitingWhere())
      await openTheQuestion()

      const inboxBefore = asked().filter((one) => one === '/api/inbox').length

      await waitFor(() => {
        expect(arrivedResource('me/applications')).not.toBeUndefined()
      })

      await user.click(theAcceptButton())

      /* **The question is closed on the SERVER and the screen learns it by asking**, which is why
         the fake server above stops serving the pointer for an invitation it has answered. A
         screen that hid its own buttons would pass a case that only looked for them going. */
      await waitFor(() => {
        expect(anyAcceptButton()).toBeNull()
      })

      expect(asked().filter((one) => one === '/api/inbox').length).toBeGreaterThan(inboxBefore)

      /* **AND THE SECOND CACHE IS DROPPED RATHER THAN RE-READ, which is a difference worth
         stating because it looks like a weaker claim and is the true one.** This component goes
         with the answer - the re-read line carries no pointer any more - so there is no mounted
         reader left to ask again, and a `revision` here would be machinery for nobody. What has
         to be true is that the next mount does not find the old answer waiting: entering a team
         leaves every OTHER team's invitation standing (PDL, 06.09.2026: „Poziv se ne pamti kao
         odgovoren") while `alreadyInATeam` turns true, so a kept answer would go on offering
         „Prihvati" under every one of them. */
      expect(arrivedResource('me/applications')).toBeUndefined()
    },
    SLOW,
  )

  it(
    'reads the inbox again once the server took the refusal too, and drops what he is waiting on',
    async () => {
      const user = setupUser()

      aServerWhere(waitingWhere())
      await openTheQuestion()

      const inboxBefore = asked().filter((one) => one === '/api/inbox').length

      await waitFor(() => {
        expect(arrivedResource('me/applications')).not.toBeUndefined()
      })

      await user.click(theRefuseButton())

      /* **THE MIRROR OF THE CASE ABOVE, MISSING UNTIL A REVIEW OF PR 423 NAMED IT.**
         `member/teamWrites.ts`'s own javadoc claims „TWO ARE DROPPED EITHER WAY AND THE THIRD
         ONLY ON „Prihvati"" - `theInboxHasChanged()` and `clearResourceCache('me/applications')`
         sit OUTSIDE `if (accepted)` on purpose. Every other case in this file that presses
         „Odbij" either answers before either cache is read again or never reads either cache at
         all, so gating both calls behind `if (accepted)` left every one of them green: the claim
         „either way" had a case for „Prihvati" and none for its other half. */
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: sr.teams.inviteRefuse })).toBeNull()
      })

      expect(asked().filter((one) => one === '/api/inbox').length).toBeGreaterThan(inboxBefore)

      /* **AND THE SAME SECOND CACHE, DROPPED RATHER THAN RE-READ, for the same reason**: this
         component goes with the answer either way, so there is no mounted reader left to hand a
         fresh one to. */
      expect(arrivedResource('me/applications')).toBeUndefined()
    },
    SLOW,
  )

  it(
    'drops the teams and the members it has read on „Prihvati" and leaves them alone on „Odbij"',
    async () => {
      const user = setupUser()

      /* **THE FLOOR UNDER BOTH HALVES: the roster really is in hand before either button is
         pressed.** `member/MessageDetail.tsx` reads `useTeams()` and `useCompetitors()` for the
         screen that answers a session-held invitation, so both names are populated on every
         message. Without this line „it was dropped" and „it was never there" are the same
         green. */
      aServerWhere(waitingWhere())
      await openTheQuestion()

      await waitFor(() => {
        expect(arrivedResource('teams')).not.toBeUndefined()
        expect(arrivedResource('competitors')).not.toBeUndefined()
      })

      await user.click(theRefuseButton())

      await waitFor(() => {
        expect(asked()).toContain(THE_ADDRESS)
      })

      /* **„Odbij" WRITES NOTHING ABOUT A SQUAD** (PDL, 06.09.2026: „Odbijanje ne upisuje ništa o
         sastavu"), so a portal that dropped the teams after it would be throwing away an answer
         nothing had changed, and a reader of `member/teamWrites.ts` could no longer tell which of
         the two answers joins a team. The members' list likewise, since T5 (10.10.2026). */
      expect(arrivedResource('teams')).not.toBeUndefined()
      expect(arrivedResource('competitors')).not.toBeUndefined()
    },
    SLOW,
  )

  it(
    'drops the teams and the members it has read once „Prihvati" went through',
    async () => {
      const user = setupUser()

      aServerWhere(waitingWhere())
      await openTheQuestion()

      await waitFor(() => {
        expect(arrivedResource('teams')).not.toBeUndefined()
        expect(arrivedResource('competitors')).not.toBeUndefined()
      })

      await user.click(theAcceptButton())

      /* **THE OTHER HALF OF THE SAME AXIS.** „Prihvati" is the one answer that writes
         `team_membership`, and `app/Shell.tsx` holds every screen under one outlet, so walking
         from this message to his own profile or to the team's page without a fresh read would
         show him no team a moment after he joined one.

         **And the members, since T5 (10.10.2026)**, because his team reaches every screen as
         `teamId` on his own record off `/api/competitors`, and that is what „Prijavi se u tim"
         and „Predloži tim" read „nema tim" off (PDL, 05.09.2026). Held, both went on offering
         him a press the server answers with 404.

         Waited for in half of the case's time, so that a cache left in place fails here in these
         words and not on the case's own clock (`admin/saveWhileSaving.test.tsx` gives the reason;
         measured on T5's series, where leaving the members in place ended in `Test timed out`). */
      await waitFor(
        () => {
          expect(arrivedResource('teams')).toBeUndefined()
          expect(arrivedResource('competitors')).toBeUndefined()
        },
        { timeout: SLOW / 2 },
      )
    },
    SLOW,
  )

  /* FROM 1 JANUARY TO 31 MARCH A MEMBER WITH NO TEAM MAY ENTER ONE (owner, 22.12.2026, PDL P13), so
     „Prihvati" is offered in February and held back again on 1 April. */
  it.each([
    ['2027-02-10', true],
    ['2027-04-01', false],
  ])(
    'on %s offers „Prihvati": %s',
    async (day, offered) => {
      aServerWhere(waitingWhere())
      await openTheQuestion(day)

      expect(anyAcceptButton() !== null).toBe(offered)
    },
    SLOW,
  )

  it(
    'holds „Prihvati" back outside the transfer window and keeps „Odbij" beside the sentence',
    async () => {
      const user = setupUser()

      aServerWhere(waitingWhere())
      await openTheQuestion(OUTSIDE_IT)

      /* **PDL, 06.09.2026: „„Prihvati" traži prelazni rok, „Odbij" ne."** Two halves of one
         sentence, and the second is the one that goes missing: the same entry says what taking
         it away would cost, „član pozvan 30. decembra ne bi mogao ni da prihvati ni da se
         oslobodi pitanja do sledećeg oktobra". */
      expect(anyAcceptButton()).toBeNull()
      expect(screen.getByText(sr.teams.inviteWaits)).toBeVisible()

      /* AND IT IS NOT MERELY DRAWN: it still reaches the route, on a day the window is shut. */
      await user.click(theRefuseButton())

      await waitFor(() => {
        expect(asked()).toContain(THE_ADDRESS)
      })

      expect(sentTo(THE_ADDRESS)).toEqual([{ accepted: false }])
    },
    SLOW,
  )

  it(
    'holds „Prihvati" back for a member who already has a team, and keeps „Odbij"',
    async () => {
      const user = setupUser()

      aServerWhere(waitingWhere(true))
      await openTheQuestion()

      /* **PDL, 06.09.2026: „Čim član ima tim, nijedan drugi poziv ne nudi „Prihvati"."** The
         sentence names one button and this case is the other one still being there. */
      expect(anyAcceptButton()).toBeNull()
      expect(screen.getByText(sr.teams.inviteOvertakenUnnamed)).toBeVisible()
      /* AND NOT THE OTHER SENTENCE, which is the half the backend's own note insists on: folded
         together, „Poziv čeka" and „u međuvremenu si ušao/la u tim" „would call every waiting
         invitation dead for nine months of the year". */
      expect(screen.queryByText(sr.teams.inviteWaits)).toBeNull()

      await user.click(theRefuseButton())

      await waitFor(() => {
        expect(asked()).toContain(THE_ADDRESS)
      })

      expect(sentTo(THE_ADDRESS)).toEqual([{ accepted: false }])
    },
    SLOW,
  )

  /* **THE WORD FOLLOWS THE SEX OF THE MEMBER THE SENTENCE IS ABOUT, WHO HERE IS THE READER** (PDL P18,
     18.10.2026, „I tri rečenice na ekranima sa „ušao/la” biraju reč po polu"). Every other case of
     this file reads as `000007`, a man, and draws „ušao"; these read as `000009`, a woman, so a
     screen that kept the one sentence for everybody fails here, and a screen that wrote „ušla" for
     everybody fails above. Both kinds of reader are needed for the same reason a case needs a
     second source for a value: with one sex only, "always the one word" and "the right word" are
     the same screen. */
  it(
    'tells a woman who already has a team that she is in one (the same words as the man\'s since 10.11.2026)',
    async () => {
      aServerWhere(waitingWhere(true))
      asking = HER
      renderAt(`/sr/poruke/${String(OPENED.id)}`, 'competitor', '000009', undefined, IN_THE_WINDOW)

      await screen.findByRole('heading', { level: 1, name: OPENED.subject })

      expect(await screen.findByText(sr.teams.inviteOvertakenUnnamedFemale)).toBeVisible()
      expect(anyAcceptButton()).toBeNull()
    },
    SLOW,
  )

  it(
    'tells a man who already has a team that he is in one (the same words as the woman\'s since 10.11.2026)',
    async () => {
      aServerWhere(waitingWhere(true))
      await openTheQuestion()

      expect(screen.getByText(sr.teams.inviteOvertakenUnnamed)).toBeVisible()
    },
    SLOW,
  )

  it(
    'tells a woman the route refused in her word as well, out of the same map as the sentence drawn first',
    async () => {
      const user = setupUser()

      aServerWhere(waitingWhere(), () => refused('heIsAlreadyInATeam', 409))
      asking = HER
      renderAt(`/sr/poruke/${String(OPENED.id)}`, 'competitor', '000009', undefined, IN_THE_WINDOW)

      await screen.findByRole('heading', { level: 1, name: OPENED.subject })
      await user.click(await screen.findByRole('button', { name: sr.teams.inviteAccept }))

      expect(await screen.findByText(sr.teams.inviteOvertakenUnnamedFemale)).toBeVisible()
    },
    SLOW,
  )

  /* **THE SEX IS READ OFF HER OWN RECORD AND NOT OFF THE PUBLIC LIST** (PENDING, review of PR 556, PDL
     P18: „Pol je onog člana o kome rečenica govori"). `/api/competitors` is `AMemberIsActive`, so a
     woman whose fee has lapsed is on no row of it and was told „ušao" by a screen that asked the
     list. The reader here is `000009` and she is the member the sentence is about; the first member
     on the list is `000001`, a man, so a screen that took the sex of whoever came first on the list
     fails here too. Both sources have to be able to say something DIFFERENT from the right
     answer, or "asked the list" and "asked her" are the same green. */
  it(
    'tells a woman the public list does not carry in her word, in the sentence drawn before anything is sent',
    async () => {
      aServerWhere(waitingWhere(true), () => did(), undefined, {
        members: () =>
          asJson(MEMBERS_ON_FILE.filter((one) => one.active && one.memberNumber !== '000009')),
      })
      asking = HER
      renderAt(`/sr/poruke/${String(OPENED.id)}`, 'competitor', '000009', undefined, IN_THE_WINDOW)

      await screen.findByRole('heading', { level: 1, name: OPENED.subject })

      expect(await screen.findByText(sr.teams.inviteOvertakenUnnamedFemale)).toBeVisible()
      expect(arrivedResource('competitors')).not.toBeUndefined()
    },
    SLOW,
  )

  it(
    'tells a woman the public list does not carry in her word when the route refused too',
    async () => {
      const user = setupUser()

      aServerWhere(waitingWhere(), () => refused('heIsAlreadyInATeam', 409), undefined, {
        members: () =>
          asJson(MEMBERS_ON_FILE.filter((one) => one.active && one.memberNumber !== '000009')),
      })
      asking = HER
      renderAt(`/sr/poruke/${String(OPENED.id)}`, 'competitor', '000009', undefined, IN_THE_WINDOW)

      await screen.findByRole('heading', { level: 1, name: OPENED.subject })
      await user.click(await screen.findByRole('button', { name: sr.teams.inviteAccept }))

      expect(await screen.findByText(sr.teams.inviteOvertakenUnnamedFemale)).toBeVisible()
    },
    SLOW,
  )

  it(
    'tells a man the public list names as a woman in his word: the list is not asked at all',
    async () => {
      /* THE OTHER DIRECTION OF THE SAME AXIS. The list says `000007` is a woman, his own record says
         he is a man; whichever the screen believes is the source it reads. */
      aServerWhere(waitingWhere(true), () => did(), undefined, {
        members: () =>
          asJson(
            MEMBERS_ON_FILE.map((one) =>
              one.memberNumber === '000007' ? { ...one, gender: 'F' } : one,
            ),
          ),
      })
      renderAt(`/sr/poruke/${String(OPENED.id)}`, 'competitor', '000007', undefined, IN_THE_WINDOW)

      await screen.findByRole('heading', { level: 1, name: OPENED.subject })

      expect(await screen.findByText(sr.teams.inviteOvertakenUnnamed)).toBeVisible()
    },
    SLOW,
  )

  /* **THE BUTTONS DO NOT DEPEND ON THE LIST OF MEMBERS** (PENDING, review of PR 556: with
     `/api/competitors` answering 500 „Prihvati" and „Odbij" went away and „Podaci se ne mogu
     učitati" stood in their place, over a question the server still held). */
  it(
    'keeps „Prihvati" and „Odbij" and sends the answer when the list of members cannot be read',
    async () => {
      const user = setupUser()

      aServerWhere(waitingWhere(), () => did(), undefined, { members: () => answeredWith(500) })
      renderAt(`/sr/poruke/${String(OPENED.id)}`, 'competitor', '000007', undefined, IN_THE_WINDOW)

      await screen.findByRole('heading', { level: 1, name: OPENED.subject })
      await screen.findByRole('button', { name: sr.teams.inviteRefuse })

      expect(anyAcceptButton()).not.toBeNull()
      expect(screen.queryByText(sr.data.error)).toBeNull()

      await user.click(theAcceptButton())

      await waitFor(() => {
        expect(asked()).toContain(THE_ADDRESS)
      })

      expect(sentTo(THE_ADDRESS)).toEqual([{ accepted: true }])
    },
    SLOW,
  )

  /* **WHILE HER RECORD IS ON ITS WAY THE WHOLE ANSWER WAITS: NEITHER BUTTON, NEITHER SENTENCE, AND THEY
     COME TOGETHER** (PDL, 20.10.2026, „Odgovor na poziv u tim čeka pol sa članovog naloga": „(1) Dok se
     nalog čitaoca još čita, ceo odgovor čeka: dugmad i rečenica se pojave zajedno kad nalog stigne, kao
     svuda drugde na portalu, pa članica nikad ne vidi muški oblik."). Until that day „Odbij" stood and
     only the one sentence was withheld. The held read is the SECOND ask of `/api/me`: the first is the
     shell's own question of who is asking, and that this one was really asked is what the count below
     proves, so that "nothing is drawn" is not "nothing has been asked yet". */
  it(
    'draws neither button nor either word while her record is still being read, and all of it together when it lands',
    async () => {
      let release = (): void => {}
      const held = new Promise<void>((resolve) => {
        release = resolve
      })

      aServerWhere(waitingWhere(true), () => did(), undefined, {
        me: (n) => (n === 2 ? held.then(() => asJson(HER)) : null),
      })
      asking = HER
      renderAt(`/sr/poruke/${String(OPENED.id)}`, 'competitor', '000009', undefined, IN_THE_WINDOW)

      await screen.findByRole('heading', { level: 1, name: OPENED.subject })
      await waitFor(() => {
        expect(arrivedResource('me/applications')).not.toBeUndefined()
        expect(asked().filter((one) => one === '/api/me')).toHaveLength(2)
      })

      expect(anyAcceptButton()).toBeNull()
      expect(screen.queryByRole('button', { name: sr.teams.inviteRefuse })).toBeNull()
      expect(screen.queryByText(sr.teams.inviteOvertakenUnnamed)).toBeNull()
      expect(screen.queryByText(sr.teams.inviteOvertakenUnnamedFemale)).toBeNull()
      expect(screen.queryByText(sr.data.error)).toBeNull()

      release()

      expect(await screen.findByText(sr.teams.inviteOvertakenUnnamedFemale)).toBeVisible()
      /* In the same instant, and not one after the other. */
      expect(theRefuseButton()).toBeVisible()
    },
    SLOW,
  )

  /* **THE PROBE OF THE REVIEW OF PR 604, AS A CASE.** Reader `000009`, a woman; the second ask of
     `/api/me` held; „Prihvati" pressed; the route answers `heIsAlreadyInATeam` (409). The man's word
     stood until her record landed. Now there is no „Prihvati" to press while it is held, so nothing is
     sent and no refusal is drawn in either word; and when the record lands and she presses it, the
     refusal is in hers. The member has no team here (`waitingWhere()`), so the sentence drawn before
     anything is sent is not the one that is measured: the route's own answer is. */
  it(
    'offers nothing to press while her record is read, so the route cannot answer her in the man\'s word',
    async () => {
      const user = setupUser()
      let release = (): void => {}
      const held = new Promise<void>((resolve) => {
        release = resolve
      })

      aServerWhere(waitingWhere(), () => refused('heIsAlreadyInATeam', 409), undefined, {
        me: (n) => (n === 2 ? held.then(() => asJson(HER)) : null),
      })
      asking = HER
      renderAt(`/sr/poruke/${String(OPENED.id)}`, 'competitor', '000009', undefined, IN_THE_WINDOW)

      await screen.findByRole('heading', { level: 1, name: OPENED.subject })
      await waitFor(() => {
        expect(arrivedResource('me/applications')).not.toBeUndefined()
        expect(asked().filter((one) => one === '/api/me')).toHaveLength(2)
      })

      expect(anyAcceptButton()).toBeNull()
      expect(verbFor(THE_ADDRESS)).toEqual([])
      expect(screen.queryByText(sr.teams.inviteOvertakenUnnamed)).toBeNull()
      expect(screen.queryByText(sr.teams.inviteOvertakenUnnamedFemale)).toBeNull()

      release()

      await user.click(await screen.findByRole('button', { name: sr.teams.inviteAccept }))

      expect(await screen.findByText(sr.teams.inviteOvertakenUnnamedFemale)).toBeVisible()
    },
    SLOW,
  )

  /* **AND WHEN HER RECORD CANNOT BE READ, THE SCREEN SAYS SO AND OFFERS TO ASK AGAIN, AND GUESSES
     NOTHING** (PDL, 20.10.2026: „(2) Ako nalog ne može da se pročita, ekran kaže da čitanje nije
     uspelo, uz ponovni pokušaj, kao svako drugo neuspelo čitanje; ništa se ne pogađa."). Until that
     day the buttons stood and the sentence was drawn in the man's word. No button, no word in either
     sex, `data.error` and the button that reads again; and the second read, which works, gives her
     everything at once and in her word. */
  it(
    'says the reading failed and draws nothing in either word when the reader\'s own record cannot be read, and reads again',
    async () => {
      const user = setupUser()

      aServerWhere(waitingWhere(true), () => did(), undefined, {
        me: (n) => (n === 2 ? answeredWith(500) : null),
      })
      asking = HER
      renderAt(`/sr/poruke/${String(OPENED.id)}`, 'competitor', '000009', undefined, IN_THE_WINDOW)

      await screen.findByRole('heading', { level: 1, name: OPENED.subject })

      expect(await screen.findByText(sr.data.error)).toBeVisible()
      expect(anyAcceptButton()).toBeNull()
      expect(screen.queryByRole('button', { name: sr.teams.inviteRefuse })).toBeNull()
      expect(screen.queryByText(sr.teams.inviteOvertakenUnnamed)).toBeNull()
      expect(screen.queryByText(sr.teams.inviteOvertakenUnnamedFemale)).toBeNull()

      await user.click(screen.getByRole('button', { name: sr.data.retry }))

      expect(await screen.findByText(sr.teams.inviteOvertakenUnnamedFemale)).toBeVisible()
      expect(theRefuseButton()).toBeVisible()
      expect(screen.queryByText(sr.data.error)).toBeNull()
    },
    SLOW,
  )

  it(
    'holds „Prihvati" back for a member who owes the season, says so in the owner\'s words with the season the SERVER named, and keeps „Odbij"',
    async () => {
      const user = setupUser()

      /* 2029 and not the year the clock stands in (2027 is what a screen working it out itself would
         say), so the number on the screen can only have come from the answer. */
      aServerWhere(waitingWhere(false, undefined, 2029))
      await openTheQuestion()

      /* PDL, 30.10.2026: „On ga prihvata tek kad plati." The invitation was sent to him unpaid, and
         it waits; „Odbij" is still his, for the reason it is held back by nothing else (06.09.2026). */
      expect(anyAcceptButton()).toBeNull()
      expect(screen.getByText(sr.teams.joinWhenPaid.replace('{season}', '2029'))).toBeVisible()

      await user.click(theRefuseButton())

      await waitFor(() => {
        expect(asked()).toContain(THE_ADDRESS)
      })

      expect(sentTo(THE_ADDRESS)).toEqual([{ accepted: false }])
    },
    SLOW,
  )

  it(
    'says the team he has before the fee, and the window before either',
    async () => {
      /* The route's own order (`TeamJoiningWriteApi.answering`): the window, then the team, then
         the fee, because the sentence about the fee presumes he is free to enter. */
      aServerWhere(waitingWhere(true, undefined, 2028))
      await openTheQuestion()

      expect(screen.getByText(sr.teams.inviteOvertakenUnnamed)).toBeVisible()
      expect(screen.queryByText(/ulaziš kad platiš članarinu/)).toBeNull()
    },
    SLOW,
  )

  it(
    'says the window is shut and not the fee, when the fee is owed too',
    async () => {
      aServerWhere(waitingWhere(false, undefined, 2028))
      await openTheQuestion(OUTSIDE_IT)

      expect(screen.getByText(sr.teams.inviteWaits)).toBeVisible()
      expect(screen.queryByText(/ulaziš kad platiš članarinu/)).toBeNull()
    },
    SLOW,
  )

  it(
    'reads the refusal of the fee out of the very map the screen drew its own sentence from, with a season',
    async () => {
      const user = setupUser()

      /* Drawn where „Prihvati" IS offered, and refused for the fee: it was cancelled between the
         drawing and the press. The read that would have named the season is the one this refusal
         outran, so the season is the one a change takes effect in, which inside the window is the
         same number (2027 on this clock). */
      aServerWhere(waitingWhere(), () => refused('theSeasonIsNotPaid', 409))
      await openTheQuestion()

      await user.click(theAcceptButton())

      expect(
        await screen.findByText(sr.teams.joinWhenPaid.replace('{season}', '2027')),
      ).toBeVisible()
    },
    SLOW,
  )

  it(
    'names the season being run in the refusal of the fee on 10 February',
    async () => {
      const user = setupUser()

      /* FROM 1 JANUARY TO 31 MARCH A MEMBER WITH NO TEAM ENTERS FOR THE SEASON BEING RUN (owner,
         22.12.2026, PDL P13), so the season this refusal names on 10 February 2027 is 2027. */
      aServerWhere(waitingWhere(), () => refused('theSeasonIsNotPaid', 409))
      await openTheQuestion('2027-02-10')

      await user.click(theAcceptButton())

      expect(
        await screen.findByText(sr.teams.joinWhenPaid.replace('{season}', '2027')),
      ).toBeVisible()
    },
    SLOW,
  )

  it(
    'says the window is shut, and not that he has a team, when both are true at once',
    async () => {
      aServerWhere(waitingWhere(true))
      await openTheQuestion(OUTSIDE_IT)

      /* **THE ORDER IS THE ROUTE'S OWN** (`TeamJoiningWriteApi.answering` asks
         `transferWindowOpen` and only then `standsInHisWay`), so the two doors answer one
         question one way. Read the other way round the screen would say „you have joined a team"
         where the route would have said „the window is shut", and nothing else would notice.
         It is the truthful order as well: leaving a team is in the very same window as joining
         one (PDL, 24.09.2026), so by October he may be free to accept. */
      expect(screen.getByText(sr.teams.inviteWaits)).toBeVisible()
      expect(screen.queryByText(sr.teams.inviteOvertakenUnnamed)).toBeNull()
      expect(anyAcceptButton()).toBeNull()
    },
    SLOW,
  )

  it(
    'draws no buttons at all for a question the server does not say he is waiting on',
    async () => {
      aServerWhere(waitingWhere(false, [{ id: 44, teamId: 5, date: '2026-10-09' }]))

      renderAt(
        `/sr/poruke/${String(OPENED.id)}`,
        'competitor',
        '000007',
        undefined,
        IN_THE_WINDOW,
      )

      await screen.findByRole('heading', { level: 1, name: OPENED.subject })
      await screen.findByText(sr.teams.inviteClosed)

      /* **„Somebody else's" and „gone" are ONE answer here and that is written down rather than
         pretended about.** `GET /api/me/applications` answers only about the caller, so a key
         naming another member's question is simply not in the list and the screen cannot tell the
         two apart. What it must never do is guess a team: half an address is worse than none. */
      expect(anyAcceptButton()).toBeNull()
      expect(screen.queryByRole('button', { name: sr.teams.inviteRefuse })).toBeNull()
      expect(asked().filter((one) => one.startsWith('/api/teams/'))).toEqual([])
    },
    SLOW,
  )

  it(
    'says the question is not there when the route answers 404, without re-reading the inbox',
    async () => {
      const user = setupUser()

      aServerWhere(waitingWhere(), () => answeredWith(404))
      await openTheQuestion()

      const before = asked().filter((one) => one === '/api/inbox').length

      await user.click(theRefuseButton())

      await screen.findByText(sr.teams.inviteClosed)

      /* **Told INSTEAD of the buttons**, because a question the server says is not there cannot
         be answered by pressing again. */
      expect(anyAcceptButton()).toBeNull()
      expect(screen.queryByRole('button', { name: sr.teams.inviteRefuse })).toBeNull()

      /* **AND NOTHING IS DROPPED WHERE THE SERVER DID NOT AGREE.** Re-read, the line would come
         back unchanged, the buttons would return, and the member would be told two things at
         once. */
      expect(asked().filter((one) => one === '/api/inbox').length).toBe(before)
    },
    SLOW,
  )

  it(
    'says a server that fell over is a server that fell over, and keeps the buttons',
    async () => {
      const user = setupUser()

      aServerWhere(waitingWhere(), () => answeredWith(502))
      await openTheQuestion()

      await user.click(theRefuseButton())

      /* **THIS CASE EXISTS BECAUSE A MUTATION SURVIVED WITHOUT IT, on 28.09.2026.** Dropping
         `&& said.status === 404` from the screen left every one of the sixteen cases here green,
         because not one of them ever answered with any other number: the axis „only 404" had a
         state written down in prose and no case behind it. Read as „closed", a server that was
         down for a moment tells a member his invitation has expired - and he cannot even press
         again, because the buttons go with the sentence. */
      expect(await screen.findByText(/502/)).toBeVisible()
      expect(screen.queryByText(sr.teams.inviteClosed)).toBeNull()

      /* AND THE BUTTONS STAY, which is the half that says what the reader should do about it:
         „Pokušaj ponovo za koji minut" is not advice a screen with no buttons left can give. */
      expect(theRefuseButton()).toBeVisible()
    },
    SLOW,
  )

  it(
    'reads a refusal the route names out of the very map the screen drew its own sentence from',
    async () => {
      const user = setupUser()

      /* The screen is drawn where „Prihvati" IS offered - the server says he has no team - and
         the route refuses with the name for the opposite. That is the real race this refusal
         exists for: he joined a team between the drawing and the press. */
      aServerWhere(waitingWhere(), () => refused('heIsAlreadyInATeam', 409))
      await openTheQuestion()

      await user.click(theAcceptButton())

      /* **THE JOIN BETWEEN THE TWO HALVES OF THIS GUARD, and it is one sentence read twice.** The
         case above draws this same sentence from `GET /api/me/applications` before anything is
         sent; this one draws it from the route's own word. A screen that answered the two out of
         two different keys would pass both of those cases separately and tell the member two
         different things about one fact. */
      expect(await screen.findByText(sr.teams.inviteOvertakenUnnamed)).toBeVisible()
    },
    SLOW,
  )

  it(
    'says a refusal it does not know out loud, code and all',
    async () => {
      const user = setupUser()

      aServerWhere(waitingWhere(), () => refused('somethingNobodyHasWritten'))
      await openTheQuestion()

      await user.click(theRefuseButton())

      /* A screen one release behind its server must not choose the nearest sentence it does have,
         which is `ServerSaid`'s own rule. `pages/account/refusals.test.ts` is what keeps this
         branch from ever being reached in production. */
      expect(await screen.findByText(/somethingNobodyHasWritten/)).toBeVisible()
    },
    SLOW,
  )

  it(
    'sends one answer when two presses land inside one task',
    async () => {
      aServerWhere(waitingWhere())
      await openTheQuestion()

      const refuse = theRefuseButton()

      /* **NOT `user.click` TWICE.** Testing Library awaits between clicks, which lets React
         render, so a guard held in `useState` alone would pass here while being absent. Two
         dispatches inside one `act` is the only shape that tells a ref from a state. */
      await act(async () => {
        refuse.click()
        refuse.click()
        await Promise.resolve()
      })

      await waitFor(() => {
        expect(asked()).toContain(THE_ADDRESS)
      })

      /* A second „Prihvati" would meet `team_membership_one_team_at_a_time` rather than a tidy
         refusal, so what the member would read is whatever a broken constraint answers. */
      expect(sentTo(THE_ADDRESS)).toHaveLength(1)
    },
    SLOW,
  )

  it(
    'puts nothing at all under a message that only tells',
    async () => {
      aServerWhere(waitingWhere())

      renderAt(
        `/sr/poruke/${String(ONLY_TELLS.id)}`,
        'competitor',
        '000007',
        undefined,
        IN_THE_WINDOW,
      )

      await screen.findByRole('heading', { level: 1, name: ONLY_TELLS.subject })

      expect(anyAcceptButton()).toBeNull()
      expect(screen.queryByRole('button', { name: sr.teams.inviteRefuse })).toBeNull()
      /* AND NO SENTENCE EITHER, which is the half that bites: a screen that ran on every message
         would find nothing in `teamInvitations` and draw „Ovaj poziv više ne stoji." under a
         receipt. */
      expect(screen.queryByText(sr.teams.inviteClosed)).toBeNull()
      /* AND IT DID NOT EVEN ASK. `GET /api/me/applications` has exactly one caller on the portal
         (`data/useResource.ts`, `useWhatIsWaiting`), so this is the one address that says whether
         this screen ran at all. */
      expect(asked()).not.toContain('/api/me/applications')
    },
    SLOW,
  )

  it(
    'leaves a message about a racing pair to the other screen, and the ADDRESS is what says so',
    async () => {
      const user = setupUser()

      aServerWhere(waitingWhere())

      renderAt(
        `/sr/poruke/${String(A_PAIR_QUESTION.id)}`,
        'competitor',
        '000007',
        undefined,
        IN_THE_WINDOW,
      )

      await screen.findByRole('heading', { level: 1, name: A_PAIR_QUESTION.subject })
      const refuse = await screen.findByRole('button', { name: sr.pair.refuse })

      /* **THE BUTTONS CANNOT TELL THE TWO SCREENS APART AND THAT IS A FACT ABOUT THE DICTIONARY,
         measured here rather than assumed.** `teams.inviteAccept` and `pair.accept` are both
         „Prihvati", and `teams.inviteRefuse` and `pair.refuse` are both „Odbij", so a query by
         accessible name matches whichever screen drew them. A first draft of this case asked for
         the team's refuse button to be absent and went red on the PAIR screen's own button,
         which is a case that would have passed just as happily over the two screens swapped.
         What tells them apart is where the press goes, so that is what is asked. */
      expect(asked()).not.toContain('/api/me/applications')

      await user.click(refuse)

      await waitFor(() => {
        expect(asked()).toContain('/api/pairs/77')
      })

      expect(asked().filter((one) => one.startsWith('/api/teams/'))).toEqual([])
    },
    SLOW,
  )

  it(
    'answers the second member off his own waiting list and never off the first one',
    async () => {
      const user = setupUser()

      /* THE SAME INVITATION KEY FOR BOTH OF THEM, under DIFFERENT teams. That is what makes this
         case measure a leak rather than a re-read: asked as „was it fetched again", a portal that
         fetched again and drew the first answer would pass. Asked as „which team did the address
         carry", only a portal that really answered the second member does. */
      aServerWhere(waitingWhere(), () => did(), {
        teamApplications: [],
        teamInvitations: [{ id: HIS_INVITE, teamId: 5, date: '2026-10-06' }],
        teamProposals: [],
        pairInvites: [],
        alreadyInATeam: false,
        seasonToPayFor: null,
      })

      const { unmount } = renderAt(
        `/sr/poruke/${String(OPENED.id)}`,
        'competitor',
        '000007',
        undefined,
        IN_THE_WINDOW,
      )

      await screen.findByRole('button', { name: sr.teams.inviteRefuse })

      unmount()

      /* **SIGNING OUT AND BACK IN HAPPENS IN PLACE ON THIS PORTAL**, which is the measurement
         `data/client.ts` records about the inbox: `AccountMenu` and `SignIn` between them reload
         nothing. So the cache above, keyed by name with nobody in the key, would hand the next
         reader what the last one was answered - and for THIS name that is not a stale count but
         somebody else's team in an address he is about to write to. */
      asking = HER

      renderAt(
        `/sr/poruke/${String(OPENED.id)}`,
        'competitor',
        '000009',
        undefined,
        IN_THE_WINDOW,
      )

      await user.click(await screen.findByRole('button', { name: sr.teams.inviteRefuse }))

      await waitFor(() => {
        expect(asked()).toContain('/api/teams/5/invitations/31')
      })

      expect(asked()).not.toContain(THE_ADDRESS)
    },
    SLOW,
  )
})
