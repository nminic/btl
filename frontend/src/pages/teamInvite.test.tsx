import { asTheSuperadmin, theHeadingOfTheCard } from '../test/theCardOfTeams'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { screen, waitFor, within } from '@testing-library/react'
import { must } from '../test/at'
import { fakeQueue } from '../test/fakeQueue'
import { aLapsedMembersPage } from '../test/hisPage'
import { renderAt } from '../test/render'
import { theCookieNames, whoTheCookieCurrentlyNames } from '../test/setup'
import { SLOW } from '../test/slow'
import { typeATownTheCodebookKnows } from '../test/town'
import { setupUser } from '../test/user'
import { useClock, useToday } from '../clock/useClock'
import { seasonATeamIsEnteredFor } from '../data/season'
import sr from '../i18n/sr.json'
import { recordKey } from '../session/context'
import { MEMBERS } from './admin/entityForms'
import { useSession } from '../session/useSession'
import { serverThat, type Asked } from '../test/serverAnswers'
import { vi } from 'vitest'

/* Every case here walks the screen „Timovi” after the one that made or changed the team, which is a whole screen drawn and then a window over it (phase 3 of the screen; `test/theCardOfTeams.ts`), so each is given what a case that draws a screen is given. */
vi.setConfig({ testTimeout: SLOW })

/* A SERVER IN FRONT OF `POST /api/teams`, THE FOUR CASES HERE THAT PROPOSE ONE THROUGH
 * THE FORM AND THEN OPEN THE MODERATOR'S QUEUE IN THE SAME VISIT. `test/setup.ts`
 * answers a bare 201 by default, which is enough for the thirty-odd cases in this file
 * that never touch `/sr/novi-tim` at all; `fakeQueue()` is the fuller stand-in for the
 * four that walk on, the identical shape `proposeTeam.test.tsx` installs for the
 * identical reason. None of the four asks for a fresh page before reading the queue: they
 * did (`clearResourceCache()`) until 19.10.2026, when `ProposeTeam.tsx` began to drop
 * `verification` itself once the server took a proposal (`proposeTeam.test.tsx` holds that). */
let queue: { asked: Asked[]; stop: () => void } | null = null

beforeEach(() => {
  queue = fakeQueue()
})

afterEach(() => {
  queue?.stop()
  queue = null
})

/* SEVEN CASES WENT OUT OF THIS FILE ON 29.09.2026, AND WHERE THEY WENT IS NOT nowhere.
 *
 * All seven drove the team's page through the SESSION: either the sent-invitations list that
 * `session/SessionProvider.tsx` used to fill, or the button that takes a member in, pressed
 * there as one of the three roads into a club. Both are the server's now -
 * `GET /api/teams/{id}/invitations` and `PUT /api/teams/{id}/applications/{application}`,
 * through `pages/joiningThisTeam.ts` - so neither the list nor the button exists on this side
 * to be driven.
 *
 * WHERE EACH CLAIM IS MEASURED NOW:
 *
 * - the list itself, its three rows, the day each carries and who is shown it:
 *   `pages/teamQueueOnTheServer.test.tsx`;
 * - what an answer WRITES - the season, the notice to the team left waiting, the other clubs
 *   questions ended: `TeamJoiningWriteApiTest` on the server, which is where it is written.
 *
 * AND ONE OF THE SEVEN HAD BECOME A CASE FOR AN OVERTURNED RULE. The one titled `lists the
 * invitations it has open, to its own members` required that list to be drawn to a member who
 * merely STANDS in the team. The owner overturned that on 27.09.2026 (PDL: an invitation into a
 * team is sent by the administrator of that team alone, and with it the derived sentence that
 * taking one back is his alone too), and `TeamJoiningApi` answers such a reader 404. It went
 * with the rest rather than being narrowed, because what is left of it after the narrowing is a
 * case the new file already carries.
 *
 * THE TWO ROADS THAT ARE STILL THIS SIDE-S ARE UNTOUCHED: the invited member answering in his
 * inbox (`member/InvitationAnswer.tsx`) and the moderator approving a proposed team
 * (`admin/PendingQueue.tsx`). Every case about those two is still here and still green, which
 * is why the heading about whichever road the member took in still has roads to be about. */

/* AND EIGHT MORE WENT ON 10.10.2026 (T5), WITH THE PRESS ITSELF.
 *
 * „Pozovi u tim" wrote the invitation and its message into the session until that day, so the
 * member asked never saw either (QA review of 09.10.2026, row 4), and it was drawn to every member
 * of a team although the owner had given it to the administrator alone on 27.09.2026: „Samo
 * administrator tima, kako pise u Pravilniku." Since T5 it sends `POST /api/teams/{id}/invitations`,
 * and who is offered it, what stands in its place once the team has asked and what it sends are
 * measured off the socket in `pages/teamInviteOnTheServer.test.tsx`. The seven cases of „who is
 * offered" went there, the one that held the overturned rule among them, and so did the case about
 * a reader whose team has just been emptied.
 *
 * WHAT STAYS is everything after the press, which still lives in the session until the cleanup
 * item SC: the answer in the inbox, the other clubs' questions it ends, the notices, and the third
 * door. Those cases begin with the probe `Invite` below, which writes what the press wrote. */

/* „Pozovi u tim", from the press to the answer.
 *
 * The other half of „Prijavi se u tim", and deliberately not its mirror. An application waits
 * on the team's own page, because whoever leads a team may change between the question and the
 * answer and the portal works that out each time it draws. An invitation names one person who
 * cannot change, and that person has no reason to open the team's page at all, so it reaches
 * them in their inbox (PDL, „Gde stoji odluka", 06.09.2026).
 *
 * Everything after the press is walked on the screens, in one visit, because every half of it is
 * about what somebody else sees: the answer is in the invited member's mail and the notice is in
 * another member's. The press itself is the probe `Invite` since T5 (see above).
 */

/**
 * How long a case in this file is given, which is twice what a case drawing one screen gets.
 *
 * **The work was measured before the number was touched, and there is nothing to take out.**
 * Thirty four cases, 21.09.2026: 92,5% of the time inside them is 186 `user.click`, 134 `findBy`,
 * 93 `getBy` and 50 `queryBy` calls. Turning the served files into objects is 6,8%, measured in a
 * separate pass and *inside* that figure rather than beside it: the fetch happens during the wait
 * a `findBy` is already counting, so the two do not add up. Of it, `results.json` at 1,3 MB read
 * thirty three times is 171 ms, so the biggest file on the portal is not what this costs.
 * No single case carries the file: on an idle machine the longest one measures between 0,64 and
 * 0,82 s across passes, against 16,9 s for the file. Nothing is done twice, and the screen they
 * all open already memoises the one expensive thing it holds (`CompetitorProfile.tsx`, the
 * `useMemo` around `resultsOf`, so the fault ADL A2 was written for is not repeated here). Every
 * one of those calls is a step of the walk or an assertion about it, so there is no way to make
 * this shorter that does not make it say less.
 *
 * **So the number is not about the work but about the load.** The longest case here was measured
 * five ways: 0,82 s alone at its worst, 2,92 s inside the whole suite, 7,62 s inside the whole
 * suite beside twenty four processes burning the processor, 13,28 s beside sixty, and 18,20 s run
 * alone beside ninety six. That last one passed against `SLOW` by 1,8 seconds, a margin of 1,10;
 * against twice `SLOW` it is 2,20.
 *
 * **And it is not one case sitting on the edge but five.** In that same run five cases are past
 * twelve seconds (18,20 / 16,76 / 14,56 / 14,41 / 14,01). That is why this file has failed as
 * three timeouts at once and then passed thirty four out of thirty four on its own: nothing is
 * wrong in any one of them, they are simply close enough together that one step of load takes
 * several over at the same moment.
 *
 * **Splitting the file was measured instead of assumed, and it does not do this.** The thirteen
 * cases of the last five blocks, run on their own, take 5464 ms against 4261 ms as the tail of the
 * whole file: 0,78, because two files warm up twice. The per case clock is what goes red, and
 * halving the file does not move it.
 *
 * **It also keeps the failure readable, and that part is measured rather than reasoned.**
 * `asyncUtilTimeout` stays at `SLOW` (`test/setup.ts`), below the case's own clock. Asking one
 * case here for a button that does not exist prints, on this clock,
 * `Unable to find role="button" and name "…"`; on `SLOW` the same miss prints
 * `Test timed out in 20000ms` and names nothing, because the query and the case die at the same
 * instant. That is the fault `publicScreens.test.tsx` answers with `SLOW / 4` from the other side.
 *
 * `SLOW` stays the one home of the number (ADL A31); this is derived from it rather than a second
 * threshold written out by hand. Named for what separates these cases from the one screen case
 * `SLOW` was written for, and not `WALKED`, which `member/oneQuestion.test.tsx` already uses for
 * a list of screens.
 */
const SEVERAL_SCREENS = SLOW * 2

/**
 * The reader becomes somebody else inside one visit.
 *
 * <p><b>And the fake server is told the same thing, since 22.09.2026.</b> This button
 * calls no route of its own: it writes straight into the session context (`signIn`) and
 * into the fake server's own idea of who is asking (`theCookieNames`, a test-only export
 * of `test/setup.ts`), so there is nothing on the wire for either side to agree with.
 *
 * <p><b>THAT THE SETTER IT CALLS HAS NO PRODUCTION CALLER IS THE STATE OF A SEARCH AND
 * NOT A GUARANTEE REPEATED HERE (review of PR 426).</b> An earlier draft of this comment
 * said a superadmin „cannot actually become a member's session in production", which is
 * exactly the shape that misleads the next reader. What was searched and what it found
 * is written out where the setter is declared rather than repeated here, so the
 * boundary keeps one home: `session/context.ts` says `signIn` is „a second door and is
 * called by no screen - measured 24.09.2026, `grep` over `src` outside the tests and
 * outside its own definition comes back empty".
 *
 * <p>What DOES need to agree is `fakeQueue()`, which stands in for `TeamWriteApi`
 * reading the submitter off the session: without this, a proposal sent after „postani
 * 000002" would still be recorded under whoever `renderAt` first named, which is a
 * different member for every case in this file that becomes somebody before it
 * proposes.
 */
function Become({ who }: { who: string }) {
  const { signIn } = useSession()

  return (
    <button
      type="button"
      onClick={() => {
        signIn(who)
        theCookieNames({ role: 'competitor', memberNumber: who })
      }}
    >
      postani {who}
    </button>
  )
}

/** Administration taking somebody out of their team, which is the one road by which a team
 *  loses its last member: `AdminTeams` writes exactly this when a team is deleted, and a
 *  member's own form writes it when a moderator moves them. Written as a probe rather than
 *  walked through the administration screens, because what is measured is what the invitation
 *  does about it, not how the record got that way. */
function Empty({ team }: { team: string[] }) {
  const { editRecord } = useSession()

  return (
    <button type="button" onClick={() => { for (const who of team) { editRecord(recordKey(MEMBERS.id, who), { teamId: '' }) } }}>
      isprazni {team.join(' ')}
    </button>
  )
}

/** A team deleted during the visit, which is what its own page does when somebody presses
 *  „Obriši". Its members lose the team on their records; what it does not touch is an
 *  invitation it had already sent. */
function Delete({ team }: { team: string }) {
  const { remove } = useSession()

  return (
    <button type="button" onClick={() => { remove('teams', team) }}>
      obriši {team}
    </button>
  )
}

/** The day the portal is read as, moved inside one visit. The portal has its own control for
 *  this (`clock/useClock`), and the invitation has to be answered on a different day from the
 *  one it was sent on: sent and read on one day, „is the window open" and „was it open when
 *  this was sent" are the same question and the case says nothing about either. */
function Day({ on }: { on: string }) {
  const { simulate } = useClock()

  return (
    <button type="button" onClick={() => { simulate(on) }}>
      danas je {on}
    </button>
  )
}

/** The two teams that ask, as the generated file has them. */
const DUNAV = { id: 1, name: 'Dunavski trkači' }

const VARDAR = { id: 3, name: 'Vardarski krug' }

/**
 * AN INVITATION INTO A TEAM AS „POZOVI U TIM" WROTE IT UNTIL T5 (10.10.2026), CALL FOR CALL.
 *
 * <p>Since that day the button is drawn to the administrator of a team alone and sends
 * `POST /api/teams/{id}/invitations`, which writes the invitation and its message on the server
 * (`profile/InviteToTeam.tsx`). Nothing on the portal writes one into the session any more, and
 * what this file measures is everything that still READS one there: the answer in the inbox
 * (`member/InvitationAnswer.tsx`), the other clubs' questions it ends (`data/afterJoining.ts`) and
 * the moderator's door (`admin/PendingQueue.tsx`). So this writes what the press wrote - the record
 * through `invite`, and the message that carries it through `notify`, from the league, to the
 * member, on the day the portal is read as - and it goes with that prototype in the cleanup item SC.
 *
 * <p><b>The team is named here rather than worked out from the reader</b>, which is the one thing
 * the press did that this does not: who may invite is the server's question now
 * (`TeamJoiningWriteApi.heAdministersThisTeam`), and no case below is about it.
 */
function Invite({ from, who }: { from: { id: number; name: string }; who: string }) {
  const today = useToday()
  const { invite, notify } = useSession()

  return (
    <button
      type="button"
      onClick={() => {
        const id = invite({ teamId: from.id, memberNumber: who, date: today })

        /* The Serbian words straight off the dictionary, which is what the press's `t` gave on
           these addresses: the probe stands beside the router and not inside the language it
           sets, so `useI18n` has nothing to answer it with. */
        notify({
          from: sr.app.name,
          to: who,
          subject: sr.teams.inviteSubject.replaceAll('{team}', from.name),
          body: sr.teams.inviteBody
            .replaceAll('{team}', from.name)
            .replaceAll('{season}', String(seasonATeamIsEnteredFor(today))),
          date: today,
          invitation: id,
        })
      }}
    >
      pozovi {who} u tim {from.id}
    </button>
  )
}

/* 000001 Vladan Đurišić and 000007 Strahinja Vukićević are both in Dunavski trkači, 000003
   Anđelija Vukotić leads Vardar, and 000002 Relja Momčilović and 000004 Časlav Radenković have
   no team at all. Read off `public/mock/competitors.json` rather than remembered. */
const FREE = '/sr/takmicar/000002-relja-momcilovic'
const IN_WINDOW = '2026-10-15'

/** Every message in the panel in the header, newest first, the way the panel draws them.
 *
 *  Read by the address the link carries rather than by where it stands, because since
 *  06.09.2026 the list at `/sr/poruke` carries the same links: on that address this returns
 *  both sets and a case that means „the panel" has to say so itself. Everywhere else it is the
 *  panel alone, because nothing else on the portal links to a message. */
/** The decisions the screen asked of the route, in the order it asked them. */
function decisionsSent(): Asked[] {
  return (queue?.asked ?? []).filter((one) => one.init?.method === 'POST' && one.path.endsWith('/decision'))
}

async function inbox(user: ReturnType<typeof setupUser>) {
  await user.click(await screen.findByRole('button', { name: /Otvori poruke/ }))

  /* **ANY MESSAGE ADDRESS AND NO LONGER ONLY `msg-N`, since 28.09.2026.** The inbox has two
     halves and they number themselves differently: what this visit wrote is `msg-N`, what the
     server kept is its own key (`data/useResource.ts`). Reading only the first was enough while
     the bundle seeded two broadcasts into every session, and PDL 34 („NECU MOCK PODATKE NIGDE",
     owner) took those out - so the one case here that walks a message NOBODY invited, rather
     than filtering by subject, had nothing left to walk. Every other caller filters on the
     subject afterwards, so widening the address costs them nothing. The trailing character is
     what keeps „Sve poruke" out: that link is `/sr/poruke` and names no message. */
  return screen.queryAllByRole('link').filter((one) => /\/poruke\/./.test(one.getAttribute('href') ?? ''))
}

/** The line under the name on a profile, whole. The club is a sentence there and the same
 *  name is also in the header panel, which keeps its messages in the document after it is
 *  closed: read across the whole document, „is he in Dunavski trkači" is answered by the
 *  invitation he was sent. */
function clubLine(): string {
  return must(
    screen.getByText(/Članski broj/).closest('p'),
    'the line under the name',
  ).textContent ?? ''
}

/** The one invitation waiting, opened. */
async function openTheInvitation(user: ReturnType<typeof setupUser>) {
  const waiting = (await inbox(user)).filter((one) => /Poziv u tim/.test(one.textContent ?? ''))

  await user.click(must(waiting[0], 'an invitation in the inbox'))
}

describe('what the invitation does', () => {
  it('reaches the invited member as a message with two answers, and nobody else', async () => {
    const user = setupUser()

    renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Become who="000002" />
        <Become who="000004" />
      </>,
    )

    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))

    /* Somebody who was not asked, first, so „there is a message" cannot be answered by a
       message the portal writes to everybody. 000004 has no team either, which is what makes
       him the right third party: he differs from the invited member in nothing but having been
       asked. */
    await user.click(screen.getByRole('button', { name: 'postani 000004' }))

    expect(
      (await inbox(user)).filter((one) => /Poziv u tim/.test(one.textContent ?? '')),
    ).toEqual([])

    await user.click(screen.getByRole('button', { name: 'postani 000002' }))
    await openTheInvitation(user)

    expect(await screen.findByRole('button', { name: 'Prihvati' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Odbij' })).toBeVisible()
  }, SEVERAL_SCREENS)

  it('puts the member in the team from the next season when it is accepted', async () => {
    const user = setupUser()
    const { router } = renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Become who="000002" />
      </>,
    )

    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))
    await user.click(screen.getByRole('button', { name: 'postani 000002' }))
    await openTheInvitation(user)
    await user.click(await screen.findByRole('button', { name: 'Prihvati' }))

    expect(await screen.findByText(/Prihvatio si ovaj poziv/)).toBeVisible()

    /* WHAT THE TEAM IS STILL WAITING ON IS NOT ASKED HERE ANY MORE, since T5. It was asked on
       the team's page as „Poslati pozivi", and that list has been `GET /api/teams/{id}/invitations`
       since 29.09.2026, drawn to the team's administrator alone: read as 000007, who does not lead
       Dunavski trkači, it was absent whatever the session held, so the line passed without
       measuring anything. What the list draws is `pages/teamQueueOnTheServer.test.tsx`'s. */

    /* Read on his own profile rather than on the team's, because the team's page draws a
       season's roster and the season he joins from is the next one: 2027 while the portal is
       read as October 2026. The profile says which club he is in and from when, which is the
       whole of what was written. */
    await router.navigate(FREE)

    expect(await screen.findByRole('heading', { level: 1, name: /Relja Momčilović/ })).toBeVisible()

    /* The season is the next one and not the running one, which is the whole of the second
       half: read as October 2026, a member taken in runs for the club from 2027 (PDL,
       05.09.2026). Read off the line rather than off the page, so „2027" cannot be answered by
       a result, a season control or the invitation still sitting in the header panel. */
    expect(clubLine()).toContain('U timu Dunavski trkači od 2027.')
  }, SEVERAL_SCREENS)

  /* FROM 1 JANUARY TO 31 MARCH A MEMBER WITH NO TEAM MAY ENTER ONE, FOR THE SEASON BEING RUN (owner,
     22.12.2026, PDL P13: „Od 1. januara do 31. marta član koji nema tim sme da uđe u tim”; „Ako uđe,
     upisuju se bodovi do tada novom timu u toj godini”). Asked in the window and answered on 10
     February 2027: „Prihvati” is offered, and he runs for the club from 2027, not from 2028. */
  it('is accepted on 10 February for the season being run', async () => {
    const user = setupUser()
    const { router } = renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Become who="000002" />
        <Day on="2027-02-10" />
        <Day on="2027-11-30" />
      </>,
    )

    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))
    await user.click(screen.getByRole('button', { name: 'postani 000002' }))
    await user.click(screen.getByRole('button', { name: 'danas je 2027-02-10' }))
    await openTheInvitation(user)
    await user.click(await screen.findByRole('button', { name: 'Prihvati' }))

    expect(
      await screen.findByText('Prihvatio si ovaj poziv i od sezone 2027 trčiš za tim "Dunavski trkači".'),
    ).toBeVisible()

    /* **Read again in the next transfer window, it still names 2027**: the season is the one written
       when he accepted and not the one a team is entered for on the day the message is read. */
    await user.click(screen.getByRole('button', { name: 'danas je 2027-11-30' }))

    expect(
      await screen.findByText('Prihvatio si ovaj poziv i od sezone 2027 trčiš za tim "Dunavski trkači".'),
    ).toBeVisible()

    await router.navigate(FREE)

    expect(await screen.findByRole('heading', { level: 1, name: /Relja Momčilović/ })).toBeVisible()
    expect(clubLine()).toContain('U timu Dunavski trkači od 2027.')
  }, SEVERAL_SCREENS)

  /**
   * AND A WOMAN WHO ACCEPTS IS TOLD "Prihvatila si" (PDL P18, 18.10.2026, „I rečenice „Prihvatio/la
   * si…” i „…poslao/la…” biraju reč po polu člana koji čita"). The walk above has a man accept and
   * reads "Prihvatio"; here Ivona is asked by Dunavski trkači, whose leader is a man, and the visit
   * began as `000007`, also a man, so a screen taking the word from anybody but her writes "Prihvatio".
   */
  it('tells a woman who accepted it "Prihvatila si", and not the man\'s word', async () => {
    const user = setupUser()

    renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000006" />
        <Become who="000006" />
      </>,
    )

    await user.click(await screen.findByRole('button', { name: 'pozovi 000006 u tim 1' }))
    await user.click(screen.getByRole('button', { name: 'postani 000006' }))
    await openTheInvitation(user)
    await user.click(await screen.findByRole('button', { name: 'Prihvati' }))

    expect(await screen.findByText(/Prihvatila si ovaj poziv i od sezone 2027 trčiš za tim/)).toBeVisible()
    expect(screen.queryByText(/Prihvatio si/)).toBeNull()
  }, SEVERAL_SCREENS)

  it('writes nothing when it is refused, and says so where the buttons were', async () => {
    const user = setupUser()
    const { router } = renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Become who="000002" />
      </>,
    )

    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))
    await user.click(screen.getByRole('button', { name: 'postani 000002' }))
    await openTheInvitation(user)
    await user.click(await screen.findByRole('button', { name: 'Odbij' }))

    /* The message stays: deleting somebody's mail would delete the answer to „what happened to
       that invitation" (PDL, 06.09.2026). What goes is the pair of buttons. */
    expect(await screen.findByText(/Ovaj poziv više ne stoji/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Prihvati' })).toBeNull()

    await router.navigate(FREE)

    expect(
      await screen.findByRole('heading', { level: 1, name: /Relja Momčilović/ }),
    ).toBeVisible()
    expect(clubLine()).toContain('Bez tima')
  }, SEVERAL_SCREENS)
})

describe('a member who is asked by more than one team', () => {
  it('stops offering „Prihvati" on the other invitation once one is accepted', async () => {
    const user = setupUser()

    renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Invite from={VARDAR} who="000002" />
        <Become who="000002" />
      </>,
    )

    /* Dunavski trkači ask first, then Vardar, so the two invitations differ in the team as well
       as in the identity: the same team asking twice is refused by the route
       (`heHasAlreadyBeenAsked`), and it is the wrong shape for this question. */
    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))
    await user.click(screen.getByRole('button', { name: 'pozovi 000002 u tim 3' }))

    await user.click(screen.getByRole('button', { name: 'postani 000002' }))

    const both = (await inbox(user)).filter((one) => /Poziv u tim/.test(one.textContent ?? ''))

    expect(both).toHaveLength(2)

    /* Newest first, so the one Dunavski trkači sent is last. */
    await user.click(must(both[1], 'the invitation Dunavski trkači sent'))
    await user.click(await screen.findByRole('button', { name: 'Prihvati' }))

    const after = (await inbox(user)).filter((one) => /Poziv u tim/.test(one.textContent ?? ''))

    await user.click(must(after[0], 'the invitation Vardar sent, which nobody answered'))

    /* **The right to answer is worked out when the message is drawn, not remembered on it.**
       Three teams may ask the same person on the same day and none of them knows about the
       others, so „already answered" cannot be a flag on any one of them (PDL, 06.09.2026). */
    expect(await screen.findByText(/Već si u timu Dunavski trkači/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Prihvati' })).toBeNull()
  }, SEVERAL_SCREENS)

  /**
   * AND WHEN THE ONE WHO WAS OVERTAKEN IS A WOMAN, THE WORD IS "ušla" (PDL P18, 18.10.2026,
   * "I tri rečenice na ekranima sa „ušao/la” biraju reč po polu").
   *
   * <p>The walk above has a man read it. Here Ivona is asked by both clubs, goes into Vardarski
   * krug and reads the invitation of Dunavski trkači. The sentence is about her and she is the one
   * reading it, and everybody else in the walk is a man: the reader the visit began as (`000007`)
   * and the leader of the club she left waiting. A screen that took the word from anybody but her
   * writes "ušao" here.
   */
  it('says "ušla" on the invitation she was overtaken on, when the reader is a woman', async () => {
    const user = setupUser()

    renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000006" />
        <Invite from={VARDAR} who="000006" />
        <Become who="000006" />
      </>,
    )

    await user.click(await screen.findByRole('button', { name: 'pozovi 000006 u tim 1' }))
    await user.click(screen.getByRole('button', { name: 'pozovi 000006 u tim 3' }))

    await user.click(screen.getByRole('button', { name: 'postani 000006' }))

    const both = (await inbox(user)).filter((one) => /Poziv u tim/.test(one.textContent ?? ''))

    expect(both).toHaveLength(2)

    /* Newest first, so the one Vardarski krug sent is first and the one Dunavski trkači sent last. */
    await user.click(must(both[0], 'the invitation Vardarski krug sent'))
    await user.click(await screen.findByRole('button', { name: 'Prihvati' }))

    const after = (await inbox(user)).filter((one) => /Poziv u tim/.test(one.textContent ?? ''))

    await user.click(must(after[1], 'the invitation Dunavski trkači sent, which nobody answered'))

    expect(await screen.findByText(/Već si u timu Vardarski krug/)).toBeVisible()
    expect(screen.queryByText(/ušao/)).toBeNull()
  }, SEVERAL_SCREENS)

  it('tells the team that was left waiting, and not the team that was joined', async () => {
    const user = setupUser()

    renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Invite from={VARDAR} who="000002" />
        <Become who="000003" />
        <Become who="000002" />
        <Become who="000001" />
      </>,
    )

    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))
    await user.click(screen.getByRole('button', { name: 'pozovi 000002 u tim 3' }))

    await user.click(screen.getByRole('button', { name: 'postani 000002' }))

    const both = (await inbox(user)).filter((one) => /Poziv u tim/.test(one.textContent ?? ''))

    await user.click(must(both[1], 'the invitation from Dunavski trkači'))
    await user.click(await screen.findByRole('button', { name: 'Prihvati' }))

    /* **To whoever leads the team now, worked out from its roster.** 000003 leads Vardar, and
       what this case says is that the notice went to the team that was left waiting and not to
       the one that was joined. 000001 leads Dunavski trkači and is the third party here: he was
       never asked anything and must be told nothing. */
    await user.click(screen.getByRole('button', { name: 'postani 000001' }))

    expect(
      (await inbox(user)).filter((one) => /ostao bez odgovora/.test(one.textContent ?? '')),
    ).toEqual([])

    await user.click(screen.getByRole('button', { name: 'postani 000003' }))

    const sent = (await inbox(user)).filter((one) => /ostao bez odgovora/.test(one.textContent ?? ''))

    expect(sent).toHaveLength(1)

    /* And what it says, which is the only thing it carries. Written from what this door has in
       hand, and this door has different things in hand from the other two. */
    await user.click(must(sent[0], 'the notice Vardar was sent'))

    expect(
      await screen.findByText(/Relja Momčilović je u međuvremenu ušao u tim "Dunavski trkači"/),
    ).toBeVisible()
  }, SEVERAL_SCREENS)

  /**
   * AND WHEN THE ONE WHO WENT IS A WOMAN, THE WORD IS "ušla" (PDL P18, 18.10.2026).
   *
   * <p>The walk above has a man go and the word is his. Here Ivona is asked by both clubs and
   * goes into the one that asked last, so the club that is left waiting is Dunavski trkači,
   * whose leader is a man: the reader and the one who went are of opposite sexes, as they are
   * in the walk above the other way round, and a screen that took the word from the reader
   * writes "ušao" in this walk and "ušla" in that one.
   */
  it('says "ušla" when the one who went into the other club is a woman', async () => {
    const user = setupUser()

    renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000006" />
        <Invite from={VARDAR} who="000006" />
        <Become who="000006" />
        <Become who="000001" />
      </>,
    )

    await user.click(await screen.findByRole('button', { name: 'pozovi 000006 u tim 1' }))
    await user.click(screen.getByRole('button', { name: 'pozovi 000006 u tim 3' }))

    await user.click(screen.getByRole('button', { name: 'postani 000006' }))

    const both = (await inbox(user)).filter((one) => /Poziv u tim/.test(one.textContent ?? ''))

    /* Newest first, so the one Vardarski krug sent is first. */
    await user.click(must(both[0], 'the invitation Vardarski krug sent'))
    await user.click(await screen.findByRole('button', { name: 'Prihvati' }))

    await user.click(screen.getByRole('button', { name: 'postani 000001' }))

    const sent = (await inbox(user)).filter((one) => /ostao bez odgovora/.test(one.textContent ?? ''))

    expect(sent).toHaveLength(1)

    await user.click(must(sent[0], 'the notice Dunavski trkači were sent'))

    expect(
      await screen.findByText(/Ivona Stamenkovska je u međuvremenu ušla u tim "Vardarski krug"/),
    ).toBeVisible()
  }, SEVERAL_SCREENS)
})

describe('what is left when a team goes away', () => {
  it('says so, instead of two buttons, when the team that asked is gone', async () => {
    const user = setupUser()

    renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Become who="000002" />
        <Delete team="1" />
      </>,
    )

    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))
    await user.click(screen.getByRole('button', { name: 'obriši 1' }))
    await user.click(screen.getByRole('button', { name: 'postani 000002' }))
    await openTheInvitation(user)

    /* A team that is no longer there cannot take anybody in, and „Prihvati" would write a
       team on the record that names nothing. The message stays and says what happened, which
       is what every other closed invitation does. */
    expect(await screen.findByText(/Tim koji te je pozvao više ne postoji/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Prihvati' })).toBeNull()
  }, SEVERAL_SCREENS)

  it('tells nobody about a missed invitation when the team that sent it has emptied', async () => {
    const user = setupUser()

    renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Invite from={VARDAR} who="000002" />
        <Become who="000003" />
        <Become who="000002" />
        <Empty team={['000003', '000009', '000015', '000021', '000027']} />
      </>,
    )

    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))
    await user.click(screen.getByRole('button', { name: 'pozovi 000002 u tim 3' }))

    /* Vardar loses both of its members after it has asked. Its question is still open and
       nobody is left to be told about it: „Tim koji nema nijednog člana ne dobija poruku,
       jer nema kome" (PDL, 06.09.2026). Without this the notice is addressed to nobody and
       lands in the inbox of every member of the league, because an empty address is the
       league (`Message.to`). */
    await user.click(
      screen.getByRole('button', { name: 'isprazni 000003 000009 000015 000021 000027' }),
    )
    await user.click(screen.getByRole('button', { name: 'postani 000002' }))

    const both = (await inbox(user)).filter((one) => /Poziv u tim/.test(one.textContent ?? ''))

    await user.click(must(both[1], 'the invitation Dunavski trkači sent'))
    await user.click(await screen.findByRole('button', { name: 'Prihvati' }))

    /* **Read in the inbox the notice would have gone to, not in the invited member's.**
       Anđelija leads Vardar while it has anybody in it, so she is the one who is told in the
       case above and the one who must be told nothing here. Read
       in Relja's inbox instead, this would pass whether the notice was sent or not, because
       it never goes to him either way.

       All five of Vardar's members are cleared and not two: with three left the team still
       has somebody at its head, the notice goes out, and the case says „nobody was told"
       while somebody was (measured, 06.09.2026). */
    await user.click(screen.getByRole('button', { name: 'postani 000003' }))

    expect(
      (await inbox(user)).filter((one) => /ostao bez odgovora/.test(one.textContent ?? '')),
    ).toEqual([])
  }, SEVERAL_SCREENS)
})

describe('the transfer window holds the answer as well as the question', () => {
  it('does not offer „Prihvati" once the window has shut, and says the invitation expired', async () => {
    const user = setupUser()

    renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Become who="000002" />
        <Day on="2027-04-05" />
      </>,
    )

    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))
    await user.click(screen.getByRole('button', { name: 'postani 000002' }))
    await openTheInvitation(user)

    expect(await screen.findByRole('button', { name: 'Prihvati' })).toBeVisible()

    /* **Five days into April, and the door is shut.** Until 22.12.2026 it shut on 1 January and
       this case stood on 5 January; the owner then opened 1 January to 31 March to a member with no
       team (PDL P13, „Od 1. januara do 31. marta član koji nema tim sme da uđe u tim”), so the shut
       day is now one after 31 March. The season written is a separate question and lives in
       `seasonATeamIsEnteredFor`. */
    await user.click(screen.getByRole('button', { name: 'danas je 2027-04-05' }))

    expect(await screen.findByText(/Ovaj poziv je istekao 31\. marta/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Prihvati' })).toBeNull()

    /* **„Odbij" stays.** Refusing writes nothing about any squad; held by the window too, a
       member asked on 30 December could neither take the offer nor be rid of it until the
       following October, while the club kept them on its list of open questions the whole
       time (review, 06.09.2026). */
    expect(screen.getByRole('button', { name: 'Odbij' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Odbij' }))

    expect(await screen.findByText(/Ovaj poziv više ne stoji/)).toBeVisible()
  }, SEVERAL_SCREENS)
})

describe('the third door writes the season the other two write', () => {
  it('puts a founder in their club from the season the proposal was sent for, even when approved late', async () => {
    /* The route names the season off the day the proposal was SENT (owner, 22.12.2026, PDL P13, (e)):
       sent in the window of 2026 it is 2027, approved whenever. The fake has no clock and is told. */
    queue?.stop()
    queue = fakeQueue([], 2027)

    const user = setupUser()
    const { router } = renderAt(
      '/sr/novi-tim',
      'moderator',
      '000002',
      undefined,
      IN_WINDOW,
      <Day on="2027-11-21" />,
    )

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači Morave')
    await typeATownTheCodebookKnows(user, 'Čačak', 'RS')
    await user.type(screen.getByLabelText(/^Opis tima/), 'Trčimo zajedno već tri godine.')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))

    await screen.findByRole('heading', { name: 'Predlog je poslat' })

    /* **Sent in one window and decided in the next one**, which is the moderator's own day and not
       the member's: „računa se dan kad je predlog poslat, da član ne trpi zbog čekanja”. On the day it
       is decided a team is entered for 2028, so a screen that worked the season out of its own today
       instead of reading what the route wrote says 2028 here. */
    await user.click(screen.getByRole('button', { name: 'danas je 2027-11-21' }))
    await asTheSuperadmin(user, router)

    const heading = await theHeadingOfTheCard(user, 'Trkači Morave')
    const card = within(must(heading.closest('li'), 'the card the proposal stands on'))

    await user.click(card.getByRole('button', { name: 'Odobri' }))
    await router.navigate(FREE)

    expect(await screen.findByRole('heading', { level: 1, name: /Relja Momčilović/ })).toBeVisible()
    expect(clubLine()).toContain('U timu Trkači Morave od 2027.')

    /* And the same line on „Priznanja", which reads the teams through the same overlay since „Pozovi u
       tim" stands there too (owner, 06.11.2026): a club founded during this visit is on both parts of
       the profile or on neither. */
    await router.navigate(`${FREE}/priznanja`)

    expect(await screen.findByRole('heading', { name: /^BTL pehari/ })).toBeVisible()
    expect(clubLine()).toContain('U timu Trkači Morave od 2027.')
  }, SEVERAL_SCREENS)
})

describe('which day the answer is read off', () => {
  it('writes the season of the day it is answered, not of the day it was sent', async () => {
    const user = setupUser()
    const { router } = renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Become who="000002" />
        <Day on="2027-11-21" />
      </>,
    )

    /* **Two windows apart, which is the only setup that separates the two days.** A portal
       read on the day the invitation was sent gives the same answer whichever day the season
       is read off, so every case until now was satisfied by either: measured 06.09.2026,
       `transfersTakeEffect(invitation.date)` left the whole package green.

       The state is one the portal allowed until 22.12.2026 („Poziv van roka čeka, ne propada", PDL,
       06.09.2026); since then such an invitation expires at the end of 31 March and the server takes
       it away, and this store, which has no server, still keeps it. Sent in the 2026 window,
       answered in the 2027 one, the member runs for the club from 2028. Read off the day it
       was sent it would be 2027, a season already run from end to end, and the club would
       count every result that member has. */
    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))
    await user.click(screen.getByRole('button', { name: 'danas je 2027-11-21' }))
    await user.click(screen.getByRole('button', { name: 'postani 000002' }))
    await openTheInvitation(user)
    await user.click(await screen.findByRole('button', { name: 'Prihvati' }))

    /* And the sentence names the season written, 2028, not the one the invitation was sent for. */
    expect(
      await screen.findByText('Prihvatio si ovaj poziv i od sezone 2028 trčiš za tim "Dunavski trkači".'),
    ).toBeVisible()

    await router.navigate(FREE)

    expect(await screen.findByRole('heading', { level: 1, name: /Relja Momčilović/ })).toBeVisible()
    expect(clubLine()).toContain('U timu Dunavski trkači od 2028.')
  }, SEVERAL_SCREENS)

  it('dates the notice by the day it is sent, not by the day the invitation was', async () => {
    const user = setupUser()

    renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Invite from={VARDAR} who="000002" />
        <Become who="000003" />
        <Become who="000002" />
        <Day on="2027-11-21" />
        <Day on="2027-11-30" />
      </>,
    )

    /* The notice to the club left waiting carries a day, and it is drawn in the panel and in
       „Sve poruke". Read off the invitation it answers rather than off the clock, a thing that
       happened in October 2027 is filed under October 2026 (review, 06.09.2026). Same two
       windows, because on one day the two are the same string. */
    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))
    await user.click(screen.getByRole('button', { name: 'pozovi 000002 u tim 3' }))

    await user.click(screen.getByRole('button', { name: 'danas je 2027-11-21' }))
    await user.click(screen.getByRole('button', { name: 'postani 000002' }))

    const both = (await inbox(user)).filter((one) => /Poziv u tim "/.test(one.textContent ?? ''))

    await user.click(must(both[1], 'the invitation Dunavski trkači sent'))
    await user.click(await screen.findByRole('button', { name: 'Prihvati' }))

    /* Read on a **third** day, so the day the notice carries is not also the day the panel is
       drawn on: written the same day, „the message's day" and „today" are one string and the
       assertion would pass on a panel that drew the clock (review, 06.09.2026). */
    await user.click(screen.getByRole('button', { name: 'danas je 2027-11-30' }))
    await user.click(screen.getByRole('button', { name: 'postani 000003' }))

    const told = (await inbox(user)).filter((one) => /ostao bez odgovora/.test(one.textContent ?? ''))

    expect(must(told[0], 'the notice Vardar was sent').textContent).toContain('21. 11. 2027.')
  }, SEVERAL_SCREENS)

})

describe('the day the notice carries, on the other two doors', () => {
  it('leaves the day of the notice to the route, and writes no notice of its own, on the road through the queue', async () => {
    const user = setupUser()
    const { router } = renderAt(
      FREE,
      'moderator',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Become who="000002" />
        <Become who="000001" />
        <Become who="000007" />
        <Day on="2027-01-05" />
        <Day on="2027-02-10" />
      </>,
    )

    /* And the third door, for the same reason. A proposal sent inside the window and approved
       after it is a state the queue allows on purpose, and the notice is about the approval. */
    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))

    await user.click(screen.getByRole('button', { name: 'postani 000002' }))
    await router.navigate('/sr/novi-tim')

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači Morave')
    await typeATownTheCodebookKnows(user, 'Čačak', 'RS')
    await user.type(screen.getByLabelText(/^Opis tima/), 'Trčimo zajedno već tri godine.')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))

    await screen.findByRole('heading', { name: 'Predlog je poslat' })

    await user.click(screen.getByRole('button', { name: 'danas je 2027-01-05' }))
    await user.click(screen.getByRole('button', { name: 'postani 000007' }))
    await asTheSuperadmin(user, router)

    const heading = await theHeadingOfTheCard(user, 'Trkači Morave')
    const card = within(must(heading.closest('li'), 'the card the proposal stands on'))

    await user.click(card.getByRole('button', { name: 'Odobri' }))

    /* THE NOTICE TO THE TEAMS THAT HAD ASKED HIM IS THE ROUTE'S SINCE 23.11.2026, written in the one
       transaction that makes the team (`FoundingATeam`, `TeamJoiningWriteApi.theOtherTeamsThatAskedHim`),
       and its sentence, its day and the word „ušao" or „ušla" are measured in Java
       (`VerificationWriteApiTest`, `TeamJoiningWriteApiTest`). What stays on this screen is two
       things, held here: the approval is asked of the route, and a second notice is not written
       beside the route's - the one these cases used to read out of the session is the copy that
       stood beside the server's own. */
    await waitFor(() => {
      expect(decisionsSent()).toHaveLength(1)
    })

    await user.click(screen.getByRole('button', { name: 'postani 000001' }))

    expect(
      (await inbox(user)).filter((one) => /ostao bez odgovora/.test(one.textContent ?? '')),
    ).toEqual([])
  }, SEVERAL_SCREENS)
})

describe('the third door, and the team that was joined', () => {
  it('leaves the telling of the team that was waiting to the route when a moderator approves the team', async () => {
    const user = setupUser()
    const { router } = renderAt(
      FREE,
      'moderator',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Become who="000002" />
        <Become who="000003" />
        <Become who="000001" />
      </>,
    )

    /* Dunavski trkači ask Relja, and Relja meanwhile founds a club of his own. Approving the
       proposal writes the team on his record exactly as the other two doors do
       (`admin/PendingQueue.tsx`), so it owes the same: the question Dunavski trkači are waiting
       on has ended, and they are told. Walked as a superadmin because the walk crosses into
       the administration, which is shut to a competitor. */
    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))

    await user.click(screen.getByRole('button', { name: 'postani 000002' }))
    await router.navigate('/sr/novi-tim')

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači Morave')
    await typeATownTheCodebookKnows(user, 'Čačak', 'RS')
    await user.type(screen.getByLabelText(/^Opis tima/), 'Trčimo zajedno već tri godine.')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))

    await screen.findByRole('heading', { name: 'Predlog je poslat' })
    await asTheSuperadmin(user, router)

    const heading = await theHeadingOfTheCard(user, 'Trkači Morave')
    const card = within(must(heading.closest('li'), 'the card the proposal stands on'))

    await user.click(card.getByRole('button', { name: 'Odobri' }))

    /* THE NOTICE TO THE TEAMS THAT HAD ASKED HIM IS THE ROUTE'S SINCE 23.11.2026, written in the one
       transaction that makes the team (`FoundingATeam`, `TeamJoiningWriteApi.theOtherTeamsThatAskedHim`),
       and its sentence, its day and the word „ušao" or „ušla" are measured in Java
       (`VerificationWriteApiTest`, `TeamJoiningWriteApiTest`). What stays on this screen is two
       things, held here: the approval is asked of the route, and a second notice is not written
       beside the route's - the one these cases used to read out of the session is the copy that
       stood beside the server's own. */
    await waitFor(() => {
      expect(decisionsSent()).toHaveLength(1)
    })

    await user.click(screen.getByRole('button', { name: 'postani 000001' }))

    expect(
      (await inbox(user)).filter((one) => /ostao bez odgovora/.test(one.textContent ?? '')),
    ).toEqual([])
  }, SEVERAL_SCREENS)

  it('leaves the naming of the member and the club to the route, on the road through the queue', async () => {
    const user = setupUser()
    const { router } = renderAt(
      FREE,
      'moderator',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Become who="000002" />
        <Become who="000001" />
        <Become who="000007" />
      </>,
    )

    /* The body carries the only two facts the notice has, and each of the three doors writes
       them from something different. Read on one door only, the other two may write anything:
       measured 06.09.2026, both `{ name: '', team: '' }` mutations left the whole package
       green. This is the door through the moderator's queue; the one through the team's page
       is read a few cases above. */
    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))

    await user.click(screen.getByRole('button', { name: 'postani 000002' }))
    await router.navigate('/sr/novi-tim')

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači Morave')
    await typeATownTheCodebookKnows(user, 'Čačak', 'RS')
    await user.type(screen.getByLabelText(/^Opis tima/), 'Trčimo zajedno već tri godine.')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))

    await screen.findByRole('heading', { name: 'Predlog je poslat' })
    await asTheSuperadmin(user, router)

    const heading = await theHeadingOfTheCard(user, 'Trkači Morave')
    const card = within(must(heading.closest('li'), 'the card the proposal stands on'))

    /* **The proposal is approved by somebody else**, because the sentence names whoever went
       into the club and this door has two people in hand: the member on the queue item and the
       member at the keyboard. Approved by the same person, those two are one string and the
       case says nothing about which of them is written: measured 06.09.2026, reading the name
       off the session instead of off the queue item left the whole package green, and every
       waiting club would have been told that the moderator had joined a club. */
    await user.click(screen.getByRole('button', { name: 'postani 000007' }))
    await user.click(card.getByRole('button', { name: 'Odobri' }))

    /* THE NOTICE TO THE TEAMS THAT HAD ASKED HIM IS THE ROUTE'S SINCE 23.11.2026, written in the one
       transaction that makes the team (`FoundingATeam`, `TeamJoiningWriteApi.theOtherTeamsThatAskedHim`),
       and its sentence, its day and the word „ušao" or „ušla" are measured in Java
       (`VerificationWriteApiTest`, `TeamJoiningWriteApiTest`). What stays on this screen is two
       things, held here: the approval is asked of the route, and a second notice is not written
       beside the route's - the one these cases used to read out of the session is the copy that
       stood beside the server's own. */
    await waitFor(() => {
      expect(decisionsSent()).toHaveLength(1)
    })

    await user.click(screen.getByRole('button', { name: 'postani 000001' }))

    expect(
      (await inbox(user)).filter((one) => /ostao bez odgovora/.test(one.textContent ?? '')),
    ).toEqual([])
  }, SEVERAL_SCREENS)

  it('leaves the word of the notice to the route when the one who founded it is a woman', async () => {
    const user = setupUser()
    const { router } = renderAt(
      FREE,
      'moderator',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000006" />
        <Become who="000006" />
        <Become who="000001" />
        <Become who="000007" />
      </>,
    )

    await user.click(await screen.findByRole('button', { name: 'pozovi 000006 u tim 1' }))

    await user.click(screen.getByRole('button', { name: 'postani 000006' }))
    await router.navigate('/sr/novi-tim')

    await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkačice Morave')
    await typeATownTheCodebookKnows(user, 'Čačak', 'RS')
    await user.type(screen.getByLabelText(/^Opis tima/), 'Trčimo zajedno već tri godine.')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))

    await screen.findByRole('heading', { name: 'Predlog je poslat' })
    await asTheSuperadmin(user, router)

    const heading = await theHeadingOfTheCard(user, 'Trkačice Morave')
    const card = within(must(heading.closest('li'), 'the card the proposal stands on'))

    /* Approved by somebody else, for the reason given in the walk above, and the one who is told
       is a man: Dunavski trkači are led by Vladan. */
    await user.click(screen.getByRole('button', { name: 'postani 000007' }))
    await user.click(card.getByRole('button', { name: 'Odobri' }))

    /* THE NOTICE TO THE TEAMS THAT HAD ASKED HIM IS THE ROUTE'S SINCE 23.11.2026, written in the one
       transaction that makes the team (`FoundingATeam`, `TeamJoiningWriteApi.theOtherTeamsThatAskedHim`),
       and its sentence, its day and the word „ušao" or „ušla" are measured in Java
       (`VerificationWriteApiTest`, `TeamJoiningWriteApiTest`). What stays on this screen is two
       things, held here: the approval is asked of the route, and a second notice is not written
       beside the route's - the one these cases used to read out of the session is the copy that
       stood beside the server's own. */
    await waitFor(() => {
      expect(decisionsSent()).toHaveLength(1)
    })

    await user.click(screen.getByRole('button', { name: 'postani 000001' }))

    expect(
      (await inbox(user)).filter((one) => /ostao bez odgovora/.test(one.textContent ?? '')),
    ).toEqual([])
  }, SEVERAL_SCREENS)

})

describe('the way to the answer', () => {
  it('opens from the list of all messages, not only from the panel in the header', async () => {
    const user = setupUser()
    const { router } = renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Become who="000002" />
      </>,
    )

    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))
    await user.click(screen.getByRole('button', { name: 'postani 000002' }))
    await router.navigate('/sr/poruke')

    /* **„Sve poruke" is where the panel sends a member who wants to read properly.** It wrote
       every message out whole and linked to none of them, which was enough while every message
       told something; one of them now asks, and a member who read „Tim te poziva" here had no
       way to answer and no way to reach the screen that has one (review, 06.09.2026).

       Read inside the list itself, because the panel in the header keeps its own links in the
       document and would answer this on its own. And once the screen is the one asked for: the profile it was
       left from has a list too, his records (25.12.2026), and still stands while the messages load. */
    await screen.findByRole('heading', { level: 1, name: 'Poruke' })
    const list = within(await screen.findByRole('list'))

    await user.click(list.getByRole('link', { name: /Poziv u tim/ }))

    expect(await screen.findByRole('button', { name: 'Prihvati' })).toBeVisible()
  }, SEVERAL_SCREENS)
})

describe('what the invitation must not be confused with', () => {
  it('never hands a refused invitation to the next person the team asks', async () => {
    const user = setupUser()

    renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Invite from={DUNAV} who="000004" />
        <Become who="000002" />
      </>,
    )

    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))
    await user.click(screen.getByRole('button', { name: 'postani 000002' }))
    await openTheInvitation(user)
    await user.click(await screen.findByRole('button', { name: 'Odbij' }))

    /* The list of open invitations has just shortened, and the next identity is counted from
       the highest ever given rather than from how many there are (`SessionProvider`). Counted,
       the second invitation is handed the identity the refused one still names: Relja's own
       refused message offers „Prihvati" again and pressing it puts **Časlav** in the club
       (review, 06.09.2026). */
    await user.click(screen.getByRole('button', { name: 'pozovi 000004 u tim 1' }))

    await user.click(screen.getByRole('button', { name: 'postani 000002' }))
    await openTheInvitation(user)

    expect(await screen.findByText(/Ovaj poziv više ne stoji/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Prihvati' })).toBeNull()
  }, SEVERAL_SCREENS)

  it('leaves every message that is not an invitation exactly as it was', async () => {
    const user = setupUser()

    renderAt('/sr/poruke', 'competitor', '000007')

    /* The plan for this increment named this as the likeliest fault of the lot: every message
       the portal has ever written is a message that tells, and drawing the answer unless a
       message says otherwise puts two buttons under all of them.

       **Walked on a message the SERVER kept, since 28.09.2026.** It was walked on the records
       the bundle seeded into every session until then, and PDL 34 („NECU MOCK PODATKE NIGDE",
       owner) took those out. A served row is the better half to ask anyway: the two question
       keys deliberately do not cross over into one (`data/useResource.ts`, `asServed`), so „this
       message is not an invitation" is true of it by construction rather than by fixture. The
       heading is named so that an empty list or the wrong screen fails here instead of being
       answered by whatever heading the page happened to draw. */
    const first = (await inbox(user))[0]

    await user.click(must(first, 'the first message in the inbox'))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Fotografija je prihvaćena' }),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Prihvati' })).toBeNull()
    expect(screen.queryByText(/poziv/i)).toBeNull()
  }, SEVERAL_SCREENS)

  it('ends the other clubs\' questions for good, and not only while the member has a club', async () => {
    const user = setupUser()

    renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Invite from={VARDAR} who="000002" />
        <Become who="000002" />
        <Delete team="1" />
      </>,
    )

    /* **Closing has to be measured where having a club stops covering for it.** Every other
       case reads the other invitation while the member is in a club, and there the message
       says „you joined elsewhere" whether the record was closed or not: the sentence is chosen
       by the club, so closing can be switched off entirely and nothing goes red (review,
       06.09.2026, measured on the whole package).

       So the club is deleted afterwards and the member is in none again. Left open, Vardar's
       question offers „Prihvati" a second time — about a question Vardar has already been told
       went unanswered. */
    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))
    await user.click(screen.getByRole('button', { name: 'pozovi 000002 u tim 3' }))

    await user.click(screen.getByRole('button', { name: 'postani 000002' }))

    const both = (await inbox(user)).filter((one) => /Poziv u tim/.test(one.textContent ?? ''))

    await user.click(must(both[1], 'the invitation Dunavski trkači sent'))
    await user.click(await screen.findByRole('button', { name: 'Prihvati' }))

    await user.click(screen.getByRole('button', { name: 'obriši 1' }))

    const after = (await inbox(user)).filter((one) => /Poziv u tim/.test(one.textContent ?? ''))

    await user.click(must(after[0], 'the invitation Vardar sent, which nobody answered'))

    expect(await screen.findByText(/Ovaj poziv više ne stoji/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Prihvati' })).toBeNull()
  }, SEVERAL_SCREENS)

  it('does not come back to life when the club that took them in is deleted', async () => {
    const user = setupUser()

    renderAt(
      FREE,
      'competitor',
      '000007',
      undefined,
      IN_WINDOW,
      <>
        <Invite from={DUNAV} who="000002" />
        <Become who="000002" />
        <Delete team="1" />
      </>,
    )

    /* **The accepted invitation is the one that is not closed**, so that the member's own copy
       of the message can name the club that asked. Left at that, the question would be open
       again the moment they were out of a club, and the club's page would list it as waiting.

       The portal has one road out of a club and it takes the club with it: no form carries a
       team field, and both places that clear it (`AdminTeams`, `TeamDetail`) are deleting the
       club itself. So the message answers with the club being gone rather than with two
       buttons, and there is nothing to come back to. Written as a case because it is the only
       thing standing between the kept record and a question that answers itself twice
       (review, 06.09.2026). */
    await user.click(await screen.findByRole('button', { name: 'pozovi 000002 u tim 1' }))
    await user.click(screen.getByRole('button', { name: 'postani 000002' }))
    await openTheInvitation(user)
    await user.click(await screen.findByRole('button', { name: 'Prihvati' }))

    expect(await screen.findByText(/Prihvatio si ovaj poziv/)).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'obriši 1' }))

    expect(await screen.findByText(/Tim koji te je pozvao više ne postoji/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Prihvati' })).toBeNull()
  }, SEVERAL_SCREENS)

})

/**
 * THE INVITATION THE BROWSER HOLDS TAKES THE READER'S SEX FROM THE READER'S OWN RECORD, AND THE WHOLE
 * ANSWER WAITS FOR IT (PDL, 20.10.2026, „Odgovor na poziv u tim čeka pol sa članovog naloga": „(1) Dok se
 * nalog čitaoca još čita, ceo odgovor čeka: dugmad i rečenica se pojave zajedno kad nalog stigne, kao
 * svuda drugde na portalu, pa članica nikad ne vidi muški oblik. (2) Ako nalog ne može da se pročita, ekran
 * kaže da čitanje nije uspelo, uz ponovni pokušaj, kao svako drugo neuspelo čitanje; ništa se ne
 * pogađa.").
 *
 * <p>`member/InvitationAnswer.tsx` read the sex off the public list (`/api/competitors`, `where
 * AMemberIsActive`), so a woman whose fee has lapsed read „Prihvatio" and „ušao" (PENDING, review of PR 604).
 * It is read off `GET /api/me` now, and every value an assertion here reads has somewhere ELSE it could
 * have come from: the list is made to say the OPPOSITE of the reader's own record in both directions,
 * and the inviter is of the other sex than the reader in the second.
 */
describe('the invitation answer reads the reader\'s own record', () => {
  const ON_FILE: { memberNumber: string; gender: 'M' | 'F' }[] = JSON.parse(
    readFileSync(join(process.cwd(), 'src/test/mock/competitors.json'), 'utf-8'),
  )

  /** The public list with one member's sex changed to the opposite of what his record says. */
  function listSaying(memberNumber: string, gender: 'M' | 'F') {
    return serverThat((path) =>
      path === '/api/competitors'
        ? new Response(
            JSON.stringify(
              ON_FILE.map((one) => (one.memberNumber === memberNumber ? { ...one, gender } : one)),
            ),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        : null,
    )
  }

  /** `GET /api/me` as the server answers the member the cookie names now, whose sex is on file. */
  function hisRecord(): Response {
    const who = whoTheCookieCurrentlyNames()
    const row = ON_FILE.find((one) => one.memberNumber === who?.memberNumber)

    return who === null || row === undefined
      ? new Response(null, { status: 401 })
      : new Response(
          JSON.stringify({
            role: 'competitor',
            account: 1,
            member: {
              ...aLapsedMembersPage,
              memberNumber: row.memberNumber,
              gender: row.gender,
              active: true,
            },
            seasonsOpenForAReport: [2027],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
  }

  /** The invitation opened, with `beforeOpening` run in the instant before the message is. */
  async function openedAfter(user: ReturnType<typeof setupUser>, beforeOpening: () => void) {
    const waiting = (await inbox(user)).filter((one) => /Poziv u tim/.test(one.textContent ?? ''))

    beforeOpening()

    await user.click(must(waiting[0], 'an invitation in the inbox'))
  }

  it('says "Prihvatila" to a woman the public list calls a man', async () => {
    const user = setupUser()
    const list = listSaying('000006', 'M')

    try {
      renderAt(
        FREE,
        'competitor',
        '000007',
        undefined,
        IN_WINDOW,
        <>
          <Invite from={DUNAV} who="000006" />
          <Become who="000006" />
        </>,
      )

      await user.click(await screen.findByRole('button', { name: 'pozovi 000006 u tim 1' }))
      await user.click(screen.getByRole('button', { name: 'postani 000006' }))
      await openTheInvitation(user)
      await user.click(await screen.findByRole('button', { name: 'Prihvati' }))

      expect(await screen.findByText(/Prihvatila si ovaj poziv/)).toBeVisible()
      expect(screen.queryByText(/Prihvatio si/)).toBeNull()
    } finally {
      list.stop()
    }
  }, SEVERAL_SCREENS)

  it('says "Prihvatio" to a man the public list calls a woman, when a woman leads the team that asked', async () => {
    const user = setupUser()
    const list = listSaying('000004', 'F')

    try {
      renderAt(
        FREE,
        'competitor',
        '000007',
        undefined,
        IN_WINDOW,
        <>
          <Invite from={VARDAR} who="000004" />
          <Become who="000004" />
        </>,
      )

      await user.click(await screen.findByRole('button', { name: 'pozovi 000004 u tim 3' }))
      await user.click(screen.getByRole('button', { name: 'postani 000004' }))
      await openTheInvitation(user)
      await user.click(await screen.findByRole('button', { name: 'Prihvati' }))

      expect(await screen.findByText(/Prihvatio si ovaj poziv/)).toBeVisible()
      expect(screen.queryByText(/Prihvatila si/)).toBeNull()
    } finally {
      list.stop()
    }
  }, SEVERAL_SCREENS)

  it('draws neither button nor sentence while her record is read, and both when it lands', async () => {
    const user = setupUser()
    let release = (): void => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let holding = false
    let asks = 0
    const server = serverThat((path) => {
      if (path !== '/api/me' || !holding) {
        return null
      }

      asks += 1

      return held.then(hisRecord)
    })

    try {
      renderAt(
        FREE,
        'competitor',
        '000007',
        undefined,
        IN_WINDOW,
        <>
          <Invite from={DUNAV} who="000006" />
          <Become who="000006" />
        </>,
      )

      await user.click(await screen.findByRole('button', { name: 'pozovi 000006 u tim 1' }))
      await user.click(screen.getByRole('button', { name: 'postani 000006' }))
      await openedAfter(user, () => {
        holding = true
      })

      await screen.findByRole('heading', { level: 1, name: /Poziv u tim/ })
      /* That the read was really asked, so "nothing is drawn" is not "nothing has asked yet". */
      await waitFor(() => {
        expect(asks).toBe(1)
      })

      expect(screen.queryByRole('button', { name: 'Prihvati' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Odbij' })).toBeNull()
      expect(screen.queryByText(sr.data.error)).toBeNull()

      release()

      expect(await screen.findByRole('button', { name: 'Prihvati' })).toBeVisible()
      expect(screen.getByRole('button', { name: 'Odbij' })).toBeVisible()
    } finally {
      release()
      server.stop()
    }
  }, SEVERAL_SCREENS)

  it('says the reading failed, draws no button and no word, and reads again', async () => {
    const user = setupUser()
    let failing = false
    const server = serverThat((path) =>
      path === '/api/me' && failing ? new Response(null, { status: 500 }) : null,
    )

    try {
      renderAt(
        FREE,
        'competitor',
        '000007',
        undefined,
        IN_WINDOW,
        <>
          <Invite from={DUNAV} who="000006" />
          <Become who="000006" />
        </>,
      )

      await user.click(await screen.findByRole('button', { name: 'pozovi 000006 u tim 1' }))
      await user.click(screen.getByRole('button', { name: 'postani 000006' }))
      await openedAfter(user, () => {
        failing = true
      })

      expect(await screen.findByText(sr.data.error)).toBeVisible()
      expect(screen.queryByRole('button', { name: 'Prihvati' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Odbij' })).toBeNull()

      failing = false
      await user.click(screen.getByRole('button', { name: sr.data.retry }))
      await user.click(await screen.findByRole('button', { name: 'Prihvati' }))

      expect(await screen.findByText(/Prihvatila si ovaj poziv/)).toBeVisible()
      expect(screen.queryByText(sr.data.error)).toBeNull()
    } finally {
      server.stop()
    }
  }, SEVERAL_SCREENS)
})
